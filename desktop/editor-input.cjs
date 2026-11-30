'use strict';

const viewControllerPath = 'src/vs/editor/browser/view/viewController.ts';
const mouseHandlerPath = 'src/vs/editor/browser/controller/mouseHandler.ts';
const viewControllerSha256 = '141c86256a0929f0fd1a8b466a6ee56d477fab4a5bca5063a8c55ee8d0d6a2fe';
const mouseHandlerSha256 = '3a07ac0185272ffd9f6b557d18fec24e2b441e2da23ff15c958607fdb809386a';
const cloneCaretContext = 'rocketbrain.editor.cloneCaret';

function createCtrlCaretGesture() {
  let firstTap = -Infinity;
  let target = null;
  let held = false;
  let secondPress = false;
  let used = false;
  const reset = () => {
    firstTap = -Infinity;
    target = null;
    held = false;
    secondPress = false;
    used = false;
  };
  return {
    keydown(event) {
      if (event.isComposing || event.altKey || event.metaKey || event.shiftKey) {
        reset();
        return false;
      }
      if (event.key === 'Control') {
        if (!event.repeat) {
          secondPress = event.target === target && event.timeStamp - firstTap <= 300;
          target = event.target;
          held = true;
          used = false;
        }
        return false;
      }
      if (held && secondPress && event.ctrlKey && event.target === target &&
          (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        used = true;
        return true;
      }
      reset();
      return false;
    },
    keyup(event) {
      if (event.key !== 'Control') return;
      firstTap = held && !used && !secondPress && event.target === target ? event.timeStamp : -Infinity;
      held = false;
      secondPress = false;
      used = false;
    }
  };
}

function replaceOnce(source, anchor, replacement) {
  const at = source.indexOf(anchor);
  if (at < 0 || at !== source.lastIndexOf(anchor)) throw new Error('The expected editor input insertion point was not unique.');
  return source.slice(0, at) + replacement + source.slice(at + anchor.length);
}

function patchCaretKeys(source, compiled = false) {
  const gesture = compiled ? createCtrlCaretGesture.toString() : createCtrlCaretGesture.toString()
    .replace('let target = null;', 'let target: EventTarget | null = null;')
    .replace(/(keydown|keyup)\(event\)/g, '$1(event: KeyboardEvent)');
  const state = `const rocketbrainCaret = /^Win/.test(navigator.platform) ? (${gesture})() : undefined;
const rocketbrainCaretContext = this.rocketbrainCaretContext;
`;
  const keydown = (event, key) => `const rocketbrainClone = rocketbrainCaret?.keydown(${event}) ?? false;
if (rocketbrainClone) this._singleModifierDispatch(${key}, ${key}.target);
rocketbrainCaretContext.set(rocketbrainClone);
`;
  if (compiled) {
    source = replaceOnce(source, 'this.isComposingGlobalContextKey=e.createKey(Ee.isComposing.key,!1),',
      `this.isComposingGlobalContextKey=e.createKey(Ee.isComposing.key,!1),this.rocketbrainCaretContext=e.createKey(${JSON.stringify(cloneCaretContext)},!1),`);
    source = replaceOnce(source, '_registerKeyListeners(e){let t=new P;return',
      `_registerKeyListeners(e){let t=new P;${state}return`);
    source = replaceOnce(source, ',this._dispatch(n,n.target)&&n.preventDefault(),this.isComposingGlobalContextKey.set(!1)})),t.add($(e,ae.KEY_UP,i=>{',
      `;${keydown('i', 'n')}try{this._dispatch(n,n.target)&&n.preventDefault()}finally{rocketbrainCaretContext.set(false)}this.isComposingGlobalContextKey.set(!1)})),t.add($(e,ae.KEY_UP,i=>{rocketbrainCaret?.keyup(i);`);
    return source;
  }
  source = replaceOnce(source, 'private isComposingGlobalContextKey: IContextKey<boolean>;',
    'private isComposingGlobalContextKey: IContextKey<boolean>;\n\tprivate readonly rocketbrainCaretContext: IContextKey<boolean>;');
  source = replaceOnce(source, 'this.isComposingGlobalContextKey = contextKeyService.createKey(EditorContextKeys.isComposing.key, false);',
    `this.isComposingGlobalContextKey = contextKeyService.createKey(EditorContextKeys.isComposing.key, false);\n\t\tthis.rocketbrainCaretContext = contextKeyService.createKey(${JSON.stringify(cloneCaretContext)}, false);`);
  source = replaceOnce(source, 'const disposables = new DisposableStore();\n\n\t\t// for standard keybindings',
    `const disposables = new DisposableStore();\n${state}\n\t\t// for standard keybindings`);
  source = replaceOnce(source, 'const shouldPreventDefault = this._dispatch(keyEvent, keyEvent.target);',
    `${keydown('e', 'keyEvent')}\t\t\tlet shouldPreventDefault;
\t\t\ttry {
\t\t\t\tshouldPreventDefault = this._dispatch(keyEvent, keyEvent.target);
\t\t\t} finally {
\t\t\t\trocketbrainCaretContext.set(false);
\t\t\t}`);
  return replaceOnce(source, '// for single modifier chord keybindings (e.g. shift shift)\n\t\tdisposables.add(dom.addDisposableListener(window, dom.EventType.KEY_UP, (e: KeyboardEvent) => {',
    '// for single modifier chord keybindings (e.g. shift shift)\n\t\tdisposables.add(dom.addDisposableListener(window, dom.EventType.KEY_UP, (e: KeyboardEvent) => {\n\t\t\trocketbrainCaret?.keyup(e);');
}

function mouseRoute(data, reason) {
  return `
    if (/^Win/.test(navigator.platform) && ${data}.altKey && !${data}.metaKey && !${data}.startedOnLineNumbers) {
      const input = ${data};
      if (input.middleButton && input.shiftKey && !input.ctrlKey) {
        this._columnSelect(input.position, input.mouseColumn, true);
        return;
      }
      if (input.leftButton && input.rocketbrainGestureStart !== undefined) {
        const start = input.rocketbrainGestureStart;
        if (input.shiftKey && !input.ctrlKey) {
          if (start) {
            this._rocketbrainOtherRectangles = undefined;
            this._createCursor(input.position, false);
          } else {
            this._lastCursorMoveToSelect(input.position, input.revealType);
          }
          return;
        }
        if (!input.shiftKey && !input.ctrlKey) {
          this._rocketbrainOtherRectangles = undefined;
          this._columnSelect(input.position, input.mouseColumn, !start);
          return;
        }
        if (input.shiftKey && input.ctrlKey) {
          const model = this.viewModel;
          if (start) {
            this._rocketbrainOtherRectangles = model.getCursorStates().filter(state => !state.modelState.selection.isEmpty());
          }
          this._columnSelect(input.position, input.mouseColumn, !start);
          if (this._rocketbrainOtherRectangles?.length) {
            const column = model.getCursorColumnSelectData();
            model.setCursorStates('mouse', ${reason}, [...model.getCursorStates(), ...this._rocketbrainOtherRectangles]);
            model.setCursorColumnSelectData(column);
          }
          return;
        }
      }
    }
  `;
}

function patchMouseController(source, compiled = false) {
  if (compiled) return replaceOnce(source, 'dispatchMouse(o){let e=this.configuration.options,',
    `dispatchMouse(o){${mouseRoute('o', '3')}let e=this.configuration.options,`);
  source = replaceOnce(source, '\tleftButton: boolean;\n\tmiddleButton: boolean;',
    '\tleftButton: boolean;\n\tmiddleButton: boolean;\n\trocketbrainGestureStart?: boolean;');
  source = replaceOnce(source, 'private readonly commandDelegate: ICommandDelegate;',
    "private readonly commandDelegate: ICommandDelegate;\n\tprivate _rocketbrainOtherRectangles: ReturnType<IViewModel['getCursorStates']> | undefined;");
  return replaceOnce(source, 'public dispatchMouse(data: IMouseDispatchData): void {',
    `public dispatchMouse(data: IMouseDispatchData): void {${mouseRoute('data', '3')}`);
}

function patchMouseHandler(source, compiled = false) {
  if (compiled) return replaceOnce(source, 'leftButton:this._mouseState.leftButton,middleButton:this._mouseState.middleButton,',
    'rocketbrainGestureStart:!this._isActive,leftButton:this._mouseState.leftButton,middleButton:this._mouseState.middleButton,');
  return replaceOnce(source, 'leftButton: this._mouseState.leftButton,',
    'rocketbrainGestureStart: !this._isActive,\n\t\t\tleftButton: this._mouseState.leftButton,');
}

module.exports = {
  cloneCaretContext, createCtrlCaretGesture, patchCaretKeys, patchMouseController, patchMouseHandler,
  viewControllerPath, viewControllerSha256, mouseHandlerPath, mouseHandlerSha256
};
