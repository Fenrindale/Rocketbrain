import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseline = JSON.parse(fs.readFileSync(path.join(root,
  'docs/datagrip-data-editor-viewer-control-requirements-20261205.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const workbench = fs.readFileSync(path.join(root, 'desktop/workbench/rocketbrainTitlebar.ts'), 'utf8');
const output = path.join(root, 'docs/datagrip-data-editor-viewer-repo-audit-124.json');

// Short paraphrases of the official 2026.3 settings reference. These are
// documentation contracts, never observations of the installed DataGrip UI.
const contracts = [
  'Page row limit, including an unlimited choice.',
  'Number of rows fetched from the server per chunk.',
  'Number of saved WHERE and ORDER BY filter entries.',
  'Largest binary value loaded into a grid cell.',
  'Rows included in the Ctrl+Q data preview.',
  'A dedicated font for data grids and query results.',
  'Alternating background colors for data rows.',
  'Text or checkbox display and editing of booleans.',
  'Automatic table transpose: never, one record, or always.',
  'Default interpretation of binary values.',
  'Initial local column filtering for newly opened grids.',
  'Immediate completion from other values in the grid column.',
  'Geometry display as WKT or hexadecimal text.',
  'Plain text versus specialized array value editing.',
  'Time zone used to display temporal data.',
  'Initial pagination state for in-editor query results.',
  'Position of pagination: bottom center, left, right, or toolbar.',
  'Visibility of the cell quick actions popup toolbar.',
  'Whether the cell quick actions popup toolbar can be customized.',
  'Decimal punctuation for displayed numbers.',
  'Digit grouping punctuation for displayed numbers.',
  'Displayed spelling of positive or negative infinity.',
  'Displayed spelling of not-a-number values.',
  'Custom number pattern for displayed values.',
  'Default server ORDER BY sorting for table data.',
  'Ascending or descending numeric primary key sorting.',
  'Modifier for adding a column to stacked sorting.',
  'Whether edits are submitted immediately.',
  'Custom datetime or timestamp display format.',
  'Custom datetime or timestamp with time zone display format.',
  'Custom time display format.',
  'Custom time with time zone display format.',
  'Custom date display format.',
  'Time zone used when formatting datetime values.'
];

const direct = {
  1: { key: 'pageSize', evidence: [
    ['src/database-workbench.js', "get('dataEditor.pageSize', 200)"],
    ['src/db/grid.js', 'Page size must be between 1 and 500.']
  ], boundary: 'Only fixed sizes 25–500 for new MySQL/MariaDB table grids; no unlimited setting.' },
  3: { key: 'filterHistorySize', evidence: [
    ['src/results.js', "get?.('dataEditor.filterHistorySize', 20)"],
    ['src/ui/results.js', 'slice(0, dataEditorPreferences.filterHistorySize)']
  ], boundary: 'Current result view history; original persistence and installed behavior are unpaired.' },
  11: { key: 'localFilterByDefault', evidence: [
    ['src/results.js', "get?.('dataEditor.localFilterByDefault', false)"],
    ['src/ui/results.js', 'enabled: dataEditorPreferences.localFilterByDefault']
  ], boundary: 'Default for new grids, using loaded rows; original scope and installed behavior are unpaired.' },
  16: { key: 'inEditorPagingByDefault', evidence: [
    ['desktop/workbench/rocketbrainTitlebar.ts', "key: 'rocketbrain.database.dataEditor.inEditorPagingByDefault'"],
    ['src/results.js', "get?.('dataEditor.inEditorPagingByDefault', false)"],
    ['src/ui/results.js', 'state = { enabled: inEditorResult ? dataEditorPreferences.inEditorPagingByDefault : true,']
  ], boundary: 'Default for new in-editor captured query grids; pages do not fetch additional server rows.' },
  17: { key: 'paginationPosition', evidence: [
    ['desktop/workbench/rocketbrainTitlebar.ts', "key: 'rocketbrain.database.dataEditor.paginationPosition'"],
    ['src/results.js', "get?.('dataEditor.paginationPosition', 'gridBottom')"],
    ['src/ui/results.js', 'function positionPagination() {'],
    ['src/ui/results.css', 'body[data-pagination-position="gridBottomRight"] #browse-pagination']
  ], boundary: 'Four positions for bounded table grids and captured query result pages. Installed same-input behavior remains unverified.' },
  18: { key: 'showQuickActionsPopupToolbar', evidence: [
    ['desktop/workbench/rocketbrainTitlebar.ts', "key: 'rocketbrain.database.dataEditor.showQuickActionsPopupToolbar'"],
    ['src/results.js', "get?.('dataEditor.showQuickActionsPopupToolbar', true)"],
    ['src/ui/results.js', 'if (!dataEditorPreferences.showQuickActionsPopupToolbar || !cell?.isConnected']
  ], boundary: 'Visible toolbar for supported selected cells. Original action inventory and installed presentation are unpaired.' },
  19: { key: 'customizeQuickActionsPopupToolbar', evidence: [
    ['desktop/workbench/rocketbrainTitlebar.ts', "key: 'rocketbrain.database.dataEditor.customizeQuickActionsPopupToolbar'"],
    ['desktop/workbench/rocketbrainTitlebar.ts', "id: 'quick-actions-popup-toolbar'"],
    ['src/results.js', "get?.('dataEditor.customizeQuickActionsPopupToolbar', true)"],
    ['src/ui/results.js', "choice('Customize This Toolbar', () =>"]
  ], boundary: 'Customize entry opens three bounded action toggles. Original user-created groups and installed behavior are unpaired.' },
  25: { key: 'sortViaOrderBy', evidence: [
    ['src/results.js', "get?.('dataEditor.sortViaOrderBy', true)"],
    ['src/ui/results.js', 'if (!local.sortViaOrderBy) {']
  ], boundary: 'Server versus loaded-page sorting for newly opened supported table grids.' },
  28: { key: 'submitChangesImmediately', evidence: [
    ['desktop/workbench/rocketbrainTitlebar.ts', "key: 'rocketbrain.database.dataEditor.submitChangesImmediately'"],
    ['src/results.js', "get?.('dataEditor.submitChangesImmediately', false)"],
    ['src/ui/results.js', 'function submitCompletedCellImmediately(record, previousCount, previousRevision) {']
  ], boundary: 'Opt-in immediate submission only for a completed single-cell edit with no older local draft; other edit operations and installed parity remain unverified.' }
};

const related = {
  9: { evidence: [['src/results.js', '<option value="transpose">'],
    ['src/ui/results.js', "table.className = 'result-transpose';"]],
    boundary: 'Manual Transpose view exists; no automatic open rule in this settings page.' },
  10: { evidence: [['src/ui/results.js', "column.kind === 'binary' ? ['hex', 'base64']"]],
    boundary: 'Binary cell editor offers manual hex/base64 modes; no automatic detection setting.' },
  26: { evidence: [['src/db/grid-sort.js', "direction: 'asc'"],
    ['src/db/grid-sort.js', 'if (!column.primaryKey || plain.has(column.name)) continue;']],
    boundary: 'Primary keys are appended ascending for stable paging; no numeric-key direction choice.' },
  27: { evidence: [['src/ui/results.js', 'Alt+click keeps other sort columns.'],
    ['src/ui/results.js', 'sortTableColumn(active, info.name, event.altKey)']],
    boundary: 'Alt+click stacked sort exists; the modifier is hard-coded, not a setting.' }
};

const highPriority = new Set([1, 9, 16, 17, 18, 19, 25, 27, 28]);
function evidenceFor(entries) {
  return entries.map(([name, anchor]) => {
    const text = fs.readFileSync(path.join(root, name), 'utf8');
    const index = text.indexOf(anchor);
    if (index < 0) throw Error(`Source anchor changed: ${name}: ${anchor}`);
    return { path: name, line: text.slice(0, index).split('\n').length, anchor };
  });
}

if (baseline.rowCount !== 34 || baseline.rows.length !== 34 || contracts.length !== 34 ||
    baseline.candidateGateCells !== 238 || baseline.pairedAcceptedGateCells !== 0) {
  throw Error('The 34-row reference ledger changed; review the mapping.');
}
const formStart = workbench.indexOf("{ id: 'data-editor-viewer'");
const formEnd = workbench.indexOf("{ id: 'sql-format'", formStart);
if (formStart < 0 || formEnd < 0) throw Error('The Data Editor settings form moved.');
const formKeys = [...workbench.slice(formStart, formEnd).matchAll(/key: '([^']+)'/gu)].map(match => match[1]);
const quickPageStart = workbench.indexOf("{ id: 'quick-actions-popup-toolbar'");
const quickPageEnd = workbench.indexOf("{ id: 'quick-lists'", quickPageStart);
if (quickPageStart < 0 || quickPageEnd < 0) throw Error('The quick actions customization page moved.');
const quickPageKeys = [...workbench.slice(quickPageStart, quickPageEnd)
  .matchAll(/key: '([^']+)'/gu)].map(match => match[1]);
const configurationKeys = Object.keys(manifest.contributes.configuration.properties)
  .filter(key => key.startsWith('rocketbrain.database.dataEditor.'));
const expectedKeys = Object.values(direct).map(row => 'rocketbrain.database.dataEditor.' + row.key).sort();
const expectedQuickKeys = ['quickActionRelatedRows', 'quickActionOpenUrl', 'quickActionOpenFile']
  .map(key => 'rocketbrain.database.dataEditor.' + key).sort();
if (JSON.stringify(formKeys.sort()) !== JSON.stringify(expectedKeys) ||
    JSON.stringify(quickPageKeys.sort()) !== JSON.stringify(expectedQuickKeys) ||
    JSON.stringify(configurationKeys.sort()) !== JSON.stringify([...expectedKeys, ...expectedQuickKeys].sort())) {
  throw Error('The Data Editor form or declared configuration changed; re-audit all rows.');
}

const rows = baseline.rows.map((row, index) => {
  const number = index + 1;
  if (row.id !== `DG-DV-${String(number).padStart(3, '0')}`) throw Error('Reference row order changed.');
  const match = direct[number] || related[number];
  return {
    id: row.id, referenceSection: row.referenceSection, referenceLabel: row.referenceLabel,
    officialBehavior: contracts[index], officialEvidence: baseline.referenceUrl,
    sourceAssessment: direct[number] ? 'bounded-setting-and-runtime' :
      related[number] ? 'related-runtime-without-equivalent-setting' : 'no-matched-data-editor-route-in-reviewed-source',
    ...(direct[number] && { setting: 'rocketbrain.database.dataEditor.' + direct[number].key }),
    evidence: match ? evidenceFor(match.evidence) : [],
    boundary: match?.boundary || 'No corresponding setting or equivalent grid route was found in the reviewed repository paths.',
    reviewPriority: highPriority.has(number) ? 'P0' : 'P1',
    originalInstalledObserved: false, rocketbrainInstalledObserved: false,
    pairedSameInputAccepted: false
  };
});
const counts = Object.fromEntries([...new Set(rows.map(row => row.sourceAssessment))].sort()
  .map(status => [status, rows.filter(row => row.sourceAssessment === status).length]));
const report = {
  asOf: '2026-12-06', product: 'DataGrip 2026.3', reviewedIntegrationRevision: '013e2174',
  officialReference: baseline.referenceUrl, referenceLedger: 'docs/datagrip-data-editor-viewer-control-requirements-20261205.json',
  reviewedRepositoryPaths: ['desktop/workbench/rocketbrainTitlebar.ts', 'package.json',
    'src/database-workbench.js', 'src/results.js', 'src/ui/results.js', 'src/ui/results.css',
    'src/db/grid.js', 'src/db/grid-sort.js'],
  assessmentMeaning: 'Source-route inventory only. An empty evidence list is a scoped search result, not proof that the full product capability is absent.',
  summary: { rows: rows.length, sourceAssessments: counts, pairedAcceptedGateCells: 0, pairedCandidateGateCells: 238 },
  rows
};
const serialized = JSON.stringify(report, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(output, 'utf8') !== serialized) throw Error('Data Editor repo audit is stale.');
} else fs.writeFileSync(output, serialized);
console.log(JSON.stringify(report.summary));
