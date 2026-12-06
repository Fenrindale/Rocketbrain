import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { patchMouseController, patchMouseHandler, patchCaretKeys } = require('../desktop/editor-input.cjs');
const baseline = process.argv.includes('--baseline');
const baselineRevision = '3b3c37355b6416b2654cb473cac65af65c436759';
const read = name => baseline ? execFileSync('git', ['show', `${baselineRevision}:${name}`],
  { cwd: root, encoding: 'utf8' }) : fs.readFileSync(path.join(root, name), 'utf8');
const keyboardSource = read('desktop/keyboard-defaults.cjs');
const patchModule = { exports: {} };
vm.runInNewContext(keyboardSource, {
  module: patchModule,
  require: name => {
    if (name !== './editor-input.cjs') throw Error('Unexpected keyboard module dependency: ' + name);
    return require('../desktop/editor-input.cjs');
  }
}, { filename: 'desktop/keyboard-defaults.cjs' });
const { patchKeyboardDefaults } = patchModule.exports;
const ledger = JSON.parse(read('docs/windows-keymap-audit.json'));
const pinnedNative = baseline ? [] : JSON.parse(read('docs/pinned-native-keybindings-121.json')).rows;
const pinnedNativeById = new Map(pinnedNative.map(row => [`${row.product}:${row.id}`, row]));
const boundedNativeOverrides = new Set(['I043', 'I061', 'D041', 'D059']);
const verifiedNativeProductOverrides = new Set(['I020', 'I021', 'D017', 'D018', 'I095']);
if (pinnedNativeById.size !== pinnedNative.length) {
  throw Error('The pinned native keybinding evidence has duplicate row IDs.');
}
const manifestSource = read('package.json');
const manifest = JSON.parse(manifestSource);
const rows = [...ledger.rows.idea.map(row => ({ ...row, product: 'idea' })),
  ...ledger.rows.datagrip.map(row => ({ ...row, product: 'datagrip' }))];
if (new Set(rows.map(row => `${row.product}:${row.id}`)).size !== rows.length) {
  throw Error('The selected Windows keymap ledger contains duplicate row identifiers.');
}
const output = path.join(root, baseline ? 'docs/keymap-source-snapshot-083.json' : 'docs/keymap-source-snapshot-086.json');

// The historical ledger names an action. These rows now reach it through a
// Desktop command with its own UI. Keep the old ledger command for provenance.
const commandDrift = Object.freeze({
  I003: ['rocketbrain.desktop.focusProjectToolWindow'],
  I009: ['rocketbrain.desktop.settingsDialog'],
  D008: ['rocketbrain.desktop.settingsDialog'],
  I015: ['rocketbrain.desktop.vcsOperationsPopup'],
  D014: ['rocketbrain.desktop.vcsOperationsPopup'],
  I136: ['rocketbrain.desktop.searchEverywhereDialog'],
  D132: ['rocketbrain.desktop.searchEverywhereDialog'],
  I152: ['rocketbrain.desktop.pickRunConfiguration'],
  I171: ['workbench.view.extension.rocketbrain-java-run'],
  I126: ['workbench.view.extension.rocketbrain-find-panel'],
  I138: ['rocketbrain.desktop.searchEverywhereDialog'],
  I172: ['workbench.view.extension.rocketbrain-java-debug'],
  I183: ['rocketbrain.vcs.commit.show'],
  I189: ['rocketbrain.vcs.log.show'],
  I190: ['rocketbrain.vcs.commit.show']
});
const currentOnlyDrift = Object.freeze({
  I100: ['rocketbrain.editor.quickDocumentation'],
  I133: ['rocketbrain.desktop.findInFilesDialog'],
  I134: ['rocketbrain.desktop.replaceInFilesDialog'],
  D129: ['rocketbrain.desktop.findInFilesDialog'],
  D130: ['rocketbrain.desktop.replaceInFilesDialog']
});
const directionalCommands = Object.freeze({
  I101: ['rocketbrain.java.moveStatementUp'], I102: ['rocketbrain.java.moveStatementDown'],
  I103: ['rocketbrain.java.moveElementLeft'], I104: ['rocketbrain.java.moveElementRight']
});
// These rows share one command ID. The argument chooses the documented action;
// a matching key and command without it would be a false positive.
const commandArgumentContracts = Object.freeze({
  I136: { tab: 'files' }, I138: { tab: 'symbols' }, D132: { tab: 'files' }
});

function keyParts(value) {
  if (value === 'Double Ctrl + Up') return ['ctrl+up'];
  if (value === 'Double Ctrl + Down') return ['ctrl+down'];
  if (value === 'Double Ctrl') return ['ctrl ctrl'];
  if (value === 'Double Shift') return ['shift shift'];
  const normalized = value.toLowerCase().replace(/numpad \+/g, 'numpad_add')
    .replace(/numpad -/g, 'numpad_subtract').replace(/page up/g, 'pageup')
    .replace(/page down/g, 'pagedown').replace(/comma/g, ',');
  return normalized.includes('[digit]') ? Array.from({ length: 10 }, (_, digit) =>
    normalized.replace('[digit]', String(digit))) : [normalized];
}

function commands(row) {
  if (!baseline && currentOnlyDrift[row.id]) return currentOnlyDrift[row.id];
  if (commandDrift[row.id]) return commandDrift[row.id];
  if (directionalCommands[row.id]) return directionalCommands[row.id];
  if (row.command.includes('[0–9]')) return Array.from({ length: 10 }, (_, digit) =>
    row.command.replace('[0–9]', String(digit)));
  return row.command.split(' / ').map(command => command.trim());
}

function keybinding(label) { return { label, equals(other) { return label === other?.label; } }; }
const resolver = patchKeyboardDefaults('this._resolveKeybindingItems(KeybindingsRegistry.getDefaultKeybindings(), true)');
function effectiveDefaults(incoming) {
  return vm.runInNewContext(resolver, {
    _resolveKeybindingItems: entries => entries,
    KeybindingsRegistry: { getDefaultKeybindings: () => incoming },
    KeybindingParser: { parseKeybinding: keybinding },
    ContextKeyExpr: { deserialize: clause => ({ serialize: () => clause }) }
  });
}
const desktop = effectiveDefaults([]).map(item => ({
  key: item.keybinding.label, command: item.command, when: item.when?.serialize() || '',
  weight1: item.weight1,
  ...(item.commandArgs !== undefined && { commandArgs: item.commandArgs }), source: 'desktop'
}));
const extensionIncoming = (manifest.contributes.keybindings || []).map(item => ({
  keybinding: keybinding(item.key), command: item.command,
  when: { serialize: () => item.when || '' }, extensionId: `${manifest.publisher}.${manifest.name}`
}));
const extensions = effectiveDefaults(extensionIncoming).filter(item => item.extensionId).map(item => ({
  key: item.keybinding.label, command: item.command, when: item.when?.serialize() || '', source: 'manifest'
}));

const productMode = { idea: 'intellij', datagrip: 'datagrip' };
function contextCompatible(item, product) {
  // This exclusion removes only one Java editor case from a shared command.
  // It is not a positive IntelliJ-only scope.
  if (item.when.includes('!(rocketbrain.workspaceMode == intellij')) return true;
  const modes = [...item.when.matchAll(/rocketbrain\.workspaceMode == (intellij|datagrip)/g)].map(match => match[1]);
  return !modes.length || modes.includes(productMode[product]);
}
function actionRoute(row) {
  const keys = keyParts(row.key), expected = commands(row);
  const available = [...desktop, ...extensions].filter(item => keys.includes(item.key) && contextCompatible(item, row.product));
  const argumentContract = commandArgumentContracts[row.id];
  const found = expected.flatMap(command => available.filter(item => item.command === command &&
    (!argumentContract || JSON.stringify(item.commandArgs) === JSON.stringify(argumentContract))));
  return { keys, expected, available, found,
    missing: expected.filter(command => !found.some(item => item.command === command)) };
}

// Synthetic native registry entries prove only that the Desktop filter would
// preserve that command. They do not prove that Code OSS binds this key.
function nativeFilterAllows(key, command) {
  const candidate = { keybinding: keybinding(key), command, auditNativeCandidate: true };
  return effectiveDefaults([candidate]).includes(candidate);
}
const editorInputSource = read('desktop/editor-input.cjs');
const mousePatch = ['patchMouseController', 'patchMouseHandler', 'patchCaretKeys'].every(name =>
  read('desktop/patch-workbench.cjs').includes(name)) &&
  ['input.middleButton && input.shiftKey', 'input.leftButton && input.rocketbrainGestureStart',
    'input.shiftKey && !input.ctrlKey', '!input.shiftKey && !input.ctrlKey',
    'input.shiftKey && input.ctrlKey'].every(marker => editorInputSource.includes(marker)) &&
  [patchMouseController, patchMouseHandler, patchCaretKeys].every(value => typeof value === 'function');

const resultRows = rows.map(row => {
  const route = actionRoute(row);
  const gesture = row.key.includes('Click');
  let state;
  if (gesture) state = mousePatch ? 'mouse-patch-present-input-unverified' : 'mouse-patch-unlocated';
  else if (!route.missing.length && route.found.length) {
    state = row.key.includes('[digit]') ? 'desktop-digit-family-declared' :
      row.key.startsWith('Double Ctrl +') ? 'desktop-gesture-gated-binding-declared' :
        route.found.every(item => item.source === 'manifest') ? 'retained-extension-binding-declared' :
          'desktop-binding-declared';
    if (row.key.startsWith('Double Ctrl +') &&
      !route.found.every(item => item.when.includes('rocketbrain.editor.cloneCaret'))) {
      state = 'gesture-gate-unlocated';
    }
  } else if (!route.found.length && route.expected.some(command =>
    route.keys.some(key => nativeFilterAllows(key, command)))) {
    state = 'native-command-retained-key-unverified';
  } else state = route.found.length ? 'partial-command-route' : 'source-route-unlocated';
  const nativeEvidence = pinnedNativeById.get(`${row.product}:${row.id}`);
  if (nativeEvidence) {
    const override = !baseline && boundedNativeOverrides.has(row.id);
    const validOverride = override && nativeEvidence.state === 'pinned-native-registration-key-mismatch' &&
      state === 'desktop-binding-declared' && route.found.length === 1 &&
      route.found[0].source === 'desktop' && route.found[0].weight1 > nativeEvidence.nativeWeight1 &&
      route.found[0].when.includes(`rocketbrain.workspaceMode == ${productMode[row.product]}`) &&
      route.found[0].when.includes('isWindows && !accessibilityModeEnabled');
    const productOverride = !baseline && verifiedNativeProductOverrides.has(row.id) &&
      nativeEvidence.productModeOverride;
    const validProductOverride = productOverride &&
      nativeEvidence.state === 'pinned-native-default-declared' &&
      state === 'native-command-retained-key-unverified' && route.found.length === 0 &&
      route.available.length === productOverride.routes &&
      route.available.every(item => item.source === 'desktop' &&
        item.command === productOverride.command && item.weight1 === productOverride.weight1 &&
        item.when.includes('editorTextFocus') && item.when.includes('isWindows') &&
        item.when.includes(`rocketbrain.workspaceMode == ${productMode[row.product]}`));
    if ((!validOverride && !validProductOverride && (state !== 'native-command-retained-key-unverified' || override)) ||
        nativeEvidence.key !== row.key || nativeEvidence.expectedCommand !== route.expected[0] ||
        route.expected.length !== 1 ||
        !['pinned-native-default-declared', 'pinned-native-registration-key-mismatch'].includes(nativeEvidence.state)) {
      throw Error(`Pinned native evidence needs review: ${row.product}:${row.id}`);
    }
    if (validProductOverride) state = 'pinned-native-product-override-declared';
    else if (!validOverride) state = nativeEvidence.state;
  }
  return {
    id: row.id, product: row.product, key: row.key, action: row.action,
    ledgerCommand: row.command, expectedCurrentCommands: route.expected,
    ...((commandDrift[row.id] || (!baseline && currentOnlyDrift[row.id])) && { commandDrift: true }),
    state,
    ...(!baseline && boundedNativeOverrides.has(row.id) && { nativeRegistrationMismatchOverridden: true }),
    ...(!baseline && verifiedNativeProductOverrides.has(row.id) &&
      { nativeDefaultProductOverridden: true }),
    ...(nativeEvidence && { pinnedNativeSource: `${nativeEvidence.sourcePath || nativeEvidence.nativeSourcePath}:` +
      (nativeEvidence.sourceLine || nativeEvidence.nativeSourceLine) }),
    ...(state === 'pinned-native-product-override-declared' && {
      productOverrideRoutes: route.available.map(item => ({ key: item.key, command: item.command,
        weight1: item.weight1, when: item.when,
        ...(item.commandArgs !== undefined && { commandArgs: item.commandArgs }) }))
    }),
    matchedRoutes: route.found.map(item => ({ source: item.source, key: item.key, command: item.command,
      ...(item.weight1 > 0 && { weight1: item.weight1 }),
      ...(item.commandArgs !== undefined && { commandArgs: item.commandArgs }), when: item.when })),
    ...(route.missing.length && { missingCommands: route.missing }),
    ...(route.available.length && { sameKeyRoutes: route.available.length }),
    currentInstalledInputAndOutcome: 'not-replayed', nativePairedOutcome: 'not-observed'
  };
});
const stateCounts = Object.fromEntries([...new Set(resultRows.map(row => row.state))].sort().map(state =>
  [state, resultRows.filter(row => row.state === state).length]));
if (!baseline && (stateCounts['pinned-native-default-declared'] !== 53 ||
    stateCounts['pinned-native-product-override-declared'] !== 5 ||
    (stateCounts['pinned-native-registration-key-mismatch'] || 0) !== 0 ||
    resultRows.filter(row => row.nativeRegistrationMismatchOverridden).length !== 4 ||
    resultRows.filter(row => row.nativeDefaultProductOverridden).length !== 5)) {
  throw Error('Pinned native evidence and bounded product overrides need review.');
}
const summary = {
  denominator: resultRows.length,
  products: Object.fromEntries(['idea', 'datagrip'].map(product =>
    [product, resultRows.filter(row => row.product === product).length])),
  productStates: Object.fromEntries(['idea', 'datagrip'].map(product => [product,
    Object.fromEntries([...new Set(resultRows.filter(row => row.product === product).map(row => row.state))]
      .sort().map(state => [state, resultRows.filter(row => row.product === product && row.state === state).length]))])),
  commandDriftRows: resultRows.filter(row => row.commandDrift).length,
  states: stateCounts,
  currentInstalledInputAndOutcomeVerified: 0,
  nativePairedOutcomeVerified: 0
};
if (summary.denominator !== 400 || summary.products.idea !== 206 || summary.products.datagrip !== 194 ||
    summary.commandDriftRows !== (baseline ? 15 : 20) || resultRows.some(row =>
      row.state === 'partial-command-route' || row.state === 'source-route-unlocated' ||
      row.state === 'mouse-patch-unlocated' || row.state === 'gesture-gate-unlocated')) {
  throw Error('Current keymap routes need review: ' + JSON.stringify({summary, rows: resultRows.filter(row =>
    row.state === 'partial-command-route' || row.state === 'source-route-unlocated' ||
    row.state === 'mouse-patch-unlocated' || row.state === 'gesture-gate-unlocated').map(row => ({
    id: row.id, key: row.key, expected: row.expectedCurrentCommands, state: row.state
  }))}));
}
const report = {
  asOf: baseline ? '2026-12-05' : '2026-12-06', sourceStage: baseline ? '0.83 base' : 'current source candidate',
  sourceRevision: baseline ? baselineRevision : 'current-worktree',
  sourceVersion: manifest.version,
  sourceSha256: {
    keyboard: createHash('sha256').update(keyboardSource).digest('hex'),
    manifest: createHash('sha256').update(manifestSource).digest('hex')
  },
  unit: 'selected product + action + Windows input; not the full installed default keymap',
  sourceFiles: ['docs/windows-keymap-audit.json', ...(!baseline ? ['docs/pinned-native-keybindings-121.json'] : []),
    'desktop/keyboard-defaults.cjs',
    'desktop/editor-input.cjs', 'desktop/patch-workbench.cjs', 'package.json'],
  method: baseline ? 'Evaluate current Desktop default-keybinding patch with an empty registry and actual manifest entries; probe native-command retention with synthetic entries only.' :
    'Evaluate current Desktop default-keybinding patch with an empty registry and actual manifest entries; supplement 62 native rows with pinned Code OSS 1.143.1 source and compiled registration evidence.',
  limits: baseline ? 'A source route is not a pressed key, opened screen, correct action, or original-product parity. Synthetic native entries do not prove key presence or precedence in Code OSS. The old ledger linked/windowsVerified flags are historical only.' :
    'A source route is not a pressed key, opened screen, correct action, or original-product parity. Pinned native declarations prove conditional default registration; four word-key and five clipboard/Java completion product rows have higher-weight Rocketbrain routes in bounded editor contexts. Other host/extension/user precedence and installed input remain unverified. The old ledger linked/windowsVerified flags are historical only.',
  summary, rows: baseline ? resultRows.map(row => ({
    id: row.id, product: row.product, key: row.key, state: row.state,
    ...(row.commandDrift && { commandDrift: true }),
    matchedCommands: [...new Set(row.matchedRoutes.map(route => route.command))]
  })) : resultRows
};
const serialized = JSON.stringify(report, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(output, 'utf8') !== serialized) throw Error('Current keymap source snapshot is stale.');
  console.log(JSON.stringify(summary));
} else {
  fs.writeFileSync(output, serialized);
  console.log(JSON.stringify(summary));
}
