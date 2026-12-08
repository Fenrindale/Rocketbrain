'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');
const { base, patchJavaDefinitionGesture, patchJavaNavigationGestureTrace,
  patchJavaNavigationActionTrace, patchJavaDefinitionFailureMessage,
  patchJavaDefinitionPreview } = require('../desktop/patch-workbench.cjs');
const { formatJavaNavigationTrace } = require('../src/java/navigation-diagnostics');

const root = 'D:/Rocketbrain-CodeOSS/v143-source/src/vs/editor/contrib/gotoSymbol/browser';
const bundlePath = 'D:/Rocketbrain-CodeOSS/codium/resources/app/out/vs/workbench/workbench.desktop.main.js';
const pinnedInputsPresent = fs.existsSync(path.join(root, 'goToCommands.ts')) && fs.existsSync(bundlePath);

test('Java definition result trace runs after referenceCount is initialized', () => {
  const upstream = [
    'const promise = raceCancellation(this._getLocationModel(languageFeaturesService, anchor.model, anchor.position, cts.token), cts.token)',
    'if (!references || cts.token.isCancellationRequested) {\n\t\t\t\treturn;',
    'const referenceCount = references.references.length;',
    'notificationService.error(err);',
    'const targetEditor = await editorService.openCodeEditor({',
    'if (!targetEditor) {'
  ].join('\n');
  const patched = patchJavaNavigationActionTrace(upstream, false, 'command');
  const declaration = patched.indexOf('const referenceCount = references.references.length;');
  const trace = patched.indexOf('referenceCount === 0');
  assert.ok(declaration >= 0 && trace > declaration,
    'the renderer must not read referenceCount in its temporal dead zone');
  const section = patched.slice(declaration, patched.indexOf('\n', trace));
  const phases = [];
  const invoke = vm.runInNewContext(transformSync(
    `(function(references, model) { ${section} return referenceCount; })`,
    { loader: 'ts', target: 'es2022' }).code,
    { __rocketbrainRecordJavaNavigation: phase => phases.push(phase) });
  const java = { getLanguageId: () => 'java' };
  assert.equal(invoke({ references: [{}] }, java), 1);
  assert.equal(invoke({ references: [] }, java), 0);
  assert.deepEqual(phases, ['definition-results', 'definition-empty']);
});

test('pinned source and compiled navigation hooks accept the same upstream inputs',
  { skip: pinnedInputsPresent ? false : 'Pinned Code OSS inputs are not installed on this runner' }, () => {
  const action = fs.readFileSync(path.join(root, 'goToCommands.ts'), 'utf8').replaceAll('\r\n', '\n');
  assert.equal(createHash('sha256').update(action).digest('hex'),
    '32a083116edb1d9bc5f9e14659847df72b7f2d5a645b91e85901ac75aeaac8f0');
  const definition = fs.readFileSync(path.join(root, 'link/goToDefinitionAtPosition.ts'), 'utf8').replaceAll('\r\n', '\n');
  const gesture = fs.readFileSync(path.join(root, 'link/clickLinkGesture.ts'), 'utf8').replaceAll('\r\n', '\n');
  for (const source of [
    patchJavaNavigationActionTrace(action, false, 'command'),
    patchJavaNavigationActionTrace(patchJavaDefinitionFailureMessage(patchJavaDefinitionPreview(definition))),
    patchJavaNavigationGestureTrace(patchJavaDefinitionGesture(gesture))
  ]) {
    assert.doesNotThrow(() => transformSync(source, { loader: 'ts', target: 'es2022',
      tsconfigRaw: { compilerOptions: { experimentalDecorators: true } } }));
  }

  const bundle = fs.readFileSync(bundlePath, 'utf8');
  assert.equal(createHash('sha256').update(bundle).digest('hex'), base.bundleSha256);
  const patched = patchJavaNavigationActionTrace(
    patchJavaNavigationGestureTrace(patchJavaDefinitionGesture(
      patchJavaDefinitionFailureMessage(patchJavaDefinitionPreview(bundle, true), true), true), true), true);
  assert.match(patched, /definition-command/);
  assert.match(patched, /editor-open-missing/);
  assert.doesNotThrow(() => transformSync(patched, { loader: 'js', format: 'esm', target: 'es2022' }));
});

test('renderer recorder is bounded and exports only fixed phases and timestamps', () => {
  const source = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainTitlebar.ts'), 'utf8');
  const body = source.split('// Navigation events cross')[1]?.split('interface IntentionTextEdit')[0];
  assert.ok(body);
  const commands = new Map();
  const sandbox = { CommandsRegistry: { registerCommand: (name, fn) => commands.set(name, fn) } };
  vm.runInNewContext(transformSync('// Navigation events cross' + body,
    { loader: 'ts', target: 'es2022' }).code, sandbox);
  const record = sandbox.__rocketbrainRecordJavaNavigation;
  record('secret/path/Method');
  for (let index = 0; index < 100; index++) record('ctrl-down');
  record({ phase: 'editor-opened', path: 'secret' });
  const snapshot = commands.get('rocketbrain.desktop.javaNavigationTrace')(undefined, true);
  assert.equal(snapshot.schemaVersion, 1);
  assert.equal(snapshot.events.length, 64);
  assert.ok(snapshot.events.every(event => event.phase === 'ctrl-down' &&
    Object.keys(event).join(',') === 'phase,at'));
  assert.equal(commands.get('rocketbrain.desktop.javaNavigationTrace')().events.length, 0);
});

test('extension output refuses injected paths and limits renderer records', () => {
  const at = Date.now();
  const lines = formatJavaNavigationTrace({ schemaVersion: 1, events: [
    { phase: 'ctrl-down', at, path: 'secret' },
    { phase: 'secret/path/Method', at },
    { phase: 'editor-opened', at: Number.POSITIVE_INFINITY }
  ] }, at);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /definition renderer ctrl-down/);
  assert.doesNotMatch(lines[0], /secret/);
});
