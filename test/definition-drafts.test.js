'use strict';

// The changes that Rename leaves in the tabs of definitions (docs/desktop-05800-rename-usages.md): they wait there for Submit as if somebody had written them, also where no tab was open.
const test = require('node:test');
const assert = require('node:assert/strict');
const { definitionHost } = require('./helpers/definition-host');

/** Definitions of a server whose texts are kept in `server`. given(name) is what a tab takes, and now(name, draft) what Rename hands over. `life.isAlive`: whether the data source is still the same. */
function desk(t) {
  const host = definitionHost(t), server = new Map(), sent = [], life = { isAlive: true }, fired = [], decorator = host.providers.get('decorations');
  decorator.onDidChangeFileDecorations(uri => fired.push(String(uri)));
  const baseOf = name => ({ name, kind: 'function', text: server.get(name) });
  const given = name => ({ key: `jdbc:p:${name}_1`, source: 'books', object: { schema: 'public', name, kind: 'function' }, alive: () => life.isAlive, openData() {}, read: async () => ({ text: server.get(name), at: 0, base: baseOf(name), dialect: 'postgresql' }),
    migration: { id: 'p', plan: (_, draft) => ({ preview: draft }), submit: async (base, draft) => { sent.push([base.text, draft]); server.set(name, draft); return baseOf(name); }, toConsole() {}, open() {} } });
  const put = (name, draft) => host.app.keepDraft(given(name), { text: server.get(name), base: baseOf(name), dialect: 'postgresql', draft });
  return { ...host, server, sent, life, fired, given, put, color: uri => decorator.provideFileDecoration(uri), draftOf: name => host.app.draftOf(given(name)), open: name => host.app.openSourceDefinition(given(name)), document: () => host.vscode.window.activeTextEditor.document };
}

test('a draft waits for its tab, which opens with it', async t => {
  const at = desk(t); at.server.set('one', 'select old'); assert.equal(at.app.hasDrafts(), false); assert.equal(at.draftOf('one'), undefined);
  at.put('one', 'select new');
  assert.equal(at.tabs.length, 0, 'nothing is opened'); assert.equal(at.app.hasDrafts(), true); assert.equal(at.draftOf('two'), undefined);
  const uri = at.draftOf('one'); assert.equal(uri.path, '/Database/books/public/routines/one'); assert.deepEqual([at.color(uri).color.id, at.color(uri).tooltip], ['charts.blue', 'Not submitted']); assert.deepEqual(at.fired, [String(uri)]);
  await at.open('one'); assert.equal(String(at.document().uri), String(uri)); assert.equal(at.document().getText(), 'select new'); assert.equal(at.document().isDirty, false, 'closing the window asks nothing'); assert.equal(at.state.enabled, true, 'it can be submitted');
});

test('Submit sends the draft, and Roll back gives the text of the server; both take the colour away', async t => {
  const at = desk(t); for (const name of ['one', 'two']) { at.server.set(name, 'select old'); at.put(name, `select new ${name}`); }
  await at.open('one'); const one = at.document().uri; at.state.review = ({ preview }) => ({ text: preview }); await at.run('submit');
  assert.deepEqual([at.errors, at.sent], [[], [['select old', 'select new one']]]); assert.equal(at.color(one), undefined); assert.equal(at.draftOf('one'), undefined); assert.equal(at.fired.at(-1), String(one));
  await at.open('two'); const two = at.document().uri; assert.ok(at.color(two)); await at.run('rollback');
  assert.equal(at.document().getText(), 'select old'); assert.equal(at.color(two), undefined); assert.equal(at.sent.length, 1); assert.equal(at.app.hasDrafts(), false);
});

test('a tab that is open without changes shows the draft, and one with changes keeps its own', async t => {
  const at = desk(t); for (const name of ['one', 'two']) at.server.set(name, 'select old');
  await at.open('one'); const document = at.document(); at.server.set('one', 'select old, more'); at.put('one', 'select new, more');
  assert.equal(document.getText(), 'select new, more'); assert.equal(at.state.enabled, true); assert.equal(at.tabs.length, 1);
  await at.run('rollback'); assert.equal(document.getText(), 'select old, more', 'the text of the server of now');
  await at.open('two'); at.document().change('select mine'); assert.ok(at.color(at.document().uri));
  assert.throws(() => at.put('two', 'select new')); assert.equal(at.document().getText(), 'select mine');
});

test('a draft whose tab was closed is still there', async t => {
  const at = desk(t); at.server.set('one', 'select old'); at.put('one', 'select new'); await at.open('one'); const uri = at.document().uri; at.document().close();
  assert.equal(String(at.draftOf('one')), String(uri)); await at.open('one'); assert.equal(at.document().getText(), 'select new');
});

test('many drafts leave room for the definitions that are opened, and there is an end to them', async t => {
  const at = desk(t); for (let index = 0; index < 300; index++) at.server.set(`f${index}`, 'select old');
  for (let index = 0; index < 256; index++) at.put(`f${index}`, 'select new');
  assert.throws(() => at.put('f256', 'select new'), /Submit or roll back/u);
  for (let index = 257; index < 280; index++) await at.open(`f${index}`);
  assert.equal(at.document().getText(), 'select old'); assert.equal(at.app.hasDrafts(), true); assert.ok(at.draftOf('f0')); assert.ok(at.draftOf('f255'));
});

test('nothing is kept for a source that is gone, or an object that is only shown', t => {
  const at = desk(t); at.server.set('one', 'select old'); at.life.isAlive = false; assert.throws(() => at.put('one', 'select new'), /cannot be changed here/u);
  at.life.isAlive = true; assert.throws(() => at.app.keepDraft({ ...at.given('one'), migration: undefined }, { text: 'select old', base: { text: 'select old' }, dialect: 'postgresql', draft: 'x' }), /cannot be changed here/u);
  assert.throws(() => at.app.keepDraft(at.given('one'), { text: 'select old', dialect: 'postgresql', draft: 'x' }), /cannot be changed here/u); assert.equal(at.app.hasDrafts(), false);
  at.put('one', 'select new'); const uri = at.draftOf('one'); at.life.isAlive = false; assert.equal(at.draftOf('one'), undefined); assert.equal(at.color(uri), undefined);
});
