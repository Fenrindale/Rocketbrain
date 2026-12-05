import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceFiles = {
  links: 'docs/ui-control-requirement-links-20261203.json',
  reference: 'docs/datagrip-ui-reference-controls-20261203.json',
};
const output = 'docs/datagrip-orphan-control-ledger-131.json';
const read = file => readFileSync(join(root, file), 'utf8');
const sha256 = content => createHash('sha256').update(content).digest('hex');
const links = JSON.parse(read(sourceFiles.links));
const reference = JSON.parse(read(sourceFiles.reference));
const referencePages = new Map(reference.pages.map(page => [page.slug, page]));

function codeFiles(directory, result = []) {
  for (const entry of readdirSync(join(root, directory), { withFileTypes: true })) {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!['node_modules', 'dist', 'out', 'generated'].includes(entry.name)) codeFiles(file, result);
    } else if (/\.(?:[cm]?js|ts)$/u.test(entry.name)) result.push(file);
  }
  return result;
}
const source = [...codeFiles('desktop'), ...codeFiles('src')].map(file => ({
  file: file.replaceAll('\\', '/'), text: read(file),
}));

function literalCandidates(label) {
  // A literal match only suggests a place to inspect. It is not a working route or parity finding.
  if (typeof label !== 'string' || label.length < 12) return [];
  const matches = [];
  for (const file of source) {
    const offset = file.text.indexOf(label);
    if (offset < 0) continue;
    matches.push({ file: file.file, line: 1 + file.text.slice(0, offset).split('\n').length - 1 });
    if (matches.length === 3) break;
  }
  return matches;
}

const verifiedSource = new Map([
  ['DG-UI-advanced-settings:T13R4', {
    status: 'present-bounded-source',
    evidence: ['desktop/workbench/rocketbrainTitlebar.ts', 'test/desktop-workbench.test.js'],
    bound: 'The Advanced Settings checkbox stages and saves the editor-tab double-click behavior in the 0.130 source. Original and installed behavior are not paired.',
  }],
  ['DG-UI-advanced-settings:T14R2', {
    status: 'present-bounded-pending-parent-integration',
    evidence: ['desktop/workbench/rocketbrainTitlebar.ts', 'src/java/usage-popup-vscode.js',
      'test/desktop-workbench.test.js', 'test/java-usage-popup.test.js'],
    bound: 'The parent 0.131 worktree added the staged limit and applied it to Find in Files and Show Usages previews; focused source tests passed. This isolated census branch does not contain that edit until integration.',
  }],
]);
const officialBodyBehavior = new Map([
  ['DG-UI-advanced-settings:T13R4', 'When enabled, double-clicking an editor tab hides the tool windows; repeating the gesture restores them.'],
  ['DG-UI-advanced-settings:T14R2', 'Sets the maximum search results displayed in Find in Files and Show Usages previews; the documented default is 100.'],
  ['DG-UI-advanced-settings:T14R3', 'Sets the result count at which the too-many-results warning appears; the documented default is 1000.'],
  ['DG-UI-copy-dialog:T1R1', 'Names the copied file or directory.'],
  ['DG-UI-copy-dialog:T1R2', 'Selects the destination directory for the copy, including a browse action.'],
  ['DG-UI-copy-dialog:T1R3', 'Controls whether the copied item opens in an editor after copying.'],
  ['DG-UI-run-tool-window:T1R1', 'Reruns the selected SQL file after stopping the current execution.'],
]);

const rows = [];
const pageSummaries = [];
for (const page of links.pages.filter(page => page.product === 'DataGrip' && page.association === 'orphan-unmapped')) {
  const original = referencePages.get(page.id.replace(/^DG-UI-/u, ''));
  assert.ok(original, `Missing official table page for ${page.id}`);
  assert.equal(page.sourcePageSha256, original.officialHtmlSha256, page.id);
  const referenceRows = new Map(original.rows.map(row => [`T${row.table}R${row.row}`, row]));
  let count = 0;
  for (const linked of page.rows) {
    assert.equal(linked.association, 'orphan-unmapped', linked.id);
    const key = linked.id.split(':')[1];
    const originalRow = referenceRows.get(key);
    assert.ok(originalRow, `Missing official row ${linked.id}`);
    const disposition = linked.reviewedDisposition || page.reviewedDecision;
    const ids = disposition?.candidateIds || [];
    const status = verifiedSource.get(linked.id) || {
      status: disposition?.kind === 'reference-data-not-control'
        ? 'reference-data-not-a-ui-control' : 'not-row-verified-in-current-source',
      evidence: [],
      bound: 'The cited source ledgers do not establish this individual control route in the current 0.130 source.',
    };
    rows.push({
      id: linked.id,
      reference: {
        page: page.id, url: page.officialUrl, htmlSha256: page.sourcePageSha256,
        table: originalRow.table, row: originalRow.row, section: originalRow.section,
        label: originalRow.label ?? null,
        labelUnavailable: originalRow.labelUnavailable ?? originalRow.labelOmitted ?? null,
        labelSha256: originalRow.labelSha256 ?? null,
        behaviorDescription: officialBodyBehavior.get(linked.id) ?? disposition?.expectedEffect ?? null,
        behaviorEvidence: officialBodyBehavior.has(linked.id) ? 'official-2026.3-page-body-checked-2026-12-06'
          : disposition?.expectedEffect ? 'prior-reviewed-expected-effect'
          : 'official-table-label-only; full action result requires page-body and installed-UI observation',
      },
      applicability: {
        priorReviewKind: disposition?.kind ?? null,
        rowReview: linked.applicability,
        condition: disposition?.condition ?? null,
        candidateIds: ids,
        canonicalContextIds: disposition?.canonicalContextIds || page.canonicalContextIds,
        unresolvedPriorIds: page.unresolvedPriorIds,
      },
      sourceRoute: {
        ...status,
        literalTextCandidates: literalCandidates(originalRow.label),
      },
      pairedObservation: {
        originalInstalled: 'not-observed-for-this-row',
        rocketbrainInstalled: 'not-observed-for-this-row',
        acceptedGateIds: [],
      },
      acceptanceContract: 'not-yet-authored-at-row-level',
    });
    count++;
  }
  assert.equal(count, original.rows.length, page.id);
  pageSummaries.push({ id: page.id, officialUrl: page.officialUrl, rows: count,
    priorReviewKind: page.reviewedDecision?.kind ?? null });
}

assert.equal(pageSummaries.length, 53);
assert.equal(rows.length, 593);
assert.deepEqual(new Set(rows.map(row => row.id)), new Set(links.orphanRowIds));
assert.equal(rows.filter(row => row.reference.labelUnavailable).length, 20);
assert.equal(rows.filter(row => row.sourceRoute.status === 'reference-data-not-a-ui-control').length, 57);
const countBy = key => Object.fromEntries([...new Set(rows.map(key))].sort().map(value =>
  [value, rows.filter(row => key(row) === value).length]));
const result = {
  schemaVersion: 1,
  asOf: '2026-12-06',
  sourceBaseCommit: '1ae98a49444215a69e569826800a778329b417c7',
  purpose: 'Explicit successor inventory for the 593 DataGrip UI Reference rows that lacked a canonical row association. A table row is not necessarily a button, a requirement, or a passed test.',
  inputs: Object.fromEntries(Object.entries(sourceFiles).map(([kind, file]) =>
    [kind, { file, sha256: sha256(read(file)) }])),
  sourceSearchScope: 'Literal text candidates were searched in desktop/ and src/ JavaScript and TypeScript only. They are leads, never source-route or installed acceptance evidence.',
  acceptanceGateNames: ['entryPoint', 'visibleAndEnabledConditions', 'dialogOrPopup',
    'inputAndCancel', 'errorOutcome', 'successOutcome', 'persistenceOrRestart'],
  counts: {
    pages: pageSummaries.length,
    rows: rows.length,
    unlabeledOrOmittedRows: rows.filter(row => row.reference.labelUnavailable).length,
    byPriorReviewKind: countBy(row => row.applicability.priorReviewKind),
    bySourceRouteStatus: countBy(row => row.sourceRoute.status),
    literalTextCandidateRows: rows.filter(row => row.sourceRoute.literalTextCandidates.length).length,
    officialBodyBehaviorRows: rows.filter(row => row.reference.behaviorEvidence ===
      'official-2026.3-page-body-checked-2026-12-06').length,
    authoredIndividualAcceptanceContracts: 0,
    originalInstalledRowObservations: 0,
    rocketbrainInstalledRowObservations: 0,
    pairedAcceptedRows: 0,
  },
  pages: pageSummaries,
  rows,
};
const serialized = JSON.stringify(result, null, 2) + '\n';
if (process.argv.includes('--check')) {
  assert.equal(read(output), serialized, 'DataGrip orphan control inventory is stale');
  console.log(`DataGrip orphan UI controls checked: ${result.counts.pages} pages, ${result.counts.rows} rows, ${result.counts.literalTextCandidateRows} literal leads.`);
} else {
  writeFileSync(join(root, output), serialized);
  console.log(`Wrote ${relative(root, join(root, output))}: ${result.counts.pages} pages, ${result.counts.rows} rows, ${result.counts.literalTextCandidateRows} literal leads.`);
}
