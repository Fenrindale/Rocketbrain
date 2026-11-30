'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { inside } = require('./workbench-model');

const compilerRules = {
  cast: { label: 'Redundant cast', codes: ['compiler.warn.redundant.cast'] },
  rawtypes: { label: 'Raw use of a generic type', codes: ['compiler.warn.raw.class.use'] },
  fallthrough: { label: 'Switch fall-through', codes: ['compiler.warn.possible.fall-through.into.case'] },
  finally: { label: 'Finally clause cannot complete normally', codes: ['compiler.warn.finally.cannot.complete'] },
  static: { label: 'Static member accessed through an instance', codes: ['compiler.warn.static.not.qualified.by.type'] },
  deprecation: { label: 'Deprecated Java API usage', codes: ['compiler.warn.has.been.deprecated', 'compiler.warn.has.been.deprecated.in.module'] },
  removal: { label: 'Java API marked for removal', codes: ['compiler.warn.has.been.deprecated.for.removal', 'compiler.warn.has.been.deprecated.for.removal.in.module'] },
  'lossy-conversions': { label: 'Possible loss of precision in compound assignment', codes: ['compiler.warn.possible.loss.of.precision'] },
  divzero: { label: 'Division by constant integer zero', codes: ['compiler.warn.div.zero'] },
  unchecked: { label: 'Unchecked generic operation', codes: ['compiler.warn.prob.found.req', 'compiler.warn.unchecked.call.mbr.of.raw.type',
    'compiler.warn.unchecked.meth.invocation.applied', 'compiler.warn.unchecked.generic.array.creation',
    'compiler.warn.unchecked.varargs.non.reifiable.type'] },
  try: { label: 'Try-with-resources misuse', codes: ['compiler.warn.try.explicit.close.call', 'compiler.warn.try.resource.not.referenced',
    'compiler.warn.try.resource.throws.interrupted.exc'] },
  'missing-override': { label: 'Missing @Override annotation', codes: ['rocketbrain.warn.missing.override'] }
};

function matchesWarning(rule, warning) {
  return typeof warning?.message === 'string' && rule.codes.includes(warning.code) &&
    (warning.code !== 'compiler.warn.prob.found.req' || /^unchecked\b/u.test(warning.message));
}

function sourceOwner(file, projects) {
  let best;
  for (const project of projects) {
    for (const root of project.sourceRoots || []) {
      if (root.unavailable || !inside(root.path, file)) continue;
      if (!best || root.path.length > best.root.path.length) best = { project, root };
    }
  }
  return best;
}

async function observedClasspath(java, project, scope, cancellation) {
  const answer = await java.requestWorkspaceCommand('java.project.getClasspaths', [project.uri, { scope }], cancellation);
  if (!Array.isArray(answer?.classpaths) || !Array.isArray(answer.modulepaths) || answer.modulepaths.length) {
    throw Error('Use an imported Java classpath project for this inspection.');
  }

  const entries = [];
  for (const value of new Set(answer.classpaths)) {
    if (typeof value !== 'string' || !path.isAbsolute(value) || /[\0\r\n]/.test(value)) {
      throw Error('Use observed local Java classpath entries.');
    }
    try { await fs.stat(value); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    entries.push(value);
  }
  return entries;
}

function sourceRange(source, start, end) {
  const position = offset => {
    const prefix = source.slice(0, offset), chunks = prefix.split('\n');
    return { line: chunks.length - 1, character: chunks.at(-1).length };
  };
  return { start: position(start), end: position(end) };
}

async function inspectCompilerRule({ files, ruleId, java, uriFromString, storagePath, cancellation, assertReady }) {
  assertReady(cancellation);
  if (!Object.hasOwn(compilerRules, ruleId)) throw Error('Choose an available named Java compiler inspection.');
  const rule = compilerRules[ruleId];
  const runtime = await java.start();
  assertReady(cancellation);
  if (runtime.state !== 'running' || !runtime.javaHome || !java.workbench) {
    throw Error('Start the independent Java language server to inspect imported projects.');
  }
  let projects = java.workbench.getSnapshot().projects;
  if (!projects.length) projects = (await java.workbench.refresh({ cancellation })).projects;
  const groups = new Map(), skipped = [];
  const activeRuntime = () => {
    assertReady(cancellation);
    const current = java.getState();
    if (current.state !== 'running' || current.runtimeIdentity !== runtime.runtimeIdentity ||
        current.indexGeneration !== runtime.indexGeneration) {
      throw Error('The Java language engine changed. Run the inspection again.');
    }
  };
  for (const file of files) {
    const selected = sourceOwner(uriFromString(file.uri).fsPath, projects);
    if (!selected) {
      skipped.push({ uri: file.uri, reason: 'This file is outside an imported Java source root.' });
      continue;
    }
    const { project, root } = selected;
    if (!groups.has(project)) groups.set(project, { files: [], scope: 'runtime' });
    const group = groups.get(project);
    group.files.push(file);
    if (/(?:^|[\\/])(?:test|testFixtures|integrationTest)(?:[\\/]|$)/.test(path.relative(project.root, root.path))) group.scope = 'test';
  }

  const findings = [], analyzed = [], validations = [];
  for (const [project, group] of groups) {
    activeRuntime();
    const classpath = await observedClasspath(java, project, group.scope, cancellation);
    const release = Number(/^(?:1\.)?(\d+)$/.exec(String(project.compliance))?.[1]);
    if (!Number.isInteger(release)) throw Error('The imported Java project has no observed language release.');
    if (group.files.some(file => /\/module-info\.java$/i.test(file.uri))) {
      throw Error('This named Java inspection needs a supported classpath project without module descriptors.');
    }
    const compiled = await require('./signature-compiler').analyzeJavaSources({
      javaHome: runtime.javaHome, classpath, release, storagePath, cancellation,
      sources: group.files, inspection: { kind: 'namedLint', category: ruleId }
    });
    activeRuntime();
    if (!Array.isArray(compiled.namedLint) || !Array.isArray(compiled.namedLintInvalidSources)) {
      throw Error('The independent compiler did not return named inspection evidence.');
    }
    if (compiled.namedLint.length > 500) throw Error('This Java inspection exceeds 500 findings. Narrow the scope.');
    const errors = new Set(compiled.namedLintInvalidSources);
    const filesByUri = new Map(group.files.map(file => [file.uri, file]));
    if (errors.has(null)) throw Error('The Java project classpath could not be analyzed.');
    for (const file of group.files) {
      if (errors.has(file.uri)) skipped.push({ uri: file.uri, reason: 'The compiler reports unresolved or invalid Java code in this file.' });
      else analyzed.push(file);
    }
    for (const warning of compiled.namedLint) {
      const source = filesByUri.get(warning.uri);
      if (!source || errors.has(warning.uri) || !matchesWarning(rule, warning)) continue;
      if (!Number.isInteger(warning.start) || !Number.isInteger(warning.end) || warning.start < 0 ||
          warning.end <= warning.start || warning.end > source.text.length) continue;
      findings.push({
        id: ruleId, uri: source.uri, severity: 'warning', message: warning.message,
        range: sourceRange(source.text, warning.start, warning.end)
      });
      if (findings.length > 500) throw Error('This Java inspection exceeds 500 findings. Narrow the scope.');
    }
    validations.push(compiled.validateClasspath);
  }
  return { findings, analyzed, skipped, validate() {
    activeRuntime();
    for (const validate of validations) validate();
  } };
}

module.exports = { compilerRules, inspectCompilerRule };
