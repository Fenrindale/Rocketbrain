'use strict';

// Settings › Editor › Inspections: the profile files, the checks behind the rows and the options of the Java engine.
// Profile files as IntelliJ IDEA and DataGrip write them: docs/desktop-02970-inspections.md.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const profiles = require('../src/inspections/profile');
const { CHECKS, SILENT_OPTIONS, problemTable } = require('../src/inspections/checks');
const { emptyBlocks } = require('../src/inspections/java-empty-blocks');
const { engineOptions } = require('../src/inspections/inspections-vscode');
const { PANELS, READ_HERE, changedOptions, chosenOptions, optionValues, optionsOf, usableOptions, withOptions } = require('../src/inspections/options');

const java = new Map(profiles.inspections('java').map(row => [row.id, row])), database = new Map(profiles.inspections('database').map(row => [row.id, row]));
const active = (changes = {}) => ({ order: [], tools: Object.fromEntries([...java.values()].filter(row => CHECKS[row.id]).map(row => [row.id,
  { ...profiles.toolState(undefined, row), ...changes[row.id] }])) });
const PREFIX = 'org.eclipse.jdt.core.compiler.problem.';

test('the catalog has the recorded inspections of both modes with their first state', () => {
  assert.ok(java.size > 1900, String(java.size));
  assert.ok(database.size > 100, String(database.size));
  assert.equal([...java.values()].length, profiles.inspections('java').length, 'every identifier once');
  assert.deepEqual({ ...java.get('unused') }, { group: 'Java > Declaration redundancy', name: 'Unused declaration', id: 'unused', on: true, level: 'WARNING', highlight: 'NOT_USED_ELEMENT_ATTRIBUTES', cleanup: false, language: 'JAVA' });
  assert.equal(java.get('UNUSED_IMPORT').on, true);
  for (const row of [...java.values(), ...database.values()]) assert.ok(row.name && row.group && row.level, JSON.stringify(row));
});

test('every check belongs to a recorded inspection and no problem number has two', () => {
  for (const id of Object.keys(CHECKS)) assert.ok(java.has(id) || database.has(id), id);
  for (const id of Object.keys(PANELS)) assert.ok(java.has(id) || database.has(id), id);
  const table = problemTable();
  for (const [code, id] of Object.entries(table)) { assert.match(code, /^[\w-]+:\S*$/); assert.ok(CHECKS[id], `${code} ${id}`); }
  assert.equal(table['java:268435844'], 'UNUSED_IMPORT');
});

test('a profile is read and written back with what Rocketbrain does not know left as it stands', () => {
  const source = `<component name="InspectionProjectProfileManager">
  <profile version="1.0">
    <option name="myName" value="Team &amp; friends" />
    <option name="scopesOrder">
      <list>
        <option value="Tests" />
        <option value="Production" />
      </list>
    </option>
    <inspection_tool class="SomethingNew" enabled="true" level="TEAM" enabled_by_default="true">
      <option name="words">
        <value>
          <list size="1">
            <item index="0" class="java.lang.String" itemvalue="a&lt;b" />
          </list>
        </value>
      </option>
    </inspection_tool>
    <inspection_tool class="unused" enabled="true" level="WARNING" enabled_by_default="false">
      <scope name="Tests" level="ERROR" enabled="true" editorAttributes="ERRORS_ATTRIBUTES">
        <option name="LOCAL_VARIABLE" value="true" />
      </scope>
      <scope name="Production" level="WEAK WARNING" enabled="false" />
      <option name="FIELD" value="true" />
    </inspection_tool>
  </profile>
</component>`;
  const profile = profiles.readProfile(source);
  assert.equal(profile.name, 'Team & friends');
  assert.deepEqual(profile.order, ['Tests', 'Production']);
  assert.equal(profile.tools.SomethingNew.level, 'TEAM');
  assert.equal(profile.tools.unused.rest, false);
  assert.deepEqual(profile.tools.unused.scopes.map(({ name, on, level, highlight }) => [name, on, level, highlight]),
    [['Tests', true, 'ERROR', 'ERRORS_ATTRIBUTES'], ['Production', false, 'WEAK WARNING', '']]);
  assert.equal(profiles.writeProfile(profile), source);
  assert.equal(profiles.writeProfile(profiles.readProfile(source.replaceAll('\n', '\r\n'))), source, 'line ends of the file do not matter');
});

test('the file of the IDE has no component around it, and an exported file can be read back', () => {
  const profile = { ...profiles.newProfile('Mine'), description: 'First\nsecond "line"', tools: { RedundantCast: { on: false, level: 'WARNING', highlight: '', rest: false, scopes: [], kept: [] } } };
  const text = profiles.writeProfile(profile, { project: false });
  assert.match(text, /^<profile version="1\.0">\n  <option name="myName" value="Mine" \/>/);
  assert.match(text, /value="First&#10;second &quot;line&quot;"/);
  assert.deepEqual(profiles.readProfile(text), profile);
  assert.equal(profiles.readProfile('<inspections profile_name="Old one" version="1.0"><inspection_tool class="A" level="ERROR" enabled="true" /></inspections>').name, 'Old one');
});

test('broken, huge and unsafe profile files are refused', () => {
  for (const source of ['<profile>', '<profile></other>', '<profile a=b></profile>', '<other/>', '<!DOCTYPE x><profile></profile>', 5, 'x'.repeat(5 * 1024 * 1024), '<a>'.repeat(70) + '</a>'.repeat(70)]) {
    assert.throws(() => profiles.readProfile(source), undefined, String(source).slice(0, 40));
  }
});

test('the settings file names the profile of the project or leaves it to the IDE', () => {
  const ide = `<component name="InspectionProjectProfileManager">
  <settings>
    <option name="USE_PROJECT_PROFILE" value="false" />
    <version value="1.0" />
  </settings>
</component>`;
  assert.deepEqual(profiles.readProfilesSettings(ide), { name: 'Project Default', project: false, kept: [] });
  assert.equal(profiles.writeProfilesSettings({ name: 'Project Default', project: false }), ide);
  const named = profiles.writeProfilesSettings({ name: 'Team', project: true, kept: ['<info color="e0ffff">Seen</info>'] });
  assert.deepEqual(profiles.readProfilesSettings(named), { name: 'Team', project: true, kept: ['<info color="e0ffff">Seen</info>'] });
});

test('what the page sends is checked, and the file keeps what the page does not show', () => {
  const before = profiles.readProfile('<profile is_locked="true"><inspection_tool class="unused" enabled="true" level="WARNING"><option name="FIELD" value="true" /></inspection_tool></profile>');
  const checked = profiles.checkedProfile({ name: ' Mine ', order: ['Tests'], tools: { unused: { on: false, level: 'ERROR', scopes: [] } } }, before);
  assert.equal(checked.name, 'Mine');
  assert.deepEqual(checked.tools.unused, { on: false, level: 'ERROR', highlight: '', rest: false, kept: ['<option name="FIELD" value="true" />'], scopes: [] });
  assert.deepEqual(checked.attributes, { is_locked: 'true' });
  for (const value of [undefined, { name: '' }, { name: 'a\nb' }, { name: 'a', tools: { '<b>': { on: true, level: 'ERROR' } } }, { name: 'a', tools: { b: { on: true } } },
    { name: 'a', tools: { b: { on: true, level: 'ERROR', scopes: [{ on: true, level: 'ERROR' }] } } }, { name: 'a', order: [''] }]) assert.throws(() => profiles.checkedProfile(value), undefined, JSON.stringify(value));
  assert.equal(profiles.profileFileName('Team / main: 2'), 'Team_main_2.xml');
  assert.equal(profiles.profileFileName('우리 팀'), '우리_팀.xml');
  assert.match(profiles.profileFileName('../..'), /^[^.\/\\][^\/\\]*\.xml$/);
});

test('the Java engine gets a warning for what an inspection in use needs, and nothing else', () => {
  const first = engineOptions(active());
  for (const option of SILENT_OPTIONS) assert.equal(first[PREFIX + option], 'ignore', option);
  for (const [id, check] of Object.entries(CHECKS)) for (const option of Object.keys(check.java || {})) {
    if (java.get(id)?.on && java.get(id).level !== 'INFORMATION') assert.equal(first[PREFIX + option], 'warning', `${id} ${option}`);
  }
  assert.equal(first[`${PREFIX}unusedImport`], 'warning');
  assert.equal(engineOptions(active({ UNUSED_IMPORT: { on: false } }))[`${PREFIX}unusedImport`], 'ignore');
  const scope = { name: 'Tests', on: true, level: 'ERROR', highlight: '' };
  assert.equal(engineOptions(active({ UNUSED_IMPORT: { rest: false, scopes: [scope] } }))[`${PREFIX}unusedImport`], 'warning', 'one scope is enough');
  assert.equal(engineOptions(active({ UNUSED_IMPORT: { rest: false, scopes: [{ ...scope, on: false }] } }))[`${PREFIX}unusedImport`], 'ignore');
  assert.equal(engineOptions(active({ UNUSED_IMPORT: { level: 'INFORMATION' } }))[`${PREFIX}unusedImport`], 'ignore', 'nothing is shown for the fix only');
});

test('the options of an inspection come from the profile, else from the recorded first value', () => {
  const usual = optionValues('Deprecation'); assert.deepEqual([usual.IGNORE_INSIDE_DEPRECATED, usual.IGNORE_ABSTRACT_DEPRECATED_OVERRIDES], [true, true]);
  const kept = ['<option name="IGNORE_INSIDE_DEPRECATED" value="true" />', '<option name="SOMETHING" value="3" />'];
  assert.equal(optionValues('Deprecation', { kept }).IGNORE_INSIDE_DEPRECATED, true);
  assert.equal(optionValues('Deprecation', { kept: [kept[0].replace('true', 'false')] }).IGNORE_INSIDE_DEPRECATED, false);
});

// A profile with one inspection that has these options, written and read again.
const saved = (id, tool) => profiles.readProfile(profiles.writeProfile({ name: 'P', tools: { [id]: { on: true, level: 'WARNING', highlight: '', rest: true, scopes: [], ...tool } } })).tools[id];
const keep = (id, values, tool = { kept: [] }) => saved(id, withOptions(id, tool, values));

test('every option of the panels has a kind, a label and a usual value, and another value survives the file', () => {
  const kinds = new Set([undefined, 'number', 'text', 'wide', 'choice', 'list', 'table', 'group', 'tabs', 'tab', 'boxes', 'row', 'link', 'line']); let count = 0;
  const look = (id, item) => {
    assert.ok(kinds.has(item.kind), `${id}: ${item.kind}`); assert.doesNotMatch(item.label ?? '', /[\0-\x08\x0b-\x1f]|<\/?\w+>/u, id);
    if (item.kind === 'choice') assert.ok(item.choices.some(([key]) => key === item.usual), `${id}.${item.name}`);
    if (item.kind === 'number') assert.ok(item.min <= item.usual && item.usual <= item.max, `${id}.${item.name}`);
    item.children?.forEach(child => look(id, child));
  };
  const other = ({ kind, usual, min, choices }) => !kind ? !usual : kind === 'number' ? usual === min ? min + 1 : min : kind === 'choice' ? choices.find(([key]) => key !== usual)[0] : kind === 'list' ? ['one<two', 'a.b.C', '"&'] : `x ${usual} "<&'`;
  for (const [id, controls] of Object.entries(PANELS)) {
    controls.forEach(item => look(id, item)); const values = Object.fromEntries([...optionsOf(id)].map(([name, option]) => [name, other(option)])), tool = keep(id, values);
    assert.deepEqual(optionValues(id, tool), values, id); assert.deepEqual(changedOptions(id, tool), values, id); assert.deepEqual(withOptions(id, tool, values).kept, tool.kept, id); count += optionsOf(id).size;
    assert.deepEqual(changedOptions(id, withOptions(id, tool, {})), {}, `${id} has its usual values again`);
  }
  assert.ok(Object.keys(PANELS).length > 490 && count > 1000, `${count} options`);
});

test('a value out of place is not written, and what a file says stays until it is changed', () => {
  const before = { kept: ['<option name="foo" value="3" />', '<option name="IGNORE_INSIDE_DEPRECATED" value="false" />'] };
  assert.deepEqual(withOptions('Deprecation', before, { IGNORE_INSIDE_DEPRECATED: false, NOT_ONE: true, IGNORE_ABSTRACT_DEPRECATED_OVERRIDES: 'yes' }).kept, before.kept);
  assert.deepEqual(withOptions('Deprecation', before, {}).kept, [before.kept[0], '<option name="IGNORE_INSIDE_DEPRECATED" value="true" />']);
  const [name, option] = [...optionsOf('CyclomaticComplexity')].find(([, item]) => item.kind === 'number');
  assert.deepEqual(withOptions('CyclomaticComplexity', { kept: [] }, { [name]: option.max + 1 }).kept, []); assert.deepEqual(withOptions('CyclomaticComplexity', { kept: [] }, { [name]: 2.5 }).kept, []);
  assert.deepEqual(withOptions('CyclomaticComplexity', { kept: [] }, { [name]: 7 }).kept, [`<option name="${name}" value="7" />`]);
});

test('lists, tables and options inside of others have the places of the originals in the file', () => {
  const values = [...optionsOf('HtmlUnknownTag')].find(([, item]) => item.kind === 'list')[0], list = names => ['<option name="myValues">', '  <value>', `    <list size="${names.length}">`, ...names.map((text, index) => `      <item index="${index}" class="java.lang.String" itemvalue="${text}" />`), '    </list>', '  </value>', '</option>'].join('\n');
  assert.equal(values, 'myValues'); assert.deepEqual(withOptions('HtmlUnknownTag', { kept: [] }, { myValues: ['a-b', 'c'] }).kept, [list(['a-b', 'c'])]);
  for (const [old, next] of [['<option name="myValues"><set><option value="q" /></set></option>', /^<option name="myValues">\n {2}<set>\n {4}<option value="w" \/>\n {2}<\/set>\n<\/option>$/u], ['<option name="myValues"><list><option value="q" /></list></option>', /<list>\n {4}<option value="w" \/>/u], [list(['q']), /<list size="1">/u]]) {
    assert.deepEqual(optionValues('HtmlUnknownTag', { kept: [old] }).myValues, ['q']); assert.match(withOptions('HtmlUnknownTag', { kept: [old] }, { myValues: ['w'] }).kept[0], next);
  }
  const table = keep('IgnoreResultOfCall', { 'myMethodMatcher.myClassNames': ['a.B', 'c.D'], 'myMethodMatcher.myMethodNamePatterns': ['one', 'two.*'] }); assert.deepEqual(table.kept, ['<option name="callCheckString" value="a.B,one,c.D,two.*" />']);
  assert.deepEqual(keep('MissingJavadoc', { 'METHOD_SETTINGS.REQUIRED_TAGS.@return': !optionValues('MissingJavadoc')['METHOD_SETTINGS.REQUIRED_TAGS.@return'], 'METHOD_SETTINGS.MINIMAL_VISIBILITY': 'private' }).kept.map(source => source.split('\n').slice(0, 5).map(line => line.trim())),
    [['<option name="METHOD_SETTINGS">', '<Options>', '<option name="ENABLED" value="true" />', '<option name="MINIMAL_VISIBILITY" value="private" />', '<option name="REQUIRED_TAGS" value="@param@throws or @exception" />']]);
  const names = keep('FieldNamingConvention', { ConstantNamingConvention: true, 'ConstantNamingConvention.m_minLength': 2 }); assert.match(names.kept[0], /^<extension name="ConstantNamingConvention" enabled="true">/u); assert.match(names.kept[0], /<option name="m_minLength" value="2" \/>/u); assert.equal(names.kept.length, 1);
  const unused = keep('unused', { 'members.myFieldVisibility': 'private', 'members.FIELD': false, 'members.myCheckParameterExcludingHierarchy': true }); assert.deepEqual(unused.more, { field: 'private', checkParameterExcludingHierarchy: 'true' }); assert.deepEqual(unused.kept, ['<option name="FIELD" value="false" />']);
});

test('the options that can be changed are those a check reads', () => {
  const folder = path.join(__dirname, '..', 'runtime', 'java-inspections'), known = name => optionsOf(name.slice(0, name.indexOf('.'))).has(name.slice(name.indexOf('.') + 1).replace('!', ''));
  for (const file of fs.readdirSync(folder).filter(name => name.endsWith('.java'))) for (const [, ticks, words = ticks] of fs.readFileSync(path.join(folder, file), 'utf8').matchAll(/\br\.(?:on\(((?:"[^"]*"(?:, )?)+)|(?:number|value)\(("[^"]*"))/gu))
    for (const [, name] of words.matchAll(/"([^"]*\.[^"]*)"/gu)) assert.ok(known(name), `${file} reads ${name}, which is no option`);
  // The names in our own modules, as option('Inspection', 'name') or from the values of an inspection.
  const own = new Set(), modules = path.join(__dirname, '..', 'src', 'inspections');
  for (const text of fs.readdirSync(modules).filter(name => name.endsWith('.js') && name !== 'options.js').map(name => fs.readFileSync(path.join(modules, name), 'utf8'))) {
    for (const [, id, name] of text.matchAll(/\boption\('(\w+)', '([^']+)'\)/gu)) own.add(`${id}.${name}`); for (const [, id, name] of text.matchAll(/optionValues\('(\w+)', [\w.]+\)\.(\w+)/gu)) own.add(`${id}.${name}`);
    for (const [, name, id] of text.matchAll(/\b(\w+) = optionValues\('(\w+)'/gu)) for (const [, option] of text.matchAll(new RegExp(`\\b${name}\\.(\\w+)`, 'gu'))) own.add(`${id}.${option}`);
  }
  assert.deepEqual([...own].sort(), READ_HERE); for (const name of READ_HERE) assert.ok(known(name) && usableOptions(name.split('.')[0]).includes(name.split('.')[1]), name);
  assert.deepEqual(usableOptions('MissingJavadoc').filter(name => !known(`MissingJavadoc.${name}`)), []); assert.deepEqual(usableOptions('NoSuchThing'), []);
});

test('numbers, texts and lists reach the inspector behind their name', () => {
  // The sources stand in for an inspector that reads options of every kind.
  const files = require.resolve('../src/inspections/java-inspector-options.json'), module = require.resolve('../src/inspections/options'), real = [require(files), require.cache[module]];
  require.cache[files].exports = require('../src/inspections/options').optionsIn({ 'A.java': 'if (r.on("NestedMethodCall.m_ignoreFieldInitializations")) r.value("HtmlUnknownTag.myValues", ""); r.value("ConstantOnWrongSideOfComparison.myConstantShouldGoLeft", ""); r.on("CyclomaticComplexity.m_limit"); r.on("UnusedAssignment.!REPORT_PATTERN_VARIABLE")' }); delete require.cache[module];
  try {
    const options = require('../src/inspections/options'), tool = (id, values) => options.withOptions(id, { kept: [] }, values);
    assert.deepEqual(options.usableOptions('CyclomaticComplexity'), ['m_limit']);
    assert.deepEqual(options.chosenOptions({ CyclomaticComplexity: tool('CyclomaticComplexity', { m_limit: 4 }), HtmlUnknownTag: tool('HtmlUnknownTag', { myValues: ['one', 'two\tthree'] }), Deprecation: { kept: [] } }).sort(), ['CyclomaticComplexity.m_limit=4', `HtmlUnknownTag.myValues=${options.optionValues('HtmlUnknownTag').myValues.join(',')}`]);
    assert.ok(options.chosenOptions({ HtmlUnknownTag: tool('HtmlUnknownTag', { myValues: ['one', 'two'] }) }).includes('HtmlUnknownTag.myValues=one,two'));
    const ticks = (id, name, value) => options.chosenOptions({ [id]: tool(id, { [name]: value }) });
    assert.deepEqual(ticks('NestedMethodCall', 'm_ignoreFieldInitializations', true), ['NestedMethodCall.m_ignoreFieldInitializations']); assert.deepEqual(ticks('NestedMethodCall', 'm_ignoreFieldInitializations', false), ['NestedMethodCall.!m_ignoreFieldInitializations', 'NestedMethodCall.m_ignoreFieldInitializations=false'], 'it is usually ticked');
    assert.deepEqual(ticks('UnusedAssignment', 'REPORT_PATTERN_VARIABLE', false), ['UnusedAssignment.!REPORT_PATTERN_VARIABLE', 'UnusedAssignment.REPORT_PATTERN_VARIABLE=false']);
  } finally { [require.cache[files].exports, require.cache[module]] = real; }
  assert.deepEqual(chosenOptions({ UNUSED_IMPORT: { kept: [] } }), []);
  // The name of the inspection can stand in a constant, or come from outside.
  const { optionsIn } = require('../src/inspections/options');
  assert.deepEqual(optionsIn({ 'A.java': 'String FIRST = "TrivialStringConcatenation", MORE = "UseCompareMethod"; r.on(FIRST + ".skipIfNecessary") || r.on(MORE + ".skipIfNecessary")', 'B.java': 'look(n, "PointlessBooleanExpression"); if (r.on(id + ".!m_ignoreExpressionsContainingConstants")) return;' }),
    { PointlessBooleanExpression: ['m_ignoreExpressionsContainingConstants'], TrivialStringConcatenation: ['skipIfNecessary'] });
});

test('empty catch, finally and statement blocks are found in Java source', () => {
  const source = `class A {
  void run(Object x) {
    try { go(); } catch (Exception e) { } finally { }
    try { go(); } catch (Exception e) { /* why */ }
    if (x == null) { } else { }
    if (x == null) { // later
    }
    while (next()) { }
    do { } while (next());
    for (;;) { go(); }
    String s = "if (x) { }"; // while (x) { }
    x.finally_(); new Thread() { }.start();
  }
}`;
  const found = options => emptyBlocks(source, options).map(item => [item.rule, source.slice(0, item.start).split('\n').length, source.slice(item.start, item.end)]);
  assert.deepEqual(found(), [['emptyCatch', 3, 'catch'], ['emptyFinally', 3, 'finally'], ['emptyIf', 5, 'if'], ['emptyIf', 5, 'else'], ['emptyIf', 6, 'if'],
    ['emptyIf', 8, 'while'], ['emptyIf', 9, 'do']]);
  assert.deepEqual(found({ catchComments: false, bodyComments: true, emptyBodies: true }).map(item => item.slice(0, 2)),
    [['emptyCatch', 3], ['emptyFinally', 3], ['emptyCatch', 4], ['emptyIf', 5], ['emptyIf', 5], ['emptyIf', 8], ['emptyIf', 9]]);
  assert.deepEqual(found({ emptyBodies: false }).map(([rule]) => rule), ['emptyCatch', 'emptyFinally']);
  assert.deepEqual(emptyBlocks('class A { void b() { try { } catch ('), []);
  assert.deepEqual(emptyBlocks(undefined), []);
});
