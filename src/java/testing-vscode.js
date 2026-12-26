'use strict';
const { toolJavaHome } = require('./bundled-engine');
const path=require('node:path'),crypto=require('node:crypto'),fs=require('node:fs/promises'),{lstatSync}=require('node:fs');
const {resolveTestingProjects,inside}=require('./testing-projects');
const {createTestDebugger}=require('./testing-debug');
const {createTestHistory,describeFailure,historicalSelection,MAX_FAILURES}=require('./testing-history');
const {registerTestHistoryView}=require('./testing-history-vscode');
const {createTestResultsStore,runName}=require('./test-results-model');
const {chosenOf}=require('./test-result-file');
const {trackCancellationSource}=require('../desktop-background-tasks');
const {hearDisk,isSkipped}=require('../disk-events');
const {modulesInView,onDidChangeModel}=require('../project-model-changes');
const {fileKey}=require('./dependency-builds');
const {markOf}=require('./kept-files');

const GONE=markOf(undefined);
const BUILD_FILE=/[\\/](?:pom\.xml|(?:build|settings)\.gradle(?:\.kts)?|gradle\.properties|[^\\/]+\.versions\.toml|[^\\/]+\.iml|\.idea[\\/](?:misc|modules|libraries[\\/][^\\/]+)\.xml)$/iu;
// The folders no test is looked for in.
const NOT_SOURCES=['node_modules','.git','.gradle','target','build','out','bin'];
// A folder as a text that everything below it begins with. The disk tells of thousands of files, and each is held against every source root.
const keyOf=folder=>path.join(fileKey(folder),path.sep);
const keysOf=folders=>(folders||[]).map(folder=>folder.path).filter(folder=>typeof folder==='string'&&path.isAbsolute(folder)).map(keyOf);

function registerJavaTesting(context,vscode,{java,backend,backgroundTasks}={}) {
  const controller=vscode.tests.createTestController('rocketbrain-java-tests','Rocketbrain Java Tests');
  const channel=vscode.window.createOutputChannel('Rocketbrain Java Tests');
  let coverageTool;
  const subscriptions=[controller,channel],items=new Map(),projects=new Map(),sourceRoots=new Set(),failed=new Set(),coverageDetails=new WeakMap();
  const operations=new Set(),testDebugger=createTestDebugger(vscode,{java});
  const testResults=createTestResultsStore();
  const discovered=vscode.EventEmitter?new vscode.EventEmitter():null;if(discovered)subscriptions.push(discovered);
  // The list of tests is an old one (dirty) once a source is another one on the disk. Typing only counts: the lines of a coverage are of one text.
  let generation=0,edits=0,dirty=true,owed=false,disposed=false,busy=false,activeCancellation,lastReport=null;
  // A restart of the engine for Lombok waits until the tests are through.
  if(java)java.isTesting=()=>busy;
  const engine=()=>backend||require('./testing');
  const trusted=()=>{if(disposed)throw new Error('Java testing is closed.');if(!vscode.workspace.isTrusted)throw new Error('Trust the workspace before loading or executing Java tests.');};
  const history=createTestHistory(context.workspaceState),historyView=registerTestHistoryView(vscode,{history,trusted,replay:replayHistory});
  subscriptions.push(historyView,testResults);
  const itemId=(project,id)=>JSON.stringify([project.id,id]);
  const snapshot=()=>({state:disposed?'closed':busy?'running':isOld()?'stale':'ready',projects:[...projects.values()].map(p=>({id:p.id,label:p.label,workspace:p.workspace,framework:p.framework||'junit',...(p.testModule?{testModule:p.testModule}:{})})),tests:[...items.values()].map(({data,item,project})=>({...data,nativeId:item.id,projectId:project.id,framework:project.framework||'junit'})),lastReport:lastReport?structuredClone(lastReport):null});
  function markDirty(){generation++;edits++;dirty=true;}
  // Tests run on saved sources. While one is not saved nothing can be read anew, and the lines of the list may be other ones than in the editor.
  function isOld(){return dirty||(vscode.workspace.textDocuments||[]).some(d=>d.languageId==='java'&&d.isDirty&&vscode.workspace.getWorkspaceFolder(d.uri));}
  // The projects changed while tests were read or run: who waits for these tests still gets them, the next one gets new ones.
  function ended(){activeCancellation=undefined;busy=false;if(owed){owed=false;setImmediate(()=>{dirty=true;});}}
  function upsert(project,data){
    if(!data||typeof data.id!=='string')return;
    const id=itemId(project,data.id),existing=items.get(id);if(existing)return existing.item;
    if(items.size>=15000)throw new Error('The native test tree is limited to 15000 entries. Narrow the project configuration.');
    const uri=data.uri?vscode.Uri.parse(data.uri):undefined;
    const safeUri=uri?.scheme==='file'&&vscode.workspace.getWorkspaceFolder(uri)?uri:undefined;
    const item=controller.createTestItem(id,data.label||data.methodName||data.className||data.id,safeUri);
    // Code OSS would draw its own arrow at an item with a range. Those of Rocketbrain stand in every test source (context-launch-vscode.js).
    const place=safeUri&&Number.isInteger(data.line)&&data.line>=0?new vscode.Location(safeUri,new vscode.Range(data.line,0,data.line,0)):undefined;
    const parent=data.parentId?items.get(itemId(project,data.parentId))?.item:undefined;
    (parent?.children||project.root.children).add(item);
    const record={item,data,project,place};items.set(id,record);return item;
  }
  async function bounded(action,cancellation,timeout=120000){
    let timer;try{return await Promise.race([action(cancellation.token),new Promise((_,reject)=>{timer=setTimeout(()=>{cancellation.cancel();reject(new Error('Java test preparation timed out. Check project import and build output.'));},timeout);})]);}finally{clearTimeout(timer);}
  }
  function assertSaved(resolved){
    if(vscode.workspace.textDocuments.some(d=>d.languageId==='java'&&d.isDirty&&resolved.some(p=>inside(p.workspace,d.uri.fsPath))))throw new Error('Save the Java source files before discovering or running compiled tests.');
  }
  function trackTestOperation(label,cancellation,hasProgress=false){
    return trackCancellationSource(backgroundTasks,'java',{label,hasProgress},cancellation,()=>!disposed&&activeCancellation===cancellation);
  }
  async function discoverImpl(options={}){
    trusted();if(busy)throw new Error('Wait for the current Java test operation or cancel it.');busy=true;
    const cancellation=new vscode.CancellationTokenSource();activeCancellation=cancellation;
    const external=options.cancellation?.onCancellationRequested(()=>cancellation.cancel());
    if(options.cancellation?.isCancellationRequested)cancellation.cancel();
    const lease=trackTestOperation('Discovering Java tests',cancellation,Boolean(options.cancellation));
    const before=generation;
    try{
      if(cancellation.token.isCancellationRequested)throw new Error('Java test discovery cancelled.');
      const unsaved=vscode.workspace.textDocuments.filter(d=>d.languageId==='java'&&d.isDirty);
      if(unsaved.length)throw new Error('Save Java sources before discovering compiled tests: '+unsaved.slice(0,3).map(d=>path.basename(d.uri.fsPath||d.uri.toString())).join(', '));
      dirty=true;lookAgain();
      const configured=options.projects||vscode.workspace.getConfiguration('rocketbrain.java.testing').get('projects',[]);
      const prebuiltModules=Array.isArray(configured)&&configured.length>0&&configured.every(project=>project?.testModule);
      if(options.build!==false&&!prebuiltModules&&java?.buildWorkspace)await bounded(token=>java.buildWorkspace(token,{refreshTestSources:true}),cancellation);
      const resolved=await bounded(token=>resolveTestingProjects(context,vscode,java,options.projects,token),cancellation);
      assertSaved(resolved);trusted();
      const results=[];
      for(const project of resolved){
        trusted();
        const result=await engine().discoverTests(project,{cancellation:cancellation.token});
        if(result.state==='cancelled'||cancellation.token.isCancellationRequested)throw new Error('Java test discovery cancelled.');
        if(result.state!=='completed')throw new Error(result.errors?.[0]?.message||'Java test discovery did not complete. Check the runner output.');
        if(project.testModule){
          if(result.module?.name!==project.testModule||!/^[a-f0-9]{64}$/.test(result.module.fingerprint||'')){
            throw new Error('Java test discovery did not confirm the configured test module.');
          }
          project.moduleReview=result.module.fingerprint;
        }
        results.push({project,result});
      }
      if(generation!==before||cancellation.token.isCancellationRequested)throw new Error('Java sources or configuration changed during discovery. Discover again.');trusted();
      if(results.reduce((count,value)=>count+(value.result.tests?.length||0),0)>15000)throw new Error('The native test tree is limited to 15000 entries. Narrow the project configuration.');
      controller.items.replace([]);items.clear();projects.clear();
      for(const {project,result} of results){
        const root=controller.createTestItem('project:'+crypto.createHash('sha256').update(project.id).digest('hex'),project.label,vscode.Uri.file(project.workspace));project.root=root;controller.items.add(root);projects.set(project.id,project);
        for(const folder of project.sourceRoots||[])sourceRoots.add(keyOf(folder));
        for(const test of result.tests||[])upsert(project,test);
      }
      dirty=false;const found=snapshot();discovered?.fire(found);return found;
    }finally{lease?.dispose();external?.dispose();cancellation.dispose();ended();}
  }
  function track(work){operations.add(work);void work.finally(()=>operations.delete(work)).catch(()=>{});return work;}
  function discover(options={}){return track(discoverImpl(options));}
  function descendants(item){const result=[];item.children.forEach(child=>{result.push(child,...descendants(child));});return result;}
  function selectedProjects(request){
    const selected=new Map(),excludes=request.exclude||[];
    if(Array.isArray(request.include)&&request.include.length===0)return selected;
    for(const project of projects.values()){
      const includes=request.include?.length?request.include.filter(item=>item.id===project.root.id||items.get(item.id)?.project===project):[project.root];
      if(!includes.length)continue;
      if(excludes.some(item=>item.id===project.root.id))continue;
      const excluded=excludes.map(item=>items.get(item.id)).filter(record=>record?.project===project).map(record=>({kind:'uniqueId',value:record.data.id}));
      if(includes.some(item=>item.id===project.root.id)){selected.set(project,{selectors:undefined,excludes:excluded});continue;}
      const selectors=includes.map(item=>items.get(item.id)).filter(record=>record?.project===project).map(record=>({kind:'uniqueId',value:record.data.id}));
      if(selectors.length)selected.set(project,{selectors,excludes:excluded});
    }
    return selected;
  }
  async function detailsFor(file){
    const uri=vscode.Uri.parse(file.uri);
    const withBranches=typeof vscode.BranchCoverage==='function'&&await currentBranchSource(file,uri);
    const range=value=>new vscode.Range(new vscode.Position(value.start.line,value.start.character),new vscode.Position(value.end.line,value.end.character));
    const details=(file.details||[]).filter(line=>Number.isInteger(line.line)&&line.line>=0).map(line=>{
      const source=withBranches&&line.branchSource;
      return source?new vscode.StatementCoverage(line.covered,range(source.condition),
        source.arms.map(arm=>new vscode.BranchCoverage(arm.covered,range(arm.range),arm.label)))
        :new vscode.StatementCoverage(line.covered,new vscode.Position(line.line,0));
    });
    if(vscode.DeclarationCoverage)for(const method of file.methodDetails||[])if(Number.isInteger(method.line)&&method.line>=0)details.push(new vscode.DeclarationCoverage(method.name,method.covered,new vscode.Position(method.line,0)));
    return details;
  }
  async function currentBranchSource(file,uri){
    if(!file.branchSourceSha256||!vscode.workspace.isTrusted||vscode.workspace.textDocuments.some(doc=>doc.uri.toString()===uri.toString()&&doc.isDirty))return false;
    try{
      const stat=await fs.stat(uri.fsPath);
      if(!stat.isFile()||stat.size>1024*1024)return false;
      const bytes=await fs.readFile(uri.fsPath);
      return vscode.workspace.isTrusted&&vscode.workspace.getWorkspaceFolder(uri)&&bytes.length<=1024*1024&&
        crypto.createHash('sha256').update(bytes).digest('hex')===file.branchSourceSha256&&
        !vscode.workspace.textDocuments.some(doc=>doc.uri.toString()===uri.toString()&&doc.isDirty);
    }catch{return false;}
  }
  function publishCoverage(run,value,project,perTest){
    if(value?.state!=='available'&&value?.state!=='partial')return;
    for(const file of value.files||[]){
      const uri=vscode.Uri.parse(file.uri);if(uri.scheme!=='file'||!vscode.workspace.getWorkspaceFolder(uri))continue;
      const tests=new Map();
      if(['available','partial'].includes(perTest?.state)&&!perTest.concurrencyObserved)for(const segment of perTest.tests||[]){
        const item=items.get(itemId(project,segment.testId))?.item,measured=segment.coverage?.files?.find(f=>f.uri===file.uri);
        if(item&&measured&&['available','partial'].includes(segment.coverage?.state))tests.set(item,measured);
      }
      const coverage=new vscode.FileCoverage(uri,file.lines,file.branches,file.methods,[...tests.keys()]);
      coverageDetails.set(coverage,{all:file,tests});run.addCoverage(coverage);
    }
  }
  async function execute(request={},token,options={}){
    trusted();
    if(options.debug&&(options.coverage||options.perTestCoverage))throw new Error('Use separate test debugging and coverage profiles.');
    // A start saves what was typed, as the arrow in the editor and the run of a program do.
    if(vscode.workspace.textDocuments.some(d=>d.isDirty)){await vscode.workspace.saveAll?.(false);trusted();}
    // A refresh can pair old compiled classes with newly saved sources. Run an
    // existing named selection against its previous discovery instead.
    const old=isOld(),reviewedModule=old&&[...selectedProjects(request).keys()].some(project=>project.testModule);
    if(options.projects||old&&!reviewedModule)await discover({projects:options.projects,build:options.build,cancellation:token});
    if(busy)throw new Error('Wait for the current Java test operation or cancel it.');
    assertSaved([...projects.values()]);
    const historySelection=options.historySelection;
    const selection=historySelection?historicalSelection(historySelection,projects.values(),(project,id)=>items.get(itemId(project,id))):selectedProjects(request);
    if(!selection.size)throw new Error('No runnable Java tests match this selection. Refresh discovery for test templates or dynamic cases.');
    if(historySelection)request=new vscode.TestRunRequest([...selection.values()].flatMap(value=>value.items),undefined,runProfile);
    busy=true;const before=edits,cancellation=new vscode.CancellationTokenSource();activeCancellation=cancellation;
    const title=options.debug?'Debug Java tests':options.perTestCoverage?'Java tests with serial per-test coverage':options.coverage?'Java tests with JaCoCo coverage':'Java tests';
    const resultSelectionIds=[...selection].flatMap(([project,chosen])=>chosen.items?.length?chosen.items.map(item=>item.id):
      chosen.selectors?.length?chosen.selectors.map(selector=>items.get(itemId(project,selector.value))?.item.id).filter(Boolean):[project.root.id]);
    const resultTests=[...items.values()].filter(record=>{
      const chosen=selection.get(record.project),id=record.data.id;
      return chosen&&(!chosen.selectors?.length||chosen.selectors.some(selector=>id===selector.value||id.startsWith(selector.value+'/')))&&
        !chosen.excludes?.some(selector=>id===selector.value||id.startsWith(selector.value+'/'));
    }).map(record=>({projectId:record.project.id,data:record.data,nativeId:record.item.id}));
    // The Run window tab takes the name of the configuration, or of the one test, class or package that was chosen.
    const chosenTests=[...selection].flatMap(([project,chosen])=>chosen.items?.length?chosen.items.map(item=>({project,data:items.get(item.id)?.data})):
      chosen.selectors?.length?chosen.selectors.map(selector=>({project,data:items.get(itemId(project,selector.value))?.data})):[{project,data:{kind:'suite',label:'All'}}]);
    const runTitle=typeof options.name==='string'&&options.name?options.name:chosenTests.length===1?runName([chosenTests[0].data],chosenTests[0].project.label)??title:title;
    const chosen=chosenOf(runTitle,chosenTests.map(({data})=>data??{}));
    // The desktop app shows coverage in a window of its own.
    const ownCoverage=Boolean(coverageTool&&options.coverage&&!options.perTestCoverage);
    const resultSessionId=testResults.begin({title:runTitle,projects:[...selection.keys()].map(project=>({id:project.id,
      label:project.label,framework:project.framework})),tests:resultTests,selectionNativeIds:resultSelectionIds,owner:typeof options.owner==='string'?options.owner:null,debug:Boolean(options.debug),coverage:ownCoverage,measures:options.measures,chosen});
    const external=token?.onCancellationRequested(()=>cancellation.cancel()),run=controller.createTestRun(request,title);
    if(token?.isCancellationRequested)cancellation.cancel();
    const lease=trackTestOperation(title,cancellation);
    const reports=[],recorded=[],pendingItems=new Map();
    const keepHistory=historyView.enabled(),historyProjects=[],historyFailures=[];
    let failureCount=0;
    let resultTerminalState='errored';
    const within=(id,prefix)=>id===prefix||id.startsWith(prefix+'/');
    try{
      for(const [project,{selectors,excludes}] of selection){
        trusted();
        if(cancellation.token.isCancellationRequested)break;
        const finished=new Set();let handlerError;
        const eventHandler=event=>{
          try {
          if(disposed||!vscode.workspace.isTrusted){cancellation.cancel();return;}
          const data=event.test||event.identifier;const item=data?upsert(project,data):undefined;
          if(!item)return;
          if(data.kind==='test'&&!pendingItems.has(item.id)&&!finished.has(item.id)){run.enqueued(item);pendingItems.set(item.id,item);}
          if(event.type==='start'||event.type==='started'&&(event.attempt===undefined||event.attempt===1))run.started(item);
          if(event.type==='retry')run.appendOutput(`TestNG scheduled another attempt after attempt ${event.attempt}.\r\n`,undefined,item);
          if(event.type==='skipped'){run.skipped(item);finished.add(item.id);pendingItems.delete(item.id);failed.delete(item.id);}
          if(event.type==='finish'||event.type==='finished'){
            const outcome=event.status||event.state;
            if(outcome==='SUCCESSFUL'||outcome==='passed'||outcome==='succeeded'){run.passed(item,event.durationMs);failed.delete(item.id);}
            else if(outcome==='ABORTED'||outcome==='skipped'||outcome==='aborted'){run.skipped(item);failed.delete(item.id);}
            else{
              const failure=event.error||event.failure||{},text=failure.message||event.message||'Java test failed';
              const message=failure.expected!==undefined&&failure.actual!==undefined&&vscode.TestMessage.diff?vscode.TestMessage.diff(text,String(failure.expected),String(failure.actual)):new vscode.TestMessage(text);
              const {place}=items.get(item.id)||{};if(place)message.location=place;
              const frame=failure.frames?.find(value=>value.uri&&Number.isInteger(value.line)&&value.line>=0&&vscode.workspace.getWorkspaceFolder(vscode.Uri.parse(value.uri)));
              if(frame)message.location=new vscode.Location(vscode.Uri.parse(frame.uri),new vscode.Range(frame.line,0,frame.line,0));
              run.failed(item,message,event.durationMs);if(failure.stack)run.appendOutput(String(failure.stack).replace(/\r?\n/g,'\r\n')+'\r\n',undefined,item);failed.add(item.id);
              if(keepHistory&&(data.kind==='test'||failure.message)){
                failureCount++;
                if(historyFailures.length<MAX_FAILURES)historyFailures.push(describeFailure(project,data,failure,text));
              }
            }
            finished.add(item.id);
            pendingItems.delete(item.id);
          }
          testResults.record(resultSessionId,project.id,event,item.id);
          }catch(error){handlerError=error;cancellation.cancel();}
        };
        for(const record of items.values())if(record.project===project&&record.data.kind==='test'&&(!selectors||selectors.some(s=>within(record.data.id,s.value)))&&!excludes.some(s=>within(record.data.id,s.value))){run.enqueued(record.item);pendingItems.set(record.item.id,record.item);}
        const config={...project,env:{...project.env,...options.env},jvmArgs:options.jvmArgs||project.jvmArgs,workingDirectory:options.workingDirectory,inheritEnv:options.inheritEnv};
        const backendOptions={selectors,excludes,coverage:Boolean(options.coverage||options.perTestCoverage),...(ownCoverage&&{rawCoverage:true}),perTestCoverage:Boolean(options.perTestCoverage),moduleReview:project.moduleReview,cancellation:cancellation.token,onEvent:eventHandler,onOutput:text=>{const value=String(text).replace(/\r?\n/g,'\r\n');run.appendOutput(value);testResults.appendOutput(resultSessionId,value,project.id);}};
        const result=await(options.debug?testDebugger.runTests(config,{...backendOptions,run:{id:resultSessionId,title:runTitle,owner:options.owner}},engine()):engine().runTests(config,backendOptions));
        trusted();if(handlerError)throw handlerError;if(result.state==='cancelled')cancellation.cancel();
        if(result.state==='errored')throw new Error(result.error?.message||result.errors?.[0]?.message||'Java test runner did not complete.');
        // What a stop cut off did not run: it is no skipped test, and Rerun Failed Tests may start it.
        for(const [id,item] of pendingItems){if(items.get(id)?.project!==project)continue;if(cancellation.token.isCancellationRequested){run.skipped(item);pendingItems.delete(id);continue;}if(result.summary?.containersFailed){run.errored(item,new vscode.TestMessage('A test container failed before this test could complete.'));failed.add(id);}else run.skipped(item);
          const data=items.get(id)?.data;if(data)testResults.record(resultSessionId,project.id,{type:'finished',state:result.summary?.containersFailed?'failed':'skipped',test:data,
            ...(result.summary?.containersFailed?{error:{message:'A test container failed before this test could complete.'}}:{})},id);
          pendingItems.delete(id);}
        reports.push({projectId:project.id,framework:project.framework||'junit',state:result.state,summary:result.summary,runDirectory:result.runDirectory,coverage:result.coverage,perTestCoverage:result.perTestCoverage,debug:result.debug,...(result.module?{module:result.module}:{})});
        if(keepHistory)historyProjects.push({project,summary:result.summary});
        if(ownCoverage)recorded.push({file:result.coverage?.execFile,folders:[...project.classDirectories||[],...project.testClassPaths||[]],sources:project.sourceRoots||[]});
        else if(edits===before&&!cancellation.token.isCancellationRequested)publishCoverage(run,result.coverage,project,result.perTestCoverage);
        else run.appendOutput('Source changed or run was cancelled; coverage was not applied to editor lines.\r\n');
      }
      lastReport={state:cancellation.token.isCancellationRequested?'cancelled':'completed',sourceChanged:edits!==before,coverageScope:options.perTestCoverage?'test-execution-interval':'run',perTestCoverage:!cancellation.token.isCancellationRequested&&edits===before&&reports.some(report=>['available','partial'].includes(report.perTestCoverage?.state)&&!report.perTestCoverage.concurrencyObserved),perTestCoverageRequested:Boolean(options.perTestCoverage),projects:reports};
      resultTerminalState=lastReport.state;
      if(ownCoverage&&lastReport.state==='completed')void coverageTool.tests({name:runTitle,projects:recorded,...options.measures}).catch(error=>{channel.appendLine(error.message);void vscode.window.showErrorMessage(error.message);});
      if(keepHistory&&historyView.enabled()&&lastReport.state==='completed'&&historyProjects.length){
        try {
          lastReport.historyId=await history.append({projects:historyProjects,failures:historyFailures,failureCount,
            mode:options.debug?'debug':options.coverage||options.perTestCoverage?'coverage':'run',sourceChanged:lastReport.sourceChanged});
        }catch(error){channel.appendLine('Java test history could not be saved. '+error.message);}
      }
      return structuredClone(lastReport);
    }catch(error){if(error.code==='STALE_MODULE_TEST')markDirty();if(!disposed&&vscode.workspace.isTrusted){run.appendOutput(error.message+'\r\n');for(const project of selection.keys())run.errored(project.root,new vscode.TestMessage(error.message));for(const item of pendingItems.values())run.errored(item,new vscode.TestMessage(error.message));}throw error;}
    finally{testResults.finish(resultSessionId,cancellation.token.isCancellationRequested?'cancelled':resultTerminalState);lease?.dispose();run.end();external?.dispose();cancellation.dispose();ended();}
  }
  function run(options={}){const request=options.request||new vscode.TestRunRequest(options.includeIds?.map(id=>items.get(id)?.item).filter(Boolean),options.excludeIds?.map(id=>items.get(id)?.item).filter(Boolean),options.debug?debugProfile:options.perTestCoverage?perTestProfile:options.coverage?coverageProfile:runProfile);return track(execute(request,options.cancellation,options));}
  /** Stops the tests of this run, if they are the ones that run, and waits for their end. */
  async function stopRun(id){if(testResults.detail(id)?.state!=='running')return;activeCancellation?.cancel();await Promise.allSettled([...operations]);}
  function replayHistory(id,index,options={}) {
    trusted();
    const saved=history.get(id);
    if(!saved)throw Error('The saved Java test run is no longer available.');
    const chosen=index===undefined?saved.failures.filter(failure=>failure.rerun):[saved.failures[index]];
    if(!chosen.length||chosen.some(failure=>!failure?.rerun))throw Error('Choose a saved failure with a stable test ID.');
    return run({...options,historySelection:chosen,debug:false,coverage:false,perTestCoverage:false});
  }
  const profileHandler=options=>async(request,token)=>{try{await run({request,cancellation:token,...options});}catch(error){channel.appendLine(error.message);}};
  const runProfile=controller.createRunProfile('Run Java tests',vscode.TestRunProfileKind.Run,profileHandler({}),true);
  const debugProfile=controller.createRunProfile('Debug Java tests',vscode.TestRunProfileKind.Debug,profileHandler({debug:true}),true);
  const coverageProfile=controller.createRunProfile('Run Java tests with coverage',vscode.TestRunProfileKind.Coverage,profileHandler({coverage:true}),true);
  const perTestProfile=controller.createRunProfile('Coverage by Test (Serial)',vscode.TestRunProfileKind.Coverage,profileHandler({coverage:true,perTestCoverage:true}),false);
  for(const profile of [coverageProfile,perTestProfile]){
    profile.loadDetailedCoverage=async(testRun,file)=>{
      const observed=coverageDetails.get(file)?.all;
      return observed?detailsFor(observed):[];
    };
    profile.loadDetailedCoverageForTest=async(testRun,file,item)=>{
      const observed=coverageDetails.get(file)?.tests.get(item);
      return observed?detailsFor(observed):[];
    };
  }
  subscriptions.push(runProfile,debugProfile,coverageProfile,perTestProfile);
  controller.resolveHandler=async()=>{if(dirty&&!busy)await discover();};controller.refreshHandler=async token=>{await discover({cancellation:token});};
  const command=(name,action)=>subscriptions.push(vscode.commands.registerCommand(name,async(...args)=>{try{return await action(...args);}catch(error){channel.appendLine(error.message);await vscode.window.showErrorMessage('Rocketbrain Java Tests: '+error.message);}}));
  command('rocketbrain.java.testing.install',async()=>{trusted();const javaHome=toolJavaHome(vscode);return engine().provisionTestingRuntime({target:path.join(context.globalStorageUri.fsPath,'java-testing'),javaHome});});
  command('rocketbrain.java.testing.discover',()=>discover());command('rocketbrain.java.testing.run',()=>run());command('rocketbrain.java.testing.coverage',()=>run({coverage:true}));
  command('rocketbrain.java.testing.debug',()=>run({debug:true}));command('rocketbrain.java.testing.coverageByTest',()=>run({coverage:true,perTestCoverage:true}));
  command('rocketbrain.java.testing.rerunFailed',()=>{const includeIds=[...failed].filter(id=>items.has(id));return includeIds.length?run({includeIds}):{state:'no-failures'};});
  command('rocketbrain.java.testing.history',historyView.open);
  command('rocketbrain.java.testing.clearHistory',historyView.clear);
  command('rocketbrain.java.testing.cancel',()=>activeCancellation?.cancel());
  // The disk tells what the app wrote once more, a moment later: a list that was read in between is no old one because of that.
  const told=new Map();
  function isNews(file){
    let mark;try{mark=markOf(lstatSync(file,{throwIfNoEntry:false}));}catch{/* It cannot be looked at now. */}
    const key=fileKey(file),before=told.get(key);told.set(key,mark);return mark===undefined||mark!==before;
  }
  // A file that is gone looks the same each time. What came back while nobody listened, or with its folder, may go once more after this reading.
  function lookAgain(){for(const [file,mark] of told)if(mark===GONE)isNews(file);}
  const isLeftOut=file=>isSkipped((vscode.workspace.workspaceFolders||[]).filter(folder=>folder.uri.scheme==='file').map(folder=>folder.uri.fsPath),file,NOT_SOURCES);
  // What the Java model says of the folders. A build before the tests builds every project of it, also the ones without tests.
  let model;
  function modelFolders(){
    if(!model){
      const all=java?.workbench?.getSnapshot?.()?.projects||[],sources=all.flatMap(project=>project.sourceRoots||[]);
      // Whether the sources of a folder are generated is not known while the folder is not there.
      const made=sources.filter(root=>root.generated||root.unavailable&&isLeftOut(root.path));
      model={roots:keysOf(sources).filter(root=>!isLeftOut(root)),made:keysOf(made),outputs:all.flatMap(project=>keysOf(project.outputRoots))};
    }
    return model;
  }
  // The folder of a module can be its source root: then the class files, .git and the like lie below that root, too.
  const isPackage=(root,key,outputs)=>key.startsWith(root)&&!key.slice(root.length).split(path.sep).some(name=>name.startsWith('.'))&&
    !outputs.some(output=>output!==root&&output.startsWith(root)&&key.startsWith(output));
  const isFolder=file=>{try{return Boolean(lstatSync(file,{throwIfNoEntry:false})?.isDirectory());}catch{return false;}};
  function concerns(file,what){
    if(/\.class$/iu.test(file))return false;// A build tells of thousands.
    const key=keyOf(file),{roots,made,outputs}=modelFolders();let all=[...sourceRoots,...roots];
    // While the tests are read the list is an old one. The build at the beginning of it writes the generated sources anew.
    if(dirty){if(made.some(root=>key.startsWith(root)))return false;all=all.filter(root=>!made.includes(root));}
    if(/\.java$/iu.test(file)||BUILD_FILE.test(file))return all.some(root=>key.startsWith(root))||!isLeftOut(file);
    // Of a folder that comes or goes with its files only the folder itself is told, and as changed when another one took its place within a
    // moment. A source folder that went may come back.
    return all.some(root=>root.startsWith(key)||path.extname(file)===''&&isPackage(root,key,outputs))&&(what!=='changed'||isFolder(file));
  }
  const changedByApp=files=>{for(const uri of files)isNews(uri.fsPath);markDirty();};
  subscriptions.push(vscode.workspace.onDidChangeTextDocument(event=>{if(event.document.languageId==='java')edits++;}),
    vscode.workspace.onDidCreateFiles(event=>changedByApp(event.files)),vscode.workspace.onDidDeleteFiles(event=>changedByApp(event.files)),
    vscode.workspace.onDidRenameFiles(event=>changedByApp(event.files.flatMap(({oldUri,newUri})=>[oldUri,newUri]))),
    vscode.workspace.onDidChangeWorkspaceFolders(()=>{model=undefined;markDirty();}),vscode.workspace.onDidChangeConfiguration(event=>{if(event.affectsConfiguration('rocketbrain.java'))markDirty();}),
    hearDisk(vscode,(file,what)=>{if(!disposed&&(busy||!dirty)&&concerns(file,what)&&isNews(file))markDirty();}));
  const saved=vscode.workspace.onDidSaveTextDocument?.(({languageId,uri})=>{if(uri.scheme==='file'&&(languageId==='java'&&vscode.workspace.getWorkspaceFolder(uri)||concerns(uri.fsPath,'changed')))changedByApp([uri]);});
  if(saved)subscriptions.push(saved);
  // The engine reads a changed build file in its own time: only then are the class paths other ones.
  if(java?.workbench?.onDidChange)subscriptions.push(onDidChangeModel(java.workbench,modulesInView,()=>{model=undefined;if(busy)owed=true;else dirty=true;}));
  let disposing;
  // The Project view names its run rows from each discovery.
  return {controller,discover,run,snapshot,testResults,showCoverage:tool=>{coverageTool=tool;},onDidDiscover:listener=>discovered?discovered.event(listener):{dispose(){}},cancel:()=>activeCancellation?.cancel(),stopRun,rerunFailed:options=>failed.size?run({...options,includeIds:[...failed]}):Promise.resolve({state:'no-failures'}),
    history:{list:()=>{trusted();return history.list();},replay:replayHistory,openDiff:historyView.openDiff},
    dispose(){if(!disposing){disposed=true;generation++;activeCancellation?.cancel();disposing=Promise.allSettled([...operations]).then(()=>testDebugger.dispose()).finally(()=>{for(const item of subscriptions)item.dispose();});}return disposing;}};
}
module.exports={registerJavaTesting};
