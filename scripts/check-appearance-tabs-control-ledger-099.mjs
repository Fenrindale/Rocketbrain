import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const capturePath = 'docs/datagrip-ui-reference-controls-20261203.json';
const sourcePath = 'desktop/workbench/rocketbrainTitlebar.ts';
const outputPath = 'docs/datagrip-appearance-tabs-control-requirements-20261205.json';
const readJson = relative => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
const capture = readJson(capturePath);
const source = fs.readFileSync(path.join(root, sourcePath), 'utf8');
const menuKey = source.match(/const mainMenuPlacementStorageKey = '([^']+)'/);
assert(menuKey, 'The main-menu settings key has changed.');

const specs = [
  {
    slug: 'settings-appearance',
    title: 'Appearance',
    idPrefix: 'DG-AP-',
    settingsPath: ['Appearance & Behavior', 'Appearance'],
    sourceFormId: 'appearance',
    expectedRows: 27,
    expectedFields: [
      ['Main menu', menuKey[1]],
      ['Compact mode', 'rocketbrain.workbench.compactMode'],
      ['Show tool window bars', 'rocketbrain.workbench.toolWindowBarsVisible']
    ]
  },
  {
    slug: 'settings-editor-tabs',
    title: 'Editor Tabs',
    idPrefix: 'DG-ET-',
    settingsPath: ['Editor', 'General', 'Editor Tabs'],
    sourceFormId: 'editor-tabs',
    expectedRows: 17,
    expectedFields: [
      ['Tab placement', 'workbench.editor.showTabs'],
      ['Show tabs in', 'workbench.editor.wrapTabs'],
      ['When one row does not fit', 'workbench.editor.tabSizing'],
      ['Show pinned tabs in a separate row', 'workbench.editor.pinnedTabsOnSeparateRow'],
      ['Show file icon', 'workbench.editor.showIcons'],
      ['Enable preview tab', 'workbench.editor.enablePreview']
    ]
  }
];

const gateNames = [
  'entryPoint', 'enabledConditions', 'dialogOrPopup', 'inputAndCancel',
  'errorOutcome', 'successOutcome', 'restartOrPersistence'
];
const pages = specs.map(spec => {
  const page = capture.pages.find(item => item.slug === spec.slug);
  assert(page && page.title === spec.title, 'The frozen official settings page is missing: ' + spec.slug);
  assert.equal(page.rows.length, spec.expectedRows, 'Reconcile changed official rows: ' + spec.slug);
  assert.equal(page.tableRows, spec.expectedRows);

  const marker = "{ id: '" + spec.sourceFormId + "', path: [" +
    spec.settingsPath.map(part => "'" + part + "'").join(', ') + '], fields: [';
  const start = source.indexOf(marker);
  assert(start >= 0, 'The current settings form was not found: ' + spec.sourceFormId);
  const end = source.indexOf('], note:', start);
  assert(end > start, 'The current settings form could not be bounded: ' + spec.sourceFormId);
  const actualFields = [...source.slice(start, end).matchAll(
    /\{ key: (mainMenuPlacementStorageKey|'[^']+'), label: '([^']+)'/g
  )].map(match => [match[2], match[1] === 'mainMenuPlacementStorageKey' ?
    menuKey[1] : match[1].slice(1, -1)]);
  assert.deepEqual(actualFields, spec.expectedFields,
    'Review the current Settings form before reusing its reference mapping: ' + spec.sourceFormId);

  const sourceByExactLabel = new Map(actualFields);
  const rows = page.rows.map((row, index) => {
    const sourceSetting = sourceByExactLabel.get(row.label) ?? null;
    return {
      id: spec.idPrefix + String(index + 1).padStart(3, '0'),
      referenceTable: row.table,
      referenceRow: row.row,
      referenceSection: row.section,
      referenceLabel: row.label,
      evidenceLevel: 'official-reference-table-label-only',
      controlType: 'unknown',
      behavior: 'unknown-until-original-input',
      currentSourceEntry: sourceSetting
        ? {
            status: 'possible-bounded-correspondence',
            path: sourcePath,
            setting: sourceSetting,
            note: 'The current Settings form has an exact label match. Options, effects and persistence have not been paired with the original.'
          }
        : {
            status: 'not-linked-in-current-settings-form',
            path: sourcePath,
            setting: null,
            note: 'This scoped form check is not a whole-repository implementation verdict.'
          },
      originalInstalledObservation: 'not-observed-for-this-row',
      rocketbrainInstalledObservation: 'not-observed-for-this-row',
      pairedAcceptanceGates: Object.fromEntries(gateNames.map(name => [name, 'pending']))
    };
  });
  return {
    referencePage: spec.title,
    referenceSettingsPath: spec.settingsPath,
    referenceUrl: page.officialUrl,
    referenceHtmlSha256: page.officialHtmlSha256,
    sourceFormId: spec.sourceFormId,
    rowCount: rows.length,
    exactLabelSourceCandidates: rows.filter(row =>
      row.currentSourceEntry.status === 'possible-bounded-correspondence').length,
    sourceFieldsWithoutExactReferenceLabel: actualFields
      .filter(([label]) => !page.rows.some(row => row.label === label))
      .map(([label, setting]) => ({ label, setting })),
    rows
  };
});

const rowCount = pages.reduce((total, page) => total + page.rowCount, 0);
const ledger = {
  schemaVersion: 1,
  asOf: '2026-12-05',
  product: 'DataGrip 2026.3',
  sourceCapture: capturePath,
  sourceRouteScope: sourcePath,
  baselineContextIds: ['DG-095'],
  interpretation: 'Each row is an official reference table label, not proof of an actionable control or its behavior.',
  countedInCanonicalP0ScreenGates: false,
  counts: {
    officialReferenceTableRows: rowCount,
    exactLabelSourceCandidates: pages.reduce((total, page) => total + page.exactLabelSourceCandidates, 0),
    notLinkedInCurrentSettingsForms: pages.reduce((total, page) => total +
      page.rows.filter(row => row.currentSourceEntry.status === 'not-linked-in-current-settings-form').length, 0),
    candidateGateCells: rowCount * gateNames.length,
    pairedAcceptedGateCells: 0
  },
  pages
};
const output = JSON.stringify(ledger, null, 2) + '\n';
const file = path.join(root, outputPath);
if (process.argv.includes('--write')) {
  fs.writeFileSync(file, output, 'utf8');
  console.log('Wrote ' + rowCount + ' Appearance and Editor Tabs reference rows to ' + outputPath + '.');
} else {
  assert.equal(fs.readFileSync(file, 'utf8'), output,
    'The Appearance and Editor Tabs ledger is stale or was edited without reconciliation.');
  console.log('Appearance and Editor Tabs ledger consistent: ' + rowCount + ' labels; 0/' +
    ledger.counts.candidateGateCells + ' paired candidate gates.');
}
