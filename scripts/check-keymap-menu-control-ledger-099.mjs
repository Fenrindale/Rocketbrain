import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const capturePath = 'docs/datagrip-ui-reference-controls-20261203.json';
const sourcePath = 'desktop/workbench/rocketbrainTitlebar.ts';
const outputPath = 'docs/datagrip-keymap-menu-control-requirements-20261205.json';
const capture = JSON.parse(fs.readFileSync(path.join(root, capturePath), 'utf8'));
const source = fs.readFileSync(path.join(root, sourcePath), 'utf8').replace(/\r\n/g, '\n');
const slice = (startMarker, endMarker) => {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  assert(start >= 0 && end > start, `Reconcile changed Settings source: ${startMarker}`);
  return source.slice(start, end);
};
assert(source.includes("{ id: 'keymap', path: ['Keymap'], fields: [] }"));
assert(source.includes("{ id: 'menus-toolbars', path: ['Appearance & Behavior', 'Menus and Toolbars'], fields: []"));
const keymapSource = slice('const renderKeymapPage = () => {', 'const renderMainMenuPage = () => {');
const menuSource = slice('const renderMainMenuPage = () => {', 'const renderIdeaDirectoryMappingsPage = async () => {');
assert(keymapSource.includes("scheme.textContent = `Keymap: Windows"));
assert(keymapSource.includes("filter.placeholder = 'Search actions and shortcuts'"));
assert(keymapSource.includes("add.textContent = 'Add Shortcut'"));
assert(keymapSource.includes("conflicts.join(', ')"));
for (const label of ['Add…', 'Remove', 'Edit Icon…', 'Move Up', 'Move Down', 'Restore Actions…']) {
  assert(menuSource.includes(`control('${label}'`), `Reconcile missing menu control: ${label}`);
}
const hash = value => createHash('sha256').update(value).digest('hex');
const gateNames = [
  'entryPoint', 'enabledConditions', 'dialogOrPopup', 'inputAndCancel',
  'errorOutcome', 'successOutcome', 'restartOrPersistence'
];
const keymapRoutes = [
  ['not-linked-in-current-settings-form', 'The current page displays one fixed Windows scheme and no scheme Duplicate action.'],
  ['not-linked-in-current-settings-form', 'The current page displays one fixed Windows scheme and no scheme Rename action.'],
  ['not-linked-in-current-settings-form', 'The current page has per-action Reset, not a scheme Restore Defaults control.'],
  ['not-linked-in-current-settings-form', 'The current page displays one fixed Windows scheme and no scheme Delete action.'],
  ['not-linked-in-current-settings-form', 'The current page groups actions but has no Expand All control.'],
  ['not-linked-in-current-settings-form', 'The current page groups actions but has no Collapse All control.'],
  ['partial-source-route', 'Per-action Add Shortcut and Change buttons stage a shortcut edit; the original icon and its popup flow have not been paired.'],
  ['partial-source-route', 'A staged shortcut can show a conflicting action warning; there is no separate system-shortcut conflict control in this page.'],
  ['possible-bounded-correspondence', 'The current Keymap page has a Search actions and shortcuts field; search scope and result behavior have not been paired.'],
  ['not-linked-in-current-settings-form', 'No Find Action by Shortcut control is wired in this page.'],
  ['not-linked-in-current-settings-form', 'No explicit Clear Filtering control is wired in this page; the native search input may have a browser clear affordance.'],
  ['not-linked-in-current-settings-form', 'No national-layout shortcut option is wired in this page.'],
  ['not-linked-in-current-settings-form', 'No US non-alphanumeric shortcut option is wired in this page.']
];
const menuRoutes = [
  ['possible-bounded-correspondence', 'Add Action popup exists for registered Main Menu and Main Toolbar actions; catalog and resulting placement have not been paired.'],
  ['possible-bounded-correspondence', 'Remove exists for a selected current action; exact original conditions and result have not been paired.'],
  ['possible-bounded-correspondence', 'Choose Action Icon popup exists for a selected eligible action; icon choices and original flow have not been paired.'],
  ['possible-bounded-correspondence', 'Move Up exists for a selected non-first action; original ordering result has not been paired.'],
  ['possible-bounded-correspondence', 'Move Down exists for a selected non-last action; original ordering result has not been paired.'],
  ['possible-bounded-correspondence', 'Restore Actions popup offers selected or all menu/toolbar restore; original confirmation and persistence have not been paired.']
];
const specs = [
  { slug: 'settings-keymap', title: 'Keymap', prefix: 'DG-KM', count: 13, source: keymapSource, routes: keymapRoutes },
  { slug: 'menus-and-toolbars-appearance-settings', title: 'Menus and Toolbars', prefix: 'DG-MT', count: 6, source: menuSource, routes: menuRoutes }
];
const pages = specs.map(spec => {
  const page = capture.pages.find(item => item.slug === spec.slug);
  assert(page && page.title === spec.title, `Missing frozen official page: ${spec.title}`);
  assert.equal(page.tableRows, spec.count);
  assert.equal(page.rows.length, spec.count);
  assert.equal(spec.routes.length, spec.count);
  return {
    slug: spec.slug,
    title: page.title,
    referenceUrl: page.officialUrl,
    referenceHtmlSha256: page.officialHtmlSha256,
    currentSettingsPath: spec.title === 'Keymap' ? ['Keymap'] : ['Appearance & Behavior', 'Menus and Toolbars'],
    sourceScopeSha256: hash(spec.source),
    rowCount: page.rows.length,
    rows: page.rows.map((row, index) => ({
      id: `${spec.prefix}-${String(index + 1).padStart(3, '0')}`,
      referenceTable: row.table,
      referenceRow: row.row,
      referenceSection: row.section,
      referenceLabel: row.label,
      evidenceLevel: 'official-reference-table-label-only',
      controlType: 'unknown',
      behavior: 'unknown-until-original-input',
      currentSourceEntry: {
        status: spec.routes[index][0],
        path: sourcePath,
        note: spec.routes[index][1]
      },
      originalInstalledObservation: 'not-observed',
      rocketbrainInstalledObservation: 'not-observed',
      pairedAcceptanceGates: Object.fromEntries(gateNames.map(name => [name, 'pending']))
    }))
  };
});
const rowCount = pages.reduce((sum, page) => sum + page.rowCount, 0);
const ledger = {
  schemaVersion: 1,
  asOf: '2026-12-05',
  product: 'DataGrip 2026.3',
  sourceCapture: capturePath,
  sourceRouteScope: sourcePath,
  interpretation: 'Each row is an official reference table label, not proof of an actionable control, complete behavior, or installed parity.',
  countedInCanonicalP0ScreenGates: false,
  rowCount,
  candidateGateCells: rowCount * gateNames.length,
  pairedAcceptedGateCells: 0,
  pages
};
const output = `${JSON.stringify(ledger, null, 2)}\n`;
const file = path.join(root, outputPath);
if (process.argv.includes('--write')) {
  fs.writeFileSync(file, output, 'utf8');
  console.log(`Wrote ${rowCount} Keymap and Menus/Toolbars reference rows to ${outputPath}.`);
} else {
  assert.equal(fs.readFileSync(file, 'utf8'), output, 'The Keymap/Menu control ledger is stale or was edited without reconciliation.');
  console.log(`Keymap/Menu ledger consistent: ${rowCount} labels; ${ledger.pairedAcceptedGateCells}/${ledger.candidateGateCells} paired candidate gates.`);
}
