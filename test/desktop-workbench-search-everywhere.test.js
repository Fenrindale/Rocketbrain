'use strict';

// Search Everywhere (desktop/workbench/rocketbrainSearchEverywhere.ts; docs/desktop-04590-search-everywhere.md and
// docs/desktop-04600-search-everywhere-preview.md): the window of the originals in the workbench.
const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const searchWindowParts = workbench => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const box = () => workbench.root.querySelector('.rb-se');
  const find = predicate => box() && descendants(box()).find(predicate);
  const all = predicate => box() ? descendants(box()).filter(predicate) : [];
  const named = label => find(element => element.attributes.get('aria-label') === label);
  const tab = label => find(element => element.className === 'rb-se-tab' && element.textContent === label);
  const field = () => named('Search Everywhere query');
  const type = text => { const input = field(); input.value = text; input.listeners.get('input')(); };
  const key = (name, other = {}) => box().listeners.get('keydown')({ key: name, ctrlKey: false, altKey: false, shiftKey: false,
    preventDefault() {}, stopPropagation() {}, ...other });
  const rows = () => all(element => element.className === 'rb-se-row');
  const text = element => element.textContent ?? element.children.map(text).join('');
  const rowTexts = () => rows().map(row => row.children.map(text).filter(Boolean).join(' '));
  const wait = () => new Promise(resolve => setTimeout(resolve, 300));
  return { box, find, all, named, tab, field, type, key, rows, rowTexts, text, wait };
};

test('Search Everywhere opens the window of the originals with the tabs and tools of each tab', async () => {
  const queries = [], opened = [], closed = [];
  let workbench;
  const externalCommands = {
    'rocketbrain.searchEverywhere': () => workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog'),
    'rocketbrain.searchEverywhere.collect': request => {
      queries.push(request);
      return { revision: request.revision, recent: !request.query,
        items: [{ id: `${request.revision}:0`, type: 'file', label: request.query ? 'Main.java' : 'Recent.java',
          description: 'src/demo/Main.java', preview: '', external: false, folder: 'src/demo', module: 'shop' }] };
    },
    'rocketbrain.searchEverywhere.openResult': request => { opened.push(request); order.push('open'); },
    'rocketbrain.searchEverywhere.closeSession': sessionId => { closed.push(sessionId); order.push('close'); },
  };
  const order = [];
  workbench = createWorkbench('intellij', false, 1, [], { externalCommands });
  const w = searchWindowParts(workbench);
  assert.ok(workbench.menus.some(row => row.id === 'go' && row.item.command?.id === 'rocketbrain.searchEverywhere'));
  workbench.button('Search Everywhere').click(); await w.wait();
  assert.ok(w.box(), 'the window opens');
  assert.equal(workbench.root.querySelector('.rb-search-backdrop'), undefined, 'it has no backdrop and no title');
  assert.equal(w.box().style.left, `${(1440 - 700) / 2}px`);
  assert.equal(w.field(), workbench.activeElement);
  assert.deepEqual(w.all(element => element.className === 'rb-se-tab').map(element => element.textContent),
    ['All', 'Classes', 'Files', 'Symbols', 'Actions', 'Text']);
  assert.equal(w.tab('All').attributes.get('aria-selected'), 'true');
  assert.ok(w.find(element => element.tag === 'span' && element.textContent === 'Include non-project items'));
  assert.deepEqual([!!w.named('Preview').disabled, w.named('Preview').attributes.get('aria-pressed')], [false, 'false']);
  assert.ok(w.named('Filter') && w.named('Open in Find Tool Window'));
  assert.equal(w.find(element => element.className === 'rb-se-hint').hidden, false);
  assert.deepEqual(w.rowTexts(), ['Recent.java src/demo shop']);
  assert.equal(w.find(element => element.className === 'rb-se-path').textContent, 'src/demo/Main.java');
  assert.equal(w.find(element => element.className === 'rb-se-link').textContent, 'Open In Right Split');

  // Filter of All: the sources of the original; those Rocketbrain does not search stay ticked and cannot change.
  w.named('Filter').click();
  const checks = () => workbench.root.children.filter(element => element.className === 'rb-se-popup').flatMap(popup => w.text(popup) ? [popup] : []);
  assert.equal(checks().length, 1);
  w.named('Filter').click();
  assert.equal(checks().length, 0);

  // Tab goes to the next tab; a tab other than All shows only its head while the field is empty.
  w.key('Tab'); await w.wait();
  assert.equal(w.tab('Classes').attributes.get('aria-selected'), 'true');
  assert.equal(w.box().classList.contains('rb-se-short'), true);
  assert.equal(w.find(element => element.className === 'rb-se-hint').hidden, true);
  assert.ok(w.find(element => element.className === 'rb-se-scope'), 'Project Files');
  w.type('Main'); await w.wait();
  assert.equal(queries.at(-1).tab, 'classes');
  assert.equal(queries.at(-1).query, 'Main');
  assert.equal(w.box().classList.contains('rb-se-short'), false);
  w.key('Enter'); await w.wait();
  assert.equal(opened.length, 1);
  assert.equal(w.box(), undefined);
  assert.equal(closed.length, 1);
  // The extension keeps the results until the row has opened.
  assert.deepEqual(order, ['open', 'close']);

  // The text is there when the window opens again; a window closed with an empty field keeps it. Open in Find Tool Window hands it over.
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'files' }); await w.wait();
  assert.equal(w.field().value, 'Main');
  w.type(''); w.key('Escape'); await w.wait();
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'files' }); await w.wait();
  assert.equal(w.field().value, 'Main');
  assert.equal(w.tab('Files').attributes.get('aria-selected'), 'true');
  w.named('Open in Find Tool Window').click(); await w.wait();
  assert.equal(w.box(), undefined);
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.desktop.findWindow.show' && event[2]?.text === 'Main'));

  // Open In Right Split opens the chosen file beside the editor.
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog'); await w.wait();
  w.find(element => element.className === 'rb-se-link').click(); await w.wait();
  assert.equal(opened.at(-1).side, true);
});

test('Search Everywhere Preview shows the file of the chosen row below the list, or says the row has none', async () => {
  const shown = [], made = [];
  let disposed = 0;
  const items = [
    { id: 'a', type: 'symbol', label: 'Dates', description: 'Symbol · demo · Dates.java', preview: '', external: false, kind: 'class', container: 'demo', module: 'shop',
      place: { uri: 'file:///work/src/demo/Dates.java', line: 3, column: 7, endLine: 3, endColumn: 12, mark: true } },
    { id: 'b', type: 'text', label: 'Dates.java', description: 'src/demo/Dates.java:19', preview: 'return fifth + sixth;', external: false, line: 19,
      place: { uri: 'file:///work/src/demo/Dates.java', line: 19, column: 9, endLine: 19, endColumn: 21, mark: true } },
  ];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.searchEverywhere.collect': request => ({ revision: request.revision,
      items: request.query === 'zzz' ? [] : items.map(item => ({ ...item, id: `${request.revision}:${item.id}` })) }),
    'rocketbrain.searchEverywhere.closeSession': () => {},
    'rocketbrain.desktop.searchEverywherePreview': into => { made.push(into); return { show: place => shown.push(place), dispose: () => { disposed++; } }; },
  } });
  const w = searchWindowParts(workbench), part = name => w.find(element => element.className === name);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'symbols' }); await w.wait();
  w.type('Dates'); await w.wait();
  assert.deepEqual([w.named('Preview').attributes.get('aria-pressed'), part('rb-se-preview').hidden, made.length], ['false', true, 0]);
  // Preview: the list keeps its upper part and the editor shows the place of the chosen row.
  w.named('Preview').click(); await w.wait();
  assert.deepEqual([w.named('Preview').attributes.get('aria-pressed'), w.box().classList.contains('rb-se-previewing'), part('rb-se-preview').hidden], ['true', true, false]);
  assert.deepEqual([made, shown.at(-1)], [[part('rb-se-preview-code')], items[0].place]);
  w.key('ArrowDown');
  assert.deepEqual(shown.at(-1), items[1].place);
  // Nothing found takes the place of the list and of the preview.
  w.type('zzz'); await w.wait();
  assert.deepEqual([part('rb-se-nothing').hidden, part('rb-se-nothing').children[0].textContent, w.find(element => element.className === 'rb-se-list').hidden, part('rb-se-preview').hidden, shown.at(-1)],
    [false, 'Nothing found.', true, true, undefined]);
  // A row without a file: the words of the originals, and Assign Shortcut for an action row in All.
  w.key('Tab', { shiftKey: true }); w.key('Tab', { shiftKey: true }); w.key('Tab', { shiftKey: true }); await w.wait();
  assert.equal(w.find(element => element.className === 'rb-se-tab rb-se-tab-chosen' || element.attributes.get('aria-selected') === 'true' && element.className.startsWith('rb-se-tab')).textContent, 'All');
  w.type('Commit'); await w.wait();
  const action = w.rowTexts().findIndex(text => text.startsWith('Commit'));
  assert.ok(action > 0, w.rowTexts().join(' | '));
  for (let step = 0; step < action; step++) w.key('ArrowDown');
  assert.deepEqual([part('rb-se-preview-none').hidden, part('rb-se-preview-none').textContent, part('rb-se-preview-code').hidden, part('rb-se-link').textContent],
    [false, 'There is no preview for the selected item', true, 'Assign Shortcut Alt+Enter']);
  // The Actions tab has no preview; the window gives its editor back when it closes, and Preview is on when it opens again.
  w.key('Tab', { shiftKey: true }); w.key('Tab', { shiftKey: true }); await w.wait();
  assert.equal(w.find(element => element.attributes.get('aria-selected') === 'true' && element.className.startsWith('rb-se-tab')).textContent, 'Actions');
  assert.equal(part('rb-se-preview').hidden, true);
  w.key('Escape'); await w.wait();
  assert.deepEqual([w.box(), disposed], [undefined, 1]);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog'); await w.wait();
  assert.equal(w.named('Preview').attributes.get('aria-pressed'), 'true');
});

test('Search Everywhere lists the / commands of each product and the options of a command with their switches', async () => {
  const values = new Map([['editor.renderWhitespace', 'selection']]), written = [];
  const configurationService = {
    getValue: key => values.get(key), keys: () => ({ default: [...values.keys()] }), inspect: () => ({}),
    async updateValue(key, value) { written.push([key, value]); values.set(key, value); },
  };
  for (const product of ['intellij', 'datagrip']) {
    values.set('editor.renderWhitespace', 'selection');
    const workbench = createWorkbench(product, false, 1, [], { configurationService, externalCommands: {
      'rocketbrain.searchEverywhere.collect': request => ({ revision: request.revision, items: [] }),
      'rocketbrain.searchEverywhere.closeSession': () => {},
      'rocketbrain.java.workbench.runAnythingCatalog': () => ({ sessionId: 'runs', rows: [{ id: '0', label: 'Kilo', kind: 'configuration' }], directories: [] }),
    } });
    const w = searchWindowParts(workbench);
    await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog'); await w.wait();
    w.type('/'); await w.wait();
    const commands = w.rowTexts();
    if (product === 'intellij') {
      assert.deepEqual(commands.map(row => row.split(' ')[0]), ['/appearance', '/debug', '/editor', '/editor.preferences.folding', '/editor.preferences.tabs',
        '/editor.title.kotlin', '/language', '/PluginAutoUpdate', '/plugins', '/preferences.editor', '/run', '/system', '/templates', '/url']);
      assert.equal(commands[1], "/debug Start Run Configuration in 'Debug' mode");
    } else {
      assert.ok(commands.includes('/db.tables Go to Tables, Views…'));
      assert.equal(commands.some(row => row.startsWith('/url')), false);
      assert.equal(commands.some(row => row.startsWith('/editor.title.kotlin')), false);
    }
    // A command that Rocketbrain cannot follow keeps its row and cannot be chosen.
    const plugins = w.rows().find(row => w.text(row).startsWith('/plugins'));
    assert.equal(plugins.classList.contains('rb-se-off'), true);
    // Enter on a command puts it in the field and lists its options.
    const system = w.rows().findIndex(row => w.text(row).startsWith('/system'));
    for (let index = 0; index < system; index++) w.key('ArrowDown');
    w.key('Enter'); await w.wait();
    assert.equal(w.field().value, '/system ');
    assert.equal(w.rowTexts().some(row => row.startsWith('/')), false, 'the options of the command stand alone');
    assert.ok(w.rowTexts().length >= 10);
    w.type('/editor whitespaces'); await w.wait();
    const row = w.rows().find(element => w.text(element) === 'Appearance: Show whitespaces');
    assert.ok(row, 'the option of the original is listed');
    const toggle = row.children.find(child => child.className === 'rb-se-switch');
    assert.equal(toggle.attributes.get('aria-checked'), 'false');
    row.listeners.get('click')({ shiftKey: false }); await w.wait();
    assert.deepEqual(written.at(-1), ['editor.renderWhitespace', 'all']);
    assert.equal(w.rows().find(element => w.text(element) === 'Appearance: Show whitespaces').children.find(child => child.className === 'rb-se-switch').attributes.get('aria-checked'), 'true');
    // An option Rocketbrain has no setting for keeps its row and its switch cannot change.
    const leading = w.rows().find(element => w.text(element) === 'Appearance: Show leading whitespaces');
    assert.equal(leading.classList.contains('rb-se-off'), true);
    const before = written.length; leading.listeners.get('click')({ shiftKey: false }); await w.wait();
    assert.equal(written.length, before);
    workbench.root.querySelector('.rb-se').listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  }
});

test('Search Everywhere Text tab passes Cc, W, .* and the file mask to its search and to the Find window', async () => {
  const queries = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.searchEverywhere.collect': request => { queries.push(request); return { revision: request.revision, items: [
      { id: `${request.revision}:0`, type: 'text', label: 'Flow.java', description: 'src/Flow.java:11', preview: 'int order = 1;', external: false, line: 11 }] }; },
    'rocketbrain.searchEverywhere.closeSession': () => {}
  } });
  const w = searchWindowParts(workbench);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'text' }); await w.wait();
  assert.equal(w.find(element => element.className === 'rb-se-text-toggles').hidden, false);
  w.type('order'); await w.wait();
  for (const label of ['Cc', 'W', '.*']) w.find(element => element.className === 'rb-se-text-toggle' && element.textContent === label).click();
  await w.wait();
  assert.deepEqual({ ...queries.at(-1).textOptions }, { matchCase: true, wholeWords: true, regex: true });
  const mask = w.named('File mask'); mask.value = 'sql'; mask.listeners.get('change')(); await w.wait();
  assert.deepEqual([...queries.at(-1).fileTypes], ['sql']);
  assert.deepEqual(w.rowTexts(), ['int order = 1; Flow.java 11']);
  w.named('Open in Find Tool Window').click(); await w.wait();
  const findCommand = workbench.events.find(event => event[1] === 'rocketbrain.desktop.findWindow.show');
  assert.deepEqual(JSON.parse(JSON.stringify(findCommand[2])), { text: 'order', matchCase: true, words: true, regex: true, mask: '*.sql' });
});

test('DataGrip Search Everywhere has the Database tab with its kinds and the /db commands', async () => {
  const queries = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.searchEverywhere.collect': request => { queries.push(request); return { revision: request.revision, items: [
      { id: `${request.revision}:0`, type: 'database', label: 'crate', description: 'table · main', preview: '', external: false, kind: 'table', container: 'main' }] }; },
    'rocketbrain.db.searchedSources': () => ({ sources: [{ id: 'my-1', name: 'Books', engine: 'mysql', label: 'MySQL', isConnected: true }, { id: 'pg-1', name: 'Shop', engine: 'postgresql', label: 'PostgreSQL' }] }),
    'rocketbrain.searchEverywhere.closeSession': () => {}
  } });
  const w = searchWindowParts(workbench);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog'); await w.wait();
  assert.deepEqual(w.all(element => element.className === 'rb-se-tab').map(element => element.textContent), ['All', 'Database', 'Files', 'Code', 'Actions', 'Text']);
  w.tab('Database').click(); await w.wait();
  assert.equal(w.text(w.find(element => element.className === 'rb-se-scope')), 'All Data Sources');
  assert.equal(w.named('Open in Find Tool Window').disabled, true);
  w.type('cra'); await w.wait();
  assert.equal(queries.at(-1).tab, 'database');
  // The Filter of DataGrip: its rows and first marks; columns, indexes and constraints are left out until they are ticked.
  assert.deepEqual([...queries.at(-1).databaseKinds], ['data-source', 'schema', 'table', 'view', 'procedure', 'function', 'package', 'package-body', 'type']);
  w.named('Filter').click();
  const lines = workbench.root.children.find(element => element.className === 'rb-se-popup').children[0].children;
  assert.deepEqual(lines.map(line => `${line.children[0].disabled ? '-' : ''}${line.children[0].checked ? '[x]' : '[ ]'} ${line.children[1].textContent}`), ['[x] Data Sources',
    '[x] Databases, Schemas…', '[x] Tables, Views…', '[x] Routines, Packages…', '[x] Types', '-[x] Synonyms', '-[ ] User, Roles…', '[ ] Columns', '[ ] Indexes', '[ ] Constraints',
    '-[ ] Servers', '[ ] Other objects']);
  const tables = lines.find(line => line.children[1]?.textContent === 'Tables, Views…'), columns = lines.find(line => line.children[1]?.textContent === 'Columns');
  tables.children[0].checked = false; tables.children[0].listeners.get('change')(); await w.wait();
  assert.equal(queries.at(-1).databaseKinds.includes('view'), false);
  columns.children[0].checked = true; columns.children[0].listeners.get('change')(); await w.wait();
  assert.equal(queries.at(-1).databaseKinds.includes('column'), true);
  assert.deepEqual(w.rowTexts(), ['crate main']);
  // Escape on a row of the Filter closes the Filter alone, and the field has the keys again.
  workbench.root.children.find(element => element.className === 'rb-se-popup').listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(workbench.root.children.some(element => element.className === 'rb-se-popup'), false);
  assert.ok(w.box());
  assert.equal(w.field(), workbench.activeElement);
  w.type('/db.tables cr'); await w.wait();
  assert.equal(queries.at(-1).query, 'cr');
  assert.deepEqual([...queries.at(-1).databaseKinds], ['table', 'view']);
  // The scope: three names and the data sources. It is another button then, and the search runs again.
  const popupOf = () => workbench.root.children.find(element => element.className === 'rb-se-popup'), scope = () => w.find(element => element.className === 'rb-se-scope');
  scope().click(); await w.wait();
  assert.deepEqual(popupOf().children.map(line => [w.text(line), line.attributes.get('aria-selected'), line.className.includes('rb-se-popup-own')]), [['Context Data Sources', 'false', false], ['Connected Data Sources', 'false', false], ['All Data Sources', 'true', false], ['Books', 'false', true], ['Shop', 'false', true]]);
  popupOf().children[4].click(); await w.wait();
  assert.equal(popupOf(), undefined); assert.equal(w.text(scope()), 'Shop'); assert.equal(scope().classList.contains('rb-se-scope-on'), true); assert.equal(queries.at(-1).databaseSource, 'pg-1'); assert.equal(w.field(), workbench.activeElement);
  // The kinds of databases among them: all are ticked at first.
  w.named('Data Source Types').click(); await w.wait();
  const engines = popupOf().children[0].children; assert.deepEqual(engines.map(line => [line.children[1].textContent, line.children[0].checked]), [['MySQL', true], ['PostgreSQL', true]]);
  engines[0].children[0].checked = false; engines[0].children[0].listeners.get('change')(); await w.wait(); assert.deepEqual([...queries.at(-1).databaseWithout], ['MySQL']);
  popupOf().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  // The ticked rows stay when the window opens again, as in DataGrip. The scope begins with all sources again.
  w.type('cra'); w.key('Escape'); await w.wait();
  assert.equal(w.box(), undefined);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog'); await w.wait();
  w.tab('Database').click(); await w.wait();
  assert.deepEqual([...queries.at(-1).databaseKinds], ['data-source', 'schema', 'procedure', 'function', 'package', 'package-body', 'type', 'column']);
  assert.deepEqual([queries.at(-1).databaseSource, [...queries.at(-1).databaseWithout]], ['all', []]);
  w.named('Filter').click();
  const again = workbench.root.children.find(element => element.className === 'rb-se-popup').children[0].children;
  assert.deepEqual(again.filter(line => line.children[0]?.checked && !line.children[0].disabled).map(line => line.children[1].textContent), ['Data Sources', 'Databases, Schemas…', 'Routines, Packages…', 'Types', 'Columns']);
});

test('Search Everywhere Actions tab lists the main menu rows with their keys and menus', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.searchEverywhere.collect': request => ({ revision: request.revision, items: [] }),
    'rocketbrain.searchEverywhere.closeSession': () => {}
  } });
  const w = searchWindowParts(workbench);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'actions' }); await w.wait();
  assert.ok(w.find(element => element.tag === 'span' && element.textContent === 'Include disabled actions'));
  assert.equal(w.find(element => element.className === 'rb-se-link').textContent, 'Assign Shortcut Alt+Enter');
  w.type('find usages'); await w.wait();
  const row = w.rows().find(element => w.text(element).startsWith('Find Usages'));
  assert.ok(row, 'Edit | Find Usages | Find Usages');
  assert.match(w.text(row), /Alt\+F7/);
  assert.match(w.text(row), /Edit \| Find Usages/);
  // Java Tools is a tool window of ours that no menu of the original names.
  workbench.commandRegistry.registerCommand('workbench.view.extension.rocketbrain-java-tools', () => workbench.events.push(['java tools']));
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'actions' }); await w.wait();
  w.type('java tools'); await w.wait();
  assert.match(w.rowTexts()[0], /^Java Tools.*View \| Tool Windows/u);
  w.key('Enter'); await w.wait();
  assert.ok(workbench.events.some(event => event[0] === 'java tools'));
});

test('Find Action asks for the editor in front, and finds the commands that no menu has', async () => {
  const listeners = [], settings = { onDidActiveEditorChange: listener => { listeners.push(listener); return { dispose() {} }; },
    activeTextEditorLanguageId: 'typescriptreact', activeEditor: { resource: { scheme: 'file', path: '/C:/Shop/src/App.tsx' } }, externalCommands: {
    'rocketbrain.searchEverywhere.collect': request => ({ revision: request.revision, items: [] }), 'rocketbrain.searchEverywhere.closeSession': () => {} } };
  const workbench = createWorkbench('intellij', false, 1, [], settings), w = searchWindowParts(workbench), D = workbench.contextKeyExpr;
  for (const [id, when] of [['rocketbrain.react.checkProps', 'editorLangId == typescriptreact'], ['rocketbrain.goToDeclarationOrUsages', 'editorLangId =~ /^(java|sql)$/'], ['rocketbrain.java.mixed.build', 'rocketbrain.workspaceMode == intellij'], ['rocketbrain.java.restart', undefined]]) {
    workbench.menuRegistry.addCommand({ id, title: id, precondition: when && D.deserialize(when) });
    workbench.commandRegistry.registerCommand(id, () => workbench.events.push([id]));
  }
  assert.equal(workbench.contextValue('editorLangId'), undefined, 'the window has no key of the editor');
  const found = async query => {
    await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'actions' }); await w.wait();
    w.type(query); await w.wait(); const texts = w.rowTexts(); w.key('Escape'); await w.wait(); return texts;
  };
  assert.match((await found('react props'))[0], /^Check React Props/u); assert.match((await found('mixed jvm'))[0], /^Build and Index Mixed JVM Sources/u); assert.match((await found('restart java'))[0], /^Restart Java Engine\s*File$/u);
  assert.ok(!(await found('declaration or usages')).some(text => /^Declaration or Usages/u.test(text)));
  settings.activeTextEditorLanguageId = 'java'; settings.activeEditor = { resource: { scheme: 'file', path: '/C:/Shop/src/App.java' } };
  for (const listener of listeners) listener();
  assert.match((await found('declaration or usages'))[0], /^Declaration or Usages/u); assert.deepEqual((await found('react props')).filter(text => /^Check React/u.test(text)), []);
});

test('a chosen row of Search Everywhere leaves the focus where it was, unless what it runs takes it', async () => {
  let runs = () => {};
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.searchEverywhere.collect': request => ({ revision: request.revision, items: request.query === 'main' ? [{ id: `${request.revision}:0`, type: 'file', label: 'Main.java', description: 'src/Main.java', preview: '', external: false, folder: 'src', module: 'shop' }] : [] }),
    'rocketbrain.searchEverywhere.closeSession': () => {}, 'rocketbrain.searchEverywhere.openResult': () => runs() } });
  const w = searchWindowParts(workbench), document = workbench.root.ownerDocument, editor = document.createElement('textarea'), other = document.createElement('input'); workbench.root.append(editor, other);
  let seen; workbench.commandRegistry.registerCommand('workbench.view.extension.rocketbrain-java-tools', () => { seen = document.activeElement; runs(); });
  const choose = async (tab, query) => { editor.focus(); await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab }); await w.wait(); w.type(query); await w.wait(); w.key('Enter'); await w.wait(); assert.equal(w.box(), undefined); };
  await choose('actions', 'java tools');
  assert.equal(seen, editor, 'the action finds the focus where it was'); assert.equal(document.activeElement, editor);
  runs = () => other.focus();
  await choose('actions', 'java tools'); assert.equal(document.activeElement, other);
  await choose('files', 'main'); assert.equal(document.activeElement, other, 'the editor that opens has the focus');
  runs = () => { throw new Error('The file is gone.'); };
  await choose('files', 'main'); assert.equal(document.activeElement, editor, 'nothing opened');
});

test('Search Everywhere discards late results and Escape or a click outside closes it', async () => {
  let workbench, releaseOld;
  const closed = [];
  const externalCommands = {
    'rocketbrain.searchEverywhere.collect': request => request.query === 'old'
      ? new Promise(resolve => { releaseOld = () => resolve({ revision: request.revision,
        items: [{ id: `${request.revision}:0`, type: 'file', label: 'Old.java', description: 'src/Old.java' }] }); })
      : { revision: request.revision, items: [{ id: `${request.revision}:0`, type: 'file',
        label: 'New.java', description: 'src/New.java' }] },
    'rocketbrain.searchEverywhere.closeSession': id => closed.push(id),
  };
  workbench = createWorkbench('intellij', false, 1, [], { externalCommands });
  const w = searchWindowParts(workbench);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'files' }); await w.wait();
  w.type('old'); await w.wait();
  assert.equal(typeof releaseOld, 'function');
  w.type('new'); await w.wait();
  releaseOld(); await w.wait();
  assert.deepEqual(w.rowTexts(), ['New.java src']);
  w.key('Escape'); await w.wait();
  assert.equal(w.box(), undefined);
  assert.equal(closed.length, 1);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog'); await w.wait();
  assert.ok(w.box());
  // A press outside the window closes it, as a popup of the originals.
  workbench.documentListeners.get('pointerdown')({ target: workbench.root });
  assert.equal(w.box(), undefined);
  assert.equal(closed.length, 2);
});

test('Search Everywhere says that files were left out when it found nothing', async () => {
  let answer = { items: [], partial: true };
  const externalCommands = { 'rocketbrain.searchEverywhere.collect': request => ({ revision: request.revision, ...answer }), 'rocketbrain.searchEverywhere.closeSession': () => {} };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands }), w = searchWindowParts(workbench);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'text' });
  const foot = () => w.find(element => element.className === 'rb-se-path').textContent, isNothing = () => !w.find(element => element.className === 'rb-se-nothing').hidden;
  w.type('wheel'); await w.wait(); await w.wait();
  assert.deepEqual([isNothing(), /Find in Files searches all/u.test(foot())], [true, true]);
  answer = { items: [] }; w.type('wheels'); await w.wait(); await w.wait();
  assert.deepEqual([isNothing(), foot()], [true, '']);
  w.key('Escape');
});

test('Search Everywhere says that nothing was found only when the search has ended', async () => {
  let answer; const externalCommands = { 'rocketbrain.searchEverywhere.collect': request => request.query ? new Promise(resolve => { answer = items => resolve({ revision: request.revision, items }); }) : { revision: request.revision, items: [] }, 'rocketbrain.searchEverywhere.closeSession': () => {} };
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands }), w = searchWindowParts(workbench);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog'); await w.wait(); w.tab('Database').click(); await w.wait();
  const says = () => { const line = w.find(element => element.className === 'rb-se-nothing'); return line.hidden ? '' : line.children[0].textContent; };
  // The empty field was searched when the window opened. The first letters of a word are not answered by that.
  assert.equal(says(), ''); w.type('crat'); assert.equal(says(), 'Searching…'); await w.wait(); assert.equal(says(), 'Searching…');
  answer([{ id: '1', type: 'database', label: 'crate', description: 'crate', preview: '', external: true, kind: 'table' }]); await w.wait(); assert.deepEqual([says(), w.rowTexts()], ['', ['crate']]);
  // The rows of the word before stay until the answer, as they did.
  w.type('crats'); assert.deepEqual([says(), w.rowTexts()], ['', ['crate']]); await w.wait(); answer([]); await w.wait(); assert.equal(says(), 'Nothing found.');
  w.type('cratsx'); assert.equal(says(), 'Searching…'); w.key('Escape');
});

test('a file of Search Everywhere has the sign of SQL by all its names, and by what the extension knows of it', async () => {
  const files = [['a.sql'], ['B.PKB'], ['c.vw'], ['notes.txt'], ['Shelf.java'], ['tables', 'sql'], ['d.pks', 'other']], externalCommands = {
    'rocketbrain.searchEverywhere.collect': request => ({ revision: request.revision, items: files.map(([label, kind], index) => ({ id: String(index), type: 'file', label, description: label, preview: '', external: false, kind })) }), 'rocketbrain.searchEverywhere.closeSession': () => undefined };
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands }), w = searchWindowParts(workbench); await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'files' }); await w.wait(); w.type('a'); await w.wait();
  assert.deepEqual(w.rows().map(row => /codicon-(\S+)/u.exec(row.children[0].className)[1]), ['database', 'database', 'database', 'file', 'symbol-class', 'database', 'file']); w.key('Escape');
});

test('Search Everywhere asks again while the Java server is not ready', async () => {
  let workbench, asked = 0;
  const externalCommands = {
    'rocketbrain.searchEverywhere.collect': request => {
      asked += request.query ? 1 : 0;
      return asked < 2 ? { revision: request.revision, waiting: Boolean(request.query), items: [] } : { revision: request.revision,
        items: [{ id: `${request.revision}:0`, type: 'symbol', label: 'Calc', description: 'Symbol · demo · Calc.java', preview: '', external: false, kind: 'class', container: 'demo' }] };
    },
    'rocketbrain.searchEverywhere.openResult': () => undefined,
    'rocketbrain.searchEverywhere.closeSession': () => undefined,
  };
  workbench = createWorkbench('intellij', false, 1, [], { externalCommands });
  const w = searchWindowParts(workbench);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'classes' }); await w.wait();
  w.type('Calc'); await w.wait();
  assert.deepEqual([asked, w.rows().length], [1, 0]); assert.equal(w.find(element => element.className === 'rb-se-nothing').children[0].textContent, 'Searching…');
  await new Promise(resolve => setTimeout(resolve, 2300));
  assert.equal(asked, 2);
  assert.match(w.rowTexts()[0], /^Calc/u);
  w.key('Escape');
});
