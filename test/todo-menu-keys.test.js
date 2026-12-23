'use strict';

// The menus of the TODO page with the keyboard. The page's own script runs here on elements that know no more than it needs.

const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const { webviewHtml } = require('../src/db/todo-webview');

class Element {
  constructor(page, id = '') { Object.assign(this, { page, id, children: [], attributes: {}, listeners: {}, style: {}, dataset: {}, className: '', hidden: false, parent: null }); }
  get classList() { return { add: name => { this.className += ' ' + name; }, toggle() {} }; }
  setAttribute(name, value) { this.attributes[name] = value; }
  append(...items) { for (const item of items) if (item) { item.parent = this; this.children.push(item); } }
  // An element that leaves the page while it has the focus leaves it to the body, as in a browser.
  replaceChildren(...items) { const { document, body } = this.page; if (document.activeElement !== this && this.contains(document.activeElement)) document.activeElement = body; for (const child of this.children) child.parent = null; this.children = []; this.append(...items); }
  contains(other) { for (let at = other; at; at = at.parent) if (at === this) return true; return false; }
  // The page asks for the rows of a menu that are on, and for the selected row of the tree.
  querySelectorAll(selector) { return selector.startsWith('.menu-item') ? this.children.filter(child => child.className.startsWith('menu-item') && child.attributes['aria-disabled'] !== 'true') : []; }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  getBoundingClientRect() { return { left: 4, top: 30, bottom: 56 }; }
  addEventListener(type, listener) { (this.listeners[type] ??= []).push(listener); }
  focus() { this.page.document.activeElement = this; }
  click() { for (const listener of this.listeners.click ?? []) listener({ stopPropagation() {} }); }
}
function todoPage() {
  const html = webviewHtml({ cspSource: 'page:' }), page = {}, held = new Map(), sent = [], body = page.body = new Element(page), window = new Element(page), root = new Element(page);
  const document = page.document = Object.assign(root, { activeElement: body, getElementById: id => { if (!held.has(id)) { const element = new Element(page, id); element.hidden = new RegExp(`id="${id}"[^>]* hidden>`).test(html); body.append(element); held.set(id, element); } return held.get(id); },
    createElement: () => { const element = new Element(page); Object.defineProperty(element, 'innerHTML', { set() { element.append(new Element(page)); } }); return element; }, createTextNode: () => new Element(page) });
  root.append(body); window.append(root);
  const script = html.match(/<script nonce="[^"]+">([\s\S]*)<\/script>/u)[1];
  vm.runInNewContext(script, { document, window, innerWidth: 900, innerHeight: 400, CSS: {}, acquireVsCodeApi: () => ({ postMessage: message => sent.push(message) }) });
  // A key goes up from the element with the focus. The frame of the page listens on the window and hands on every key it hears there.
  const press = key => {
    const event = { key, code: key, target: document.activeElement, defaultPrevented: false, stopped: false, preventDefault() { event.defaultPrevented = true; }, stopPropagation() { event.stopped = true; } };
    for (let at = event.target; at && !event.stopped; at = at.parent) for (const listener of at.listeners.keydown ?? []) listener(event);
    return { handedOn: !event.stopped, taken: event.defaultPrevented };
  };
  return { document, press, sent, menu: document.getElementById('menu'), tree: document.getElementById('tree'), open: id => document.getElementById(id).click() };
}

test('Escape closes a menu of the TODO window and nothing else', () => {
  const page = todoPage();
  for (const button of ['filter', 'options']) for (const key of ['Escape', 'Tab']) {
    page.open(button); assert.equal(page.menu.hidden, false); assert.equal(page.menu.contains(page.document.activeElement), true);
    assert.deepEqual(page.press(key), { handedOn: false, taken: true }, `${key}: the main window would give the editor the focus`);
    assert.equal(page.menu.hidden, true); assert.equal(page.document.activeElement.id, button, 'the button has the focus again');
  }
  // The menu of a row gives the focus back to the tree, where the arrows go on.
  page.tree.focus(); page.press('ContextMenu'); assert.equal(page.menu.hidden, false); page.press('Escape'); assert.equal(page.document.activeElement, page.tree);
  // Without a menu Escape is the way from the tree to the editor, which the main window goes.
  page.tree.focus(); assert.deepEqual(page.press('Escape'), { handedOn: true, taken: false });
});

test('the arrows and Enter choose a row of a menu of the TODO window', () => {
  const page = todoPage(); page.open('options');
  const first = page.document.activeElement; page.press('ArrowDown'); assert.notEqual(page.document.activeElement, first); page.press('ArrowUp'); assert.equal(page.document.activeElement, first);
  page.sent.splice(0); page.press('Enter');
  assert.deepEqual(JSON.parse(JSON.stringify(page.sent)), [{ type: 'singleClick', value: true }]); assert.equal(page.menu.hidden, true); assert.equal(page.document.activeElement.id, 'options');
});
