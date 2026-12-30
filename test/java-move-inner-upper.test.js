'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { classProject } = require('./helpers/class-project');

const order = 'shop/Order.java', parcel = 'shop/Parcel.java', store = 'shop/Store.java', counter = 'counter/Counter.java';
const body = `/** Ships with the order. */
public final class Parcel {
    private final List<String> labels;

    public Parcel(List<String> labels) {
        this.labels = labels;
    }

    public int size() {
        return labels.size();
    }
}`;
const before = {
  [order]: `package shop;

import java.util.List;

public class Order {
    private Parcel parcel;

${body.replace('public final', 'public static final').replace(/^(?=.)/gmu, '    ')}
}
`,
  [store]: 'package shop;\n\nimport java.util.List;\n\npublic class Store {\n    public Order.Parcel one() {\n        return new Order.Parcel(List.of("book"));\n    }\n}\n',
  [counter]: 'package counter;\n\nimport shop.Order;\n\npublic class Counter {\n    Order.Parcel box;\n\n    public int count(Order.Parcel item) {\n        return item.size();\n    }\n}\n'
};
const project = (t, more) => classProject(t, { file: order, own: { ...before, ...more }, caret: 'class Parcel', from: 8 });
const upper = v => ({ ...v, what: 'upper' }), accept = values => v => ({ ...v, ...values });
const move = (p, changes) => p.run('move', upper, accept(changes));

test('static nested class: F6 offers the two moves, then asks for a top-level class', async t => {
  const p = project(t);
  await p.run('move', upper, async (values, form, check) => {
    assert.equal(form.title, 'Move Inner to Upper Level');
    assert.equal(form.width, 440); assert.equal(form.focus, 'name');
    assert.equal(values.name, 'Parcel'); assert.equal(values.package, 'shop');
    for (const id of ['outer', 'parameter']) assert.ok(form.items.find(item => item.id === id).off);
    assert.equal(values.outer, false);
    assert.ok(!values.comments && !values.texts && !values.open);
    assert.ok(!(await check(values)).block);
    for (const change of [{ name: '' }, { name: 'Other' }, { package: 'outside' }, { package: '' }]) {
      assert.ok((await check({ ...values, ...change })).block);
    }
  });
  assert.deepEqual(p.seen.windows.map(form => form.title), ['Select Refactoring', 'Move Inner to Upper Level']);
  assert.equal(p.currentFiles(), undefined);
});

test('Move Inner to Upper Level preserves JavaDoc, imports, constructor and callers with one edit', async t => {
  const p = project(t), after = await move(p, { open: true });
  assert.ok(after, p.seen.hints.join('; '));
  assert.equal(after[parcel], `package shop;\n\nimport java.util.List;\n\n${body}\n`);
  assert.equal(after[order], 'package shop;\n\npublic class Order {\n    private Parcel parcel;\n}\n');
  assert.equal(after[store], before[store].replaceAll('Order.Parcel', 'Parcel'));
  assert.equal(after[counter], before[counter].replace('import shop.Order;', 'import shop.Parcel;').replaceAll('Order.Parcel', 'Parcel'));
  assert.deepEqual(p.seen.shown, [parcel]);
});

test('static move preserves used owner imports, generic types, static member imports and CRLF', async t => {
  const p = project(t, {
    [order]: 'package shop;\r\n\r\npublic class Order {\r\n\tpublic static class Parcel<T> {\r\n\t\tpublic static final int SIZE = 1;\r\n\t}\r\n}\r\n',
    [store]: 'package shop;\nclass Store { shop.Order.Parcel<String> item; }\n',
    [counter]: 'package counter;\n\nimport shop.Order;\nimport static shop.Order.Parcel.SIZE;\n\nclass Counter { Order a; Order.Parcel<String> b; int c = SIZE; }\n'
  });
  const result = await move(p);
  assert.ok(result, p.seen.hints.join('; '));
  assert.match(result[parcel], /public class Parcel<T> \{\r\n\tpublic static final int SIZE/u);
  assert.doesNotMatch(result[parcel], /(?<!\r)\n/u);
  assert.match(result[counter], /import shop\.Order;\nimport shop\.Parcel;/u);
  assert.match(result[counter], /import static shop\.Parcel\.SIZE;/u);
  assert.match(result[counter], /Order a; Parcel<String> b/u);
  assert.match(result[store], /Parcel<String> item/u);
  assert.deepEqual(p.seen.shown, []);
});

test('an explicit nested import and an import missed by the engine move with their class', async t => {
  const p = project(t, {
    [order]: before[order].replace('private final', 'public static final int MAX = 2;\n        private final'),
    [counter]: 'package counter;\nimport shop.Order.Parcel;\nimport static shop.Order.Parcel.MAX;\nclass Counter { Parcel p; int i = MAX; }\n'
  });
  const find = p.java.navigationLocations;
  p.java.navigationLocations = async (...args) => (await find(...args)).filter(item => !item.uri.endsWith('Counter.java') || item.range.start.line > 2);
  const result = await move(p);
  assert.equal(result[counter], 'package counter;\nimport shop.Parcel;\nimport static shop.Parcel.MAX;\nclass Counter { Parcel p; int i = MAX; }\n');
});

test('preview includes optional non-code occurrences and respects their exclusion even in the new file', async t => {
  const p = project(t, { [order]: before[order].replace('Ships', 'shop.Order.Parcel ships'), 'notes.txt': '"shop.Order.Parcel"\n' });
  await move(p, { comments: true, texts: true });
  const tab = p.seen.tabs[0]; assert.ok(tab?.caption.includes('shop'), p.seen.hints.join('; '));
  const words = tab.places.filter(item => item.nonCode); assert.equal(words.length, 2);
  const result = await p.go(words.filter(item => item.uri.endsWith('Order.java')));
  assert.match(result[parcel], /shop\.Order\.Parcel ships/u);
  assert.equal(result['notes.txt'], '"shop.Parcel"\n'); assert.equal(await p.go(), undefined);
});

test('an excluded code reference cancels the entire move', async t => {
  const p = project(t);
  await move(p, { preview: true });
  const tab = p.seen.tabs[0];
  assert.ok(tab.places.some(item => item.uri.endsWith('Store.java')));
  assert.equal(await p.go([tab.places[0]]), undefined); assert.ok(p.seen.hints.length);
});

for (const [reason, files] of Object.entries({
  'a file with the same name': { [parcel]: 'package shop; public class Parcel {}' },
  'a second declaration elsewhere in the package': { 'shop/More.java': 'package shop; class Parcel {}' },
  'an owner field dependency': { [order]: before[order].replace('private Parcel', 'static int limit;\n    private Parcel').replace('return labels.size()', 'return limit') },
  'a private nested class': { [order]: before[order].replace('public static final', 'private static final') },
  'an outside access to a private nested member': { [order]: before[order].replace('private Parcel parcel;', 'private Parcel parcel;\n    int count() { return parcel.labels.size(); }') },
  'a conflicting caller type': { [counter]: before[counter].replace('import shop.Order;', 'import other.Parcel;\nimport shop.Order;') },
  'a missing closing brace': { [order]: before[order].slice(0, -2) },
  'a wildcard import of the enclosing type': { [counter]: before[counter].replace('import shop.Order;', 'import shop.Order;\nimport shop.Order.*;') },
  'an enclosing type with an inherited name': { [order]: before[order].replace('class Order {', 'class Order extends Base {') }
})) test(`upper level move refuses ${reason}`, async t => {
  const p = project(t, files);
  assert.equal(await move(p), undefined);
  assert.ok(p.seen.hints.length || p.seen.states.at(-1)?.error);
});

for (const reason of ['new file', 'new caller', 'trust', 'unsaved caller', 'replaced owner', 'changed caller']) {
  test(`upper level move checks ${reason} again on Refactor after Preview`, async t => {
    const p = project(t);
    await move(p, { preview: true });
    assert.equal(p.seen.tabs.length, 1);
    const file = name => p.row(name).resourceUri.fsPath;
    if (reason === 'new file') fs.writeFileSync(file(parcel), 'keep');
    if (reason === 'new caller') fs.writeFileSync(file('shop/Extra.java'), 'package shop; class Extra { Order.Parcel p; }');
    if (reason === 'trust') p.vscode.workspace.isTrusted = false;
    if (reason === 'unsaved caller') p.vscode.workspace.textDocuments.push({ uri: p.row(store).resourceUri, isDirty: true, getText: () => before[store] });
    if (reason === 'replaced owner') { fs.renameSync(file(order), file(order) + '.old'); fs.writeFileSync(file(order), before[order]); }
    if (reason === 'changed caller') fs.appendFileSync(file(counter), ' ');
    assert.equal(await p.go(), undefined); assert.ok(p.seen.hints.length);
    if (reason === 'new file') assert.equal(fs.readFileSync(file(parcel), 'utf8'), 'keep');
  });
}

test('the engine must account for qualified code references', async t => {
  const p = project(t), find = p.java.navigationLocations;
  p.java.navigationLocations = async (...args) => (await find(...args)).filter(item => !item.uri.endsWith('Store.java'));
  assert.equal(await move(p), undefined); assert.match(p.seen.hints.at(-1), /Store\.java/u);
});

test('a top-level class cannot shadow a type imported on demand in its package', async t => {
  const p = project(t, { 'shop/Old.java': 'package shop;\nimport previous.*;\nclass Old { Parcel other; }\n' });
  const find = p.java.navigationLocations;
  p.java.navigationLocations = async (...args) => (await find(...args)).filter(item => !item.uri.endsWith('/Old.java'));
  assert.equal(await move(p), undefined);
  assert.match(p.seen.hints.at(-1), /Old\.java/u);
});

test('a different class explicitly imported under the same name stays unchanged', async t => {
  const old = 'shop/Old.java', text = 'package shop;\nimport previous.Parcel;\nclass Old { Parcel other; }\n';
  const p = project(t, { [old]: text });
  const find = p.java.navigationLocations;
  p.java.navigationLocations = async (...args) => (await find(...args)).filter(item => !item.uri.endsWith('/Old.java'));
  const result = await move(p);
  assert.equal(result[old], text);
});

test('a valid Java nested class with a reserved Windows device name cannot become a file', async t => {
  const p = classProject(t, { file: order, own: { [order]: 'package shop; public class Order { static class CON {} }' }, caret: 'class CON', from: 7 });
  assert.equal(await move(p), undefined); assert.match(p.seen.hints.at(-1), /file name/u);
});

test('added caller during a direct move is checked just before file creation', async t => {
  const p = project(t), find = p.vscode.workspace.findFiles;
  let searched = false;
  p.vscode.workspace.findFiles = async (...args) => {
    const result = await find(...args);
    if (!searched && args[0] === '**/*.java') {
      searched = true;
      fs.writeFileSync(p.row('shop/Extra.java').resourceUri.fsPath, 'package shop; class Extra { Order.Parcel p; }');
    }
    return result;
  };
  assert.equal(await move(p), undefined); assert.ok(searched && p.seen.hints.length);
});
