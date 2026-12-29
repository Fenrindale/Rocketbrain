'use strict';

// The way into the layout of Java code (src/java/java-layout.js), what it never does to a text, and the table of its settings (src/java/code-style.js). How the lines look is in
// java-layout-frame, java-layout-wraps and java-layout-comments.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { byField, readCodeStyle, rows, usual } = require('../src/java/code-style');
const { JavaLayout, LAYOUT_FOLDER, applyEdits, prepareLayout } = require('../src/java/java-layout');
const { engine, laidOut, layout, skip } = require('./helpers/java-layout-cases');

const root = path.join(__dirname, '..'), storage = path.join(os.tmpdir(), 'rb-java-layout-classes');
const SHOP = `package shop;
import java.util.*;
/** Sells.   What there is. */
public sealed interface Shop<T extends Comparable<T>&Runnable>permits Shop.Small{
@Deprecated(since="2") int COUNT=1;// how many
record Good(@Named String name,int... prices)implements Comparable<Good>{Good{if(prices.length==0)throw new IllegalArgumentException("no price");}
public int compareTo(Good other){return name.compareTo(other.name);}}
non-sealed class Small implements Shop{final Map<String,List<int[]>>goods=new HashMap<>();{goods.put("a",null);}
/* what a day brings */
int day(Object what,int hour)throws Exception{int sum=0;for(int i=0,j=1;i<hour;i++,j+=2){if(i%2==0)continue;else sum+=j;}
label:while(true){do{sum--;}while(sum>100);if(sum<0)break label;synchronized(this){sum>>>=1;}}
try(var in=open();){in.read();}catch(IllegalStateException|java.io.IOException e){assert sum>0:"nothing";}finally{sum=-sum;}
return switch(what){case Good(var name,var _) when name.isEmpty()->0;case Integer i->{yield i<0?-i:i;}case null,default->goods.values().stream().mapToInt(List::size).map(x->x+1).sum();};}
String text(){return """
   one
     two \\
   """+(char)65+COUNT;}}
}
`;
const glued = text => text.replace(/\s+/gu, '');

test('only white space changes, whatever is broken in the code', { skip, timeout: 120_000 }, async () => {
  const whole = await laidOut(SHOP, { ENABLE_JAVADOC_FORMATTING: false }); assert.equal(glued(whole), glued(SHOP)); assert.match(whole, /\n    record Good\(@Named String name, int\.\.\. prices\) implements Comparable<Good> \{\n/u);
  const words = [...SHOP.matchAll(/"[^"\n]*"|[\w$]+|[^\s\w]/gu)], texts = [];
  for (let i = 0; i < words.length; i += 3) {
    const { 0: word, index } = words[i], end = index + word.length; texts.push(SHOP.slice(0, index) + SHOP.slice(end), `${SHOP.slice(0, end)} ${word}${SHOP.slice(end)}`, SHOP.slice(0, index) + ['{', '}', '(', ')', ';', '"', '/*', 'class'][i / 3 % 8] + SHOP.slice(index), SHOP.slice(0, end));
  }
  const answers = await Promise.all(texts.map(text => laidOut(text, { ENABLE_JAVADOC_FORMATTING: false, KEEP_LINE_BREAKS: false, RIGHT_MARGIN: 60, METHOD_CALL_CHAIN_WRAP: 5, CALL_PARAMETERS_WRAP: 1, IF_BRACE_FORCE: 0 })));
  for (const [i, text] of texts.entries()) assert.equal(glued(answers[i]), glued(text)); assert.ok(texts.length > 500);
});

test('a text keeps its line ends, and an empty one stays empty', { skip }, async () => {
  assert.equal(await laidOut('class Shop{\r\nint open;\r\n\r\nvoid sell(){}}\r\n'), 'class Shop {\r\n    int open;\r\n\r\n    void sell() {\r\n    }\r\n}\r\n');
  assert.equal(await laidOut(''), '');
  assert.equal(await laidOut('class Shop{\n\tint open;}\n', { TAB_SIZE: 0 }), 'class Shop {\n    int open;\n}\n', 'a tab is never without a width');
});

test('the edits are small, stand in their order and are none for a text that is laid out', { skip }, async () => {
  const text = 'class Shop {\n    int open=1;\n    String name = "a";\n    int closed=2;\n}\n', edits = await layout().layout(text);
  assert.deepEqual(edits, [{ start: 25, end: 25, text: ' ' }, { start: 26, end: 26, text: ' ' }, { start: 66, end: 66, text: ' ' }, { start: 67, end: 67, text: ' ' }]); assert.deepEqual(await layout().layout(applyEdits(text, edits)), []);
});

test('of several } in a row the one of a new pair of braces is the new one', { skip }, async () => {
  const text = 'class A {\n    void a(int b) {\n        while (b > 0) {\n            if (b > 1) return;\n        }\n    }\n}\n', from = text.indexOf(' {\n            if'), to = text.indexOf('}') + 1, edits = await layout().layout(text, { style: { IF_BRACE_FORCE: 3 }, ranges: [[from, to]] });
  assert.equal(applyEdits(text, edits), text.replace('if (b > 1) return;', 'if (b > 1) {\n                return;\n            }')); assert.ok(edits.every(edit => edit.end < to), JSON.stringify(edits));
});

test('a part of a text changes only that part', { skip }, async () => {
  assert.equal(await laidOut('class Shop{\nint a=1;\n«int b=2;»\nint c=3;\n«int d=4;»\n}\n'), 'class Shop{\nint a=1;\n    int b = 2;\nint c=3;\n    int d = 4;\n}\n');
});

test('three thousand calls or operands in one expression, and as many brackets', { skip, timeout: 60_000 }, async () => {
  const many = 3000, chain = await laidOut(`class Shop{Object goods=shop${'.next(1,2)'.repeat(many)};}`), sum = await laidOut(`class Shop{int sum=1${'+1'.repeat(many)};}`), deep = await laidOut(`class Shop{int sum=${'('.repeat(many)}1${')'.repeat(many)};}`);
  assert.equal(chain, `class Shop {\n    Object goods = shop${'.next(1, 2)'.repeat(many)};\n}`); assert.equal(sum, `class Shop {\n    int sum = 1${' + 1'.repeat(many)};\n}`); assert.equal(deep, `class Shop {\n    int sum = ${'('.repeat(many)}1${')'.repeat(many)};\n}`);
  assert.equal((await laidOut(`class Shop{Object goods=shop${'.next(1,2)'.repeat(many)};}`, { METHOD_CALL_CHAIN_WRAP: 5 })).split('\n').length, many + 2);
  assert.equal((await laidOut(`class Shop{Runnable all=${'()->{'.repeat(many)}${'};'.repeat(many)}}`)).split('\n').length, 2 * many + 2);
});

test('a file of six thousand lines takes no time that one notices', { skip, timeout: 60_000 }, async t => {
  const text = `class Shop{${Array.from({ length: 1000 }, (_, i) => `int sell${i}(int count,String name){if(count>${i}){return shop.goods(name).filter(x->x.price>count).count();}\nreturn 0;}\n`).join('')}}`;
  await laidOut(text); const from = performance.now(), lines = (await laidOut(text)).split('\n').length, took = performance.now() - from; t.diagnostic(`${lines} lines in ${Math.round(took)} ms`); assert.ok(lines > 6000); assert.ok(took < 3000, `${took} ms`);
});

test('long texts that are no Java, or are written in a strange way, take no time either', { skip, timeout: 180_000 }, async t => {
  const many = (count, line) => Array.from({ length: count }, (_, i) => line(i)).join(''); await laidOut('class A{}');
  const long = {
    'words': many(20_000, i => `some words of a text that is no Java (${i}).\n`), 'tags without an end': `class Shop {\n/**\n${many(20_000, i => ` * {@code tea ${i}\n`)} */\nint tea;\n}\n`,
    'a list on one line': `class Shop{int[] all={${many(400_000, i => `${i % 10}, `)}0};}\n`, 'as long as a text may be': `class Shop{${many(11_000, i => `\n/** Sells ${i}\n * @param count how many\n */\nint sell${i}(int count,String name){ int all=count+1; if(all>2) {return all;} return shop.goods(name , all).size(); }\n`)}}`,
  };
  for (const [name, text] of Object.entries(long)) { const from = performance.now(); await laidOut(text, { ALIGN_GROUP_FIELD_DECLARATIONS: true }); const took = performance.now() - from; t.diagnostic(`${name}: ${Math.round(text.length / 1024)} KB in ${Math.round(took)} ms`); assert.ok(took < 12_000, `${name}: ${took} ms`); }
});

test('a text whose lines would stand further and further to the right is left alone, and says why', { skip, timeout: 60_000 }, async () => {
  await assert.rejects(laidOut(`class Shop{void sell(){\n${'pour("tea , cup);\n'.repeat(10_000)}}}`), /^Error: The code could not be laid out\. Its lines would stand too far to the right\.$/u); assert.equal(await laidOut('class A{}'), 'class A {\n}');
});

test('a long step for a text that nobody waits for holds up nobody', { skip, timeout: 60_000 }, async t => {
  const own = new JavaLayout({ engine, storage }); t.after(() => own.dispose()); await own.layout('class A{}'); const stop = new AbortController(), waits = own.layout(`class Shop{void sell(){${'tea=cup+1;'.repeat(1_000_000)}}}`, { signal: stop.signal });
  setTimeout(() => stop.abort(), 200); await assert.rejects(waits, { name: 'AbortError' }); const from = performance.now(); assert.equal(applyEdits('class A{}', await own.layout('class A{}')), 'class A {\n}'); const took = performance.now() - from; t.diagnostic(`${Math.round(took)} ms`); assert.ok(took < 4000, `${took} ms`);
});

test('who no longer waits gets no answer, and the next one gets his', { skip, timeout: 60_000 }, async t => {
  const own = new JavaLayout({ engine, storage }); t.after(() => own.dispose()); const stop = new AbortController(), big = `class Shop{${'void sell(){open();}'.repeat(150_000)}}`;
  await own.layout('class A{}'); const waits = own.layout(big, { signal: stop.signal }), next = own.layout('class A{}'); setTimeout(() => stop.abort(), 50);
  await assert.rejects(waits, { name: 'AbortError' }); assert.equal(applyEdits('class A{}', await next), 'class A {\n}'); await assert.rejects(own.layout('class A{}', { signal: stop.signal }), { name: 'AbortError' });
});

test('a text that takes too long ends the process; the others are asked anew, and a rest does no harm', { skip, timeout: 60_000 }, async t => {
  const own = new JavaLayout({ engine, storage, rest: 100 }); t.after(() => own.dispose()); await own.layout('class A{}'); await new Promise(resolve => { setTimeout(resolve, 400); });
  const again = own.layout('class A{}'); assert.equal((await again).length, 2); own.limit = 30; const slow = own.layout(`class Shop{${'void sell(){open();}'.repeat(150_000)}}`), next = own.layout('class B{}');
  await assert.rejects(slow, /^Error: The layout of this file took too long\.$/u); own.limit = 20_000; assert.equal(applyEdits('class B{}', await next.catch(() => own.layout('class B{}'))), 'class B {\n}');
});

test('the classes of the desktop app are taken from the folder of its engine', { skip, timeout: 60_000 }, async t => {
  const own = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-java-layout-')); t.after(() => fs.rmSync(own, { recursive: true, force: true })); const root = path.join(own, 'engine'), kept = path.join(own, 'kept');
  // Use the same mock installation for both calls. A current desktop already carries these classes in its own root.
  const fixture = { ...engine, root }, folder = path.join(root, LAYOUT_FOLDER);
  const [carried] = await prepareLayout(fixture, folder);
  assert.equal(path.dirname(carried), folder);
  assert.ok(fs.existsSync(path.join(carried, 'JavaLayout.class')));
  assert.deepEqual(await prepareLayout(fixture, kept), [carried]); assert.equal(fs.existsSync(kept), false, 'nothing is compiled a second time');
});

test('without an engine it says so, and a closed one answers no more', async () => {
  await assert.rejects(new JavaLayout({ engine: () => undefined, storage }).layout('class A{}'), /The Java engine is needed/u);
  const own = new JavaLayout({ engine: async () => { await new Promise(resolve => { setTimeout(resolve, 20); }); return undefined; }, storage }), waits = own.layout('class A{}'); own.dispose(); await assert.rejects(waits, /was closed/u); await assert.rejects(own.layout('class A{}'), /was closed/u);
});

test('the table has a row for every field of the layout, with the same usual value', () => {
  const source = fs.readFileSync(path.join(root, 'runtime/java-layout/Style.java'), 'utf8'), fields = new Map([...source.matchAll(/\b([A-Z][A-Z_]+) = (true|false|-?\d+|"")/gu)].map(([, name, value]) => [name, JSON.parse(value)]));
  for (const [name, value] of fields) if (byField.has(name)) assert.equal(usual[name], value, name);
  // The pages of the original have no rows for these, a scheme can have them all the same.
  assert.deepEqual([...fields.keys()].filter(name => !byField.has(name)).sort(), ['ARRAY_ELEMENT_INDENT', 'CALL_PARAMETER_INDENT', 'CHAINED_CALL_INDENT', 'DECLARATION_PARAMETER_INDENT', 'GENERIC_TYPE_PARAMETER_INDENT', 'INDENT_BREAK_FROM_CASE']);
  // Imports are put together elsewhere.
  assert.deepEqual(rows.filter(row => row.field && !row.isTyping && !fields.has(row.field)).map(row => row.field), ['USE_SINGLE_CLASS_IMPORTS', 'PRESERVE_MODULE_IMPORTS', 'DELETE_UNUSED_MODULE_IMPORTS']);
  assert.equal(new Set(rows.map(row => row.key)).size, rows.length); for (const row of rows) if (row.choices) assert.ok(Object.hasOwn(row.choices, row.usual), row.key);
});

test('every row of the table stands on the page of the settings with the same usual value', () => {
  const out = { exports: {} }; new Function('module', 'exports', buildSync({ stdin: { contents: "export { languageStylePages, styleOptions } from './rocketbrainCodeStyleLanguagePages';", resolveDir: path.join(root, 'desktop/workbench'), loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(out, out.exports);
  const { languageStylePages, styleOptions } = out.exports, page = new Map(); for (const tab of languageStylePages.find(one => one.path === 'Java').tabs) {
    for (const { text, checked, value } of tab.rows?.() ?? []) if (text) page.set(`${tab.name}|${text}`, checked ?? value);
    for (const one of styleOptions(tab.options ?? tab.boxes ?? '')) page.set(`${tab.name}|${one.parent}|${one.label}`, one.box ?? one.value);
  }
  const onPage = row => page.get(`${row.tab}|${row.group}|${row.label}`) ?? page.get(`${row.tab}|${row.label}`);
  assert.deepEqual(rows.filter(row => onPage(row) === undefined).map(row => row.key), []);
  // The page says what stands behind the usual value of these.
  const other = rows.filter(row => row.field && onPage(row) !== undefined && String(onPage(row)) !== String(row.choices?.[row.usual] ?? row.usual)); assert.deepEqual(other.map(row => [row.field, onPage(row), row.usual]), [['RIGHT_MARGIN', 'Default: 120', 120], ['WRAP_ON_TYPING', 'Default: No', -1], ['BUILDER_METHODS', 'Method names', '']]);
});

test('what somebody wrote wrong into the settings counts as not there', () => {
  assert.deepEqual(readCodeStyle({ INDENT_SIZE: 2, CONTINUATION_INDENT_SIZE: 8, RIGHT_MARGIN: '80', CLASS_BRACE_STYLE: 7, METHOD_BRACE_STYLE: 2, ELSE_ON_NEW_LINE: 1, NOTHING: true, TAB_SIZE: -1, SPACE_AFTER_COMMA: false }), { INDENT_SIZE: 2, METHOD_BRACE_STYLE: 2, SPACE_AFTER_COMMA: false });
  for (const wrong of [undefined, null, 'x', 3, []]) assert.deepEqual(readCodeStyle(wrong), {});
  assert.deepEqual(readCodeStyle({ RIGHT_MARGIN: 120 }), { RIGHT_MARGIN: 120 }, 'the hard wrap of other files can be another one');
});
