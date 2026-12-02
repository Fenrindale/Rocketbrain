import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = JSON.parse(fs.readFileSync(path.join(repository,
  'docs/idea-ui-reference-body-review-20261202.json'), 'utf8'));
const output = path.join(repository, 'docs/idea-ui-settings-controls-20261203.json');
const selected = [755, 757, 758, 835];
const headerLabels = new Set(['Item', 'Option', 'Button', 'Icon']);
const pageAssessments = {
  755: {
    kind: 'actionable-settings-with-conditional-sections',
    applicability: 'mixed-product-plugin-platform-project',
    documentedExamples: ['Angular component navigation', 'Gradle project build behavior',
      'Database actions', 'Docker and Dev Containers'],
  },
  757: {
    kind: 'actionable-settings',
    applicability: 'some-theme-and-platform-conditions',
    documentedExamples: ['Islands themes: different tool window background',
      'Windows and Linux: main menu display'],
  },
  758: {
    kind: 'actionable-settings',
    applicability: 'some-plugin-and-restart-conditions',
    documentedExamples: ['CSS plugin: color preview', 'PHP plugin: PHP and Blade highlighting',
      'Ruby plugin: RDoc highlighting applies after restart'],
  },
  835: {
    kind: 'actionable-settings',
    applicability: 'some-database-context-conditions',
    documentedExamples: ['Database object title options require database objects'],
  },
};
const cacheFlag = process.argv.indexOf('--cache');
const cache = cacheFlag >= 0 ? process.argv[cacheFlag + 1] : null;
if (!cache || !fs.statSync(cache, { throwIfNoEntry: false })?.isDirectory()) {
  throw new Error('Pass --cache <local official idea-pages directory>.');
}

function digest(value) { return createHash('sha256').update(value).digest('hex'); }
function label(value) {
  return value.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ').replace(/`/g, '').replace(/\s+/g, ' ').trim();
}
function page(number) {
  const entry = source.entries.find(item => item.number === number);
  if (!entry) throw new Error(`Missing UI Reference page ${number}.`);
  const filename = path.join(cache, digest(entry.officialUrl) + '.md');
  const body = fs.readFileSync(filename);
  if (digest(body) !== entry.bodySha256) throw new Error(`Official body hash changed: ${number}.`);
  let section = entry.title;
  const controls = [];
  for (const [index, line] of body.toString('utf8').split(/\r?\n/).entries()) {
    if (/^## /.test(line)) section = line.slice(3).trim();
    if (!/^\|/.test(line)) continue;
    const first = line.split('|')[1]?.trim();
    if (!first || /^:?-{3,}:?$/.test(first)) continue;
    const name = label(first);
    if (!name || headerLabels.has(name)) continue;
    controls.push({ label: name, section, sourceMarkdownLine: index + 1,
      installedReferenceState: 'not-observed', rocketbrainInstalledState: 'not-observed' });
  }
  return { number, title: entry.title, officialUrl: entry.officialUrl,
    bodySha256: entry.bodySha256, relatedIds: entry.relatedIds,
    assessment: pageAssessments[number], controlRows: controls.length, controls };
}
const pages = selected.map(page);
const inventory = {
  schemaVersion: 1, asOf: '2026-12-03', product: 'IntelliJ IDEA 2026.3',
  purpose: 'Documented UI control labels to check in installed Settings; these rows are not implementation or parity results.',
  sourceReview: 'docs/idea-ui-reference-body-review-20261202.json',
  scope: 'Four priority Settings pages. Advanced Settings entries include optional plugin and platform conditions; applicability remains to be assessed per entry.',
  originalInstalledControlsObserved: 0, rocketbrainInstalledControlsPaired: 0,
  pageCount: pages.length, controlRows: pages.reduce((sum, item) => sum + item.controlRows, 0), pages
};
const serialized = JSON.stringify(inventory, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(output, 'utf8') !== serialized) throw new Error('Settings control inventory is stale.');
  console.log(`Settings control inventory valid: ${inventory.pageCount} pages, ${inventory.controlRows} rows.`);
} else {
  fs.writeFileSync(output, serialized);
  console.log(`Wrote ${path.relative(repository, output)}: ${inventory.pageCount} pages, ${inventory.controlRows} rows.`);
}
