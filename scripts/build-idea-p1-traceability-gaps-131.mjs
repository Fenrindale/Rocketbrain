import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const output = 'docs/idea-p1-traceability-gaps-131.json';
const successor = read('docs/requirements-successor-121.json');
const controls = read('docs/idea-ui-settings-controls-20261203.json');
const links = read('docs/ui-control-requirement-links-20261203.json');
const manifest = read('docs/requirements-coverage-ledger-20261202.json');
const bodyReview = read('docs/idea-official-body-review-addendum-131.json');
const bodyDigest = read('docs/idea-official-body-digest-backfill-133.json');
const priorityContracts = read('docs/idea-priority-control-acceptance-132.json');

const assert = (condition, message) => { if (!condition) throw Error(message); };
assert(bodyReview.counts.currentUniqueBodyReviewed === 1275, 'IDEA body-review count changed');
assert(bodyDigest.counts.digestTopicsAfterBackfill === 1275, 'IDEA digest count changed');

const ideaGroups = successor.candidateGroups.filter(group => group.products.includes('IntelliJ IDEA'));
assert(ideaGroups.length === 103, 'IDEA successor group count changed');
assert(new Set(ideaGroups.map(group => group.id)).size === ideaGroups.length, 'Duplicate IDEA candidate group');
assert(ideaGroups.every(group => group.proposedScreenIds.every(id => id.startsWith('DG-'))),
  'An IDEA screen proposal now exists and needs direct contract review');
const canonicalPaths = ['baselineFeatures', 'workflowGroups', 'mergedAliases', 'p0ScreenContracts']
  .flatMap(section => manifest.sections[section].shards.map(shard => shard.path));
const canonicalText = canonicalPaths.map(file => fs.readFileSync(path.join(root, file), 'utf8')).join('\n');

// This is a scoped static route search, never a negative installed-behavior verdict.
const routeCheckDefinitions = [
  ['IDEA-CAND-109-001', 'route-found', 'save project as template|manage project templates|projectTemplates?'],
  ['IDEA-CAND-109-002', 'not-located', 'modulith'],
  ['IDEA-CAND-109-003', 'route-found', 'registerJavadocActions|rocketbrain.java.javadoc.addAtDeclaration'],
  ['IDEA-CAND-110-003', 'route-found', 'projectFileNestingDialog|rocketbrain.project.fileNestingState'],
  ['IDEA-CAND-113-005', 'not-located', 'internationalize|string externalization|extract.{0,30}resource bundle'],
  ['IDEA-CAND-115-007', 'not-located', 'macro recording|record.{0,30}macro|play.{0,30}macro|editor macros'],
  ['IDEA-CAND-116-002', 'not-located', 'path variables|unresolved.variable prompt'],
  ['IDEA-CAND-116-004', 'not-located', 'external tools settings|register.{0,30}external tool|create.{0,30}external tool'],
  ['IDEA-CAND-116-010', 'not-located', 'file watchers?'],
  ['IDEA-CAND-117-005', 'not-located', 'resource bundles?|locale.aware properties'],
  ['IDEA-CAND-123-002', 'not-located', '\\bflyway\\b'],
  ['IDEA-CAND-123-004', 'not-located', '\\bliquibase\\b'],
  ['IDEA-CAND-123-005', 'not-located', 'message destination|receiver gutter'],
  ['IDEA-CAND-128-001', 'not-located', 'scheduled.method|scheduled.task'],
  ['IDEA-CAND-129-001', 'not-located', 'thymeleaf'],
  ['IDEA-CAND-110-001', 'route-found', 'menus-toolbars'],
  ['IDEA-CAND-114-001', 'route-found', 'rocketbrain.bookmarks.toggle'],
  ['IDEA-CAND-115-001', 'route-found', 'Distraction Free Mode'],
  ['IDEA-CAND-115-005', 'route-found', 'rocketbrain.java.workbench.runAnything'],
  ['IDEA-CAND-115-008', 'route-found', 'rocketbrain.todo.open'],
  ['IDEA-CAND-115-009', 'route-found', 'rocketbrain.desktop.checkForUpdates']
];
const runtimeFiles = [];
function walk(directory) {
  for (const entry of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
    const relative = path.posix.join(directory.replaceAll('\\', '/'), entry.name);
    if (entry.isDirectory()) { walk(relative); continue; }
    if (!/\.(?:js|cjs|mjs|ts|json)$/.test(entry.name) || /(?:\.test\.|signature-compiler-sources)/.test(entry.name)) continue;
    runtimeFiles.push(relative);
  }
}
walk('src'); walk('desktop'); runtimeFiles.push('package.json');
const sourceBodies = runtimeFiles.map(file => ({ file, text: fs.readFileSync(path.join(root, file), 'utf8') }));
const routeChecks = new Map();
for (const [id, expectation, pattern] of routeCheckDefinitions) {
  assert(ideaGroups.some(group => group.id === id), `Unknown route check ${id}`);
  const matches = sourceBodies.filter(source => new RegExp(pattern, 'i').test(source.text)).map(source => source.file);
  assert((matches.length > 0) === (expectation === 'route-found'), `Route marker expectation changed for ${id}: ${matches.join(', ')}`);
  routeChecks.set(id, { assessment: expectation === 'route-found' ? 'owned-source-marker-found' : 'no-dedicated-owned-source-marker-located',
    searchedPattern: pattern, matchedPaths: matches });
}
const runAnythingRuntimePaths = ['src/java/run-anything.js', 'src/java/workbench.js'];
for (const file of runAnythingRuntimePaths) {
  const source = sourceBodies.find(item => item.file === file);
  assert(source && /runAnything|run-anything/.test(source.text), `Run Anything runtime path changed: ${file}`);
}
routeChecks.get('IDEA-CAND-115-005').reviewedRuntimePaths = runAnythingRuntimePaths;

const reviewNext = new Set([
  'IDEA-CAND-109-001', 'IDEA-CAND-109-003', 'IDEA-CAND-110-001', 'IDEA-CAND-110-002',
  'IDEA-CAND-110-003', 'IDEA-CAND-110-004', 'IDEA-CAND-112-003', 'IDEA-CAND-113-001',
  'IDEA-CAND-113-005', 'IDEA-CAND-115-001', 'IDEA-CAND-115-005', 'IDEA-CAND-115-007',
  'IDEA-CAND-115-008', 'IDEA-CAND-115-009', 'IDEA-CAND-116-002', 'IDEA-CAND-116-004',
  'IDEA-CAND-116-010', 'IDEA-CAND-117-005', 'IDEA-CAND-119-002', 'IDEA-CAND-123-005',
  'IDEA-CAND-128-001', 'IDEA-CAND-129-001'
]);
const groups = ideaGroups.map(group => {
  const ideaSource = group.sourceRecords.filter(file => /^docs\/idea-official-body-review-addendum-/.test(file));
  assert(ideaSource.length === 1, `Expected one IDEA source record for ${group.id}`);
  const entry = read(ideaSource[0]).entries.find(value => value.newRequirementCandidate?.id === group.id);
  assert(entry && entry.officialUrl && entry.markdownBodySha256 && entry.documented, `Incomplete IDEA source for ${group.id}`);
  assert(!canonicalText.includes(`"${group.id}"`), `Candidate ID entered frozen canonical ledger: ${group.id}`);
  return {
    id: group.id, title: group.title, priority: reviewNext.has(group.id) ? 'review-next' : 'triage',
    products: group.products, relatedBroadRequirementIds: group.relatedExistingIds,
    existingGapAliases: group.existingGapAliases,
    officialEvidence: { url: entry.officialUrl, localRecord: ideaSource[0], bodySha256: entry.markdownBodySha256 },
    documented: entry.documented,
    traceability: { dedicatedAcceptedCandidateIdInFrozenLedger: false,
      acceptedIdeaScreenContractIds: [], proposedCrossProductScreenIds: group.proposedScreenIds,
      ownedSourceRoute: routeChecks.get(group.id) ?? { assessment: 'not-reviewed-in-this-audit' } },
    verification: { originalInstalledUi: 'unknown', rocketbrainInstalledUi: 'unknown', sameInputParity: 'unknown' }
  };
});

const linkedPages = new Map(links.pages.filter(page => page.product === 'IntelliJ IDEA').map(page => [page.id, page]));
const priorityContractIds = new Set(priorityContracts.rows.map(row => row.id));
assert(priorityContracts.rows.length === 25 && priorityContractIds.size === 25,
  'Prioritized IDEA control contracts changed');
const settingsPages = controls.pages.map(page => {
  const id = `IDEA-UI-${page.number}`;
  const linked = linkedPages.get(id);
  assert(linked && linked.rows.length === page.controls.length, `UI control linkage changed for ${id}`);
  assert(linked.exactP0ScreenIds.length === 0, `An IDEA settings P0 screen now links to ${id}`);
  const rowsById = new Map(linked.rows.map(row => [row.id, row]));
  const rows = page.controls.map(control => {
    const rowId = `${id}:L${control.sourceMarkdownLine}`;
    const link = rowsById.get(rowId);
    assert(link?.association === 'page-context-only', `Individual IDEA row linkage changed: ${rowId}`);
    return { id: rowId, label: control.label, section: control.section, sourceMarkdownLine: control.sourceMarkdownLine,
      association: link.association,
      individualAcceptanceContract: priorityContractIds.has(rowId)
        ? { file: 'docs/idea-priority-control-acceptance-132.json', rowId } : false,
      originalInstalledUi: 'unknown', rocketbrainInstalledUi: 'unknown' };
  });
  return { id, title: page.title, officialUrl: page.officialUrl, bodySha256: page.bodySha256,
    localRecord: 'docs/idea-ui-settings-controls-20261203.json',
    linkageRecord: 'docs/ui-control-requirement-links-20261203.json',
    relatedBroadRequirementIds: page.relatedIds, acceptedIdeaScreenContractIds: linked.exactP0ScreenIds, rows };
});
assert(settingsPages.reduce((sum, page) => sum + page.rows.length, 0) === 226, 'IDEA control row count changed');
assert(settingsPages.flatMap(page => page.rows).filter(row => row.individualAcceptanceContract).length === 25,
  'Prioritized IDEA contracts do not match the official settings rows');
assert(links.counts.directRowAcceptanceContracts === 0, 'Individual UI control contracts changed');

const result = {
  schemaVersion: 1, asOf: '2026-12-06', product: 'IntelliJ IDEA 2026.3',
  purpose: 'P0-external successor workflow and individual settings-control traceability gaps; not implementation or installed parity scoring.',
  evidenceBoundary: {
    officialTopicsWithBodyReview: bodyReview.counts.currentUniqueBodyReviewed,
    officialTopicsWithDigest: bodyDigest.counts.digestTopicsAfterBackfill,
    originalInstalledBehavior: 'unknown-for-these-candidate-workflows-and-settings-rows',
    rocketbrainInstalledBehavior: 'unknown-for-these-candidate-workflows-and-settings-rows',
    sourceRouteSearch: 'Static marker search of owned src/, desktop/, and package.json runtime files; excludes tests and Code OSS upstream. A missing marker is a review lead, not proof of absent functionality.',
    sourceFiles: ['docs/requirements-successor-121.json', 'docs/idea-ui-settings-controls-20261203.json',
      'docs/ui-control-requirement-links-20261203.json', 'docs/requirements-coverage-ledger-20261202.json',
      'docs/idea-official-body-review-addendum-131.json', 'docs/idea-official-body-digest-backfill-133.json',
      'docs/idea-priority-control-acceptance-132.json']
  },
  counts: { ideaCandidateGroups: groups.length,
    ideaOnlyCandidateGroups: groups.filter(group => group.products.length === 1).length,
    sharedCandidateGroups: groups.filter(group => group.products.length > 1).length,
    candidateGroupsWithAcceptedIdeaScreenContract: 0,
    candidateGroupsWithOwnedSourceMarker: groups.filter(group => group.traceability.ownedSourceRoute.assessment === 'owned-source-marker-found').length,
    candidateGroupsWithNoDedicatedOwnedSourceMarkerLocated: groups.filter(group => group.traceability.ownedSourceRoute.assessment === 'no-dedicated-owned-source-marker-located').length,
    candidateGroupsWithoutSourceRouteReview: groups.filter(group => group.traceability.ownedSourceRoute.assessment === 'not-reviewed-in-this-audit').length,
    settingsPages: settingsPages.length, settingsRows: settingsPages.reduce((sum, page) => sum + page.rows.length, 0),
    settingsRowsWithIndividualAcceptanceContract: 25, pairedInstalledRows: 0 },
  workflowCandidates: groups, settingsControlPages: settingsPages
};
const serialized = JSON.stringify(result, null, 2) + '\n';
if (process.argv.includes('--check')) {
  assert(fs.readFileSync(path.join(root, output), 'utf8') === serialized, 'IDEA traceability ledger is stale');
} else fs.writeFileSync(path.join(root, output), serialized);
console.log(`${output}: ${result.counts.ideaCandidateGroups} IDEA candidate groups, ${result.counts.settingsRows} settings controls, ${result.counts.candidateGroupsWithNoDedicatedOwnedSourceMarkerLocated} source leads, ${result.counts.candidateGroupsWithOwnedSourceMarker} bounded routes`);
