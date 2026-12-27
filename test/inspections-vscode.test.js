'use strict';

// The extension side of Settings › Editor › Inspections: which profile is in use, what is written where, and what the workbench, the
// Java engine and the SQL checks are told.

const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const test = require('node:test');
const { EventEmitter, IDEA, PREFIX, inspectionsHost: setup } = require('./helpers/inspections-host');

const tool = (id, on, more = '') => `<inspection_tool class="${id}" enabled="${on}" level="WARNING" enabled_by_default="${on}"${more} />`;
const projectFile = (name, ...tools) => `<component name="InspectionProjectProfileManager">\n  <profile version="1.0">\n    <option name="myName" value="${name}" />\n${tools.map(text => `    ${text}`).join('\n')}\n  </profile>\n</component>`;

test('without files the project has Project Default and the IDE Default, both as the original delivers them', async t => {
  const { run, table, engine, api } = await setup(t);
  const state = await run('state');
  assert.deepEqual(state.profiles.map(profile => [profile.key, Object.keys(profile.tools).length]), [['project:Project Default', 0], ['ide:Default', 0]]);
  assert.equal(state.current, 'project:Project Default');
  assert.equal(state.mode, 'java');
  assert.deepEqual(state.scopes.map(scope => scope.name), ['Project Files', 'Scratches and Consoles', 'Production', 'Tests', 'Markdown', 'Open Files', 'All Changed Files']);
  assert.equal(table().scoped, false);
  assert.deepEqual(table().rows.UNUSED_IMPORT, { on: true, shown: 'warning', look: table().rows.UNUSED_IMPORT.look, name: 'Unused import' });
  assert.equal((await engine())[`${PREFIX}unusedImport`], 'warning');
  assert.equal(api.reportsCode('java', '268435844'), true);
  assert.equal(api.reportsCode('java', '1'), false);
});

test('a window without a folder only has the profiles of the IDE, and so does one that is not trusted', async t => {
  const files = { [`${IDEA}Project_Default.xml`]: projectFile('Project Default', tool('UNUSED_IMPORT', false)) };
  for (const options of [{ folder: false }, { trusted: false, files }]) {
    const { run, api } = await setup(t, options), state = await run('state');
    assert.deepEqual(state.profiles.map(profile => profile.key), ['ide:Default']);
    assert.equal(state.hasProject, false);
    assert.equal(api.isOn('UNUSED_IMPORT'), true);
    await assert.rejects(run('save', { revision: state.revision, current: 'project:Mine', profiles: [...state.profiles, { key: 'new:1', name: 'Mine', project: true, tools: {} }] }), /trusted project/);
  }
});

test('the profile of the project is used, and a change of its file is noticed', async t => {
  const { api, disk, table, engine, watchers } = await setup(t, { files: { [`${IDEA}Project_Default.xml`]: projectFile('Project Default', tool('UNUSED_IMPORT', false)) } });
  assert.equal(api.isOn('UNUSED_IMPORT'), false);
  assert.equal(table().rows.UNUSED_IMPORT.on, false);
  const before = await api.engineSettingsUrl();
  assert.match(before, /^file:/, 'an address that the engine can open');
  assert.equal((await engine())[`${PREFIX}unusedImport`], 'ignore');
  let changes = 0; api.onDidChange(() => changes++);
  disk.set(`${IDEA}Project_Default.xml`, projectFile('Project Default', tool('UNUSED_IMPORT', true)));
  watchers[0].changed.fire(); watchers[0].changed.fire();
  await wait(300);
  assert.equal(changes, 1);
  assert.equal(api.isOn('UNUSED_IMPORT'), true);
  assert.notEqual(await api.engineSettingsUrl(), before, 'the engine reads the file again');
  watchers[0].changed.fire(); await wait(300);
  assert.equal(changes, 1, 'nothing changed');
});

test('the preferences file tells the engine the indentation of Java as well', async t => {
  const { at, engine } = await setup(t), style = async () => { const all = await engine(); return ['tabulation.char', 'tabulation.size', 'indentation.size'].map(name => all[`org.eclipse.jdt.core.formatter.${name}`]); };
  assert.deepEqual(await style(), ['space', '4', '4']); at.editor = { insertSpaces: true, tabSize: 8, indentSize: 2 }; assert.deepEqual(await style(), ['space', '2', '2']);
  const all = await engine(); assert.deepEqual(['before_opening', 'after_opening', 'before_closing'].map(place => all[`org.eclipse.jdt.core.formatter.insert_space_${place}_brace_in_array_initializer`]), Array(3).fill('do not insert'));
  at.editor = { insertSpaces: true, tabSize: 3, indentSize: 'tabSize' }; assert.deepEqual(await style(), ['space', '3', '3']); at.editor = { insertSpaces: false, tabSize: 8, indentSize: 'tabSize' }; assert.deepEqual(await style(), ['tab', '8', '8']);
});

test('the rest of the page Code Style > Java goes there too', async t => {
  const { api, at, engine } = await setup(t), of = async (...names) => { const all = await engine(); return names.map(name => all[`org.eclipse.jdt.core.formatter.${name}`]); }, before = await api.engineSettingsUrl();
  assert.deepEqual(await of('brace_position_for_method_declaration', 'insert_space_before_opening_paren_in_if', 'insert_new_line_before_else_in_if_statement'), ['end_of_line', 'insert', 'do not insert']);
  at.codeStyle = { METHOD_BRACE_STYLE: 2, SPACE_BEFORE_IF_PARENTHESES: false, ELSE_ON_NEW_LINE: true, NOTHING: 7 }; assert.deepEqual(await of('brace_position_for_method_declaration', 'insert_space_before_opening_paren_in_if', 'insert_new_line_before_else_in_if_statement'), ['next_line', 'do not insert', 'insert']);
  assert.notEqual(await api.engineSettingsUrl(), before);
});

test('saving writes only what differs, and the file of the project as the originals name it', async t => {
  const { run, disk, api } = await setup(t), state = await run('state');
  const [project, ide] = state.profiles;
  const row = state.rows.find(item => item.id === 'UNUSED_IMPORT');
  const tools = { UNUSED_IMPORT: { on: false, level: row.level, highlight: '', rest: false, scopes: [] }, RedundantCast: { on: true, level: 'WARNING', highlight: '', rest: true, scopes: [] } };
  const next = await run('save', { revision: state.revision, current: state.current, profiles: [{ ...project, tools }, ide] });
  assert.deepEqual([...disk.keys()].filter(file => !file.includes('/engine/')), [`${IDEA}Project_Default.xml`]);
  assert.equal(disk.get(`${IDEA}Project_Default.xml`), projectFile('Project Default', tool('UNUSED_IMPORT', false)));
  assert.equal(api.isOn('UNUSED_IMPORT'), false);
  assert.deepEqual(Object.keys(next.profiles[0].tools), ['UNUSED_IMPORT']);
  await assert.rejects(run('save', { revision: state.revision, current: state.current, profiles: state.profiles }), /changed outside/);
  // Back to the defaults: the line of the file stays, with the first state.
  const back = { ...next.profiles[0], tools: { UNUSED_IMPORT: { ...tools.UNUSED_IMPORT, on: true, rest: true } } };
  await run('save', { revision: next.revision, current: next.current, profiles: [back, next.profiles[1]] });
  assert.equal(disk.get(`${IDEA}Project_Default.xml`), projectFile('Project Default', tool('UNUSED_IMPORT', true)));
});

test('profiles are copied, renamed and deleted, and the choice is kept where the originals keep it', async t => {
  const { run, disk, stored } = await setup(t);
  let state = await run('state');
  const [project, ide] = state.profiles;
  const copy = { key: 'new:1', name: 'Mine', project: true, description: 'For us', order: ['Tests'], tools: { UNUSED_IMPORT: { on: true, level: 'ERROR', highlight: 'ERRORS_ATTRIBUTES', rest: false, scopes: [{ name: 'Tests', on: true, level: 'ERROR', highlight: '' }] } } };
  state = await run('save', { revision: state.revision, current: 'project:Mine', profiles: [project, copy, ide] });
  assert.equal(state.current, 'project:Mine');
  assert.match(disk.get(`${IDEA}Mine.xml`), /<scope name="Tests" level="ERROR" enabled="true" \/>/);
  assert.match(disk.get(`${IDEA}profiles_settings.xml`), /<option name="PROJECT_PROFILE" value="Mine" \/>/);
  const mine = state.profiles.find(profile => profile.name === 'Mine');
  assert.deepEqual(mine.order, ['Tests']);
  // Renamed and moved to the IDE.
  state = await run('save', { revision: state.revision, current: 'ide:Ours', profiles: [state.profiles[0], ...state.profiles.filter(profile => !profile.project), { ...mine, name: 'Ours', project: false, key: 'new:2' }] });
  assert.equal(state.current, 'ide:Ours');
  assert.equal(disk.has(`${IDEA}Mine.xml`), false);
  assert.match(disk.get('/ide/inspections/Ours.xml'), /^<profile version="1\.0">/);
  assert.match(disk.get(`${IDEA}profiles_settings.xml`), /USE_PROJECT_PROFILE" value="false"/);
  assert.equal(stored['rocketbrain.inspections.ideProfile'], 'Ours');
  await assert.rejects(run('save', { revision: state.revision, current: state.current, profiles: [...state.profiles, { ...mine, key: 'new:3', name: 'Ours', project: false }] }), /two inspection profiles named Ours/);
  await assert.rejects(run('save', { revision: state.revision, current: 'ide:None', profiles: state.profiles }), /does not exist/);
  // Two names that make one file name, and one that differs in its case from a file that is there.
  state = await run('save', { revision: state.revision, current: state.current, profiles: [...state.profiles, { ...mine, key: 'new:4', name: 'a b', project: false }, { ...mine, key: 'new:5', name: 'a_b', project: false }, { ...mine, key: 'new:6', name: 'OURS', project: false }] });
  assert.ok(disk.has('/ide/inspections/OURS_1.xml') && disk.has('/ide/inspections/Ours.xml'));
  assert.deepEqual([...disk.keys()].filter(file => file.startsWith('/ide/inspections/a')), ['/ide/inspections/a_b.xml', '/ide/inspections/a_b_1.xml']);
});

test('an option is written into the line of its inspection', async t => {
  const { run, disk } = await setup(t), state = await run('state');
  const deprecated = { on: true, level: 'WARNING', highlight: '', rest: true, scopes: [], options: { IGNORE_INSIDE_DEPRECATED: false, IGNORE_ABSTRACT_DEPRECATED_OVERRIDES: true, NOT_ONE: true } };
  const next = await run('save', { revision: state.revision, current: state.current, profiles: [{ ...state.profiles[0], tools: { Deprecation: deprecated } }, state.profiles[1]] });
  assert.match(disk.get(`${IDEA}Project_Default.xml`), /<inspection_tool class="Deprecation"[^\n]*>\n      <option name="IGNORE_INSIDE_DEPRECATED" value="false" \/>\n    <\/inspection_tool>/);
  assert.deepEqual(next.profiles[0].tools.Deprecation.options, { IGNORE_INSIDE_DEPRECATED: false }, 'what is not usual');
  // The page is told what the panel shows and which of it can be changed.
  assert.ok(['IGNORE_INSIDE_DEPRECATED', 'IGNORE_ABSTRACT_DEPRECATED_OVERRIDES'].every(name => state.options.Deprecation.usable.includes(name))); assert.equal(state.options.Deprecation.controls.length, 5); assert.equal(state.options.UNUSED_IMPORT, undefined);
  const back = await run('save', { revision: next.revision, current: next.current, profiles: [{ ...next.profiles[0], tools: { Deprecation: { ...deprecated, options: {} } } }, next.profiles[1]] });
  assert.deepEqual(back.profiles[0].tools.Deprecation.options, {});
});

test('a copy, an export and an import keep every option, also those the page does not know', async t => {
  const own = `<inspection_tool class="Deprecation" enabled="true" level="WARNING" enabled_by_default="true" odd="1">
      <option name="IGNORE_INSIDE_DEPRECATED" value="false" />
      <option name="somethingNew" value="a" />
    </inspection_tool>`;
  const { run, disk } = await setup(t, { files: { [`${IDEA}Project_Default.xml`]: projectFile('Project Default', own), '/in/Other one.xml': projectFile('Other one', own) } }); let state = await run('state');
  assert.deepEqual(state.profiles[0].tools.Deprecation.options, { IGNORE_INSIDE_DEPRECATED: false });
  // As the page copies a profile: without what it does not know, but with the key of the first one.
  const copy = { ...structuredClone(state.profiles[0]), key: 'new:1', from: state.profiles[0].key, name: 'Copy' }; copy.tools.Deprecation.options = { IGNORE_IMPORT_STATEMENTS: false };
  const imported = await run('importProfile'); assert.match(imported.key, /^import:/u); assert.deepEqual(imported.tools.Deprecation.options, { IGNORE_INSIDE_DEPRECATED: false });
  await run('exportProfile', copy); assert.match(disk.get('/out/profile.xml'), /odd="1">\n\s*<option name="IGNORE_INSIDE_DEPRECATED" value="true" \/>\n\s*<option name="somethingNew" value="a" \/>\n\s*<option name="IGNORE_IMPORT_STATEMENTS" value="false" \/>/u);
  state = await run('save', { revision: state.revision, current: state.current, profiles: [...state.profiles, copy, { ...imported, key: 'new:2', from: imported.key, name: 'Mine', project: false }] });
  assert.match(disk.get(`${IDEA}Copy.xml`), /name="somethingNew" value="a"/u); assert.match(disk.get('/ide/inspections/Mine.xml'), /odd="1">\n\s*<option name="IGNORE_INSIDE_DEPRECATED" value="false" \/>\n\s*<option name="somethingNew" value="a" \/>/u);
  assert.deepEqual(state.profiles.find(profile => profile.name === 'Copy').tools.Deprecation.options, { IGNORE_IMPORT_STATEMENTS: false });
});

test('scopes go to the workbench in the order of the profile, and the workbench asks which scope a file is in', async t => {
  const scoped = `<inspection_tool class="UNUSED_IMPORT" enabled="true" level="WARNING" enabled_by_default="false">
      <scope name="Production" level="INFORMATION" enabled="true" />
      <scope name="Tests" level="ERROR" enabled="true" />
      <scope name="Mine" level="WEAK WARNING" enabled="false" />
    </inspection_tool>`;
  const order = '<option name="scopesOrder">\n      <list>\n        <option value="Tests" />\n      </list>\n    </option>';
  const { api, run, table } = await setup(t, { files: { [`${IDEA}Project_Default.xml`]: projectFile('Project Default', order, scoped) } });
  assert.equal(table().scoped, true);
  const row = table().rows.UNUSED_IMPORT;
  assert.equal(row.on, false);
  assert.deepEqual(row.scopes.map(scope => [scope.name, scope.on, scope.shown]), [['Tests', true, 'error'], ['Production', true, 'none'], ['Mine', false, 'info']], 'the user\'s own scopes come after those of every project');
  assert.deepEqual(await run('scopes', ['file:///a']), {}, 'no scopes are known yet');
  const changes = new EventEmitter(), asked = [];
  api.useScopes({ named: () => [{ id: 'scope-1', name: 'Mine', pattern: 'file:src//*' }], onDidChange: changes.event, members: async (ids, uris) => { asked.push(ids); return uris.map((_, index) => index ? [] : ['tests', 'scope-1']); } });
  assert.deepEqual(await run('scopes', ['file:///a', 'file:///b']), { 'file:///a': ['Tests', 'Mine'], 'file:///b': [] });
  assert.deepEqual(asked[0], ['production', 'tests', 'scope-1']);
  assert.ok((await run('state')).scopes.some(scope => scope.name === 'Mine' && scope.pattern === 'file:src//*'));
  let told = 0; api.onDidChange(() => told++); changes.fire();
  assert.equal(told, 1, 'a changed scope moves problems');
});

test('Database mode has the inspections of DataGrip', async t => {
  const { api, at, run, table } = await setup(t);
  const java = Object.keys(table().rows).length;
  at.mode = 'datagrip'; api.refreshMode();
  assert.notEqual(Object.keys(table().rows).length, java);
  const state = await run('state');
  assert.equal(state.mode, 'database');
  assert.ok(state.rows.some(row => row.id === 'SqlNoDataSourceInspection'));
  assert.equal(api.isOn('UNUSED_IMPORT'), false, 'no Java inspections here');
});

test('empty blocks of an open Java file are marked while their inspection is on', async t => {
  const { opened, edited, shown, run, vscode } = await setup(t);
  let text = 'class A { void b() { try { } catch (Exception e) { } } }';
  const document = { languageId: 'java', uri: { scheme: 'file', toString: () => 'file:///A.java' }, getText: () => text, positionAt: offset => ({ line: 0, character: offset }) };
  vscode.workspace.textDocuments.push(document);
  opened.fire(document); await wait(300);
  assert.deepEqual(shown.get('file:///A.java').map(item => [item.source, item.code, item.message, item.range.start.character]), [['Rocketbrain', 'emptyCatch', "Empty 'catch' block", text.indexOf('catch')]]);
  text = 'class A { }'; edited.fire({ document }); await wait(300);
  assert.deepEqual(shown.get('file:///A.java'), []);
  text = 'class A { void b() { try { } catch (Exception e) { } } }';
  const state = await run('state'), off = { on: false, level: 'WARNING', highlight: '', rest: false, scopes: [] };
  await run('save', { revision: state.revision, current: state.current, profiles: [{ ...state.profiles[0], tools: { CatchMayIgnoreException: off, EmptyFinallyBlock: off, EmptyStatementBody: off } }, state.profiles[1]] });
  await wait(300);
  assert.equal(shown.has('file:///A.java'), false);
});

test('a profile is exported to a file and imported from one', async t => {
  const { run, disk, dialogs } = await setup(t, { files: { '/in/Other one.xml': `<profile version="1.0">${tool('UNUSED_IMPORT', false)}</profile>` } });
  const [profile] = (await run('state')).profiles;
  assert.equal(await run('exportProfile', profile), true);
  assert.equal(dialogs[0].defaultUri.path, '/project/Project_Default.xml');
  assert.equal(disk.get('/out/profile.xml'), '<profile version="1.0">\n  <option name="myName" value="Project Default" />\n</profile>');
  const imported = await run('importProfile');
  assert.equal(imported.name, 'Other one');
  assert.equal(imported.tools.UNUSED_IMPORT.on, false);
});

test('a broken profile file is reported and left alone', async t => {
  const { reports, run, disk } = await setup(t, { files: { [`${IDEA}Project_Default.xml`]: '<component><profile>' } });
  assert.match(reports[0], /Project_Default\.xml.*not well formed/);
  const state = await run('state');
  assert.deepEqual(state.profiles.map(profile => profile.name), ['Project Default', 'Default']);
  assert.equal(disk.get(`${IDEA}Project_Default.xml`), '<component><profile>');
  // Saving a changed Project Default must not overwrite the file that could not be read.
  const tools = { UNUSED_IMPORT: { on: false, level: 'WARNING', highlight: '', rest: false, scopes: [] } };
  await run('save', { revision: state.revision, current: state.current, profiles: [{ ...state.profiles[0], tools }, state.profiles[1]] });
  assert.equal(disk.get(`${IDEA}Project_Default.xml`), '<component><profile>');
  assert.match(disk.get(`${IDEA}Project_Default_1.xml`), /class="UNUSED_IMPORT" enabled="false"/);
});

test('the mode, the scopes and the first questions may come before the profiles have been read', async t => {
  // The extension sets the mode while it starts, long before the files of the profiles are there.
  let scopes = 0;
  const { table } = await setup(t, { files: { [`${IDEA}Project_Default.xml`]: projectFile('Project Default', tool('UNUSED_IMPORT', false)) },
    early(api, told) {
      api.refreshMode();
      api.useScopes({ names: async () => [], onDidChange: () => { scopes++; return { dispose() {} }; } });
      assert.equal(api.reportsCode('java', '268435844'), true, 'as the original delivers it');
      assert.deepEqual(told.filter(([id]) => id === 'rocketbrain.desktop.inspections.use'), [], 'the workbench waits for the profiles');
    } });
  assert.equal(scopes, 1);
  assert.equal(table().rows.UNUSED_IMPORT.on, false);
});
