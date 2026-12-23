'use strict';

// Completing an interface or an abstract class behind `new` writes the anonymous class with its methods
// (docs/desktop-04880-java-completion.md, src/java/anonymous-class.js). The editor and the Java engine are small stand-ins: the engine
// answers as Eclipse JDT does, with its own layout, its TODO lines and the methods by the alphabet. The list, the completed text, the
// command behind the completion and smart completion are the real ones.

const assert = require('node:assert/strict');
const test = require('node:test');
const { FILL, anonymousAt, anonymousHead, anonymousProposal, classBody, declaredBefore, fillAnonymous, importsFor, inDeclaredOrder, methodsIn, registerAnonymousClass } = require('../src/java/anonymous-class');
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
  const declared = declaredBefore('    Shelf<String> shelf = new ', 29); assert.deepEqual(declared, { name: 'Shelf', generics: '<String>' });
  assert.deepEqual(declaredBefore('    Map<String,\n        List<Part>> parts =\n            new ', 59), { name: 'Map', generics: '<String,\n        List<Part>>' });
  for (const none of ['    Runnable job = new ', '    return new ', '    use(new ', '    Shelf<String> shelf = wrap(new ', '    shelf = new ']) assert.equal(declaredBefore(none, none.length), undefined, none);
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

/** An engine for a desk. sources: the texts of library types by their full names; imports: what it brings in with the methods. */
function engineOf(made, { sources = {}, imports = '', asked = [], known = KNOWN, during, listing } = {}) {
  const request = async (method, params) => {
    asked.push(method); if (method === 'java/listOverridableMethods') await listing?.(); const text = made.text();
    if (method === 'workspace/symbol') return Object.keys(sources).filter(name => name === params.query).map(name => ({ name: name.slice(name.lastIndexOf('.') + 1), containerName: name.slice(0, name.lastIndexOf('.')), location: { uri: `jdt://contents/lib/${name}.class` } }));
    if (method === 'java/classFileContents') return sources[/lib\/(.*)\.class$/u.exec(params.uri)[1]];
    const context = params.context?.textDocument ? params.context : params, at = made.document.offsetAt(context.range.start), head = /new\s+(?:[\w.]+\.)?(\w+)(?:<[^()]*>)?\s*\([^()]*\)\s*\{(?:\s|\/\/[^\n]*|\/\*[^*]*\*\/)*$/u.exec(text.slice(0, at)); assert.equal(context.textDocument.uri, 'file:///c:/work/demo/Kettle.java'); assert.deepEqual(context.range.start, context.range.end);
    const methods = (head && known[head[1]] || []).map(([owner, name, parameters, stub, unimplemented = true]) => ({ bindingKey: `${owner}.${name}(${parameters})`, name, parameters, unimplemented, declaringClass: owner, declaringClassType: 'interface', stub }));
    if (method === 'java/listOverridableMethods') return { type: head?.[1] ?? '', methods: methods.map(({ stub, ...told }) => told) };
    assert.equal(method, 'java/addOverridableMethods'); await during?.();
    const brace = text.slice(0, at).lastIndexOf('{') + 1, stubs = params.overridableMethods.map(item => methods.find(other => other.bindingKey === item.bindingKey).stub), place = offset => { const { line, character } = made.document.positionAt(offset); return { line, character }; };
    // The engine writes the drive of the file in its own way.
    return { changes: { 'file:///C%3A/work/demo/Kettle.java': [...imports ? [{ range: { start: place(text.indexOf('class') ), end: place(text.indexOf('class')) }, newText: imports }] : [], { range: { start: place(brace), end: place(brace) }, newText: stubs.map(stub => `\n\t@Override\n\t${stub.replaceAll('\n', '\n\t')}\n`).join('') }] } };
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

test('nothing is written where nothing is missing, the engine is silent or the text went on', async () => {
  const untouched = async (marked, options, change) => { const made = desk(marked), before = made.text(); change?.(made); assert.equal(await fillAnonymous(made.vscode, engineOf(made, options), made.editor).catch(() => false), false, marked); assert.equal(made.text(), change ? made.text() : before); assert.deepEqual(made.written, []); return made; };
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
  assert.equal(renamed('Gauge gauge = new Gau|ge(level(3)) {\n        };', gauge), 'Gauge gauge = new Gauge|(level(3)) {\n        };'); assert.equal(renamed('new Gau|ge() {\n        };', gauge), 'new Gauge(|) {\n        };');
  assert.match(body((await completed(inKettle('if (new Comp|) {\n        }'), comparator)).show()), /^ {8}if \(new Comparator<String>\(\) \{\n[\s\S]*\n {8}\}\) \{\n {8}\}$/u, 'the brace of an if is none of a class');
  const plain = await completed(inKettle('new Runna|'), ['Runnable', 'Interface', 9164, 'java.lang', 'Runnable() {\n\t${0}\n};']); assert.equal(body(plain.show()), '        new Runnable()|'); assert.deepEqual(plain.java.asked, [], 'the engine is not asked for methods'); assert.equal(plain.item.command.arguments[0], null);
  const concrete = await completed(inKettle('Thread worker = new Thr|'), ['Thread', 'Class', 8684, 'java.lang', 'Thread() {\n\t${0}\n}']); assert.equal(body(concrete.show()), '        Thread worker = new Thread() {\n            |\n        }', 'a class with nothing to implement keeps what the engine proposed');
});

test('the command behind the completion runs what the engine wanted to run', async () => {
  const made = desk(inKettle('Runnable job = new Runn|')), java = engineOf(made), ran = []; made.vscode.commands.registerCommand('engine.after', (...given) => ran.push(given)); registerAnonymousClass(made.vscode, { java });
  const item = Object.assign(proposed(made, ['Runnable', 'Interface', 8684, 'java.lang', 'Runnable() {\n\t${0}\n}']), { command: { title: 'Count', command: 'engine.after', arguments: [7] } });
  listed(made, [item]); assert.equal(item.command.command, jdtCommand);
  assert.deepEqual(item.command.arguments[0], { title: 'Implement Methods', command: FILL, arguments: [{ title: 'Count', command: 'engine.after', arguments: [7] }] }); made.take(item); await runOriginalCompletionCommand(made.vscode, item.command.arguments[0]);
  assert.deepEqual(ran, [[7]]); assert.equal(java.asked.filter(name => name === 'java/addOverridableMethods').length, 1); assert.match(made.show(), /public void run\(\) \{\n {16}\|\n/u);
  const silent = desk(inKettle('Runnable job = new Runnable() {\n            |\n        }')); registerAnonymousClass(silent.vscode, { java: { projectFiles: { request: async () => { throw Error('The engine is starting.'); } } } });
  await silent.vscode.commands.executeCommand(FILL, null); assert.equal(body(silent.show()), '        Runnable job = new Runnable() {\n            |\n        }', 'without the engine the empty braces stay');
});

test('a proposal that the engine has resolved still writes the methods', async () => {
  const made = desk(inKettle('Comparator<String> order = new Compa|')), java = engineOf(made), sent = []; made.vscode.commands.registerCommand(jdtCommand, original => runOriginalCompletionCommand(made.vscode, original)); registerAnonymousClass(made.vscode, { java });
  const [item] = listed(made, [proposed(made, ['Comparator', 'Interface', 8684, 'java.util', 'Comparator<String>() {\n\t${0}\n}'])]);
  // The engine gets the proposal as plain data and sends it back as a new one: with the text that it knows, and the command that it was given.
  const resolved = await resolveJdtCompletion(made.vscode, item, {}, async given => { sent.push(JSON.parse(JSON.stringify(given.command))); return Object.assign(new CompletionItem(given.label, given.kind), { sortText: given.sortText, insertText: new SnippetString('Comparator<String>() {\n\t${0}\n}'), range: given.range, command: sent[0], documentation: 'Orders two things.' }); });
  assert.deepEqual(sent, [{ title: 'Implement Methods', command: FILL, arguments: [null] }]); assert.notEqual(resolved, item); assert.equal(resolved.insertText.value, 'Comparator<String>() {\n\t$0\n}'); assert.equal(resolved.command.command, jdtCommand);
  made.take(resolved); await made.vscode.commands.executeCommand(resolved.command.command, ...resolved.command.arguments);
  assert.equal(body(made.show()), '        Comparator<String> order = new Comparator<String>() {\n            @Override\n            public int compare(String o1, String o2) {\n                «return 0;»\n            }\n        }');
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

test('a type that the file does not know yet is imported, and a comparison gets no semicolon', async () => {
  const made = await smart('package demo;\n\nclass Kettle {\n    void boil() {\n        sort(names, new |);\n    }\n}\n', [raw('Comparator', 8684, 'Comparator<${1:T}>() {\n\t${0}\n}', 'java.util.Comparator')], { engine: { known: { Comparator: [] } } });
  assert.equal(made.show(), 'package demo;\n\nimport java.util.Comparator;\n\nclass Kettle {\n    void boil() {\n        sort(names, new Comparator<>() {\n            |\n        });\n    }\n}\n'); assert.deepEqual(made.written.map(item => [item.undoStopBefore, item.undoStopAfter, item.changes]), [[true, false, 2], [false, true, 0]], 'the step of undo ends although nothing was missing');
  const compared = await smart(inKettle('boolean same = job == new |'), [raw('Runnable', 8684, 'Runnable() {\n\t${0}\n}', 'java.lang.Runnable')]); assert.equal(body(compared.show()).at(-1), '}');
});

test('where no anonymous class fits, smart completion is as it was', async () => {
  await assert.rejects(smart(inKettle('Runnable job = new |'), [raw('Thread', 8690, 'Thread()', 'java.lang.Thread'), raw('Runnable', 9164, 'Runnable() {\n\t${0}\n}', 'java.lang.Runnable')]), /Complete the surrounding Java syntax first/u);
  let asked = 0; await assert.rejects(smart(inKettle('Runnable job = bo|'), [], { engine: {}, compile: async () => { throw Error('Complete the surrounding Java syntax first.'); } }).finally(() => asked++), /surrounding Java syntax/u); assert.equal(asked, 1);
});
