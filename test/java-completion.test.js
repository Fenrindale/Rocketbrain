'use strict';

// Code completion of Java (docs/desktop-04880-java-completion.md): the order and the text of what the engine proposes, the keywords it
// leaves out, and the postfix templates. test/fixtures/java-postfix.json holds what the templates made of our own small texts in
// IntelliJ IDEA 2026.3: [text with the caret at |, text afterwards, an import that came with it].

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { bracketsAfter, chosen, completionOptions, keyOf, opensNoList, shapeCompletions } = require('../src/java/completion-list');
const { codeBefore } = require('../src/java/completion-text');
const { markJdtCompletions, resolveJdtCompletion } = require('../src/java/jdt-completion-acceptance');
const { completionPlace } = require('../src/java/completion-order');
const { textAround } = require('../src/java/closing-keys');
const { EXAMPLES, opposite, postfixTemplates, receiverAt, registerJavaPostfixTemplates, typedSource } = require('../src/java/postfix-templates');
const seen = require('./fixtures/java-postfix.json');
const { loadList, openEditor, smallPage } = require('./helpers/suggest-list-page');

// ----- A small stand-in for the editor
class Position { constructor(line, character) { this.line = line; this.character = character; } }
class Range { constructor(start, end) { this.start = start; this.end = end; } }
class SnippetString { constructor(value) { this.value = value; } }
class CompletionItem { constructor(label, kind) { this.label = label; this.kind = kind; } }
class CompletionList { constructor(items, isIncomplete) { this.items = items; this.isIncomplete = isIncomplete; } }
class TextEdit { constructor(range, newText) { this.range = range; this.newText = newText; } }
const CompletionItemKind = {}; ['Text', 'Method', 'Function', 'Constructor', 'Field', 'Variable', 'Class', 'Interface', 'Module', 'Property', 'Unit', 'Value', 'Enum', 'Keyword', 'Snippet', 'Color', 'File', 'Reference', 'Folder', 'EnumMember', 'Constant'].forEach((name, index) => { CompletionItemKind[name] = index; CompletionItemKind[index] = name; });
const vscode = { Position, Range, SnippetString, CompletionItem, CompletionList, CompletionItemKind, TextEdit };
const documentOf = text => ({ version: 1, languageId: 'java', isClosed: false, uri: { fsPath: 'A.java' }, getText: () => text, positionAt: at => { const lines = text.slice(0, at).split('\n'); return new Position(lines.length - 1, lines.at(-1).length); }, offsetAt: ({ line, character }) => text.split('\n').slice(0, line).reduce((sum, row) => sum + row.length + 1, 0) + character });

const inMethod = (code, type = 'void') => `package demo;\n\nimport java.util.*;\n\nclass Spare {\n    int size;\n    static int COUNT;\n    ${type} go(String name) {\n        ${code}\n    }\n}\n`;
/** A proposal as the engine gives it: name(arguments) : result, its kind, the last four digits of its number, the class it belongs to. */
function proposal([name, kind, number, owner = '', text, tags], { start, position, end }) {
  const [, word, more = '', result = ''] = /^([^(:]+?)(\(.*\))?(?: : (.*))?$/u.exec(name), item = new CompletionItem({ label: word, ...more ? { detail: more } : {}, description: result }, CompletionItemKind[kind]);
  return Object.assign(item, { tags, sortText: number ? `99999${number}` : undefined, detail: owner && (kind === 'Method' || kind === 'Field' ? `${owner}.${word}${more} : ${result}` : `${owner}.${word}`), insertText: new SnippetString(text ?? word + (more ? more === '()' ? '()' : '(${0})' : '')), range: { inserting: new Range(start, position), replacing: new Range(start, end) }, command: { command: 'after', arguments: [null] } });
}
/** Where the word at the caret begins and ends. */
const shapedAt = marked => { const at = marked.indexOf('|'), document = documentOf(marked.replace('|', '')); return { start: document.positionAt(completionPlace(document.getText(), at).start), position: document.positionAt(at), end: document.positionAt(at) }; };
function shaped(marked, proposals, options = {}) {
  const at = marked.indexOf('|'), text = marked.replace('|', ''), document = documentOf(text), place = completionPlace(text, at); let end = at; while (/[\p{L}\p{N}_$]/u.test(text[end] ?? '')) end++;
  const where = { start: document.positionAt(place.start), position: document.positionAt(at), end: document.positionAt(end) }, result = shapeCompletions(vscode, document, where.position, { isIncomplete: false, items: proposals.map(row => proposal(row, where)) }, options), items = [...result.items].sort((a, b) => a.sortText < b.sortText ? -1 : 1);
  const label = item => typeof item.label === 'string' ? item.label : item.label.label + (item.label.detail ?? '');
  /** The text after an item was taken with Enter, or with Tab. */
  const taken = (name, mode = 'inserting') => { const item = items.find(other => label(other) === name || (other.label.label ?? other.label) === name), range = item.range[mode]; return text.slice(0, document.offsetAt(range.start)) + item.insertText.value + text.slice(document.offsetAt(range.end)); };
  return { items, names: items.map(label), isIncomplete: result.isIncomplete, line: (name, mode) => taken(name, mode).split('\n').slice(place.start === 0 ? 0 : text.slice(0, place.start).split('\n').length - 1).join('\n').split('\n    }\n')[0].trim() };
}

test('the members of a value stand in the order of IntelliJ IDEA', () => {
  const rows = [['charAt(int index) : char', 'Method', 9035, 'String'], ['getClass() : Class<?>', 'Method', 9035, 'Object'], ['notify() : void', 'Method', 9035, 'Object'], ['subSequence(int a, int b) : CharSequence', 'Method', 9035, 'String'], ['substring(int a) : String', 'Method', 9035, 'String'], ['trim() : String', 'Method', 9035, 'String'], ['CASE_ORDER : Comparator<String>', 'Field', 9210, 'String'], ['format(String a) : String', 'Method', 9211, 'String'], ['syserr', 'Snippet', 9999]];
  assert.deepEqual(shaped(inMethod('name.|'), rows).names, ['charAt(int index)', 'substring(int a)', 'trim()', 'subSequence(int a, int b)', 'getClass()', 'notify()'], 'what is static and the templates of the engine are left out');
  const wanted = shaped(inMethod('String s = name.|;'), [['charAt(int index) : char', 'Method', 9035, 'String'], ['trim() : String', 'Method', 8555, 'String'], ['notify() : void', 'Method', 9115, 'Object'], ['valueOf(int a) : String', 'Method', 8731, 'String']]);
  assert.deepEqual(wanted.names, ['trim()', 'charAt(int index)', 'notify()'], 'the wanted type goes first'); assert.equal(wanted.isIncomplete, false);
  assert.deepEqual(shaped(inMethod('Math.|'), [['max(int a) : int', 'Method', 9179, 'Math'], ['PI : double', 'Field', 9178, 'Math']]).names, ['max(int a)', 'PI'], 'a class keeps its static members');
  const recent = [keyOf(proposal(rows[5], {})), 'String.gone()']; assert.equal(shaped(inMethod('name.|'), rows, { recent }).names[0], 'trim()', 'what was chosen lately goes first'); assert.deepEqual(chosen(['a', 'b'], 'b'), ['b', 'a']);
});

test('names, members, keywords and classes at a statement', () => {
  const { names, isIncomplete } = shaped(inMethod('|'), [['stop() : void', 'Method', 9163, 'Spare'], ['hashCode() : int', 'Method', 9163, 'Object'], ['wait() : void', 'Method', 9163, 'Object'], ['size : int', 'Field', 9162, 'Spare'], ['COUNT : int', 'Field', 9162, 'Spare'], ['name : String', 'Variable', 9161], ['Spare', 'Class', 9164, 'demo'], ['Frame', 'Class', 9164, 'java.awt'], ['List', 'Interface', 9164, 'java.util'], ['String', 'Class', 9164, 'java.lang'], ['Inner', 'Class', 9164, 'sun.misc'], ['standard', 'Class', 9164, 'jdk.javadoc.internal.doclets.formats.html.resources'], ['Internal', 'Class', 9164, 'com.sun.org.apache.xml.internal.utils'], ['abs(int a) : int', 'Method', 9211, 'java.lang.Math'], ['PI : double', 'Field', 9210, 'java.lang.Math'], ['ListPeer', 'Class', 9164, 'java.awt.peer'], ['fori', 'Snippet', 9999]]);
  assert.deepEqual(names.slice(0, 6), ['name', 'size', 'stop()', 'COUNT', 'hashCode()', 'abstract class']); assert.deepEqual(names.slice(names.indexOf('while') + 1), ['wait()', 'boolean', 'byte', 'char', 'double', 'float', 'int', 'long', 'short', 'void', 'Spare', 'String', 'List', 'Frame']); assert.equal(isIncomplete, true, 'the engine names classes only for a letter');
  assert.deepEqual(shaped(inMethod('|'), [['b() : void', 'Method', 9163, 'Spare'], ['a : int', 'Variable', 9161]], { isAlphabetical: true }).names.slice(0, 2), ['a', 'abstract class']);
});

test('the first letter is written as in the name, or all of them are', () => {
  const classes = ['StrictMath', 'StringBuffer', 'StringBuilder', 'String'].map(name => [name, 'Class', 9164, `java.lang`]); assert.equal(shaped(inMethod('Str|'), classes).names[0], 'String', 'String stands before StrictMath');
  const rows = [['String', 'Class', 9164, 'java.lang'], ['size : int', 'Field', 9162, 'Spare'], ['toString() : String', 'Method', 9163, 'Object'], ['sTop : int', 'Field', 9162, 'Spare']], names = options => shaped(inMethod('st|'), rows, options).names.filter(name => !/^(?:switch|super)/u.test(name));
  assert.deepEqual(names(), ['size', 'sTop', 'toString()']); assert.deepEqual(names({ letters: 'none' }), ['size', 'sTop', 'toString()', 'String']); assert.deepEqual(names({ letters: 'all' }), [], 'sTop and toString have a letter that is written otherwise');
  const stored = { matchCase: false }; assert.deepEqual(completionOptions({ workspace: { getConfiguration: () => ({ get: (key, value) => stored[key] ?? value }) } }), { statics: { shown: [], left: [] }, excluded: [], letters: 'none', isAlphabetical: false, brackets: true });
});

test('what a completed keyword brings with it', () => {
  const statement = (code, name, type) => shaped(inMethod(code, type), []).line(name);
  assert.deepEqual(['if', 'while', 'for', 'switch', 'synchronized'].map(name => statement('|', name)), ['if ($0)', 'while ($0)', 'for ($0)', 'switch ($0)', 'synchronized ($0)']); assert.equal(statement('i|(size > 1)', 'if'), 'if ($0size > 1)', 'brackets that are there are used');
  assert.equal(statement('tr|', 'try'), 'try {\n\t$0\n}'); assert.equal(statement('d|', 'do'), 'do {\n\t$0\n}'); assert.equal(statement('thro|', 'throw'), 'throw'); assert.equal(statement('thi|', 'this'), 'this');
  assert.equal(statement('retur|;', 'return'), 'return;'); assert.equal(statement('retur|', 'return'), 'return;'); assert.equal(statement('retur|;', 'return', 'int'), 'return ;'); assert.equal(statement('Object a = ne|;', 'new'), 'Object a = new ;');
  assert.equal(statement('if (size > 1) {\n} els|', 'else'), 'if (size > 1) {\n} else'.slice(16)); assert.equal(statement('try {\n} catc|', 'catch'), '} catch ($0)'); assert.equal(statement('do {\n} whi|', 'while'), '} while ($0)'); assert.equal(statement('boolean a = name inst|;', 'instanceof'), 'boolean a = name instanceof ;');
  assert.deepEqual(shaped('class A {\n    seal|\n}\n', []).names, ['sealed']);
});

test('what a completed name brings with it', () => {
  assert.equal(shaped(inMethod('sto|;'), [['stop() : void', 'Method', 9163, 'Spare', 'stop();']]).line('stop'), 'stop();', 'the semicolon that is there is taken along'); assert.equal(shaped(inMethod('Object o = new ArrayLis|;'), [['ArrayList', 'Class', 8843, 'java.util', 'ArrayList<>()']]).line('ArrayList'), 'Object o = new ArrayList<>($0);');
  assert.equal(shaped(inMethod('new Runnabl|'), [['Runnable', 'Interface', 9164, 'java.lang', 'Runnable() {\n\t${0}\n};']]).line('Runnable'), 'new Runnable()'); assert.match(shaped(inMethod('Runnable a = new Runnabl|;'), [['Runnable', 'Interface', 8684, 'java.lang', 'Runnable() {\n\t${0}\n}']]).line('Runnable'), /Runnable\(\) \{/u);
  assert.equal(shaped('class A {\n    @SuppressWarning|\n    int a;\n}\n', [['SuppressWarnings', 'Interface', 8732, 'java.lang', 'SuppressWarnings ']]).line('SuppressWarnings').split('\n')[0], '@SuppressWarnings($0)'); assert.equal(shaped('class A {\n    @Overrid|\n    int a;\n}\n', [['Override', 'Interface', 8732, 'java.lang', 'Override ']]).line('Override').split('\n')[0], '@Override');
  assert.deepEqual([shaped('import sta|\n', []).line('static'), shaped('import java.sta|\n', []).names], ['import static', []]);
  assert.equal(shaped('import java.util.ArrayLis|\n', [['ArrayList', 'Class', 9164, 'java.util', 'ArrayList;']]).line('ArrayList'), 'import java.util.ArrayList'); assert.equal(shaped('import java.ut|\n', [['java.util', 'Module', 9164, '', 'util.${0:*};']]).line('java.util'), 'import java.util.');
  const getter = shaped('class A {\n    getSiz|\n    int size;\n}\n', [['getSize() : int', 'Method', 9979, 'int', 'public int getSize() {\n    return size;\n}']]); assert.match(getter.line('getSize'), /\$\{0:return size;\}/u); assert.equal(getter.items[0].command.arguments[1].blankAt, 2, 'an empty line goes below it');
  assert.equal(shaped(inMethod('name.tri|'), [['trim() : String', 'Method', 9035, 'String']], { brackets: false }).line('trim'), 'name.trim');
});

test('a completed class keeps the types and the brackets that its name has already', () => {
  const list = ['ArrayList', 'Class', 9164, 'java.util', 'ArrayList<>()'], line = (code, row = list, mode = 'replacing') => shaped(inMethod(code), [row]).line(row[0], mode);
  for (const [there, wanted] of [['Arr|;', 'ArrayList<>($0);'], ['Arr|ayList<String>();', 'ArrayList<String>($0);'], ['Lin|kedList<String>(10);', 'ArrayList<String>(10);'], ['Arr|ayList<List<String>>( ).size();', 'ArrayList<List<String>>($0).size();'], ['Arr|ayList<String>;', 'ArrayList<String>($0);'], ['Arr|ayList(10);', 'ArrayList<>(10);'], ['Arr|ayList();', 'ArrayList<>($0);']]) assert.equal(line(`Object o = new ${there}`), `Object o = new ${wanted}`, there);
  assert.equal(line('Object o = new ArrayList|<String>();', list, 'inserting'), 'Object o = new ArrayList<String>($0);'); assert.equal(line('new Run|nable();', ['Runnable', 'Interface', 9164, 'java.lang', 'Runnable() {\n\t${0}\n};']), 'new Runnable($0);'); assert.equal(line('new Comp|arator<String>();', ['Comparator', 'Interface', 9164, 'java.util', 'Comparator<${1:T}>() {\n\t${0}\n}']), 'new Comparator<String>($0);');
  assert.equal(line('Object o = new Thr|;', ['Thread', 'Class', 9164, 'java.lang', 'Thread()']), 'Object o = new Thread();', 'without them the text of the engine stays');
});

test('a generic constructor without an expected type puts the caret between the angle brackets', () => {
  for (const text of ['ArrayList<>()', 'ArrayList<>($0)', 'ArrayList<>(${0})']) {
    const line = (code, order = 9163) => shaped(inMethod(code), [['ArrayList', 'Constructor', order, 'java.util', text]]).line('ArrayList', 'replacing');
    assert.equal(line('new Arr|;'), 'new ArrayList<$0>();');
    assert.equal(line('var xs = new Arr|;'), 'var xs = new ArrayList<$0>();');
    assert.equal(line('new java.util.Arr|;'), 'new java.util.ArrayList<$0>();');
    assert.equal(line('new Arr|ayList(10);'), 'new ArrayList<$0>(10);');
    assert.equal(line('new Arr|ayList<String>();'), 'new ArrayList<String>($0);');
    assert.equal(line('List<String> xs = new Arr|;'), 'List<String> xs = new ArrayList<>($0);');
    assert.equal(line('take(new Arr|);', 8684), 'take(new ArrayList<>($0));');
  }
});

test('a call in front of brackets or letters gets its own, or uses them', () => {
  assert.deepEqual(bracketsAfter('name.substring(1);', 14, true), { move: 1 }); assert.deepEqual(bracketsAfter('name.length();', 11, false), { move: 2 }); assert.deepEqual(bracketsAfter('name.substringabc();', 14, true), { insert: '()', move: 1 }); assert.deepEqual(bracketsAfter('name.lengthabc();', 11, false), { insert: '()', move: 2 }); assert.equal(bracketsAfter('name.length;', 11, false), undefined);
});

/** Places where no code is written: the text, and what stands around the caret there. */
const WITHIN = [[inMethod('// one two |'), 'comment'], [inMethod('/* one | */ size++;'), 'comment'], [inMethod('/* one\n * two |\n */'), 'comment'], [inMethod('String text = "|";'), 'string'], [inMethod('String text = "a ne|";'), 'string'], [inMethod('char sign = \'|\';'), 'string'], [inMethod('String text = """\n    a |\n    """;'), 'text'],
  ['interface Store {\n    @Query("select |")\n    int all();\n}\n', 'string'], ['class Lamp {\n    @Qualifier("|") Lamp next;\n}\n', 'string'], ['class Lamp {\n    /**|\n    int size(int at /* where */) { return at; }\n}\n', 'doc'], ['class Lamp {\n    /**\n     * Says |\n     */\n    int size;\n}\n', 'doc'], ['class Lamp {\n    int size; // {@code |\n}\n', 'comment']];

test('no keyword of Java is listed in a string or a comment', () => {
  for (const [marked, within] of WITHIN) {
    const at = marked.indexOf('|'), text = marked.replace('|', ''); assert.equal(textAround(text, at), within, marked); assert.equal(completionPlace(text, at).within, within, marked);
    const { names, isIncomplete } = shaped(marked, []); assert.deepEqual(names, [], marked); assert.equal(isIncomplete, false, 'and the next letter asks nobody again');
  }
  // Behind them and in front of them is code.
  for (const code of ['String text = "a"; |', "char sign = '\"'; |", '/* one */ |', '// one\n|', '|// one', 'String text = """\n    a "b"\n    """; |', 'int half = size / 2; |']) { const marked = inMethod(code), at = marked.indexOf('|'); assert.equal(textAround(marked.replace('|', ''), at), undefined, code); assert.ok(shaped(marked, []).names.includes('while'), code); }
  assert.deepEqual(shaped(inMethod('String a = "x|'), []).names, [], 'a string that is not closed goes to the end of its line'); assert.equal(textAround('String a = "x\n', 14), undefined);
  // What the engine names there is written as it is named, and a tag of a documentation comment keeps its blank.
  const doc = 'class Lamp {\n    /**\n     * |\n     */\n    int size(int depth) { return depth; }\n}\n', line = (marked, row) => shaped(marked, [row]).items.map(item => item.insertText.value)[0];
  assert.equal(line(doc.replace('|', '@para|'), ['@param', 'Keyword', undefined, '', '@param ']), '@param '); assert.equal(line(doc.replace('|', '{@link Lam|'), ['Lamp', 'Class', 9164, 'demo', 'Lamp']), 'Lamp'); assert.equal(line(doc.replace('|', '{@link #siz|'), ['size(int depth) : int', 'Method', 9163, 'Lamp', 'size(int)']), 'size(int)');
});

test('a blank and the star open no list, and in a string or a comment no sign does', async () => {
  const asks = (marked, sign) => !opensNoList(marked.replace('|', ''), marked.indexOf('|'), sign);
  for (const code of ['size = Math.max(size, |', 'size = size + |', 'return |', 'if (size > 0 && |', 'int half = size |', 'name.trim |', 'if (size > 0) {} else |', '|', 'String text = |']) assert.equal(asks(inMethod(code), ' '), false, code);
  assert.equal(asks(inMethod('Object made = new |'), ' '), true, 'the engine names classes behind new'); assert.equal(asks(inMethod('Object made = renew |'), ' '), false);
  for (const sign of ['.', '@', '#']) assert.equal(asks(inMethod(`name${sign}|`), sign), true, sign); assert.equal(asks('import java.util.*|\n', '*'), false); assert.equal(asks(inMethod('size = size *|'), '*'), false);
  for (const [marked, within] of WITHIN) for (const sign of ['.', '@', '#', '*', ' ']) assert.equal(asks(marked.replace('|', `${sign}|`), sign), within === 'doc' && sign === '@', `${marked} ${sign}`);
  // In a documentation comment a name stands behind a tag. The dot that ends a sentence, or a # in it, brings no list: Enter goes on in the next line.
  const doc = line => `class Lamp {\n    /**\n     * ${line}\n     */\n    int size;\n}\n`;
  for (const line of ['{@link Map.|}', 'Like {@link Map.|', '{@linkplain java.util.|', '{@link #|}', '@see Map#|', '@see java.util.|', '@throws java.io.|', '@exception java.|', '{@value Lamp#|}', '{@link Map#of(java.lang.|)}', '{@link Map#of(int, java.|']) { const at = line.indexOf('|'); assert.equal(asks(doc(line), line[at - 1]), true, line); }
  for (const line of ['Says what is in the Map.|', 'A list of java.|', 'Number #|', '@param size how many of the java.|', '@see Map for the rest.|', '@throws java.io.IOException if it breaks.|', '{@code java.|', '{@link Map} of names.|', '{@link Map#of(int)} makes one.|']) { const at = line.indexOf('|'); assert.equal(asks(doc(line), line[at - 1]), false, line); }
  for (const [marked] of WITHIN) assert.equal(asks(marked, undefined), true, 'who asks by hand gets an answer');

  // The part of the extension that stands between the editor and the engine: the engine is not asked, or its answer goes on.
  const [body] = /async provideCompletionItem\([\s\S]*?\n {10}\}/u.exec(fs.readFileSync(path.join(__dirname, '../src/java/index.js'), 'utf8')), ask = async (marked, how, desktop = true) => {
    const document = documentOf(marked.replace('|', '')), hows = [], scope = { desktop, vscode, asksForCommands: () => false, client: 1, next: 1, markJdtCompletions: (host, own, position, list) => list, opensNoList, shapeCompletions, chainedCompletions: async () => [], completionOptions: () => ({}), recentCompletionsKey: '', context: { globalState: { get: () => [] } } };
    const found = await vm.runInNewContext(`({ ${body} })`, scope).provideCompletionItem(document, document.positionAt(marked.indexOf('|')), how, { isCancellationRequested: false }, async (_document, _position, own) => { hows.push(own); return []; }); return [hows.length, (found.items ?? found).length > 0];
  };
  const blank = { triggerKind: 1, triggerCharacter: ' ' }, dot = { triggerKind: 1, triggerCharacter: '.' }, hand = { triggerKind: 0 };
  assert.deepEqual(await ask(inMethod('size = Math.max(size, |'), blank), [0, false]); assert.deepEqual(await ask(inMethod('// one two |'), blank), [0, false]); assert.deepEqual(await ask(inMethod('String text = "a |'), blank), [0, false]); assert.deepEqual(await ask(inMethod('// demo.|'), dot), [0, false]);
  assert.deepEqual(await ask(inMethod('size = Math.max(size, |'), hand), [1, true], 'Ctrl+Space lists the keywords'); assert.deepEqual(await ask(inMethod('String text = "a |"'), hand), [1, false]); assert.deepEqual(await ask(inMethod('Object made = new |'), blank), [1, false]); assert.deepEqual(await ask(inMethod('name.|'), dot), [1, false]);
  assert.equal((await ask(inMethod('// one two |'), blank, false))[0], 1, 'outside of the desktop app the engine answers for itself');
});

test('the semicolon that ends an import closes the list', () => {
  const rows = [Object.assign(proposal(['Map', 'Interface', 9164, 'java.util', 'Map;'], shapedAt('import java.util.Map|\n')), { filterText: 'Map;' }), Object.assign(proposal(['java.util.function', 'Module', 9164, '', 'java.util.function.${0:*};'], shapedAt('import java.util.Map|\n')), { filterText: 'java.util.function.${0:*};' }), Object.assign(proposal(['Mapper', 'Class', 9164, 'java.util', 'Mapper'], shapedAt('import java.util.Map|\n')), { filterText: 'Mapper' })];
  const text = 'import java.util.Map\n', { items } = shapeCompletions(vscode, documentOf(text), new Position(0, 20), { isIncomplete: true, items: rows });
  assert.deepEqual(items.map(item => item.filterText).sort(), ['Map', 'Mapper', 'java.util.function.']);
});

/** A package as the engine names it: by its whole name, which it writes again from the first of the names on. isImport: in an import the end of the line comes with it. */
function packageRow(name, document, position, isImport = true) {
  const text = document.getText(), at = document.offsetAt(position), start = document.positionAt(at - /[\p{L}\p{N}_$.]*$/u.exec(text.slice(0, at))[0].length); let end = at; while (/[\p{L}\p{N}_$]/u.test(text[end] ?? '')) end++;
  return Object.assign(new CompletionItem(name, CompletionItemKind.Module), { sortText: '999999164', filterText: isImport ? `${name}.\${0:*};` : name, insertText: new SnippetString(isImport ? `${name}.\${0:*};` : name), range: { inserting: new Range(start, position), replacing: new Range(start, document.positionAt(end)) } });
}

test('behind a dot a package is known by the rest of its name', () => {
  const at = (marked, names, options = {}) => {
    const document = documentOf(marked.replace('|', '')), offset = marked.indexOf('|'), position = document.positionAt(offset), { items } = shapeCompletions(vscode, document, position, { isIncomplete: false, items: names.map(name => packageRow(name, document, position, options.isImport)) }, options);
    const written = item => ['inserting', 'replacing'].map(mode => `${document.getText().slice(0, document.offsetAt(item.range[mode].start))}${item.insertText.value}${document.getText().slice(document.offsetAt(item.range[mode].end))}`.split('\n')[position.line].trim()); return items.sort((a, b) => a.sortText < b.sortText ? -1 : 1).map(item => [item.label, item.filterText, ...written(item)]);
  };
  const names = ['java.util.logging', 'java.util.concurrent.locks'];
  assert.deepEqual(at('import java.util.|\n', names), [['java.util.concurrent.locks', 'concurrent.locks.', 'import java.util.concurrent.locks.', 'import java.util.concurrent.locks.'], ['java.util.logging', 'logging.', 'import java.util.logging.', 'import java.util.logging.']]);
  assert.deepEqual(at('import java.util.lo|cks\n', names).map(row => row.slice(2)), [['import java.util.concurrent.locks.cks', 'import java.util.concurrent.locks.'], ['import java.util.logging.cks', 'import java.util.logging.']]); assert.deepEqual(at('import java.util.Li|\n', names).map(([name]) => name), ['java.util.concurrent.locks'], 'the l of logging is a small one');
  assert.deepEqual(at('import java.util.Li|\n', names, { letters: 'none' }).length, 2);
  // In front of the first dot the whole name is typed, and what another package begins with is no part of it.
  assert.deepEqual(at('import jav|\n', ['java.util']), [['java.util', 'java.util.', 'import java.util.', 'import java.util.']]); assert.deepEqual(at('import java.uti|\n', ['java.util', 'javax.util']).map(row => row.slice(0, 3)), [['java.util', 'util.', 'import java.util.'], ['javax.util', 'javax.util.', 'import javax.util.']]);
  assert.deepEqual(at(inMethod('java.util.|'), names, { isImport: false }).map(row => row.slice(1, 3)), [['concurrent.locks', 'java.util.concurrent.locks.'], ['logging', 'java.util.logging.']], 'in code as well');
  // The dot stands there already, letters go on behind the caret, or the line ends behind a package.
  assert.deepEqual(at(inMethod('java.ut|.List'), ['java.util'], { isImport: false }).map(([, , entered]) => entered), ['java.util.List']); assert.deepEqual(at(inMethod('java.ut|x'), ['java.util'], { isImport: false }).map(row => row.slice(2)), [['java.utilx', 'java.util']]); assert.deepEqual(at('module lamp {\n    exports lamp.sh|;\n}\n', ['lamp.shade'], { isImport: false }).map(row => row.slice(2)), [['exports lamp.shade;', 'exports lamp.shade;']]);
  // In code the engine writes a class with its package as well.
  const code = inMethod('java.util.reg').replace('\n    }', '\n        return;\n    }'), whole = documentOf(code), caret = whole.positionAt(code.indexOf('.reg') + 4), from = whole.positionAt(code.indexOf('java.util.reg')), range = () => ({ inserting: new Range(from, caret), replacing: new Range(from, caret) });
  const told = shapeCompletions(vscode, whole, caret, { items: [Object.assign(new CompletionItem('GregorianCalendar', CompletionItemKind.Class), { detail: 'java.util.GregorianCalendar', filterText: 'java.util.GregorianCalendar', insertText: new SnippetString('java.util.GregorianCalendar'), range: range() }), Object.assign(new CompletionItem('ArrayList', CompletionItemKind.Constructor), { detail: 'java.util.ArrayList', filterText: 'java.util.ArrayList<>(${0})', insertText: new SnippetString('java.util.ArrayList<>(${0})'), range: range() })] }, { letters: 'none' }).items;
  assert.deepEqual(told.map(item => [item.filterText, item.insertText.value, item.range.inserting.start.character, item.range.inserting.end.character]), [['GregorianCalendar', 'GregorianCalendar', 18, 21], ['ArrayList', 'ArrayList<>(${0})', 18, 21]]);
  // A row that says no place goes over the word at the caret, which is the part behind the last dot.
  const document = documentOf('import java.util.lo\n'), position = new Position(0, 19), [row] = shapeCompletions(vscode, document, position, { items: [Object.assign(packageRow(names[0], document, position), { range: undefined })] }).items; assert.deepEqual([row.insertText.value, row.range], ['logging.', undefined]);
});

test('a row is known by its name and by nothing that the engine writes behind it', () => {
  // [the text the engine compares the letters with, its kind, what is typed for the row]
  const given = [['concat(String str) : String', 'Method', 'concat'], ['charAt(int) : char', 'Method', 'charAt'], ['ArrayList<>(${0})', 'Constructor', 'ArrayList'], ['Runnable() {\n\t${0}\n};', 'Constructor', 'Runnable'], ['Future<V>() {\n\t${0}\n};', 'Constructor', 'Future'], ['SuppressWarnings ', 'Interface', 'SuppressWarnings'], ['value = ', 'Property', 'value'], ['new ', 'Keyword', 'new'], ['List;', 'Interface', 'List'], ['java.util.${0:*};', 'Module', 'java.util.'], ['@param', 'Text', '@param'], ['Größe$1()', 'Method', 'Größe$1'], ['this.count', 'Field', 'this.count'], ['name', 'Variable', 'name'], ['() {\n\t${0}\n}', 'Constructor', '(']];
  const text = inMethod(''), position = new Position(9, 8), items = given.map(([filterText, kind]) => Object.assign(new CompletionItem(filterText, CompletionItemKind[kind]), { filterText, insertText: new SnippetString(filterText), range: { inserting: new Range(position, position), replacing: new Range(position, position) } }));
  const found = shapeCompletions(vscode, documentOf(text), position, { isIncomplete: false, items }).items, typed = new Map(found.map(item => [item.label, item.filterText])); assert.deepEqual(given.map(([label]) => typed.get(label)), given.map(([, , name]) => name));
});

test('the name of a module has no dot behind it, that of a package in the same declaration has one', () => {
  for (const [code, name, sort, after] of [['requires java.sq|;', 'java.sql', 'module', 'java.sql'], ['exports demo\n        to java.sq|;', 'java.sql', 'module', 'java.sql'], ['uses java.uti|;', 'java.util', 'package', 'java.util.']]) {
    const text = `module lamp {\n    ${code}\n}\n`, document = documentOf(text.replace('|', '')), position = document.positionAt(text.indexOf('|')), from = new Position(position.line, position.character - /[\w.]+(?=\|)/u.exec(code)[0].length);
    const item = Object.assign(new CompletionItem({ label: name, description: `(${sort})` }, CompletionItemKind.Module), { detail: `(${sort}) ${name}`, sortText: '999999215', filterText: name, insertText: new SnippetString(name), range: { inserting: new Range(from, position), replacing: new Range(from, position) } });
    const [row] = shapeCompletions(vscode, document, position, { items: [item] }).items; assert.equal(`java.${row.insertText.value}`, after, code);
  }
});

test('a keyword that the engine left out has its first letter as it is typed', () => {
  // For the types of a class that is not imported the engine has no row at all, and `short` was written over `Str`.
  const words = (code, letters) => shaped(inMethod(code), [], { letters }).names; assert.deepEqual(words('new ArrayList<S|>()', 'first'), []); assert.deepEqual(words('new ArrayList<S|>()', 'none').sort(), ['short', 'super', 'switch']); assert.deepEqual(words('use(s|)', 'first').sort(), ['short', 'super', 'switch']);
});

test('where the name of a field is typed no keyword is listed', () => {
  const words = code => shaped(`class Lamp {\n    ${code}\n}\n`, []).names;
  for (const code of ['private String n|', 'List<Map<String, int[]>> n|', 'int[] n|', 'java.util.List<String>[] n|', 'void go() throws n|']) assert.deepEqual(words(code), [], code);
  for (const code of ['private n|', 'n|', '@Deprecated n|', '@java.lang.Deprecated n|', 'int size; n|', 'public static <T extends Lamp> n|']) assert.deepEqual(words(code), ['non-sealed'], code);
});

test('the engine tells more of a package, and only the rest of its name is still written', async () => {
  const document = documentOf('import java.util.lo\n'), position = new Position(0, 19), result = markJdtCompletions(vscode, document, position, { isIncomplete: false, items: [packageRow('java.util.logging', document, position)] }), [item] = shapeCompletions(vscode, document, position, result).items;
  // The answer of the engine is an item of its own, with the whole name and the range in front of all of it.
  const resolved = await resolveJdtCompletion(vscode, item, {}, async () => Object.assign(packageRow('java.util.logging', document, position), { documentation: 'told' }));
  assert.deepEqual([resolved.documentation, resolved.insertText.value, resolved.filterText, resolved.sortText], ['told', 'logging.', 'logging.', item.sortText]); assert.deepEqual([item.range.inserting.start.character, item.range.replacing.start.character], [17, 17]);
});

test('behind new the classes stand as near as they are, and those that fit the expected type first', () => {
  const row = (name, number, pack) => [name, 'Constructor', number, pack, `${name}()`];
  const objects = [row('ObjDoubleConsumer', 8843, 'java.util.function'), row('ObjID', 8843, 'java.rmi.server'), row('Object', 8603, 'java.lang'), row('Objects', 8843, 'java.util')];
  assert.deepEqual(shaped(inMethod('Object o = new Obj|;'), objects).names, ['Object', 'Objects', 'ObjDoubleConsumer', 'ObjID']); assert.deepEqual(shaped(inMethod('new Obj|'), objects.map(([name, kind, , ...rest]) => [name, kind, 9164, ...rest])).names, ['Object', 'Objects', 'ObjDoubleConsumer', 'ObjID']);
  assert.deepEqual(shaped(inMethod('throw new Runt|;'), [row('RuntimeErrorException', 8684, 'javax.management'), row('RuntimeException', 8684, 'java.lang'), row('RuntimeMXBean', 9164, 'java.lang.management')]).names, ['RuntimeException', 'RuntimeErrorException', 'RuntimeMXBean']);
  assert.deepEqual(shaped(inMethod('var d = new Dat|;'), [row('Data', 9164, 'javax.xml.crypto'), row('DataFlavor', 9164, 'java.awt.datatransfer'), row('Date', 9164, 'java.util')]).names, ['Date', 'DataFlavor', 'Data']);
  // The list that was recorded for a List<String>, without the two rows of the original's own making.
  const lists = [row('Spare', 9164, 'demo'), row('Vector', 8684, 'java.util'), row('CopyOnWriteArrayList', 8684, 'java.util.concurrent'), row('LinkedList', 8684, 'java.util'), row('ArrayList', 8684, 'java.util'), row('Stack', 8684, 'java.util')], of = options => shaped(inMethod('List<String> l = new |;'), lists, options).names;
  assert.deepEqual(of(), ['ArrayList', 'LinkedList', 'Stack', 'Vector', 'CopyOnWriteArrayList', 'Spare']);
  const recent = ['demo.Spare', 'java.util.Stack']; assert.deepEqual(of({ recent }), ['Stack', 'ArrayList', 'LinkedList', 'Vector', 'CopyOnWriteArrayList', 'Spare'], 'what was chosen lately goes first among those that fit');
  // Of a type that is not imported yet the engine doesn't know what fits it. The type itself stands first.
  const near = [row('Comparable', 9164, 'java.lang'), row('Comparator', 9164, 'java.util'), row('CompareGenerator', 9163, 'com.sun.org.apache')], first = code => shaped(inMethod(code), near).names[0];
  for (const code of ['Comparator<String> c = new Compar|', 'Comparator<Map<String, List<String>>> c = new Compar|;', 'final java.util.Comparator<String> c =\n            new Compar|;', 'Comparator<String>[] all = new Compar|', 'Comparator all = new Compar|']) assert.equal(first(code), 'Comparator', code); for (const code of ['new Compar|', 'size = new Compar|', 'use(size < 3, new Compar|)', 'Object c = new Compar|']) assert.equal(first(code), 'Comparable', code);
  // The engine marks Integer as old, because its constructors are. It is still the only one that is a Number.
  const numbers = of => [['InternalError', 'java.lang', of], ['Integer', 'java.lang', 8763, [1]], ['IntSummaryStatistics', 'java.util', of]].map(([name, pack, number, tags]) => [...row(name, number, pack), tags]);
  assert.deepEqual(shaped(inMethod('Number n = new Int|;'), numbers(9163)).names, ['Integer', 'InternalError', 'IntSummaryStatistics']); assert.deepEqual(shaped(inMethod('Object o = new Int|;'), numbers(8763)).names, ['InternalError', 'IntSummaryStatistics', 'Integer']);
});

test('the command behind a new object learns that its brackets are empty', () => {
  const told = (text, code = 'throw new Lam|;', number = 9163) => shaped(inMethod(code), [['Lamp', 'Constructor', number, 'demo', text]]).items.find(item => item.label.label === 'Lamp').command.arguments[1].isNew;
  const { items: [missing] } = shaped(inMethod('seal|').replace('        seal', '    }\n    seal').replace('seal\n    }', 'seal'), []); assert.deepEqual([missing.label, missing.isOwn], ['sealed', true], 'a keyword that the engine left out is ours');
  assert.equal(told('Lamp()'), true); assert.equal(told('Lamp(${0})'), undefined); assert.equal(told('Lamp'), undefined, 'the brackets stand there already'); assert.equal(told('Lamp() {\n\t${0}\n};'), true, 'of another type than the wanted one only the name comes'); assert.equal(told('Lamp() {\n\t${0}\n};', 'Lamp lamp = new Lam|;', 8684), undefined, 'the braces get the methods');
});

test('a nested class of a library stands behind the classes of the packages that are used every day', () => {
  const row = (name, kind, pack) => [name, kind, 9164, pack, name], rows = [row('BigDecimalLayoutForm', 'Enum', 'java.util.Formatter'), row('BigDecimal', 'Class', 'java.math'), row('BigDecoder', 'Class', 'sun.misc')], names = (code, given = rows) => shaped(code, given).names.filter(name => given.some(([own]) => own === name));
  assert.deepEqual(names(inMethod('BigDec|')), ['BigDecimal', 'BigDecimalLayoutForm']); assert.deepEqual(names(inMethod('BigDec|', 'String')), ['BigDecimal', 'BigDecimalLayoutForm'], 'java.util.* brings no class that is nested in one of its classes');
  // Its class is imported, or it is of the project.
  assert.deepEqual(names(inMethod('BigDec|').replace('java.util.*;', 'java.util.Formatter;')), ['BigDecimalLayoutForm', 'BigDecimal']); assert.deepEqual(names(inMethod('BigDec|').replace('java.util.*;', 'java.util.Formatter.*;')), ['BigDecimalLayoutForm', 'BigDecimal']);
  assert.deepEqual(names(inMethod('Par|'), [row('Parser', 'Class', 'java.net'), row('Part', 'Class', 'demo.Spare')]), ['Part', 'Parser']);
});

test('behind a name that is only being declared no static member of a class far away is listed', () => {
  const far = [['cbrt(double a) : double', 'Method', 9211, 'java.lang.Math'], ['cbrt(double a) : double', 'Method', 9211, 'java.lang.StrictMath']]; for (const code of ['int count.c|', 'String name.c|', 'int count.|']) assert.deepEqual(shaped(inMethod(code), [...far, ['clone() : Object', 'Method', 9163, 'Object']]).names, ['clone()'], code);
  // The engine names the package of a class that is not imported yet, and of nothing else that stands before the dot.
  assert.deepEqual(shaped(inMethod('Objects.requireNonNullE|'), [['requireNonNullElse(T a, T b) : T', 'Method', 9163, 'java.util.Objects']]).names, ['requireNonNullElse(T a, T b)']); assert.deepEqual(shaped(inMethod('TimeUnit.SEC|'), [['SECONDS : TimeUnit', 'Field', 9162, 'java.util.concurrent.TimeUnit']]).names, ['SECONDS']);
  for (const code of ['Math.cb|', 'java.lang.Math.cb|']) assert.deepEqual(shaped(inMethod(code), [['cbrt(double a) : double', 'Method', 9179, 'Math']]).names, ['cbrt(double a)'], code);
});

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE;
test('typed into the list of Code OSS the semicolon of an import closes it, and Enter leaves the line', { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' }, async t => {
  const frame = smallPage(), list = await loadList(checkout, true); t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const place = ({ start, end }) => ({ startLineNumber: start.line + 1, startColumn: start.character + 1, endLineNumber: end.line + 1, endColumn: end.character + 1 });
  // The engine finds its classes by the name with the semicolon behind it.
  const engine = { _debugDisplayName: 'engine', triggerCharacters: ['.'], async provideCompletionItems(model, { lineNumber, column }) {
    const text = model.getValue(), document = documentOf(text), position = new Position(lineNumber - 1, column - 1), at = document.offsetAt(position), where = shapedAt(`${text.slice(0, at)}|${text.slice(at)}`);
    const rows = ['Map', 'Mapping'].map(name => Object.assign(proposal([name, 'Class', 9164, 'java.util', `${name};`], where), { filterText: `${name};` })), found = shapeCompletions(vscode, document, position, { isIncomplete: true, items: rows });
    return { incomplete: true, suggestions: found.items.map(({ label, sortText, filterText, insertText, range }) => ({ label, kind: 5, sortText, filterText, insertText: insertText.value, insertTextRules: 4, range: { insert: place(range.inserting), replace: place(range.replacing) } })) };
  } };
  const page = openEditor(list, frame, 'import java.util.|\n\nclass Lamp { }\n', [engine], time => t.mock.timers.tick(time));
  for (const sign of 'Map') { page.type(sign); await page.pass(100); } page.ask(); await page.pass(100); assert.deepEqual([page.state(), page.rows()], ['open', ['Map', 'Mapping']]);
  page.type(';'); await page.pass(100); assert.equal(page.state(), 'hidden'); page.accept(); assert.equal(page.line(), 'import java.util.Map;|');
});

test('typed into the list of Code OSS an import takes the class and not a package of its letters', { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' }, async t => {
  const frame = smallPage(), list = await loadList(checkout, true); t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const place = ({ start, end }) => ({ startLineNumber: start.line + 1, startColumn: start.character + 1, endLineNumber: end.line + 1, endColumn: end.character + 1 }), asked = [];
  const classes = { 'java.util.': ['Formatter', 'LinkedList', 'List', 'ListIterator', 'Locale', 'ResourceBundle', 'ServiceLoader', 'Set'], 'java.util.regex.': ['Matcher', 'Pattern'] }, packages = ['java.util', 'java.util.concurrent', 'java.util.concurrent.atomic', 'java.util.function', 'java.util.logging', 'java.util.regex', 'java.util.stream'];
  // The list is whole, so nobody is asked at the letters behind the dot.
  const engine = { _debugDisplayName: 'engine', triggerCharacters: ['.'], async provideCompletionItems(model, { lineNumber, column }) {
    const text = model.getValue(), document = documentOf(text), position = new Position(lineNumber - 1, column - 1), at = document.offsetAt(position), where = shapedAt(`${text.slice(0, at)}|${text.slice(at)}`), written = /[\w.]*$/u.exec(text.slice(0, at))[0], outer = written.replace(/\w*$/u, ''), typed = written.slice(outer.length); asked.push(written);
    const items = [...packages.filter(name => name.startsWith(written)).map(name => packageRow(name, document, position)), ...(classes[outer] ?? []).filter(name => name.startsWith(typed)).map(name => Object.assign(proposal([name, 'Class', 9164, outer.slice(0, -1), `${name};`], where), { filterText: `${name};` }))];
    return { incomplete: false, suggestions: shapeCompletions(vscode, document, position, { isIncomplete: false, items }).items.map(({ label, kind, sortText, filterText, insertText, range }) => ({ label, kind: kind === CompletionItemKind.Module ? 8 : 5, sortText, filterText, insertText: insertText.value, insertTextRules: 4, range: { insert: place(range.inserting), replace: place(range.replacing) } })) };
  } };
  const typed = async (code, gap) => { const page = openEditor(list, frame, 'import |\n\nclass Lamp { }\n', [engine], time => t.mock.timers.tick(time)); for (const sign of code) { page.type(sign); await page.pass(gap); } return page; };
  for (const gap of [140, 300]) for (const [code, first] of [['java.util.Li', 'LinkedList'], ['java.util.Lis', 'List'], ['java.util.Se', 'ServiceLoader'], ['java.util.Re', 'ResourceBundle'], ['java.util.str', 'java.util.stream'], ['java.util.ato', 'java.util.concurrent.atomic'], ['java.ut', 'java.util'], ['java.util.regex.Pa', 'Pattern']]) {
    const page = await typed(code, gap); assert.equal(page.state(), 'open', code); const rows = page.rows(); assert.equal(rows[0], first, `${code} at ${gap} ms`); if (/\.[A-Z]\w*$/u.test(code)) assert.deepEqual(rows.filter(name => name.includes('.')), [], 'no package begins with a capital letter');
    page.accept(); assert.equal(page.line(), `import ${first.includes('.') ? `${first}.` : code.replace(/\w+$/u, first)}|`);
  }
  // Nothing fits any more: the list goes, and Enter is a new line. Another dot asks the engine again.
  assert.equal((await typed('java.util.Fu', 140)).state(), 'hidden'); assert.equal((await typed('java.util.Fu', 300)).state(), 'hidden');
  asked.length = 0; const next = await typed('java.util.regex.', 140); assert.equal(asked.at(-1), 'java.util.regex.'); assert.deepEqual(next.rows(), ['Matcher', 'Pattern']);
});

test('what the code before a place says of it', () => {
  const facts = code => { const text = inMethod(code), at = text.indexOf('|'); const { isStatement, isMember, isValue, isVoid, isSwitch, follows } = codeBefore(text.slice(0, at), at); return [isStatement && 'statement', isMember && 'member', isValue && 'value', isVoid && 'void', isSwitch && 'switch', ...follows].filter(Boolean).join(' '); };
  assert.equal(facts('|'), 'statement void'); assert.equal(facts('int a = |'), 'void'); assert.equal(facts('if (a) b(); |'), 'statement void else'); assert.equal(facts('try { a(); } catch (E e) { } |'), 'statement void catch finally'); assert.equal(facts('do { a(); } |'), 'statement void while'); assert.equal(facts('switch (a) { |'), 'statement void switch'); assert.equal(facts('a |'), 'value void'); assert.equal(facts('return |'), 'void'); assert.equal(facts('new Runnable() { |'), 'member void');
});

// ----- Postfix templates
const TYPES = { name: 'String', all: 'List<String>', parts: 'String[]', ok: 'boolean', size: 'int', error: 'Exception', any: 'Object', numbers: 'List<Integer>', '"text"': 'String', 'name.trim()': 'String', 'String.class': 'Class<String>', 'int[].class': 'Class<int[]>', 'size++': 'int', 'size--': 'int' }, typeOf = code => TYPES[code] ?? (/isEmpty\(\)$|equals\(|>/u.test(code) ? 'boolean' : /^\d+$/u.test(code) ? 'int' : undefined);
const wrapped = code => `class Spare {\n    int size;\n    int run(int size, String name, List<String> all, boolean ok, String[] parts, Exception error, Object any, List<Integer> numbers) throws Exception {\n        ${code.replaceAll('\n', '\n        ')}\n        return 1;\n    }\n}\n`;
function templatesAt(code, more = {}) {
  const marked = wrapped(code), at = marked.indexOf('|'), text = marked.replace('|', ''), place = receiverAt(text, at), types = place && [...new Set([place.inner, place.outer])].map(start => ({ start, end: place.dot, type: typeOf(text.slice(start, place.dot)) })).filter(item => item.type); return { text, at, place, list: postfixTemplates(text, at, { types, ...more }) };
}

test('the postfix templates write what they wrote in IntelliJ IDEA', () => {
  for (const [code, wanted, ...imports] of seen) {
    const { text, place, list } = templatesAt(code), made = list.find(item => item.key === place.prefix); assert.ok(made, code);
    const body = made.body.replaceAll('\n', '\n        ').replaceAll('\t', '    ').replace(/\$1|\$\{1:([^}]*)\}|\$0/u, (_, word) => word ? `«${word}»` : '|').replace(/\$\d/gu, '').replace(/\$\{\d:([^}]*)\}/gu, '$1').replace(/\\([\\$}])/gu, '$1');
    assert.equal(text.slice(0, made.start) + body + text.slice(made.end), wrapped(wanted), code); assert.deepEqual(made.imports.filter(name => !/ArrayList$/u.test(name) || imports.length), imports.filter(name => !/^java\.util\.List$/u.test(name)), code);
  }
});

test('the templates fit the type of the expression', () => {
  const keys = (code, more) => templatesAt(code, more).list.map(item => item.key).join(' ');
  assert.equal(keys('name.|'), 'arg cast castvar format inst instanceof lambda nn notnull null opt par reqnonnull return serr souf sout soutv switch synchronized try var'); assert.equal(keys('all.|'), 'arg cast castvar for fori forr inst instanceof iter lambda nn notnull null opt par reqnonnull return serr souf sout soutv synchronized toList toSet try var');
  assert.equal(keys('String s = name.|;'), 'arg cast format opt par reqnonnull switch', 'in an expression'); assert.equal(keys('ok.|'), '', 'a primitive value shows nothing before a letter'); assert.equal(keys('ok.a|'), 'arg assert'); assert.equal(keys('size.o|'), 'opt'); assert.equal(keys('error.th|'), 'throw'); assert.deepEqual(templatesAt('parts.to|').list.map(item => item.example), ['Arrays.asList(exp)', 'List.of(exp)']); assert.equal(keys('name.so|', { off: ['souf'] }), 'sout soutv');
  // The one for exceptions comes where the statement ends, not in front of its semicolon.
  assert.equal(keys('name.tr|'), 'try'); assert.equal(keys('name.tr|;'), ''); assert.equal(keys('name.trim().|;'), keys('name.trim().|').replace(' try', '')); assert.equal(keys('name.so|;'), 'souf sout soutv');
  // A comment behind the statement ends its line, with the line ends of Windows as well, and capitals find a key as small letters do.
  const windows = code => { const marked = wrapped(code).replaceAll('\n', '\r\n'), at = marked.indexOf('|'); return postfixTemplates(marked.replace('|', ''), at).map(item => item.key).join(' '); };
  for (const code of ['name.so|', 'name.so| // note', 'name.so|; // note', 'name.so|;\t', 'name.so| /* note */', 'name.so|; /* one */ /* two */ // three']) { assert.equal(keys(code), 'souf sout soutv', code); assert.equal(windows(code), 'souf sout soutv', code); } assert.equal(keys('name.SO|'), 'souf sout soutv'); assert.equal(keys('name.so| + 1;'), '');
  // A comment that goes on over the next line ends no line, and one in front of the semicolon would keep the semicolon behind it.
  for (const code of ['name.so| /* note\ngoes on */', 'name.so| /* note */;', 'name.so| /* note */ + 1;']) assert.equal(keys(code), '', code);
  // The class of a type and an increment behind its variable end a value as a name does.
  assert.equal(templatesAt('Object kind = int[].class.|;').place.text, 'int[].class'); assert.equal(keys('Object kind = String.class.|;'), 'arg cast opt par reqnonnull'); assert.match(keys('String.class.|'), /^arg cast castvar inst .* var$/u); assert.equal(templatesAt('Object kind = class.|;').place, undefined, 'the word alone begins a class');
  assert.equal(templatesAt('size++.so|;').place.text, 'size++'); assert.equal(keys('size++.so|;'), 'souf sout soutv'); assert.equal(keys('run(size--.pa|);'), 'par'); assert.equal(templatesAt('size+ +.so|;').place, undefined, 'two signs that do not touch add something');
  // A number is kept under another type as an object is: among the commands it shows that without a letter, like the rest of its templates.
  assert.equal(keys('size.cas|'), 'cast castvar'); assert.equal(keys('size--.|;', { isCommand: true }), 'arg cast castvar fori forr lambda opt par return serr souf sout soutv switch var'); assert.equal(keys('size--.|;'), '');
  // Among the commands a value that is calculated with has no switch; the slash of a comment calculates nothing.
  const switched = code => templatesAt(code, { isCommand: true }).list.some(item => item.key === 'switch');
  assert.deepEqual(['String s = name.|;', 'String s = name.| // note', 'String s = name.| /* note */;', 'String s = name.| + "";', 'int half = size.| / 2;', 'int half = size.|/2;', 'String s = name.| /* note */ + "";', 'boolean is = name.| instanceof String;'].map(switched), [true, true, true, false, false, false, false, false]);
  assert.equal(keys('Math.|', { types: [] }), '', 'a class is no expression'); assert.match(keys('"a".|', { types: [] }), /^arg cast castvar format lambda /u); assert.match(keys('name.|', { types: undefined }), /if .*sout/u); assert.equal(keys('// name.|'), ''); assert.equal(keys('"a.|"'), ''); assert.equal(keys('name .|'), '');
  assert.deepEqual(['a > 1', 'a == b', '!ok', 'ok', 'a && b', 'name.isEmpty()', '!(a && b)'].map(opposite), ['a <= 1', 'a != b', 'ok', '!ok', '!(a && b)', '!name.isEmpty()', '(a && b)']);
  const { enum: offered } = [require('../package.json').contributes.configuration].flat().map(section => section.properties?.['rocketbrain.java.postfixDisabled']).find(Boolean).items; assert.deepEqual(offered, Object.keys(EXAMPLES), 'each of them can be turned off');
});

test('the source that is asked for types holds the expression as a value', () => {
  const { text, at, place } = templatesAt('name.trim().so|'), asked = typedSource(text, place, at); assert.match(asked.text, /\n {8}var rocketbrain\$ = name\.trim\(\);\n {8}return 1;/u); assert.equal(asked.text.slice(asked.at - 6, asked.at), 'trim()'); const inner = templatesAt('run(size.pa|);'); assert.match(typedSource(inner.text, inner.place, inner.at).text, /\n {8}run\(size\);\n/u);
});

test('the provider asks for the types and adds imports', async () => {
  const text = wrapped('name.op').replace('name.op\n', 'name.op\n'), at = text.indexOf('name.op') + 7, document = documentOf(text); let provider; const asked = [];
  const host = { ...vscode, workspace: { getConfiguration: () => ({ get: (_, value) => value }) }, languages: { registerCompletionItemProvider: (_, given) => { provider = given; return { dispose() {} }; } }, commands: { executeCommand: async (id, uri, source, place) => { asked.push(id); const start = source.indexOf('= name;') + 2; return [{ start, end: place, type: 'String' }]; } } };
  registerJavaPostfixTemplates(host); const items = await provider.provideCompletionItems(document, document.positionAt(at), {}); assert.deepEqual(asked, ['rocketbrain.java.expressionTypes']); assert.deepEqual(items.map(item => [item.label.label, item.insertText.value, item.filterText, item.additionalTextEdits.map(edit => edit.newText.trim())]), [['opt', 'Optional.ofNullable(name)$0', 'opt', ['import java.util.Optional;', '']]]);
  const gone = items[0].additionalTextEdits[1].range; assert.equal(text.slice(document.offsetAt(gone.start), document.offsetAt(gone.end)), 'name.'); assert.equal(document.offsetAt(items[0].range.start), at - 2);
  assert.equal(items[0].sortText[0], '~', 'behind the members');
});
