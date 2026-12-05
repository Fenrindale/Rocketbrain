import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';

const args = process.argv.slice(2);
if (args.some(arg => !['--check', '--verify-live'].includes(arg)) || new Set(args).size !== args.length) {
  throw Error('Usage: node scripts/build-datagrip-official-topic-overlay-105.mjs [--check] [--verify-live]');
}
const check = args.includes('--check');
const verifyLive = args.includes('--verify-live');
const outputJson = 'docs/datagrip-official-topic-overlay-20261205.json';
const outputMarkdown = 'docs/datagrip-official-topic-overlay-20261205.md';
const inputs = {
  census: 'docs/datagrip-official-topic-census-20261202.json',
  triage: 'docs/datagrip-p0-topic-triage-20261202.json',
  requirements: 'docs/reference-requirements-20261201.json',
  inventory: 'docs/datagrip-functional-inventory-20261202.json',
  screenCandidates: 'docs/datagrip-ui-reference-screen-candidates-104.json',
};
const data = Object.fromEntries(await Promise.all(Object.entries(inputs).map(async ([name, file]) =>
  [name, JSON.parse(await fs.readFile(file, 'utf8'))])));

function assert(condition, message) {
  if (!condition) throw Error(message);
}
function slug(url) {
  try {
    const parsed = new URL(url);
    if (parsed.origin !== 'https://www.jetbrains.com' || parsed.search || parsed.hash) return null;
    return /^\/help\/datagrip\/(?:2026\.3\/)?([A-Za-z0-9_-]+\.html)$/u.exec(parsed.pathname)?.[1] ?? null;
  } catch { return null; }
}
function officialUrl(key) {
  return `https://www.jetbrains.com/help/datagrip/2026.3/${key}`;
}
const { census, triage, requirements, inventory, screenCandidates } = data;
assert(census.source === 'https://www.jetbrains.com/help/datagrip/2026.3/sitemap.xml', 'Unexpected sitemap source');
assert(census.topics.length === 557 && triage.rows.length === 557, 'Unexpected source topic count');
assert(inventory.source?.sitemapUrlCount === 557 &&
  /^[a-f0-9]{64}$/u.test(inventory.source?.sitemapSnapshotSha256 ?? ''), 'Missing source sitemap snapshot');
assert(census.manualTriageSummary?.officialBodyChecked === 557 && triage.bodyReviewMethod?.fullArticle,
  'Prior aggregate full-body review claim has changed');

function uniqueBySlug(items, getUrl, label) {
  const map = new Map();
  for (const item of items) {
    const key = slug(getUrl(item));
    assert(key && !map.has(key), `${label}: missing or duplicate official topic ${getUrl(item)}`);
    map.set(key, item);
  }
  return map;
}
const censusBySlug = uniqueBySlug(census.topics, topic => topic.url, 'census');
const triageBySlug = uniqueBySlug(triage.rows, row => row.url, 'triage');
const screenBySlug = uniqueBySlug(screenCandidates.candidates, row => row.officialUrl, 'screen candidate');
assert(censusBySlug.size === triageBySlug.size && [...censusBySlug.keys()].every(key => triageBySlug.has(key)),
  'Triage and sitemap topic sets differ');
assert([...screenBySlug.keys()].every(key => censusBySlug.has(key)), 'Screen candidate outside sitemap');
assert(screenCandidates.candidates.length === screenCandidates.candidatePageCount, 'Screen candidate count changed');

const links = new Map();
const outsideSitemap = new Map();
function link(url, id, source) {
  if (!url) return;
  const key = slug(url);
  if (!key) {
    const bucket = outsideSitemap.get(url) ?? { url, ids: new Set(), sources: new Set() };
    bucket.ids.add(id);
    bucket.sources.add(source);
    outsideSitemap.set(url, bucket);
    return;
  }
  assert(censusBySlug.has(key), `Requirement topic absent from sitemap: ${id} ${url}`);
  const bucket = links.get(key) ?? { ids: new Set(), sources: new Set() };
  bucket.ids.add(id);
  bucket.sources.add(source);
  links.set(key, bucket);
}
for (const row of inventory.rows) link(row.officialReference?.url, row.id, 'functional-inventory-row');
for (const row of inventory.gaps) for (const url of row.officialUrls ?? [])
  link(url, row.id, 'functional-inventory-gap');
for (const row of requirements.rows) if (row.product === 'DataGrip')
  link(row.referenceSource?.url, row.id, 'reference-requirement-row');
for (const row of requirements.supplementalRequirements)
  link(row.referenceSources?.datagrip, row.id, 'supplemental-requirement');

const topics = [...censusBySlug].sort(([a], [b]) => a.localeCompare(b, 'en')).map(([key, topic]) => {
  const prior = triageBySlug.get(key);
  assert(topic.url === officialUrl(key) && prior.url === topic.url, `Unexpected versioned URL: ${key}`);
  assert(topic.title && prior.title === topic.title, `Title mismatch: ${key}`);
  assert(topic.officialHtmlSha256 === prior.officialHtmlSha256 && /^[a-f0-9]{64}$/u.test(topic.officialHtmlSha256),
    `Official HTML digest mismatch: ${key}`);
  assert(topic.manualTriage?.reviewBasis === 'official-page-body' && prior.reviewBasis === 'official-page-body',
    `No recorded body review: ${key}`);
  assert(topic.manualTriage?.verdict === prior.verdict && topic.manualTriage?.target === prior.target,
    `Prior triage mismatch: ${key}`);
  const direct = links.get(key);
  const screen = screenBySlug.get(key);
  return {
    slug: key,
    url: topic.url,
    title: topic.title,
    category: { kind: 'project-triage-not-official-taxonomy', workGroup: prior.workGroup, verdict: prior.verdict },
    priorBodyReview: {
      status: 'recorded-official-page-body',
      scope: prior.bodyReviewScope ?? 'not-stated-per-row',
      officialHtmlSha256: topic.officialHtmlSha256,
    },
    firstPassKind: topic.kind,
    triageTarget: prior.target,
    directRequirementIds: [...(direct?.ids ?? [])].sort(),
    directRequirementSources: [...(direct?.sources ?? [])].sort(),
    screenCandidateIds: screen ? [screen.id] : [],
  };
});
const byVerdict = Object.fromEntries([...new Set(topics.map(t => t.category.verdict))].sort().map(value =>
  [value, topics.filter(t => t.category.verdict === value).length]));
const byWorkGroup = Object.fromEntries([...new Set(topics.map(t => t.category.workGroup))].sort().map(value =>
  [value, topics.filter(t => t.category.workGroup === value).length]));
assert(JSON.stringify(byVerdict) === JSON.stringify(Object.fromEntries(Object.entries(triage.counts.byVerdict).sort())),
  'Verdict category totals changed');
const outside = [...outsideSitemap.values()].sort((a, b) => a.url.localeCompare(b.url, 'en')).map(item =>
  ({ url: item.url, ids: [...item.ids].sort(), sources: [...item.sources].sort() }));

// These are additional screen-observation candidates, not missing features or unreviewed article bodies.
const prioritySlugs = [
  'confirm-drop-dialog.html',
  'customize-actions-menus-and-toolbars.html',
  'project-analysis.html',
  'configuring-scopes-and-file-colors.html',
  'reporting-connection-issues.html',
  'reporting-database-objects-list-in-the-database-tree-is-not-accurate.html',
  'generating-code.html',
  'notifications.html',
];
const topicBySlug = new Map(topics.map(topic => [topic.slug, topic]));
const priorityScreenReview = prioritySlugs.map(key => {
  const topic = topicBySlug.get(key);
  assert(topic && topic.screenCandidateIds.length === 0 &&
    topic.category.verdict === 'new-independent-flow', `Priority screen already captured or absent: ${key}`);
  return {
    slug: key, url: topic.url, title: topic.title, category: topic.category.workGroup,
    directRequirementIds: topic.directRequirementIds,
    reason: 'Prior official body review exists; absent from the 25 supplemental screen-candidate pages. Inspect the installed workflow before writing an acceptance claim.',
  };
});
const counts = {
  sitemapHtmlTopics: topics.length,
  previouslyRecordedBodyReviewed: topics.filter(t => t.priorBodyReview.status === 'recorded-official-page-body').length,
  explicitFullArticleScopeRows: topics.filter(t => t.priorBodyReview.scope.startsWith('full-official-article-text')).length,
  bodyReviewedWithNoPerRowScope: topics.filter(t => t.priorBodyReview.scope === 'not-stated-per-row').length,
  indexOnly: topics.filter(t => t.priorBodyReview.status !== 'recorded-official-page-body').length,
  topicsWithDirectRequirementLink: topics.filter(t => t.directRequirementIds.length).length,
  topicsWithoutDirectRequirementLink: topics.filter(t => !t.directRequirementIds.length).length,
  supplementalScreenCandidateTopics: topics.filter(t => t.screenCandidateIds.length).length,
  outsideSitemapReferenceUrls: outside.length,
  byVerdict,
  byWorkGroup,
};
assert(counts.indexOnly === 0 && counts.supplementalScreenCandidateTopics === 25, 'Coverage changed');
assert(counts.explicitFullArticleScopeRows + counts.bodyReviewedWithNoPerRowScope === 557,
  'Unexpected per-row review scopes');
const result = {
  schemaVersion: 1,
  asOf: '2026-12-05',
  product: 'DataGrip 2026.3',
  source: census.source,
  sourceSnapshotSha256: inventory.source.sitemapSnapshotSha256,
  inputFiles: inputs,
  interpretation: 'This joins previously recorded official article body reviews to exact official URL requirement pointers. Categories are Rocketbrain triage labels, not JetBrains taxonomy. It adds no original-app or Rocketbrain installed interaction and makes no feature or parity claim.',
  priorAggregateFullArticleClaim: triage.bodyReviewMethod.fullArticle,
  counts,
  priorityScreenReview,
  referenceUrlsOutsideThisSitemap: outside,
  topics,
};

const markdown = [
  '# DataGrip 2026.3 official topic overlay',
  '',
  'This deterministic index joins the existing JetBrains sitemap and recorded article-body triage to Rocketbrain requirement URLs. It does not assess installed-product behavior or implementation parity. The complete per-topic list is in the adjacent JSON file.',
  '',
  `- Official HTML topics: **${counts.sitemapHtmlTopics}**; previously recorded body reviews: **${counts.previouslyRecordedBodyReviewed}**; index-only topics: **${counts.indexOnly}**.`,
  `- Explicit full-article scope on a topic row: **${counts.explicitFullArticleScopeRows}**; body-reviewed rows without a per-row scope field: **${counts.bodyReviewedWithNoPerRowScope}**. The prior triage file claims full-article review for all 557 in aggregate.`,
  `- Topics with an exact direct requirement URL: **${counts.topicsWithDirectRequirementLink}**; without: **${counts.topicsWithoutDirectRequirementLink}**. An absent direct link does not mean a missing feature.`,
  `- Previously proposed supplemental screen pages: **${counts.supplementalScreenCandidateTopics}**; requirement reference URLs outside the 2026.3 HTML sitemap: **${counts.outsideSitemapReferenceUrls}**.`,
  '',
  '## Project triage categories',
  '',
  '| Recorded body-review verdict | Topics |',
  '| --- | ---: |',
  ...Object.entries(byVerdict).map(([name, count]) => `| ${name} | ${count} |`),
  '',
  'These are existing Rocketbrain triage categories, not sections supplied by the official sitemap.',
  '',
  '## Additional screen review queue',
  '',
  'These eight user-facing pages were triaged as independent flows, but were not included in the separate 25-page supplemental screen-candidate ledger. Their official article bodies were already reviewed. Inspect entry, dialog, cancellation, result, and persistence in the installed applications before accepting a screen contract. Existing P0 screen contracts were not reassessed by this overlay.',
  '',
  '| Topic | Work group | Direct requirement IDs |',
  '| --- | --- | --- |',
  ...priorityScreenReview.map(topic => `| [${topic.title.replaceAll(' | DataGrip Documentation', '').replaceAll('|', '\\|')}](${topic.url}) | ${topic.category} | ${topic.directRequirementIds.join(', ') || '—'} |`),
  '',
  '## Rebuild and check',
  '',
  '`node scripts/build-datagrip-official-topic-overlay-105.mjs --check` compares both files byte for byte. Add `--verify-live` to compare the current official sitemap URL set and SHA-256 with the saved source snapshot. The live check does not read article bodies or claim that current pages have unchanged text.',
  '',
].join('\n');

if (verifyLive) {
  const response = await fetch(census.source, { signal: AbortSignal.timeout(30000) });
  assert(response.ok, `Official sitemap unavailable: HTTP ${response.status}`);
  const xml = await response.text();
  const liveHash = createHash('sha256').update(xml).digest('hex');
  assert(liveHash === result.sourceSnapshotSha256, 'Official sitemap SHA-256 differs from source snapshot');
  const liveUrls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/gu)].map(match => match[1].replaceAll('&amp;', '&'));
  assert(liveUrls.length === topics.length && new Set(liveUrls).size === topics.length,
    'Live sitemap count or uniqueness differs');
  assert(liveUrls.every(url => censusBySlug.get(slug(url))?.url === url), 'Live sitemap URL set differs');
}
for (const [file, bytes] of [[outputJson, JSON.stringify(result, null, 2) + '\n'], [outputMarkdown, markdown]]) {
  if (check) assert(await fs.readFile(file, 'utf8') === bytes, `Generated file changed: ${file}`);
  else await fs.writeFile(file, bytes);
}
console.log(JSON.stringify({ outputJson, outputMarkdown, verifyLive, counts }));
