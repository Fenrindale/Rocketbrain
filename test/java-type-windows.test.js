'use strict';

// Type Migration and Use Interface Where Possible (src/java/type-windows.js) over a small project. type-world.js plays the Java engine.

const assert = require('node:assert/strict');
const test = require('node:test');
const { changedLines, classProject } = require('./helpers/class-project');

const own = {
  'shelf/Stock.java': `package shelf;

import java.util.ArrayList;

public class Stock {
    private int count = 2;
    private ArrayList<String> names = new ArrayList<>();

    int getCount() {
        return count;
    }

    void fill(int[] slots) {
        int copy = count;
        int again = getCount();
        slots[count] = 4;
        System.out.println(copy + again);
    }

    ArrayList<String> getNames() {
        return names;
    }

    void name() {
        ArrayList<String> mine = getNames();
        names.ensureCapacity(3);
        mine.add("a");
    }
}
`,
  'shelf/Named.java': 'package shelf;\n\npublic interface Named {\n    String name();\n}\n',
  'shelf/Pupil.java': 'package shelf;\n\npublic class Pupil implements Named {\n    int grade;\n\n    public String name() {\n        return "p";\n    }\n}\n',
  'school/Room.java': `package school;

import java.util.List;
import shelf.Pupil;

class Room {
    private Pupil first = new Pupil();

    String greet(Pupil pupil) {
        return pupil.name();
    }

    String both(List<Pupil> all, Object other) {
        Pupil mine = first;
        return other instanceof Pupil ? mine.name() : all.get(0).name();
    }
}
`,
  'shelf/Odd.java': 'package shelf;\n\nclass Odd {\n    int many[] = { 1 };\n}\n\nrecord Pair(int left, int right) {\n}\n\nclass Alone {\n}\n'
};
const at = (file, caret, from = 0) => ({ file, caret, from, own, withTypes: true });
const flat = items => items.flatMap(item => item.items ? flat(item.items) : [item]);

test('the window names what is migrated and takes only another type', async t => {
  const project = classProject(t, at('shelf/Stock.java', 'count = 2')), states = [];
  assert.equal(await project.run('typeMigration', async (values, request, check) => {
    assert.equal(request.title, 'Type Migration'); assert.equal(request.width, 379); assert.equal(request.preview, true); assert.equal(request.focus, 'type');
    const items = flat(request.items); assert.equal(items[0].text, 'Migrate type int of field count to'); assert.deepEqual(items[1].names, ['int']); assert.equal(items[2].label, 'Choose scope where change signature may occur:');
    for (const type of ['int', '', 'lon', 'java.util.List<java.lang.String', 'void', 'long', 'java.util.List<java.lang.String>', 'String']) states.push(`${type}: ${(await check({ ...values, type })).block ? 'off' : 'on'}`);
    assert.deepEqual(values, { type: 'int', scope: 'project' }); return undefined;
  }), undefined);
  assert.deepEqual(states, ['int: off', ': off', 'lon: off', 'java.util.List<java.lang.String: off', 'void: off', 'long: on', 'java.util.List<java.lang.String>: on', 'String: on']);
  for (const [file, caret, from, text, type] of [['shelf/Stock.java', 'getCount() {', 2, 'Migrate return type int of method getCount() to', 'int'], ['shelf/Stock.java', 'slots) {', 0, 'Migrate type int[] of parameter slots to', 'int[]'], ['shelf/Stock.java', 'mine =', 1, 'Migrate type ArrayList<String> of variable mine to', 'java.util.ArrayList<java.lang.String>'], ['shelf/Stock.java', 'String> names', 1, 'Migrate type ArrayList<String> of field names to', 'java.util.ArrayList<java.lang.String>']]) {
    const other = classProject(t, at(file, caret, from)); await other.run('typeMigration', (values, request) => { assert.equal(flat(request.items)[0].text, text); assert.equal(values.type, type); return undefined; });
  }
});

test('what follows gets the new type too, after a question about what doesn\'t fit', async t => {
  const project = classProject(t, at('shelf/Stock.java', 'count = 2')), after = await project.run('typeMigration', values => ({ ...values, type: 'long' }));
  assert.deepEqual(project.seen.asked, ['Line 16 of Stock.java: \'count\' doesn\'t go from \'int\' to \'long\'.']);
  assert.deepEqual(changedLines(own, after), ['shelf/Stock.java', '-    private int count = 2;', '+    private long count = 2;', '-    int getCount() {', '+    long getCount() {', '-        int copy = count;', '-        int again = getCount();', '+        long copy = count;', '+        long again = getCount();']);
  // The types that were used stand in the list the next time.
  await project.run('typeMigration', (values, request) => { assert.deepEqual(flat(request.items)[1].names, ['int', 'long']); return undefined; });
  project.seen.refuses = true; assert.equal(await project.run('typeMigration', values => ({ ...values, type: 'long' })), undefined);
});

test('the preview shows why each place changes and leaves out what is excluded', async t => {
  const project = classProject(t, at('shelf/Stock.java', 'names = new')); assert.equal(await project.run('typeMigration', values => ({ ...values, type: 'java.util.Collection<java.lang.String>', preview: true })), undefined);
  const [tab] = project.seen.tabs, short = list => list.map(item => [own['shelf/Stock.java'].split('\n')[item.line - 1].slice(item.column - 1, item.endColumn - 1), item.line, item.type, ...item.note ? [item.note] : []]);
  assert.deepEqual(tab.title, [{ text: 'Migrate Type of field ' }, { text: 'names', isStrong: true }, { text: ' from \'ArrayList\' to \'Collection\'' }]);
  assert.deepEqual(tab.rows.map(row => [row.name, row.where, row.icon, tab.rows.find(other => other.key === row.parent)?.name]), [['names', 'of shelf.Stock', 'symbol-field', undefined], ['getNames()', 'of shelf.Stock', 'symbol-method', 'names'], ['mine', 'of shelf.Stock.name()', 'symbol-variable', 'getNames()']]);
  assert.deepEqual(short(tab.rows.map(row => ({ ...row.at, type: 'at' }))), [['names', 7, 'at'], ['getNames', 20, 'at'], ['mine', 25, 'at']]);
  assert.deepEqual(tab.rows.map(row => short(row.places)), [[], [['names', 21, 'Value read']], [['getNames()', 25, 'Unclassified']]]);
  assert.deepEqual(short(tab.rows[0].conflicts), [['names', 26, 'Unclassified', '\'names\' doesn\'t go from \'ArrayList<String>\' to \'Collection<String>\'.']]);
  assert.deepEqual(tab.actions.map(item => [item.label, !!item.command]), [['Migrate', true], ['Cancel', false], ['Rerun Type Migration', true]]);
  assert.deepEqual(changedLines(own, await project.go([tab.rows[2].key])), ['shelf/Stock.java', '+import java.util.Collection;', '-    private ArrayList<String> names = new ArrayList<>();', '+    private Collection<String> names = new ArrayList<>();', '-    ArrayList<String> getNames() {', '+    Collection<String> getNames() {']);
});

test('a migration can be asked for again with the same type', async t => {
  const project = classProject(t, at('shelf/Stock.java', 'copy = count')); await project.run('typeMigration', values => ({ ...values, type: 'long', preview: true }));
  const again = project.seen.tabs[0].actions[2]; assert.deepEqual(project.seen.tabs[0].rows[0].places, []);
  const after = await project.execute(again.command, again.args, values => { assert.equal(values.type, 'long'); return { ...values, type: 'java.lang.Integer' }; });
  assert.deepEqual(changedLines(own, after), ['shelf/Stock.java', '-        int copy = count;', '+        Integer copy = count;']);
});

test('places without a type of their own say what to do', async t => {
  for (const [file, caret, from] of [['shelf/Stock.java', 'package', 0], ['shelf/Stock.java', 'println', 0], ['shelf/Stock.java', 'class Stock', 7], ['shelf/Odd.java', 'many[]', 0], ['shelf/Odd.java', 'left', 0]]) {
    const project = classProject(t, at(file, caret, from)); assert.equal(await project.run('typeMigration'), undefined); assert.equal(project.seen.windows.length, 0, caret); assert.equal(project.seen.hints.length, 1, caret);
  }
});

test('usages of a class become usages of its interface where that is enough', async t => {
  const project = classProject(t, at('shelf/Pupil.java', 'class Pupil', 7)), after = await project.run('useInterface', (values, request) => {
    assert.equal(request.title, 'Use Interface Where Possible'); assert.equal(request.width, 314); assert.equal(request.focus, 'type'); const [label, list, box] = flat(request.items);
    assert.equal(label.text, 'Change usages of shelf.Pupil to:'); assert.deepEqual(list.options.map(item => item.label), ['shelf.Named', 'java.lang.Object']); assert.equal(values.type, 'shelf.Named'); assert.deepEqual([box.label, values.tested], ['Use interface/superclass in instanceof', false]); return values;
  });
  assert.deepEqual(changedLines(own, after), ['school/Room.java', '+import shelf.Named;', '-    private Pupil first = new Pupil();', '+    private Named first = new Pupil();', '-    String greet(Pupil pupil) {', '+    String greet(Named pupil) {', '-    String both(List<Pupil> all, Object other) {', '-        Pupil mine = first;', '+    String both(List<Named> all, Object other) {', '+        Named mine = first;']);
  // With instanceof, and the box is remembered.
  assert.ok(changedLines(own, await project.run('useInterface', values => ({ ...values, tested: true }))).some(line => line.includes('instanceof Named'))); await project.run('useInterface', values => { assert.equal(values.tested, true); return undefined; });
  // The preview: what is left out stays.
  await project.run('useInterface', values => ({ ...values, tested: false, preview: true })); const [tab] = project.seen.tabs; assert.deepEqual([tab.name, tab.detail, tab.places.length], ['Pupil', 'of shelf', 4]);
  assert.deepEqual([...new Set(tab.places.map(item => item.type))].sort(), ['Field declaration', 'Local variable declaration', 'Method parameter declaration', 'Type parameter']);
  assert.deepEqual(changedLines(own, await project.go(tab.places.filter(item => item.type !== 'Method parameter declaration'))), ['school/Room.java', '+import shelf.Named;', '-    String greet(Pupil pupil) {', '+    String greet(Named pupil) {']);
});

test('a class without such usages says so', async t => {
  const project = classProject(t, at('shelf/Odd.java', 'class Alone', 7)); assert.equal(await project.run('useInterface', (values, request) => { assert.deepEqual(flat(request.items)[1].options.map(item => item.label), ['java.lang.Object']); return values; }), undefined); assert.deepEqual(project.seen.hints, ['No usage of \'Alone\' can become \'Object\'.']);
});
