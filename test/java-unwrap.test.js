'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { unwrapChoices } = require('../src/java/unwrap');
const { javaParts } = require('../src/java/java-syntax');

const body = lines => `class Box {\n    void run(int size, java.util.List<String> names) {\n${lines.map(line => line && `        ${line}`).join('\n')}\n    }\n}\n`;
/** The choices at the | of a method's body, each with what the body is afterwards. */
function at(...lines) {
  const marked = body(lines), offset = marked.indexOf('|'), text = marked.replace('|', '');
  return unwrapChoices(text, offset).map(choice => {
    const after = text.slice(0, choice.start) + choice.text + text.slice(choice.end);
    const inner = /\{\n([\s\S]*)\n    \}\n\}\n$/u.exec(after.slice(after.indexOf('{') + 1))?.[1] ?? '';
    return [choice.label, inner.split('\n').map(line => line.replace(/^ {8}/u, '')), after.slice(choice.caret, choice.caret + 4), choice, text];
  });
}
const short = choices => choices.map(([label, lines]) => [label, lines]);

test('an if gives its own part, an else its part or nothing', () => {
  const chain = mark => at(`if (size > 1) {`, `    ${mark === 1 ? '|' : ''}one();`, `} else if (size > 2) {`, `    ${mark === 2 ? '|' : ''}two();`, `    // last`, `} else {`, `    ${mark === 3 ? '|' : ''}three();`, '}', 'after();');
  assert.deepEqual(short(chain(1)), [["Unwrap 'if...'", ['one();', 'after();']]]);
  assert.deepEqual(short(chain(2)), [["Unwrap 'else...'", ['two();', '// last', 'after();']],
    ["Remove 'else...'", ['if (size > 1) {', '    one();', '} else {', '    three();', '}', 'after();']]]);
  assert.deepEqual(short(chain(3)), [["Unwrap 'else...'", ['three();', 'after();']],
    ["Remove 'else...'", ['if (size > 1) {', '    one();', '} else if (size > 2) {', '    two();', '    // last', '}', 'after();']]]);
  assert.deepEqual(short(at('if (size > 1) one(); |else two();')), [["Unwrap 'else...'", ['two();']], ["Remove 'else...'", ['if (size > 1) one();']]]);
  assert.deepEqual(short(at('|if (size > 1) {', '}', 'after();')), [["Unwrap 'if...'", ['after();']]]);
});

test('a loop leaves its body, and a for its first statement too', () => {
  assert.deepEqual(short(at('while (more()) {', '    for (int i = 0, j = 1; i < j; i++) {', '        |one();', '', '        two(); // both', '    }', '}')), [
    ["Unwrap 'for...'", ['while (more()) {', '    int i = 0, j = 1;', '    one();', '', '    two(); // both', '}']],
    ["Unwrap 'while...'", ['for (int i = 0, j = 1; i < j; i++) {', '    one();', '', '    two(); // both', '}']]]);
  assert.deepEqual(short(at('for (String name : names) |one();')), [["Unwrap 'for...'", ['one();']]]);
  assert.deepEqual(short(at('do |one(); while (more());')), [["Unwrap 'while...'", ['one();']]]);
  assert.deepEqual(short(at('outer:', 'for (String name : names) {', '    |one();', '}')), [["Unwrap 'for...'", ['outer:', 'one();']]]);
});

test('a try leaves its resources, its body and its finally part', () => {
  const all = mark => at('try (var in = open(); var out = open()) {', mark === 1 ? '    |one();' : '    one();', '} catch (Wrong first) {', mark === 2 ? '    |two();' : '    two();',
    '} catch (Other second) {', '    three();', '} finally {', mark === 3 ? '    |four();' : '    four();', '}');
  const open = ["Unwrap 'try...'", ['var in = open();', 'var out = open();', 'one();', 'four();']];
  assert.deepEqual(short(all(1)), [open]);
  assert.deepEqual(short(all(2)), [["Remove 'catch...'", ['try (var in = open(); var out = open()) {', '    one();', '} catch (Other second) {', '    three();', '} finally {', '    four();', '}']], open]);
  assert.deepEqual(short(all(3)), [open]);
  assert.deepEqual(short(at('try {', '    one();', '} catch (Wrong first) {', '    |two();', '}')), [["Unwrap 'try...'", ['one();']]]);
});

test('braces, synchronized and the cases of a switch', () => {
  assert.deepEqual(short(at('synchronized (this) {', '    {', '        |one();', '    }', '}')), [
    ['Unwrap braces', ['synchronized (this) {', '    one();', '}']], ["Unwrap 'synchronized...'", ['{', '    one();', '}']]]);
  const old = mark => at('switch (size) {', '    case 1: {', `        ${mark === 1 ? '|' : ''}one();`, '    }', '    // goes on', '    case 2:', '        two();', '        break;', '    default:',
    `        ${mark === 2 ? '|' : ''}three();`, '}');
  assert.deepEqual(short(old(1)), [
    ['Unwrap braces', ['switch (size) {', '    case 1:', '        one();', '    // goes on', '    case 2:', '        two();', '        break;', '    default:', '        three();', '}']],
    ["Unwrap 'switch' statement", ['one();', 'two();']]]);
  assert.deepEqual(short(old(2)), [["Unwrap 'switch' statement", ['three();']]]);
  assert.deepEqual(short(at('switch (size) {', '    case 1 -> |one();', '    default -> { two(); }', '}')), [["Unwrap 'switch' statement", ['one();']]]);
  assert.deepEqual(short(at('int kind = switch (size) {', '    case 1 -> |size;', '    default -> { yield 2; }', '};')), [["Unwrap 'switch' expression", ['int kind = size;']]]);
  assert.deepEqual(at('|switch (size) {', '    case 1: one();', '}'), []);
});

test('arguments, operands and the name of a call', () => {
  assert.deepEqual(short(at('int all = size + twice(2, |size * 3);')), [["Unwrap 'size'", ['int all = size + twice(2, size);']],
    ["Unwrap 'size * 3'", ['int all = size + size * 3;']], ["Unwrap 'twice(2, size * 3)'", ['int all = twice(2, size * 3);']]]);
  assert.deepEqual(short(at('show(names.stream().ma|p(size));')), [["Unwrap 'names.stream().map'", ['show(size);']], ["Unwrap 'names.stream().ma...'", ['names.stream().map(size);']]]);
  assert.deepEqual(short(at('int one = size > 1 ? size : |2;')), [["Unwrap 'f ? a : b'", ['int one = 2;']]]);
  assert.deepEqual(short(at('int one = si|ze > 1 ? 3 : 2;'))[1], ["Unwrap 'f ? a : b'", ['int one = 3;']]);
  for (const line of ['|run();', 'int |one = 2;', 'one = |(String) names;', 'one(2, 3)|;']) assert.deepEqual(at(line), []);
});

test('a lambda and an anonymous class leave their statements', () => {
  assert.deepEqual(short(at('names.forEach(name -> {', '    |one();', '    two();', '});')), [
    ["Unwrap 'name -> { ...'", ['name -> {', '    one();', '    two();', '};']], ["Unwrap 'lambda...'", ['one();', 'two();']]]);
  assert.deepEqual(short(at('Function<String, Integer> length = name -> name.|length();')), [["Unwrap 'lambda...'", ['Function<String, Integer> length = name.length();']]]);
  assert.deepEqual(short(at('return () -> |size;')), [["Unwrap 'lambda...'", ['size;']]]);
  const anonymous = at('start(new Runnable() {', '    int count;', '    public void run() {', '        |one();', '    }', '});');
  assert.deepEqual(short(anonymous)[0], ["Unwrap 'anonymous…'", ['one();']]);
  assert.equal(anonymous[1][0], "Unwrap 'new Runnable() { ...'");
  assert.equal(at('start(new Runnable() {', '    public void run() {', '        |one();', '    }', '    void other() { }', '});').length, 1);
});

test('the caret stays on its character and the parts that go and stay are told', () => {
  const [[, , caret, choice, text]] = at('if (size > 1) {', '    on|e();', '}');
  assert.equal(caret, 'e();');
  assert.deepEqual(choice.keep.map(([start, end]) => text.slice(start, end)), ['one();']);
  assert.deepEqual(choice.gone.map(([start, end]) => text.slice(start, end)), ['if (size > 1) {\n            ', '\n        }']);
  const windows = 'class A {\r\n\tvoid a() {\r\n\t\tif (b) {\r\n\t\t\tc();\r\n\t\t\td();\r\n\t\t}\r\n\t}\r\n}\r\n';
  const [own] = unwrapChoices(windows, windows.indexOf('d()'));
  assert.equal(windows.slice(0, own.start) + own.text + windows.slice(own.end), 'class A {\r\n\tvoid a() {\r\n\t\tc();\r\n\t\td();\r\n\t}\r\n}\r\n');
});

test('code that is still being typed does not hide the rest', () => {
  const text = 'class A {\n    int constructor = 1;\n    void a() {\n        int b = ;\n        if (c) {\n            d();\n        }\n    }\n    void e( {\n}\n';
  assert.deepEqual(unwrapChoices(text, text.indexOf('d()')).map(choice => choice.label), ["Unwrap 'if...'"]);
  for (const broken of ['', '}}}', 'class', 'class A {', 'class A { void a() { if (', '"', "'", '/*', 'class A { void a() { x(y ->', 'enum A { B(', 'class A { { switch (a) { case']) {
    assert.doesNotThrow(() => javaParts(broken));
    for (let place = 0; place <= broken.length; place++) assert.ok(Array.isArray(unwrapChoices(broken, place)));
  }
});
