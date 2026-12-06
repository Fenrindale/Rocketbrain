import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const source = 'https://www.jetbrains.com/help/idea/2026.3/sitemap.xml';
const indexSource = 'https://www.jetbrains.com/help/idea/2026.3/llms.txt';
const args = process.argv.slice(2);
if (args.length > 2 || args.some(arg => arg.startsWith('--') && arg !== '--check'))
  throw Error('Usage: build-idea-official-topic-census-103.mjs [output.json] [--check]');
const check = args.includes('--check');
const output = path.resolve(args.find(arg => arg !== '--check') || 'docs/idea-official-topic-census-20261205.json');
const requirements = JSON.parse(await fs.readFile('docs/reference-requirements-20261201.json', 'utf8'));
const priorUiReview = JSON.parse(await fs.readFile('docs/idea-ui-reference-body-review-20261202.json', 'utf8'));

function slug(value) {
  try {
    const url = new URL(value);
    if (url.hostname !== 'www.jetbrains.com') return null;
    const match = /^\/help\/idea\/(?:2026\.3\/)?([^/?#]+\.html)(?:\.md)?$/u.exec(url.pathname);
    return match?.[1] || null;
  } catch { return null; }
}

const response = await fetch(source, { signal: AbortSignal.timeout(30000) });
if (!response.ok || !response.headers.get('content-type')?.includes('xml'))
  throw Error(`Official sitemap unavailable: HTTP ${response.status}`);
const xml = await response.text();
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/gu)].map(match =>
  match[1].replaceAll('&amp;', '&'));
if (urls.length < 1000 || urls.length > 5000) throw Error('Unexpected IntelliJ sitemap size.');
const unique = new Set(urls);
if (unique.size !== urls.length) throw Error('The official sitemap contains duplicate URLs.');
if (urls.some(url => !url.startsWith('https://www.jetbrains.com/help/idea/2026.3/')))
  throw Error('Unexpected official sitemap URL.');
const pageUrls = urls.filter(url => slug(url));
if (urls.length - pageUrls.length > 10) throw Error('Unexpected non-HTML sitemap resources.');
const indexResponse = await fetch(indexSource, { signal: AbortSignal.timeout(30000) });
if (!indexResponse.ok) throw Error(`Official topic index unavailable: HTTP ${indexResponse.status}`);
const index = await indexResponse.text();
const sectionDefs = [...index.matchAll(/^- \[([^\]\n]+) \(all pages\)\]\((https:\/\/www\.jetbrains\.com\/help\/idea\/2026\.3\/llms-[^)]+\.txt)\):\s*(\d+) pages$/gmu)]
  .map(match => ({ name: match[1], url: match[2], declaredPages: Number(match[3]) }));
if (sectionDefs.length < 15) throw Error('Official topic sections were not found.');
const titles = new Map(), sections = new Map();
function collect(text, section) {
  let count = 0;
  for (const match of text.matchAll(/^- \[([^\]\n]+)\]\((https:\/\/www\.jetbrains\.com\/help\/idea\/2026\.3\/[^)]+\.html\.md)\)/gmu)) {
    const key = slug(match[2]);
    if (!key) continue;
    if (!titles.has(key)) titles.set(key, match[1]);
    if (!sections.has(key)) sections.set(key, new Set());
    sections.get(key).add(section);
    count++;
  }
  return count;
}
collect(index, 'Top level');
for (let i = 0; i < sectionDefs.length; i += 4) {
  await Promise.all(sectionDefs.slice(i, i + 4).map(async section => {
    const response = await fetch(section.url, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw Error(`Official section unavailable: HTTP ${response.status}`);
    section.indexedPages = collect(await response.text(), section.name);
  }));
}
if (sectionDefs.some(section => section.indexedPages < Math.min(section.declaredPages, 2)))
  throw Error('An official topic section appears incomplete.');
const linked = new Map();
function link(url, id) {
  const key = slug(url);
  if (!key) return;
  if (!linked.has(key)) linked.set(key, new Set());
  linked.get(key).add(id);
}
for (const row of requirements.rows) {
  if (row.product === 'IntelliJ IDEA') link(row.referenceSource?.url, row.id);
}
for (const row of requirements.supplementalRequirements) {
  link(row.referenceSources?.idea, row.id);
}
const priorUiEntries = new Map(priorUiReview.entries.map(entry => [slug(entry.officialUrl), entry]));
if (priorUiEntries.size !== priorUiReview.entries.length || priorUiEntries.has(null))
  throw Error('Previous UI Reference review URLs are not unique official topics.');
const topics = pageUrls.map(url => {
  const key = slug(url);
  const ids = [...(linked.get(key) || [])].sort();
  const previous = priorUiEntries.get(key);
  return { slug: key, url, ...(titles.has(key) ? { officialTitle: titles.get(key) } : {}),
    ...(sections.has(key) ? { officialSections: [...sections.get(key)].sort() } : {}),
    ...(ids.length ? { historicalRequirementIds: ids } : {}),
    ...(previous ? { previousBodyReview: { verdict: previous.verdict,
      relatedIds: previous.relatedIds || [] } } : {}),
    triage: previous ? 'previous-body-reviewed-installed-unobserved' : 'unreviewed-official-index' };
}).sort((a, b) => a.slug.localeCompare(b.slug));
const linkedTopics = topics.filter(topic => topic.historicalRequirementIds?.length).length;
const priorReviewedTopics = topics.filter(topic => topic.previousBodyReview).length;
if (priorReviewedTopics !== priorUiReview.entries.length)
  throw Error('Previous UI Reference review is not fully represented in the current sitemap.');
const result = {
  schemaVersion: 1,
  asOf: new Date().toISOString().slice(0, 10),
  source,
  sourceSha256: createHash('sha256').update(xml).digest('hex'),
  indexSource,
  indexSha256: createHash('sha256').update(index).digest('hex'),
  scope: 'This pass read official sitemap and topic-index titles only, crosslinked a prior UI Reference body review, and observed no installed UI.',
  previousUiReferenceBodyReview: 'docs/idea-ui-reference-body-review-20261202.json',
  counts: { sitemapUrls: urls.length, nonHtmlResources: urls.length - topics.length,
    sitemapTopics: topics.length, historicallyLinkedTopics: linkedTopics,
    indexedTopics: topics.filter(topic => topic.officialTitle).length,
    unindexedTopics: topics.filter(topic => !topic.officialTitle).length,
    previouslyBodyReviewedTopics: priorReviewedTopics,
    topicsWithoutRecordedBodyReview: topics.length - priorReviewedTopics,
    notHistoricallyLinkedTopics: topics.length - linkedTopics },
  sectionIndex: sectionDefs,
  topics
};
const bytes = JSON.stringify(result, null, 2) + '\n';
if (check) {
  if (await fs.readFile(output, 'utf8') !== bytes)
    throw Error('Official topic census differs from the saved index. Review and regenerate it.');
} else await fs.writeFile(output, bytes);
console.log(JSON.stringify({ output, ...result.counts }));
