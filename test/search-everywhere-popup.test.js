'use strict';

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { registerNavigation } = require('../src/navigation');

function fixture() {
  const handlers = new Map(), opened = [], calls = [];
  const source = { scheme: 'file', path: '/work/src/Main.java', fsPath: '/work/src/Main.java',
    toString: () => 'file:///work/src/Main.java' };
  const state = new Map([['rocketbrain.recentFiles', [source.toString()]]]);
  let symbols = async () => [];
  class CancellationTokenSource {
    token = { isCancellationRequested: false };
    cancel() { this.token.isCancellationRequested = true; }
    dispose() {}
  }
  const vscode = {
    FileType: { File: 1 },
    SymbolKind: { Class: 4, Interface: 10, Enum: 9, Method: 5, Function: 11, Constructor: 8,
      Field: 7, Property: 6, Variable: 12, Constant: 14 },
    Range: class Range { constructor(line, character, endLine, endCharacter) {
      this.start = { line, character }; this.end = { line: endLine, character: endCharacter };
    } },
    CancellationTokenSource,
    Disposable: { from: (...entries) => ({ dispose() { entries.forEach(entry => entry.dispose()); } }) },
    Uri: {
      parse(value) { return value === source.toString() ? source : undefined; },
      from: value => ({ ...value, toString: () => `${value.scheme}:${value.path}` }),
      file: fsPath => ({ scheme: 'file', fsPath, path: fsPath, toString: () => `file://${fsPath}` }),
    },
    workspace: {
      isTrusted: false, workspaceFolders: [{ name: 'Work', uri: { scheme: 'file', fsPath: '/work' } }],
      getWorkspaceFolder: uri => uri?.path?.startsWith('/work/') ? { name: 'Work' } : undefined,
      asRelativePath: uri => uri.path.replace(/^\/work\//, ''),
      registerTextDocumentContentProvider: () => ({ dispose() {} }),
      findFiles: async (_include, _exclude, _max, token) => {
        calls.push(['findFiles']); return token?.isCancellationRequested ? [] : [source];
      },
      fs: {
        stat: async () => ({ type: 1, size: 35 }),
        readFile: async () => Buffer.from('class Main { // needle\n void go() {}\n}\n'),
      },
    },
    window: {
      activeTextEditor: undefined,
      onDidChangeActiveTextEditor: () => ({ dispose() {} }),
      async showTextDocument(uri, options) { opened.push([uri, options]); },
      async showErrorMessage(message) { calls.push(['error', message]); },
    },
    extensions: { all: [] },
    commands: {
      registerCommand(id, handler) { handlers.set(id, handler); return { dispose() { handlers.delete(id); } }; },
      getCommands: async () => [],
      executeCommand(id, ...args) {
        if (id === 'vscode.executeWorkspaceSymbolProvider') return symbols(...args);
        if (handlers.has(id)) return handlers.get(id)(...args);
        throw Error(`Unknown command ${id}`);
      },
    },
  };
  const context = { workspaceState: {
    get: (key, fallback) => state.get(key) ?? fallback,
    update: async (key, value) => { state.set(key, value); },
  } };
  return { vscode, context, handlers, opened, calls, source, setSymbols: fn => { symbols = fn; } };
}

test('popup bridge starts with recent files and opens only a current result', async () => {
  const f = fixture();
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true });
  const collect = f.handlers.get('rocketbrain.searchEverywhere.collect');
  const open = f.handlers.get('rocketbrain.searchEverywhere.openResult');
  const close = f.handlers.get('rocketbrain.searchEverywhere.closeSession');
  const recent = await collect({ sessionId: 'popup:1', revision: 0, query: '', tab: 'all', scope: 'project' });
  assert.equal(recent.recent, true);
  assert.equal(recent.items[0].label, 'Main.java');
  const files = await collect({ sessionId: 'popup:1', revision: 1, query: 'Main', tab: 'files', scope: 'project' });
  assert.equal(files.items[0].type, 'file');
  await assert.rejects(open({ sessionId: 'popup:1', id: recent.items[0].id }), /changed/);
  await open({ sessionId: 'popup:1', id: files.items[0].id });
  assert.equal(f.opened[0][0], f.source);
  close('popup:1');
  await assert.rejects(open({ sessionId: 'popup:1', id: files.items[0].id }), /changed/);
  navigation.dispose();
});

test('DataGrip All includes current live database objects and Database filters their kinds', async () => {
  const f = fixture();
  f.vscode.workspace.isTrusted = true;
  let mode = 'datagrip';
  const databaseCalls = [], opened = [];
  const databaseSearch = {
    async search(request) {
      databaseCalls.push(request);
      return { id: 'live:1', results: [
        { object: { name: 'actor_view', kind: 'view', schema: 'sakila' } },
        { object: { name: 'actor', kind: 'table', schema: 'sakila' } },
        { object: { name: 'actor_name', kind: 'index', schema: 'sakila', owner: { name: 'actor' } } }
      ] };
    },
    async open(report, index) { opened.push([report, index]); },
    async previewText(report, index) { return `create table ${report}:${index}`; }
  };
  const providers = new Map();
  f.vscode.workspace.registerTextDocumentContentProvider = (scheme, provider) => { providers.set(scheme, provider); return { dispose() {} }; };
  const navigation = registerNavigation(f.vscode, f.context, {
    desktop: true, databaseSearch, hasLiveDatabase: () => true, liveSourceName: () => 'MariaDB 11.4 QA', getMode: () => mode });
  try {
    const collect = f.handlers.get('rocketbrain.searchEverywhere.collect');
    const all = await collect({ sessionId: 'dg:objects', revision: 0, query: 'actor', tab: 'all', scope: 'project' });
    assert.deepEqual(all.items.filter(item => item.type === 'database').map(item => item.label),
      ['actor', 'actor_name', 'actor_view']);
    const tables = await collect({ sessionId: 'dg:objects', revision: 1, query: 'actor', tab: 'database',
      scope: 'project', databaseKinds: ['table'] });
    assert.deepEqual(tables.items.map(item => item.label), ['actor']);
    // Its data source stands in brackets after the schema, and an index after its table, as in the rows of SQLite files.
    assert.deepEqual([tables.items[0].container, tables.items[0].source], ['sakila', 'MariaDB 11.4 QA']);
    const parts = await collect({ sessionId: 'dg:parts', revision: 0, query: 'actor', tab: 'database', scope: 'project', databaseKinds: ['index'] });
    assert.deepEqual(parts.items.map(item => [item.label, item.container, item.source]), [['actor_name', 'sakila.actor', 'MariaDB 11.4 QA']]);
    await f.handlers.get('rocketbrain.searchEverywhere.openResult')({
      sessionId: 'dg:objects', id: tables.items[0].id });
    assert.deepEqual(opened, [['live:1', 1]], 'a filtered row keeps its original report index');
    // A live row shows the text of its object in Preview, a table marked whole.
    const place = tables.items[0].place;
    assert.deepEqual([place.uri.split('?')[0], place.mark, place.whole], ['rocketbrain-search-live:/actor.sql', true, true]);
    assert.equal(decodeURIComponent(place.uri.split('?')[1]), JSON.stringify({ report: 'live:1', index: 1 }));
    assert.equal(await providers.get('rocketbrain-search-live').provideTextDocumentContent({ query: JSON.stringify({ report: 'live:1', index: 1 }) }), 'create table live:1:1');
    assert.equal(await providers.get('rocketbrain-search-live').provideTextDocumentContent({ query: '{' }), '');
    const none = await collect({ sessionId: 'dg:objects', revision: 2, query: 'actor', tab: 'database',
      scope: 'project', databaseKinds: ['unsupported-kind'] });
    assert.deepEqual(none.items, []);
    assert.ok(databaseCalls.every(call => call.includeDdl === false && call.roots.length === 0));
    mode = 'intellij';
    const before = databaseCalls.length;
    const java = await collect({ sessionId: 'dg:objects', revision: 3, query: 'actor', tab: 'all', scope: 'project' });
    assert.equal(java.items.some(item => item.type === 'database'), false);
    assert.equal(databaseCalls.length, before);
  } finally { navigation.dispose(); }
});

test('non-desktop explicit dollar search keeps its live database route without a mode callback', async () => {
  const f = fixture();
  f.vscode.workspace.isTrusted = true;
  const calls = [], opened = [];
  const databaseSearch = {
    async search(request) {
      calls.push(request);
      return { id: 'live:legacy', results: [
        { object: { name: 'actor', kind: 'table', schema: 'sakila' } }
      ] };
    },
    async open(report, index) { opened.push([report, index]); }
  };
  const navigation = registerNavigation(f.vscode, f.context, {
    databaseSearch, hasLiveDatabase: () => true });
  try {
    const matches = await navigation.search('$actor');
    assert.deepEqual(matches.map(item => [item.type, item.label]), [['database', 'actor']]);
    await navigation.open(matches[0]);
    assert.deepEqual(opened, [['live:legacy', 0]]);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], { term: 'actor', roots: [], includeDdl: false });
    const all = await navigation.search('actor');
    assert.equal(all.some(item => item.type === 'database'), false,
      'only explicit dollar search uses DB when the caller has no mode callback');
  } finally { navigation.dispose(); }
});

test('DataGrip Database tab accepts /tables and /tables film in only the current schema', async () => {
  const f = fixture();
  f.vscode.workspace.isTrusted = true;
  const requests = [], opened = [];
  const databaseSearch = {
    async searchKind(request) {
      requests.push(request);
      return { id: 'kind:1', results: [
        { object: { name: 'film', kind: 'table', schema: 'sakila' } },
        { object: { name: 'film_archive', kind: 'table', schema: 'sakila' } }
      ] };
    },
    async search() { assert.fail('kind commands must not use a literal name search'); },
    currentScope: () => ({ dialect: 'mysql', database: 'sakila' }),
    async open(report, index) { opened.push([report, index]); }
  };
  const navigation = registerNavigation(f.vscode, f.context, {
    desktop: true, getMode: () => 'datagrip', hasLiveDatabase: () => true, databaseSearch });
  try {
    const collect = f.handlers.get('rocketbrain.searchEverywhere.collect');
    const allTables = await collect({ sessionId: 'dg:kind', revision: 0, query: '/tables',
      tab: 'database', scope: 'project', databaseKinds: ['table'] });
    assert.deepEqual(allTables.items.map(item => item.label), ['film', 'film_archive']);
    assert.equal(allTables.databaseScope, 'sakila');
    await f.handlers.get('rocketbrain.searchEverywhere.openResult')({
      sessionId: 'dg:kind', id: allTables.items[1].id });
    assert.deepEqual(opened, [['kind:1', 1]]);
    await collect({ sessionId: 'dg:kind', revision: 1, query: '/tables film',
      tab: 'database', scope: 'project', databaseKinds: ['table'] });
    assert.deepEqual(requests, [{ kind: 'table', requireAllSchemas: true },
      { kind: 'table', term: 'film', requireAllSchemas: true }]);
    const filtered = await collect({ sessionId: 'dg:kind', revision: 2, query: '/tables',
      tab: 'database', scope: 'project', databaseKinds: ['view'] });
    assert.deepEqual(filtered.items, []);
  } finally { navigation.dispose(); }
});

test('DataGrip selected schemas keep kind, name, opening and late-response boundaries', async () => {
  const f = fixture();
  f.vscode.workspace.isTrusted = true;
  const requests = [], opened = [];
  let releaseOld;
  const databaseSearch = {
    async listVisibleSchemas() { return { revision: 7, dialect: 'mariadb', current: 'inventory',
      schemas: ['inventory', 'reporting'], limited: false }; },
    searchKind(request) {
      requests.push(request);
      if (request.schemas.length === 1) return new Promise(resolve => { releaseOld = resolve; });
      return Promise.resolve({ id: 'new', results: [
        { object: { name: 'film', kind: 'table', schema: 'other' } },
        ...request.schemas.map(schema => ({ object: { name: 'film', kind: 'table', schema } }))] });
    },
    async search(request) {
      requests.push(request);
      return { id: 'name', results: [
        { object: { name: 'film', kind: 'table', schema: 'other' } },
        ...request.schemas.map(schema => ({ object: { name: 'film', kind: 'table', schema } }))] };
    },
    currentScope: () => ({ dialect: 'mariadb', database: 'inventory' }),
    async open(report, index) { opened.push([report, index]); }
  };
  const navigation = registerNavigation(f.vscode, f.context, {
    desktop: true, getMode: () => 'datagrip', hasLiveDatabase: () => true, databaseSearch });
  try {
    const catalog = await f.handlers.get('rocketbrain.searchEverywhere.databaseSchemas')();
    assert.deepEqual(catalog.schemas, ['inventory', 'reporting']);
    const collect = f.handlers.get('rocketbrain.searchEverywhere.collect');
    const base = { sessionId: 'dg:scopes', query: '/tables', tab: 'database', scope: 'project',
      databaseKinds: ['table'], databaseScopeRevision: catalog.revision };
    const old = collect({ ...base, revision: 0, databaseSchemas: ['inventory'] });
    await flush();
    const current = await collect({ ...base, revision: 1, databaseSchemas: ['inventory', 'reporting'] });
    assert.deepEqual(current.items.map(item => item.description),
      ['table · inventory', 'table · reporting']);
    assert.deepEqual(current.databaseSchemas, ['inventory', 'reporting']);
    releaseOld({ id: 'old', results: [{ object: { name: 'film', kind: 'table', schema: 'inventory' } }] });
    assert.equal((await old).stale, true);
    await f.handlers.get('rocketbrain.searchEverywhere.openResult')({
      sessionId: 'dg:scopes', id: current.items[1].id });
    assert.deepEqual(opened, [['new', 2]], 'the filtered row retains the exact report index');
    const named = await collect({ ...base, revision: 2, query: 'film',
      databaseSchemas: ['inventory', 'reporting'] });
    assert.equal(named.items.length, 2);
    assert.equal(requests[0].expectedScopeRevision, 7);
    assert.deepEqual(requests[1].schemas, ['inventory', 'reporting']);
    assert.equal(requests[1].requireAllSchemas, true);
    assert.deepEqual(requests[2].schemas, ['inventory', 'reporting']);
    assert.equal(requests[2].requireAllSchemas, true);
    await assert.rejects(collect({ ...base, revision: 3, databaseSchemas: ['inventory', 'inventory'] }),
      /one to eight/);
  } finally { navigation.dispose(); }
});

test('popup Text tab returns bounded line matches and type filters are applied before opening', async () => {
  const f = fixture();
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true });
  const collect = f.handlers.get('rocketbrain.searchEverywhere.collect');
  const text = await collect({ sessionId: 'popup:2', revision: 0, query: 'needle', tab: 'text', scope: 'project',
    fileTypes: ['java'] });
  assert.equal(text.items[0].type, 'text');
  assert.equal(text.items[0].description, 'src/Main.java:1');
  assert.match(text.items[0].preview, /needle/);
  await f.handlers.get('rocketbrain.searchEverywhere.openResult')({ sessionId: 'popup:2', id: text.items[0].id });
  assert.equal(f.opened[0][1].selection.start.line, 0);
  const filtered = await collect({ sessionId: 'popup:2', revision: 1, query: 'needle', tab: 'text', scope: 'project',
    fileTypes: ['sql'] });
  assert.deepEqual(filtered.items, []);
  navigation.dispose();
});

test('Text finds in the libraries when all places are searched, and opens such a place through the Java engine', async () => {
  const f = fixture(), navigation = registerNavigation(f.vscode, f.context, { desktop: true }), collect = f.handlers.get('rocketbrain.searchEverywhere.collect'), ran = [], execute = f.vscode.commands.executeCommand;
  const address = 'rocketbrain-library:/m2/crates-1-sources.jar!/org/crates/Crate.java'; f.vscode.Uri.parse = value => ({ scheme: value.split(':')[0], path: value.slice(value.indexOf(':') + 1), toString: () => value });
  f.vscode.commands.executeCommand = async (name, ...args) => {
    if (!name.startsWith('rocketbrain.project.')) return execute?.(name, ...args); ran.push([name.slice(20), ...args]);
    return name.endsWith('findInLibraries') ? { places: [{ uri: address, line: 4, column: 9, endLine: 4, endColumn: 15, text: '    int needle;' }], more: false } : undefined;
  };
  const request = { sessionId: 'popup:library', tab: 'text', query: 'needle' };
  assert.equal((await collect({ ...request, revision: 0, scope: 'project' })).items.length, 1); assert.deepEqual(ran, []);
  const all = await collect({ ...request, revision: 1, scope: 'all', textOptions: { matchCase: true, wholeWords: true, regex: false } }), own = all.items.find(item => item.external);
  assert.deepEqual([own.label, own.module, own.folder, own.line, own.preview], ['Crate.java', 'crates-1-sources.jar', 'org/crates', 4, 'int needle;']);
  const [[name, asked]] = ran; assert.equal(name, 'findInLibraries'); assert.deepEqual([asked.id, asked.text, asked.matchCase, asked.words, asked.regex], ['search-popup:library', 'needle', true, true, false]); assert.ok(asked.limit > 0);
  await f.handlers.get('rocketbrain.searchEverywhere.openResult')({ sessionId: request.sessionId, id: own.id });
  assert.deepEqual(ran.at(-1), ['openLibraryText', { uri: address, line: 4, column: 9, endLine: 4, endColumn: 15, beside: false }]); navigation.dispose();
});

test('Files tab resolves a typed absolute path outside the project without searching its directory', async () => {
  const f = fixture();
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true });
  const collect = f.handlers.get('rocketbrain.searchEverywhere.collect');
  try {
    const result = await collect({ sessionId: 'popup:absolute', revision: 0,
      query: '/outside/Info.java', tab: 'files', scope: 'project' });
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].label, 'Info.java');
    assert.equal(result.items[0].external, true);
    assert.equal(f.calls.filter(call => call[0] === 'findFiles').length, 0);
    await f.handlers.get('rocketbrain.searchEverywhere.openResult')({
      sessionId: 'popup:absolute', id: result.items[0].id });
    assert.equal(f.opened[0][0].fsPath, '/outside/Info.java');
    const windowsPath = await collect({ sessionId: 'popup:absolute', revision: 1,
      query: 'C:\\outside\\Other.java', tab: 'all', scope: 'project' });
    assert.equal(windowsPath.items[0].label, 'Other.java');
    assert.equal(windowsPath.items[0].external, true);
  } finally { navigation.dispose(); }
});

test('Text file-type filter keeps a later SQL hit after more than 120 Java hits', async () => {
  const f = fixture();
  f.vscode.workspace.findFiles = async () => [
    ...Array.from({ length: 120 }, (_, index) => f.vscode.Uri.file(`/work/src/Java${index}.java`)),
    f.vscode.Uri.file('/work/sql/Target.sql'), f.vscode.Uri.file('/work/sql/Target.pks')
  ];
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true });
  try {
    const result = await f.handlers.get('rocketbrain.searchEverywhere.collect')({
      sessionId: 'popup:filtered-text', revision: 0, query: 'needle', tab: 'text',
      scope: 'project', fileTypes: ['sql'] });
    assert.deepEqual(result.items.map(item => item.label).sort(), ['Target.pks', 'Target.sql']);
  } finally { navigation.dispose(); }
});

test('Files tab reaches a named file beyond the large project first 1500 entries', async () => {
  const f = fixture();
  let requestedMax = 0;
  f.vscode.workspace.findFiles = async (_include, _exclude, max) => {
    requestedMax = max;
    return [
      ...Array.from({ length: 5765 }, (_, index) => f.vscode.Uri.file(`/work/src/Other${index}.java`)),
      f.vscode.Uri.file('/work/src/TailOnly.java')
    ].slice(0, max);
  };
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true });
  try {
    const result = await f.handlers.get('rocketbrain.searchEverywhere.collect')({
      sessionId: 'popup:large-files', revision: 0, query: 'TailOnly',
      tab: 'files', scope: 'project' });
    assert.ok(requestedMax >= 5766);
    assert.deepEqual(result.items.map(item => item.label), ['TailOnly.java']);
  } finally { navigation.dispose(); }
});

test('Classes says it waits while the Java server is not ready', async () => {
  const f = fixture();
  f.setSymbols(() => []);
  let java = { state: 'running', indexingPending: true };
  f.handlers.set('rocketbrain.java.status', () => java);
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true });
  try {
    const collect = f.handlers.get('rocketbrain.searchEverywhere.collect');
    const first = await collect({ sessionId: 'popup:wait', revision: 1, query: 'Calc', tab: 'classes', scope: 'project' });
    java = { state: 'running', indexingPending: false };
    const later = await collect({ sessionId: 'popup:wait', revision: 2, query: 'Calc', tab: 'classes', scope: 'project' });
    const files = await collect({ sessionId: 'popup:wait', revision: 3, query: 'Calc', tab: 'files', scope: 'project' });
    assert.deepEqual([first.waiting, later.waiting, files.waiting], [true, undefined, undefined]);
  } finally { navigation.dispose(); }
});

test('project scope keeps a later workspace symbol after external symbol candidates', async () => {
  const f = fixture();
  const symbol = (name, uri) => ({ name, kind: f.vscode.SymbolKind.Method,
    location: { uri, range: { start: { line: 0, character: 0 } } } });
  f.setSymbols(() => [
    ...Array.from({ length: 120 }, (_, index) =>
      symbol(`needleExternal${index}`, f.vscode.Uri.file(`/library/External${index}.java`))),
    symbol('needleInternal', f.source)
  ]);
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true });
  try {
    const result = await f.handlers.get('rocketbrain.searchEverywhere.collect')({
      sessionId: 'popup:filtered-symbol', revision: 0, query: 'needle',
      tab: 'symbols', scope: 'project' });
    assert.deepEqual(result.items.map(item => item.label), ['needleInternal']);
  } finally { navigation.dispose(); }
});

test('Text tab passes case, whole-word and regex options through to bounded file matches', async () => {
  const f = fixture();
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true });
  const collect = f.handlers.get('rocketbrain.searchEverywhere.collect');
  const request = { sessionId: 'popup:text-options', tab: 'text', scope: 'project' };
  try {
    const insensitive = await collect({ ...request, revision: 0, query: 'NEEDLE' });
    assert.equal(insensitive.items.length, 1);
    const sensitive = await collect({ ...request, revision: 1, query: 'NEEDLE',
      textOptions: { matchCase: true } });
    assert.deepEqual(sensitive.items, []);
    const whole = await collect({ ...request, revision: 2, query: 'need',
      textOptions: { wholeWords: true } });
    assert.deepEqual(whole.items, []);
    const regex = await collect({ ...request, revision: 3, query: 'n\\w+dle',
      textOptions: { regex: true, matchCase: true } });
    assert.equal(regex.items.length, 1);
    await f.handlers.get('rocketbrain.searchEverywhere.openResult')({ sessionId: request.sessionId,
      id: regex.items[0].id });
    assert.equal(f.opened.at(-1)[1].selection.end.character - f.opened.at(-1)[1].selection.start.character, 6);
    const multiline = await collect({ ...request, revision: 4, query: 'needle\\n void',
      textOptions: { regex: true } });
    assert.equal(multiline.items.length, 1);
    await f.handlers.get('rocketbrain.searchEverywhere.openResult')({ sessionId: request.sessionId,
      id: multiline.items[0].id });
    assert.equal(f.opened.at(-1)[1].selection.end.line, 1);
    assert.equal(f.opened.at(-1)[1].selection.end.character, 5);
  } finally { navigation.dispose(); }
});

test('All tab retains its literal text fallback when Text-only options are enabled or the query is long', async () => {
  const f = fixture();
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true });
  const collect = f.handlers.get('rocketbrain.searchEverywhere.collect');
  try {
    const found = await collect({ sessionId: 'popup:all-options', revision: 0, query: 'NEEDLE',
      tab: 'all', scope: 'project', textOptions: { matchCase: true, regex: true } });
    assert.ok(found.items.some(item => item.type === 'text'));
    const long = await collect({ sessionId: 'popup:all-options', revision: 1,
      query: 'n'.repeat(129), tab: 'all', scope: 'project' });
    assert.deepEqual(long.items, []);
  } finally { navigation.dispose(); }
});

test('older symbol searches cannot overwrite a newer popup revision or reopen their results', async () => {
  const f = fixture();
  let releaseOld;
  f.setSymbols(term => term === 'old' ? new Promise(resolve => { releaseOld = resolve; }) : [
    { name: 'NewThing', kind: f.vscode.SymbolKind.Class, location: { uri: f.source, range: { start: { line: 1 } } } }
  ]);
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true });
  const collect = f.handlers.get('rocketbrain.searchEverywhere.collect');
  const old = collect({ sessionId: 'popup:3', revision: 0, query: 'old', tab: 'symbols', scope: 'project' });
  await flush();
  const current = await collect({ sessionId: 'popup:3', revision: 1, query: 'New', tab: 'symbols', scope: 'project' });
  assert.equal(current.items[0].label, 'NewThing');
  releaseOld([{ name: 'OldThing', kind: f.vscode.SymbolKind.Class, location: { uri: f.source, range: {} } }]);
  assert.equal((await old).stale, true);
  await f.handlers.get('rocketbrain.searchEverywhere.openResult')({ sessionId: 'popup:3', id: current.items[0].id });
  navigation.dispose();
});

test('a query that starts with / is left to the window, and a file row says its folder and project folder', async () => {
  const f = fixture();
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true });
  const collect = f.handlers.get('rocketbrain.searchEverywhere.collect');
  const open = f.handlers.get('rocketbrain.searchEverywhere.openResult');
  // The commands of the originals are listed by the window itself; Code OSS settings are not results.
  for (const [revision, query] of ['/editor.fontSize', '/plugins', '/'].entries())
    assert.deepEqual((await collect({ sessionId: 'popup:4', revision, query, tab: 'all', scope: 'project' })).items, []);
  const files = await collect({ sessionId: 'popup:4', revision: 3, query: 'Main', tab: 'files', scope: 'project' });
  assert.equal(files.items[0].folder, 'src');
  assert.equal(files.items[0].module, 'Work');
  // Preview shows a file from its top, unmarked.
  assert.deepEqual(files.items[0].place, { uri: f.source.toString(), line: 1, column: 1, endLine: 1, endColumn: 1, mark: false });
  // Open In Right Split opens the file beside the editor.
  await open({ sessionId: 'popup:4', id: files.items[0].id, side: true });
  assert.equal(f.opened.at(-1)[0], f.source);
  assert.equal(f.opened.at(-1)[1].viewColumn, -2);
  navigation.dispose();
});

test('All and Database open JDBC results through their source and leave them out of a selected MySQL scope', async () => {
  const f = fixture(), opened = [];
  f.vscode.workspace.isTrusted = true;
  const target = { jdbc: true, profileId: 'shop', connectionId: 'connection', objectIndex: 8 };
  const preview = 'rocketbrain-search-definition:/ledger.sql?%7B%7D';
  f.handlers.set('rocketbrain.db.searchSavedObjects', () => [{ name: 'ledger', kind: 'view', schema: 'PUBLIC', source: 'Shop', target, preview }]);
  f.handlers.set('rocketbrain.db.openJdbcSearchResult', value => opened.push(value));
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true, getMode: () => 'datagrip' });
  const collect = f.handlers.get('rocketbrain.searchEverywhere.collect'), open = f.handlers.get('rocketbrain.searchEverywhere.openResult');
  const base = { sessionId: 'jdbc:popup', tab: 'database', scope: 'project', query: 'led' };
  try {
    for (const [revision, tab] of ['all', 'database'].entries()) {
      const response = await collect({ ...base, tab, revision });
      const item = response.items.find(item => item.type === 'database');
      assert.deepEqual([item.label, item.kind, item.container, item.source, item.place.uri, item.place.whole], ['ledger', 'view', 'PUBLIC', 'Shop', preview, true]);
      await open({ sessionId: base.sessionId, id: item.id });
    }
    assert.deepEqual(opened, [target, target]);
    assert.deepEqual((await collect({ ...base, revision: 2, databaseSchemas: ['PUBLIC'], databaseScopeRevision: 1 })).items, []);
  } finally { navigation.dispose(); }
});

test('a full list of saved objects still admits an exact live match with its original report index', async () => {
  const f = fixture(), opened = [];
  f.vscode.workspace.isTrusted = true;
  f.handlers.set('rocketbrain.db.searchSavedObjects', () => Array.from({ length: 120 }, (_, n) =>
    ({ name: `old_ledger_${n}`, kind: 'table', schema: 'main', source: 'Local' })));
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true, getMode: () => 'datagrip', hasLiveDatabase: () => true,
    databaseSearch: {
      search: async () => ({ id: 'report', results: ['ledger_view', 'Ledger'].map(name => ({ object: { name, kind: 'table', schema: 'shop' } })) }),
      open: (report, index) => opened.push([report, index])
    } });
  try {
    const sessionId = 'jdbc:limits';
    const { items } = await f.handlers.get('rocketbrain.searchEverywhere.collect')({ sessionId, revision: 0, tab: 'database', scope: 'project', query: 'ledger' });
    assert.equal(items.length, 120);
    assert.deepEqual(items.slice(0, 2).map(item => item.label), ['Ledger', 'ledger_view']);
    await f.handlers.get('rocketbrain.searchEverywhere.openResult')({ sessionId, id: items[0].id });
    assert.deepEqual(opened, [['report', 1]]);
  } finally { navigation.dispose(); }
});

test('the Database tab finds the tables and views of saved SQLite files and opens their data', async () => {
  const f = fixture(), asked = [], opened = [];
  f.vscode.workspace.isTrusted = true;
  const target = { profileId: 'second', revision: 2, object: { name: 'crate', kind: 'table' } };
  const preview = 'rocketbrain-search-definition:/crate.sql?%7B%7D';
  f.handlers.set('rocketbrain.db.searchSavedObjects', request => { asked.push(request); if (request.kinds.includes('trigger')) return [
      // The profiles answer a data source only when the Filter lets it through (0.463.0 lost it on the way).
      ...request.kinds.includes('data-source') ? [{ name: 'second.sqlite', kind: 'data-source', schema: '', source: '', target: { profileId: 'second', dataSource: true }, preview }] : [],
      { name: 'crate_touch', kind: 'trigger', schema: 'main.crate', source: 'second.sqlite', target: { ...target, trigger: 'crate_touch' }, preview }];
    return request.kinds.includes('schema')
    ? [{ name: 'main', kind: 'schema', schema: 'second.sqlite', source: 'second.sqlite', target: { profileId: 'second', revision: 2, schema: 'main' }, preview },
      { name: 'label', kind: 'column', schema: 'main.crate', source: 'second.sqlite', target: { ...target, column: 'label' }, preview }]
    : [{ name: 'crate', kind: 'table', schema: 'main', source: 'second.sqlite', target, preview }]; });
  const consoles = [], sources = [];
  f.handlers.set('rocketbrain.db.files.openDefaultConsole', value => { consoles.push(value); });
  f.handlers.set('rocketbrain.sqlite.openSavedDefinition', value => { sources.push(value); });
  f.handlers.set('rocketbrain.sqlite.openSavedObject', value => { opened.push(value); });
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true, getMode: () => 'datagrip' });
  const collect = f.handlers.get('rocketbrain.searchEverywhere.collect'), open = f.handlers.get('rocketbrain.searchEverywhere.openResult');
  const found = await collect({ sessionId: 'popup:5', revision: 0, query: 'cr', tab: 'database', scope: 'project', databaseKinds: ['table', 'view'] });
  assert.deepEqual(asked, [{ term: 'cr', kinds: ['table', 'view'] }]);
  assert.deepEqual(found.items.map(item => [item.type, item.label, item.kind, item.container, item.source]), [['database', 'crate', 'table', 'main', 'second.sqlite']]);
  // Its Preview is the whole definition, marked.
  assert.deepEqual(found.items[0].place, { uri: preview, line: 1, column: 1, endLine: Number.MAX_SAFE_INTEGER, endColumn: Number.MAX_SAFE_INTEGER, mark: true, whole: true });
  // A row opens the data of its table, as DataGrip did.
  await open({ sessionId: 'popup:5', id: found.items[0].id });
  assert.deepEqual(opened, [target]);
  // A schema opens the console of its data source; a column opens its table; their definitions are not marked.
  const more = await collect({ sessionId: 'popup:5', revision: 1, query: 'ma', tab: 'database', scope: 'project', databaseKinds: ['schema', 'column'] });
  assert.deepEqual(more.items.map(item => [item.label, item.container, item.place.mark]), [['main', 'second.sqlite', false], ['label', 'main.crate', false]]);
  await open({ sessionId: 'popup:5', id: more.items[0].id });
  await open({ sessionId: 'popup:5', id: more.items[1].id });
  assert.deepEqual([consoles, opened.length, opened[1].object], [[{ profileId: 'second' }], 2, target.object]);
  // A data source stands by its name alone and opens its console; a trigger opens its source.
  const last = await collect({ sessionId: 'popup:5', revision: 2, query: 'se', tab: 'database', scope: 'project', databaseKinds: ['data-source', 'trigger'] });
  assert.deepEqual(asked.at(-1), { term: 'se', kinds: ['data-source', 'trigger'] });
  assert.deepEqual(last.items.map(item => [item.label, item.container ?? '', item.source ?? '']), [['second.sqlite', '', ''], ['crate_touch', 'main.crate', 'second.sqlite']]);
  await open({ sessionId: 'popup:5', id: last.items[0].id });
  await open({ sessionId: 'popup:5', id: last.items[1].id });
  assert.deepEqual([consoles.at(-1), sources], [{ profileId: 'second' }, [{ profileId: 'second', revision: 2, name: 'crate_touch', kind: 'trigger', table: 'crate' }]]);
  navigation.dispose();
});

test('Desktop Search Everywhere and direct class/action entry commands use one popup', async () => {
  const f = fixture(), tabs = [];
  f.handlers.set('rocketbrain.desktop.searchEverywhereDialog', options => tabs.push(options.tab));
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true });
  for (const command of ['rocketbrain.searchEverywhere', 'rocketbrain.goToClass', 'rocketbrain.findAction']) {
    await f.handlers.get(command)();
  }
  assert.deepEqual(tabs, ['all', 'classes', 'actions']);
  navigation.dispose();
});
