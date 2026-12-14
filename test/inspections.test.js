'use strict';

// Settings › Editor › Inspections: the profile files, the checks behind the rows and the options of the Java engine.
// Profile files as IntelliJ IDEA and DataGrip write them: docs/desktop-02970-inspections.md.

const assert = require('node:assert/strict');
const test = require('node:test');
const profiles = require('../src/inspections/profile');
const { CHECKS, SILENT_OPTIONS, problemTable } = require('../src/inspections/checks');
const { emptyBlocks } = require('../src/inspections/java-empty-blocks');
const { OPTIONS, engineOptions, optionValues } = require('../src/inspections/inspections-vscode');
const SHOWN = require('../src/inspections/options');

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
  for (const id of Object.keys(SHOWN)) assert.ok(java.has(id) || database.has(id), id);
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
  assert.deepEqual(optionValues('Deprecation'), OPTIONS.Deprecation);
  const kept = ['<option name="IGNORE_INSIDE_DEPRECATED" value="true" />', '<option name="SOMETHING" value="3" />'];
  assert.equal(optionValues('Deprecation', { kept }).IGNORE_INSIDE_DEPRECATED, true);
  assert.equal(engineOptions(active({ Deprecation: { kept } }))[`${PREFIX}deprecationInDeprecatedCode`], 'disabled');
  assert.equal(engineOptions(active())[`${PREFIX}deprecationInDeprecatedCode`], OPTIONS.Deprecation.IGNORE_INSIDE_DEPRECATED ? 'disabled' : 'enabled');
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
