'use strict';

// The names for a new variable, as IntelliJ IDEA 2026.3 gives them for the same expressions (docs/desktop-04970-names-of-values.md).

const assert = require('node:assert/strict');
const test = require('node:test');
const { valueNames } = require('../src/java/introduce');

const names = (expression, type) => valueNames(expression, type).join(' ');

test('a method that is asked for something names it, one word stands before the type and several behind it', () => {
  for (const [expression, type, wanted] of [
    ['name.trim()', 'String', 'trim s string'], ['lines.size()', 'int', 'size i'], ['lines.isEmpty()', 'boolean', 'empty linesEmpty b'], ['thread.getName()', 'String', 'name threadName s string'],
    ['getUserName()', 'String', 'userName name s string'], ['here.getOrCreateUser(1)', 'Thread', 'orCreateUser createUser user hereOrCreateUser thread'], ['path.toFile()', 'File', 'file pathFile'], ['getDefault()', 'Thread', 'aDefault thread'],
    ['Integer.parseInt(text)', 'int', 'i parseInt anInt'], ['String.valueOf(size)', 'String', 's string valueOf value'], ['computeValue()', 'int', 'i computeValue value'], ['here.loadUser(1)', 'Thread', 'thread loadUser user'],
    ['lines.get(0)', 'String', 's string'], ['here.of(1)', 'Thread', 'thread'], ['ages.get("port")', 'Integer', 'port i integer'], ['Optional.of(text)', 'Optional<String>', 'text s string optionalS optionalString stringOptional optional'],
    ['new StringBuilder(text).append(1)', 'StringBuilder', 'append stringBuilder builder'], ['lines.stream().map(x -> x.trim()).toList()', 'List<String>', 'list strings stringList']
  ]) assert.equal(names(expression, type), wanted, expression);
});

test('variables, constants, rows, casts and texts', () => {
  for (const [expression, type, wanted] of [
    ['i', 'int', 'i'], ['userName', 'String', 'userName name s string'], ['(name)', 'String', 'name s string'], ['this.field', 'int', 'field i'], ['Integer.MAX_VALUE', 'int', 'maxValue value i'], ['numbers[0]', 'int', 'number i'],
    ['(String) value', 'String', 'value s string'], ['"abc"', 'String', 'abc s string'], ['"user_name"', 'String', 'userName user_name name s string'], ['"hello world"', 'String', 's string'], ['"int"', 'String', 's string'], ['""', 'String', 's string'],
    ['size + 1', 'int', 'i'], ['!done', 'boolean', 'b'], ['a.b(1) + c.d(2)', 'int', 'i'], ['done ? a.b() : c.d()', 'String', 's string'], ['new int[3]', 'int[]', 'ints'], ['new Thread()', 'Thread', 'thread'], ['42', 'int', 'i']
  ]) assert.equal(names(expression, type), wanted, expression);
});

test('a type is named by its letter, by what is in it and by its own words', () => {
  for (const [type, wanted] of [
    ['Object', 'o object'], ['Boolean', 'b aBoolean'], ['Integer', 'i integer'], ['RuntimeException', 'runtimeException exception'], ['IOException', 'ioException exception'], ['URL', 'url'], ['Class<?>', 'aClass'], ['Class<String>', 'stringClass aClass'],
    ['ArrayList<String>', 'strings stringArrayList arrayList list'], ['List<List<String>>', 'lists listList list'], ['List<? extends Number>', 'numbers list'], ['List<?>', 'objects list'], ['List<Integer[]>', 'integers list'], ['List<Class<?>>', 'classes classList list'],
    ['Set<Map.Entry<String, Integer>>', 'entries entrySet set'], ['Map<String, Integer>', 'stringIntegerMap integerMap map'], ['Function<String, Integer>', 'stringIntegerFunction integerFunction function'], ['Stream<String>', 'stringStream stream'], ['String[][]', 'strings'], ['List<String>[]', 'lists']
  ]) assert.equal(names('q -> q', type), wanted, type);
});
