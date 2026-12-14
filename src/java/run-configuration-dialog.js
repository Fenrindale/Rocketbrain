'use strict';

const crypto = require('node:crypto');
const M = require('./workbench-model');
const Spring = require('./spring-launch');

const fields = new Set(['name', 'projectUri', 'mainClass', 'projectName', 'javaHome', 'args', 'vmArgs']);
const testFields = new Set(['name','projectUri','testKind','className','methodName','packageName']);
const buildFields = new Set(['name','projectUri','taskName']);
const limits = Object.freeze({ temporary: 'main-class-only', templateDefaults: 'unavailable',
  multipleBeforeLaunch: 'unavailable', remoteTargets: 'unavailable',
  workingDirectory: 'project-root-only', customClasspath: 'unavailable',
  configurationFolders: 'unavailable', shareAsProjectFile: 'separate-flow' });
const templateRows = Object.freeze([
  Object.freeze({ id: 'application', label: 'Application', create: true }),
  Object.freeze({ id: 'spring-boot', label: 'Spring Boot', create: true }),
  Object.freeze({ id: 'junit', label: 'JUnit', create: true }),
  Object.freeze({ id: 'testng', label: 'TestNG', create: true }),
  Object.freeze({ id: 'maven', label: 'Maven', create: true }),
  Object.freeze({ id: 'gradle', label: 'Gradle', create: true })
]);
const clone = value => structuredClone(value);
const fingerprint = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const failure = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_RUN_CONFIG_DIALOG' });

function createRunConfigurationDialog(workbench, { isTrusted = () => true, selectedId = null,
  temporaryConfigurations = null, additional = null, replaced = () => {} } = {}) {
  if (!workbench || !['listRunConfigurations', 'getSnapshot', 'saveRunConfiguration',
    'deleteRunConfiguration', 'start'].every(name => typeof workbench[name] === 'function')) {
    throw Error('A Java workbench with run configuration operations is required.');
  }
  const drafts = new Map(), removed = new Map(), temporaryRemoved = new Map(),
    discoveredTasks = new Map(), discoveredBuildTasks = new Map();
  const privateEnvironment = new Map();
  let selected = selectedId, busy = false, closed = false, problem = null, lastApply = null, appliedChanges = 0;

  const saved = () => workbench.listRunConfigurations().concat(additional?.list() || []);
  const savedById = id => saved().find(row => row.id === id);
  const assertOpen = () => { if (closed) throw failure('The run configuration dialog is closed.'); };
  const assertTrusted = () => { if (!isTrusted()) throw failure('Trust this workspace before editing run configurations.'); };
  const safeProblem = (error, step) => ({ step, message: error?.code === 'ROCKETBRAIN_RUN_CONFIG_DIALOG' ||
    error?.code === 'ROCKETBRAIN_JAVA_WORKBENCH' ? String(error.message).slice(0, 400) :
    'The run configuration operation failed. Review Java output and try again.' });
  const typeOf = value => value.type || (value.springBoot ? 'spring-boot' : 'application');
  const allRows = () => saved().filter(row => !removed.has(row.id)).map(row => {
    const draft = drafts.get(row.id);
    return draft || { id: row.id, originalId: row.id, baseRevision: fingerprint(row),
      fields: row, dirty: false, created: false, beforeLaunchTaskId: undefined };
  }).concat([...drafts.values()].filter(row => row.created),
    (temporaryConfigurations?.list() || []).filter(row => !temporaryRemoved.has(row.id)).map(row => ({ id: row.id, originalId: null,
      fields: { ...row, javaHome: '', args: [], vmArgs: [], environmentKeys: [] },
      dirty: false, created: false, temporary: true })));
  const rowFor = id => allRows().find(row => row.id === id);
  const entry = () => selected ? rowFor(selected) : null;
  const selectFirst = () => { selected = allRows()[0]?.id || null; };
  if (selected && !rowFor(selected)) selected = null;
  if (!selected) selectFirst();

  function publicRow(row) {
    const value = row.fields;
    return { id: row.id, name: value.name, type: typeOf(value), created: row.created,
      temporary: row.temporary === true,
      dirty: row.dirty, invalid: !value.projectUri || ['application','spring-boot'].includes(typeOf(value)) && !value.mainClass };
  }
  function publicSelection(row) {
    if (!row) return null;
    const value = row.fields;
    return { id: row.id, type: typeOf(value), created: row.created, dirty: row.dirty,
      temporary: row.temporary === true,
      name: value.name, projectUri: value.projectUri, mainClass: value.mainClass || '',
      projectName: value.projectName || '', javaHome: value.javaHome || '',
      args: clone(value.args || []), vmArgs: clone(value.vmArgs || []),
      testKind:value.testKind || 'class',className:value.className || '',methodName:value.methodName || '',
      packageName:value.packageName || '',taskName:value.taskName || '',
      buildTaskChoices:clone(discoveredBuildTasks.get(value.projectUri) || []),
      environmentKeys: privateEnvironment.has(row.id)
        ? Object.keys(privateEnvironment.get(row.id)) : clone(value.environmentKeys || []),
      environmentValuesHidden: true, beforeLaunch: value.prelaunch || null,
      springProfiles: clone(value.springBoot?.profiles || []),
      springProfileSource: value.springBoot?.profileSource || 'environment',
      beforeLaunchTaskId: row.beforeLaunchTaskId ?? null,
      beforeLaunchChoices: clone(discoveredTasks.get(value.projectUri) || []) };
  }
  function snapshot() {
    assertOpen();
    const rows = allRows(), chosen = entry();
    const projects = workbench.getSnapshot().projects || [];
    return { selectedId: selected, configurations: rows.map(publicRow), selected: publicSelection(chosen),
      templates: clone(templateRows.map(item=>({...item,create:item.create &&
        (['application','spring-boot'].includes(item.id)||Boolean(additional))}))), projects: projects.map(project => ({ uri: project.uri, name: project.name,
        tool: project.tool, jdk: project.jdk || null, buildOnly: project.buildOnly === true })),
      limitations: clone(limits), restricted: !isTrusted(), busy,
      pendingRemovals: [...removed.keys(), ...temporaryRemoved.keys()], lastApply, appliedChanges, problem,
      actions: { add: !busy && isTrusted(), apply: !busy && isTrusted() &&
        Boolean([...drafts.values()].some(row => row.dirty) || removed.size || temporaryRemoved.size),
        ok: !busy && isTrusted(), run: !busy && isTrusted() && Boolean(chosen && !chosen.temporary),
        debug: !busy && isTrusted() && Boolean(chosen && !chosen.temporary && !['maven','gradle'].includes(typeOf(chosen.fields))),
        saveTemporary: !busy && isTrusted() && Boolean(chosen?.temporary), cancel: !busy } };
  }
  function mutable(id = selected) {
    if (!id) throw failure('Select a run configuration.');
    if (removed.has(id)) throw failure('This run configuration is pending removal.');
    if (temporaryConfigurations?.get(id)) throw failure('Save this temporary configuration before editing it.');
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
    if (value.type) {
      if (!additional) throw failure('This run configuration template is unavailable.');
      additional.validate(value);
      if (row.originalId && (!savedById(row.originalId) ||
        fingerprint(savedById(row.originalId)) !== row.baseRevision)) {
        throw failure('The saved run configuration changed. Reopen the dialog before applying edits.');
      }
      return;
    }
    if (typeof value.mainClass !== 'string' || !/^(?:[\p{L}_$][\p{L}\p{N}_$]*\.)*[\p{L}_$][\p{L}\p{N}_$]*$/u.test(value.mainClass)) {
      throw failure('Choose a Java main class from the current project.');
    }
    M.argumentsList(value.args);
    M.argumentsList(value.vmArgs);
    if (row.created && value.springBoot) {
      try { Spring.springLaunchOptions(value.springBoot); }
      catch (error) { throw failure(error.message); }
    }
    if (row.originalId && (!savedById(row.originalId) ||
      fingerprint(savedById(row.originalId)) !== row.baseRevision)) {
      throw failure('The saved run configuration changed. Reopen the dialog before applying edits.');
    }
  }
  async function applyPending() {
    const changed = [...drafts.values()].filter(row => row.dirty);
    const pendingRemoval = [...removed.entries()];
    const pendingTemporaryRemoval = [...temporaryRemoved.entries()];
    const attempted = changed.length + pendingRemoval.length + pendingTemporaryRemoval.length;
    let applied = 0;
    try {
      for (const row of changed) checkDraft(row);
      for (const [id, revision] of pendingRemoval) {
        if (!savedById(id) || fingerprint(savedById(id)) !== revision) {
          throw failure('A run configuration changed before removal. Reopen the dialog.');
        }
      }
      for (const [id, revision] of pendingTemporaryRemoval) {
        const current = temporaryConfigurations?.get(id);
        if (!current || fingerprint(current) !== revision) {
          throw failure('A temporary configuration changed before removal. Reopen the dialog.');
        }
      }
      for (const [id] of pendingRemoval) {
        try { await (savedById(id)?.type ? additional.remove(id) : workbench.deleteRunConfiguration(id)); }
        catch (error) {
          if (!savedById(id)) {
            removed.delete(id); applied++; appliedChanges++;
            throw failure('The configuration was removed, but private value cleanup was not confirmed. Review Java output.');
          }
          throw error;
        }
        removed.delete(id); applied++; appliedChanges++;
      }
      for (const [id] of pendingTemporaryRemoval) {
        temporaryConfigurations.remove(id); temporaryRemoved.delete(id); applied++; appliedChanges++;
      }
      for (const row of changed) {
        const value = row.fields;
        if (value.type) {
          const stored = await additional.save(value,row.originalId);
          drafts.delete(row.id);
          if (selected === row.id) selected = stored.id;
          applied++; appliedChanges++;
          continue;
        }
        const options = { ...(row.originalId ? { configurationId: row.originalId } : {}),
          projectUri: value.projectUri, name: value.name, mainClass: value.mainClass,
          projectName: value.projectName || undefined, javaHome: value.javaHome || undefined,
          args: clone(value.args || []), vmArgs: clone(value.vmArgs || []),
          ...(row.beforeLaunchTaskId !== undefined ? { prelaunchTaskId: row.beforeLaunchTaskId } : {}),
          ...(privateEnvironment.has(row.id) ? { env: clone(privateEnvironment.get(row.id)) } : {}),
          ...(row.created && value.springBoot ? { springBoot: clone(value.springBoot) } : {}) };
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
      drafts.clear(); removed.clear(); temporaryRemoved.clear(); privateEnvironment.clear();
      discoveredTasks.clear(); discoveredBuildTasks.clear(); closed = true;
      return { closed: true, appliedChanges };
    }
    if (busy) throw failure('Wait for the current run configuration operation.');
    assertTrusted(); problem = null;
    if (action === 'select') {
      if (!rowFor(request.id)) throw failure('The selected run configuration no longer exists.');
      selected = request.id; return snapshot();
    }
    if (action === 'saveTemporary') {
      const temporary = temporaryConfigurations?.get(selected);
      if (!temporary) throw failure('Select an active temporary Java configuration.');
      busy = true;
      try {
        const stored = await workbench.saveRunConfiguration({ projectUri: temporary.projectUri,
          name: temporary.name, mainClass: temporary.mainClass, projectName: temporary.projectName,
          args: [], vmArgs: [] });
        await replaced(temporary.id, stored.id);
        temporaryConfigurations.remove(temporary.id);
        selected = stored.id;
        problem = null;
      } catch (error) { problem = safeProblem(error, 'saveTemporary'); }
      finally { busy = false; }
      return snapshot();
    }
    if (action === 'add') {
      if (!templateRows.some(item => item.id === request.template && item.create) ||
        !['application','spring-boot'].includes(request.template) && !additional) {
        throw failure('Choose an available run configuration template.');
      }
      const extra = !['application','spring-boot'].includes(request.template);
      const project = workbench.getSnapshot().projects.find(item =>
        extra ? ['maven','gradle'].includes(request.template) ? item.tool===request.template : !item.buildOnly : !item.buildOnly);
      const id = 'draft:' + crypto.randomUUID();
      drafts.set(id, { id, originalId: null, baseRevision: null, created: true, dirty: true,
        fields: extra ? {type:request.template,name:'Unnamed',projectUri:project?.uri || '',
          ...(['junit','testng'].includes(request.template)?
            {testKind:'class',className:'',methodName:'',packageName:''}:{taskName:''})} :
          { name: 'Unnamed', projectUri: project?.uri || '', mainClass: '', projectName: '',
            javaHome: project?.jdk || '', args: [], vmArgs: [], environmentKeys: [],
            ...(request.template === 'spring-boot' ? { springBoot: { profiles: [], profileSource: 'environment', properties: [] } } : {}) },
        beforeLaunchTaskId: undefined });
      selected = id; return snapshot();
    }
    if (action === 'edit') {
      const patch = request.values;
      const selectedType = typeOf(entry()?.fields || {});
      const allowed = ['junit','testng'].includes(selectedType) ? testFields :
        ['maven','gradle'].includes(selectedType) ? buildFields : fields;
      if (!patch || typeof patch !== 'object' || Array.isArray(patch) ||
        Object.keys(patch).some(key => !allowed.has(key))) throw failure('The run configuration edit contains unsupported fields.');
      const row = mutable();
      if (!row.created && typeOf(row.fields) === 'spring-boot' &&
        ['projectUri', 'mainClass', 'projectName'].some(key => key in patch)) {
        throw failure('Use the Spring Boot configuration flow to change its application target.');
      }
      row.fields = { ...row.fields, ...clone(patch) }; row.dirty = true;
      return snapshot();
    }
    if (action === 'setSpringProfiles') {
      const row = mutable();
      if (!row.created || typeOf(row.fields) !== 'spring-boot') {
        throw failure('Change saved Spring Boot launch settings in their separate configuration flow.');
      }
      if (!Array.isArray(request.profiles) || request.profiles.length > 16 ||
        typeof request.profileSource !== 'string') throw failure('Choose valid Spring Boot profiles and a delivery source.');
      row.fields.springBoot = { profiles: clone(request.profiles), profileSource: request.profileSource, properties: [] };
      row.dirty = true;
      return snapshot();
    }
    if (action === 'setEnvironment') {
      if (entry()?.fields?.type) throw failure('Environment overrides are unavailable for this template.');
      if (request.values && Object.keys(request.values).some(key =>
        ['__proto__', 'prototype', 'constructor'].includes(key))) throw failure('Invalid environment variable.');
      const value = M.environment(request.values);
      const row = mutable();
      privateEnvironment.set(row.id, value); row.dirty = true;
      return snapshot();
    }
    if (action === 'listBeforeLaunch') {
      const row = mutable();
      if (row.fields.type) throw failure('Before Launch tasks are unavailable for this template.');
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
      if (row.fields.type) throw failure('Before Launch tasks are unavailable for this template.');
      const taskId = request.taskId;
      if (taskId !== null && (typeof taskId !== 'string' ||
        !discoveredTasks.get(row.fields.projectUri)?.some(task => task.id === taskId))) {
        throw failure('Choose one currently observed build task. Multiple Before Launch tasks are unavailable.');
      }
      row.beforeLaunchTaskId = taskId; row.dirty = true;
      return snapshot();
    }
    if (action === 'listBuildTasks') {
      const row=entry();
      if (!row || !['maven','gradle'].includes(typeOf(row.fields)) || !additional)
        throw failure('Select a Maven or Gradle run configuration.');
      busy=true;
      try {
        const tasks=await additional.discoverTasks(row.fields.projectUri);
        discoveredBuildTasks.set(row.fields.projectUri,tasks.filter(task=>task.tool===row.fields.type)
          .map(task=>({id:task.id,name:task.name,tool:task.tool})));
      } finally {busy=false;}
      assertOpen();assertTrusted();
      return snapshot();
    }
    if (action === 'duplicate') {
      const source = entry(); if (!source) throw failure('Select a run configuration to duplicate.');
      if (!source.fields.type && (source.fields.springBoot || source.fields.prelaunch ||
        (source.fields.environmentKeys || []).length || privateEnvironment.has(source.id))) {
        throw failure('Use the separate configuration flow to duplicate Spring, build, or private environment values.');
      }
      const id = 'draft:' + crypto.randomUUID(), taken = new Set(snapshot().configurations.map(item => item.name));
      const base = source.fields.name.replace(/ \(\d+\)$/u, '');
      let number = 1; while (taken.has(`${base} (${number})`)) number++;
      drafts.set(id, { id, originalId: null, baseRevision: null, created: true, dirty: true,
        fields: { ...clone(source.fields), id: undefined, name: `${base} (${number})` },
        beforeLaunchTaskId: undefined });
      selected = id; return snapshot();
    }
    if (action === 'remove') {
      const row = entry(); if (!row) throw failure('Select a run configuration to remove.');
      if (row.temporary) temporaryRemoved.set(row.id, fingerprint(temporaryConfigurations.get(row.id)));
      else if (row.created) { drafts.delete(row.id); privateEnvironment.delete(row.id); }
      else { removed.set(row.id, row.baseRevision); drafts.delete(row.id); privateEnvironment.delete(row.id); }
      selectFirst(); return snapshot();
    }
    if (action === 'editTemplateDefaults' || action === 'addBeforeLaunchStep') {
      throw failure('This IntelliJ configuration operation is not supported by the current Java engine.');
    }
    if (!['apply', 'ok', 'run'].includes(action)) throw failure('Choose a run configuration dialog action.');
    busy = true;
    let result;
    try {
      if (await applyPending()) {
        if (action === 'run') {
          if (!selected || !savedById(selected)) throw failure('Choose a saved run configuration before running.');
          const stored=savedById(selected);
          const started = stored?.type ? await additional.run(selected,{debug:request.debug===true}) :
            await workbench.start({ configurationId: selected, debug: request.debug === true });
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
    drafts.clear(); removed.clear(); temporaryRemoved.clear(); privateEnvironment.clear();
    discoveredTasks.clear(); discoveredBuildTasks.clear(); closed = true;
  } };
}

module.exports = { createRunConfigurationDialog, limits, templateRows };
