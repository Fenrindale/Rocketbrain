'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {inside}=require('./testing-projects');
const {parseJavaFile,parseJavaTokens,lexJava}=require('../spring/java');
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const key=file=>process.platform==='win32'?path.resolve(file).toLowerCase():path.resolve(file);
const excluded=new Set(['.git','node_modules','target','build','bin','out','.gradle','.vscode-test']);
const extensions=new Set(['.java','.xml','.yml','.yaml','.properties','.json','.sql','.kt','.groovy','.scala','.jsp','.html','.txt']);
function classRegistration(file){return /(?:^|[\\/])META-INF[\\/](?:services[\\/][^\\/]+|spring[\\/][^\\/]+\.imports|spring\.factories)$/u.test(file);}
function projectFiles(root,{includeClassRegistrations=false}={}){const files=[];let examined=0;function walk(folder,depth=0){if(depth>64)throw Error('Java reference review exceeds its directory depth limit.');for(const name of fs.readdirSync(folder).sort()){if(excluded.has(name.toLowerCase()))continue;if(++examined>20000)throw Error('Java reference review exceeds its directory entry limit.');const file=path.join(folder,name),stat=fs.lstatSync(file);if(stat.isSymbolicLink())throw Error('Java Move cannot establish reference coverage through a symbolic link or junction.');if(stat.isDirectory())walk(file,depth+1);else if(stat.isFile()&&(extensions.has(path.extname(name).toLowerCase())||includeClassRegistrations&&classRegistration(file))){files.push(file);if(files.length>1500)throw Error('Java Move exceeds the 1500-file project reference review limit.');}}}walk(root);return files.sort();}
function declarationHeader(tokens,start){const index=tokens.findIndex(t=>t.start===start);if(index<0)throw Error('Java Move could not identify declaration access precisely.');let begin=index-1;while(begin>=0&&![';','{','}'].includes(tokens[begin].text))begin--;return tokens.slice(begin+1,index).map(t=>t.text);}
function inspectMoveClass(text,uri,sources,{compilerGenericPeers=false,serviceInterface,serviceFactory=false}={}){
 const parsed=parseJavaFile({text,uri}),lexed=lexJava(text),tokens=lexed.tokens;
 if(parsed.issues.length||lexed.issues.length||parsed.types.length!==1)throw Error('Java Move supports one plain public top-level class per file.');
 const selected=parsed.types[0],header=declarationHeader(tokens,selected.start),typeWords=tokens.filter((t,i)=>['class','interface','enum','record'].includes(t.text)&&tokens[i-1]?.text!=='.');
 const inheritance=serviceInterface&&!serviceFactory?selected.superTypes.length!==1||selected.superTypes[0]!==serviceInterface:selected.superTypes.length;
 if(selected.kind!=='class'||!header.includes('public')||inheritance||typeWords.length!==1||tokens.some(t=>['extends','sealed','permits'].includes(t.text)||!serviceInterface&&t.text==='implements'))throw Error('Java Move supports plain public classes without inheritance or nested type declarations.');
 for(const member of [...selected.methods,...selected.fields]){const access=declarationHeader(tokens,member.start);if(!access.includes('public')&&!access.includes('private'))throw Error('A package-private or protected class member requires additional Move accessibility analysis.');}
 const identifiers=new Set(tokens.filter(t=>t.kind==='id').map(t=>t.text)),genericPeers=[];
 for(const source of sources){if(!source.file.endsWith('.java')||source.uri===uri)continue;const peer=parseJavaFile({text:source.text,uri:source.uri}),lex=lexJava(source.text),genericOnly=peer.issues.length>0&&peer.issues.every(issue=>issue==='Generic type specialization is not modeled');if(lex.issues.length||peer.issues.length&&(!compilerGenericPeers||!genericOnly))throw Error('A project Java source prevents complete Move accessibility inspection.');if(genericOnly)genericPeers.push(source.uri);if(peer.packageName!==parsed.packageName)continue;
  for(const type of peer.types){if(!identifiers.has(type.name))continue;const access=declarationHeader(lex.tokens,type.start);if(!access.includes('public'))throw Error('A known package-private peer type requires additional Move accessibility analysis: '+type.name);
   // Package Move proves this exact scalar service interface separately. Its
   // implicitly public method is available after the package changes.
   if(type.kind==='interface'&&type.fqn===serviceInterface)continue;
   for(const member of [...type.methods,...type.fields])if(identifiers.has(member.name)&&!declarationHeader(lex.tokens,member.start).includes('public'))throw Error('A known non-public peer member requires additional Move accessibility analysis: '+type.name+'.'+member.name);
  }
 }
 return {className:selected.name,packageName:parsed.packageName,compilerGenericPeers:genericPeers};
}
async function resolveMoveProject(request,vscode,uri,cancellation,classpathScope='runtime'){
 const cp=await request('workspace/executeCommand',{command:'java.project.getClasspaths',arguments:[uri.toString(),{scope:classpathScope}]},cancellation);
 const settings=await request('workspace/executeCommand',{command:'java.project.getSettings',arguments:[uri.toString(),['org.eclipse.jdt.ls.core.sourcePaths']]},cancellation);
 if(!cp?.projectRoot)throw Error('Import this Java project before moving its source files.');
 const rootUri=vscode.Uri.parse(cp.projectRoot),workspace=vscode.workspace.getWorkspaceFolder(uri);
 if(rootUri.scheme!=='file'||!workspace||!inside(fs.realpathSync(workspace.uri.fsPath),fs.realpathSync(rootUri.fsPath))||!inside(fs.realpathSync(rootUri.fsPath),fs.realpathSync(uri.fsPath)))throw Error('Move requires an imported project physically inside the open workspace.');
 const root=fs.realpathSync(rootUri.fsPath),sourceRoots=(settings?.['org.eclipse.jdt.ls.core.sourcePaths']||[]).filter(value=>typeof value==='string'&&fs.existsSync(value)&&fs.statSync(value).isDirectory()&&inside(root,fs.realpathSync(value))&&!/(?:^|[\\/])(?:target|build|bin|out|generated|generated-sources|generated-test-sources)(?:[\\/]|$)/.test(value)).map(value=>fs.realpathSync(value));
 const sourceRoot=sourceRoots.filter(value=>inside(value,fs.realpathSync(uri.fsPath))).sort((a,b)=>b.length-a.length)[0];
 if(!sourceRoot)throw Error('Move supports observed non-generated Java source roots only.');return {root,sourceRoots,sourceRoot};
}

function selectedMoveCommand(text, uri, offset) {
 const lexical = lexJava(text);
 const tokens = lexical.tokens;
 const includes = declaration => offset >= declaration.start && offset <= declaration.end;
 const packageStart = tokens.findIndex(token => token.text === 'package');
 if (packageStart >= 0) {
  const packageEnd = tokens.find((token, index) => index > packageStart && token.text === ';');
  if (packageEnd && includes({start: tokens[packageStart].start, end: packageEnd.end})) return 'rocketbrain.java.movePackage';
 }

 const {types} = parseJavaTokens({text, uri}, lexical, {nestedTypes: true});
 const declarations = types.flatMap(function withNested(type) {
  return [type, ...type.nested.flatMap(withNested)];
 });
 const selectedType = declarations.find(includes);
 if (selectedType) return selectedType.owner ? 'rocketbrain.java.moveInnerClass' : 'rocketbrain.java.move';

 for (const type of declarations) {
  const method = type.methods.find(includes);
  if (method && !method.constructor) {
   return method.modifiers.includes('static') ? 'rocketbrain.java.moveMember' : 'rocketbrain.java.moveInstanceMethod';
  }
  const field = type.fields.find(includes);
  if (field) {
   if (field.modifiers.includes('static')) return 'rocketbrain.java.moveMember';
   throw Error('Select a class, static member, instance method, or package declaration to move.');
  }
 }
 return 'rocketbrain.java.move';
}

function registerJavaMove(context,vscode,{request,refactoring,runtime,synchronizeFiles,windows}={}){
 const operations=new Set(),subscriptions=[];let closed=false;
 function trusted(token){if(closed)throw Error('Java Move is closed.');if(!vscode.workspace.isTrusted)throw Error('Trust the workspace before moving Java sources.');if(token?.isCancellationRequested)throw Error('Java Move cancelled.');}
 async function send(method,params,cancellation){trusted(cancellation);let timer;try{const value=await Promise.race([request(method,params,cancellation),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Java Move request timed out. Wait for project import and try again.')),30000);})]);trusted(cancellation);return value;}finally{clearTimeout(timer);}}
 function local(uri,{destination=false}={}){if(uri?.scheme!=='file'||uri.query||uri.fragment||!uri.fsPath.endsWith('.java'))throw Error('Choose a local Java source file.');const folder=vscode.workspace.getWorkspaceFolder(uri),candidate=destination?path.dirname(uri.fsPath):uri.fsPath;if(!folder||!inside(fs.realpathSync(folder.uri.fsPath),fs.realpathSync(candidate)))throw Error('Java Move paths must remain physically inside the workspace.');return uri;}
 async function scan(project,token){
  trusted(token);const files=projectFiles(project.root).map(file=>vscode.Uri.file(file));const values=[];let bytes=0;
  for(const uri of files){trusted(token);const real=fs.realpathSync(uri.fsPath);if(!inside(project.root,real)||fs.lstatSync(uri.fsPath).isSymbolicLink())throw Error('Java Move reference files must remain physically inside the imported project.');const data=fs.readFileSync(uri.fsPath);bytes+=data.length;if(data.length>2*1024*1024||bytes>16*1024*1024)throw Error('Java Move reference scan exceeds its source size limit.');const doc=await vscode.workspace.openTextDocument(uri);if(doc.isDirty)throw Error('Save project sources and resources before moving a Java class.');values.push({uri:uri.toString(),file:uri.fsPath,version:doc.version,hash:digest(doc.getText()),diskHash:digest(data),text:doc.getText()});}
  return values.sort((a,b)=>a.uri.localeCompare(b.uri));
 }
 async function prepare(document,target,{cancellation}={}){
  trusted(cancellation);local(document.uri);const destination=local(typeof target==='string'?vscode.Uri.parse(target):target,{destination:true});
  if(document.languageId!=='java'||document.isClosed||document.isDirty)throw Error('Open and save the Java source before moving its class file.');
  if(path.basename(document.uri.fsPath)!==path.basename(destination.fsPath))throw Error('Move preserves the Java file name. Use Java Rename separately to change its class name.');
  if(fs.existsSync(destination.fsPath)||key(document.uri.fsPath)===key(destination.fsPath))throw Error('Move destination already exists or collides with the source.');
  if(synchronizeFiles){await synchronizeFiles([{uri:document.uri.toString(),type:1},{uri:destination.toString(),type:3}]);const symbols=await send('textDocument/documentSymbol',{textDocument:{uri:document.uri.toString()}},cancellation);if(!symbols?.length)throw Error('Wait for the saved Java class resource to synchronize before Move.');}
  const before=document.getText(),version=document.version,project=await resolveMoveProject(send,vscode,document.uri,cancellation);
  if(!inside(project.sourceRoot,fs.realpathSync(path.dirname(destination.fsPath))))throw Error('Move must remain inside the same observed Java source root.');
  const relative=path.relative(project.sourceRoot,path.dirname(destination.fsPath)),targetPackage=relative.split(path.sep).filter(Boolean).join('.');
  if(!targetPackage||!targetPackage.split('.').every(value=>/^[A-Za-z_$][\w$]*$/.test(value)))throw Error('Choose a named Java package directory with valid identifiers.');
  const packageMatch=/^\s*package\s+([\w$.]+)\s*;/m.exec(before);if(!packageMatch)throw Error('Move currently requires a named source package.');
  if(packageMatch[1]===targetPackage)throw Error('Choose a different package for this Java class file.');
  const sources=await scan(project,cancellation),qualified=packageMatch[1]+'.'+path.basename(document.uri.fsPath,'.java');
  if(!sources.some(value=>key(value.file)===key(document.uri.fsPath)))throw Error('The Java source is outside the reviewed project source set.');
  const selected=inspectMoveClass(before,document.uri.toString(),sources,{compilerGenericPeers:true});let semanticState=null,semanticSources=null,semanticScope=null,semanticSourceGuard=()=>{};
  if(selected.compilerGenericPeers.length){const S=require('./move-scope');semanticScope=await S.moveScope(vscode,send,document.uri,vscode.Uri.file(path.dirname(destination.fsPath)),cancellation);semanticSources=await S.snapshotScope(semanticScope,vscode,trusted,cancellation);semanticSourceGuard=S.scopeGuards(semanticScope,semanticSources,vscode,trusted,cancellation);semanticSourceGuard();}
  for(const source of sources){
   if(!source.file.endsWith('.java')&&source.text.includes(qualified))throw Error('A resource/framework reference needs manual review before moving: '+path.basename(source.file));
   if(source.file.endsWith('.java')&&/\b(?:Class\s*\.\s*forName|loadClass|ServiceLoader|ClassLoader)\b/.test(source.text))throw Error('Dynamic Java class lookup prevents a complete Move reference review.');
   if(source.file.endsWith('.java')&&/\b(?:ComponentScan|EntityScan|EnableJpaRepositories)\b/.test(source.text))throw Error('Explicit framework package scanning requires a separate Move review.');
   if(source.file.endsWith('.java')&&/\bSpringBootApplication\b/.test(source.text)){if(/SpringBootApplication\s*\(/.test(source.text))throw Error('Configured Spring Boot application scanning requires a separate Move review.');const app=/^\s*package\s+([\w$.]+)\s*;/m.exec(source.text)?.[1];if(!app||!(targetPackage===app||targetPackage.startsWith(app+'.')))throw Error('Move would leave the observed Spring Boot application scan package.');}
   // A Java string containing the old qualified name is outside JDT Java reference updates.
   if(source.file.endsWith('.java')&&new RegExp('["\'`]'+qualified.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'["\'`]').test(source.text))throw Error('A Java string class reference requires a separate Move review.');
  }
  const response=await send('workspace/willRenameFiles',{files:[{oldUri:document.uri.toString(),newUri:destination.toString()}]},cancellation);trusted(cancellation);
  if(!response||(!Object.keys(response.changes||{}).length&&!(response.documentChanges||[]).length))throw Error('The Java engine could not establish package and reference updates for this move.');
  if((response.documentChanges||[]).some(value=>value.kind))throw Error('Unexpected Java engine file operations require a separate Move review.');
  const textEntries=semanticScope?require('./move-scope').textEntries(response,semanticSources):[...Object.entries(response.changes||{}).map(([uri,edits])=>({textDocument:{uri,version:null},edits})),...(response.documentChanges||[])];
  for(const entry of textEntries){const uri=local(vscode.Uri.parse(entry.textDocument?.uri));if(!inside(project.root,fs.realpathSync(uri.fsPath)))throw Error('A Java Move reference edit is outside the selected imported project.');}
  if(document.version!==version||document.getText()!==before)throw Error('The source changed while computing its Java Move.');
  if(semanticScope){const rename={oldUri:document.uri.toString(),newUri:destination.toString()};semanticState=await require('./move-scope').validateCompilation(semanticScope,semanticSources,textEntries,rename,runtime,cancellation);semanticSourceGuard();semanticState.validate();}
  const check=async()=>{if(semanticScope){await require('./move-scope').validateScope(semanticScope,vscode,send,document.uri,vscode.Uri.file(path.dirname(destination.fsPath)),cancellation);semanticSourceGuard();semanticState.validate();}const fresh=await scan(project,cancellation);if(fresh.length!==sources.length||fresh.some((s,i)=>s.uri!==sources[i].uri||s.version!==sources[i].version||s.hash!==sources[i].hash||s.diskHash!==sources[i].diskHash))throw Error('The Java Move reference file set changed after review. Preview again.');};
  const preApply=()=>{trusted(cancellation);semanticSourceGuard();semanticState?.validate();const files=projectFiles(project.root).map(key).sort(),original=sources.map(s=>key(s.file)).sort();if(files.length!==original.length||files.some((value,i)=>value!==original[i]))throw Error('The Java Move reference file set changed after review.');for(const source of sources){if(digest(fs.readFileSync(source.file))!==source.diskHash)throw Error('A Java Move reference source changed after review.');const doc=vscode.workspace.textDocuments?.find(d=>key(d.uri.fsPath)===key(source.file));if(doc&&(doc.isDirty||doc.version!==source.version||digest(doc.getText())!==source.hash))throw Error('A Java Move reference buffer changed after review.');}};
  const edit={documentChanges:[...textEntries,{kind:'rename',oldUri:document.uri.toString(),newUri:destination.toString(),options:{overwrite:false,ignoreIfExists:false}}]};
  const plan=await refactoring.previewWorkspaceEdit(edit,{title:'Move '+path.basename(document.uri.fsPath)+' to '+targetPackage,kind:'refactor.move.file',anchorDocument:document,cancellation,allowedResourceOperations:['rename'],guards:[{uri:document.uri.toString()}],warnings:['Package changes can expose additional Java accessibility or external-client conflicts. Known non-public peer dependencies are refused; review every edit and compile the project after applying.'],validate:check,preApply});
  return {...plan,move:{source:document.uri.toString(),destination:destination.toString(),oldPackage:packageMatch[1],newPackage:targetPackage,reviewedFiles:sources.length,...(semanticState?{semantic:semanticState.report,compilerGenericPeers:selected.compilerGenericPeers}:{}),scope:'One saved plain public Java class file without inheritance or nested types inside the same imported project and source root. Known non-public peer dependencies are refused. Peer generic-specialization parser limitations require independent before/after compiler and source/build/classpath guards; other parser issues remain refused. Dynamic and external clients remain outside this proof.'}};
 }
 async function prepareCrossProject(document,target,{cancellation}={}){
  trusted(cancellation);const S=require('./move-scope'),{inspectStaticMember,inspectMoveOwner}=require('./member-move');local(document.uri);const destination=local(typeof target==='string'?vscode.Uri.parse(target):target,{destination:true});
  if(document.languageId!=='java'||document.isClosed||document.isDirty)throw Error('Open and save the Java class before cross-project Move.');if(path.basename(document.uri.fsPath)!==path.basename(destination.fsPath))throw Error('Move preserves the Java class file name.');if(fs.existsSync(destination.fsPath)||key(document.uri.fsPath)===key(destination.fsPath))throw Error('Move destination already exists or collides with the source.');
  if(synchronizeFiles){await synchronizeFiles([{uri:document.uri.toString(),type:1},{uri:destination.toString(),type:3}]);const symbols=await send('textDocument/documentSymbol',{textDocument:{uri:document.uri.toString()}},cancellation);if(!symbols?.length)throw Error('Wait for the saved Java class resource to synchronize before Move.');}
  const targetFolder=vscode.Uri.file(path.dirname(destination.fsPath)),scope=await S.moveScope(vscode,send,document.uri,targetFolder,cancellation);if(scope.same)throw Error('Choose a different imported Java project for cross-project Move.');const relative=path.relative(scope.target.sourceRoot,fs.realpathSync(path.dirname(destination.fsPath))),targetPackage=relative.split(path.sep).filter(Boolean).join('.');if(!targetPackage||!targetPackage.split('.').every(name=>/^[A-Za-z_$][\w$]*$/.test(name)))throw Error('Choose an existing named Java package in the destination project.');
  const sources=await S.snapshotScope(scope,vscode,trusted,cancellation),before=document.getText(),selected=inspectMoveClass(before,document.uri.toString(),sources,{compilerGenericPeers:true}),parsed=inspectMoveOwner(before,document.uri.toString()),tokens=lexJava(before).tokens;
  if(tokens.some(t=>['import','@','new','synchronized','volatile','transient'].includes(t.text))||parsed.types[0].methods.some(m=>m.constructor))throw Error('Cross-project Move currently supports independent utility classes without imports, annotations, constructors or stateful initialization.');
  for(const member of [...parsed.types[0].methods,...parsed.types[0].fields])inspectStaticMember(before,document.uri.toString(),member.start);
  const qualified=selected.packageName+'.'+selected.className;
  for(const source of sources){if(!source.file.endsWith('.java')&&source.text.includes(qualified)||source.file.endsWith('.java')&&source.text.includes('"'+qualified+'"'))throw Error('A resource/string class reference requires a separate cross-project Move review.');if(/\b(?:Class\s*\.\s*forName|loadClass|ServiceLoader|ClassLoader|ComponentScan|EntityScan|EnableJpaRepositories)\b/.test(source.text))throw Error('Dynamic class lookup or explicit framework package scanning requires a separate Move review.');if(source.file.endsWith('.java')&&/\bSpringBootApplication\b/.test(source.text)){const app=/^\s*package\s+([\w$.]+)\s*;/m.exec(source.text)?.[1];if(/SpringBootApplication\s*\(/.test(source.text)||!app||!(targetPackage===app||targetPackage.startsWith(app+'.')))throw Error('Move would require a separate Spring Boot scan-package review.');}}
  const sourceGuard=S.scopeGuards(scope,sources,vscode,trusted,cancellation);let compilerGuard=()=>{};const preApply=()=>{sourceGuard();compilerGuard();};const response=await send('workspace/willRenameFiles',{files:[{oldUri:document.uri.toString(),newUri:destination.toString()}]},cancellation),entries=S.textEntries(response,sources),rename={kind:'rename',oldUri:document.uri.toString(),newUri:destination.toString(),options:{overwrite:false,ignoreIfExists:false}};
  const compiled=await S.validateCompilation(scope,sources,entries,rename,runtime,cancellation);compilerGuard=compiled.validate;const semantic=compiled.report;preApply();
  const warnings=['The existing compile-exposed project dependency is preserved. Saved source, resource and build descriptors are guarded. External, binary and reflective clients require separate review.'];
  if(scope.externalModels){
   warnings.push('SHA-256 was verified for '+scope.externalModels.pins.length+' pinned external Maven models. Their cached POMs and pins are checked again before applying.');
   for(const model of scope.externalModels.pins.filter(item=>item.resolvedVersion)){
    warnings.push('Maven SNAPSHOT '+model.coordinate+' resolved to '+model.resolvedVersion+' in repository '+model.repositoryId+'.');
   }
  }
  const plan=await refactoring.previewWorkspaceEdit({documentChanges:[...entries,rename]},{title:'Move '+selected.className+' to '+path.basename(scope.target.root)+':'+targetPackage,kind:'refactor.move.project',anchorDocument:document,cancellation,allowedResourceOperations:['rename'],guards:sources.map(s=>({uri:s.uri})),validate:async()=>{await S.validateScope(scope,vscode,send,document.uri,targetFolder,cancellation);preApply();},preApply,warnings});
  return {...plan,move:{source:document.uri.toString(),destination:destination.toString(),oldPackage:selected.packageName,newPackage:targetPackage,reviewedFiles:sources.length,crossProject:true,buildKind:scope.buildKind,reviewedProjects:scope.projects.length,buildProof:scope.buildProof,semantic,scope:'One independent public utility Java class moved across a complete observed Gradle DAG/composite with supported finite source branches and all-client compile-exposure checks, or a literal Maven reactor with a predeclared compile dependency. Pure static methods and literal constants only; build-file creation, instance/stateful classes, modules, external and reflective clients are outside this proof.'}};
 }
 function tracked(fn){return(...args)=>{const op=Promise.resolve().then(()=>fn(...args));operations.add(op);void op.finally(()=>operations.delete(op)).catch(()=>{});return op;};}
 const preparePackage=(source,target,options)=>require('./move-package').preparePackageMove({vscode,send,trusted,refactoring,runtime,synchronizeFiles},typeof source==='string'?vscode.Uri.parse(source):source,typeof target==='string'?vscode.Uri.parse(target):target,options);
 const prepareRenamePackage=(document,newLeaf,options)=>require('./java-package-rename').preparePackageRename({vscode,send,trusted,refactoring,runtime,synchronizeFiles},document,newLeaf,options);
 const api={prepare:tracked(prepare),preview:tracked(prepare),prepareCrossProject:tracked(prepareCrossProject),preparePackage:tracked(preparePackage),prepareRenamePackage:tracked(prepareRenamePackage),async dispose(){closed=true;await Promise.allSettled([...operations]);for(const sub of subscriptions)sub.dispose();}};
 subscriptions.push(vscode.commands.registerCommand('rocketbrain.java.renamePackage',async()=>{
  try{
   trusted();const document=vscode.window.activeTextEditor?.document;
   if(document?.languageId!=='java'||document.isDirty||document.isClosed)throw Error('Open a saved Java source in the package to rename.');
   const {validIdentifier}=require('./file-templates');
   const name=await vscode.window.showInputBox({title:'Rename Java Package',prompt:'Enter a new name for the last package segment',
    value:path.basename(path.dirname(document.uri.fsPath)),validateInput:value=>validIdentifier(value)?undefined:'Enter one Java package segment.'});
   if(name===undefined)return;
   const plan=await vscode.window.withProgress({location:vscode.ProgressLocation.Notification,title:'Review Java Package Rename',cancellable:true},
    (_progress,cancellation)=>api.prepareRenamePackage(document,name,{cancellation}));
   return await refactoring.review(plan);
  }catch(error){if(!closed)void vscode.window.showErrorMessage('Rocketbrain Java Package Rename: '+error.message);}
 }));
 subscriptions.push(vscode.commands.registerCommand('rocketbrain.java.movePackage',async source=>{
  try {
   trusted();
   const origin = source || vscode.window.activeTextEditor?.document.uri;
   if (!origin) throw Error('Open a Java class in the package to move.');
   const folder = fs.statSync(origin.fsPath).isDirectory() ? origin : vscode.Uri.file(path.dirname(origin.fsPath));
   const selected = await vscode.window.showOpenDialog({title:'Move Java package ' + path.basename(folder.fsPath),
    defaultUri:folder,canSelectFiles:false,canSelectFolders:true,canSelectMany:false});
   if (!selected?.length) return;
   return await refactoring.review(await api.preparePackage(folder,selected[0]));
  } catch (error) {
   if (!closed) void vscode.window.showErrorMessage('Rocketbrain Java Package Move: ' + error.message);
  }
 }));
 subscriptions.push(vscode.commands.registerCommand('rocketbrain.java.moveSelected',async()=>{
  // The desktop app asks in windows of its own.
  if (windows?.()) return windows().run('move');
  try {
   trusted();
   const editor = vscode.window.activeTextEditor;
   const document = editor?.document;
   if (document?.languageId !== 'java' || document.isClosed || document.isDirty) {
    throw Error('Open and save the Java source before moving its declarations.');
   }
   local(document.uri);
   const command = selectedMoveCommand(document.getText(), document.uri.toString(), document.offsetAt(editor.selection.start));
   return await vscode.commands.executeCommand(command);
  } catch (error) {
   if (!closed) void vscode.window.showErrorMessage('Rocketbrain Java Move: ' + error.message);
  }
 }));
 subscriptions.push(vscode.commands.registerCommand('rocketbrain.java.move',async source=>{
  try {
   trusted();
   const document = source ? await vscode.workspace.openTextDocument(local(source)) : vscode.window.activeTextEditor?.document;
   if (!document) throw Error('Open the Java class file to move.');
   const selected = await vscode.window.showOpenDialog({title:'Move Java file ' + path.basename(document.uri.fsPath),
    defaultUri:vscode.Uri.file(path.dirname(document.uri.fsPath)),canSelectFiles:false,canSelectFolders:true,canSelectMany:false});
   if (!selected?.length) return;
   const target = vscode.Uri.file(path.join(selected[0].fsPath,path.basename(document.uri.fsPath)));
   return await refactoring.review(await api.prepare(document,target));
  } catch (error) {
   if (!closed) void vscode.window.showErrorMessage('Rocketbrain Java Move: ' + error.message);
  }
 }));
 subscriptions.push(vscode.commands.registerCommand('rocketbrain.java.moveCrossProject',async()=>{try{const editor=vscode.window.activeTextEditor;if(!editor)throw Error('Open the Java utility class to move.');const selected=await vscode.window.showOpenDialog({title:'Choose an existing package in the destination library project',canSelectFiles:false,canSelectFolders:true,canSelectMany:false});if(!selected?.length)return;const target=vscode.Uri.file(path.join(selected[0].fsPath,path.basename(editor.document.uri.fsPath))),plan=await api.prepareCrossProject(editor.document,target);return await refactoring.review(plan);}catch(error){if(!closed)void vscode.window.showErrorMessage('Rocketbrain Cross-project Java Move: '+error.message);}}));return api;
}
module.exports={registerJavaMove,resolveMoveProject,projectFiles,inspectMoveClass,selectedMoveCommand};
