'use strict';

// Settings > Keymap (desktop/workbench/rocketbrainKeymapPage.ts): the keymaps, the tree of the actions, the windows that ask for keys or a
// click, and the clicks in an editor. How the original works: docs/desktop-05520-keymap.md

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { codeOssBundle, missingCheckout, workbenchBundle } = require('./helpers/code-oss-bundle');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), slash = file => file.replaceAll('\\', '/');
let made; const pure = async () => made ??= new Function(`${await workbenchBundle("export * from './rocketbrainKeymapPage'; export { mainMenuAction } from './rocketbrainTitlebarMenu';", 'made', { loose: 'Disposable: class {}, WorkbenchPhase: {}, registerWorkbenchContribution2() {}, IConfigurationService() {}, ICommandService() {}, ICodeEditorService() {}' })}; return made;`)();

// Shortcuts as keybindings.json writes them, taken away by the same key and condition: what keymapCode does with the classes of Code OSS.
const strokes = key => key.split(' ').map(stroke => stroke.split('+').map(part => part[0].toUpperCase() + part.slice(1)));
function plain(defaults, commands = []) {
  const row = (key, command, when, args, entry) => ({ command, args: args === undefined ? '' : JSON.stringify(args), key, strokes: strokes(key), ...when ? { when } : {}, ...entry === undefined ? {} : { entry } });
  const code = {
    parse: text => JSON.parse(text.replace(/^\s*\/\/.*$/gmu, '').trim() || '[]'),
    edit(text, place, value) { const list = code.parse(text); if (value) list.push(value); else list.splice(place, 1); return JSON.stringify(list); },
    bind(entries) {
      const gone = entries.filter(entry => entry.command?.startsWith('-'));
      return [...defaults.map(([key, command, when, args]) => row(key, command, when, args)).filter(item => !gone.some(entry => entry.command === `-${item.command}` && entry.key === item.key && (!entry.when || entry.when === item.when))),
        ...entries.flatMap((entry, index) => !entry.key || entry.command?.startsWith('-') ? [] : [row(entry.key, entry.command, entry.when, entry.args, index)])];
    },
    stroke: () => undefined, keyOf: text => text.toLowerCase(), commands: () => commands,
  };
  return code;
}
const copy = { command: 'copy', args: '' }, paste = { command: 'paste', args: '' };

test('the settings give the keymaps, and the file gives the one in use', async () => {
  const { readKeymaps, writeKeymaps, keymapNoText } = await pure(), none = { text: '', count: 0 };
  assert.deepEqual(readKeymaps(undefined, undefined, undefined, none), { current: 'Windows', own: [], abbreviations: {} });
  // What was in the file before there was a list is a keymap of one's own.
  assert.deepEqual(readKeymaps(undefined, undefined, undefined, { text: '[1]', count: 1 }), { current: 'Windows copy', own: [{ name: 'Windows copy', text: '[1]', mouse: [] }], abbreviations: {} });
  const saved = [{ name: 'Windows copy', keybindings: '[a]' }, { name: ' Mine ', mouse: [{ mouse: 'ctrl+click', command: 'x' }, { mouse: 'click+ctrl', command: 'x' }, { mouse: 'click' }] }, { name: 'windows COPY' }, { name: 'WINDOWS' }, { name: 'a\nb' }, null, 3];
  const state = readKeymaps(saved, 'Mine', { 'a.b': ['x', 'x', ' ', 7], c: [], d: 'x' }, { text: '[b]', count: 1 });
  assert.deepEqual(state, { current: 'Mine', own: [{ name: 'Windows copy', text: '[a]', mouse: [] }, { name: 'Mine', text: '[b]', mouse: [{ mouse: 'ctrl+click', command: 'x' }] }], abbreviations: { 'a.b': ['x'] } });
  // A keymap that is gone, with shortcuts in the file: they are kept under a name that is free.
  assert.equal(readKeymaps(saved, 'Gone', undefined, { text: '[c]', count: 1 }).current, 'Windows copy (1)'); assert.equal(readKeymaps(saved, 'Gone', undefined, none).current, 'Windows');
  assert.deepEqual(writeKeymaps(state), [['rocketbrain.desktop.keymaps', [{ name: 'Windows copy', keybindings: '[a]' }, { name: 'Mine', mouse: [{ mouse: 'ctrl+click', command: 'x' }] }]], ['rocketbrain.desktop.keymap', 'Mine'], ['rocketbrain.desktop.abbreviations', { 'a.b': ['x'] }]]);
  assert.deepEqual(writeKeymaps(readKeymaps(undefined, undefined, undefined, none)).map(([, value]) => value), [undefined, undefined, undefined]); assert.equal(readKeymaps([{ name: 'A' }], 'A', undefined, none).own[0].text, keymapNoText);
});

test('a shortcut is added where the action works, comes back, and goes with the condition it had', async () => {
  const { keymapWith, keymapWithout, keymapReset } = await pure(), code = plain([['ctrl+c', 'copy', 'a'], ['ctrl+insert', 'copy', 'b'], ['ctrl+v', 'paste'], ['shift+insert', 'paste', 'a'], ['f1', 'say', undefined, { x: 1 }], ['f2', 'say']]), rows = text => code.parse(text);
  let text = keymapWith(code, '[]', copy, 'f5'); assert.deepEqual(rows(text), [{ key: 'f5', command: 'copy', when: 'a || b' }]); assert.equal(keymapWith(code, text, copy, 'f5'), text); assert.equal(keymapWith(code, '[]', copy, 'ctrl+c'), '[]');
  // One place without a condition is every place.
  assert.deepEqual(rows(keymapWith(code, '[]', paste, 'f5')), [{ key: 'f5', command: 'paste' }]); assert.deepEqual(rows(keymapWith(code, '[]', { command: 'say', args: '{"x":1}' }, 'f5')), [{ key: 'f5', command: 'say', args: { x: 1 } }]);
  text = keymapWithout(code, text, copy, 'ctrl+c'); assert.deepEqual(rows(text).at(-1), { key: 'ctrl+c', command: '-copy', when: 'a' }); assert.deepEqual(code.bind(rows(text)).filter(item => item.command === 'copy').map(item => item.key), ['ctrl+insert', 'f5']);
  text = keymapWith(code, text, copy, 'ctrl+c'); assert.deepEqual(rows(text), [{ key: 'f5', command: 'copy', when: 'a || b' }]); assert.deepEqual(rows(keymapWithout(code, text, copy, 'f5')), []);
  text = JSON.stringify([{ key: 'x', command: 'other' }, { key: 'f5', command: 'copy' }, { key: 'f6', command: 'copy', args: 1 }, { key: 'ctrl+c', command: '-copy' }]); assert.deepEqual(rows(keymapReset(code, text, copy)), [{ key: 'x', command: 'other' }, { key: 'f6', command: 'copy', args: 1 }]);
});

test('the rows of the menus and the other commands stand in their folders', async () => {
  const { keymapFolders, mainMenuAction } = await pure(), code = plain([['ctrl+c', 'editor.action.clipboardCopyAction'], ['f1', 'cursorDown'], ['f2', 'unnamed.command'], ['f3', 'rocketbrain.java.x', undefined, 'a']]);
  assert.deepEqual([mainMenuAction('a.b'), mainMenuAction('rocketbrain.mainMenu.key.a.b.Ctrl%2BC'), mainMenuAction(`rocketbrain.mainMenu.invoke.a.b.${encodeURIComponent('"sql.x"')}`), mainMenuAction(`rocketbrain.mainMenu.key.rocketbrain.mainMenu.invoke.a.b.${encodeURIComponent('{"k":1}')}.none`), mainMenuAction('rocketbrain.mainMenu.invoke.a.b.3')],
    [{ command: 'a.b' }, { command: 'a.b' }, { command: 'a.b', args: 'sql.x' }, { command: 'a.b', args: { k: 1 } }, { command: 'a.b', args: 3 }]);
  const menu = [{ label: 'Copy', group: 'Edit', command: 'rocketbrain.mainMenu.key.editor.action.clipboardCopyAction.Ctrl%2BC' }, { label: 'SQL File', group: 'File | New', command: 'rocketbrain.mainMenu.invoke.new.element.%22sql%22' }, { label: 'Later', group: 'File', command: 'rocketbrain.mainMenu.unavailable.File%2FLater' },
    { label: 'Nothing', group: 'File', command: '' }, { label: 'my-project', group: 'File | Recent Projects', command: 'open.recent' }, { label: 'Project', group: 'View | Tool Windows', command: 'show.project' }, { label: 'Say', group: 'Tools | Mine', command: 'externalTool.say1' }];
  const commands = [{ id: 'new.element', title: 'New' }, { id: 'git.push', title: 'Push' }, { id: 'rocketbrain.db.refresh', title: 'Refresh' }, { id: 'rocketbrain.java.x', title: 'Do X' }, { id: 'other.plugin', title: 'Plug', source: 'Plugin of Mine' }, { id: 'without.name' }, { id: 'say.ql', title: 'x' }];
  const tree = keymapFolders({ commands, menu, bindings: code.bind([]), quickLists: [{ command: 'say.ql', name: 'My List' }] }), flat = item => [...item.folders.flatMap(child => flat(child).map(text => `${child.name}/${text}`)), ...item.actions.map(action => `${action.label} [${action.id}]`)];
  assert.deepEqual(tree.map(item => item.name), ['Editor Actions', 'Main Menu', 'Tool Windows', 'External Tools', 'Version Control Systems', 'External Build Systems', 'Debugger Actions', 'Macros', 'Intentions', 'Quick Lists', 'Plugins', 'Other']);
  assert.deepEqual(Object.fromEntries(tree.map(item => [item.name, flat(item)]).filter(([, rows]) => rows.length)), {
    'Editor Actions': ['Down [cursorDown]'], 'Main Menu': ['Edit/Copy [editor.action.clipboardCopyAction]', 'File/New/SQL File [new.element "sql"]', 'View/Tool Windows/Project [show.project]'], 'Tool Windows': ['Project [show.project]'], 'External Tools': ['Mine/Say [externalTool.say1]'],
    'Version Control Systems': ['Push [git.push]'], 'Quick Lists': ['My List [say.ql]'], Plugins: ['Database Tools and SQL/Refresh [rocketbrain.db.refresh]', 'Java/Do X [rocketbrain.java.x]', 'Java/Do X "a" [rocketbrain.java.x "a"]', 'Plugin of Mine/Plug [other.plugin]'], Other: ['New [new.element]', 'unnamed.command [unnamed.command]'],
  });
});

test('the page of a mode has no keys of the other mode', async () => {
  const { keymapHere } = await pure(), java = "rocketbrain.workspaceMode == 'intellij'", data = "a && rocketbrain.workspaceMode == 'datagrip' && b";
  assert.deepEqual([undefined, java, data, `${java} || ${data}`, "rocketbrain.workspaceMode != 'datagrip'", '!rocketbrain.keyboardProfile.enabled', 'rocketbrain.keyboardProfile.enabled'].map(when => [keymapHere(when, 'java'), keymapHere(when, 'database')].map(Number).join('')), ['11', '10', '01', '11', '10', '00', '11']);
});

test('clicks have names, and those of the editor can be taken away', async () => {
  const { keymapMouseOf, keymapMouseSigns, keymapMouseRows, keymapPieces, keymapFinds, keymapAbbreviationRows } = await pure(), event = (type, more) => keymapMouseOf({ type, ctrlKey: false, altKey: false, shiftKey: false, ...more });
  assert.deepEqual([event('mousedown', { button: 0, detail: 1, ctrlKey: true, shiftKey: true }), event('mousedown', { button: 1, detail: 1 }), event('mousedown', { button: 0, detail: 2, altKey: true }), event('mousedown', { button: 0, detail: 3 }), event('wheel', { deltaY: -3, ctrlKey: true }), event('wheel', { deltaY: 0 })], ['ctrl+shift+click', 'middleclick', 'alt+doubleclick', 'click', 'ctrl+wheelup', undefined]);
  assert.equal(keymapMouseSigns('ctrl+alt+middledoubleclick').join('+'), 'Ctrl+Alt+Middle-Double-Click');
  const go = 'rocketbrain.goToDeclarationOrUsages', rows = (own, mode) => keymapMouseRows(own, mode).map(item => `${item.mouse}:${item.command}${item.isOwn ? '!' : ''}`);
  assert.deepEqual(rows([], 'database'), [`ctrl+click:${go}`, `middleclick:${go}`, 'ctrl+shift+click:editor.action.goToTypeDefinition', 'alt+middleclick:rocketbrain.desktop.editorSourceDocumentation']); assert.deepEqual(rows([], 'java').slice(3), ['ctrl+alt+click:rocketbrain.java.goToImplementation', 'alt+middleclick:rocketbrain.editor.quickDocumentation']); assert.deepEqual(rows([{ mouse: 'ctrl+click', command: `-${go}` }, { mouse: 'ctrl+click', command: 'x' }], 'database'), [`middleclick:${go}`, 'ctrl+shift+click:editor.action.goToTypeDefinition', 'alt+middleclick:rocketbrain.desktop.editorSourceDocumentation', 'ctrl+click:x!']);
  assert.deepEqual(keymapPieces('Go to Declaration', ['to', 'decl']), [{ text: 'Go ' }, { text: 'to', className: 'rb-keymap-match' }, { text: ' ' }, { text: 'Decl', className: 'rb-keymap-match' }, { text: 'aration' }]);
  const keys = [{ key: 'ctrl+k ctrl+c' }, { key: 'ctrl+b' }]; assert.deepEqual([{ key: 'ctrl+k' }, { key: 'ctrl+k ctrl+c' }, { key: 'ctrl+c' }, { mouse: 'ctrl+click' }].map(find => keymapFinds(find, keys, [{ mouse: 'ctrl+click' }])), [true, true, false, true]);
  assert.deepEqual(keymapAbbreviationRows({ 'a.b': ['ab'], 'c {"x":1}': ['c'], 'd {': ['d'], cursorUp: ['u'] }, id => id === 'a.b' ? 'Do It' : undefined), [{ words: ['ab'], command: 'a.b', args: [], label: 'Do It' }, { words: ['c'], command: 'c', args: [{ x: 1 }], label: 'c' }, { words: ['u'], command: 'cursorUp', args: [], label: 'Up' }]);
});

// ----- With the classes of Code OSS: its list of shortcuts, its text of keybindings.json and its keys
const bundle = isNode => {
  const vs = slash(path.join(path.resolve(process.env.ROCKETBRAIN_CODEOSS_SOURCE), 'src', 'vs')), real = /^base\/common\/|^platform\/(?:actions|commands|contextkey|instantiation|keybinding|registry|jsonschemas|action|configuration)\/common\//u;
  return codeOssBundle(`export * from '${slash(workbench)}/rocketbrainKeymapPage'; export { showRecordedMenu } from '${slash(workbench)}/rocketbrainToolWindowLayouts'; export { CommandsRegistry } from './platform/commands/common/commands.js'; export { MenuRegistry } from './platform/actions/common/actions.js';
    export { USLayoutResolvedKeybinding } from './platform/keybinding/common/usLayoutResolvedKeybinding.js'; export { ResolvedKeybindingItem } from './platform/keybinding/common/resolvedKeybindingItem.js'; export { ContextKeyExpr } from './platform/contextkey/common/contextkey.js';
    export { KeybindingParser } from './base/common/keybindingParser.js'; export { KeyCodeChord } from './base/common/keybindings.js';`, { own: real, plugins: [{ name: 'own-modules', setup(build) {
    build.onResolve({ filter: /^\.\/rocketbrain\w+\.js$/ }, args => ({ path: path.join(args.resolveDir, args.path).replace(/js$/u, 'ts') }));
    build.onResolve({ filter: /^\.\.\/(?:\.\.\/|common\/|contrib\/|services\/)/ }, args => {
      if (!slash(args.resolveDir).endsWith('desktop/workbench')) return undefined; const name = slash(path.posix.join('workbench/browser', args.path)).replace(/\.js$/u, '.ts');
      if (name === 'workbench/common/contributions.ts') return { path: name, namespace: 'kept' }; const isReal = real.test(name) || !isNode && name.startsWith('base/browser/'); return isReal ? { path: path.normalize(`${vs}/${name}`) } : { path: name, namespace: 'empty' };
    });
    build.onLoad({ filter: /.*/, namespace: 'kept' }, () => ({ contents: 'export const WorkbenchPhase = {}; export const registerWorkbenchContribution2 = (id, made) => { (globalThis.rbContributions ??= {})[id] = made; };', loader: 'js' }));
  } }], ...isNode ? { platform: 'neutral' } : {} });
};
/** The services that the commands of the page ask for, over a file in memory. */
const services = `(code, defaults, state) => {
  const resolve = text => { const keys = code.KeybindingParser.parseKeybinding(text); return keys ? code.USLayoutResolvedKeybinding.resolveKeybinding(keys, 1) : []; };
  const rows = defaults.map(([key, command, when, args]) => new code.ResolvedKeybindingItem(resolve(key)[0], command, args, when ? code.ContextKeyExpr.deserialize(when) : undefined, true, null, false));
  const all = { getDefaultKeybindings: () => rows, resolveUserBinding: resolve, resolveKeyboardEvent: event => code.USLayoutResolvedKeybinding.resolveKeybinding(new code.KeyCodeChord(event.ctrlKey, event.shiftKey, event.altKey, event.metaKey, event.keyCode).toKeybinding(), 1)[0],
    currentProfile: { keybindingsResource: 'keys' }, exists: async () => state.file !== undefined, readFile: async () => ({ value: { toString: () => state.file } }), writeFile: async (_file, buffer) => { if (state.refuse) throw Error('The disk is full.'); state.file = buffer.toString(); state.writes++; }, isDirty: () => state.isDirty };
  return (id, ...args) => { const own = code.CommandsRegistry.getCommand(id); return own ? Promise.resolve(own.handler({ get: () => all }, ...args)) : undefined; };
}`;

test('Code OSS reads the changes as they were meant, and the rest of the file stays', { skip: missingCheckout }, async () => {
  const code = new Function('globalThis', `${await bundle(true)}; return code;`)({ performance }), state = { writes: 0 }, run = new Function(`return ${services}`)()(code, [['ctrl+b', 'go', "editorLangId == 'java'"], ['ctrl+b', 'go', 'editorTextFocus && !x'], ['ctrl+k ctrl+c', 'note'], ['ctrl+/', 'note', 'false'], ['down', 'cursorDown', 'textInputFocus']], state);
  const keys = await run('_rocketbrain.keymap.code'), go = { command: 'go', args: '' }, show = text => keys.bind(keys.parse(text)).map(item => `${item.command} ${code.keymapText(item.strokes)}${item.when ? ` ? ${item.when}` : ''}${item.entry === undefined ? '' : ` #${item.entry}`}`);
  // A shortcut that can never work is none.
  assert.deepEqual(show(''), ["go Ctrl+B ? editorLangId == 'java'", 'go Ctrl+B ? editorTextFocus && !x', 'note Ctrl+K, Ctrl+C', 'cursorDown Down ? textInputFocus']);
  const text = '// mine\n[\n    // first\n    { "key": "f9", "command": "other" }, // same line\n]\n'; let next = code.keymapWith(keys, text, go, 'ctrl+shift+b'); assert.match(next, /^\/\/ mine\n\[\n {4}\/\/ first\n {4}\{\s+"key": "f9",\s+"command": "other"\s+\}/u); assert.match(next, /\/\/ same line/u);
  assert.deepEqual(show(next).slice(4), ['other F9 #0', "go Ctrl+Shift+B ? editorLangId == 'java' || editorTextFocus && !x #1"]);
  next = code.keymapWithout(keys, next, go, 'ctrl+b'); assert.deepEqual(show(next), ['note Ctrl+K, Ctrl+C', 'cursorDown Down ? textInputFocus', 'other F9 #0', "go Ctrl+Shift+B ? editorLangId == 'java' || editorTextFocus && !x #1"]);
  assert.equal(keys.parse(next).length, 4); next = code.keymapWith(keys, next, go, 'ctrl+b'); assert.equal(keys.parse(next).length, 2); next = code.keymapReset(keys, next, go); assert.deepEqual(keys.parse(next), [{ key: 'f9', command: 'other' }]); assert.match(next, /^\/\/ mine\n\[\n {4}\/\/ first/u);
  assert.throws(() => keys.parse('{ "a": 1 }'), /no list of shortcuts/u); assert.throws(() => keys.parse('[ {'), /no list of shortcuts/u); assert.deepEqual([keys.parse(' '), keys.parse('// x\n'), keys.keyOf('Shift+Ctrl+B')], [[], [], 'ctrl+shift+b']);
  // The file is written only as it was read, and not over changes in an editor.
  await run('_rocketbrain.keymap.write', '', '[1]'); assert.equal(state.file, '[1]'); await assert.rejects(run('_rocketbrain.keymap.write', '', '[2]'), /changed meanwhile/u); state.isDirty = true; await assert.rejects(run('_rocketbrain.keymap.write', '[1]', '[2]'), /not saved/u); assert.equal(state.file, '[1]');
});

const options = { skip: runtime.skip || missingCheckout }, colors = { foreground: '#dfe1e5', 'panel-border': '#393b40', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#dfe1e5', 'list-inactiveSelectionBackground': '#393b40', 'editor-background': '#1e1f22', 'editorWidget-background': '#2b2d30', 'editorWidget-border': '#43454a',
  'button-background': '#3574f0', 'button-foreground': '#fff', 'button-secondaryBackground': '#2b2d30', 'button-secondaryForeground': '#dfe1e5', 'input-background': '#1e1f22', 'input-foreground': '#dfe1e5', 'input-border': '#4e5157', focusBorder: '#3574f0', descriptionForeground: '#868a91', 'menu-background': '#2b2d30', 'textLink-foreground': '#6b9bfa', 'editorWarning-foreground': '#f2c55c' };
const usual = [['ctrl+b', 'rocketbrain.goToDeclarationOrUsages', 'editorTextFocus'], ['ctrl+c', 'editor.action.clipboardCopyAction'], ['ctrl+insert', 'editor.action.clipboardCopyAction'], ['down', 'cursorDown'], ['escape', 'cancelSelection'], ['ctrl+k ctrl+c', 'editor.action.addCommentLine'], ['ctrl+f1', 'other.mode', "rocketbrain.workspaceMode == 'datagrip'"]];
const titled = { 'editor.action.clipboardCopyAction': 'Copy', 'editor.action.addCommentLine': 'Add Line Comment', 'editor.action.insertCursorAbove': 'Clone Caret Above', 'rocketbrain.goToDeclarationOrUsages': 'Go to Declaration or Usages', 'rocketbrain.db.refresh': 'Refresh Schema' };
const mainMenu = [{ label: 'Copy', group: 'Edit', command: 'editor.action.clipboardCopyAction' }, { label: 'Go to Declaration or Usages', group: 'Navigate', command: 'rocketbrain.goToDeclarationOrUsages' }];
let script; const scripts = async () => script ??= await bundle(false);
async function start(t, body) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#2b2d30;color:#dfe1e5;font:13px "Segoe UI"}.codicon{display:inline-block;min-width:16px;min-height:16px}</style>${body}`);
  await page.addScriptTag({ content: await scripts() }); return page;
}
async function open(t, { file, settings = {}, sources } = {}) {
  const page = await start(t, '<div class="monaco-workbench rb-workbench" style="height:800px"><div class="rb-clone-backdrop rb-settings-backdrop"><div class="rb-settings-dialog" style="display:flex;width:880px;height:640px"><div class="rb-settings-content" style="flex:1;min-width:0"></div></div></div></div>');
  await page.evaluate(([services, usual, titled, mainMenu, file, settings, sources]) => {
    const root = document.querySelector('.monaco-workbench'), content = document.querySelector('.rb-settings-content'); window.state = { file, writes: 0, settings, changes: 0, said: [], ran: [] }; const own = (0, eval)(services)(code, usual, state);
    for (const [id, title] of Object.entries(titled)) code.MenuRegistry.addCommand({ id, title });
    const dialogs = { root, closeDialog: undefined, menu: (point, label, entries) => { window.closeMenu?.(); window.closeMenu = code.showRecordedMenu(root, point, label, entries); } };
    window.keymap = code.createKeymapPage({ content, mode: () => 'java', menu: () => mainMenu, quickLists: () => [], dialogs: () => dialogs, plugins: () => state.ran.push(['plugins']), update: message => { state.changes++; state.said.push(message ?? ''); },
      configuration: { inspect: key => ({ userValue: state.settings[key] }), updateValue: async (key, value) => { if (value === undefined) delete state.settings[key]; else state.settings[key] = JSON.parse(JSON.stringify(value)); } },
      run: async (id, ...args) => { const answer = own(id, ...args); if (answer) return answer; state.ran.push([id, ...args]); return id.endsWith('.sources') ? [{ id: 'idea', label: 'IntelliJ IDEA 2026.3', older: false }] : id.endsWith('.previewProfile') ? sources : true; } }); keymap.render();
  }, [services, usual, titled, mainMenu, file, settings, sources]);
  const row = name => page.locator('.rb-keymap .rb-gitw-row').filter({ has: page.locator('.rb-gitw-text', { hasText: new RegExp(`^${name.replace(/[|()]/g, '\\$&')}$`) }) }).first(), over = name => page.locator(`[role$="dialog"][aria-label="${name}"]`), menu = page.locator('.rb-tool-window-context-menu');
  const keys = async name => (await row(name).locator('.rb-keymap-keys > *').allTextContents()).join(' '), tool = name => page.locator('.rb-keymap-bar, .rb-keymap-scheme').getByRole('button', { name, exact: true });
  await page.locator('.rb-keymap-bar').waitFor();
  return { page, row, over, menu, keys, tool, state: () => page.evaluate(() => state), changed: () => page.evaluate(() => keymap.changed()), search: text => page.getByLabel('Search actions').fill(text), rows: () => page.locator('.rb-keymap .rb-gitw-row').evaluateAll(lines => lines.map(line => `${'  '.repeat(line.getAttribute('aria-level') - 1)}${line.querySelector('.rb-gitw-text').textContent}`)),
    pick: name => menu.getByRole('menuitem', { name, exact: true }).click(), list: () => menu.locator('button, [role="separator"], .rb-menu-caption, [class*="caption"]').evaluateAll(items => items.map(item => item.textContent || '-')), press: (label, name) => over(name).getByRole('button', { name: label, exact: true }).click(), apply: () => page.evaluate(() => keymap.apply()),
    entries: async () => page.evaluate(() => JSON.parse(state.file.replace(/^\s*\/\/.*$/gm, ''))), shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}

test('the page opens with closed folders; Expand All, the search and the arrow keys', options, async t => {
  const f = await open(t), { page } = f; await f.shot('keymap-first');
  assert.deepEqual(await f.rows(), ['Editor Actions', 'Main Menu', 'Tool Windows', 'External Tools', 'Version Control Systems', 'External Build Systems', 'Debugger Actions', 'Macros', 'Intentions', 'Quick Lists', 'Plugins', 'Other']);
  assert.equal(await f.row('Editor Actions').getAttribute('aria-selected'), 'true'); assert.ok(!await f.tool('Edit Shortcut').isEnabled()); assert.equal(await f.tool('Clear Filtering').isVisible(), false); assert.equal(await page.getByLabel('Keymap', { exact: true }).first().inputValue(), 'Windows'); assert.equal(await page.getByText('Based on Windows keymap').count(), 0);
  await f.tool('Expand All').click(); assert.ok((await f.rows()).includes('    Copy')); assert.equal(await f.keys('Copy'), 'Ctrl C or Ctrl Insert'); assert.equal(await f.keys('Add Line Comment'), 'Ctrl K , Ctrl C'); assert.equal(await f.keys('Go to Declaration or Usages'), 'Ctrl B or Ctrl Click or Middle-Click'); assert.equal(await f.keys('Clone Caret Above'), '');
  // The keys of the other mode are not here.
  assert.equal(await f.row('other.mode').count(), 0); await f.shot('keymap-open'); await f.tool('Collapse All').click(); assert.equal((await f.rows()).length, 12);
  await f.row('Main Menu').click(); await page.keyboard.press('Control+NumpadAdd'); assert.ok((await f.rows()).includes('    Copy')); await page.keyboard.press('Control+NumpadSubtract'); assert.equal((await f.rows()).length, 12);
  await f.search('comm line'); assert.deepEqual(await f.rows(), ['Editor Actions', '  Add Line Comment']); assert.deepEqual(await page.locator('.rb-keymap-match').allTextContents(), ['Line', 'Comm']); await f.shot('keymap-search'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); assert.equal(await f.row('Add Line Comment').getAttribute('aria-selected'), 'true'); assert.ok(await f.tool('Edit Shortcut').isEnabled());
  await f.search('zzz'); assert.ok(await page.getByText('Nothing found').isVisible()); await page.getByLabel('Search actions').press('Escape'); assert.equal((await f.rows()).length, 12); assert.equal(await f.changed(), false);
  await page.getByRole('button', { name: 'Get more keymaps in Settings | Plugins' }).click(); assert.deepEqual((await f.state()).ran, [['plugins']]);
});

test('a shortcut makes a keymap of one\'s own, asks about others that have it, and goes into the file with Apply', options, async t => {
  const f = await open(t), { page } = f, ask = f.over('Keyboard Shortcut'); await f.search('clone caret'); await f.row('Clone Caret Above').click(); await f.tool('Edit Shortcut').click();
  assert.deepEqual(await f.list(), ['Edit Shortcuts', 'Add Keyboard Shortcut', 'Add Mouse Shortcut', 'Add Abbreviation']); await f.shot('keymap-pencil'); await f.pick('Add Keyboard Shortcut'); await ask.waitFor();
  assert.ok(await ask.getByText('Clone Caret Above in Editor Actions').isVisible()); const ok = ask.getByRole('button', { name: 'OK' }), field = ask.getByLabel('Shortcut', { exact: true }), second = ask.getByLabel('Second stroke', { exact: true }); assert.ok(!await ok.isEnabled()); assert.ok(!await second.isEnabled());
  await page.keyboard.down('Control'); assert.equal(await field.inputValue(), ''); await page.keyboard.press('b'); await page.keyboard.up('Control'); assert.equal(await field.inputValue(), 'Ctrl+B'); assert.ok(await ask.getByText('Go to Declaration or Usages in Main Menu | Navigate').isVisible()); await f.shot('keymap-taken');
  // A second stroke is another shortcut, and both have to be there.
  await ask.getByLabel('Second stroke:').check(); assert.ok(!await ok.isEnabled()); assert.ok(await second.evaluate(input => input === document.activeElement)); await page.keyboard.press('Control+q'); assert.equal(await second.inputValue(), 'Ctrl+Q'); assert.ok(await ask.getByText('Already assigned to:').isVisible()); await ask.getByLabel('Second stroke:').uncheck();
  await ok.click(); await f.over('Warning').waitFor(); assert.ok(await f.over('Warning').getByText('Other actions have Ctrl+B too.').isVisible()); await f.shot('keymap-warning'); await f.press('Cancel', 'Warning'); assert.ok(await ask.isVisible()); assert.equal(await f.changed(), false); await ok.click(); await f.press('Remove', 'Warning'); await ask.waitFor({ state: 'detached' });
  assert.equal(await f.keys('Clone Caret Above'), 'Ctrl B'); assert.ok(await page.getByText('Based on Windows keymap').isVisible()); assert.equal(await page.locator('.rb-keymap-choose').inputValue(), 'Windows copy'); assert.ok(await f.changed()); await f.search('declaration'); assert.equal(await f.keys('Go to Declaration or Usages'), 'Ctrl Click or Middle-Click'); assert.equal(await page.locator('.rb-keymap-changed').count(), 3); await f.shot('keymap-changed');
  assert.equal((await f.state()).writes, 0); await f.apply(); assert.equal(await f.changed(), false); assert.deepEqual(await f.entries(), [{ key: 'ctrl+b', command: '-rocketbrain.goToDeclarationOrUsages', when: 'editorTextFocus' }, { key: 'ctrl+b', command: 'editor.action.insertCursorAbove' }]);
  assert.deepEqual((await f.state()).settings, { 'rocketbrain.desktop.keymaps': [{ name: 'Windows copy' }], 'rocketbrain.desktop.keymap': 'Windows copy' });
  // The menu of the row takes a key away, and Reset Shortcuts brings the first state back.
  await f.row('Go to Declaration or Usages').click({ button: 'right' }); assert.deepEqual(await f.list(), ['Add Keyboard Shortcut', 'Add Mouse Shortcut', 'Add Abbreviation', '-', 'Remove Ctrl+Click', 'Remove Middle-Click', '-', 'Reset Shortcuts']); await f.shot('keymap-row-menu'); await f.pick('Reset Shortcuts'); assert.equal(await f.keys('Go to Declaration or Usages'), 'Ctrl B or Ctrl Click or Middle-Click');
  await f.row('Go to Declaration or Usages').click({ button: 'right' }); await f.pick('Remove Ctrl+Click'); assert.equal(await f.keys('Go to Declaration or Usages'), 'Ctrl B or Middle-Click'); await f.apply(); assert.deepEqual((await f.state()).settings['rocketbrain.desktop.keymaps'], [{ name: 'Windows copy', mouse: [{ mouse: 'ctrl+click', command: '-rocketbrain.goToDeclarationOrUsages' }] }]);
});

test('Enter, Tab and Escape come from the sign in the field; they work the window themselves', options, async t => {
  const f = await open(t), { page } = f, ask = f.over('Keyboard Shortcut'), field = ask.getByLabel('Shortcut', { exact: true }); await f.search('clone'); await f.row('Clone Caret Above').dblclick(); assert.equal((await f.list())[0], 'Edit Shortcuts'); await f.pick('Add Keyboard Shortcut'); await ask.waitFor();
  await page.keyboard.press('Enter'); assert.ok(await ask.isVisible()); await ask.getByRole('button', { name: 'Enter, Tab and Escape' }).first().click(); await f.pick('Escape'); assert.equal(await field.inputValue(), 'Escape'); assert.ok(await ask.getByText('Remove Selection in Editor Actions').isVisible());
  await page.keyboard.press('Shift+F9'); assert.equal(await field.inputValue(), 'Shift+F9'); assert.ok(!await ask.getByText('Already assigned to:').isVisible()); await page.keyboard.press('Enter'); await ask.waitFor({ state: 'detached' }); assert.equal(await f.keys('Clone Caret Above'), 'Shift F9');
  await f.row('Clone Caret Above').dblclick(); await f.pick('Add Keyboard Shortcut'); await page.keyboard.press('F5'); await page.keyboard.press('Escape'); await ask.waitFor({ state: 'detached' }); assert.equal(await f.keys('Clone Caret Above'), 'Shift F9');
});

test('Find Shortcut shows the actions with the pressed keys or click until it is cleared', options, async t => {
  const f = await open(t), { page } = f, find = f.over('Find Shortcut'), button = f.tool('Find Actions by Shortcut'); await button.click(); await find.waitFor(); await page.keyboard.press('Control+c'); assert.equal(await find.getByLabel('Shortcut', { exact: true }).inputValue(), 'Ctrl+C'); assert.deepEqual(await f.rows(), ['Main Menu', '  Edit', '    Copy']);
  // Its first stroke finds a shortcut with two, and every key belongs to the field.
  await page.keyboard.press('Control+k'); assert.deepEqual(await f.rows(), ['Editor Actions', '  Add Line Comment']); await find.getByLabel('Second stroke').first().check(); await page.keyboard.press('Control+x'); assert.ok(await page.getByText('Nothing found').isVisible()); await page.keyboard.press('Control+c'); assert.deepEqual(await f.rows(), ['Editor Actions', '  Add Line Comment']); await find.getByLabel('Second stroke').first().uncheck();
  await find.getByLabel('Shortcut', { exact: true }).focus(); await page.keyboard.press('Escape'); assert.ok(await find.isVisible()); assert.deepEqual(await f.rows(), ['Editor Actions', '  Remove Selection']); await f.shot('keymap-find');
  await find.locator('.rb-keymap-pad').click({ modifiers: ['Control'] }); assert.deepEqual(await f.rows(), ['Main Menu', '  Navigate', '    Go to Declaration or Usages']); assert.ok(await find.getByText('Ctrl+Click').isVisible());
  await page.locator('.rb-gitw-row').first().click(); await find.waitFor({ state: 'detached' }); assert.equal((await f.rows()).length, 3); await f.tool('Clear Filtering').click(); assert.equal((await f.rows()).length, 12); assert.equal(await f.tool('Clear Filtering').isVisible(), false);
});

test('a click for an action: the ones that the editor needs are refused', options, async t => {
  const f = await open(t), { page } = f, ask = f.over('Mouse Shortcut'), pad = ask.locator('.rb-keymap-pad'), ok = ask.getByRole('button', { name: 'OK' }); await f.search('clone'); await f.row('Clone Caret Above').click({ button: 'right' }); await f.pick('Add Mouse Shortcut'); await ask.waitFor(); await f.shot('keymap-mouse');
  await pad.click(); assert.ok(!await ok.isEnabled()); assert.ok(await ask.getByRole('alert').isVisible()); await pad.click({ modifiers: ['Control'] }); assert.ok(await ask.getByText('Go to Declaration or Usages in Main Menu | Navigate').isVisible()); await pad.click({ modifiers: ['Alt', 'Shift'], button: 'middle' }); assert.ok(await ask.getByText('Alt+Shift+Middle-Click').isVisible()); await ok.click(); await ask.waitFor({ state: 'detached' });
  assert.equal(await f.keys('Clone Caret Above'), 'Alt Shift Middle-Click'); await f.apply(); assert.deepEqual((await f.state()).settings['rocketbrain.desktop.keymaps'], [{ name: 'Windows copy', mouse: [{ mouse: 'alt+shift+middleclick', command: 'editor.action.insertCursorAbove' }] }]);
});

test('keymaps are copied, named, reset, deleted and changed over, each with its own text', options, async t => {
  const mine = '// my notes\n[\n    { "key": "f9", "command": "cursorDown" }\n]\n', f = await open(t, { file: mine }), { page } = f, choose = page.locator('.rb-keymap-choose'), name = page.getByLabel('Keymap name'), gear = f.tool('Show Scheme Actions');
  // Shortcuts that were in the file before are a keymap already, and nothing has changed by that.
  assert.equal(await choose.inputValue(), 'Windows copy'); assert.equal(await f.changed(), false); await gear.click(); assert.deepEqual(await f.list(), ['Duplicate…', 'Rename…', 'Restore Defaults', 'Delete…', '-', 'Import JetBrains Keymap…']); await f.shot('keymap-gear'); await f.pick('Rename…'); assert.equal(await name.inputValue(), 'Windows copy'); await f.shot('keymap-rename'); await name.fill('Mine'); await name.press('Enter'); assert.equal(await choose.inputValue(), 'Mine');
  await gear.click(); await f.pick('Duplicate…'); assert.equal(await name.inputValue(), 'Mine copy'); await name.press('Escape'); assert.equal(await choose.inputValue(), 'Mine'); await gear.click(); await f.pick('Duplicate…'); await name.press('Enter'); assert.equal(await choose.inputValue(), 'Mine copy'); await f.search('F9'); assert.equal(await f.keys('Down'), 'Down or F9');
  await gear.click(); await f.pick('Restore Defaults'); assert.deepEqual(await f.rows(), []); await f.search(''); await f.apply(); let state = await f.state(); assert.deepEqual(state.settings, { 'rocketbrain.desktop.keymaps': [{ name: 'Mine', keybindings: mine }, { name: 'Mine copy' }], 'rocketbrain.desktop.keymap': 'Mine copy' }); assert.deepEqual(await f.entries(), []);
  await choose.selectOption('Windows'); assert.equal(await page.getByText('Based on Windows keymap').count(), 0); await gear.click(); assert.deepEqual(await f.list(), ['Duplicate…', '-', 'Import JetBrains Keymap…']); await page.keyboard.press('Escape'); await choose.selectOption('Mine'); await f.apply(); state = await f.state(); assert.equal(state.file, mine); assert.equal(state.settings['rocketbrain.desktop.keymap'], 'Mine');
  await gear.click(); await f.pick('Delete…'); assert.ok(await f.over('Delete Scheme').getByText("Delete the keymap 'Mine'?").isVisible()); await f.press('Cancel', 'Delete Scheme'); assert.equal(await choose.inputValue(), 'Mine'); await gear.click(); await f.pick('Delete…'); await f.press('Delete', 'Delete Scheme'); await f.over('Delete Scheme').waitFor({ state: 'detached' }); assert.equal(await choose.inputValue(), 'Windows');
  // When the file can't be written the settings stay as they were.
  await page.evaluate(() => { state.refuse = true; }); await assert.rejects(f.apply(), /The disk is full/u); assert.deepEqual((await f.state()).settings, state.settings); assert.ok(await f.changed()); await page.evaluate(() => { state.refuse = false; keymap.revert(); keymap.render(); }); assert.equal(await choose.inputValue(), 'Mine'); assert.equal(await f.changed(), false);
});

test('an abbreviation stands beside the keys and is kept for every keymap', options, async t => {
  const f = await open(t), ask = f.over('Abbreviation'); await f.search('clone'); await f.row('Clone Caret Above').click({ button: 'right' }); await f.pick('Add Abbreviation'); await ask.waitFor(); await ask.getByLabel('Abbreviation:').fill('cca'); await f.press('OK', 'Abbreviation'); await ask.waitFor({ state: 'detached' });
  assert.equal(await f.keys('Clone Caret Above'), 'cca'); assert.equal(await f.page.locator('.rb-keymap-choose').inputValue(), 'Windows'); await f.search('cca'); assert.ok(await f.row('Clone Caret Above').isVisible()); await f.apply(); assert.deepEqual((await f.state()).settings, { 'rocketbrain.desktop.abbreviations': { 'editor.action.insertCursorAbove': ['cca'] } }); assert.equal((await f.state()).writes, 0);
  await f.search('clone'); await f.row('Clone Caret Above').click({ button: 'right' }); await f.pick("Remove Abbreviation 'cca'"); await f.apply(); assert.deepEqual((await f.state()).settings, {});
});

test('shortcuts of another IDE are chosen from a list and staged', options, async t => {
  const go = { command: 'rocketbrain.goToDeclarationOrUsages', defaultKey: 'ctrl+b', label: 'Go to Declaration or Usages' }, entries = [{ id: '1', key: 'ctrl+shift+b', ...go }, { id: '2', key: 'ctrl+c', ...go }, { id: '3', key: 'ctrl+b', ...go }, { id: '4', command: 'gone', defaultKey: 'f4', key: 'f5', label: 'Gone' }];
  const f = await open(t, { sources: { token: 'one', source: 'IntelliJ IDEA 2026.3', name: 'Custom', skipped: 7, entries } }), { page } = f, dialog = f.over('Import JetBrains Keymap'); await f.tool('Show Scheme Actions').click(); await f.pick('Import JetBrains Keymap…'); await f.menu.getByText('IntelliJ IDEA 2026.3').click(); await dialog.waitFor(); await f.shot('keymap-import');
  assert.deepEqual(await dialog.getByRole('checkbox').evaluateAll(boxes => boxes.map(box => box.disabled)), [false, true, true, true]); assert.ok(await dialog.getByText('Copy has it.').isVisible()); await dialog.getByRole('checkbox').first().check(); await f.press('Import', 'Import JetBrains Keymap'); await dialog.waitFor({ state: 'detached' }); await page.waitForFunction(() => keymap.changed());
  await f.search('declaration'); assert.equal(await f.keys('Go to Declaration or Usages'), 'Ctrl B or Ctrl Shift B or Ctrl Click or Middle-Click'); assert.deepEqual((await f.state()).ran.map(call => call[0].split('.').at(-1)), ['sources', 'previewProfile', 'validate', 'cancel']);
});

test('a file that is no list is not touched', options, async t => {
  const page = await start(t, '<div class="monaco-workbench rb-workbench"><div class="rb-settings-content"></div></div>');
  await page.evaluate(([services]) => { window.state = { file: '{ broken', writes: 0 }; const run = (0, eval)(services)(code, [], state); window.keymap = code.createKeymapPage({ content: document.querySelector('.rb-settings-content'), mode: () => 'java', menu: () => [], quickLists: () => [], update() {}, run, configuration: { inspect: () => undefined } }); keymap.render(); }, [services]);
  await page.getByText("The file with your shortcuts can't be read").waitFor(); assert.equal(await page.evaluate(() => keymap.changed()), false); await page.evaluate(() => { state.file = '[]'; }); await page.getByRole('button', { name: 'Read It Again' }).click(); await page.locator('.rb-keymap-bar').waitFor(); assert.equal(await page.evaluate(() => state.writes), 0);
});

test('a click of the keymap runs its action in the editor, and one that is taken away sets the caret', options, async t => {
  const page = await start(t, '<div class="monaco-editor" style="width:300px;height:100px"><div class="view-lines" style="width:300px;height:100px"><span id="word">word</span></div></div><button id="beside">beside</button>');
  await page.evaluate(() => {
    window.log = []; const node = document.querySelector('.monaco-editor'), settings = { 'rocketbrain.desktop.keymap': 'Mine', 'rocketbrain.desktop.keymaps': [{ name: 'Mine', mouse: [{ mouse: 'ctrl+alt+click', command: 'say', args: 7 }, { mouse: 'ctrl+click', command: '-go' }, { mouse: 'ctrl+wheelup', command: 'up' }] }] }; let changed;
    window.shortcuts = new rbContributions['workbench.contrib.rocketbrainKeymapMouse']({ getValue: key => settings[key], onDidChangeConfiguration: run => { changed = run; return { dispose() {} }; } }, { executeCommand: async (...args) => { log.push(args.join(' ')); } }, { listCodeEditors: () => [{ getContainerDomNode: () => node, getTargetAtClientPoint: () => ({ position: 'here' }), focus() {}, setPosition: at => log.push(`caret ${at}`) }] });
    window.change = next => { Object.assign(settings, next); changed({ affectsConfiguration: () => true }); }; for (const type of ['mousedown', 'mouseup', 'click', 'wheel']) document.body.addEventListener(type, () => log.push(type));
  });
  const word = page.locator('#word'), log = () => page.evaluate(() => log.splice(0)); await word.click({ modifiers: ['Control', 'Alt'] }); assert.deepEqual(await log(), ['caret here', 'say 7']); await word.click({ modifiers: ['Control'] }); assert.deepEqual(await log(), ['caret here']); await word.click(); assert.deepEqual(await log(), ['mousedown', 'mouseup', 'click']);
  await page.locator('#beside').click({ modifiers: ['Control'] }); assert.deepEqual(await log(), ['mousedown', 'mouseup', 'click']); await word.hover(); await page.keyboard.down('Control'); await page.mouse.wheel(0, -100); await page.waitForFunction(() => window.log.length); assert.deepEqual(await log(), ['up']); await page.keyboard.up('Control');
  await page.evaluate(() => change({ 'rocketbrain.desktop.keymap': 'Windows' })); await word.click({ modifiers: ['Control', 'Alt'] }); assert.deepEqual(await log(), ['mousedown', 'mouseup', 'click']);
  // Quick Documentation has Alt with the middle button in every keymap that does not take it away.
  await word.click({ button: 'middle', modifiers: ['Alt'] }); assert.deepEqual(await log(), ['caret here', 'rocketbrain.desktop.clickDocumentation']); await word.click({ button: 'middle' }); assert.deepEqual(await log(), ['mousedown', 'mouseup']);
  await page.evaluate(() => change({ 'rocketbrain.desktop.keymap': 'Other', 'rocketbrain.desktop.keymaps': [{ name: 'Other', mouse: [{ mouse: 'alt+middleclick', command: '-rocketbrain.editor.quickDocumentation' }] }] })); await word.click({ button: 'middle', modifiers: ['Alt'] }); assert.deepEqual(await log(), ['caret here']);
});
