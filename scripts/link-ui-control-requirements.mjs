import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sources = {
  idea: 'docs/idea-ui-settings-controls-20261203.json',
  datagrip: 'docs/datagrip-ui-reference-controls-20261203.json',
  requirements: 'docs/requirements-coverage-ledger-20261202.json',
  review: 'docs/ui-control-review-decisions-20261203.json',
  mixed: 'docs/ui-control-mixed-row-decisions-20261203.json'
};
const destination = path.join(root, 'docs/ui-control-requirement-links-20261203.json');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const read = relative => {
  const bytes = fs.readFileSync(path.join(root, relative));
  return { value: JSON.parse(bytes.toString('utf8')), sha256: digest(bytes), path: relative };
};
const loaded = Object.fromEntries(Object.entries(sources).map(([key, relative]) => [key, read(relative)]));
const idea = loaded.idea.value, datagrip = loaded.datagrip.value,
  requirements = loaded.requirements.value, review = loaded.review.value,
  mixed = loaded.mixed.value;
if (idea.pageCount !== 4 || idea.controlRows !== 226 || datagrip.pageCount !== 141 ||
    datagrip.tableRows !== 1462 || requirements.sections.baselineFeatures.count !== 216 ||
    requirements.sections.workflowGroups.count !== 184 || requirements.sections.p0ScreenContracts.count !== 45) {
  throw new Error('The reviewed source census changed; inspect it before relinking UI rows.');
}

function sectionItems(name) {
  const section = requirements.sections[name];
  const items = section.shards.flatMap(shard => {
    const file = read(shard.path);
    if (file.sha256 !== shard.sha256 || Buffer.byteLength(fs.readFileSync(path.join(root, shard.path))) !== shard.bytes) {
      throw new Error('A requirement shard changed: ' + shard.path);
    }
    return file.value.items;
  });
  if (items.length !== section.count) throw new Error('Requirement section length changed: ' + name);
  return items;
}
const canonical = ['baselineFeatures', 'workflowGroups', 'p0ScreenContracts'].flatMap(sectionItems);
const canonicalIds = new Set(canonical.map(item => item.id));
if (canonicalIds.size !== canonical.length) throw new Error('Canonical requirement IDs are not unique.');
if (review.schemaVersion !== 1 || review.source !== sources.datagrip ||
    review.sourceSha256 !== loaded.datagrip.sha256 || review.decisions.length !== 61) {
  throw new Error('The reviewed DataGrip orphan-page census changed.');
}
const candidateIds = new Set(review.gapCandidates.map(candidate => candidate.id));
if (candidateIds.size !== review.gapCandidates.length ||
    [...candidateIds].some(id => canonicalIds.has(id))) {
  throw new Error('Gap candidate IDs are duplicated or collide with canonical IDs.');
}
if (mixed.schemaVersion !== 1 || mixed.source !== sources.datagrip ||
    mixed.sourceSha256 !== loaded.datagrip.sha256 || mixed.candidateGroups.length !== 37 ||
    mixed.decisions.length !== 145) {
  throw new Error('The reviewed mixed-page row census changed.');
}
for (const candidate of mixed.candidateGroups) {
  if (!candidate.id || candidateIds.has(candidate.id) || canonicalIds.has(candidate.id) ||
      !candidate.title || !candidate.entry || !candidate.result ||
      !Number.isInteger(candidate.sourceTable) || candidate.sourceTable < 1 || candidate.sourceTable > 37) {
    throw new Error('Mixed-page candidate ID is missing or collides: ' + candidate.id);
  }
  candidateIds.add(candidate.id);
}
const reviewBySlug = new Map();
const reviewKinds = new Set(['existing-exact-context', 'existing-partial-context',
  'distinct-gap', 'conditional-gap', 'conditional-scope-review', 'mixed-row-review',
  'reference-data-not-control', 'index-no-control-rows']);
for (const decision of review.decisions) {
  if (reviewBySlug.has(decision.slug) || !reviewKinds.has(decision.kind)) {
    throw new Error('Duplicate or invalid reviewed UI page: ' + decision.slug);
  }
  if ((decision.canonicalContextIds || []).some(id => !canonicalIds.has(id)) ||
      (decision.candidateIds || []).some(id => !candidateIds.has(id))) {
    throw new Error('Unrecognized reviewed requirement ID: ' + decision.slug);
  }
  if (decision.kind.startsWith('existing-') !== Boolean(decision.canonicalContextIds?.length)) {
    throw new Error('Canonical context must be explicit on existing-page decisions: ' + decision.slug);
  }
  reviewBySlug.set(decision.slug, decision);
}
const p0ByOfficialUrl = new Map();
for (const item of canonical.filter(item => item.id.startsWith('P0-SCREEN-'))) {
  for (const url of item.provenance?.officialUrls || []) {
    const ids = p0ByOfficialUrl.get(url) || [];
    ids.push(item.id);
    p0ByOfficialUrl.set(url, ids);
  }
}
const asOfficialUrl = url => url.replace(/\.md$/, '');
const sourceRowKey = (pageId, rowId) => pageId + ':' + rowId;
const legacyTokens = value => String(value || '').match(/\b(?:IDEA|DG|BOTH|P0)-[A-Z0-9-]+\b/g) || [];
const mixedKinds = new Set(['setting-gap', 'conditional-setting-gap', 'platform-deferred-setting-gap']);
const mixedSourceRows = new Map();
for (const page of datagrip.pages.filter(page => ['advanced-settings', 'settings-tools-database-other'].includes(page.slug))) {
  for (const row of page.rows) {
    const id = sourceRowKey('DG-UI-' + page.slug, `T${row.table}R${row.row}`);
    if (mixedSourceRows.has(id)) throw new Error('Duplicate mixed-page source row: ' + id);
    mixedSourceRows.set(id, row);
  }
}
const mixedById = new Map();
for (const decision of mixed.decisions) {
  const id = sourceRowKey('DG-UI-' + decision.slug, decision.rowKey);
  const sourceRow = mixedSourceRows.get(id);
  const candidateTable = mixed.candidateGroups.find(candidate => candidate.id === decision.candidateIds?.[0])?.sourceTable;
  if (!sourceRow || mixedById.has(id) || sourceRow.label !== decision.sourceLabel ||
      !mixedKinds.has(decision.kind) || !decision.candidateIds?.length ||
      decision.candidateIds.some(candidateId => !candidateIds.has(candidateId)) ||
      (decision.canonicalContextIds || []).some(contextId => !canonicalIds.has(contextId)) ||
      (decision.kind !== 'setting-gap' && !decision.condition) ||
      (decision.slug === 'advanced-settings' &&
        (decision.candidateIds.length !== 1 || candidateTable !== sourceRow?.table)) ||
      (decision.slug === 'settings-tools-database-other' &&
        (decision.candidateIds.length !== 1 || decision.candidateIds[0] !== 'DG-UI-CAND-DATABASE-OTHER-001' ||
          !decision.expectedEffect))) {
    throw new Error('Unreviewed, duplicate or stale mixed-page row: ' + id);
  }
  mixedById.set(id, decision);
}
if (mixedSourceRows.size !== 145 || mixedById.size !== mixedSourceRows.size) {
  throw new Error('All 145 mixed-page rows require an individual disposition.');
}

function linkedPage({ product, id, url, sourcePageSha256, priorDocumentVerdict, legacyTargets,
  rows, applicability, reviewDecision }) {
  const tokens = [...new Set(legacyTargets)];
  const canonicalContextIds = [...new Set([...tokens.filter(token => canonicalIds.has(token)),
    ...(reviewDecision?.canonicalContextIds || [])])];
  const unresolvedPriorIds = tokens.filter(token => !canonicalIds.has(token));
  const exactP0ScreenIds = p0ByOfficialUrl.get(asOfficialUrl(url)) || [];
  const contextualIds = [...new Set([...canonicalContextIds, ...exactP0ScreenIds])];
  const association = contextualIds.length ? 'page-context-only' : 'orphan-unmapped';
  const rowIds = new Set();
  const mappedRows = rows.map(row => {
    const rowId = sourceRowKey(id, row.key);
    if (rowIds.has(rowId)) throw new Error('Duplicate UI row: ' + rowId);
    rowIds.add(rowId);
    const disposition = mixedById.get(rowId);
    return {
      id: rowId, association,
      applicability: disposition ? disposition.kind === 'setting-gap' ? 'reviewed-core-setting'
        : disposition.kind === 'platform-deferred-setting-gap' ? 'platform-deferred-review'
          : 'conditional-review' : applicability,
      ...(disposition ? { reviewedDisposition: {
        kind: disposition.kind, candidateIds: disposition.candidateIds,
        canonicalContextIds: disposition.canonicalContextIds || [],
        condition: disposition.condition || null,
        expectedEffect: disposition.expectedEffect || null
      } } : {})
    };
  });
  return { id, product, officialUrl: asOfficialUrl(url), sourcePageSha256,
    priorDocumentVerdict, canonicalContextIds, exactP0ScreenIds,
    unresolvedPriorIds, association, applicability,
    reviewedDecision: reviewDecision ? {
      kind: reviewDecision.kind,
      candidateIds: reviewDecision.candidateIds || [],
      condition: reviewDecision.condition || null,
      note: reviewDecision.note || null
    } : null,
    rows: mappedRows };
}

const pages = [];
for (const page of idea.pages) {
  if (page.controls.length !== page.controlRows) throw new Error('IDEA page row count changed: ' + page.number);
  pages.push(linkedPage({
    product: 'IntelliJ IDEA', id: 'IDEA-UI-' + page.number, url: page.officialUrl,
    sourcePageSha256: page.bodySha256, priorDocumentVerdict: page.assessment.kind,
    legacyTargets: page.relatedIds,
    rows: page.controls.map(row => ({ key: 'L' + row.sourceMarkdownLine })),
    applicability: page.number === 755 ? 'mixed-plugin-platform-project-review' : 'not-assessed'
  }));
}
for (const page of datagrip.pages) {
  if (page.rows.length !== page.tableRows) throw new Error('DataGrip page row count changed: ' + page.slug);
  const legacyTargets = legacyTokens(page.priorDocumentTarget);
  const wasOrphan = !legacyTargets.some(token => canonicalIds.has(token)) &&
    !p0ByOfficialUrl.has(asOfficialUrl(page.officialUrl));
  const reviewDecision = reviewBySlug.get(page.slug);
  if (wasOrphan !== Boolean(reviewDecision)) {
    throw new Error('A new or removed DataGrip orphan page needs explicit review: ' + page.slug);
  }
  if (reviewDecision?.kind === 'index-no-control-rows' && page.tableRows !== 0) {
    throw new Error('An index-only decision has control rows: ' + page.slug);
  }
  if (reviewDecision?.kind === 'reference-data-not-control' && page.tableRows === 0) {
    throw new Error('Reference-data decision has no rows: ' + page.slug);
  }
  pages.push(linkedPage({
    product: 'DataGrip', id: 'DG-UI-' + page.slug, url: page.officialUrl,
    sourcePageSha256: page.officialHtmlSha256, priorDocumentVerdict: page.priorDocumentVerdict,
    legacyTargets, reviewDecision,
    rows: page.rows.map(row => ({ key: `T${row.table}R${row.row}` })),
    applicability: page.priorDocumentVerdict === 'settings-vendor-plugin' || page.slug === 'advanced-settings'
      ? 'mixed-vendor-plugin-review' : reviewDecision?.condition ? 'conditional-review' : 'not-assessed'
  }));
}
const rowIds = new Set(pages.flatMap(page => page.rows.map(row => row.id)));
if (pages.length !== 145 || rowIds.size !== 1688) throw new Error('UI row IDs or totals changed.');
const orphanRowIds = pages.flatMap(page => page.rows.filter(row => row.association === 'orphan-unmapped').map(row => row.id));
const reviewedPages = pages.filter(page => page.reviewedDecision);
const reviewedCounts = Object.fromEntries([...reviewKinds].sort().map(kind => [kind, {
  pages: reviewedPages.filter(page => page.reviewedDecision.kind === kind).length,
  rows: reviewedPages.filter(page => page.reviewedDecision.kind === kind)
    .reduce((sum, page) => sum + page.rows.length, 0)
}]));
if (reviewedPages.length !== 61 || reviewedPages.reduce((sum, page) => sum + page.rows.length, 0) !== 696) {
  throw new Error('The original orphan-page review no longer covers exactly 61 pages and 696 rows.');
}
const output = {
  schemaVersion: 1, asOf: '2026-12-03',
  purpose: 'Page-context links for official UI table rows. A link is not a row-level acceptance contract, implemented feature, or installed parity result.',
  sourceFiles: Object.fromEntries(Object.entries(loaded).map(([key, file]) => [key, { path: file.path, sha256: file.sha256 }])),
  rowIdentity: 'IDEA source Markdown line or DataGrip table and row position within a version-pinned official page',
  observationDefault: { referenceInstalled: 'not-observed', rocketbrainInstalled: 'not-observed', pairedSameConditions: 'not-observed' },
  counts: {
    pages: pages.length, rows: rowIds.size,
    pageContextLinkedPages: pages.filter(page => page.association === 'page-context-only').length,
    pageContextLinkedRows: rowIds.size - orphanRowIds.length,
    orphanPages: pages.filter(page => page.association === 'orphan-unmapped').length,
    orphanRows: orphanRowIds.length,
    newlyLinkedContextRows: reviewedPages.filter(page => page.association === 'page-context-only')
      .reduce((sum, page) => sum + page.rows.length, 0),
    reviewedOriginalOrphanPages: reviewedPages.length,
    reviewedOriginalOrphanRows: 696,
    reviewedDisposition: reviewedCounts,
    applicabilityReviewRows: pages.flatMap(page => page.rows).filter(row => row.applicability !== 'not-assessed').length,
    mixedRowDispositionRows: mixedById.size,
    mixedCoreSettingRows: [...mixedById.values()].filter(decision => decision.kind === 'setting-gap').length,
    mixedConditionalSettingRows: [...mixedById.values()].filter(decision => decision.kind === 'conditional-setting-gap').length,
    mixedPlatformDeferredRows: [...mixedById.values()].filter(decision => decision.kind === 'platform-deferred-setting-gap').length,
    mixedNewCandidateGroups: mixed.candidateGroups.length,
    directRowAcceptanceContracts: 0,
    installedPairedRows: 0
  },
  pages,
  orphanRowIds
};
const serialized = JSON.stringify(output, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(destination, 'utf8') !== serialized) throw new Error('UI requirement links are stale.');
  console.log(`UI links valid: ${output.counts.pages} pages, ${output.counts.rows} rows, ${output.counts.orphanRows} unmapped rows.`);
} else if (process.argv.length === 2) {
  fs.writeFileSync(destination, serialized, 'utf8');
  console.log(`Wrote ${path.relative(root, destination)}: ${output.counts.pages} pages, ${output.counts.rows} rows, ${output.counts.orphanRows} unmapped rows.`);
} else throw new Error('Usage: node scripts/link-ui-control-requirements.mjs [--check]');
