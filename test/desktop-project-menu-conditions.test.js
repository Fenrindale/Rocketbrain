'use strict';

// The rows of the Project view menus that the extension supplies are on wherever the tree's menu is (docs/desktop-03910-iml-layout.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');

test('a Project view row of the extension does not wait for keys the tree does not give its menus', () => {
  const source = fs.readFileSync(path.join(root, 'desktop', 'workbench', 'rocketbrainTitlebarMenu.ts'), 'utf8');
  const start = source.indexOf('export const intellijContextMenuSpec'), line = source.slice(start, source.indexOf('\n', start));
  const spec = JSON.parse(line.slice(line.indexOf(' = [') + 3).replace(/;\s*$/u, ''));
  const commands = new Set(), walk = rows => { for (const row of rows) { if (row === '-') continue; if (row.c) commands.add(row.c); if (row.s) walk(row.s); } };
  for (const place of spec) if (/^project-/u.test(place.place)) walk(place.items);
  const menus = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).contributes.menus['view/item/context'];
  const rows = menus.filter(entry => commands.has(entry.command) && /\bview == rocketbrain\.project\b/u.test(entry.when ?? ''));
  assert.ok(rows.some(entry => entry.command === 'rocketbrain.project.compareWith'));
  // The tree gives its menus the view and the row; the resource keys belong to editors. Installed 0.390.0 showed Compare With… off.
  assert.deepEqual(rows.filter(entry => /\bresource(?:Scheme|Filename|Extname|LangId|Path)\b/u.test(entry.when)).map(entry => entry.command), []);
});
