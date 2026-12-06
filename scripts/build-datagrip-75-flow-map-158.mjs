import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => JSON.parse(readFileSync(path.join(root, 'docs', file), 'utf8'));
const outputFile = path.join(root, 'docs', 'datagrip-75-flow-map-158.json');
const n = (rows, reason, stages = []) => ({ decision: 'needs-specific-contract', rows, reason, stages });
const e = (rows, reason, stages = []) => ({ decision: 'existing-row', rows, reason, stages });
const c = (rows, condition, reason, stages = []) =>
  ({ decision: 'conditional-contract', rows, condition, reason, stages });

// These are baseline-row decisions, not implementation or product-parity decisions.
// The 42 workflow groups already have provisional acceptance checkpoints in the
// source triage; "needs-specific-contract" means a distinct baseline subflow is
// still required before the broad 96-row feature can be treated as covering it.
const decisions = {
  'DG-NEW-CLI-DATA-SOURCE': n(['DG-003', 'DG-015'], 'CLI list and manage protocol is absent from the connection rows.', ['setupEntry', 'testAndSave']),
  'DG-NEW-CODE-FOLDING': n(['DG-095', 'DG-096'], 'Editor folding settings and gestures need their own checkpoints.'),
  'DG-NEW-CLI-INSPECTION': n(['DG-034'], 'Command-line inspection execution is distinct from live editor diagnostics.'),
  'DG-NEW-CLI-FILE-TOOLS': n(['DG-040', 'DG-088'], 'CLI diff, format and merge outcomes need separate invocation checks.'),
  'DG-NEW-CUSTOM-INSPECTIONS': n(['DG-034', 'DG-036'], 'Authoring inspections is distinct from running built-in checks.'),
  'DG-NEW-MENU-TOOLBAR-CUSTOM': e(['DG-095'], 'Menu and toolbar placement is inside the broad shell row; add edit, cancel and restore checkpoints.'),
  'DG-NEW-DOCUMENTATION-WINDOW': e(['DG-039'], 'Quick documentation is named in the row; add docked window and persistence checkpoints.'),
  'DG-NEW-INLAY-HINTS': n(['DG-027', 'DG-039'], 'Inlay placement and toggles are separate from completion and quick documentation.'),
  'DG-NEW-LIGHTEDIT': n(['DG-094', 'DG-095'], 'Opening a file without a project has a distinct lifecycle.'),
  'DG-NEW-MULTICURSOR': n(['DG-096'], 'Multiple cursor editing is not a shortcut mapping alone.'),
  'DG-NEW-PRINT-FILES': n([], 'Print setup, preview and result are absent from the 96 rows.'),
  'DG-NEW-REPAIR-IDE': n(['DG-018', 'DG-019'], 'Cache repair steps differ from database metadata refresh.', ['explorer']),
  'DG-NEW-COMPOUND-RUN': n(['DG-044', 'DG-045'], 'Compound run targets and ordering are absent from SQL execution rows.'),
  'DG-NEW-STRUCTURAL-SEARCH': n(['DG-038'], 'Structural templates and replacement are distinct from semantic usages.'),
  'DG-NEW-QUICK-LISTS': n(['DG-096'], 'User-created action lists need edit, invocation and keymap checkpoints.'),
  'DG-NEW-UPDATE-UX': n([], 'Standalone update policy, notification and install outcome are absent.'),
  'DG-NEW-STICKY-LINES': n(['DG-095'], 'Sticky editor lines are not covered by tool-window placement.'),
  'DG-NEW-TODO': n(['DG-034', 'DG-095'], 'TODO pattern indexing and tool-window navigation are independent of SQL inspection.'),
  'DG-NEW-EDITOR-MACROS': n(['DG-096'], 'Record, replay and persist macro actions need a separate flow.'),
  'DG-NEW-GENERAL-CLI': n([], 'Launcher project and file opening has no baseline command-line row.'),
  'DG-NEW-GRID-CELL-EXPRESSION': n(['DG-062', 'DG-063'], 'Cell SQL expression mode and popup need separate edit and submit checks.', ['gridEdit']),
  'DG-NEW-PROJECT-ANALYSIS': n(['DG-094'], 'Analysis readiness, pause and exclusion do not follow from restore behavior.'),
  'DG-NEW-INSPECTION-PROFILES': n(['DG-034'], 'Profile lifecycle and scoped sharing need their own checks.'),
  'DG-NEW-STRUCTURE-WINDOW': e(['DG-095'], 'Structure is a tool window under the shell row; add content navigation and popup checks.'),
  'DG-NEW-DROP-OBJECT': n(['DG-078', 'DG-079', 'DG-081'], 'Destructive Drop review and generated SQL are absent from create and alter rows.', ['explorer']),
  'DG-NEW-FILE-SCOPES-COLORS': n(['DG-095'], 'Project file scopes and colors differ from connection environment colors.'),
  'DG-NEW-FILE-SAVE-ACTIONS': n(['DG-094'], 'Autosave and Actions on Save are distinct from recovering unsaved SQL.'),
  'DG-NEW-PLUGIN-MANAGEMENT': n([], 'Plugin install, updates, repositories and project requirements have no baseline row.'),
  'DG-NEW-SMART-KEYS': n(['DG-096'], 'Typing transformations need checks beyond shortcut dispatch.'),
  'DG-NEW-ACCESSIBILITY': n(['DG-095', 'DG-096'], 'Accessibility setup and focus feedback need their own flow.'),
  'DG-NEW-GENERATE-DB-ENTITY-CODE': c(['DG-078', 'DG-081'], 'Selected database object and scripted extension availability',
    'Entity and POJO generation depends on object and extension support.', ['explorer']),
  'DG-NEW-SQL-EXTRACT-REFACTOR': n(['DG-036', 'DG-040'], 'Extracting a CTE or routine is distinct from quick fixes and formatting.'),
  'DG-NEW-FOLDER-DIFF-SYNC': n(['DG-088'], 'Folder synchronization is beyond SQL file Git diff.'),
  'DG-CAND-CODE-STYLE-SCHEMES': n(['DG-040'], 'Scheme lifecycle and non-SQL styles extend beyond dialect formatting.'),
  'DG-CAND-HELP-DIAGNOSTICS': n(['DG-018', 'DG-019', 'DG-052'], 'Support logs and diagnostic collection differ from SQL history and metadata refresh.', ['testAndSave', 'explorer']),
  'DG-CAND-LANGUAGE-REGION': n(['DG-095'], 'Display language and region settings are absent from shell layout.'),
  'DG-CAND-NOTIFICATIONS': n(['DG-095'], 'Notification display and history are distinct from window placement.'),
  'DG-CAND-XSLT-RUN': c([], 'XSLT-capable plugin and applicable file selected',
    'Transform run configuration is a file-type-specific optional flow.'),
  'DG-CAND-SPELLCHECKING': n(['DG-034'], 'Dictionaries and spelling corrections differ from SQL static diagnostics.'),
  'DG-CAND-EMMET': c(['DG-041'], 'HTML, CSS or JSX editor support available',
    'Emmet expansion is file-type-specific and not an SQL live template.'),
  'DG-CAND-REGEX-EDITOR-TOOLS': n(['DG-034', 'DG-036'], 'Regex check and fragment scratchpad need an editor flow; AI explanation has an additional license condition.'),
  'DG-CAND-YAML-EDITOR': c([], 'YAML editor support and YAML file selected',
    'Schema, anchor and structural editing are file-type-specific.')
};

export function expectedDatagrip75FlowMap() {
  const census = read('datagrip-official-topic-census-20261202.json');
  const triage = read('datagrip-p0-topic-triage-20261202.json');
  const baseline = read('reference-requirements-20261201.json');
  const provider = read('datagrip-provider-stages-139.json');
  const families = read('workflow-family-census-053-datagrip.json');
  const otherProposals = read('official-candidate-reconciliation-132.json');
  const sourceTopics = census.topics.filter(topic => topic.manualTriage?.verdict === 'new-independent-flow');
  assert.equal(sourceTopics.length, 75, 'source article count changed');
  assert.equal(new Set(sourceTopics.map(topic => topic.url)).size, 75, 'duplicate source URL');
  assert.equal(triage.newIndependentCandidates.length, 42, 'triaged workflow group count changed');
  assert.equal(provider.providerFamilies, 51, 'provider family count changed');
  assert.equal(provider.selectedFamilies, 16, 'selected provider stage count changed');
  const baselineRows = new Set(baseline.rows.filter(row => row.product === 'DataGrip').map(row => row.id));
  assert.equal(baselineRows.size, 96, 'baseline DataGrip row count changed');
  const stageKeys = new Set(provider.stages);
  const groupIds = triage.newIndependentCandidates.map(row => row.id);
  assert.deepEqual(Object.keys(decisions).sort(), [...groupIds].sort(), 'decision coverage drifted');
  const in75Ids = new Set(sourceTopics.map(topic => topic.manualTriage.target));
  assert.equal(in75Ids.size, 39, 'source workflow ID count changed');
  const groups = triage.newIndependentCandidates.map(candidate => {
    const decision = decisions[candidate.id];
    assert.ok(decision.rows.every(id => baselineRows.has(id)), `unknown baseline row: ${candidate.id}`);
    assert.ok(decision.stages.every(id => stageKeys.has(id)), `unknown provider stage: ${candidate.id}`);
    assert.ok(decision.reason && (!decision.condition || decision.decision === 'conditional-contract'));
    const articles = sourceTopics.filter(topic => topic.manualTriage.target === candidate.id)
      .map(topic => ({ url: topic.url, title: topic.title.replace(/ \| DataGrip Documentation$/, ''),
        officialHtmlSha256: topic.officialHtmlSha256 }));
    assert.ok(articles.every(article => candidate.sourceUrls.includes(article.url)),
      `source URL not in triage: ${candidate.id}`);
    const sourceUrlsOutside75 = candidate.sourceUrls.filter(url =>
      !articles.some(article => article.url === url));
    const familyIds = families.families.filter(family => family.workflowIds.includes(candidate.id))
      .map(family => family.id);
    const crossLedgerMentions = otherProposals.candidates.filter(row => row.product === 'DataGrip' &&
      [...row.sameFlowCanonicalIds, ...row.adjacentCanonicalIds].includes(candidate.id))
      .map(row => row.id);
    return {
      id: candidate.id, title: candidate.title, decision: decision.decision,
      baselineRowIds: decision.rows, baselineLink: decision.decision === 'existing-row'
        ? 'direct-subflow-needs-checkpoints' : decision.rows.length ? 'adjacent-only' : 'none',
      reason: decision.reason, ...(decision.condition && { condition: decision.condition }),
      providerStageKeys: decision.stages,
      providerStageLink: decision.stages.length ? 'candidate-only-no-provider-gate-accepted' : 'not-a-connection-stage',
      workflowFamilyIds: familyIds, crossLedgerMentions,
      sourceArticlesIn75: articles, sourceUrlsOutside75,
      originalAppObserved: false, rocketbrainInstalledObserved: false, pairedAccepted: false
    };
  });
  const linkedUrls = groups.flatMap(group => group.sourceArticlesIn75.map(article => article.url));
  assert.deepEqual(linkedUrls.sort(), sourceTopics.map(topic => topic.url).sort(), '75 source articles not covered exactly once');
  const decisionsCount = Object.fromEntries(['existing-row', 'needs-specific-contract',
    'conditional-contract', 'duplicate'].map(name =>
    [name, groups.filter(group => group.decision === name).length]));
  return {
    schemaVersion: 1, asOf: '2026-12-06', status: 'provisional-source-reconciliation',
    inputs: ['docs/datagrip-official-topic-census-20261202.json',
      'docs/datagrip-p0-topic-triage-20261202.json',
      'docs/reference-requirements-20261201.json',
      'docs/datagrip-provider-stages-139.json',
      'docs/workflow-family-census-053-datagrip.json',
      'docs/official-candidate-reconciliation-132.json'],
    interpretation: '75 official articles map to 39 workflow IDs; the 42-group triage has three additional IDs. A group decision locates baseline acceptance checkpoints, not implemented code or installed parity. Multiple articles in one group may describe distinct branches and are not assumed duplicate features.',
    counts: {
      sourceArticles: 75, sourceWorkflowIds: in75Ids.size,
      triagedWorkflowGroups: groups.length, groupsOutside75: groups.length - in75Ids.size,
      baselineDataGripRows: baselineRows.size, providerFamilies: provider.providerFamilies,
      selectedProviderStageFamilies: provider.selectedFamilies,
      decisions: decisionsCount, originalAppObserved: 0,
      rocketbrainInstalledObserved: 0, pairedAccepted: 0,
      baselineRowsPromoted: 0, providerGatesAccepted: 0
    },
    groups
  };
}

export function checkDatagrip75FlowMap() {
  const expected = JSON.stringify(expectedDatagrip75FlowMap(), null, 2) + '\n';
  assert.equal(readFileSync(outputFile, 'utf8'), expected,
    'DataGrip 75-flow map drifted; rerun --write after reviewing source changes');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--write')) {
    writeFileSync(outputFile, JSON.stringify(expectedDatagrip75FlowMap(), null, 2) + '\n');
  } else checkDatagrip75FlowMap();
  console.log('DataGrip 75 official articles, 42 workflow groups and 96 baseline rows reconciled.');
}
