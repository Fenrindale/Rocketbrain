'use strict';

// The WHERE and ORDER BY fields of a table, and the drawings of the toolbar buttons. The page itself needs a browser; what it reckons
// with stands between marks in src/ui/results.js and is run here as it is written there.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fieldChoices } = require('../src/live-table');

const source = fs.readFileSync(path.join(__dirname, '../src/ui/results.js'), 'utf8');
function part(name, gives) {
  const from = source.indexOf(`// BEGIN ${name}.`), to = source.indexOf(`// END ${name}`);
  assert.ok(from > 0 && to > from, name);
  return new Function(`'use strict';\n${source.slice(from, to)}\nreturn ${gives};`)();
}
const { pieces, pairAt, wordAt, choose, accept } = part('table query field', 'queryField');
const { toolShapes, drawnSign } = part('toolbar icons', '{ toolShapes, drawnSign }');
const kinds = text => pieces(text).filter(piece => piece.kind !== 'space').map(piece => [text.slice(piece.start, piece.end), piece.kind]);

test('a line of SQL is cut into the pieces that have a colour', () => {
  assert.deepEqual(kinds("label like 'it''s (' and n >= 1.5e3 -- why"), [['label', 'word'], ['like', 'keyword'], ["'it''s ('", 'string'], ['and', 'keyword'], ['n', 'word'], ['>', 'sign'], ['=', 'sign'], ['1.5e3', 'number'], ['-- why', 'comment']]);
  assert.deepEqual(kinds('`a b` = "c" /* x */ or f(t.n, 0x1F) is NULL'), [['`a b`', 'name'], ['=', 'sign'], ['"c"', 'name'], ['/* x */', 'comment'], ['or', 'keyword'], ['f', 'word'], ['(', 'bracket'], ['t', 'word'], ['.', 'sign'], ['n', 'word'],
    [',', 'sign'], ['0x1F', 'number'], [')', 'bracket'], ['is', 'keyword'], ['NULL', 'keyword']]);
  // What is not closed yet reaches to the end, and every character belongs to one piece.
  for (const text of ["n = 'open", 'n /* open', '', '가격 > 3', '((', "a = '' or b = ''''"]) {
    const list = pieces(text);
    assert.equal(list.map(piece => text.slice(piece.start, piece.end)).join(''), text);
    assert.ok(list.every((piece, at) => piece.start === (list[at - 1]?.end ?? 0) && piece.end > piece.start));
  }
  assert.deepEqual(kinds("n = 'open"), [['n', 'word'], ['=', 'sign'], ["'open", 'string']]);
  assert.deepEqual(kinds('가격 > 3'), [['가격', 'word'], ['>', 'sign'], ['3', 'number']]);
});

test('the bracket at the caret finds its partner, past brackets in texts and comments', () => {
  const text = "f(a, g(')'), [b]) /* ( */";
  assert.deepEqual(pairAt(text, 2), [1, 16]);
  assert.deepEqual(pairAt(text, 1), [1, 16]);
  assert.deepEqual(pairAt(text, 17), [1, 16]);
  assert.deepEqual(pairAt(text, 7), [6, 10]);
  assert.deepEqual(pairAt(text, 11), [6, 10]);
  assert.deepEqual(pairAt(text, 13), [13, 15]);
  assert.equal(pairAt(text, 9), undefined);
  assert.equal(pairAt(text, 4), undefined);
  assert.equal(pairAt('(a', 1), undefined);
  assert.equal(pairAt('a)', 2), undefined);
  assert.equal(pairAt('(]', 1), undefined);
  // Between two brackets the one before the caret counts.
  assert.deepEqual(pairAt('(a)(b)', 3), [0, 2]);
});

test('the list opens for a word that is typed, not in a text, a comment or a number', () => {
  assert.deepEqual(wordAt('n > 1 and la', 12), { from: 10, to: 12, typed: 'la' });
  assert.deepEqual(wordAt('label = 1', 3), { from: 0, to: 5, typed: 'lab' });
  assert.deepEqual(wordAt('n > 1 an', 8), { from: 6, to: 8, typed: 'an' });
  for (const [text, caret] of [["n = 'la", 7], ['n -- la', 7], ['n > 12', 6], ['n > 1 ', 6], ['label', 0], ['`la', 3], ['', 0]]) assert.equal(wordAt(text, caret), undefined, text);
});

test('the choices are those of a console: columns first, then functions and keywords; the typed letters choose among them', () => {
  const { where, order } = fieldChoices('sqlite', [{ name: 'id', type: 'integer', primaryKey: true }, { name: 'label', type: 'text' }, { name: 'last seen', type: 'text' }]);
  assert.deepEqual(choose(where, 'l').slice(0, 2).map(item => [item.label, item.tail, item.type, item.kind]), [['label', ' (t)', 'text', 'column'], ['last seen', ' (t)', 'text', 'column']]);
  const begun = choose(where, 'l').filter(item => /^l/iu.test(item.label)).map(item => item.kind);
  assert.deepEqual([...new Set(begun)], ['column', 'function', 'keyword']);
  assert.deepEqual(begun, [...begun].sort((a, b) => ['column', 'function', 'keyword'].indexOf(a) - ['column', 'function', 'keyword'].indexOf(b)));
  assert.deepEqual(choose(where, 'LIK').map(item => item.label), ['like', 'likelihood', 'likely', 'LIKE', 'unlikely']);
  assert.equal(choose(where, 'i')[0].key, true);
  // Those that begin with the letters stand before those that only hold them.
  assert.deepEqual(choose(where, 'abe').map(item => item.label), ['label']);
  assert.deepEqual(choose(order, 'des').map(item => item.label), ['DESC']);
  assert.deepEqual(choose(where, 'zzz'), []);
  assert.equal(choose(where, 'a', 7).length, 7);
});

test('a choice is written over the typed word; the caret goes between the brackets of a function', () => {
  const { where } = fieldChoices('mysql', [{ name: 'id', type: 'int' }, { name: 'last seen', type: 'datetime' }]);
  const pick = (text, caret, label, whole = false) => { const word = wordAt(text, caret); return accept(text, word.from, whole ? word.to : caret, choose(where, word.typed).find(item => item.label === label)); };
  assert.deepEqual(pick('n > 1 and la', 12, 'last seen'), { text: 'n > 1 and `last seen`', caret: 21 });
  assert.deepEqual(pick('ab = 1', 2, 'abs'), { text: 'abs() = 1', caret: 4 });
  // Enter keeps what stands behind the caret, Tab takes the rest of the word away.
  assert.deepEqual(pick('idx = 1', 2, 'id'), { text: 'idx = 1', caret: 2 });
  assert.deepEqual(pick('idx = 1', 2, 'id', true), { text: 'id = 1', caret: 2 });
  assert.deepEqual(pick('id is n', 7, 'NULL'), { text: 'id is NULL', caret: 10 });
});

test('every sign of a toolbar button has a drawing, and no button is given a character any more', () => {
  // The signs the page passes when it makes its buttons.
  const passed = [...source.matchAll(/\b(?:tool|move)\((?:[a-zA-Z]+, )?'[a-z-]+', '[^']+', '([^']+)'/gu)].map(match => match[1]);
  const signs = passed.filter(sign => sign.length === 1);
  assert.ok(signs.length > 35);
  for (const sign of [...signs, '≡', '×', '↗', '⌫']) assert.ok(Object.hasOwn(toolShapes, sign), `no drawing for ${sign}`);
  // Words stay words: Tx: Auto, DDL, the name of the extractor.
  assert.deepEqual(passed.filter(sign => sign.length > 1 && !Object.hasOwn(toolShapes, sign)).sort(), ['CSV ▾', 'DDL', 'Tx', 'Tx: Auto', 'ƒx']);
  assert.equal(/\.dataset\.icon = '[^']'/u.test(source), false);
  for (const [sign, [strokes, filled]] of Object.entries(toolShapes)) {
    assert.ok(strokes || filled, sign);
    for (const shape of [strokes, filled].filter(Boolean)) {
      assert.match(shape, /^M[\d. MLHVASZmlhvasz-]+$/u, sign);
      // Every number stays on the square of 16.
      assert.ok(shape.match(/\d+(?:\.\d+)?/gu).every(number => Number(number) <= 16), sign);
    }
  }
  const made = [], page = { createElementNS: (space, name) => { const element = { space, name, attributes: {}, children: [], setAttribute(key, value) { this.attributes[key] = value; }, append(child) { this.children.push(child); } }; made.push(element); return element; } };
  const eye = drawnSign(page, '◉');
  assert.deepEqual([eye.name, eye.space, eye.attributes.viewBox, eye.attributes['aria-hidden'], eye.children.map(child => [child.attributes.fill, child.attributes.stroke])], ['svg', 'http://www.w3.org/2000/svg', '0 0 16 16', 'true', [['none', 'currentColor'], ['currentColor', undefined]]]);
  assert.deepEqual(drawnSign(page, '■').children.map(child => child.attributes.fill), ['currentColor']);
  assert.equal(drawnSign(page, 'DDL'), undefined);
  assert.equal(drawnSign(page, 'constructor'), undefined);
});

// A page that takes whatever is asked of it and remembers what the script made: enough to read the whole file as the tab of a
// table does, and to press keys in the two fields. It has no layout and draws nothing.
function page(body) {
  const vm = require('node:vm'), known = new Set(vm.runInNewContext('Object.getOwnPropertyNames(globalThis)')), made = [];
  const loose = (seed = {}) => {
    const kept = new Map(Object.entries(seed));
    const node = new Proxy(function () {}, {
      get(_target, key) {
        if (key === Symbol.toPrimitive) return () => '';
        if (key === Symbol.iterator) return function* () {};
        if (typeof key === 'symbol' || key === 'then' || key === 'toJSON') return undefined;
        if (!kept.has(key)) kept.set(key, loose());
        return kept.get(key);
      },
      set(_target, key, value) { kept.set(key, value); return true; },
      has: () => true, apply: () => loose(), construct: () => loose()
    });
    return node;
  };
  const element = (tag, space) => {
    const self = { tagName: tag.toUpperCase(), space, style: {}, dataset: {}, attributes: {}, children: [], listeners: {} };
    const node = loose({ ...self, setAttribute(name, value) { self.attributes[name] = String(value); }, getAttribute: name => self.attributes[name] ?? null, removeAttribute(name) { delete self.attributes[name]; },
      append(...nodes) { self.children.push(...nodes); }, prepend(...nodes) { self.children.unshift(...nodes); }, replaceChildren(...nodes) { self.children.splice(0, Infinity, ...nodes); },
      addEventListener(type, listener) { (self.listeners[type] ??= []).push(listener); }, getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }), contains: other => self.children.includes(other) });
    made.push(node);
    return node;
  };
  const ids = new Map(), document = loose({ body: loose({ dataset: body }), createElement: tag => element(tag), createElementNS: (space, tag) => element(tag, space),
    getElementById(id) { if (!ids.has(id)) { ids.set(id, element('div')); ids.get(id).id = id; } return ids.get(id); }, querySelectorAll: () => [], querySelector: () => element('div'), addEventListener() {} });
  const given = { document, window: loose({ addEventListener() {} }), console, TextEncoder, TextDecoder, structuredClone, performance, URL,
    setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, queueMicrotask() {}, innerWidth: 1200, innerHeight: 800 };
  const scope = new Proxy({}, { has: (_target, key) => typeof key === 'string' && !known.has(key), get: (_target, key) => typeof key === 'symbol' ? undefined : Object.hasOwn(given, key) ? given[key] : (given[key] = loose()) });
  vm.runInNewContext(`with (scope) { (function () { ${source}\n})(); }`, { scope }, { timeout: 20000 });
  return { made, document, byId: id => made.find(node => node.id === id || node.attributes.id === id) };
}

test('the script of the page is read to its end for a table tab, and its buttons are drawn', () => {
  const { made, byId } = page({ resultSurface: 'output', liveTable: 'true' });
  const drawn = made.filter(node => node.tagName === 'SVG');
  assert.ok(drawn.length >= 35, `${drawn.length} drawings`);
  assert.ok(drawn.every(node => node.space === 'http://www.w3.org/2000/svg' && node.children.length && node.children.every(child => child.tagName === 'PATH' && child.attributes.d)));
  // A button has its drawing and its tooltip, and no character any more; a word stays a word.
  const reload = byId('output-reload'), ddl = byId('output-ddl');
  assert.deepEqual([reload.children[0].tagName, reload.title, reload.attributes['aria-label'], reload.dataset.icon, reload.textContent], ['SVG', 'Reload Page', 'Reload Page', undefined, '']);
  assert.deepEqual([ddl.children.length, ddl.textContent, ddl.dataset.icon], [0, 'DDL', 'DDL']);
  for (const id of ['table-where-history', 'table-order-history', 'table-where-clear', 'table-order-clear', 'export', 'pin-result', 'side-panel-options', 'side-panel-hide']) assert.equal(byId(id).children[0]?.tagName, 'SVG', id);
  // The mode of SQL expressions keeps its two letters.
  assert.deepEqual([byId('side-panel-expression').children.length, byId('side-panel-expression').dataset.icon], [0, 'ƒx']);
  // The page of the results of a console has the same toolbar and no bar above its rows.
  const output = page({ resultSurface: 'output' });
  assert.equal(output.byId('output-reload').children[0].tagName, 'SVG');
  assert.equal(output.byId('table-where'), undefined);
});

test('a field of the bar draws its text in the colours of SQL and marks the pair of the bracket at the caret', () => {
  const { made, document, byId } = page({ resultSurface: 'output', liveTable: 'true' }), input = byId('table-where');
  assert.equal(input.style.color, 'transparent');
  for (const type of ['input', 'scroll', 'keyup', 'mouseup', 'focus', 'select', 'blur']) assert.equal(input.listeners[type]?.length, 1, type);
  const text = "n > 3 and label like 'x%' or f(n)";
  Object.assign(input, { value: text, selectionStart: text.length, selectionEnd: text.length, scrollLeft: 40 });
  document.activeElement = input;
  input.listeners.input[0]();
  // The letters stand in the element above the field, one piece each. WHERE is the first of the two fields.
  const shown = made.find(node => node.tagName === 'SPAN' && node.style.display === 'inline-block');
  const pieces = shown.children.map(span => [span.textContent, span.style.color ?? '', Boolean(span.style.outline)]).filter(([written]) => written.trim());
  const colour = name => pieces.find(([written]) => written === name)?.[1];
  assert.equal(pieces.map(([written]) => written).join(' '), "n > 3 and label like 'x%' or f ( n )");
  assert.ok(colour('and') && colour('and') === colour('like') && colour('and') === colour('or'));
  assert.ok(colour("'x%'") && colour('3') && new Set([colour('and'), colour("'x%'"), colour('3')]).size === 3);
  assert.deepEqual([colour('n'), colour('f'), colour('>')], ['', '', '']);
  assert.deepEqual(pieces.filter(([, , marked]) => marked).map(([written]) => written), ['(', ')']);
  assert.equal(shown.style.transform, 'translateX(-40px)');
  // A field with a text has its × and its name in the colour of a keyword; the name of an empty one is grey.
  const caption = made.find(node => node.tagName === 'LABEL' && node.htmlFor === 'table-where'), clear = byId('table-where-clear');
  assert.deepEqual([clear.hidden, caption.style.color], [false, '']);
  input.value = '';
  input.listeners.input[0]();
  assert.deepEqual([clear.hidden, caption.style.color], [true, 'var(--vscode-descriptionForeground)']);
  Object.assign(input, { value: text, selectionStart: text.length, selectionEnd: text.length });
  input.listeners.input[0]();
  // Away from the bracket nothing is marked, and without the focus neither.
  Object.assign(input, { selectionStart: 3, selectionEnd: 3 });
  input.listeners.keyup[0]({ key: 'ArrowLeft' });
  assert.equal(shown.children.some(span => span.style.outline), false);
});
