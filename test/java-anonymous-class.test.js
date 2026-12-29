'use strict';

// Completing an interface or an abstract class behind `new` writes the anonymous class with its methods
// (docs/desktop-04880-java-completion.md, src/java/anonymous-class.js). The editor and the Java engine are small stand-ins: the engine
// answers as Eclipse JDT does, with its own layout, its TODO lines and the methods by the alphabet. The list, the completed text, the
// command behind the completion and smart completion are the real ones.

const assert = require('node:assert/strict');
const test = require('node:test');
const { FILL, anonymousAt, anonymousHead, anonymousProposal, classBody, fillAnonymous, importsFor, inDeclaredOrder, methodsIn, registerAnonymousClass, variableBefore } = require('../src/java/anonymous-class');
const { codeOf, partners } = require('../src/java/closing-keys');
const { shapeCompletions } = require('../src/java/completion-list');
const { jdtCommand, markJdtCompletions, resolveJdtCompletion, runOriginalCompletionCommand } = require('../src/java/jdt-completion-acceptance');
const { createExpectedCompletion } = require('../src/java/expected-completion-vscode');

// ---- the proposal of the engine and the place of the class

test('the engine proposes an anonymous class as a name with empty braces', () => {
  assert.deepEqual(anonymousProposal('Runnable() {\n\t${0}\n};'), { name: 'Runnable', generics: '', isOpen: false });
  assert.deepEqual(anonymousProposal('Comparator<String>() {\n\t$0\n}'), { name: 'Comparator', generics: '<String>', isOpen: false });
  assert.deepEqual(anonymousProposal('Shelf<${1:E}>(${2:size}) {\n\t${0}\n}'), { name: 'Shelf', generics: '<E>', isOpen: true });
  assert.deepEqual(anonymousProposal('java.util.AbstractList<>() {\n\t${0}\n}'), { name: 'java.util.AbstractList', generics: '<>', isOpen: true });
  for (const other of ['ArrayList<>()', 'Runnable', 'run() {\n\t${0}\n}\n', 'public void run() {\n\t${0}\n}']) assert.equal(anonymousProposal(other), undefined, other);
});

test('types that the engine left open come from the variable', () => {
  const declared = variableBefore('    Shelf<String> shelf = new ', 29); assert.deepEqual(declared, { name: 'Shelf', generics: '<String>' });
  assert.deepEqual(variableBefore('    Map<String,\n        List<Part>> parts =\n            new ', 59), { name: 'Map', generics: '<String,\n        List<Part>>' });
  assert.deepEqual(variableBefore('    Runnable job = new ', 23), { name: 'Runnable', generics: '' }); for (const none of ['    return new ', '    use(new ', '    Shelf<String> shelf = wrap(new ', '    shelf = new ']) assert.equal(variableBefore(none, none.length), undefined, none);
  assert.equal(anonymousHead({ name: 'Shelf', generics: '<E>', isOpen: true }, declared), 'Shelf<String>'); assert.equal(anonymousHead({ name: 'Rack', generics: '<T>', isOpen: true }, declared), 'Rack<String>', 'as many types as the variable has');
  assert.equal(anonymousHead({ name: 'Rack', generics: '<K, V>', isOpen: true }, declared), 'Rack<>'); assert.equal(anonymousHead({ name: 'Rack', generics: '<>', isOpen: true }, declared), 'Rack<>'); assert.equal(anonymousHead({ name: 'Shelf', generics: '<>', isOpen: true }, declared), 'Shelf<String>');
  assert.equal(anonymousHead({ name: 'Shelf', generics: '<Integer>', isOpen: false }, declared), 'Shelf<Integer>', 'what the engine knows stays'); assert.equal(anonymousHead({ name: 'Shelf', generics: '<E>', isOpen: true }, undefined), 'Shelf<>');
});

test('a class is never created with a wildcard', () => {
  const head = (generics, proposal = {}) => anonymousHead({ name: 'Shelf', generics: '<E>', isOpen: true, ...proposal }, { name: 'Shelf', generics });
  assert.deepEqual(['<? super String>', '<? extends Part>', '<?>', '< ?  extends List<? extends Part> >', '<List<?>>', '<@Marked String>'].map(generics => head(generics)), ['Shelf<String>', 'Shelf<Part>', 'Shelf<Object>', 'Shelf<List<? extends Part>>', 'Shelf<List<?>>', 'Shelf<@Marked String>'], 'only the types of the class itself count');
  assert.equal(head('<? super Map<String, Part>, ?, Integer>', { generics: '<K, V, W>' }), 'Shelf<Map<String, Part>, Object, Integer>'); assert.equal(head('<?>', { generics: '<? extends Part>', isOpen: false }), 'Shelf<Part>');
});

test('the class around the caret is found in code that is not finished', () => {
  const text = 'class Kettle {\n    void boil() {\n        Comparator<String> order = new java.util.Comparator <String> () {\n            \n        }\n    }\n', at = text.indexOf('{\n            \n') + 6, own = anonymousAt(text, at);
  assert.deepEqual({ type: own.type, isEmpty: own.isEmpty, before: own.before, new: text.slice(own.start, own.start + 3), braces: text.slice(own.open, own.close) }, { type: 'java.util.Comparator<String>', isEmpty: true, before: '=', new: 'new', braces: '{\n            \n        }' });
  assert.equal(anonymousAt(text, text.indexOf('boil() {') + 9), undefined, 'the braces of a method'); assert.equal(anonymousAt('new Thread(() -> {\n\n});', 19), undefined, 'the braces of a lambda');
  const filled = 'use(new Runnable() {\n    public void run() {\n        \n    }\n});'; assert.equal(anonymousAt(filled, filled.indexOf('        \n') + 8), undefined, 'inside a method of the class'); assert.equal(anonymousAt(filled, 21).isEmpty, false);
  assert.equal(anonymousAt('use(new Runnable() {\n', 20), undefined, 'braces that are not closed'); assert.equal(anonymousAt('return new Gauge(3) {\n}', 22).before, 'return');
});

// ---- the methods as the engine writes them, and as they are written here

const read = body => { const text = `new Shelf<String>() {${body}}`, code = codeOf(text); return methodsIn(text, code, partners(code), code.findIndex(token => token.value === '{')); };

test('what the engine wrote is read by its heads', () => {
  assert.deepEqual(read('\n\t@Override\n\tpublic int compare(String o1, String o2) {\n\t\t// TODO Auto-generated method stub\n\t\treturn 0;\n\t}\n'), [{ visibility: 'public', generics: '', type: 'int', name: 'compare', parameters: [{ type: 'String', name: 'o1' }, { type: 'String', name: 'o2' }], throws: '' }]);
  assert.deepEqual(read('\n\t@Override\n\tprotected String label(String unit, int... marks) throws java.io.IOException,\n\t\t\tException {\n\t\treturn null;\n\t}\n\n\t@Override\n\tint level() {\n\t\treturn 0;\n\t}\n'), [{ visibility: 'protected', generics: '', type: 'String', name: 'label', parameters: [{ type: 'String', name: 'unit' }, { type: 'int...', name: 'marks' }], throws: 'java.io.IOException, Exception' }, { visibility: '', generics: '', type: 'int', name: 'level', parameters: [], throws: '' }]);
  assert.deepEqual(read('@SuppressWarnings({"unchecked", "x"}) @Override public <T extends Comparable<T>> T[] copy(final T[] a, @Deprecated Map<String, List<T>> all) { return a; }').map(method => [method.generics, method.type, method.parameters.map(item => `${item.type} ${item.name}`).join(', ')]), [['<T extends Comparable<T>>', 'T[]', 'T[] a, Map<String, List<T>> all']]);
  assert.deepEqual(read('int size = 3; int[] marks = {1, 2}; { size++; } void clear() {}').map(method => method.name), ['clear'], 'fields and blocks are no methods');
});

const method = (head, parameters = []) => { const [, visibility = '', generics = '', type, name] = /^(?:(public|protected) )?(?:(<.*?>) )?(\S+) (\w+)$/u.exec(head); return { visibility, generics, type, name, parameters: parameters.map(item => { const at = item.lastIndexOf(' '); return { type: item.slice(0, at), name: item.slice(at + 1) }; }), throws: '' }; };
const chosen = body => `${body.text.slice(0, body.select[0])}«${body.text.slice(body.select[0], body.select[1])}»${body.text.slice(body.select[1])}`;

test('a method without a result has an empty line for the caret, one with a result gives its default back', () => {
  assert.equal(chosen(classBody([method('public void run')], { indent: '        ' })), '{\n            @Override\n            public void run() {\n                «»\n            }\n        }');
  assert.equal(chosen(classBody([method('public int compare', ['String o1', 'String o2'])], { indent: '    ', step: '  ' })), '{\n      @Override\n      public int compare(String o1, String o2) {\n        «return 0;»\n      }\n    }');
  const two = classBody([method('int level'), { ...method('protected String label', ['String unit', 'int... marks']), throws: 'Exception' }, method('public void clear')], { indent: '\t', step: '\t', eol: '\r\n' });
  assert.equal(chosen(two), '{\r\n\t\t@Override\r\n\t\tint level() {\r\n\t\t\t«return 0;»\r\n\t\t}\r\n\r\n\t\t@Override\r\n\t\tprotected String label(String unit, int... marks) throws Exception {\r\n\t\t\treturn "";\r\n\t\t}\r\n\r\n\t\t@Override\r\n\t\tpublic void clear() {\r\n\r\n\t\t}\r\n\t}', 'one empty line between two methods, and nothing on the line of a later method without a result');
});

test('default results and the names of parameters', () => {
  const results = list => [...classBody(list.map(item => method(...item)), { types: ['String', 'Part'] }).text.matchAll(/^ {8}(?:return (.*);)?$/gmu)].map(match => match[1] ?? '');
  assert.deepEqual(results([['public boolean has'], ['public Object[] all'], ['public <T> T[] copy'], ['public <K, T extends Part> T[][] deep'], ['public Iterator<String> walk'], ['public List<String> part'], ['public Long count'], ['public Part first'], ['public char sign'], ['public Optional<Part> any']]), ['false', 'new Object[0]', 'null', 'null', 'null', 'List.of()', '0L', 'null', '0', 'Optional.empty()']);
  assert.deepEqual(classBody([method('public Collection<Part> all')], { release: 8 }).text.includes('return null;'), true, 'List.of() came with Java 9'); assert.deepEqual(classBody([method('public Collection<Part> all'), method('public Set<Part> some')]).imports, ['java.util.List', 'java.util.Set']);
  const heads = (list, types) => [...classBody(list.map(item => method(...item)), { types }).text.matchAll(/\(([^)]*)\) \{/gu)].map(match => match[1]);
  // The name of one letter stood for the type parameter; the class was given String for it.
  assert.deepEqual(heads([['public boolean put', ['String e']], ['public void put', ['int index', 'String element']], ['public boolean has', ['Object o']], ['public <T> T[] copy', ['T[] a']], ['public boolean all', ['Collection<? extends String> c']], ['public void both', ['String t', 'Part u']], ['public void same', ['String t', 'String u']]], ['String', 'Part']),
    ['String s', 'int index, String element', 'Object o', 'T[] a', 'Collection<? extends String> c', 'String s, Part part', 'String s, String s1']);
  assert.deepEqual(classBody([{ ...method('public void accept'), parameters: [{ type: 'Map<String, Part>', name: 't' }] }], { types: ['Map<String,Part>'] }).text.includes('accept(Map<String, Part> map)'), true, 'the blanks of a type say nothing');
  assert.deepEqual(heads([['public int compare', ['String arg0', 'String arg1']], ['public void run', ['Runnable arg0', 'int arg1']]], []), ['String s, String s1', 'Runnable runnable, int i'], 'names that the engine does not know');
});

test('a default result means the type that the method gives back', () => {
  const result = (type, about) => { const { text, imports } = classBody([{ ...method('public int all'), type }], about); return [/return (.*);/u.exec(text)[1], ...imports]; }, isTaken = name => name === 'java.util.List';
  assert.deepEqual(result('List<String>', {}), ['List.of()', 'java.util.List']); assert.deepEqual(result('java.util.List<String>', {}), ['java.util.List.of()'], 'the engine writes the package where another type has the name'); assert.deepEqual(result('java.util.stream.Stream<String>', {}), ['java.util.stream.Stream.empty()']); assert.deepEqual(result('java.util.Map<String, java.awt.List>', {}), ['java.util.Map.of()']);
  assert.deepEqual(result('Collection<String>', { isTaken }), ['java.util.List.of()']); assert.deepEqual(result('Collection<String>', {}), ['List.of()', 'java.util.List']); assert.deepEqual(result('List', { isTaken }), ['null'], 'a List of another kind has no such method'); assert.deepEqual(result('demo.List<String>', {}), ['null']); assert.deepEqual(result('Kettle.Set', {}), ['null']);
  const variables = new Set(['T']); assert.deepEqual(result('T[]', { variables }), ['null'], 'a type parameter of the code around the class makes no array'); assert.deepEqual(result('T[][]', { variables }), ['null']); assert.deepEqual(result('Part[]', { variables }), ['new Part[0]']); assert.deepEqual(result('T', { variables }), ['null']);
});

test('an import comes only for a type that the text does not know', () => {
  const made = (text, names) => importsFor(text, names).map(change => change.text.trim()).join(' ');
  assert.equal(made('package demo;\n\nclass Kettle {\n}\n', ['java.util.List']), 'import java.util.List;'); assert.equal(made('package demo;\n\nimport java.util.*;\n\nclass Kettle {\n}\n', ['java.util.List']), ''); assert.equal(made('package demo;\n\nimport java.util.List;\n\nclass Kettle {\n}\n', ['java.util.List']), '');
  assert.equal(made('package demo;\n\nimport java.awt.List;\n\nclass Kettle {\n}\n', ['java.util.List']), '', 'another List is there already'); assert.equal(made('package demo;\n\nclass Kettle {\n    interface Gauge {}\n}\n', ['demo.Kettle.Gauge', 'demo.Shelf', 'java.lang.Runnable']), '');
});

test('methods stand as their type declares them, where its text can be read', async () => {
  const names = list => list.map(item => `${item.name}(${item.parameters.join(', ')})`), of = (owner, ...list) => list.map(([name, ...parameters]) => ({ name, parameters, declaringClass: owner }));
  const shelf = 'package demo;\n\ninterface Shelf<E> extends Iterable<E> {\n    int count();\n    boolean put(E e);\n    void put(int index, E element);\n    E take(int index);\n    E take(Object key);\n    default void clear() {}\n}\n';
  const engine = of('demo.Shelf<java.lang.String>', ['count'], ['put', 'E'], ['put', 'int', 'E'], ['take', 'Object'], ['take', 'int']).reverse(), above = of('java.lang.Iterable<java.lang.String>', ['iterator']), asked = [];
  assert.deepEqual(names(await inDeclaredOrder([...above, ...engine], [name => { asked.push(name); return name === 'demo.Shelf' ? shelf : undefined; }])), ['iterator()', 'count()', 'put(E)', 'put(int, E)', 'take(int)', 'take(Object)']); assert.deepEqual(asked, ['demo.Shelf'], 'a type with one method is not read');
  assert.deepEqual(names(await inDeclaredOrder(engine, [() => undefined, async () => { throw Error('The engine is busy.'); }, () => shelf])), ['count()', 'put(E)', 'put(int, E)', 'take(int)', 'take(Object)'], 'the next way is tried');
  assert.deepEqual(names(await inDeclaredOrder(engine, [() => 'package demo;\n\ninterface Shelf<E> {\n    int count();\n}\n'])), names(engine), 'a text without the methods changes nothing'); assert.deepEqual(names(await inDeclaredOrder(engine, [() => 'package other;\n\ninterface Shelf<E> {}\n'])), names(engine));
  assert.deepEqual(names(await inDeclaredOrder(engine.map(item => ({ ...item, declaringClass: item.declaringClass.replace('demo.', '') })), [() => shelf])), ['count()', 'put(E)', 'put(int, E)', 'take(int)', 'take(Object)'], 'an engine that takes the folder of the package for the root of the sources');
  assert.deepEqual(names(await inDeclaredOrder(of('demo.Shelf', ['take', 'K'], ['take', 'V'], ['count']), [() => shelf])), ['take(K)', 'take(V)', 'count()'], 'two methods that cannot be told apart keep the order of the engine');
});

// ---- an editor, and an engine that knows a few types

class Position { constructor(line, character) { this.line = line; this.character = character; } }
class Range { constructor(start, end) { this.start = start; this.end = end; } }
class Selection { constructor(anchor, active) { Object.assign(this, { anchor, active, isEmpty: anchor.line === active.line && anchor.character === active.character }); } }
class SnippetString { constructor(value) { this.value = value; } }
class CompletionItem { constructor(label, kind) { this.label = label; this.kind = kind; } }
class CompletionList { constructor(items, isIncomplete) { this.items = items; this.isIncomplete = isIncomplete; } }
const CompletionItemKind = {}; ['Text', 'Method', 'Function', 'Constructor', 'Field', 'Variable', 'Class', 'Interface', 'Module'].forEach((name, index) => { CompletionItemKind[name] = index; CompletionItemKind[index] = name; });

/** An editor with the caret at | , or a selection between « and ». */
function desk(marked, { eol = '\n', options = { tabSize: 4, insertSpaces: true } } = {}) {
  let text = marked.replace(/[|«»]/gu, '').replaceAll('\n', eol), version = 1; const plain = marked.replaceAll('\n', eol), at = plain.search(/[|«]/u); let chosen = [at, plain.includes('»') ? plain.indexOf('»') - 1 : at];
  const positionAt = offset => { const before = text.slice(0, offset), line = before.split('\n').length - 1; return new Position(line, offset - before.lastIndexOf('\n') - 1); }, offsetAt = ({ line, character }) => text.split('\n').slice(0, line).reduce((sum, row) => sum + row.length + 1, 0) + character;
  const commands = new Map(), written = [], shown = [], uri = { scheme: 'file', fsPath: 'C:\\work\\demo\\Kettle.java', toString: () => 'file:///c:/work/demo/Kettle.java' };
  const wordAt = position => { const at = offsetAt(position); let start = at, end = at; while (/\w/u.test(text[start - 1] ?? '')) start--; while (/\w/u.test(text[end] ?? '')) end++; return start < end ? new Range(positionAt(start), positionAt(end)) : undefined; };
  const document = { languageId: 'java', uri, isClosed: false, getWordRangeAtPosition: wordAt, get eol() { return eol === '\r\n' ? 2 : 1; }, get version() { return version; }, getText: () => text, positionAt, offsetAt };
  const editor = { document, options, get selection() { return new Selection(positionAt(chosen[0]), positionAt(chosen[1])); }, set selection(value) { chosen = [offsetAt(value.anchor), offsetAt(value.active)]; }, get selections() { return [this.selection]; },
    async edit(change, steps) {
      const list = []; change({ replace: (range, next) => list.push({ start: offsetAt(range.start), end: offsetAt(range.end), text: next }) });
      for (const item of list.sort((a, b) => b.start - a.start)) { text = text.slice(0, item.start) + item.text + text.slice(item.end); chosen = chosen.map(offset => offset >= item.end ? offset + item.text.length - (item.end - item.start) : offset > item.start ? item.start + item.text.length : offset); }
      version++; written.push({ ...steps, changes: list.length }); return true;
    } };
  const vscode = { Position, Range, Selection, SnippetString, CompletionItem, CompletionList, CompletionItemKind, EndOfLine: { LF: 1, CRLF: 2 }, Uri: { parse: value => ({ fsPath: uri.fsPath, toString: () => decodeURIComponent(String(value)).toLowerCase() }) },
    window: { activeTextEditor: editor, showQuickPick: async (items, about) => { shown.push({ rows: items.map(item => `${item.label}${item.description ? ` (${item.description})` : ''}`), title: about.title }); return items[0]; }, showInformationMessage() {} },
    workspace: { getWorkspaceFolder: () => ({}), openTextDocument: async () => { throw Error('No file of the project is read here.'); } },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose() {} }; }, executeCommand: async (id, ...given) => commands.get(id)?.(...given) } };
  const show = () => { const [a, b] = [Math.min(...chosen), Math.max(...chosen)], all = a === b ? `${text.slice(0, a)}|${text.slice(a)}` : `${text.slice(0, a)}«${text.slice(a, b)}»${text.slice(b)}`; return all.replaceAll(eol, '\n'); };
  return { vscode, editor, document, written, shown, show, text: () => text,
    /** Text that comes in elsewhere. The caret goes along; an extension may hear of that later than of the text. */
    arrive(next, before = 'class Kettle', { isTold = true } = {}) { const at = text.indexOf(before), moved = chosen.map(offset => offset >= at ? offset + next.length : offset), seen = isTold ? undefined : chosen.map(positionAt); text = text.slice(0, at) + next + text.slice(at); version++; chosen = seen ? seen.map(offsetAt) : moved; },
    type(next) { text = text.slice(0, chosen[1]) + next + text.slice(chosen[1]); chosen = [chosen[1] + next.length, chosen[1] + next.length]; version++; },
    /** What the editor does with a completed proposal: its text goes in with the indentation of the line, and the caret to its $0. */
    take(item, mode = 'inserting') {
      const start = offsetAt(item.range[mode].start), end = offsetAt(item.range[mode].end), indent = /^[ \t]*/u.exec(text.slice(text.lastIndexOf('\n', start - 1) + 1))[0], body = item.insertText.value.replaceAll('\n', `${eol}${indent}`).replaceAll('\t', options.insertSpaces ? ' '.repeat(options.tabSize) : '\t'), caret = body.search(/\$\{?0\}?/u);
      const plainBody = body.replace(/\$\{?0\}?/u, ''); text = text.slice(0, start) + plainBody + text.slice(end); chosen = [start + (caret < 0 ? plainBody.length : caret), start + (caret < 0 ? plainBody.length : caret)]; version++;
    } };
}

/** The methods that the engine knows of a type: [declaring type, name, the types of the parameters as it tells them, what it writes], by the alphabet. */
const KNOWN = {
  Runnable: [['java.lang.Runnable', 'run', [], 'public void run() {\n\t// TODO Auto-generated method stub\n\t\n}']],
  Comparator: [['java.util.Comparator<java.lang.String>', 'compare', ['T', 'T'], 'public int compare(String o1, String o2) {\n\t// TODO Auto-generated method stub\n\treturn 0;\n}'], ['java.util.Comparator<java.lang.String>', 'reversed', [], '', false]],
  Gauge: [['demo.Kettle.Gauge', 'label', ['String', 'int[]'], 'protected String label(String unit, int... marks) throws Exception {\n\t// TODO Auto-generated method stub\n\treturn null;\n}'], ['demo.Kettle.Gauge', 'level', [], 'int level() {\n\t// TODO Auto-generated method stub\n\treturn 0;\n}'], ['demo.Kettle.Gauge', 'reset', [], '', false]],
  Shelf: [['demo.Shelf<java.lang.String>', 'all', [], 'public List<String> all() {\n\t// TODO Auto-generated method stub\n\treturn null;\n}'], ['demo.Shelf<java.lang.String>', 'clear', [], 'public void clear() {\n\t// TODO Auto-generated method stub\n\t\n}'],
    ['demo.Shelf<java.lang.String>', 'copy', ['T[]'], 'public <T> T[] copy(T[] a) {\n\t// TODO Auto-generated method stub\n\treturn null;\n}'], ['demo.Shelf<java.lang.String>', 'count', [], 'public int count() {\n\t// TODO Auto-generated method stub\n\treturn 0;\n}'],
    ['demo.Shelf<java.lang.String>', 'put', ['E'], 'public boolean put(String e) {\n\t// TODO Auto-generated method stub\n\treturn false;\n}'], ['demo.Shelf<java.lang.String>', 'put', ['int', 'E'], 'public void put(int index, String element) {\n\t// TODO Auto-generated method stub\n\t\n}'],
    ['demo.Shelf<java.lang.String>', 'take', ['int'], 'public String take(int index) {\n\t// TODO Auto-generated method stub\n\treturn null;\n}']],
  Thread: [['java.lang.Thread', 'run', [], '', false]]
};
const SHELF = 'package demo;\n\nimport java.util.List;\n\n/** A row of things. */\npublic interface Shelf<E> {\n    int count();\n\n    boolean put(E e);\n\n    void put(int index, E element);\n\n    E take(int index);\n\n    <T> T[] copy(T[] a);\n\n    void clear();\n\n    List<E> all();\n}\n';

/** What the engine answers for every class that it knows nothing of: the methods of Object. */
const OF_OBJECT = ['clone', 'equals', 'finalize', 'hashCode', 'toString'].map(name => ['java.lang.Object', name, name === 'equals' ? ['Object'] : [], '', false]);
/**
 * An engine for a desk. sources: the texts of library types by their full names; imports: what it brings in with the methods; isSplit:
 * whether these come as a change of their own. knows: whether it knows a type of a text by now, or null where it hasn't read the text.
 * sees: whether it sees the class at all; where it doesn't it answers for the class around it, which lacks a method of its own, or with
 * null it names no method.
 */
function engineOf(made, { sources = {}, imports = '', asked = [], known = KNOWN, during, listing, isSplit = false, knows = () => true, sees = () => true } = {}) {
  const request = async (method, params) => {
    asked.push(method); if (method === 'java/listOverridableMethods') await listing?.(); const text = made.text();
    if (method === 'workspace/symbol') return Object.keys(sources).filter(name => name === params.query).map(name => ({ name: name.slice(name.lastIndexOf('.') + 1), containerName: name.slice(0, name.lastIndexOf('.')), location: { uri: `jdt://contents/lib/${name}.class` } }));
    if (method === 'java/classFileContents') return sources[/lib\/(.*)\.class$/u.exec(params.uri)[1]];
    const context = params.context?.textDocument ? params.context : params, at = made.document.offsetAt(context.range.start), head = /new\s+(?:[\w.]+\.)?(\w+)(?:<[^()]*>)?\s*\([^()]*\)\s*\{(?:\s|\/\/[^\n]*|\/\*[^*]*\*\/)*$/u.exec(text.slice(0, at)); assert.equal(context.textDocument.uri, 'file:///c:/work/demo/Kettle.java'); assert.deepEqual(context.range.start, context.range.end);
    const isKnown = method === 'java/listOverridableMethods' && head ? knows(head[1], text, asked.length) : true, methods = (isKnown ? head && known[head[1]] || (head ? OF_OBJECT : []) : isKnown === null ? [] : OF_OBJECT).map(([owner, name, parameters, stub, unimplemented = true]) => ({ bindingKey: `${owner}.${name}(${parameters})`, name, parameters, unimplemented, declaringClass: owner, declaringClassType: 'interface', stub }));
    const isSeen = sees(text, at); if (isSeen === null) return { type: 'demo.Kettle$1', methods: [] }; if (!isSeen) return method === 'java/listOverridableMethods' ? { type: 'demo.Kettle', methods: [{ name: 'boilOver', parameters: [], unimplemented: true, declaringClass: 'demo.Pot', declaringClassType: 'interface' }] } : { changes: { 'file:///C%3A/work/demo/Kettle.java': [{ range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }, newText: '// for the class around it\n' }] } };
    if (method === 'java/listOverridableMethods') return { type: head ? 'demo.Kettle$1' : 'demo.Kettle', methods: methods.map(({ stub, ...told }) => told) };
    assert.equal(method, 'java/addOverridableMethods'); await during?.();
    const brace = text.slice(0, at).lastIndexOf('{') + 1, stubs = params.overridableMethods.map(item => methods.find(other => other.bindingKey === item.bindingKey).stub), place = offset => { const { line, character } = made.document.positionAt(offset); return { line, character }; };
    const written = stubs.map(stub => `\n\t@Override\n\t${stub.replaceAll('\n', '\n\t')}\n`).join(''), top = text.indexOf('class'), from = imports ? Math.max(0, text.indexOf('import ')) : 0;
    // It answers with one change from the top of the file, or from its first import, to behind the brace, and writes the drive in its own way.
    const edits = isSplit ? [...imports ? [{ range: { start: place(top), end: place(top) }, newText: imports }] : [], { range: { start: place(brace), end: place(brace) }, newText: written }] : [{ range: { start: place(from), end: place(brace) }, newText: text.slice(from, top) + imports + text.slice(top, brace) + written }];
    return { changes: { 'file:///C%3A/work/demo/Kettle.java': edits } };
  };
  return { asked, projectFiles: { request } };
}

const inKettle = (code, more = '') => `package demo;\n\nimport java.util.*;\n\nclass Kettle {\n    abstract static class Gauge { Gauge(int top) {} abstract int level(); protected abstract String label(String unit, int... marks) throws Exception; void reset() {} }\n${more}    void boil() {\n        ${code}\n    }\n}\n`;
const body = shownText => shownText.slice(shownText.indexOf('    void boil() {\n') + 18, shownText.lastIndexOf('\n    }\n}'));

test('the empty braces are filled with the methods of the engine, written as the original writes them', async () => {
  const one = desk(inKettle('Runnable job = new Runnable() {\n            |\n        }')), java = engineOf(one); assert.equal(await fillAnonymous(one.vscode, java, one.editor), true);
  assert.equal(body(one.show()), '        Runnable job = new Runnable() {\n            @Override\n            public void run() {\n                |\n            }\n        }'); assert.deepEqual(one.written, [{ undoStopBefore: false, undoStopAfter: true, changes: 1 }]);
  assert.deepEqual(java.asked, ['java/listOverridableMethods', 'java/addOverridableMethods'], 'one method needs no order');
  const two = desk(inKettle('use(new Comparator<String>() {\n\n        });')); await fillAnonymous(two.vscode, engineOf(two), Object.assign(two.editor, { selection: new Selection(new Position(8, 0), new Position(8, 0)) }));
  assert.equal(body(two.show()), '        use(new Comparator<String>() {\n            @Override\n            public int compare(String o1, String o2) {\n                «return 0;»\n            }\n        });');
  const three = desk(inKettle('Gauge gauge = new Gauge() {\n            |\n        };')); await fillAnonymous(three.vscode, engineOf(three), three.editor);
  assert.equal(body(three.show()), '        Gauge gauge = new Gauge() {\n            @Override\n            int level() {\n                «return 0;»\n            }\n\n            @Override\n            protected String label(String unit, int... marks) throws Exception {\n                return "";\n            }\n        };', 'as the class in this file declares them');
});

test('a type of a library is read for the order; types, names and default results follow the class', async () => {
  const made = desk(inKettle('Shelf<String> shelf = new Shelf<String>() {\n            |\n        }')), java = engineOf(made, { sources: { 'demo.Shelf': SHELF } }); assert.equal(await fillAnonymous(made.vscode, java, made.editor), true);
  assert.equal(body(made.show()), ['        Shelf<String> shelf = new Shelf<String>() {', '            @Override', '            public int count() {', '                «return 0;»', '            }', '', '            @Override', '            public boolean put(String s) {', '                return false;', '            }', '',
    '            @Override', '            public void put(int index, String element) {', '', '            }', '', '            @Override', '            public String take(int index) {', '                return "";', '            }', '', '            @Override', '            public <T> T[] copy(T[] a) {', '                return null;', '            }', '',
    '            @Override', '            public void clear() {', '', '            }', '', '            @Override', '            public List<String> all() {', '                return List.of();', '            }', '        }'].join('\n'));
  assert.deepEqual(java.asked, ['java/listOverridableMethods', 'workspace/symbol', 'java/classFileContents', 'java/addOverridableMethods']); assert.equal(made.text().includes('import java.util.List;'), false, 'java.util.* is there');
  const unknown = desk(inKettle('Shelf<String> shelf = new Shelf<String>() {\n            |\n        }')); await fillAnonymous(unknown.vscode, engineOf(unknown), unknown.editor);
  assert.deepEqual([...unknown.text().matchAll(/public .*? (\w+)\(/gu)].map(match => match[1]), ['all', 'clear', 'copy', 'count', 'put', 'put', 'take'], 'without its text the order of the engine stays');
});

test('the imports of the engine come along, tabs and Windows line ends are kept', async () => {
  const plain = desk('package demo;\n\nclass Kettle {\n\tvoid boil() {\n\t\tShelf<String> shelf = new Shelf<String>() {\n\t\t\t|\n\t\t};\n\t}\n}\n', { eol: '\r\n', options: { tabSize: 4, insertSpaces: false } });
  assert.equal(await fillAnonymous(plain.vscode, engineOf(plain, { imports: 'import java.util.List;\r\n\r\n', known: { Shelf: KNOWN.Shelf.filter(([, name]) => name === 'all' || name === 'clear') } }), plain.editor), true);
  assert.equal(plain.show(), 'package demo;\n\nimport java.util.List;\n\nclass Kettle {\n\tvoid boil() {\n\t\tShelf<String> shelf = new Shelf<String>() {\n\t\t\t@Override\n\t\t\tpublic List<String> all() {\n\t\t\t\t«return List.of();»\n\t\t\t}\n\n\t\t\t@Override\n\t\t\tpublic void clear() {\n\n\t\t\t}\n\t\t};\n\t}\n}\n');
  assert.equal(plain.text().split('\r\n').length, plain.text().split('\n').length, 'every line ends as the file does'); assert.equal(plain.text().match(/import java\.util\.List;/gu).length, 1); assert.deepEqual(plain.written.map(item => item.changes), [2], 'one step');
  const own = desk('package demo;\n\nclass Kettle {\n    void boil() {\n        Shelf<String> shelf = new Shelf<String>() {\n            |\n        };\n    }\n}\n');
  await fillAnonymous(own.vscode, engineOf(own, { known: { Shelf: [['demo.Shelf<java.lang.String>', 'rest', [], 'public Collection<String> rest() {\n\treturn null;\n}']] } }), own.editor);
  assert.match(own.show(), /^package demo;\n\nimport java\.util\.List;\n\nclass Kettle \{[\s\S]*«return List\.of\(\);»/u, 'the default result brings its own import');
});

test('the default results go by what the file and the code around the class know', async () => {
  const filled = async (text, stubs, options = {}) => { const made = desk(text), type = /new (\w+)/u.exec(text)[1]; assert.equal(await fillAnonymous(made.vscode, engineOf(made, { known: { [type]: stubs.map(([name, head]) => [`demo.${type}`, name, [], `public ${head} ${name}() {\n\treturn null;\n}`]) }, ...options }), made.editor), true); return made; };
  const inFile = (head, code, name = 'class Kettle') => `package demo;\n\n${head}${name} {\n    ${code} {\n            |\n        };\n    }\n}\n`, results = made => [...made.text().matchAll(/return (.*);/gu)].map(match => match[1]), importsOf = made => [...made.text().matchAll(/^import (.*);$/gmu)].map(match => match[1]);
  const other = await filled(inFile('import java.awt.List;\n\n', 'void boil() {\n        Source source = new Source()'), [['rows', 'java.util.List<String>'], ['all', 'Collection<String>'], ['shown', 'List']], { imports: 'import java.util.Collection;\n\n' });
  assert.deepEqual(results(other), ['java.util.List.of()', 'java.util.List.of()', 'null']); assert.deepEqual(importsOf(other), ['java.awt.List', 'java.util.Collection']);
  const own = await filled(inFile('/** A class List of things. */\n', 'record List(int size) {}\n    void boil() {\n        Source source = new Source()'), [['all', 'Collection<String>']]); assert.deepEqual(results(own), ['java.util.List.of()'], 'a type of the file');
  const said = await filled(inFile('/** A class List of things. */\n', 'void boil() {\n        Source source = new Source()'), [['all', 'Collection<String>']]); assert.deepEqual([results(said), importsOf(said)], [['List.of()'], ['java.util.List']], 'a comment declares nothing');
  // The engine imports a type whose name begins with List: List itself is still missing, and it goes among the imports of the engine.
  const rows = await filled(inFile('', 'void boil() {\n        Rows rows = new Rows()'), [['all', 'Collection<String>'], ['walk', 'ListIterator<String>']], { imports: 'import java.util.Collection;\nimport java.util.ListIterator;\n\n' });
  assert.match(rows.show(), /^package demo;\n\nimport java\.util\.Collection;\nimport java\.util\.List;\nimport java\.util\.ListIterator;\n\nclass Kettle \{[\s\S]*\n {16}«return List\.of\(\);»\n/u); assert.deepEqual(rows.written.map(item => item.changes), [2]);
  const all = await filled(inFile('', 'void boil() {\n        Rows rows = new Rows()'), [['all', 'Collection<String>']], { imports: 'import java.util.*;\n\n' }); assert.deepEqual(importsOf(all), ['java.util.*']);
  // An array of a type parameter can't be made, whoever declares it.
  const around = await filled(inFile('', '@Marks({1}) <U> void boil(List<Part> parts) {\n        Rows<T> rows = new Rows<T>()', 'class Kettle<@Marked S, T extends Comparable<T>> extends Pot<Lid>'), [['one', 'T[]'], ['two', 'U[]'], ['three', 'Lid[]'], ['four', 'Part[]'], ['five', 'V[]'], ['six', 'S[]']]);
  assert.deepEqual(results(around), ['null', 'null', 'new Lid[0]', 'new Part[0]', 'new V[0]', 'null']);
  const deep = await filled(inFile('', 'static <V> void cool() {\n    }\n    public <W> Kettle(W cup) {\n        Rows<W> rows = new Rows<W>()'), [['one', 'V[]'], ['two', 'W[]']]); assert.deepEqual(results(deep), ['new V[0]', 'null'], 'another method knows its own ones only');
});

test('an import that comes in while the engine answers has the engine asked again', async () => {
  const code = inKettle('Comparator<String> order = new Comparator<String>() {\n            |\n        };').replace('import java.util.*;\n\n', ''), IMPORT = 'import java.util.Comparator;\n\n';
  const whole = `${IMPORT}class Kettle`, filled = code.replace('class Kettle', whole).replace('            |\n', '            @Override\n            public int compare(String o1, String o2) {\n                «return 0;»\n            }\n');
  const run = async (hook, { isTold = true, times = 1 } = {}) => { const made = desk(code); let left = times; const java = engineOf(made, { [hook]: () => { if (left-- > 0) made.arrive(left ? '// later\n' : IMPORT, 'class Kettle', { isTold }); } }); return [await fillAnonymous(made.vscode, java, made.editor), made, java.asked]; };
  for (const options of [{}, { isTold: false }]) for (const hook of ['during', 'listing']) { const [isDone, made] = await run(hook, options); assert.equal(isDone, true, hook); assert.equal(made.show(), filled, hook); assert.equal(made.written.length, 1); }
  const [isDone, , asked] = await run('during', { times: 9 }); assert.equal(isDone, false, 'a text that goes on changing is left'); assert.equal(asked.filter(name => name === 'java/addOverridableMethods').length, 3);
  // The editor refuses a change of a text that it has changed itself in the meantime.
  const refused = desk(code), { edit } = refused.editor; refused.editor.edit = async () => { refused.editor.edit = edit; refused.arrive(IMPORT); return false; }; assert.equal(await fillAnonymous(refused.vscode, engineOf(refused), refused.editor), true); assert.equal(refused.show(), filled);
  const failing = desk(code), java = engineOf(failing), { request } = java.projectFiles; java.projectFiles.request = async (...given) => { java.projectFiles.request = request; failing.arrive(IMPORT); throw Error('The text was changed.'); }; assert.equal(await fillAnonymous(failing.vscode, java, failing.editor), true); assert.equal(failing.show(), filled);
  // What is typed into the braces in the meantime stays, a comment as well.
  for (const typed of ['int count;', '// later', '/* later */']) {
    const made = desk(code); let isFirst = true; assert.equal(await fillAnonymous(made.vscode, engineOf(made, { during: () => { if (isFirst) made.type(typed); isFirst = false; } }), made.editor), false, typed);
    assert.equal(made.show(), code.replace('|', `${typed}|`)); assert.deepEqual(made.written, []);
  }
  // Behind a completion the same: the command waits for the engine while the editor brings the import in.
  const typed = desk(inKettle('Comparator<String> order = new Comp|;').replace('import java.util.*;\n\n', '')); let isLate = true; typed.vscode.commands.registerCommand(jdtCommand, original => runOriginalCompletionCommand(typed.vscode, original)); registerAnonymousClass(typed.vscode, { java: engineOf(typed, { listing: () => { if (isLate) typed.arrive(IMPORT); isLate = false; } }) });
  const [item] = listed(typed, [proposed(typed, ['Comparator', 'Interface', 8684, 'java.util', 'Comparator<String>() {\n\t${0}\n}'])]); typed.take(item); await typed.vscode.commands.executeCommand(item.command.command, ...item.command.arguments); assert.equal(typed.show(), filled);
});

test('the engine answers with one change from the top of the file to behind the brace', async () => {
  // It comes from there with everything it has over again, also with the code that stands before the class; nothing of that is written a second time.
  const code = inKettle('String text = "{";\n        use(new Runnable() {\n            |\n        }, new Runnable() {\n        });'), wanted = body(code).replace('|', '@Override\n            public void run() {\n                |\n            }');
  for (const isSplit of [false, true]) { const made = desk(code); assert.equal(await fillAnonymous(made.vscode, engineOf(made, { isSplit }), made.editor), true); assert.equal(body(made.show()), wanted); assert.deepEqual(made.written.map(item => item.changes), [1], 'only the braces are written'); }
  // A class that stands in a method of another one, and Windows line ends that the engine doesn't write.
  const deep = desk(inKettle('use(new Thread() {\n            public void run() {\n                use(new Runnable() {\n                    |\n                });\n            }\n        });'), { eol: '\r\n' }); assert.equal(await fillAnonymous(deep.vscode, engineOf(deep), deep.editor), true);
  assert.equal(body(deep.show()), '        use(new Thread() {\n            public void run() {\n                use(new Runnable() {\n                    @Override\n                    public void run() {\n                        |\n                    }\n                });\n            }\n        });'); assert.equal(deep.text().split('\r\n').length, deep.text().split('\n').length);
  // What can't be read as the methods stays as the engine wrote it, but the code before the class isn't written again.
  const odd = desk(inKettle('Runnable job = new Runnable() {\n            |\n        };')), before = odd.text(), replaced = [], { edit } = odd.editor; odd.editor.edit = (change, steps) => edit(builder => change({ replace: (range, text) => { replaced.push([odd.document.offsetAt(range.start), odd.document.offsetAt(range.end)]); builder.replace(range, text); } }), steps);
  assert.equal(await fillAnonymous(odd.vscode, engineOf(odd, { known: { Runnable: [['java.lang.Runnable', 'run', [], 'public void run(String names[]) {\n}']] } }), odd.editor), true); const at = before.indexOf('new Runnable() {') + 16; assert.deepEqual(replaced, [[at, at]]);
});

test('a type that the engine does not know yet is asked for again until its import is there', async () => {
  const code = inKettle('Comparator<String> order = new Comparator<String>() {\n            |\n        };').replace('import java.util.*;\n\n', ''), IMPORT = 'import java.util.Comparator;\n\n', filled = body(code).replace('|', '@Override\n            public int compare(String o1, String o2) {\n                «return 0;»\n            }');
  // Just after a change it has not read the text: it knows no method at all.
  let first = 2; const known = code.replace('class Kettle', `${IMPORT}class Kettle`), reading = desk(known), slow = engineOf(reading, { knows: () => first-- > 0 ? null : true }); assert.equal(await fillAnonymous(reading.vscode, slow, reading.editor), true); assert.equal(body(reading.show()), filled); assert.deepEqual(slow.asked, [...Array(3).fill('java/listOverridableMethods'), 'java/addOverridableMethods']);
  // Without the import it has the methods of Object only. The import comes in some time later.
  const knows = (name, text) => text.includes('import java.util.Comparator;'), late = desk(code), java = engineOf(late, { knows }); setTimeout(() => late.arrive(IMPORT), 1500); assert.equal(await fillAnonymous(late.vscode, java, late.editor), true); assert.equal(body(late.show()), filled); assert.equal(late.text().split('import java.util.Comparator;').length, 2); assert.deepEqual(late.written.map(item => [item.undoStopBefore, item.undoStopAfter]), [[false, true]]);
  const asked = java.asked.filter(name => name === 'java/listOverridableMethods').length; assert.ok(asked > 2 && asked < 16, `a text that rests is not asked about again and again: ${asked}`);
  // The caret that went somewhere else in the meantime stays there, and the methods are a step of undo of their own.
  const away = desk(code); setTimeout(() => { away.editor.selection = new Selection(new Position(0, 3), new Position(0, 3)); away.arrive(IMPORT); }, 150); assert.equal(await fillAnonymous(away.vscode, engineOf(away, { knows }), away.editor), true); assert.match(away.show(), /^pac\|kage/u); assert.match(away.text(), /public int compare\(String o1, String o2\)/u); assert.deepEqual(away.written.map(item => [item.undoStopBefore, item.undoStopAfter]), [[true, true]]);
  // The braces are left alone when something was typed into them, when their class is another one by then, and when no import comes.
  const typed = desk(code); setTimeout(() => typed.type('int cups;'), 150); assert.equal(await fillAnonymous(typed.vscode, engineOf(typed, { knows }), typed.editor), false); assert.deepEqual(typed.written, []);
  const other = desk(code); setTimeout(() => other.arrive('Reversed', '<String>() {'), 150); assert.equal(await fillAnonymous(other.vscode, engineOf(other, { knows }), other.editor), false); assert.deepEqual(other.written, []);
  const never = desk(code); assert.equal(await fillAnonymous(never.vscode, engineOf(never, { knows }), never.editor, { patience: 300 }), false); assert.deepEqual(never.written, []);
  const plain = desk(code.replaceAll('Comparator<String>', 'Object')), object = engineOf(plain); assert.equal(await fillAnonymous(plain.vscode, object, plain.editor), false); assert.deepEqual(object.asked, ['java/listOverridableMethods'], 'an Object has nothing to implement');
});

test('a class that the engine reads over for a missing semicolon gets one while it is asked', async () => {
  // Behind a return and an assignment the engine names no methods without it; in a block of its own it answers for the class around, whose methods must not be written.
  const isEnded = (text, at) => /^\s*\};/u.test(text.slice(at)), run = '@Override\n                PADpublic void run() {\n                PAD    |\n                PAD}'; let text;
  const places = { block: 'if (full) {\n            Runnable job = new Runnable() {\n                |\n            }\n        }', field: 'class Pot {\n            Runnable job = new Runnable() {\n                |\n            }\n\n            @Deprecated int cups;\n        }', lambda: 'use(() -> {\n            return new Runnable() {\n                |\n            } // the job\n        });' };
  for (const [name, code] of Object.entries(places)) for (const lost of [false, null]) {
    const made = desk(inKettle(code)), java = engineOf(made, { sees: (now, at) => isEnded(now, at) || lost }), { edit } = made.editor, seen = []; made.editor.edit = async (...given) => { const isDone = await edit(...given); seen.push(made.text()); return isDone; };
    assert.equal(await fillAnonymous(made.vscode, java, made.editor), true, name); assert.equal(made.show(), inKettle(code.replace('|', run.replaceAll('PAD', ''))), `${name} ${lost}`); assert.equal(seen[0], inKettle(code).replace(/\|\n {12}\}/u, '\n            };'));
    assert.deepEqual(made.written.map(item => [item.undoStopBefore, item.undoStopAfter]), [[false, false], [false, true]], 'one step of undo'); assert.deepEqual(java.asked, ['java/listOverridableMethods', 'java/listOverridableMethods', 'java/addOverridableMethods']);
  }
  // The import that comes in later finds the semicolon there, and both are gone with the methods.
  const code = inKettle(places.block.replaceAll('Runnable', 'Comparator<String>')).replace('import java.util.*;\n\n', ''), late = desk(code), knows = (name, now) => now.includes('import java.util.Comparator;'); setTimeout(() => late.arrive('import java.util.Comparator;\n\n'), 300);
  assert.equal(await fillAnonymous(late.vscode, engineOf(late, { knows, sees: isEnded }), late.editor), true); text = late.text(); assert.match(text, /\n {16}\}\n {12}\}\n {8}\}\n {4}\}\n\}\n$/u); assert.match(text, /public int compare\(String o1, String o2\)/u);
  // It goes again where nothing is to be written, where the engine doesn't see the class in spite of it, and where something was typed into the braces. One that was typed stays.
  const left = async (code, options, change) => { const made = desk(inKettle(code)); if (change) setTimeout(() => change(made), 150); assert.equal(await fillAnonymous(made.vscode, engineOf(made, options), made.editor), false); return made; };
  const never = await left(places.block, { sees: () => false }); assert.equal(never.show(), inKettle(places.block)); assert.equal(never.written.length, 2);
  const empty = await left(places.block.replaceAll('Runnable', 'Marker'), { sees: isEnded }); assert.equal(empty.show(), inKettle(places.block.replaceAll('Runnable', 'Marker')));
  const typed = await left(places.block.replaceAll('Runnable', 'Marker'), { sees: isEnded }, made => made.type('int cups;')); assert.equal(typed.show(), inKettle(places.block.replaceAll('Runnable', 'Marker').replace('|', 'int cups;|')));
  const kept = await left(places.block.replaceAll('Runnable', 'Marker'), { sees: isEnded }, made => { const at = made.document.positionAt(made.text().indexOf('};') + 2); made.editor.selection = new Selection(at, at); }); assert.match(kept.show(), /\n {12}\};\|\n/u);
  // Where the statement goes on, or stands in brackets, a semicolon would be wrong.
  for (const code of ['use(new Runnable() {\n            |\n        }', 'job = full ? new Runnable() {\n            |\n        }\n            : null;', 'use(1, new Runnable() {\n            |\n        }\n        );', 'Runnable[] jobs = { new Runnable() {\n            |\n        } };']) { const made = desk(inKettle(code)); assert.equal(await fillAnonymous(made.vscode, engineOf(made, { sees: () => false }), made.editor, { patience: 200 }), false); assert.deepEqual(made.written, [], code); assert.equal(made.show(), inKettle(code)); }
});

test('an engine that is busy when the import comes, and an import that comes late, still give the methods', async () => {
  const open = 'if (full) {\n            Comparator<String> order = new Comparator<String>() {\n                |\n            }\n        }', plain = code => inKettle(code).replace('import java.util.*;\n\n', ''), IMPORT = 'import java.util.Comparator;\n\n', isEnded = (text, at) => /^\s*\};/u.test(text.slice(at)), ends = made => { assert.match(made.text(), /public int compare\(String o1, String o2\)/u); assert.match(made.text(), /\n {16}\}\n {12}\}\n {8}\}\n {4}\}\n\}\n$/u, 'the semicolon is gone'); };
  /** The engine reads the import this long after it came. */
  const slow = async (code, comes, reads, sees = () => true) => { const made = desk(plain(code)); let at = Infinity; setTimeout(() => { made.arrive(IMPORT); at = Date.now() + reads; }, comes); const java = engineOf(made, { knows: () => Date.now() >= at, sees }); assert.equal(await fillAnonymous(made.vscode, java, made.editor), true, `${comes} ${reads}`); return { made, java }; };
  const [busy, late, ended] = await Promise.all([slow(open, 100, 2500, isEnded), slow(open, 2500, 0, isEnded), slow('Comparator<String> order = new Comparator<String>() {\n            |\n        };', 100, 2500)]);
  ends(busy.made); ends(late.made); assert.match(ended.made.text(), /public int compare\(String o1, String o2\)/u);
  for (const { java } of [busy, late, ended]) { const asked = java.asked.filter(name => name === 'java/listOverridableMethods').length; assert.ok(asked < 30, `not again and again: ${asked}`); }
});

test('the semicolon for the engine and the methods are one step of undo, also when the caret went away', async () => {
  // The caret leaves before the semicolon is put: the arrow key ended the step of the completion.
  const isEnded = (text, at) => /^\s*\};/u.test(text.slice(at)), code = inKettle('if (full) {\n            Runnable job = new Runnable() {\n                |\n            }\n        }'), made = desk(code), away = new Selection(new Position(0, 3), new Position(0, 3));
  const java = engineOf(made, { sees: isEnded, listing: () => { made.editor.selection = away; } }); assert.equal(await fillAnonymous(made.vscode, java, made.editor), true); assert.match(made.show(), /^pac\|kage/u); assert.match(made.text(), /public void run\(\) \{\n[\s\S]*\n {12}\}\n {8}\}/u);
  assert.deepEqual(made.written.map(item => [item.undoStopBefore, item.undoStopAfter]), [[false, false], [false, true]], 'no stop between the two');
});

test('nothing is written where nothing is missing, the engine is silent or the text went on', async () => {
  const untouched = async (marked, options, change) => { const made = desk(marked), before = made.text(); change?.(made); assert.equal(await fillAnonymous(made.vscode, engineOf(made, options), made.editor, { patience: 0 }).catch(() => false), false, marked); assert.equal(made.text(), change ? made.text() : before); assert.deepEqual(made.written, []); return made; };
  await untouched(inKettle('Thread worker = new Thread() {\n            |\n        };')); await untouched(inKettle('Object other = new Other() {\n            |\n        };')); await untouched(inKettle('Runnable job = () -> {\n            |\n        };'));
  await untouched(inKettle('Runnable job = new Runnable() {\n            int count;|\n        };'), {}, undefined); await untouched(inKettle('Runnable job = new Runnable() {\n            «   »\n        };'));
  const failing = desk(inKettle('Runnable job = new Runnable() {\n            |\n        };')); await assert.rejects(fillAnonymous(failing.vscode, { projectFiles: { request: async () => { throw Error('The Java engine has not finished reading the project.'); } } }, failing.editor)); assert.deepEqual(failing.written, []);
  const typing = desk(inKettle('Runnable job = new Runnable() {\n            |\n        };')); assert.equal(await fillAnonymous(typing.vscode, engineOf(typing, { during: () => typing.type('int count;') }), typing.editor), false); assert.deepEqual(typing.written, []);
  // A head that isn't a method as it was asked for: the text of the engine is taken as it is.
  const odd = desk(inKettle('Runnable job = new Runnable() {\n            |\n        };')); assert.equal(await fillAnonymous(odd.vscode, engineOf(odd, { known: { Runnable: [['java.lang.Runnable', 'run', [], 'public void run(String names[]) {\n}']] } }), odd.editor), true);
  assert.match(odd.text(), /new Runnable\(\) \{\n\t@Override\n\tpublic void run\(String names\[\]\) \{\n\t\}\n\n {12}\n {8}\};/u);
});

// ---- basic completion

/** A proposal as the engine sends it: name, kind, the last four digits of its number, package and text. It replaces what was typed of the name. */
function proposed(made, [name, kind, number, owner, text]) {
  const source = made.text(), caret = made.document.offsetAt(made.editor.selection.active); let start = caret; while (/\w/u.test(source[start - 1] ?? '')) start--;
  const item = new CompletionItem({ label: name, description: owner }, CompletionItemKind[kind]), at = made.document.positionAt(caret);
  return Object.assign(item, { sortText: `99999${number}`, detail: `${owner}.${name}`, insertText: new SnippetString(text), range: new Range(made.document.positionAt(start), at) });
}
/** The list as the entry of the Java features makes it of the answer of the engine (src/java/index.js). */
const listed = (made, items) => shapeCompletions(made.vscode, made.document, made.editor.selection.active, markJdtCompletions(made.vscode, made.document, made.editor.selection.active, { isIncomplete: false, items })).items;
/** Ctrl+Space, then Enter or Tab on the first row: the list is shaped, the text goes in, and the command behind it runs. */
async function completed(marked, proposal, { mode = 'inserting', options, engine = {} } = {}) {
  const made = desk(marked, options), java = engineOf(made, engine); made.vscode.commands.registerCommand(jdtCommand, original => runOriginalCompletionCommand(made.vscode, original)); registerAnonymousClass(made.vscode, { java });
  const [item] = listed(made, [proposed(made, proposal)]);
  made.take(item, mode); await made.vscode.commands.executeCommand(item.command.command, ...item.command.arguments); return { ...made, item, java };
}

test('basic completion of the expected interface writes its methods and no semicolon', async () => {
  const one = await completed(inKettle('Runnable job = new Runn|'), ['Runnable', 'Interface', 8684, 'java.lang', 'Runnable() {\n\t${0}\n};']);
  assert.equal(body(one.show()), '        Runnable job = new Runnable() {\n            @Override\n            public void run() {\n                |\n            }\n        }'); assert.equal(one.item.command.command, jdtCommand, 'Enter and Tab still know the proposal'); assert.equal(one.item.command.arguments[0].command, FILL);
  const two = await completed(inKettle('Shelf<String> shelf = new She|'), ['Shelf', 'Interface', 8684, 'demo', 'Shelf<${1:E}>() {\n\t${0}\n}'], { engine: { known: { Shelf: KNOWN.Shelf.filter(([, name]) => name === 'count') } } });
  assert.equal(body(two.show()), '        Shelf<String> shelf = new Shelf<String>() {\n            @Override\n            public int count() {\n                «return 0;»\n            }\n        }', 'the types of the variable');
  const three = await completed(inKettle('Gauge gauge = new Gau|;'), ['Gauge', 'Class', 8684, 'demo.Kettle', 'Gauge() {\n\t${0}\n};']);
  assert.equal(body(three.show()), '        Gauge gauge = new Gauge() {\n            @Override\n            int level() {\n                «return 0;»\n            }\n\n            @Override\n            protected String label(String unit, int... marks) throws Exception {\n                return "";\n            }\n        };', 'the semicolon that is there stays alone');
});

test('a qualified anonymous class keeps the owner once and gets its methods in basic and smart completion', async () => {
  const engine = { known: { Inner: [['demo.Outer.Inner', 'run', [], 'public void run() {\n}']] } };
  const code = inKettle('Outer.Inner job = new Outer.Inn|;'), wanted = '        Outer.Inner job = new Outer.Inner() {\n            @Override\n            public void run() {\n                |\n            }\n        };';
  for (const proposal of ['Inner() {\n\t${0}\n}', 'Outer.Inner() {\n\t${0}\n}']) {
    const result = await completed(code, ['Inner', 'Interface', 8684, 'demo.Outer', proposal], { engine });
    assert.equal(body(result.show()), wanted);
    const chosen = await smart(code, [raw('Inner', 8684, proposal, 'demo.Outer.Inner')], { engine });
    assert.equal(body(chosen.show()), wanted);
    assert.ok(!chosen.text().includes('import demo.Outer.Inner'));
  }
  const other = desk(inKettle('Outer.Inn|;')), [item] = listed(other, [proposed(other, ['Inner', 'Interface', 8684, 'demo.Outer', 'Inner() {\n\t${0}\n}'])]);
  assert.notEqual(item.command.arguments[0]?.command, FILL, 'an ordinary member is not a new object');
});

test('constructor arguments stay in front of the generated methods, also on Tab and smart completion', async () => {
  const proposal = 'Gauge(${1:top}) {\n\t${0}\n}', args = ['Gauge', 'Constructor', 8684, 'demo.Kettle', proposal];
  for (const [part, mode] of [['Gauge|', 'inserting'], ['Gau|ge', 'replacing']]) {
    const code = inKettle(`Gauge gauge = new ${part}(3);`);
    const basic = await completed(code, args, { mode }), chosen = await smart(code, [raw('Gauge', 8684, proposal, 'demo.Kettle.Gauge.Gauge(int)')]);
    assert.equal(body(basic.show()), body(chosen.show()));
    assert.match(body(basic.show()), /new Gauge\(3\) \{\n +@Override\n +int level\(\)/u);
    assert.ok(body(basic.show()).endsWith('};'));
  }
  for (const expr of ['size(")") + 2', '3 /* ) */', 'x -> { return x + 1; }', '"$0\\\\path"']) {
    const made = desk(inKettle(`use(new Gau|(${expr}), 4);`)), [item] = listed(made, [proposed(made, args)]);
    assert.equal(item.insertText.value, `Gauge(${expr.replace(/[\\$}]/gu, sign => `\\${sign}`)}) {\n\t$0\n}`);
    assert.equal(made.text().slice(made.document.offsetAt(item.range.inserting.end)).split('\n')[0], ', 4);');
  }
  for (const rest of ['(3', '(level(3)) /* keep */ { int x; }']) {
    const made = desk(inKettle(`new Gau|${rest}`)), [item] = listed(made, [proposed(made, args)]);
    assert.notEqual(item.command.arguments[0]?.command, FILL);
    made.take(item);
    assert.equal(body(made.show()).trim(), rest === '(3' ? 'new Gauge|(3' : `new Gauge(|${rest.slice(1)}`);
  }
});

test('a shared JDT range covering the call keeps arguments when only a type name is completed', () => {
  for (const [name, text, result] of [
    ['GaugeMonitorMBean', 'GaugeMonitorMBean() {\n\t${0}\n}', 'GaugeMonitorMBean'],
    ['ArrayList', 'ArrayList<>(${0})', 'ArrayList<>']
  ]) {
    const made = desk(inKettle('Object other = new |old(23);'));
    const row = proposed(made, [name, 'Constructor', 9164, 'demo', text]);
    const start = row.range.start, through = count => new Range(start, made.document.positionAt(made.document.offsetAt(start) + count));
    row.range = { inserting: through(4), replacing: through(7) };
    const [item] = listed(made, [row]);
    assert.equal(item.range.inserting.end.character, start.character);
    made.take(item, 'replacing');
    assert.equal(body(made.show()).trim(), `Object other = new ${result}|(23);`);
  }
});

test('Tab over a name that is there replaces it with its brackets; without an expected type only the name comes', async () => {
  const over = await completed(inKettle('Runnable job = new Runn|able();'), ['Runnable', 'Interface', 8684, 'java.lang', 'Runnable() {\n\t${0}\n}'], { mode: 'replacing' });
  assert.equal(body(over.show()), '        Runnable job = new Runnable() {\n            @Override\n            public void run() {\n                |\n            }\n        };');
  const end = await completed(inKettle('Runnable job = new Runnable|();'), ['Runnable', 'Interface', 8684, 'java.lang', 'Runnable() {\n\t${0}\n}']); assert.equal(body(end.show()).split('\n')[0], '        Runnable job = new Runnable() {', 'Enter at the end of the name takes the brackets too'); assert.equal(body(end.show()).at(-1), ';');
  // The types that the name has go with it as well, with brackets behind them or without.
  const sorted = '        Comparator<String> order = new Comparator<String>() {\n            @Override\n            public int compare(String o1, String o2) {\n                «return 0;»\n            }\n        };', comparator = ['Comparator', 'Interface', 8684, 'java.util', 'Comparator<String>() {\n\t${0}\n}'];
  for (const there of ['Comp|arator<String>();', 'Comp|arator<Map<String, Integer>> ( );', 'Comp|arator<String>;', 'Comp|arator<>();', 'Comp|arator ();']) assert.equal(body((await completed(inKettle(`Comparator<String> order = new ${there}`), comparator, { mode: 'replacing' })).show()), sorted, there);
  assert.equal(body((await completed(inKettle('Comparator<String> order = new Comparator|<String>();'), comparator)).show()), sorted, 'Enter at the end of the name'); assert.match(body((await completed(inKettle('sort(new Comp|arator<String>(), cups < 3, cups > 1);'), comparator, { mode: 'replacing' })).show()), /\n {8}\}, cups < 3, cups > 1\);$/u);
  // A class that has its braces already only gets another name: its brackets and what stands in it stay.
  const renamed = (code, proposal) => { const made = desk(inKettle(code)), [item] = listed(made, [proposed(made, proposal)]); made.take(item, 'replacing'); assert.notEqual(item.command.arguments[0]?.command, FILL, code); return body(made.show()).trim(); }, gauge = ['Gauge', 'Class', 8684, 'demo', 'Gauge(${1:top}) {\n\t${0}\n}'];
  for (const [there, wanted] of [['Comp|arator<String>() {\n            int cups;\n        };', 'Comparator<String>(|) {\n            int cups;\n        };'], ['Runn|able() {};', 'Comparator<String>(|) {};']]) assert.equal(renamed(`Comparator<String> order = new ${there}`, comparator), `Comparator<String> order = new ${wanted}`, there);
  assert.equal(renamed('Gauge gauge = new Gau|ge(level(3)) {\n        };', gauge), 'Gauge gauge = new Gauge(|level(3)) {\n        };'); assert.equal(renamed('new Gau|ge() {\n        };', gauge), 'new Gauge(|) {\n        };');
  assert.match(body((await completed(inKettle('if (new Comp|) {\n        }'), comparator)).show()), /^ {8}if \(new Comparator<String>\(\) \{\n[\s\S]*\n {8}\}\) \{\n {8}\}$/u, 'the brace of an if is none of a class');
  const plain = await completed(inKettle('new Runna|'), ['Runnable', 'Interface', 9164, 'java.lang', 'Runnable() {\n\t${0}\n};']); assert.equal(body(plain.show()), '        new Runnable()|'); assert.deepEqual(plain.java.asked, [], 'the engine is not asked for methods'); assert.equal(plain.item.command.arguments[0], null);
  const concrete = await completed(inKettle('Thread worker = new Thr|'), ['Thread', 'Class', 8684, 'java.lang', 'Thread() {\n\t${0}\n}']); assert.equal(body(concrete.show()), '        Thread worker = new Thread() {\n            |\n        }', 'a class with nothing to implement keeps what the engine proposed');
});

test('the types come from the variable where the engine cannot know them', async () => {
  const comparator = (number, types) => ['Comparator', 'Constructor', number, 'java.util', `Comparator${types}() {\n\t\${0}\n};`], sorted = (declared, code = 'Comparator<String>') => `        ${declared} order = new ${code}() {\n            @Override\n            public int compare(String o1, String o2) {\n                «return 0;»\n            }\n        }`;
  const firstOf = async (code, proposal, options) => body((await completed(code, proposal, options)).show()), bare = code => inKettle(code).replace('import java.util.*;\n\n', '');
  // Without the import of the type the engine names it with the letter of its own parameter, and not as the type that is expected.
  assert.equal(await firstOf(bare('Comparator<String> order = new Compar|'), comparator(9164, '<T>')), sorted('Comparator<String>'));
  assert.equal(await firstOf(bare('java.util.Comparator<String> order = new Compar|'), comparator(8700, '<String>')), sorted('java.util.Comparator<String>'));
  assert.equal(await firstOf(inKettle('Comparator<? super String> order = new Compar|'), comparator(8684, '<T>')), sorted('Comparator<? super String>'), 'a wildcard'); assert.equal(await firstOf(inKettle('Comparator<? super String> order = new Compar|;'), comparator(8684, '<T>')), `${sorted('Comparator<? super String>')};`);
  assert.equal(await firstOf(inKettle('Comparator order = new Compar|'), comparator(9164, '<T>')), sorted('Comparator', 'Comparator'), 'a variable without types');
  // Types that stand behind the name: the engine leaves its own out.
  for (const there of ['Comp|arator<String>();', '|Comparator<String>();', 'Comp|arator<>();']) assert.equal(await firstOf(inKettle(`Comparator<String> order = new ${there}`), comparator(8684, ''), { mode: 'replacing' }), `${sorted('Comparator<String>')};`, there);
  assert.match(await firstOf(inKettle('sort(names, new Comp|arator<String>());'), comparator(8684, ''), { mode: 'replacing' }), /^ {8}sort\(names, new Comparator<String>\(\) \{\n/u); assert.match(await firstOf(inKettle('sort(names, new Comp|);'), comparator(8684, '<T>')), /^ {8}sort\(names, new Comparator<>\(\) \{\n/u);
  const made = desk(inKettle('Function<Map<String, Integer>, Part> rule = new Fun|')), [row] = listed(made, [proposed(made, ['Function', 'Constructor', 8684, 'java.util.function', 'Function<Map<String,Integer>,Part>() {\n\t${0}\n};'])]); assert.equal(row.insertText.value, 'Function<Map<String, Integer>, Part>() {\n\t$0\n}', 'a blank behind each comma');
  // A letter that means something in the file is a type like any other.
  const text = (before, code) => { const made = desk(`package demo;\n\n${before}\n    void boil() {\n        ${code}\n    }\n}\n`); return listed(made, [proposed(made, comparator(8684, '<T>'))])[0].insertText.value.split('(')[0]; };
  assert.deepEqual([text('class Kettle<T> {', 'use(new Comp|);'), text('import other.T;\n\nclass Kettle {', 'use(new Comp|);'), text('class Kettle {\n    class T {}', 'use(new Comp|);'), text('class Kettle {\n    T first;', 'use(new Comp|);')], Array(4).fill('Comparator<T>')); assert.equal(text('class Kettle {\n    <T> void cool(T cup) {}', 'use(new Comp|);'), 'Comparator<>', 'that of another method');
  assert.equal(text('class Kettle<T> {', 'Comparator<? super T> order = new Comp|;'), 'Comparator<T>');
});

test('the names of types are written so that Java knows them there', async () => {
  // The engine names the T of a class with the class before it.
  const named = (text, proposal) => { const made = desk(text); return listed(made, [proposed(made, proposal)])[0].insertText.value.split('(')[0]; }, inside = (code, head = '') => `package demo;\n\nimport java.util.*;\n\nclass Kettle<T> {\n    ${head}void boil() {\n        ${code}\n    }\n}\n`, comparator = types => ['Comparator', 'Constructor', 8684, 'java.util', `Comparator<${types}>() {\n\t\${0}\n};`];
  assert.equal(named(inside('Comparator<T> order = new Comp|;'), comparator('Kettle.T')), 'Comparator<T>'); assert.equal(named(inside('use(new Comp|);'), comparator('demo.Kettle.T')), 'Comparator<T>'); assert.equal(named(inside('Comparator<Map<T, String>> order = new Comp|;'), comparator('Map<Kettle.T,String>')), 'Comparator<Map<T, String>>');
  assert.equal(named(inside('use(new Comp|);', 'class T {}\n    '), comparator('Kettle.T')), 'Comparator<Kettle.T>', 'a class of that name'); assert.equal(named(inside('use(new Comp|);'), comparator('Pot.T')), 'Comparator<Pot.T>', 'one of another class'); assert.equal(named(inKettle('use(new Comp|);'), comparator('Kettle.Gauge')), 'Comparator<Kettle.Gauge>');
  // A type within another one comes without an import: the outer one, which the file knows, stands before it.
  const entry = ['Entry', 'Constructor', 8684, 'java.util.Map', 'Entry<String,Integer>() {\n\t${0}\n};'], text = (imported, code) => inKettle(code).replace('java.util.*', imported);
  for (const code of ['Map.Entry<String, Integer> first = new Ent|;', 'use(new Ent|);']) { assert.equal(named(text('java.util.Map', code), entry), 'Map.Entry<String, Integer>', code); assert.equal(named(text('java.util.*', code), entry), 'Map.Entry<String, Integer>', code); assert.equal(named(text('java.util.Map.Entry', code), entry), 'Entry<String, Integer>', code); assert.equal(named(text('java.util.List', code), entry), 'Entry<String, Integer>', 'the outer one is unknown as well'); assert.equal(named(text('demo.other.Map', code), entry), 'Entry<String, Integer>', 'another Map'); }
  assert.equal(named(inKettle('Pot.Lid lid = new Li|;'), ['Lid', 'Constructor', 8684, 'demo.Pot', 'Lid() {\n\t${0}\n};']), 'Pot.Lid'); assert.equal(named(inKettle('Lid lid = new Li|;').replace('class Kettle', 'class Kettle extends Pot'), ['Lid', 'Constructor', 8684, 'demo.Pot', 'Lid() {\n\t${0}\n};']), 'Lid', 'an inherited one stands alone'); assert.equal(named(inKettle('Pot.Lid lid = new |Lid();'), ['Lid', 'Constructor', 8684, 'demo.Pot', 'Lid() {\n\t${0}\n};']), 'Pot.Lid'); assert.equal(named(inKettle('Gauge gauge = new Gau|;'), ['Gauge', 'Constructor', 8684, 'demo.Kettle', 'Gauge(${1:top}) {\n\t${0}\n};']), 'Gauge', 'a class of this file');
  const one = await smart(text('java.util.Map', 'Map.Entry<String, Integer> first = new |;'), [raw('Entry', 8684, entry[4], 'java.util.Map.Entry')], { engine: { known: { Entry: KNOWN.Runnable } } }); assert.deepEqual(one.shown[0].rows, ['Entry<String, Integer>{...} (java.util.Map)']); assert.match(body(one.show()), /^ {8}Map\.Entry<String, Integer> first = new Map\.Entry<String, Integer>\(\) \{\n {12}@Override\n/u); assert.equal(one.text().split('import ').length, 2);
});

test('of a type that is not expected only the name comes', async () => {
  const plain = async (code, proposal) => { const one = await completed(inKettle(code), proposal); assert.deepEqual(one.java.asked, []); return body(one.show()).trim(); }, future = ['RunnableFuture', 'Constructor', 9164, 'java.util.concurrent', 'RunnableFuture<V>() {\n\t${0}\n};'];
  assert.equal(await plain('use(1, new Runn|);', ['Runnable', 'Constructor', 9164, 'java.lang', 'Runnable() {\n\t${0}\n};']), 'use(1, new Runnable()|);'); assert.equal(await plain('new Runn|;', ['Runnable', 'Constructor', 9164, 'java.lang', 'Runnable() {\n\t${0}\n};']), 'new Runnable()|;', 'a semicolon that is there makes no difference');
  assert.equal(await plain('new Runn|;', future), 'new RunnableFuture<>()|;'); assert.equal(await plain('new Runn|<String>;', future), 'new RunnableFuture<String>(|);'); assert.equal(await plain('new Gau|;', ['Gauge', 'Constructor', 9164, 'demo.Kettle', 'Gauge(${1:top}) {\n\t${0}\n}']), 'new Gauge(|);');
});

test('the command behind the completion runs what the engine wanted to run', async () => {
  const made = desk(inKettle('Runnable job = new Runn|')), java = engineOf(made), ran = []; made.vscode.commands.registerCommand('engine.after', (...given) => ran.push(given)); registerAnonymousClass(made.vscode, { java });
  const item = Object.assign(proposed(made, ['Runnable', 'Interface', 8684, 'java.lang', 'Runnable() {\n\t${0}\n}']), { command: { title: 'Count', command: 'engine.after', arguments: [7] } });
  listed(made, [item]); assert.equal(item.command.command, jdtCommand);
  assert.deepEqual(item.command.arguments[0], { title: 'Implement Methods', command: FILL, arguments: [{ title: 'Count', command: 'engine.after', arguments: [7] }, 'Runnable', String(made.document.uri)] }); made.take(item); await runOriginalCompletionCommand(made.vscode, item.command.arguments[0]);
  assert.deepEqual(ran, [[7]]); assert.equal(java.asked.filter(name => name === 'java/addOverridableMethods').length, 1); assert.match(made.show(), /public void run\(\) \{\n {16}\|\n/u);
  const silent = desk(inKettle('Runnable job = new Runnable() {\n            |\n        }')); registerAnonymousClass(silent.vscode, { java: { projectFiles: { request: async () => { throw Error('The engine is starting.'); } } } });
  await silent.vscode.commands.executeCommand(FILL, null); assert.equal(body(silent.show()), '        Runnable job = new Runnable() {\n            |\n        }', 'without the engine the empty braces stay');
});

test('a proposal that the engine has resolved still writes the methods', async () => {
  const made = desk(inKettle('Comparator<String> order = new Compa|')), java = engineOf(made), sent = []; made.vscode.commands.registerCommand(jdtCommand, original => runOriginalCompletionCommand(made.vscode, original)); registerAnonymousClass(made.vscode, { java });
  const [item] = listed(made, [proposed(made, ['Comparator', 'Interface', 8684, 'java.util', 'Comparator<String>() {\n\t${0}\n}'])]);
  // The engine gets the proposal as plain data and sends it back as a new one: with the text that it knows, and the command that it was given.
  const resolved = await resolveJdtCompletion(made.vscode, item, {}, async given => { sent.push(given.command); return Object.assign(new CompletionItem(given.label, given.kind), { sortText: given.sortText, insertText: new SnippetString('Comparator<String>() {\n\t${0}\n}'), range: given.range, command: { command: 'engine.resolved' }, documentation: 'Orders two things.' }); });
  assert.deepEqual(sent, [undefined]); assert.notEqual(resolved, item); assert.equal(resolved.insertText.value, 'Comparator<String>() {\n\t$0\n}'); assert.equal(resolved.command.command, jdtCommand);
  assert.deepEqual(resolved.command.arguments[0].arguments, [{ command: 'engine.resolved' }, 'Comparator', String(made.document.uri)]);
  made.take(resolved); await made.vscode.commands.executeCommand(resolved.command.command, ...resolved.command.arguments);
  assert.equal(body(made.show()), '        Comparator<String> order = new Comparator<String>() {\n            @Override\n            public int compare(String o1, String o2) {\n                «return 0;»\n            }\n        }');
});

test('an anonymous completion cannot fill the class at the caret in another file or of another type', async () => {
  const made = desk(inKettle('Runnable task = new Runnable() {\n            |\n        };')), java = engineOf(made);
  registerAnonymousClass(made.vscode, { java });
  await made.vscode.commands.executeCommand(FILL, null, 'Runnable', 'file:///c:/work/demo/Other.java');
  await made.vscode.commands.executeCommand(FILL, null, 'Gauge', String(made.document.uri));
  assert.deepEqual([java.asked, made.written], [[], []]);
});

// ---- smart completion

/** Ctrl+Shift+Space, then Enter on the first row. javac cannot read the statement: the engine alone names what fits. */
async function smart(marked, proposals, { engine = {}, options, compile = async () => { throw Error('Complete the surrounding Java syntax first.'); } } = {}) {
  const made = desk(marked, options), java = Object.assign(engineOf(made, engine), { getState: () => ({ state: 'running' }), completionProposals: async params => { assert.deepEqual(params.position, { line: made.editor.selection.active.line, character: made.editor.selection.active.character }); return { isIncomplete: false, items: proposals }; } });
  Object.assign(made.document, { validatePosition: position => position });
  const service = createExpectedCompletion(made.vscode, { java, assertReady() {}, projects: async () => ({ projects: [{}] }), findProject: () => ({}), classSources: async () => [{ uri: 'file:///c:/work/demo/Kettle.java', text: made.text(), sha: 'a' }], classpaths: async () => [], compile, assertUnchangedSourceSnapshots() {}, operation: async (_title, work) => work() });
  const result = await service.run(); return { ...made, java, result };
}
const raw = (label, number, text, detail) => ({ label, kind: 8, sortText: `99999${number}`, detail, insertTextFormat: 2, textEdit: { range: {}, newText: text } });

test('smart completion lists the expected type first and writes it with its methods and its semicolon', async () => {
  const one = await smart(inKettle('Runnable job = new |'), [raw('Thread', 8690, 'Thread()', 'java.lang.Thread'), raw('Runnable', 8684, 'Runnable() {\n\t${0}\n};', 'java.lang.Runnable'), raw('Object', 9164, 'Object() {\n\t${0}\n}', 'java.lang.Object')]);
  assert.deepEqual(one.shown, [{ rows: ['Runnable{...} (java.lang)'], title: 'Complete Runnable' }]); assert.equal(body(one.show()), '        Runnable job = new Runnable() {\n            @Override\n            public void run() {\n                |\n            }\n        };');
  assert.deepEqual(one.written.map(({ undoStopBefore, undoStopAfter }) => [undoStopBefore, undoStopAfter]), [[true, false], [false, true]], 'one step of undo');
  const kept = await smart(inKettle('Comparator<String> order = new |;'), [raw('Comparator', 8684, 'Comparator<String>() {\n\t${0}\n}', 'java.util.Comparator')]);
  assert.equal(body(kept.show()), '        Comparator<String> order = new Comparator<String>() {\n            @Override\n            public int compare(String o1, String o2) {\n                «return 0;»\n            }\n        };', 'a semicolon that is there is not doubled');
  for (const there of ['|Comparator<String>();', 'Comp|arator<String>();', 'Comparator|<String>;', '|Comparator();']) assert.equal(body((await smart(inKettle(`Comparator<String> order = new ${there}`), [raw('Comparator', 8684, 'Comparator<String>() {\n\t${0}\n}', 'java.util.Comparator')])).show()), body(kept.show()), there);
  const renamed = await smart(inKettle('Comparator<String> order = new |Runnable<Part>() {\n            int cups;\n        };'), [raw('Comparator', 8684, 'Comparator<String>() {\n\t${0}\n}', 'java.util.Comparator')]);
  assert.equal(body(renamed.show()), '        Comparator<String> order = new Comparator<String>|() {\n            int cups;\n        };', 'the braces that are there stay'); assert.deepEqual([renamed.written.map(item => [item.undoStopBefore, item.undoStopAfter]), renamed.java.asked], [[[true, true]], []]);
  const inCall = await smart(inKettle('new Thread(new |);'), [raw('Runnable', 8684, 'Runnable() {\n\t${0}\n}', 'java.lang.Runnable')]); assert.equal(body(inCall.show()), '        new Thread(new Runnable() {\n            @Override\n            public void run() {\n                |\n            }\n        });');
  const back = await smart(inKettle('return new |').replace('void boil', 'Runnable boil'), [raw('Runnable', 8684, 'Runnable() {\n\t${0}\n};', 'java.lang.Runnable')]); assert.match(back.show(), /return new Runnable\(\) \{\n {12}@Override\n {12}public void run\(\) \{\n {16}\|\n {12}\}\n {8}\};\n/u);
  const gauge = await smart(inKettle('Gauge gauge = new Ga|'), [raw('Gauge', 8684, 'Gauge(${1:top}) {\n\t${0}\n}', 'demo.Kettle.Gauge.Gauge(int)'), raw('Tap', 8684, 'Tap() {\n\t${0}\n}', 'demo.Tap')]);
  assert.deepEqual(gauge.shown[0].rows, ['Gauge{...} (demo.Kettle)'], 'what was typed of the name counts'); assert.match(body(gauge.show()), /^ {8}Gauge gauge = new Gauge\(\) \{\n {12}@Override\n {12}int level\(\) \{\n {16}«return 0;»[\s\S]*\n {8}\};$/u); assert.equal(gauge.text().includes('import demo'), false);
});

test('smart completion takes the types of the variable or those behind the name', async () => {
  const comparator = (number, types) => [raw('Comparator', number, `Comparator${types}() {\n\t\${0}\n};`, 'java.util.Comparator')], bare = code => inKettle(code).replace('import java.util.*;\n\n', '');
  const kinds = [[inKettle('Comparator<? super String> order = new Comp|;'), 8684, '<T>'], [bare('Comparator<String> order = new Comp|;'), 9164, '<T>'], [bare('java.util.Comparator<String> order = new Comp|;'), 8700, '<String>'], [inKettle('Comparator<String> order = new |Comparator<String>();'), 8684, ''], [inKettle('Comparator<String> order = new Comp|arator<String>();'), 8684, '']];
  for (const [code, number, types] of kinds) { const one = await smart(code, comparator(number, types)), start = code.slice(code.indexOf('{\n        ', code.indexOf('boil()')) + 10, code.indexOf(' = new')); assert.deepEqual(one.shown[0].rows, ['Comparator<String>{...} (java.util)'], code); assert.equal(body(one.show()), `        ${start} = new Comparator<String>() {\n            @Override\n            public int compare(String o1, String o2) {\n                «return 0;»\n            }\n        };`); assert.equal(one.text().includes('import java.util.Comparator;'), !code.includes('import java.util.*;')); }
});

test('a type that the file does not know yet is imported, and a comparison gets no semicolon', async () => {
  const made = await smart('package demo;\n\nclass Kettle {\n    void boil() {\n        sort(names, new |);\n    }\n}\n', [raw('Comparator', 8684, 'Comparator<${1:T}>() {\n\t${0}\n}', 'java.util.Comparator')], { engine: { known: { Comparator: KNOWN.Comparator.filter(([, name]) => name === 'reversed') } } });
  assert.equal(made.show(), 'package demo;\n\nimport java.util.Comparator;\n\nclass Kettle {\n    void boil() {\n        sort(names, new Comparator<>() {\n            |\n        });\n    }\n}\n'); assert.deepEqual(made.written.map(item => [item.undoStopBefore, item.undoStopAfter, item.changes]), [[true, false, 2], [false, true, 0]], 'the step of undo ends although nothing was missing');
  const compared = await smart(inKettle('boolean same = job == new |'), [raw('Runnable', 8684, 'Runnable() {\n\t${0}\n}', 'java.lang.Runnable')]); assert.equal(body(compared.show()).at(-1), '}');
});

test('where no anonymous class fits, smart completion is as it was', async () => {
  await assert.rejects(smart(inKettle('Runnable job = new |'), [raw('Thread', 8690, 'Thread()', 'java.lang.Thread'), raw('Runnable', 9164, 'Runnable() {\n\t${0}\n}', 'java.lang.Runnable')]), /Complete the surrounding Java syntax first/u);
  let asked = 0; await assert.rejects(smart(inKettle('Runnable job = bo|'), [], { engine: {}, compile: async () => { throw Error('Complete the surrounding Java syntax first.'); } }).finally(() => asked++), /surrounding Java syntax/u); assert.equal(asked, 1);
});

/** The same key in the desktop app: the window stays open until take(row) or its close, and javac finds the constructors after `slow` ms. */
function waiting(marked, { slow = 60, fails = false, names = ['java.lang.Thread'], engine = {} } = {}) {
  const made = desk(marked), { document, vscode } = made, text = made.text(), sent = [], tokens = [], titles = []; let settle, isOver = false, runs = 0;
  const from = text.indexOf('new ') + 4, end = from + /^\w*/u.exec(text.slice(from))[0].length, range = { start: document.positionAt(from), end: document.positionAt(end) }, items = names.map(full => { const name = full.split('.').at(-1); return { label: `${name}()`, insertText: name, kind: 4, detail: full, textEdit: { range, newText: name } }; });
  class CancellationTokenSource { constructor() { const listeners = []; this.token = { isCancellationRequested: false, onCancellationRequested: run => { listeners.push(run); return { dispose() {} }; } }; this.cancel = () => { if (this.token.isCancellationRequested) return; this.token.isCancellationRequested = true; for (const run of listeners) run(); }; tokens.push(this); } dispose() {} }
  Object.assign(document, { validatePosition: position => position }); Object.assign(vscode, { env: { appName: 'Rocketbrain' }, CancellationTokenSource }); vscode.window.showQuickPick = () => { throw Error('The window is asked for its rows once only.'); }; vscode.window.showTextDocument = async () => made.editor;
  const answer = new Promise(resolve => { settle = value => { isOver = true; resolve(value); }; }), java = Object.assign(engineOf(made, engine), { getState: () => ({ state: 'running' }), completionProposals: async () => ({ items: [raw('Runnable', 8684, 'Runnable() {\n\t${0}\n}', 'java.lang.Runnable'), ...items] }) });
  vscode.commands.registerCommand('rocketbrain.desktop.closeSuggestions', () => { sent.push(['closeSuggestions']); }); vscode.commands.registerCommand('rocketbrain.desktop.growingList', request => { sent.push(['open', request]); return answer; }); vscode.commands.registerCommand('rocketbrain.desktop.growingList.add', (id, rows) => { assert.equal(isOver, false); sent.push(['add', id, rows]); }); vscode.commands.registerCommand('rocketbrain.desktop.growingList.close', id => { sent.push(['close', id]); settle(undefined); });
  /** javac: it knows the place, the expected type, and which constructor stands there. */
  const compile = async (_state, _project, files, proof, token) => {
    runs++; await new Promise(done => { setTimeout(done, slow); }); if (token?.isCancellationRequested) throw Error('Canceled'); if (fails) throw Error('Complete the surrounding Java syntax first.');
    if (proof.kind === 'expectedSite') return { expectedSite: { kind: 'new', start: from - 4, end: files[0].text.indexOf(')', proof.end) + 1, argumentCount: 0 } }; const name = /\bnew (?:[\w.]+\.)?(\w+)/u.exec(files[0].text.slice(from - 4))?.[1];
    return { classpathFingerprint: 'f', classpathEntries: [], validateClasspath() {}, expectedCompletion: { expectedType: 'java.lang.Runnable', context: 'assignment', call: '', candidates: [], instanceCandidates: [], ...proof.stage === 'plan' ? {} : { selected: { kind: 'constructor', name, owner: `java.lang.${name}`, type: `java.lang.${name}`, binding: `java.lang.${name}#${name}()` } } } };
  };
  const service = createExpectedCompletion(vscode, { java, repeatPicker: true, assertReady() {}, projects: async () => ({ projects: [{}] }), findProject: () => ({}), classSources: async () => [{ uri: 'file:///c:/work/demo/Kettle.java', text: made.text(), sha: 'a' }], classpaths: async () => [], compile, assertUnchangedSourceSnapshots() {}, operation: async (title, work) => { titles.push(title); return work(new CancellationTokenSource().token); } });
  const until = async isThere => { for (let left = 200; !isThere() && left--;) await new Promise(done => { setTimeout(done, 5); }); assert.ok(isThere()); }; return { ...made, java, service, sent, tokens, titles, take: at => settle([at]), until, ran: () => runs, names: () => sent.map(([name]) => name) };
}

test('the classes are there at once, and the constructors come in below them', async () => {
  // Enter on the class does not wait for javac, whose search ends then.
  const early = waiting(inKettle('Runnable job = new |Runnable();')), done = early.service.run(); await early.until(() => early.names().includes('open')); assert.equal(early.names()[0], 'closeSuggestions'); assert.ok(early.ran() <= 1, 'javac has not answered once');
  assert.deepEqual(early.sent[1][1], { id: 'expected1', title: 'Complete Runnable', hint: 'Choose a type-compatible Java value', rows: [{ label: 'Runnable{...}', description: 'java.lang' }] }); early.take(0); await done; assert.match(body(early.show()), /^ {8}Runnable job = new Runnable\(\) \{\n {12}@Override\n {12}public void run\(\) \{\n {16}\|\n {12}\}\n {8}\};$/u);
  const ran = early.ran(); await new Promise(resolve => { setTimeout(resolve, 200); }); assert.equal(early.ran(), ran, 'nothing more is compiled'); assert.deepEqual(early.names(), ['closeSuggestions', 'open']); assert.equal(early.tokens[0].token.isCancellationRequested, true);
  // Whoever waits gets the constructors, without those of closed packages, and javac checks the chosen one again.
  const late = waiting(inKettle('Runnable job = new |Runnable();'), { slow: 5, names: ['sun.misc.Cleaner', 'java.lang.Thread'] }), ended = late.service.run(); await late.until(() => late.names().includes('add')); assert.deepEqual(late.sent.at(-1), ['add', 'expected1', [{ label: 'Thread', description: 'java.lang.Thread' }]]); late.take(1);
  assert.equal((await ended).state, 'applied'); assert.equal(body(late.show()), '        Runnable job = new Thread|();'); assert.equal(late.titles.at(-1), 'Verify Java Value Completion');
});

test('a search that finds nothing leaves the classes, and closing the list ends it', async () => {
  const failing = waiting(inKettle('Runnable job = new |'), { slow: 1, fails: true }), done = failing.service.run(); await failing.until(() => failing.ran() > 0); await new Promise(resolve => { setTimeout(resolve, 60); }); assert.deepEqual(failing.names(), ['closeSuggestions', 'open']); failing.take(0); await done; assert.match(failing.text(), /new Runnable\(\) \{\n {12}@Override/u);
  const code = inKettle('Runnable job = new |Runnable();'), closed = waiting(code, { slow: 20 }), left = closed.service.run(); await closed.until(() => closed.names().includes('open')); closed.service.dispose(); assert.ok(!await left); assert.deepEqual(closed.sent.at(-1), ['close', 'expected1']); assert.equal(closed.show(), code); assert.deepEqual(closed.written, []); assert.equal(closed.tokens[0].token.isCancellationRequested, true);
  // The caret that is somewhere else by then writes nothing.
  const moved = waiting(code), gone = moved.service.run(); await moved.until(() => moved.names().includes('open')); moved.editor.selection = new Selection(new Position(0, 0), new Position(0, 0)); moved.take(0); assert.ok(!await gone); assert.deepEqual(moved.written, []);
});
