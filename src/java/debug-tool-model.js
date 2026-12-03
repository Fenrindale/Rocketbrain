'use strict';

const MAX_SESSIONS = 8;
const MAX_THREADS = 128;
const MAX_FRAMES = 96;
const MAX_SCOPES = 16;
const MAX_VARIABLES = 256;
const MAX_OUTPUT = 64 * 1024;
const MAX_WATCHES = 32;
const safeId = value => Number.isSafeInteger(value) && value > 0;
const short = (value, limit = 512) => String(value ?? '').slice(0, limit);

function createDebugToolModel() {
  const records = new Map();
  let selectedId;
  function record(id) { return records.get(id); }
  function start(id, label) {
    if (typeof id !== 'string' || !id || id.length > 256) return null;
    let current = record(id);
    if (!current) {
      if (records.size >= MAX_SESSIONS) {
        const disposable = [...records.values()].find(item => item.state === 'terminated');
        if (!disposable) return null;
        records.delete(disposable.id);
      }
      current = { id, label:short(label || 'Java', 200), state:'starting', generation:0,
        revision:0, threadId:null, frameId:null, threads:[], frames:[], scopes:[], variables:[],
        watches:[], watchCounter:0, output:'', truncated:false, reason:'', failure:'' };
      records.set(id,current);
    }
    selectedId = id;
    return current;
  }
  function invalidate(current, state) {
    current.generation++;
    current.revision++;
    current.state = state;
    current.threadId = null;
    current.frameId = null;
    current.threads = [];
    current.frames = [];
    current.scopes = [];
    current.variables = [];
    for (const watch of current.watches) watch.result = null;
  }
  function event(id, name, body = {}) {
    const current = record(id);
    if (!current) return false;
    if (name === 'stopped') {
      invalidate(current,'paused');
      current.threadId = safeId(body.threadId) ? body.threadId : null;
      current.reason = short(body.reason,120);
    } else if (name === 'continued') invalidate(current,'running');
    else if (name === 'terminated') invalidate(current,'terminated');
    else if (name === 'output' && ['stdout','stderr','console'].includes(body.category) &&
        typeof body.output === 'string') {
      current.truncated ||= current.output.length + body.output.length > MAX_OUTPUT;
      current.output = (current.output + body.output.slice(-MAX_OUTPUT)).slice(-MAX_OUTPUT);
    } else return false;
    return true;
  }
  function fail(id, message) {
    const current = record(id);
    if (!current) return;
    current.failure = short(message,300);
  }
  function select(id) {
    if (!record(id)) return false;
    selectedId = id;
    return true;
  }
  function token(id = selectedId) {
    const current = record(id);
    return current?.state === 'paused' ? Object.freeze({ id, generation:current.generation,
      revision:current.revision, threadId:current.threadId, frameId:current.frameId }) : null;
  }
  function current(tokenValue) {
    const target = record(tokenValue?.id);
    return !!target && target.state === 'paused' && target.generation === tokenValue.generation &&
      target.revision === tokenValue.revision && target.threadId === tokenValue.threadId &&
      target.frameId === tokenValue.frameId;
  }
  function setThreads(tokenValue, rows) {
    if (!current(tokenValue) || !Array.isArray(rows)) return false;
    const target = record(tokenValue.id);
    target.threads = rows.slice(0,MAX_THREADS).filter(row => safeId(row?.id)).map(row => ({
      id:row.id, name:short(row.name,200)
    }));
    if (!target.threads.some(row => row.id === target.threadId)) target.threadId = target.threads[0]?.id ?? null;
    return true;
  }
  function selectThread(id, threadId) {
    const target = record(id);
    if (target?.state !== 'paused' || !target.threads.some(row => row.id === threadId)) return false;
    if (target.threadId !== threadId) {
      target.revision++;
      target.threadId = threadId;
      target.frameId = null;
      target.frames = [];
      target.scopes = [];
      target.variables = [];
      for (const watch of target.watches) watch.result = null;
    }
    return true;
  }
  function setFrames(tokenValue, rows) {
    if (!current(tokenValue) || !Array.isArray(rows)) return false;
    const target = record(tokenValue.id);
    target.frames = rows.slice(0,MAX_FRAMES).filter(row => safeId(row?.id)).map(row => ({
      id:row.id, name:short(row.name,300), line:safeId(row.line) ? row.line : null,
      sourcePath:typeof row.source?.path === 'string' ? row.source.path.slice(0,4096) : null
    }));
    if (!target.frameId && target.frames.length) target.frameId = target.frames[0].id;
    return true;
  }
  function selectFrame(id, frameId) {
    const target = record(id);
    if (target?.state !== 'paused' || !target.frames.some(row => row.id === frameId)) return false;
    if (target.frameId !== frameId) {
      target.revision++;
      target.frameId = frameId;
      target.scopes = [];
      target.variables = [];
      for (const watch of target.watches) watch.result = null;
    }
    return true;
  }
  function setVariables(tokenValue, scopes, variables) {
    if (!current(tokenValue) || !Array.isArray(scopes) || !Array.isArray(variables)) return false;
    const target = record(tokenValue.id);
    target.scopes = scopes.slice(0,MAX_SCOPES).map(row => ({ name:short(row?.name,120),
      variablesReference:safeId(row?.variablesReference) ? row.variablesReference : 0 }));
    target.variables = variables.slice(0,MAX_VARIABLES).map(row => ({
      scope:short(row?.scope,120), name:short(row?.name,256), value:short(row?.value,2048),
      type:short(row?.type,256), variablesReference:safeId(row?.variablesReference) ? row.variablesReference : 0
    }));
    return true;
  }
  function addWatch(id, expression) {
    const target = record(id);
    if (!target || typeof expression !== 'string' || !expression.trim() || expression.length > 1024 ||
        expression.includes('\0') || target.watches.length >= MAX_WATCHES) return false;
    const text = expression.trim();
    if (target.watches.some(row => row.expression === text)) return false;
    target.watches.push({ id:`watch-${++target.watchCounter}`, expression:text, result:null });
    return true;
  }
  function removeWatch(id, watchId) {
    const target = record(id);
    if (!target) return false;
    const before = target.watches.length;
    target.watches = target.watches.filter(row => row.id !== watchId);
    return before !== target.watches.length;
  }
  function setWatchResult(tokenValue, watchId, result) {
    if (!current(tokenValue)) return false;
    const watch = record(tokenValue.id).watches.find(row => row.id === watchId);
    if (!watch) return false;
    watch.result = { value:short(result?.result,2048), type:short(result?.type,256),
      error:short(result?.error,300) };
    return true;
  }
  function snapshot() {
    return { selectedId, sessions:[...records.values()].map(item => ({
      id:item.id,label:item.label,state:item.state,generation:item.generation,revision:item.revision,
      threadId:item.threadId,frameId:item.frameId,reason:item.reason,failure:item.failure,
      threads:item.threads.map(row=>({...row})),frames:item.frames.map(row=>({...row})),
      scopes:item.scopes.map(row=>({...row})),variables:item.variables.map(row=>({...row})),
      watches:item.watches.map(row=>({...row,result:row.result&&{...row.result}})),
      output:(item.truncated ? '[Earlier output omitted]\n' : '')+item.output
    }))};
  }
  return {start,event,fail,select,token,current,setThreads,selectThread,setFrames,selectFrame,
    setVariables,addWatch,removeWatch,setWatchResult,snapshot,record};
}

module.exports = {createDebugToolModel,MAX_THREADS,MAX_FRAMES,MAX_VARIABLES,MAX_WATCHES};
