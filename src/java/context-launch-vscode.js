'use strict';

const path = require('node:path');
const {fileURLToPath} = require('node:url');
const {localUri} = require('./dependency-workspace');
const {lexJava} = require('../spring/java');
const {requestLocations,samePoint} = require('./navigation-symbols');

const RUN_CONTEXT = 'rocketbrain.java.runContextConfiguration';
const DEBUG_CONTEXT = 'rocketbrain.java.debugContextConfiguration';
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

function registerJavaContextLaunch(vscode,{java,testing,getMode = ()=>'intellij'}) {
  let disposed = false, selecting = false;
  const fallback = debug => vscode.commands.executeCommand(debug ? 'rocketbrain.java.workbench.debug' : 'rocketbrain.java.workbench.run');
  const languageKinds = vscode.SymbolKind;

  async function context(debug) {
    if (disposed || selecting || getMode() !== 'intellij' || !vscode.workspace.isTrusted) return;
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    const folder = document && vscode.workspace.getWorkspaceFolder(document.uri);
    if (document?.languageId !== 'java' || !localUri(document.uri) || !folder || document.isClosed || editor.selections.length !== 1) {
      return fallback(debug);
    }
    if (java.workbench.hasActiveRunsOrTasks() || vscode.debug.activeDebugSession) throw Error('Stop the current Java run or build before launching another.');
    if (document.isDirty) throw Error('Save the current Java source before running or debugging it.');
    const point = editor.selection.active, version = document.version, uri = document.uri;
    const isCurrent = () => !disposed && vscode.workspace.isTrusted && !vscode.debug.activeDebugSession &&
      getMode() === 'intellij' && vscode.window.activeTextEditor === editor && !document.isDirty && !document.isClosed &&
      editor.selections.length === 1 && samePoint(point,editor.selection.active) && document.version === version &&
      vscode.workspace.getWorkspaceFolder(uri)?.uri.toString() === folder.uri.toString();
    selecting = true;
    try {
      const start = await vscode.window.withProgress({title:'Find Current Java Run Target',location:vscode.ProgressLocation.Notification,cancellable:true},
        async (_progress,cancellation)=>{
          const unchanged = () => !cancellation.isCancellationRequested && isCurrent();
          await java.start();
          if (!unchanged()) return;
          const symbols = await vscode.commands.executeCommand('vscode.executeDocumentSymbolProvider',uri);
          if (!unchanged()) return;
          let known = sourceTests(testing.snapshot().tests,uri);
          if (likelyTestSource(document,known)) {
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
          const mains = await requestLocations(vscode,token=>java.requestWorkspaceCommand('vscode.java.resolveMainMethod',[uri.toString()],token),cancellation);
          if (!unchanged()) return;
          const candidates = mainAtCursor(mains,symbols,languageKinds,point);
          if (!candidates.length) return ()=>fallback(debug);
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
          return ()=>vscode.debug.startDebugging(folder,{type:'rocketbrain-java',request:'launch',
            name:main.mainClass.split(/[.$/]/u).at(-1),mainClass:main.mainClass,...(main.projectName && {projectName:main.projectName}),
            noDebug:!debug,...(!debug && {internalConsoleOptions:'neverOpen'})},{noDebug:!debug});
        });
      if (start && isCurrent()) return await start();
    } finally { selecting = false; }
  }

  const commands = [[RUN_CONTEXT,false],[DEBUG_CONTEXT,true]].map(([id,debug])=>vscode.commands.registerCommand(id,async()=>{
    try { return await context(debug); }
    catch (error) { if (!disposed) void vscode.window.showErrorMessage('Rocketbrain Java: '+error.message); }
  }));
  return {dispose() { disposed = true; for (const item of commands) item.dispose(); }};
}

module.exports = {RUN_CONTEXT,DEBUG_CONTEXT,mainAtCursor,sourceScopes,testsAtCursor,registerJavaContextLaunch};
