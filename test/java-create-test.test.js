'use strict';

// Create Test and Go to Test of the desktop build (docs/desktop-03360-java-rows.md): what is written for each library, the change of a
// build file by Fix, which tests and which subjects are found, and the window from the command to the new file.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const M = require('../src/java/class-members');
const T = require('../src/java/create-test');
const { namesWithin, testsIn } = require('../src/java/test-finder');
const { classProject } = require('./helpers/class-project');

const source = `package shop;

import java.util.List;

public class Crate {
    public Crate() { }
    @Override
    public String toString() { return ""; }
    private int hidden() { return 1; }
    static int both(int one, int two) { return one + two; }
    public int both(List<String> all, int... more) { return 0; }
    protected void fill() { }
    enum Size { SMALL }
}

interface Other { void run(); }
`;
const written = (library, more = {}) => T.testClass({ library, name: 'CrateTest', packageName: 'shop', superclass: T.libraryOf(library).superclass, setUp: true, tearDown: true, methods: ['both', 'both', 'toString'], ...more });

test('the class of a place is the outer one, with its methods and those that override last', () => {
  const file = M.source(source), own = T.subjectAt(file, source.indexOf('SMALL'));
  assert.equal(own.name, 'Crate'); assert.equal(T.subjectAt(file, source.indexOf('run()')).name, 'Other'); assert.equal(T.subjectAt(file, 0).name, 'Crate');
  assert.deepEqual(T.testedMethods(own).map(item => item.label), ['both(one: int, two: int): int', 'both(all: List<String>, more: int...): int', 'fill(): void', 'toString(): String']);
});

test('each library gets its own class', () => {
  assert.equal(written('JUnit5'), `package shop;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class CrateTest {

    @BeforeEach
    void setUp() {
    }

    @AfterEach
    void tearDown() {
    }

    @Test
    void both() {
    }

    @Test
    void both1() {
    }

    @Test
    void testToString() {
    }
}
`);
  assert.equal(written('JUnit6'), written('JUnit5'));
  assert.equal(written('JUnit4', { setUp: false, tearDown: false, methods: ['fill'] }), `package shop;

import org.junit.Test;

import static org.junit.Assert.*;

public class CrateTest {

    @Test
    public void fill() {
    }
}
`);
  assert.equal(written('JUnit3', { methods: ['fill'] }), `package shop;

import junit.framework.TestCase;

public class CrateTest extends TestCase {

    protected void setUp() throws Exception {
        super.setUp();
    }

    protected void tearDown() throws Exception {
        super.tearDown();
    }

    public void testFill() {
    }
}
`);
  const testng = written('TestNG', { methods: ['fill'] });
  assert.match(testng, /import org\.testng\.annotations\.BeforeMethod;/u); assert.match(testng, /@Test\n {4}public void testFill\(\) \{\n {4}\}/u); assert.match(testng, /import static org\.testng\.Assert\.\*;/u);
});

test('an empty class, another superclass, tabs and other line ends', () => {
  const plain = { setUp: false, tearDown: false, methods: [] };
  assert.equal(written('JUnit5', { ...plain, packageName: '' }), 'import static org.junit.jupiter.api.Assertions.*;\n\nclass CrateTest {\n}\n');
  assert.match(written('JUnit5', { ...plain, superclass: 'base.Common<String>' }), /import base\.Common;[\s\S]*class CrateTest extends Common<String> \{/u);
  assert.match(written('JUnit5', { ...plain, superclass: 'Near' }), /class CrateTest extends Near \{/u);
  // A name that means the new class itself stays as it is.
  assert.match(written('JUnit5', { ...plain, superclass: 'base.CrateTest' }), /class CrateTest extends base\.CrateTest \{/u);
  const tabs = written('JUnit5', { step: '\t', eol: '\r\n', methods: ['fill'], setUp: false, tearDown: false });
  assert.match(tabs, /\r\n\t@Test\r\n\tvoid fill\(\) \{\r\n\t\}\r\n\}\r\n$/u); assert.ok(!/[^\r]\n/u.test(tabs));
  const text = written('JUnit5', { setUp: false, tearDown: false, methods: ['fill'] }); assert.equal(text.slice(0, T.caretIn(text)).split('\n').at(-1), '    void fill() {');
  for (const [name, fits] of [['a.B', true], ['B<String>', true], ['a.B<', false], ['a b', false], ['', false], ['a..B', false]]) assert.equal(T.isType(name), fits, name);
});

test('the libraries of a module are known by their files, and the last one used comes first', () => {
  const found = T.librariesIn(['C:\\repo\\junit-4.13.2.jar', '/repo/junit-jupiter-api-5.13.4.jar', '/repo/mockito-core-5.0.0.jar']);
  assert.deepEqual([...found], ['JUnit3', 'JUnit4', 'JUnit5']); assert.deepEqual([...T.librariesIn(['/r/junit-jupiter-api-6.0.3.jar', '/r/testng-7.11.0.jar'])], ['JUnit6', 'TestNG']);
  assert.equal(T.firstLibrary(found, 'JUnit4'), 'JUnit4'); assert.equal(T.firstLibrary(found, 'TestNG'), 'JUnit5'); assert.equal(T.firstLibrary(new Set(), 'TestNG'), 'TestNG'); assert.equal(T.firstLibrary(new Set(), 'Spock'), 'JUnit5');
});

test('Fix puts a test dependency into the build file and leaves the rest as it is', () => {
  const change = (text, name, library) => { const edit = T.dependencyEdit(text, name, library); return edit && text.slice(0, edit.start) + edit.text + text.slice(edit.end); };
  const pom = '<project>\n  <modelVersion>4.0.0</modelVersion>\n  <artifactId>a</artifactId>\n</project>\n';
  const first = change(pom, 'pom.xml', 'JUnit4');
  assert.equal(first, '<project>\n  <modelVersion>4.0.0</modelVersion>\n  <artifactId>a</artifactId>\n  <dependencies>\n    <dependency>\n      <groupId>junit</groupId>\n      <artifactId>junit</artifactId>\n      <version>4.13.2</version>\n      <scope>test</scope>\n    </dependency>\n  </dependencies>\n</project>\n');
  const second = change(first, 'pom.xml', 'TestNG'); assert.match(second, /<\/dependency>\n {4}<dependency>\n {6}<groupId>org\.testng<\/groupId>/u); assert.equal(second.match(/<dependencies>/gu).length, 1);
  assert.equal(T.dependencyEdit(first, 'pom.xml', 'JUnit4'), undefined);
  // The version of a managed dependency isn't written again, and the managed ones aren't taken for the module's own.
  const managed = '<project>\r\n    <artifactId>a</artifactId>\r\n    <dependencyManagement>\r\n        <dependencies>\r\n            <dependency><groupId>junit</groupId><artifactId>junit</artifactId><version>4.12</version></dependency>\r\n        </dependencies>\r\n    </dependencyManagement>\r\n    <dependencies/>\r\n</project>';
  const third = change(managed, 'pom.xml', 'JUnit4'); assert.match(third, /<\/dependencyManagement>\r\n {4}<dependencies>\r\n {8}<dependency>\r\n {12}<groupId>junit<\/groupId>/u); assert.equal(third.match(/<version>/gu).length, 1); assert.ok(!/[^\r]\n/u.test(third));
  assert.equal(change('plugins { id \'java\' }\n\ndependencies {\n  implementation \'a:b:1\'\n}\n', 'build.gradle', 'JUnit4'), 'plugins { id \'java\' }\n\ndependencies {\n  implementation \'a:b:1\'\n  testImplementation \'junit:junit:4.13.2\'\n}\n');
  assert.equal(change('plugins { java }', 'build.gradle.kts', 'TestNG'), 'plugins { java }\n\ndependencies {\n    testImplementation("org.testng:testng:7.11.0")\n}\n');
  assert.equal(change('buildscript {\n    dependencies {\n        classpath "a:b:1"\n    }\n}\ndependencies {}\n', 'build.gradle', 'JUnit4'), 'buildscript {\n    dependencies {\n        classpath "a:b:1"\n    }\n}\ndependencies {\n    testImplementation \'junit:junit:4.13.2\'\n}\n');
  assert.equal(T.dependencyEdit('dependencies { testImplementation "junit:junit:4.12" }', 'build.gradle', 'JUnit4'), undefined); assert.equal(T.dependencyEdit('<project>', 'pom.xml', 'JUnit4'), undefined); assert.equal(T.dependencyEdit('', 'build.xml', 'JUnit4'), undefined);
});

test('names within the name of a test, and the classes that are tests', () => {
  assert.deepEqual(namesWithin('CalcFixesTest'), ['CalcFixes', 'FixesTest', 'Calc', 'Fixes', 'Test']); assert.deepEqual(namesWithin('SumsCalcChecks').slice(2), ['Calc', 'Checks', 'Sums']); assert.deepEqual(namesWithin('CalculusTest'), ['Calculus', 'Test']); assert.deepEqual(namesWithin('HTTPClientIT').slice(0, 2), ['ClientIT', 'HTTPClient']); assert.deepEqual(namesWithin('Flow2Test').slice(0, 2), ['Flow2', '2Test'].filter(name => /^\D/u.test(name)).concat('Flow'));
  const text = 'import org.junit.Test;\nclass ATest { @Test public void one() { } }\nclass Helper { }\nclass BTest extends junit.framework.TestCase { }\nclass CTest extends TestCase { }\n';
  assert.deepEqual(testsIn(text).map(own => own.name), ['ATest', 'BTest']);
});

// ----- The commands

const test4 = (name, pack = 'shop') => `package ${pack};\n\nimport org.junit.Test;\n\npublic class ${name} {\n    @Test\n    public void one() {\n    }\n}\n`;
const shop = { 'main/shop/Crate.java': source, 'test/shop/CrateTest.java': test4('CrateTest'), 'test/other/CrateTest.java': test4('CrateTest', 'other'), 'test/shop/MyCrateTest.java': test4('MyCrateTest'), 'test/shop/CrateIT.java': test4('CrateIT'), 'test/shop/CrateHelper.java': 'package shop;\nclass CrateHelper { }\n', 'test/shop/CratesTest.java': test4('CratesTest') };
/** A module over the two folders. jars: what its class path has. */
const world = (jars, more = {}) => (base, seen) => {
  const project = { id: 'a', uri: 'file:///a', root: base, name: 'store', tool: 'java', sourceRoots: [{ path: path.join(base, 'main'), scope: 'main' }, { path: path.join(base, 'test'), scope: 'test' }], libraries: jars.map(name => ({ path: `/repo/${name}` })), ...more };
  seen.project = project; return { getSnapshot: () => ({ projects: [project] }), resyncProject: async options => { (seen.synced ??= []).push(options); project.libraries.push({ path: '/repo/junit-jupiter-api-5.13.4.jar' }); } };
};

test('Go to Test lists the tests of a class, opens one, runs one and goes on to a new one', async t => {
  const project = classProject(t, { own: shop, file: 'main/shop/Crate.java', caret: 'enum Size', workbench: world(['junit-4.13.2.jar']) }), { seen } = project, opened = [], ran = [];
  project.vscode.window.showTextDocument = async (uri, options) => { opened.push([path.basename(uri.fsPath), options.selection.start.line]); }; project.handlers.set('rocketbrain.java.runContextConfiguration', () => { ran.push(opened.at(-1)[0]); });
  await project.run('goToTest', { row: 0 });
  assert.equal(seen.menus[0].title, 'Choose Test for Crate (5 found)'); assert.equal(seen.menus[0].create, 'Create New Test…'); assert.match(seen.menus[0].foot, /Ctrl\+Shift\+F10/u);
  assert.deepEqual(seen.menus[0].rows.map(row => `${row.label} ${row.detail} ${row.where} ${row.isTest}`), ['CrateIT (shop) store true', 'CrateTest (shop) store true', 'CrateTest (other) store true', 'CratesTest (shop) store true', 'MyCrateTest (shop) store true']);
  assert.deepEqual(opened, [['CrateIT.java', 4]]);
  await project.run('goToTest', { run: 4 }); assert.deepEqual(ran, ['MyCrateTest.java']);
  await project.run('goToTest', { find: true }); const [tab] = seen.tabs; assert.equal(tab.title, 'Tests for Crate'); assert.equal(tab.places.length, 5); assert.equal(tab.places[0].line, 5);
  await project.run('goToTest', { create: true }, () => undefined); assert.equal(seen.windows.at(-1).title, 'Create Test');
  await project.run('goToTest', undefined); assert.equal(seen.windows.length, 1);
});

test('the libraries of tests come from the class path of the tests', async t => {
  const project = classProject(t, { own: { 'main/shop/Crate.java': source }, file: 'main/shop/Crate.java', caret: 'class Crate', workbench: world([]), engine: {} }), asked = []; let notices;
  project.java.requestWorkspaceCommand = async (...args) => { asked.push(args); return { classpaths: ['/repo/junit-4.13.2.jar'], modulepaths: [] }; };
  await project.run('createTest', async (values, request, check) => { assert.equal(values.library, 'JUnit4'); ({ notices } = await check(values)); return undefined; });
  assert.deepEqual(asked, [['java.project.getClasspaths', ['file:///a', { scope: 'test' }]]]); assert.equal(notices, undefined);
});

test('Go to Test opens the only subject of a test at once, lists several, and says when there is none', async t => {
  const own = { 'main/shop/Crate.java': source, 'main/shop/Sack.java': 'package shop;\nclass Sack { }\n', 'test/shop/CrateMoreTest.java': test4('CrateMoreTest'), 'test/shop/SackCrateTest.java': test4('SackCrateTest'), 'test/shop/LoneTest.java': test4('LoneTest') }, opened = [];
  for (const [name, expected] of [['CrateMoreTest', ['Crate.java']], ['SackCrateTest', []], ['LoneTest', []]]) {
    const project = classProject(t, { own, file: `test/shop/${name}.java`, caret: 'class', workbench: world([]) }); opened.length = 0; project.vscode.window.showTextDocument = async uri => { opened.push(path.basename(uri.fsPath)); };
    project.handlers.set('vscode.executeWorkspaceSymbolProvider', () => { throw Error('no engine'); });
    await project.run('goToTest', undefined); assert.deepEqual(opened, expected, name);
    if (name === 'SackCrateTest') { const [menu] = project.seen.menus; assert.equal(menu.title, 'Choose Test Subject for SackCrateTest (2 found)'); assert.deepEqual(menu.rows.map(row => [row.label, row.isTest]), [['Crate', undefined], ['Sack', undefined]]); assert.equal(menu.create, undefined); assert.equal(menu.foot, undefined); }
    assert.deepEqual(project.seen.hints, name === 'LoneTest' ? ['No test subjects found'] : []);
  }
});

test('Related Symbol goes from a test to the class it is about, lists several as Tested classes, and has nothing for other classes', async t => {
  const own = { 'main/shop/Crate.java': source, 'main/shop/Sack.java': 'package shop;\nclass Sack { }\n', 'test/shop/CrateMoreTest.java': test4('CrateMoreTest'), 'test/shop/SackCrateTest.java': test4('SackCrateTest'), 'test/shop/LoneTest.java': test4('LoneTest') }, opened = [];
  for (const [file, caret, expected, answer] of [['test/shop/CrateMoreTest.java', 'class', ['Crate.java']], ['test/shop/SackCrateTest.java', 'class', ['Sack.java'], { row: 1 }],
    ['test/shop/LoneTest.java', 'class', []], ['main/shop/Crate.java', 'class Crate', []]]) {
    const project = classProject(t, { own, file, caret, workbench: world([]) }); opened.length = 0; project.vscode.window.showTextDocument = async uri => { opened.push(path.basename(uri.fsPath)); };
    project.handlers.set('vscode.executeWorkspaceSymbolProvider', () => { throw Error('no engine'); });
    await project.run('relatedSymbol', answer); assert.deepEqual(opened, expected, file);
    const [menu] = project.seen.menus;
    if (answer) assert.deepEqual([menu.title, menu.caption, menu.withoutFind, menu.rows.map(row => [row.label, row.detail])], ['Choose Target', 'Tested classes', true, [['Crate', '(Crate.java)'], ['Sack', '(Sack.java)']]]);
    else assert.equal(menu, undefined, file);
    assert.deepEqual(project.seen.hints, expected.length ? [] : ['No related symbols'], file);
  }
});

const listed = item => item.items ? item.items.flatMap(listed) : [item];
test('Create Test writes the chosen class into the test folder and remembers the library', async t => {
  const own = { 'main/shop/Crate.java': source, 'test/shop/CrateTest.java': test4('CrateTest') };
  const project = classProject(t, { own, file: 'main/shop/Crate.java', caret: 'int both(int', workbench: world(['junit-4.13.2.jar']), isKept: true }), { seen } = project, asked = [];
  project.vscode.window.showWarningMessage = async message => { asked.push(message); };
  const files = await project.run('createTest',
    (values, request) => {
      assert.deepEqual([request.title, request.width, request.height, request.focus], ['Create Test', 458, 548, 'name']); assert.deepEqual([values.library, values.name, values.superclass, values.package], ['JUnit4', 'CrateTest', '', 'shop']);
      const { rows } = request.items.find(item => item.kind === 'members'); assert.deepEqual(rows.map(row => [row.label, row.on, row.isStatic === true, row.isOverriding === true]), [['both(one: int, two: int): int', false, true, false], ['both(all: List<String>, more: int...): int', false, false, false], ['fill(): void', false, false, false], ['toString(): String', false, false, true]]);
      assert.deepEqual(listed(request.items[0])[0].options.filter(item => item.off).map(item => item.id), ['Groovy JUnit', 'Spock']);
      return { ...values, members: { on: [rows[0].id] } };
    },
    // There is one with this name, so the window opens once more with what was chosen.
    (values, request) => { assert.deepEqual(asked, ['There is already a class shop.CrateTest.']); assert.deepEqual(values.members.on, request.items.find(item => item.kind === 'members').rows.slice(0, 1).map(row => row.id)); return { ...values, name: 'CrateSmallTest', setUp: true }; });
  assert.equal(files['test/shop/CrateSmallTest.java'], T.testClass({ library: 'JUnit4', name: 'CrateSmallTest', packageName: 'shop', setUp: true, methods: ['both'] })); assert.equal(seen.settings.createTest.library, 'JUnit4');
});

test('the caret stands in the first test also when the settings of the page move its lines', async t => {
  const layout = { withLayout: async (_, [change]) => ({ changes: [{ ...change, text: change.text.replace(/ \{$/gmu, '\n{') }], placeOf: offset => offset }) }, opened = [];
  const project = classProject(t, { own: { 'main/shop/Crate.java': source, 'test/shop/Other.java': test4('Other') }, file: 'main/shop/Crate.java', caret: 'int both(int', workbench: world(['junit-4.13.2.jar']) }); project.java.layout = layout; project.vscode.window.showTextDocument = async (_, { selection }) => { opened.push(selection.start); };
  const files = await project.run('createTest', (values, request) => ({ ...values, members: { on: [request.items.find(item => item.kind === 'members').rows[0].id] } })), text = files['test/shop/CrateTest.java'], lines = text.split('\n');
  assert.match(text, /void both\(\)\n\{\n/u); assert.equal(opened.length, 1); const [{ line, character }] = opened; assert.equal(lines[line].slice(0, character).trim(), '{'); assert.match(lines[line - 1], /void both\(\)$/u);
});

test('the window sets the superclass of JUnit3, shows inherited methods and checks the names', async t => {
  const own = { 'main/shop/Base.java': 'package shop;\npublic class Base {\n    public int kept() { return 1; }\n}\n', 'main/shop/Crate.java': 'package shop;\npublic class Crate extends Base {\n    public void fill() { }\n}\n' };
  const engine = { 'java/listOverridableMethods': () => ({ methods: [{ name: 'kept', parameters: [], declaringClass: 'shop.Base', declaringClassType: 'class', bindingKey: 'k' }, { name: 'hashCode', parameters: [], declaringClass: 'java.lang.Object', declaringClassType: 'class', bindingKey: 'h' }] }),
    'java/addOverridableMethods': ({ overridableMethods }, { uri }) => ({ changes: { [uri]: [{ range: { start: { line: 3, character: 0 }, end: { line: 3, character: 0 } }, newText: overridableMethods.map(item => `\n    @Override\n    public int ${item.name}() {\n        return super.${item.name}();\n    }\n`).join('') }] } }) };
  const project = classProject(t, { own, file: 'main/shop/Crate.java', caret: 'class Crate', workbench: world(['junit-4.13.2.jar']), engine }); let states;
  await project.run('createTest', async (values, request, check) => {
    const at = (change = {}) => check({ ...values, ...change });
    states = [await at({ library: 'JUnit3' }), await at({ library: 'JUnit5', superclass: T.TEST_CASE }), await at({ library: 'JUnit5', superclass: 'own.Base' }), await at({ inherited: true }), await at({ name: '1a' }), await at({ package: 'a..b' }), await at({ superclass: 'a b' }), await at({ name: '' })]; return undefined;
  });
  assert.deepEqual(states.map(state => state.set.superclass), [T.TEST_CASE, '', undefined, '', undefined, undefined, undefined, undefined]); assert.deepEqual(states.map(state => state.block), [false, false, false, false, true, true, true, true]);
  assert.equal(states[0].notices, undefined); assert.deepEqual(states[1].notices, { missing: { text: 'JUnit5 library not found in the module', hasButton: false } });
  assert.deepEqual(states[0].rows.members.map(row => row.label), ['fill(): void']); assert.deepEqual(states[3].rows.members.map(row => [row.label, row.visibility]), [['fill(): void', 'public'], ['kept(): int', 'public']]);
});

test('Fix changes the build file, reads the module again, and the notice goes away', async t => {
  const own = { 'pom.xml': '<project>\n  <artifactId>a</artifactId>\n</project>\n', 'main/shop/Crate.java': source };
  const project = classProject(t, { own, file: 'main/shop/Crate.java', caret: 'class Crate', workbench: world([], { tool: 'maven' }), isKept: true }), { seen } = project; let base;
  await project.run('createTest', async (values, request, check) => {
    base = seen.project.root; project.vscode.workspace.workspaceFolders = [{ uri: project.vscode.Uri.file(base) }];
    assert.deepEqual((await check(values)).notices, { missing: { text: 'JUnit5 library not found in the module' } });
    const work = check({ ...values, pressed: 'missing' }); assert.deepEqual((await check(values)).notices, { missing: { text: 'Adding JUnit5 to the module…', isBusy: true } }); assert.deepEqual(await work, {});
    const after = await check(values); assert.equal(after.notices, undefined); assert.equal(after.error, undefined); return undefined;
  });
  assert.match(fs.readFileSync(path.join(base, 'pom.xml'), 'utf8'), /<groupId>org\.junit\.jupiter<\/groupId>\n\s*<artifactId>junit-jupiter<\/artifactId>/u); assert.equal(seen.synced.length, 1); assert.equal(seen.synced[0].expectedModel, 'maven'); assert.equal(seen.synced[0].configurationFile, path.join(base, 'pom.xml'));
});

test('a module without a folder for tests gets one when a build tool leads it, and is asked about otherwise', async t => {
  const own = { 'main/shop/Crate.java': source }, only = base => [{ path: path.join(base, 'main'), scope: 'main' }], choose = values => ({ ...values, members: { on: [] } });
  const make = more => (base, seen) => world([], { ...more, sourceRoots: only(base) })(base, seen);
  const plain = classProject(t, { own, file: 'main/shop/Crate.java', caret: 'class Crate', workbench: make({}), isKept: true });
  assert.ok('main/shop/CrateTest.java' in await plain.run('createTest', choose)); assert.equal(plain.seen.asked.length, 1);
  const refused = classProject(t, { own, file: 'main/shop/Crate.java', caret: 'class Crate', workbench: make({}), isKept: true }); refused.seen.refuses = true; refused.vscode.window.showWarningMessage = async () => undefined; assert.equal(await refused.run('createTest', choose), undefined);
  const maven = classProject(t, { own, file: 'main/shop/Crate.java', caret: 'class Crate', workbench: make({ tool: 'maven' }), isKept: true }); assert.ok('src/test/java/shop/CrateTest.java' in await maven.run('createTest', choose));
});

test('Create test stands in the list of Alt+Enter on the head of a top class that is no test', t => {
  const text = source, titles = (body, caret, from = 0) => { const project = classProject(t, { own: { 'main/shop/Crate.java': body }, file: 'main/shop/Crate.java', caret, from }); return project.seen.actions.provideCodeActions(project.editor.document, project.editor.selection).map(action => [action.title, action.command.command]); };
  const offered = [['Create test', 'rocketbrain.java.createTest']];
  assert.deepEqual(titles(text, 'Crate {', 2), offered); assert.deepEqual(titles(text, 'Other {', 6), offered); assert.deepEqual(titles(text, 'public class'), []); assert.deepEqual(titles(text, 'Size {', 1), []); assert.deepEqual(titles(text, 'fill()'), []); assert.deepEqual(titles(test4('CrateTest'), 'CrateTest {', 1), []);
});
