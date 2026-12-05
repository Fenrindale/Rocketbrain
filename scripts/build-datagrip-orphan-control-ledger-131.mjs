import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceFiles = {
  links: 'docs/ui-control-requirement-links-20261203.json',
  reference: 'docs/datagrip-ui-reference-controls-20261203.json',
  copyContracts: 'docs/datagrip-copy-dialog-contract-132.json',
  copyDirectoryContract: 'docs/datagrip-copy-directory-open-contract-133.json',
};
const output = 'docs/datagrip-orphan-control-ledger-131.json';
const read = file => readFileSync(join(root, file), 'utf8');
const sha256 = content => createHash('sha256').update(content).digest('hex');
const links = JSON.parse(read(sourceFiles.links));
const reference = JSON.parse(read(sourceFiles.reference));
const copyContracts = JSON.parse(read(sourceFiles.copyContracts));
const copyDirectoryContract = JSON.parse(read(sourceFiles.copyDirectoryContract));
assert.equal(copyDirectoryContract.rowId, 'DG-UI-copy-dialog:T1R3');
assert.equal(copyDirectoryContract.pairedObservation.acceptedGates, 0);
assert.equal(copyDirectoryContract.pairedObservation.candidateGates, 7);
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
    status: 'present-bounded-source',
    evidence: ['desktop/workbench/rocketbrainTitlebar.ts', 'src/java/usage-popup-vscode.js',
      'test/desktop-workbench.test.js', 'test/java-usage-popup.test.js'],
    bound: 'The current source stages this limit and applies it to Find in Files and Show Usages previews; focused source tests passed. Original and installed behavior are not paired.',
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
const acceptanceGateNames = ['entryPoint', 'visibleAndEnabledConditions', 'dialogOrPopup',
  'inputAndCancel', 'errorOutcome', 'successOutcome', 'persistenceOrRestart'];
const acceptanceContracts = new Map([
  ['DG-UI-advanced-settings:T13R4', {
    fixture: 'A public project with an editor tab and two visible tool windows.',
    gates: {
      entryPoint: 'Open Settings > Advanced Settings and locate Editor Tabs.',
      visibleAndEnabledConditions: 'The editor tab is open and the checkbox is available at application scope.',
      dialogOrPopup: 'The checkbox appears in the Editor Tabs section; double-clicking the tab uses no separate dialog.',
      inputAndCancel: 'Change the checkbox, Cancel, and reopen to confirm rollback; then Apply and double-click a file tab.',
      errorOutcome: 'Double-clicking the tab close button or a non-editor tab must not hide tool windows.',
      successOutcome: 'The first editor-tab double-click hides all visible tool windows; the second restores their prior locations.',
      persistenceOrRestart: 'Reopen Settings and restart the app to confirm the saved option and reversible window layout.',
    },
  }],
  ['DG-UI-advanced-settings:T14R2', {
    fixture: 'Public Java and SQL projects with at least 21 distinct matching results or usages.',
    gates: {
      entryPoint: 'Open Settings > Advanced Settings > Find / Replace; open Find in Files and Show Usages from the same project.',
      visibleAndEnabledConditions: 'The numeric option is available at application scope, and both previews have searchable local content.',
      dialogOrPopup: 'The number field appears under Find / Replace, and each preview shows a route to its full results window.',
      inputAndCancel: 'Set the value to 20 and Cancel, then reopen; set it to 20 and Apply and run searches with 21 or more results.',
      errorOutcome: 'Zero and fractional input cannot be saved; a failed search retains an error message rather than a false result count.',
      successOutcome: 'Each preview shows at most 20 results while the full results window can inspect results beyond the preview.',
      persistenceOrRestart: 'Reopen Settings and restart the app to confirm 20 persists; restore 100 and confirm the default preview cap.',
    },
  }],
]);
for (const [id, contract] of acceptanceContracts) {
  assert.deepEqual(Object.keys(contract.gates).sort(), [...acceptanceGateNames].sort(), id);
  assert.ok(contract.fixture && Object.values(contract.gates).every(value => typeof value === 'string' && value.trim()), id);
}
assert.equal(copyContracts.pageId, 'DG-UI-copy-dialog');
assert.equal(copyContracts.rows.length, 3);
for (const row of copyContracts.rows) {
  assert.ok(!acceptanceContracts.has(row.id) && row.id.startsWith('DG-UI-copy-dialog:T1R'), row.id);
  assert.deepEqual(Object.keys(row.acceptance).sort(), [...copyContracts.gateNames].sort(), row.id);
  assert.ok(Object.values(row.acceptance).every(value => typeof value === 'string' && value.trim()), row.id);
  acceptanceContracts.set(row.id, {
    fixture: 'Public project with a regular file and directory under an attached DataGrip Files root.',
    gates: {
      entryPoint: row.acceptance.entryPoint,
      visibleAndEnabledConditions: row.acceptance.enabledConditions,
      dialogOrPopup: row.acceptance.dialogOrPopup,
      inputAndCancel: row.acceptance.inputAndCancel,
      errorOutcome: row.acceptance.errorOutcome,
      successOutcome: row.acceptance.successOutcome,
      persistenceOrRestart: row.acceptance.restartOrPersistence,
    },
    ...(row.knownDifference ? { knownDifference: row.knownDifference } : {}),
    sourceContractFile: sourceFiles.copyContracts,
  });
  verifiedSource.set(row.id, {
    status: row.sourceStatus,
    evidence: row.sourceEvidence,
    bound: row.knownDifference || 'The current source has a bounded DataGrip Files Copy dialog and guarded file operation. Original and installed results are not paired.',
  });
}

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
      bound: 'The cited source ledgers do not establish this individual control route in the current source.',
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
      acceptanceContract: acceptanceContracts.get(linked.id) ?? 'not-yet-authored-at-row-level',
      ...(linked.id === copyDirectoryContract.rowId ? {
        supplementalScenarioContracts: [sourceFiles.copyDirectoryContract],
      } : {}),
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
  acceptanceGateNames,
  counts: {
    pages: pageSummaries.length,
    rows: rows.length,
    unlabeledOrOmittedRows: rows.filter(row => row.reference.labelUnavailable).length,
    byPriorReviewKind: countBy(row => row.applicability.priorReviewKind),
    bySourceRouteStatus: countBy(row => row.sourceRoute.status),
    literalTextCandidateRows: rows.filter(row => row.sourceRoute.literalTextCandidates.length).length,
    officialBodyBehaviorRows: rows.filter(row => row.reference.behaviorEvidence ===
      'official-2026.3-page-body-checked-2026-12-06').length,
    authoredIndividualAcceptanceContracts: rows.filter(row => row.acceptanceContract !==
      'not-yet-authored-at-row-level').length,
    supplementalScenarioContracts: rows.filter(row => row.supplementalScenarioContracts?.length).length,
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
