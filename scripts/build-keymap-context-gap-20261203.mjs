import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'docs/keymap-context-gap-20261203.json');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const source = JSON.parse(read('docs/keymap-complete-scope-audit-20261202.json'));
const summary = JSON.parse(read('docs/keymap-current-audit-20261202.json'));
const desktopLines = read('desktop/keyboard-defaults.cjs').split(/\r?\n/);
const workbenchLines = read('desktop/workbench/rocketbrainTitlebar.ts').split(/\r?\n/);
const resultsLines = read('src/ui/results.js').split(/\r?\n/);
const manifest = JSON.parse(read('package.json'));
const packageLines = read('package.json').split(/\r?\n/);
const lower = value => value.toLowerCase();

function sourceLine(file, needle) {
  const lines = file === 'desktop/keyboard-defaults.cjs' ? desktopLines :
    file === 'desktop/workbench/rocketbrainTitlebar.ts' ? workbenchLines :
      file === 'src/ui/results.js' ? resultsLines : packageLines;
  const found = lines.findIndex(line => line.includes(needle));
  if (found < 0) throw Error('The audited source route changed: ' + file + ' / ' + needle);
  return { file, line: found + 1, marker: needle };
}

const ownedRoute = {
  'KX-I-002': sourceLine('desktop/keyboard-defaults.cjs', "['ctrl+alt+c', 'rocketbrain.java.extractConstant', javaExtraction]"),
  'KX-I-003': sourceLine('desktop/keyboard-defaults.cjs', "['ctrl+h', 'rocketbrain.java.typeHierarchy', javaHierarchy]"),
  'KX-I-005': sourceLine('desktop/keyboard-defaults.cjs', "['ctrl+alt+h', 'rocketbrain.java.callHierarchy', javaHierarchy]"),
  'KX-I-006': sourceLine('desktop/keyboard-defaults.cjs', "['ctrl+shift+f10', 'rocketbrain.java.runTestAtContext', javaContextLaunch]"),
  'KX-D-001': sourceLine('desktop/keyboard-defaults.cjs', "['ctrl+alt+shift+g', 'rocketbrain.db.explorer.copyDdl'"),
  'KX-D-002': sourceLine('desktop/keyboard-defaults.cjs', "['ctrl+alt+shift+b', 'rocketbrain.db.explorer.ddlToConsole', liveTable"),
  'KX-D-004': sourceLine('package.json', '"command": "rocketbrain.db.explorer.diagram", "key": "ctrl+alt+shift+u"'),
  'KX-D-005': sourceLine('package.json', '"command": "rocketbrain.db.explorer.diagramPopup", "key": "ctrl+alt+u"'),
  'KX-D-006': sourceLine('desktop/keyboard-defaults.cjs', "['ctrl+shift+f5', 'rocketbrain.db.explorer.forceRefresh'"),
  'KX-D-007': sourceLine('src/ui/results.js', "if (key === 'delete') action = () => row?.querySelector('button[aria-label^=\"Delete \"]')?.click()"),
  'KX-D-008': sourceLine('src/ui/results.js', "else if (key === 'y') action = () => row?.querySelector('button[aria-label^=\"Delete \"]')?.click()"),
  'KX-D-009': sourceLine('src/ui/results.js', "else if (key === 'arrowup') action = () => { if (!$('browse-pagination').hidden) $('page-previous').click(); }"),
  'KX-D-010': sourceLine('src/ui/results.js', "else if (key === 'arrowdown') action = () => { if (!$('browse-pagination').hidden) $('page-next').click(); }"),
  'KX-D-012': sourceLine('desktop/keyboard-defaults.cjs', "['ctrl+d', 'rocketbrain.connections.duplicateSelectedSource', savedSource]"),
  'KX-D-019': sourceLine('src/ui/results.js', "else if (key === 'f4' && !event.shiftKey) action = () => {"),
  'KX-D-023': sourceLine('desktop/keyboard-defaults.cjs', "['ctrl+\`', 'rocketbrain.desktop.quickSwitchScheme'")
};
const boundedContext = {
  'KX-I-002': 'Focused writable Java file with a selection in a trusted IntelliJ workspace; original dialog and installed outcome remain unverified.',
  'KX-I-003': 'Focused trusted Java file in IntelliJ mode; Project tree selection and Hierarchy tool-window parity remain unverified.',
  'KX-I-005': 'Focused trusted Java file in IntelliJ mode; field and Project tree selection and Hierarchy tool-window parity remain unverified.',
  'KX-I-006': 'Focused Java file test context only; Structure and Project tree selection are not routed by this key.',
  'KX-D-001': 'MySQL-family Database Explorer with a selected saved source or live table; other object kinds remain unverified.',
  'KX-D-002': 'MySQL-family Database Explorer with a selected live table only; the observed source-node input had no visible effect.',
  'KX-D-006': 'MySQL-family Database Explorer with a selected data source; installed behavior is not inferred from the source key.',
  'KX-D-012': 'One saved data source selected in Database Explorer or Connections; clone review remains a separate action.'
};

const desktopBindings = desktopLines.flatMap((line, index) => {
  const match = /^\s*\['([^']+)',\s*'([^']+)'/.exec(line);
  return match ? [{ key: match[1], command: match[2], file: 'desktop/keyboard-defaults.cjs', line: index + 1 }] : [];
});
const extensionBindings = (manifest.contributes?.keybindings || []).map(item => ({
  key: item.key, command: item.command, when: item.when, file: 'package.json'
}));
if (source.candidates.length !== 34 || summary.rows.length !== 400 || summary.supplemental.length !== 33) {
  throw Error('The audited official candidate or historical selected set changed.');
}

const candidates = source.candidates.map(candidate => {
  const sameKeyOwnedBindings = [...desktopBindings, ...extensionBindings]
    .filter(binding => lower(binding.key) === lower(candidate.key))
    .map(({ key, command, when, file, line }) => ({ key, command, ...(when && { when }), file, ...(line && { line }) }));
  return {
    id: candidate.id, product: candidate.product, key: candidate.key, action: candidate.action,
    context: candidate.context, condition: candidate.condition, officialUrl: candidate.officialUrl,
    selected400SameKey: candidate.selected400SameKey,
    targetContextOwnedRoute: ownedRoute[candidate.id]
      ? 'located-in-source-bounded-context' : 'not-located-in-inspected-owned-routes',
    ...(ownedRoute[candidate.id] && { route: ownedRoute[candidate.id] }),
    ...(boundedContext[candidate.id] && { boundedContext: boundedContext[candidate.id] }),
    sameKeyOwnedBindings,
    originalInstalledResult: 'not-observed', currentInstalledResult: 'not-replayed',
    pairedSameConditions: 'not-observed'
  };
});
const existingIds = new Set(candidates.map(item => item.id));
if (Object.keys(ownedRoute).length !== 16 || Object.keys(ownedRoute).some(id => !existingIds.has(id)) ||
    Object.keys(boundedContext).some(id => !ownedRoute[id])) {
  throw Error('A source route no longer matches the official candidate list.');
}

const ideaKeymap = 'https://www.jetbrains.com/help/idea/2026.3/settings-keymap.html';
const datagripKeymap = 'https://www.jetbrains.com/help/datagrip/2026.3/settings-keymap.html';
const dataEditor = 'https://www.jetbrains.com/help/datagrip/2026.3/data-editor-and-viewer.html?keymap=primary_default_for_windows';
const filterHelp = 'https://www.jetbrains.com/help/datagrip/2026.3/tables-filter.html?keymap=primary_default_for_windows';
const contextInputs = [
  ['KC-I-001', 'idea', 'Settings > Keymap action tree', 'Ctrl+NumPad +', 'Expand all actions', ideaKeymap, 'located-in-source-bounded-context'],
  ['KC-I-002', 'idea', 'Settings > Keymap action tree', 'Ctrl+NumPad -', 'Collapse all actions', ideaKeymap, 'located-in-source-bounded-context'],
  ['KC-I-003', 'idea', 'Settings > Keymap selected action', 'Enter', 'Edit shortcut', ideaKeymap, 'located-in-source-bounded-context'],
  ['KC-D-001', 'datagrip', 'Settings > Keymap action tree', 'Ctrl+NumPad +', 'Expand all actions', datagripKeymap, 'located-in-source-bounded-context'],
  ['KC-D-002', 'datagrip', 'Settings > Keymap action tree', 'Ctrl+NumPad -', 'Collapse all actions', datagripKeymap, 'located-in-source-bounded-context'],
  ['KC-D-003', 'datagrip', 'Settings > Keymap selected action', 'Enter', 'Edit shortcut', datagripKeymap, 'located-in-source-bounded-context'],
  ['KC-D-004', 'datagrip', 'Editable data grid', 'Alt+Insert', 'Add row', dataEditor, 'located-in-source-bounded-context'],
  ['KC-D-005', 'datagrip', 'Data grid filter and search', 'Ctrl+Alt+Shift+F', 'Show Filter or Full-Text Search depending on context', filterHelp, 'original-document-context-conflict-unresolved'],
  ['KC-D-006', 'datagrip', 'Editable data grid cell', 'Enter', 'Start cell edit', dataEditor, 'located-in-source-bounded-context']
].map(([id, product, context, key, action, officialUrl, sourceState]) => ({
  id, product, context, key, action, officialUrl, sourceState,
  ...(['KC-I-001', 'KC-D-001'].includes(id) && { route:
    sourceLine('desktop/workbench/rocketbrainTitlebar.ts', "event.code === 'NumpadAdd'") }),
  ...(['KC-I-002', 'KC-D-002'].includes(id) && { route:
    sourceLine('desktop/workbench/rocketbrainTitlebar.ts', "event.code === 'NumpadSubtract'") }),
  ...(['KC-I-003', 'KC-D-003'].includes(id) && { route:
    sourceLine('desktop/workbench/rocketbrainTitlebar.ts', "event.key === 'Enter' || (event.key === ' ' && isCategory)") }),
  ...(['KC-I-001', 'KC-I-002', 'KC-I-003', 'KC-D-001', 'KC-D-002', 'KC-D-003'].includes(id) && {
    boundedContext: 'Focused Settings > Keymap action tree; selected action Enter opens the existing keyboard shortcut editor. Source and headless tests only; original and installed behavior are not paired.' }),
  ...(id === 'KC-D-004' && { route: sourceLine('src/ui/results.js', "else if (key === 'insert') action = () => {") }),
  ...(id === 'KC-D-005' && { rocketbrainGlobalRoute:
    sourceLine('desktop/keyboard-defaults.cjs', "['ctrl+alt+shift+f', 'rocketbrain.db.searchRows'"),
    secondOfficialUrl: dataEditor }),
  ...(id === 'KC-D-006' && { route: sourceLine('src/ui/results.js', "td.onkeydown = event => {") }),
  originalInstalledResult: 'not-observed', currentInstalledResult: 'not-replayed',
  pairedSameConditions: 'not-observed'
}));
const report = {
  asOf: '2026-12-06',
  unit: 'product + physical input + action + focus/selection context',
  scope: 'official Windows summary selected set plus documented outside-summary and additional context inputs',
  fullInstalledDefaultKeymapDenominator: null,
  reasonDenominatorUnknown: 'Both official summary pages direct readers to Settings > Keymap for all shortcuts; that installed list has not been enumerated.',
  sourceInputs: [
    'docs/keymap-current-audit-20261202.json',
    'docs/keymap-complete-scope-audit-20261202.json',
    'docs/keymap-scope-followup-20261202.md',
    'desktop/keyboard-defaults.cjs', 'desktop/workbench/rocketbrainTitlebar.ts', 'package.json', 'src/ui/results.js'
  ],
  counts: {
    selectedOfficialSummaryRows: summary.rows.length,
    selectedSummaryHistoricalLinked: summary.counts.originalClaimedLinked,
    selectedSummaryCurrentInstalledFullyReplayed: summary.counts.latestDesktopOpenedScreenAndOutcomeVerified,
    selectedSummaryOriginalPaired: summary.counts.originalProductContextParityVerified,
    outsideSummaryOfficialCandidates: candidates.length,
    outsideSummaryTargetContextOwnedRouteLocated: candidates.filter(item => item.targetContextOwnedRoute === 'located-in-source-bounded-context').length,
    outsideSummaryTargetContextRouteNotLocatedInInspectedOwnedSurfaces: candidates.filter(item => item.targetContextOwnedRoute !== 'located-in-source-bounded-context').length,
    additionalDocumentedContextInputs: contextInputs.length,
    additionalContextOwnedRouteLocated: contextInputs.filter(item => item.sourceState === 'located-in-source-bounded-context').length,
    additionalContextSettingsPagePresentKeyRouteUnlocated: contextInputs.filter(item => item.sourceState === 'settings-page-present-key-route-unlocated').length,
    additionalContextOfficialConflictUnresolved: contextInputs.filter(item => item.sourceState === 'original-document-context-conflict-unresolved').length,
    latestInstalledReplaysOfTheseAdditionalRows: 0,
    originalSameConditionPairsOfTheseAdditionalRows: 0
  },
  caveat: 'An owned route in source is not installed input or behavioral parity. An unlocated route is an inspected-surface gap, not proof about every Code OSS inherited command.',
  candidates, contextInputs
};
const serialized = JSON.stringify(report, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(output, 'utf8') !== serialized) throw Error('Keymap context gap report is stale.');
  console.log('Keymap context gap report valid: 34 official candidates, 9 additional contexts.');
} else {
  fs.writeFileSync(output, serialized);
  console.log('Wrote ' + path.relative(root, output));
}
