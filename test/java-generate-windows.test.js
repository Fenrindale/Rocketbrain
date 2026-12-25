'use strict';

// Generate, Override Methods, Implement Methods and Delegate Methods of the desktop build, from the command to the changed file
// (src/java/generate-windows.js). The windows are answered here, and the Java engine is played: it writes the members as JDT LS does.

const assert = require('node:assert/strict');
const test = require('node:test');
const { classProject } = require('./helpers/class-project');

const files = {
  'shop/Base.java': `package shop;

import java.io.IOException;
import java.util.List;
import java.util.Map;

public abstract class Base<T> {
    protected T first;

    /** With a start. */
    protected Base(T start, int size) throws IOException {
        first = start;
    }

    public Base() {
    }

    /**
     * Finds them.
     *
     * @param key the name
     */
    protected abstract Map<String, List<T>> kept(T key) throws IOException;

    public int hashCode() {
        return 7;
    }
}
`,
  'shop/Kind.java': 'package shop;\n\npublic enum Kind {\n    ONE, TWO\n}\n',
  'shop/Box.java': `package shop;

import java.util.List;

public class Box extends Base<String> implements Comparable<Box> {
    static int made;
    private final String label;
    private int count;
    private List<String> names;
    private Kind kind;

    public int size() {
        return count;
    }

    private static class Inner {
        boolean isOpen;

        public boolean equals(Object other) {
            return other == this;
        }

        public String toString() {
            return "inner";
        }
    }
}
`,
  'shop/Point.java': 'package shop;\n\npublic record Point(int x, int y) {\n}\n',
  'shop/Plain.java': 'package shop;\n\npublic class Plain {\n}\n\ninterface Only {\n}\n'
};
const method = (name, parameters, declaringClass, more = {}) => ({ bindingKey: name, name, parameters, declaringClass, declaringClassType: 'class', unimplemented: false, ...more });
const inherited = [method('kept', ['String'], 'shop.Base<java.lang.String>', { unimplemented: true }), method('hashCode', [], 'shop.Base<java.lang.String>'), method('equals', ['Object'], 'java.lang.Object'), method('clone', [], 'java.lang.Object'), method('finalize', [], 'java.lang.Object'), method('toString', [], 'java.lang.Object'), method('compareTo', ['Box'], 'java.lang.Comparable<shop.Box>', { declaringClassType: 'interface', unimplemented: true })];
const stubs = { kept: ['@Override\nprotected Map<String, List<String>> kept(String key) throws IOException {\n\treturn null;\n}', 'java.util.Map', 'java.io.IOException'], hashCode: ['@Override\npublic int hashCode() {\n\treturn super.hashCode();\n}'], equals: ['@Override\npublic boolean equals(Object obj) {\n\treturn super.equals(obj);\n}'],
  clone: ['@Override\nprotected Object clone() throws CloneNotSupportedException {\n\treturn super.clone();\n}'], finalize: ['@Override\nprotected void finalize() throws Throwable {\n\tsuper.finalize();\n}'], toString: ['@Override\npublic String toString() {\n\treturn super.toString();\n}'], compareTo: ['@Override\npublic int compareTo(Box arg0) {\n\t// TODO Auto-generated method stub\n\treturn 0;\n}'] };
const constructors = [{ bindingKey: 'a', name: 'Base<String>', parameters: ['String', 'int'] }, { bindingKey: 'b', name: 'Base<String>', parameters: [] }];
const begun = { a: ['public Box(String start, int size) throws IOException {\n\tsuper(start, size);\n}', 'java.io.IOException'], b: ['public Box() {\n}'] };
const passed = { add: ['public boolean add(String arg0) {\n\treturn names.add(arg0);\n}'], find: ['public Stream<String> find(String names) {\n\treturn this.names.find(names);\n}', 'java.util.stream.Stream'] };
/** One edit for the whole file, with the members at the end of the first class and their imports. */
const answer = made => (params, { uri, text }) => {
  const list = made(params), imports = [...new Set(list.flatMap(([, ...names]) => names))].map(name => `import ${name};\n`).join(''), at = text.indexOf('\n', text.indexOf('import')) + 1, end = text.lastIndexOf('}'), lines = text.split('\n');
  return { changes: { [uri]: [{ range: { start: { line: 0, character: 0 }, end: { line: lines.length - 1, character: lines.at(-1).length } }, newText: `${text.slice(0, at)}${imports}${text.slice(at, end)}\n${list.map(([code]) => `${code}\n`).join('\n')}${text.slice(end)}` }] } };
};
const engine = {
  'java/listOverridableMethods': () => ({ type: 'Box', methods: inherited }), 'java/addOverridableMethods': answer(({ overridableMethods }) => overridableMethods.map(item => stubs[item.name])),
  'java/checkConstructorsStatus': () => ({ constructors, fields: [] }), 'java/generateConstructors': answer(params => params.constructors.map(item => begun[item.bindingKey])),
  'java/checkDelegateMethodsStatus': () => ({ delegateFields: [{ field: { name: 'names' }, delegateMethods: [{ bindingKey: 'Ljava/util/List<Ljava/lang/String;>;.add(TE;)Z', name: 'add', parameters: ['String'] }, { bindingKey: 'Ljava/util/Collection<Ljava/lang/String;>;.find()', name: 'find', parameters: ['String'] }] }] }),
  'java/generateDelegateMethods': answer(({ delegateEntries }) => delegateEntries.map(item => passed[item.delegateMethod.name]))
};
const at = (t, caret, from = 0, file = 'shop/Box.java') => classProject(t, { file, caret, from, own: files, engine });
const tree = request => request.items.find(item => item.kind === 'tree'), rows = request => tree(request).groups.flatMap(group => [group.label, ...group.rows.map(row => `${tree(request).chosen.includes(row.id) ? '* ' : ''}${row.label}`)]);
/** Chooses the members whose label begins so. */
const take = (labels, change = {}) => (values, request) => ({ ...values, [tree(request).id]: tree(request).groups.flatMap(group => group.rows).filter(row => labels.some(label => row.label.startsWith(label))).map(row => row.id), ...change });
const keep = values => values, labels = menu => menu.rows.map(row => `${row.line ? '| ' : ''}${row.label}${row.off ? ' (off)' : ''}`);
/** The text at the caret or the chosen text. */
const caretOf = (project, text) => { const { start, end } = project.editor.selection, offset = point => text.split('\n').slice(0, point.line).join('\n').length + (point.line ? 1 : 0) + point.character; return [text.slice(0, offset(start)).split('\n').at(-1), text.slice(offset(start), offset(end))]; };

test('the popup offers what fits the place of the caret', async t => {
  const box = at(t, 'private int count', 2); await box.run('generate');
  assert.deepEqual(labels(box.seen.menus[0]), ['Constructor', 'Getter', 'Setter', 'Getter and Setter', 'equals() and hashCode()', 'toString()', '| Override Methods…', 'Implement Methods…', 'Delegate Methods…', 'Test…', '| Copyright (off)']);
  assert.deepEqual([box.seen.menus[0].title, box.seen.menus[0].plain, box.seen.menus[0].rows[6].key], ['Generate', true, 'Ctrl+O']);
  for (const [file, caret, expected] of [['shop/Kind.java', 'TWO', ['Constructor', 'toString()', '| Override Methods…', 'Test…', '| Copyright (off)']], ['shop/Point.java', ') {', ['Constructor', 'Getter', 'equals() and hashCode()', 'toString()', '| Override Methods…', 'Implement Methods…', 'Test…', '| Copyright (off)']],
    ['shop/Plain.java', 'Only {', ['Test…', '| Copyright (off)']], ['shop/Plain.java', 'package', ['Copyright (off)']], ['shop/Plain.java', 'Plain {', ['Constructor', 'toString()', '| Override Methods…', 'Test…', '| Copyright (off)']]]) { const other = at(t, caret, 3, file); await other.run('generate'); assert.deepEqual(labels(other.seen.menus[0]), expected, caret); }
});

test('the window of the accessors is about the field the caret stands in', async t => {
  const chosen = async (from, name) => { const box = at(t, 'private Kind kind;', from); await box.run('generate', name); return rows(box.seen.windows.at(-1)).filter(row => row.startsWith('* ')); };
  assert.deepEqual([await chosen(9, 'Getter'), await chosen(14, 'Setter'), await chosen(0, 'Getter and Setter')], [['* kind: Kind'], ['* kind: Kind'], ['* kind: Kind']]);
  // Behind the declaration no field holds the caret, and the first one is chosen as on any other line.
  assert.deepEqual(await chosen(18, 'Getter'), ['* made: int']);
});

test('whoever types on when the members are there keeps the caret', async t => {
  for (const typing of [undefined, text => text.replace('private Kind kind;', 'private Kind kind;x')]) {
    const box = at(t, 'private Kind kind;', 18), { selection } = box.editor; box.seen.typing = typing; const after = await box.run('generate', 'Getter', take(['count'])); assert.ok(after['shop/Box.java'].includes('return count;'));
    if (typing) assert.equal(box.editor.selection, selection); else assert.deepEqual(caretOf(box, after['shop/Box.java']), ['    public int getCount() {', '']);
  }
});

test('getters and setters are written at the caret, for the fields that were chosen', async t => {
  const box = at(t, 'private Kind kind;', 18), after = await box.run('generate', 'Getter and Setter', take(['count', 'names'], { getter: 'records', setter: 'builder' })), [request] = box.seen.windows, text = after['shop/Box.java'];
  assert.deepEqual([request.title, request.width, request.height, request.ok, request.help, request.feet], ['Select Fields to Generate Getters and Setters', 750, 525, 'OK', true, [{ id: 'annotations', label: 'Copy all annotations', off: true }]]);
  assert.deepEqual(request.items.map(item => item.label), ['Getter template:', 'Setter template:', 'Fields']); assert.deepEqual(rows(request), ['shop.Box', '* made: int', 'label: String', 'count: int', 'names: List<String>', 'kind: Kind']);
  assert.ok(text.includes(`    private Kind kind;

    public int count() {
        return count;
    }

    public Box setCount(int count) {
        this.count = count;
        return this;
    }

    public List<String> names() {
        return names;
    }

    public Box setNames(List<String> names) {
        this.names = names;
        return this;
    }

    public int size() {`), text);
  assert.deepEqual(caretOf(box, text), ['    public int count() {', '']);
  // The templates are remembered, each window shows its own.
  await box.run('generate', 'Getter'); assert.equal(box.seen.windows.at(-1).items[0].value, 'records'); await box.run('generate', 'Setter'); assert.deepEqual(rows(box.seen.windows.at(-1)), ['shop.Box', '* made: int', 'count: int', 'names: List<String>', 'kind: Kind']);
  const point = at(t, ') {', 3, 'shop/Point.java'), got = await point.run('generate', 'Getter', take(['y'])); assert.ok(got['shop/Point.java'].includes('{\n    @Override\n    public int y() {\n        return y;\n    }\n}'), got['shop/Point.java']);
});

test('a constructor begins with one of those above', async t => {
  const box = at(t, 'private Kind kind;', 18), after = await box.run('generate', 'Constructor', take(['Base'], { copyDoc: true }), take(['label', 'names'])), [first, second] = box.seen.windows, text = after['shop/Box.java'];
  assert.deepEqual([first.title, rows(first), first.feet], ['Choose Super Class Constructor', ['shop.Base', '* Base(start: T, size: int)', 'Base()'], [{ id: 'copyDoc', label: 'Copy JavaDoc', on: false }]]);
  assert.deepEqual([second.title, rows(second), second.none, tree(second).empty], ['Choose Fields to Initialize by Constructor', ['shop.Box', '* label: String', 'count: int', 'names: List<String>', 'kind: Kind'], true, true]);
  assert.ok(text.startsWith('package shop;\n\nimport java.io.IOException;\nimport java.util.List;\n'), text);
  assert.ok(text.includes(`
    /** With a start. */
    public Box(String start, int size, String label, List<String> names) throws IOException {
        super(start, size);
        this.label = label;
        this.names = names;
    }

    public Box(String label, List<String> names) {
        this.label = label;
        this.names = names;
    }

    public int size() {`), text);
  // Select None answers without fields.
  const none = await box.run('generate', 'Constructor', take(['Base()']), values => ({ ...values, fields: [] })); assert.ok(none['shop/Box.java'].includes('    public Box() {\n    }\n')); assert.ok(!none['shop/Box.java'].includes('IOException'));
  const point = at(t, ') {', 3, 'shop/Point.java'), compact = await point.run('generate', 'Constructor', keep); assert.ok(compact['shop/Point.java'].includes('{\n    public Point {\n    }\n}'), compact['shop/Point.java']);
  assert.deepEqual(point.seen.windows[0].items[0].options.map(item => [item.label, item.off === true]), [['Compact constructor', false], ['Canonical constructor', false], ['Custom…', true]]); assert.equal(point.seen.windows[0].ok, 'Generate');
});

test('command completion writes the constructor for all fields or for none at once', async t => {
  const written = async (kind, { caret = 'private Kind kind;', from = 18, own = files, file = 'shop/Box.java', more = engine } = {}) => {
    const project = classProject(t, { file, caret, from, own, engine: more, isKept: true }); await project.java.generateMember(kind); const text = (await project.vscode.workspace.openTextDocument(project.editor.document.uri)).getText(), { start, end } = project.editor.selection; assert.deepEqual([start.line, start.character], [end.line, end.character]);
    return { project, text, caret: [start.character, text.split('\n').slice(start.line - 1, start.line + 2)] };
  };
  const all = await written('all'); assert.ok(all.text.includes(`    private Kind kind;

    public Box(String label, int count, List<String> names, Kind kind) {
        this.label = label;
        this.count = count;
        this.names = names;
        this.kind = kind;
    }

    public int size() {`), all.text); assert.deepEqual(all.project.seen.windows, [], 'no window is asked');
  assert.deepEqual(all.caret, [0, ['    }', '', '    public int size() {']], 'the caret goes to the empty line below');
  const none = await written('none'); assert.ok(none.text.includes('    private Kind kind;\n\n    public Box() {\n    }\n\n    public int size() {'), none.text); assert.deepEqual(none.caret[1], ['    }', '', '    public int size() {']);
  // A class above without an empty constructor gets its values, and the empty one is not written twice.
  const begins = await written('none', { more: { ...engine, 'java/checkConstructorsStatus': () => ({ constructors: constructors.slice(0, 1), fields: [] }) } }); assert.ok(begins.text.includes('    public Box(String start, int size) throws IOException {\n        super(start, size);\n    }\n'), begins.text); assert.ok(begins.text.includes('import java.io.IOException;'));
  const again = await written('none', { own: { ...files, 'shop/Box.java': none.text } }); assert.equal(again.text, none.text); assert.deepEqual(again.project.seen.hints, ['The class already has a constructor with these parameters.']);
  // At the end of the class there is no empty line: the caret stays behind the brace.
  const last = await written('none', { file: 'shop/Plain.java', caret: 'Plain {', from: 7 }); assert.ok(last.text.startsWith('package shop;\n\npublic class Plain {\n    public Plain() {\n    }\n}\n'), last.text);
  const windows = await classProject(t, { file: 'shop/Box.java', caret: 'private Kind kind;', from: 18, own: files, engine }); for (const kind of ['constructor', 'getter', 'setter', 'accessors', 'equals', 'string']) await windows.java.generateMember(kind); assert.deepEqual(windows.seen.windows.map(item => item.title), ['Choose Super Class Constructor', 'Select Fields to Generate Getters', 'Select Fields to Generate Setters', 'Select Fields to Generate Getters and Setters', 'Generate equals() and hashCode()', 'Generate toString()']);
});

test('equals() and hashCode() are asked for page by page', async t => {
  const box = at(t, 'private Kind kind;', 18), only = (...names) => (values, request) => { const table = request.items.find(item => item.kind === 'members'); return { ...values, [table.id]: { on: table.rows.filter(row => names.some(name => row.label.startsWith(name))).map(row => row.id), second: [] } }; };
  const after = await box.run('generate', 'equals() and hashCode()', values => ({ ...values, template: 'default' }), values => ({ ...values, back: true }), values => ({ ...values, compare: 'instanceof' }), only('label', 'count', 'kind'), only('label', 'count'), only('label')), { windows } = box.seen, text = after['shop/Box.java'];
  assert.deepEqual(windows.map(request => [request.width, request.ok, request.back === true, request.items[0].text]), [[442, 'Next', false, undefined], [442, 'Next', true, 'Choose fields to be included in equals()'], [442, 'Next', false, undefined], [442, 'Next', true, 'Choose fields to be included in equals()'], [442, 'Next', true, 'Choose fields to be included in hashCode()'], [442, 'Create', true, 'Select all non-null fields']]);
  assert.deepEqual([windows[0].items[0].value, windows[0].items[1].value, windows[2].items[0].value], ['objects', 'class', 'default']); assert.deepEqual(windows[5].items[1].rows.map(row => [row.label, row.on]), [['label: String', false], ['kind: Kind', false]]);
  assert.ok(text.includes(`    @Override
    public final boolean equals(Object o) {
        if (!(o instanceof Box box)) return false;

        return count == box.count && label.equals(box.label) && kind == box.kind;
    }

    @Override
    public int hashCode() {
        int result = super.hashCode();
        result = 31 * result + label.hashCode();
        result = 31 * result + count;
        return result;
    }
`), text);
  // An old one goes away after a question, also when the caret stands in it.
  const inner = at(t, 'other == this', 2), made = (await inner.run('generate', 'equals() and hashCode()', keep, keep, keep))['shop/Box.java']; assert.deepEqual(inner.seen.windows.map(request => request.ok), ['Next', 'Next', 'Create']);
  assert.equal(inner.seen.asked.length, 1); assert.equal(made.split('boolean equals').length, 2); assert.ok(made.includes('            return isOpen == inner.isOpen;\n'), made); assert.ok(made.includes('        boolean isOpen;\n\n        @Override\n'), made); assert.deepEqual(caretOf(inner, made), ['        public boolean equals(Object o) {', '']);
  inner.seen.refuses = true; assert.equal(await inner.run('generate', 'equals() and hashCode()'), undefined); assert.equal(inner.seen.windows.length, 3);
});

test('toString() shows the fields above and asks before it replaces one', async t => {
  const box = at(t, 'private Kind kind;', 18), text = (await box.run('generate', 'toString()', take(['label', 'first'])))['shop/Box.java'], [request] = box.seen.windows;
  assert.deepEqual(rows(request), ['shop.Box', '* label: String', '* count: int', '* names: List<String>', '* kind: Kind', 'shop.Base', 'first: T']); assert.deepEqual([request.title, request.none, request.items[0].more, request.items[0].options.length, request.items[0].options.filter(item => !item.off).length], ['Generate toString()', true, 'Settings…', 11, 5]);
  assert.ok(text.includes('        return "Box{" +\n                "label=\'" + label + \'\\\'\' +\n                ", first=" + first +\n                \'}\';\n'), text); assert.deepEqual(caretOf(box, text), ['    public String ', '']);
  const inner = at(t, 'isOpen;', 2), made = (await inner.run('generate', 'toString()', values => ({ ...values, template: 'joiner', withOverride: false })))['shop/Box.java'];
  assert.deepEqual(inner.seen.asked, ['This class already has toString(). Replace it?']); assert.ok(made.includes('        public String toString() {\n            return new StringJoiner(", ", Inner.class.getSimpleName() + "[", "]")\n                    .add("isOpen=" + isOpen)\n                    .toString();\n        }\n'), made); assert.ok(made.includes('import java.util.StringJoiner;') && !made.includes('"inner"'));
  inner.seen.refuses = true; assert.equal(await inner.run('generate', 'toString()', keep), undefined);
});

test('methods from above are shown under their classes and written as chosen', async t => {
  const box = at(t, 'private Kind kind;', 18), after = await box.run('override', take(['Base(', 'equals', 'finalize'], { withOverride: false, newDoc: true })), [request] = box.seen.windows, text = after['shop/Box.java'];
  assert.deepEqual([request.title, request.help, tree(request).classes, tree(request).missing, request.feet.map(item => [item.label, item.on])], ['Select Methods to Override/Implement', false, true, true, [['Copy JavaDoc', false], ['Generate missing JavaDoc', false], ['Insert @Override', true]]]);
  assert.deepEqual(rows(request), ['shop.Base', '* Base(start: T, size: int)', 'Base()', 'kept(key: T): Map<String, List<T>>', 'hashCode(): int', 'java.lang.Object', 'equals(obj: Object): boolean', 'clone(): Object', 'toString(): String', 'finalize(): void', 'java.lang.Comparable', 'compareTo(box: Box): int']);
  assert.deepEqual(tree(request).groups.flatMap(group => group.rows).filter(row => row.isMissing || row.isOld).map(row => [row.label, row.isOld === true]), [['kept(key: T): Map<String, List<T>>', false], ['finalize(): void', true], ['compareTo(box: Box): int', false]]);
  assert.ok(text.includes(`    /**
     * @param start
     * @param size
     * @throws IOException
     */
    protected Box(String start, int size) throws IOException {
        super(start, size);
    }
`), text); assert.ok(text.includes('     */\n    public boolean equals(Object obj) {\n        return super.equals(obj);\n    }\n'), text); assert.ok(!text.includes('@Override')); assert.ok(!text.includes('import java.util.Map;'));
  const done = await box.run('implement', (values, shown) => { assert.deepEqual(rows(shown), ['shop.Base', '* kept(key: T): Map<String, List<T>>', 'java.lang.Comparable', '* compareTo(box: Box): int']); assert.equal(tree(shown).missing, undefined); return { ...values, withOverride: true, copyDoc: true, newDoc: true }; }), made = done['shop/Box.java'];
  assert.ok(made.includes(`    /**
     * Finds them.
     *
     * @param key the name
     */
    @Override
    protected Map<String, List<String>> kept(String key) throws IOException {
        return Map.of();
    }

    /**
     * @param box
     * @return
     */
    @Override
    public int compareTo(Box box) {
        return 0;
    }
`), made); assert.ok(made.includes('import java.io.IOException;\nimport java.util.List;\nimport java.util.Map;\n')); assert.deepEqual(caretOf(box, made), ['        ', 'return Map.of();']);
});

test('calls are passed on to a field', async t => {
  const box = at(t, 'private Kind kind;', 18), after = await box.run('delegate', keep, keep), [first, second] = box.seen.windows, text = after['shop/Box.java'];
  assert.deepEqual([first.title, rows(first), tree(first).many], ['Select Target to Generate Delegates for', ['shop.Box', '* names: List<String>'], undefined]); assert.deepEqual([second.title, rows(second)], ['Select Methods to Generate Delegates for', ['java.util.List', '* add(s: String): boolean', 'java.util.Collection', '* find(names: String): Stream<String>']]);
  assert.ok(text.includes('    public boolean add(String s) {\n        return names.add(s);\n    }\n'), text); assert.ok(text.includes('    public Stream<String> find(String names) {\n        return this.names.find(names);\n    }\n'), text); assert.ok(text.includes('import java.util.stream.Stream;'));
});

test('in a class without a name the methods are those of what it is made of', async t => {
  const file = 'shop/Use.java', text = `package shop;

interface Task extends Step {
    /** Starts it. */
    List<String> start(int count);

    default void rest() {
    }
}

public class Use {
    private final Task task = new Task() {
        int done;

    };

    void again() {
        sort(new Comparator<String>() {
        });
    }

    enum Size {
        SMALL {
        },
        LARGE;

        int width() {
            return 1;
        }
    }
}
`, { kept, compareTo, ...rest } = stubs, own = { ...rest, start: ['@Override\npublic List<String> start(int count) {\n\t// TODO Auto-generated method stub\n\treturn null;\n}', 'java.util.List'], rest: ['@Override\npublic void rest() {\n\tTask.super.rest();\n}'], name: ['@Override\npublic String name() {\n\t// TODO Auto-generated method stub\n\treturn null;\n}'], compare: ['@Override\npublic int compare(String o1, String o2) {\n\t// TODO Auto-generated method stub\n\treturn 0;\n}'], width: ['@Override\nint width() {\n\treturn super.width();\n}'] };
  const ofInterface = (name, parameters, declaringClass, unimplemented) => method(name, parameters, declaringClass, { declaringClassType: 'interface', unimplemented }), offsetOf = (text, point) => text.split('\n').slice(0, point.line).reduce((sum, line) => sum + line.length + 1, point.character);
  const ofTask = [method('equals', ['Object'], 'java.lang.Object'), ofInterface('name', [], 'shop.Step', true), ofInterface('rest', [], 'shop.Task', false), ofInterface('start', ['int'], 'shop.Task', true)];
  // The engine writes them behind the brace of the class around the caret, in one change from the top of the file. It can't begin a constructor there.
  const engineOf = (methods, isImplementing = true) => ({ 'java/listOverridableMethods': () => ({ type: 'Use$1', methods: isImplementing ? methods : [] }), 'java/checkConstructorsStatus': () => ({ constructors: [{ bindingKey: 'a', name: '', parameters: [] }], fields: [] }), 'java/generateConstructors': () => { throw Error('Invalid identifier : ><'); },
    'java/addOverridableMethods': ({ context, overridableMethods }, { uri, text }) => { const brace = text.lastIndexOf('{\n', offsetOf(text, context.range.start)) + 1, list = overridableMethods.map(item => own[item.name]), imports = [...new Set(list.flatMap(([, ...names]) => names))].map(name => `import ${name};\n\n`).join(''), head = text.indexOf('interface Task'); return { changes: { [uri]: [{ range: { start: { line: 0, character: 0 }, end: { line: text.slice(0, brace).split('\n').length - 1, character: brace - text.lastIndexOf('\n', brace - 1) - 1 } }, newText: text.slice(0, head) + imports + text.slice(head, brace) + list.map(([code]) => `\n\t${code.replaceAll('\n', '\n\t')}\n`).join('') }] } }; } });
  const open = (caret, from, methods, isImplementing) => classProject(t, { file, caret, from, own: { ...files, [file]: text, 'shop/Step.java': 'package shop;\n\ninterface Step {\n    /** What it is called. */\n    String name();\n}\n' }, engine: engineOf(methods, isImplementing) });
  const task = open('int done;', 9, ofTask), after = (await task.run('implement', keep))[file], [request] = task.seen.windows; assert.deepEqual(task.seen.hints, []);
  assert.deepEqual([request.title, rows(request)], ['Select Methods to Implement', ['shop.Task', '* start(count: int): List<String>', 'rest(): void', 'shop.Step', '* name(): String']], 'the type behind new comes before those above it');
  assert.equal(after, text.replace('interface Task', 'import java.util.List;\n\ninterface Task').replace('        int done;\n\n    };', `        int done;

        @Override
        public List<String> start(int count) {
            return List.of();
        }

        @Override
        public String name() {
            return "";
        }
    };`)); assert.deepEqual(caretOf(task, after), ['            ', 'return List.of();']);
  // Ctrl+O in it doesn't ask for constructors, and a comment comes along from the type that the class is made of.
  const over = open('int done;', 9, ofTask), changed = (await over.run('override', take(['start'], { copyDoc: true })))[file]; assert.deepEqual([over.seen.hints, over.seen.said, rows(over.seen.windows[0])], [[], [], ['shop.Task', '* start(count: int): List<String>', 'rest(): void', 'shop.Step', 'name(): String', 'java.lang.Object', 'equals(obj: Object): boolean']]); assert.ok(over.seen.requests.every(name => !/constructor/iu.test(typeof name === 'string' ? name : name.method ?? '')));
  assert.ok(changed.includes('        int done;\n\n        /**\n         * Starts it.\n         */\n        @Override\n') || changed.includes('        int done;\n\n        /** Starts it. */\n        @Override\n'), changed);
  // An argument of a call, the class of a constant, and a type of a library.
  const sort = open('Comparator<String>() {', 22, [ofInterface('compare', ['T', 'T'], 'java.util.Comparator<java.lang.String>', true)]), sorted = (await sort.run('implement', keep))[file]; assert.ok(sorted.includes('        sort(new Comparator<String>() {\n            @Override\n            public int compare(String o1, String o2) {\n                return 0;\n            }\n        });\n'), sorted);
  const small = open('SMALL {', 7, [method('width', [], 'shop.Use.Size')]), wide = (await small.run('override', keep))[file]; assert.deepEqual(rows(small.seen.windows[0]), ['shop.Use.Size', '* width(): int']); assert.ok(wide.includes('        SMALL {\n            @Override\n            int width() {\n                return super.width();\n            }\n        },\n'), wide);
  // The popup asks for the same class, though the one around it has nothing above it.
  const popup = open('int done;', 9, ofTask); await popup.run('generate'); assert.ok(labels(popup.seen.menus[0]).includes('Implement Methods…')); const chosen = (await popup.run('generate', 'Implement Methods…', keep))[file]; assert.equal(chosen, after);
  const none = open('int done;', 9, ofTask, false); await none.run('implement'); await none.run('override'); assert.deepEqual(none.seen.hints, ['There is no method to implement here.', 'There is no method to override here.']);
});

test('what can\'t be done is said at the caret', async t => {
  const only = at(t, 'Only {', 3, 'shop/Plain.java'); await only.run('delegate'); assert.deepEqual(only.seen.hints, ['An interface can\'t pass calls on.']);
  const empty = classProject(t, { file: 'shop/Plain.java', caret: 'Plain {', from: 7, own: files, engine: { ...engine, 'java/listOverridableMethods': () => ({ methods: [] }), 'java/checkDelegateMethodsStatus': () => ({ delegateFields: [] }) } });
  await empty.run('implement'); await empty.run('delegate'); assert.deepEqual(empty.seen.hints, ['There is no method to implement here.', 'There is no field here whose methods could be called.']);
});
