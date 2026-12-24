'use strict';

// The postfix templates while they are typed (src/java/postfix-templates.js): the same ones with command completion on and off, however
// fast the letters come, and the names they give to new variables. The providers are the real ones; helpers/java-command-editor.js plays
// the editor. The last part types into the list of the pinned Code OSS: ROCKETBRAIN_CODEOSS_SOURCE names a checkout of it.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createIntroduce } = require('../src/java/introduce-vscode');
const { postfixTemplates, receiverAt } = require('../src/java/postfix-templates');
const { Position } = require('./helpers/fake-document');
const { commandEditor } = require('./helpers/java-command-editor');
const { openJava, withEvents } = require('./helpers/java-list-editor');
const { loadList, smallPage } = require('./helpers/suggest-list-page');

const OFF = { 'rocketbrain.java.commandCompletion': false }, APART = { 'rocketbrain.java.postfixAsCommands': false };
const wrapped = code => `class Crate {\n    private String label = "a";\n    private int size;\n\n    void fill(int more, boolean isFull) {\n        ${code}\n    }\n}\n`;
/** What the compiler says of the expressions at a place, and the engine of the members behind a dot. */
const KNOWN = { 'label.length()': 'int', 'label.trim()': 'String', 'more > 1': 'boolean', more: 'int', isFull: 'boolean', label: 'String' };
const types = (before, at) => Object.entries(KNOWN).filter(([code]) => before.endsWith(code)).map(([code, type]) => ({ start: at - code.length, end: at, type })), members = before => /label(?:\.trim\(\))?$/u.test(before) ? ['charAt', 'isEmpty', 'length', 'trim'] : [];

// ---- what the provider answers

const DOT = { triggerKind: 1, triggerCharacter: '.' }, BY_HAND = { triggerKind: 0 }, AGAIN = { triggerKind: 2 };
/** Lets everything go on that waits for no clock. */
const settle = async () => { for (let round = 0; round < 3; round++) await new Promise(done => { setImmediate(done); }); };
/** The templates of an editor that tells of its text and its caret, as the host does. */
function typing(marked, more = {}) {
  const page = commandEditor(marked, { types, ...more }), events = withEvents(page), provider = page.providers[1].provider, caret = () => page.editor.selection.active;
  return Object.assign(page, {
    events, caret,
    /** Asks as the editor does. `rows` is there when it was answered; cancel() takes the question back. */
    ask(context) { const stops = [], found = { cancel: () => { for (const run of stops) run(); } }; void provider.provideCompletionItems(page.document, caret(), { onCancellationRequested: run => { stops.push(run); return { dispose() {} }; } }, context).then(rows => { found.rows = rows.map(page.name); found.items = rows; }); return found; },
    /** A key: the text changes first and the caret follows. */
    async key(sign) { const { line, character } = caret(); page.type(sign); events.changed(); events.moved(new Position(line, character + sign.length)); await settle(); }
  });
}
/** What is listed when the letter is there already. */
const listedAt = async (marked, settings) => { const page = typing(marked, { settings }), asked = page.ask(AGAIN); await settle(); return asked.rows; };

test('behind a primitive value the answer to the dot waits for the first letter when the commands are off', async () => {
  for (const code of ['more.|', 'more.|;', 'size = Math.max(label.length().|, 2);', 'if (more > 1.|) { }', 'isFull.|', '5.|']) for (const settings of [OFF, { ...OFF, ...APART }]) {
    const page = typing(wrapped(code), { settings }), asked = page.ask(DOT); await settle(); assert.equal(asked.rows, undefined, `${code}: nothing is shown before a letter`);
    await page.key('c'); assert.equal(page.events.count(), 0, code);
    // The editor filters the answer by the letters, so it has the rows of every letter.
    const all = []; for (const letter of 'abcdefghijklmnopqrstuvwxyz') all.push(...await listedAt(wrapped(code.replace('|', `${letter}|`)), settings)); assert.ok(all.includes('par') && all.includes('cast'), code); assert.deepEqual(asked.rows, all.toSorted(), code);
  }
  // A row writes the same, whether its list was made before the letter or behind it.
  const page = typing(wrapped('more.|;'), { settings: OFF }), asked = page.ask(DOT); await settle(); await page.key('f'); const later = page.ask(AGAIN); await settle(); const shape = ({ insertText, additionalTextEdits, range, filterText }) => ({ text: insertText.value, edits: additionalTextEdits.map(edit => [edit.range.start.character, edit.range.end.character, edit.newText]), range: [range.start.character, range.end.character], filterText });
  assert.deepEqual(later.rows, ['field', 'fori', 'forr']); assert.deepEqual(shape(later.items[1]), { ...shape(asked.items[asked.rows.indexOf('fori')]), range: [13, 15] }); assert.deepEqual(shape(asked.items[asked.rows.indexOf('fori')]).range, [13, 14], 'the letters are added by the editor');
});

test('the wait for a letter ends with everything else, and leaves nobody listening', async () => {
  const other = { uri: { toString: () => 'file:///p/B.java' }, getText: () => 'class B {}' };
  const ends = {
    'a semicolon': page => page.key(';'), 'a blank': page => page.key(' '), 'a digit': page => page.key('1'), 'the second dot': page => page.key('.'), 'several signs at once': page => page.key('f()'),
    'a change somewhere else': page => { page.document.set(`// note\n${page.document.getText()}`); page.events.changed(); }, 'the dot goes away': page => { const { line, character } = page.caret(); page.document.set(page.document.getText().replace('more.', 'more')); page.events.changed(); page.events.moved(new Position(line, character - 1)); },
    'the caret goes away': page => page.events.moved(new Position(0, 0)), 'something is selected': page => page.events.moved(page.caret(), new Position(5, 8)), 'the editor takes the question back': (page, asked) => asked.cancel(), 'the extension ends': page => page.templates.dispose()
  };
  for (const [name, happens] of Object.entries(ends)) {
    const page = typing(wrapped('more.|'), { settings: OFF }), asked = page.ask(DOT); await settle(); assert.ok(page.events.count() > 0, name);
    // The caret that follows the dot, and another document, are nothing new.
    page.events.moved(page.caret()); page.events.changed(other); await settle(); assert.equal(asked.rows, undefined, name);
    await happens(page, asked); await settle(); assert.deepEqual([asked.rows, page.events.count()], [[], 0], name);
  }
  // Only one place is waited at.
  const page = typing(wrapped('more.|'), { settings: OFF }), first = page.ask(DOT); await settle(); const count = page.events.count(), second = page.ask(DOT); await settle(); assert.deepEqual([first.rows, second.rows, page.events.count()], [[], undefined, count]); await page.key('f'); assert.ok(second.rows.includes('fori'));
});

test('letters that came before the compiler answered count as well', async () => {
  let answer; const page = typing(wrapped('more.|'), { settings: OFF, types: async (...asked) => { await new Promise(done => { answer = done; }); return types(...asked); } }), asked = page.ask(DOT);
  await settle(); await page.key('f'); await page.key('o'); assert.equal(asked.rows, undefined); answer(); await settle(); assert.ok(asked.rows.includes('fori') && asked.rows.includes('field')); assert.equal(page.events.count(), 0);
});

test('nothing else is held back', async () => {
  for (const [code, settings, row] of [['label.|', OFF, 'sout'], ['label.trim().|;', OFF, 'field'], ['more.|', {}, 'fori'], ['more..|', {}, 'fori'], ['label.|', APART, 'sout']]) { const page = typing(wrapped(code), { settings }), asked = page.ask(DOT); await settle(); assert.ok(asked.rows?.includes(row), code); assert.equal(page.events.count(), 0, code); }
  // Where no template fits there is nothing to wait for, and Tab asks for what is there now.
  const none = typing(wrapped('more.|'), { settings: { ...OFF, 'rocketbrain.java.postfixCompletion': false } }), asked = none.ask(DOT); await settle(); assert.deepEqual([asked.rows, none.events.count()], [[], 0]);
  const tab = typing(wrapped('more.|'), { settings: OFF }); assert.equal(await Promise.race([tab.commands.get('rocketbrain.java.postfix.expand')(), settle().then(() => 'waits')]), false); assert.equal(tab.events.count(), 0);
});

test('a list that is open or was asked for by hand is made anew at a letter that a template has', async () => {
  // The commands behind a dot stand there at once, and after Ctrl+Space the editor says that there is nothing.
  const anew = [['hideSuggestWidget'], ['editor.action.triggerSuggest', { auto: true }]], ran = page => page.ran.map(([id, , ...rest]) => [id, ...rest]);
  for (const [settings, context] of [[APART, DOT], [APART, BY_HAND], [OFF, BY_HAND]]) {
    const name = `${JSON.stringify(settings)} ${context.triggerKind}`, page = typing(wrapped('more.|'), { settings }), asked = page.ask(context); await settle(); assert.deepEqual(asked.rows, [], name);
    await page.key('f'); assert.deepEqual([ran(page), page.events.count()], [anew, 0], name); const next = page.ask(BY_HAND); await settle(); assert.deepEqual(next.rows, ['field', 'fori', 'forr'], name); await page.key('o'); assert.equal(page.ran.length, 2, 'once');
    for (const sign of ['x', ';', ' ']) { const still = typing(wrapped('more.|'), { settings }); still.ask(context); await settle(); await still.key(sign); assert.deepEqual([still.ran, still.events.count()], [[], 0], `${name} ${sign}`); }
    const away = typing(wrapped('more.|'), { settings }); away.ask(context); await settle(); away.vscode.window.activeTextEditor = undefined; await away.key('f'); assert.deepEqual(away.ran, [], name);
  }
});

test('a value has the same templates with command completion on and off', async () => {
  const letters = [...'abcdefghijklmnopqrstuvwxyz'], all = async (code, settings) => { const rows = new Set(); for (const letter of letters) for (const row of await listedAt(wrapped(code.replace('|', `${letter}|`)), settings)) rows.add(row); return [...rows]; };
  for (const [code, some] of [['more.|', ['arg', 'field', 'fori', 'opt', 'switch', 'var']], ['more.|;', ['arg', 'opt', 'var']], ['isFull.|', ['arg', 'assert', 'if', 'opt']], ['size = Math.max(label.length().|, 2);', ['arg', 'field', 'opt', 'switch', 'var']], ['size = more.| / 2;', ['arg', 'opt', 'var']], ['if (isFull.|) { }', ['not', 'var']], ['5.|', ['arg', 'fori', 'opt']], ['label.|', ['format', 'try', 'var']], ['size = Math.max(label.|, "b");', ['format', 'switch', 'var']]]) {
    const rows = await all(code, {}); for (const key of some) assert.ok(rows.includes(key), `${code} ${key}`); assert.equal(rows.includes('switch'), !code.includes('/') && !code.startsWith('i'), code); for (const settings of [OFF, APART]) assert.deepEqual(await all(code, settings), rows, `${code} ${JSON.stringify(settings)}`);
  }
  // Inside of a statement the variable is made by Introduce Variable, from the list and by Tab.
  for (const settings of [{}, OFF]) {
    const code = 'size = Math.max(label.length().var|, 2);', left = wrapped('size = Math.max([label.length()], 2);'), page = commandEditor(wrapped(code), { settings, types }), tab = commandEditor(wrapped(code), { settings, types }); assert.equal(await page.take('var'), left); assert.equal(await tab.commands.get('rocketbrain.java.postfix.expand')(), true); assert.equal(tab.marks(), left);
    for (const { ran } of [page, tab]) assert.deepEqual(ran.map(([id, text]) => [id, text]), [['rocketbrain.java.extractVariable', 'label.length()']]);
  }
});

test('a name that is being declared has no template whatever the setting is', async () => {
  for (const code of ['int more.f| = 2;', 'int more.p| = 2;', 'for (int more.c| = 0; ; ) { }', 'String label.f| = "a";']) for (const settings of [{}, OFF, APART]) assert.deepEqual(await listedAt(wrapped(code), settings), [], `${code} ${JSON.stringify(settings)}`);
});

// ---- the names of new variables

/** The variable of a template at the caret of a class. */
function named(marked, key, known) {
  const text = marked.replace('|', `.${key}`), at = marked.indexOf('|') + key.length + 1, place = receiverAt(text, at), found = postfixTemplates(text, at, { types: [{ start: place.inner, end: place.dot, type: known }] }).find(item => item.key === key);
  assert.ok(found, `${key}\n${marked}`); return /\$\{1:([^}]*)\}/u.exec(found.body)[1];
}
const inside = (statements, { head = 'void fill(int more)', own = '', type = 'class Crate' } = {}) => `${type} {\n    ${own}\n    ${head} {\n        ${statements}\n    }\n}\n`;

test('a new variable has the name of what is called, and counts on only where a variable has it', () => {
  // The call is no variable, and neither is a member behind a dot, a method, or a variable of another method.
  for (const [statements, more] of [['label.trim()|'], ['label.trim()|;'], ['label.trim();\n        label.trim()|'], ['other.trim = 1; label.trim()|'], ['run(String::trim); label.trim()|'], ['label.trim()|', { own: 'void other() { String trim = ""; }' }], ['label.trim()|', { own: 'void other(int trim) { }' }], ['label.trim()|', { own: 'String trim() { return ""; }' }], ['label.trim()|', { own: '// trim' }]]) assert.equal(named(inside(statements, more), 'var', 'String'), 'trim', `${statements} ${JSON.stringify(more)}`);
  assert.equal(named(inside('label.strip()|'), 'var', 'String'), 'strip'); assert.equal(named(inside('label.length()|'), 'var', 'int'), 'length');
  // A local variable, also one that comes later, a parameter, a field, one of a class around, and a part of a record.
  for (const [statements, more] of [['String trim = ""; label.trim()|'], ['label.trim()|;\n        String trim = "";'], ['label.trim()|', { head: 'void fill(String trim)' }], ['label.trim()|', { own: 'String trim;' }], ['label.trim()|', { own: 'int first, trim = 2;' }], ['new Object() { void run() {\n        label.trim()|;\n        } };', { own: 'String trim;' }], ['class Small { void run() {\n        label.trim()|;\n        } }', { own: 'String trim;' }], ['label.trim()|', { type: 'record Crate(String label, int trim)' }], ['run(trim -> {\n        label.trim()|;\n        });'], ['for (String trim : all) {\n        label.trim()|;\n        }'], ['try {\n        label.trim()|;\n        } catch (Exception trim) { }']]) assert.equal(named(inside(statements, more), 'var', 'String'), 'trim1', `${statements} ${JSON.stringify(more)}`);
  assert.equal(named(inside('String trim = "", trim1 = ""; label.trim()|'), 'var', 'String'), 'trim2');
  // What a variable is made of has a name already.
  assert.equal(named(inside('label|', { own: 'String label;' }), 'var', 'String'), 'label1'); assert.equal(named(inside('more|'), 'var', 'int'), 'more1');
});

test('the variables of the loops are named by the same rule', () => {
  const loop = 'for (int i = 0; i < 2; i++) { }'; for (const key of ['fori', 'forr']) { assert.equal(named(inside('more|'), key, 'int'), 'i'); assert.equal(named(inside('more|', { own: `void other() { ${loop} }` }), key, 'int'), 'i'); assert.equal(named(inside('more|', { own: 'int i;' }), key, 'int'), 'i1'); assert.equal(named(inside(loop.replace('{ }', '{\n        more|;\n        }')), key, 'int'), 'i1'); }
  for (const key of ['for', 'iter']) { assert.equal(named(inside('parts|', { own: 'void part() { } void other(String part) { }' }), key, 'String[]'), 'part'); assert.equal(named(inside('parts|', { head: 'void fill(String part)' }), key, 'String[]'), 'part1'); }
});

test('Introduce Variable gives the same name', async () => {
  for (const own of ['', 'void other() { String trim = ""; }', 'String trim() { return ""; }']) for (const [call, type] of [['label.trim()', 'String'], ['label.length()', 'int'], ['other.getCount()', 'int']]) {
    const text = inside(`${call};`, { own }), start = text.indexOf(`${call};\n    }`), after = `${text.slice(0, start)}${type} value = ${text.slice(start)}`;
    const introduce = createIntroduce({ engine: async () => undefined, textAfter: async () => ({ name: 'value', near: start, after, plan: { files: [] } }) }), made = await introduce.make('variable', { text, uri: { toString: () => 'file:///p/A.java' } }, [start, start + call.length], {});
    assert.equal(named(inside(`${call}|;`, { own }), 'var', type), made.name, `${own} ${call}`);
  }
});

test('Tab behind the letters writes the declaration with that name', async () => {
  const tab = async code => { const page = commandEditor(wrapped(code), { types }); assert.equal(await page.commands.get('rocketbrain.java.postfix.expand')(), true, code); return page.marks(); };
  assert.equal(await tab('label.trim().var|'), wrapped('String [trim] = label.trim();')); assert.equal(await tab('label.length().var|;'), wrapped('int [length] = label.length();')); assert.equal(await tab('String trim = "";\n        label.trim().var|'), wrapped('String trim = "";\n        String [trim1] = label.trim();'));
});

// ---- typed into the list of Code OSS

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
let ready; const sources = () => ready ??= (async () => ({ frame: smallPage(), list: await loadList(checkout, true) }))();
/** The sources are read first: they need the clock that the tests hold. */
async function opened(t) { const { frame, list } = await sources(); t.mock.timers.enable({ apis: ['setTimeout', 'Date'] }); return (code, more) => openJava(list, frame, wrapped(code), time => t.mock.timers.tick(time), { types, members, ...more }); }

test('the templates of a primitive value are listed at any speed, with the commands on and off', real, async t => {
  const open = await opened(t), WAITS = [20, 400, 1500];
  for (const [code, signs, rows] of [['more|', '.fori', ['fori']], ['more|', '.field', ['field']], ['more|', '.sout', ['sout', 'soutv']], ['size = Math.max(label.length()|, 2);', '.field', ['field']], ['label|', '.field', ['field']]]) for (const gap of [60, 900]) for (const isQuick of [true, false]) for (const settings of [{}, OFF]) for (const wait of WAITS) {
    const page = open(code, { settings, isQuick, lag: 15, wait: { types: wait, members: 20, offers: wait } }); await page.keys(signs, gap); await page.pass(1700); assert.deepEqual(page.listed(), rows, `${code}${signs} ${gap} ${isQuick} ${wait} ${JSON.stringify(settings)}`); assert.equal(page.listeners(), 0);
  }
});

test('before a letter the list stays closed behind a primitive value, and nobody is left waiting', real, async t => {
  const open = await opened(t);
  for (const signs of ['.;', '. ', '.1', '.)']) { const page = open('more|', { settings: OFF, wait: { types: 20 } }); page.type(signs[0]); await page.pass(300); assert.deepEqual([page.listed(), page.isEmpty()], [undefined, false], signs); page.type(signs[1]); await page.pass(300); assert.deepEqual([page.listed(), page.isEmpty(), page.controller.model.state, page.listeners()], [undefined, false, 0, 0], signs); assert.ok(page.asked.every(one => one.isDone), signs); }
  // The dot goes away and comes again.
  const page = open('more|', { settings: OFF, wait: { types: 20 } }); page.type('.'); await page.pass(100); page.erase(); await page.pass(100); page.type('.'); await page.pass(100); assert.equal(page.listed(), undefined); page.type('f'); await page.pass(100); assert.deepEqual(page.listed(), ['field', 'fori', 'forr']);
});

test('a dot behind a word ends the list of that word, though a package fits the word with the dot', real, async t => {
  // The letters of "more." stand in that order in moon.rise.over: the list of the word stayed open with it, and Enter wrote it over the variable.
  const open = await opened(t), more = { isQuick: true, words: word => word ? ['moon.rise.over', 'more'] : [], members: () => [], wait: { types: 20, members: 20 } };
  for (const settings of [OFF, { ...OFF, ...APART }]) for (const gap of [60, 140, 300]) {
    const page = open('int half = |', { ...more, settings }), name = `${gap} ${JSON.stringify(settings)}`; await page.keys('more', gap); await page.pass(300); assert.ok(page.listed().includes('moon.rise.over'), name);
    page.type('.'); for (let time = 0; time < 600; time += 20) { assert.equal(page.state(), 'hidden', `${name} after ${time}`); await page.pass(20); }
    const before = page.text(); page.accept(); assert.equal(page.text(), before, 'no row is chosen that Enter could write');
    await page.keys('fie', gap); await page.pass(300); assert.deepEqual(page.listed(), ['field'], name);
  }
  const page = open('more|', { ...more, settings: OFF }); page.controller.triggerSuggest(); await page.pass(100); assert.ok(page.listed().includes('more')); page.type('.'); await page.pass(100); assert.equal(page.state(), 'hidden', 'and one that Ctrl+Space opened');
});

test('Enter writes the template that was typed behind a primitive value', real, async t => {
  const open = await opened(t);
  for (const [code, signs, wanted] of [['more|', '.fori', 'for (int [i] = 0; i < more; i++) {\n            \n        }'], ['more|;', '.var', 'int [more1] = more;'], ['label.trim()|', '.var', 'String [trim] = label.trim();'], ['int a = more| / 2;', '.par', 'int a = (more)| / 2;'], ['int a = more|;', '.arg', 'int a = |(more);']]) for (const settings of [OFF, APART, ...signs === '.var' ? [] : [{}]]) {
    // With the commands on the command that introduces a variable stands in front of the template.
    const page = open(code, { settings, wait: { types: 100, members: 20, offers: 100 } }); await page.keys(signs, 60); await page.pass(600); assert.equal(page.listed()?.[0], signs.slice(1), `${code}${signs}`); assert.equal(await page.take(), wrapped(wanted), `${code}${signs} ${JSON.stringify(settings)}`);
  }
  const page = open('size = Math.max(label.length()|, 2);', { settings: OFF, wait: { types: 100, members: 20 } }); await page.keys('.field', 60); await page.pass(600); await page.take(); assert.deepEqual(page.java.ran.map(([id, text]) => [id, text]), [['rocketbrain.java.extractField', 'label.length()']]);
});

test('after Ctrl+Space and behind the commands the templates come with the letter', real, async t => {
  const open = await opened(t);
  { const page = open('more.|', { settings: OFF, wait: { types: 100 } }); page.controller.triggerSuggest(); await page.pass(500); assert.deepEqual([page.listed(), page.isEmpty()], [undefined, true]); await page.keys('fo', 300); assert.deepEqual(page.listed(), ['fori', 'forr']); assert.equal(page.listeners(), 0); }
  // The commands don't wait for a letter, and letters that no template has leave them as they are.
  const page = open('more|', { settings: APART, wait: { types: 100, offers: 100 } }); page.type('.'); await page.pass(900); const commands = page.listed(); assert.ok(commands.includes('Go to members') && !commands.includes('field')); await page.keys('fi', 300); assert.ok(page.listed().includes('field')); assert.equal(page.listeners(), 0);
  const other = open('more|', { settings: APART, wait: { types: 100, offers: 100 } }); other.type('.'); await other.pass(900); await other.keys('g', 300); assert.ok(other.listed().includes('Go to members')); assert.deepEqual(other.java.ran, []);
});
