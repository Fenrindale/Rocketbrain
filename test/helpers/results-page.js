'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../../src/ui/results.js'), 'utf8');

/**
 * A page that takes whatever is asked of it and remembers what the script made: enough to read the whole of src/ui/results.js, to
 * hand it results and to press its buttons and keys. It has no layout and draws nothing. `posted` takes what the page sends.
 */
function page(body, posted = () => {}) {
  const known = new Set(vm.runInNewContext('Object.getOwnPropertyNames(globalThis)')), made = [], heard = [];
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
    const self = { tagName: tag.toUpperCase(), space, style: {}, dataset: {}, attributes: {}, children: [], listeners: {} }, classes = new Set();
    const node = loose({ ...self, setAttribute(name, value) { self.attributes[name] = String(value); }, getAttribute: name => self.attributes[name] ?? null, removeAttribute(name) { delete self.attributes[name]; },
      append(...nodes) { self.children.push(...nodes); }, prepend(...nodes) { self.children.unshift(...nodes); }, replaceChildren(...nodes) { self.children.splice(0, Infinity, ...nodes); },
      classList: { add(...names) { for (const name of names) classes.add(name); }, remove(...names) { for (const name of names) classes.delete(name); }, contains: name => classes.has(name), toggle(name, on = !classes.has(name)) { classes[on ? 'add' : 'delete'](name); return on; } },
      setSelectionRange(start, end) { node.selectionStart = start; node.selectionEnd = end; },
      addEventListener(type, listener) { (self.listeners[type] ??= []).push(listener); }, getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }), contains: other => self.children.includes(other) });
    // The parts of a table.
    const part = (name, tag) => { node[name] = () => { const made = element(tag); made.parentElement = node; self.children.push(made); return made; }; };
    if (tag === 'table') { part('createTHead', 'thead'); part('createTBody', 'tbody'); }
    if (tag === 'table' || tag === 'thead' || tag === 'tbody') part('insertRow', 'tr');
    if (tag === 'tr') { node.cells = self.children; part('insertCell', 'td'); }
    made.push(node);
    return node;
  };
  const ids = new Map(), document = loose({ body: loose({ dataset: body }), createElement: tag => element(tag), createElementNS: (space, tag) => element(tag, space),
    getElementById(id) { if (!ids.has(id)) { ids.set(id, element('div')); ids.get(id).id = id; } return ids.get(id); }, querySelectorAll: () => [], querySelector: () => element('div'), addEventListener() {} });
  const given = { document, window: loose({ addEventListener(type, listener) { if (type === 'message') heard.push(listener); } }), console, TextEncoder, TextDecoder, structuredClone, performance, URL,
    acquireVsCodeApi: () => ({ postMessage: message => { posted(structuredClone(message)); }, getState: () => undefined, setState() {} }),
    setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, queueMicrotask() {}, innerWidth: 1200, innerHeight: 800 };
  const scope = new Proxy({}, { has: (_target, key) => typeof key === 'string' && !known.has(key), get: (_target, key) => typeof key === 'symbol' ? undefined : Object.hasOwn(given, key) ? given[key] : (given[key] = loose()) });
  vm.runInNewContext(`with (scope) { (function () { ${source}\n})(); }`, { scope }, { timeout: 20000 });
  return { made, document, byId: id => made.find(node => node.id === id || node.attributes.id === id), receive(data) { for (const listener of heard) listener({ data }); } };
}

/** The page with the results of a host, as the panel shows them. `surface` is the attributes of its body. */
function pageOn(host, surface = { resultSurface: 'output' }) {
  let answer, shown, pending = Promise.resolve();
  const sent = [];
  host.resolveWebviewView({ visible: true, show() {}, onDidDispose() {}, webview: { html: '', cspSource: 'https://rocketbrain.test', asWebviewUri: uri => String(uri),
    onDidReceiveMessage: handler => { answer = handler; return { dispose() {} }; }, postMessage: async data => { shown?.receive(structuredClone(data)); return true; } } });
  shown = page(surface, message => { sent.push(message); pending = pending.then(() => answer(message)); });
  const settled = async () => { for (let before; before !== pending;) { before = pending; await before; } };
  const button = id => shown.byId(id) ?? shown.document.getElementById(id);
  return { ...shown, sent, settled, button,
    /** Presses a button that is on; answers what the page asked of its host for it. */
    async press(id) { assert.notEqual(button(id).disabled, true, `${id} is off`); const from = sent.length; button(id).onclick(); await settled(); return sent.slice(from); },
    /** Opens the menu of a button and takes the row with that text. */
    async choose(id, text) {
      await this.press(id);
      const from = sent.length, row = shown.made.findLast(node => node.tagName === 'BUTTON' && (node.textContent === text || node.children.some(child => child.textContent === text)));
      assert.ok(row, text); assert.notEqual(row.disabled, true, text);
      row.onclick(); await settled();
      return sent.slice(from);
    } };
}

module.exports = { page, pageOn };
