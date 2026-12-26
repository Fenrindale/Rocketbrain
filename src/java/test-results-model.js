'use strict';

const {randomUUID} = require('node:crypto');

const MAX_SESSIONS = 10;
const MAX_RESTORED = 20;
const MAX_NODES = 15000;
const MAX_VIEW_NODES = 6000;
const MAX_OUTPUT = 262144;
const MAX_FAILURE = 16384;

const bounded = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';
// The values of a failed comparison: those the runner gives, or those the message of JUnit 4 or JUnit 5 names
// ("expected:<8> but was:<12>", "expected: <8> but was: <12>"), as IntelliJ IDEA reads them.
function compared(error, limit) {
  if (typeof error.expected === 'string' && typeof error.actual === 'string' && (error.expected || error.actual)) {
    return { expected: error.expected.slice(0, limit), actual: error.actual.slice(0, limit) };
  }
  const found = /expected: ?<([\s\S]*)> but was: ?<([\s\S]*)>$/u.exec(String(error.message || '').trim());
  return found ? { expected: found[1].slice(0, limit), actual: found[2].slice(0, limit) } : { expected: null, actual: null };
}
const nodeId = (projectId, testId) => JSON.stringify([projectId, testId]);
const failureStatus = value => ['failed', 'error', 'errored'].includes(value);
const skippedStatus = value => ['skipped', 'ignored', 'aborted', 'ABORTED'].includes(value);

function createTestResultsStore() {
  const sessions = [];
  // Runs read from files: they have tabs, but are no runs of this window.
  const restored = [];
  const listeners = new Set();
  let revision = 0;
  const changed = () => {
    revision++;
    for (const listener of [...listeners]) listener(revision);
  };
  const session = id => sessions.find(item => item.id === id) ?? restored.find(item => item.id === id);
  function addNode(run, projectId, data, nativeId) {
    if (!data || typeof data.id !== 'string' || !data.id || data.id.length > 4096 || run.nodes.size >= MAX_NODES) return null;
    const id = nodeId(projectId, data.id);
    let node = run.nodes.get(id);
    if (node) return node;
    node = {
      id, projectId, testId: data.id, nativeId: nativeId || null,
      parentId: data.parentId ? nodeId(projectId, data.parentId) : nodeId(projectId, '@project'),
      kind: data.kind === 'test' ? 'test' : 'suite',
      label: bounded(data.label || data.methodName || data.className || data.id, 512),
      className: bounded(data.className, 512), methodName: bounded(data.methodName, 256),
      uri: bounded(data.uri, 4096), line: Number.isInteger(data.line) && data.line >= 0 ? data.line : null,
      status: 'pending', durationMs: null, failure: null, output: '', order: run.nodes.size
    };
    run.nodes.set(id, node);
    return node;
  }
  // A run started by a run configuration keeps its id as owner; a debug run is shown by the Debug window.
  function begin({title, projects = [], tests = [], selectionNativeIds = [], owner = null, debug = false, coverage = false, measures, chosen}) {
    const run = {
      id: randomUUID(), title: bounded(title, 256), owner: typeof owner === 'string' ? bounded(owner, 4096) : null, debug: debug === true, ...(coverage === true && { coverage: true, measures }), ...(chosen && { chosen }), startedAt: Date.now(), endedAt: null,
      state: 'running', projects: projects.map(item => ({id:item.id, label:bounded(item.label,256),
        framework:item.framework === 'testng' ? 'testng' : 'junit'})),
      nodes: new Map(), output: '', selectionNativeIds: [...new Set(selectionNativeIds)], omittedNodes: 0,
      activeTests: new Map(), runningNodeId: null
    };
    for (const project of run.projects) run.nodes.set(nodeId(project.id, '@project'), {
      id: nodeId(project.id, '@project'), projectId: project.id, testId: '@project', nativeId: null,
      parentId: null, kind: 'project', label: project.label, status: 'pending',
      durationMs: null, failure: null, output: '', order: run.nodes.size
    });
    for (const item of tests) addNode(run, item.projectId, item.data, item.nativeId);
    sessions.unshift(run);
    while (sessions.length > MAX_SESSIONS) sessions.pop();
    changed();
    return run.id;
  }
  /** A finished run from its file (`readTestRun`). */
  function restore({ title, startedAt, endedAt, projects, nodes, chosen, owner }) {
    const run = { id: randomUUID(), title: bounded(title, 256), owner: typeof owner === 'string' ? bounded(owner, 4096) : null, debug: false, restored: true, ...(chosen && { chosen }), startedAt, endedAt, state: 'completed', projects, nodes: new Map(nodes.map(node => [node.id, node])),
      output: '', selectionNativeIds: [], omittedNodes: 0, activeTests: new Map(), runningNodeId: null };
    restored.unshift(run); while (restored.length > MAX_RESTORED) restored.pop();
    return run.id;
  }
  function record(id, projectId, event, nativeId) {
    const run = session(id);
    if (!run || run.state !== 'running') return false;
    const data = event?.test || event?.identifier;
    const node = addNode(run, projectId, data, nativeId);
    if (!node) return false;
    if (nativeId) node.nativeId = nativeId;
    if (event.type === 'start' || event.type === 'started') {
      node.status = 'running'; node.startedAt = Date.now();
      if (node.kind === 'test') {
        run.activeTests.delete(node.id);
        run.activeTests.set(node.id,true);
        run.runningNodeId = node.id;
      }
    }
    else if (event.type === 'skipped') { node.status = 'skipped'; node.reason = bounded(event.reason, 4096) || null; }
    else if (event.type === 'finish' || event.type === 'finished') {
      const result = event.status || event.state;
      node.status = ['SUCCESSFUL', 'passed', 'succeeded'].includes(result) ? 'passed' :
        skippedStatus(result) ? 'skipped' : 'failed';
      // The runner may give no time; then the time from its start event to this one stands for it.
      node.durationMs = Number.isFinite(event.durationMs) && event.durationMs >= 0 ? event.durationMs : Number.isFinite(node.startedAt) ? Math.max(0, Date.now() - node.startedAt) : null;
      if (node.status === 'failed') {
        const error = event.error || event.failure || {};
        node.failure = {
          message: bounded(error.message || event.message || 'Java test failed', 2048),
          stack: bounded(error.stack, MAX_FAILURE),
          ...compared(error, MAX_FAILURE),
          frames: Array.isArray(error.frames) ? error.frames.slice(0, 20).map(frame => ({
            uri: bounded(frame.uri, 4096), line: Number.isInteger(frame.line) ? frame.line : null
          })) : []
        };
      }
    }
    if (event.type === 'skipped' || event.type === 'finish' || event.type === 'finished') {
      run.activeTests.delete(node.id);
      if (run.runningNodeId === node.id) run.runningNodeId = [...run.activeTests.keys()].at(-1) || null;
    }
    changed();
    return true;
  }
  function appendOutput(id, value, projectId, testId) {
    const run = session(id);
    if (!run || run.state !== 'running') return false;
    const text = (typeof value === 'string' ? value : String(value ?? '')).slice(-MAX_OUTPUT);
    run.output = (run.output + text).slice(-MAX_OUTPUT);
    // Output of no test belongs to its project: the console of the root shows it before that of the tests.
    const node = projectId && testId && run.nodes.get(nodeId(projectId, testId)) || projectId && run.nodes.get(nodeId(projectId, '@project')) ||
      [...run.nodes.values()].find(item => item.kind === 'project');
    if (node) node.output = (node.output + text).slice(-MAX_OUTPUT);
    changed();
    return true;
  }
  function finish(id, state) {
    const run = session(id);
    if (!run || run.state !== 'running') return false;
    run.state = state === 'cancelled' ? 'cancelled' : state === 'completed' ? 'completed' : 'errored';
    run.endedAt = Date.now();
    run.activeTests.clear();
    run.runningNodeId = null;
    for (const node of run.nodes.values()) if (node.kind === 'test' && ['running','pending'].includes(node.status)) {
      node.status = run.state === 'completed' ? 'skipped' : 'terminated';
    }
    changed();
    return true;
  }
  function statusOf(run, node, children, seen = new Set()) {
    if (seen.has(node.id)) return node.status;
    seen.add(node.id);
    const descendants = (children.get(node.id) || []).map(child => statusOf(run, child, children, seen));
    if (descendants.some(failureStatus)) return 'failed';
    if (descendants.some(value => value === 'running')) return 'running';
    if (descendants.some(value => value === 'terminated')) return 'terminated';
    if (descendants.length && descendants.every(value => value === 'skipped')) return 'skipped';
    if (descendants.length && descendants.every(value => value === 'passed' || value === 'skipped')) return 'passed';
    return node.status;
  }
  function snapshot() {
    const selected = sessions[0];
    return {revision, selectedSessionId:selected?.id || null,
      sessions:sessions.map(run => ({id:run.id,title:run.title,owner:run.owner,debug:run.debug,startedAt:run.startedAt,endedAt:run.endedAt,
        state:run.state,projects:run.projects,selectionNativeIds:run.selectionNativeIds})),
      current:selected ? detail(selected.id) : null};
  }
  function detail(id) {
    const run = session(id);
    if (!run) return null;
    const children = new Map();
    for (const node of run.nodes.values()) if (node.parentId) {
      const parent = run.nodes.has(node.parentId) ? node.parentId : nodeId(node.projectId,'@project');
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(node);
    }
    const nodes = [...run.nodes.values()].slice(0, MAX_VIEW_NODES).map(node => ({
      ...node, parentId: node.parentId && run.nodes.has(node.parentId) ? node.parentId :
        node.kind === 'project' ? null : nodeId(node.projectId,'@project'),
      status:statusOf(run,node,children)
    }));
    return {id:run.id,title:run.title,owner:run.owner,debug:run.debug,...(run.coverage && {coverage:true,measures:run.measures}),...(run.restored && {restored:true}),...(run.chosen && {chosen:run.chosen}),state:run.state,startedAt:run.startedAt,endedAt:run.endedAt,
      projects:run.projects,selectionNativeIds:[...run.selectionNativeIds],runningNodeId:run.runningNodeId,nodes,
      omittedNodes:Math.max(0,run.nodes.size - nodes.length),output:run.output};
  }
  function targets(id, kind, targetId) {
    const run = session(id);
    if (!run || !['all','failed','one'].includes(kind)) return null;
    if (kind === 'all') return [...run.selectionNativeIds];
    if (kind === 'one') {
      const node = run.nodes.get(targetId);
      return node?.kind === 'test' && node.nativeId ? [node.nativeId] : null;
    }
    return [...run.nodes.values()].filter(node => node.kind === 'test' && node.status === 'failed' && node.nativeId)
      .map(node => node.nativeId);
  }
  // How the tests of the matching sources ended last: the newest run that knows a test counts.
  function outcomes(matches) {
    const known = new Map(), found = [];
    for (const run of sessions) {
      const here = new Map();
      for (const node of run.nodes.values()) {
        if (node.kind !== 'test' || !node.methodName || !node.uri || !['passed','failed','skipped'].includes(node.status)) continue;
        if (!known.has(node.uri)) known.set(node.uri,matches(node.uri));
        const key = node.className+'#'+node.methodName, before = here.get(key);
        if (known.get(node.uri) && !found.some(item=>item.key === key) && before?.status !== 'failed') here.set(key,{key,className:node.className,methodName:node.methodName,status:node.status});
      }
      found.push(...here.values());
    }
    return found.map(({key,...item})=>item);
  }
  return {begin,restore,record,appendOutput,finish,snapshot,detail,targets,outcomes,
    getNode:(id,targetId)=>session(id)?.nodes.get(targetId) || null,
    subscribe(listener){listeners.add(listener);return {dispose(){listeners.delete(listener);}};},
    dispose(){listeners.clear();sessions.length=0;restored.length=0;}};
}

const simpleName = value => String(value || '').split('.').at(-1);
// IntelliJ IDEA names a run of one test `Class.method`, of one class by the class and of a package `package in project`.
function runName(nodes, project) {
  if (nodes.length !== 1 || !nodes[0]) return undefined;
  const [node] = nodes;
  if (node.kind === 'test' && node.methodName) return `${simpleName(node.className)}.${node.methodName}`;
  if (node.className && !node.methodName) return simpleName(node.className);
  if (!node.label) return undefined;
  return project ? `${node.label} in ${project}` : node.label;
}

module.exports = {createTestResultsStore,runName,nodeId,MAX_SESSIONS,MAX_VIEW_NODES,MAX_OUTPUT};
