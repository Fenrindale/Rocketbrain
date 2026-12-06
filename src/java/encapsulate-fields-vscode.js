'use strict';

const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { rangeAt } = require('../spring/java');
const { buildFieldEncapsulation, inspectEncapsulatableClass } = require('./encapsulate-fields');

const COMMAND = 'rocketbrain.java.encapsulateFields';

function sourceKey(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'file:' || url.host || url.search || url.hash) return null;
    const local = path.normalize(fileURLToPath(url));
    return process.platform === 'win32' ? local.toLowerCase() : local;
  } catch { return null; }
}

function offsetAt(text, point) {
  if (!Number.isInteger(point?.line) || !Number.isInteger(point.character) ||
      point.line < 0 || point.character < 0) throw Error('Invalid Java field reference range.');
  const lines = text.split('\n');
  if (point.line >= lines.length) throw Error('Java field reference is outside the reviewed source.');
  const line = lines[point.line].replace(/\r$/u, '');
  if (point.character > line.length) throw Error('Java field reference is outside the reviewed line.');
  let offset = point.character;
  for (let index = 0; index < point.line; index++) offset += lines[index].length + 1;
  return offset;
}

function createFieldEncapsulation(vscode, { java, assertReady, projects, findProject,
  classSources, classpaths, compile, assertUnchangedSourceSnapshots, operation }) {
  const prepared = new WeakMap();

  async function inspect({ document, position, cancellation } = {}) {
    assertReady(cancellation);
    if (!document || document.languageId !== 'java' || document.isClosed || document.isDirty ||
        document.uri?.scheme !== 'file') throw Error('Save a physical Java class before encapsulating its fields.');
    const text = document.getText(), version = document.version;
    const state = await projects(cancellation), project = findProject(state.projects, document.uri);
    const sources = await classSources(project, cancellation);
    const owner = sources.find(source => source.uri === document.uri.toString());
    // Model offsets are later converted to JDT positions against owner.text.
    // Even an EOL-only difference makes those offsets point at another token.
    if (!owner || owner.text !== text) {
      throw Error('Open the exact saved Java class before encapsulating fields.');
    }
    const at = position ? document.offsetAt(position) : 0;
    const model = inspectEncapsulatableClass(text, at);
    const before = await compile(state, project, sources, { kind: 'check' }, cancellation);
    function verify() {
      assertReady();
      if (document.isClosed || document.isDirty || document.version !== version || document.getText() !== text ||
          java.getState().runtimeIdentity !== state.runtimeIdentity) {
        throw Error('The Java field source or engine changed. Inspect again.');
      }
      assertUnchangedSourceSnapshots(sources);
      before.validateClasspath();
    }
    verify();
    const report = { owner: model.owner, fields: model.fields.map(field => ({
      name: field.name, type: field.type, final: field.final
    })) };
    prepared.set(report, { state, project, sources, owner, model, before, document, verify });
    return report;
  }

  async function prepare(report, { selected, fieldVisibility = 'private', accessorVisibility = 'public',
    useAccessorsWhenAccessible = false, cancellation } = {}) {
    assertReady(cancellation);
    const recorded = prepared.get(report);
    if (!recorded) throw Error('Inspect a Java class before choosing fields.');
    const { state, project, sources, owner, model, before, document, verify } = recorded;
    verify();
    if (!Array.isArray(selected) || !selected.length || selected.length > 20 ||
        new Set(selected.map(field => field.name)).size !== selected.length ||
        selected.some(field => !model.fields.some(candidate => candidate.name === field.name))) {
      throw Error('Select distinct fields from the reviewed Java class.');
    }
    const sourceByUri = new Map(sources.map(source => [sourceKey(source.uri), source]));
    if (sourceByUri.has(null) || sourceByUri.size !== sources.length) {
      throw Error('The reviewed Java source paths are invalid or collide.');
    }
    const references = {};
    for (const option of selected) {
      assertReady(cancellation);
      verify();
      const field = model.fields.find(candidate => candidate.name === option.name);
      const fieldPoint = rangeAt(owner.text, field.nameStart, field.nameEnd).start;
      const reply = await java.navigationLocations('references', {
        textDocument: { uri: owner.uri }, position: fieldPoint, context: { includeDeclaration: false }
      }, cancellation);
      if (!Array.isArray(reply) || reply.length > 500) {
        throw Error('The Java engine did not return a bounded field reference list.');
      }
      references[field.name] = reply.map(location => {
        const source = sourceByUri.get(sourceKey(location?.uri));
        if (!source || !location.range) throw Error('A field usage lies outside the reviewed production sources.');
        return { uri: source.uri, start: offsetAt(source.text, location.range.start),
          end: offsetAt(source.text, location.range.end) };
      });
    }
    verify();
    const built = buildFieldEncapsulation({ ownerUri: owner.uri, ownerText: owner.text,
      offset: model.start, sources, selected, references,
      fieldVisibility, accessorVisibility, useAccessorsWhenAccessible });
    const replacements = new Map(built.updates.map(change => [change.uri, change.after]));
    const next = sources.map(source => replacements.has(source.uri) ?
      { ...source, text: replacements.get(source.uri) } : source);
    const after = await compile(state, project, next, { kind: 'check' }, cancellation, {
      errorTitle: 'Encapsulated Java fields would fail compiler analysis: '
    });
    if (before.classpathFingerprint !== after.classpathFingerprint) {
      throw Error('The Java classpath changed during field encapsulation.');
    }
    verify();
    const previous = new Map(sources.map(source => [source.uri, source.sha]));
    const validate = async token => {
      assertReady(token);
      verify();
      const live = await classSources(project, token);
      if (live.length !== previous.size || live.some(source => previous.get(source.uri) !== source.sha)) {
        throw Error('Java source membership or content changed after field review.');
      }
      const classpath = await classpaths(project, token);
      if (classpath.length !== after.classpathEntries.length ||
          classpath.some((entry, index) => entry !== after.classpathEntries[index])) {
        throw Error('The Java classpath changed after field review.');
      }
      after.validateClasspath();
    };
    const plan = await java.refactoring.previewWorkspaceEdit({ documentChanges: built.updates.map(change => ({
      textDocument: { uri: change.uri, version: change.uri === owner.uri ? document.version : null },
      edits: change.edits
    })) }, {
      title: 'Encapsulate Fields · ' + model.name, kind: 'refactor.encapsulate.fields',
      anchorDocument: document, cancellation, validate,
      preApply: () => { verify(); after.validateClasspath(); },
      guards: sources.filter(source => !replacements.has(source.uri)).map(source => ({ uri: source.uri })),
      warnings: ['Only JDT-bound source usages in the reviewed Java project are changed. Check reflection, serialization and framework field contracts.']
    });
    return { ...plan, encapsulation: { owner: model.owner, fields: selected.map(field => field.name),
      changedFiles: built.updates.length, boundReferences: built.referenceCount } };
  }

  async function run() {
    const editor = vscode.window.activeTextEditor;
    const report = await operation('Inspect Java Fields', cancellation => inspect({
      document: editor?.document, position: editor?.selection.active, cancellation
    }));
    const picked = await vscode.window.showQuickPick(report.fields.map(field => ({
      label: field.name, description: field.type, detail: field.final ? 'final · getter only' : undefined
    })), { title: 'Encapsulate Fields · ' + report.owner, canPickMany: true, matchOnDescription: true });
    if (!picked?.length) return;
    const selected = [];
    for (const field of picked) {
      const model = report.fields.find(item => item.name === field.label);
      const choices = model.final ? [{ label: 'Getter', getter: true, setter: false }] : [
        { label: 'Getter and Setter', getter: true, setter: true },
        { label: 'Getter', getter: true, setter: false },
        { label: 'Setter', getter: false, setter: true }
      ];
      const option = await vscode.window.showQuickPick(choices, { title: 'Accessors for ' + field.label });
      if (!option) return;
      selected.push({ name: field.label, getter: option.getter, setter: option.setter });
    }
    const visibility = await vscode.window.showQuickPick([
      { label: 'Private fields', value: 'private' }, { label: 'Package-local fields', value: 'package' },
      { label: 'Protected fields', value: 'protected' }, { label: 'Keep field visibility', value: 'as-is' }
    ], { title: 'Encapsulated Fields Visibility' });
    if (!visibility) return;
    const accessor = await vscode.window.showQuickPick([
      { label: 'Public accessors', value: 'public' }, { label: 'Protected accessors', value: 'protected' },
      { label: 'Package-local accessors', value: 'package' }, { label: 'Private accessors', value: 'private' }
    ], { title: 'Accessors Visibility' });
    if (!accessor) return;
    const internal = await vscode.window.showQuickPick(visibility.value === 'private' ? [
      { label: 'Keep accessible direct field uses', value: false },
      { label: 'Use accessors even when the field is accessible', value: true }
    ] : [{ label: 'Use accessors even when the field is accessible', value: true }],
    { title: 'Field Usage' });
    if (!internal) return;
    const plan = await operation('Review Java Field Encapsulation', cancellation => prepare(report, {
      selected, fieldVisibility: visibility.value, accessorVisibility: accessor.value,
      useAccessorsWhenAccessible: internal.value, cancellation
    }));
    return java.refactoring.review(plan);
  }

  return { inspect, prepare, run };
}

module.exports = { COMMAND, sourceKey, offsetAt, createFieldEncapsulation };
