'use strict';

// The commands behind the main menu rows (desktop/workbench/rocketbrainMenuCommands.ts) and the Recent Files popup
// (desktop/workbench/rocketbrainRecentFiles.ts), on a page with small stand-ins for the services of Code OSS.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const services = ['ICodeEditorService', 'ILanguageService', 'IModelService', 'ICommandService', 'IConfigurationService', 'IContextKeyService', 'IKeybindingService', 'IDecorationsService', 'IEditorGroupsService', 'IEditorService', 'ITextFileService', 'ISCMService', 'IStorageService', 'IQuickDiffModelService', 'IQuickDiffService'];
const contents = `${services.map(name => `export const ${name} = '${name}';`).join('\n')}
export const getZoomLevel = () => globalThis.zoomLevel ?? 0, onDidChangeZoomLevel = () => ({ dispose() {} }), getIconClasses = () => ['file-icon'];
export class Range { constructor(startLineNumber, startColumn, endLineNumber, endColumn) { Object.assign(this, { startLineNumber, startColumn, endLineNumber, endColumn }); } }
export class Selection extends Range { constructor(line, column, toLine, toColumn) { super(line, column, toLine, toColumn); Object.assign(this, { selectionStartLineNumber: line, selectionStartColumn: column, positionLineNumber: toLine, positionColumn: toColumn }); } isEmpty() { return this.startLineNumber === this.endLineNumber && this.startColumn === this.endColumn; } getPosition() { return { lineNumber: this.positionLineNumber, column: this.positionColumn }; } getStartPosition() { return { lineNumber: this.startLineNumber, column: this.startColumn }; } }
export const EndOfLinePreference = { TextDefined: 0, LF: 1 };
export class StandardKeyboardEvent { constructor(event) { this.target = event.target; this.key = event.key; } }
export const EditorZoom = { setZoomLevel() {} }, EndOfLineSequence = { LF: 0, CRLF: 1 }, TextDirection = { LTR: 0, RTL: 1 }, FoldingController = { get: () => globalThis.folds && { getFoldingModel: async () => globalThis.folds } }, EditorExtensionsRegistry = { getEditorActions: () => [{ id: 'editor.action.someEdit', label: 'Some Edit' }] };
export const ConfigurationTarget = { USER: 2, MEMORY: 8 }, GroupDirection = { UP: 0, DOWN: 1, LEFT: 2, RIGHT: 3 }, CloseDirection = { LEFT: 0, RIGHT: 1 }, EncodingMode = { Encode: 0 }, ContextKeyExpr = { deserialize: text => text };
export const MenuRegistry = { own: new Map(), addCommand(item) { this.own.set(item.id, item); return { dispose: () => this.own.delete(item.id) }; }, getCommand(id) { return this.own.get(id); } };
export const CommandsRegistry = { registerCommand(id, run) { (globalThis.rbCommands ??= {})[id] = run; return { dispose() { delete globalThis.rbCommands[id]; } }; } };
export const FindWidgetSearchHistory = { getOrCreate: () => new Set() }, isDiffEditorInput = input => !!input?.original && !!input?.modified;
export class ProgressService { async withProgress(options, task) { return task({ report() {} }); } }`;
const codeOss = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services|common)\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' }));
} };
const entry = "export * from './rocketbrainMenuCommands'; export * from './rocketbrainRecentFiles'; export { intellijMainMenuSpec, datagripMainMenuSpec } from './rocketbrainTitlebarMenu'; export { ProgressService, MenuRegistry } from '../services/progress/browser/progressService.js';";
let bundle;
const build = async more => (await esbuild.build({ stdin: { contents: entry, resolveDir: workbench, loader: 'ts' }, plugins: [codeOss], bundle: true, write: false, logLevel: 'silent', ...more })).outputFiles[0].text;

const colors = { foreground: '#dfe1e5', 'menu-background': '#2b2d30', 'menu-foreground': '#dfe1e5', 'menu-selectionBackground': '#2e436e', 'menu-selectionForeground': '#dfe1e5', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#dfe1e5', descriptionForeground: '#868a91', 'editor-background': '#191a1c',
  'widget-border': '#43454a', 'button-background': '#3574f0', 'button-foreground': '#fff', 'input-background': '#26282b', 'testing-iconPassed': '#5fad65', 'progressBar-background': '#3574f0' };
async function open(t, html = '', launch = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true, ...launch }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1303, height: 900 } }), errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0}.codicon{display:inline-block;width:16px;height:16px}
.monaco-workbench{position:relative;width:100vw;height:100vh;background:#191a1c;color:#dfe1e5;font:13px "Segoe UI",sans-serif}</style><div class="monaco-workbench rb-workbench vs-dark" tabindex="0">${html}</div>`);
  await page.addScriptTag({ content: bundle ??= await build({ format: 'iife', globalName: 'menu', platform: 'browser' }) });
  return { page, errors, shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}

test('words, folds, marks and directions', async () => {
  const module_ = { exports: {} }; new Function('module', 'exports', await build({ format: 'cjs', platform: 'node' }))(module_, module_.exports);
  const { expandWords, hiddenDeclarations, firstDirection, recentMatches } = module_.exports;
  // The nearest word before the caret comes first, then the ones after it, then the other files; backward turns that around.
  assert.deepEqual(expandWords('count counter co', ' country', ['cobalt count'], 'co'), ['counter', 'count', 'country', 'cobalt']);
  assert.deepEqual(expandWords('count counter co', ' country', [], 'co', true), ['country', 'counter', 'count']);
  const method = { selectionRange: { startLineNumber: 10 }, range: { startLineNumber: 8, endLineNumber: 60 } };
  const type = { selectionRange: { startLineNumber: 3 }, range: { startLineNumber: 3, endLineNumber: 90 }, children: [method, { selectionRange: { startLineNumber: 70 }, range: { startLineNumber: 70, endLineNumber: 80 } }] };
  assert.deepEqual(hiddenDeclarations([type], 40, 20), [10, 3], 'the innermost one out of sight comes first');
  assert.deepEqual(hiddenDeclarations([type], 40, 5), [3]);
  assert.deepEqual(['  12 שלום', 'a שלום', '12 ='].map(firstDirection), ['rtl', 'ltr', undefined]);
  assert.deepEqual(recentMatches([{ label: 'Shape.java' }, { label: 'pom.xml' }], 'AP').map(found => [found.row.label, found.at]), [['Shape.java', 2]]);
  // The starts of the words of a name find it too, as in the search of a tree.
  assert.deepEqual(recentMatches([{ label: 'LampController.java' }, { label: 'Lamp.java' }], 'LaCo').map(found => [found.row.label, found.ranges]), [['LampController.java', [[0, 2], [4, 6]]]]);
});

test('Enable Command Completion of the Code menu switches the setting and shows a mark while it is on', async () => {
  const module_ = { exports: {} }, own = {}, element = () => ({ append() {}, setAttribute() {}, addEventListener() {}, removeEventListener() {}, remove() {}, style: {}, classList: { add() {}, toggle() {} } });
  new Function('module', 'exports', 'globalThis', await build({ format: 'cjs', platform: 'node' }))(module_, module_.exports, own);
  // Services that answer nothing, as only the settings matter here.
  const nothing = new Proxy(() => {}, { get: (_, name) => name === Symbol.toPrimitive ? () => '' : name === Symbol.iterator ? () => [][Symbol.iterator]() : nothing, apply: () => nothing });
  const settings = {}, writes = [], services = { IConfigurationService: { getValue: key => settings[key], updateValue(key, value, target) { writes.push([key, value, target]); settings[key] = value; }, onDidChangeConfiguration: () => ({ dispose() {} }) } };
  const document = { ...element(), createElement: element, documentElement: element(), body: element() }; document.defaultView = { ...element(), setTimeout, clearTimeout, document };
  const run = async (id, ...args) => own.rbCommands[id]?.({ get: name => services[name] ?? nothing }, ...args);
  let failure; module_.exports.connectMenuCommands({ root: { ...element(), ownerDocument: document, querySelector: () => null, querySelectorAll: () => [] }, run: (...args) => run(...args).catch(error => { failure = error; }), say() {}, tool: () => undefined, lastTool: () => undefined, sides: () => ({ left: false, right: false }), hideSide() {}, maximize() {}, list() {}, closeFirstNotification() {}, zoomed() {}, read: () => null, write() {} });
  await new Promise(setImmediate); assert.equal(failure, undefined);
  const row = module_.exports.MenuRegistry.getCommand('rocketbrain.desktop.commandCompletion');
  assert.deepEqual([row.title, row.toggled, row.precondition], ['Enable Command Completion', 'config.rocketbrain.java.commandCompletion', undefined]);
  await run('rocketbrain.desktop.commandCompletion'); await run('rocketbrain.desktop.commandCompletion');
  assert.deepEqual(writes, [['rocketbrain.java.commandCompletion', false, 2], ['rocketbrain.java.commandCompletion', true, 2]], 'a setting nobody wrote is on');
  // The row stands at the end of Code | Code Completion of IntelliJ IDEA; DataGrip has none.
  const { intellijMainMenuSpec, datagripMainMenuSpec } = module_.exports;
  const rows = (list, name) => list.find(item => item.title === name || item.t === name)?.[list === intellijMainMenuSpec ? 'items' : 's'];
  assert.deepEqual(rows(rows(intellijMainMenuSpec, 'Code'), 'Code Completion').at(-1), { t: 'Enable Command Completion', c: 'rocketbrain.desktop.commandCompletion' });
  assert.doesNotMatch(JSON.stringify(datagripMainMenuSpec), /Command Completion/);
});

test('Recent Files stands as recorded, filters by typed letters and turns to the edited files', options, async t => {
  const { page, errors, shot } = await open(t);
  await page.evaluate(() => {
    window.done = []; const tool = (label, icon, shortcut) => ({ label, icon, shortcut, open: () => done.push(label) });
    const file = (label, detail) => ({ label, icon: 'file', detail, open: () => done.push(label), openToSide: () => done.push(`${label} beside`) });
    const files = [file('Shape.java', 'D:\\projects\\ps-observe\\src\\main\\java\\demo\\kit'), file('Report.java', 'D:\\projects\\ps-observe\\src\\main\\java\\demo'), file('pom.xml', 'D:\\projects\\ps-observe')];
    window.request = { tools: [tool('Commit', 'git-commit', 'Alt+0'), tool('Project', 'files', 'Alt+1'), tool('Terminal', 'terminal', 'Alt+F12'), tool('Run', 'play', 'Alt+4'), tool('Problems', 'warning', 'Alt+6'), tool('Structure', 'symbol-class', 'Alt+7'),
      tool('Services', 'server', 'Alt+8'), tool('Git', 'git-merge', 'Alt+9'), tool('Bookmarks', 'bookmark', 'Alt+2'), tool('Notifications', 'bell'), tool('TODO', 'checklist')],
    files, edited: [files[2]], editedOnly: false, locations: edited => done.push(`locations ${edited}`) };
    window.show = () => menu.showRecentFiles(document.querySelector('.monaco-workbench'), request); show();
  });
  const popup = page.locator('.rb-recent-files'), chosen = () => popup.locator('.rb-switcher-row.rb-selected').getAttribute('aria-label'), names = () => popup.getByRole('listbox', { name: 'Files' }).getByRole('option').evaluateAll(list => list.map(row => row.getAttribute('aria-label')));
  await shot('recent-files'); const box = await popup.boundingBox();
  assert.equal(box.width, 500); assert.ok(Math.abs(box.x + box.width / 2 - 651.5) <= 1 && Math.abs(box.y + box.height / 2 - 450) <= 1, 'in the middle of the window');
  assert.equal(await popup.evaluate(element => element.scrollWidth <= element.clientWidth), true);
  assert.equal(await chosen(), 'Report.java', 'the file before the active one is chosen');
  await page.keyboard.type('sh'); assert.deepEqual(await names(), ['Shape.java']); assert.equal(await popup.locator('mark').first().textContent(), 'Sh'); await shot('recent-files-typed');
  // The ground of a found letter is half-transparent in the dark theme, so the letter keeps the colour of its name.
  assert.ok(await popup.locator('mark').evaluateAll(list => list.every(mark => getComputedStyle(mark).color === getComputedStyle(mark.parentElement).color)));
  assert.deepEqual(await popup.boundingBox(), box, 'the popup keeps its size');
  await page.keyboard.press('Escape'); assert.equal((await names()).length, 3);
  await page.keyboard.press('Control+e'); assert.deepEqual(await names(), ['pom.xml']); assert.equal(await popup.getByRole('checkbox').isChecked(), true);
  await page.keyboard.press('Enter'); assert.equal(await popup.count(), 0);
  await page.evaluate(() => show()); await page.keyboard.press('Shift+Enter');
  await page.evaluate(() => show()); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Home'); await page.keyboard.press('Enter');
  await page.evaluate(() => show()); await popup.getByRole('button', { name: 'Recent Locations' }).click();
  await page.evaluate(() => show()); await page.keyboard.press('Escape');
  assert.deepEqual(await page.evaluate(() => done), ['pom.xml', 'Report.java beside', 'Commit', 'locations false']); assert.equal(await popup.count(), 0); assert.deepEqual(errors, []);
});

const tabs = names => `<div class="tool"><div role="tablist">${names.map((name, at) => `<div role="tab" aria-selected="${!at}" style="display:inline-block;padding:4px"><span class="rb-terminal-tab-label">${name}</span><button class="codicon codicon-close"></button></div>`).join('')}</div></div>`;
async function connect(page, kind = 'run') {
  await page.evaluate(kind => {
    const root = document.querySelector('.monaco-workbench'), tool = document.querySelector('.tool'), store = new Map(), none = { dispose() {} }, event = () => none;
    Object.assign(window, { calls: [], keys: { editorHasDocumentFormattingProvider: true, supportedCodeAction: 'quickfix source.organizeImports' }, store, settings: {}, text: 'shape Sharp sha', version: 1 });
    tool?.addEventListener('click', event => { const tab = event.target.closest('[role=tab]'); if (event.target.matches('.codicon-close')) tab.remove(); else for (const other of tool.querySelectorAll('[role=tab]')) other.setAttribute('aria-selected', String(other === tab)); });
    const position = { lineNumber: 1, column: 16 }, uri = { toString: () => 'file:///a.txt' };
    const model = { uri, getLanguageId: () => 'java', getVersionId: () => version, getValue: () => text, getLineContent: () => text, getLinesContent: () => text.split('\n'), isDisposed: () => false, getValueLength: () => text.length, mightContainRTL: () => false, pushStackElement() {}, pushEOL: kind => calls.push(`eol ${kind}`) };
    const editor = { getModel: () => model, getPosition: () => position, setPosition: at => Object.assign(position, at), getSelection: () => ({ isEmpty: () => true }), pushUndoStop() {}, updateOptions: look => { window.look = look; }, invokeWithinContext: run => run({ get: name => services[name] }), onDidChangeModel: event, onDidChangeModelContent: event, onDidDispose: event, onWillType: event, onDidType: event,
      executeEdits(_, [{ range, text: next }]) { text = text.slice(0, range.startColumn - 1) + next + text.slice(range.endColumn - 1); version++; } };
    window.editor = editor;
    const services = { IContextKeyService: { createKey(name, value) { keys[name] = value; return { get: () => keys[name], set(next) { keys[name] = next; } }; },
        getContextKeyValue: name => keys[name], onDidChangeContext(listener) { window.tell = (name, value) => { keys[name] = value; listener({ affectsSome: names => names.has(name) }); }; return none; } },
      // A value of one language is kept as [language]key.
      IConfigurationService: { getValue: (key, at) => key === 'editor' ? { lineNumbers: 'on', glyphMargin: true, guides: { indentation: true }, fontSize: 13, lineHeight: 0 } : settings[at?.overrideIdentifier ? `[${at.overrideIdentifier}]${key}` : key],
        updateValue(key, value, at) { settings[at?.overrideIdentifier ? `[${at.overrideIdentifier}]${key}` : key] = value; }, onDidChangeConfiguration: event },
      IEditorService: { activeEditor: { resource: uri, isReadonly: () => false }, onDidActiveEditorChange: event, onWillOpenEditor: event, onDidCloseEditor: event }, IEditorGroupsService: window.groups ?? { activeGroup: {} }, ISCMService: window.scm ?? { repositories: [] }, ITextFileService: { files: { get: () => ({ getEncoding: () => 'utf8', setEncoding: encoding => calls.push(encoding) }), onDidChangeEncoding: event, onDidChangeDirty: event } },
      ICodeEditorService: { getActiveCodeEditor: () => editor, getFocusedCodeEditor: () => null, listCodeEditors: () => [editor], onCodeEditorAdd: event }, IKeybindingService: { softDispatch: own => ({ commandId: { d: 'editor.action.duplicateSelection', e: 'rocketbrain.desktop.homeRecentFiles', s: 'editor.action.someEdit', ArrowLeft: 'cursorLeft' }[own.key] ?? null }), resolveKeyboardEvent: own => ({ getLabel: () => `Ctrl+${own.key.toUpperCase()}` }), lookupKeybinding: () => undefined }, ICommandService: { onDidExecuteCommand: event } };
    window.run = async (id, ...args) => rbCommands[id] ? rbCommands[id]({ get: name => services[name] }, ...args) : void calls.push([id, ...args].join(' '));
    const own = tool && { id: window.toolId, element: tool, side: 'bottom', kind, viewMode: 'dock-pinned', viewModes: ['dock-pinned', 'float'], setViewMode: mode => calls.push(mode), move: side => calls.push(side), hide: () => calls.push('hide tool') };
    // window.away: the editor has the focus, and the tool window was the one active last (shown while window.shown is not false).
    window.made = menu.connectMenuCommands({ root, run: window.run, say: text => calls.push(text), tool: () => window.away ? undefined : own,
      lastTool: () => window.away && window.shown !== false ? own : undefined, sides: () => ({ left: true, right: true }), hideSide: side => calls.push(`hide ${side}`), maximize: side => calls.push(`maximize ${side}`),
      list: (_, label, rows) => calls.push(`${label}: ${rows.map(row => `${row.checked ? '*' : ''}${row.title}`)}`), closeFirstNotification() {}, zoomed() {}, read: key => store.get(key) ?? null, write: (key, value) => store.set(key, value) });
  }, kind);
}

test('the rows of the active tool window work on its tabs', options, async t => {
  const { page, errors } = await open(t, tabs(['App', 'Tests', 'Maven'])); await connect(page);
  const run = id => page.evaluate(id => window.run(`rocketbrain.desktop.tool.${id}`), id), left = () => page.locator('.tool [role=tab]').evaluateAll(list => list.map(tab => `${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}${tab.textContent}`));
  assert.deepEqual(await page.evaluate(() => [keys['rocketbrain.tool.kind'], keys['rocketbrain.tool.tabs'], keys['rocketbrain.tool.closable'], keys['rocketbrain.tool.viewModes']]), ['run', 3, 3, 'dock-pinned float']);
  await run('nextTab'); assert.deepEqual(await left(), ['App', '*Tests', 'Maven']); await run('previousTab'); await run('previousTab'); assert.deepEqual(await left(), ['App', 'Tests', '*Maven'], 'the tabs go round');
  await run('tabList'); await run('closeOtherTabs'); assert.deepEqual(await left(), ['*Maven']); await run('closeAllTabs'); assert.deepEqual(await left(), []);
  await run('hideSide'); await run('maximize'); await run('viewMode.float'); await run('move.leftTop');
  assert.deepEqual(await page.evaluate(() => calls), ['Tabs: App,Tests,*Maven', 'hide left', 'maximize bottom', 'float', 'Left Top']); assert.deepEqual(errors, []);
});

// The Documentation tool window draws its tabs in a web page (docs/desktop-04520-run-menu-by-sql-editor.md).
test('the rows and keys of the active tool window work on the tabs of the Documentation tool window', options, async t => {
  const { page, errors } = await open(t, '<div class="tool"><div class="composite title" style="height:30px"></div><iframe></iframe></div>');
  await page.evaluate(() => { window.toolId = 'workbench.view.extension.rocketbrain-db-documentation'; }); await connect(page, 'other');
  const run = id => page.evaluate(id => window.run(`rocketbrain.desktop.tool.${id}`), id), taken = () => page.evaluate(() => calls.splice(0)), count = () => page.evaluate(() => [keys['rocketbrain.tool.tabs'], keys['rocketbrain.tool.closable']]);
  assert.deepEqual(await count(), [0, 0]);
  await page.evaluate(() => tell('rocketbrain.sql.documentationTabCount', 2)); assert.deepEqual(await count(), [2, 2], 'told by the window');
  for (const id of ['nextTab', 'previousTab', 'closeTab', 'closeOtherTabs', 'closeAllTabs']) await run(id);
  const own = name => `rocketbrain.sql.documentation${name}`; assert.deepEqual(await taken(), ['NextTab', 'PreviousTab', 'CloseTab', 'CloseOthers', 'CloseAll'].map(own));
  await page.evaluate(() => { rbCommands['rocketbrain.sql.documentationTabList'] = () => [{ id: 4, title: 'lamp', shown: false }, { title: '* room', shown: true }]; });
  await run('tabList'); assert.deepEqual(await taken(), ['Tabs: lamp,** room']);
  await page.evaluate(() => { rbCommands['rocketbrain.sql.documentationTabList'] = () => [{ title: '* room', shown: true }]; }); await run('tabList'); assert.deepEqual(await taken(), [], 'no list for one tab');
  // From the editor, Ctrl+Shift+F4 closes the shown tab; without a tab the window is hidden.
  await page.evaluate(() => { window.away = true; }); await run('closeTab'); assert.deepEqual(await taken(), [own('CloseTab')]);
  await page.evaluate(() => tell('rocketbrain.sql.documentationTabCount', 0)); await run('closeTab'); assert.deepEqual(await taken(), ['hide tool']); assert.deepEqual(errors, []);
});

// The rows of the tab menu that need several tabs (docs/desktop-03620-editor-tab-rows.md). A row gets (resource, { groupId, editorIndex }).
test('the tab rows close the tabs beside the chosen one or the unmodified ones, and move a tab into a new split', options, async t => {
  const { page, errors } = await open(t);
  await page.evaluate(() => {
    const all = [], made = (id, names) => {
      const group = { id, editors: names.map(name => ({ name, resource: { toString: () => `file:///${name.replace('*', '').replace('^', '')}` },
        sticky: name.includes('^'), isDirty: () => name.includes('*') })) };
      Object.assign(group, { get count() { return group.editors.length; }, get activeEditor() { return group.editors[0]; }, getEditorByIndex: index => group.editors[index],
        isSticky: editor => editor.sticky, focus: () => window.focused.push(id),
        async closeEditors(which) {
          const at = which.except ? group.editors.indexOf(which.except) : -1;
          const gone = Array.isArray(which) ? which : group.editors.filter((editor, index) => editor !== which.except && !(which.excludeSticky && editor.sticky) && (which.direction === 0 ? index < at : index > at));
          group.editors = group.editors.filter(editor => !gone.includes(editor));
        },
        moveEditor(editor, target) { group.editors = group.editors.filter(other => other !== editor); target.editors.push(editor); } });
      all.push(group); return group;
    };
    const first = made(1, ['^Pinned.java', 'A.java', 'B.java', 'C.java*', 'D.java']);
    window.focused = []; window.added = [];
    window.groups = { activeGroup: first, getGroup: id => all.find(group => group.id === id), addGroup: (from, direction) => { window.added.push([from.id, direction]); return made(all.length + 1, []); } };
    window.scm = { repositories: [{ provider: { groups: [{ resources: [{ sourceUri: { toString: () => 'file:///B.java' } }] }] } }] };
    window.names = () => all.map(group => group.editors.map(editor => editor.name).join(' '));
  });
  await connect(page);
  const run = (id, index) => page.evaluate(([id, index]) => window.run(`rocketbrain.desktop.tabs.${id}`, { toString: () => 'file:///x' }, ...index === undefined ? [] : [{ groupId: 1, editorIndex: index }]), [id, index]);
  // Close Tabs to the Right of B.java keeps the tabs up to it.
  await run('closeRight', 2);
  assert.deepEqual(await page.evaluate(() => names()), ['^Pinned.java A.java B.java']);
  // Close Tabs to the Left of B.java keeps the pinned tab.
  await run('closeLeft', 2);
  assert.deepEqual(await page.evaluate(() => names()), ['^Pinned.java B.java']);
  await page.evaluate(() => { const group = groups.activeGroup; group.editors.push(...['E.java', 'F.java*'].map(name => ({ name, resource: { toString: () => `file:///${name.replace('*', '')}` }, sticky: false, isDirty: () => name.includes('*') }))); });
  // Close Unmodified Tabs keeps the pinned tab, B.java that Git shows changed, and F.java with unsaved edits.
  await run('closeUnmodified', 0);
  assert.deepEqual(await page.evaluate(() => names()), ['^Pinned.java B.java F.java*']);
  // Split and Move Right moves the chosen tab into a new split on the right, which gets the focus.
  await run('splitAndMoveRight', 1);
  assert.deepEqual(await page.evaluate(() => [names(), window.added, window.focused]), [['^Pinned.java F.java*', 'B.java'], [[1, 3]], [2]]);
  // Without a tab context the active tab counts; a group with one tab is not split.
  await page.evaluate(() => { groups.activeGroup = groups.getGroup(2); });
  await run('splitAndMoveDown');
  assert.deepEqual(await page.evaluate(() => [names(), window.added.length]), [['^Pinned.java F.java*', 'B.java'], 1]);
  assert.deepEqual(errors, []);
});

test('from the editor, Close Active Tab closes the chosen tab of the tool window active last, or hides that window', options, async t => {
  const { page, errors } = await open(t, tabs(['App', 'Tests'])); await connect(page);
  const close = () => page.evaluate(() => window.run('rocketbrain.desktop.tool.closeTab')), names = () => page.locator('.tool [role=tab]').allTextContents();
  const state = () => page.evaluate(() => { window.made.changed(); return [keys['rocketbrain.tool.active'], keys['rocketbrain.tool.last']]; });
  assert.deepEqual(await state(), [true, false]);
  // A click on the editor is judged while the focus is still in the tool window; the focus that reaches the editor judges again.
  const moved = () => page.evaluate(() => { window.away = true; document.body.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); return [keys['rocketbrain.tool.active'], keys['rocketbrain.tool.last']]; });
  assert.deepEqual(await moved(), [false, true], 'the keys of the editor see the tool window used last');
  await page.evaluate(() => { window.away = true; }); assert.deepEqual(await state(), [false, true], 'the row stays on while the window is shown');
  await close(); assert.deepEqual(await names(), ['Tests']);
  // No tab is chosen now, or the chosen one has nothing to close it, as Project's: the window hides.
  await close(); assert.deepEqual(await names(), ['Tests']); assert.deepEqual(await page.evaluate(() => calls), ['hide tool']);
  await page.evaluate(() => { window.shown = false; }); assert.deepEqual(await state(), [false, false], 'with no tool window shown the row is off');
  await close(); assert.deepEqual(await page.evaluate(() => calls), ['hide tool']); assert.deepEqual(errors, []);
});

test('a tab closed by a key, a menu row or the mouse leaves the focus in its tool window', options, async t => {
  const { page, errors } = await open(t, `${tabs(['App', 'Tests', 'More', 'Maven']).replace(/role="tab" /gu, 'role="tab" class="rb-terminal-tab" ').replace(/<\/div>$/u, '')}<div class="pane-body" style="position:absolute;top:200px;width:400px;height:100px"><div class="rb-gitw"></div></div></div><input id="field">`);
  await connect(page);
  // Each window shows the tree of the chosen tab, and the focus stands in it.
  await page.evaluate(() => {
    const tool = document.querySelector('.tool'), node = tool.querySelector('.rb-gitw');
    window.draw = () => { const first = tool.querySelector('[role=tab]'); first?.setAttribute('aria-selected', 'true'); const tree = document.createElement('div'); tree.setAttribute('role', 'tree'); tree.tabIndex = 0; tree.id = first?.textContent ?? ''; tree.textContent = 'rows'; node.replaceChildren(tree); return tree; };
    draw().focus(); tool.addEventListener('click', () => draw()); window.focused = () => document.activeElement.id || document.activeElement.tagName;
  });
  assert.equal(await page.evaluate(() => focused()), 'App');
  await page.evaluate(() => window.run('rocketbrain.desktop.tool.closeTab')); assert.equal(await page.evaluate(() => focused()), 'Tests');
  await page.locator('.tool [role=tab] button').first().click(); await page.waitForFunction(() => focused() === 'More', undefined, { timeout: 2000 });
  await page.evaluate(() => window.run('rocketbrain.desktop.tool.closeOtherTabs')); assert.equal(await page.evaluate(() => focused()), 'More');
  // A field that has the focus elsewhere keeps it.
  await page.evaluate(() => document.querySelector('#field').focus()); await page.evaluate(() => window.run('rocketbrain.desktop.tool.closeTab')); assert.equal(await page.evaluate(() => focused()), 'field');
  assert.deepEqual(errors, []);
});

test('closing takes a pinned tab too, though its button takes the pin off', options, async t => {
  const { page, errors } = await open(t, tabs(['App', 'Tests', 'More'])); await connect(page);
  await page.evaluate(() => { window.shut = []; for (const [at, tab] of [...document.querySelectorAll('.tool [role=tab]')].entries()) {
    const button = tab.querySelector('button'); if (at < 2) button.className = 'rb-terminal-tab-close rb-tab-pinned codicon codicon-pinned';
    button.addEventListener('click', event => { event.stopPropagation(); if (at < 2) shut.push('pin off'); }, true); tab.addEventListener('mousedown', event => { if (event.button === 1) { shut.push(tab.textContent); tab.remove(); } }); } });
  await page.evaluate(() => window.run('rocketbrain.desktop.tool.closeTab')); assert.deepEqual(await page.evaluate(() => shut), ['App']); assert.deepEqual(errors, []);
});

// Appearance > Breadcrumbs of the gutter (IntelliJ IDEA 2026.3, _local/qa-0349/observed.md).
test('Breadcrumbs of the gutter places or hides the breadcrumbs of the active editor language, and checks the row in force', options, async t => {
  const { page } = await open(t); await connect(page); const run = id => page.evaluate(id => window.run(`rocketbrain.desktop.editor.breadcrumbs.${id}`), id);
  const state = () => page.evaluate(() => [keys['rocketbrain.view.breadcrumbs'], settings['[java]rocketbrain.editor.breadcrumbs'], settings['rocketbrain.editor.breadcrumbsPlacement'], settings['breadcrumbs.enabled']]);
  await run('top'); assert.deepEqual(await state(), ['top', true, 'top', undefined]);
  await run('bottom'); assert.deepEqual(await state(), ['bottom', true, 'bottom', undefined]);
  await run('hide'); assert.deepEqual(await state(), ['off', undefined, 'bottom', undefined], 'the place stays for the next time');
  // With Show breadcrumbs off for every language, choosing a place turns it on.
  await page.evaluate(() => { settings['breadcrumbs.enabled'] = false; });
  await run('top'); assert.deepEqual(await state(), ['top', true, 'top', true]);
});

test('Scroll to Center, Split Line and the keyboard in the main toolbar and the status bar', options, async t => {
  const button = (label, more = '') => `<button class="rb-workbench-button" aria-label="${label}" ${more}>${label}</button>`;
  const { page, errors } = await open(t, `<div class="part titlebar">${button('Main Menu')}${button('again')}${button('Git', 'disabled')}${button('Run')}</div><div class="part statusbar"><div class="statusbar-item"><a tabindex="-1">5:3</a></div><div class="statusbar-item" style="display:none"><a tabindex="-1">gone</a></div><div class="statusbar-item"><a tabindex="-1">LF</a></div></div>`);
  await connect(page); const run = id => page.evaluate(id => window.run(`rocketbrain.desktop.${id}`), id), focused = () => page.evaluate(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent);
  await run('focusMainToolbar'); assert.equal(await focused(), 'again', 'the menu button is left out, as in the originals');
  await page.keyboard.press('ArrowRight'); assert.equal(await focused(), 'Run'); await page.keyboard.press('Tab'); assert.equal(await focused(), 'again'); await page.keyboard.press('ArrowLeft'); assert.equal(await focused(), 'Run');
  await run('focusStatusBar'); assert.equal(await focused(), '5:3'); await page.keyboard.press('ArrowRight'); assert.equal(await focused(), 'LF'); await page.keyboard.press('ArrowRight'); assert.equal(await focused(), '5:3');
  await page.keyboard.press('Escape'); assert.deepEqual(await page.evaluate(() => calls.splice(0)), ['workbench.action.focusActiveEditorGroup']);
  await run('goToEndpoint'); assert.deepEqual(await page.evaluate(() => calls.splice(0)), ['rocketbrain.desktop.searchEverywhereDialog [object Object]']);
  // The line of the caret goes to a third of the height; a line near the top stays where it is.
  const tops = await page.evaluate(async () => {
    const set = []; Object.assign(editor, { getTopForPosition: line => line * 20, getLayoutInfo: () => ({ height: 300 }), setScrollTop: top => set.push(top) });
    editor.setPosition({ lineNumber: 60, column: 1 }); await run('rocketbrain.desktop.scrollToCenter'); editor.setPosition({ lineNumber: 2, column: 1 }); await run('rocketbrain.desktop.scrollToCenter'); return set;
  }); assert.deepEqual(tops, [1100, 0]);
  // Split Line does what Enter does and returns every caret to the end of the line above.
  const split = await page.evaluate(async () => {
    const lines = ['ab', 'cd', 'ef']; const caret = line => ({ positionLineNumber: line, getStartPosition: () => ({ lineNumber: line, column: 1 }) }); let carets = [caret(1), caret(3)]; const typed = [];
    Object.assign(editor.getModel(), { getLineMaxColumn: line => [0, 2, 3, 5, 4, 3][line] });
    Object.assign(editor, { trigger: (...args) => { typed.push(args); carets = [caret(2), caret(5)]; }, getSelections: () => carets, setSelections: list => { carets = list; } });
    await run('rocketbrain.desktop.splitLine'); return { typed, carets, lines };
  }); assert.deepEqual(split.typed, [['keyboard', 'type', { text: '\n' }]]); assert.deepEqual(split.carets.map(item => [item.positionLineNumber, item.positionColumn]), [[1, 2], [4, 4]]);
  await page.evaluate(() => made.dispose()); assert.deepEqual(errors, []);
});

test('Reformat Code, Reformat File and Optimize Imports ask why nobody can do it before a command that would do nothing', options, async t => {
  const { page, errors } = await open(t); await connect(page);
  /** What runs in an editor with these context keys, where the extension has a reason or none. */
  const run = (id, own, reason) => page.evaluate(async ([id, own, reason]) => { Object.assign(keys, own); calls.length = 0; rbCommands['rocketbrain.editor.missingEngine'] = async (_, what) => { calls.push(`why ${what ?? 'layout'}`); return reason; }; const answer = await window.run(`rocketbrain.desktop.${id}`); delete rbCommands['rocketbrain.editor.missingEngine']; return [...calls, ...answer === undefined ? [] : [answer]]; }, [id, own, reason]);
  const known = { editorHasDocumentFormattingProvider: true, supportedCodeAction: 'quickfix source.organizeImports' }, unknown = { editorHasDocumentFormattingProvider: false, supportedCodeAction: 'quickfix refactor source' };
  assert.deepEqual(await run('reformat', known, true), ['editor.action.formatDocument', 'rocketbrain.desktop.editorHint [object Object]']); assert.deepEqual(await run('optimizeImports', known, true), ['editor.action.organizeImports']); assert.deepEqual(await run('missingFormatter', known, true), [false]);
  assert.deepEqual(await run('reformat', unknown, true), ['why layout']); assert.deepEqual(await run('optimizeImports', unknown, true), ['why imports']); assert.deepEqual(await run('missingFormatter', unknown, true), ['why layout', true]);
  assert.deepEqual(await run('reformat', unknown, false), ['why layout', 'editor.action.formatDocument']); assert.deepEqual(await run('optimizeImports', unknown, false), ['why imports', 'editor.action.organizeImports']); assert.deepEqual(errors, []);
});

test('Reformat Code says how many lines it changed, and a second time leaves out the line breaks where Smart Keys want it', options, async t => {
  const { page, errors } = await open(t); await connect(page);
  // What the layout makes of the text, and how many lines are different then.
  const run = (next, more = {}) => page.evaluate(async ([next, more]) => {
    const said = []; calls.length = 0; Object.assign(settings, more.settings); if (more.caret) Object.assign(editor.getPosition(), { column: more.caret });
    rbCommands['editor.action.formatDocument'] = async () => { calls.push('layout'); if (next !== text) { text = next; version++; } };
    for (const kind of ['java', 'sql']) rbCommands[`rocketbrain.${kind}.dropLineBreaks`] = async (_, isOn) => { calls.push(`${kind} breaks ${isOn ? 'go' : 'stay'}`); };
    rbCommands['rocketbrain.desktop.changedLineCount'] = async (_, before, after) => Math.max(before.length, after.length);
    rbCommands['rocketbrain.desktop.editorHint'] = (_, request) => { said.push(request); };
    await window.run('rocketbrain.desktop.reformat'); await new Promise(resolve => setTimeout(resolve)); return [...calls, ...said.flatMap(request => request.isNote ? request.lines : ['no note'])];
  }, [next, more]);
  const again = 'Once more leaves out your own line breaks', more = 'Reformat File: Ctrl+Alt+Shift+L', isOn = { settings: { 'rocketbrain.editor.smartKeys.reformatAgain': true } };
  assert.deepEqual(await run('a\nb'), ['layout', '2 lines changed', more]); assert.deepEqual(await run('a\nb'), ['layout', 'No line had to change', more]); assert.deepEqual(await run('c'), ['layout', '2 lines changed', more]); assert.deepEqual(await run('d'), ['layout', '1 line changed', more]);
  assert.deepEqual(await run('a\nb', isOn), ['layout', '2 lines changed', again, more]); assert.deepEqual(await run('ab', { caret: 2 }), ['java breaks go', 'layout', 'java breaks stay', '2 lines changed', more], 'the caret may move');
  assert.deepEqual(await run('ab'), ['layout', 'No line had to change', again, more], 'the third time is a first one'); await page.evaluate(() => { text = 'typed'; version++; }); assert.deepEqual(await run('typed'), ['layout', 'No line had to change', again, more], 'the text is another one');
  await page.evaluate(() => { editor.getModel().getLanguageId = () => 'sql'; }); assert.deepEqual(await run('x'), ['sql breaks go', 'layout', 'sql breaks stay', '1 line changed', more]);
  await page.evaluate(() => { editor.getModel().getLanguageId = () => 'json'; }); await run('y'); assert.deepEqual(await run('y'), ['layout', 'No line had to change', more]); assert.deepEqual(errors, []);
});

test('the editor rows, words, Power Save Mode and the two windows of the Window and View menus', options, async t => {
  const { page, errors, shot } = await open(t); await connect(page); const run = id => page.evaluate(id => window.run(`rocketbrain.desktop.${id}`), id);
  await run('editor.lineNumbers'); await run('editor.increaseFont');
  assert.deepEqual(await page.evaluate(() => [look.lineNumbers, look.glyphMargin, look.fontSize, keys['rocketbrain.view.lineNumbers']]), ['off', true, 14, false]);
  await run('editor.lineNumbers'); await run('editor.resetFonts'); assert.deepEqual(await page.evaluate(() => [look.lineNumbers, look.fontSize]), ['on', 13]);
  const typed = async id => { await run(id); return page.evaluate(() => text); };
  assert.equal(await typed('expandWord'), 'shape Sharp shape'); assert.equal(await typed('expandWord'), 'shape Sharp sha', 'what was typed comes back after the last word');
  await run('file.addBom'); await run('file.crlf'); await run('reformat');
  await page.evaluate(() => { const all = [[1, true], [2, false], [3, false], [4, true]].map(([level, isCollapsed]) => ({ level, isCollapsed })); window.folds = { getRegionsInside: (_, filter) => all.filter(region => filter(region, region.level)), toggleCollapseState: list => calls.push(`folds ${list.map(region => region.level)}`) }; }); await run('fold.allToLevel2');
  assert.deepEqual(await page.evaluate(() => calls.splice(0)), ['utf8bom', 'eol 1', 'editor.action.formatDocument', 'rocketbrain.desktop.editorHint [object Object]', 'folds 1,3']);
  await run('powerSave'); assert.deepEqual(await page.evaluate(() => [settings['problems.visibility'], settings['editor.codeLens'], keys['rocketbrain.powerSave'], calls.length]), [false, false, true, 1]);
  await run('powerSave'); assert.equal(await page.evaluate(() => settings['problems.visibility']), undefined);
  await run('processes.show'); const box = await page.locator('.rb-processes').boundingBox(); assert.deepEqual([box.width, box.height, box.x + box.width], [300, 139, 1291]);
  assert.match(await page.locator('.rb-processes').textContent(), /Nothing is running/);
  // A task with a title shows up while it runs, and Cancel reaches it.
  await page.evaluate(() => { window.job = new menu.ProgressService().withProgress({ title: 'Building again', cancellable: true }, progress => { progress.report({ message: 'Shape.java', increment: 40 }); return new Promise(done => { window.end = done; }); }, () => window.end()); });
  assert.equal(await page.locator('.rb-processes-name').textContent(), 'Building again'); assert.equal(await page.locator('.rb-processes-bar > span').evaluate(bar => bar.style.width), '40%'); await run('presentationAssistant'); await shot('processes');
  await page.getByRole('button', { name: 'Cancel Building again' }).click(); await page.evaluate(() => window.job); assert.match(await page.locator('.rb-processes').textContent(), /Nothing is running/);
  assert.deepEqual(await page.locator('.rb-presentation-assistant').evaluate(element => [element.getBoundingClientRect().height, element.textContent]), [57, 'Presentation Assistant']);
  // Keys show the name of their main menu row, or the one Code OSS gives.
  for (const [key, shown] of [['d', 'Duplicate Linevia Ctrl+D'], ['e', 'Recent Filesvia Ctrl+E'], ['s', 'Some Editvia Ctrl+S'], ['ArrowLeft', 'Some Editvia Ctrl+S']]) { await page.keyboard.press(key); assert.equal(await page.locator('.rb-presentation-assistant').textContent(), shown); }
  await page.evaluate(() => made.dispose()); assert.equal(await page.locator('.rb-processes, .rb-presentation-assistant').count(), 0); assert.deepEqual(errors, []);
});

test('many tasks with long messages leave the Processes window without a bar at its foot, and its rows scroll with a thin one', options, async t => {
  const { page, errors, shot } = await open(t, '<div class="rb-recent-files"><div class="rb-switcher-list" style="width: 80px; height: 40px; overflow: scroll"></div></div>', { ignoreDefaultArgs: ['--hide-scrollbars'] }); await connect(page);
  await page.evaluate(() => { window.ends = []; const service = new menu.ProgressService(); for (const name of ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']) service.withProgress({ title: 'Running SQL query', cancellable: true }, progress => { progress.report({ message: `${name}.sqlite · console_${name} · writes · auto commit · a long name of a schema` }); return new Promise(done => ends.push(done)); }, () => {}); });
  await page.evaluate(() => window.run('rocketbrain.desktop.processes.show')); assert.equal(await page.locator('.rb-processes-row').count(), 10); await shot('processes-many');
  // Each row is as wide as its window, which cuts the message; only the rows below the edge are scrolled to.
  const look = await page.locator('.rb-processes-body').evaluate(body => { const text = body.querySelector('.rb-processes-message'), style = getComputedStyle(body), edge = body.getBoundingClientRect().left + body.clientWidth - parseFloat(style.paddingRight); return { wide: body.scrollWidth - body.clientWidth, tall: body.scrollHeight > body.clientHeight, side: body.offsetWidth - body.clientWidth, foot: body.offsetHeight - body.clientHeight, isCut: text.scrollWidth > text.clientWidth, over: Math.round(Math.max(...[...body.querySelectorAll('.rb-processes-row *')].map(part => part.getBoundingClientRect().right)) - edge) }; });
  assert.deepEqual(look, { wide: 0, tall: true, side: 8, foot: 0, isCut: true, over: 0 });
  // The same thin bars in a list that no rule names: 15 pixels wide and white they would be those of the browser.
  assert.deepEqual(await page.locator('.rb-switcher-list').evaluate(list => [list.offsetWidth - list.clientWidth, list.offsetHeight - list.clientHeight]), [8, 8]);
  await page.evaluate(() => { for (const end of ends) end(); made.dispose(); }); assert.deepEqual(errors, []);
});

test('the Processes window lists what the extension runs without a progress, such as the query of a console, and cancels it', options, async t => {
  const { registerDesktopBackgroundTasks, withBackgroundProgress } = require('../src/desktop-background-tasks');
  const { page, errors } = await open(t); await connect(page);
  // The extension and the window talk through commands of both sides.
  const own = new Map(), none = { dispose() {} }; await page.exposeFunction('ask', (id, ...args) => own.get(id)(...args));
  class Emitter { listeners = new Set(); event = run => { this.listeners.add(run); return { dispose: () => this.listeners.delete(run) }; }; fire(value) { for (const run of [...this.listeners]) run(value); } dispose() { this.listeners.clear(); } }
  const vscode = { EventEmitter: Emitter, ProgressLocation: { Notification: 15 }, CancellationTokenSource: class { events = new Emitter(); token = { isCancellationRequested: false, onCancellationRequested: this.events.event }; cancel() { this.token.isCancellationRequested = true; this.events.fire(); } dispose() {} },
    workspace: { isTrusted: true, workspaceFolders: [], onDidChangeWorkspaceFolders: () => none }, window: { withProgress: (_options, task) => task({ report() {} }, new vscode.CancellationTokenSource().token) },
    commands: { registerCommand: (id, run) => { own.set(id, run); return none; }, executeCommand: (id, ...args) => page.evaluate(([id, args]) => window.run(id, ...args), [id, args]) } };
  const tasks = registerDesktopBackgroundTasks(vscode, { getMode: () => 'datagrip' }); t.after(() => tasks.dispose());
  await page.evaluate(() => { rbCommands['rocketbrain.desktop.backgroundProcesses'] = (_, ...args) => ask('rocketbrain.desktop.backgroundProcesses', ...args); });
  const show = () => page.evaluate(() => window.run('rocketbrain.desktop.processes.show')), rows = () => page.locator('.rb-processes-row').evaluateAll(list => list.map(row => [row.querySelector('.rb-processes-name').textContent, row.querySelector('.rb-processes-message').textContent]));
  const until = async wanted => { for (let tries = 0; tries < 100 && JSON.stringify(await rows()) !== JSON.stringify(wanted); tries++) await page.waitForTimeout(20); assert.deepEqual(await rows(), wanted); };
  let lease; const stopped = [], query = name => tasks.track('database', { label: 'Running SQL query', description: name, isCurrent: () => true, cancel: () => { stopped.push(name); } });
  await show(); lease = query('second.sqlite'); await until([['Running SQL query', 'second.sqlite']]);
  // One of Java is not of this mode, and what has a progress has its row from there.
  tasks.track('java', { label: 'Build', isCurrent: () => true, cancel() {} }); let end; const copy = withBackgroundProgress(vscode, tasks, 'database', { label: 'Copy Table' }, () => new Promise(done => { end = done; })), other = query('one.sqlite');
  await until([['Running SQL query', 'second.sqlite'], ['Running SQL query', 'one.sqlite']]); assert.equal(tasks.listActive('database').length, 3);
  lease.dispose(); await until([['Running SQL query', 'one.sqlite']]); end(); await copy;
  // A window that is opened while something runs asks for it, also where it never heard of it.
  await show(); assert.equal(await page.locator('.rb-processes').count(), 0); await page.evaluate(() => window.run('rocketbrain.desktop.processes.tracked', [])); await show(); await until([['Running SQL query', 'one.sqlite']]);
  await page.getByRole('button', { name: 'Cancel Running SQL query' }).click(); await until([]); assert.deepEqual(stopped, ['one.sqlite']);
  assert.match(await page.locator('.rb-processes').textContent(), /Nothing is running/); other.dispose();
  // Show Processes Automatically holds for it as well.
  await show(); await page.evaluate(() => window.run('rocketbrain.desktop.processes.autoShow')); lease = query('late.sqlite'); await until([['Running SQL query', 'late.sqlite']]); lease.dispose(); await until([]);
  assert.deepEqual(errors, []);
});
