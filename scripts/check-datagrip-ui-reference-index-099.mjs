import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = 'docs/datagrip-ui-reference-controls-20261203.json';
const outputPath = 'docs/datagrip-ui-reference-row-index-20261205.json';
const scopedPaths = [
  'docs/datagrip-data-editor-viewer-control-requirements-20261205.json',
  'docs/datagrip-appearance-tabs-control-requirements-20261205.json',
  'docs/datagrip-keymap-menu-control-requirements-20261205.json'
];
const readJson = relative => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
const source = readJson(sourcePath);
assert.equal(source.pageCount, 141);
assert.equal(source.tableRows, 1462);
assert.equal(source.pages.length, source.pageCount);

const scopedByPosition = new Map();
const scopedIds = new Set();
for (const scopedPath of scopedPaths) {
  const scoped = readJson(scopedPath);
  const pages = scoped.pages ?? [scoped];
  for (const page of pages) {
    assert(typeof page.referenceUrl === 'string' && page.referenceUrl.startsWith('https://www.jetbrains.com/help/datagrip/2026.3/'));
    assert(/^[0-9a-f]{64}$/.test(page.referenceHtmlSha256));
    for (const row of page.rows) {
      const key = `${page.referenceUrl}|${row.referenceTable}|${row.referenceRow}`;
      assert(!scopedByPosition.has(key), `Duplicated scoped reference row: ${key}`);
      assert(!scopedIds.has(row.id), `Duplicated scoped candidate ID: ${row.id}`);
      scopedByPosition.set(key, { page, row });
      scopedIds.add(row.id);
    }
  }
}
assert.equal(scopedByPosition.size, 97);

let rowCount = 0;
let mappedScopedRows = 0;
const ids = new Set();
const pages = source.pages.map(page => {
  assert(/^[a-z0-9-]+$/.test(page.slug), `Unexpected page slug: ${page.slug}`);
  assert(page.officialUrl === `https://www.jetbrains.com/help/datagrip/2026.3/${page.slug}.html`);
  assert(/^[0-9a-f]{64}$/.test(page.officialHtmlSha256));
  assert.equal(page.rows.length, page.tableRows);
  const positions = new Set();
  const rows = page.rows.map(row => {
    assert(Number.isInteger(row.table) && row.table > 0);
    assert(Number.isInteger(row.row) && row.row > 0);
    const position = `${row.table}|${row.row}`;
    assert(!positions.has(position), `Duplicate row position on ${page.slug}: ${position}`);
    positions.add(position);
    const id = `DG-UIR-${page.slug}-T${String(row.table).padStart(2, '0')}-R${String(row.row).padStart(2, '0')}`;
    assert(!ids.has(id), `Duplicate generated ID: ${id}`);
    ids.add(id);
    const scopedKey = `${page.officialUrl}|${row.table}|${row.row}`;
    const scoped = scopedByPosition.get(scopedKey);
    if (scoped) {
      assert.equal(scoped.page.referenceHtmlSha256, page.officialHtmlSha256, `Source hash mismatch: ${id}`);
      assert.equal(scoped.row.referenceLabel, row.label, `Label mismatch: ${id}`);
      assert.equal(scoped.row.referenceSection, row.section, `Section mismatch: ${id}`);
      mappedScopedRows++;
    }
    rowCount++;
    return {
      id,
      table: row.table,
      row: row.row,
      scopedCandidateId: scoped?.row.id ?? null
    };
  });
  return {
    slug: page.slug,
    referenceUrl: page.officialUrl,
    referenceHtmlSha256: page.officialHtmlSha256,
    rows
  };
});
assert.equal(rowCount, 1462);
assert.equal(mappedScopedRows, scopedByPosition.size);
assert.equal(ids.size, rowCount);
const output = {
  schemaVersion: 1,
  asOf: '2026-12-05',
  product: 'DataGrip 2026.3',
  sourceCapture: sourcePath,
  scopedLedgers: scopedPaths,
  meaning: 'Official UI Reference first-column table labels indexed for later direct observation; a row is not necessarily an actionable control or a complete requirement.',
  rowSemantics: {
    scopedCandidateIdNull: 'unclassified-label',
    scopedCandidateIdPresent: 'scoped-label-candidate',
    originalInstalledObservationForEveryRow: 'not-observed-for-this-row',
    rocketbrainInstalledObservationForEveryRow: 'not-observed-for-this-row',
    pairedAcceptedForEveryRow: false
  },
  countedInCanonicalP0ScreenGates: false,
  pageCount: pages.length,
  rowCount,
  mappedScopedRows,
  unclassifiedRows: rowCount - mappedScopedRows,
  pairedAcceptedRows: 0,
  pages
};
const expected = `${JSON.stringify(output, null, 2)}\n`;
const mode = process.argv[2] ?? '--check';
assert(process.argv.length <= 3 && (mode === '--check' || mode === '--write'), 'Use --check or --write.');
if (mode === '--write') {
  fs.writeFileSync(path.join(root, outputPath), expected);
} else {
  assert.equal(fs.readFileSync(path.join(root, outputPath), 'utf8'), expected,
    'The row index has changed; review the frozen reference and scoped mappings, then regenerate with --write.');
}
console.log(`DataGrip UI Reference index consistent: ${pages.length} pages; ${rowCount} rows; ${mappedScopedRows} scoped; ${rowCount - mappedScopedRows} unclassified; 0 accepted.`);
