'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {createHash,randomUUID} = require('node:crypto');
const {fileURLToPath} = require('node:url');

const STORAGE_KEY = 'rocketbrain.java.oneShotBreakpoints.v1';
const MAX_RESERVATIONS = 64;
const MAX_SOURCE_BYTES = 1024 * 1024;
const equalPath = (first,second) => path.relative(first,second) === '';

function inside(root,file) {
  const relative = path.relative(root,file);
  return !!relative && relative !== '..' && !relative.startsWith('..'+path.sep) && !path.isAbsolute(relative);
}

function physical(value) {
  if (typeof value !== 'string' || !value || value.length > 4096) return;
  try {
    const file = value.startsWith('file:') ? fileURLToPath(value) : value;
    if (!path.isAbsolute(file)) return;
    const real = fs.realpathSync.native(file);
    if (equalPath(file,real)) return real;
  } catch { return undefined; }
}

function sourceFingerprint(file,folder) {
  if (!physical(file) || !physical(folder) || !inside(folder,file) || !/\.java$/iu.test(file)) return;
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > MAX_SOURCE_BYTES) return;
    const content = fs.readFileSync(file);
    if (content.length === stat.size) return createHash('sha256').update(content).digest('hex');
  } catch { return undefined; }
}

function valid(record) {
  return record && typeof record.id === 'string' && /^[a-f0-9-]{36}$/u.test(record.id) &&
    typeof record.file === 'string' && typeof record.folder === 'string' && record.file.length <= 4096 &&
    record.folder.length <= 4096 && path.isAbsolute(record.file) && path.isAbsolute(record.folder) &&
    inside(record.folder,record.file) && /\.java$/iu.test(record.file) && /^[a-f0-9]{64}$/u.test(record.sha256) &&
    Number.isSafeInteger(record.line) && record.line > 0;
}

function launchScope(session,projects) {
  const configuration = session?.configuration;
  const uri = session?.workspaceFolder?.uri;
  if (session?.type !== 'rocketbrain-java' || configuration?.request !== 'launch' || configuration.noDebug ||
      uri?.scheme !== 'file' || uri.authority || uri.query || uri.fragment) return;
  const folder = physical(uri.fsPath);
  if (!folder) return;
  const paths = name => Array.isArray(configuration[name]) ? configuration[name].slice(0,2000).map(physical).filter(Boolean) : [];
  const binaries = [...paths('classPaths'),...paths('modulePaths')];
  const sources = paths('sourcePaths');
  const cwd = physical(configuration.cwd);
  return record => {
    if (!equalPath(record.folder,folder)) return false;
    const owner = projects.filter(project=>!project.buildOnly && inside(project.root,record.file) &&
      project.sourceRoots?.some(source=>!source.unavailable && inside(source.path,record.file)))
      .sort((first,second)=>second.root.length-first.root.length)[0];
    if (!owner) return true;
    const outputs = (owner.outputRoots || []).filter(item=>!item.unavailable && typeof item.path === 'string');
    if (outputs.length && binaries.length) return outputs.some(item=>binaries.some(binary=>equalPath(binary,item.path)));
    return !!(cwd && equalPath(cwd,owner.root) || sources.some(source=>inside(owner.root,source) && inside(source,record.file)));
  };
}

class BreakpointReservations {
  constructor(workspaceState,onChange = ()=>{}) {
    this.workspaceState = workspaceState;
    this.onChange = onChange;
    const stored = workspaceState?.get(STORAGE_KEY,[]);
    this.saved = Array.isArray(stored) ? stored.slice(0,MAX_RESERVATIONS).filter(valid) : [];
    this.claimed = new Map();
    this.pending = Promise.resolve();
  }

  serialize(operation) {
    const result = this.pending.then(operation);
    this.pending = result.catch(()=>{});
    return result;
  }

  async persist(records) {
    await this.workspaceState?.update(STORAGE_KEY,records);
    this.saved = records;
    const ids = new Set(records.map(record=>record.id));
    for (const id of this.claimed.keys()) if (!ids.has(id)) this.claimed.delete(id);
    this.onChange();
  }

  entries(file) {
    const records = this.saved.filter(item=>equalPath(item.file,file));
    if (!records.length) return [];
    const sha256 = sourceFingerprint(records[0].file,records[0].folder);
    return records.filter(item=>item.sha256===sha256 && !this.claimed.has(item.id));
  }

  hasPending() { return this.saved.length > 0; }

  toggle(file,folder,line,isCurrent = () => true) {
    return this.serialize(async()=>{
      if (!isCurrent() || !Number.isSafeInteger(line) || line <= 0) throw Error('The Java line changed before it could be reserved.');
      const sha256 = sourceFingerprint(file,folder);
      if (!sha256) throw Error('Choose a saved physical Java source file inside the workspace.');
      const matching = this.saved.find(item=>equalPath(item.file,file) && item.line===line && item.sha256===sha256);
      const remaining = this.saved.filter(item=>!equalPath(item.file,file) || (item.sha256===sha256 && item!==matching));
      if (!matching && remaining.length >= MAX_RESERVATIONS) throw Error('Remove a pending one-shot breakpoint before reserving another.');
      await this.persist(matching ? remaining : [...remaining,{id:randomUUID(),file,folder,line,sha256}]);
      return {armed:!matching,queued:!matching,verified:false};
    });
  }

  claim(session,projects,canClaim = ()=>true) {
    return this.serialize(()=>{
      const scope = launchScope(session,projects);
      if (!scope || !canClaim()) return [];
      const snapshots = new Map(), acquired = [];
      for (const record of this.saved) {
        if (this.claimed.has(record.id) || !scope(record)) continue;
        if (!snapshots.has(record.file)) snapshots.set(record.file,sourceFingerprint(record.file,record.folder));
        if (snapshots.get(record.file) !== record.sha256) continue;
        const lease = Object.freeze({session,record});
        this.claimed.set(record.id,lease);
        acquired.push(lease);
      }
      if (acquired.length) this.onChange();
      return acquired;
    });
  }

  current(lease) {
    const record = lease.record;
    return this.claimed.get(record.id) === lease && sourceFingerprint(record.file,record.folder) === record.sha256;
  }

  consume(lease) {
    return this.serialize(async()=>{
      if (!this.current(lease)) return false;
      await this.persist(this.saved.filter(item=>item!==lease.record));
      return true;
    });
  }

  invalidate(file) {
    return this.serialize(async()=>{
      const records = this.saved.filter(item=>!equalPath(item.file,file));
      if (records.length !== this.saved.length) await this.persist(records);
    });
  }

  release(session) {
    for (const [id,lease] of this.claimed) if (lease.session===session) this.claimed.delete(id);
    this.onChange();
  }
}

module.exports = {BreakpointReservations,STORAGE_KEY};
