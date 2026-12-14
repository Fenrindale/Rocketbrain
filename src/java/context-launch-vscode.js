'use strict';

const path = require('node:path');
const {fileURLToPath} = require('node:url');
const {localUri} = require('./dependency-workspace');
const {lexJava} = require('../spring/java');
const {requestLocations,samePoint} = require('./navigation-symbols');

const RUN_CONTEXT = 'rocketbrain.java.runContextConfiguration';
const DEBUG_CONTEXT = 'rocketbrain.java.debugContextConfiguration';
const RUN_TEST_CONTEXT = 'rocketbrain.java.runTestAtContext';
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
  if (known.length || /[\\/]src[\\/](?:test|integrationTest|integration-test|it)[\\/]/iu.test(document.uri.fsPath)) return true;
  const source = document.getText();
  if (source.length > MAX_SOURCE) return false;
  const {tokens,issues} = lexJava(source);
  if (issues.length) return false;
  const testImport = tokens.some((token,index)=>token.text === 'import' && tokens[index+1]?.text === 'org' &&
    ['junit','testng'].includes(tokens[index+3]?.text));
  return tokens.some((token,index)=>token.text === '@' && (testImport && TEST_ANNOTATION.has(tokens[index+1]?.text) ||
    tokens[index+1]?.text === 'org' && ['junit','testng'].includes(tokens[index+3]?.text)));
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

function registerJavaContextLaunch(vscode,{java,testing,getMode = ()=>'intellij',temporaryConfigurations = null}) {
  let disposed = false, selecting = false;
  const fallback = debug => vscode.commands.executeCommand(debug ? 'rocketbrain.java.workbench.debug' : 'rocketbrain.java.workbench.run');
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

  async function context(debug,target,{testOnly=false}={}) {
    if (disposed || selecting || getMode() !== 'intellij' || !vscode.workspace.isTrusted) return;
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    const folder = document && vscode.workspace.getWorkspaceFolder(document.uri);
    if (document?.languageId !== 'java' || !localUri(document.uri) || !folder || document.isClosed || editor.selections.length !== 1) {
      if (testOnly) throw Error('Open a Java test source and place the caret in a test class or method.');
      return fallback(debug);
    }
    const uri = document.uri;
    if (target && (target.uri !== uri.toString() || target.version !== document.version ||
      !Number.isInteger(target.line) || !Number.isInteger(target.character) || target.line < 0 || target.character < 0)) return;
    // Every changed file is written before a program starts. Saving may change the text, so the version is read afterwards.
    const before = {caret:editor.selection.active,version:document.version};
    selecting = true;
    try { await vscode.workspace.saveAll?.(false); }
    finally { selecting = false; }
    if (document.isDirty) throw Error('Save the current Java source before running or debugging it.');
    const version = document.version, caret = version === before.version ? before.caret : editor.selection.active;
    const point = target ? {line:target.line,character:target.character} : caret;
    const isCurrent = () => !disposed && vscode.workspace.isTrusted &&
      getMode() === 'intellij' && vscode.window.activeTextEditor === editor && !document.isDirty && !document.isClosed &&
      editor.selections.length === 1 && samePoint(caret,editor.selection.active) && document.version === version &&
      vscode.workspace.getWorkspaceFolder(uri)?.uri.toString() === folder.uri.toString();
    selecting = true;
    try {
      const start = await vscode.window.withProgress({title:'Find Current Java Run Target',location:vscode.ProgressLocation.Notification,cancellable:true},
        async (_progress,cancellation)=>{
          const unchanged = () => !cancellation.isCancellationRequested && isCurrent();
          await java.start();
          if (!unchanged()) return;
          if (target?.kind === 'test') {
            let found=testing.snapshot();
            if (found.state === 'stale') {await testing.discover({cancellation});found=testing.snapshot();}
            if (!unchanged() || found.state !== 'ready') return;
            const exact=sourceTests(found.tests,uri).find(item=>item.nativeId===target.nativeId &&
              item.id===target.testId && item.projectId===target.projectId &&
              item.className===target.className && item.methodName===target.methodName &&
              item.line===target.line);
            if (!exact) throw Error('The selected test changed. Refresh Java test discovery and choose its current editor action.');
            return ()=>testing.run({includeIds:[exact.nativeId],debug});
          }
          const symbols = await vscode.commands.executeCommand('vscode.executeDocumentSymbolProvider',uri);
          if (!unchanged()) return;
          let known = sourceTests(testing.snapshot().tests,uri);
          if (!target && likelyTestSource(document,known)) {
            const state = testing.snapshot().state;
            if (state === 'stale') known = sourceTests((await testing.discover({cancellation})).tests,uri);
            if (!unchanged()) return;
            const targets = testsAtCursor(known,symbols,languageKinds,point);
            if (targets.length) {
              const choice = targets.length === 1 ? targets[0] : (await vscode.window.showQuickPick(targets.map(item=>({
                label:item.label || item.methodName || item.className,description:item.framework,item
              })),{title:'Choose Test in Current Java Source'},cancellation))?.item;
              if (choice && unchanged()) return ()=>testing.run({includeIds:[choice.nativeId],debug});
              return;
            }
          }
          if (testOnly) throw Error('No discovered Java test matches the current class or method.');
          const mains = await requestLocations(vscode,token=>java.requestWorkspaceCommand('vscode.java.resolveMainMethod',[uri.toString()],token),cancellation);
          if (!unchanged()) return;
          const candidates = mainAtCursor(mains,symbols,languageKinds,point)
            .filter(item=>!target || contains(item.range,point));
          if (!candidates.length) {
            if (target) throw Error('The Java engine did not confirm a main method at this source line.');
            return ()=>fallback(debug);
          }
          const main = candidates.length === 1 ? candidates[0] : (await vscode.window.showQuickPick(candidates.map(item=>({
            label:item.mainClass,description:item.projectName,item
          })),{title:'Choose Main Class in Current Java Source'},cancellation))?.item;
          if (!main || !unchanged()) return;
          const saved = java.workbench.listRunConfigurations().filter(configuration=>{
            if (configuration.mainClass !== main.mainClass || configuration.projectName !== main.projectName) return false;
            try { return localPath(fileURLToPath(configuration.projectUri),uri.fsPath); }
            catch { return false; }
          });
          if (saved.length) {
            const selected = saved.length === 1 ? saved[0] : (await vscode.window.showQuickPick(saved.map(item=>({
              label:item.name,description:item.mainClass,item
            })),{title:'Choose Run Configuration for Current Java Source'},cancellation))?.item;
            if (selected && unchanged()) return ()=>java.workbench.start({configurationId:selected.id,debug});
            return;
          }
          return async()=>{
            const name=main.mainClass.split(/[.$/]/u).at(-1);
            const configuration={type:'rocketbrain-java',request:'launch',
              name,mainClass:main.mainClass,...(main.projectName && {projectName:main.projectName}),rocketbrainSourceRun:true,
              noDebug:!debug,...(!debug && {internalConsoleOptions:'neverOpen'})};
            if (!await finishEarlier(configuration,debug)) return;
            const started=await vscode.debug.startDebugging(folder,configuration,{noDebug:!debug});
            if (started && temporaryConfigurations) {
              const projects=java.workbench.getSnapshot?.().projects || [];
              const project=projects.filter(item=>{
                try { const root=fileURLToPath(item.uri); return root===uri.fsPath || localPath(root,uri.fsPath); }
                catch { return false; }
              }).sort((a,b)=>b.uri.length-a.uri.length)[0];
              temporaryConfigurations.record({projectUri:project?.uri || folder.uri.toString(),
                name,mainClass:main.mainClass,projectName:main.projectName || ''});
            }
            return started;
          };
        });
      if (start && isCurrent()) return await start();
    } finally { selecting = false; }
  }

  const commands = [[RUN_CONTEXT,false,false],[DEBUG_CONTEXT,true,false],[RUN_TEST_CONTEXT,false,true]].map(([id,debug,testOnly])=>vscode.commands.registerCommand(id,async target=>{
    try { return await context(debug,contextTarget(target),{testOnly}); }
    catch (error) { if (!disposed) void vscode.window.showErrorMessage('Rocketbrain Java: '+error.message); }
  }));
  let gutterEditor, gutterRevision = Date.now() * 1024, gutterTimer, gutterCancellation, gutterTargets = new Map();
  const gutterSubscriptions=[];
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
      !localUri(uri) || !vscode.workspace.getWorkspaceFolder(uri) || document.isClosed ||
      /[\\/]src[\\/](?:test|integrationTest|integration-test|it)[\\/]/iu.test(uri.fsPath)) { if (kept) await none(); return; }
    const offsets=mainCodeLensOffsets(document.getText());
    if (!offsets.length) { if (kept) await none(); return; }
    const cancellation=new vscode.CancellationTokenSource();
    gutterCancellation=cancellation;
    try {
      await java.start();
      if (disposed || revision!==gutterRevision || cancellation.token.isCancellationRequested) return;
      const mains=await requestLocations(vscode,token=>java.requestWorkspaceCommand(
        'vscode.java.resolveMainMethod',[uri.toString()],token),cancellation.token);
      if (disposed || revision!==gutterRevision || cancellation.token.isCancellationRequested ||
        vscode.window.activeTextEditor!==editor || document.isClosed || getMode()!=='intellij') return;
      const confirmed=[], nextTargets=new Map();
      for (const offset of offsets) {
        const point=document.positionAt(offset);
        const main=mains?.find(item=>contains(item.range,point) && typeof item.mainClass==='string' &&
          JAVA_TYPE.test(item.mainClass));
        if (!main || nextTargets.has(point.line)) continue;
        const target={uri:uri.toString(),version:document.version,line:point.line,character:point.character};
        const label=main.mainClass.split(/[.$/]/u).at(-1)+'.main()';
        nextTargets.set(point.line,target);
        confirmed.push({line:point.line,label,point});
      }
      if (await sendGutterTargets(uri,confirmed.map(({line,label})=>({line,label})),revision) &&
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
      typeof payload.debug!=='boolean') return;
    let target=gutterTargets.get(payload.line);
    if (target && target.version!==editor.document.version) { await refreshGutter(); target=gutterTargets.get(payload.line); }
    if (!target || target.version!==editor.document.version) {
      void vscode.window.showInformationMessage('The Java main method changed. Wait for the editor run icon to refresh.');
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
    for (const listener of [opened,changed,trust,imported]) if (listener) gutterSubscriptions.push(listener);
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
  return {refreshGutter:()=>{clearTimeout(gutterTimer);return refreshGutter();},dispose() {
    disposed = true;
    clearTimeout(gutterTimer);
    gutterCancellation?.cancel();gutterCancellation?.dispose();
    void sendGutterTargets(gutterEditor?.document?.uri,[],++gutterRevision);
    lenses?.dispose();
    for (const item of [...commands,...gutterSubscriptions,...watching]) item?.dispose();
  }};
}

module.exports = {RUN_CONTEXT,DEBUG_CONTEXT,RUN_TEST_CONTEXT,GUTTER_LAUNCH,GUTTER_TARGETS,
  mainAtCursor,mainCodeLensOffsets,sourceScopes,testsAtCursor,registerJavaContextLaunch};
