'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{fileURLToPath,pathToFileURL}=require('node:url');
const {lexJava}=require('../spring/java');
const {describeSourceLayout,bindProjectOutputs}=require('./workbench-source-layout');
const {applyImlLayout}=require('./iml-layout');
const {pomFacts}=require('./dependency-builds');
const LIMITS=Object.freeze({projects:64,sourceRoots:100,files:8192,entries:20000,directoryDepth:64,libraries:2000,fileBytes:1024*1024,sourceBytes:32*1024*1024,tasks:200,configurations:200,arguments:64,argumentBytes:8192,environment:64,environmentBytes:65536,metadataMs:30000,buildMs:600000});
const fail=message=>Object.assign(new Error(message),{code:'ROCKETBRAIN_JAVA_WORKBENCH'}),hash=value=>crypto.createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex'),inside=(root,file)=>{const rel=path.relative(root,file);return rel===''||rel!=='..'&&!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel);};
const id=(kind,value)=>kind+':'+hash(value).slice(0,24),cancelled=c=>c?.isCancellationRequested||c?.aborted;
function local(value){if(typeof value!=='string'||!value||value.length>4096||value.includes('\0'))throw fail('Use a bounded local Java project path.');if(value.startsWith('file:')){const u=new URL(value);if(u.hostname&&u.hostname!=='localhost')throw fail('Network file hosts are unsupported.');return fileURLToPath(u);}if(!path.isAbsolute(value)||/^[a-z]+:/i.test(value)&&!(/^[A-Za-z]:[\\/]/.test(value)))throw fail('Use an absolute local file path or file URI.');return value;}
function workspacePath(value,roots,{directory=true}={}){const candidate=local(value),stat=fs.lstatSync(candidate);if(stat.isSymbolicLink())throw fail('Project paths must not be symbolic links.');const real=fs.realpathSync(candidate);if(!roots.some(root=>inside(root,real))||directory&&!stat.isDirectory()||!directory&&!stat.isFile())throw fail('Java project/source paths must remain inside an open local workspace.');return real;}
function workspaceRoots(folders){return folders.filter(f=>f?.uri?.scheme==='file'||typeof f==='string').map(f=>fs.realpathSync(local(typeof f==='string'?f:f.uri.toString())));}
function buildFingerprint(root){return hash(['pom.xml','build.gradle','build.gradle.kts','settings.gradle','settings.gradle.kts','gradle.properties'].map(name=>{const p=path.join(root,name);if(!fs.existsSync(p))return[name,null];const st=fs.lstatSync(p);if(!st.isFile()||st.isSymbolicLink()||st.size>LIMITS.fileBytes)throw fail('Build files must be bounded regular local files.');return[name,hash(fs.readFileSync(p))];}));}
const includeNonJavaProjects=Object.freeze([Object.freeze({includeNonJava:true})]);
function projectToolFromNatures(natures){if(!Array.isArray(natures))return null;const known=new Set();if(natures.includes('org.eclipse.m2e.core.maven2Nature'))known.add('maven');if(natures.includes('org.eclipse.buildship.core.gradleprojectnature'))known.add('gradle');return known.size===1?[...known][0]:null;}
function projectToolFromDescriptor(natures,root){const nature=projectToolFromNatures(natures);if(nature)return nature;if(Array.isArray(natures)&&natures.includes('org.eclipse.jdt.core.javanature')&&!natures.includes('org.eclipse.m2e.core.maven2Nature')&&!natures.includes('org.eclipse.buildship.core.gradleprojectnature')&&fs.existsSync(path.join(root,'.project')))return 'eclipse';return fs.existsSync(path.join(root,'pom.xml'))?'maven':fs.existsSync(path.join(root,'build.gradle'))||fs.existsSync(path.join(root,'build.gradle.kts'))?'gradle':'java';}

function physicalWorkspacePath(value,roots,{directory=true}={}) {
 const candidate=local(value),stat=fs.lstatSync(candidate);
 if(stat.isSymbolicLink())throw fail('Project paths must not be symbolic links.');
 const physical=fs.realpathSync.native(candidate);
 if(!roots.some(root=>{
  const parent=fs.realpathSync.native(root);
  return physical===parent||physical.startsWith(parent.endsWith(path.sep)?parent:parent+path.sep);
 })||(directory?!stat.isDirectory():!stat.isFile())){
  throw fail('Java project/source paths must remain inside an open local workspace.');
 }
 return physical;
}

function localMavenFacts(root) {
 const file=path.join(root,'pom.xml');
 try {
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>LIMITS.fileBytes)return;
  return pomFacts({path:file,text:fs.readFileSync(file,'utf8')});
 } catch { /* An unsupported descriptor supplies no build-only identity. */ }
}

function mavenBuildOnlyPackaging(root) {
 const pom=localMavenFacts(root);
 if(pom?.gav.artifact&&['pom','ear'].includes(pom.packaging))return pom.packaging;
}

function observedProjectRoots(values,roots) {
 const physical=new Set();
 for(const value of values){
  try { physical.add(physicalWorkspacePath(value,roots)); } catch { /* Other workspace paths are out of scope. */ }
 }
 return physical;
}

function mavenReactorMembers(root,roots) {
 const members=new Set(), visiting=new Set();
 const safeModule=/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/;
 function visit(parent,depth){
  const reactor=localMavenFacts(parent),gav=reactor?.gav;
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
   const child=localMavenFacts(member);
   if(!child?.parent||!child.gav.artifact||!child.gav.group||!child.gav.version||
      ['group','artifact','version'].some(key=>child.parent[key]!==gav[key]))return false;
   const parentPom=path.join(parent,'pom.xml');
   if(path.resolve(member,child.parentRelativePath||'')!==parentPom)return false;
   members.add(member);
   if(child.packaging==='pom'&&child.modules.length&&!visit(member,depth+1))return false;
  }
  visiting.delete(parent);
  return true;
 }
 return visit(root,0)?[...members]:undefined;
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

async function collectMavenBuildProjects(projects,roots,request,cancellation) {
 const observed=await request('java.project.getAll',includeNonJavaProjects,cancellation);
 if(!Array.isArray(observed)||observed.length>LIMITS.projects)return;
 const seen=new Set(projects.map(project=>physicalWorkspacePath(project.root,roots)));
 const physical=observedProjectRoots(observed,roots);
 function add(root,packaging,reactorMembers){
  if(projects.length>=LIMITS.projects)throw fail(`Inspect at most ${LIMITS.projects} imported Java and Maven build projects.`);
  projects.push({id:id('project',root),uri:pathToFileURL(root).href,root,name:path.basename(root),jdk:null,
   compliance:null,natures:[],tool:'maven',buildOnly:true,packaging,buildFingerprint:buildFingerprint(root),
   ...(reactorMembers&&{reactorMembers}),sourceRoots:[],libraries:[],languages:[],outputRoots:[]});
  seen.add(root);
 }
 for(const root of physical){
  if(cancelled(cancellation))throw fail('Java project refresh cancelled.');
  if(seen.has(root))continue;
  const packaging=mavenBuildOnlyPackaging(root);
  if(packaging)add(root,packaging);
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
  try { if(physicalWorkspacePath(root,roots)!==root)continue; } catch { continue; }
   const members=mavenReactorMembers(root,roots);
   const importable=members?.filter(member=>!mavenBuildOnlyPackaging(member));
   if(importable?.length&&importable.every(member=>physical.has(member)))add(root,'pom',members);
 }
}

function packageName(source,language='java'){const {tokens,issues}=lexJava(source);if(issues.some(x=>/Unicode|Unterminated/.test(x)))return null;const at=tokens.findIndex(t=>t.kind==='id'&&t.text==='package');if(at<0)return'';const parts=[];for(let i=at+1;i<tokens.length;i++){const t=tokens[i];if(language!=='java'&&/\r?\n/.test(source.slice(tokens[i-1].end,t.start)))return parts.length%2===1?parts.join(''):null;if(t.text===';')return parts.length%2===1?parts.join(''):null;if(parts.length%2===0&&t.kind==='id'||parts.length%2===1&&t.text==='.')parts.push(t.text);else return null;}return language!=='java'&&parts.length%2===1?parts.join(''):null;}
async function collectProjects({request,folders,cancellation}={}){const roots=workspaceRoots(folders||[]),raw=await request('java.project.getAll',[],cancellation);if(!Array.isArray(raw)||raw.length>LIMITS.projects)throw fail('Inspect at most ' + LIMITS.projects + ' imported Java projects.');const projects=[];let files=0,bytes=0,entries=0;for(const value of raw){if(cancelled(cancellation))throw fail('Java project refresh cancelled.');let root;try{root=workspacePath(String(value),roots);}catch{continue;}if(projects.some(p=>p.root===root))continue;const uri=pathToFileURL(root).href,keys=['org.eclipse.jdt.ls.core.sourcePaths','org.eclipse.jdt.ls.core.vm.location','org.eclipse.jdt.ls.core.outputPath','org.eclipse.jdt.ls.core.natureIds','org.eclipse.jdt.ls.core.classpathEntries','org.eclipse.jdt.core.compiler.compliance'],settings=await request('java.project.getSettings',[uri,keys],cancellation);if(!settings||typeof settings!=='object'||Array.isArray(settings))throw fail('The Java engine returned invalid project settings.');const sources=settings[keys[0]]||[];if(!Array.isArray(sources)||sources.length>LIMITS.sourceRoots)throw fail('A Java project supports at most 100 source roots.');const cp=await request('java.project.getClasspaths',[uri,{scope:'runtime'}],cancellation);if(!cp||!Array.isArray(cp.classpaths)||!Array.isArray(cp.modulepaths)||cp.classpaths.length+cp.modulepaths.length>LIMITS.libraries)throw fail('The Java engine returned an unsupported classpath.');const project={id:id('project',root),uri,root,name:path.basename(root),jdk:typeof settings[keys[1]]==='string'?settings[keys[1]]:null,compliance:settings[keys[5]]||null,natures:Array.isArray(settings[keys[3]])?settings[keys[3]]:[],tool:projectToolFromDescriptor(settings[keys[3]],root),buildFingerprint:buildFingerprint(root),sourceRoots:[],libraries:[],languages:[]};
 const conventional=project.tool==='java'?[]:['src/main/kotlin','src/test/kotlin','src/main/groovy','src/test/groovy'].map(folder=>path.join(root,folder)).filter(folder=>fs.existsSync(folder)&&!fs.lstatSync(folder).isSymbolicLink()&&fs.statSync(folder).isDirectory());
 const seenRoots=new Set(),languages=new Set();
 for(const source of [...new Set([...sources,...conventional])]){let sourceRoot;try{sourceRoot=workspacePath(source,roots);}catch{project.sourceRoots.push({id:id('source-unavailable',String(source)),path:String(source),unavailable:true,packages:[]});continue;}if(seenRoots.has(sourceRoot))continue;seenRoots.add(sourceRoot);const packages=new Map(),walk=(directory,depth=0)=>{if(depth>LIMITS.directoryDepth)throw fail('Logical Java browsing exceeds 64 directory levels.');const handle=fs.opendirSync(directory);try{let entry;while((entry=handle.readSync())!==null){if(++entries>LIMITS.entries)throw fail('Logical Java browsing exceeds 20000 directory entries.');if(cancelled(cancellation))throw fail('Java project refresh cancelled.');const file=path.join(directory,entry.name);if(entry.isSymbolicLink())continue;if(entry.isDirectory()){if(!['.git','node_modules','.gradle','.metadata'].includes(entry.name))walk(file,depth+1);continue;}if(!entry.isFile()||!/\.(?:java|kt|groovy)$/.test(entry.name))continue;const language=entry.name.endsWith('.kt')?'kotlin':entry.name.endsWith('.groovy')?'groovy':'java';languages.add(language);const st=fs.statSync(file);if(++files>LIMITS.files||st.size>LIMITS.fileBytes||(bytes+=st.size)>LIMITS.sourceBytes)throw fail('Logical Java browsing exceeds 8192 files, 1 MiB/file or 32 MiB total.');const pkg=packageName(fs.readFileSync(file,'utf8'),language),label=pkg===null?'(unresolved package)':pkg||'(default package)';if(!packages.has(label))packages.set(label,{id:id('package',[sourceRoot,label]),name:label,unresolved:pkg===null,files:[]});packages.get(label).files.push({id:id('file',file),name:entry.name,path:file,uri:pathToFileURL(file).href,language});}}finally{handle.closeSync();}};walk(sourceRoot);project.sourceRoots.push({id:id('source',sourceRoot),path:sourceRoot,name:path.relative(root,sourceRoot)||'.',packages:[...packages.values()].sort((a,b)=>a.name.localeCompare(b.name))});}
 for(const [kind,values]of [['classpath',cp.classpaths],['modulepath',cp.modulepaths]])for(const value of values){if(typeof value!=='string'||value.length>4096||value.includes('\0'))throw fail('Invalid observed Java library path.');let file;try{file=local(value);}catch{project.libraries.push({id:id('library',[kind,value]),name:value,kind,unavailable:true});continue;}project.libraries.push({id:id('library',[kind,file]),name:path.basename(file),path:file,kind});}project.languages=[...languages].sort();
 describeSourceLayout(project,settings[keys[4]],settings[keys[2]]);
 applyImlLayout(project,roots);
 projects.push(project);}
 bindProjectOutputs(projects);
 await collectMavenBuildProjects(projects,roots,request,cancellation);
 return{format:'RocketbrainJavaWorkbench',formatVersion:1,projects,limits:LIMITS,observed:true,sourceFiles:files,sourceBytes:bytes,classpathSource:'Public JDT project settings/classpaths; package declarations from bounded local source, archive contents are not followed.'};}
function argumentsList(value=[]){if(!Array.isArray(value)||value.length>LIMITS.arguments||value.some(v=>typeof v!=='string'||v.includes('\0'))||Buffer.byteLength(JSON.stringify(value))>LIMITS.argumentBytes)throw fail('Use at most 64 arguments totaling 8 KiB.');return [...value];}
function environment(value={}){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length>LIMITS.environment||Buffer.byteLength(JSON.stringify(value))>LIMITS.environmentBytes)throw fail('Use at most 64 environment variables totaling 64 KiB.');for(const [k,v]of Object.entries(value))if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)||typeof v!=='string'||v.includes('\0'))throw fail('Invalid environment variable.');return{...value};}
function splitArguments(text){const result=[];let value='',quote=null,active=false;for(let i=0;i<text.length;i++){const c=text[i];if(c==='\\'&&['"',"'",'\\'].includes(text[i+1])){value+=text[++i];active=true;}else if(quote){if(c===quote)quote=null;else value+=c;}else if(c==='"'||c==="'"){quote=c;active=true;}else if(/\s/.test(c)){if(active){result.push(value);value='';active=false;}}else{value+=c;active=true;}}if(quote)throw fail('Close the quoted argument.');if(active)result.push(value);return argumentsList(result);}
module.exports={LIMITS,fail,hash,id,inside,local,workspacePath,workspaceRoots,buildFingerprint,projectToolFromNatures,packageName,collectProjects,argumentsList,environment,splitArguments,cancelled,physicalWorkspacePath,mavenBuildOnlyPackaging,mavenReactorMembers,gradleStaticReview,gradleStaticMembers,verifiedModuleGraph,observedProjectRoots,includeNonJavaProjects};
