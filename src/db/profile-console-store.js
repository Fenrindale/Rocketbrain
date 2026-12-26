'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {randomUUID,createHash} = require('node:crypto');
const {renameOverSync} = require('../replace-file');

const format = 'RocketbrainProfileSqlConsole-v1';
const profileIdPattern = /^[a-f\d-]{36}$/i;
const consoleIdPattern = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const uriPathPattern = /^\/([a-f\d-]{36})\/([a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})-([^/]+)\.sql$/iu;
const keys = ['format','profileId','id','uri','name','database','text','ctime','mtime','digest'].sort();
const maxBytes = 256*1024, maxEnvelopeBytes = 2*maxBytes, maxFiles = 48;
const safeName = value => String(value || '').replace(/[^\p{L}\p{N} _-]+/gu,' ').trim().slice(0,48) || 'SQL Console';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function createProfileConsoleStore(storageUri,vscode) {
  if (storageUri?.scheme !== 'file' || !path.isAbsolute(storageUri.fsPath || '')) {
    throw Error('Local application storage is required for SQL consoles.');
  }
  const root = path.join(path.resolve(storageUri.fsPath),'profile-sql-consoles');
  function directory(target,{create=false}={}) {
    let current = path.parse(target).root;
    for (const part of target.slice(current.length).split(path.sep).filter(Boolean)) {
      current = path.join(current,part);
      try {
        const info = fs.lstatSync(current);
        if (!info.isDirectory() || info.isSymbolicLink()) throw Error('SQL console storage contains a link or non-directory entry.');
      } catch (problem) {
        if (!create || problem.code !== 'ENOENT') throw problem;
        try { fs.mkdirSync(current); }
        catch (race) { if (race.code !== 'EEXIST') throw race; }
        const info = fs.lstatSync(current);
        if (!info.isDirectory() || info.isSymbolicLink()) throw Error('SQL console storage contains a link or non-directory entry.');
      }
    }
  }
  function profileDirectory(profileId) {
    if (!profileIdPattern.test(profileId || '')) throw Error('Choose a saved data source.');
    return path.join(root,profileId.toLowerCase());
  }
  const address = (profileId,id,name) => vscode.Uri.from({scheme:'rocketbrain-profile-sql',
    path:`/${profileId.toLowerCase()}/${id.toLowerCase()}-${name}.sql`});
  function selected(uri) {
    if (uri?.scheme !== 'rocketbrain-profile-sql' || uri.authority || uri.query || uri.fragment) return null;
    const match = uriPathPattern.exec(uri.path || '');
    if (!match || !consoleIdPattern.test(match[2]) || safeName(match[3]) !== match[3]) return null;
    return {profileId:match[1].toLowerCase(),id:match[2].toLowerCase(),name:match[3]};
  }
  const fileFor = ({profileId,id}) => path.join(profileDirectory(profileId),id.toLowerCase()+'.json');
  function regular(file) {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > maxEnvelopeBytes) {
      throw Error('The saved SQL console is not a bounded regular file.');
    }
  }
  function read(file,identity) {
    directory(path.dirname(file));
    regular(file);
    let value;
    try { value=JSON.parse(fs.readFileSync(file,'utf8')); }
    catch { throw Error('The saved SQL console is corrupt. Its file was left unchanged.'); }
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        JSON.stringify(Object.keys(value).sort()) !== JSON.stringify(keys) ||
        value.format !== format || value.profileId !== identity.profileId || value.id !== identity.id ||
        value.name !== safeName(value.name) ||
        value.uri !== address(value.profileId,value.id,value.name).toString() ||
        typeof value.database !== 'string' || value.database.length > 128 ||
        typeof value.text !== 'string' || !Number.isSafeInteger(value.ctime) || value.ctime < 0 ||
        !Number.isSafeInteger(value.mtime) || value.mtime < value.ctime ||
        typeof value.digest !== 'string' || !/^[a-f\d]{64}$/i.test(value.digest)) {
      throw Error('The saved SQL console metadata is invalid. Its file was left unchanged.');
    }
    const contents = Buffer.from(value.text,'utf8');
    if (contents.byteLength > maxBytes || digest(contents) !== value.digest) {
      throw Error('The saved SQL console content failed validation. Its file was left unchanged.');
    }
    return {uri:address(value.profileId,value.id,value.name),profileId:value.profileId,id:value.id,
      name:value.name,database:value.database,contents,ctime:value.ctime,mtime:value.mtime,persistent:true};
  }
  function write(record,prior) {
    const folder = profileDirectory(record.profileId);
    directory(folder,{create:true});
    const file = fileFor(record);
    if (fs.existsSync(file)) {
      if (!prior) throw Error('The SQL console identity is already in use.');
      const current=read(file,{profileId:record.profileId,id:record.id});
      if (current.uri.toString() !== prior.uri.toString() || current.mtime !== prior.mtime ||
          digest(current.contents) !== digest(prior.contents)) {
        throw Error('The saved SQL console changed outside this editor. Reopen it before saving.');
      }
    } else if (prior) throw Error('The saved SQL console was removed. Reopen it before saving.');
    const text = new TextDecoder('utf-8',{fatal:true}).decode(record.contents);
    const value = {format,profileId:record.profileId,id:record.id,uri:record.uri.toString(),
      name:record.name,database:record.database,text,ctime:record.ctime,mtime:record.mtime,
      digest:digest(record.contents)};
    const payload = Buffer.from(JSON.stringify(value)+'\n');
    if (payload.byteLength > maxEnvelopeBytes) throw Error('The SQL console exceeds its storage limit.');
    const temp = path.join(folder,record.id+'.json.tmp-'+randomUUID());
    try {
      fs.writeFileSync(temp,payload,{flag:'wx',mode:0o600});
      renameOverSync(temp,file);
    } finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
  }
  function list(profileId) {
    const folder = profileDirectory(profileId);
    try { directory(folder); }
    catch (problem) { if (problem.code === 'ENOENT') return []; throw problem; }
    const entries = fs.readdirSync(folder,{withFileTypes:true}).filter(item => item.name.endsWith('.json'));
    if (entries.length > maxFiles) throw Error('Too many saved SQL consoles for this data source.');
    return entries.map(entry => {
      const id = entry.name.slice(0,-5).toLowerCase();
      if (!consoleIdPattern.test(id) || !entry.isFile() || entry.isSymbolicLink()) {
        throw Error('The saved SQL console directory contains an unsupported entry.');
      }
      return read(path.join(folder,entry.name),{profileId:profileId.toLowerCase(),id});
    }).sort((left,right) => left.ctime-right.ctime || left.id.localeCompare(right.id));
  }
  function load(uri) {
    const identity=selected(uri);
    if (!identity) return null;
    const file=fileFor(identity);
    if (!fs.existsSync(file)) return null;
    const record=read(file,identity);
    return record.uri.toString() === uri.toString() ? record : null;
  }
  function openOrCreate(profileId,database,label,text,activeUris=[]) {
    if (!profileIdPattern.test(profileId || '') || typeof database !== 'string' || database.length > 128) {
      throw Error('Choose a saved data source and schema for the SQL console.');
    }
    const records=list(profileId), active=new Set(activeUris);
    const available=records.find(record => record.database===database && !active.has(record.uri.toString()));
    if (available) return {record:available,created:false};
    if (records.length >= maxFiles) throw Error('Delete a saved SQL console before creating more.');
    const name=safeName(label), id=randomUUID(), uri=address(profileId,id,name), contents=Buffer.from(text);
    if (contents.byteLength > maxBytes) throw Error('The SQL console exceeds 256 KiB.');
    const time=Date.now(),record={uri,profileId:profileId.toLowerCase(),id,name,database,contents,
      ctime:time,mtime:time,persistent:true};
    write(record);
    return {record,created:true};
  }
  function remove(record) {
    if (!record?.persistent) throw Error('Choose a saved SQL console.');
    const file=fileFor(record);
    const current=read(file,{profileId:record.profileId,id:record.id});
    if (current.uri.toString()!==record.uri.toString() || current.mtime!==record.mtime ||
        digest(current.contents)!==digest(record.contents)) {
      throw Error('The saved SQL console changed. Reopen it before deleting.');
    }
    fs.unlinkSync(file);
  }
  function profiles() {
    try { directory(root); }
    catch (problem) { if (problem.code==='ENOENT') return []; throw problem; }
    return fs.readdirSync(root,{withFileTypes:true}).filter(item => item.isDirectory() &&
      !item.isSymbolicLink() && profileIdPattern.test(item.name)).map(item => item.name);
  }
  return {root,selected,profileDirectory,list,load,write,openOrCreate,remove,profiles};
}

module.exports = {createProfileConsoleStore,maxBytes,maxFiles};
