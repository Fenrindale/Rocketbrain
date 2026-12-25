'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');
const { storageKey, patchNativeToggleSources, patchNativeToggleCompiled } = require('../desktop/native-toggle-menus.cjs');

const source = {
  menubar: '\t\tthis._register(this.actionRunner.onWillRun(() => {\n\t\t\tthis.setUnfocusedState();\n\t\t}));' +
    '\n\tprivate hideMenubar(): void {',
  menu: '\tprivate focusItemByElement(element: HTMLElement) {' +
    '\n\tprotected override updateChecked(): void {' +
    '\n\topen(selectFirst?: boolean): void {',
  actions: '\treadonly checked?: boolean;\n\n\tconstructor(\n\t\titem: ICommandAction,' +
    '\n\t\tthis.enabled = !item.precondition || contextKeyService.contextMatchesRules(item.precondition);\n\t\tthis.checked = undefined;' +
    '\n\trun(...args: unknown[]): Promise<void> {\n\t\tlet runArgs: unknown[] = [];',
};

test('native menubar patch keeps only checked actions open and refreshes nested check rows', () => {
  const patched = patchNativeToggleSources(source);
  assert.match(patched.menubar, /onWillRun\(e => \{\s*if \(!this\.keepRocketbrainToggleMenuOpen\(e\.action\)\) this\.setUnfocusedState\(\)/);
  assert.match(patched.menubar, /onDidRun\(e => \{\s*if \(this\.keepRocketbrainToggleMenuOpen\(e\.action\)\) this\.focusedMenu\?\.widget\?\.refreshCheckedItems\(\)/);
  assert.match(patched.menu, /item\.refreshCheckedState\(\)/);
  assert.match(patched.menu, /this\.mysubmenu\?\.refreshCheckedItems\(\)/);
  assert.match(patched.actions, /this\.checked = this\.rocketbrainCheckState\(\)/);
  assert.throws(() => patchNativeToggleSources(patched), /insertion point/);

  const method = patched.menubar.match(/private keepRocketbrainToggleMenuOpen\(action: IAction\): boolean \{[\s\S]*?\n\t\}/)?.[0];
  assert.ok(method);
  const js = transformSync(`class Harness { ${method} }\nHarness`, { loader: 'ts' }).code;
  const storage = new Map();
  const harness = vm.runInNewContext(js, { window: { localStorage: {
    getItem: key => storage.get(key) ?? null,
  } } });
  const instance = new harness();
  assert.equal(instance.keepRocketbrainToggleMenuOpen({ checked: false }), false,
    'the previous close-on-selection default remains');
  storage.set(storageKey, 'true');
  assert.equal(instance.keepRocketbrainToggleMenuOpen({ checked: false }), true);
  assert.equal(instance.keepRocketbrainToggleMenuOpen({ checked: true }), true);
  assert.equal(instance.keepRocketbrainToggleMenuOpen({ checked: undefined }), false,
    'ordinary navigation and command rows still close');
  storage.set(storageKey, 'false');
  assert.equal(instance.keepRocketbrainToggleMenuOpen({ checked: true }), false);
  const inaccessibleStorage = vm.runInNewContext(js, { window: { localStorage: {
    getItem() { throw new Error('storage denied'); },
  } } });
  assert.equal(new inaccessibleStorage().keepRocketbrainToggleMenuOpen({ checked: true }), false);

  const listeners = patched.menubar.match(/this\._register\(this\.actionRunner\.onWillRun\(e => \{[\s\S]*?this\._register\(this\.actionRunner\.onDidRun\(e => \{[\s\S]*?\}\)\);/)?.[0];
  assert.ok(listeners);
  const lifecycle = transformSync(`class Lifecycle {
    constructor(actionRunner) {
      this.actionRunner = actionRunner;
      this.closed = 0;
      this.refreshed = 0;
      this.focusedMenu = { widget: { refreshCheckedItems: () => ++this.refreshed } };
      ${listeners}
    }
    _register(value) { return value; }
    setUnfocusedState() { ++this.closed; }
    ${method}
  }
  Lifecycle`, { loader: 'ts' }).code;
  const callbacks = {};
  const runner = { onWillRun(callback) { callbacks.will = callback; },
    onDidRun(callback) { callbacks.did = callback; } };
  storage.set(storageKey, 'true');
  const Lifecycle = vm.runInNewContext(lifecycle, { window: { localStorage: {
    getItem: key => storage.get(key) ?? null,
  } } });
  const state = new Lifecycle(runner);
  callbacks.will({ action: { checked: false } });
  callbacks.did({ action: { checked: false } });
  assert.deepEqual([state.closed, state.refreshed], [0, 1], 'checked selection stays open and repaints');
  // A menu that closed while the command ran leaves its title only.
  const { widget } = state.focusedMenu; state.focusedMenu = { index: 1 };
  callbacks.did({ action: { checked: true } }); state.focusedMenu = { widget };
  callbacks.will({ action: { checked: undefined } });
  callbacks.did({ action: { checked: undefined } });
  assert.deepEqual([state.closed, state.refreshed], [1, 1], 'normal action closes without repaint');
  storage.delete(storageKey);
  callbacks.will({ action: { checked: true } });
  assert.equal(state.closed, 2, 'the saved default closes native checked menus');
});

test('compiled Code OSS transform carries the same native menu policy and refuses changed anchors', () => {
  const compiled = [
    'this.actionRunner.onWillRun(()=>{this.setUnfocusedState()})',
    'setUnfocusedState(){this.options.visibility===',
    'focusItemByElement(e){let t=this.focusedItem;',
    'updateChecked(){if(!this.item)return;let e=this.action.checked;',
    'open(e){this.cleanupExistingSubmenu(!1),this.createSubmenu(e)}',
    'this.enabled=!o.precondition||r.contextMatchesRules(o.precondition),this.checked=void 0;let c;',
    'this._options=t,this.class=c&&X.asClassName(c)}static label(o,e)',
  ].join('\n');
  const patched = patchNativeToggleCompiled(compiled);
  assert.match(patched, /onWillRun\(e=>\{this\.keepRocketbrainToggleMenuOpen\(e\.action\)\|\|this\.setUnfocusedState\(\)\}\)/);
  assert.match(patched, /onDidRun\(e=>\{this\.keepRocketbrainToggleMenuOpen\(e\.action\)&&this\.focusedMenu\?\.widget\?\.refreshCheckedItems\(\)\}\)/);
  assert.match(patched, /this\.action\.refreshChecked\?\.\(\),this\.updateChecked\(\)/);
  assert.match(patched, /this\.mysubmenu\?\.refreshCheckedItems\(\)/);
  assert.throws(() => patchNativeToggleCompiled(patched), /insertion point/);
});

test('patched action and open submenu recalculate both visible checks after selection', () => {
  const patched = patchNativeToggleSources(source);
  const actionMethod = patched.actions.match(/\trefreshChecked\(\): void \{[\s\S]*?\n\t\}/)?.[0];
  const menuMethod = patched.menu.match(/\trefreshCheckedItems\(\): void \{[\s\S]*?\n\t\}/)?.[0];
  const baseMethod = patched.menu.match(/\trefreshCheckedState\(\): void \{[\s\S]*?\n\t\}/)?.[0];
  const submenuMethod = patched.menu.match(/\toverride refreshCheckedState\(\): void \{[\s\S]*?\n\t\}/)?.[0];
  assert.ok(actionMethod && menuMethod && baseMethod && submenuMethod);
  const harness = `class CheckedAction {
    constructor(read) { this.rocketbrainCheckState = read; this.checked = false; }
    ${actionMethod}
  }
  class BaseMenuActionViewItem {
    constructor(action) { this.action = action; this.rendered = action.checked; }
    updateChecked() { this.rendered = this.action.checked; }
    ${baseMethod}
  }
  class SubmenuMenuActionViewItem extends BaseMenuActionViewItem {
    constructor(action, submenu) { super(action); this.mysubmenu = submenu; }
    ${submenuMethod}
  }
  class Menu {
    constructor(items) { this.viewItems = items; }
    ${menuMethod}
  }
  ({ CheckedAction, BaseMenuActionViewItem, SubmenuMenuActionViewItem, Menu })`;
  const classes = vm.runInNewContext(transformSync(harness, { loader: 'ts' }).code);
  let selected = false;
  const child = new classes.BaseMenuActionViewItem(new classes.CheckedAction(() => selected));
  const childMenu = new classes.Menu([child]);
  const parent = new classes.SubmenuMenuActionViewItem(new classes.CheckedAction(() => false), childMenu);
  const mainMenu = new classes.Menu([parent]);
  selected = true;
  mainMenu.refreshCheckedItems();
  assert.equal(child.rendered, true);
  selected = false;
  mainMenu.refreshCheckedItems();
  assert.equal(child.rendered, false);
});

test('a menu bar row passes its real arguments to the command but not its click or key event', () => {
  const patched = patchNativeToggleSources(source);
  const head = patched.actions.match(/\trun\(\.\.\.args: unknown\[\]\): Promise<void> \{[\s\S]*?let runArgs: unknown\[\] = \[\];/)?.[0];
  assert.ok(head);
  // The rest of Code OSS's MenuItemAction.run, as pinned.
  const run = `${head}
\t\tif (this._options?.arg) runArgs = [...runArgs, this._options.arg];
\t\tif (this._options?.shouldForwardArgs) runArgs = [...runArgs, ...args];
\t\treturn this._commandService.executeCommand(this.id, ...runArgs);
\t}`;
  const js = transformSync(`class MenuItemAction {
    constructor(id, options) { this.id = id; this._options = options; this.calls = [];
      this._commandService = { executeCommand: (...call) => { this.calls.push(call); return Promise.resolve(); } }; }
    ${run}
  }
  class Event { constructor(type) { this.type = type; } }
  class MouseEvent extends Event {}
  ({ MenuItemAction, MouseEvent })`, { loader: 'ts' }).code;
  const context = {};
  context.globalThis = context;
  const { MenuItemAction, MouseEvent } = vm.runInContext(js, vm.createContext(context));
  context.Event = Object.getPrototypeOf(MouseEvent);
  // Arrays made inside the harness belong to its realm; copy them before comparing.
  const calls = action => Array.from(action.calls, call => Array.from(call));
  const menuBarRow = new MenuItemAction('rocketbrain.db.files.copyItem', { shouldForwardArgs: true });
  menuBarRow.run(new MouseEvent('click'));
  assert.deepEqual(calls(menuBarRow), [['rocketbrain.db.files.copyItem']], 'the click event is not a file to copy');
  const file = { scheme: 'file', fsPath: 'D:\\work\\a.sql' };
  menuBarRow.run(file);
  assert.deepEqual(calls(menuBarRow)[1], ['rocketbrain.db.files.copyItem', file], 'a real argument still arrives');
  const contextRow = new MenuItemAction('rocketbrain.desktop.showFilePath', { arg: file, shouldForwardArgs: true });
  contextRow.run(new MouseEvent('click'));
  assert.deepEqual(calls(contextRow), [['rocketbrain.desktop.showFilePath', file]], 'a row with its own argument keeps it');
  delete context.Event;
  const noDom = new MenuItemAction('x', { shouldForwardArgs: true });
  noDom.run('kept');
  assert.deepEqual(calls(noDom), [['x', 'kept']], 'without DOM events nothing is filtered');
});
