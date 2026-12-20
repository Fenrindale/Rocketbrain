'use strict';

const path = require('node:path');
const {fileURLToPath} = require('node:url');
const {localUri} = require('./dependency-workspace');
const {lexJava} = require('../spring/java');
const {sourceTestMarks,classPlace} = require('./test-marks');
const {requestLocations,samePoint} = require('./navigation-symbols');
const {OWNER,WINDOW} = require('./run-process');

const RUN_CONTEXT = 'rocketbrain.java.runContextConfiguration';
const DEBUG_CONTEXT = 'rocketbrain.java.debugContextConfiguration';
const RUN_TEST_CONTEXT = 'rocketbrain.java.runTestAtContext';
const COVERAGE_CONTEXT = 'rocketbrain.java.coverContextConfiguration';
// More Run/Debug > Modify Run Configuration… of the editor: the configuration Run Current File would use, in Edit Run Configuration.
const MODIFY_CONTEXT = 'rocketbrain.java.modifyContextConfiguration';
// The run rows of a Java file with a main method in the Project view menu (docs/desktop-04040-project-main-rows.md).
const RUN_ROW = 'rocketbrain.java.runRowMain';
const DEBUG_ROW = 'rocketbrain.java.debugRowMain';
const COVERAGE_ROW = 'rocketbrain.java.coverRowMain';
const MODIFY_ROW = 'rocketbrain.java.modifyRowMain';
const PROJECT_FOCUS = 'rocketbrain.desktop.projectFocus';
const DIALOG = 'rocketbrain.desktop.runConfigurationsDialog';
const GUTTER_LAUNCH = 'rocketbrain.java.gutterLaunch';
const GUTTER_TARGETS = 'rocketbrain.desktop.javaGutterTargets';
const JAVA_TYPE = /^(?:[$_\p{ID_Start}][$\p{ID_Continue}]*\.)*[$_\p{ID_Start}][$\p{ID_Continue}]*$/u;
const TEST_ANNOTATION = new Set(['Test','ParameterizedTest','RepeatedTest','TestFactory','TestTemplate','Nested','Suite']);
const MAX_SOURCE = 1024 * 1024;
const compare = (a,b) => a.line - b.line || a.character - b.character;
const contains = (range,point) => range?.start && range?.end && compare(range.start,point) <= 0 && compare(range.end,point) >= 0;
const localPath = (root,file) => {
  const relative = path.relative(root,file);
  return !!relative && !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..'+path.sep);
};
const methodName = symbol => symbol?.name?.split('(')[0]?.trim();
const contextTarget = value => value?.scheme && typeof value.toString === 'function' ? undefined : value;

function mainCodeLensOffsets(source) {
  if (typeof source !== 'string' || source.length > MAX_SOURCE) return [];
  const {tokens,issues} = lexJava(source);
  if (issues.length) return [];
  const positions=[];
  for(let i=0;i<tokens.length-3;i++) if(tokens[i].text==='static' && tokens[i+1].text==='void' &&
    tokens[i+2].text==='main' && tokens[i+3].text==='(') positions.push(tokens[i+2].start);
  return positions;
}

function sourceScopes(symbols,kinds,point) {
  const types = new Set([kinds.Class,kinds.Enum,kinds.Interface,kinds.Struct]);
  let scopes = [], method;
  let children = Array.isArray(symbols) ? symbols : [];
  for (let depth=0;depth<40;depth++) {
    const matching = children.filter(symbol=>contains(symbol.range,point));
    if (matching.length !== 1) break;
    const [current] = matching;
    if (types.has(current.kind) && typeof current.name === 'string') {
      scopes.push(current);
      method = undefined;
    }
    if (scopes.length > 0 && current.kind === kinds.Method) method = current;
    children = current.children || [];
  }
  return {type:scopes.at(-1),classes:scopes.map(symbol=>symbol.name),method};
}

function mainAtCursor(mains,symbols,kinds,position) {
  if (!Array.isArray(mains) || mains.length > 100) throw Error('The Java engine returned an invalid main method list.');
  const observed = new Map();
  for (const item of mains) {
    const parts = typeof item?.mainClass === 'string' && item.mainClass.split('/');
    if (parts && parts.length <= 2 && parts.every(value=>JAVA_TYPE.test(value)) &&
        (item.projectName == null || typeof item.projectName === 'string')) {
      observed.set((item.projectName || '') + '\0' + item.mainClass,item);
    }
  }
  const candidates = [...observed.values()];
  const exact = candidates.filter(item=>contains(item.range,position));
  if (exact.length) return exact;
  const origin = sourceScopes(symbols,kinds,position);
  if (!origin.type) return candidates;
  return candidates.filter(item=>item.range?.start && sourceScopes(symbols,kinds,item.range.start).type === origin.type);
}

function sourceTests(tests,uri) {
  return tests.filter(test=>{
    if (typeof test.uri !== 'string') return false;
    try { return path.relative(uri.fsPath,fileURLToPath(test.uri)) === ''; }
    catch { return false; }
  });
}

function likelyTestSource(document,known) {
  return known.length > 0 || /[\\/]src[\\/](?:test|integrationTest|integration-test|it)[\\/]/iu.test(document.uri.fsPath) ||
    annotatedTests(document.getText());
}

function annotatedTests(source) {
  if (source.length > MAX_SOURCE) return false;
  const {tokens,issues} = lexJava(source);
  if (issues.length) return false;
  const testImport = tokens.some((token,index)=>token.text === 'import' && tokens[index+1]?.text === 'org' &&
    ['junit','testng'].includes(tokens[index+3]?.text));
  return tokens.some((token,index)=>token.text === '@' && (testImport && TEST_ANNOTATION.has(tokens[index+1]?.text) ||
    tokens[index+1]?.text === 'org' && ['junit','testng'].includes(tokens[index+3]?.text)));
}

// The class that carries the file's name, as the text has it.
function fileClass(source,file) {
  const {tokens} = lexJava(source), start = tokens.findIndex(token=>token.text === 'package'), parts = [];
  if (start >= 0) for (let i=start+1;i<tokens.length && tokens[i].text !== ';' && parts.length < 100;i++) parts.push(tokens[i].text);
  const name = path.basename(file,'.java');
  return {name,mainClass:parts.length ? parts.join('')+'.'+name : name};
}

function testsAtCursor(tests,symbols,kinds,position) {
  const {type,classes,method} = sourceScopes(symbols,kinds,position);
  if (!type) return [];
  const binary = classes.join('$');
  const inClass = tests.filter(item=>typeof item.className === 'string' &&
    (item.className === binary || item.className.endsWith('.'+binary)) && typeof item.nativeId === 'string');
  const methods = method ? inClass.filter(item=>item.methodName === methodName(method)) : [];
  if (methods.length) {
    const byRange = methods.filter(item=>Number.isInteger(item.line) &&
      item.line >= method.range.start.line && item.line <= method.range.end.line);
    const exact = byRange.length ? byRange : methods.filter(item=>!Number.isInteger(item.line));
    if (exact.length) return exact.filter(item=>!exact.some(parent=>parent.projectId === item.projectId && item.parentId === parent.id));
  }
  return inClass.filter(item=>!item.methodName && item.kind === 'container');
}

function registerJavaContextLaunch(vscode,{java,testing,getMode = ()=>'intellij',temporaryConfigurations = null,
  selection = null,runs = null,coverage = () => null}) {
  let disposed = false, selecting = false;
  const languageKinds = vscode.SymbolKind;
  // Programs started from a source, without a saved configuration. Different programs run beside each other.
  const programs = new Set(), programOf = configuration => [configuration.mainClass,configuration.projectName || '',configuration.name].join('\n');
  const watching = [vscode.debug.onDidStartDebugSession?.(session=>{
    if (session.type === 'rocketbrain-java' && session.configuration?.rocketbrainSourceRun) programs.add(session);
  }),vscode.debug.onDidTerminateDebugSession?.(session=>programs.delete(session))];
  // Started again, a program ends its earlier run. One in the other tool window is ended only after a yes.
  async function finishEarlier(configuration,debug) {
    const earlier = [...programs].filter(session=>programOf(session.configuration) === programOf(configuration));
    if (earlier.some(session=>!session.configuration.noDebug !== debug) &&
      await Promise.resolve(vscode.commands.executeCommand('rocketbrain.desktop.debug.parallel',configuration.name)).catch(()=>true) === false) return false;
    await Promise.all(earlier.map(session=>vscode.debug.stopDebugging(session)));
    for (let turns = 0;earlier.some(session=>programs.has(session)) && turns < 200;turns++) await new Promise(resolve=>setTimeout(resolve,50));
    if (earlier.some(session=>programs.has(session))) throw Error('The earlier run of this program has not ended.');
    return true;
  }

  // Starts a main class without a saved configuration. `mode` is true for the debugger and 'coverage' to see which lines run.
  async function startSource(folder,{id,name,mainClass,projectName},mode) {
    const debug=mode === true,configuration={type:'rocketbrain-java',request:'launch',
      name,mainClass,...(projectName && {projectName}),rocketbrainSourceRun:true,...(id && {[OWNER]:id}),
      // Its configuration may be new: the workbench is told the type, by which it finds the window of the program.
      [WINDOW]:{type:'application'},
      noDebug:!debug,...(!debug && {internalConsoleOptions:'neverOpen'})};
    if (!await finishEarlier(configuration,debug)) return;
    if (mode === 'coverage') {
      const measured=coverage().begin({name,include:coverage().usual(mainClass)});
      Object.assign(configuration,measured.settings,{vmArgs:[measured.argument]});
      configuration[WINDOW].coverage=true;
    }
    return vscode.debug.startDebugging(folder,configuration,{noDebug:!debug});
  }

  // What runs a main class of a file: the first saved configuration of that class, else the one made by running it from
  // its source (temporary). mode 'modify' opens that configuration instead.
  function mainLauncher(folder,uri,main,mode) {
    const debug=mode === true,covered=mode === 'coverage',editing=mode === 'modify';
    const name=main.mainClass.split(/[.$/]/u).at(-1);
    // Of several configurations for this class the first one runs.
    const [saved] = java.workbench.listRunConfigurations().filter(configuration=>{
      if (configuration.mainClass !== main.mainClass || configuration.projectName !== main.projectName) return false;
      try { return localPath(fileURLToPath(configuration.projectUri),uri.fsPath); }
      catch { return false; }
    }).sort((a,b)=>String(a.name).localeCompare(String(b.name)));
    if (saved && editing) return ()=>vscode.commands.executeCommand(DIALOG,{selectedId:saved.id,modify:true});
    if (saved) return async()=>{
      await selection?.used(saved.id);
      return runs ? runs.runner.run(saved.id,{debug,coverage:covered}) : java.workbench.start({configurationId:saved.id,debug});
    };
    return async()=>{
      if (editing && !temporaryConfigurations) return;
      if (!temporaryConfigurations) return startSource(folder,{name,mainClass:main.mainClass,projectName:main.projectName},mode);
      const projects=java.workbench.getSnapshot?.().projects || [];
      const project=projects.filter(item=>{
        try { const root=fileURLToPath(item.uri); return root===uri.fsPath || localPath(root,uri.fsPath); }
        catch { return false; }
      }).sort((a,b)=>b.uri.length-a.uri.length)[0];
      const made=temporaryConfigurations.record({projectUri:project?.uri || folder.uri.toString(),
        name,mainClass:main.mainClass,projectName:main.projectName || ''});
      // Modify with Cancel left the chosen configuration of IntelliJ IDEA as it was (docs/desktop-03500-run-current-sql-file.md).
      if (editing) return vscode.commands.executeCommand(DIALOG,{selectedId:made.id,modify:true});
      await selection?.used(made.id);
      // One that was changed in the dialog runs with its fields.
      if (made.values && runs) return runs.runner.run(made.id,{debug,coverage:covered});
      runs?.runner.started?.(made.id,mode);
      return startSource(folder,made,mode);
    };
  }

  // While the Java engine still imports the project it answers no request about main methods. Run waits for the import to end,
  // as long as the engine waits for it, instead of failing after a request's 40 seconds (docs/desktop-04190-run-waits-for-indexing.md).
  async function indexed(progress,cancellation) {
    if (typeof java.whenIndexed !== 'function' || java.getState?.()?.ready) return true;
    progress?.report?.({message:'Waiting for indexing to finish…'});
    if (await java.whenIndexed(cancellation)) return true;
    if (!cancellation?.isCancellationRequested && !disposed) throw Error('Java project indexing has not finished. Try again when it is done.');
    return false;
  }

  // A file of the Project view: the main class that carries the file's name, else the first one the Java engine finds in it. The
  // row, or Ctrl+Shift+F10 on the row in focus, runs it as the editor's Run does, without opening the file.
  async function rowMain(mode,item) {
    if (disposed || selecting || getMode() !== 'intellij' || !vscode.workspace.isTrusted) return;
    const uri = item?.resourceUri ?? await Promise.resolve(vscode.commands.executeCommand(PROJECT_FOCUS)).then(value=>typeof value === 'string' ? vscode.Uri.parse(value) : undefined,()=>undefined);
    if (!uri || !localUri(uri) || !/\.java$/iu.test(uri.fsPath)) throw Error('Select a Java file with a main method in the Project view.');
    const folder = vscode.workspace.getWorkspaceFolder(uri);
    if (!folder) throw Error('Select a Java file of the project.');
    if (mode !== 'modify') await vscode.workspace.saveAll?.(false);
    selecting = true;
    try {
      const start = await vscode.window.withProgress({title:'Find Java Run Target',location:vscode.ProgressLocation.Notification,cancellable:true},async (progress,cancellation)=>{
        await java.start();
        if (cancellation.isCancellationRequested || disposed) return;
        if (!await indexed(progress,cancellation) || disposed) return;
        const source = (await vscode.workspace.openTextDocument(uri)).getText();
        const own = source.length <= MAX_SOURCE ? fileClass(source,uri.fsPath).mainClass : undefined;
        const mains = await requestLocations(vscode,token=>java.requestWorkspaceCommand('vscode.java.resolveMainMethod',[uri.toString()],token),cancellation);
        if (cancellation.isCancellationRequested || disposed) return;
        const found = (Array.isArray(mains) ? mains : []).filter(main=>typeof main?.mainClass === 'string' && JAVA_TYPE.test(main.mainClass));
        const main = found.find(item=>item.mainClass === own) ?? found[0];
        if (!main) throw Error('The Java engine found no main method in this file.');
        return mainLauncher(folder,uri,main,mode);
      });
      if (start && !disposed) return await start();
    } finally { selecting = false; }
  }

  // whole: the file in the editor runs, wherever the caret is, and no configuration is made or chosen.
  // mode 'modify' opens the configuration instead of running it: nothing is saved, run or chosen in the run widget.
  async function context(mode,target,{testOnly=false,whole=false}={}) {
    const debug=mode === true,covered=mode === 'coverage',editing=mode === 'modify',measured=name=>covered ? {coverage:true,measures:{include:coverage().usual(name)}} : {};
    if (disposed || selecting || getMode() !== 'intellij' || !vscode.workspace.isTrusted) return;
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    // The requests of a .http file run in the same way: the one at the caret, or all of them.
    if (document?.languageId === 'rocketbrain-http' && !target && !testOnly && !editing) {
      if (mode === 'coverage') throw Error('Requests have no coverage.');
      return vscode.commands.executeCommand(whole ? 'rocketbrain.http.runAll' : 'rocketbrain.http.run',{uri:document.uri.toString()});
    }
    const folder = document && vscode.workspace.getWorkspaceFolder(document.uri);
    if (document?.languageId !== 'java' || !localUri(document.uri) || !folder || document.isClosed || editor.selections.length !== 1) {
      if (testOnly) throw Error('Open a Java test source and place the caret in a test class or method.');
      return;
    }
    const uri = document.uri;
    if (target && (target.uri !== uri.toString() || target.version !== document.version ||
      !Number.isInteger(target.line) || !Number.isInteger(target.character) || target.line < 0 || target.character < 0)) return;
    // Every changed file is written before a program starts. Saving may change the text, so the version is read afterwards.
    const before = {caret:editor.selection.active,version:document.version};
    if (!editing) {
      selecting = true;
      try { await vscode.workspace.saveAll?.(false); }
      finally { selecting = false; }
      if (document.isDirty) throw Error('Save the current Java source before running or debugging it.');
    }
    const version = document.version, caret = version === before.version ? before.caret : editor.selection.active;
    let point = target ? {line:target.line,character:target.character} : caret;
    const isCurrent = () => !disposed && vscode.workspace.isTrusted &&
      getMode() === 'intellij' && vscode.window.activeTextEditor === editor && (editing || !document.isDirty) && !document.isClosed &&
      editor.selections.length === 1 && samePoint(caret,editor.selection.active) && document.version === version &&
      vscode.workspace.getWorkspaceFolder(uri)?.uri.toString() === folder.uri.toString();
    selecting = true;
    try {
      const start = await vscode.window.withProgress({title:'Find Current Java Run Target',location:vscode.ProgressLocation.Notification,cancellable:true},
        async (progress,cancellation)=>{
          const unchanged = () => !cancellation.isCancellationRequested && isCurrent();
          await java.start();
          if (!unchanged()) return;
          if (!await indexed(progress,cancellation) || !unchanged()) return;
          if (target?.kind === 'test') {
            let found=testing.snapshot();
            if (found.state === 'stale') {await testing.discover({cancellation});found=testing.snapshot();}
            if (!unchanged() || found.state !== 'ready') return;
            const exact=sourceTests(found.tests,uri).find(item=>item.nativeId===target.nativeId &&
              item.id===target.testId && item.projectId===target.projectId &&
              item.className===target.className && item.methodName===target.methodName &&
              item.line===target.line);
            if (!exact) throw Error('The selected test changed. Refresh Java test discovery and choose its current editor action.');
            return ()=>testing.run({includeIds:[exact.nativeId],debug,...measured(exact.className)});
          }
          const symbols = await vscode.commands.executeCommand('vscode.executeDocumentSymbolProvider',uri);
          if (!unchanged()) return;
          const types = new Set([languageKinds.Class,languageKinds.Enum,languageKinds.Interface,languageKinds.Struct]);
          if (whole) point = (Array.isArray(symbols) ? symbols : []).find(symbol=>types.has(symbol.kind))?.range?.start || point;
          let known = sourceTests(testing.snapshot().tests,uri);
          if ((!target || target.test) && likelyTestSource(document,known)) {
            const state = testing.snapshot().state;
            if (state === 'stale') known = sourceTests((await testing.discover({cancellation})).tests,uri);
            if (!unchanged()) return;
            const first = (Array.isArray(symbols) ? symbols : []).find(symbol=>types.has(symbol.kind)), here = testsAtCursor(known,symbols,languageKinds,point);
            const targets = here.length || !first || sourceScopes(symbols,languageKinds,point).type ? here : testsAtCursor(known,symbols,languageKinds,first.selectionRange?.start || first.range.start);
            // Tests run without a configuration here, so there is none to modify; the row is off on them.
            if (targets.length && editing) return;
            if (targets.length) {
              const choice = targets.length === 1 ? targets[0] : (await vscode.window.showQuickPick(targets.map(item=>({
                label:item.label || item.methodName || item.className,description:item.framework,item
              })),{title:'Choose Test in Current Java Source'},cancellation))?.item;
              if (choice && unchanged()) return ()=>testing.run({includeIds:[choice.nativeId],debug,...measured(choice.className)});
              return;
            }
          }
          if (testOnly || target?.test) throw Error('No discovered Java test matches the current class or method.');
          const mains = await requestLocations(vscode,token=>java.requestWorkspaceCommand('vscode.java.resolveMainMethod',[uri.toString()],token),cancellation);
          if (!unchanged()) return;
          const here = mainAtCursor(mains,symbols,languageKinds,point)
            .filter(item=>!target || contains(item.range,point));
          const candidates = here.length || !whole ? here : mainAtCursor(mains,[],languageKinds,point);
          if (!candidates.length) {
            if (target) throw Error('The Java engine did not confirm a main method at this source line.');
            return;
          }
          const main = candidates.length === 1 ? candidates[0] : (await vscode.window.showQuickPick(candidates.map(item=>({
            label:item.mainClass,description:item.projectName,item
          })),{title:'Choose Main Class in Current Java Source'},cancellation))?.item;
          if (!main || !unchanged()) return;
          const name=main.mainClass.split(/[.$/]/u).at(-1);
          if (whole) return ()=>startSource(folder,{name,mainClass:main.mainClass,projectName:main.projectName},mode);
          return mainLauncher(folder,uri,main,mode);
        });
      if (start && isCurrent()) return await start();
    } finally { selecting = false; }
  }

  const commands = [[RUN_CONTEXT,false,false],[DEBUG_CONTEXT,true,false],[RUN_TEST_CONTEXT,false,true],[MODIFY_CONTEXT,'modify',false],
    ...(coverage() ? [[COVERAGE_CONTEXT,'coverage',false]] : [])].map(([id,debug,testOnly])=>vscode.commands.registerCommand(id,async target=>{
    try { return await context(debug,contextTarget(target),{testOnly}); }
    catch (error) { if (!disposed) void vscode.window.showErrorMessage('Rocketbrain Java: '+error.message); }
  }));
  commands.push(...[[RUN_ROW,false],[DEBUG_ROW,true],[MODIFY_ROW,'modify'],...(coverage() ? [[COVERAGE_ROW,'coverage']] : [])].map(([id,mode])=>vscode.commands.registerCommand(id,async item=>{
    try { return await rowMain(mode,item); }
    catch (error) { if (!disposed) void vscode.window.showErrorMessage('Rocketbrain Java: '+error.message); }
  })));
  let gutterEditor, gutterRevision = Date.now() * 1024, gutterTimer, gutterCancellation, gutterTargets = new Map();
  const gutterSubscriptions=[];
  // How the tests of a file ended last, as the arrow of a test shows it. One that failed marks its class, too.
  const outcomes = document=>{
    const found = testing.testResults?.outcomes?.(value=>{ try { return path.relative(document.uri.fsPath,fileURLToPath(value)) === ''; } catch { return false; } }) || [];
    const of = (value,binary)=>value === binary || value.endsWith('.'+binary);
    return mark=>{
      const own = found.filter(item=>mark.kind === 'method' ? item.methodName === mark.name && of(item.className,mark.binary) : of(item.className.split('$').slice(0,mark.binary.split('$').length).join('$'),mark.binary));
      return own.some(item=>item.status === 'failed') ? 'failed' : own.some(item=>item.status === 'passed') ? 'passed' : undefined;
    };
  };
  // The arrows of the tests come from the text alone: they stand there before the tests were ever looked for.
  const testArrows = (document,source)=>{
    const marks = sourceTestMarks(source), state = marks?.length && outcomes(document);
    return marks?.map(mark=>{
      const point = document.positionAt(mark.at), last = state(mark);
      return {point,arrow:{line:point.line,label:mark.kind === 'class' ? mark.name : mark.name+'()',...(mark.kind === 'class' && {suite:true}),...(last && {state:last})}};
    });
  };
  const sendGutterTargets = async (uri,targets,revision) => {
    if (uri?.scheme !== 'file') return false;
    try { return await vscode.commands.executeCommand(GUTTER_TARGETS,{uri:uri.toString(),targets,revision})===true; }
    catch { return false; }
  };
  async function refreshGutter() {
    if (disposed) return;
    const revision=++gutterRevision;
    gutterCancellation?.cancel();
    gutterCancellation?.dispose();
    gutterCancellation=undefined;
    const editor=vscode.window.activeTextEditor;
    // While a file is edited the arrow stays where it is until the engine has read the change; it may be unsaved.
    const kept=Boolean(editor) && editor===gutterEditor && gutterTargets.size>0 && gutterTargets.values().next().value.uri===editor.document?.uri?.toString();
    gutterEditor=editor;
    if (!kept) gutterTargets=new Map();
    if (!editor) return;
    const document=editor.document,uri=document?.uri,version=document?.version;
    const none=async()=>{ gutterTargets=new Map(); return sendGutterTargets(uri,[],revision); };
    if (!kept && !(await none()) || revision!==gutterRevision) return;
    if (!vscode.workspace.isTrusted || getMode()!=='intellij' || document.languageId!=='java' ||
      !localUri(uri) || !vscode.workspace.getWorkspaceFolder(uri) || document.isClosed) { if (kept) await none(); return; }
    const source=document.getText(),tests=testArrows(document,source);
    // Nothing is known about a text that is just being typed.
    if (!tests && kept && source.length<=MAX_SOURCE) return;
    const offsets=/[\\/]src[\\/](?:test|integrationTest|integration-test|it)[\\/]/iu.test(uri.fsPath) ? [] : mainCodeLensOffsets(source);
    const nextTargets=new Map((tests || []).map(({point,arrow})=>[point.line,{uri:uri.toString(),version,line:point.line,character:point.character,test:true,arrow}]));
    const arrows=()=>[...nextTargets.values()].map(target=>target.arrow).sort((a,b)=>a.line-b.line);
    if (!offsets.length) {
      if (!nextTargets.size) { if (kept) await none(); return; }
      if (await sendGutterTargets(uri,arrows(),revision) && !disposed && revision===gutterRevision) gutterTargets=nextTargets;
      return;
    }
    const cancellation=new vscode.CancellationTokenSource();
    gutterCancellation=cancellation;
    try {
      await java.start();
      if (disposed || revision!==gutterRevision || cancellation.token.isCancellationRequested) return;
      // The arrows wait for the same import.
      if (typeof java.whenIndexed === 'function' && !java.getState?.()?.ready && !await java.whenIndexed(cancellation.token)) return;
      if (disposed || revision!==gutterRevision || cancellation.token.isCancellationRequested) return;
      const mains=await requestLocations(vscode,token=>java.requestWorkspaceCommand(
        'vscode.java.resolveMainMethod',[uri.toString()],token),cancellation.token);
      if (disposed || revision!==gutterRevision || cancellation.token.isCancellationRequested ||
        vscode.window.activeTextEditor!==editor || document.isClosed || getMode()!=='intellij') return;
      for (const offset of offsets) {
        const point=document.positionAt(offset);
        const main=mains?.find(item=>contains(item.range,point) && typeof item.mainClass==='string' &&
          JAVA_TYPE.test(item.mainClass));
        if (!main || nextTargets.has(point.line)) continue;
        const name=main.mainClass.split(/[.$/]/u).at(-1),label=name+'.main()',target={uri:uri.toString(),version:document.version,line:point.line,character:point.character};
        nextTargets.set(point.line,{...target,arrow:{line:point.line,label}});
        // The class of the method has the same arrow.
        const place=classPlace(source,name,offset),line=place === undefined ? point.line : document.positionAt(place).line;
        if (!nextTargets.has(line)) nextTargets.set(line,{...target,arrow:{line,label}});
      }
      if (await sendGutterTargets(uri,arrows(),revision) &&
        !disposed && revision===gutterRevision && vscode.window.activeTextEditor===editor &&
        document.version===version && getMode()==='intellij') {
        gutterTargets=nextTargets;
      } else if (revision===gutterRevision) {
        gutterTargets=new Map();
      }
    } catch { /* JDT readiness is handled by the existing Java status and log. */ }
    finally { if (gutterCancellation===cancellation) { gutterCancellation=undefined; cancellation.dispose(); } }
  }
  function scheduleGutter(delay=0) {
    if (disposed) return;
    clearTimeout(gutterTimer);
    gutterTimer=setTimeout(()=>{void refreshGutter();},delay);
    gutterTimer.unref?.();
  }
  commands.push(vscode.commands.registerCommand(GUTTER_LAUNCH,async payload=>{
    const editor=vscode.window.activeTextEditor;
    if (disposed || editor!==gutterEditor || !payload || typeof payload!=='object' ||
      payload.uri!==editor?.document?.uri?.toString() || !Number.isInteger(payload.line) ||
      typeof payload.debug!=='boolean' && payload.debug!=='coverage') return;
    let target=gutterTargets.get(payload.line);
    if (target && target.version!==editor.document.version) { await refreshGutter(); target=gutterTargets.get(payload.line); }
    if (!target || target.version!==editor.document.version) {
      void vscode.window.showInformationMessage('The Java source changed. Wait for the editor run icon to refresh.');
      return;
    }
    try { return await context(payload.debug,target); }
    catch (error) { if (!disposed) void vscode.window.showErrorMessage('Rocketbrain Java: '+error.message); }
  }));
  {
    const opened=vscode.window.onDidChangeActiveTextEditor?.(()=>scheduleGutter());
    const changed=vscode.workspace.onDidChangeTextDocument?.(event=>{
      if (event.document===vscode.window.activeTextEditor?.document) scheduleGutter(250);
    });
    const trust=vscode.workspace.onDidGrantWorkspaceTrust?.(()=>scheduleGutter());
    const imported=java.workbench?.onDidChange?.(()=>scheduleGutter(200));
    const ended=testing.testResults?.subscribe?.(()=>{ if ([...gutterTargets.values()].some(target=>target.test)) scheduleGutter(200); });
    for (const listener of [opened,changed,trust,imported,ended]) if (listener) gutterSubscriptions.push(listener);
    scheduleGutter();
  }
  const lenses = vscode.languages?.registerCodeLensProvider?.({language:'java',scheme:'file'}, {
    provideCodeLenses(document) {
      if (disposed || !vscode.workspace.isTrusted || getMode()!=='intellij') return [];
      const source=document.getText(),found=mainCodeLensOffsets(source);
      const mainLenses=found.flatMap(offset=>{
        const point=document.positionAt(offset),target={uri:document.uri.toString(),version:document.version,
          line:point.line,character:point.character};
        const range=new vscode.Range(point,point);
        return [new vscode.CodeLens(range,{title:'Run',command:RUN_CONTEXT,arguments:[target]}),
          new vscode.CodeLens(range,{title:'Debug',command:DEBUG_CONTEXT,arguments:[target]})];
      });
      const state=testing.snapshot();
      if(state.state!=='ready'||source.length>MAX_SOURCE)return mainLenses;
      const lineStarts=[0];
      for(let i=0;i<source.length;i++)if(source[i]==='\n')lineStarts.push(i+1);
      const observed=new Map();
      for(const item of sourceTests(state.tests,document.uri)){
        if(!Number.isInteger(item.line)||item.line<0||item.line>=lineStarts.length||
            typeof item.nativeId!=='string'||typeof item.id!=='string')continue;
        const key=[item.line,item.className,item.methodName||''].join('\0');
        if(!observed.has(key)||item.kind==='container')observed.set(key,item);
      }
      const testLenses=[...observed.values()].flatMap(item=>{
        const point=document.positionAt(lineStarts[item.line]);
        const target={kind:'test',uri:document.uri.toString(),version:document.version,
          line:point.line,character:point.character,nativeId:item.nativeId,testId:item.id,
          projectId:item.projectId,className:item.className,methodName:item.methodName};
        const range=new vscode.Range(point,point),label=item.methodName||item.className||item.label||'test';
        return [new vscode.CodeLens(range,{title:`Run '${label}'`,command:RUN_CONTEXT,arguments:[target]}),
          new vscode.CodeLens(range,{title:`Debug '${label}'`,command:DEBUG_CONTEXT,arguments:[target]})];
      });
      return [...mainLenses,...testLenses].sort((a,b)=>a.range.start.line-b.range.start.line);
    }
  });
  return {refreshGutter:()=>{clearTimeout(gutterTimer);return refreshGutter();},
    // The file in the editor has something to run: a main method or tests.
    runnable(document) {
      if (document?.uri.scheme === 'file' && java.httpRequests?.runs(document)?.length) return true;
      if (document?.languageId !== 'java' || document.uri.scheme !== 'file') return false;
      const source=document.getText();
      return source.length <= MAX_SOURCE && (mainCodeLensOffsets(source).length > 0 || annotatedTests(source) ||
        sourceTests(testing.snapshot().tests || [],document.uri).length > 0);
    },
    // The main class of that file, for the configuration that belongs to it.
    main(document) {
      if (document?.languageId !== 'java' || document.uri.scheme !== 'file') return undefined;
      const source=document.getText();
      return source.length <= MAX_SOURCE && mainCodeLensOffsets(source).length ? fileClass(source,document.uri.fsPath) : undefined;
    },
    // The tests of that file: what the run rows name at each line. The first one stands for a line outside every class.
    tests(document) {
      const requests=document?.uri.scheme === 'file' && java.httpRequests?.runs(document);
      if (requests) return requests.length ? requests : undefined;
      if (document?.languageId !== 'java' || document.uri.scheme !== 'file') return undefined;
      const marks=sourceTestMarks(document.getText());
      return marks?.length ? marks.map(mark=>({name:mark.kind === 'class' ? mark.name : mark.name+'()',from:document.positionAt(mark.from).line,to:document.positionAt(mark.to).line})) : undefined;
    },
    async current(mode) {
      try { return await context(mode,undefined,{whole:true}); }
      catch (error) { if (!disposed) void vscode.window.showErrorMessage('Rocketbrain Java: '+error.message); }
    },
    // Starts a configuration that was made by running a program from its source.
    async start(row,mode) {
      if (disposed || !vscode.workspace.isTrusted) return;
      await vscode.workspace.saveAll?.(false);
      await java.start();
      const root=vscode.Uri.parse(row.projectUri);
      return startSource(vscode.workspace.getWorkspaceFolder(root),row,mode);
    },dispose() {
    disposed = true;
    clearTimeout(gutterTimer);
    gutterCancellation?.cancel();gutterCancellation?.dispose();
    void sendGutterTargets(gutterEditor?.document?.uri,[],++gutterRevision);
    lenses?.dispose();
    for (const item of [...commands,...gutterSubscriptions,...watching]) item?.dispose();
  }};
}

module.exports = {RUN_CONTEXT,DEBUG_CONTEXT,COVERAGE_CONTEXT,RUN_TEST_CONTEXT,MODIFY_CONTEXT,RUN_ROW,DEBUG_ROW,COVERAGE_ROW,MODIFY_ROW,GUTTER_LAUNCH,GUTTER_TARGETS,
  annotatedTests,fileClass,mainAtCursor,mainCodeLensOffsets,sourceScopes,testsAtCursor,registerJavaContextLaunch};
