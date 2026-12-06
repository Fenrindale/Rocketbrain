import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRevision = 'ea3809889a1dfebc9fd922750b18c6bd62e5bbe6';
const args = process.argv.slice(2);
const argument = name => args[args.indexOf(name) + 1];
const install = argument('--install');
if (!install || !args.includes('--install')) {
  throw Error('Usage: node scripts/audit-installed-keymap-124.mjs --install <isolated Rocketbrain directory> [--check]');
}
const output = path.join(root, 'docs/keymap-installed-01230-source-audit.json');
const readRevision = name => execFileSync('git', ['show', `${sourceRevision}:${name}`],
  { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
const sha256 = value => createHash('sha256').update(value).digest('hex');
const read = name => fs.readFileSync(path.join(install, name));
const sourceKeyboard = readRevision('desktop/keyboard-defaults.cjs');
const sourceManifest = readRevision('package.json');
const sourceSnapshot = JSON.parse(readRevision('docs/keymap-source-snapshot-086.json'));
const sourceStatus = JSON.parse(readRevision('docs/feature-status.json'));
if (sourceSnapshot.summary.denominator !== 400 || sourceSnapshot.rows.length !== 400 ||
    sourceSnapshot.sourceSha256.keyboard !== sha256(sourceKeyboard) ||
    sourceSnapshot.sourceSha256.manifest !== sha256(sourceManifest)) {
  throw Error('The pinned source keymap snapshot does not match its source files.');
}

const keyboardModule = { exports: {} };
vm.runInNewContext(sourceKeyboard, { module: keyboardModule,
  require(name) {
    if (name !== './editor-input.cjs') throw Error('Unexpected source keyboard dependency.');
    return { cloneCaretContext: 'rocketbrain.editor.cloneCaret' };
  }
}, { filename: 'desktop/keyboard-defaults.cjs' });
const keyboardPatch = keyboardModule.exports.patchKeyboardDefaults(
  'this._resolveKeybindingItems(Ut.getDefaultKeybindings(),!0)', { compiled: true });
const workbench = read('resources/app/out/vs/workbench/workbench.desktop.main.js');
const workbenchText = workbench.toString('utf8');
if (workbenchText.split(keyboardPatch).length !== 2) {
  throw Error('The installed Workbench does not contain exactly one pinned default-keymap patch.');
}
const mouseMarkers = [
  'rocketbrainGestureStart:!this._isActive',
  'input.middleButton && input.shiftKey && !input.ctrlKey',
  'input.leftButton && input.rocketbrainGestureStart !== undefined',
  'this._rocketbrainOtherRectangles',
  'this.rocketbrainCaretContext=e.createKey("rocketbrain.editor.cloneCaret",!1)'
];
for (const marker of mouseMarkers) {
  if (!workbenchText.includes(marker)) throw Error(`Installed mouse/gesture patch marker is absent: ${marker}`);
}

const packageManifestBytes = read('resources/app/extensions/rocketbrain/package.json');
const packageManifest = JSON.parse(packageManifestBytes.toString('utf8'));
const product = JSON.parse(read('resources/app/product.json').toString('utf8'));
const pinnedManifest = JSON.parse(sourceManifest);
const receipt = sourceStatus.desktop01230SourceRound?.isolatedPackage;
if (product.rocketbrainDesktop?.version !== '0.123.0' ||
    product.rocketbrainDesktop?.extensionVersion !== pinnedManifest.version ||
    packageManifest.version !== pinnedManifest.version ||
    sha256(workbench) !== receipt?.workbenchSha256 ||
    sha256(packageManifestBytes) !== receipt?.installedManifestSha256) {
  throw Error('The isolated package does not match the recorded 0.123.0 receipt.');
}
const sourceBindings = pinnedManifest.contributes.keybindings || [];
const installedBindings = packageManifest.contributes?.keybindings || [];
const key = binding => JSON.stringify([binding.key, binding.command, binding.when || '']);
const sourceSet = new Set(sourceBindings.map(key));
const installedSet = new Set(installedBindings.map(key));
if (installedBindings.some(binding => !sourceSet.has(key(binding)))) {
  throw Error('The installed extension has an unexpected keybinding.');
}

const states = {
  'desktop-binding-declared': 'installed-workbench-keymap-exact',
  'desktop-digit-family-declared': 'installed-workbench-keymap-exact',
  'desktop-gesture-gated-binding-declared': 'installed-workbench-keymap-exact',
  'retained-extension-binding-declared': 'installed-extension-rule-present',
  'mouse-patch-present-input-unverified': 'installed-mouse-patch-markers-present',
  'pinned-native-default-declared': 'native-key-registration-source-only',
  'pinned-native-registration-key-mismatch': 'native-command-differs-from-ledger',
  'native-command-retained-key-unverified': 'native-key-registration-unresolved'
};
const rows = sourceSnapshot.rows.map(row => {
  const installedStaticState = states[row.state];
  if (!installedStaticState) throw Error(`Unreviewed source keymap class: ${row.state}`);
  if (row.state === 'retained-extension-binding-declared' &&
      !row.matchedRoutes.every(route => installedSet.has(key(route)))) {
    throw Error(`The installed manifest omits selected ${row.product} binding ${row.id}.`);
  }
  return { id: row.id, product: row.product, key: row.key, action: row.action,
    sourceState: row.state, installedStaticState,
    installedInputAndOutcomeVerified: false, originalPairedOutcomeVerified: false };
});
const counts = Object.fromEntries([...new Set(rows.map(row => row.installedStaticState))].sort()
  .map(state => [state, rows.filter(row => row.installedStaticState === state).length]));
const byProductKey = new Map();
for (const row of rows) {
  const key = `${row.product}:${row.key}`;
  byProductKey.set(key, [...(byProductKey.get(key) || []), row]);
}
const sharedInputGroups = [...byProductKey].filter(([, group]) => group.length > 1 &&
  new Set(group.map(row => row.action)).size > 1).map(([input, group]) => ({
  input, ids: group.map(row => row.id), contextOutcome: 'not-replayed'
}));
const removed = sourceBindings.filter(binding => !installedSet.has(key(binding)));
const report = {
  asOf: '2026-12-06', sourceRevision,
  installedProduct: 'Rocketbrain Desktop 0.123.0 / extension 0.274.0',
  unit: '400 selected Windows key/action pairs; not the full IDEA/DataGrip default keymap',
  evidence: { workbenchSha256: sha256(workbench), installedManifestSha256: sha256(packageManifestBytes),
    exactKeyboardPatchBytes: Buffer.byteLength(keyboardPatch), exactKeyboardPatchOccurrences: 1,
    installedMouseMarkers: mouseMarkers.length,
    sourceManifestKeybindings: sourceBindings.length,
    installedManifestKeybindings: installedBindings.length,
    removedSourceBindings: removed.length,
    removedOldProfileBindings: removed.filter(binding =>
      binding.when?.includes('rocketbrain.keyboardProfile.enabled')).length },
  summary: { selectedRows: rows.length, products: sourceSnapshot.summary.products,
    installedStaticStates: counts, sharedInputGroups: sharedInputGroups.length,
    installedInputAndOutcomeVerified: 0,
    originalPairedOutcomeVerified: 0 },
  limits: 'Exact embedded bytes and manifest entries prove packaging only. Native defaults, context precedence, pressed-key results, popup flows and original-product parity require installed input.',
  sharedInputGroups,
  rows
};
if (rows.length !== 400 || counts['installed-workbench-keymap-exact'] !== 326 ||
    counts['installed-extension-rule-present'] !== 4 ||
    counts['installed-mouse-patch-markers-present'] !== 8 ||
    counts['native-key-registration-source-only'] !== 40 ||
    counts['native-command-differs-from-ledger'] !== 4 ||
    counts['native-key-registration-unresolved'] !== 18 || sharedInputGroups.length !== 16) {
  throw Error('The selected keymap package classification changed.');
}
const serialized = JSON.stringify(report, null, 2) + '\n';
if (args.includes('--check')) {
  if (fs.readFileSync(output, 'utf8') !== serialized) throw Error('Installed keymap audit report is stale.');
} else {
  fs.writeFileSync(output, serialized);
}
console.log(JSON.stringify(report.summary));
