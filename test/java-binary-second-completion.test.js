'use strict';

const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {fileURLToPath,pathToFileURL}=require('node:url');
const {test}=require('node:test');
const {COMMAND,registerSecondBasicCompletion}=require('../src/java/second-basic-completion');
const {resolveLaunch,serverSettings}=require('../src/java/runtime');
const {StdioLsp,positionOf,until}=require('./helpers/stdio-lsp');
const fixture=require('./helpers/binary-ancestor-completion-fixture');

const config=process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

test('Spring Maven JDT expands protected ancestors from the exact binary dependency', {skip:!config,timeout:150000},async t=>{
  const options=JSON.parse(await fs.readFile(config,'utf8'));
  const settings=options.settings||options;
  const javaHome=settings.javaHome||settings['rocketbrain.java.javaHome'];
  const serverPath=settings.serverPath||settings['rocketbrain.java.serverPath'];
  const tmp=await fs.realpath(os.tmpdir());
  const root=await fs.mkdtemp(path.join(tmp,'rb-spring-binary-completion-'));
  const project=path.join(root,'project');
  await fs.mkdir(project);
  await fs.copyFile(path.join(__dirname,'fixtures','java','maven','pom.xml'),path.join(project,'pom.xml'));
  const seeded=fixture.seedBinaryAncestor(project,javaHome,{spring:true});
  const hash=digest(await fs.readFile(seeded.jar));
  const launch=resolveLaunch({javaHome,serverPath,storagePath:path.join(root,'engine')});
  const lsp=new StdioLsp(launch);
  t.after(async()=>{
    await lsp.close();
    const owned=await fs.realpath(root);
    assert.equal(path.dirname(owned),tmp);
    assert.match(path.basename(owned),/^rb-spring-binary-completion-/u);
    await fs.rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:180});
  });

  const projectUri=pathToFileURL(project).href;
  const jdtSettings=serverSettings([{name:'JavaSE-25',path:javaHome,default:true}]);
  await lsp.request('initialize',{
    processId:process.pid,rootUri:projectUri,workspaceFolders:[{uri:projectUri,name:'java-smoke'}],
    capabilities:{workspace:{configuration:true,workspaceFolders:true}},
    initializationOptions:{workspaceFolders:[projectUri],settings:jdtSettings,
      extendedClientCapabilities:{classFileContentsSupport:true}}
  },65000);
  lsp.notify('initialized',{});
  lsp.notify('workspace/didChangeConfiguration',{settings:jdtSettings});
  const command=(name,...args)=>lsp.request('workspace/executeCommand',{command:name,arguments:args},25000);
  const classpath=await until(async()=>{
    const projects=await command('java.project.getAll');
    if (!projects?.some(value=>!path.relative(fileURLToPath(value),project))) return;
    const result=await command('java.project.getClasspaths',projectUri,{scope:'runtime'});
    return result?.classpaths?.some(value=>/spring-context-7\.0\.10\.jar$/u.test(value)) &&
      result.classpaths.some(value=>!path.relative(value,seeded.jar)) ?
      result.classpaths.filter(value=>/\.jar$/iu.test(value)) : undefined;
  },68000);

  const sourceUri=file=>({scheme:'file',fsPath:file,path:pathToFileURL(file).pathname,toString:()=>pathToFileURL(file).href});
  const positionAt=(text,offset)=>{
    const lines=text.slice(0,offset).split('\n');
    return {line:lines.length-1,character:lines.at(-1).length,offset};
  };
  const snapshots=new Map();
  for (const file of [seeded.callerFile,seeded.samePackageFile,seeded.productionReceiver]) {
    const uri=sourceUri(file);
    let text=await fs.readFile(file,'utf8');
    const document={uri,version:1,languageId:'java',getText:()=>text,offsetAt:point=>point.offset,
      positionAt:offset=>positionAt(text,offset),
      update(range,replacement){
        text=text.slice(0,range.start.offset)+replacement+text.slice(range.end.offset);
        this.version++;
        lsp.notify('textDocument/didChange',{textDocument:{uri:uri.toString(),version:this.version},contentChanges:[{text}]});
      }};
    snapshots.set(file,document);
    if (file!==seeded.productionReceiver) lsp.notify('textDocument/didOpen',{
      textDocument:{uri:uri.toString(),languageId:'java',version:1,text}
    });
  }

  class Range {constructor(start,end){this.start=start;this.end=end;}}
  class Selection {constructor(anchor,active){this.active=active;this.isEmpty=anchor.offset===active.offset;}}
  let handler,expectedChoice,afterPick;
  const notices=[];
  const observed=[];
  const editor={document:snapshots.get(seeded.callerFile),selections:[{}],
    async edit(change){change({replace:(range,value)=>this.document.update(range,value)});return true;}};
  const state={state:'running',runtimeIdentity:'spring-maven-binary',indexGeneration:1,javaHome};
  const observedProject={name:'java-smoke',sourceRoots:[{path:seeded.sourceRoot}],
    libraries:classpath.map(file=>({path:file,kind:'classpath'}))};
  const vscode={Range,Selection,ProgressLocation:{Notification:1},
    CancellationTokenSource:class {token={};cancel(){}dispose(){}},
    Uri:{parse:value=>sourceUri(fileURLToPath(value))},
    window:{activeTextEditor:editor,withProgress:async (_opts,run)=>run(null,{isCancellationRequested:false}),
      showQuickPick:async (items,options)=>{
        assert.equal(options.title,'Expanded Java Members');
        assert.deepEqual(items.map(item=>item.label),[expectedChoice]);
        assert.equal(items[0].description,fixture.packageName+'.'+fixture.grandparent+'#'+expectedChoice);
        assert.match(items[0].detail,/Protected inherited binary instance (method|field).*access must be changed separately/u);
        await afterPick?.();
        return items[0];
      },showInformationMessage:message=>notices.push(message),showErrorMessage:message=>assert.fail(message)},
    workspace:{isTrusted:true,getWorkspaceFolder:()=>({uri:sourceUri(project)}),
      openTextDocument:async uri=>snapshots.get(uri.fsPath)},
    commands:{executeCommand:async id=>assert.equal(id,'hideSuggestWidget'),
      registerCommand(id,callback){assert.ok([COMMAND,'rocketbrain.java.thirdBasicCompletion'].includes(id));if(id===COMMAND)handler=callback;}}
  };
  const java={start:async()=>({...state}),getState:()=>({...state}),
    workbench:{getSnapshot:()=>({projects:[observedProject]})},
    requestWorkspaceCommand:async (name,args)=>{
      const result=await command(name,...args);
      observed.push({uri:args[0]?.classFileUri,jar:result?.attributes?.jarPath});
      return result;
    },
    navigationLocations:(relation,params)=>lsp.request(relation==='declaration'?'textDocument/definition':'textDocument/typeDefinition',params,25000)};
  registerSecondBasicCompletion(vscode,{java,searchSymbols:params=>lsp.request('java/searchSymbols',params,25000),
    requestHierarchy:(name,params)=>lsp.request(name,params,25000)});
  const ordinary=async (prefix,visible,hidden)=>{
    const document=editor.document,text=document.getText();
    const reply=await lsp.request('textDocument/completion',{
      textDocument:{uri:document.uri.toString()},position:positionOf(text,prefix,prefix.length),context:{triggerKind:1}
    },25000);
    const labels=(Array.isArray(reply)?reply:reply?.items||[]).map(item=>item.label);
    assert.ok(labels.some(label=>label.includes(visible)),JSON.stringify(labels));
    if (hidden) assert.equal(labels.some(label=>label.includes(hidden)),false,JSON.stringify(labels));
  };
  const expand=async (prefix,choice)=>{
    expectedChoice=choice;
    const text=editor.document.getText();
    const point=editor.document.positionAt(text.indexOf(prefix)+prefix.length);
    editor.selection=new Selection(point,point);
    await handler();
  };

  await ordinary('binaryEx','binaryExactVisible',fixture.method);
  await expand('binaryEx',fixture.method);
  assert.match(editor.document.getText(),/receiver\.binaryExactMethod\(7\)/u,JSON.stringify({notices,observed}));
  assert.equal(editor.selection.active.offset,editor.document.getText().indexOf(fixture.method)+fixture.method.length);
  await ordinary('binaryFi','binaryFieldVisible',fixture.field);
  const beforeField=editor.document.getText();
  afterPick=()=>{state.indexGeneration++;};
  await expand('binaryFi',fixture.field);
  assert.equal(editor.document.getText(),beforeField);
  const knownLibraries=observedProject.libraries;
  afterPick=()=>{observedProject.libraries=knownLibraries.filter(item=>path.relative(item.path,seeded.jar));};
  await expand('binaryFi',fixture.field);
  assert.equal(editor.document.getText(),beforeField);
  observedProject.libraries=knownLibraries;
  afterPick=undefined;
  await expand('binaryFi',fixture.field);
  assert.match(editor.document.getText(),/receiver\.binaryFieldHidden;/u);
  assert.equal(notices.length,0,JSON.stringify({notices,observed}));

  editor.document=snapshots.get(seeded.samePackageFile);
  await ordinary('binaryEx',fixture.method);
  await expand('binaryEx');
  assert.deepEqual(notices,['No additional inaccessible Java member matches that prefix.']);
  assert.equal(editor.document.getText(),seeded.samePackageSource);
  assert.ok(observed.some(item=>item.uri?.startsWith('jdt://contents/')&&item.jar&&!path.relative(item.jar,seeded.jar)));
  assert.equal(digest(await fs.readFile(seeded.jar)),hash);
  assert.equal(await fs.readFile(seeded.parentFile,'utf8'),seeded.parentSource);
  assert.equal(await fs.readFile(seeded.callerFile,'utf8'),seeded.source);

  const checked=path.join(root,'check'),out=path.join(checked,'classes');
  await fs.mkdir(out,{recursive:true});
  const legal=path.join(checked,path.basename(seeded.samePackageFile));
  await fs.writeFile(legal,seeded.samePackageSource.replace('binaryEx(7)',fixture.method+'(7)'));
  assert.equal(fixture.javaTool(javaHome,'javac',['-proc:none','-cp',seeded.jar,'-d',out,seeded.productionReceiver,legal]),'');
  const unrelated=path.join(checked,fixture.consumer);
  await fs.writeFile(unrelated,snapshots.get(seeded.callerFile).getText());
  const compiler=path.join(javaHome,'bin','javac'+(process.platform==='win32'?'.exe':''));
  const refused=spawnSync(compiler,['-proc:none','-cp',[out,...classpath].join(path.delimiter),'-d',out,unrelated],
    {encoding:'utf8',windowsHide:true,timeout:30000});
  assert.equal(refused.status,1,refused.stderr);
  assert.match(refused.stderr,/binaryExactMethod\(int\) has protected access/u);
  assert.match(refused.stderr,/binaryFieldHidden has protected access/u);
  if (process.env.ROCKETBRAIN_BINARY_COMPLETION_RECEIPT) {
    await fs.writeFile(process.env.ROCKETBRAIN_BINARY_COMPLETION_RECEIPT,JSON.stringify({
      project:'Spring Context 7.0.10 Maven',dependencySha256:hash,
      jdtBinaryAncestorIdentity:true,protectedMethod:true,protectedField:true,overriddenAndPrivateExcluded:true,
      staleIndexRefused:true,removedDependencyRefused:true,unchangedSourceAndBinary:true,
      ordinaryAccessibleExcluded:true,javacAccessEnforced:true
    },null,2)+'\n');
  }
});
