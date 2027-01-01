'use strict';

// The scopes of Find in Files that reach over the files of the project or into them: the texts of the libraries, the changed lines,
// a class hierarchy and the folders a build writes (docs/desktop-05850-search-scopes.md).
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { openFind } = require('./helpers/find-window-page');

const runtime = browserRuntime(), options = { skip: runtime.skip, timeout: 60_000 };
const project = '/work/shop', at = name => `${project}/${name}`, files = {
  'src/demo/Crate.java': 'package demo;\n\nclass Crate {\n    int crates;\n}\nclass Lid { Crate crate; }\n',
  'src/demo/BigCrate.java': 'package demo;\n\nclass BigCrate extends Crate {\n    int crateSize;\n}\n',
};
const library = 'rocketbrain-library:/m2/crates-1-sources.jar!/org/crates/Crate.java', told = { '/m2/crates-1-sources.jar!/org/crates/Crate.java': 'package org.crates;\n\npublic class Crate {\n    int needleCrate;\n}\n' };
const place = (line, column, text) => ({ uri: library, line, column, endLine: line, endColumn: column + 5, text, from: column - 1, to: column + 4 });
const scopes = [{ id: 'all', label: 'All Places' }, { id: 'project', label: 'Project Files' }, { id: 'hierarchy', label: 'Class Hierarchy' }, { id: 'changes', label: 'Only changes uncommitted to VCS in all files', group: 'Local Changes' }];
const answers = { 'rocketbrain.project.findModules': [{ name: 'shop' }], 'rocketbrain.project.findScopes': scopes, 'rocketbrain.project.findGroups': {}, 'rocketbrain.project.excludedFolders': [at('target'), '/work/other/build', project],
  'rocketbrain.project.findScope': { byId: { all: { beside: ['/scratches'], libraries: true }, hierarchy: { files: [at('src/demo/Crate.java'), at('src/demo/BigCrate.java')], lines: { [at('src/demo/Crate.java')]: [[3, 5]], [at('src/demo/BigCrate.java')]: [[3, 5]] } }, changes: { files: [at('src/demo/Crate.java')], lines: { [at('src/demo/Crate.java')]: [[4, 4]] } } } },
  'rocketbrain.project.findInLibraries': { wait: 500, value: { places: [place(3, 14, 'public class Crate {'), place(4, 15, '    int needleCrate;')], more: false } } };

async function open(t, more = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(), view = await openFind(page, { files, told, answers: { ...answers, ...more }, project }), settled = async (time = 230) => { await page.waitForTimeout(time); await page.waitForFunction(() => !/^Searching/.test(document.querySelector('.rb-fd-empty')?.textContent ?? '')); };
  return { ...view, page, settled, count: () => page.locator('.rb-fd-count').textContent(), rows: () => page.locator('.rb-fd-row').evaluateAll(list => list.map(row => `${row.querySelector('.rb-fd-code').textContent} | ${row.querySelector('.rb-fd-at').textContent}${row.classList.contains('rb-fd-library') ? ' (library)' : ''}`)),
    async type(text) { await page.getByRole('textbox', { name: 'Search', exact: true }).fill(text); await settled(); }, ran: name => view.calls.filter(([kind, id]) => kind === 'run' && id === `rocketbrain.${name}`).map(call => call[2]),
    async scope(label, now = '.rb-fd-combo') { await page.locator(now).last().click(); await page.locator('.rb-tool-window-context-menu').getByText(label, { exact: true }).click(); },
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}

test('All Places shows the files first, and the texts of the libraries when they are found', options, async t => {
  const view = await open(t), { page } = view; await view.run('findInFilesDialog'); await page.locator('.rb-fd-kind').getByText('Scope').click(); await view.type('crate');
  const own = await view.rows(); assert.equal(own.length, 5); assert.ok(own.every(row => !row.includes('(library)'))); assert.deepEqual(view.ran('project.findInLibraries'), [], 'Project Files has no libraries');
  await view.scope('All Places'); await view.settled(); assert.deepEqual(await view.rows(), own, 'what the disk has is there while the libraries are read');
  await view.settled(700); assert.deepEqual((await view.rows()).slice(own.length), ['public class Crate { | Crate.java 3 (library)', 'int needleCrate; | Crate.java 4 (library)']); await view.shot('all-places');
  const [asked] = view.ran('project.findInLibraries'); assert.deepEqual([asked.text, asked.regex, asked.words, asked.matchCase, asked.include, asked.exclude], ['crate', false, false, false, [], []]); assert.ok(asked.limit > 0 && asked.limit <= 100);
  // Its text is in the editor below, and Enter hands it to the Java engine.
  for (let step = 0; step < 6; step++) await page.keyboard.press('ArrowDown'); await page.waitForTimeout(250);
  assert.match(await page.locator('.rb-fd-preview').textContent(), /int needleCrate/u); assert.match(await page.locator('.rb-fd-file').textContent(), /Crate\.java.*crates-1-sources\.jar!\/org\/crates/u);
  await page.keyboard.press('Enter'); await page.waitForTimeout(50); const [chosen] = view.ran('project.openLibraryText'); assert.deepEqual([chosen.uri, chosen.line, chosen.column, chosen.endColumn, chosen.keep], [library, 4, 15, 20, false]);
});

test('a new search and the end of the window stop the search of the libraries', options, async t => {
  const view = await open(t, { 'rocketbrain.project.findInLibraries': { wait: 60_000, value: undefined } }); await view.run('findInFilesDialog'); await view.page.locator('.rb-fd-kind').getByText('Scope').click(); await view.scope('All Places');
  await view.type('crate'); assert.equal(view.ran('project.findInLibraries.stop').length, 0); await view.type('crates'); assert.equal(view.ran('project.findInLibraries.stop').length, 1);
  await view.page.keyboard.press('Escape'); await view.page.waitForTimeout(50); assert.deepEqual(view.ran('project.findInLibraries.stop'), view.ran('project.findInLibraries').map(asked => asked.id));
});

test('Replace in Files leaves the libraries alone', options, async t => {
  const view = await open(t); await view.run('replaceInFilesDialog'); await view.page.locator('.rb-fd-kind').getByText('Scope').click(); await view.scope('All Places'); await view.type('crate');
  assert.equal((await view.rows()).length, 5); assert.deepEqual(view.ran('project.findInLibraries'), []);
});

test('Class Hierarchy asks for the class and searches the lines of its classes', options, async t => {
  const answer = { 'rocketbrain.desktop.chooseClassDialog': 'demo.Crate' }, view = await open(t, answer), { page } = view; await view.run('findInFilesDialog'); await page.locator('.rb-fd-kind').getByText('Scope').click(); await view.type('crate');
  await view.scope('Class Hierarchy'); await view.settled(); assert.deepEqual(view.ran('desktop.chooseClassDialog').map(asked => asked.value), ['']); assert.deepEqual(view.ran('project.findScope').at(-1), { id: 'hierarchy', base: 'demo.Crate' });
  assert.deepEqual(await view.rows(), ['class BigCrate extends Crate { | BigCrate.java 3', 'int crateSize; | BigCrate.java 4', 'class Crate { | Crate.java 3', 'int crates; | Crate.java 4'], 'Lid is no class of the hierarchy');
  await view.scope('Only changes uncommitted to VCS in all files'); await view.settled(); assert.deepEqual(await view.rows(), ['int crates; | Crate.java 4'], 'only the changed line');
  await view.scope('Class Hierarchy'); await view.settled(); assert.deepEqual(view.ran('desktop.chooseClassDialog').map(asked => asked.value), ['', 'demo.Crate'], 'it offers the class of before');
});

test('without a class the scope stays as it was', options, async t => {
  const view = await open(t), { page } = view; await view.run('findInFilesDialog'); await page.locator('.rb-fd-kind').getByText('Scope').click(); await view.type('crate'); const before = await view.rows();
  await view.scope('Class Hierarchy'); await view.settled(); assert.deepEqual(await view.rows(), before); assert.match(await page.locator('.rb-fd-combo').last().textContent(), /Project Files/u); assert.equal(await page.locator('.rb-fd').count(), 1);
});

test('what a build writes is left out, and what Git ignores is not', options, async t => {
  const view = await open(t); await view.run('findInFilesDialog'); await view.type('crate');
  const [folder] = await view.page.evaluate(() => searches.at(-1).folderQueries); assert.deepEqual(Object.keys(folder.excludePattern[0].pattern).sort(), ['**/.git', 'target'], 'other projects and the project itself are no folders in it');
  assert.deepEqual([folder.disregardIgnoreFiles, folder.disregardGlobalIgnoreFiles, folder.disregardParentIgnoreFiles], [true, true, true]);
});
