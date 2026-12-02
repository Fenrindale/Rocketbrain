'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerJavaWorkbench } = require('../src/java/workbench');
const { createRunConfigurationDialog } = require('../src/java/run-configuration-dialog');
const { COMMANDS, registerRunConfigurationDialog } = require('../src/java/run-configuration-dialog-vscode');
const F = require('./java-workbench-fixture');

async function ready(t) {
  const fixture = F.fixture(t), state = F.fakeVscode(fixture);
  const workbench = registerJavaWorkbench(state.context, state.vscode, state.java, state.output,
    { runner: state.runner });
  t.after(() => workbench.dispose());
  await workbench.refresh();
  return { fixture, state, workbench };
}

test('Application draft stays private until Apply and Cancel discards later edits', async t => {
  const { state, workbench } = await ready(t);
  const dialog = createRunConfigurationDialog(workbench, { isTrusted: () => state.vscode.workspace.isTrusted });
  t.after(() => dialog.dispose());
  assert.equal(dialog.snapshot().templates.find(row => row.id === 'application').create, true);
  assert.equal(dialog.snapshot().templates.find(row => row.id === 'spring-boot').create, false);
  assert.equal(dialog.snapshot().limitations.temporary, 'unavailable');
  await dialog.dispatch({ action: 'add', template: 'application' });
  await dialog.dispatch({ action: 'edit', values: { name: 'Daily app', mainClass: 'demo.Main',
    args: ['one argument'], vmArgs: ['-Xmx512m'] } });
  assert.equal(workbench.listRunConfigurations().length, 0);
  const applied = await dialog.dispatch({ action: 'apply' });
  assert.deepEqual(applied.lastApply, { attempted: 1, applied: 1, partial: false });
  assert.equal(applied.busy, false);
  const stored = workbench.listRunConfigurations()[0];
  assert.equal(stored.name, 'Daily app');
  assert.deepEqual(stored.args, ['one argument']);
  await dialog.dispatch({ action: 'edit', values: { name: 'Unsaved edit' } });
  assert.deepEqual(await dialog.dispatch({ action: 'cancel' }), { closed: true, appliedChanges: 1 });
  assert.equal(workbench.listRunConfigurations()[0].name, 'Daily app');
});

test('private environment values never appear in dialog snapshots and Cancel leaves no stored secret', async t => {
  const { state, workbench } = await ready(t);
  const dialog = createRunConfigurationDialog(workbench);
  t.after(() => dialog.dispose());
  await dialog.dispatch({ action: 'add', template: 'application' });
  await dialog.dispatch({ action: 'edit', values: { name: 'Secret app', mainClass: 'demo.Main' } });
  const stateAfter = await dialog.dispatch({ action: 'setEnvironment',
    values: { DB_PASSWORD: 'private-value-for-dialog' } });
  assert.deepEqual(stateAfter.selected.environmentKeys, ['DB_PASSWORD']);
  assert.equal(JSON.stringify(stateAfter).includes('private-value-for-dialog'), false);
  assert.equal(JSON.stringify(dialog.snapshot()).includes('private-value-for-dialog'), false);
  await dialog.dispatch({ action: 'cancel' });
  assert.equal(state.secrets.size, 0);
  assert.equal(workbench.listRunConfigurations().length, 0);
});

test('applying private environment writes through the existing secret store without exposing values', async t => {
  const { state, workbench } = await ready(t);
  const dialog = createRunConfigurationDialog(workbench);
  t.after(() => dialog.dispose());
  await dialog.dispatch({ action: 'add', template: 'application' });
  await dialog.dispatch({ action: 'edit', values: { name: 'Secret app', mainClass: 'demo.Main' } });
  await dialog.dispatch({ action: 'setEnvironment', values: { API_TOKEN: 'private-apply-value' } });
  const result = await dialog.dispatch({ action: 'apply' });
  assert.equal(result.problem, null);
  assert.equal(JSON.stringify(result).includes('private-apply-value'), false);
  assert.equal(JSON.stringify(workbench.listRunConfigurations()).includes('private-apply-value'), false);
  assert.ok([...state.secrets.values()].some(value => value.includes('private-apply-value')));
});

test('one observed Before Launch build task is saved and other task forms stay unavailable', async t => {
  const { workbench } = await ready(t);
  const dialog = createRunConfigurationDialog(workbench);
  t.after(() => dialog.dispose());
  await dialog.dispatch({ action: 'add', template: 'application' });
  await dialog.dispatch({ action: 'edit', values: { name: 'Build first', mainClass: 'demo.Main' } });
  const listing = await dialog.dispatch({ action: 'listBeforeLaunch' });
  const compile = listing.selected.beforeLaunchChoices.find(row => row.name === 'compile');
  assert.ok(compile);
  await dialog.dispatch({ action: 'setBeforeLaunch', taskId: compile.id });
  assert.equal((await dialog.dispatch({ action: 'apply' })).problem, null);
  assert.equal(workbench.listRunConfigurations()[0].prelaunch.name, 'compile');
  await assert.rejects(dialog.dispatch({ action: 'addBeforeLaunchStep' }), /not supported/);
});

test('Run applies the selected configuration then starts its owned debug session', async t => {
  const { fixture, state, workbench } = await ready(t);
  const saved = await workbench.saveRunConfiguration({ projectUri: fixture.uri,
    name: 'Debug app', mainClass: 'demo.Main' });
  const dialog = createRunConfigurationDialog(workbench, { selectedId: saved.id });
  t.after(() => dialog.dispose());
  const result = await dialog.dispatch({ action: 'run', debug: true });
  assert.equal(result.closed, true);
  assert.equal(result.started.configurationId, saved.id);
  assert.equal(result.started.debug, true);
  assert.equal(state.starts[0].configuration.noDebug, false);
  await workbench.stop();
});

test('stale edit never overwrites a configuration changed outside the dialog', async t => {
  const { fixture, workbench } = await ready(t);
  const saved = await workbench.saveRunConfiguration({ projectUri: fixture.uri,
    name: 'Original', mainClass: 'demo.Main' });
  const dialog = createRunConfigurationDialog(workbench, { selectedId: saved.id });
  t.after(() => dialog.dispose());
  await dialog.dispatch({ action: 'edit', values: { name: 'Dialog edit' } });
  await workbench.saveRunConfiguration({ configurationId: saved.id, projectUri: fixture.uri,
    name: 'External edit', mainClass: 'demo.Main' });
  const result = await dialog.dispatch({ action: 'apply' });
  assert.match(result.problem.message, /changed/);
  assert.equal(result.lastApply.applied, 0);
  assert.equal(workbench.listRunConfigurations()[0].name, 'External edit');
});

test('partial Apply reports already saved rows and retains the failed draft', async t => {
  const { workbench } = await ready(t);
  const dialog = createRunConfigurationDialog(workbench);
  t.after(() => dialog.dispose());
  await dialog.dispatch({ action: 'add', template: 'application' });
  await dialog.dispatch({ action: 'edit', values: { name: 'Valid', mainClass: 'demo.Main' } });
  await dialog.dispatch({ action: 'add', template: 'application' });
  await dialog.dispatch({ action: 'edit', values: { name: 'Unknown', mainClass: 'demo.Unknown' } });
  const result = await dialog.dispatch({ action: 'apply' });
  assert.deepEqual(result.lastApply, { attempted: 2, applied: 1, partial: true });
  assert.equal(result.appliedChanges, 1);
  assert.equal(workbench.listRunConfigurations()[0].name, 'Valid');
  assert.equal(result.configurations.some(row => row.name === 'Unknown' && row.dirty), true);
});

test('a removal that succeeds before private cleanup fails is reported as a changed outcome', async t => {
  const { fixture, workbench } = await ready(t);
  const saved = await workbench.saveRunConfiguration({ projectUri: fixture.uri,
    name: 'To remove', mainClass: 'demo.Main', env: { TOKEN: 'private' } });
  const original = workbench.deleteRunConfiguration;
  workbench.deleteRunConfiguration = async id => {
    await original(id);
    throw Error('private cleanup failed');
  };
  const dialog = createRunConfigurationDialog(workbench, { selectedId: saved.id });
  t.after(() => dialog.dispose());
  await dialog.dispatch({ action: 'remove' });
  const result = await dialog.dispatch({ action: 'apply' });
  assert.deepEqual(result.lastApply, { attempted: 1, applied: 1, partial: true });
  assert.match(result.problem.message, /removed, but private value cleanup/);
  assert.equal(workbench.listRunConfigurations().length, 0);
});

test('unsupported temporary, template, and unsafe duplicate operations fail explicitly', async t => {
  const { fixture, workbench } = await ready(t);
  const dialog = createRunConfigurationDialog(workbench);
  t.after(() => dialog.dispose());
  await assert.rejects(dialog.dispatch({ action: 'add', template: 'spring-boot' }), /Only the Application/);
  await assert.rejects(dialog.dispatch({ action: 'saveTemporary' }), /not supported/);
  await assert.rejects(dialog.dispatch({ action: 'editTemplateDefaults' }), /not supported/);
  const saved = await workbench.saveRunConfiguration({ projectUri: fixture.uri,
    name: 'Private', mainClass: 'demo.Main', env: { TOKEN: 'secret-value' } });
  await dialog.dispatch({ action: 'select', id: saved.id });
  await assert.rejects(dialog.dispatch({ action: 'duplicate' }), /private environment/);
  assert.equal(JSON.stringify(dialog.snapshot()).includes('secret-value'), false);
});

test('desktop command bridge keeps one session and refuses a stale session ID', async t => {
  const { state, workbench } = await ready(t);
  const bridge = registerRunConfigurationDialog(state.vscode, workbench);
  t.after(() => bridge.dispose());
  const open = state.commands.get(COMMANDS.open);
  const act = state.commands.get(COMMANDS.action);
  const first = open();
  assert.equal(open().sessionId, first.sessionId);
  const added = await act({ sessionId: first.sessionId, action: 'add', template: 'application' });
  assert.equal(added.configurations.length, 1);
  const cancelled = await act({ sessionId: first.sessionId, action: 'cancel' });
  assert.equal(cancelled.closed, true);
  await assert.rejects(act({ sessionId: first.sessionId, action: 'snapshot' }), /Reopen/);
  assert.notEqual(open().sessionId, first.sessionId);
});
