import fs from 'node:fs/promises';

const check = process.argv.length === 3 && process.argv[2] === '--check';
if (process.argv.length > (check ? 3 : 2) || (process.argv.length === 3 && !check))
  throw Error('Usage: node scripts/build-datagrip-screen-flow-dedupe-105.mjs [--check]');
const input = {
  overlay: 'docs/datagrip-official-topic-overlay-20261205.json',
  canonicalScreens: 'docs/requirements-coverage-ledger-20261202-p0ScreenContracts-0001.json',
  supplementalScreens: 'docs/datagrip-ui-reference-screen-candidates-104.json',
  priorTriage: 'docs/datagrip-p0-topic-triage-20261202.json',
};
const data = Object.fromEntries(await Promise.all(Object.entries(input).map(async ([key, file]) =>
  [key, JSON.parse(await fs.readFile(file, 'utf8'))])));
const outputJson = 'docs/datagrip-priority-screen-flow-dedupe-20261205.json';
const outputMarkdown = 'docs/datagrip-priority-screen-flow-dedupe-20261205.md';
function assert(value, reason) { if (!value) throw Error(reason); }

// Decisions compare the user-visible action, entry, state and result, not just article URLs.
const decisions = [
  {
    slug: 'confirm-drop-dialog.html', decision: 'distinct-screen-review-candidate',
    adjacentCanonicalP0Ids: ['P0-SCREEN-014', 'P0-SCREEN-019'], supplementalScreenIds: [],
    officialFlow: 'Explorer Object Actions > Drop or Delete opens Confirm Drop; editable SQL preview and IF EXISTS/CASCADE options are executed by OK.',
    boundary: 'Explorer context menus and Create/Modify dialogs are covered; no canonical acceptance gate describes destructive Drop preview, cancel, or execution.',
  },
  {
    slug: 'customize-actions-menus-and-toolbars.html', decision: 'same-flow-existing-supplemental-candidate',
    adjacentCanonicalP0Ids: ['P0-SCREEN-020'],
    supplementalScreenIds: ['DG-UIREF-SCREEN-104-MENUS_AND_TOOLBARS_APPEARANCE_SETTINGS'],
    officialFlow: 'Settings > Appearance & Behavior > Menus and Toolbars adds, moves, removes, and restores actions; toolbar context menu also opens customization.',
    boundary: 'Existing supplemental candidate already tests the settings editor, action order, Apply, and restore; add toolbar context entry to that candidate rather than count a second screen.',
  },
  {
    slug: 'project-analysis.html', decision: 'distinct-screen-review-candidate',
    adjacentCanonicalP0Ids: ['P0-SCREEN-033'], supplementalScreenIds: [],
    officialFlow: 'Opening or cloning a project triggers status-bar analysis; clicking the status opens Processes, where analyzing can be paused and resumed.',
    boundary: 'Project New/Open acceptance ends with files attached and reopened; it does not test analysis progress, the Processes dialog, or pause/resume.',
    priorTriageCorrection: 'The earlier DG-CAND-HELP-DIAGNOSTICS target is incorrect for this article; its subject is project analysis and Processes.',
  },
  {
    slug: 'configuring-scopes-and-file-colors.html', decision: 'same-flow-existing-supplemental-candidate',
    adjacentCanonicalP0Ids: ['P0-SCREEN-020'],
    supplementalScreenIds: ['DG-UIREF-SCREEN-104-SETTINGS_SCOPES', 'DG-UIREF-SCREEN-104-SETTINGS_FILE_COLORS'],
    officialFlow: 'Settings > Scopes creates local/shared file patterns, then Settings > File Colors assigns colors to scopes and exposes them in tabs and Files.',
    boundary: 'The two existing supplemental candidates already cover scope creation and color association, including Apply and the resulting Files or tab state.',
  },
  {
    slug: 'reporting-connection-issues.html', decision: 'distinct-screen-review-candidate',
    adjacentCanonicalP0Ids: ['P0-SCREEN-030'], supplementalScreenIds: [],
    officialFlow: 'Data-source Diagnostics > Show JDBC Log Settings enables driver logging, chooses level/path, saves, and retries connection.',
    boundary: 'Data Sources and Drivers acceptance covers connection failures and driver configuration, but no JDBC Log Settings dialog or diagnostic output.',
    priorTriageCorrection: 'The earlier generic Help Diagnostics summary omitted the data-source context action and JDBC Log Settings dialog.',
  },
  {
    slug: 'reporting-database-objects-list-in-the-database-tree-is-not-accurate.html',
    decision: 'distinct-screen-review-candidate', adjacentCanonicalP0Ids: ['P0-SCREEN-014'], supplementalScreenIds: [],
    officialFlow: 'Data-source Diagnostics > Generate Introspector Diagnostic Files produces three files and a notification link to their directory.',
    boundary: 'Database Explorer acceptance covers tree contents and refresh errors, but not diagnostic file generation or its notification link.',
    priorTriageCorrection: 'The earlier generic Help Diagnostics summary omitted the data-source Diagnostics action and generated file flow.',
  },
  {
    slug: 'generating-code.html', decision: 'distinct-screen-review-candidate',
    adjacentCanonicalP0Ids: ['P0-SCREEN-014', 'P0-SCREEN-019'], supplementalScreenIds: [],
    officialFlow: 'Code > Generate or Alt+Insert opens entity choices; a database-object action runs Scripted Extensions > Generate POJOs and asks for a Java output directory.',
    boundary: 'Explorer New/context menus and Create/Modify schema editors do not test this Generate popup or Java file output.',
  },
  {
    slug: 'notifications.html', decision: 'distinct-screen-review-candidate',
    adjacentCanonicalP0Ids: ['P0-SCREEN-020', 'P0-SCREEN-032'], supplementalScreenIds: [],
    officialFlow: 'Settings > Notifications configures event groups and balloon location; Notifications tool window holds a timeline and suggestion controls.',
    boundary: 'Canonical settings acceptance covers Database and Keymap, while first-run acceptance only mentions a notification; neither tests notification preferences or the tool window.',
  },
];
const overlay = data.overlay;
const canonical = new Map(data.canonicalScreens.items.filter(row => row.product === 'DataGrip').map(row => [row.id, row]));
const supplemental = new Map(data.supplementalScreens.candidates.map(row => [row.id, row]));
const topics = new Map(overlay.topics.map(row => [row.slug, row]));
const prior = new Map(data.priorTriage.rows.map(row => [new URL(row.url).pathname.split('/').at(-1), row]));
assert(decisions.length === overlay.priorityScreenReview.length, 'Priority queue changed');
assert(new Set(decisions.map(row => row.slug)).size === decisions.length, 'Duplicate flow decision');
assert(decisions.every(row => overlay.priorityScreenReview.some(priority => priority.slug === row.slug)),
  'Decision outside eight-topic queue');
const rows = decisions.map(row => {
  const topic = topics.get(row.slug);
  const priorRow = prior.get(row.slug);
  assert(topic && priorRow && topic.url === priorRow.url && topic.priorBodyReview.status === 'recorded-official-page-body',
    `Missing previously reviewed official topic: ${row.slug}`);
  assert(row.adjacentCanonicalP0Ids.every(id => canonical.has(id)), `Unknown canonical ID: ${row.slug}`);
  assert(row.supplementalScreenIds.every(id => supplemental.has(id)), `Unknown supplemental ID: ${row.slug}`);
  assert(row.decision === 'same-flow-existing-supplemental-candidate' ? row.supplementalScreenIds.length > 0 :
    row.decision === 'distinct-screen-review-candidate' && row.supplementalScreenIds.length === 0,
  `Inconsistent decision: ${row.slug}`);
  for (const id of row.supplementalScreenIds) {
    assert(supplemental.get(id).priorBodyReview.target === topic.triageTarget,
      `Different triage target for same flow: ${row.slug} ${id}`);
  }
  return {
    slug: row.slug, url: topic.url, title: topic.title,
    previousTriageTarget: topic.triageTarget,
    decision: row.decision,
    adjacentCanonicalP0Ids: row.adjacentCanonicalP0Ids,
    sameFlowSupplementalScreenIds: row.supplementalScreenIds,
    officialFlow: row.officialFlow,
    boundary: row.boundary,
    ...(row.priorTriageCorrection ? { priorTriageCorrection: row.priorTriageCorrection } : {}),
  };
});
const counts = {
  audited: rows.length,
  sameFlowExistingSupplemental: rows.filter(row => row.decision === 'same-flow-existing-supplemental-candidate').length,
  distinctScreenReviewCandidates: rows.filter(row => row.decision === 'distinct-screen-review-candidate').length,
  priorTriageCorrections: rows.filter(row => row.priorTriageCorrection).length,
};
assert(counts.audited === 8 && counts.sameFlowExistingSupplemental === 2 &&
  counts.distinctScreenReviewCandidates === 6, 'Unexpected flow deduplication result');
const result = {
  schemaVersion: 1, asOf: '2026-12-05', product: 'DataGrip 2026.3',
  inputFiles: input,
  method: 'Manual flow-identity comparison of eight previously body-reviewed official articles with canonical DataGrip P0 screen acceptance and 25 supplemental UI Reference screen candidates. Official article URLs were reopened; no installed UI was operated.',
  interpretation: 'A distinct observation candidate is not proof of an unimplemented feature. Adjacent P0 IDs identify related coverage, not equivalent gates. Same-flow candidates must not be counted twice.',
  counts, rows,
};
const md = [
  '# DataGrip screen-flow deduplication', '',
  'Eight article-derived follow-ups were compared by entry, interaction, and result against the canonical DataGrip P0 screen contracts and 25 supplemental screen candidates. The official articles were reopened on 2026-12-05. No installed application was operated, and this is not an implementation verdict.', '',
  `**${counts.sameFlowExistingSupplemental}** are already represented by supplemental candidates; **${counts.distinctScreenReviewCandidates}** need separate installed-screen review.`, '',
  '| Official topic | Decision | Existing or adjacent screen IDs | Flow boundary |',
  '| --- | --- | --- | --- |',
  ...rows.map(row => `| [${row.title.replaceAll(' | DataGrip Documentation', '').replaceAll('|', '\\|')}](${row.url}) | ${row.decision === 'same-flow-existing-supplemental-candidate' ? 'Same flow; reuse candidate' : 'Distinct screen review'} | ${[...row.sameFlowSupplementalScreenIds, ...row.adjacentCanonicalP0Ids].join(', ')} | ${row.boundary} |`),
  '',
  'The prior triage label for **Project analysis** points to Help Diagnostics, while the official article describes status-bar analysis and the Processes dialog. Two reporting articles also have more specific data-source Diagnostics actions than their generic prior summaries. The adjacent JSON records those corrections without changing the canonical triage file.',
  '',
  '`node scripts/build-datagrip-screen-flow-dedupe-105.mjs --check` validates input IDs and compares this addendum byte for byte.',
  '',
].join('\n');
for (const [file, bytes] of [[outputJson, JSON.stringify(result, null, 2) + '\n'], [outputMarkdown, md]]) {
  if (check) assert(await fs.readFile(file, 'utf8') === bytes, `Generated file changed: ${file}`);
  else await fs.writeFile(file, bytes);
}
console.log(JSON.stringify({ outputJson, outputMarkdown, counts }));
