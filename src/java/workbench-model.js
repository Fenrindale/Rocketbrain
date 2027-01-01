'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{fileURLToPath,pathToFileURL}=require('node:url');
const {lexJava}=require('../spring/java');
const {describeSourceLayout,bindProjectOutputs}=require('./workbench-source-layout');
const {applyImlLayout}=require('./iml-layout');
const {applyModuleParts}=require('./iml-modules');
const {pomFacts}=require('./dependency-builds');
const {hasLombok}=require('./annotation-processing');
const LIMITS=Object.freeze({projects:64,sourceRoots:100,files:8192,entries:20000,directoryDepth:64,libraries:2000,fileBytes:1024*1024,sourceBytes:32*1024*1024,tasks:4000,configurations:200,arguments:64,argumentBytes:8192,environment:64,environmentBytes:65536,metadataMs:30000,buildMs:600000});
const fail=message=>Object.assign(new Error(message),{code:'ROCKETBRAIN_JAVA_WORKBENCH'}),hash=value=>crypto.createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex'),inside=(root,file)=>{const rel=path.relative(root,file);return rel===''||rel!=='..'&&!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel);};
const id=(kind,value)=>kind+':'+hash(value).slice(0,24),cancelled=c=>c?.isCancellationRequested||c?.aborted;
function local(value){if(typeof value!=='string'||!value||value.length>4096||value.includes('\0'))throw fail('Use a bounded local Java project path.');if(value.startsWith('file:')){const u=new URL(value);if(u.hostname&&u.hostname!=='localhost')throw fail('Network file hosts are unsupported.');return fileURLToPath(u);}if(!path.isAbsolute(value)||/^[a-z]+:/i.test(value)&&!(/^[A-Za-z]:[\\/]/.test(value)))throw fail('Use an absolute local file path or file URI.');return value;}
// A path is no link, but the folder that was opened may be one, a junction for example.
const isOpened=(real,roots)=>roots.some(root=>path.relative(root,real)==='');
function workspacePath(value,roots,{directory=true}={}){const candidate=local(value);let stat=fs.lstatSync(candidate);const real=fs.realpathSync(candidate);if(stat.isSymbolicLink()){if(!isOpened(real,roots))throw fail('Project paths must not be symbolic links.');stat=fs.statSync(real);}if(!roots.some(root=>inside(root,real))||directory&&!stat.isDirectory()||!directory&&!stat.isFile())throw fail('Java project/source paths must remain inside an open local workspace.');return real;}
const localFolders=folders=>folders.filter(f=>f?.uri?.scheme==='file'||typeof f==='string').map(f=>local(typeof f==='string'?f:f.uri.toString()));
function workspaceRoots(folders){return localFolders(folders).map(folder=>fs.realpathSync(folder));}
const BUILD_FILES=Object.freeze(['pom.xml','build.gradle','build.gradle.kts','settings.gradle','settings.gradle.kts','gradle.properties']);
function buildFingerprint(root){return hash(BUILD_FILES.map(name=>{const p=path.join(root,name);if(!fs.existsSync(p))return[name,null];const st=fs.lstatSync(p);if(!st.isFile()||st.isSymbolicLink()||st.size>LIMITS.fileBytes)throw fail('Build files must be bounded regular local files.');return[name,hash(fs.readFileSync(p))];}));}
const includeNonJavaProjects=Object.freeze([Object.freeze({includeNonJava:true})]);
function projectToolFromNatures(natures){if(!Array.isArray(natures))return null;const known=new Set();if(natures.includes('org.eclipse.m2e.core.maven2Nature'))known.add('maven');if(natures.includes('org.eclipse.buildship.core.gradleprojectnature'))known.add('gradle');return known.size===1?[...known][0]:null;}
function projectToolFromDescriptor(natures,root){const nature=projectToolFromNatures(natures);if(nature)return nature;if(Array.isArray(natures)&&natures.includes('org.eclipse.jdt.core.javanature')&&!natures.includes('org.eclipse.m2e.core.maven2Nature')&&!natures.includes('org.eclipse.buildship.core.gradleprojectnature')&&fs.existsSync(path.join(root,'.project')))return 'eclipse';return fs.existsSync(path.join(root,'pom.xml'))?'maven':fs.existsSync(path.join(root,'build.gradle'))||fs.existsSync(path.join(root,'build.gradle.kts'))?'gradle':'java';}

function physicalWorkspacePath(value,roots,{directory=true}={}) {
 const candidate=local(value);let stat=fs.lstatSync(candidate);
 const physical=fs.realpathSync.native(candidate);
 if(stat.isSymbolicLink()){
  if(!isOpened(physical,roots.map(root=>fs.realpathSync.native(root))))throw fail('Project paths must not be symbolic links.');
  stat=fs.statSync(physical);
 }
 if(!roots.some(root=>{
  const parent=fs.realpathSync.native(root);
  return physical===parent||physical.startsWith(parent.endsWith(path.sep)?parent:parent+path.sep);
 })||(directory?!stat.isDirectory():!stat.isFile())){
  throw fail('Java project/source paths must remain inside an open local workspace.');
 }
 return physical;
}

// What a refresh has read of a file counts until the file has another time, size or identity. The files are read by path here, whoever
// asks, so that a refresh without a change reads none of them.
const TICK_MS=20,kept=Object.freeze({source:new Map(),build:new Map(),pom:new Map()});
const fileKey=file=>process.platform==='win32'?file.toLowerCase():file;
const markOf=stat=>[stat.dev,stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs].join('|');
const ageOf=stat=>Date.now()-Math.max(stat.mtimeMs,stat.ctimeMs);
// The times of files go by the ticks of the clock: a file written in this very tick could be written once more without a trace. It is
// looked at once the tick is over, and what still has the time of now, or one to come, is not kept. The time of a file has parts of a
// millisecond and the one of now has none, so a file that was just written may seem to be written a little later. A timer may be over a
// moment early.
async function look(file,stat){
 let found=await stat(file);
 const age=ageOf(found);
 if(Math.abs(age)<TICK_MS){await new Promise(resolve=>setTimeout(resolve,Math.ceil(TICK_MS-age)+2));found=await stat(file);}
 return {stat:found,isSettled:ageOf(found)>=TICK_MS};
}
async function readKept(store,file,{stat,isSettled},read){
 const key=fileKey(file),mark=markOf(stat),before=store.get(key);
 if(before?.mark===mark)return before.value;
 const value=await read();
 if(isSettled)store.set(key,{mark,value});else store.delete(key);
 return value;
}

// fs.realpathSync for a refresh. The folders above its many paths are the same ones: each is looked at once, and only a path with a
// link in it is followed.
function createRealPath(){
 const links=new Map();
 const isLink=folder=>{
  if(!links.has(folder))links.set(folder,fs.promises.lstat(folder).then(stat=>stat.isSymbolicLink()));
  return links.get(folder);
 };
 return async value=>{
  const file=path.resolve(value),{root}=path.parse(file);
  for(let current=file;current!==root;current=path.dirname(current))if(await isLink(current))return fs.realpathSync(file);
  return file;
 };
}

const nextTurn=()=>new Promise(resolve=>setImmediate(resolve));
// Gives the thread back whenever this work has held it for a few milliseconds.
function createPause(most=4){
 let since=performance.now(),turn;
 const free=()=>turn??=nextTurn().then(()=>{turn=undefined;since=performance.now();});
 return async()=>{while(performance.now()-since>=most)await free();};
}
// Runs a step for every item, a few at a time, and answers in the order of the items.
async function inOrder(items,step,most=8){
 const answers=new Array(items.length);let next=0;
 await Promise.all(Array.from({length:Math.min(most,items.length)},async()=>{
  try{while(next<items.length){const at=next++;answers[at]=await step(items[at]);}}
  catch(error){next=items.length;throw error;}
 }));
 return answers;
}

// buildFingerprint for a refresh: the same value, from the build files that changed.
async function readFingerprint(root,used,pause){
 const files=[];
 for(const name of BUILD_FILES){
  const file=path.join(root,name);
  try{await fs.promises.access(file);}catch{files.push([name,null]);continue;}
  const found=await look(file,fs.promises.lstat).catch(isGone);
  if(!found){files.push([name,null]);continue;}
  const {stat}=found;
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>LIMITS.fileBytes)throw fail('Build files must be bounded regular local files.');
  used.build.add(fileKey(file));
  files.push([name,await readKept(kept.build,file,found,async()=>hashBytes(await fs.promises.readFile(file),pause))]);
 }
 return hash(files);
}
// The hash of the bytes as hash() makes it, piece by piece.
async function hashBytes(bytes,pause){
 const sum=crypto.createHash('sha256').update('{"type":"Buffer","data":[');
 for(let at=0;at<bytes.length;at+=8192){await pause();sum.update((at?',':'')+bytes.subarray(at,at+8192).join(','));}
 return sum.update(']}').digest('hex');
}

function localMavenFacts(root) {
 const file=path.join(root,'pom.xml');
 try {
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>LIMITS.fileBytes)return;
  return pomFacts({path:file,text:fs.readFileSync(file,'utf8')});
 } catch { /* An unsupported descriptor supplies no build-only identity. */ }
}

async function readMavenFacts(root,used) {
 const file=path.join(root,'pom.xml');
 try {
  const found=await look(file,fs.promises.lstat),{stat}=found;
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>LIMITS.fileBytes)return;
  used.pom.add(fileKey(file));
  return await readKept(kept.pom,file,found,async()=>pomFacts({path:file,text:await fs.promises.readFile(file,'utf8')}));
 } catch { /* An unsupported descriptor supplies no build-only identity. */ }
}

const buildOnlyPackaging=pom=>pom?.gav.artifact&&['pom','ear'].includes(pom.packaging)?pom.packaging:undefined;
function mavenBuildOnlyPackaging(root) {
 return buildOnlyPackaging(localMavenFacts(root));
}
// The modules that a pom.xml names although they have none. A module is a folder or a file, and one with a property in its name is not known here.
function missingMavenModules(root) {
 return (localMavenFacts(root)?.modules||[]).filter(name=>name&&!name.includes('${')&&
  ![path.join(root,name,'pom.xml'),path.join(root,name)].some(file=>fs.statSync(file,{throwIfNoEntry:false})?.isFile()));
}

function observedProjectRoots(values,roots) {
 const physical=new Set();
 for(const value of values){
  try { physical.add(physicalWorkspacePath(value,roots)); } catch { /* Other workspace paths are out of scope. */ }
 }
 return physical;
}

// The members of a reactor as its POMs prove them. It asks for the facts of one POM after the other, so that a refresh can read them
// without holding the thread.
function* reactorMembers(root,roots) {
 const members=new Set(), visiting=new Set();
 const safeModule=/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/;
 function* visit(parent,depth){
  const reactor=yield parent,gav=reactor?.gav;
  if(reactor?.packaging!=='pom'||reactor.profiles||!gav.group||!gav.artifact||!gav.version||
     !reactor.modules.length||depth>8)return false;
  if(visiting.has(parent))return false;
  visiting.add(parent);
  for(const name of reactor.modules){
   const segments=name.split(/[\\/]/);
   if(!segments.length||segments.length>8||segments.some(segment=>!safeModule.test(segment)))return false;
   const candidate=path.resolve(parent,...segments);
   let member;
   try { member=physicalWorkspacePath(candidate,roots); } catch { return false; }
   if(member!==candidate||!inside(root,member)||member===root||members.has(member)||
      members.size>=LIMITS.projects-1)return false;
   const child=yield member;
   if(!child?.parent||!child.gav.artifact||!child.gav.group||!child.gav.version||
      ['group','artifact','version'].some(key=>child.parent[key]!==gav[key]))return false;
   const parentPom=path.join(parent,'pom.xml');
   if(path.resolve(member,child.parentRelativePath||'')!==parentPom)return false;
   members.add(member);
   if(child.packaging==='pom'&&child.modules.length&&!(yield* visit(member,depth+1)))return false;
  }
  visiting.delete(parent);
  return true;
 }
 return (yield* visit(root,0))?[...members]:undefined;
}
function mavenReactorMembers(root,roots) {
 const walk=reactorMembers(root,roots);
 let step=walk.next();
 while(!step.done)step=walk.next(localMavenFacts(step.value));
 return step.value;
}
function gradleStaticReview(root,roots) {
 const choices=['settings.gradle','settings.gradle.kts'].filter(name=>fs.existsSync(path.join(root,name)));
 if(choices.length!==1)return;
 const file=path.join(root,choices[0]),stat=fs.lstatSync(file);
 if(!stat.isFile()||stat.isSymbolicLink()||stat.size>LIMITS.fileBytes)return;
  const contents=fs.readFileSync(file,'utf8');
  const members=[],missing=[],declared=new Set();
  let declaredCount=0,unsupportedCount=0;
  for(const original of contents.split(/\r?\n/)){
  let quote=null,escaped=false,comment=original.length;
  for(let i=0;i<original.length;i++){
   const c=original[i];
   if(escaped){escaped=false;continue;}
   if(c==='\\'&&quote){escaped=true;continue;}
   if(c===quote){quote=null;continue;}
   if(!quote&&(c==='"'||c==="'")){quote=c;continue;}
   if(!quote&&c==='/'&&original[i+1]==='/'){comment=i;break;}
  }
   if(quote){unsupportedCount++;continue;}
  const line=original.slice(0,comment).trim();
  if(!line||/^rootProject\.name\s*=\s*(['"]).*\1\s*;?$/.test(line))continue;
  const declaration=/^include\s*(?:\((.*)\)|(.*))\s*;?$/.exec(line);
   if(!declaration){unsupportedCount++;continue;}
  const args=(declaration[1]??declaration[2]).replace(/;\s*$/,'').trim();
   if(!args){unsupportedCount++;continue;}
  const values=args.match(/(?:'[^']*'|"[^"]*")(?:\s*,\s*(?:'[^']*'|"[^"]*"))*/)?.[0];
   if(values!==args){unsupportedCount++;continue;}
  for(const token of args.split(/\s*,\s*/)){
    declaredCount++;
   const name=token.slice(1,-1),segments=name.replace(/^:/,'').split(':');
   if(!segments.length||segments.length>8||segments.some(segment=>
      !/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/.test(segment))){unsupportedCount++;continue;}
   const candidate=path.resolve(root,...segments);
    const relative=segments.join('/');
    if(declared.has(relative)){unsupportedCount++;continue;}
    declared.add(relative);
    let current=root,invalid=false;
    for(const segment of segments){
     current=path.join(current,segment);
     try {
      const stat=fs.lstatSync(current);
      if(!stat.isDirectory()||stat.isSymbolicLink()||fs.realpathSync.native(current)!==current){
       unsupportedCount++;invalid=true;break;
      }
     } catch(error){
      if(error.code==='ENOENT')missing.push({relative,reason:'missing'});
      else unsupportedCount++;
      invalid=true;break;
     }
    }
    if(invalid)continue;
   let member;
    try { member=physicalWorkspacePath(candidate,roots); } catch {unsupportedCount++;continue;}
    if(member!==candidate||member===root||members.includes(member)||members.length>=LIMITS.projects){
     unsupportedCount++;continue;
    }
   const builds=['build.gradle','build.gradle.kts'].filter(build=>fs.existsSync(path.join(member,build)));
    if(builds.length===0){missing.push({relative,reason:'missing-build'});continue;}
    if(builds.length!==1){unsupportedCount++;continue;}
   const buildStat=fs.lstatSync(path.join(member,builds[0]));
    if(!buildStat.isFile()||buildStat.isSymbolicLink()||buildStat.size>LIMITS.fileBytes){
     unsupportedCount++;continue;
    }
    members.push(member);
  }
 }
  const complete=declaredCount>0&&missing.length===0&&unsupportedCount===0&&
   members.length===declaredCount&&members.length<LIMITS.projects;
  return Object.freeze({declaredCount,members:Object.freeze(members),
   missing:Object.freeze(missing.map(item=>Object.freeze(item))),unsupportedCount,complete,
   fingerprint:hash([root,hash(contents),members.map(member=>[member,buildFingerprint(member)]),
    missing,unsupportedCount,declaredCount])});
 }
function gradleStaticMembers(root,roots) {
 const review=gradleStaticReview(root,roots);
 return review?.complete?[...review.members]:undefined;
}
function verifiedModuleGraph(root,tool,roots){
 const members=tool==='maven'?mavenReactorMembers(root,roots):
  tool==='gradle'?gradleStaticMembers(root,roots):undefined;
 if(!members?.length)return;
 return {members,fingerprint:hash(members.map(member=>[member,buildFingerprint(member)]))};
}

async function collectMavenBuildProjects(projects,roots,request,cancellation,used,pause) {
 const observed=await request('java.project.getAll',includeNonJavaProjects,cancellation);
 if(!Array.isArray(observed)||observed.length>LIMITS.projects)return;
 const seen=new Set(),physical=new Set(),facts=root=>readMavenFacts(root,used);
 for(const project of projects){await pause();seen.add(physicalWorkspacePath(project.root,roots));}
 for(const value of observed){await pause();for(const root of observedProjectRoots([value],roots))physical.add(root);}
 async function membersOf(root){
  const walk=reactorMembers(root,roots);
  let step=walk.next();
  while(!step.done){const pom=await facts(step.value);await pause();step=walk.next(pom);}
  return step.value;
 }
 async function add(root,packaging,reactorMembers){
  if(projects.length>=LIMITS.projects)throw fail(`Inspect at most ${LIMITS.projects} imported Java and Maven build projects.`);
  projects.push({id:id('project',root),uri:pathToFileURL(root).href,root,name:path.basename(root),jdk:null,
   compliance:null,natures:[],tool:'maven',buildOnly:true,packaging,buildFingerprint:await readFingerprint(root,used,pause),
   ...(reactorMembers&&{reactorMembers}),sourceRoots:[],libraries:[],languages:[],outputRoots:[]});
  seen.add(root);
 }
 for(const root of physical){
  if(cancelled(cancellation))throw fail('Java project refresh cancelled.');
  if(seen.has(root))continue;
  const packaging=buildOnlyPackaging(await facts(root));
  if(packaging)await add(root,packaging);
 }
 // m2e can keep the aggregator itself under Eclipse metadata while giving its
 // imported members their actual source paths. Prove the reactor from the POMs.
 const candidateAggregators=new Set();
 for(const member of physical){
  let candidate=path.dirname(member);
  while(candidate!==path.dirname(candidate)&&roots.some(root=>inside(root,candidate))){
   candidateAggregators.add(candidate);
   candidate=path.dirname(candidate);
  }
 }
 for(const root of candidateAggregators){
  if(cancelled(cancellation))throw fail('Java project refresh cancelled.');
  if(seen.has(root))continue;
  await pause();
  try { if(physicalWorkspacePath(root,roots)!==root)continue; } catch { continue; }
   const members=await membersOf(root),importable=[];
   for(const member of members||[])if(!buildOnlyPackaging(await facts(member)))importable.push(member);
   if(importable.length&&importable.every(member=>physical.has(member)))await add(root,'pom',members);
 }
}

const OPENING=/\/\/|\/\*|"""|["']/g,PACKAGE=/(?<![\p{L}\p{N}_$])package(?![\p{L}\p{N}_$])/u;
// Where the word package stands as code, or -1. Undefined when a comment or a text of the file has no end: such a file is being written.
function packageAt(source){
 for(let at=0,found=-1;;){
  OPENING.lastIndex=at;
  const opening=OPENING.exec(source),end=opening?opening.index:source.length;
  if(found<0){const word=source.slice(at,end).search(PACKAGE);if(word>=0)found=at+word;}
  if(!opening)return found;
  const mark=opening[0],start=end+mark.length;
  let close=start;
  if(mark==='//'||mark==='/*')close=source.indexOf(mark==='//'?'\n':'*/',start);
  else for(;;close++){
   close=source.indexOf(mark,close);
   let slashes=0;while(close-slashes>start&&source[close-slashes-1]==='\\')slashes++;
   if(close<0||slashes%2===0)break;
  }
  if(close<0)return mark==='//'?found:undefined;
  at=close+(mark==='//'?1:mark.length);
 }
}
// The name after the word package, null for one that is none; undefined when the tokens end before the statement does.
function declaredPackage(source,tokens,language){
 const parts=[];
 for(let i=1;i<tokens.length;i++){
  const t=tokens[i],isName=parts.length%2===1;
  if(language!=='java'&&/\r?\n/.test(source.slice(tokens[i-1].end,t.start))||t.text===';')return isName?parts.join(''):null;
  if(!isName&&t.kind==='id'||isName&&t.text==='.')parts.push(t.text);else return null;
 }
 return undefined;
}
function packageName(source,language='java'){
 if(/\\u+[a-fA-F0-9]{4}/.test(source))return null;
 const start=packageAt(source);
 if(start===undefined)return null;
 if(start<0)return'';
 for(let size=1024;;size*=4){
  const head=source.slice(start,start+size),isAll=start+size>=source.length,{tokens}=lexJava(head);
  // The last token of a piece may go on behind it.
  const name=declaredPackage(head,isAll?tokens:tokens.slice(0,-1),language);
  if(name!==undefined)return name;
  if(isAll)return language!=='java'&&tokens.length%2===0?tokens.slice(1).map(t=>t.text).join(''):null;
 }
}

const languageOf=file=>file.endsWith('.kt')?'kotlin':file.endsWith('.groovy')?'groovy':'java';
/** The package a source file stands in when this is its text; null when it can't be told. */
const packageIn=(file,text)=>packageName(text,languageOf(file));
const oversized=()=>fail('Logical Java browsing exceeds 8192 files, 1 MiB/file or 32 MiB total.');
const isGone=error=>{if(error.code!=='ENOENT')throw error;return undefined;};
// The source files under a root, in the order of the disk.
async function listSources(root,count,check){
 const files=[];
 async function walk(directory,depth){
  if(depth>LIMITS.directoryDepth)throw fail('Logical Java browsing exceeds 64 directory levels.');
  const opened=fs.promises.opendir(directory),handle=await(depth?opened.catch(isGone):opened);
  if(!handle)return;
  for await(const entry of handle){
   if(++count.entries>LIMITS.entries)throw fail('Logical Java browsing exceeds 20000 directory entries.');
   check();
   const file=path.join(directory,entry.name);
   if(entry.isSymbolicLink())continue;
   if(entry.isDirectory()){if(!['.git','node_modules','.gradle','.metadata'].includes(entry.name))await walk(file,depth+1);continue;}
   if(!entry.isFile()||!/\.(?:java|kt|groovy)$/.test(entry.name))continue;
   if(++count.files>LIMITS.files)throw oversized();
   files.push(file);
  }
 }
 await walk(root,0);
 return files;
}
const sourceEntry=file=>Object.freeze({id:id('file',file),name:path.basename(file),path:file,uri:pathToFileURL(file).href,language:languageOf(file)});
// A source file as the model names it and its package, null when that can't be told. Undefined when the file is gone meanwhile.
async function readSource(file,{count,openText,pause}={}){
 const found=await look(file,fs.promises.stat).catch(isGone);
 if(!found)return undefined;
 if(count&&(found.stat.size>LIMITS.fileBytes||(count.bytes+=found.stat.size)>LIMITS.sourceBytes))throw oversized();
 const known=kept.source.get(fileKey(file))?.value.entry,entry=known?.path===file?known:sourceEntry(file),open=openText?.(file);
 if(open!==undefined)return{entry,package:packageIn(file,open)};
 const read=async()=>{const text=await fs.promises.readFile(file,'utf8');await pause?.();return{entry,package:packageIn(file,text)};};
 const source=await readKept(kept.source,file,found,read).catch(isGone);
 return source&&(source.entry===entry?source:{...source,entry});
}
/** Whether a source file that was written stands in another package than when the projects were read, or was not among them. */
async function packageMoved(file){
 const before=kept.source.get(fileKey(file))?.value;
 return !before||(await readSource(file).catch(()=>undefined))?.package!==before.package;
}

/**
 * The Java projects of the workspace as the engine and the disk give them. openText answers the text of a file that is changed in an editor;
 * onRead is called when the disk is read from here on. The thread is given back every few milliseconds, and what was read of a file is kept.
 */
async function collectProjects({request,folders,cancellation,openText,onRead,isEngineOwn}={}){
 const realPath=createRealPath(),roots=[];
 for(const folder of localFolders(folders||[]))roots.push(await realPath(folder));
 const raw=await request('java.project.getAll',[],cancellation);
 if(!Array.isArray(raw)||raw.length>LIMITS.projects)throw fail('Inspect at most ' + LIMITS.projects + ' imported Java projects.');
 onRead?.();
 // workspacePath without holding the thread.
 const folderAt=async value=>{
  const folder=local(value),stat=await fs.promises.lstat(folder),real=await realPath(folder);
  if(!(stat.isSymbolicLink()?isOpened(real,roots):stat.isDirectory())||!roots.some(root=>inside(root,real)))throw fail('Java project/source paths must remain inside an open local workspace.');
  return real;
 };
 const isFolder=folder=>fs.promises.lstat(folder).then(stat=>stat.isDirectory(),()=>false);
 const projects=[],count={files:0,bytes:0,entries:0},pause=createPause(),used={source:new Set(),build:new Set(),pom:new Set()};
 const check=()=>{if(cancelled(cancellation))throw fail('Java project refresh cancelled.');};
 let sourceFiles=0;
 for(const value of raw){
  check();await pause();
  let root;try{root=await folderAt(String(value));}catch{continue;}
  if(projects.some(p=>p.root===root))continue;
  const uri=pathToFileURL(root).href,keys=['org.eclipse.jdt.ls.core.sourcePaths','org.eclipse.jdt.ls.core.vm.location','org.eclipse.jdt.ls.core.outputPath','org.eclipse.jdt.ls.core.natureIds','org.eclipse.jdt.ls.core.classpathEntries','org.eclipse.jdt.core.compiler.compliance'];
  const settings=await request('java.project.getSettings',[uri,keys],cancellation);
  if(!settings||typeof settings!=='object'||Array.isArray(settings))throw fail('The Java engine returned invalid project settings.');
  const sources=settings[keys[0]]||[];
  if(!Array.isArray(sources)||sources.length>LIMITS.sourceRoots)throw fail('A Java project supports at most 100 source roots.');
  const cp=await request('java.project.getClasspaths',[uri,{scope:'runtime'}],cancellation);
  if(!cp||!Array.isArray(cp.classpaths)||!Array.isArray(cp.modulepaths)||cp.classpaths.length+cp.modulepaths.length>LIMITS.libraries)throw fail('The Java engine returned an unsupported classpath.');
  await pause();
  const entries=settings[keys[4]],hasEntryOfLombok=Array.isArray(entries)&&hasLombok(entries.map(entry=>entry?.path));
  const project={id:id('project',root),uri,root,name:path.basename(root),jdk:typeof settings[keys[1]]==='string'?settings[keys[1]]:null,compliance:settings[keys[5]]||null,natures:Array.isArray(settings[keys[3]])?settings[keys[3]]:[],tool:projectToolFromDescriptor(settings[keys[3]],root),buildFingerprint:await readFingerprint(root,used,pause),sourceRoots:[],libraries:[],languages:[],...hasEntryOfLombok&&{usesLombok:true}};
  const conventional=[];
  for(const folder of project.tool==='java'?[]:['src/main/kotlin','src/test/kotlin','src/main/groovy','src/test/groovy'].map(folder=>path.join(root,folder)))if(await isFolder(folder))conventional.push(folder);
  const seenRoots=new Set(),languages=new Set();
  for(const source of [...new Set([...sources,...conventional])]){
   await pause();
   // What annotation processors make for a folder of sources stands in the storage of the engine.
   if(isEngineOwn?.(source))continue;
   let sourceRoot;
   try{sourceRoot=await folderAt(source);}
   catch{const file=String(source);project.sourceRoots.push({id:id('source-unavailable',file),path:file,...path.isAbsolute(file)&&inside(root,file)&&{name:path.relative(root,file)||'.'},unavailable:true,packages:[]});continue;}
   if(seenRoots.has(sourceRoot))continue;
   seenRoots.add(sourceRoot);
   const listed=await listSources(sourceRoot,count,check);
   const read=await inOrder(listed,async file=>{check();await pause();used.source.add(fileKey(file));return readSource(file,{count,openText,pause});});
   const packages=new Map();
   for(const found of read){
    if(!found)continue;
    await pause();
    sourceFiles++;languages.add(found.entry.language);
    const label=found.package===null?'(unresolved package)':found.package||'(default package)';
    if(!packages.has(label))packages.set(label,{id:id('package',[sourceRoot,label]),name:label,unresolved:found.package===null,files:[]});
    packages.get(label).files.push(found.entry);
   }
   project.sourceRoots.push({id:id('source',sourceRoot),path:sourceRoot,name:path.relative(root,sourceRoot)||'.',packages:[...packages.values()].sort((a,b)=>a.name.localeCompare(b.name))});
  }
  for(const [kind,values]of [['classpath',cp.classpaths],['modulepath',cp.modulepaths]])for(const value of values){
   await pause();
   if(typeof value!=='string'||value.length>4096||value.includes('\0'))throw fail('Invalid observed Java library path.');
   let file;
   try{file=local(value);}catch{project.libraries.push({id:id('library',[kind,value]),name:value,kind,unavailable:true});continue;}
   project.libraries.push({id:id('library',[kind,file]),name:path.basename(file),path:file,kind});
  }
  project.languages=[...languages].sort();
  await pause();
  describeSourceLayout(project,settings[keys[4]],settings[keys[2]]);
  await pause();
  applyImlLayout(project,roots);
  applyModuleParts(project,roots);
  projects.push(project);
 }
 // The libraries of one project after the other: all the outputs are wanted for each, and there may be thousands of libraries.
 for(const project of projects){await pause();bindProjectOutputs(projects.map(other=>other===project?other:{...other,libraries:[]}));}
 await collectMavenBuildProjects(projects,roots,request,cancellation,used,pause);
 for(const [name,store]of Object.entries(kept))for(const key of store.keys())if(!used[name].has(key))store.delete(key);
 await nextTurn();
 return{format:'RocketbrainJavaWorkbench',formatVersion:1,projects,limits:LIMITS,observed:true,sourceFiles,sourceBytes:count.bytes,classpathSource:'Public JDT project settings/classpaths; package declarations from bounded local source, archive contents are not followed.'};
}
function argumentsList(value=[]){if(!Array.isArray(value)||value.length>LIMITS.arguments||value.some(v=>typeof v!=='string'||v.includes('\0'))||Buffer.byteLength(JSON.stringify(value))>LIMITS.argumentBytes)throw fail('Use at most 64 arguments totaling 8 KiB.');return [...value];}
function environment(value={}){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length>LIMITS.environment||Buffer.byteLength(JSON.stringify(value))>LIMITS.environmentBytes)throw fail('Use at most 64 environment variables totaling 64 KiB.');for(const [k,v]of Object.entries(value))if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)||typeof v!=='string'||v.includes('\0'))throw fail('Invalid environment variable.');return{...value};}
function splitArguments(text){const result=[];let value='',quote=null,active=false;for(let i=0;i<text.length;i++){const c=text[i];if(c==='\\'&&['"',"'",'\\'].includes(text[i+1])){value+=text[++i];active=true;}else if(quote){if(c===quote)quote=null;else value+=c;}else if(c==='"'||c==="'"){quote=c;active=true;}else if(/\s/.test(c)){if(active){result.push(value);value='';active=false;}}else{value+=c;active=true;}}if(quote)throw fail('Close the quoted argument.');if(active)result.push(value);return argumentsList(result);}
module.exports={LIMITS,fail,hash,id,inside,local,workspacePath,workspaceRoots,buildFingerprint,projectToolFromNatures,packageName,packageIn,packageMoved,fileKey,nextTurn,collectProjects,argumentsList,environment,splitArguments,cancelled,physicalWorkspacePath,mavenBuildOnlyPackaging,missingMavenModules,mavenReactorMembers,gradleStaticReview,gradleStaticMembers,verifiedModuleGraph,observedProjectRoots,includeNonJavaProjects};
