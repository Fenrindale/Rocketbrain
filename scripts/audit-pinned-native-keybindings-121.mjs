import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const commit = 'e646868227c3e3a9e3f24277c8c7220be42c0be7';
const sourceGitIndex = process.argv.indexOf('--source-git');
const archiveIndex = process.argv.indexOf('--archive');
const bundleIndex = process.argv.indexOf('--bundle');
const sourceGit = sourceGitIndex >= 0 ? process.argv[sourceGitIndex + 1] : null;
const archive = archiveIndex >= 0 ? process.argv[archiveIndex + 1] : null;
const bundle = bundleIndex >= 0 ? process.argv[bundleIndex + 1] : null;
if (!sourceGit || sourceGit.startsWith('--') || !archive || archive.startsWith('--') ||
    !bundle || bundle.startsWith('--')) {
  throw Error('Usage: node scripts/audit-pinned-native-keybindings-121.mjs --source-git <pinned Code OSS git repo> --archive <pinned VSCodium ZIP> --bundle <unpatched Workbench JS> [--check]');
}
const lock = JSON.parse(fs.readFileSync(path.join(root, 'desktop/windows-x64.json'), 'utf8'));
assert.equal(lock.source.codeOssCommit, commit);
assert.equal(lock.source.codeOssTag, '1.143.1');
const archiveHash = createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
assert.equal(archiveHash, lock.source.sha256, 'Pinned distribution archive hash changed');
const bundleSource = fs.readFileSync(bundle, 'utf8');
const bundleHash = createHash('sha256').update(bundleSource).digest('hex');
const expectedBundleHash = /bundleSha256: '([a-f0-9]+)'/.exec(
  fs.readFileSync(path.join(root, 'desktop/patch-workbench.cjs'), 'utf8'))?.[1];
assert.equal(bundleHash, expectedBundleHash, 'Unpatched pinned Workbench bundle hash changed');

const sourcePaths = {
  core: 'src/vs/editor/browser/coreCommands.ts',
  word: 'src/vs/editor/contrib/wordOperations/browser/wordOperations.ts',
  cursor: 'src/vs/editor/common/cursor/cursorWordOperations.ts',
  keyCodes: 'src/vs/base/common/keyCodes.ts',
  registry: 'src/vs/platform/keybinding/common/keybindingsRegistry.ts'
};
const sources = Object.fromEntries(Object.entries(sourcePaths).map(([kind, filename]) => {
  const content = execFileSync('git', ['-C', sourceGit, 'show', `${commit}:${filename}`],
    { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  const blob = execFileSync('git', ['-C', sourceGit, 'rev-parse', `${commit}:${filename}`],
    { encoding: 'utf8' }).trim();
  return [kind, { filename, content, blob,
    sha256: createHash('sha256').update(content).digest('hex') }];
}));
assert.match(sources.registry.content, /EditorCore\s*=\s*0/);
assert.match(sources.registry.content, /EditorContrib\s*=\s*100/);
assert.match(sources.registry.content, /this\._cachedMergedKeybindings\.sort\(sorter\)/);
assert.match(sources.registry.content, /return a\.weight1 - b\.weight1/);
assert.match(sources.cursor.content, /WordStartFast\s*=\s*1/);
assert.match(sources.cursor.content, /Skip over a word made up of one single separator/);
const keyCodeBlock = /export const enum KeyCode \{([\s\S]*?)\n\}/.exec(sources.keyCodes.content)?.[1];
assert.ok(keyCodeBlock, 'Pinned KeyCode enum is missing');
const keyCodes = new Map();
let nextCode = 0;
for (const line of keyCodeBlock.split(/\r?\n/)) {
  const match = /^\s*([A-Za-z0-9]+)(?:\s*=\s*(-?\d+))?,\s*$/.exec(line);
  if (!match) continue;
  if (match[2] !== undefined) nextCode = Number(match[2]);
  keyCodes.set(match[1], nextCode++);
}
assert.equal(keyCodes.get('Tab'), 2);
assert.equal(keyCodes.get('Home'), 14);
const ctrlBit = Number(/CtrlCmd = \(1 << (\d+)\)/.exec(sources.keyCodes.content)?.[1]);
const shiftBit = Number(/Shift = \(1 << (\d+)\)/.exec(sources.keyCodes.content)?.[1]);
assert.equal(ctrlBit, 11);
assert.equal(shiftBit, 10);

const coreCommands = new Set([
  'tab', 'outdent', 'cursorHome', 'cursorEnd', 'cursorPageUp', 'cursorPageDown',
  'cursorTop', 'cursorBottom', 'cursorLeftSelect', 'cursorRightSelect',
  'cursorHomeSelect', 'cursorEndSelect', 'cursorUpSelect', 'cursorDownSelect',
  'cursorPageUpSelect', 'cursorPageDownSelect', 'cursorTopSelect', 'cursorBottomSelect'
]);
const wordCommands = new Set([
  'cursorWordLeft', 'cursorWordEndRight', 'cursorWordLeftSelect', 'cursorWordEndRightSelect'
]);
const mismatches = {
  I043: { native: 'cursorWordLeft', expectedType: 'WordStart', nativeType: 'WordStartFast' },
  I061: { native: 'cursorWordLeftSelect', expectedType: 'WordStart', nativeType: 'WordStartFast' },
  D041: { native: 'cursorWordEndRight', expectedType: 'WordEnd', nativeType: 'WordEnd' },
  D059: { native: 'cursorWordEndRightSelect', expectedType: 'WordEnd', nativeType: 'WordEnd' }
};
const wordOverrideKeys = new Set(['ctrl+left', 'ctrl+shift+left', 'ctrl+right', 'ctrl+shift+right']);

function commandRegistration(kind, command) {
  const content = sources[kind].content;
  const marker = `id: '${command}'`;
  const offset = content.indexOf(marker);
  assert.ok(offset >= 0 && content.indexOf(marker, offset + 1) < 0,
    `Expected one pinned registration for ${command}`);
  const next = content.indexOf("id: '", offset + marker.length);
  const segment = content.slice(offset, next < 0 ? offset + 1500 : next);
  const preceding = content.slice(Math.max(0, offset - 220), offset);
  const wordNavigationType = [...preceding.matchAll(/wordNavigationType:\s*WordNavigationType\.(\w+)/g)].at(-1)?.[1] || null;
  const options = segment.match(/kbOpts:\s*\{([\s\S]*?)\n\s*\}/)?.[1] || '';
  const primary = options.match(/\bprimary:\s*([^,\r\n}]+)/)?.[1]?.trim() || null;
  const weightName = options.match(/\bweight:\s*(CORE_WEIGHT|KeybindingWeight\.EditorContrib)/)?.[1] || null;
  return { sourcePath: sources[kind].filename,
    sourceLine: content.slice(0, offset).split('\n').length,
    primary, weightName, wordNavigationType,
    weight1: weightName === 'CORE_WEIGHT' ? 0 : weightName === 'KeybindingWeight.EditorContrib' ? 100 : null,
    editorTextFocus: options.includes('EditorContextKeys.editorTextFocus'),
    textInputFocus: options.includes('EditorContextKeys.textInputFocus'),
    windowsAccessibilityExcluded: options.includes('CONTEXT_ACCESSIBILITY_MODE_ENABLED') &&
      options.includes('IsWindowsContext'),
    tabDoesNotMoveFocus: options.includes('EditorContextKeys.tabDoesNotMoveFocus'),
    writable: segment.includes('precondition: EditorContextKeys.writable') };
}

function normalizedKey(expression) {
  if (!expression) return null;
  const tokens = [...expression.matchAll(/KeyMod\.(CtrlCmd|Shift|Alt|WinCtrl)|KeyCode\.([A-Za-z0-9]+)/g)];
  const modifiers = tokens.filter(match => match[1]).map(match => match[1] === 'CtrlCmd' ? 'ctrl' : match[1].toLowerCase());
  const key = tokens.find(match => match[2])?.[2]?.replace(/Arrow$/, '').toLowerCase();
  return key ? [...modifiers, key].join('+') : null;
}
function ledgerKey(key) { return key.toLowerCase().replace(/\s+/g, ''); }
function numericPrimary(expression) {
  const tokens = [...expression.matchAll(/KeyMod\.(CtrlCmd|Shift)|KeyCode\.([A-Za-z0-9]+)/g)];
  assert.ok(tokens.some(match => match[2]), `Missing KeyCode in ${expression}`);
  return tokens.reduce((bits, match) => bits |
    (match[1] === 'CtrlCmd' ? 1 << ctrlBit : match[1] === 'Shift' ? 1 << shiftBit :
      keyCodes.get(match[2])), 0);
}
function compiledPrimary(command) {
  const marker = `id:"${command}",precondition:`;
  const offset = bundleSource.indexOf(marker);
  assert.ok(offset >= 0 && bundleSource.indexOf(marker, offset + 1) < 0,
    `Expected one compiled Workbench registration for ${command}`);
  const next = bundleSource.indexOf('id:"', offset + marker.length);
  const snippet = bundleSource.slice(offset, next < 0 ? offset + 320 : Math.min(next, offset + 320));
  const value = /kbOpts:\{[\s\S]*?\bprimary:(\d+)/.exec(snippet)?.[1];
  return value === undefined ? null : Number(value);
}

const { patchKeyboardDefaults } = require('../desktop/keyboard-defaults.cjs');
const patched = patchKeyboardDefaults('this._resolveKeybindingItems(KeybindingsRegistry.getDefaultKeybindings(), true)');
const completionAlias = { label: 'ctrl+i', equals(other) { return this.label === other?.label; } };
function rocketbrainRoute(key, command) {
  const candidate = { command, keybinding: { label: key,
    equals(other) { return this.label === other?.label; } },
    when: { serialize: () => 'editorTextFocus' }, weight1: 0, weight2: 0 };
  const routes = vm.runInNewContext(patched, {
    _resolveKeybindingItems: items => items,
    KeybindingsRegistry: { getDefaultKeybindings: () => [candidate] },
    KeybindingParser: { parseKeybinding: label => label === 'ctrl+i' ? completionAlias :
      { label, equals(other) { return this.label === other?.label; } } },
    ContextKeyExpr: { deserialize: value => ({ serialize: () => value }) }
  });
  return { retained: routes.includes(candidate),
    rocketbrainSameKeyInjected: routes.filter(item => item !== candidate && item.keybinding?.label === key).length };
}

const ledger = JSON.parse(fs.readFileSync(path.join(root, 'docs/windows-keymap-audit.json'), 'utf8'));
const rows = Object.entries(ledger.rows).flatMap(([product, items]) => items.map(row => ({ ...row, product })));
const evidence = [];
for (const row of rows) {
  const expected = row.command;
  const kind = coreCommands.has(expected) ? 'core' : wordCommands.has(expected) ? 'word' : null;
  const mismatch = mismatches[row.id];
  if (!kind && !mismatch) continue;
  const registration = commandRegistration(kind || 'word', expected);
  const key = ledgerKey(row.key);
  const route = rocketbrainRoute(key, expected);
  const expectedInjected = wordOverrideKeys.has(key) ? 1 : 0;
  assert.equal(route.retained, true, `${row.id}: Rocketbrain filtered the native candidate`);
  if (mismatch) {
    const actualRegistration = commandRegistration('word', mismatch.native);
    assert.equal(registration.primary, null, `${row.id}: expected command gained a native primary key`);
    assert.equal(registration.wordNavigationType, mismatch.expectedType);
    assert.equal(actualRegistration.wordNavigationType, mismatch.nativeType);
    assert.equal(normalizedKey(actualRegistration.primary), key,
      `${row.id}: competing native command key changed`);
    assert.equal(compiledPrimary(mismatch.native), numericPrimary(actualRegistration.primary),
      `${row.id}: compiled package native key changed`);
    assert.equal(compiledPrimary(expected), null,
      `${row.id}: expected command gained a compiled package primary key`);
    assert.equal(actualRegistration.windowsAccessibilityExcluded, true);
    assert.equal(route.rocketbrainSameKeyInjected, expectedInjected,
      `${row.id}: Rocketbrain word-key override changed`);
    evidence.push({ id: row.id, product: row.product, key: row.key,
      expectedCommand: expected, state: 'pinned-native-registration-key-mismatch',
      expectedSourcePath: registration.sourcePath, expectedSourceLine: registration.sourceLine,
      expectedWordNavigationType: registration.wordNavigationType,
      nativeCommandAtKey: mismatch.native, nativeSourcePath: actualRegistration.sourcePath,
      nativeSourceLine: actualRegistration.sourceLine, nativeWeight1: actualRegistration.weight1,
      compiledNativePrimary: compiledPrimary(mismatch.native),
      nativeWordNavigationType: actualRegistration.wordNavigationType,
      nativeCondition: 'textInputFocus && !(accessibilityModeEnabled && isWindows)',
      rocketbrainSameKeyInjected: route.rocketbrainSameKeyInjected });
    continue;
  }
  assert.equal(normalizedKey(registration.primary), key,
    `${row.id}: pinned native key does not match the ledger`);
  assert.equal(compiledPrimary(expected), numericPrimary(registration.primary),
    `${row.id}: compiled package native key changed`);
  assert.ok(registration.weight1 === 0 || registration.weight1 === 100,
    `${row.id}: unrecognized native weight`);
  assert.ok(registration.textInputFocus || registration.editorTextFocus,
    `${row.id}: editor focus condition missing`);
  assert.equal(route.rocketbrainSameKeyInjected, expectedInjected,
    `${row.id}: Rocketbrain word-key override changed`);
  evidence.push({ id: row.id, product: row.product, key: row.key,
    expectedCommand: expected, state: 'pinned-native-default-declared',
    sourcePath: registration.sourcePath, sourceLine: registration.sourceLine,
    nativePrimary: registration.primary, compiledNativePrimary: compiledPrimary(expected),
    nativeWeight1: registration.weight1,
    condition: registration.tabDoesNotMoveFocus ? 'editorTextFocus && tabDoesNotMoveFocus && writable' :
      registration.windowsAccessibilityExcluded ? 'textInputFocus && !(accessibilityModeEnabled && isWindows)' :
        'textInputFocus', rocketbrainSameKeyInjected: route.rocketbrainSameKeyInjected });
}
evidence.sort((a, b) => a.product.localeCompare(b.product) || a.id.localeCompare(b.id));
assert.equal(evidence.filter(row => row.state === 'pinned-native-default-declared').length, 40);
assert.equal(evidence.filter(row => row.state === 'pinned-native-registration-key-mismatch').length, 4);
const report = {
  asOf: '2026-12-06',
  source: { codeOssCommit: commit, codeOssVersion: lock.source.codeOssTag,
    vscodiumArchiveSha256: archiveHash, pinnedArchiveMatched: true,
    unpatchedWorkbenchBundleSha256: bundleHash, pinnedBundleMatched: true,
    files: Object.values(sources).map(({ filename, blob, sha256 }) => ({ path: filename, blob, sha256 })) },
  method: 'Read exact pinned Code OSS git blobs, compare each source primary key with the unpatched distribution Workbench numeric registration, and run the Rocketbrain default filter with a synthetic native item. No physical key was pressed.',
  precedenceLimit: 'Rocketbrain injects one editor-scoped, product-scoped override for each of four word keys; the pinned native defaults remain for other inputs. Final installed resolution, user bindings, and original-product behavior remain unverified.',
  summary: { nativeDefaultDeclared: 40, expectedCommandKeyMismatch: 4, rocketbrainWordOverrideKeys: 4,
    originalAndInstalledPairedOutcomes: 0 },
  rows: evidence
};
const output = path.join(root, 'docs/pinned-native-keybindings-121.json');
const bytes = JSON.stringify(report, null, 2) + '\n';
if (process.argv.includes('--check')) {
  assert.equal(fs.readFileSync(output, 'utf8'), bytes, 'Pinned native binding report is stale');
} else fs.writeFileSync(output, bytes);
console.log(JSON.stringify(report.summary));
