'use strict';

// Rearrange Code (src/java/rearrange.js): the order was compared with IntelliJ IDEA on these classes of our own (docs/desktop-03220-more-refactorings.md).

const test = require('node:test');
const assert = require('node:assert/strict');
const { rearrangeEdits, rearranged } = require('../src/java/rearrange');
const { registerRearrange } = require('../src/java/rearrange-vscode');

const lines = (...list) => list.join('\n') + '\n';
/** The first words of the members, in their order. */
const order = text => [...rearranged(text).matchAll(/^ {4}(?! )(?!\})(?!@)(?!\/\/)(.+?)(?: \{.*|;.*)?$/gmu)].map(match => match[1]);

test('fields, blocks, constructors, methods and types stand in the order of the rules', () => {
  assert.deepEqual(order(lines('class A {', '    void last() {', '    }', '    class Inner {', '    }', '    private int two = 2;', '    public int one = 1;', '    {', '        two = 3;', '    }', '    static int made = 4;', '    static {', '        made = 5;', '    }',
    '    private static final int LIMIT = 10;', '    interface Face {', '    }', '    A() {', '    }', '    enum Kind {', '    }', '    static void run() {', '    }', '    protected String name, other;', '    static class Nested {', '    }', '    final int all = 0;', '    @interface Mark {', '    }', '}')),
  ['private static final int LIMIT = 10', 'static int made = 4', 'static', 'final int all = 0', 'public int one = 1', 'protected String name, other', 'private int two = 2', '{', 'A()', 'static void run()', 'void last()', 'enum Kind', 'interface Face', '@interface Mark', 'static class Nested', 'class Inner'].filter(item => item !== '@interface Mark'));
});

test('a field stays behind what it reads, and behind a block that fills it', () => {
  assert.deepEqual(order(lines('class A {', '    private static final int LIMIT = 10;', '    public static final int MORE = LIMIT * 2;', '    private int two = 2;', '    public int one = two + 1;', '    int free;', '}')),
    ['private static final int LIMIT = 10', 'public static final int MORE = LIMIT * 2', 'int free', 'private int two = 2', 'public int one = two + 1']);
  assert.deepEqual(order(lines('class A {', '    static int h = 3;', '    static {', '        h = 4;', '    }', '    static final int LAST = h;', '    void a() {', '    }', '    int b;', '}')), ['static int h = 3', 'static', 'static final int LAST = h', 'int b', 'void a()']);
});

test('a setter stands behind its getter, and the rest keeps its order', () => {
  assert.deepEqual(order(lines('class A {', '    int getTwo() {', '        return 2;', '    }', '    void first() {', '    }', '    void setTwo(int two) {', '    }', '    boolean isOpen() {', '        return true;', '    }', '    void between() {', '    }', '    void setOpen(boolean open) {', '    }', '}')),
    ['int getTwo()', 'void setTwo(int two)', 'void first()', 'boolean isOpen()', 'void setOpen(boolean open)', 'void between()']);
});

test('comments go with their member and nothing gets lost', () => {
  const text = lines('class A {', '    void one() {', '    }', '    // about two', '    private int two = 2; // behind two', '', '    /* alone */', '', '    /** The value. */', '    public int value;;', '    // the last word', '}');
  assert.equal(rearranged(text), lines('class A {', '    /* alone */', '', '    /** The value. */', '    public int value;', '    // about two', '    private int two = 2; // behind two', '', '    void one() {', '    };', '    // the last word', '}').replace('    };\n', '    }\n').replace('public int value;\n', 'public int value;\n').replace('    }\n    // the last', '    };\n    // the last'));
  const words = value => value.split(/\s+/u).sort().join(' '); assert.equal(words(rearranged(text).replace(/;;?/gu, '')), words(text.replace(/;;?/gu, '')));
});

test('what stays in its place keeps its empty lines, and a class in order is not touched', () => {
  const sorted = lines('class A {', '    private int b = 1;', '', '', '    private int c = 3;', '', '    A() {', '    }', '    void one() {', '    }', '}'); assert.deepEqual(rearrangeEdits(sorted), []);
  assert.equal(rearranged(lines('class A {', '    private int b = 1;', '', '', '    private int c = 3;', '', '    void one() {', '    }', '    void two() {', '    }', '    static void far() {', '    }', '}')),
    lines('class A {', '    private int b = 1;', '', '', '    private int c = 3;', '', '    static void far() {', '    }', '', '    void one() {', '    }', '', '    void two() {', '    }', '}'));
});

test('inner classes are put in order too, enum constants and Windows line ends stay', () => {
  const text = lines('enum Kind {', '    B, A;', '', '    int size() {', '        return 1;', '    }', '', '    int size;', '', '    static class In {', '        void b() {', '        }', '', '        int a;', '    }', '}');
  const after = lines('enum Kind {', '    B, A;', '', '    int size;', '', '    int size() {', '        return 1;', '    }', '', '    static class In {', '        int a;', '', '        void b() {', '        }', '    }', '}');
  assert.equal(rearranged(text), after); assert.equal(rearranged(text.replaceAll('\n', '\r\n')), after.replaceAll('\n', '\r\n'));
});

test('a selection puts only its own members in order', () => {
  const text = lines('class A {', '    void one() {', '    }', '', '    int a;', '', '    void two() {', '    }', '', '    int b;', '}'), at = text.indexOf('    void two');
  assert.equal(rearranged(text, [at, text.length - 3]), lines('class A {', '    void one() {', '    }', '', '    int a;', '', '    int b;', '', '    void two() {', '    }', '}'));
});

test('the command changes the open file, and the save action answers only to its own name', async () => {
  const text = lines('class A {', '    void one() {', '    }', '', '    int a;', '}'), applied = [], commands = new Map(); let provider;
  class Range { constructor(start, end) { Object.assign(this, { start, end }); } } class TextEdit { constructor(range, newText) { Object.assign(this, { range, newText }); } }
  class WorkspaceEdit { set(uri, edits) { Object.assign(this, { uri, edits }); } } class CodeAction { constructor(title, kind) { Object.assign(this, { title, kind }); } }
  const document = { languageId: 'java', uri: { scheme: 'file' }, getText: () => text, positionAt: offset => offset, offsetAt: position => position };
  const vscode = { Range, TextEdit, WorkspaceEdit, CodeAction, CodeActionKind: { Empty: { append: value => ({ value }) } }, window: { activeTextEditor: { document, selection: { isEmpty: true } } }, workspace: { async applyEdit(edit) { applied.push(edit); return true; } },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return {}; } }, languages: { registerCodeActionsProvider: (_selector, value) => { provider = value; return {}; } } };
  registerRearrange(vscode); assert.equal(await commands.get('rocketbrain.java.rearrangeCode')(), true);
  const [{ edits }] = applied, after = [...edits].reverse().reduce((now, item) => now.slice(0, item.range.start) + item.newText + now.slice(item.range.end), text); assert.equal(after, rearranged(text)); assert.notEqual(after, text);
  assert.deepEqual(provider.provideCodeActions(document, undefined, {}), []); assert.deepEqual(provider.provideCodeActions(document, undefined, { only: { value: 'source' } }), []);
  assert.equal(provider.provideCodeActions(document, undefined, { only: { value: 'source.rearrangeCode' } })[0].title, 'Rearrange Code');
  vscode.window.activeTextEditor.document = { ...document, languageId: 'sql' }; assert.equal(await commands.get('rocketbrain.java.rearrangeCode')(), false);
});
