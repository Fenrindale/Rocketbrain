'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { classProject } = require('./helpers/class-project');
const { innerMovePlaces } = require('../src/java/inner-class-move-vscode');

const owner = 'shop/Invoice.java', caller = 'shop/Cashier.java', destination = 'shop/Line.java';
const files = {
  [owner]: `package shop;
public class Invoice {
    int total;
    public class Line {
        private final int value;
        public Line(int value) { this.value = value; }
        public int amount() { return Invoice.this.total + value; }
    }
    public Line line() { return new Line(5); }
}
`,
  [caller]: `package shop;
public class Cashier {
    public static Invoice.Line item(Invoice invoice) { return invoice.new Line(10); }
}
`
};
const made = `package shop;
public class Line {
    private final Invoice invoice;
    private final int value;
    public Line(Invoice invoice, int value) { this.invoice = invoice; this.value = value; }
    public int amount() { return invoice.total + value; }
}
`;
const spans = text => [...text.matchAll(/(?:Invoice\.)?Line(?= (?:line|item)|\((?:5|10)\))/gu)]
  .map(match => ({ start: match.index, end: match.index + match[0].length, symbol: '__rbType' }));
function project(t, extra = {}) {
  const p = classProject(t, { file: owner, own: { ...files, ...extra }, caret: 'class Line', from: 7 });
  const uri = name => p.row(name).resourceUri.toString();
  const samples = Object.entries(files).map(([name, text]) => ({ uri: uri(name), text }));
  const callers = Object.fromEntries(samples.map(item => [item.uri, { spans: spans(item.text) }]));
  const history = [];
  const plan = { id: 'first', newUri: uri(destination), documents: [{ created: true, uri: uri(destination), after: made }] };
  p.java.prepareInnerClassMove = async options => {
    history.push('prepare');
    assert.equal(options.document, p.editor.document);
    assert.equal(options.document.offsetAt(options.position), files[owner].indexOf('Line'));
    assert.equal(options.includeReferences, true);
    return { ...plan, places: innerMovePlaces({ callers, name: 'Line' }, samples) };
  };
  p.java.refactoring = { apply: async id => { history.push('apply:' + id); return { state: 'applied' }; } };
  return { ...p, history, plan, callers, samples, uri };
}
const accept = change => values => ({ ...values, ...change });
test('F6 goes straight to Move Inner to Upper Level and checks the outer parameter', async t => {
  const p = project(t);
  await p.run('move', async (values, form, check) => {
    assert.equal(form.title, 'Move Inner to Upper Level');
    assert.equal(values.name, 'Line'); assert.equal(values.package, 'shop');
    assert.equal(values.outer, true); assert.equal(values.parameter, 'invoice');
    assert.ok(!(await check(values)).block);
    const off = await check({ ...values, outer: false });
    assert.ok(off.block && off.off.includes('parameter'));
    for (const change of [{ parameter: 'other' }, { name: 'Else' }, { package: 'other' }, { texts: true }, { comments: true }]) {
      assert.ok((await check({ ...values, ...change })).block);
    }
  });
  assert.deepEqual(p.seen.windows.map(w => w.title), ['Move Inner to Upper Level']);
  assert.deepEqual(p.history, []);
});

test('Preview groups the four compiler references and forwards exactly one checked plan', async t => {
  const p = project(t);
  await p.run('move', accept({ preview: true, open: true }));
  assert.deepEqual(p.history, ['prepare']);
  const tab = p.seen.tabs[0];
  assert.equal(tab.caption, 'Class to be moved');
  assert.equal(tab.detail, 'in Invoice of shop');
  assert.match(tab.heading, /4 references in 2 files/u);
  assert.deepEqual(tab.places.map(item => item.type).sort(), ['Method return type', 'Method return type', 'New instance creation', 'New instance creation']);
  await p.go(); await p.go();
  assert.deepEqual(p.history, ['prepare', 'apply:first']);
  assert.deepEqual(p.seen.shown, [destination]);
});

test('direct Refactor preserves the compiler and classpath checks without opening a new editor by default', async t => {
  const p = project(t);
  await p.run('move', accept());
  assert.deepEqual(p.history, ['prepare', 'apply:first']);
  assert.equal(p.seen.tabs.length, 0);
  assert.deepEqual(p.seen.shown, []);
});

for (const reason of ['occupied', 'changed file', 'trust', 'excluded use', 'version', 'dirty file']) {
  test(`inner class with receiver refuses ${reason} after Preview`, async t => {
    const p = project(t);
    await p.run('move', accept({ preview: true, open: true }));
    assert.equal(p.seen.tabs.length, 1);
    if (reason === 'occupied') fs.writeFileSync(p.row(destination).resourceUri.fsPath, 'keep');
    if (reason === 'changed file') fs.appendFileSync(p.row(owner).resourceUri.fsPath, '\n');
    if (reason === 'trust') p.vscode.workspace.isTrusted = false;
    if (reason === 'version') p.editor.document.version++;
    if (reason === 'dirty file') p.editor.document.isDirty = true;
    await p.go(reason === 'excluded use' ? [p.seen.tabs[0].places[0]] : []);
    assert.deepEqual(p.history, ['prepare']); assert.deepEqual(p.seen.shown, []);
    assert.ok(p.seen.hints.length);
  });
}

for (const reason of ['unavailable engine', 'conflict', 'different name', 'different file', 'failed apply', 'analysis invalidated']) {
  test(`inner class with receiver does not open an unverified result: ${reason}`, async t => {
    const p = project(t);
    if (reason === 'unavailable engine') delete p.java.prepareInnerClassMove;
    if (reason === 'conflict') p.java.prepareInnerClassMove = async () => { throw Error('The outer field is private.'); };
    if (reason === 'different name') p.plan.documents[0].after = made.replaceAll('invoice', 'other');
    if (reason === 'different file') p.plan.newUri = p.uri('shop/Other.java');
    if (reason === 'failed apply') p.java.refactoring.apply = async () => ({ state: 'rejected' });
    if (reason === 'analysis invalidated') p.java.refactoring.apply = async () => { throw Error('The classpath changed.'); };
    await p.run('move', accept({ open: true }));
    assert.ok(p.seen.hints.length); assert.deepEqual(p.seen.shown, []);
    assert.ok(!p.history.includes('apply:first'));
  });
}

test('compiler type spans end at the class name, ignore the class body and reject stale positions', t => {
  const { callers, samples, uri } = project(t);
  callers[uri(owner)].spans.push({ start: 0, end: 4, symbol: '' }, { start: 3, end: 4, symbol: '__rbConstruction' });
  const places = innerMovePlaces({ callers, name: 'Line' }, samples);
  assert.equal(places.length, 4);
  assert.ok(places.every(item => item.range.end.character - item.range.start.character === 4));
  callers[uri(caller)].spans[0].end--;
  assert.throws(() => innerMovePlaces({ callers, name: 'Line' }, samples), /reference/u);
});
