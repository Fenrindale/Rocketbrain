'use strict';

// What the refactorings of the desktop app do to the text of a Java file (src/java/introduce.js). The answers of the engine were
// recorded with JDT LS 1.63 for these sources.

const assert = require('node:assert/strict');
const test = require('node:test');
const introduce = require('../src/java/introduce');
const { changed, constantNames, declarationAt, delegateEdit, expressionsAt, fieldEdits, givenName, isName, keepCalls, methodAround, methodEdits, methodNames, moved, movedPlaces, namePlaces, needsOf, replacedPlaces, signatureText, smallChange, staticNeeds, together, valueNames, withoutMember } = introduce;
const { javaFile } = require('../src/java/java-syntax');

const source = `package shop;

public class Till {
    private int count = 3;
    static int rate = 2;
    private final List<String> words = new ArrayList<>();

    int add(int first, int second) throws IOException {
        int sum = twice(first) * rate + count;
        words.add("one two " + second);
        return sum + second;
    }

    static int twice(int value) {
        return value * 2;
    }
}
`;
const at = (text, needle, from = 0) => { const found = text.indexOf(needle); assert.ok(found >= 0, needle); return found + from; };
const shown = (text, edits) => edits.map(edit => [text.slice(edit.start, edit.end), edit.text]);

test('a change of the engine becomes a change of single words that gives the same text', () => {
  const after = source.replace('        int sum = twice(first) * rate + count;', '        int i = twice(first) * rate;\n        int sum = i + count;');
  const { edits, fresh } = smallChange(source, after);
  assert.equal(changed(source, edits), after);
  assert.ok(edits.every(edit => edit.end - edit.start < 30 && edit.start >= source.indexOf('        int sum')), JSON.stringify(shown(source, edits)));
  assert.deepEqual(fresh.map(word => after.slice(word.start, word.end)), fresh.map(word => word.value));
  assert.deepEqual(smallChange(source, source).edits, []);
  const windows = source.replace(/\n/gu, '\r\n'), other = after.replace(/\n/gu, '\r\n');
  assert.equal(changed(windows, smallChange(windows, other).edits), other);
});

test('the places of a new name are found, also when the name stood there before', () => {
  const text = 'class A {\n    String greet(String name) {\n        return "hello " + name.trim();\n    }\n}\n';
  const after = text.replace('        return "hello " + name.trim();', '        String trim = name.trim();\n        return "hello " + trim;');
  const places = namePlaces(text, after, smallChange(text, after), 'trim');
  assert.deepEqual(places.map(([start, end]) => after.slice(start - 4, end + 1)), ['ing trim ', '" + trim;']);
  const call = text.replace('"hello " + name.trim()', 'getString(name)').replace('    }\n}', '    }\n\n    private String getString(String name) {\n        return "hello " + name.trim();\n    }\n}');
  assert.equal(namePlaces(text, call, smallChange(text, call), 'getString', undefined, true).length, 2);
});

test('every place that gave way to the name is found, also the one beside the declaration', () => {
  const text = 'class A {\n    int a = 3;\n    int b = 3 + 4;\n    int c = 30;\n}\n', after = 'class A {\n    private static final int INT = 3;\n    int a = INT;\n    int b = INT + 4;\n    int c = 30;\n}\n';
  const places = namePlaces(text, after, smallChange(text, after), 'INT'), old = replacedPlaces(text, after, '3', places.slice(1), declarationAt(after, places[0][0]));
  assert.deepEqual(old, [[at(text, '3;'), at(text, '3;') + 1], [at(text, '3 + 4'), at(text, '3 + 4') + 1]]);
  assert.equal(replacedPlaces(text, after, '4', places.slice(1), declarationAt(after, places[0][0])), undefined);
});

test('a member that goes away is told apart from the changes around it', () => {
  const text = 'class A {\n    void before() {\n        show(twice(1));\n    }\n\n    /** Twice. */\n    int twice(int a) {\n        int b = a * 2;\n        return b;\n    }\n\n    void after() {\n        show(twice(2));\n    }\n}\n';
  const after = 'class A {\n    void before() {\n        int b = 1 * 2;\n        show(b);\n    }\n\n    void after() {\n        int b = 2 * 2;\n        show(b);\n    }\n}\n', member = methodAround(javaFile(text).parts, at(text, 'return b'));
  const { removal, others } = withoutMember({ before: text, after }, member);
  assert.equal(changed(text, [...others, removal]), after);
  assert.ok(removal.start <= member.start && removal.end >= member.end && text.slice(removal.start, removal.end).trim().startsWith('/** Twice. */'), JSON.stringify(removal));
  assert.equal(changed(text, others), after.replace('\n    void after', text.slice(at(text, '\n    /** Twice'), at(text, '    void after')) + '    void after'));
  assert.equal(withoutMember({ before: text, after: 'class A {\n}\n' }, member), undefined, 'more than the member is gone');
});

test('a call that is left out keeps its name and its values', () => {
  const names = (value, word) => [...value.matchAll(new RegExp(`\\b${word}\\b`, 'gu'))].map(({ index }) => [index, index + word.length]), one = body => `class A {\n    int twice(int a) { return a; }\n    int use() {\n        ${body}\n    }\n}\n`;
  const without = (body, next, ...out) => { const before = one(body), usages = names(before, 'twice').slice(1); return keepCalls(before, one(next).replace('twice(int a)', 'both(int a, int b)'), usages, out.map(index => usages[index]), 'both'); }, want = body => one(body).replace('twice(int a)', 'both(int a, int b)');
  assert.equal(without('twice(1); twice(1); twice(1);', 'both(1, 2); both(1, 2); both(1, 2);', 1), want('both(1, 2); twice(1); both(1, 2);'));
  assert.equal(without('return twice(twice(3));', 'return both(both(3, 1), 1);', 1), want('return both(twice(3), 1);'));
  assert.equal(without('return twice(twice(3));', 'return both(both(3, 1), 1);', 0), want('return twice(both(3, 1));'));
  assert.equal(without('a.twice(1).twice(2); show(next());', 'a.both(1, 0).both(2, 0); show(next());', 0), want('a.twice(1).both(2, 0); show(next());'));
  // A new value with a call of its own is below the calls that get it.
  assert.equal(without('twice(1); twice(x());', 'both(1, make()); both(x(), make());', 0), want('twice(1); both(x(), make());'));
  assert.equal(without('twice(twice(1));', 'both(both(1, make()), make());', 0), want('twice(both(1, make()));'));
  assert.equal(without('twice(1); other();', 'both(1, 2); more(); other();', 0), undefined);
});

test('several changes of one text are put together when they have nothing to do with each other', () => {
  const value = 'class A {\n    void a() {\n        greet("a");\n        greet("b");\n    }\n    void b() {\n        greet("c");\n    }\n}\n', made = (word, name) => value.replace(`greet("${word}");`, `String ${name} = "${word}".trim();\n        words.add(${name});`);
  assert.equal(together(value, [made('b', 'next'), made('a', 'first')]), made('a', 'first').replace('greet("b");', 'String next = "b".trim();\n        words.add(next);'));
  assert.equal(together(value, [made('a', 'first'), made('b', 'first')]), undefined, 'the same name twice in a method');
  assert.notEqual(together(value, [made('a', 'first'), made('c', 'first')]), undefined);
  assert.equal(together(value, [made('a', 'first'), value.replace('greet("a")', 'show("a")')]), undefined, 'the same code');
});

test('places move with edits before them', () => {
  assert.equal(moved(10, [{ start: 2, end: 4, text: 'abcd' }, { start: 12, end: 13, text: '' }]), 12);
  assert.equal(moved(10, [{ start: 10, end: 10, text: 'ab' }]), 12);
  assert.deepEqual(movedPlaces([[4, 5], [10, 11]], 'sum', [{ start: 0, end: 0, text: '12' }]), [[6, 9], [14, 17]]);
});

test('the expressions around the caret, the closest first and without the statement itself', () => {
  const list = expressionsAt(source, at(source, 'twice(first) * rate', 2));
  assert.deepEqual(list.map(item => item.label), ['twice(...)', 'twice(...) * rate', 'twice(...) * rate + count'].map((label, index) => index ? source.slice(list[index].start, list[index].end) : label));
  assert.deepEqual(expressionsAt(source, at(source, 'class Till')), []);
  assert.ok(expressionsAt(source, at(source, 'second;', 6)).some(item => item.label === 'second'), 'right behind a name');
});

test('names come from the call, the words of a text and the type', () => {
  assert.deepEqual(valueNames('name.trim()', 'String'), ['trim', 's', 'string']);
  assert.deepEqual(valueNames('order.getTotalPrice()', 'int'), ['totalPrice', 'price', 'orderTotalPrice', 'i']);
  assert.deepEqual(valueNames('"hello world"', 'String').slice(0, 2), ['s', 'string']);
  assert.deepEqual(valueNames('names()', 'List<OrderLine>').slice(0, 2), ['names', 'orderLines']);
  assert.deepEqual(constantNames('"hello world"', 'String')[0], 'HELLO_WORLD');
  assert.deepEqual(methodNames('a + b', 'int', 'other'), ['getOther', 'getInt']);
  assert.deepEqual(methodNames('a > b', 'boolean', ''), ['isBoolean']);
  assert.deepEqual(methodNames('run();', 'void'), ['extracted']);
  assert.equal(givenName(source, at(source, 'twice(first) *')), 'sum');
  assert.ok(isName('größe') && !isName('class') && !isName('1a') && !isName(''));
});

test('a declaration is found by its name, with its type', () => {
  const type = (needle, from) => { const found = declarationAt(source, at(source, needle, from)); return found && [found.kind, found.type, source.slice(...found.name)]; };
  assert.deepEqual(type('words =', 1), ['field', 'List<String>', 'words']);
  assert.deepEqual(type('add(int', 1), ['method', 'int', 'add']);
  assert.deepEqual(type('second) throws', 1), ['parameter', 'int', 'second']);
  assert.deepEqual(type('sum =', 1), ['local', 'int', 'sum']);
});

test('what a value needs from around it', () => {
  const needs = text => { const start = at(source, text); return needsOf(source, start, start + text.length); };
  assert.deepEqual(needs('twice(first) * rate'), { variables: [], parameters: ['first'], own: [], members: [] });
  assert.deepEqual(needs('sum + second'), { variables: ['sum'], parameters: ['second'], own: [], members: [] });
  assert.deepEqual(needs('count;').own, ['count']);
});

test('a method can be static when its fields are handed to it', () => {
  const made = `class A {
    int count; static int rate; List<String> words;
    void a() { b(1); }
    int b(int x) { return x + count * rate; }
    void c() { count++; }
    void d() { a(); }
    void e() { words.add("x"); this.count = 2; }
    int f() { return Math.max(inherited, 2); }
}
`;
  assert.deepEqual(staticNeeds(made, at(made, 'b(int')), [{ name: 'count', type: 'int' }]);
  assert.equal(staticNeeds(made, at(made, 'c()')), undefined, 'it writes a field');
  assert.equal(staticNeeds(made, at(made, 'd()')), undefined, 'it calls a method of the object');
  assert.equal(staticNeeds(made, at(made, 'e()')), undefined);
  assert.equal(staticNeeds(made, at(made, 'f()')), undefined, 'a name from somewhere else');
  const edits = methodEdits(made, at(made, 'b(int'), { visibility: 'private', isStatic: true, parameters: [{ from: 0, on: true, name: 'x', type: 'int' }, { from: -1, on: true, name: 'number', type: 'int', value: 'count' }] });
  const after = changed(made, edits);
  assert.ok(after.includes('void a() { b(1, count); }') && after.includes('private static int b(int x, int number) { return x + number * rate; }'), after);
});

test('the head of an extracted method: order, names, and a value that is not handed over', () => {
  const text = 'class A {\n    int a(int x, int y) {\n        return b(x, y + 1);\n    }\n\n    private int b(int x, int z) {\n        return x * z;\n    }\n}\n';
  const after = changed(text, methodEdits(text, at(text, 'b(int x'), { visibility: '', parameters: [{ from: 1, on: true, name: 'times', type: 'int' }, { from: 0, on: false, name: 'x', type: 'int' }] }));
  assert.ok(after.includes('return b(y + 1);') && after.includes('\n    int b(int times) {\n        int x;\n        return x * times;'), after);
  assert.throws(() => methodEdits(text, at(text, 'b(int x'), { parameters: [{ from: 0, on: true, name: 'x', type: 'int' }] }), /needed once/);
});

test('a field gets other words before it', () => {
  const name = at(source, 'count = 3');
  assert.deepEqual(shown(source, fieldEdits(source, name, { visibility: 'public', isFinal: true })), [['private ', 'public final ']]);
  assert.deepEqual(shown(source, fieldEdits(source, name, { visibility: '' })), [['private ', '']]);
  assert.deepEqual(shown(source, fieldEdits(source, name, { visibility: 'private' })), []);
  assert.deepEqual(shown(source, fieldEdits(source, at(source, 'words = new'), { visibility: 'private', isFinal: false })), [['private final ', 'private ']]);
});

test('the old head of a method stays above it and hands one more value on', () => {
  const method = methodAround(javaFile(source).parts, at(source, 'int sum')), after = changed(source, [delegateEdit(source, method, '"x"')]);
  assert.ok(after.includes('    int add(int first, int second) throws IOException {\n        return add(first, second, "x");\n    }\n\n    int add(int first, int second) throws IOException {\n        int sum'), after);
  const described = 'class A {\n    /** Runs. */\n    A(int a) {\n        go(a);\n    }\n}\n', own = methodAround(javaFile(described).parts, at(described, 'go('));
  assert.equal(changed(described, [delegateEdit(described, own, '0')]), 'class A {\n    A(int a) {\n        this(a, 0);\n    }\n\n    /** Runs. */\n    A(int a) {\n        go(a);\n    }\n}\n');
});

test('the preview of a signature has one parameter in a line', () => {
  assert.equal(signatureText({ visibility: 'public', type: 'int', name: 'twice', parameters: [{ type: 'int', name: 'value' }, { type: 'String', name: 'name' }], throwing: ['IOException'] }),
    'public int twice(int value,\n                 String name)\n    throws IOException');
  assert.equal(signatureText({ isStatic: true, generics: '<T>', type: 'T', name: 'same', parameters: [] }), 'static <T> T same()');
});
