'use strict';

// Settings pages built from the catalog follow the form layout of IntelliJ IDEA and DataGrip.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const open = async (page, values = new Map(), workspaceValues = new Map()) => {
  const defaults = new Map([['workbench.editor.enablePreview', false], ['workbench.editor.showIcons', true],
    ['workbench.editor.wrapTabs', false], ['workbench.editor.tabSizing', 'fit'], ['workbench.editor.pinnedTabsOnSeparateRow', false]]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: values.get(key), workspaceValue: workspaceValues.get(key) }),
    async updateValue() {},
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = workbench.root.querySelector('.rb-settings-backdrop').children[0];
  const control = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  return { control, row: label => control(label).parentElement };
};

test('a check box option is a form row with the check box before its name and the explanation as its tooltip', async () => {
  const { control, row } = await open('editor-tabs');
  const preview = row('Enable preview tab');
  assert.equal(preview.dataset.kind, 'checkbox');
  assert.equal(control('Enable preview tab').checked, false);
  assert.equal(preview.title, 'Reuse a preview tab while browsing files.');
  const description = preview.children.find(child => child.className === 'rb-settings-field-description');
  assert.equal(description.hidden, true, 'the original shows no explanation under the row');
  assert.equal(row('Show file icon').dataset.kind, 'checkbox');
});

test('a choice is a "Name: value" form row, and a state note stays visible under it', async () => {
  const { row } = await open('editor-tabs', new Map(), new Map([['workbench.editor.tabSizing', 'shrink']]));
  const fit = row('When one row does not fit');
  assert.equal(fit.dataset.kind, 'select');
  const description = fit.children.find(child => child.className === 'rb-settings-field-description');
  assert.equal(description.hidden, false);
  assert.match(description.textContent, /Current project overrides this setting\./);
});
