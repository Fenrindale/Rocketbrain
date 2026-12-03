'use strict';

function debugToolClient() {
  const host = acquireVsCodeApi();
  const $ = id => document.getElementById(id);
  let state = {sessions:[]};
  let tab = 'console';
  const send = (action, extra = {}) => host.postMessage({action,...extra});
  const make = (tag, text, className) => {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const current = () => state.sessions.find(row => row.id === state.selectedId);
  function button(text, action, extra, disabled = false) {
    const element = make('button',text);
    element.type = 'button';
    element.disabled = disabled;
    element.addEventListener('click',() => send(action,extra));
    return element;
  }
  function renderSessions() {
    const target = $('debug-sessions');
    target.replaceChildren(...state.sessions.map(session => {
      const item = button(`${session.label} · ${session.state}`,'selectSession',{id:session.id});
      item.setAttribute('role','tab');
      item.setAttribute('aria-selected',String(session.id === state.selectedId));
      return item;
    }));
  }
  function renderFrames(session) {
    const target = $('debug-frames');
    target.replaceChildren();
    if (!session || session.state !== 'paused') return target.append(make('p','Pause a Java session to inspect frames.'));
    if (!session.frames.length) return target.append(make('p','No stack frames are available for this thread.'));
    for (const frame of session.frames) {
      const item = button(`${frame.name}${frame.line ? ` · ${frame.line}` : ''}`,
        'selectFrame',{id:session.id,generation:session.generation,revision:session.revision,frameId:frame.id});
      item.className = 'frame-row';
      item.setAttribute('aria-current',String(frame.id === session.frameId));
      target.append(item);
    }
  }
  function renderVariables(session) {
    const target = $('debug-variables');
    target.replaceChildren();
    if (!session || session.state !== 'paused') return target.append(make('p','Variables appear when a Java frame is selected.'));
    if (!session.variables.length) return target.append(make('p','No variables were returned for this frame.'));
    for (const variable of session.variables) {
      const row = make('div','', 'value-row');
      row.append(make('span',variable.name,'value-name'),make('span',variable.value,'value-value'));
      if (variable.type) row.append(make('small',variable.type,'value-type'));
      target.append(row);
    }
  }
  function renderWatches(session) {
    const target = $('debug-watches');
    target.replaceChildren();
    for (const watch of session?.watches || []) {
      const row = make('div','', 'watch-row');
      row.append(make('span',watch.expression,'watch-expression'));
      if (watch.result) {
        const value = make('span',watch.result.error || watch.result.value,
          watch.result.error ? 'watch-value watch-error' : 'watch-value');
        if (watch.result.error) value.setAttribute('aria-label',`Watch error: ${watch.result.error}`);
        row.append(value);
      } else if (session.state === 'paused') row.append(make('span',
        session.frameId ? 'Evaluating…' : 'Waiting for frame…','watch-value'));
      row.append(button('Evaluate','evaluateWatch',{id:session.id,generation:session.generation,
        revision:session.revision,watchId:watch.id},session.state !== 'paused' || session.reason === 'pause'));
      row.append(button('Remove','removeWatch',{id:session.id,watchId:watch.id}));
      target.append(row);
    }
    if (!session?.watches.length) target.append(make('p','Add a watch to evaluate it explicitly while paused.'));
    $('debug-add-watch').disabled = !session;
    $('debug-watch-expression').disabled = !session;
  }
  function renderLower(session) {
    for (const name of ['console','threads','memory']) {
      $('debug-tab-'+name).setAttribute('aria-selected',String(tab === name));
      $('debug-pane-'+name).hidden = tab !== name;
    }
    $('debug-console').textContent = session?.output || '';
    const target = $('debug-threads');
    target.replaceChildren();
    if (session?.state !== 'paused') target.append(make('p','Threads are available while the session is paused.'));
    else for (const thread of session.threads) {
      const item = button(thread.name || `Thread ${thread.id}`,'selectThread',{
        id:session.id,generation:session.generation,revision:session.revision,threadId:thread.id});
      item.setAttribute('aria-current',String(thread.id === session.threadId));
      target.append(item);
    }
    $('debug-memory').textContent = 'Heap object counts are unavailable from the current Java debug adapter.';
  }
  function render() {
    const session = current();
    renderSessions();
    $('debug-status').textContent = session ? `${session.label} · ${session.state}${session.reason ? ` · ${session.reason}` : ''}` :
      'Start a Java debug session.';
    $('debug-error').textContent = session?.failure || '';
    for (const action of ['continue','pause','stepOver','stepInto','stepOut','evaluate','stop']) {
      const item = $('debug-'+action);
      item.disabled = !session || !state.nativeSessionMatches ||
        (action === 'pause' ? session.state !== 'running' :
          action === 'stop' ? session.state === 'terminated' : session.state !== 'paused');
    }
    renderFrames(session);
    renderVariables(session);
    renderWatches(session);
    renderLower(session);
  }
  for (const name of ['console','threads','memory']) $('debug-tab-'+name).onclick = () => { tab = name; renderLower(current()); };
  for (const action of ['continue','pause','stepOver','stepInto','stepOut','evaluate','stop']) {
    $('debug-'+action).onclick = () => {
      const session = current();
      if (session) send(action,{id:session.id,generation:session.generation,revision:session.revision});
    };
  }
  $('debug-add-watch').onclick = () => {
    const session = current(), expression = $('debug-watch-expression').value;
    if (!session || !expression.trim()) return;
    send('addWatch',{id:session.id,expression});
    $('debug-watch-expression').value = '';
  };
  $('debug-refresh').onclick = () => send('refresh');
  window.addEventListener('message', event => {
    if (event.data?.type !== 'java-debug-tool-state') return;
    state = event.data;
    render();
  });
  send('ready');
}

function debugToolHtml(nonce) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
<style nonce="${nonce}">
body{margin:0;color:var(--vscode-foreground);background:var(--vscode-panel-background);font:var(--vscode-font-size) var(--vscode-font-family)}
header{border-bottom:1px solid var(--vscode-panel-border);padding:6px 9px}#debug-sessions{display:flex;gap:3px;overflow:auto}
button,input{font:inherit;color:var(--vscode-foreground);background:var(--vscode-button-secondaryBackground);border:1px solid var(--vscode-button-border,transparent);padding:3px 7px}
button{cursor:pointer}button:disabled{opacity:.5;cursor:default}button[aria-selected=true],button[aria-current=true]{border-bottom:2px solid var(--vscode-focusBorder)}
#debug-controls{display:flex;gap:3px;flex-wrap:wrap;padding:5px 9px;border-bottom:1px solid var(--vscode-panel-border)}
#debug-status,#debug-error{font-size:11px;color:var(--vscode-descriptionForeground);padding:4px 9px}#debug-error{color:var(--vscode-errorForeground)}
main{display:grid;grid-template-columns:minmax(180px,38%) minmax(180px,1fr);grid-template-rows:minmax(150px,1fr) minmax(120px,40%);height:calc(100vh - 127px);min-height:300px}
section{min-width:0;min-height:0;overflow:auto;border-right:1px solid var(--vscode-panel-border);border-bottom:1px solid var(--vscode-panel-border);padding:7px 9px}
h2{font-size:11px;text-transform:uppercase;margin:0 0 5px;color:var(--vscode-descriptionForeground)}
#debug-frames .frame-row,#debug-threads button{display:block;width:100%;text-align:left;background:transparent;border:0;margin:1px 0}
.value-row,.watch-row{display:grid;grid-template-columns:minmax(80px,35%) minmax(80px,1fr) auto;gap:4px;margin:2px 0;overflow-wrap:anywhere}
.value-type{color:var(--vscode-descriptionForeground)}.watch-row{grid-template-columns:minmax(80px,40%) minmax(80px,1fr) auto auto}
.watch-error{color:var(--vscode-errorForeground)}
#debug-watch-entry{display:flex;gap:4px;margin:6px 0}#debug-watch-expression{min-width:0;flex:1;background:var(--vscode-input-background);color:var(--vscode-input-foreground)}
#debug-lower{grid-column:1 / -1;display:flex;flex-direction:column}#debug-lower nav{display:flex;gap:3px}
#debug-lower [role=tabpanel]{flex:1;min-height:0;overflow:auto}#debug-console{white-space:pre-wrap;overflow-wrap:anywhere;font-family:var(--vscode-editor-font-family);margin:0}
@media(max-width:650px){main{grid-template-columns:1fr;grid-template-rows:160px 180px minmax(120px,1fr)}#debug-lower{grid-column:1}}
</style></head><body><header><div id="debug-sessions" role="tablist" aria-label="Debug sessions"></div></header>
<div id="debug-controls" aria-label="Debugger controls">
<button id="debug-continue" disabled>Resume</button><button id="debug-pause" disabled>Pause</button>
<button id="debug-stepOver" disabled>Step Over</button><button id="debug-stepInto" disabled>Step Into</button><button id="debug-stepOut" disabled>Step Out</button>
<button id="debug-evaluate" disabled>Evaluate</button><button id="debug-stop" disabled>Stop</button><button id="debug-refresh">Refresh</button></div>
<div id="debug-status" role="status">Start a Java debug session.</div><div id="debug-error" role="alert"></div>
<main><section id="debug-frames-pane" aria-label="Frames"><h2>Frames</h2><div id="debug-frames"></div></section>
<section id="debug-values-pane" aria-label="Variables and Watches"><h2>Variables</h2><div id="debug-variables"></div>
<h2>Watches</h2><div id="debug-watches"></div><div id="debug-watch-entry"><input id="debug-watch-expression" aria-label="Watch expression" maxlength="1024" disabled><button id="debug-add-watch" disabled>Add</button></div></section>
<section id="debug-lower" aria-label="Debugger output"><nav role="tablist" aria-label="Debugger tabs">
<button id="debug-tab-console" role="tab" aria-selected="true">Console</button><button id="debug-tab-threads" role="tab">Threads</button><button id="debug-tab-memory" role="tab">Memory</button></nav>
<div id="debug-pane-console" role="tabpanel"><pre id="debug-console" aria-label="Debug console output"></pre></div>
<div id="debug-pane-threads" role="tabpanel" hidden><div id="debug-threads"></div></div>
<div id="debug-pane-memory" role="tabpanel" hidden><p id="debug-memory"></p></div></section></main>
<script nonce="${nonce}">(${debugToolClient.toString()})();</script></body></html>`;
}

module.exports = {debugToolHtml};
