'use strict';

// Extract Interface, Extract Superclass, Pull Up, Push Down, Encapsulate Fields, Move and Safe Delete from the command to the changed
// files (src/java/class-windows.js, move-windows.js). The Java engine is played by a search for whole words, so every name of the small
// project stands for one thing only. What the windows look like is tested in desktop-refactoring-window.test.js.

const assert = require('node:assert/strict');
const test = require('node:test');

test('imports go into their groups', () => {
  const write = (text, ...names) => M.changed(text, M.importEdits(M.source(text), names.map(name => ({ name: name.replace('static ', ''), isStatic: name.startsWith('static ') }))));
  assert.equal(write('import far.Base;\n\nimport java.util.List;\n\nclass A {}\n', 'java.io.IOException', 'javax.sql.X', 'zoo.Z', 'static far.Base.one'), 'import far.Base;\nimport zoo.Z;\n\nimport javax.sql.X;\nimport java.io.IOException;\nimport java.util.List;\n\nimport static far.Base.one;\n\nclass A {}\n');
  assert.equal(write('package a;\n\nimport java.util.List;\n\nclass A {}\n', 'far.Base', 'alpha.A'), 'package a;\n\nimport alpha.A;\nimport far.Base;\n\nimport java.util.List;\n\nclass A {}\n');
  assert.equal(write('package a;\n\nclass A {}\n', 'java.util.List', 'far.Base'), 'package a;\n\nimport far.Base;\n\nimport java.util.List;\n\nclass A {}\n');
});
const M = require('../src/java/class-members');
const R = require('../src/java/class-refactorings');
const { classProject, shopFiles, tables, take } = require('./helpers/class-project');

const crate = shopFiles['shop/Crate.java'];
const line = (text, start) => text.split('\n').find(item => item.trim().startsWith(start))?.trim();

test('a class as the windows list it', () => {
  const own = M.classAt(crate, 0);
  assert.equal(own.fullName, 'shop.Crate');
  assert.deepEqual(M.shownMembers(own).map(item => item.label), ['implements Comparable', 'both(first: int, second: int): int', 'doubled(more: int): int', 'words(): List<String>', 'fill(): void', 'compareTo(other: Crate): int', 'LIMIT: int', 'weight: int', 'label: String', 'made: int']);
  assert.deepEqual(own.members.map(item => item.visibility), ['public', 'private', 'public', 'package', 'public', 'public', 'public', 'package', 'package', 'public']);
  assert.deepEqual(M.membersUsed(own, own.members.find(item => item.name === 'doubled')).map(item => item.name), ['weight', 'both']);
});

test('members that are not needed from outside', () => {
  const text = 'class Out {\n    int wide;\n    int turn() { return 1; }\n    static class In extends Out {\n        int turn() { return super.turn() + wide; }\n    }\n    static class Other {\n        int turn() { return 2; }\n        int call(Out out) { return out.turn(); }\n    }\n}\n', own = M.classNamed(text, 'Out');
  for (const name of ['In', 'Other']) assert.deepEqual(M.membersUsed(own, own.members.find(item => item.name === name)), [], name);
});

test('Extract Interface writes the new file, and calls of a static method follow it', async t => {
  const now = classProject(t, { caret: 'class Crate', from: 7 }), after = await now.run('extractInterface', take(['implements', 'both', 'doubled', 'LIMIT'], { name: 'Priced', docs: 'move' }));
  assert.equal(after['shop/Priced.java'], `package shop;

import java.io.IOException;

public interface Priced extends Comparable<Crate> {
    /** The most that fits. */
    int LIMIT = 10;

    /** Both together. */
    static int both(int first, int second) {
        return first + second;
    }

    /**
     * Twice the weight.
     */
    int doubled(int more) throws IOException;
}
`);
  assert.equal(line(after['shop/Crate.java'], 'public class'), 'public class Crate implements Priced {');
  assert.ok(!/LIMIT|Both together|Twice/u.test(after['shop/Crate.java']));
  assert.match(after['shop/Crate.java'], /\n {4}@Override\n {4}public int doubled\(int more\) throws IOException \{\n {8}return Priced\.both\(weight, weight\) \+ more;/u);
  assert.match(after['shop/Tools.java'], /return Priced\.both\(1, 2\);/u);
  assert.match(after['till/Till.java'], /import shop\.Crate;\nimport shop\.Priced;/u);
  assert.match(after['till/Till.java'], /return Priced\.both\(Crate\.LIMIT, 1\)/u);
  const [request] = now.seen.windows, [table] = tables(request.items);
  assert.deepEqual([request.title, request.width], ['Extract Interface', 530]);
  assert.deepEqual(table.rows.map(row => row.label), ['implements Comparable', 'both(first: int, second: int): int', 'doubled(more: int): int', 'words(): List<String>', 'fill(): void', 'compareTo(other: Crate): int', 'LIMIT: int']);
  assert.deepEqual(table.rows.map(row => [row.second, row.secondOff]), [[undefined, undefined], [undefined, undefined], [true, true], [true, true], [true, true], [true, true], [undefined, undefined]]);
});

test('the name of an interface is checked: the own name silently, a taken one with words', async t => {
  const now = classProject(t, { caret: 'class Crate', from: 7 });
  for (const name of ['Crate', 'Sack', 'a b']) assert.equal(await now.run('extractInterface', values => ({ ...values, name })), undefined);
  assert.deepEqual(now.seen.states.map(state => [state.error, state.block]), [[undefined, true], ['There is already a type \'Sack\' in this package.', true], ['\'a b\' can\'t be a name in Java.', true]]);
});

test('Extract Superclass takes members along and says what stays behind', async t => {
  const now = classProject(t, { caret: 'class Crate', from: 7 }), after = await now.run('extractSuperclass', take(['doubled', 'both', 'words', 'label'], { name: 'Goods', package: 'shop.base' }, ['doubled'])), goods = after['shop/base/Goods.java'];
  assert.deepEqual(now.seen.asked, []);
  assert.match(goods, /^package shop\.base;\n\nimport java\.io\.IOException;\nimport java\.util\.ArrayList;\nimport java\.util\.List;\n\npublic abstract class Goods \{\n {4}public String label = "one";\n/u);
  assert.match(goods, /\n {4}public abstract int doubled\(int more\) throws IOException;\n/u);
  assert.equal(line(after['shop/Crate.java'], 'public class'), 'public class Crate extends Goods implements Comparable<Crate> {');
  assert.match(after['shop/Crate.java'], /import shop\.base\.Goods;/u); assert.ok(!/java\.util/u.test(after['shop/Crate.java']));
  // A method with its body needs the field that stays.
  now.seen.refuses = true; assert.equal(await now.run('extractSuperclass', take(['doubled', 'both'], { name: 'Goods' })), undefined);
  assert.deepEqual(now.seen.asked, ['\'doubled\' uses \'weight\', which stays in \'Crate\'.']);
});

test('the signs beside the members come with the first change and follow the choice', async t => {
  const now = classProject(t, { caret: 'void fill', from: 6 }), signsOf = async (kind, tries) => {
    const found = [];
    await now.run(kind, async (values, request, check) => {
      const { rows } = tables(request.items)[0], plain = id => rows.find(row => row.id === id).label.split(/[:(]/u)[0];
      for (const [labels, second] of tries) found.push(Object.fromEntries(Object.entries((await check(take(labels, {}, second)(values, request))).signs).map(([id, { sign, note }]) => [plain(id), `${sign}: ${note}`])));
    });
    return found;
  };
  assert.deepEqual(await signsOf('pushDown', [[['fill']], [['doubled']], [['label']], [['doubled'], ['doubled']]]), [{}, { both: 'warning: Used by \'doubled\'', weight: 'error: Used by \'doubled\'' }, { words: 'error: Uses \'label\'', fill: 'error: Uses \'label\'' }, {}]);
  assert.deepEqual(await signsOf('extractInterface', [[[]], [['doubled', 'both']]]), [{}, {}]);
  assert.deepEqual(await signsOf('extractSuperclass', [[[]], [['words', 'fill']], [['fill', 'label']]]), [{}, { weight: 'error: Used by \'fill\'', label: 'error: Used by \'words\'' }, { weight: 'error: Used by \'fill\'' }]);
});

test('Pull Members Up offers the types above, and a head is enough', async t => {
  const now = classProject(t, { file: 'shop/Sack.java', caret: 'void tear', from: 6 }), after = await now.run('pullUp', take(['tear'], {}, ['tear'])), [request] = now.seen.windows;
  assert.deepEqual(request.items[0].options, [{ id: '0', label: 'shop.Crate' }]); assert.equal(request.focus, 'ok');
  assert.deepEqual(tables(request.items)[0].rows.map(row => [row.label, row.on]), [['tear(): void', true], ['holes: int', false]]);
  assert.match(after['shop/Crate.java'], /public abstract class Crate/u); assert.match(after['shop/Crate.java'], /\n {4}abstract void tear\(\);\n/u); assert.match(after['shop/Sack.java'], /\n {4}@Override\n {4}void tear\(\) \{/u);
  const whole = await now.run('pullUp', take(['tear', 'holes']));
  assert.match(whole['shop/Crate.java'], /static int made;\n {4}int holes = 3;\n/u); assert.equal(whole['shop/Sack.java'], 'package shop;\n\npublic class Sack extends Crate {\n}\n');
});

test('Push Members Down puts a member into the classes below', async t => {
  const now = classProject(t, { caret: 'List<String> words', from: 14 }), after = await now.run('pushDown', values => values);
  assert.deepEqual(now.seen.asked, []); assert.ok(!/words|java\.util/u.test(after['shop/Crate.java']));
  assert.match(after['shop/Sack.java'], /^package shop;\n\nimport java\.util\.ArrayList;\nimport java\.util\.List;\n/u); assert.match(after['shop/Sack.java'], /\n {4}List<String> words\(\) \{\n {8}List<String> found/u);
  assert.ok(await now.run('pushDown', take(['both']))); assert.match(now.seen.asked[0], /'both' is used in 'Crate'\./u); assert.match(now.seen.asked[0], /'both' is used in line \d+ of T(?:ools|ill)\.java\./u);
  // A class with an open method can't be made any more.
  const open = classProject(t, { caret: 'List<String> words', from: 14, own: { ...shopFiles, 'shop/Tools.java': 'package shop;\n\nclass Tools {\n    Crate one = new Crate();\n}\n' } });
  await open.run('pushDown', take(['words'], {}, ['words'])); assert.match(open.seen.asked[0], /'Crate' becomes abstract, but line 4 of Tools\.java makes an object of it\./u);
});

test('Encapsulate Fields changes every use, and leaves out what was excluded in the preview', async t => {
  const pick = change => values => ({ ...values, fields: values.fields.map(item => ({ ...item, on: item.getter === 'getLabel' })), ...change }), now = classProject(t, { caret: 'label = "one"', from: 1 }), after = await now.run('encapsulate', pick());
  assert.match(after['shop/Crate.java'], /private String label = "one";/u); assert.match(after['shop/Crate.java'], /setLabel\(getLabel\(\) \+ weight\);/u);
  assert.match(after['shop/Crate.java'], /\n {4}public String getLabel\(\) \{\n {8}return label;\n {4}\}\n\n {4}public void setLabel\(String label\) \{\n {8}this\.label = label;\n {4}\}\n\}\n$/u);
  assert.match(after['shop/Sack.java'], /setLabel\(getLabel\(\) \+ "torn"\);/u); assert.match(after['till/Till.java'], /crate\.setLabel\("paid"\);\n {8}return Crate\.both\(Crate\.LIMIT, 1\) \+ crate\.getLabel\(\)\.length\(\);/u);
  assert.equal(await now.run('encapsulate', pick({ preview: true })), undefined);
  const [tab] = now.seen.tabs; assert.equal(tab.caption, 'Field to encapsulate'); assert.equal(tab.heading, 'References to be changed (6 references in 3 files)');
  const some = await now.go([tab.places.find(place => place.uri.endsWith('Sack.java'))]); assert.match(some['shop/Sack.java'], /label \+= "torn";/u); assert.match(some['till/Till.java'], /setLabel/u);
  await now.run('encapsulate', pick({ method: 'package' })); assert.match(now.seen.asked[0], /'label' can't be reached through setLabel\(\) in line 8 of Till\.java\./u);
});

test('a field that says is… gets the names of its property', () => {
  const text = 'class Door {\n    boolean isOpen;\n    short wide;\n    void turn() { isOpen = !isOpen; wide += 2; wide++; }\n}\n', own = M.classNamed(text, 'Door'), file = own.file, fields = own.members.filter(item => item.kind === 'field').map(member => ({ member, getter: R.getterName(member), setter: R.setterName(member) }));
  const usages = member => [...text.matchAll(new RegExp(`\\b${member.name}\\b`, 'gu'))].filter(match => match.index !== member.nameAt[0]).map(match => ({ uri: 'u', file, offset: match.index, isInside: true })), made = R.encapsulate(own, { fields, usages, methodVisibility: 'package' });
  const after = M.changed(text, R.merged([...made.edits, ...made.files[0].edits]));
  assert.deepEqual(made.conflicts, []); assert.match(after, /setOpen\(!isOpen\(\)\); setWide\(\(short\) \(getWide\(\) \+ 2\)\); setWide\(\(short\) \(getWide\(\) \+ 1\)\);/u); assert.match(after, /void setOpen\(boolean open\) \{\n {8}isOpen = open;/u);
});

test('Move Static Members: the target is looked up, calls follow, and what is needed can be seen', async t => {
  const now = classProject(t, { caret: 'both(int', from: 1 }), after = await now.run('move', values => ({ ...values, to: 'till.Till', open: true }));
  assert.match(after['till/Till.java'], /return both\(Crate\.LIMIT, 1\)/u); assert.match(after['till/Till.java'], /\n {4}\/\*\* Both together\. \*\/\n {4}public static int both/u);
  assert.match(after['shop/Tools.java'], /import till\.Till;[\s\S]*Till\.both\(1, 2\)/u); assert.match(after['shop/Crate.java'], /import till\.Till;[\s\S]*Till\.both\(weight, weight\)/u); assert.deepEqual(now.seen.shown, ['till/Till.java']);
  for (const to of ['till.None', 'shop.Crate']) assert.equal(await now.run('move', values => ({ ...values, to })), undefined);
  assert.deepEqual(now.seen.states.slice(1).map(state => state.error), ['There is no class \'till.None\' in this project.', 'The members are in this class already.']);
  // What stays in the old class is named with it, and opened as far as needed.
  const made = classProject(t, { caret: 'both(int', from: 1, own: { ...shopFiles, 'shop/Crate.java': crate.replace('return first', 'return made + first') } }), moved = await made.run('move', values => ({ ...values, to: 'till.Till' }));
  assert.match(moved['till/Till.java'], /return Crate\.made \+ first/u); assert.match(moved['shop/Crate.java'], /public static int made;/u);
});

test('Move refuses ambiguous destinations even when another module appeared after the field was checked', async t => {
  const now = classProject(t, { caret: 'both(int', from: 1, own: { ...shopFiles, 'other/till/Till.java': shopFiles['till/Till.java'] } });
  const choose = values => ({ ...values, to: 'till.Till' });
  assert.equal(await now.run('move', choose), undefined);
  assert.equal(now.seen.states[0].block, true);
  assert.equal(now.seen.windows[0].items[1].chooseClass, true);
  let checked = false;
  const find = now.vscode.workspace.findFiles;
  now.vscode.workspace.findFiles = async (...args) => {
    const files = await find(...args);
    if (args[0] === '**/till/Till.java' && !checked) { checked = true; return files.slice(0, 1); }
    return files;
  };
  assert.equal(await now.run('move', choose), undefined);
  assert.equal(now.seen.states[1].block, false);
  assert.match(now.seen.hints.at(-1), /unique destination/u);
});

test('Move changes the package, the imports and the full names, also in comments', async t => {
  const now = classProject(t, { caret: 'class Crate', from: 7 }); assert.equal(await now.run('move', values => ({ ...values, package: 'store.big' })), undefined);
  const [tab] = now.seen.tabs; assert.equal(tab.caption, 'Class to be moved to store.big'); assert.equal(tab.places.filter(place => place.nonCode).length, 1); assert.match(now.seen.asked[0], /'fill' isn't public and is used in line 8 of Sack\.java\./u);
  const after = await now.go(); assert.ok(!('shop/Crate.java' in after)); assert.match(after['store/big/Crate.java'], /^package store\.big;\n/u); assert.match(after['shop/Sack.java'], /^package shop;\n\nimport store\.big\.Crate;\n\npublic class/u);
  assert.match(after['till/Till.java'], /import store\.big\.Crate;/u); assert.match(after['till/Till.java'], /\/\/ store\.big\.Crate goes here/u);
  const to = await now.run('move', values => ({ ...values, package: 'till', comments: false, texts: false })); assert.ok(!/import/u.test(to['till/Till.java'])); assert.match(to['till/Till.java'], /^package till;\n\npublic class Till/u);
  for (const name of ['a-b', 'shop']) assert.equal(await now.run('move', values => ({ ...values, package: name })), undefined);
  assert.deepEqual(now.seen.states.slice(-2).map(state => [state.error, state.block]), [['\'a-b\' can\'t be a package.', true], [undefined, true]]);
});

test('a moved file imports what it named in its old package', () => {
  const file = M.source('package a;\n\nclass Two {\n    One one;\n    Two two;\n}\n'), other = M.source('package b;\n\nimport a.Two;\nimport static a.Two.*;\n\nclass Use { a.Two two; }\n'), uses = [...other.text.matchAll(/Two(?= |;|\.)/gu)].map(match => ({ uri: 'u', file: other, offset: match.index, name: 'Two' }));
  const made = R.moveFile(file, { toPackage: 'c', uses, siblings: new Set(['One', 'Two']) });
  assert.equal(M.changed(file.text, made.edits), 'package c;\n\nimport a.One;\n\nclass Two {\n    One one;\n    Two two;\n}\n');
  assert.equal(M.changed(other.text, made.files[0].edits), 'package b;\n\nimport c.Two;\nimport static c.Two.*;\n\nclass Use { c.Two two; }\n');
  assert.equal(M.changed(file.text, R.moveFile(file, { toPackage: '', uses: [], siblings: new Set() }).edits), 'class Two {\n    One one;\n    Two two;\n}\n');
});

test('Safe Delete removes what is unused and shows what is in the way', async t => {
  const now = classProject(t, { file: 'shop/Sack.java', caret: 'void tear', from: 6 }), yes = values => values, after = await now.run('safeDelete', yes), [asked] = now.seen.windows;
  assert.equal(after['shop/Sack.java'], 'package shop;\n\npublic class Sack extends Crate {\n    int holes = 3;\n}\n');
  assert.deepEqual([asked.title, asked.width, asked.ok, asked.focus, asked.items[0].text], ['Safe Delete', 449, 'OK', 'ok', 'Search for usages and delete method "tear()"?']);
  const used = classProject(t, { file: 'shop/Sack.java', caret: 'holes = 3', from: 1 }); assert.equal(await used.run('safeDelete', yes, yes), undefined);
  assert.deepEqual([used.seen.windows[1].title, used.seen.windows[1].items[0].text], ['Usages Detected', 'Field "holes" has 1 usage that is not safe to delete.']);
  assert.deepEqual(used.seen.tabs[0].actions.map(item => item.label), ['Delete Anyway', 'Cancel']); assert.ok(!/int holes/u.test((await used.go())['shop/Sack.java']));
  assert.ok(!/int holes/u.test((await used.run('safeDelete', yes, values => ({ ...values, preview: true })))['shop/Sack.java']));
  const type = classProject(t, { file: 'shop/Tools.java', caret: 'class Tools', from: 7 }); assert.ok(!('shop/Tools.java' in await type.run('safeDelete', yes)));
});

test('Safe Delete takes a constant of an enum with its comma', async t => {
  const yes = values => values, file = 'shop/Grade.java', head = 'package shop;\n\npublic enum Grade {\n', without = async (text, caret, ...answers) => { const now = classProject(t, { file, caret, from: 1, own: { [file]: text, 'shop/Use.java': 'package shop;\n\nclass Use {\n    Grade best = Grade.GOLD;\n}\n' } }), after = await now.run('safeDelete', ...answers); return { ...now, text: after?.[file] }; };
  const three = `${head}    /** The first. */\n    TIN,\n    IRON, // heavy\n    LEAD\n}\n`, tin = await without(three, 'TIN', yes);
  assert.equal(tin.seen.windows[0].items[0].text, 'Search for usages and delete enum constant "TIN"?'); assert.deepEqual(tin.seen.hints, []); assert.equal(tin.text, `${head}    IRON, // heavy\n    LEAD\n}\n`, 'the first one, with its comment');
  assert.match((await without(three, 'LEAD', yes)).text, /\n {4}IRON,? \/\/ heavy\n\}\n$/u, 'the last one'); assert.equal((await without(`${head}    TIN\n}\n`, 'TIN', yes)).text, `${head}}\n`, 'the only one');
  const rich = `${head}    TIN(1, "t"),\n    IRON(2, "i") {\n        int size() {\n            return 3;\n        }\n    },\n    LEAD(4, "l");\n\n    Grade(int number, String mark) {\n    }\n\n    int size() {\n        return 0;\n    }\n}\n`;
  assert.equal((await without(rich, 'IRON', yes)).text, rich.replace(/ {4}IRON[\s\S]*? {4}\},\n/u, ''), 'one with arguments and a body'); assert.equal((await without(rich, 'LEAD', yes)).text, rich.replace('    },\n    LEAD(4, "l");', '    };'), 'the semicolon stays');
  const used = await without(`${head}    GOLD, TIN\n}\n`, 'GOLD', yes, values => ({ ...values, preview: true })); assert.deepEqual([used.seen.windows[1].title, used.seen.windows[1].items[0].text], ['Usages Detected', 'Enum constant "GOLD" has 1 usage that is not safe to delete.']); assert.equal(used.text, `${head}    TIN\n}\n`);
});

test('members beside each other leave no empty lines behind', () => {
  const text = 'class Row {\n    int one;\n\n    void two() {\n    }\n\n    void three() {\n    }\n\n    int four;\n}\n', own = M.classNamed(text, 'Row'), without = names => M.changed(text, M.removals(own, own.members.filter(item => names.includes(item.name))));
  assert.equal(without(['one', 'two', 'three', 'four']), 'class Row {\n}\n');
  assert.equal(without(['two', 'three', 'four']), 'class Row {\n    int one;\n}\n');
  assert.equal(without(['one', 'two']), 'class Row {\n    void three() {\n    }\n\n    int four;\n}\n');
  assert.equal(without(['one']), 'class Row {\n    void two() {\n    }\n\n    void three() {\n    }\n\n    int four;\n}\n');
  assert.equal(without(['two', 'three']), 'class Row {\n    int one;\n\n    int four;\n}\n');
});

test('the project tree starts with the class of the file, whatever is open', async t => {
  const now = classProject(t, { file: 'shop/Crate.java', caret: 'void fill', from: 6 }), { openTextDocument } = now.vscode.workspace; assert.ok(openTextDocument);
  const after = await now.execute('rocketbrain.project.refactor.pullUpMembers', [now.row('shop/Sack.java')], take(['holes']));
  assert.match(after['shop/Crate.java'], /\n {4}int holes = 3;\n/u); assert.deepEqual(tables(now.seen.windows[0].items)[0].rows.map(row => row.on), [false, false]);
  // The next one belongs to the editor again.
  await now.run('encapsulate', () => undefined); assert.equal(now.seen.windows[1].title, 'Encapsulate Fields - shop.Crate');
  await now.execute('rocketbrain.project.refactor.extractInterface', [{ ...now.row('notes.txt') }]); assert.deepEqual(now.seen.hints, ['Choose a Java class first.']);
});

test('every request of the windows is one that the extension passes on to the engine', () => {
  const fs = require('node:fs'), path = require('node:path'), read = name => fs.readFileSync(path.join(__dirname, '../src', name), 'utf8');
  const allowed = /const refactoringRequest=async[^\n]*\n[^\n]*?\[([^\]]*)\]\.includes\(method\)/u.exec(read('java/index.js'))[1].match(/[\w/]+/gu);
  const files = ['class-windows', 'introduce-vscode', 'move-windows', 'refactor-this', 'refactoring-flows', 'refactoring-windows', 'signature-window'].map(name => `java/${name}.js`);
  const used = [...files, 'project-files-vscode.js'].flatMap(name => [...read(name).matchAll(/\brequest\((?:'([\w/]+)'|`typeHierarchy\/\$\{)/gu)].flatMap(([, method]) => method ?? ['typeHierarchy/supertypes', 'typeHierarchy/subtypes']));
  assert.ok(used.length > 8); assert.deepEqual([...new Set(used)].filter(method => method !== 'workspace/executeCommand' && !allowed.includes(method)), []);
});
