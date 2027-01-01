'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),M=require('../src/java/workbench-model'),T=require('../src/java/workbench-tasks'),{registerJavaWorkbench,CONFIG_KEY,SELECTED_CONFIG_KEY}=require('../src/java/workbench'),F=require('./java-workbench-fixture');
const {pathToFileURL}=require('node:url');
const {createHash}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {reviewProjectSelection}=require('../src/java/project-import');

test('explicit resync adopts Maven runtime settings only for a reviewed Maven project',async t=>{
 const f=F.fixture(t),s=F.fakeVscode(f),adopted=[];
 s.java.ensureMavenImportRuntime=async root=>{adopted.push(root);throw Error('Maven importer needs another JDK');};
 const api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});
 t.after(()=>api.dispose());
 const options={projectUri:f.uri,allowProjectExecution:true};
 await assert.rejects(api.resyncProject({...options,allowProjectExecution:false}),/explicit project import/);
 await assert.rejects(api.resyncProject({...options,expectedFingerprint:'outdated'}),/build files changed/);
 assert.deepEqual(adopted,[]);
 await assert.rejects(api.resyncProject(options),/Maven importer needs another JDK/);
 assert.deepEqual(adopted,[fs.realpathSync.native(f.root)]);
 assert.equal(s.requests.length,0);
});

test('workspace model reset waits for managed run shutdown before scheduling a new project read',async t=>{
 const f=F.fixture(t),s=F.fakeVscode(f),events=[];
 let entered,release;
 const stopping=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{entered=resolve;});
 s.runner.stop=async()=>{events.push('stopping');entered();await stopping;events.push('stopped');};
 const api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner,
  onWorkspaceReset:outcome=>events.push(outcome.ok?'read-next-workspace':'stop-failed')});
 t.after(()=>api.dispose());
 await api.refresh();
 assert.equal(api.getSnapshot().projects.length,1);
 s.foldersChanged.fire([]);
 await started;
 assert.equal(api.getSnapshot().projects.length,0);
 assert.deepEqual(events,['stopping']);
 release();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(events,['stopping','stopped','read-next-workspace']);
});

test('workspace reset reports a failed stop without requesting a new project read',async t=>{
 const f=F.fixture(t),s=F.fakeVscode(f),events=[];
 s.runner.stop=async()=>{throw Error('managed task did not stop');};
 s.output.appendLine=value=>events.push(value);
 const api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner,
  onWorkspaceReset:outcome=>events.push(outcome.ok?'read-next-workspace':'stop-failed')});
 t.after(()=>api.dispose().catch(()=>{}));
 s.foldersChanged.fire([]);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(events,[
  'Java Projects workspace reset: managed task did not stop',
  'stop-failed'
 ]);
});

test('Java Projects shows a persisted clone import that needs setup and exposes safe continuation actions', async t => {
 const f=F.fixture(t),s=F.fakeVscode(f),review=reviewProjectSelection(f.root),model=review.available[0];
 const key='rocketbrain.java.pendingProjectImport.v1.'+
  createHash('sha256').update(path.resolve(f.root).toLowerCase()).digest('hex');
 const persisted=new Map([[key,{version:1,root:f.root,origin:'clone',selected:review.selected,reviewId:review.reviewId,
  model:{model:model.model,file:model.file,digest:model.digest},createdAt:Date.now(),
  state:'retry-required',reason:'engine'}]]);
 s.context.globalState={get:name=>persisted.get(name),async update(name,value){
  if(value===undefined)persisted.delete(name);else persisted.set(name,value);
 }};
 s.vscode.Uri.file=file=>({scheme:'file',fsPath:file});
 const focused=[];
 s.vscode.commands.executeCommand=async command=>{focused.push(command);};
 const api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});
 t.after(()=>api.dispose());
 await new Promise(resolve=>setImmediate(resolve));
 const status=api.getTreeChildren()[0];
 assert.equal(status.kind,'importStatus');
 assert.equal(status.state,'setup-needed');
 assert.equal(s.provider.getTreeItem(status).label,'Cloned project · Java engine did not start');
 assert.equal(s.provider.getTreeItem(status).description,'Maven · Engine unavailable');
 const actions=api.getTreeChildren(status.id).map(item=>s.provider.getTreeItem(item));
 assert.deepEqual(actions.map(item=>[item.label,item.command.command]),[
  ['Show Java Log','rocketbrain.java.engineProblem'],
  ['Review Project Model','rocketbrain.java.reviewPendingImportModel'],
  ['Retry Java Import','rocketbrain.java.importProject'],
  ['Stop Java Import','rocketbrain.java.cancelPendingImport']
 ]);
 assert.equal(actions[1].command.arguments[0].root,f.root);
 assert.equal(actions[2].command.arguments[0].uri.fsPath,f.root);
 assert.equal(actions[3].command.arguments[0].root,f.root);
 assert.deepEqual(focused,['rocketbrain.javaProjects.focus']);
 assert.equal(persisted.size,1,'showing an import status must not execute or clear the pending import');
});

test('Java Projects keeps a cloned project with a changed model visible for explicit review or stop', async t => {
 const f=F.fixture(t),s=F.fakeVscode(f),review=reviewProjectSelection(f.root),model=review.available[0];
 const key='rocketbrain.java.pendingProjectImport.v1.'+
  createHash('sha256').update(path.resolve(f.root).toLowerCase()).digest('hex');
 const persisted=new Map([[key,{version:1,root:f.root,origin:'clone',selected:review.selected,reviewId:review.reviewId,
  model:{model:model.model,file:model.file,digest:model.digest},createdAt:Date.now(),
  state:'retry-required',reason:'model'}]]);
 s.context.globalState={get:name=>persisted.get(name),async update(name,value){
  if(value===undefined)persisted.delete(name);else persisted.set(name,value);
 }};
 s.vscode.Uri.file=file=>({scheme:'file',fsPath:file});
 s.vscode.commands.executeCommand=async()=>{};
 const api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});
 t.after(()=>api.dispose());
 await new Promise(resolve=>setImmediate(resolve));
 const status=api.getTreeChildren()[0];
 assert.equal(status.state,'model-review');
 assert.equal(s.provider.getTreeItem(status).label,'Cloned project · Java import needs model review');
 assert.deepEqual(api.getTreeChildren(status.id).map(item=>s.provider.getTreeItem(item).label),
  ['Review Project Model','Stop Java Import']);
 assert.equal(persisted.size,1);
 assert.equal(s.requests.some(request=>request.name==='java.project.changeImportedProjects'),false);
});

test('Java Projects labels a source-only clone index without offering another Gradle import', async t => {
 const f=F.fixture(t),s=F.fakeVscode(f),review=reviewProjectSelection(f.root),model=review.available[0];
 const key='rocketbrain.java.pendingProjectImport.v1.'+
  createHash('sha256').update(path.resolve(f.root).toLowerCase()).digest('hex');
 const persisted=new Map([[key,{version:1,root:f.root,origin:'clone',selected:review.selected,reviewId:review.reviewId,
  model:{model:model.model,file:model.file,digest:model.digest},createdAt:Date.now(),
  state:'retry-required',reason:'source-indexed'}]]);
 s.context.globalState={get:name=>persisted.get(name),async update(name,value){
  if(value===undefined)persisted.delete(name);else persisted.set(name,value);
 }};
 s.vscode.Uri.file=file=>({scheme:'file',fsPath:file});
 s.vscode.commands.executeCommand=async()=>{};
 const api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});
 t.after(()=>api.dispose());
 await new Promise(resolve=>setImmediate(resolve));
 const status=api.getTreeChildren()[0];
 assert.equal(status.state,'source-indexed');
 assert.equal(s.provider.getTreeItem(status).label,'Cloned project · Java source index active');
 assert.deepEqual(api.getTreeChildren(status.id).map(item=>s.provider.getTreeItem(item).label),
  ['Detach Source Index','Stop Java Import']);
 assert.equal(persisted.size,1);
});

test('Java Projects checks an uncertain import outcome through metadata without replaying build configuration', async t => {
 const f=F.fixture(t),s=F.fakeVscode(f),review=reviewProjectSelection(f.root),model=review.available[0];
 const requestWorkspaceCommand=s.java.requestWorkspaceCommand.bind(s.java);
 s.java.requestWorkspaceCommand=async (name,args)=>{
  const result=await requestWorkspaceCommand(name,args);
  return name==='java.project.getSettings'?{...result,
   'org.eclipse.jdt.ls.core.natureIds':['java','org.eclipse.m2e.core.maven2Nature']}:result;
 };
 s.vscode.window.showWarningMessage=async()=>undefined;
 s.vscode.window.showInformationMessage=async()=>undefined;
 const key='rocketbrain.java.pendingProjectImport.v1.'+
  createHash('sha256').update(path.resolve(f.root).toLowerCase()).digest('hex');
 const persisted=new Map([[key,{version:1,root:f.root,selected:review.selected,reviewId:review.reviewId,
  model:{model:model.model,file:model.file,digest:model.digest},createdAt:Date.now(),
  state:'retry-required',reason:'indeterminate'}]]);
 s.context.globalState={get:name=>persisted.get(name),async update(name,value){
  if(value===undefined)persisted.delete(name);else persisted.set(name,value);
 }};
 s.vscode.Uri.file=file=>({scheme:'file',fsPath:file});
 const api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});
 t.after(()=>api.dispose());
 await new Promise(resolve=>setImmediate(resolve));
 const status=api.getTreeChildren()[0],action=api.getTreeChildren(status.id)[0];
 assert.equal(s.provider.getTreeItem(status).label,'Java import outcome uncertain');
 assert.equal(s.provider.getTreeItem(action).label,'Check Java Project Status');
 assert.equal(api.getTreeChildren(status.id).length,1,'an uncertain import must not show Retry Import');
 const checked=await s.commands.get('rocketbrain.java.importProject')({uri:s.vscode.Uri.file(f.root)});
 assert.equal(checked.status,'observed-after-timeout');
 assert.equal(persisted.size,0);
 assert.ok(s.requests.some(request=>request.name==='java.project.getAll'));
 assert.equal(s.requests.some(request=>request.name==='java.project.changeImportedProjects'),false);
});

test('Run and Debug in an empty project open configuration choices without starting a process', async t => {
 const f = F.fixture(t), s = F.fakeVscode(f);
 const workbench = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, {runner: s.runner});
 t.after(() => workbench.dispose());
 const titles = [];
 s.vscode.window.showQuickPick = async (items, options) => {
  titles.push(options.title);
  assert.deepEqual(items.map(item => item.label), ['Add Java Run Configuration', 'Configure Spring Boot Run']);
 };
 for (const command of ['run', 'debug']) {
  await s.commands.get('rocketbrain.java.workbench.' + command)();
 }
 assert.deepEqual(titles, ['Java Run Configurations', 'Java Run Configurations']);
 assert.deepEqual(s.starts, []);
 assert.deepEqual(s.messages, []);
});

test('Build Project asks for no project and takes the outermost ones', async t => {
 const f = F.fixture(t), s = F.fakeVscode(f), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url');
 // A module inside the project, as Maven reports it. The build of the project reaches it.
 const module = path.join(f.root, 'module'), source = path.join(module, 'src', 'main', 'java');
 fs.mkdirSync(source, { recursive: true }); fs.copyFileSync(path.join(f.root, 'pom.xml'), path.join(module, 'pom.xml'));
 const ask = s.java.requestWorkspaceCommand, uri = pathToFileURL(module).href;
 s.java.requestWorkspaceCommand = async (name, args) => name === 'java.project.getAll' ? [f.uri, uri] : name === 'java.project.getSettings' && args[0] === uri
  ? { ...await ask(name, args), 'org.eclipse.jdt.ls.core.sourcePaths': [source] } : ask(name, args);
 const workbench = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner }); t.after(() => workbench.dispose());
 assert.equal((await workbench.refresh()).projects.length, 2);
 s.vscode.window.showQuickPick = async () => { throw Error('A build asks nothing.'); };
 // A Maven project is compiled by the engine itself, as IntelliJ IDEA does it.
 const asked = [], told = [], run = (name, ...args) => s.commands.get('rocketbrain.java.workbench.' + name)(...args);
 s.commands.set('rocketbrain.desktop.buildWindow', event => { told.push(event); });
 s.java.buildWorkspace = async (_token, { full } = {}) => { asked.push(full ? 'rebuild' : 'build'); return 1; };
 s.java.buildProjects = async (uris, { full }) => { asked.push([uris, full]); return 1; };
 assert.equal((await run('build')).state, 'succeeded'); assert.equal((await run('rebuildProject')).state, 'succeeded'); assert.deepEqual(asked.splice(0), ['build', 'rebuild']);
 assert.deepEqual(told.filter(event => event.type !== 'write').map(event => [event.type, event.kind ?? event.state]), [['start', 'build'], ['end', 'succeeded'], ['start', 'rebuild'], ['end', 'succeeded']]);
 // The module of the open file. Recompile writes its classes anew.
 s.vscode.window.activeTextEditor = { document: { uri: { toString: () => pathToFileURL(path.join(source, 'A.java')).href } } };
 await run('buildModule'); await run('recompile'); await run('rebuildModule', { resourceUri: s.vscode.Uri.file(f.root) });
 assert.deepEqual(asked.splice(0), [[[uri], false], [[uri], true], [[f.uri], true]]);
 // Errors are told to the window, not in a message.
 s.problems.push([s.vscode.Uri.file(path.join(source, 'A.java')), [{ source: 'Java', severity: 0, message: 'Type mismatch', range: { start: { line: 6, character: 4 } } }]]);
 s.java.buildWorkspace = async () => 2; assert.equal((await run('build')).state, 'errors');
 assert.deepEqual(told.at(-1).files.map(file => [file.name, file.folder.replaceAll('\\', '/'), file.problems]), [['A.java', 'module/src/main/java', [{ severity: 'error', text: 'Type mismatch', line: 7, column: 5 }]]]);
 assert.deepEqual(s.specs, []); assert.deepEqual(s.messages, []);
 s.java.buildWorkspace = async () => 0; const failed = await run('build'); assert.equal(failed.state, 'failed'); assert.match(failed.failure, /could not finish the build/u);
});

test('a build says what was done for annotation processors, and names the module that the engine could not compile', async t => {
 const f = F.fixture(t), s = F.fakeVscode(f), told = [], said = new Set(); let failure, given = 0;
 s.java.engineBuilds = { failureText: () => failure, onDidSay(listener) { said.add(listener); return { dispose: () => said.delete(listener) }; }, async given() { given++; } };
 const workbench = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner }); t.after(() => workbench.dispose()); await workbench.refresh(); assert.equal(given, 1);
 s.commands.set('rocketbrain.desktop.buildWindow', event => { told.push(event); }); const build = () => s.commands.get('rocketbrain.java.workbench.build')();
 s.java.buildWorkspace = async () => { for (const listener of said) listener('Compiling sea again without annotation processors'); return 1; }; assert.equal((await build()).state, 'succeeded');
 assert.ok(told.some(event => event.type === 'write' && event.lines[0].text === 'Compiling sea again without annotation processors'));
 failure = 'sea was not compiled. The Java output has the reason.'; s.java.buildWorkspace = async () => 0; assert.equal((await build()).failure, failure); assert.equal(told.at(-1).log, true);
 await workbench.dispose(); assert.equal(said.size, 0);
});

test('a project that is too large to be shown lets the engine build by itself again all the same', async t => {
 const f = F.fixture(t), s = F.fakeVscode(f), ask = s.java.requestWorkspaceCommand; let given = 0; s.java.engineBuilds = { failureText() {}, onDidSay: () => ({ dispose() {} }), async given() { given++; } };
 s.java.requestWorkspaceCommand = async (name, args) => name === 'java.project.getAll' ? Array.from({ length: M.LIMITS.projects + 1 }, (_, index) => `${f.uri}/${index}`) : ask(name, args);
 const workbench = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner }); t.after(() => workbench.dispose()); await assert.rejects(workbench.refresh()); assert.equal(given, 1);
 // Who gave up has read nothing.
 s.java.requestWorkspaceCommand = () => new Promise(() => {}); const source = new s.vscode.CancellationTokenSource(), read = workbench.refresh({ cancellation: source.token }); await new Promise(resolve => setImmediate(resolve)); source.cancel(); await assert.rejects(read); assert.equal(given, 1);
});

test('an engine that does not say what it knows of the projects is told to processor-failure.js, by a build as well', async t => {
 const f = F.fixture(t), s = F.fakeVscode(f), waits = []; let silent = 0; s.java.engineBuilds = { failureText() {}, onDidSay: () => ({ dispose() {} }), async given() {}, unanswered() { silent++; }, wait(work) { waits.push(work); return work; } };
 let asked = 0; s.java.requestWorkspaceCommand = () => { asked++; return new Promise(() => {}); }; const workbench = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner }); t.after(() => workbench.dispose());
 t.mock.timers.enable({ apis: ['setTimeout'] }); const build = s.commands.get('rocketbrain.java.workbench.build')(); void Promise.resolve(build).catch(() => {}); for (const end = Date.now() + 10_000; !asked && Date.now() < end;) await new Promise(resolve => setImmediate(resolve)); await new Promise(resolve => setImmediate(resolve)); assert.deepEqual([waits.length, asked, silent], [1, 1, 0]);
 t.mock.timers.tick(M.LIMITS.metadataMs); await assert.rejects(waits[0], /timed out/u); assert.equal(silent, 1);
});

test('a Gradle build that ends in the static part of an old Lombok says what to choose', async t => {
 const lines = async (text, jar) => {
  const f = F.fixture(t, { tool: 'gradle' }), s = F.fakeVscode(f), ask = s.java.requestWorkspaceCommand, execute = s.runner.execute, told = [], library = path.join(f.parent, jar); fs.writeFileSync(library, '');
  s.java.requestWorkspaceCommand = async (name, args) => { const answer = await ask(name, args); return name === 'java.project.getClasspaths' ? { ...answer, classpaths: [...answer.classpaths, library] } : answer; };
  const runner = { ...s.runner, async execute(spec, options) { const isList = spec.args.some(item => item.startsWith('-Drocketbrain.workbench.output=')); if (isList) return execute(spec, options); options.onOutput(text); return { code: 1, terminationConfirmed: true }; } };
  const workbench = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner }); t.after(() => workbench.dispose()); await workbench.refresh(); s.commands.set('rocketbrain.desktop.buildWindow', event => { told.push(event); });
  assert.equal((await s.commands.get('rocketbrain.java.workbench.build')()).state, 'errors'); return told.filter(event => event.type === 'write').flatMap(event => event.lines.map(line => line.text));
 };
 const crash = '* What went wrong:\nExecution failed for task \':compileJava\'.\n> java.lang.ExceptionInInitializerError\n', hint = /^This version of Lombok does not run on (?:Java \d+|this Java)\. Choose another JDK for the build tool, or a newer Lombok\.$/u;
 assert.equal((await lines(crash, 'lombok-1.18.0.jar')).filter(line => hint.test(line)).length, 1);
 // Another reason, or no Lombok in the project: the output says it all.
 for (const [text, jar] of [['> Compilation failed; see the compiler error output for details.\n', 'lombok-1.18.0.jar'], [crash, 'lombok-tools.jar']]) assert.equal((await lines(text, jar)).filter(line => hint.test(line)).length, 0);
});

test('a Gradle build reaches every module, and that of one module runs in the root of the build', async t => {
 const f = F.fixture(t, { tool: 'gradle' }), s = F.fakeVscode(f), ask = s.java.requestWorkspaceCommand, catalogs = [], builds = [], told = [];
 // The folder of a module does not have to be its path in Gradle, and one module is a build of its own.
 const folders = { ':': f.root, ':web': path.join(f.root, 'site', 'web'), ':docs': path.join(f.root, 'docs') }, alone = path.join(f.root, 'tools'), uris = [f.root, folders[':web'], folders[':docs'], alone].map(folder => pathToFileURL(folder).href);
 for (const folder of [folders[':web'], folders[':docs'], alone]) { fs.mkdirSync(path.join(folder, 'src/main/java'), { recursive: true }); fs.writeFileSync(path.join(folder, 'build.gradle'), "plugins { id 'java' }"); }
 fs.writeFileSync(path.join(f.root, 'settings.gradle'), "include 'web', 'docs'\n"); fs.writeFileSync(path.join(alone, 'settings.gradle'), '\n');
 s.java.requestWorkspaceCommand = async (name, args) => { if (name === 'java.project.getAll') return uris; const answer = await ask(name, args); if (name === 'java.project.getSettings') return { ...answer, 'org.eclipse.jdt.ls.core.sourcePaths': [path.join(s.vscode.Uri.parse(args[0]).fsPath, 'src/main/java')] }; return name === 'java.project.getClasspaths' ? { ...answer, projectRoot: args[0] } : answer; };
 const own = (module, ...names) => names.map(name => ({ name: `${module === ':' ? '' : module}:${name}`, group: '', description: '' }));
 let tasks = [...own(':', 'build', 'help'), ...own(':web', 'clean', 'classes', 'testClasses'), ...own(':docs', 'clean', 'help')], fails = false;
 const runner = { ...s.runner, async execute(spec) {
  const output = spec.args.find(item => item.startsWith('-Drocketbrain.workbench.output='))?.split('=')[1]; if (!output) { builds.push([path.relative(f.root, spec.cwd), spec.args.filter(item => item.startsWith(':'))]); return { code: fails ? 1 : 0, terminationConfirmed: true }; }
  catalogs.push(path.relative(f.root, spec.cwd)); const modules = spec.cwd === alone ? [{ path: ':', root: alone }] : Object.entries(folders).map(([path, root]) => ({ path, root }));
  fs.writeFileSync(path.join(output, 'gradle-tasks-001.json'), JSON.stringify({ format: 'RocketbrainGradleTaskCatalog-v1', root: spec.cwd, main: true, includes: [], projects: modules.length, modules, inputs: Object.fromEntries(modules.map(({ root }) => path.join(root, 'build.gradle')).map(file => [file, createHash('sha256').update(fs.readFileSync(file)).digest('hex')])), tasks: spec.cwd === alone ? own(':', 'clean', 'classes', 'testClasses') : tasks })); return { code: 0, terminationConfirmed: true };
 } };
 const workbench = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner }); t.after(() => workbench.dispose()); await workbench.refresh(); s.commands.set('rocketbrain.desktop.buildWindow', event => { told.push(event); });
 const run = async (name, folder) => { const answer = await s.commands.get('rocketbrain.java.workbench.' + name)(folder && { resourceUri: s.vscode.Uri.file(folder) }); return [answer.state, answer.failure, ...builds.splice(0)]; };
 // The root has no Java of its own here. The tool that is a build of its own stands inside the folder of the other one.
 assert.deepEqual(await run('build'), ['succeeded', undefined, ['', [':web:testClasses']]]); assert.deepEqual(await run('rebuildProject'), ['succeeded', undefined, ['', [':web:clean', ':web:testClasses']]]);
 assert.deepEqual(await run('buildModule', folders[':web']), ['succeeded', undefined, ['', [':web:testClasses']]]); assert.deepEqual(await run('rebuildModule', folders[':web']), ['succeeded', undefined, ['', [':web:clean', ':web:testClasses']]]); assert.deepEqual(catalogs, ['']);
 assert.deepEqual(await run('buildModule', alone), ['succeeded', undefined, ['tools', [':testClasses']]]); assert.deepEqual(catalogs, ['', 'tools']);
 const [state, failure, ...rest] = await run('buildModule', folders[':docs']); assert.deepEqual([state, /module has no task that compiles its classes/u.test(failure), rest], ['failed', true, []]);
 // Every module with Java, the root as well; a module without tests of its own has the classes alone.
 tasks = [...own(':', 'clean', 'classes', 'testClasses'), ...own(':web', 'classes'), ...own(':docs', 'clean', 'classes', 'testClasses')]; fs.appendFileSync(path.join(f.root, 'build.gradle'), '\n');
 assert.deepEqual(await run('build'), ['succeeded', undefined, ['', [':testClasses', ':web:classes', ':docs:testClasses']]]); assert.deepEqual(await run('buildModule', f.root), ['succeeded', undefined, ['', [':testClasses']]]);
 assert.deepEqual(await run('rebuildProject'), ['succeeded', undefined, ['', [':clean', ':docs:clean', ':testClasses', ':web:classes', ':docs:testClasses']]]); assert.deepEqual(catalogs, ['', 'tools', '']);
 // The script of a module was edited, and nothing was read again since.
 tasks = [...own(':', 'clean', 'classes'), ...own(':docs', 'testClasses')]; fs.appendFileSync(path.join(folders[':docs'], 'build.gradle'), '\n'); assert.deepEqual(await run('build'), ['succeeded', undefined, ['', [':classes', ':docs:testClasses']]]); assert.deepEqual(catalogs, ['', 'tools', '', '']);
 fails = true; assert.equal((await run('build'))[0], 'errors');
});

test('header run configuration selection persists and expires after edit or removal', async t => {
 const f=F.fixture(t),s=F.fakeVscode(f);
 const api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});
 t.after(()=>api.dispose());
 const list=s.commands.get('rocketbrain.java.workbench.listRunConfigurations');
 const select=s.commands.get('rocketbrain.java.workbench.selectRunConfiguration');
 const selected=s.commands.get('rocketbrain.java.workbench.getSelectedRunConfiguration');
 assert.deepEqual(await list(),[]);
 assert.equal(await selected(),null);
 await api.refresh();
 const first=await api.saveRunConfiguration({projectUri:f.uri,name:'Main app',mainClass:'demo.Main'});
 const second=await api.saveRunConfiguration({projectUri:f.uri,name:'Other app',mainClass:'demo.Main'});
 assert.deepEqual(await list(),[{id:first.id,name:'Main app'},{id:second.id,name:'Other app'}]);
 assert.deepEqual(await select({id:first.id}),{id:first.id,name:'Main app'});
 assert.equal(s.state.get(SELECTED_CONFIG_KEY).id,first.id);
 assert.deepEqual(await selected(),{id:first.id,name:'Main app'});
 s.vscode.window.showQuickPick=async()=>{throw Error('The explicit run must not open a picker.');};
 await s.commands.get('rocketbrain.java.workbench.run')({id:first.id});
 assert.equal(s.starts[0].configuration.name,'Main app');
 await api.stop();
 await api.saveRunConfiguration({configurationId:first.id,projectUri:f.uri,name:'Renamed app',mainClass:'demo.Main'});
 assert.equal(await selected(),null);
 assert.equal(s.state.get(SELECTED_CONFIG_KEY),undefined);
 assert.deepEqual(await select(second.id),{id:second.id,name:'Other app'});
 await api.deleteRunConfiguration(second.id);
 assert.equal(await selected(),null);
 assert.deepEqual(await select(first.id),{id:first.id,name:'Renamed app'});
 assert.equal(await select({id:null}),null);
 assert.equal(await selected(),null);
 assert.deepEqual(await select(first.id),{id:first.id,name:'Renamed app'});
 assert.equal(await select(null),null);
 assert.equal(await selected(),null);
});

function runAnythingPicker(vscode) {
 const shown = new vscode.EventEmitter(), context = new Map(), routes = [], terminals = [],
  httpRequests = [], httpRuns = [];
 vscode.QuickPickItemKind = { Separator: -1 };
 vscode.ThemeIcon = class { constructor(id) { this.id = id; } };
 vscode.commands.executeCommand = async (command, key, value) => {
  if (command === 'setContext') context.set(key, value);
  else if (command === 'workbench.action.showCommands' || command === 'workbench.action.openRecent') routes.push(command);
  else if (command === 'rocketbrain.http.listNamedRequests') return httpRequests.slice();
  else if (command === 'rocketbrain.http.runNamedRequest') httpRuns.push(key);
  else throw Error('Unexpected Run Anything command ' + command);
 };
 vscode.window.createTerminal = options => {
  const terminal = { options, shown: false, text: undefined, show() { this.shown = true; },
   sendText(value) { this.text = value; } };
  terminals.push(terminal);
  return terminal;
 };
 vscode.window.createQuickPick = () => {
  const accepted = new vscode.EventEmitter(), hidden = new vscode.EventEmitter(), changed = new vscode.EventEmitter(), button = new vscode.EventEmitter();
  return {
   activeItems: [], selectedItems: [],
   onDidAccept: accepted.event, onDidHide: hidden.event, onDidChangeValue: changed.event,
   onDidTriggerButton: button.event,
   show() { shown.fire(this); }, hide() { hidden.fire(); },
   type(value) { this.value = value; changed.fire(value); },
   pressContextButton() { button.fire(this.buttons[0]); },
   focus(label) { this.activeItems = this.items.filter(item => item.label === label); },
   choose(label) { this.focus(label); this.selectedItems = this.activeItems; accepted.fire(); },
   dispose() { accepted.dispose(); hidden.dispose(); changed.dispose(); button.dispose(); }
  };
 };
 const next = () => new Promise(resolve => {
  const sub = shown.event(picker => { sub.dispose(); resolve(picker); });
 });
 return { next, context, routes, terminals, httpRequests, httpRuns };
}

test('Run Anything selects saved Java runs, Shift dispatches debug, and Maven accepts known goals', async t => {
 const f = F.fixture(t), s = F.fakeVscode(f), picker = runAnythingPicker(s.vscode);
 const workbench = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner });
 t.after(() => workbench.dispose());
 await workbench.refresh();
 await workbench.saveRunConfiguration({projectUri: f.uri, name: 'Run fixture', mainClass: 'demo.Main'});
 const show = s.commands.get('rocketbrain.java.workbench.runAnything');
 const debug = s.commands.get('rocketbrain.java.workbench.runAnythingDebug');
 let ready = picker.next(), result = show(), popup = await ready;
 assert.equal(popup.title, 'Run Anything');
 assert.equal(picker.context.get('rocketbrain.java.runAnythingVisible'), true);
 popup.focus('mvn compile');
 await debug();
 assert.equal(s.starts.length + s.specs.length, 0);
 popup.choose('Run fixture');
 await result;
 assert.equal(s.starts[0].configuration.noDebug, true);
 await workbench.stop();

 ready = picker.next(); result = show(); popup = await ready;
 popup.focus('Run fixture');
 await debug();
 await result;
 assert.equal(s.starts[1].configuration.noDebug, false);
 await workbench.stop();

 ready = picker.next(); result = show(); popup = await ready;
 popup.choose('mvn compile');
 assert.equal((await result).state, 'succeeded');
 assert.equal(s.specs.at(-1).args.at(-1), 'compile');
 assert.equal(picker.context.get('rocketbrain.java.runAnythingVisible'), false);
});

test('Run Anything discovers Gradle only after a selection, searches exact observed tasks, and cancels on folder changes', async t => {
 const f = F.fixture(t, { tool: 'gradle' }), s = F.fakeVscode(f), picker = runAnythingPicker(s.vscode);
 const workbench = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner });
 t.after(() => workbench.dispose());
 await workbench.refresh();
 const show = s.commands.get('rocketbrain.java.workbench.runAnything');
 let ready = picker.next(), result = show(), popup = await ready;
 assert.equal(s.specs.length, 0);
 assert.equal(popup.items.some(item => item.label === 'gradle :probe'), false);
 ready = picker.next();
 popup.choose('Discover Gradle Tasks');
 popup = await ready;
 assert.equal(s.specs.length, 1);
 popup.choose('gradle :probe');
 assert.equal((await result).state, 'succeeded');
 assert.equal(s.specs.at(-1).args.at(-1), ':probe');
 fs.appendFileSync(path.join(f.root, 'build.gradle'), '\n// changed by the workspace');
 await workbench.refresh();
 ready = picker.next(); result = show(); popup = await ready;
 assert.equal(popup.items.some(item => item.label === 'gradle :probe'), false);
 assert.ok(popup.items.some(item => item.label === 'Discover Gradle Tasks'));
 s.foldersChanged.fire([]);
 await result;
 assert.equal(picker.context.get('rocketbrain.java.runAnythingVisible'), false);
 assert.equal(s.specs.length, 2);
});

test('Run Anything routes explicit ?, open, and terminal input while Escape runs nothing', async t => {
 const f = F.fixture(t), s = F.fakeVscode(f), picker = runAnythingPicker(s.vscode);
 const workbench = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner });
 t.after(() => workbench.dispose());
 await workbench.refresh();
 const show = s.commands.get('rocketbrain.java.workbench.runAnything');

 let ready = picker.next(), result = show(), popup = await ready;
 popup.type('?');
 popup.choose('? List Commands');
 await result;
 assert.deepEqual(picker.routes, ['workbench.action.showCommands']);

 ready = picker.next(); result = show(); popup = await ready;
 popup.type('open');
 popup.choose('open Recent Projects');
 await result;
 assert.deepEqual(picker.routes, ['workbench.action.showCommands', 'workbench.action.openRecent']);

 ready = picker.next(); result = show(); popup = await ready;
 popup.type('echo rocketbrain-run-anything-fixture');
 assert.equal(picker.terminals.length, 0, 'typing alone must not execute a command');
 popup.hide();
 await result;
 assert.equal(picker.terminals.length, 0, 'Escape must not execute a command');

 ready = picker.next(); result = show(); popup = await ready;
 popup.type('echo rocketbrain-run-anything-fixture');
 s.vscode.window.activeTextEditor = { document: { uri: { fsPath: path.join(f.root, 'src', 'Main.java') } } };
 s.vscode.workspace.getWorkspaceFolder = () => ({ uri: { fsPath: path.join(f.root, 'src') } });
 popup.choose('echo rocketbrain-run-anything-fixture');
 await result;
 assert.equal(picker.terminals.length, 1);
 assert.equal(picker.terminals[0].shown, true);
 assert.equal(picker.terminals[0].text, 'echo rocketbrain-run-anything-fixture');
 assert.equal(picker.terminals[0].options.cwd, path.join(f.root, 'src'));

 ready = picker.next(); result = show(); popup = await ready;
 popup.type('echo blocked-after-trust-change');
 s.vscode.workspace.isTrusted = false;
 popup.choose('echo blocked-after-trust-change');
 await result;
 assert.equal(picker.terminals.length, 1, 'a command must not run after trust is removed');
 assert.ok(s.messages.some(message => message.includes('Trust the workspace')));
});

test('Run Anything chooses a working directory inside the popup and Alt runs from the active file directory', async t => {
 const f = F.fixture(t), s = F.fakeVscode(f), picker = runAnythingPicker(s.vscode);
 const workbench = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner });
 t.after(() => workbench.dispose());
 await workbench.refresh();
 const second = path.join(f.parent, 'second-workspace');
 fs.mkdirSync(second);
 s.vscode.workspace.workspaceFolders.push({ name: 'Second Workspace', uri: { fsPath: second } });
 const show = s.commands.get('rocketbrain.java.workbench.runAnything');
 const alt = s.commands.get('rocketbrain.java.workbench.runAnythingCurrentFile');

 let ready = picker.next(), result = show(), popup = await ready;
 popup.type('echo chosen-directory');
 assert.match(popup.buttons[0].tooltip, /Working directory:/);
 popup.pressContextButton();
 assert.equal(popup.items.some(item => item.label === 'Second Workspace'), true);
 popup.choose('Second Workspace');
 assert.equal(popup.value, 'echo chosen-directory');
 popup.choose('echo chosen-directory');
 await result;
 assert.equal(picker.terminals[0].options.cwd, second);

 s.vscode.window.activeTextEditor = { document: { uri: { fsPath: path.join(f.source, 'Main.java') } } };
 ready = picker.next(); result = show(); popup = await ready;
 popup.type('echo current-file-directory');
 popup.focus('echo current-file-directory');
 await alt();
 await result;
 assert.equal(picker.terminals[1].options.cwd, f.source);
 assert.equal(picker.terminals[1].text, 'echo current-file-directory');

 s.vscode.window.activeTextEditor = { document: { uri: { fsPath: path.join(f.parent, 'outside.java') } } };
 ready = picker.next(); result = show(); popup = await ready;
 popup.type('echo outside-file');
 popup.focus('echo outside-file');
 await alt();
 await result;
 assert.equal(picker.terminals[2].options.cwd, f.root, 'Alt must not move a trusted command outside the workspace');

 ready = picker.next(); result = show(); popup = await ready;
 popup.pressContextButton();
 popup.hide();
 await result;
 assert.equal(picker.terminals.length, 3, 'Escape from the context selector must not run a command');
});

test('Run Anything lists named HTTP requests and Shift chooses an environment before sending', async t => {
 const f = F.fixture(t), s = F.fakeVscode(f), picker = runAnythingPicker(s.vscode);
 const workbench = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner });
 t.after(() => workbench.dispose());
 await workbench.refresh();
 const named = { uri: 'file:///workspace/requests.http', name: 'Read health', label: 'Read health',
  method: 'GET', offset: 7, digest: 'a'.repeat(64) };
 picker.httpRequests.push(named);
 const show = s.commands.get('rocketbrain.java.workbench.runAnything');
 const shift = s.commands.get('rocketbrain.java.workbench.runAnythingDebug');

 let ready = picker.next(), result = show(), popup = await ready;
 await new Promise(resolve => setImmediate(resolve));
 assert.equal(popup.items.some(item => item.label === 'Read health' && item.description === 'HTTP GET'), true);
 popup.choose('Read health');
 await result;
 assert.deepEqual(picker.httpRuns[0], { ...named, approved: true, chooseEnvironment: false });

 ready = picker.next(); result = show(); popup = await ready;
 await new Promise(resolve => setImmediate(resolve));
 popup.focus('Read health');
 await shift();
 await result;
 assert.deepEqual(picker.httpRuns[1], { ...named, approved: true, chooseEnvironment: true });
});

test('desktop Run Anything catalog dispatches exact rows, validates directories, and rejects stale sessions', async t => {
 const f=F.fixture(t),s=F.fakeVscode(f),picker=runAnythingPicker(s.vscode);
 const workbench=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner,desktopRunTools:true});
 t.after(()=>workbench.dispose());
 await workbench.refresh();
 const saved=await workbench.saveRunConfiguration({projectUri:f.uri,name:'Run fixture',mainClass:'demo.Main'});
 const show=s.commands.get('rocketbrain.java.workbench.runAnything');
 const catalog=s.commands.get('rocketbrain.java.workbench.runAnythingCatalog');
 const execute=s.commands.get('rocketbrain.java.workbench.runAnythingExecute');
 const originalExecute=s.vscode.commands.executeCommand;
 s.vscode.commands.executeCommand=async(command,...args)=>
  command==='rocketbrain.desktop.runAnythingDialog'?'opened':originalExecute(command,...args);
 assert.equal(await show(),'opened','standalone command routes to the desktop popup');
 const first=await catalog(),run=first.rows.find(row=>row.kind==='configuration'&&row.label==='Run fixture');
 const build=first.rows.find(row=>row.kind==='task');
 assert.ok(run&&build);
 assert.equal(first.defaultDirectory,f.root);
 assert.ok(first.directories.some(row=>row.contextRoot===f.root));
 assert.equal(await execute({sessionId:first.sessionId,rowId:build.id,debug:true}),null);
 assert.equal(s.specs.length+s.starts.length,0,'Shift is unavailable for build tasks');
 assert.equal(await execute({sessionId:first.sessionId,rowId:run.id,
  selectedDirectory:path.join(f.parent,'outside'),debug:false}),null);
 assert.equal(s.starts.length,0,'the selected directory must still belong to the listed workspace');
 await execute({sessionId:first.sessionId,rowId:run.id,debug:true});
 assert.equal(s.starts.length,1);
 assert.equal(s.starts[0].configuration.noDebug,false);
 assert.equal(s.starts[0].configuration.name,'Run fixture');
 await workbench.stop();
 assert.equal(await execute({sessionId:first.sessionId,rowId:run.id}),null,'a session is single use');
 const second=await catalog();
 await execute({sessionId:second.sessionId,commandLine:'echo desktop-fixture',selectedDirectory:f.root});
 assert.equal(picker.terminals.length,1);
 assert.equal(picker.terminals[0].text,'echo desktop-fixture');
 assert.equal(picker.terminals[0].options.cwd,f.root);
 const stale=await catalog();
 s.foldersChanged.fire([]);
 assert.equal(await execute({sessionId:stale.sessionId,commandLine:'echo stale'}),null);
 assert.equal(picker.terminals.length,1,'a workspace change invalidates the catalog');
 assert.ok(saved.id);
});

test('a run configuration of a project that is opened through a link names the project as the editor does',async t=>{
 const f=F.fixture(t),s=F.fakeVscode(f),link=path.join(f.parent,'link');
 fs.symlinkSync(f.root,link,process.platform==='win32'?'junction':'dir');
 s.vscode.workspace.workspaceFolders=[{uri:s.vscode.Uri.file(link),name:'link',index:0}];
 const workbench=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner,desktopRunTools:true});
 t.after(()=>workbench.dispose());
 const [project]=(await workbench.refresh()).projects,groups=()=>workbench.getTreeChildren(project.id).map(item=>item.name);
 assert.equal(project.root,link);
 // Java Projects saves one, and so does the window Run/Debug Configurations.
 await workbench.saveRunConfiguration({projectUri:project.uri,name:'Main app',mainClass:'demo.Main'});
 await workbench.storeRunConfiguration({name:'Other app',projectUri:project.uri,mainClass:'demo.Main',javaHome:f.javaHome});
 assert.deepEqual(workbench.listRunConfigurations().map(item=>item.projectUri),[project.uri,project.uri]);
 assert.ok(groups().includes('Run configurations · 2'),groups().join());
});

test('letters typed in Search Everywhere before the first answer share one Run Anything catalog',async t=>{
 const f=F.fixture(t),s=F.fakeVscode(f),said=[];runAnythingPicker(s.vscode);
 s.vscode.window.showErrorMessage=async message=>{said.push(message);};
 const workbench=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner,desktopRunTools:true});
 t.after(()=>workbench.dispose());
 await workbench.refresh();
 let answer,asked=0;
 const originalExecute=s.vscode.commands.executeCommand;
 s.vscode.commands.executeCommand=async(command,...args)=>command==='rocketbrain.http.listNamedRequests'
  ?(asked++,new Promise(done=>{answer=()=>done([]);})):originalExecute(command,...args);
 const catalog=s.commands.get('rocketbrain.java.workbench.runAnythingCatalog');
 const all=[catalog(),catalog(),catalog()];
 await new Promise(setImmediate);
 assert.equal(asked,1);
 answer();
 const sessions=(await Promise.all(all)).map(found=>found?.sessionId);
 assert.ok(sessions[0]);
 assert.deepEqual(sessions,[sessions[0],sessions[0],sessions[0]]);
 assert.deepEqual(said,[],'no notice comes up for a question another one overtook');
 // The next question is answered anew.
 const later=catalog();
 await new Promise(setImmediate);
 answer();
 assert.notEqual((await later).sessionId,sessions[0]);
 assert.equal(asked,2);
});

test('a canonical late-build descriptor remains inside an aliased workspace root',t=>{
 const f=F.fixture(t),file=path.join(f.root,'pom.xml'),alias=path.join(f.parent,'WORKSP~1');
 const native=fs.realpathSync.native;
 t.mock.method(fs.realpathSync,'native',(value,...args)=>native(value===alias?f.root:value,...args));
 assert.throws(()=>M.workspacePath(file,[alias],{directory:false}),/inside an open local workspace/);
 assert.equal(M.physicalWorkspacePath(file,[alias],{directory:false}),native(file));
 assert.throws(()=>M.physicalWorkspacePath(file,[alias]),/inside an open local workspace/);
 assert.throws(()=>M.physicalWorkspacePath(f.javaHome,[alias]),/inside an open local workspace/);
});

test('late Maven build-only resync waits for the exact reactor before making Maven tasks available',async t=>{
 const f=F.fixture(t),s=F.fakeVscode(f);
 const api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});
 t.after(()=>api.dispose());
 const reactor=path.join(f.root,'ear-reactor'),application=path.join(reactor,'application'),common=path.join(reactor,'common');
 const unobserved=path.join(f.root,'unobserved'),external=path.join(f.parent,'external-reactor');
 const malformed=path.join(f.root,'invalid-reactor'),unrelated=path.join(f.root,'unrelated');
 const wrongMember=path.join(unrelated,'common');
 for(const [root,packaging] of [[reactor,'pom'],[application,'ear'],[common,'jar'],[unobserved,'pom'],
  [external,'pom'],[malformed,'pom'],[unrelated,'pom'],[wrongMember,'jar']]){
  fs.mkdirSync(root,{recursive:true});
  fs.writeFileSync(path.join(root,'pom.xml'),'<project><artifactId>fixture</artifactId><packaging>'+packaging+'</packaging></project>');
 }
 const gav='<groupId>scope</groupId><artifactId>fixture</artifactId><version>1</version>';
 const rootPom=members=>'<project>'+gav+'<packaging>pom</packaging><modules>'+
  members.map(name=>'<module>'+name+'</module>').join('')+'</modules></project>';
 const memberPom=(name,packaging,parent)=>'<project><parent>'+parent+'</parent><artifactId>'+name+
  '</artifactId><packaging>'+packaging+'</packaging></project>';
 fs.writeFileSync(path.join(reactor,'pom.xml'),rootPom(['application','common']));
 fs.writeFileSync(path.join(application,'pom.xml'),memberPom('application','ear',gav));
 fs.writeFileSync(path.join(common,'pom.xml'),memberPom('common','jar',gav));
 fs.writeFileSync(path.join(unrelated,'pom.xml'),rootPom(['common']));
 fs.writeFileSync(path.join(wrongMember,'pom.xml'),memberPom('common','jar',gav.replace('<version>1','<version>2')));
 fs.writeFileSync(path.join(malformed,'pom.xml'),'<!DOCTYPE project [<!ENTITY env SYSTEM "file:///private">]><project/>');
 const uri=file=>pathToFileURL(file).href;
 const requests=s.java.requestWorkspaceCommand;
 let imports=0,queries=0;
 s.java.requestWorkspaceCommand=async(name,args)=>{
  if(name==='java.project.changeImportedProjects')imports++;
  if(name==='java.project.getAll'&&args[0]?.includeNonJava===true){
   return [f.uri,uri(application),uri(external),uri(malformed),uri(wrongMember),
    ...(imports&&++queries>1?[uri(common)]:[])];
  }
  if(['java.project.getSettings','java.project.getClasspaths','vscode.java.resolveMainClass'].includes(name)){
   assert.equal(path.relative(f.root,M.local(args[0])),'');
  }
  return requests(name,args);
 };
 const updated=await api.resyncProject({projectUri:uri(reactor),allowProjectExecution:true});
 assert.equal(imports,1);
 assert.ok(queries>=2);
 const mutation=s.requests.find(row=>row.name==='java.project.changeImportedProjects');
 const physical=value=>fs.realpathSync.native(value);
 assert.deepEqual(mutation.args,[[uri(physical(path.join(reactor,'pom.xml')))],[],[]]);
 assert.deepEqual(updated.projects.filter(p=>p.buildOnly).map(p=>[p.root,p.packaging]).sort(),
  [[physical(reactor),'pom'],[physical(application),'ear']].sort());
 assert.deepEqual(updated.projects.find(p=>p.root===physical(reactor)).reactorMembers,[application,common].map(physical));
 for(const project of updated.projects.filter(p=>p.buildOnly)){
  assert.deepEqual(project.sourceRoots,[]);
  assert.deepEqual(project.libraries,[]);
  assert.deepEqual(await api.mainClasses({projectUri:project.uri}),[]);
 }
 const packageTask=(await api.discoverTasks({projectUri:uri(reactor)})).find(task=>task.name==='package');
 assert.equal((await api.runTask({projectUri:uri(reactor),taskId:packageTask.id,allowProjectExecution:true})).state,'succeeded');
 assert.equal(path.relative(s.specs.at(-1).cwd,physical(reactor)),'');
 fs.writeFileSync(path.join(common,'pom.xml'),memberPom('common','jar',gav+'<relativePath/>'));
 await assert.rejects(api.runTask({projectUri:uri(reactor),taskId:packageTask.id,allowProjectExecution:true}),/membership changed/);
 fs.writeFileSync(path.join(common,'pom.xml'),memberPom('common','jar',gav));
 fs.appendFileSync(path.join(reactor,'pom.xml'),'\n<!-- changed after task discovery -->');
 await assert.rejects(api.runTask({projectUri:uri(reactor),taskId:packageTask.id,allowProjectExecution:true}),/changed/);
});
test('logical source roots use package declarations and observed dependencies without following symlinks',async t=>{const f=F.fixture(t),s=F.fakeVscode(f),outside=path.join(f.parent,'outside');fs.mkdirSync(outside);fs.writeFileSync(path.join(outside,'Secret.java'),'package outside; class Secret {}');fs.symlinkSync(outside,path.join(f.source,'external'),process.platform==='win32'?'junction':'dir');const data=await M.collectProjects({request:s.java.requestWorkspaceCommand,folders:s.vscode.workspace.workspaceFolders});assert.equal(data.projects.length,1);assert.equal(data.projects[0].sourceRoots[0].packages[0].name,'demo');assert.equal(data.sourceFiles,1);assert.equal(data.projects[0].libraries.length,2);assert.equal(M.packageName('/* package fake; */ class X {String text="package other;";}'),'');assert.equal(M.packageName('package a.b; public class X{}'),'a.b');assert.equal(M.packageName('package a. ; class X{}'),null);});
test('project metadata excludes outside roots and refuses oversized source and malformed classpaths',async t=>{const f=F.fixture(t),s=F.fakeVscode(f),base=s.java.requestWorkspaceCommand;await assert.rejects(M.collectProjects({folders:s.vscode.workspace.workspaceFolders,request:async(name,args)=>name==='java.project.getClasspaths'?{classpaths:'bad',modulepaths:[]}:base(name,args)}),/classpath/);fs.writeFileSync(path.join(f.source,'Large.java'),'x'.repeat(M.LIMITS.fileBytes+1));await assert.rejects(M.collectProjects({folders:s.vscode.workspace.workspaceFolders,request:base}),/1 MiB/);});
test('logical browsing bounds deep directories even when they contain no Java files',async t=>{const f=F.fixture(t),s=F.fakeVscode(f);fs.mkdirSync(path.join(f.source,...Array(65).fill('d')),{recursive:true});await assert.rejects(M.collectProjects({folders:s.vscode.workspace.workspaceFolders,request:s.java.requestWorkspaceCommand}),/64 directory levels/);});
test('Maven goals parse only local declared plugin executions and never expand XML entities',t=>{const f=F.fixture(t),p={root:f.root};fs.writeFileSync(path.join(f.root,'pom.xml'),'<project><properties><plugin.version>1.2.3</plugin.version></properties><build><plugins><plugin><groupId>example</groupId><artifactId>tool</artifactId><version>${plugin.version}</version><executions><execution><goals><goal>check</goal></goals></execution></executions></plugin></plugins></build></project>');const tasks=T.mavenTasks(p);assert.ok(tasks.some(t=>t.name==='compile'));assert.ok(tasks.some(t=>t.name==='example:tool:1.2.3:check'));fs.writeFileSync(path.join(f.root,'pom.xml'),'<!DOCTYPE project [<!ENTITY x SYSTEM "file:///private">]><project/>');assert.throws(()=>T.mavenTasks(p),/entity|DTD/);});
test('build specs use direct independent Java launchers and observed finite task names',t=>{const f=F.fixture(t),project={root:f.root,uri:f.uri,name:'fixture',jdk:f.javaHome,tool:'maven'},spec=T.buildSpec(project,{mavenHome:f.mavenHome},['compile']);assert.equal(path.basename(spec.command),process.platform==='win32'?'java.exe':'java');assert.ok(spec.args.includes('org.codehaus.plexus.classworlds.launcher.Launcher'));assert.equal(Object.hasOwn(spec,'shell'),false);assert.throws(()=>T.buildSpec(project,{mavenHome:f.mavenHome},['compile;echo evil']),/unsupported name/);fs.writeFileSync(path.join(f.javaHome,'release'),'JAVA_VERSION="25.0.5"\nIMPLEMENTOR="JetBrains"');assert.throws(()=>T.buildSpec(project,{mavenHome:f.mavenHome},['compile']),/independent/);});
test('Maven Runner JRE selects the JVM and JAVA_HOME for goals without changing Gradle',t=>{
 const f=F.fixture(t),runnerJdk=path.join(f.parent,'runner-jdk');fs.cpSync(f.javaHome,runnerJdk,{recursive:true});
 const project={root:f.root,uri:f.uri,name:'fixture',jdk:f.javaHome,tool:'maven'};
 const tools={javaHome:f.javaHome,mavenHome:f.mavenHome,mavenRunnerJavaHome:runnerJdk};
 const spec=T.buildSpec(project,tools,['compile']);
 assert.equal(spec.command,path.join(runnerJdk,'bin',process.platform==='win32'?'java.exe':'java'));
 assert.equal(spec.env.JAVA_HOME,runnerJdk);
 assert.equal(T.buildSpec(project,{javaHome:f.javaHome,mavenHome:f.mavenHome,mavenRunnerJavaHome:''},['compile']).env.JAVA_HOME,f.javaHome);
 assert.equal(T.buildSpec({...project,tool:'gradle'}, {...tools,gradleHome:f.gradleHome},[':classes']).env.JAVA_HOME,f.javaHome);
 assert.throws(()=>T.buildSpec(project,{...tools,mavenRunnerJavaHome:path.join(f.parent,'missing')},['compile']),/ENOENT/);
 assert.throws(()=>T.buildSpec(project,{...tools,mavenRunnerJavaHome:42},['compile']),/absolute JDK path/);
 fs.writeFileSync(path.join(runnerJdk,'release'),'JAVA_VERSION="25.0.5"\nIMPLEMENTOR="JetBrains"');
 assert.throws(()=>T.buildSpec(project,tools,['compile']),/independent/);
});
test('Java Projects Maven task uses the configured Runner JRE',async t=>{
 const f=F.fixture(t),runnerJdk=path.join(f.parent,'runner-jdk');fs.cpSync(f.javaHome,runnerJdk,{recursive:true});
 const s=F.fakeVscode(f),original=s.vscode.workspace.getConfiguration;
 s.vscode.workspace.getConfiguration=()=>({get:(key,fallback)=>key==='mavenRunnerJavaHome'?runnerJdk:original().get(key,fallback)});
 const api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});t.after(()=>api.dispose());
 await api.refresh();const task=(await api.discoverTasks({projectUri:f.uri})).find(item=>item.name==='compile');
 assert.ok(task);await api.runTask({projectUri:f.uri,taskId:task.id,allowProjectExecution:true});
 assert.equal(s.specs.at(-1).env.JAVA_HOME,runnerJdk);
});
test('explicit Maven task uses the project wrapper and project JDK',t=>{
 const f=F.fixture(t),root=path.join(f.parent,'workspace & wrapper');
 fs.mkdirSync(path.join(root,'.mvn','wrapper'),{recursive:true});
 fs.writeFileSync(path.join(root,'pom.xml'),'<project><modelVersion>4.0.0</modelVersion></project>');
 fs.writeFileSync(path.join(root,'.mvn','wrapper','maven-wrapper.properties'),
  'distributionUrl=https://example.invalid/apache-maven-bin.zip\n');
 const script=path.join(root,process.platform==='win32'?'mvnw.cmd':'mvnw');
 if(process.platform==='win32')fs.writeFileSync(script,'@echo off\r\nif not defined JAVA_HOME exit /b 8\r\n> "%~dp0wrapper-ran.txt" echo %*\r\nexit /b 0\r\n');
 else {fs.writeFileSync(script,'#!/bin/sh\nprintf "%s\\n" "$JAVA_HOME" "$*" > "$(dirname "$0")/wrapper-ran.txt"\n');fs.chmodSync(script,0o755);}
 const project={root,uri:pathToFileURL(root).href,name:'wrapper fixture',jdk:f.javaHome,tool:'maven'};
 const spec=T.buildSpec(project,{mavenDistribution:'wrapper'},['compile']);
 const result=spawnSync(spec.command,spec.args,{cwd:spec.cwd,env:spec.env,windowsHide:true,encoding:'utf8',timeout:30000});
 assert.equal(result.status,0,result.stderr||result.error?.message);
 const lines=fs.readFileSync(path.join(root,'wrapper-ran.txt'),'utf8');
 assert.match(lines,/--batch-mode --no-transfer-progress compile/);
 assert.equal(spec.env.JAVA_HOME,f.javaHome);
 fs.unlinkSync(path.join(root,'.mvn','wrapper','maven-wrapper.properties'));
 assert.throws(()=>T.buildSpec(project,{mavenDistribution:'wrapper'},['compile']),/wrapper properties/);
});
test('native Java Projects view exposes logical nodes and its source command resolves private current items',async t=>{const f=F.fixture(t),s=F.fakeVscode(f),api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});t.after(()=>api.dispose());const snap=await api.refresh();assert.deepEqual(s.views,['rocketbrain.javaProjects']);const project=api.getTreeChildren()[0],sources=api.getTreeChildren(project.id)[0],root=api.getTreeChildren(sources.id)[0],pkg=api.getTreeChildren(root.id)[0],file=api.getTreeChildren(pkg.id)[0];assert.equal(s.provider.getTreeItem(pkg).label,'demo');assert.equal(s.provider.getTreeItem(file).contextValue,'rocketbrainJavaFile');const opened=await s.commands.get('rocketbrain.java.workbench.openSource')(file.id);assert.match(opened.getText(),/class Main/);assert.equal(await s.commands.get('rocketbrain.java.workbench.openSource')({path:'/private'}),null);assert.ok(snap.projects[0].libraries.length);});
test('task discovery and runs require explicit execution and reject a changed build after observation',async t=>{const f=F.fixture(t,{tool:'gradle'}),s=F.fakeVscode(f),api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});t.after(()=>api.dispose());await api.refresh();await assert.rejects(api.discoverTasks({projectUri:f.uri}),/executes/);const tasks=await api.discoverTasks({projectUri:f.uri,allowProjectExecution:true});assert.ok(tasks.some(t=>t.name===':classes'));assert.equal(s.specs.length,1);assert.equal((await api.runTask({projectUri:f.uri,taskId:tasks[0].id,allowProjectExecution:true})).state,'succeeded');fs.appendFileSync(path.join(f.root,'build.gradle'),'\n// changed');await assert.rejects(api.runTask({projectUri:f.uri,taskId:tasks[0].id,allowProjectExecution:true}),/changed/);});
test('managed Desktop runs retain their own console, hide environment secrets and stop only the marked session',async t=>{const f=F.fixture(t),s=F.fakeVscode(f),api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner,desktopRunTools:true});t.after(()=>api.dispose());await api.refresh();const config=await api.saveRunConfiguration({projectUri:f.uri,name:'Daily app',mainClass:'demo.Main',args:['one argument'],env:{DATABASE_PASSWORD:'fixture-private-value'}});assert.equal(JSON.stringify(s.state.get(CONFIG_KEY)).includes('fixture-private-value'),false);assert.equal(JSON.stringify(api.getSnapshot()).includes('fixture-private-value'),false);assert.ok([...s.secrets.values()].some(v=>v.includes('fixture-private-value')));const run=await api.start({configurationId:config.id,debug:false});assert.equal(s.starts[0].options.noDebug,true);assert.equal(s.starts[0].configuration.internalConsoleOptions,'neverOpen');assert.equal(s.starts[0].configuration.env.DATABASE_PASSWORD,'fixture-private-value');assert.equal(run.state,'running');await api.stop({runId:run.runId});assert.deepEqual(s.stops,['debug-1']);assert.equal(api.getSnapshot().runs.length,0);});
test('prelaunch failure prevents JVM launch and restricted/stale context cannot save or resync a configuration',async t=>{const f=F.fixture(t),s=F.fakeVscode(f,{runnerResult:1}),api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});t.after(()=>api.dispose());await api.refresh();const tasks=await api.discoverTasks({projectUri:f.uri}),config=await api.saveRunConfiguration({projectUri:f.uri,name:'Build first',mainClass:'demo.Main',prelaunchTaskId:tasks.find(t=>t.name==='compile').id});await assert.rejects(api.start({configurationId:config.id}),/prelaunch build failed/);assert.equal(s.starts.length,0);await assert.rejects(api.resyncProject({projectUri:f.uri}),/explicit project/);await api.resyncProject({projectUri:f.uri,allowProjectExecution:true});assert.ok(s.requests.some(r=>r.name==='java.project.changeImportedProjects'));s.vscode.workspace.isTrusted=false;await assert.rejects(api.saveRunConfiguration({projectUri:f.uri,name:'no',mainClass:'demo.Main'}),/Trust/);});
test('a configuration with the options of its dialog can be saved again by a later step', async t => {
 const f = F.fixture(t), s = F.fakeVscode(f), api = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner }); t.after(() => api.dispose()); await api.refresh();
 const first = await api.saveRunConfiguration({ projectUri: f.uri, name: 'Main app', mainClass: 'demo.Main' }), key = [...s.state.keys()].find(name => Array.isArray(s.state.get(name)) && s.state.get(name).some(item => item.id === first.id));
 await s.context.workspaceState.update(key, s.state.get(key).map(item => ({ ...item, options: { values: { args: 'old', shorten: 'none' } } })));
 await api.saveRunConfiguration({ configurationId: first.id, projectUri: f.uri, name: 'Main app', mainClass: 'demo.Main', args: ['two words', 'C:\\new', ''], vmArgs: ['-Xmx1g'] });
 const { values } = s.state.get(key)[0].options; assert.deepEqual([values.shorten, values.vmArgs, M.splitArguments(values.args)], ['none', '-Xmx1g', ['two words', 'C:\\new', '']]);
});

test('argument and environment bounds preserve quoted values and cannot replace managed launch structure',()=>{assert.deepEqual(M.splitArguments('one "two words" ""'),['one','two words','']);assert.throws(()=>M.splitArguments('"unfinished'),/Close/);assert.throws(()=>M.environment({'bad-name':'x'}),/Invalid/);assert.throws(()=>M.argumentsList(Array(65).fill('a')),/64/);});
test('resync imports a late configuration in argument1 and updates an observed project in argument2',async t=>{const f=F.fixture(t),s=F.fakeVscode(f),api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});t.after(()=>api.dispose());const nested=path.join(f.root,'late'),pom=path.join(nested,'pom.xml');fs.mkdirSync(nested);fs.writeFileSync(pom,'<project/>');const original=s.java.requestWorkspaceCommand;let lateImported=false;s.java.requestWorkspaceCommand=async(name,args)=>{const value=await original(name,args);if(name==='java.project.changeImportedProjects'&&args[0].length)lateImported=true;return name==='java.project.getAll'&&lateImported?[...value,require('node:url').pathToFileURL(nested).href]:value;};await api.resyncProject({projectUri:nested,allowProjectExecution:true});const imported=s.requests.filter(r=>r.name==='java.project.changeImportedProjects').at(-1);assert.deepEqual(imported.args,[[pathToFileURL(fs.realpathSync.native(pom)).href],[],[]]);await api.resyncProject({projectUri:process.platform==='win32'?f.uri.replace(/^file:\/\/\/([A-Z]):/u,(_,drive)=>'file:///'+drive.toLowerCase()+':'):f.uri,allowProjectExecution:true});const updated=s.requests.filter(r=>r.name==='java.project.changeImportedProjects').at(-1);assert.deepEqual(updated.args[0],[]);assert.equal(updated.args[1].length,1);assert.equal(updated.args[2].length,0);});
test('native task execution uses only its ProcessExecution handle and cancellation awaits that task end',async()=>{const end=[],ended=[],calls=[],terminated=[];const event=list=>fn=>{list.push(fn);return{dispose(){list.splice(list.indexOf(fn),1);}};};let owned;const vscode={workspace:{isTrusted:true,getWorkspaceFolder:()=>({})},Uri:{parse:x=>x},TaskScope:{Workspace:1},TaskRevealKind:{Always:1},TaskPanelKind:{Shared:1,Dedicated:2},Task:class{constructor(definition,_folder,name,_source,execution){Object.assign(this,{definition,name,execution});}},ProcessExecution:class{constructor(command,args,options){Object.assign(this,{command,args,options});}},tasks:{onDidEndTaskProcess:event(end),onDidEndTask:event(ended),async executeTask(task){calls.push(task);owned={task,terminate(){terminated.push(task.definition.id);for(const fn of [...end])fn({execution:owned,exitCode:-1});}};return owned;}}};const runner=T.nativeTaskRunner(vscode),abort=new AbortController(),pending=runner.execute({projectUri:'file:///project',command:'/independent/java',args:['-cp','tool.jar','Main','compile'],cwd:'/project',env:{SECRET:'private'},label:'compile',tool:'maven'},{cancellation:abort.signal});await Promise.resolve();for(const fn of end)fn({execution:{task:{definition:{id:'unrelated'}}},exitCode:0});abort.abort();const result=await pending;assert.equal(result.cancelled,true);assert.equal(terminated.length,1);assert.equal(calls[0].execution.command,'/independent/java');assert.equal(Object.hasOwn(calls[0].definition,'env'),false);assert.equal(calls[0].presentationOptions.panel,1,'a finished terminal is used again: the id is another one each time');const stopped=new AbortController();stopped.abort();await runner.execute({},{cancellation:stopped.signal});assert.equal(calls.length,1);await runner.dispose();});
test('workspace changes or Stop during metadata preparation cannot start a later JVM',async t=>{const f=F.fixture(t),s=F.fakeVscode(f),api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});t.after(()=>api.dispose());await api.refresh();const config=await api.saveRunConfiguration({projectUri:f.uri,name:'Pending',mainClass:'demo.Main'}),original=s.java.requestWorkspaceCommand;let entered,release;const ready=new Promise(r=>{entered=r;}),gate=new Promise(r=>{release=r;});s.java.requestWorkspaceCommand=async(name,args)=>{if(name==='vscode.java.resolveMainClass'){entered();await gate;}return original(name,args);};const pending=api.start({configurationId:config.id});await ready;await api.stop();release();await assert.rejects(pending,/context changed/);assert.equal(s.starts.length,0);});
test('explicit configuration has one180s deadline and never reuses or extends an ordinary30s metadata refresh',async t=>{t.mock.timers.enable({apis:['setTimeout','Date'],now:0});const f=F.fixture(t),s=F.fakeVscode(f),api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});t.after(()=>api.dispose());const base=s.java.requestWorkspaceCommand;let blocked=0,seen,ready;const entered=new Promise(r=>{ready=r;});s.java.requestWorkspaceCommand=async(name,args,token)=>{if(name==='java.project.getAll'&&blocked++===0){seen=token;ready();return new Promise(()=>{});}return base(name,args);};const ordinary=api.refresh(),ordinaryFailure=assert.rejects(ordinary,/metadata timed out/);await entered;await api.resyncProject({projectUri:f.uri,allowProjectExecution:true});t.mock.timers.tick(30001);await ordinaryFailure;assert.equal(seen.isCancellationRequested,true);let release,changed;const importing=new Promise(r=>{changed=r;}),gate=new Promise(r=>{release=r;});s.java.requestWorkspaceCommand=async(name,args,token)=>{if(name==='java.project.changeImportedProjects'){changed();await gate;}return base(name,args);};const explicit=api.resyncProject({projectUri:f.uri,allowProjectExecution:true});await importing;t.mock.timers.tick(31000);release();await explicit;assert.equal(s.requests.filter(r=>r.name==='java.project.changeImportedProjects').length,2);let neverReady;const pendingStarted=new Promise(r=>{neverReady=r;});s.java.requestWorkspaceCommand=async(name,args)=>{if(name==='java.project.getAll'){neverReady();return new Promise(()=>{});}return base(name,args);};const expired=api.resyncProject({projectUri:f.uri,allowProjectExecution:true}),expected=assert.rejects(expired,/180-second limit.*may still be running/);await pendingStarted;t.mock.timers.tick(180001);await expected;assert.equal(s.requests.filter(r=>r.name==='java.project.changeImportedProjects').length,2);});
test('cancelling an explicit configuration wait cancels its request and never replays import',async t=>{const f=F.fixture(t),s=F.fakeVscode(f),api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});t.after(()=>api.dispose());const base=s.java.requestWorkspaceCommand,abort=new AbortController();let ready,token,imports=0;const entered=new Promise(r=>{ready=r;});s.java.requestWorkspaceCommand=async(name,args,c)=>{if(name==='java.project.changeImportedProjects'){imports++;token=c;ready();return new Promise(()=>{});}return base(name,args);};const pending=api.resyncProject({projectUri:f.uri,allowProjectExecution:true,cancellation:abort.signal}),rejected=assert.rejects(pending,/wait cancelled.*may still be running/);await entered;abort.abort();await rejected;assert.equal(token.isCancellationRequested,true);assert.equal(imports,1);});
test('late import dispatches once and polls only read metadata until the asynchronous target is observed',async t=>{const f=F.fixture(t),s=F.fakeVscode(f),api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});t.after(()=>api.dispose());const nested=path.join(f.root,'late-async');fs.mkdirSync(nested);fs.writeFileSync(path.join(nested,'pom.xml'),'<project/>');const base=s.java.requestWorkspaceCommand;let imports=0,reads=0;s.java.requestWorkspaceCommand=async(name,args)=>{const value=await base(name,args);if(name==='java.project.changeImportedProjects')imports++;if(name==='java.project.getAll'&&imports){reads++;return reads<3?value:[...value,require('node:url').pathToFileURL(nested).href];}return value;};const result=await api.resyncProject({projectUri:nested,allowProjectExecution:true});assert.equal(imports,1);assert.ok(reads>=3);assert.ok(result.projects.some(p=>path.relative(p.root,nested)===''));});
test('configured JDK physical drive alias is accepted while a different unlisted JDK remains refused',async t=>{const f=F.fixture(t),s=F.fakeVscode(f),api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});t.after(()=>api.dispose());await api.refresh();const alias=process.platform==='win32'?f.javaHome[0]===f.javaHome[0].toUpperCase()?f.javaHome[0].toLowerCase()+f.javaHome.slice(1):f.javaHome[0].toUpperCase()+f.javaHome.slice(1):f.javaHome,saved=await api.saveRunConfiguration({projectUri:f.uri,name:'Physical JDK',mainClass:'demo.Main',javaHome:alias});assert.equal(path.relative(saved.javaHome,f.javaHome),'');const other=path.join(f.parent,'unlisted-independent-jdk');fs.cpSync(f.javaHome,other,{recursive:true});await assert.rejects(api.saveRunConfiguration({projectUri:f.uri,name:'Unlisted JDK',mainClass:'demo.Main',javaHome:other}),/Choose an observed or configured independent JDK/);});
test('only the observed JDT settings-read readiness race retries within explicit resync, never import or other errors',async t=>{const f=F.fixture(t),s=F.fakeVscode(f),api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner});t.after(()=>api.dispose());const base=s.java.requestWorkspaceCommand;let settingReads=0,mode='transient',mutations=0;s.java.requestWorkspaceCommand=async(name,args)=>{if(name==='java.project.changeImportedProjects')mutations++;if(name==='java.project.getSettings'){settingReads++;if(mode==='transient'&&settingReads===1)throw Object.assign(Error('Path must include project and resource name: /owned-project'),{code:-32001});if(mode==='other')throw Object.assign(Error('Actual configuration error'),{code:-32001});if(mode==='ordinary')throw Object.assign(Error('Path must include project and resource name: /owned-project'),{code:-32001});}return base(name,args);};await api.resyncProject({projectUri:f.uri,allowProjectExecution:true});assert.equal(settingReads,2);assert.equal(mutations,1);mode='other';await assert.rejects(api.resyncProject({projectUri:f.uri,allowProjectExecution:true}),/Actual configuration error/);assert.equal(mutations,2);mode='ordinary';await assert.rejects(api.refresh(),/Path must include project/);assert.equal(mutations,2);});
test('a whole configuration is kept as it is and starts with what its runner prepared',async t=>{
 const f=F.fixture(t),s=F.fakeVscode(f),api=registerJavaWorkbench(s.context,s.vscode,s.java,s.output,{runner:s.runner,desktopRunTools:true});t.after(()=>api.dispose());await api.refresh();
 const asked=[],hook=api.setConfigurationRunner((id,debug)=>{asked.push([id,debug]);return'runner';});
 const kept=await api.storeRunConfiguration({id:'daily',name:'Daily',projectUri:f.uri,mainClass:'demo.Main',args:['a'],env:{TOKEN:'fixture-private-value','odd name':'x'},
  springBoot:{profiles:[],profileSource:'jvm',properties:[{key:'a.b',value:'fixture-property',source:'jvm'}]},options:{folder:'Tools',values:{redirect:true}}});
 assert.deepEqual([kept.options.folder,kept.environmentKeys],['Tools',['TOKEN','odd name']]);
 assert.equal(/fixture-private-value|fixture-property/.test(JSON.stringify(s.state.get(CONFIG_KEY))),false);
 const whole=await api.readRunConfiguration('daily');
 assert.deepEqual([whole.env,whole.springBoot.properties[0].value,whole.options.values],[{TOKEN:'fixture-private-value','odd name':'x'},'fixture-property',{redirect:true}]);
 // Without a class it is kept as well; only a run asks for it.
 await api.storeRunConfiguration({id:'draft',name:'Draft',options:{values:{}}});
 assert.equal(api.listRunConfigurations().length,2);
 assert.equal(await api.start({configurationId:'daily',debug:true}),'runner');
 assert.deepEqual([asked,s.starts.length],[[['daily',true]],0]);
 const cwd=path.join(f.root,'src'),run=await api.start({configurationId:'daily',prepared:true,launch:{args:['b'],vmArgs:['-Xmx1g'],env:{A:'1'},cwd,spring:null,settings:{rocketbrainBuild:'none'}}});
 const launch=s.starts[0].configuration;
 assert.deepEqual([launch.args,launch.vmArgs,launch.env,launch.cwd,launch.rocketbrainBuild],[['b'],['-Xmx1g'],{A:'1'},cwd,'none']);
 await api.stop({runId:run.runId});
 const record={id:'temporary:1',name:'Try',projectUri:f.uri,mainClass:'demo.Main',projectName:'',javaHome:f.javaHome};
 const made=await api.start({record,prepared:true,launch:{args:[],vmArgs:[],env:{},spring:null}});
 assert.deepEqual([made.configurationId,s.starts[1].configuration.name],['temporary:1','Try']);await api.stop({runId:made.runId});
 await api.storeRunConfiguration({id:'shared',name:'Shared',projectUri:'',mainClass:'demo.Main',options:{shared:'.run/Shared.run.xml'}});
 await assert.rejects(api.start({configurationId:'shared',prepared:true,launch:{args:[],vmArgs:[],env:{},spring:null}}),/observed Java project/u);
 const late=await api.start({configurationId:'shared',prepared:true,launch:{projectUri:f.uri,args:[],vmArgs:[],env:{},spring:null}});
 assert.deepEqual([late.configurationId,s.starts[2].configuration.name],['shared','Shared']);await api.stop({runId:late.runId});
 await api.storeRunConfiguration({id:'daily',name:'Daily two',projectUri:f.uri,mainClass:'demo.Main'});
 assert.deepEqual([...s.secrets.values()].filter(value=>/fixture/.test(value)),[]);
 hook.dispose();
});
