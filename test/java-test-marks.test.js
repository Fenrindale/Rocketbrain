'use strict';

// The tests that a source names (src/java/test-marks.js): the arrows beside them and the run rows of the editor's menu come from here.

const assert = require('node:assert/strict');
const test = require('node:test');
const { sourceTestMarks, classPlace } = require('../src/java/test-marks');

const read = lines => { const source = lines.join('\n'), line = at => source.slice(0, at).split('\n').length; return sourceTestMarks(source)?.map(mark => [mark.kind === 'class' ? mark.name : `${mark.name}()`, line(mark.at), line(mark.from), line(mark.to), mark.binary]); };

test('the classes with tests and their methods, each with its place', () => {
  assert.deepEqual(read(['package demo;', 'import org.junit.jupiter.api.*;', '', '@DisplayName("a (b) {")', 'class BoxTest {', '  private final int size = 2;', '  @Test', '  @DisplayName("fits")', '  void fits() throws Exception {', '    Runnable later = new Runnable() { public void run() { } };', '  }',
    '  @ParameterizedTest(name = "{0}") void each(int value) { }', '  void helper() { }', '  @Nested class Inner {', '    @Test void deep() { }', '  }', '  static class Plain { void go() { } }', '}', 'class Other { }']), [
    ['BoxTest', 5, 4, 18, 'BoxTest'], ['fits()', 9, 7, 11, 'BoxTest'], ['each()', 12, 12, 12, 'BoxTest'], ['Inner', 14, 14, 16, 'BoxTest$Inner'], ['deep()', 15, 15, 15, 'BoxTest$Inner']]);
});

test('an annotation of another library is no test, a whole name is one without an import', () => {
  assert.deepEqual(read(['import com.shop.Test;', 'class A { @Test void no() { } }']), []);
  assert.deepEqual(read(['class A {', '  @org.testng.annotations.Test public void yes() { }', '  @Override public String toString() { return ""; }', '}']).map(mark => mark[0]), ['A', 'yes()']);
  // A record and an interface can hold tests, an annotation type can't be taken for a class.
  assert.deepEqual(read(['import org.junit.jupiter.api.Test;', '@interface Slow { String value() default ""; }', 'interface Rules { @Test default void holds() { } }', 'record Pair(int a, int b) { @Test void same() { } }']).map(mark => mark[0]), ['Rules', 'holds()', 'Pair', 'same()']);
});

test('a text that is just being typed says nothing, one without tests says none', () => {
  assert.equal(read(['import org.junit.Test;', 'class A { @Test void a() { String s = "open; } }']), undefined); assert.equal(sourceTestMarks(undefined), undefined); assert.deepEqual(read(['class A { }']), []);
});

test('the class of a main method is found above it', () => {
  const source = 'class Main { }\nclass Second {\n  Second other;\n  public static void main(String[] args) { }\n}'; assert.equal(classPlace(source, 'Second', source.indexOf('main(')), source.indexOf('Second')); assert.equal(classPlace(source, 'Third', source.length), undefined);
});
