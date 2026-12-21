'use strict';

// The Quick Documentation page of a Java name (docs/desktop-04540-java-documentation-page.md).

const assert = require('node:assert/strict');
const test = require('node:test');
const { source } = require('../src/java/class-members');
const { flat } = require('../src/java/doc-comment');
const { declarationAt, documented, noPage, openAnnotations, packageAt, packagePage, pageOf, valueKind, wordAt } = require('../src/java/documentation-page');
const { pageHtml, sourceHtml } = require('../src/documentation-html');

const uri = 'file:///shop/src/shop/Shelf.java';
const text = `package shop;

import java.io.IOException;
import java.util.List;

/**
 * A shelf with {@link Box boxes}.
 *
 * @param <T> what a box holds
 * @author Solo
 * @since 1.2
 * @see Box#open()
 */
public abstract class Shelf<T> extends Rack implements Counted, Named {
    /** The most boxes. */
    public static final int MOST = 12;
    static final int TWICE = MOST * 2;
    private List<String> labels;

    /**
     * Puts a box on the shelf. At most {@value #MOST} fit, {@code a < b}.
     *
     * @param name the name on the label
     * @param weight in grams
     * @return the number of boxes
     * @throws IOException when the label can't be written
     * @deprecated use {@link #add(String)}
     */
    @Deprecated
    public synchronized int put(String name, final int weight) throws IOException, IllegalStateException {
        int total = weight + 1;
        return total;
    }

    int add(String name) { return 1; }

    @Override
    public String title() { return ""; }

    enum Size { SMALL, LARGE }
    record Spot(int row, int place) {}
}
`;
const file = source(text);
const at = (needle, nth = 1) => { let found = -1; while (nth--) found = text.indexOf(needle, found + 1); assert.ok(found >= 0, needle); return found; };
const found = (needle, nth) => { const declaration = declarationAt(file, at(needle, nth)); assert.ok(declaration, needle); return declaration; };
const page = (needle, nth, options) => pageOf(documented(file, found(needle, nth), uri), options);
const words = nodes => flat(nodes);
const table = ({ sections }) => sections.map(({ label, items }) => [label, items.map(words)]);
const linkOf = (page, name) => page.links.find(link => link.name === name);

test('a method shows its owner, its declaration with a parameter in each line, its text and its tags', () => {
  const put = page('put(', 1, { documented: ['Deprecated'], place: { icon: 'module', text: 'shop' } });
  assert.equal(put.label, 'put(String, int)');
  assert.deepEqual([put.owner.icon, put.owner.text], ['class', 'shop.Shelf<T>']);
  // synchronized and the final of a parameter are left out.
  assert.equal(words(put.definition), '@Deprecated\npublic int put(\n    String name,\n    int weight\n)\nthrows IOException, IllegalStateException');
  assert.match(words(put.content), /^Puts a box on the shelf\. At most 12 fit, a < b\.$/u);
  assert.deepEqual(table(put).map(([label]) => label), ['Deprecated', 'Params:', 'Returns:', 'Throws:']);
  assert.match(table(put)[1][1].join('|'), /name – the name on the label[\s\S]*weight – in grams/u);
  assert.match(table(put)[3][1].join('|'), /IOException – when the label can't be written[\s\S]*IllegalStateException/u, 'a declared exception without text is listed too');
  assert.deepEqual(put.place, { icon: 'module', text: 'shop' });
  assert.ok(linkOf(put, 'add'), 'the link in the text leads to the method');
});

test('a class, a field, a constant, a local variable and a parameter have their own pages', () => {
  const shelf = page('Shelf<T>');
  assert.deepEqual([shelf.owner.icon, shelf.owner.text], ['package', 'shop']);
  assert.equal(words(shelf.definition), 'public abstract class Shelf<T>\nextends Rack\nimplements Counted, Named');
  assert.equal(words(shelf.content), 'A shelf with boxes.');
  assert.deepEqual(table(shelf).map(([label]) => label), ['Since:', 'See Also:', 'Author:', 'Type parameters:']);
  assert.equal(words(page('MOST').definition), 'public static final int MOST = 12');
  // A constant written as an expression shows what the engine computed behind it.
  assert.equal(valueKind(file, found('TWICE')), 'constant');
  assert.match(words(page('TWICE', 1, { constantText: '24' }).definition), /^static final int TWICE = MOST \* 2.*24$/u);
  const total = page('total');
  assert.equal(words(total.definition), 'int total = weight + 1'); assert.equal(total.owner, undefined);
  const weight = page('weight)');
  assert.match(words(weight.definition), /int weight/u); assert.match(words(weight.content), /in grams/u);
  assert.match(words(page('SMALL').definition), /Enum constant ordinal: 0/u);
});

test('a method without a text takes the one of the method it overrides', () => {
  const above = source('package shop;\npublic interface Named {\n    /**\n     * The title.\n     * @return never null\n     */\n    String title();\n}\n');
  const upper = documented(above, declarationAt(above, above.text.indexOf('title()')), 'file:///shop/src/shop/Named.java');
  const title = page('title', 1, { above: [upper] }), rows = table(title);
  assert.deepEqual(rows.map(([label]) => label), ['From interface:', 'Specified by:', 'Returns:']);
  assert.match(rows[0][1].join(''), /Named[\s\S]*The title\./u);
  assert.match(rows[2][1].join(''), /never null/u);
  assert.deepEqual(openAnnotations(file, found('title')).map(item => item.name), [], 'Override has no @Documented');
});

test('the places without a page, a package and a name nobody knows', () => {
  assert.equal(wordAt(file, at('return total')), undefined, 'a keyword');
  // A reserved word before the name of a class or a member is about it; not one of a parameter, a component or a variable.
  const about = (needle, word) => { const found = wordAt(file, at(needle) + needle.indexOf(word) + 1); return found && /^\w+/u.exec(text.slice(found.at))[0]; };
  for (const [needle, word, name] of [['public abstract class', 'public', 'Shelf'], ['public abstract class', 'class', 'Shelf'], ['public static final int MOST', 'final', 'MOST'],
    ['static final int TWICE', 'int', 'TWICE'], ['private List', 'private', 'labels'], ['public synchronized int', 'int', 'put'], ['int add', 'int', 'add'], ['enum Size', 'enum', 'Size'], ['record Spot', 'record', 'Spot'],
    ['final int weight', 'final'], ['final int weight', 'int'], ['int total', 'int'], ['int row', 'int'], ['throws IOException, I', 'throws'], ['import java.util', 'import']])
    assert.equal(about(needle, word), name, `${word} of ${needle}`);
  assert.equal(wordAt(file, at('total;')).at, at('total;'));
  assert.equal(packageAt(text, at('shop;') + 1), 'shop');
  assert.equal(packageAt('package a.b;\nclass C {}', 3), 'a.b', 'the word package is about the whole name');
  const list = packagePage('shop', [{ name: 'Rack', kind: 'class', uri }, { name: 'Named', kind: 'interface', uri }]);
  assert.match(words(list.content), /Package classes:[\s\S]*Rack[\s\S]*Named/u);
  assert.deepEqual(list.links.map(link => link.name), ['Rack', 'Named']);
  assert.deepEqual([noPage().kind, noPage().content], ['none', ['No documentation found.']]);
});

test('the tool window draws a page as escaped text whose links hold only their number', () => {
  const html = pageHtml(page('put(', 1, { place: { icon: 'library', text: '< 21 >' } }));
  assert.match(html, /a &lt; b/u); assert.match(html, /&lt; 21 &gt;/u); assert.match(html, /<a href="#" data-link="\d+"/u);
  assert.doesNotMatch(html, /file:\/\//u); assert.match(html, /<td class="label">Params:<\/td>/u);
  const own = { definition: ['x'], content: [{ t: 'script', c: ['alert(1)'] }, { t: 'a', c: ['go'], href: 'javascript:alert(1)' }, { t: 'a', c: ['site'], href: 'https://example.invalid/"x' }], sections: [] };
  assert.equal(pageHtml(own), '<pre class="definition">x</pre><hr><div class="content">alert(1)<span>go</span><a href="https://example.invalid/&quot;x">site</a></div>');
  assert.doesNotMatch(pageHtml({ ...own, isPlain: true }), /<hr>/u);
});

test('the page of a data source looks like its popup: bold labels, a list and a block of code', () => {
  const html = sourceHtml({ title: 'lamp', heading: ['Table', 'lamp'], rows: [['Dialect', '<b>SQLite</b>'], null], contents: ['2 tables'], lines: ['read today'], code: 'create table lamp(id integer);' });
  assert.match(html, /^<div class="line">Table <b>lamp<\/b><\/div><div class="line"><b>Dialect<\/b>: &lt;b&gt;SQLite&lt;\/b&gt;<\/div>/u);
  assert.match(html, /<b>Contents:<\/b><\/div><ul><li>2 tables<\/li><\/ul>/u); assert.match(html, /<pre class="block">create table lamp\(id integer\);<\/pre>$/u);
  for (const wrong of [undefined, null, {}, { rows: 'x' }, { rows: [['a']] }, { rows: [], code: 4 }, { rows: [], contents: [1] }]) assert.equal(sourceHtml(wrong), undefined);
});
