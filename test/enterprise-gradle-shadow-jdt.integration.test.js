'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { reviewGradleSourceFallback, createGradleSourceShadow } =
  require('../src/java/gradle-source-fallback');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { StdioLsp, until } = require('./helpers/stdio-lsp');

const fixturePath = process.env.RB_ENTERPRISE_GRADLE_FIXTURE;
const configPath = process.env.RB_EXISTING_SOURCES_JDT_CONFIG;

function firstJavaFile(sourceRoots) {
  for (const source of sourceRoots) {
    const pending = [source.path];
    let examined = 0;
    while (pending.length && examined < 20000) {
      const directory = pending.pop();
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        examined++;
        if (entry.isSymbolicLink()) continue;
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) pending.push(file);
        else if (entry.isFile() && entry.name.endsWith('.java') &&
          fs.statSync(file).size <= 1024 * 1024) return file;
      }
    }
  }
  return null;
}

function staticCallCandidates(sourceRoots) {
  const files = [];
  for (const root of sourceRoots) {
    const pending = [root.path];
    let examined = 0;
    while (pending.length && examined < 20000) {
      const directory = pending.pop();
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        examined++;
        if (entry.isSymbolicLink()) continue;
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) pending.push(file);
        else if (entry.isFile() && entry.name.endsWith('.java') &&
          fs.statSync(file).size <= 1024 * 1024) {
          const text = fs.readFileSync(file, 'utf8');
          files.push({ file, text, sourceRoot: root.path,
            packageName: /\bpackage\s+([\w.]+)\s*;/.exec(text)?.[1] || '' });
        }
      }
    }
  }
  const classes = new Map();
  for (const item of files) {
    const name = path.basename(item.file, '.java');
    const literalName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!new RegExp('\\bclass\\s+' + literalName + '\\b').test(item.text)) continue;
    const methods = new Set();
    const declaration = /\bstatic\s+(?:[\w$.<>?,\[\]]+\s+){1,8}([A-Za-z_$][\w$]*)\s*\(/g;
    for (const match of item.text.matchAll(declaration)) {
      if (match[1] !== 'main') methods.add(match[1]);
    }
    if (!methods.size) continue;
    if (classes.has(name)) { classes.set(name, null); continue; }
    classes.set(name, { ...item, name, methods });
  }
  const candidates = [];
  const call = /\b([A-Za-z_$][\w$]*)\s*\.\s*([A-Za-z_$][\w$]*)\s*\(/g;
  for (const item of files) {
    for (const match of item.text.matchAll(call)) {
      const target = classes.get(match[1]);
      if (!target || target.file === item.file || !target.methods.has(match[2])) continue;
      const samePackage = item.packageName === target.packageName;
      const imported = item.text.includes(`import ${target.packageName}.${target.name};`);
      if (!samePackage && !imported) continue;
      candidates.push({ caller: item, target, method: match[2],
        offset: match.index + match[0].indexOf(match[2]),
        crossSourceRoot: item.sourceRoot !== target.sourceRoot,
        samePackage });
    }
  }
  return candidates.sort((a, b) => Number(b.crossSourceRoot) - Number(a.crossSourceRoot) ||
    Number(b.samePackage) - Number(a.samePackage)).slice(0, 40);
}

function positionAt(text, offset) {
  const lines = text.slice(0, offset).split('\n');
  return { line: lines.length - 1, character: lines.at(-1).length };
}

function samePath(left, right) {
  const a = path.resolve(left), b = path.resolve(right);
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

function trackedStatus(root) {
  const result = spawnSync('git', ['status', '--porcelain=v1', '--untracked-files=all'],
    { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.equal(result.status, 0, 'The private fixture status could not be recorded.');
  return result.stdout;
}

test('owned Enterprise Gradle source index reaches a real JDT model without changing the checkout',
  { skip: (!fixturePath || !configPath) && 'Provide an owned private fixture and JDK/JDT LS config.',
    timeout: 360000 }, async t => {
    const root = fs.realpathSync.native(fixturePath);
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const javaHome = config.javaHome || config['rocketbrain.java.javaHome'];
    const serverPath = config.serverPath || config['rocketbrain.java.serverPath'];
    assert.ok(javaHome && serverPath, 'The managed Java runtime is incomplete.');
    const before = trackedStatus(root);
    const plan = reviewGradleSourceFallback(path.join(root, 'build.gradle'));
    assert.ok(plan.sourceRoots.length >= 2, 'Expected a reviewed multi-module Java source layout.');
    const openedFile = firstJavaFile(plan.sourceRoots);
    assert.ok(openedFile, 'No bounded Java source was found in reviewed roots.');
    const candidates = staticCallCandidates(plan.sourceRoots);
    assert.ok(candidates.length, 'No bounded static Java call was found in reviewed roots.');
    const scratchParent = fs.realpathSync.native(os.tmpdir());
    const scratch = fs.realpathSync.native(fs.mkdtempSync(path.join(scratchParent,
      'rb-enterprise-gradle-jdt-')));
    t.after(() => {
      assert.equal(path.dirname(scratch), scratchParent);
      assert.match(path.basename(scratch), /^rb-enterprise-gradle-jdt-/);
      assert.equal(fs.realpathSync.native(scratch), scratch);
      fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
    });
    const record = createGradleSourceShadow(plan, path.join(scratch, 'app-data'));
    const shadowUri = pathToFileURL(record.shadowRoot).href;
    const settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]);
    settings.java.import.gradle.enabled = false;
    settings.java.import.maven.enabled = false;
    settings.java.autobuild.enabled = false;
    const lsp = new StdioLsp(resolveLaunch({ javaHome, serverPath,
      storagePath: path.join(scratch, 'jdt') }));
    let stage = 'initialize';
    let discoveryPolls = 0, lastProjectCount = null;
    try {
      await lsp.request('initialize', { processId: process.pid, rootUri: shadowUri,
        workspaceFolders: [{ uri: shadowUri, name: 'Java source index' }],
        capabilities: { workspace: { workspaceFolders: true, configuration: true }, textDocument: {} },
        initializationOptions: { bundles: [], workspaceFolders: [shadowUri], settings } }, 90000);
      lsp.notify('initialized', {});
      const text = fs.readFileSync(openedFile, 'utf8');
      lsp.notify('textDocument/didOpen', { textDocument: {
        uri: pathToFileURL(openedFile).href, languageId: 'java', version: 1, text
      } });
      stage = 'project discovery';
      await until(async () => {
        discoveryPolls++;
        const all = await lsp.request('workspace/executeCommand',
          { command: 'java.project.getAll', arguments: [] }, 30000);
        lastProjectCount = Array.isArray(all) ? all.length : -1;
        return all?.some(uri => samePath(fileURLToPath(uri), record.projectRoot));
      }, 180000);
      stage = 'source roots';
      const observed = await until(async () => {
        const value = await lsp.request('workspace/executeCommand', {
          command: 'java.project.getSettings', arguments: [pathToFileURL(record.projectRoot).href,
            ['org.eclipse.jdt.ls.core.sourcePaths', 'org.eclipse.jdt.ls.core.natureIds']]
        }, 30000);
        return value?.['org.eclipse.jdt.ls.core.sourcePaths']?.length >= plan.sourceRoots.length
          ? value : null;
      }, 120000);
      assert.ok(observed['org.eclipse.jdt.ls.core.natureIds'].includes(
        'org.eclipse.jdt.core.javanature'));
      stage = 'method definition';
      let resolved = null, attempted = 0;
      for (const candidate of candidates.slice(0, 20)) {
        attempted++;
        lsp.notify('textDocument/didOpen', { textDocument: {
          uri: pathToFileURL(candidate.caller.file).href, languageId: 'java',
          version: 1, text: candidate.caller.text
        } });
        const position = positionAt(candidate.caller.text, candidate.offset + 2);
        const raw = await lsp.request('textDocument/definition', {
          textDocument: { uri: pathToFileURL(candidate.caller.file).href }, position
        }, 30000);
        const locations = Array.isArray(raw) ? raw : raw ? [raw] : [];
        if (locations.some(item => {
          try { return samePath(fileURLToPath(item.targetUri || item.uri), candidate.target.file); }
          catch { return false; }
        })) { resolved = candidate; break; }
      }
      assert.ok(resolved, `JDT did not resolve the selected method calls after ${attempted} attempts.`);
      assert.ok(trackedStatus(root) === before, 'The original private checkout changed.');
      console.log(JSON.stringify({ reviewedModules: plan.reviewedModules,
        missingModules: plan.missingModules, reviewedSourceRoots: plan.sourceRoots.length,
        jdtSourceRoots: observed['org.eclipse.jdt.ls.core.sourcePaths'].length,
        lexicalCandidates: candidates.length, attemptedDefinitions: attempted,
        definitionResolved: true, crossSourceRootDefinition: resolved.crossSourceRoot,
        originalCheckoutUnchanged: true }));
    } catch (error) {
      const message = String(error?.message || '');
      const category = message.startsWith('LSP timeout:') ? 'lsp-request-timeout' :
        message.includes('Timed out waiting') ? 'poll-timeout' :
          message.startsWith('JDT LS exited:') ? 'server-exit' : 'other';
      throw Error(`Enterprise source-only JDT check did not finish at ${stage} ` +
        `(${category}; discoveryPolls=${discoveryPolls}; lastProjectCount=${lastProjectCount}; ` +
        `stderrBytes=${Buffer.byteLength(lsp.stderr)}).`);
    } finally { await lsp.close(); }
  });
