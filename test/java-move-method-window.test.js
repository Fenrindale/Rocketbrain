'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { classProject } = require('./helpers/class-project');
const { inspectInstanceMove, instanceMoveReferences } = require('../src/java/move-instance');

const source = 'shop/Source.java', target = 'shop/Target.java';
const owner = `package shop;
public final class Source {
    public int total(Target target, int value) {
        return target.base() + value;
    }
    public int run() {
        return total(new Target(), 40);
    }
}
`;
const field = owner.replace('public int total(Target target, ', 'private final Target target = new Target();\n    public int total(')
  .replace('total(new Target(), 40)', 'total(40)');
const other = 'package shop;\npublic final class Target { public int base() { return 2; } }\n';
const reply = changes => values => ({ ...values, ...changes });
function project(t, text = owner, extra = {}) {
  const p = classProject(t, { own: { [source]: text, [target]: other, ...extra }, file: source, caret: 'total(', from: 1 });
  const history = [], plan = { id: 'prepared' };
  p.java.memberMove = { prepareInstance: async (doc, range, to, options) => {
    history.push('prepare');
    assert.equal(doc, p.editor.document);
    assert.equal(doc.offsetAt(range.start), text.indexOf('total'));
    assert.equal(to.uri.toString(), p.row(target).resourceUri.toString());
    assert.equal(options.targetParameter, 'target');
    assert.equal(options.includeReferences, true);
    const model = inspectInstanceMove(text, doc.uri.toString(), to.getText(), to.uri.toString(), doc.offsetAt(range.start), options.targetParameter);
    return {
      memberMove: { kind: 'instance-method', member: 'total', targetParameter: 'target', source: 'shop.Source', destination: 'shop.Target',
        receiverKind: text === field ? 'field' : 'parameter' }, places: instanceMoveReferences(model), ...plan
    };
  } };
  p.java.refactoring = { apply: async id => { history.push('apply:' + id); return { state: 'applied' }; } };
  return { ...p, plan, history };
}

test('F6 on a method shows its instance expression and Escalate; Cancel never prepares a change', async t => {
  const p = project(t);
  await p.run('move');
  assert.deepEqual(p.seen.windows.map(w => w.title), ['Move Instance Method']);
  const form = p.seen.windows[0], [list, visibility] = form.items[1].items;
  assert.equal(form.width, 440);
  assert.equal(form.focus, list.id);
  assert.deepEqual(list.options.map(c => c.label), ['Target target']);
  assert.equal(list.value, list.options[0].id);
  assert.equal(visibility.items[0].value, 'escalate');
  assert.deepEqual(visibility.items[0].options.map(choice => choice.label), ['Escalate', 'Private', 'Package local', 'Protected', 'Public']);
  assert.ok(!form.foot.on);
  assert.deepEqual(p.history, []);
});

for (const [kind, text] of [['parameter', owner], ['field', field]]) {
  test(`Preview uses the verified ${kind} access and method invocation, once each`, async t => {
    const p = project(t, text);
    await p.run('move', reply({ preview: true, open: true }));
    assert.deepEqual(p.history, ['prepare'], p.seen.hints.join('; '));
    const tab = p.seen.tabs[0];
    assert.match(tab.heading, /2 references in 1 file/u);
    assert.equal(tab.name, 'target');
    assert.equal(tab.also[0].name, 'Target');
    assert.equal(tab.also[0].detail, 'of shop');
    assert.deepEqual(tab.places.map(item => item.type), ['Unclassified', 'Unclassified']);
    assert.deepEqual(tab.places.map(item => text.split('\n')[item.line - 1].slice(item.column - 1, item.endColumn - 1)), ['target', 'total']);
    await p.go(); await p.go();
    assert.deepEqual(p.history, ['prepare', 'apply:prepared']);
    assert.deepEqual(p.seen.shown, [target]);
  });
}
test('Refactor directly uses the reviewed plan and keeps the current editor', async t => {
  const p = project(t);
  await p.run('move', reply());
  assert.deepEqual(p.history, ['prepare', 'apply:prepared'], p.seen.hints.join('; '));
  assert.deepEqual(p.seen.tabs, []);
  assert.deepEqual(p.seen.shown, []);
});

for (const reason of ['owner edited', 'target edited', 'dirty target', 'replaced target', 'excluded reference', 'trust revoked', 'expired plan']) {
  test(`Move Instance Method rejects ${reason} after Preview`, async t => {
    const p = project(t), path = p.row(target).resourceUri.fsPath;
    await p.run('move', reply({ preview: true, open: true }));
    assert.equal(p.seen.tabs.length, 1);
    if (reason === 'owner edited') p.editor.document.version++;
    if (reason === 'target edited') fs.appendFileSync(path, '\n');
    if (reason === 'dirty target') p.vscode.workspace.textDocuments.push({ uri: p.row(target).resourceUri, isDirty: true });
    if (reason === 'replaced target') { fs.renameSync(path, path + '.old'); fs.writeFileSync(path, other); }
    if (reason === 'trust revoked') p.vscode.workspace.isTrusted = false;
    if (reason === 'expired plan') p.java.refactoring.apply = async () => { throw Error('Review expired'); };
    await p.go(reason === 'excluded reference' ? [p.seen.tabs[0].places[1]] : []);
    assert.deepEqual(p.history, ['prepare']);
    assert.deepEqual(p.seen.shown, []);
    assert.ok(p.seen.hints.length);
  });
}
for (const reason of ['shadowed', 'no expression', 'ambiguous type', 'changed during dialog', 'conflict', 'different binding', 'invalid choice', 'unsupported visibility', 'rejected edit']) {
  test(`Move Instance Method does not write on ${reason}`, async t => {
    const text = reason === 'no expression' ? owner.replace('Target target, ', '') :
      reason === 'shadowed' ? field.replace('total(int value)', 'total(int target)') : owner;
    const p = project(t, text, reason === 'ambiguous type' ? { 'duplicate/shop/Target.java': other } : {});
    if (reason === 'conflict') p.java.memberMove.prepareInstance = async () => { throw Error('Conflict'); };
    if (reason === 'different binding') p.plan.memberMove = { member: 'total', targetParameter: 'elsewhere' };
    if (reason === 'rejected edit') p.java.refactoring.apply = async () => ({ state: 'rejected' });
    await p.run('move', values => {
      if (reason === 'changed during dialog') fs.appendFileSync(p.row(target).resourceUri.fsPath, '\n');
      if (reason === 'invalid choice') values.target = 'unknown';
      if (reason === 'unsupported visibility') values.visibility = 'private';
      return { ...values, open: true };
    });
    assert.ok(!p.history.includes('apply:prepared'));
    assert.deepEqual(p.seen.shown, []);
    assert.ok(p.seen.hints.length || p.seen.states.at(-1)?.block);
  });
}
