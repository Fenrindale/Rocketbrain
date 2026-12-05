import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const source = 'https://www.jetbrains.com/help/idea/2026.3/sitemap.xml';
const indexSource = 'https://www.jetbrains.com/help/idea/2026.3/llms.txt';
const output = path.resolve(process.argv[2] || 'docs/idea-official-topic-census-20261205.json');
const requirements = JSON.parse(await fs.readFile('docs/reference-requirements-20261201.json', 'utf8'));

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
const topics = pageUrls.map(url => {
  const key = slug(url);
  const ids = [...(linked.get(key) || [])].sort();
  return { slug: key, url, ...(titles.has(key) ? { officialTitle: titles.get(key) } : {}),
    ...(sections.has(key) ? { officialSections: [...sections.get(key)].sort() } : {}),
    ...(ids.length ? { historicalRequirementIds: ids } : {}),
    triage: 'unreviewed-official-index' };
}).sort((a, b) => a.slug.localeCompare(b.slug));
const linkedTopics = topics.filter(topic => topic.historicalRequirementIds?.length).length;
const result = {
  schemaVersion: 1,
  asOf: new Date().toISOString().slice(0, 10),
  source,
  sourceSha256: createHash('sha256').update(xml).digest('hex'),
  indexSource,
  indexSha256: createHash('sha256').update(index).digest('hex'),
  scope: 'Official IntelliJ IDEA 2026.3 sitemap and topic-index titles only; no article-body or installed-UI observation.',
  counts: { sitemapUrls: urls.length, nonHtmlResources: urls.length - topics.length,
    sitemapTopics: topics.length, historicallyLinkedTopics: linkedTopics,
    indexedTopics: topics.filter(topic => topic.officialTitle).length,
    unindexedTopics: topics.filter(topic => !topic.officialTitle).length,
    unreviewedTopics: topics.length, notHistoricallyLinkedTopics: topics.length - linkedTopics },
  sectionIndex: sectionDefs,
  topics
};
await fs.writeFile(output, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ output, ...result.counts }));
