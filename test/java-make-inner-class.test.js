'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { standsInProject } = require('../src/java/physical-place');
const { classProject } = require('./helpers/class-project');

const source = 'shop/Parcel.java', order = 'shop/Order.java', store = 'shop/Store.java', counter = 'counter/Counter.java';
const sample = {
  [source]: `package shop;

import java.util.List;

/** Ships with the order. */
public final class Parcel {
    private final List<String> labels;

    public Parcel(List<String> labels) {
        this.labels = labels;
    }

    public int size() {
        return labels.size();
    }
}
`,
  [order]: 'package shop;\n\npublic class Order {\n    private Parcel parcel;\n}\n',
  [store]: 'package shop;\n\nimport java.util.List;\n\nclass Store {\n    Parcel one() {\n        return new Parcel(List.of("book"));\n    }\n}\n',
  [counter]: 'package counter;\n\nimport shop.Parcel;\n\npublic class Counter {\n    Parcel box;\n\n    public int count(shop.Parcel item) {\n        return item.size();\n    }\n}\n'
};
const project = (t, files) => classProject(t, { file: source, own: { ...sample, ...files }, caret: 'class Parcel', from: 8 });
const move = changes => values => ({ ...values, target: 'inner', inner: 'shop.Order', ...changes });

const fromRow = (p, { current = () => true, refresh = () => {} } = {}) => {
  const uri = p.row(source).resourceUri;
  return p.files.nesting(uri, sample[source], path.dirname(path.dirname(uri.fsPath)), current, refresh);
};
const answer = (action = 'preview') => ({ action, values: { inner: 'shop.Order', comments: true, texts: true, open: true } });

test('a Project row opens the same preview with six uses in three files even with another editor active', async t => {
  const p = classProject(t, { file: counter, own: sample, caret: 'class Counter', from: 8 });
  let refreshes = 0;
  const run = await fromRow(p, { refresh: () => { refreshes++; } });
  assert.equal(typeof run, 'function');
  await run(answer());
  const [tab] = p.seen.tabs;
  assert.equal(tab.caption, 'Class to be moved to shop.Order');
  assert.match(tab.heading, /6 references in 3 files/u); assert.equal(refreshes, 0);
  const result = await p.go();
  assert.deepEqual(result, await project(t).run('move', move({ open: true })));
  assert.deepEqual(p.seen.shown, [order]); assert.equal(refreshes, 1);
});

test('the nested move from Project also works without an editor or a preview', async t => {
  const p = project(t); p.vscode.window.activeTextEditor = undefined;
  const run = await fromRow(p); await run(answer('refactor'));
  assert.deepEqual(p.currentFiles(), await project(t).run('move', move()));
  assert.deepEqual(p.seen.windows, []);
});

test('a stale source or a replaced file while choosing a destination cancels the Project move', async t => {
  for (const replace of [false, true]) {
    const p = project(t), run = await fromRow(p), file = p.row(source).resourceUri.fsPath;
    if (replace) fs.renameSync(file, file + '.old');
    fs.writeFileSync(file, sample[source] + (replace ? '' : '\n'));
    await run(answer('refactor'));
    assert.ok(p.seen.hints.length); assert.equal(p.currentFiles(), undefined);
  }
});

test('a project that is opened over a junction moves its class, and a file that leads out of it does not', async t => {
  const place = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-link-'))), real = path.join(place, 'real'), link = path.join(place, 'link');
  t.after(() => fs.rmSync(place, { recursive: true, force: true }));
  fs.mkdirSync(path.join(real, 'shop'), { recursive: true }); fs.mkdirSync(path.join(place, 'other')); fs.symlinkSync(real, link, 'junction');
  for (const file of [path.join(real, 'shop/One.java'), path.join(place, 'other/Two.java')]) fs.writeFileSync(file, 'class One {}\n');
  assert.equal(await standsInProject(link, path.join(link, 'shop', 'One.java')), true);
  assert.equal(await standsInProject(real, path.join(real, 'shop', 'One.java')), true);
  assert.equal(await standsInProject(link, path.join(place, 'other', 'Two.java')), false);
  fs.symlinkSync(path.join(place, 'other'), path.join(real, 'away'), 'junction');
  assert.equal(await standsInProject(link, path.join(link, 'away', 'Two.java')), false);
});

test('the project source root must still belong to the selection when accepting the preview', async t => {
  const p = project(t);
  let current = true;
  const run = await fromRow(p, { current: () => current });
  await run(answer()); current = false;
  assert.equal(await p.go(), undefined); assert.ok(p.seen.hints.length);
});

test('F6 Move: Make inner class of puts a static nested class at the end and qualifies external uses', async t => {
  const p = project(t);
  const result = await p.run('move', move({ open: true }));
  assert.ok(result, p.seen.hints.join('\n'));
  assert.deepEqual(Object.keys(result).sort(), [counter, order, store]);
  assert.equal(result[order], `package shop;

import java.util.List;

public class Order {
    private Parcel parcel;

    /** Ships with the order. */
    public static final class Parcel {
        private final List<String> labels;

        public Parcel(List<String> labels) {
            this.labels = labels;
        }

        public int size() {
            return labels.size();
        }
    }
}
`);
  assert.equal(result[store], sample[store].replaceAll('Parcel', 'Order.Parcel'));
  assert.equal(result[counter], sample[counter].replace('import shop.Parcel;', 'import shop.Order;').replace('Parcel box', 'Order.Parcel box').replace('shop.Parcel item', 'Order.Parcel item'));
  assert.deepEqual(p.seen.shown, [order]);
});

test('the Move dialog keeps the two destinations separate and validates a unique sibling class', async t => {
  const p = project(t);
  await p.run('move', async (values, request, check) => {
    const inner = request.items.find(row => row.id === 'target').options.find(row => row.id === 'inner');
    assert.ok(!inner.off && inner.beside.chooseClass);
    assert.equal(values.target, 'package');
    assert.deepEqual((await check(values)).off, ['inner']);
    for (const name of ['', 'shop.Parcel', 'unknown', 'counter.Counter', 'shop.Missing', 'shop.Order.Inner']) {
      const state = await check(move({ inner: name })(values));
      assert.ok(state.block, name); assert.ok(state.off.includes('package'));
    }
    const state = await check(move({ package: 'bad.' })(values));
    assert.equal(state.block, false);
    assert.ok(state.off.includes('package') && !state.off.includes('inner'));
  });
  assert.deepEqual(p.seen.tabs, []);
});

test('imports already present, nested and static imports, self references and CRLF survive the move', async t => {
  const p = project(t, {
    [source]: 'package shop;\npublic class Parcel {\n    public static int CODE;\n    public static class Tag {}\n    public shop.Parcel next() { return this; }\n}\n',
    [order]: 'package shop;\r\n\r\nimport shop.Parcel;\r\n\r\npublic class Order {\r\n\tshop.Parcel p;\r\n}\r\n',
    [counter]: 'package counter;\nimport shop.Order;\nimport shop.Parcel;\nimport shop.Parcel.Tag;\nimport static shop.Parcel.CODE;\nclass Counter { Parcel p; Order order; Tag tag; int code = CODE; }\n'
  });
  const result = await p.run('move', move());
  assert.ok(result);
  assert.doesNotMatch(result[order], /(?<!\r)\n|import shop|shop\.Parcel/u);
  assert.match(result[order], /\tParcel p;\r\n\r\n\tpublic static class Parcel/u);
  assert.match(result[order], /public Parcel next\(\)/u);
  assert.equal(result[counter], 'package counter;\nimport shop.Order;\nimport shop.Order.Parcel.Tag;\nimport static shop.Order.Parcel.CODE;\nclass Counter { Order.Parcel p; Order order; Tag tag; int code = CODE; }\n');
});

test('preview applies changes once and respects exclusions in comments, including the moved body', async t => {
  const p = project(t, { [source]: sample[source].replace('Ships', 'shop.Parcel ships'), [store]: sample[store] + '// shop.Parcel\n' });
  assert.equal(await p.run('move', move()), undefined);
  const tab = p.seen.tabs[0];
  assert.ok(tab?.caption.includes('shop.Order'));
  const words = tab.places.filter(place => place.nonCode);
  assert.equal(words.length, 2);
  const result = await p.go(words.filter(place => place.uri.endsWith('Parcel.java')));
  assert.match(result[order], /shop\.Parcel ships/u);
  assert.match(result[store], /\/\/ shop\.Order\.Parcel/u);
  assert.equal(await p.go(), undefined);
  const q = project(t, { [source]: sample[source].replace('Ships', 'shop.Parcel ships') });
  assert.equal(await q.run('move', move()), undefined);
  assert.match((await q.go())[order], /shop\.Order\.Parcel ships/u);
});

test('an excluded code use cannot be left pointing at a removed top-level class', async t => {
  const p = project(t);
  await p.run('move', move({ preview: true }));
  const use = p.seen.tabs[0]?.places.find(item => item.uri.endsWith('Store.java'));
  assert.ok(use); assert.equal(await p.go([use]), undefined); assert.ok(p.seen.hints.length);
});

test('a missing engine reference never leaves a caller behind', async t => {
  const p = project(t);
  const refs = p.java.navigationLocations;
  p.java.navigationLocations = async (...args) => (await refs(...args)).filter(item => !item.uri.endsWith('Store.java'));
  assert.equal(await p.run('move', move()), undefined);
  assert.match(p.seen.hints[0], /Store\.java/u);
});

test('a new caller written during preview invalidates the move', async t => {
  const p = project(t);
  await p.run('move', move({ preview: true }));
  fs.writeFileSync(p.row('shop/New.java').resourceUri.fsPath, 'package shop; class New { Parcel p; }\n');
  assert.equal(await p.go(), undefined); assert.ok(p.seen.hints.length);
});

test('imports of static members can be the only spelling of the old class in a file', async t => {
  const p = project(t, {
    [source]: sample[source].replace('private final', 'public static final int CODE = 1;\n    private final'),
    [counter]: 'package counter;\nimport static shop.Parcel.CODE;\nclass Counter { int code = CODE; }\n'
  });
  const refs = p.java.navigationLocations;
  p.java.navigationLocations = async (...args) => (await refs(...args)).filter(item => !item.uri.endsWith('Counter.java'));
  const result = await p.run('move', move());
  assert.match(result[counter], /import static shop\.Order\.Parcel\.CODE;/u);
});

test('a class with type parameters keeps them and matching types in other packages stay untouched', async t => {
  const other = 'other/Parcel.java';
  const p = project(t, {
    [source]: sample[source].replace('class Parcel', 'class Parcel<T>'),
    [other]: 'package other;\npublic class Parcel { Parcel a; }\n',
    [store]: 'package shop;\nclass Store { Parcel<String> x; other.Parcel y; }\n'
  });
  const refs = p.java.navigationLocations;
  p.java.navigationLocations = async (...args) => (await refs(...args)).filter(item => !item.uri.endsWith('other/Parcel.java') &&
    !(item.uri.endsWith('Store.java') && item.range.start.character > 30));
  const result = await p.run('move', move());
  assert.match(result[order], /public static final class Parcel<T>/u);
  assert.match(result[store], /Order\.Parcel<String> x; other\.Parcel y;/u);
  assert.equal(result[other], 'package other;\npublic class Parcel { Parcel a; }\n');
});

for (const [label, files] of Object.entries({
  'a second type': { [source]: sample[source] + 'class Other {}\n' },
  'a detached comment': { [source]: sample[source] + '// keep me\n' },
  'a file header': { [source]: '// license\n' + sample[source] },
  'an incomplete declaration': { [source]: sample[source].slice(0, -2) },
  'a nested class with the same name': { [order]: 'package shop; public class Order { class Parcel {} }\n' },
  'a conflicting import': { [order]: 'package shop; import java.awt.List; public class Order { List list; }\n' },
  'a second import of Order from another package': { [counter]: 'package counter; import other.Order; import shop.Parcel; class Counter { Parcel p; }\n' },
  'an interface destination': { [order]: 'package shop; public interface Order {}\n' },
  'a package-private destination used from another package': { [order]: 'package shop; class Order {}\n' },
  'a subclass destination': { [order]: 'package shop; public class Order extends Parcel {}\n' }
})) test(`Make inner class of refuses ${label}`, async t => {
  const p = project(t, files);
  assert.equal(await p.run('move', move()), undefined);
  assert.ok(p.seen.hints.length || p.seen.states.at(-1)?.error);
  assert.equal(p.seen.tabs.length, 0);
});

for (const change of ['source', 'destination', 'caller', 'dirty', 'trust', 'version', 'replacement']) {
  test(`the move checks ${change} again after preview before removing the file`, async t => {
    const p = project(t);
    assert.equal(await p.run('move', move({ preview: true })), undefined);
    assert.equal(p.seen.tabs.length, 1);
    if (change === 'trust') p.vscode.workspace.isTrusted = false;
    else if (change === 'dirty') p.editor.document.isDirty = true;
    else if (change === 'version') p.editor.document.version++;
    else if (change === 'replacement') {
      const file = p.row(source).resourceUri.fsPath;
      fs.renameSync(file, file + '.old'); fs.writeFileSync(file, sample[source]);
    } else fs.appendFileSync(p.row({ source, destination: order, caller: counter }[change]).resourceUri.fsPath, '// another writer\n');
    assert.equal(await p.go(), undefined); assert.ok(p.seen.hints.length);
  });
}
