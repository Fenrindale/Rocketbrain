'use strict';

// How the values of a paused Java program are shown (desktop/workbench/rocketbrainDebugViews.ts), what the engine is told of it and how a
// block is left (src/java/debug-views.js), without a program. The engine itself answers in debug-views-engine.test.js.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { BlockStep, STEP_OUT_OF_BLOCK, createDebugViews, tellTypes } = require('../src/java/debug-views');

const module_ = { exports: {} };
new Function('module', 'exports', buildSync({ entryPoints: [path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainDebugViews.ts')], bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(module_, module_.exports);
const views = module_.exports;
const settings = (dataViews = {}, more = {}) => key => ({ [views.debugViewsSetting]: dataViews, ...more })[key];

test('the settings of the views, and what the engine has to know of them', () => {
  const usual = views.readDebugViews(settings());
  assert.deepEqual([usual.objectIds, usual.hideNulls, usual.collectionView, usual.toStringView, usual.declaredType, usual.staticFields, usual.sort, usual.textsOf, usual.renderers], [true, true, true, true, false, false, false, undefined, []]);
  assert.deepEqual(views.debugEngineViews(usual), { statics: false, qualified: false, collections: true, strings: true });
  const engine = (dataViews, more, muted) => Object.entries(views.debugEngineViews(views.readDebugViews(settings(dataViews, more), muted))).filter(([, on]) => on).map(([name]) => name);
  assert.deepEqual(engine({ staticFields: true, qualifiedNames: true, collectionView: false }), ['statics', 'qualified', 'strings']);
  assert.deepEqual([engine({}, { [views.debugTextsSetting]: 'listed' }), engine({ toStringView: false }), engine({}, {}, true)], [['collections'], ['collections'], []], 'a list of classes is asked about by the window, and muted there is neither');
  const listed = views.readDebugViews(settings({ toStringClasses: ['shop.*', 'demo.One'], inactiveToStringClasses: ['demo.One'] }, { [views.debugTextsSetting]: 'listed' }));
  assert.deepEqual(listed.textsOf, ['shop.*']);
  // Before the window says anything the extension reads the same settings.
  const stored = { dataViews: { staticFields: true, collectionView: false }, toStringFor: 'listed' }, vscode = { workspace: { getConfiguration: name => { assert.equal(name, 'rocketbrain.java.debugger'); return { get: (key, usual_) => stored[key] ?? usual_ }; } } }, told = createDebugViews(vscode);
  assert.deepEqual([told.read(), told.engine()], [{ statics: true, qualified: false, collections: false, strings: false }, { showStaticVariables: true, showQualifiedNames: true, showHex: false, showLogicalStructure: false, showToString: false }]);
  told.tell({ collections: true, strings: true }); assert.deepEqual([told.read(), createDebugViews({ workspace: {} }).read()], [{ statics: false, qualified: false, collections: true, strings: true }, { statics: false, qualified: false, collections: true, strings: true }]);
  const defaults = require('../package.json').contributes.configuration.properties; assert.deepEqual(views.readDebugViews(key => defaults[key]?.default), { ...usual, renderers: [] }, 'the defaults of the settings are those of the window');
});

test('numbers and characters with their hexadecimal value, and objects without their number', () => {
  const shown = (value, type, options = {}) => { const { type: head, text } = views.debugShown({ value, type }, { hexValues: false, objectIds: true, ...options }); return head ? `{${head}} ${text}` : text; }, hex = { hexValues: true };
  assert.deepEqual([shown('12', 'int', hex), shown('65535', 'long', hex), shown('-1', 'int', hex), shown('-1', 'byte', hex), shown('-2', 'short', hex), shown('-1', 'long', hex), shown('x', 'char', hex)], ['12 (0xC)', '65535 (0xFFFF)', '-1 (0xFFFFFFFF)', '-1 (0xFF)', '-2 (0xFFFE)', '-1 (0xFFFFFFFFFFFFFFFF)', "'x' (0x78)"]);
  assert.deepEqual([shown('x', 'char'), shown('\n', 'char'), shown("'", 'char'), shown('12', 'int'), shown('true', 'boolean', hex), shown('1.5', 'double', hex), shown('"12"', 'String', hex), shown('Integer@21 "255"', 'Integer', hex)], ["'x' 120", "'\\n' 10", "'\\'' 39", '12', 'true', '1.5', '"12"', '{Integer@21} 255']);
  assert.deepEqual([shown('ArrayList@19 size=3', 'ArrayList', { objectIds: false }), shown('java.lang.Integer@21 "255"', 'java.lang.Integer', { objectIds: false }), shown('String[3]@18', 'String[]', { objectIds: false })], ['{ArrayList} size = 3', '{java.lang.Integer} 255', '{String[3]} ']);
  // Show type for strings. The engine gives no number for them.
  const typed = { typeOfStrings: true }; assert.deepEqual([shown('"oak"', 'java.lang.String', typed), shown('"oak"', 'String', typed), shown('"12"', 'String'), shown('12', 'int', typed), shown('Oak@3 "x"', 'demo.Oak', typed)], ['{java.lang.String} "oak"', '{String} "oak"', '"12"', '12', '{Oak@3} "x"']);
});

test('frames of the classes that stepping goes past are left out of the list', () => {
  const hides = raw => { const filter = views.createDebugFrameFilter(raw); return filter && ((...names) => names.map(([name, folder]) => filter(name, folder))); }, usual = { skipSynthetics: true, skipClasses: ['java.*', 'lib.Tool', '*Proxy', 'gen.*'], inactiveClasses: ['gen.*'] };
  assert.deepEqual(hides(usual)(['Main.main(String[])', 'shop'], ['Tool.run()', 'lib'], ['Tool.run()', 'shop'], ['Tool$Part.run()', 'lib'], ['lib.Tool.run(int)', 'lib'], ['Loud$Proxy.call(Object, int)', 'shop'], ['Code.made()', 'gen'], ['Main.access$000(Main)', 'shop'], ['Main.accessAll()', 'shop'], ['Main.main(String[])', '']),
    [false, true, false, false, true, true, false, true, false, false]);
  assert.equal(views.createDebugFrameFilter({ ...usual, hideFrames: false }), undefined); assert.deepEqual(hides({ ...usual, useSkipClasses: false, skipSynthetics: false })(['Tool.run()', 'lib'], ['Main.access$000(Main)', 'shop']), [false, false]);
  assert.deepEqual(hides(undefined)(['Tool.run()', 'lib'], ['run', 'lib']), [false, false]);
});

const source = `package shop;

import java.util.List;
import java.util.Map;

class Main {
    int sum(int[] numbers, final List<Item> items, String... words) {
        int total = 0;
        Number declared = 255;
        Map<String, List<Item>> map = make("Item map = 1"), other;
        var found = items.get(0);
        for (Item item : items) { total++; }
        try { go(); } catch (IllegalStateException | RuntimeException failure) { return 1; }
        if (declared instanceof Integer number) total += number;
        String letters[] = words;
        return total;
    }
}
`;
test('the type a variable is declared with comes from the source, and its package from the imports', () => {
  const type = (name, line = 16) => views.debugDeclaredType(source, 8, line, name);
  assert.deepEqual(['numbers', 'items', 'words', 'total', 'declared', 'map', 'item', 'number', 'letters'].map(name => type(name)), ['int[]', 'List', 'String[]', 'int', 'Number', 'Map', 'Item', 'Integer', 'String[]']);
  assert.deepEqual(['found', 'failure', 'nothing'].map(name => type(name)), [undefined, undefined, undefined], 'var, one of several exceptions and an unknown name have none');
  assert.deepEqual([views.debugImported(source, 'List', 'java.util.ArrayList'), views.debugImported(source, 'Number'), views.debugImported(source, 'Item', 'shop.Item'), views.debugImported(source, 'String[]'), views.debugImported(source, 'int[]'), views.debugImported(source, 'Shape')], ['java.util.List', 'java.lang.Number', 'shop.Item', 'java.lang.String[]', 'int[]', 'Shape']);
});

test('the fields of a class as its reflection tells them', () => {
  assert.deepEqual(views.debugMembers('static int shop.Main.runs, static final int shop.Main.LIMIT, private final java.lang.String shop.Main.zone, final shop.Main shop.Main$1.this$0'), [{ name: 'runs', type: 'int', owner: 'shop.Main', static: true, final: false }, { name: 'LIMIT', type: 'int', owner: 'shop.Main', static: true, final: true },
    { name: 'zone', type: 'java.lang.String', owner: 'shop.Main', static: false, final: true }, { name: 'this$0', type: 'shop.Main', owner: 'shop.Main$1', static: false, final: true }]);
  assert.deepEqual(views.debugMembers(''), []);
});

test('an expression of a class is evaluated on one of its objects', () => {
  const on = (expression, object = 'list.get(0)', type = 'shop.Item') => views.debugOnObject(expression, object, type, new Set(['price', 'name', 'other']));
  assert.equal(on('price'), '((shop.Item)(list.get(0))).price');
  assert.equal(on('price * 2 + getName().length()', 'item'), '((shop.Item)item).price * 2 + ((shop.Item)item).getName().length()');
  assert.equal(on('this', 'item'), '((shop.Item)item)');
  assert.equal(on('this.price + other.price + "price \\" of " + Math.max(price, 1)', 'item'), '((shop.Item)item).price + ((shop.Item)item).other.price + "price \\" of " + Math.max(((shop.Item)item).price, 1)');
  assert.equal(on('new StringBuilder(name).append(size)', 'item'), 'new StringBuilder(((shop.Item)item).name).append(size)', 'a class and what the class does not know stay');
  assert.deepEqual([on('price', 'inner', 'shop.Main$Inner'), on('price', 'task', 'shop.Main$1')], ['((shop.Main.Inner)inner).price', 'task.price'], 'a class without a name cannot be cast to');
});

const code = `class A {
    static { start(); }
    { begin(); }
    int run(int n) throws E {
        int total = 0;
        for (int i = 0; i < n; i++) {
            total += i;
            if (i > 1) {
                total++;
            } else {
                total--;
            }
        }
        do {
            n--;
        } while (n > 0);
        switch (n) {
            case 1 -> {
                total = 1;
            }
            default -> total = 2;
        }
        try (Res r = open()) {
            use(r);
        } catch (E e) {
            log("}");
        } finally {
            close();
        }
        {
            plain();
        }
        list.forEach(item -> {
            print(item);
        });
        go(new Task() {
            { first(); }
            public void run() {
                act();
            }
        });
        return total;
    }
}
`;
test('the block of statements around a line, which a method, a class and a lambda are not', () => {
  const block = line => { const found = views.debugBlock(code, line); return found && [found.first, found.last]; };
  assert.deepEqual([7, 9, 11, 12].map(block), [[6, 13], [9, 10], [11, 12], [11, 12]], 'a loop has its head with it, a condition has not');
  assert.deepEqual([15, 19, 21, 24, 26, 28, 31].map(block), [[14, 16], [19, 20], [18, 22], [24, 25], [26, 27], [28, 29], [31, 32]]);
  assert.deepEqual([5, 6, 2, 3, 34, 37, 39, 42, 0, 400].map(block), Array(10).fill(undefined));
});

// A value as Code OSS has it.
const made = (name, value, type, children, evaluateName = name) => ({ name, value, type, evaluateName, hasChildren: !!children, async getChildren() { return children ?? []; }, presentationHint: { attributes: [`rocketbrain:${type}`] } });
const item = (price, evaluateName = 'item') => made('item', 'Item@56 "apple"', 'shop.Item', [made('LIMIT', '9', 'int', undefined, `${evaluateName}.LIMIT`), made('price', String(price), 'int', undefined, `${evaluateName}.price`), made('runs', '1', 'int', undefined, `${evaluateName}.runs`), made('base', 'null', 'null', undefined, `${evaluateName}.base`), made('name', '"apple"', 'java.lang.String', undefined, `${evaluateName}.name`)], evaluateName);
const itemClass = ['class shop.Thing [private static int shop.Item.runs, static final int shop.Item.LIMIT, private java.lang.String shop.Item.name, private int shop.Item.price]', 'class java.lang.Object [protected java.lang.Object shop.Thing.base]'];
function look(dataViews = {}, { answers = {}, more = {}, muted = false, about = {} } = {}) {
  const asked = [], session = { async evaluate(text, frameId, context) { asked.push(text); assert.deepEqual([frameId, context], [7, 'clipboard']); const found = answers[text] ?? (/getDeclaredFields\(\)\)$/u.test(text) ? itemClass[(text.split('getSuperclass').length - 2) / 2] : undefined); if (found === undefined) throw Error(text); return { body: { result: `"${found}"` } }; } };
  const expression = name => ({ name, value: 'not available', available: false, async evaluate() { asked.push(name); const found = answers[name]; if (found) Object.assign(this, { value: found, type: 'int', available: true }); } });
  const by = views.createDebugLook(views.readDebugViews(settings(dataViews, more), muted), session, { frameId: 7, range: { startLineNumber: 12 } }, true, expression); Object.assign(by.about, about);
  const rows = async value => (await by.rows(value, await value.getChildren())).map(row => row.note ?? `${row.icon ? `[${row.icon}] ` : ''}${row.label}${row.declared ? `: ${row.declared}` : ''} = ${row.expression.value}`);
  return { by, asked, rows };
}

test('fields stand in the order of the class, those of its parent after them, with their declared types and the static ones first', async () => {
  // The engine leaves static fields out unless they are asked for.
  const plain = made('item', 'Item@56', 'shop.Item', (await item(3).getChildren()).filter(child => !/LIMIT|runs/u.test(child.name)));
  assert.deepEqual(await look().rows(plain), ['name = "apple"', 'price = 3', 'base = null']);
  assert.deepEqual(await look({ staticFields: true }).rows(item(3)), ['[static] runs = 1', 'name = "apple"', 'price = 3', 'base = null']);
  assert.deepEqual(await look({ staticFields: true, staticFinalFields: true, declaredType: true }).rows(item(3)), ['[static] runs: int = 1', '[static] LIMIT: int = 9', 'name: String = "apple"', 'price: int = 3', 'base: Object = null']);
  assert.deepEqual(await look({ declaredType: true, qualifiedNames: true }).rows(plain), ['name: java.lang.String = "apple"', 'price: int = 3', 'base: java.lang.Object = null']);
  assert.deepEqual(await look({}, { more: { [views.debugSortSetting]: true } }).rows(plain), ['base = null', 'name = "apple"', 'price = 3']);
  // The class is asked about once.
  const twice = look(); await twice.rows(plain); await twice.rows(plain); assert.equal(twice.asked.length, 2, twice.asked.join('\n'));
  assert.equal(twice.asked[1], 'item.getClass().getSuperclass().getSuperclass() + " " + java.util.Arrays.toString(item.getClass().getSuperclass().getDeclaredFields())');
});

test('elements that are null are left out with a note, and what a class caught has the names of the variables', async () => {
  const list = made('list', 'ArrayList@19 size=3', 'java.util.ArrayList', [made('0', '"a"', 'java.lang.String'), made('1', 'null', 'null'), made('2', '"c"', 'java.lang.String')]);
  assert.deepEqual([await look().rows(list), await look({ hideNulls: false }).rows(list)], [['Not showing null elements', '0 = "a"', '2 = "c"'], ['0 = "a"', '1 = null', '2 = "c"']]);
  const chunks = made('big', 'int[250]@4', 'int[]', [made('[0..99]', '', '', []), made('[100..199]', '', '', [])]); assert.deepEqual(await look().rows(chunks), ['[0..99] = ', '[100..199] = ']);
  const task = made('task', 'Main$1@13', 'shop.Main$1', [made('this$0', 'Main@16', 'shop.Main'), made('val$big', '65535', 'long')]), none = made('plain', 'Object@22', 'java.lang.Object', [made('Class has no fields', '', undefined)]);
  assert.deepEqual([await look().rows(task), await look({ valFieldsAsLocals: false }).rows(task), await look({ syntheticFields: false }).rows(task), await look().rows(none)], [['this$0 = Main@16', 'big = 65535'], ['this$0 = Main@16', 'val$big = 65535'], ['No fields to display'], ['No fields to display']]);
  // In a method of that class they are variables, and `this` has them no more.
  const about = { that: task, info: { type: 'shop.Main$1', static: false, fields: [] } }, inside = look({}, { about });
  assert.deepEqual([(await inside.by.caught()).map(row => row.label), await inside.rows(task)], [['big'], ['this$0 = Main@16']]);
  assert.deepEqual([await look({ valFieldsAsLocals: false }, { about }).by.caught(), await look({ syntheticFields: false }, { about }).by.caught()], [[], []]);
});

test('a renderer of a class writes its own text and rows, a class level watch is one, and muted there is none', async () => {
  const answers = { 'String.valueOf(((shop.Item)item).price)': '3', '((shop.Item)item).price * 2': '6', '(Object) (other) instanceof shop.Item': 'true', 'String.valueOf(((shop.Pear)other).price)': '9' }, renderer = { name: 'Item', type: 'shop.Item', label: 'price', children: [{ expression: 'price * 2' }, { name: 'bad', expression: 'nothing' }], appendDefault: true }, more = { [views.debugRenderersSetting]: [renderer] };
  const shown = async (options, value = item(3)) => { const { type, text } = await options.by.shown(value); return `${type ?? ''} ${text}`; };
  assert.deepEqual([await shown(look({}, { answers, more })), await shown(look({}, { answers, more: { [views.debugRenderersSetting]: [{ ...renderer, showType: false }] } })), await shown(look({}, { answers, more, muted: true })), await shown(look({}, { answers, more: { [views.debugRenderersSetting]: [{ ...renderer, enabled: false }] } }))], ['Item@56 3', ' 3', 'Item@56 "apple"', 'Item@56 "apple"']);
  assert.equal(await shown(look({}, { answers: { ...answers, 'other.getClass().getSuperclass() + " " + java.util.Arrays.toString(other.getClass().getDeclaredFields())': itemClass[0] }, more }), made('other', 'Pear@9', 'shop.Pear', [], 'other')), 'Pear@9 9', 'also for a subclass');
  const plain = made('item', 'Item@56 "apple"', 'shop.Item', [made('price', '3', 'int')]);
  assert.deepEqual([await look({}, { answers, more }).rows(plain), await look({}, { answers, more: { [views.debugRenderersSetting]: [{ ...renderer, appendDefault: false }] } }).rows(plain), await look({}, { answers, more, muted: true }).rows(plain)],
    [['[watch] price * 2 = 6', '[watch] bad = not available', 'price = 3'], ['[watch] price * 2 = 6', '[watch] bad = not available'], ['price = 3']]);
  // What is kept of them.
  const first = views.addClassWatch(undefined, 'shop.Item', 'price'); assert.deepEqual(JSON.parse(JSON.stringify(first)), [{ name: 'shop.Item', type: 'shop.Item', children: [{ expression: 'price' }], appendDefault: true }]);
  const second = views.addClassWatch(first, 'shop.Item', 'name'), kept = views.readDebugRenderers(second); assert.deepEqual(kept.map(entry => entry.children.map(row => row.expression)), [['price', 'name']]);
  assert.deepEqual(views.changeClassWatch(second, kept[0], 1, 'name + 1')[0].children.map(row => row.expression), ['price', 'name + 1']);
  const last = views.changeClassWatch(second, kept[0], 0); assert.deepEqual([last[0].children.map(row => row.expression), views.changeClassWatch(last, views.readDebugRenderers(last)[0], 0)], [['name'], []], 'with its last expression the renderer goes');
  assert.deepEqual(views.addClassWatch([{ type: 'shop.Item', label: 'price' }], 'shop.Item', 'name').map(entry => [entry.label, entry.children.length, entry.appendDefault]), [['price', 1, true]], 'a renderer that is there takes it');
});

test('the text of chosen classes, of collections without their view, and of boxed numbers', async () => {
  const listed = { more: { [views.debugTextsSetting]: 'listed' }, answers: { 'String.valueOf(a)': 'text a', '(Object) (b) instanceof shop.Item': 'false', '(Object) (b) instanceof shop.Base': 'true', 'String.valueOf(b)': 'text b' } }, shown = async (options, value) => (await options.by.shown(value)).text;
  const one = made('a', 'Item@1', 'shop.Item', []), two = made('b', 'Other@2', 'demo.Other', []);
  assert.deepEqual([await shown(look({ toStringClasses: ['shop.Item'] }, listed), one), await shown(look({ toStringClasses: ['shop.Item'] }, listed), two), await shown(look({ toStringClasses: ['shop.Item', 'shop.Base'] }, listed), two), await shown(look({ toStringClasses: ['shop.*'] }, listed), one), await shown(look({ toStringClasses: ['shop.Item'], toStringView: false }, listed), one)], ['"text a"', '', '"text b"', '"text a"', '']);
  assert.equal(await shown(look({ collectionView: false }, { answers: { 'String.valueOf(list)': '[a, b]' } }), made('list', 'ArrayList@19 null', 'java.util.ArrayList', [])), '"[a, b]"');
  assert.equal(await shown(look({ toStringView: false }), made('n', 'Integer@21', 'java.lang.Integer', [made('value', '255', 'int')])), '255');
});

test('the full name of a type goes along as a mark, and is shown when it is asked for', () => {
  const answer = (command, body, full = false) => tellTypes({ type: 'response', command, success: true, body }, full).body, mark = ['rocketbrain:java.lang.Integer'];
  const variables = [{ name: 'n', value: 'java.lang.Integer@21 "255"', type: 'java.lang.Integer', presentationHint: { lazy: true, attributes: ['x'] } }, { name: 'words', value: 'java.lang.String[3]@18', type: 'java.lang.String[]' }, { name: 'a', value: '3', type: 'int' }, { name: 'size (java.util.ArrayList)', value: '3', type: 'int', evaluateName: 'list.size' }, { name: 'elementData', value: 'null', type: 'null', evaluateName: 'list[elementData]' }];
  const short = answer('variables', { variables }).variables, full = answer('variables', { variables }, true).variables;
  assert.deepEqual([short[0], full[0]], [{ name: 'n', value: 'Integer@21 "255"', type: 'Integer', presentationHint: { lazy: true, attributes: ['x', ...mark] } }, { ...variables[0], presentationHint: { lazy: true, attributes: ['x', ...mark] } }]);
  assert.deepEqual([short[1].value, short[1].type, short[2], short[4].evaluateName, views.debugFullType(short[1])], ['String[3]@18', 'String[]', variables[2], 'list.elementData', 'java.lang.String[]']);
  assert.deepEqual([answer('evaluate', { result: 'java.lang.Integer@21 "255"', type: 'java.lang.Integer' }).result, answer('setVariable', { value: 'java.lang.Integer@21', type: 'java.lang.Integer' }).value], ['Integer@21 "255"', 'Integer@21']);
  // A text that only looks like it stays.
  assert.equal(answer('evaluate', { result: '"java.lang.Integer@21"', type: 'java.lang.String' }).result, '"java.lang.Integer@21"');
  const failed = { type: 'response', command: 'variables', success: false }; assert.equal(tellTypes(failed), failed);
});

test('a block is left by steps over its lines, and the client sees one step', () => {
  const sent = [], asked = [], given = []; let block;
  const start = () => { sent.length = asked.length = given.length = 0; block = new BlockStep({ write: message => asked.push(message), send: message => sent.push(message), deliver: message => given.push(message), stops: () => 'stops' }); block.start({ seq: 5, command: STEP_OUT_OF_BLOCK, arguments: { threadId: 1, first: 6, last: 9 } }); };
  const answer = (body, success = true) => { const { seq, command } = asked.at(-1); assert.equal(block.take({ type: 'response', request_seq: seq, command, success, body }), true); }, stand = (line, totalFrames = 3, name = 'Main.sum(int)') => ({ totalFrames, stackFrames: [{ id: 1, name, line }] });
  const stop = (reason = 'step', threadId = 1) => block.take({ type: 'event', event: 'stopped', body: { reason, threadId } });
  start(); assert.equal(asked.at(-1).command, 'stackTrace'); answer(stand(7));
  assert.deepEqual(sent.map(message => message.event ?? [message.command, message.success]), [[STEP_OUT_OF_BLOCK, true], 'continued']);
  assert.deepEqual([asked.at(-1).command, asked.at(-1).arguments], ['next', { threadId: 1, rocketbrainStops: 'stops' }]); answer();
  assert.equal(block.take({ type: 'event', event: 'continued', body: {} }), true);
  // Inside of the block, also at a breakpoint and at the head of the loop, it goes on.
  for (const [reason, line] of [['step', 8], ['breakpoint', 7], ['step', 6]]) { assert.equal(stop(reason), true); answer(stand(line)); assert.equal(asked.at(-1).command, 'next'); answer(); }
  assert.equal(stop(), true); answer(stand(10)); assert.deepEqual([given.map(message => message.event), block.active], [['stopped'], undefined]); assert.equal(stop(), false, 'the next stop is none of its own');
  // In a method that is called from the block a breakpoint counts, as an exception and another thread do.
  start(); answer(stand(7)); answer(); stop('breakpoint'); answer(stand(7, 4, 'Main.other()')); assert.equal(given.length, 1);
  start(); answer(stand(7)); answer(); assert.deepEqual([stop('exception'), block.active], [false, undefined]);
  start(); answer(stand(7)); answer(); assert.deepEqual([stop('breakpoint', 2), block.active], [false, undefined]);
  // Pause stops it wherever it is, and the end of the program ends it.
  start(); answer(stand(7)); answer(); block.pause(); stop(); answer(stand(8)); assert.equal(given.length, 1);
  start(); answer(stand(7)); answer(); assert.deepEqual([block.take({ type: 'event', event: 'terminated' }), block.active], [false, undefined]);
  // It cannot begin, or cannot go on.
  start(); answer(undefined, false); assert.deepEqual([sent.map(message => message.success), block.active], [[false], undefined]);
  start(); answer(stand(7)); answer(undefined, false); assert.deepEqual(given.map(message => message.body.reason), ['step']);
  sent.length = 0; block.start({ seq: 6, command: STEP_OUT_OF_BLOCK, arguments: { threadId: 1, first: 9, last: 6 } }); assert.equal(sent[0].success, false);
});
