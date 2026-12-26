'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { patchSchemaCountAction } = require('../desktop/schema-count-action.cjs');

const sourceFixture = [
  'interface ITreeExplorerTemplateData {',
  '\treadonly actionBar: ActionBar;',
  '}',
  '\t\tconst icon = DOM.prepend(resourceLabel.element, DOM.$(\'.custom-view-tree-node-item-icon\'));',
  '\t\tconst actionsContainer = DOM.append(resourceLabel.element, DOM.$(\'.actions\'));',
  '\t\treturn { resourceLabel, icon, checkboxContainer, actionBar, container };',
  '\t\tconst title = this.getHover(treeItemLabel?.label, resource, node);',
  '\t\ttemplateData.resourceLabel.setResource({ name: label, description, resource: labelResource }, {',
  '\t\ttemplateData.resourceLabel.setResource({ name: label, description }, {',
  '\t\tif (iconUrl) {',
  '\t\tconst menuActions = this.menus.getResourceActions([node]);',
].join('\n');

const compiledFixture = `class Renderer {
  constructor(actions, run) {
    this.treeViewId = 'rocketbrain.databases';
    this.menus = { getResourceActions: () => actions };
    this._actionRunner = { run };
    this.labels = { create: () => ({ element: { classList: { toggle() {} } }, setResource(...args) { this.lastResource = args[0]; } }) };
  }
  getHover() { return ''; }
  renderTemplate(e){e.classList.add("custom-view-tree-node-item");let t=_(e,E("")),i=this.labels.create(e,{supportHighlights:!0,hoverDelegate:this._hoverDelegate}),n=IC(i.element,E(".custom-view-tree-node-item-icon")),r=_(i.element,E(".actions")),a=new fo(r,{actionViewItemProvider:this.actionViewItemProvider});return{resourceLabel:i,icon:n,checkboxContainer:t,actionBar:a,container:e}}
  renderElement(e,t,i){let n=e.element,c=n.description,a={},r=null,p='Source',R={},S=false,y=this.getHover(a?.label,r,n);i.actionBar.clear();i.resourceLabel.setResource({name:p,description:c,resource:R},{});i.resourceLabel.setResource({name:p,description:c},{title:y});if(S)i.icon.className="custom-view-tree-node-item-icon";let C=this.menus.getResourceActions([n]);if(i.actionBar.push(C,{icon:!0,label:!1})){}
  }
}`;

function createRenderer(actions, run) {
  const patched = patchSchemaCountAction(compiledFixture, true);
  const E = selector => ({ selector, classList: { add() {} }, setAttribute(name, value) { this[name] = value; } });
  const append = (parent, child) => { (parent.children ??= []).push(child); return child; };
  const prepend = append;
  class ActionBar {
    clear() {}
    push(actions) { this.actions = actions; return false; }
  }
  const Renderer = new Function('_', 'E', 'IC', 'fo', `${patched}\nreturn Renderer;`)(append, E, prepend, ActionBar);
  return new Renderer(actions, run);
}

test('the pinned source renderer patches the schema count as a separate control', () => {
  const patched = patchSchemaCountAction(sourceFixture);
  assert.match(patched, /readonly schemaCount: HTMLButtonElement/);
  assert.match(patched, /ProfileActive\$\/\.test\(node\.contextValue/);
  assert.match(patched, /this\.treeViewId === 'rocketbrain\.databases'/);
  assert.match(patched, /description: displayDescription/);
  assert.match(patched, /action\.id !== schemaSelectAction\.id/);
  assert.throws(() => patchSchemaCountAction(patched), /insertion point/);
});

test('schema count click invokes the row handle while pointer and keyboard events stay off the tree row', () => {
  const runs = [];
  const action = { id: 'rocketbrain.db.explorer.selectSchema' };
  const renderer = createRenderer([action, { id: 'rocketbrain.db.explorer.newConsole' }], (...args) => runs.push(args));
  const template = renderer.renderTemplate({ classList: { add() {} } });
  const node = { handle: 'profile-7', contextValue: 'rocketbrain.connectionProfileActive', description: '1 of 3' };
  renderer.renderElement({ element: node }, 0, template);
  assert.equal(template.schemaCount.hidden, false);
  assert.equal(template.schemaCount.textContent, '1 of 3');
  assert.equal(template.resourceLabel.lastResource.description, undefined);
  assert.deepEqual(template.actionBar.actions.map(item => item.id), ['rocketbrain.db.explorer.newConsole'],
    'the count replaces the duplicate hover icon but leaves other actions');
  for (const name of ['onpointerdown', 'onmousedown', 'ondblclick', 'onclick']) {
    let stopped = false;
    template.schemaCount[name]({ stopPropagation() { stopped = true; } });
    assert.equal(stopped, true, `${name} must not select or expand the source row`);
  }
  for (const key of ['Enter', ' ']) {
    let stopped = false;
    template.schemaCount.onkeydown({ key, stopPropagation() { stopped = true; } });
    assert.equal(stopped, true);
  }
  assert.equal(runs.length, 1);
  assert.equal(runs[0][0], action);
  assert.deepEqual(runs[0][1], { $treeViewId: 'rocketbrain.databases', $treeItemHandle: 'profile-7' });
  renderer.renderElement({ element: { handle: 'profile-8', contextValue: 'rocketbrain.connectionProfile', description: 'Other source' } }, 0, template);
  assert.equal(template.schemaCount.hidden, true, 'a recycled row must not keep the previous count button');
  assert.equal(template.schemaCount.onclick, null);
});

test('the count of a source without a choice of schemas is a box that cannot be pressed', () => {
  const renderer = createRenderer([{ id: 'rocketbrain.db.explorer.newConsole' }], () => assert.fail('a plain count opened schemas'));
  const template = renderer.renderTemplate({ classList: { add() {} } });
  renderer.renderElement({ element: { handle: 'h2', contextValue: 'rocketbrain.h2ProfileActive', description: '1' } }, 0, template);
  assert.deepEqual([template.schemaCount.hidden, template.schemaCount.disabled, template.schemaCount.textContent, template.schemaCount.onclick], [false, true, '1', null]);
  assert.equal(template.resourceLabel.lastResource.description, undefined);
  renderer.renderElement({ element: { handle: 'table', contextValue: 'rocketbrain.h2Object', description: '1' } }, 0, template);
  assert.equal(template.schemaCount.hidden, true);
  assert.equal(template.resourceLabel.lastResource.description, '1');
});

test('the count of a list of schemas that was cut is a box too', () => {
  const action = { id: 'rocketbrain.db.explorer.selectSchema' }, renderer = createRenderer([action], () => {}), template = renderer.renderTemplate({ classList: { add() {} } });
  const shown = description => { renderer.renderElement({ element: { handle: 'p', contextValue: 'rocketbrain.connectionProfileActive', description } }, 0, template); return template.schemaCount.hidden ? undefined : template.schemaCount.textContent; };
  assert.deepEqual(['2 of 5000+', '2 of 3', '2 of ?', '2 of +', '2 of ?+', '2+'].map(shown), ['2 of 5000+', '2 of 3', '2 of ?', undefined, undefined, undefined]);
  const [test1] = /\/\^\\d\+\(\?: of .*?\$\//u.exec(patchSchemaCountAction(sourceFixture)), pattern = new RegExp(test1.slice(1, -1), 'u'); assert.deepEqual(['2 of 5000+', '2 of ?', '2 of ?+'].map(text => pattern.test(text)), [true, true, false], 'the same in the source');
});

test('inactive and unavailable rows keep their description without a schema count button', () => {
  const action = { id: 'rocketbrain.db.explorer.selectSchema' };
  const renderer = createRenderer([action], () => assert.fail('inactive row opened schemas'));
  const template = renderer.renderTemplate({ classList: { add() {} } });
  renderer.renderElement({ element: { handle: 'profile-8', contextValue: 'rocketbrain.connectionProfile', description: '1 of 3' } }, 0, template);
  assert.equal(template.schemaCount.hidden, true);
  assert.equal(template.schemaCount.onclick, null);
  assert.equal(template.resourceLabel.lastResource.description, '1 of 3');
  assert.deepEqual(template.actionBar.actions, [action]);
  renderer.renderElement({ element: { handle: 'profile-9', contextValue: 'rocketbrain.connectionProfileActive', description: '1 of 3' } }, 0, template);
  assert.equal(template.schemaCount.hidden, false, 'the active row still exposes the action');
  const unavailable = createRenderer([], () => assert.fail('unavailable action opened schemas'));
  const unavailableTemplate = unavailable.renderTemplate({ classList: { add() {} } });
  unavailable.renderElement({ element: { handle: 'profile-10', contextValue: 'rocketbrain.connectionProfileActive', description: '1 of 3' } }, 0, unavailableTemplate);
  assert.deepEqual([unavailableTemplate.schemaCount.hidden, unavailableTemplate.schemaCount.disabled], [false, true], 'without its action the count is a plain box');
});
