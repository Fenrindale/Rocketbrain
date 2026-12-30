'use strict';

// The documentation comments that the editor draws in place of their text (src/java/rendered-comments.js).

const assert = require('node:assert/strict');
const test = require('node:test');
const { renderedComments } = require('../src/java/rendered-comments');

const flat = nodes => nodes.map(item => typeof item === 'string' ? item : flat(item.c)).join('');
const told = ({ first, last, until, content, sections }) => [first + 1, last + 1, until + 1, flat(content).replace(/\s+/gu, ' ').trim(), sections.map(({ label, items }) => `${label} ${items.map(flat).join(' | ')}`)];
const SHELF = `package shop;

import java.util.List;

/**
 * A shelf with <b>boxes</b>.
 * <p>
 * See {@link List#size()}.
 *
 * @param <T> what stands on it
 * @author someone
 * @since 1.2
 */
public class Shelf<T> {
    /** The number of boxes. */
    private int size;

    /**
     * Takes a box.
     *
     * @param count how many
     * @return what is left
     * @throws IllegalStateException when it is empty
     * @deprecated use {@link #put(Object)}
     */
    @Deprecated
    public int take(int count) throws IllegalStateException {
        /** Belongs to nothing. */
        return size - count;
    }

    /* no documentation */
    // nor this
    public void put(T what) {
        new Object() {
            /** Of a class without a name. */
            void inside() { }
        };
    }

    /** Before the code. */ int same;

    enum Color {
        /** Like blood. */
        RED,
        BLUE
    }

    /**
     *
     */
    void empty() { }
}
`;

test('each comment with the lines it stands in and the lines of what it belongs to', () => {
  const { comments, links } = renderedComments(SHELF, 'file:///shop/Shelf.java');
  assert.deepEqual(comments.map(told), [
    [5, 13, 53, 'A shelf with boxes. See List.size().', ['Since: 1.2', 'Author: someone', 'Type parameters: <T> – what stands on it']],
    [15, 15, 16, 'The number of boxes.', []],
    [18, 25, 30, 'Takes a box.', ['Deprecated use put(Object)', 'Params: count – how many', 'Returns: what is left', 'Throws: IllegalStateException – when it is empty']],
    [36, 36, 37, 'Of a class without a name.', []],
    [44, 44, 45, 'Like blood.', []],
    [49, 51, 52, '', []],
  ]);
  // The links are numbers of one list for the file, and lead to the names in the comments.
  const numbers = []; const walk = item => { if (typeof item === 'string') return; if (item.to !== undefined) numbers.push(item.to); item.c.forEach(walk); };
  for (const { content, sections } of comments) { content.forEach(walk); sections.forEach(({ items }) => items.flat().forEach(walk)); }
  assert.deepEqual(numbers.map(number => [links[number].name, SHELF.slice(links[number].at).startsWith(links[number].name)]), [['size', true], ['put', true], ['IllegalStateException', true]]);
});

test('a text without comments, a text that ends with one, other line ends, and one that cannot be read', () => {
  assert.deepEqual(renderedComments('class A { }', 'file:///A.java'), { comments: [], links: [] }); assert.deepEqual(renderedComments('', 'file:///A.java').comments, []); assert.deepEqual(renderedComments('/** nothing below */', 'file:///A.java').comments, []);
  assert.deepEqual(renderedComments(SHELF.replaceAll('\n', '\r\n'), 'file:///shop/Shelf.java').comments.map(told), renderedComments(SHELF, 'file:///shop/Shelf.java').comments.map(told));
  assert.deepEqual(renderedComments('/** One. */\nclass A {\n  /** Two. */\n  int a(\n', 'file:///A.java').comments.map(item => item.first).at(0), 0);
});

test('a file as long as the longest of the JDK is read within a moment', () => {
  const many = `package big;\n\npublic class Big {\n${Array.from({ length: 700 }, (_, index) => `    /**\n     * The method number ${index}, see {@link #m${index}(int)}.\n     *\n     * @param a the first\n     * @return a number\n     */\n    public int m${index}(int a) {\n        return a + ${index};\n    }\n`).join('\n')}}\n`;
  const start = performance.now(), { comments, links } = renderedComments(many, 'file:///Big.java'); assert.equal(comments.length, 700); assert.equal(links.length, 700); assert.ok(performance.now() - start < 4000, `${performance.now() - start} ms`);
});
