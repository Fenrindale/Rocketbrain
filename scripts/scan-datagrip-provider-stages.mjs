#!/usr/bin/env node

// Read only: records the entry points that JetBrains documents in its 2026.3
// provider articles. The resulting record is reference evidence, not a claim
// that Rocketbrain implements a provider or that its installed UI was tested.
import fs from 'node:fs';

const root = new URL('../', import.meta.url);
const providerShard = JSON.parse(fs.readFileSync(new URL(
  'docs/requirements-coverage-ledger-20261202-providerApplicability-0001.json', root), 'utf8'));
const providerNames = new Set(providerShard.items.map((item) => item.provider));
const baseUrl = 'https://www.jetbrains.com/help/datagrip/2026.3/';
const indexUrl = `${baseUrl}data-sources-and-drivers-dialog.html`;

async function readPage(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.text();
}

function plainText(html) {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ');
}

const index = await readPage(indexUrl);
const providers = [...index.matchAll(/<a href="([^"]+\.html)"[^>]*>([^<]+)<\/a>/g)]
  .map((match) => ({ provider: match[2], officialUrl: new URL(match[1], baseUrl).href }))
  .filter((entry) => providerNames.has(entry.provider));
const unique = [...new Map(providers.map((entry) => [entry.provider, entry])).values()];
if (unique.length !== 29) throw new Error(`Expected 29 dedicated provider articles, got ${unique.length}`);

const records = [];
for (let i = 0; i < unique.length; i += 5) {
  records.push(...await Promise.all(unique.slice(i, i + 5).map(async (entry) => {
    const text = plainText(await readPage(entry.officialUrl));
    const explorer = text.includes('Find your new data source in Database Explorer');
    const query = text.includes('To write and run queries');
    const gridEditMentioned = text.includes('To view and edit data of a database object');
    const gridViewOnly = text.includes('To view data of a database object');
    if (!explorer || !query || gridEditMentioned === gridViewOnly) {
      throw new Error(`${entry.provider}: unexpected provider article stage wording`);
    }
    return {
      ...entry,
      explorer,
      query,
      grid: gridViewOnly ? 'view-only' : 'edit-mentioned',
    };
  })));
}

const result = {
  schemaVersion: 1,
  asOf: '2026-12-03',
  sourceIndex: indexUrl,
  interpretation: 'Official provider article entry points only. Grid edit wording does not prove every object is writable, Rocketbrain support, or installed UI parity.',
  dedicatedProviderArticles: records.length,
  records,
};
const output = `${JSON.stringify(result, null, 2)}\n`;
if (process.argv[2]) fs.writeFileSync(process.argv[2], output);
else process.stdout.write(output);
