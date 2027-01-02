'use strict';

// The context menus of the rows of Files that are no file and no directory of the project, and the buttons in the header of Database Explorer
// (docs/desktop-05790-files-menus.md).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime();
const bundled = file => {
  const code = esbuild.buildSync({ entryPoints: [path.join(workbench, file)], bundle: true, write: false, format: 'cjs', platform: 'node', external: ['vs/*'] }).outputFiles[0].text, module = { exports: {} };
  new Function('module', 'exports', 'require', code)(module, module.exports, require);
  return module.exports;
};
const { filesMenus, filesRowsBy } = bundled('rocketbrainFilesMenu.ts');
const specLine = fs.readFileSync(path.join(workbench, 'rocketbrainTitlebarMenu.ts'), 'utf8').split('\n').find(line => line.startsWith('export const datagripContextMenuSpec'));
const recorded = JSON.parse(specLine.slice(specLine.indexOf('= [') + 2, specLine.lastIndexOf(']') + 1));
const menus = new Map(filesMenus(recorded).map(menu => [menu.place.replace('files-', ''), menu]));

// As DataGrip 2026.3 shows them, `~` for a row that is off there. More rows are off here; those are named in the document.
const FIRST = 'Attach Directory to Project…; New>; |; Cut [Ctrl+X]; Copy [Ctrl+C]; Copy Path/Reference…; Paste [Ctrl+V]; |; Add to Agent Context; |; Find Usages [Alt+F7]; Find in Files… [Ctrl+Shift+F]; Replace in Files… [Ctrl+Shift+R]; Inspect Code…; |; ';
const LAST = '; |; Open In>; |; Local History>; Repair IDE on File; Reload from Disk; |; Compare With… [Ctrl+D]; |; Diagrams>';
const NEW = 'SQL File; |; File; Scratch File [Ctrl+Alt+Shift+Insert]; Directory; Markdown File', CONSOLE_NEW = `${NEW}; Query Console [Ctrl+Shift+Q]; Query File… [Ctrl+Alt+Shift+Q]`;
const expected = {
  root: [`${FIRST}Rename… [Shift+F6]; Refactor>; Bookmarks>; |; Reformat Code [Ctrl+Alt+L]; Detach Directory from Project…; Exclude from Project${LAST}`, `${NEW}; |; Data Source in Path`,
    'Rename… [Shift+F6]; |; ~Inline… [Ctrl+Alt+N]; |; Move Directory… [F6]; Copy Directory… [F5]; ~Safe Delete… [Alt+Delete]'],
  special: ['Attach Directory to Project…; New>; |; ~Cut [Ctrl+X]; ~Copy [Ctrl+C]; Copy Path/Reference…; Paste [Ctrl+V]; |; Inspect Code…; |; ~Rename… [Shift+F6]; Refactor>; ~Bookmarks; |; Repair IDE on File; |; Diagrams>', 'SQL File; |; Scratch File [Ctrl+Alt+Shift+Insert]',
    '~Rename… [Shift+F6]; |; ~Copy… [F5]'],
  consoles: [`${FIRST}Rename… [Shift+F6]; Refactor>; Bookmarks>; |; Reformat Code [Ctrl+Alt+L]; Delete… [Delete]${LAST}`, NEW],
  source: [`${FIRST}~Rename… [Shift+F6]; Refactor>; Bookmarks>; |; Reformat Code [Ctrl+Alt+L]; Delete… [Delete]${LAST}`, CONSOLE_NEW],
  console: [`${FIRST.replace('Find in Files… [Ctrl+Shift+F]; Replace in Files… [Ctrl+Shift+R]; ', '')}Rename… [Shift+F6]; Refactor>; Bookmarks>; |; Reformat Code [Ctrl+Alt+L]; Delete… [Delete]; Override File Type; |; Open in Right Split [Shift+Enter]${LAST.slice(3)}`, CONSOLE_NEW,
    'Rename… [Shift+F6]; |; ~Inline… [Ctrl+Alt+N]; |; Move File… [F6]; Copy File… [F5]; Safe Delete… [Alt+Delete]']
};
const line = (items, off) => items.filter(item => item.t !== 'Git').map(item => item === '-' ? '|' : (off.has(item.t) ? '~' : '') + item.t + (item.s ? '>' : '') + (item.k ? ` [${item.k}]` : '')).join('; ');
const offIn = text => new Set([...text.matchAll(/(?:^|; )~([^;[>]+?)(?= \[|>|;|$)/gu)].map(found => found[1]));
const under = (menu, title) => menu.items.find(item => item.t === title).s, commandsOf = items => items.flatMap(item => item === '-' ? [] : [...item.c ? [item] : [], ...commandsOf(item.s ?? [])]);

test('the rows of Files have the menus of DataGrip, in its order', () => {
  for (const [place, [text, making, changing]] of Object.entries(expected)) {
    const menu = menus.get(place), off = offIn(text);
    assert.equal(line(menu.items, off), text, place); assert.equal(line(under(menu, 'New'), offIn(making)), making, `${place} › New`);
    if (changing) assert.equal(line(under(menu, 'Refactor'), offIn(changing)), changing, `${place} › Refactor`);
    for (const item of menu.items) if (off.has(item.t)) assert.ok(!item.c && !item.s?.length, `${place} › ${item.t} is off in the original`);
  }
  // Scratch Files was not looked at in DataGrip: it is a folder whose files are changed as those of the project, and it stays itself.
  const own = menus.get('scratches').items; for (const title of ['Cut', 'Copy', 'Rename…', 'Delete…']) assert.equal(own.find(item => item.t === title).c, undefined, title);
  assert.equal(own.find(item => item.t === 'Paste').c, 'rocketbrain.project.pasteFiles'); assert.ok(under(menus.get('scratches'), 'New').some(item => item.t === 'File' && item.c));
});

test('each of these rows has one menu, which takes the place of the rows an extension gives it', () => {
  const kinds = { projectRoot: 'root', attachedRoot: 'root', defaultAttachedRoot: 'root', special: 'special', scratches: 'scratches', consoles: 'consoles', consoleSource: 'source', consoleSourceOrphan: 'source', consoleDirectory: 'source', console: 'console' };
  const holds = (condition, kind) => { const [, view, item] = /^view == (\S+) && viewItem =~ \/(.+)\/$/u.exec(condition); return view === 'rocketbrain.dbFiles' && new RegExp(item, 'u').test(`rocketbrain.dbFiles.${kind}`); };
  for (const [kind, place] of Object.entries(kinds)) {
    assert.deepEqual([...menus].filter(([, menu]) => holds(menu.scope, kind)).map(([name]) => name), [place], kind);
    for (const menu of menus.values()) assert.ok(holds(menu.whole, kind), kind);
  }
  // A file, a directory, an excluded one and the project without a folder keep what they have.
  for (const kind of ['file', 'file.typed', 'directory', 'excludedFile', 'excludedDirectory', 'defaultProject']) for (const menu of menus.values()) assert.ok(!holds(menu.scope, kind) && !holds(menu.whole, kind), kind);
});

test('the rows run what works on them', () => {
  const at = (place, title, more) => { const items = menus.get(place).items, item = (more ? items.find(row => row.t === title).s : items).find(row => row.t === (more ?? title)); return item.c; }, consoles = 'rocketbrain.db.files.';
  assert.equal(at('root', 'Detach Directory from Project…'), 'rocketbrain.db.project.detachDirectory');
  assert.equal(menus.get('root').items.find(row => row.t === 'Detach Directory from Project…').e, 'viewItem != rocketbrain.dbFiles.projectRoot');
  for (const title of ['Cut', 'Rename…', 'Exclude from Project']) assert.equal(at('root', title), undefined, title);
  assert.deepEqual([at('root', 'Copy'), at('root', 'Refactor', 'Copy Directory…'), at('root', 'Refactor', 'Move Directory…')], ['rocketbrain.project.copyFiles', 'rocketbrain.db.files.copyItem', undefined]);
  assert.deepEqual([at('source', 'Delete…'), at('consoles', 'Delete…'), at('console', 'Delete…')], [`${consoles}deleteConsoles`, `${consoles}deleteConsoles`, `${consoles}deleteConsole`]);
  assert.deepEqual([at('source', 'New', 'SQL File'), at('source', 'New', 'Directory'), at('source', 'New', 'File'), at('consoles', 'New', 'SQL File')], [`${consoles}newSqlFile`, `${consoles}newDirectory`, undefined, undefined]);
  assert.deepEqual(['Rename…', 'Move File…', 'Copy File…', 'Safe Delete…'].map(title => at('console', 'Refactor', title)), ['renameConsole', 'moveConsole', 'copyItem', 'deleteConsole'].map(name => consoles + name));
  // What is outside of the project has no history here, and no bookmark.
  for (const place of ['scratches', 'consoles', 'source', 'console']) { assert.equal(at(place, 'Local History', 'Show History…'), undefined, place); assert.equal(at(place, 'Bookmarks', 'Add Bookmark'), undefined, place); }
});

test('every command of these menus is there', () => {
  const root = path.join(__dirname, '..'), sources = ['src/extension.js', 'src/scratch-files.js', 'src/project-files-vscode.js', 'src/project-new-elements.js', 'src/find-in-files-vscode.js', 'src/db/datagrip-files-vscode.js', 'src/db/datagrip-projects-vscode.js', 'src/java/cache-recovery-vscode.js']
    .map(file => fs.readFileSync(path.join(root, file), 'utf8')).join('\n'), inWorkbench = fs.readdirSync(workbench).filter(file => file.endsWith('.ts') && file !== 'rocketbrainFilesMenu.ts' && file !== 'rocketbrainTitlebarMenu.ts').map(file => fs.readFileSync(path.join(workbench, file), 'utf8')).join('\n');
  const manifest = new Set(require('../package.json').contributes.commands.map(({ command }) => command));
  for (const [place, menu] of menus) for (const { t, c } of commandsOf(menu.items)) assert.ok(manifest.has(c) || sources.includes(`'${c}'`) || inWorkbench.includes(`'${c}'`) || inWorkbench.includes(`${c.split('.').at(-1)}`), `${place} › ${t}: ${c}`);
});

test('a line never stands first, last or beside another one', () => {
  assert.deepEqual(filesRowsBy([{ t: 'a' }, '-', { t: 'b' }, '-', { t: 'c' }], { a: () => undefined }).map(row => row.t ?? row), ['b', '-', 'c']);
  assert.deepEqual(filesRowsBy([{ t: 'a' }, '-', { t: 'b' }, '-', { t: 'c' }], { b: () => undefined, c: () => undefined }).map(row => row.t ?? row), ['a']);
  for (const menu of menus.values()) { const rows = menu.items; assert.ok(rows[0] !== '-' && rows.at(-1) !== '-' && !rows.some((row, at) => row === '-' && rows[at + 1] === '-'), menu.place); }
});

test('Shorten Tab Titles has a check mark for its setting', () => {
  const row = recorded.find(menu => menu.menu === 'tab').items.find(item => item.t === 'Shorten Tab Titles');
  assert.deepEqual(row, { t: 'Shorten Tab Titles', c: 'rocketbrain.db.files.shortenTabTitles', on: 'config.rocketbrain.database.editorTabs.shortenNames' });
  const { SHORTEN, registerEditorTabNames } = require('../src/db/editor-tab-names'), commands = new Map(), written = [], held = { 'editorTabs.shortenNames': undefined };
  const names = registerEditorTabNames({ window: {}, commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose() {} }; }, executeCommand: async () => true },
    workspace: { getConfiguration: () => ({ get: (key, fallback) => held[key] ?? fallback, update: async (...args) => { written.push(args); held[args[0]] = args[1]; } }) } }, { describe: () => undefined, desktop: true });
  assert.equal(SHORTEN, row.c);
  return commands.get(SHORTEN)().then(() => commands.get(SHORTEN)()).then(() => { names.dispose(); assert.deepEqual(written, [['editorTabs.shortenNames', false, true], ['editorTabs.shortenNames', true, true]]); });
});

test('the header of Database Explorer has Scroll from Editor, Expand All and Collapse All before Options', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 700, height: 500 } });
  await page.setContent('<!DOCTYPE html><header class="composite title"><div class="title-label">Database Explorer</div><button class="rb-tool-header-options" aria-label="Options"></button><button class="rb-tool-header-hide" aria-label="Hide"></button></header>');
  await page.addScriptTag({ content: esbuild.buildSync({ entryPoints: [path.join(workbench, 'rocketbrainFilesMenu.ts')], bundle: true, format: 'iife', globalName: 'rb', write: false }).outputFiles[0].text });
  await page.evaluate(() => {
    const options = document.querySelector('.rb-tool-header-options'), called = window.called = [], row = (handle, state = 1) => ({ handle, collapsibleState: state });
    const below = { shop: ['shop.tables', 'shop.views'], 'shop.tables': ['orders'], orders: ['id'], books: ['books.tables'] };
    const tree = window.tree = { visible: true, root: { children: [row('shop'), row('books')] }, async expand(item) {
      called.push(item.handle);
      // The source is read anew while it opens: other rows for the same things stand in the tree then.
      if (item.handle === 'shop.views' && called.filter(name => name === 'shop.views').length === 1) { tree.root.children = [row('shop'), row('books')]; return; }
      if (item.handle === 'silent') return;
      item.children = (below[item.handle] ?? []).map(name => row(name, below[name] || name === 'shop.views' ? 1 : 0));
      if (window.stopAt === item.handle) document.querySelector('[aria-label="Collapse All"]').click();
    } };
    window.show = on => window.rb.updateDatabaseHeader(options, on, { tree: () => tree, follows: () => window.follows, run: async id => { called.push(id); }, error: reason => { called.push(String(reason)); } });
    window.show(true); window.show(true);
  });
  const labels = () => page.getByRole('button').evaluateAll(items => items.map(item => item.getAttribute('aria-label')));
  assert.deepEqual(await labels(), ['Scroll from Editor', 'Expand All', 'Collapse All', 'Options', 'Hide']);
  await page.getByRole('button', { name: 'Scroll from Editor' }).click();
  await page.getByRole('button', { name: 'Collapse All' }).click();
  assert.deepEqual(await page.evaluate(() => window.called.splice(0)), ['rocketbrain.database.scrollFromEditor', 'workbench.actions.treeView.rocketbrain.databases.collapseAll']);
  await page.getByRole('button', { name: 'Expand All' }).click();
  await page.waitForFunction(() => window.called.includes('orders'));
  // Rows that were drawn anew are opened too.
  const opened = await page.evaluate(() => window.called.splice(0)), openRows = await page.evaluate(() => { const names = [], walk = rows => { for (const row of rows ?? []) { if (row.collapsibleState && row.children) names.push(row.handle); walk(row.children); } }; walk(window.tree.root.children); return names.sort(); });
  assert.deepEqual(openRows, ['books', 'orders', 'shop', 'shop.tables', 'shop.views']); assert.ok(opened.filter(name => name === 'shop').length === 2);
  // Collapse All ends what Expand All still has before it.
  await page.evaluate(() => { window.tree.root.children = window.tree.root.children.map(({ handle }) => ({ handle, collapsibleState: 1 })); window.stopAt = 'shop'; });
  await page.getByRole('button', { name: 'Expand All' }).click(); await page.waitForTimeout(50);
  assert.deepEqual(await page.evaluate(() => window.called.splice(0)), ['shop', 'workbench.actions.treeView.rocketbrain.databases.collapseAll']);
  // While Autoscroll from Editor is on, Scroll from Editor is not there.
  await page.evaluate(() => { window.follows = true; window.show(true); window.show(true); }); assert.deepEqual(await labels(), ['Expand All', 'Collapse All', 'Options', 'Hide']);
  await page.evaluate(() => { window.follows = false; window.show(true); }); assert.deepEqual(await labels(), ['Scroll from Editor', 'Expand All', 'Collapse All', 'Options', 'Hide']);
  await page.evaluate(() => window.show(false)); assert.deepEqual(await labels(), ['Options', 'Hide']);
});
