'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { madeNames, usesMade } = require('../src/java/lombok-names');

/** Whether a use is left, for a name of a class and for a text that uses the class. */
const isLeft = (text, found, use, shift = 0) => { const made = madeNames(text, text.indexOf(found) + shift); return made ? usesMade(use, made) : undefined; };
const type = (annotations, body = '    private int size;\n') => `package shop;\n\nimport lombok.*;\n\n${annotations}\npublic class Crate {\n${body}}\n`;
const inside = code => `class Main {\n    void all(Crate crate, List<String> list) {\n        ${code}\n    }\n}\n`;

test('the methods of a builder are found, and the size of a list is none of them', () => {
  const crate = type('@Builder(toBuilder = true)');
  for (const [code, expected] of [['Crate.builder().size(3).build();', true], ['Crate.builder()\n            .size( 3 );', true], ['list.size();', false], ['// Crate.builder().size(3)\n', false], ['say(".size(3)");', false], ['Crate.builder().resize(3);', false]]) assert.equal(isLeft(crate, 'size;', inside(code)), expected, code);
  assert.equal(isLeft(crate, 'size;', 'class Other { void a(Tank tank) { tank.size(3); } }'), false, 'the class is not named here');
  assert.equal(isLeft(type('@SuperBuilder'), 'size;', inside('Crate.builder().size(3);')), true); assert.equal(isLeft(crate, 'Crate {', 'class A { Box.CrateBuilder b; }'), true); assert.equal(isLeft(crate, 'Crate {', 'class A { Box b; }'), false);
  const eggs = type('@lombok.Builder', '    @Singular private List<String> eggs;\n'); for (const code of ['a.egg("e");', 'a.eggs(list);', 'a.clearEggs();']) assert.equal(isLeft(eggs, 'eggs;', inside(code)), true, code);
});

test('a builder that is made from a method has the names of its parameters', () => {
  const crate = type('', '    @Builder static Crate make(int width) { int all = width; return new Crate(all); }\n    static Crate other(int depth) { return make(depth); }\n');
  assert.equal(isLeft(crate, 'width)', inside('Crate.builder().width(3);')), true);
  for (const own of ['depth)', 'all =', 'make(int']) assert.equal(madeNames(crate, crate.indexOf(own)), undefined, own);
});

test('with, the names of the fields and accessors of another form are found', () => {
  assert.equal(isLeft(type('@With'), 'size;', 'class A { int a = b.withSize(3).c; }'), true); assert.equal(isLeft(type('@With', '    boolean isOpen;\n'), 'isOpen;', 'class A { int a = b.withOpen(true).c; }'), true);
  assert.equal(isLeft(type('@FieldNameConstants'), 'size;', 'class A { String a = Crate.Fields.size; }'), true); assert.equal(isLeft(type('@FieldNameConstants'), 'size;', 'class A { int a = crate.size; }'), false);
  assert.equal(isLeft(type('@Getter @Accessors(fluent = true)'), 'size;', inside('crate.size();')), true); assert.equal(isLeft(type('@Getter @Accessors(chain = true)'), 'size;', inside('crate.getSize();')), undefined);
  const own = type('@Getter @Setter @Accessors(prefix = {"m", "my_"})', '    int mSize;\n    int most;\n'); assert.equal(isLeft(own, 'mSize', inside('crate.setSize(1);')), true); assert.equal(madeNames(own, own.indexOf('most')), undefined, 'the prefix ends before a capital letter');
});

test('where the engine follows everything there is nothing to look for', () => {
  assert.equal(madeNames(type('@Data'), type('@Data').indexOf('size;')), undefined); const plain = type('@Builder').replace('import lombok.*;', ''); assert.equal(madeNames(plain, plain.indexOf('size;')), undefined);
  assert.equal(madeNames(type('@Builder'), 3), undefined); assert.equal(madeNames(type('@Builder'), undefined), undefined);
  const korean = type('@Builder', '    int 크기;\r\n'); assert.equal(isLeft(korean, '크기', inside('Crate.builder().크기(3);')), true);
});
