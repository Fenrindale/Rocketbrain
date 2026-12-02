'use strict';

const crypto = require('node:crypto');
const M = require('./workbench-model');

const fields = new Set(['name', 'projectUri', 'mainClass', 'projectName', 'javaHome', 'args', 'vmArgs']);
const limits = Object.freeze({ temporary: 'unavailable', templateDefaults: 'unavailable',
  multipleBeforeLaunch: 'unavailable', remoteTargets: 'unavailable',
  workingDirectory: 'project-root-only', customClasspath: 'unavailable',
  configurationFolders: 'unavailable', shareAsProjectFile: 'separate-flow' });
const templateRows = Object.freeze([
  Object.freeze({ id: 'application', label: 'Application', create: true }),
  Object.freeze({ id: 'spring-boot', label: 'Spring Boot', create: false, reason: 'Use the separate Spring Boot configuration flow.' })
]);
const clone = value => structuredClone(value);
const fingerprint = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const failure = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_RUN_CONFIG_DIALOG' });

function createRunConfigurationDialog(workbench, { isTrusted = () => true, selectedId = null } = {}) {
  if (!workbench || !['listRunConfigurations', 'getSnapshot', 'saveRunConfiguration',
    'deleteRunConfiguration', 'start'].every(name => typeof workbench[name] === 'function')) {
    throw Error('A Java workbench with run configuration operations is required.');
  }
  const drafts = new Map(), removed = new Map(), discoveredTasks = new Map();
  const privateEnvironment = new Map();
  let selected = selectedId, busy = false, closed = false, problem = null, lastApply = null, appliedChanges = 0;

  const saved = () => workbench.listRunConfigurations();
  const savedById = id => saved().find(row => row.id === id);
  const assertOpen = () => { if (closed) throw failure('The run configuration dialog is closed.'); };
  const assertTrusted = () => { if (!isTrusted()) throw failure('Trust this workspace before editing run configurations.'); };
  const safeProblem = (error, step) => ({ step, message: error?.code === 'ROCKETBRAIN_RUN_CONFIG_DIALOG' ||
    error?.code === 'ROCKETBRAIN_JAVA_WORKBENCH' ? String(error.message).slice(0, 400) :
    'The run configuration operation failed. Review Java output and try again.' });
  const typeOf = value => value.springBoot ? 'spring-boot' : 'application';
  const allRows = () => saved().filter(row => !removed.has(row.id)).map(row => {
    const draft = drafts.get(row.id);
    return draft || { id: row.id, originalId: row.id, baseRevision: fingerprint(row),
      fields: row, dirty: false, created: false, beforeLaunchTaskId: undefined };
  }).concat([...drafts.values()].filter(row => row.created));
  const rowFor = id => allRows().find(row => row.id === id);
  const entry = () => selected ? rowFor(selected) : null;
  const selectFirst = () => { selected = allRows()[0]?.id || null; };
  if (selected && !rowFor(selected)) selected = null;
  if (!selected) selectFirst();

  function publicRow(row) {
    const value = row.fields;
    return { id: row.id, name: value.name, type: typeOf(value), created: row.created,
      dirty: row.dirty, invalid: !value.projectUri || !value.mainClass };
  }
  function publicSelection(row) {
    if (!row) return null;
    const value = row.fields;
    return { id: row.id, type: typeOf(value), created: row.created, dirty: row.dirty,
      name: value.name, projectUri: value.projectUri, mainClass: value.mainClass,
      projectName: value.projectName, javaHome: value.javaHome,
      args: clone(value.args || []), vmArgs: clone(value.vmArgs || []),
      environmentKeys: privateEnvironment.has(row.id)
        ? Object.keys(privateEnvironment.get(row.id)) : clone(value.environmentKeys || []),
      environmentValuesHidden: true, beforeLaunch: value.prelaunch || null,
      beforeLaunchTaskId: row.beforeLaunchTaskId ?? null,
      beforeLaunchChoices: clone(discoveredTasks.get(value.projectUri) || []) };
  }
  function snapshot() {
    assertOpen();
    const rows = allRows(), chosen = entry();
    const projects = workbench.getSnapshot().projects || [];
    return { selectedId: selected, configurations: rows.map(publicRow), selected: publicSelection(chosen),
      templates: clone(templateRows), projects: projects.map(project => ({ uri: project.uri, name: project.name,
        tool: project.tool, jdk: project.jdk || null, buildOnly: project.buildOnly === true })),
      limitations: clone(limits), restricted: !isTrusted(), busy,
      pendingRemovals: [...removed.keys()], lastApply, appliedChanges, problem,
      actions: { add: !busy && isTrusted(), apply: !busy && isTrusted() &&
        Boolean([...drafts.values()].some(row => row.dirty) || removed.size),
        ok: !busy && isTrusted(), run: !busy && isTrusted() && Boolean(chosen), cancel: !busy } };
  }
  function mutable(id = selected) {
    if (!id) throw failure('Select a run configuration.');
    if (removed.has(id)) throw failure('This run configuration is pending removal.');
    const pending = drafts.get(id);
    if (pending) return pending;
    const current = savedById(id);
    if (!current) throw failure('The selected run configuration no longer exists.');
    const row = { id, originalId: id, baseRevision: fingerprint(current), fields: clone(current),
      dirty: false, created: false, beforeLaunchTaskId: undefined };
    drafts.set(id, row);
    return row;
  }
  function checkDraft(row) {
    const value = row.fields;
    if (typeof value.name !== 'string' || !value.name.trim() || value.name.length > 120 || /[\0\r\n]/.test(value.name)) {
      throw failure('Give the run configuration a short name.');
    }
    if (typeof value.projectUri !== 'string' || !workbench.getSnapshot().projects.some(project => project.uri === value.projectUri)) {
      throw failure('Choose a currently imported Java project.');
    }
    if (typeof value.mainClass !== 'string' || !/^(?:[\p{L}_$][\p{L}\p{N}_$]*\.)*[\p{L}_$][\p{L}\p{N}_$]*$/u.test(value.mainClass)) {
      throw failure('Choose a Java main class from the current project.');
    }
    M.argumentsList(value.args);
    M.argumentsList(value.vmArgs);
    if (row.originalId && (!savedById(row.originalId) ||
      fingerprint(savedById(row.originalId)) !== row.baseRevision)) {
      throw failure('The saved run configuration changed. Reopen the dialog before applying edits.');
    }
  }
  async function applyPending() {
    const changed = [...drafts.values()].filter(row => row.dirty);
    const pendingRemoval = [...removed.entries()];
    const attempted = changed.length + pendingRemoval.length;
    let applied = 0;
    try {
      for (const row of changed) checkDraft(row);
      for (const [id, revision] of pendingRemoval) {
        if (!savedById(id) || fingerprint(savedById(id)) !== revision) {
          throw failure('A run configuration changed before removal. Reopen the dialog.');
        }
      }
      for (const [id] of pendingRemoval) {
        try { await workbench.deleteRunConfiguration(id); }
        catch (error) {
          if (!savedById(id)) {
            removed.delete(id); applied++; appliedChanges++;
            throw failure('The configuration was removed, but private value cleanup was not confirmed. Review Java output.');
          }
          throw error;
        }
        removed.delete(id); applied++; appliedChanges++;
      }
      for (const row of changed) {
        const value = row.fields;
        const options = { ...(row.originalId ? { configurationId: row.originalId } : {}),
          projectUri: value.projectUri, name: value.name, mainClass: value.mainClass,
          projectName: value.projectName || undefined, javaHome: value.javaHome || undefined,
          args: clone(value.args || []), vmArgs: clone(value.vmArgs || []),
          ...(row.beforeLaunchTaskId !== undefined ? { prelaunchTaskId: row.beforeLaunchTaskId } : {}),
          ...(privateEnvironment.has(row.id) ? { env: clone(privateEnvironment.get(row.id)) } : {}) };
        const stored = await workbench.saveRunConfiguration(options);
        drafts.delete(row.id); privateEnvironment.delete(row.id);
        if (selected === row.id) selected = stored.id;
        applied++; appliedChanges++;
      }
      if (selected && !rowFor(selected)) selectFirst();
      lastApply = { attempted, applied, partial: false };
      problem = null;
      return true;
    } catch (error) {
      lastApply = { attempted, applied, partial: applied > 0 };
      problem = safeProblem(error, 'apply');
      return false;
    }
  }
  async function dispatch(request) {
    assertOpen();
    if (!request || typeof request !== 'object' || Array.isArray(request)) throw failure('Choose a run configuration action.');
    const action = request.action;
    if (action === 'snapshot') return snapshot();
    if (action === 'cancel') {
      if (busy) throw failure('Wait for the current run configuration operation.');
      drafts.clear(); removed.clear(); privateEnvironment.clear(); discoveredTasks.clear(); closed = true;
      return { closed: true, appliedChanges };
    }
    if (busy) throw failure('Wait for the current run configuration operation.');
    assertTrusted(); problem = null;
    if (action === 'select') {
      if (!rowFor(request.id)) throw failure('The selected run configuration no longer exists.');
      selected = request.id; return snapshot();
    }
    if (action === 'add') {
      if (request.template !== 'application') throw failure('Only the Application template is supported in this dialog.');
      const project = workbench.getSnapshot().projects.find(item => !item.buildOnly);
      const id = 'draft:' + crypto.randomUUID();
      drafts.set(id, { id, originalId: null, baseRevision: null, created: true, dirty: true,
        fields: { name: 'Unnamed', projectUri: project?.uri || '', mainClass: '', projectName: '',
          javaHome: project?.jdk || '', args: [], vmArgs: [], environmentKeys: [] },
        beforeLaunchTaskId: undefined });
      selected = id; return snapshot();
    }
    if (action === 'edit') {
      const patch = request.values;
      if (!patch || typeof patch !== 'object' || Array.isArray(patch) ||
        Object.keys(patch).some(key => !fields.has(key))) throw failure('The run configuration edit contains unsupported fields.');
      const row = mutable();
      if (typeOf(row.fields) === 'spring-boot' &&
        ['projectUri', 'mainClass', 'projectName'].some(key => key in patch)) {
        throw failure('Use the Spring Boot configuration flow to change its application target.');
      }
      row.fields = { ...row.fields, ...clone(patch) }; row.dirty = true;
      return snapshot();
    }
    if (action === 'setEnvironment') {
      if (request.values && Object.keys(request.values).some(key =>
        ['__proto__', 'prototype', 'constructor'].includes(key))) throw failure('Invalid environment variable.');
      const value = M.environment(request.values);
      const row = mutable();
      privateEnvironment.set(row.id, value); row.dirty = true;
      return snapshot();
    }
    if (action === 'listBeforeLaunch') {
      const row = mutable();
      const projectUri = row.fields.projectUri;
      busy = true;
      let value;
      try { value = await workbench.discoverTasks({ projectUri, allowProjectExecution: true }); }
      finally { busy = false; }
      assertOpen(); assertTrusted();
      const tasks = Array.isArray(value) ? value : [];
      discoveredTasks.set(projectUri, tasks.map(task => ({ id: task.id, name: task.name,
        tool: task.tool, group: task.group || '' })));
      return snapshot();
    }
    if (action === 'setBeforeLaunch') {
      const row = mutable();
      const taskId = request.taskId;
      if (taskId !== null && (typeof taskId !== 'string' ||
        !discoveredTasks.get(row.fields.projectUri)?.some(task => task.id === taskId))) {
        throw failure('Choose one currently observed build task. Multiple Before Launch tasks are unavailable.');
      }
      row.beforeLaunchTaskId = taskId; row.dirty = true;
      return snapshot();
    }
    if (action === 'duplicate') {
      const source = entry(); if (!source) throw failure('Select a run configuration to duplicate.');
      if (source.fields.springBoot || source.fields.prelaunch ||
        (source.fields.environmentKeys || []).length || privateEnvironment.has(source.id)) {
        throw failure('Use the separate configuration flow to duplicate Spring, build, or private environment values.');
      }
      const id = 'draft:' + crypto.randomUUID();
      drafts.set(id, { id, originalId: null, baseRevision: null, created: true, dirty: true,
        fields: { ...clone(source.fields), id: undefined, name: source.fields.name + ' (copy)' },
        beforeLaunchTaskId: undefined });
      selected = id; return snapshot();
    }
    if (action === 'remove') {
      const row = entry(); if (!row) throw failure('Select a run configuration to remove.');
      if (row.created) { drafts.delete(row.id); privateEnvironment.delete(row.id); }
      else { removed.set(row.id, row.baseRevision); drafts.delete(row.id); privateEnvironment.delete(row.id); }
      selectFirst(); return snapshot();
    }
    if (action === 'saveTemporary' || action === 'editTemplateDefaults' || action === 'addBeforeLaunchStep') {
      throw failure('This IntelliJ configuration operation is not supported by the current Java engine.');
    }
    if (!['apply', 'ok', 'run'].includes(action)) throw failure('Choose a run configuration dialog action.');
    busy = true;
    let result;
    try {
      if (await applyPending()) {
        if (action === 'run') {
          if (!selected || !savedById(selected)) throw failure('Choose a saved run configuration before running.');
          const started = await workbench.start({ configurationId: selected, debug: request.debug === true });
          closed = true; discoveredTasks.clear();
          result = { closed: true, appliedChanges, started: {
            configurationId: started.configurationId, debug: started.debug, state: started.state } };
        } else if (action === 'ok') {
          closed = true; discoveredTasks.clear(); result = { closed: true, appliedChanges };
        }
      }
    } catch (error) {
      problem = safeProblem(error, action);
    } finally { busy = false; }
    return result || snapshot();
  }
  return { snapshot, dispatch, dispose() {
    drafts.clear(); removed.clear(); privateEnvironment.clear(); discoveredTasks.clear(); closed = true;
  } };
}

module.exports = { createRunConfigurationDialog, limits, templateRows };
