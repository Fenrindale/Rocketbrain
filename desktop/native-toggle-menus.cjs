'use strict';

// All three source paths and the compiled anchors are pinned to Code OSS 1.143.1.
// The setting lives in Rocketbrain's existing profile-local layout storage.
const storageKey = 'rocketbrain.workbench.keepPopupsOpenForToggleItems.v1';
const menubarPath = 'src/vs/base/browser/ui/menu/menubar.ts';
const menuPath = 'src/vs/base/browser/ui/menu/menu.ts';
const actionsPath = 'src/vs/platform/actions/common/actions.ts';
const sourceSha256 = Object.freeze({
  [menubarPath]: 'ba99c4b745b65b17de4d1fc609e6a3fc7c07d891b3b8c389f0318147214ef9b8',
  [menuPath]: '41bcbf6221e7f1060fa5f4175f54f08be1c4fbeddfc6220df5098c86744b1fcc',
  [actionsPath]: '8257514acf4177ec2b00d6d1ce59a2c5258fd16c1d83c2142f7404a8bbdc71a1',
});

function replaceOnce(source, before, after) {
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) {
    throw new Error('The pinned native menu insertion point was missing or repeated.');
  }
  return source.slice(0, first) + after + source.slice(first + before.length);
}

function patchNativeToggleSources({ menubar, menu, actions }) {
  const shouldKeep = `private keepRocketbrainToggleMenuOpen(action: IAction): boolean {
\t\tif (action.checked === undefined) return false;
\t\ttry { return window.localStorage.getItem('${storageKey}') === 'true'; }
\t\tcatch { return false; }
\t}`;
  menubar = replaceOnce(menubar,
    '\t\tthis._register(this.actionRunner.onWillRun(() => {\n\t\t\tthis.setUnfocusedState();\n\t\t}));',
    `\t\tthis._register(this.actionRunner.onWillRun(e => {
\t\t\tif (!this.keepRocketbrainToggleMenuOpen(e.action)) this.setUnfocusedState();
\t\t}));
\t\tthis._register(this.actionRunner.onDidRun(e => {
\t\t\tif (this.keepRocketbrainToggleMenuOpen(e.action)) this.focusedMenu?.widget?.refreshCheckedItems();
\t\t}));`);
  menubar = replaceOnce(menubar, '\tprivate hideMenubar(): void {', `\t${shouldKeep}\n\n\tprivate hideMenubar(): void {`);

  menu = replaceOnce(menu,
    '\tprivate focusItemByElement(element: HTMLElement) {',
    `\trefreshCheckedItems(): void {
\t\tfor (const item of this.viewItems) {
\t\t\tif (item instanceof BaseMenuActionViewItem) item.refreshCheckedState();
\t\t}
\t}

\tprivate focusItemByElement(element: HTMLElement) {`);
  menu = replaceOnce(menu,
    '\tprotected override updateChecked(): void {',
    `\trefreshCheckedState(): void {
\t\t(this.action as IAction & { refreshChecked?: () => void }).refreshChecked?.();
\t\tthis.updateChecked();
\t}

\tprotected override updateChecked(): void {`);
  menu = replaceOnce(menu,
    '\topen(selectFirst?: boolean): void {',
    `\toverride refreshCheckedState(): void {
\t\tsuper.refreshCheckedState();
\t\tthis.mysubmenu?.refreshCheckedItems();
\t}

\topen(selectFirst?: boolean): void {`);

  actions = replaceOnce(actions, '\treadonly checked?: boolean;\n\n\tconstructor(\n\t\titem: ICommandAction,',
    '\tchecked?: boolean;\n\tprivate readonly rocketbrainCheckState: (() => boolean) | undefined;\n\n\tconstructor(\n\t\titem: ICommandAction,');
  actions = replaceOnce(actions,
    '\t\tthis.enabled = !item.precondition || contextKeyService.contextMatchesRules(item.precondition);\n\t\tthis.checked = undefined;',
    `\t\tthis.enabled = !item.precondition || contextKeyService.contextMatchesRules(item.precondition);
\t\tthis.checked = undefined;
\t\tthis.rocketbrainCheckState = item.toggled ? () => {
\t\t\tconst toggled = item.toggled as ContextKeyExpression | { condition: ContextKeyExpression };
\t\t\treturn contextKeyService.contextMatchesRules('condition' in toggled ? toggled.condition : toggled);
\t\t} : undefined;`);
  actions = replaceOnce(actions,
    '\trun(...args: unknown[]): Promise<void> {\n\t\tlet runArgs: unknown[] = [];',
    `\trefreshChecked(): void {
\t\tif (this.rocketbrainCheckState) this.checked = this.rocketbrainCheckState();
\t}

\trun(...args: unknown[]): Promise<void> {
\t\t// The menu bar runs a row with its click or key event as context. Commands receive only real arguments,
\t\t// so a command that reads an optional first argument, such as a file, does not mistake the event for one.
\t\tconst rocketbrainEvent = (globalThis as unknown as { Event?: new (...args: never[]) => object }).Event;
\t\tif (rocketbrainEvent) args = args.filter(arg => !(arg instanceof rocketbrainEvent));
\t\tlet runArgs: unknown[] = [];`);
  return { menubar, menu, actions };
}

function patchNativeToggleCompiled(source) {
  source = replaceOnce(source,
    'this.actionRunner.onWillRun(()=>{this.setUnfocusedState()})',
    `this.actionRunner.onWillRun(e=>{this.keepRocketbrainToggleMenuOpen(e.action)||this.setUnfocusedState()})),this._register(this.actionRunner.onDidRun(e=>{this.keepRocketbrainToggleMenuOpen(e.action)&&this.focusedMenu?.widget?.refreshCheckedItems()})`);
  source = replaceOnce(source,
    'setUnfocusedState(){this.options.visibility===',
    `keepRocketbrainToggleMenuOpen(e){if(e.checked===void 0)return!1;try{return window.localStorage.getItem("${storageKey}")==="true"}catch{return!1}}setUnfocusedState(){this.options.visibility===`);
  source = replaceOnce(source,
    'focusItemByElement(e){let t=this.focusedItem;',
    'refreshCheckedItems(){for(let e of this.viewItems)e instanceof T4e&&e.refreshCheckedState()}focusItemByElement(e){let t=this.focusedItem;');
  source = replaceOnce(source,
    'updateChecked(){if(!this.item)return;let e=this.action.checked;',
    'refreshCheckedState(){this.action.refreshChecked?.(),this.updateChecked()}updateChecked(){if(!this.item)return;let e=this.action.checked;');
  source = replaceOnce(source,
    'open(e){this.cleanupExistingSubmenu(!1),this.createSubmenu(e)}',
    'refreshCheckedState(){super.refreshCheckedState(),this.mysubmenu?.refreshCheckedItems()}open(e){this.cleanupExistingSubmenu(!1),this.createSubmenu(e)}');
  source = replaceOnce(source,
    'this.enabled=!o.precondition||r.contextMatchesRules(o.precondition),this.checked=void 0;let c;',
    'this.enabled=!o.precondition||r.contextMatchesRules(o.precondition),this.checked=void 0,this.rocketbrainCheckState=o.toggled?()=>r.contextMatchesRules(o.toggled.condition?o.toggled.condition:o.toggled):void 0;let c;');
  source = replaceOnce(source,
    'this._options=t,this.class=c&&X.asClassName(c)}static label(o,e)',
    'this._options=t,this.class=c&&X.asClassName(c)}refreshChecked(){this.rocketbrainCheckState&&(this.checked=this.rocketbrainCheckState())}static label(o,e)');
  return source;
}

module.exports = { storageKey, menubarPath, menuPath, actionsPath, sourceSha256,
  patchNativeToggleSources, patchNativeToggleCompiled };
