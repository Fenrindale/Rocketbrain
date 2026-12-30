'use strict';

// The list of commands behind two dots in a Java editor, and what a chosen row does (src/java/command-completion-vscode.js). The providers
// are the real ones; helpers/java-command-editor.js plays the editor.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');
const { helpers } = require('../desktop/command-completion-list.cjs');
const { readBundledEngine } = require('../src/java/bundled-engine');
const { COMMAND, asksForCommands } = require('../src/java/command-completion-vscode');
const { opensNoList } = require('../src/java/completion-list');
const { NOT_DONE, plainAnswers } = require('../src/java/engine-client');
const { registerJavaEditing } = require('../src/java/editing-vscode');
const { LiveInspector } = require('../src/inspections/java-inspector');
const { Selection, commandEditor } = require('./helpers/java-command-editor');
const { Position } = require('./helpers/fake-document');

const wrapped = (code, own = '') => `package shop;\n\npublic class Crate {\n    private int weight;\n${own}\n    int fill(int more, String label) {\n        ${code}\n    }\n}\n`;
const ids = page => page.ran.map(([id]) => id.replace(/^rocketbrain\./u, ''));
const commandsOf = rows => rows.filter(item => item.sortText.startsWith('~~command:')), templatesOf = rows => rows.filter(item => item.sortText.startsWith('~~postfix:')).map(item => item.label.label);
/** What the compiler says of the expressions at a place, by their text. */
const typesOf = known => (before, at) => Object.entries(known).filter(([text]) => before.endsWith(text)).map(([text, type]) => ({ start: at - text.length, end: at, type })).sort((a, b) => b.start - a.start);
const edited = (page, item) => item.additionalTextEdits.map(({ range, newText }) => [page.document.offsetAt(range.start), page.document.offsetAt(range.end), newText]);
/** A test that holds the clock: the waits of the providers end when it lets their time pass, however busy the machine is. */
const holdClock = t => t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
/** Lets everything go on that waits for no clock. */
const settle = () => new Promise(resolve => { setImmediate(resolve); });
/** Lets time pass, in steps that are shorter than any wait of the providers. */
async function pass(t, time) { for (await settle(); time > 0; time -= 5) { t.mock.timers.tick(5); await settle(); } }
/** Asks both providers at the caret and goes on at once: `lists` is there when they have answered. */
function asking(page) { const found = {}, at = page.editor.selection.active; Promise.all(page.providers.map(({ provider }) => provider.provideCompletionItems(page.document, at, {}))).then(lists => { found.lists = lists; }); return found; }

test('two dots list the commands at once, the repairs and intentions first', async () => {
  const offers = [{ title: "Remove 'half'", isProblem: true, edits: [[0, 0, '']] }, { title: 'Split into declaration and assignment', edits: [[0, 0, '']] }, { title: 'Split into declaration and assignment', edits: [[0, 0, '']] }];
  const text = wrapped('int half = more..| / 2;'), page = commandEditor(text, { offers, types: typesOf({ more: 'int' }) }), rows = await page.list(), commands = commandsOf(rows), at = text.indexOf('..|');
  assert.deepEqual(commands.map(page.name), ["Remove 'half'", 'Split into declaration and assignment', 'Add Logpoint', 'Comment with block comment', 'Reformat code', 'Rename', 'Go to declaration', 'Safe delete', 'Type info', 'Extract method', 'Go to members', 'Introduce variable']);
  assert.deepEqual(commands.slice(0, 4).map(item => item.sortText), ['~~command:0000!', '~~command:0001', '~~command:0002', '~~command:0003']); for (const { sortText } of commands) assert.match(sortText, /^~~command:\d{4}!?$/u);
  assert.deepEqual([commands[3].label, commands[0].label], [{ label: 'Comment with block comment', description: '(Ctrl+Shift+/)' }, { label: "Remove 'half'", description: '' }]); assert.deepEqual(page.asked, [wrapped('int half = more / 2;')], 'asked once, for the text without the dots');
  // The dots go away with an edit of their own, which may not touch what is inserted.
  assert.deepEqual(edited(page, commands[3]), [[at, at + 2, '']]); assert.deepEqual([page.document.offsetAt(commands[3].range.start), commands[3].range.end, commands[3].insertText], [at + 2, page.editor.selection.active, '']);
  assert.equal(commands[3].documentation.value, '\n```java:7\nmore\n```\n'); assert.match(commands[5].documentation.value, /^Gives this another name/u); assert.equal(page.lists[0].isIncomplete, true);
  // A logpoint has no window beside the list, also where it is the first row.
  const logged = commandEditor(wrapped('return..| more;')), [top, next] = commandsOf(await logged.list()); assert.deepEqual([page.name(commands[2]), commands[2].documentation, logged.name(top), top.documentation], ['Add Logpoint', undefined, 'Add Logpoint', undefined]); assert.equal(next.documentation.value, '\n```java:7\nreturn\n```\n'); assert.equal(commands[3].command.command, 'rocketbrain.java.completionCommand'); assert.deepEqual(page.providers.map(item => [item.selector, item.signs]), [[{ language: 'java', scheme: 'file' }, ['.']], [{ language: 'java', scheme: 'file' }, ['.']]]);
  assert.deepEqual(templatesOf(rows), ['arg', 'cast', 'field', 'opt', 'par', 'var'], 'the templates stand behind the commands'); assert.ok(rows.indexOf(commands.at(-1)) < rows.findIndex(item => item.sortText.startsWith('~~postfix:')));
});

test('letters behind the dots filter by the name and by the other name', async () => {
  const list = async typed => { const page = commandEditor(wrapped(`int half = more${typed}| / 2;`), { offers: [{ title: 'Split it', edits: [[0, 0, '']] }] }); return commandsOf(await page.list()).map(item => [page.name(item) + (item.label.detail ?? ''), item.filterText]); };
  assert.deepEqual(await list('..ren'), [['Rename', 'rename']]); assert.deepEqual(await list('..extract'), [['Extract method', 'extract method'], ["Introduce variable Tag: 'Extract local variable'", 'Introduce variable Extract local variable']]); assert.deepEqual(await list('..go to d'), [['Go to declaration', 'go to declaration']]); assert.deepEqual(await list('..split'), [['Split it', 'split it']]); assert.deepEqual(await list('..nothing'), []);
  // The order of the list stays while something is typed.
  const page = commandEditor(wrapped("weight++;..surround with 'try| ")), rows = commandsOf(await page.list()); assert.deepEqual(rows.map(page.name), ["Surround with 'try / catch'", "Surround with 'try / catch / finally'", "Surround with 'try / finally'"]); assert.ok(rows.every((item, index) => !index || rows[index - 1].sortText < item.sortText));
  // A quote that the editor closed goes away with the letters.
  const quoted = commandEditor(wrapped("weight++;..'try|'")), [first] = commandsOf(await quoted.list()), at = quoted.document.getText().indexOf('..'); assert.deepEqual([edited(quoted, first), quoted.document.offsetAt(first.range.start), quoted.document.offsetAt(first.range.end)], [[[at, at + 2, '']], at + 2, at + 7]); assert.match(await quoted.take("Surround with 'try / finally'"), /\n {8}try \{\n {12}weight\+\+;\n {8}\} finally \{\n {12}\|\n {8}\}\n/u);
});

test('what is typed after the list was made goes away as well, and nothing before the dots', async () => {
  const surround = code => commandEditor(wrapped(code)), made = head => wrapped(`${head} {\n            weight++;\n        }`);
  // The list stays as it is when the closing quote is typed over the one that the editor had put there. A brace is closed by nobody behind dots: the one of '{ }' is typed.
  assert.equal(await surround("weight++;..surround with 'if|'").take("Surround with 'if'", "'"), made('if (|)')); for (const [code, later] of [['{|', ' }'], ["'{|'", " }'"], ["surround with '{|'", ''], ["'{ |'", '}']]) assert.equal(await surround(`weight++;..${code}`).take("Surround with '{ }'", later), wrapped('{\n            weight++;\n        }|'), code); assert.equal(await surround('weight++;..sur|').take("Surround with 'if'", 'ro'), made('if (|)'));
  // A new word is not asked for again at its first letter, and the closed quote is left to the command.
  for (const [label, sign, head] of [["Surround with 'while'", "'", 'while ([true])'], ["Surround with '{ }'", "'", undefined]]) {
    const page = surround('weight++;..surround with|'), item = (await page.list()).find(row => page.name(row) === label), run = () => page.vscode.commands.executeCommand(item.command.command, ...item.command.arguments);
    page.document.set(wrapped(`weight++;${sign}`)); await run(); assert.equal(page.marks(), head ? made(head) : wrapped('{\n            weight++;\n        }|'), label);
  }
});

test('a quote behind the caret stays where the editor closes none, and a brace everywhere', async () => {
  // The app closes a quote that is typed behind dots and no brace, whatever the setting for brackets says: a brace there was written.
  const braces = settings => commandEditor(wrapped('weight++;..{|}'), { settings }).take("Surround with '{ }'"), quotes = settings => commandEditor(wrapped("weight++;..'try|'"), { settings }).take("Surround with 'try / finally'");
  const block = sign => wrapped(`{\n            weight++;\n        }|${sign}`), guarded = sign => wrapped(`try {\n            weight++;\n        } finally {\n            |\n        }${sign}`);
  for (const value of [undefined, 'languageDefined', 'always', 'beforeWhitespace', 'never']) { assert.equal(await braces({ 'editor.autoClosingBrackets': value }), block('}'), value); assert.equal(await quotes({ 'editor.autoClosingQuotes': value }), guarded(value === 'never' ? "'" : ''), value); }
  // The setting for brackets says nothing of a quote, and a value for Java alone counts in a Java file.
  assert.equal(await quotes({ 'editor.autoClosingBrackets': 'never' }), guarded('')); assert.equal(await quotes({ '[java]': { 'editor.autoClosingQuotes': 'never' } }), guarded("'"));
  assert.equal(await quotes({ 'editor.autoClosingQuotes': 'never', '[java]': { 'editor.autoClosingQuotes': 'languageDefined' } }), guarded('')); assert.equal(await quotes({ '[sql]': { 'editor.autoClosingQuotes': 'never' } }), guarded(''));
  // The row itself ends at the caret then, and the templates ask about the same text as the commands: the inspector hears of it once.
  const page = commandEditor(wrapped("weight++;..'try|'"), { settings: { 'editor.autoClosingQuotes': 'never' } }), [first] = commandsOf(await page.list()); assert.deepEqual(first.range.end, page.editor.selection.active); assert.deepEqual(page.asked, [wrapped("weight++;'")]);
});

test('one dot lists them behind the members, and where there are none', async () => {
  const page = commandEditor(wrapped('int half = label.| / 2;'), { types: typesOf({ label: 'String' }) }), rows = commandsOf(await page.list()); assert.equal(page.lists[0].isIncomplete, false, 'the editor filters them'); assert.deepEqual(rows.slice(0, 2).map(page.name), ['Add Logpoint', 'Comment with block comment']);
  assert.equal(rows.find(item => page.name(item) === 'Introduce variable').filterText, 'Introduce variable Extract local variable', 'the other name is found as well'); page.type('ren'); assert.equal(commandsOf(await page.list()).length, rows.length); assert.match(await page.take('Rename'), /int half = label\| \/ 2;/u);
  for (const code of ['Math.|', 'this.|', 'foo.|(1);']) { const other = commandEditor(wrapped(code)); await other.list(); assert.equal(other.lists[0].isIncomplete, false, code); }
  const statement = commandEditor(wrapped('weight++;.del|')); assert.deepEqual(await statement.labels(), ['Delete element']); assert.equal(statement.lists[0].isIncomplete, true);
});

test('the members wait a tenth of a second for what Alt+Enter has, the commands alone six tenths', async t => {
  holdClock(t); let answer; const late = commandEditor(wrapped('int half = label.| / 2;'), { offers: () => new Promise(resolve => { answer = resolve; }) }), first = asking(late);
  await pass(t, 95); assert.equal(first.lists, undefined); await pass(t, 5); assert.deepEqual([first.lists[0].isIncomplete, late.name(commandsOf(first.lists[0].items)[0])], [true, 'Add Logpoint'], 'the members never wait for long');
  // What comes late is there with the next letter.
  answer([{ title: 'Split it', edits: [[0, 0, '']] }]); await settle(); late.type('s'); assert.equal(late.name(commandsOf(await late.list())[0]), 'Split it'); assert.equal(late.lists[0].isIncomplete, false); assert.equal(late.asked.length, 1);
  const alone = commandEditor(wrapped('int half = more..| / 2;'), { offers: () => new Promise(() => {}) }), second = asking(alone); await pass(t, 595); assert.equal(second.lists, undefined); await pass(t, 5); assert.equal(second.lists[0].isIncomplete, true); assert.ok(commandsOf(second.lists[0].items).length > 5);
});

test('letters that are typed while a list waits do not lose it', async t => {
  holdClock(t); const silent = () => new Promise(() => {}), types = typesOf({ label: 'String', more: 'int' }), slow = (...given) => new Promise(resolve => { setTimeout(() => resolve(types(...given)), 50); }), keys = list => list.map(item => item.label.label);
  // The editor waits for the first answer and asks nobody for such letters. It gets the rows of the place that was asked, and filters them.
  const one = commandEditor(wrapped('int half = label.| / 2;'), { offers: silent, types: slow }), caret = one.document.offsetAt(one.editor.selection.active), first = asking(one); await pass(t, 40); one.type('r'); await pass(t, 60);
  const rename = commandsOf(first.lists[0].items).find(item => one.name(item) === 'Rename'), par = first.lists[1].find(item => item.label.label === 'par'); assert.equal(first.lists[0].isIncomplete, true); assert.ok(keys(first.lists[1]).includes('field'));
  assert.deepEqual([rename, par].map(item => [edited(one, item).at(-1), one.document.offsetAt(item.range.start), one.document.offsetAt(item.range.end)]), [[[caret - 1, caret, ''], caret, caret], [[caret - 6, caret, ''], caret, caret]]);
  // Behind two dots the list says that it is not complete, so the editor asks again with the letters.
  const two = commandEditor(wrapped('foo(label..|);'), { offers: silent, types: slow }), second = asking(two); for (const letter of 'va') { await pass(t, 20); two.type(letter); } await pass(t, 560);
  assert.deepEqual([second.lists[0].isIncomplete, commandsOf(second.lists[0].items).length > 5, keys(second.lists[1]).includes('var')], [true, true, true]); const again = asking(two); await pass(t, 600); assert.deepEqual(commandsOf(again.lists[0].items).map(two.name), ['Introduce variable']);
  // Anything else that happens to the text ends the list: a third dot, a second one behind a name, a dot that goes, a blank behind a name, a change at another place.
  for (const [code, change] of [['int half = more..| / 2;', page => page.type('.')], ['int half = label.| / 2;', page => page.type('.')], ['int half = more..| / 2;', page => page.document.set(page.document.getText().replace('more..', 'more.'))], ['int half = label.| / 2;', page => page.type(' ')], ['int half = more..| / 2;', page => page.document.set(page.document.getText().replace('int more', 'int some'))]]) {
    const page = commandEditor(wrapped(code), { offers: silent, types: slow }), found = asking(page); await pass(t, 20); change(page); await pass(t, 600); assert.deepEqual(found.lists, [undefined, []], code);
  }
  // The text with the letter is read like the one before it: the brace behind the caret is one of the code in both.
  const plain = commandEditor(wrapped('weight++;..{|}'), { offers: silent }), third = asking(plain); await pass(t, 20); plain.type(' '); await pass(t, 600); assert.deepEqual(commandsOf(third.lists[0].items).map(plain.name), ["Surround with '{ }'"]);
});

test('what Alt+Enter has is looked for again when the dots are typed later', async t => {
  let title = 'First'; const page = commandEditor(wrapped('int half = more..| / 2;'), { offers: () => [{ title, edits: [[0, 0, '']] }] }), first = async () => page.name(commandsOf(await page.list())[0]); let now = 1000; t.mock.method(Date, 'now', () => now);
  assert.equal(await first(), 'First'); title = 'Second'; now += 2000; assert.equal(await first(), 'First'); now += 2000; assert.equal(await first(), 'Second'); assert.equal(page.asked.length, 2); title = 'Third'; now += 60_000; page.type('s'); assert.equal(await first(), 'Second', 'letters go on with the same list'); assert.equal(page.asked.length, 2);
});

test('nothing is offered where nothing can be done', async () => {
  const text = wrapped('int half = more..| / 2;'), rows = async (more, change = () => {}) => { const page = commandEditor(text, more); change(page); return (await page.list()).length; }; assert.ok(await rows() > 5);
  assert.equal(await rows({ settings: { 'rocketbrain.java.commandCompletion': false } }), 0); assert.equal(await rows({ isActive: () => false }), 0, 'the mode for databases'); assert.equal(await rows({}, page => { page.vscode.workspace.isTrusted = false; }), 0); assert.equal(await rows({}, page => { page.document.languageId = 'kotlin'; }), 0);
  const commands = async change => { const page = commandEditor(text); change(page); return commandsOf(await page.list()).length; }; assert.equal(await commands(page => { Object.defineProperty(page.editor, 'selections', { value: [page.editor.selection, page.editor.selection] }); }), 0, 'several carets'); assert.equal(await commands(page => { page.vscode.window.activeTextEditor = undefined; }), 0);
  for (const code of ['String s = "more..|";', '// more..|', 'int half = more...|;', 'double half = 2.|;', 'for (int i = 0;..| ;) {}']) assert.equal(commandsOf(await commandEditor(wrapped(code)).list()).length, 0, code);
  // A command that has no value to keep, and an inspector that failed.
  assert.ok(!(await commandEditor(wrapped('fill(1, "a")..|;'), { isVoid: true }).labels()).includes('Introduce variable')); assert.ok((await commandEditor(wrapped('fill(1, "a")..|;')).labels()).includes('Introduce variable')); assert.ok((await commandEditor(text, { offers: () => { throw Error('no'); } }).labels()).includes('Rename'));
});

test('a file with the read-only attribute that is typed in has the commands of any other', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-commands-')), file = path.join(folder, 'A.java'), labels = () => commandEditor(wrapped('int half = more..| / 2;'), { path: file, types: typesOf({ more: 'int' }) }).labels(); fs.writeFileSync(file, 'x');
  try { const free = await labels(); fs.chmodSync(file, 0o444); assert.equal(fs.statSync(file).mode & 0o200, 0); assert.deepEqual(await labels(), free); for (const label of ['Comment with block comment', 'Rename', 'Go to declaration', 'field']) assert.ok(free.includes(label), label); } finally { fs.chmodSync(file, 0o644); fs.rmSync(folder, { recursive: true, force: true }); }
});

test('the postfix templates stay as they are when they are no commands', async () => {
  const types = typesOf({ label: 'String', more: 'int' }), sorts = async (code, settings) => { const page = commandEditor(wrapped(code), { settings, types }); await page.list(); return page.lists[1].map(item => `${item.label.label} ${item.sortText}`); };
  assert.deepEqual((await sorts('foo(label.|);')).slice(0, 2), ['arg ~~postfix:0000', 'cast ~~postfix:0001']);
  for (const key of ['commandCompletion', 'postfixAsCommands']) { const off = { [`rocketbrain.java.${key}`]: false }; assert.deepEqual((await sorts('foo(label.|);', off)).slice(0, 2), ['arg ~000', 'cast ~001'], key); assert.deepEqual(await sorts('foo(label..|);', off), []); assert.deepEqual(await sorts('foo(more.|);', off), []); assert.deepEqual(await sorts('weight++;..|', off), []); }
  // Behind a statement only its template for exceptions is left.
  assert.deepEqual(await sorts('weight++;..|'), ['try ~~postfix:0000']); assert.deepEqual(await sorts('weight++;..tr|'), ['try ~~postfix:0000']); assert.deepEqual(await sorts('weight++;..surround t|'), []); assert.deepEqual(await sorts('if (more > 1) {\n        }..|'), []); assert.deepEqual(await sorts('weight++;..|', { 'rocketbrain.java.postfixDisabled': ['try'] }), []);
  assert.equal(await commandEditor(wrapped('weight++;..|'), { types }).take('try'), wrapped('try {\n            weight++;|\n        } catch (Exception e) {\n            throw new RuntimeException(e);\n        }')); assert.equal(await commandEditor(wrapped('foo(label..pa|);'), { types }).take('par'), wrapped('foo((label)|);'));
  // A call in front of its semicolon has every template of a statement but the one for exceptions. Where the statement ends it has that too.
  const call = typesOf({ 'label.trim()': 'String' }), keys = async code => { const page = commandEditor(wrapped(code), { types: call }); await page.list(); return page.lists[1].map(item => item.label.label); }, whole = ['arg', 'cast', 'castvar', 'field', 'format', 'inst', 'instanceof', 'lambda', 'nn', 'notnull', 'null', 'opt', 'par', 'reqnonnull', 'return', 'serr', 'souf', 'sout', 'soutv', 'switch', 'synchronized', 'var'];
  assert.deepEqual(await keys('label.trim()..|;'), whole); assert.deepEqual(await keys('label.trim().|;'), whole); assert.deepEqual(await keys('label.trim()..|'), [...whole.slice(0, -1), 'try', 'var']); assert.deepEqual(await keys('label.trim().tr|;'), []);
  // Inside of a statement the variable is made by the command.
  const page = commandEditor(wrapped('foo(label..va|);'), { types }); assert.equal(await page.take('var'), wrapped('foo([label]);')); assert.deepEqual(page.ran.map(item => item.slice(0, 2)), [['rocketbrain.java.extractVariable', 'label']]); assert.ok(!(await commandEditor(wrapped('foo(make()..|);'), { types: typesOf({ 'make()': 'void' }) }).labels()).includes('var'));
});

test('the template for a field runs Introduce Field, with and without the list of commands', async () => {
  const types = typesOf({ label: 'String', more: 'int', 'make()': 'void' }), keys = async (code, settings) => { const page = commandEditor(wrapped(code), { settings, types }); await page.list(); return page.lists[1].map(item => item.label.label).filter(key => key === 'field'); };
  for (const [code, settings] of [['foo(label..fi|);'], ['foo(label.fi|);', { 'rocketbrain.java.commandCompletion': false }], ['foo(label.|);', { 'rocketbrain.java.postfixAsCommands': false }]]) {
    const page = commandEditor(wrapped(code), { settings, types }); assert.equal(await page.take('field'), wrapped('foo([label]);'), code); assert.deepEqual(page.ran.map(item => item.slice(0, 2)), [['rocketbrain.java.extractField', 'label']]); assert.equal(page.asked.length, settings?.['rocketbrain.java.commandCompletion'] === false ? 0 : 1, 'the inspector is asked for the commands only');
  }
  assert.deepEqual(await keys('make().trim()..|;'), ['field']); assert.deepEqual(await keys('foo(more..|);'), ['field']); assert.deepEqual(await keys('foo(more.|);', { 'rocketbrain.java.commandCompletion': false }), [], 'a primitive value shows nothing before a letter');
  for (const [code, settings] of [['foo(label..|);', { 'rocketbrain.java.postfixDisabled': ['field'] }], ['make()..|;'], ['weight++;..|'], ['label..| = "";'], ['foo(label..va|);']]) assert.deepEqual(await keys(code, settings), [], code);
});

test('a comment behind the caret hides no row', async () => {
  const types = typesOf({ 'label.trim()': 'String', 'label.length()': 'int', label: 'String' }), lists = async code => { const page = commandEditor(wrapped(code), { types }); await page.list(); return [commandsOf(page.lists[0]?.items ?? []).map(page.name), page.lists[1].map(item => item.label.label)]; };
  // Code that lacks its semicolon ends before a comment as it does at the end of its line.
  const [commands, templates] = await lists('label.trim()..|'); assert.ok(commands.includes("Surround with 'if'") && commands.includes('Introduce variable')); assert.ok(templates.includes('field') && templates.includes('sout'));
  for (const note of [' // note', '// note', ' /* note */', ' /* one */ /* two */ // three', ' /* note\n        goes on */', ' /* open']) assert.deepEqual((await lists(`label.trim()..|${note}`))[0], commands, note);
  // The templates of a statement are there behind a comment that ends on its line. One that goes on keeps those of a value.
  for (const note of [' // note', '// note', ' /* note */', ' /* one */ /* two */ // three']) assert.deepEqual((await lists(`label.trim()..|${note}`))[1], templates, note); assert.deepEqual(await lists('label.trim().| // note'), [commands, templates], 'behind one dot'); assert.deepEqual(await lists('label.trim().| /* note */'), [commands, templates]);
  for (const note of [' /* note\n        goes on */', ' /* open']) { const keys = (await lists(`label.trim()..|${note}`))[1]; assert.ok(keys.includes('field') && keys.includes('var') && !keys.includes('sout'), note); }
  assert.equal(await commandEditor(wrapped('label.trim()..| /* note */'), { types }).take('sout'), wrapped('System.out.println(label.trim());| /* note */'));
  assert.deepEqual(await lists('int size = label.length()..| // note'), await lists('int size = label.length()..|'), 'the slash of a comment divides nothing');
  // The rows work on the code, and the comment stays behind it.
  const field = commandEditor(wrapped('label.trim()..fi| // note'), { types }); assert.equal(await field.take('field'), wrapped('[label.trim()] // note')); assert.deepEqual(field.ran.map(item => item.slice(0, 2)), [['rocketbrain.java.extractField', 'label.trim()']]);
  const tab = commandEditor(wrapped('label.trim().field| /* note */'), { types }); assert.equal(await tab.templates.expand(), true); assert.equal(tab.marks(), wrapped('[label.trim()] /* note */'));
  const variable = commandEditor(wrapped('int size = label.length()..va| // note'), { types }); assert.equal(await variable.take('var'), wrapped('int size = [label.length()] // note')); assert.deepEqual(variable.ran.map(item => item.slice(0, 2)), [['rocketbrain.java.extractVariable', 'label.length()']]);
  assert.equal(await commandEditor(wrapped('label.trim()..| // note')).take("Surround with 'if'"), wrapped('if (|) {\n            label.trim();\n        } // note')); assert.equal(await commandEditor(wrapped('label.trim()..| // note')).take('Comment with block comment'), wrapped('/*label.trim()|*/ // note'));
  assert.equal(await commandEditor(wrapped('label.trim()..| // note').replaceAll('\n', '\r\n')).take("Surround with 'if'"), wrapped('if (|) {\n            label.trim();\n        } // note').replaceAll('\n', '\r\n'), 'with the line ends of Windows');
  // Code that goes on behind the comment is read as it stands, and a line with nothing but a comment is no empty one.
  const [inside] = await lists('label.trim()..| /* note */ .length();'); assert.ok(inside.includes('Introduce variable') && !inside.includes("Surround with 'if'")); assert.deepEqual(await lists('..| // note'), [[], []]);
});

test('capital letters find the rows of the commands as they find the templates', async () => {
  const types = typesOf({ label: 'String' }), keys = async (code, settings) => { const page = commandEditor(wrapped(code), { settings, types }); await page.list(); return page.lists[1].map(item => item.label.label); };
  assert.deepEqual(await keys('foo(label.F|);'), ['field', 'format']); assert.deepEqual(await keys('foo(label..FO|);'), ['format']); assert.deepEqual(await keys('foo(label..VA|);'), ['var']); assert.deepEqual(await keys('weight++;..Tr|'), ['try']);
  assert.deepEqual(await keys('foo(label.FI|);', { 'rocketbrain.java.commandCompletion': false }), ['field']); assert.deepEqual(await keys('foo(label.FX|);'), []);
  // The rows do what they do behind small letters.
  const page = commandEditor(wrapped('foo(label.FI|);'), { types }); assert.equal(await page.take('field'), wrapped('foo([label]);')); assert.deepEqual(page.ran.map(item => item.slice(0, 2)), [['rocketbrain.java.extractField', 'label']]);
  assert.equal(await commandEditor(wrapped('weight++;..TR|'), { types }).take('try'), wrapped('try {\n            weight++;|\n        } catch (Exception e) {\n            throw new RuntimeException(e);\n        }'));
  // Tab wants the key as it is written.
  const tab = commandEditor(wrapped('foo(label.FIELD|);'), { types }); assert.equal(await tab.templates.expand(), false); assert.equal(tab.marks(), wrapped('foo(label.FIELD|);'));
});

test('Tab behind the whole key of the field template starts Introduce Field as its row does', async () => {
  const types = typesOf({ label: 'String' });
  for (const settings of [{}, { 'rocketbrain.java.commandCompletion': false }, { 'rocketbrain.java.commandCompletion': false, 'rocketbrain.java.postfixAsCommands': false }]) {
    const page = commandEditor(wrapped('foo(label.field|);'), { settings, types }); assert.equal(await page.templates.expand(), true); assert.equal(page.marks(), wrapped('foo([label]);')); assert.deepEqual(page.ran.map(item => item.slice(0, 2)), [['rocketbrain.java.extractField', 'label']]);
  }
  const written = commandEditor(wrapped('foo(label.par|);'), { types }); assert.equal(await written.templates.expand(), true); assert.equal(written.marks(), wrapped('foo((label)|);')); assert.deepEqual(written.ran, []);
  for (const [code, settings] of [['foo(label.fie|);'], ['foo(label.field|);', { 'rocketbrain.java.postfixDisabled': ['field'] }], ['foo(label.field|);', { 'rocketbrain.java.postfixCompletion': false }]]) { const page = commandEditor(wrapped(code), { settings, types }); assert.equal(await page.templates.expand(), false, code); assert.equal(page.marks(), wrapped(code)); }
  // The key is gone by then, so a command that fails leaves no room for a tab.
  const fails = () => { throw Error('no'); }, failed = commandEditor(wrapped('foo(label.field|);'), { types, run: { 'rocketbrain.java.extractField': fails, 'rocketbrain.desktop.refactoring.hint': fails } }); assert.equal(await failed.templates.expand(), true); assert.equal(failed.document.getText(), wrapped('foo(label);'));
});

test('a command begins on the code before the dots', async () => {
  const chosen = async (code, label, own) => { const page = commandEditor(wrapped(code, own)), after = await page.take(label); return [ids(page), after]; };
  for (const [label, id] of [['Rename', 'refactoring.rename'], ['Go to declaration', 'goToDeclarationOrUsages'], ['Safe delete', 'java.safeDelete'], ['Go to members', 'java.fileStructure'], ['Add Logpoint', 'editor.debug.action.addLogPoint']]) assert.deepEqual(await chosen('int half = more..| / 2;', label), [[id], wrapped('int half = more| / 2;')], label);
  for (const [label, id] of [['Type info', 'java.typeInfo'], ['Extract method', 'java.extractMethod'], ['Introduce constant', 'java.extractConstant'], ['Introduce field', 'java.extractField'], ['Introduce parameter', 'java.introduceParameter'], ['Introduce variable', 'java.extractVariable']]) assert.deepEqual(await chosen('foo("a"..|, 1);', label), [[id], wrapped('foo(["a"], 1);')], label);
  assert.deepEqual(await chosen('if (more > 1) {\n            weight++;\n        }..|', 'Extract method'), [['java.extractMethod'], wrapped('[if (more > 1) {\n            weight++;\n        }]')]); assert.deepEqual(await chosen('foo(fill(1, "a")..|);', 'Inline'), [['java.inlineMethod'], wrapped('foo(fill|(1, "a"));')], 'on the name of the call');
  const own = '\n    void rest() {\n    }..|\n', done = own.replace('..|', ''); for (const [label, id] of [['Rename', 'refactoring.rename'], ['Change signature', 'java.changeSignature'], ['Move', 'java.moveSelected'], ['Inline', 'java.inlineMethod']]) assert.deepEqual(await chosen('weight++;', label, own), [[id], wrapped('weight++;', done).replace('void rest', 'void rest|')], label);
  const head = async (from, to, label) => { const page = commandEditor(wrapped('weight++;').replace(from, to)); return [await page.take(label), ids(page)]; };
  for (const [label, id] of [['Quick documentation', 'editor.quickDocumentation'], ['Show usages', 'java.showUsagesPopup'], ['Type hierarchy', 'java.typeHierarchy'], ['Copy reference', 'java.copyReference'], ['Copy', 'java.copy'], ['Move', 'java.moveSelected']]) assert.deepEqual(await head('class Crate', 'class Crate..|', label), [wrapped('weight++;').replace('class Crate', 'class Crate|'), [id]], label);
  assert.deepEqual(await head('int more', 'int more..|', 'Change signature'), [wrapped('weight++;').replace('int more', 'int more|'), ['java.changeSignature']], 'with this parameter'); assert.deepEqual(await head('String label', 'String..| label', 'Change signature'), [wrapped('weight++;').replace('int fill', 'int fill|'), ['java.changeSignature']]); assert.deepEqual(await head('int more', 'int more..|', 'Move'), [wrapped('weight++;').replace('int fill', 'int fill|'), ['java.moveSelected']]);
  assert.deepEqual(await chosen('weight++;\n        ..|\n        weight++;', 'Show live templates'), [['liveTemplates.insert'], wrapped('weight++;\n        |\n        weight++;')]); assert.deepEqual((await chosen('weight++;\n        ..|\n        weight++;', 'Optimize imports'))[0], ['desktop.optimizeImports']); assert.deepEqual((await chosen('weight++;', 'Generate \'Getters\'', '    ..|\n')), [[ 'generateMember' ], wrapped('weight++;', '    |\n')]);
});

test('the last thing between commas is deleted without the comment of the one before', async () => {
  for (const [marked, left] of [['enum Kind {\n    ONE, // the first\n    TWO..|\n}\n', 'enum Kind {\n    ONE // the first\n|}\n'], ['enum Kind {\n    ONE, /* the first */ TWO..|;\n}\n', 'enum Kind {\n    ONE /* the first */ |;\n}\n'], ['record Pair(int left, // the left one\n            int right..|) {\n}\n', 'record Pair(int left // the left one\n            |) {\n}\n']]) {
    const page = commandEditor(marked), plain = commandEditor('enum Kind {\n    ONE,\n    TWO..|\n}\n'); assert.equal(await page.take('Delete element'), left, marked); await plain.take('Delete element'); assert.equal(page.undo.length, plain.undo.length, 'in one step, like any other');
  }
});

test('comments, deletions and new statements are written in one step', async () => {
  const chosen = async (code, label, more) => { const page = commandEditor(wrapped(code), more), after = await page.take(label); assert.deepEqual([page.undo.length, page.undo[2]], [3, wrapped(code.replace(/\.\.[^|\n]*\|/u, ''))], 'one Undo comes back to the code without the dots'); return after; };
  assert.equal(await chosen('int half = more..| / 2;', 'Comment with block comment'), wrapped('int half = /*more|*/ / 2;')); assert.equal(await chosen('if (more > 1) {\n        }..line|', 'Comment with line comment'), wrapped('if (more > 1) {\n        }|').replace('        if', '//        if').replace('        }|', '//        }|'));
  assert.equal(await chosen('weight++;..|\n        weight--;', 'Delete element'), wrapped('|weight--;'), 'at the code of the next line'); assert.equal(await chosen('weight++; weight--;..|', 'Delete element'), wrapped('weight++; |'));
  assert.equal(await chosen('weight++;..|', "Surround with 'if'"), wrapped('if (|) {\n            weight++;\n        }')); assert.equal(await chosen('weight++;..{|', "Surround with '{ }'"), wrapped('{\n            weight++;\n        }|')); assert.match(await chosen('weight++;..|', "Surround with 'while'", { options: { tabSize: 2, insertSpaces: true } }), /while \(\[true\]\) \{\n {12}weight/u, 'by the indentation of the code, not by the one of the editor');
  const named = commandEditor(wrapped('weight++;..runn|')); assert.match(await named.take("Surround with 'Runnable'"), /Runnable runnable\| = new Runnable\(\)/u); assert.deepEqual(ids(named), ['refactoring.rename'], 'its name is chosen in the text');
});

test('a new block is indented as the lines around its statement are', async () => {
  const surround = (text, options) => commandEditor(text, { options }).take("Surround with 'if'"), narrow = code => `package shop;\n\npublic class Crate {\n  private int weight;\n\n  int fill(int more) {\n      ${code}\n  }\n}\n`;
  // The members of this class stand two blanks deep and the statements of its method four more: the step is the one of the statements.
  assert.equal(await surround(narrow('weight++;..|')), narrow('if (|) {\n          weight++;\n      }'));
  assert.equal(await surround('class A {\n\tvoid a() {\n\t\tweight++;..|\n\t}\n}\n', { tabSize: 4, insertSpaces: true }), 'class A {\n\tvoid a() {\n\t\tif (|) {\n\t\t\tweight++;\n\t\t}\n\t}\n}\n', 'tabs');
  // Behind a label, in a block of its own and in the middle of a line the step is the same: a head that goes on in the next line says nothing.
  assert.equal(await surround(wrapped('switch (more) {\n            case 1:\n                weight++;..|\n        }')), wrapped('switch (more) {\n            case 1:\n                if (|) {\n                    weight++;\n                }\n        }'));
  assert.equal(await surround(wrapped('Runnable task = () -> {\n            weight++;..|\n        };')), wrapped('Runnable task = () -> {\n            if (|) {\n                weight++;\n            }\n        };'));
  assert.equal(await surround(wrapped('while (more > 1 &&\n                more < 9) { weight++;..| }')), wrapped('while (more > 1 &&\n                more < 9) { if (|) {\n                    weight++;\n                } }'));
  assert.equal(await surround(wrapped('weight++;').replace('int more, String label', 'int more,\n             String label').replace('weight++;', 'weight++;..|')), wrapped('if (|) {\n            weight++;\n        }').replace('int more, String label', 'int more,\n             String label'));
  // A value that begins a line stands as deep as its line was wrapped, and that is no step: a lambda, and a switch that is a value.
  assert.equal(await surround(wrapped('Thread worker = new Thread(\n                () -> { weight++;..| });')), wrapped('Thread worker = new Thread(\n                () -> { if (|) {\n                    weight++;\n                } });'));
  assert.equal(await surround(narrow('int rest =\n              switch (more) { default -> { weight++;..| yield 1; } };')), narrow('int rest =\n              switch (more) { default -> { if (|) {\n                  weight++;\n              } yield 1; } };'));
  // Where the lines tell nothing, the editor does: no line is deeper than the others, or tabs stand against blanks.
  assert.equal(await surround('class A {\nvoid a() {\nweight++;..|\n}\n}\n', { tabSize: 2, insertSpaces: true }), 'class A {\nvoid a() {\nif (|) {\n  weight++;\n}\n}\n}\n'); assert.equal(await surround('class A {\nvoid a() {\nweight++;..|\n}\n}\n', { tabSize: 4, insertSpaces: false }), 'class A {\nvoid a() {\nif (|) {\n\tweight++;\n}\n}\n}\n');
  assert.equal(await surround('class A {\nvoid a() {\nweight++;..|\n}\n}\n', { tabSize: 4, indentSize: 2, insertSpaces: true }), 'class A {\nvoid a() {\nif (|) {\n  weight++;\n}\n}\n}\n', 'by the Indent of the code style, not by the size of a tab');
  // Also inside of a statement that still lacks its semicolon.
  for (const end of [';', '']) assert.equal(await surround(`class A {\n    void a() {\n        all.forEach(each -> {\n          weight++;..|\n        })${end}\n    }\n}\n`), `class A {\n    void a() {\n        all.forEach(each -> {\n          if (|) {\n            weight++;\n          }\n        })${end}\n    }\n}\n`);
  assert.equal(await surround('class A {\n    void a() {\n\t\tweight++;..|\n    }\n}\n', { tabSize: 4, insertSpaces: false }), 'class A {\n    void a() {\n\t\tif (|) {\n\t\t\tweight++;\n\t\t}\n    }\n}\n');
});

test('a new statement in a branch without braces brings its own where it has to', async () => {
  const branch = code => wrapped(`if (more > 1)\n            ${code}\n        else\n            weight--;`);
  // Behind the code, behind a value at its end, and where the semicolon is still to be typed.
  for (const code of ['weight++;..|', 'rest()..|;', 'rest()..|']) assert.equal(await commandEditor(branch(code)).take("Surround with 'if'"), wrapped(`if (more > 1) {\n            if (|) {\n                ${code.replace(/\.\.\||;/gu, '')};\n            }\n        } else\n            weight--;`), code);
  assert.equal(await commandEditor(branch('weight++;..|')).take("Surround with 'while'"), branch('while ([true]) {\n                weight++;\n            }'));
  const page = commandEditor(wrapped('while (more > weight)\n            weight++;\n        for (int each : new int[2])\n            rest()..|;'));
  assert.equal(await page.take("Surround with 'Runnable'"), wrapped('while (more > weight)\n            weight++;\n        for (int each : new int[2]) {\n            Runnable runnable| = new Runnable() {\n                public void run() {\n                    rest();\n                }\n            };\n        }'));
  // A name that another case of the switch reads is declared in front of the new statement.
  assert.equal(await commandEditor(wrapped('switch (more) {\n            case 1:\n                int left = 1;..|\n                break;\n            case 2:\n                left = 3;\n        }')).take("Surround with 'if'"), wrapped('switch (more) {\n            case 1:\n                int left = 0;\n                if (|) {\n                    left = 1;\n                }\n                break;\n            case 2:\n                left = 3;\n        }'));
});

test('Reformat code changes the element alone', async () => {
  const asked = [], format = page => ({ 'vscode.executeFormatRangeProvider': (uri, range) => { const text = page().document.getText(); asked.push(text.slice(page().document.offsetAt(range.start), page().document.offsetAt(range.end))); return [...text.matchAll(/(?<=\S) {2,}/gu)].map(({ index, 0: { length } }) => ({ range: { start: page().document.positionAt(index), end: page().document.positionAt(index + length) }, newText: ' ' })); } });
  let page; page = commandEditor(wrapped('int   half =   more;..|\n        int   two;'), { run: format(() => page) }); assert.equal(await page.take('Reformat code'), wrapped('int half = more;|\n        int   two;')); assert.deepEqual(asked, ['        int   half =   more;']); assert.deepEqual(page.ran[0].at(-1), { tabSize: 4, insertSpaces: true });
  page = commandEditor(wrapped('int   half = more..|;'), { run: format(() => page) }); assert.equal(await page.take('Reformat code'), wrapped('int   half = more|;')); assert.equal(asked.length, 1, 'nothing for a name');
  page = commandEditor(wrapped('int   half =   more;..|'), { run: format(() => page), options: { tabSize: 4, indentSize: 2, insertSpaces: true } }); await page.take('Reformat code'); assert.deepEqual(page.ran[0].at(-1), { tabSize: 2, insertSpaces: true }, 'by the Indent of the code style');
});

test('Reformat code says at the caret that the engine failed', async () => {
  // The editor answers with nothing then, as it does where nothing is to be changed. The hook of the engine's client is what hears of the failure.
  const lines = [], hook = plainAnswers({ error: line => lines.push(line) }), fault = Object.assign(Error('Internal error.'), { code: -32603, data: 'java.lang.IllegalStateException\n\tat engine.Edits.run(Edits.java:7)' }), marked = 'int   half =   more;..|', done = wrapped('int   half =   more;|');
  const chosen = async (ask, status) => { const page = commandEditor(wrapped(marked), { run: { 'vscode.executeFormatRangeProvider': ask, 'rocketbrain.java.status': () => status } }); assert.equal(await page.take('Reformat code'), done, 'the code stays'); return page.ran.slice(1).filter(([id]) => id !== 'rocketbrain.java.status').map(([id, , ...given]) => [id, ...given]); };
  const failing = (method, address = uri => uri.toString()) => async uri => { try { await hook({ method }, { textDocument: { uri: address(uri) } }, undefined, async () => { throw fault; }); } catch { /* The editor keeps it to itself. */ } return undefined; };
  assert.deepEqual(await chosen(failing('textDocument/rangeFormatting')), [['rocketbrain.desktop.refactoring.hint', { message: NOT_DONE }]]); assert.match(lines.join('\n'), /Edits\.java:7/u);
  assert.deepEqual(await chosen(async () => []), [], 'nothing to change is no failure'); assert.deepEqual(await chosen(failing('textDocument/hover')), [], 'nor is what another request met'); assert.deepEqual(await chosen(failing('textDocument/rangeFormatting', () => 'file:///p/Other.java')), []);
  // Neither is an engine that is not there to be asked.
  assert.deepEqual(await chosen(async () => undefined, { state: 'starting' }), [['rocketbrain.desktop.refactoring.hint', { message: 'The Java engine is still starting.' }]]); assert.deepEqual(await chosen(async () => undefined, { state: 'error', message: 'The Java engine ended.' }), [['rocketbrain.desktop.refactoring.hint', { message: 'The Java engine ended.' }]]); assert.deepEqual(await chosen(async () => [], { state: 'ready' }), []);
});

test('what Alt+Enter has is taken on the text without the dots', async () => {
  let page; const text = wrapped('int half = more / 2;'), start = text.indexOf('int half'), offer = { title: 'Split into declaration and assignment', edits: [[start, start + 10, 'int half;\n        half =']] }, act = { 'rocketbrain.java.inspections.live': ({ offer: { edits: [[from, to, words]] } }) => { assert.equal(page.document.getText(), text); page.document.set(text.slice(0, from) + words + text.slice(to)); } };
  page = commandEditor(wrapped('int half = more..spl| / 2;'), { offers: [offer], run: act }); assert.equal(await page.take(offer.title), wrapped('int half|;\n        half = more / 2;')); assert.deepEqual(page.ran[0].slice(2), [{ do: 'take', uri: page.document.uri.toString(), offer }]);
  assert.equal(commandsOf(await commandEditor(wrapped('int half = more..spl| / 2;'), { offers: [offer] }).list())[0].documentation.value, '\n```java:+7\nint half;\nhalf = more / 2;\n```\n');
});

test('Go to declaration goes behind the name', async () => {
  let page; const go = to => ({ 'rocketbrain.goToDeclarationOrUsages': () => { const at = page.document.positionAt(page.document.getText().indexOf(to)); page.editor.selection = new Selection(at, at); } });
  page = commandEditor(wrapped('int half = more..| / 2;'), { run: go('more,') }); assert.equal(await page.take('Go to declaration'), wrapped('int half = more / 2;').replace('int more', 'int more|'));
  // The list of usages stays where the caret is.
  page = commandEditor(wrapped('int half = more..| / 2;')); assert.equal(await page.take('Go to declaration'), wrapped('int half = more| / 2;'));
});

test('a command waits for the dots to go, and does nothing in another text', async t => {
  holdClock(t); const page = commandEditor(wrapped('weight++;..|')), item = (await page.list()).find(row => page.name(row) === 'Delete element'), clean = wrapped('weight++;'), other = `${clean}// more\n`, before = page.document.getText();
  const run = (...given) => { const state = { isOver: false }; page.vscode.commands.executeCommand(item.command.command, ...given).then(() => { state.isOver = true; }); return state; }, now = state => [state.isOver, page.document.getText()];
  const begun = run(...item.command.arguments); await pass(t, 300); assert.deepEqual(now(begun), [false, before]); page.document.set(clean); await pass(t, 15); assert.deepEqual(now(begun), [true, wrapped('').replace('        \n', '')]);
  // It gives up after two seconds.
  page.document.set(other); const late = run(...item.command.arguments); await pass(t, 1995); assert.deepEqual(now(late), [false, other]); await pass(t, 30); assert.deepEqual(now(late), [true, other]); const nobody = run('nobody', 'delete'); await settle(); assert.deepEqual(now(nobody), [true, other]);
  // What a command has to say stands at the caret.
  const failed = commandEditor(wrapped('int half = more..| / 2;'), { run: { 'rocketbrain.refactoring.rename': () => { throw Error('It can\'t be renamed.'); } } }); await failed.take('Rename'); assert.deepEqual(failed.ran.at(-1), ['rocketbrain.desktop.refactoring.hint', '', { message: 'It can\'t be renamed.' }]);
});

test('a second dot behind the type of a parameter is on its way to a third', async () => {
  const text = wrapped('weight++;').replace('String label', 'String..| label'), page = commandEditor(text), [first] = await page.list(); assert.deepEqual([first.label, first.insertText, first.sortText, first.additionalTextEdits, first.command], [{ label: '.', description: '(varargs)' }, '.', '~~command:0000', undefined, undefined]); assert.equal(await page.take('.'), wrapped('weight++;').replace('String label', 'String...| label')); assert.deepEqual(page.ran, []); assert.deepEqual(await commandEditor(wrapped('weight++;').replace('int more', 'int..| more')).labels(), [], 'behind a type that is no class the list stays away');
  const ahead = commandEditor(wrapped('weight++;').replace('int more', 'Crate..| more')); assert.equal((await ahead.labels())[0], '.', 'at the first parameter as at the last'); assert.equal(await ahead.take('.'), wrapped('weight++;').replace('int more', 'Crate...| more'));
});

test('letters that are the whole other name of a command put it first', async () => {
  const listed = async (marked, more) => { const page = commandEditor(marked, more); return commandsOf(await page.list()).map(item => `${page.name(item)}${item.label.detail ?? ''}`); }, rows = (code, more) => listed(wrapped(code), more), offers = [{ title: "Safe delete 'weight'", edits: [[0, 0, '']] }];
  // Delete element is also called delete. Behind these letters it stands above what Alt+Enter has, which comes first everywhere else.
  assert.deepEqual(await rows('weight++;..delete|', { offers }), ["Delete element Tag: 'delete'", "Safe delete 'weight'"]); assert.deepEqual(await rows('weight++;..DELETE|'), ["Delete element Tag: 'delete'"]); assert.deepEqual(await rows('weight++;..del|', { offers }), ["Safe delete 'weight'", 'Delete element']);
  assert.deepEqual(await rows('switch (more) {\n            case 1 -> weight++;..delete|\n            default -> weight--;\n        }'), ["Delete element Tag: 'delete'"]); assert.deepEqual(await rows('int half = more..delete| / 2;'), ['Safe delete'], 'a name has no element to delete');
  assert.deepEqual(await rows('switch (more) {\n            case 1 -> throw new IllegalStateException();..delete|\n            default -> weight--;\n        }'), ["Delete element Tag: 'delete'"]);
  // Behind the end of a method and of a field it is the member that goes. At their names nothing is deleted: only what Alt+Enter has answers there.
  for (const marked of [wrapped('weight++;', '    void rest() {\n    }..delete|\n'), wrapped('weight++;').replace('int weight;', 'int weight;..delete|')]) assert.deepEqual(await listed(marked, { offers }), ["Delete element Tag: 'delete'", "Safe delete 'weight'"], marked);
  for (const marked of [wrapped('weight++;').replace('int fill', 'int fill..delete|'), wrapped('weight++;').replace('int weight', 'int weight..delete|')]) assert.deepEqual(await listed(marked, { offers }), ["Safe delete 'weight'"], marked);
  const page = commandEditor(wrapped('weight++;..delete|\n        weight--;'), { offers }), [first, second] = commandsOf(await page.list()); assert.ok(first.sortText < second.sortText); assert.equal(first.filterText, 'delete element', 'more of the name may be typed'); assert.equal(await page.take('Delete element'), wrapped('|weight--;'));
  // The list goes on with the rows of an earlier letter until the next answer is there. It has to see for itself that the other name is typed out: Enter runs what is first.
  const module = { exports: {} }; Function('module', 'exports', transformSync(helpers, { loader: 'ts', format: 'cjs' }).code)(module, module.exports); const { rocketbrainCommandsBehind } = module.exports;
  for (const typed of ['', 'd', 'de', 'delet', 'delete']) for (const row of [`weight++;..${typed}|`, `{\n        }..${typed}|`]) {
    const page = commandEditor(wrapped(row), { offers }), kept = commandsOf(await page.list()).map(completion => ({ completion, word: 'delete' })); assert.deepEqual(rocketbrainCommandsBehind(kept, true).map(({ completion }) => page.name(completion)), ['Delete element', "Safe delete 'weight'"], row);
  }
  // Every row that puts a statement into another one is called by the same two words.
  const around = await rows('label.trim()..surround with|;'); assert.equal(around.length, 11); for (const row of around) assert.match(row, /^Surround with '.+' Tag: 'surround with'$/u);
  assert.deepEqual(await rows('label.trim()..surround|;'), around.map(row => row.replace(" Tag: 'surround with'", ''))); assert.deepEqual(await rows("label.trim()..surround with 'if|;"), ["Surround with 'if'", "Surround with 'if / else'"]);
});

test('the words of a command find it, and a template answers to its key alone', async () => {
  const types = typesOf({ '"crate"': 'String', this: 'Crate', label: 'String', 'label.trim()': 'String' }), rows = async code => { const page = commandEditor(wrapped(code), { types }); return (await page.list()).map(page.name); };
  // A value that is written out can become a field. A variable that is read and a call have no such command, and the template is no answer to its words: nothing opens.
  for (const value of ['"crate"', 'this']) { for (const typed of ['introduce f', 'introduce field', 'Introduce Fi']) assert.deepEqual(await rows(`Object kept = ${value}..${typed}|;`), ['Introduce field'], `${value} ${typed}`); assert.deepEqual(await rows(`Object kept = ${value}..field|;`), ['Introduce field', 'field'], value); }
  for (const value of ['label', 'label.trim()']) { for (const typed of ['introduce f', 'introduce field']) assert.deepEqual(await rows(`Object kept = ${value}..${typed}|;`), [], `${value} ${typed}`); assert.deepEqual(await rows(`Object kept = ${value}..field|;`), ['field'], value); }
  assert.deepEqual(await rows('Object kept = "crate"..introduce|;'), ['Extract method', 'Introduce constant', 'Introduce field', 'Introduce parameter', 'Introduce variable']); assert.deepEqual(await rows('Object kept = this..introduce|;'), ['Extract method', 'Introduce field', 'Introduce parameter', 'Introduce variable']);
  // The words beside the key of a template only show what it writes.
  assert.deepEqual(await rows('fill(1, label..op|);'), ['opt']); assert.deepEqual(await rows('fill(1, label..pa|);'), ['par']); for (const typed of ['functionCall', 'Optional', 'ofNullable', 'expr', 'SomeType']) assert.deepEqual(await rows(`fill(1, label..${typed}|);`), [], typed);
});

test('a row at a type or at a declared name runs where its command works', async () => {
  const chosen = async (marked, label, more) => { const page = commandEditor(marked, more), after = await page.take(label); return [after, ...page.ran.map(([id, selected]) => [id.replace(/^rocketbrain\./u, ''), selected].join(' ').trim())]; }, names = '    java.util.List<String> names;\n';
  // Safe delete at a type is the one of the variable or of the field that is declared there: the caret goes behind that name.
  assert.deepEqual(await chosen(wrapped('String..| note = label;'), 'Safe delete'), [wrapped('String note| = label;'), 'java.safeDelete']); assert.deepEqual(await chosen(wrapped('final java.util.List<String..|> notes = null;'), 'Safe delete'), [wrapped('final java.util.List<String> notes| = null;'), 'java.safeDelete']);
  assert.deepEqual(await chosen(wrapped('weight++;', names.replace('List', 'List..|')), 'Safe delete'), [wrapped('weight++;', names.replace('names', 'names|')), 'java.safeDelete']); assert.deepEqual(await chosen(wrapped('String note..| = label;'), 'Safe delete'), [wrapped('String note| = label;'), 'java.safeDelete']);
  // The accessors of the field are made by the command that makes them for a class.
  for (const [label, kind] of [["Generate 'Getter'", 'getter'], ["Generate 'Getter' and 'Setter'", 'accessors'], ["Generate 'Setter'", 'setter']]) for (const at of ['List', 'String']) assert.deepEqual(await chosen(wrapped('weight++;', names.replace(at, `${at}..|`)), label), [wrapped('weight++;', names.replace(at, `${at}|`)), `generateMember ${kind}`], `${label} ${at}`);
  // At the variable of a test with instanceof the commands of a value take the whole test.
  const tested = 'if (label instanceof CharSequence text..|) weight++;', whole = wrapped('if ([label instanceof CharSequence text]) weight++;');
  assert.deepEqual(await chosen(wrapped(tested), 'Type info'), [whole, 'java.typeInfo label instanceof CharSequence text']); assert.deepEqual(await chosen(wrapped(tested), 'Extract method'), [whole, 'java.extractMethod label instanceof CharSequence text']); assert.deepEqual(await chosen(wrapped(tested), 'Rename'), [wrapped(tested.replace('..', '')), 'refactoring.rename'], 'the commands of the name stay at the name');
  // A component of a record is moved, copied and documented at its name, and goes with its comma.
  const load = (first, second = 'String owner') => wrapped('weight++;', `    record Load(${[first, second].filter(Boolean).join(', ')}) {\n    }\n`);
  for (const [label, id] of [['Move', 'java.moveSelected'], ['Copy', 'java.copy'], ['Quick documentation', 'editor.quickDocumentation'], ['Show usages', 'java.showUsagesPopup']]) assert.deepEqual(await chosen(load('int size..|'), label), [load('int size|'), id], label);
  assert.deepEqual(await chosen(load('int size..|'), 'Delete element'), [load('|String owner', '')]); assert.deepEqual(await chosen(load('int size', 'String owner..|'), 'Delete element'), [load('int size|', '')]);
  // So does a constant of an enum, with the comment above it.
  const sizes = (...constants) => `enum Size {\n${constants.join('\n')}\n}\n`; assert.deepEqual(await chosen(sizes('    // The least.', '    SMALL..|,', '    LARGE'), 'Delete element'), [sizes('    |LARGE')]); assert.deepEqual(await chosen(sizes('    SMALL,', '    LARGE..|'), 'Delete element'), [sizes('    SMALL|')]);
  // The statement behind the arrow of a case goes with its case.
  const cases = (...rules) => wrapped(`switch (more) {\n${rules.map(rule => `            ${rule}\n`).join('')}        }`); assert.deepEqual(await chosen(cases('case 1 -> weight++;..|', 'default -> weight--;'), 'Delete element'), [cases('|default -> weight--;')]); assert.deepEqual(await chosen(cases('case 1 -> weight++;', 'default -> throw new IllegalStateException();..|'), 'Delete element'), [cases('case 1 -> weight++;').replace('        }', '        |}')]);
});

test('Type info tells the type of a parameter where it is declared', async () => {
  // The name is no expression there: the engine has no answer for it.
  const told = async (head, marked = wrapped('weight++;').replace('int fill(int more, String label)', head)) => { const page = commandEditor(marked), after = await page.take('Type info'), [[id, selected, { text, line, column }]] = page.ran; assert.equal(page.ran.length, 1); assert.equal(id, 'rocketbrain.desktop.typeHint'); assert.deepEqual(after.split('\n')[line - 1].indexOf(`[${selected}]`), column - 1 - selected.length); return [selected, text]; };
  for (const [head, name, type] of [['int fill(int more..|, String label)', 'more', 'int'], ['int fill(int more, final java.lang.String label..|)', 'label', 'String'], ['int fill(String... all..|)', 'all', 'String[]'], ['int fill(int all..|[])', 'all', 'int[]'], ['int fill(java.util.Map<String,java.util.List<@Checked Crate>> all..|)', 'all', 'Map<String, List<Crate>>'],
    ['<T> int fill(@Size(max = 3) T[] all..|)', 'all', 'T[]'], ['int fill(List < String > all..|)', 'all', 'List<String>'], ['int fill(java.util.Map<String, /* its place */ @Checked(by = @Rule(2)) Integer> all..|)', 'all', 'Map<String, Integer>'], ['Crate(int more..|)', 'more', 'int'], ['int fill(shop.Crate this..|, int more)', 'this', 'Crate']]) assert.deepEqual(await told(head), [name, type], head);
  assert.deepEqual(await told('', 'interface Crate {\n    int fill(int more..|);\n}\n'), ['more', 'int'], 'a method without a body');
});

test('behind a statement stands the template that guards it', async () => {
  const types = typesOf({ 'label.trim()': 'String', 'fill(1, "a")': 'void' }), keys = async code => { const page = commandEditor(wrapped(code), { types }); await page.list(); return page.lists[1].map(item => item.label.label); }, guarded = code => `try {\n            ${code}|\n        } catch (Exception e) {\n            throw new RuntimeException(e);\n        }`;
  // A declaration, an assignment, an increment and a call, behind the colon of a case as anywhere.
  for (const code of ['int half = more / 2;..|', 'weight = more;..|', 'weight++;..|', 'fill(1, "a");..|', 'switch (more) {\n            case 1:\n                weight++;..|\n            default:\n        }']) assert.deepEqual(await keys(code), ['try'], code);
  assert.equal(await commandEditor(wrapped('int half = more / 2;..|\n        weight = half;')).take('try'), wrapped(`${guarded('int half = more / 2;')}\n        weight = half;`));
  // Behind a statement that leaves nothing goes on, and nothing is offered.
  for (const code of ['return more;..|', 'throw new IllegalStateException();..|', 'while (true) break;..|', 'while (true) continue;..|', 'if (more > 1) {\n        }..|']) assert.deepEqual(await keys(code), [], code);
  // A call that gives an object has the two that test what it is: they write what they write in front of the semicolon.
  assert.deepEqual(await keys('label.trim();..|'), ['inst', 'instanceof', 'try']); assert.deepEqual(await keys('label.trim();..in|'), ['inst', 'instanceof']); assert.deepEqual(await keys('label.trim();.instanceof|'), ['instanceof']);
  for (const key of ['inst', 'instanceof']) { const written = await commandEditor(wrapped('label.trim();..|'), { types }).take(key); assert.equal(written, wrapped('label.trim() instanceof | ? (() label.trim()) : null;'), key); assert.equal(written, await commandEditor(wrapped('label.trim()..|;'), { types }).take(key), key); }
  assert.deepEqual((await commandEditor(wrapped('label.trim();..|'), { types, settings: { 'rocketbrain.java.postfixDisabled': ['inst', 'try'] } }).labels()).filter(label => /^[a-z]+$/u.test(label)), ['instanceof']);
  // The statement behind the arrow of a case has it too, a throw there has none. Only one statement may stand there, so the new one gets braces.
  const cases = rule => wrapped(`switch (more) {\n            ${rule}\n            default -> weight--;\n        }`);
  for (const [rule, found] of [['case 1 -> weight++;..|', ['try']], ['case 1 -> label.trim();..|', ['try']], ['case 1 -> throw new IllegalStateException();..|', []]]) { const page = commandEditor(cases(rule), { types }); await page.list(); assert.deepEqual(page.lists[1].map(item => item.label.label), found, rule); }
  assert.equal(await commandEditor(cases('case 1 -> weight++;..|')).take('try'), cases('case 1 -> {\n                try {\n                    weight++;|\n                } catch (Exception e) {\n                    throw new RuntimeException(e);\n                }\n            }'));
  // A switch that gives a value needs one behind its arrow: a try gives none, with a semicolon there and without.
  for (const [head, foot = ';'] of [['return switch (more) {'], ['int kind = switch (more) {'], ['weight = switch (more) {'], ['fill(switch (more) {', ', "a");']]) for (const rule of ['label.trim();..|', '2;..|', 'label.trim()..|']) assert.ok(!(await keys(`${head}\n            case 1 -> ${rule}\n            default -> 3;\n        }${foot}`)).includes('try'), `${head} ${rule}`);
  // Without its semicolon the code behind an arrow gets the braces too, and what stands in them already does not.
  const block = 'try {\n                    label.trim()|\n                } catch (Exception e) {\n                    throw new RuntimeException(e);\n                }'; assert.equal(await commandEditor(cases('case 1 -> label.trim()..|'), { types }).take('try'), cases(`case 1 -> {\n                ${block}\n            }`));
  assert.equal(await commandEditor(cases('case 1 -> {\n                label.trim()..|\n            }'), { types }).take('try'), cases(`case 1 -> {\n                ${block}\n            }`)); assert.equal(await commandEditor(wrapped('Runnable later = () -> label.trim()..|'), { types }).take('try'), wrapped(`Runnable later = () -> {\n            ${block.replaceAll('\n    ', '\n')}\n        }`));
});

test('the one statement of an if, a loop or a label is guarded by itself', async () => {
  const types = typesOf({ 'label.trim()': 'String' }), rows = async code => { const page = commandEditor(wrapped(code), { types }); await page.list(); return page.lists[1].map(item => item.label.label); }, guarded = code => `try {\n            ${code}|\n        } catch (Exception e) {\n            throw new RuntimeException(e);\n        }`;
  for (const head of ['while (more > weight) ', 'for (String each : label.split(" ")) ', 'for (int at = 0; at < more; at++) ', 'if (more > 1) ', 'if (more > 1) weight--; else ', 'again: ', 'again: while (more > 1) for (;;) ', 'if (more > 1)\n            ']) {
    assert.deepEqual(await rows(`${head}weight++;..|`), ['try'], head); assert.deepEqual(await rows(`${head}label.trim();..|`), ['inst', 'instanceof', 'try'], head); assert.deepEqual(await rows(`${head}label.trim()..tr|`), ['try'], 'in front of its semicolon'); for (const leaving of ['return 1;', 'throw new IllegalStateException();']) assert.deepEqual(await rows(`${head}${leaving}..|`), [], head + leaving);
    if (!head.endsWith(' '.repeat(12))) assert.equal(await commandEditor(wrapped(`${head}weight++;..|`), { types }).take('try'), wrapped(head + guarded('weight++;')), head); assert.equal(await commandEditor(wrapped(`${head}label.trim();..|`), { types }).take('inst'), wrapped(`${head}label.trim() instanceof | ? (() label.trim()) : null;`), head);
  }
  assert.equal(await commandEditor(wrapped('if (more > 1) weight++;..| else weight--;')).take('try'), wrapped(`if (more > 1) ${guarded('weight++;')} else weight--;`)); assert.deepEqual(await rows('do weight++; while (more > 1);..|'), []);
  // The commands go on taking the whole statement.
  assert.equal(await commandEditor(wrapped('while (more > weight) weight++;..|')).take('Delete element'), wrapped('weight++;').replace('        weight++;\n    }', '    |}')); assert.equal(await commandEditor(wrapped('while (more > weight) weight++;..|')).take("Surround with '{ }'"), wrapped('{\n            while (more > weight) weight++;\n        }|'));
});

test('a new catch takes a name that is free, whoever writes it', async () => {
  const types = typesOf({ 'label.trim()': 'String' }), caught = async (marked, row) => /catch \(Exception (\w+)\) \{\s+\[?throw new RuntimeException\((\w+)\);/u.exec(await commandEditor(marked, { types }).take(row)).slice(1);
  for (const [own, name] of [['int more', 'e'], ['Object e', 'ex'], ['Object e, Object ex', 'exception'], ['Object e, Object ex, Object exception', 'e1']]) for (const [code, row] of [['label.trim();..|', 'try'], ['label.trim()..|', 'try'], ['label.trim().tr|', 'try'], ["label.trim();..|", "Surround with 'try / catch'"], ["label.trim();..|", "Surround with 'try / catch / finally'"]]) {
    assert.deepEqual(await caught(wrapped(code).replace('int more', own), row), [name, name], `${own} ${code} ${row}`);
  }
  assert.deepEqual(await caught(wrapped('for (String e : label.split(" ")) {\n            e.trim();..|\n        }'), 'try'), ['ex', 'ex'], 'the variable of a loop'); assert.deepEqual(await caught(wrapped('label.trim();..|', '\n    void other(Object e) {\n    }\n'), 'try'), ['e', 'e'], 'a parameter of another method is no matter');
});

test('templates are written around a value, and around nothing that is only named', async () => {
  const keys = async (marked, known) => { const page = commandEditor(marked, { types: typesOf(known) }); await page.list(); return page.lists[1].map(item => item.label.label); };
  // Whatever type the engine knows for the word: a name that is being declared is no value, and neither is the object in the head of a method.
  for (const code of ['int half..| = more / 2;', 'for (String word..| : label.split(" ")) weight++;', 'run(word..| -> weight++);', 'int half.| = more / 2;']) assert.deepEqual(await keys(wrapped(code), { half: 'int', word: 'String' }), [], code);
  assert.deepEqual(await keys(wrapped('weight++;', '    record Load(int size..|, String owner) {\n    }\n'), { size: 'int' }), []); assert.deepEqual(await keys(wrapped('weight++;').replace('int more', 'Crate this..|, int more'), { this: 'Crate' }), []);
  // Neither is the type in front of a name that is declared, whatever the engine says of the word; a word of the language and the name of a method are none.
  for (const [type, own = type] of [['String'], ['int'], ['List'], ['var'], ['String[]'], ['java.util.List'], ['List<String>'], ['List<String', 'List<String..|> kept;']]) for (const dots of ['..', '.', '..pa']) {
    const known = { [type]: 'Class<Integer>', String: '<unknown>' }, code = own === type ? `${type}${dots}| kept;` : own.replace('..', dots); assert.deepEqual(await keys(wrapped(code), known), [], code); assert.deepEqual(await keys(wrapped('weight++;', `    ${code}\n`), known), [], `the field ${code}`);
    if (type !== 'var') assert.deepEqual(await keys(wrapped('weight++;', `    ${code.replace('kept;', 'made() { return null; }')}\n`), known), [], `the method ${code}`);
  }
  for (const [marked, word] of [[wrapped('weight++;').replace('int fill', 'int fill..|'), 'fill'], [wrapped('weight++;', '    Crate..|(int more) {\n    }\n'), 'Crate'], [wrapped('return..| more;'), 'return'], [wrapped('weight++;').replace('int more', 'int..| more'), 'int'], [wrapped('weight++;').replace('String label', 'String..| label'), 'String']]) assert.deepEqual(await keys(marked, { [word]: 'Class<Integer>' }), [], word);
  // A word of the language can go on behind a value, and the name of a class can begin one.
  assert.ok((await keys(wrapped('boolean is = label..| instanceof String;'), { label: 'String' })).includes('par')); assert.deepEqual(await keys(wrapped('fill(1, String..|.valueOf(more));'), { String: '<unknown>' }), ['arg', 'cast', 'opt', 'par', 'reqnonnull']);
  // The class of a type is a value like any other object, and an increment is a number.
  const literal = ['arg', 'cast', 'field', 'opt', 'par', 'reqnonnull', 'var']; assert.deepEqual(await keys(wrapped('Object kind = String.class..|;'), { 'String.class': 'Class<String>' }), literal); assert.deepEqual(await keys(wrapped('Object me = this..|;'), { this: 'Crate' }), literal);
  assert.equal(await commandEditor(wrapped('fill(1, String.class..pa|);'), { types: typesOf({ 'String.class': 'Class<String>' }) }).take('par'), wrapped('fill(1, (String.class)|);')); assert.equal(await commandEditor(wrapped('fill(1, int[].class.par|);'), { types: typesOf({ 'int[].class': 'Class<int[]>' }) }).take('par'), wrapped('fill(1, (int[].class)|);'));
  assert.deepEqual(await keys(wrapped('weight++..|;'), { 'weight++': 'int' }), ['arg', 'cast', 'castvar', 'field', 'fori', 'forr', 'lambda', 'opt', 'par', 'return', 'serr', 'souf', 'sout', 'soutv', 'switch', 'var']); assert.equal(await commandEditor(wrapped('weight++..|;'), { types: typesOf({ 'weight++': 'int' }) }).take('sout'), wrapped('System.out.println(weight++);|'));
  // A text at the end of a sum stands for the whole sum, as a name there does.
  const sum = { 'label + "b"': 'String', '"b"': 'String', "'b'": 'char' }; assert.equal(await commandEditor(wrapped('label + "b"..|'), { types: typesOf(sum) }).take('sout'), wrapped('System.out.println(label + "b");|')); assert.ok((await keys(wrapped("weight = 'b'..|;"), sum)).includes('cast'));
  // Behind the arrow of a case a value has the templates it has as a statement of its own.
  const cases = rule => wrapped(`switch (more) {\n            ${rule}\n            default -> weight--;\n        }`), thrown = { 'new IllegalStateException()': 'IllegalStateException' };
  assert.deepEqual(await keys(cases('case 1 -> weight++..|;'), { 'weight++': 'int' }), await keys(wrapped('weight++..|;'), { 'weight++': 'int' })); assert.deepEqual(await keys(cases('case 1 -> throw new IllegalStateException()..|;'), thrown), literal);
  assert.deepEqual(await keys(cases('case 1 -> label.trim()..|;'), { 'label.trim()': 'String' }), ['arg', 'cast', 'castvar', 'field', 'format', 'inst', 'instanceof', 'lambda', 'nn', 'notnull', 'null', 'opt', 'par', 'reqnonnull', 'return', 'serr', 'souf', 'sout', 'soutv', 'switch', 'synchronized', 'var']);
  // The variable that a test with instanceof declares stands for the test, which is put in brackets where it is cast.
  const tested = 'if (label instanceof CharSequence text..|) weight++;', known = { 'label instanceof CharSequence text': 'boolean' }, taken = async key => { const page = commandEditor(wrapped(tested), { types: typesOf(known) }); return [await page.take(key), ...page.ran.map(([id, selected]) => `${id.split('.').at(-1)} ${selected}`)]; };
  assert.deepEqual(await keys(wrapped(tested), known), ['arg', 'cast', 'field', 'not', 'opt', 'par', 'var']); assert.deepEqual(await taken('not'), [wrapped('if (!(label instanceof CharSequence text)|) weight++;')]); assert.deepEqual(await taken('par'), [wrapped('if ((label instanceof CharSequence text)|) weight++;')]);
  assert.deepEqual(await taken('cast'), [wrapped('if (((|) (label instanceof CharSequence text))) weight++;')]); assert.deepEqual(await taken('arg'), [wrapped('if (|(label instanceof CharSequence text)) weight++;')]);
  assert.deepEqual(await taken('field'), [wrapped('if ([label instanceof CharSequence text]) weight++;'), 'extractField label instanceof CharSequence text']); assert.deepEqual(await taken('var'), [wrapped('if ([label instanceof CharSequence text]) weight++;'), 'extractVariable label instanceof CharSequence text']);
});

const installed = process.env.ROCKETBRAIN_ENGINE_EXTENSION, engine = installed && readBundledEngine(path.resolve(installed)), withEngine = { skip: engine ? false : 'no engine in ROCKETBRAIN_ENGINE_EXTENSION', timeout: 300_000 };

test('the engine of the app knows the types of what ends in a sign', withEngine, async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-command-types-')), source = path.join(folder, 'src'), file = path.join(source, 'shop', 'Crate.java'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, wrapped('weight++;'));
  const inspector = new LiveInspector({ engine, storage: path.join(folder, 'storage') }), modules = [{ level: 21, system: engine.javaHome, sources: [source], classpath: [], roots: [source] }]; t.after(async () => { await inspector.dispose(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
  const keys = async code => { const page = commandEditor(wrapped(code)), own = page.vscode.commands.executeCommand; page.vscode.commands.executeCommand = (id, ...args) => id === 'rocketbrain.java.expressionTypes' ? inspector.types({ path: file, text: args[1], modules }, args[2]) : own(id, ...args); await page.list(); return page.lists[1].map(item => item.label.label); };
  const number = ['arg', 'cast', 'castvar', 'field', 'fori', 'forr', 'lambda', 'opt', 'par', 'return', 'serr', 'souf', 'sout', 'soutv', 'switch', 'var']; for (const code of ['weight++..|;', 'weight--..|;', 'this.weight++..|;']) assert.deepEqual(await keys(code), number, code); assert.deepEqual(await keys('switch (more) {\n            case 1 -> weight++..|;\n            default -> weight--;\n        }'), number);
  assert.deepEqual(await keys('fill(weight++..|, label);'), ['arg', 'cast', 'field', 'opt', 'par', 'switch', 'var']); for (const code of ['String..| kept = label;', 'int..| kept = more;', 'java.util.List<String..|> kept;', 'String[]..| kept;']) assert.deepEqual(await keys(code), [], code);
});

test('only the desktop app in its Java mode has the commands', async () => {
  const rows = async (appName, state) => {
    const page = commandEditor(wrapped('weight++;..|')), { vscode } = page; vscode.env.appName = appName; page.providers.length = 0; page.commands.delete(COMMAND);
    const tools = registerJavaEditing({ workspaceState: { get: key => state[key] }, globalState: { get: key => state[key] }, globalStorageUri: { fsPath: os.tmpdir() } }, vscode, { java: page.java }), found = [page.commands.has(COMMAND), page.providers.length, (await page.labels()).length > 0]; tools.dispose(); return [...found, (await page.list()).length];
  };
  assert.deepEqual(await rows('Rocketbrain', {}), [true, 2, true, 0]); assert.deepEqual(await rows('Rocketbrain', { 'rocketbrain.workspaceMode': 'intellij', 'rocketbrain.desktop.lastMode': 'datagrip' }), [true, 2, true, 0]);
  assert.deepEqual(await rows('Rocketbrain', { 'rocketbrain.workspaceMode': 'datagrip' }), [true, 2, false, 0]); assert.deepEqual(await rows('Rocketbrain', { 'rocketbrain.desktop.lastMode': 'datagrip' }), [true, 2, false, 0]); assert.deepEqual(await rows('Visual Studio Code', {}), [false, 1, false, 0]);
});

test('the Java engine is not asked behind two dots', async () => {
  const [body] = /async provideCompletionItem\([\s\S]*?\n {10}\}/u.exec(fs.readFileSync(path.join(__dirname, '../src/java/index.js'), 'utf8')), at = (marked, settings = {}, desktop = true) => {
    const page = commandEditor(marked, { settings }), asked = [], chained = [], scope = { desktop, vscode: page.vscode, asksForCommands, chainedCompletions: async () => { chained.push(1); return []; }, client: 1, next: 1, markJdtCompletions: (host, document, position, list) => list, opensNoList, shapeCompletions: (host, document, position, list) => [...list, 'shaped'], completionOptions: () => ({}), recentCompletionsKey: '', context: { globalState: { get: () => [] } } };
    return vm.runInNewContext(`({ ${body} })`, scope).provideCompletionItem(page.document, page.editor.selection.active, {}, { isCancellationRequested: false }, async () => { asked.push(1); return ['length()']; }).then(list => { assert.equal(chained.length, desktop ? asked.length : 0, 'the rows through stream() come with those of the engine'); return [[...list], asked.length]; });
  };
  assert.deepEqual(await at(wrapped('int half = label..|')), [[], 0]); assert.deepEqual(await at(wrapped('int half = label..re|')), [[], 0]); for (const inside of ['int half = label..re|n;', 'int half = label..|ren;', 'label.trim();..surr|ound with', 'label.trim();..surround w|ith']) assert.deepEqual(await at(wrapped(inside)), [[], 0], inside); for (const [marked, ...more] of [[wrapped('int half = label.|')], [wrapped('int half = label.re|')], [wrapped('int half = label.re|n;')], [wrapped('int half = label..|'), { 'rocketbrain.java.commandCompletion': false }], [wrapped('// label..|')]]) assert.deepEqual(await at(marked, ...more), [['length()', 'shaped'], 1], marked);
  assert.deepEqual(await at(wrapped('int half = label..|'), {}, false), [['length()'], 1], 'outside of the desktop app'); const { document, vscode } = commandEditor('a..|'); assert.equal(asksForCommands(vscode, document, new Position(0, 3)), true); assert.equal(asksForCommands(vscode, document, new Position(0, 2)), false);
});
