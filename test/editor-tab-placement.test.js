'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { patchCompiled, patchSource, settingKey } = require('../desktop/editor-tab-placement.cjs');

const compiledFixture = [
  'registerListeners(){this._register(this.model.onDidModelChange(e=>this.onDidGroupModelChange(e))),this._register(this.groupsView.onDidChangeEditorPartOptions(e=>this.onDidChangeEditorPartOptions(e))),this._register(this.groupsView.onDidVisibilityChange(e=>this.onDidVisibilityChange(e))),this._register(this.onDidFocus(()=>this.onDidGainFocus()))}',
  'get titleHeight(){return this.titleControl.getHeight()}notifyIndexChanged(e){}',
  'layout(e,t,i,n){this.lastLayout={width:e,height:t,top:i,left:n},this.element.classList.toggle("max-height-478px",t<=478);let r=Math.max(0,e-this._contentRightInset);this.titleContainer.style.setProperty("--title-border-bottom-width",`${r}px`);let a=this.titleControl.layout({container:new Pi(e,t),available:new Pi(e,t-this.editorPane.minimumHeight)},r);this.progressBar.getContainer().style.top=`${Math.max(this.titleHeight.offset-2,0)}px`;let c=Math.max(0,t-a.height);this.editorContainer.style.width=`${r}px`,this.editorContainer.style.height=`${c}px`,this.editorPane.layout({width:r,height:c,top:i+a.height,left:n})}setContentRightInset(e){}',
].join('\n');

function patchedGroup() {
  const patched = patchCompiled(compiledFixture);
  const getSlice = (start, end) => patched.slice(patched.indexOf(start), patched.indexOf(end, patched.indexOf(start)));
  const accessors = getSlice('get tabsAtBottom(){', 'notifyIndexChanged');
  const layout = getSlice('layout(e,t,i,n){', 'setContentRightInset');
  const Group = new Function('Pi', `return class { ${accessors} ${layout} }`)(class Dimension {
    constructor(width, height) { this.width = width; this.height = height; }
  });
  const group = new Group();
  const title = { style: { setProperty() {} } };
  const editor = { style: {} };
  let titleFocusRestores = 0;
  const titleButton = { focus: () => { titleFocusRestores++; } };
  title.ownerDocument = { activeElement: editor };
  title.contains = element => element === titleButton;
  const children = [title, editor];
  const moved = [];
  const refresh = () => children.forEach((child, index) => { child.nextElementSibling = children[index + 1] ?? null; });
  refresh();
  const classes = new Map();
  group.element = {
    classList: { toggle: (key, value) => classes.set(key, value) },
    appendChild: child => { moved.push(child); children.splice(children.indexOf(child), 1); children.push(child); refresh(); },
    insertBefore: (child, before) => {
      moved.push(child);
      children.splice(children.indexOf(child), 1); children.splice(children.indexOf(before), 0, child); refresh();
    },
  };
  group.titleContainer = title;
  group.editorContainer = editor;
  group.titleControl = { getHeight: () => ({ total: 30, offset: 30 }), layout: () => ({ height: 30 }) };
  const progress = { style: {} };
  group.progressBar = { getContainer: () => progress };
  let lastPaneLayout;
  group.editorPane = { minimumHeight: 10, layout: value => { lastPaneLayout = value; } };
  group._contentRightInset = 0;
  let placement = 'bottom';
  group.groupsView = { partOptions: { showTabs: 'multiple' }, configurationService: { getValue: key => {
    assert.equal(key, settingKey); return placement;
  } } };
  return { group, title, editor, titleButton, children, moved, classes, progress,
    setPlacement: value => { placement = value; }, pane: () => lastPaneLayout,
    titleFocusRestores: () => titleFocusRestores };
}

test('bottom and top placement reorder the core title without moving the focused editor pane', () => {
  const state = patchedGroup();
  state.group.layout(800, 500, 10, 20);
  assert.deepEqual(state.children, [state.editor, state.title]);
  assert.equal(state.pane().top, 10);
  assert.equal(state.pane().height, 470);
  assert.equal(state.progress.style.top, '0px');
  assert.deepEqual(state.group.titleHeight, { total: 30, offset: 0 });
  assert.equal(state.classes.get('tabs-bottom'), true);
  assert.deepEqual(state.moved, [state.title]);
  assert.equal(state.titleFocusRestores(), 0);
  state.title.ownerDocument.activeElement = state.titleButton;
  state.setPlacement('top');
  state.group.layout(800, 500, 10, 20);
  assert.deepEqual(state.children, [state.title, state.editor]);
  assert.equal(state.pane().top, 40);
  assert.equal(state.progress.style.top, '28px');
  assert.deepEqual(state.group.titleHeight, { total: 30, offset: 30 });
  assert.deepEqual(state.moved, [state.title, state.title]);
  assert.equal(state.titleFocusRestores(), 1);
  state.setPlacement('bottom');
  state.group.groupsView.partOptions.showTabs = 'none';
  state.group.layout(800, 500, 10, 20);
  assert.deepEqual(state.children, [state.title, state.editor]);
  assert.equal(state.pane().top, 40);
});

test('placement configuration change triggers group relayout and patch fails closed on source drift', () => {
  const patched = patchCompiled(compiledFixture);
  assert.match(patched, /onDidChangeConfiguration\(e=>\{e\.affectsConfiguration\("rocketbrain\.workbench\.editorTabPlacement"\)&&this\.relayout\(\)\}\)/);
  assert.throws(() => patchCompiled(compiledFixture + compiledFixture), /missing or repeated/);
  assert.throws(() => patchCompiled('unrelated workbench'), /missing or repeated/);
  assert.throws(() => patchSource('unrelated source'), /Unexpected original/);
});
