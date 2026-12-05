import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const capturePath = 'docs/datagrip-ui-reference-controls-20261203.json';
const sourcePath = 'desktop/workbench/rocketbrainTitlebar.ts';
const outputPath = 'docs/datagrip-data-editor-viewer-control-requirements-20261205.json';
const readJson = relative => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
const capture = readJson(capturePath);
const page = capture.pages.find(item => item.slug === 'settings-tools-database-data-views');
assert(page && page.title === 'Data Editor and Viewer', 'The frozen official Data Editor and Viewer page is missing.');
assert.equal(page.rows.length, 34, 'Reconcile changed official table rows before assigning control IDs.');
assert.equal(page.tableRows, 34);

const source = fs.readFileSync(path.join(root, sourcePath), 'utf8');
const start = source.indexOf("{ id: 'data-editor-viewer', path: ['Database', 'Data Editor and Viewer'], fields: [");
assert(start >= 0, 'The current Data Editor and Viewer settings form was not found.');
const formEnd = source.indexOf('], note:', start);
assert(formEnd > start, 'The current Data Editor and Viewer settings form could not be bounded.');
const formKeys = [...source.slice(start, formEnd).matchAll(/\bkey:\s*'([^']+)'/g)].map(match => match[1]);
const scopedEntries = new Map([
  ['Limit page size to', 'rocketbrain.database.dataEditor.pageSize'],
  ['Enable paging in in-editor results by default', 'rocketbrain.database.dataEditor.inEditorPagingByDefault'],
  ['Position of the grid pagination control', 'rocketbrain.database.dataEditor.paginationPosition'],
  ['Filter history size', 'rocketbrain.database.dataEditor.filterHistorySize'],
  ['Enable local filter by default', 'rocketbrain.database.dataEditor.localFilterByDefault'],
  ['Sort via ORDER BY', 'rocketbrain.database.dataEditor.sortViaOrderBy'],
  ['Submit changes immediately', 'rocketbrain.database.dataEditor.submitChangesImmediately'],
  ['Show quick actions popup toolbar for grid cells', 'rocketbrain.database.dataEditor.showQuickActionsPopupToolbar'],
  ['Enable customization of the quick actions popup toolbar', 'rocketbrain.database.dataEditor.customizeQuickActionsPopupToolbar']
]);
assert.deepEqual(formKeys, [...scopedEntries.values()], 'Review the source route mapping after changing the settings form.');

const gateNames = [
  'entryPoint', 'enabledConditions', 'dialogOrPopup', 'inputAndCancel',
  'errorOutcome', 'successOutcome', 'restartOrPersistence'
];
const rows = page.rows.map((row, index) => ({
  id: `DG-DV-${String(index + 1).padStart(3, '0')}`,
  referenceTable: row.table,
  referenceRow: row.row,
  referenceSection: row.section,
  referenceLabel: row.label,
  evidenceLevel: 'official-reference-table-label-only',
  controlType: 'unknown',
  behavior: 'unknown-until-original-input',
  currentSourceEntry: scopedEntries.has(row.label)
    ? {
        status: 'possible-bounded-correspondence',
        path: sourcePath,
        setting: scopedEntries.get(row.label),
        note: 'A bounded local setting and runtime effect exist; exact original options, persistence and installed behavior have not been paired.'
      }
    : {
        status: 'not-linked-in-current-settings-form',
        path: sourcePath,
        setting: null,
        note: 'This scoped form check is not a whole-repository implementation verdict.'
      },
  originalInstalledObservation: 'not-observed',
  rocketbrainInstalledObservation: 'not-observed',
  pairedAcceptanceGates: Object.fromEntries(gateNames.map(name => [name, 'pending']))
}));
const ledger = {
  schemaVersion: 1,
  asOf: '2026-12-06',
  product: 'DataGrip 2026.3',
  referencePage: 'Data Editor and Viewer',
  referenceUrl: page.officialUrl,
  referenceHtmlSha256: page.officialHtmlSha256,
  sourceCapture: capturePath,
  sourceRouteScope: sourcePath,
  baselineContextIds: ['DG-059', 'DG-067', 'DG-068'],
  interpretation: 'Each row is an official reference table label, not proof of an actionable control or its behavior.',
  countedInCanonicalP0ScreenGates: false,
  rowCount: rows.length,
  candidateGateCells: rows.length * gateNames.length,
  pairedAcceptedGateCells: 0,
  rows
};
const output = `${JSON.stringify(ledger, null, 2)}\n`;
const file = path.join(root, outputPath);
if (process.argv.includes('--write')) {
  fs.writeFileSync(file, output, 'utf8');
  console.log(`Wrote ${rows.length} Data Editor and Viewer reference rows to ${outputPath}.`);
} else {
  assert.equal(fs.readFileSync(file, 'utf8'), output, 'The Data Editor and Viewer control ledger is stale or was edited without reconciliation.');
  console.log(`Data Editor and Viewer ledger consistent: ${rows.length} labels; ${ledger.pairedAcceptedGateCells}/${ledger.candidateGateCells} paired candidate gates.`);
}
