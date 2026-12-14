'use strict';

const {randomBytes} = require('node:crypto');

const VIEW_ID = 'rocketbrain.java.testResults';
const RESULTS_KEY='rocketbrain.java.hasTestResults';
const DIFF_SCHEME = 'rocketbrain-java-test-result-diff';
const MAX_OPEN_DIFFS = 16;

function testResultsClient() {
  const host = acquireVsCodeApi();
  const history = document.getElementById('test-history');
  const historyMenu = document.getElementById('test-history-menu');
  const contextMenu = document.getElementById('test-context-menu');
  const tree = document.getElementById('test-tree');
  const consoleView = document.getElementById('test-console');
  const failure = document.getElementById('test-failure');
  const summary = document.getElementById('test-summary');
  const showPassed = document.getElementById('show-passed');
  const showIgnored = document.getElementById('show-ignored');
  const sort = document.getElementById('test-sort');
  const suitesFirst = document.getElementById('suites-first');
  const rerunAll = document.getElementById('rerun-all');
  const rerunFailed = document.getElementById('rerun-failed');
  const debug = document.getElementById('debug-test');
  const compareFailure = document.getElementById('compare-failure');
  const navigate = document.getElementById('go-to-test');
  const scrollRunning = document.getElementById('scroll-running');
  const trackRunning = document.getElementById('track-running');
  let state = {sessions:[],detail:null}, selectedNodeId = null;
  let renderedSessionId = null, renderedRunState = null, manuallySelectedDuringRun = false;
  const send = (action, extra = {}) => host.postMessage({action,sessionId:state.detail?.id,...extra});
  const visible = node => node.kind !== 'test' || node.status !== 'passed' || showPassed.checked;
  const ignoredVisible = node => node.kind !== 'test' || node.status !== 'skipped' || showIgnored.checked;
  const canCompare = node => node?.kind === 'test' && node.status === 'failed' &&
    node.failure && (node.failure.expected || node.failure.actual);
  function selectNode(id, manual = false) {
    selectedNodeId = id;
    if (manual && state.detail?.state === 'running') manuallySelectedDuringRun = true;
    renderDetail();
    for (const row of tree.querySelectorAll('.test-row')) row.classList.toggle('selected',row.dataset.nodeId === id);
  }
  function closeMenus() {historyMenu.hidden = true;contextMenu.hidden = true;}
  function render() {
    const detail = state.detail;
    const sessionChanged = detail?.id !== renderedSessionId;
    const justFinished = !sessionChanged && renderedRunState === 'running' && detail?.state !== 'running';
    if (sessionChanged) {selectedNodeId = null;manuallySelectedDuringRun = false;closeMenus();}
    renderedSessionId = detail?.id || null;
    renderedRunState = detail?.state || null;
    history.disabled = !state.sessions.length;
    historyMenu.replaceChildren(...state.sessions.map(row => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('role','menuitem');
      button.textContent = `${row.title} · ${new Date(row.startedAt).toLocaleString()} · ${row.state}`;
      button.classList.toggle('selected',row.id === detail?.id);
      button.addEventListener('click',() => {closeMenus();host.postMessage({action:'selectSession',sessionId:row.id});});
      return button;
    }));
    tree.replaceChildren();
    if (!detail) {
      summary.textContent = 'No Java test run';
      consoleView.textContent = '';
      failure.textContent = '';
      rerunAll.disabled = rerunFailed.disabled = navigate.disabled = debug.disabled = compareFailure.disabled = scrollRunning.disabled = true;
      return;
    }
    const nodes = detail.nodes || [];
    const byId = new Map(nodes.map(node => [node.id,node]));
    const children = new Map();
    for (const node of nodes) {
      const key = node.parentId && byId.has(node.parentId) ? node.parentId : null;
      if (!children.has(key)) children.set(key,[]);
      children.get(key).push(node);
    }
    const compare = (a,b) => {
      if (suitesFirst.checked && (a.kind === 'test') !== (b.kind === 'test')) return a.kind === 'test' ? 1 : -1;
      if (sort.value === 'name') return a.label.localeCompare(b.label) || a.order-b.order;
      if (sort.value === 'duration') return (b.durationMs || 0)-(a.durationMs || 0) || a.order-b.order;
      return a.order-b.order;
    };
    function hasVisible(node) {
      if (node.kind === 'test') return visible(node) && ignoredVisible(node);
      return (children.get(node.id)||[]).some(hasVisible) ||
        node.kind === 'project' && !(children.get(node.id)||[]).length;
    }
    const rows = [];
    function visit(node,depth) {
      if (!hasVisible(node)) return;
      rows.push({node,depth});
      for (const child of [...(children.get(node.id)||[])].sort(compare)) visit(child,depth+1);
    }
    for (const root of [...(children.get(null)||[])].sort(compare)) visit(root,0);
    const runningVisible = detail.state === 'running' && rows.some(row => row.node.id === detail.runningNodeId);
    const autoTrack = runningVisible && trackRunning.checked && !manuallySelectedDuringRun;
    if (autoTrack) selectedNodeId = detail.runningNodeId;
    else if (justFinished && !manuallySelectedDuringRun) selectedNodeId = rows.find(row => row.node.status === 'failed' && row.node.kind === 'test')?.node.id || selectedNodeId;
    if (!rows.some(row => row.node.id === selectedNodeId)) selectedNodeId = rows.find(row => row.node.status === 'failed' && row.node.kind === 'test')?.node.id || rows[0]?.node.id || null;
    for (const {node,depth} of rows) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'test-row'+(selectedNodeId === node.id ? ' selected' : '');
      button.setAttribute('role','treeitem');
      button.style.paddingInlineStart = (8+depth*17)+'px';
      button.dataset.status = node.status;
      button.dataset.nodeId = node.id;
      button.textContent = `${node.status === 'failed' ? '✕' : node.status === 'passed' ? '✓' : node.status === 'skipped' ? '○' : node.status === 'running' ? '●' : '•'}  ${node.label}${node.durationMs == null ? '' : '  '+node.durationMs+' ms'}`;
      button.addEventListener('click',() => {closeMenus();selectNode(node.id,true);});
      button.addEventListener('dblclick',() => send('navigate',{nodeId:node.id}));
      button.addEventListener('keydown',event => {if(event.key === 'F4'){event.preventDefault();send('navigate',{nodeId:node.id});}});
      button.addEventListener('contextmenu',event => {
        event.preventDefault();
        closeMenus();
        selectNode(node.id,true);
        if (node.kind !== 'test') return;
        contextMenu.querySelector('[data-action="debug"]').disabled = detail.state === 'running' || !node.nativeId;
        contextMenu.querySelector('[data-action="diff"]').disabled = !canCompare(node);
        contextMenu.hidden = false;
        contextMenu.style.left = Math.min(event.clientX,Math.max(0,window.innerWidth-210))+'px';
        contextMenu.style.top = Math.min(event.clientY,Math.max(0,window.innerHeight-70))+'px';
      });
      tree.append(button);
    }
    if (autoTrack) tree.querySelector('.test-row.selected')?.scrollIntoView({block:'nearest'});
    const failedCount = nodes.filter(node => node.kind === 'test' && node.status === 'failed').length;
    summary.textContent = `${detail.title} · ${detail.state} · ${failedCount} failed`+
      (detail.omittedNodes ? ` · ${detail.omittedNodes} tests omitted from this view` : '');
    rerunAll.disabled = !detail.selectionNativeIds?.length || detail.state === 'running';
    rerunFailed.disabled = !failedCount || detail.state === 'running';
    scrollRunning.disabled = !runningVisible;
    renderDetail();
  }
  function renderDetail() {
    const detail = state.detail;
    const node = detail?.nodes.find(item => item.id === selectedNodeId);
    failure.textContent = node?.failure ? [node.failure.message,
      canCompare(node) ? `Expected: ${node.failure.expected}\nActual: ${node.failure.actual}` : '',
      node.failure.stack].filter(Boolean).join('\n\n') : '';
    consoleView.textContent = node?.output || detail?.output || '';
    navigate.disabled = !node || !node.uri && !node.failure?.frames?.length;
    debug.disabled = !node || node.kind !== 'test' || !node.nativeId || detail.state === 'running';
    compareFailure.disabled = !canCompare(node);
  }
  window.addEventListener('message',event => {
    if (event.data?.type !== 'rocketbrain-java-test-results') return;
    state = event.data;
    render();
  });
  history.addEventListener('click',event => {event.stopPropagation();contextMenu.hidden=true;historyMenu.hidden=!historyMenu.hidden;});
  historyMenu.addEventListener('click',event => event.stopPropagation());
  document.addEventListener('click',closeMenus);
  document.addEventListener('keydown',event => {if(event.key === 'Escape')closeMenus();});
  for (const control of [showPassed,showIgnored,sort,suitesFirst]) control.addEventListener('change',render);
  trackRunning.addEventListener('change',render);
  rerunAll.addEventListener('click',() => send('rerunAll'));
  rerunFailed.addEventListener('click',() => send('rerunFailed'));
  debug.addEventListener('click',() => send('debugTest',{nodeId:selectedNodeId}));
  compareFailure.addEventListener('click',() => send('viewDiff',{nodeId:selectedNodeId}));
  navigate.addEventListener('click',() => send('navigate',{nodeId:selectedNodeId}));
  scrollRunning.addEventListener('click',() => {
    const id=state.detail?.runningNodeId;
    if (!id) return;
    manuallySelectedDuringRun=!trackRunning.checked;
    selectNode(id);
    tree.querySelector('.test-row.selected')?.scrollIntoView({block:'nearest'});
  });
  contextMenu.addEventListener('click',event => {
    const action=event.target?.dataset?.action;
    if (action && !event.target.disabled) send(action === 'debug' ? 'debugTest' : 'viewDiff',{nodeId:selectedNodeId});
    closeMenus();
  });
  host.postMessage({action:'ready'});
}

function html(nonce) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
<style nonce="${nonce}">
body{margin:0;color:var(--vscode-foreground);background:var(--vscode-panel-background);font:var(--vscode-font-size) var(--vscode-font-family)}
header{display:flex;align-items:center;flex-wrap:wrap;gap:5px;padding:6px;border-block-end:1px solid var(--vscode-panel-border)}
button,select,summary{font:inherit;color:var(--vscode-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border,transparent);padding:3px 6px}
button,summary{cursor:pointer}button:disabled{opacity:.5;cursor:default}label{white-space:nowrap}[hidden]{display:none!important}
#test-history-wrap,#test-more{position:relative}#test-history-menu,#test-more-menu,#test-context-menu{background:var(--vscode-menu-background,var(--vscode-panel-background));color:var(--vscode-menu-foreground,var(--vscode-foreground));border:1px solid var(--vscode-menu-border,var(--vscode-panel-border));box-shadow:0 4px 14px var(--vscode-widget-shadow);z-index:5;padding:4px;min-width:190px}
#test-history-menu,#test-more-menu{position:absolute;inset-block-start:100%;inset-inline-start:0}#test-context-menu{position:fixed}#test-history-menu button,#test-context-menu button{display:block;width:100%;text-align:start;border:0;background:transparent}#test-history-menu button:hover,#test-context-menu button:hover,#test-history-menu button.selected{background:var(--vscode-list-hoverBackground)}#test-more-menu label{display:block;padding:4px}
main{display:grid;grid-template-columns:minmax(200px,36%) minmax(0,1fr);min-height:260px;height:calc(100vh - 82px)}
#test-tree{overflow:auto;border-inline-end:1px solid var(--vscode-panel-border)}.test-row{display:block;width:100%;text-align:start;border:0;background:transparent;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-block:4px}
.test-row:hover,.test-row.selected{background:var(--vscode-list-hoverBackground)}.test-row.selected{outline:1px solid var(--vscode-focusBorder)}
.test-row[data-status="failed"]{color:var(--vscode-errorForeground)}.test-row[data-status="passed"]{color:var(--vscode-testing-iconPassed)}
section{min-width:0;overflow:auto;padding:8px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size);margin:8px 0}
#test-failure{color:var(--vscode-errorForeground)}#test-summary{color:var(--vscode-descriptionForeground)}
@media(max-width:540px){main{grid-template-columns:1fr;grid-template-rows:minmax(120px,40%) 1fr}#test-tree{border-inline-end:0;border-block-end:1px solid var(--vscode-panel-border)}}
</style></head><body><header><span id="test-history-wrap"><button id="test-history" type="button" aria-label="Test History" aria-controls="test-history-menu" disabled>Test History</button><span id="test-history-menu" role="menu" hidden></span></span>
<button id="rerun-all" disabled>Rerun</button><button id="rerun-failed" disabled>Rerun Failed</button><button id="debug-test" disabled>Debug</button><button id="compare-failure" disabled>View assertEquals Difference</button><button id="go-to-test" disabled>Go to Test (F4)</button><button id="scroll-running" disabled>Scroll to Running Test</button>
<label><input type="checkbox" id="show-passed" checked>Passed</label><label><input type="checkbox" id="show-ignored" checked>Ignored</label>
<label>Sort <select id="test-sort"><option value="order">Declaration order</option><option value="name">Name</option><option value="duration">Duration</option></select></label>
<label><input type="checkbox" id="suites-first" checked>Suites first</label><details id="test-more"><summary>More</summary><span id="test-more-menu"><label><input type="checkbox" id="track-running" checked>Track Running Test</label></span></details><span id="test-summary" role="status"></span></header>
<main><nav id="test-tree" role="tree" aria-label="Test results"></nav><section aria-label="Test console"><pre id="test-failure"></pre><pre id="test-console" tabindex="0"></pre></section></main>
<span id="test-context-menu" role="menu" hidden><button type="button" role="menuitem" data-action="debug">Debug</button><button type="button" role="menuitem" data-action="diff">View assertEquals Difference</button></span>
<script nonce="${nonce}">(${testResultsClient.toString()})();</script></body></html>`;
}

function registerTestResultsView(vscode, testing) {
  const store = testing?.testResults;
  if (!store) throw Error('Java test result sessions are unavailable.');
  let view, selectedSessionId = null, followingLatest = true, timer, disposed = false, lastRunId = store.snapshot().selectedSessionId;
  const diffs = new Map();
  const subscriptions=[];
  const trusted=()=>{
    if (disposed) throw Error('The Java test results view is closed.');
    if (!vscode.workspace.isTrusted) throw Error('Trust the workspace before using Java test results.');
  };
  const current=()=>testing.snapshot();
  function publish() {
    if (!view || disposed) return;
    const snapshot=store.snapshot();
    if (followingLatest || !snapshot.sessions.some(item => item.id === selectedSessionId)) selectedSessionId=snapshot.selectedSessionId;
    void view.webview.postMessage({type:'rocketbrain-java-test-results',sessions:snapshot.sessions,
      detail:selectedSessionId ? store.detail(selectedSessionId) : null});
  }
  // The results share the Run window, and take a part of it only once there are some.
  async function show() {
    await vscode.commands.executeCommand('setContext',RESULTS_KEY,true);
    return vscode.commands.executeCommand(VIEW_ID+'.focus');
  }
  function schedule() {
    const newest=store.snapshot().selectedSessionId;
    if(newest && newest !== lastRunId){
      lastRunId=newest;
      followingLatest=true;
      selectedSessionId=newest;
      void Promise.resolve().then(show).catch(()=>{});
    }
    if (timer) return;
    timer=setTimeout(()=>{timer=undefined;publish();},100);
  }
  async function rerun(sessionId,kind,targetId,debug=false) {
    trusted();
    const run=store.detail(sessionId);
    if (!run || !['completed','cancelled','errored'].includes(run.state)) throw Error('Select a completed Java test run.');
    const targets=store.targets(sessionId,kind,targetId);
    if (!targets?.length) throw Error('This run has no matching rerunnable tests.');
    const snapshot=current();
    if (snapshot.state !== 'ready') throw Error('Refresh Java test discovery after source changes before rerunning results.');
    const known=new Map(snapshot.tests.map(item=>[item.nativeId,item]));
    if (kind !== 'all') for(const nativeId of targets) {
      const observed=known.get(nativeId);
      const node=run.nodes.find(item=>item.nativeId===nativeId);
      if(!observed || !node || observed.projectId!==node.projectId || observed.id!==node.testId ||
          (observed.className||'')!==node.className || (observed.methodName||'')!==node.methodName ||
          (observed.uri||'')!==node.uri) throw Error('The test selection changed. Discover tests again and review the new result.');
    }
    if (kind === 'all' && run.projects.some(item=>!snapshot.projects.some(currentProject=>currentProject.id===item.id &&
      currentProject.framework===item.framework))) throw Error('The test project changed. Discover tests again.');
    trusted();
    return testing.run({includeIds:targets,build:false,...(debug?{debug:true}:{})});
  }
  function diffSources(sessionId,targetId) {
    trusted();
    const node=store.getNode(sessionId,targetId);
    if (!node || node.kind !== 'test' || node.status !== 'failed' || !node.failure ||
        !(node.failure.expected || node.failure.actual)) throw Error('The selected failed test has no expected and actual values to compare.');
    const token=randomBytes(16).toString('hex');
    diffs.set(token,{expected:node.failure.expected,actual:node.failure.actual});
    while(diffs.size>MAX_OPEN_DIFFS)diffs.delete(diffs.keys().next().value);
    const source=side=>vscode.Uri.from({scheme:DIFF_SCHEME,path:`/${token}/${side}.txt`});
    return {expected:source('expected'),actual:source('actual'),label:node.label};
  }
  async function openDiff(sessionId,targetId) {
    const {expected,actual,label}=diffSources(sessionId,targetId);
    trusted();
    await vscode.commands.executeCommand('vscode.diff',expected,actual,`${label} · Expected ↔ Actual`,{preview:true});
    return {expected,actual};
  }
  async function navigate(sessionId,targetId) {
    trusted();
    const node=store.getNode(sessionId,targetId);
    if (!node) throw Error('The selected test result is no longer available.');
    const candidates=[...(node.failure?.frames || []),{uri:node.uri,line:node.line}];
    const target=candidates.find(item=>{
      if (!item.uri) return false;
      try {const uri=vscode.Uri.parse(item.uri);return uri.scheme==='file' && vscode.workspace.getWorkspaceFolder(uri);}catch{return false;}
    });
    if(!target) throw Error('The selected test has no source location in this workspace.');
    const uri=vscode.Uri.parse(target.uri),line=Number.isInteger(target.line)&&target.line>=0?target.line:0;
    const document=await vscode.workspace.openTextDocument(uri);
    trusted();
    if(!vscode.workspace.getWorkspaceFolder(uri)) throw Error('The test source left this workspace.');
    const position=new vscode.Position(line,0);
    return vscode.window.showTextDocument(document,{preview:true,selection:new vscode.Range(position,position)});
  }
  function onMessage(message) {
    const action=message?.action;
    if(action==='ready'){publish();return;}
    if(action==='selectSession'){
      if(!store.detail(message.sessionId)) return;
      selectedSessionId=message.sessionId;followingLatest=false;publish();return;
    }
    const run=()=>action==='rerunAll'?rerun(message.sessionId,'all'):
      action==='rerunFailed'?rerun(message.sessionId,'failed'):
      action==='debugTest'?rerun(message.sessionId,'one',message.nodeId,true):
      action==='viewDiff'?openDiff(message.sessionId,message.nodeId):
      action==='navigate'?navigate(message.sessionId,message.nodeId):Promise.resolve();
    void Promise.resolve().then(run).catch(problem=>vscode.window.showErrorMessage('Java Test Results: '+problem.message));
  }
  subscriptions.push(vscode.window.registerWebviewViewProvider(VIEW_ID,{
    resolveWebviewView(resolved) {
      view=resolved;
      view.webview.options={enableScripts:true};
      view.webview.html=html(randomBytes(16).toString('base64'));
      subscriptions.push(view.webview.onDidReceiveMessage(onMessage));
      publish();
    }
  }));
  subscriptions.push(store.subscribe(schedule));
  subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(DIFF_SCHEME,{
    provideTextDocumentContent(uri) {
      trusted();
      const match=/^\/([0-9a-f]{32})\/(expected|actual)\.txt$/.exec(uri.path);
      if(!match || uri.authority || uri.query || uri.fragment) throw Error('Open a comparison from Java Test Results.');
      const comparison=diffs.get(match[1]);
      if(!comparison)throw Error('This test result comparison is no longer available.');
      return comparison[match[2]];
    }
  }));
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.java.testing.showResults',show));
  return {publish,rerun,navigate,openDiff,dispose(){if(disposed)return;disposed=true;clearTimeout(timer);diffs.clear();
    for(const item of subscriptions)item.dispose();}};
}

module.exports={registerTestResultsView,VIEW_ID,DIFF_SCHEME,html};
