import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const topicSource = path.join(repository, 'docs/datagrip-official-topic-census-20261202.json');
const output = path.join(repository, 'docs/datagrip-ui-reference-controls-20261203.json');
const cacheFlag = process.argv.indexOf('--cache');
const cache = cacheFlag >= 0 ? process.argv[cacheFlag + 1] : null;
if (!cache || !fs.statSync(cache, { throwIfNoEntry: false })?.isDirectory()) {
  throw new Error('Pass --cache <local official dg-pages directory>.');
}

const topics = JSON.parse(fs.readFileSync(topicSource, 'utf8')).topics;
if (topics.length !== 557) throw new Error('The official DataGrip topic census changed.');
const digest = value => createHash('sha256').update(value).digest('hex');
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—' };
function plain(value) {
  return value.replace(/<img\b[^>]*\balt="([^"]*)"[^>]*>/gi, ' $1 ')
    .replace(/<br\s*\/?\s*>/gi, ' ').replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (_, name) => {
      if (name[0] === '#') {
        const code = name[1]?.toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
        return Number.isInteger(code) && code <= 0x10ffff ? String.fromCodePoint(code) : _;
      }
      return entities[name.toLowerCase()] ?? _;
    }).replace(/\s+/g, ' ').trim();
}

function pageType(slug) {
  if (slug === 'advanced-settings' || slug.startsWith('settings-') || slug === 'system-settings' ||
      slug.startsWith('code-style-')) return 'settings';
  if (slug.includes('dialog')) return 'dialog';
  if (slug.includes('tool-window') || slug === 'output-and-results') return 'tool-window';
  return 'other-ui-reference';
}

const pages = [];
for (const topic of topics) {
  const slug = topic.url.split('/').at(-1).replace(/\.html$/, '');
  const file = path.join(cache, `${slug}.html`);
  const html = fs.readFileSync(file);
  if (digest(html) !== topic.officialHtmlSha256) throw new Error(`Official page hash changed: ${slug}`);
  const body = html.toString('utf8');
  const breadcrumbs = body.match(/<body\b[^>]*\bdata-breadcrumbs="([^"]*)"/)?.[1];
  if (!breadcrumbs?.includes('UI_Reference.topic|Reference')) continue;
  const headings = [...body.matchAll(/<h[2-4]\b[^>]*>([\s\S]*?)<\/h[2-4]>/g)]
    .map(match => ({ at: match.index, title: plain(match[1]) }));
  const tables = [...body.matchAll(/<table\b/g)].map(match => match.index);
  const rows = [];
  const lastRowByTable = new Map();
  for (const row of body.matchAll(/<tr\b[^>]*>\s*<td\b[^>]*>([\s\S]*?)<\/td>/g)) {
    // Some official pages nest tables. Count their rows without treating the inner closing tag as the outer table's end.
    const table = tables.filter(at => at < row.index).length;
    const index = (lastRowByTable.get(table) ?? 0) + 1;
    lastRowByTable.set(table, index);
    const section = headings.filter(item => item.at < row.index).at(-1)?.title ?? '';
    const label = plain(row[1]);
    rows.push({ table, row: index, section,
      ...(!label ? { labelUnavailable: 'unlabeled-icon-or-layout-row' }
        : label.length <= 160 ? { label }
          : { labelSha256: digest(label), labelOmitted: 'explanatory-text-over-160-chars' }) });
  }
  pages.push({ slug, title: topic.title.replace(/ \| DataGrip Documentation$/, ''), officialUrl: topic.url,
    officialHtmlSha256: topic.officialHtmlSha256, priorDocumentVerdict: topic.manualTriage?.verdict ?? null,
    priorDocumentTarget: topic.manualTriage?.target ?? null, pageType: pageType(slug),
    tableCount: tables.length, tableRows: rows.length, rows });
}

const prioritySlugs = [
  'advanced-settings', 'settings-appearance', 'settings-editor-appearance', 'settings-editor-tabs',
  'settings-keymap', 'settings-tools-database-data-views', 'settings-preferences-dialog',
  'menus-and-toolbars-appearance-settings'
];
const priority = prioritySlugs.map(slug => {
  const page = pages.find(item => item.slug === slug);
  if (!page) throw new Error(`Missing priority UI page: ${slug}`);
  return { slug, tableRows: page.tableRows };
});
const result = {
  schemaVersion: 1, asOf: '2026-12-03', product: 'DataGrip 2026.3',
  purpose: 'Official UI Reference table labels for later installed-screen inspection. A row is not necessarily an actionable control.',
  sourceReview: 'docs/datagrip-official-topic-census-20261202.json',
  scope: 'Every UI Reference breadcrumb among 557 cached official pages; only table first-column labels are retained, not descriptions or original UI assets.',
  installedObservationsRecordedHere: 0,
  topicCountVerified: topics.length, pageCount: pages.length,
  tableRows: pages.reduce((sum, page) => sum + page.tableRows, 0),
  priorityPages: priority,
  priorityTableRows: priority.reduce((sum, page) => sum + page.tableRows, 0),
  pages
};
if (result.pageCount !== 141 || result.tableRows !== 1462 || result.priorityTableRows !== 252) {
  throw new Error(`UI Reference structure changed: ${result.pageCount} pages, ${result.tableRows} rows, ${result.priorityTableRows} priority rows.`);
}
const serialized = JSON.stringify(result, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(output, 'utf8') !== serialized) throw new Error('DataGrip UI Reference control census is stale.');
  console.log(`DataGrip UI Reference census valid: ${result.pageCount} pages, ${result.tableRows} table rows; priority ${priority.length} pages, ${result.priorityTableRows} table rows.`);
} else {
  fs.writeFileSync(output, serialized);
  console.log(`Wrote ${path.relative(repository, output)}: ${result.pageCount} pages, ${result.tableRows} table rows; priority ${priority.length} pages, ${result.priorityTableRows} table rows.`);
}
