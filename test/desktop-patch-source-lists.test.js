'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { patchListContextMenu, patchInitialPersistentHover, patchSourceLists,
  patchJavaDefinitionPreview, patchJavaDefinitionFailureMessage } = require('../desktop/patch-workbench.cjs');
const { patchBreakpointGutter, glyphClass: javaGutterRunClass } = require('../desktop/java-gutter-breakpoints.cjs');

test('pinned breakpoint click patch reserves the Java main glyph and preserves same-line breakpoint input', () => {
  const original = 'if(!o.target.position||!e||o.target.type!==2||o.target.detail.isAfterLines||' +
    '!this.marginFreeFromNonDebugDecorations(o.target.position.lineNumber)&&' +
    '!o.target.element?.className.includes("breakpoint"))return;return true;';
  const patched = patchBreakpointGutter(original,true);
  assert.match(patched,/classList\.contains\("codicon-rocketbrain-java-main"\)/);
  assert.throws(()=>patchBreakpointGutter(patched,true),/unique insertion point/);
  const source='\t\t\t\t|| e.target.detail.isAfterLines\n' +
    '\t\t\t\t|| !this.marginFreeFromNonDebugDecorations(e.target.position.lineNumber)';
  assert.match(patchBreakpointGutter(source),/classList\.contains\('codicon-rocketbrain-java-main'\)/);
  const breakpointInput = new Function('o','e',`return (function(){${patched}}).call({
    marginFreeFromNonDebugDecorations: () => ${JSON.stringify(javaGutterRunClass)}.includes('codicon-')
  });`);
  const click = className => ({target:{position:{lineNumber:5},type:2,detail:{isAfterLines:false},
    element:{className,classList:{contains:name=>className.split(' ').includes(name)}}}});
  assert.equal(breakpointInput(click(`cgmr ${javaGutterRunClass}`),{}),undefined,
    'clicking Run must not add or remove a breakpoint');
  assert.equal(breakpointInput(click('cgmr codicon-debug-breakpoint'),{}),true,
    'the breakpoint lane on the same main line must still reach the debugger');
  assert.equal(breakpointInput(click('cgmr'),{}),true,
    'empty breakpoint space on that line must still add a breakpoint');
});

test('lists open their menu with the Menu key and leave every F10 to the IDE', () => {
  for (const compiled of [false, true]) {
    const sample = compiled
      ? '.filter(r=>o=r.keyCode===58||r.shiftKey&&r.keyCode===68).filter(r=>r.keyCode===58||r.shiftKey&&r.keyCode===68)'
      : '.filter(e => didJustPressContextMenuKey = e.keyCode === KeyCode.ContextMenu || (e.shiftKey && e.keyCode === KeyCode.F10))' +
        '.filter(e => e.keyCode === KeyCode.ContextMenu || (e.shiftKey && e.keyCode === KeyCode.F10))';
    const result = patchListContextMenu(sample, compiled);
    assert.doesNotMatch(result, /F10|68/);
    assert.equal([...result.matchAll(compiled ? /keyCode===58\)/g : /keyCode === KeyCode\.ContextMenu\)/g)].length, 2);
    assert.throws(() => patchListContextMenu(result, compiled), /insertion point/);
  }
});

test('only the Java intention action list opens its hover on initial focus', () => {
  const source = 'private _focusCheckedOrFirst(): void {\n\t\tconst suppressHover = this._suppressHover;\n\t\tthis._suppressHover = true;';
  const compiled = '_focusCheckedOrFirst(){let e=this._suppressHover;this._suppressHover=!0;try{let t=this._initialFocusItemId;';
  for (const [sample, minified] of [[source, false], [compiled, true]]) {
    const patched = patchInitialPersistentHover(sample, minified);
    assert.match(patched, /persistentHover.*className.*rb-intention-actions/);
    assert.throws(() => patchInitialPersistentHover(patched, minified), /insertion point/);
  }
});

test('source patch keeps list context keys and ActionList initial hover in their own files', () => {
  const listSource = '.filter(e => didJustPressContextMenuKey = e.keyCode === KeyCode.ContextMenu || (e.shiftKey && e.keyCode === KeyCode.F10))' +
    '.filter(e => e.keyCode === KeyCode.ContextMenu || (e.shiftKey && e.keyCode === KeyCode.F10))';
  const actionListSource = 'private _focusCheckedOrFirst(): void {\n\t\tconst suppressHover = this._suppressHover;\n\t\tthis._suppressHover = true;';
  const { listPatched, actionListPatched } = patchSourceLists(listSource, actionListSource);
  assert.doesNotMatch(listPatched, /F10/);
  assert.doesNotMatch(listPatched, /rb-intention-actions/);
  assert.match(actionListPatched, /rb-intention-actions/);
  assert.doesNotMatch(actionListPatched, /KeyCode\.F10/);
});

test('Java definition hover keeps the link but avoids a second one-word preview when a hover provider exists', () => {
  const compiled = 'this.addDecoration(n,u?new ve().appendCodeblock(p||"",u):void 0)';
  const patched = patchJavaDefinitionPreview(compiled, true);
  assert.match(patched, /p==="java"&&this\.languageFeaturesService\.hoverProvider\.has\(this\.editor\.getModel\(\)\)/);
  assert.match(patched, /:u\?new ve\(\)\.appendCodeblock/);
  assert.throws(() => patchJavaDefinitionPreview(patched, true), /insertion point/);
  const source = "previewValue ? new MarkdownString().appendCodeblock(languageId ? languageId : '', previewValue) : undefined";
  assert.match(patchJavaDefinitionPreview(source), /languageId === 'java'.*hoverProvider\.has/);
});

test('Java Ctrl+click reports an empty definition while other editors keep their native behavior', () => {
  const source = 'new DefinitionAction({ openToSide, openInPeek: canPeek, muteMessage: true }';
  const patchedSource = patchJavaDefinitionFailureMessage(source);
  assert.match(patchedSource, /muteMessage: this\.editor\.getModel\(\)\?\.getLanguageId\(\) !== 'java'/);
  assert.throws(() => patchJavaDefinitionFailureMessage(patchedSource), /insertion point/);
  const compiled = 'return this.editor.setPosition(o),this.editor.invokeWithinContext(t=>{let i=!e&&this.editor.getOption(102)&&!this.isInPeekEditor(t);return new W2({openToSide:e,openInPeek:i,muteMessage:!0},{title:{value:"",original:""},id:"",precondition:void 0}).run(t)})';
  const patched = patchJavaDefinitionFailureMessage(compiled, true);
  const condition = /muteMessage:(this\.editor\.getModel\(\)\?\.getLanguageId\(\)!=="java")/.exec(patched)?.[1];
  assert.ok(condition);
  const value = new Function(`return ${condition}`);
  assert.equal(value.call({editor:{getModel:()=>({getLanguageId:()=> 'java'})}}),false);
  assert.equal(value.call({editor:{getModel:()=>({getLanguageId:()=> 'sql'})}}),true);
  assert.equal(value.call({editor:{getModel:()=>null}}),true);
  assert.throws(() => patchJavaDefinitionFailureMessage(patched, true), /insertion point/);
});
