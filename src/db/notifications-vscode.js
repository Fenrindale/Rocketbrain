'use strict';

const { randomBytes } = require('node:crypto');

const VIEW_ID = 'rocketbrain.db.notifications';

// A message with links of our own comes in parts; a part that is an object is a link.
function linked(parts) {
  if (!Array.isArray(parts) || parts.length > 20 || !parts.every(part => typeof (part?.label ?? part) === 'string')) return {};
  return { parts: parts.map(part => typeof part === 'string' ? part.slice(0, 1000) : { label: part.label.slice(0, 200) }) };
}

function normalizeSnapshot(value) {
  if (!value || value.available !== true || !Array.isArray(value.notifications)) {
    return { available: false, notifications: [] };
  }
  return { available: true, notifications: value.notifications.slice(0, 200).flatMap(item => {
    if (!Number.isSafeInteger(item?.id) || item.id < 1 ||
        typeof item.message !== 'string' || typeof item.source !== 'string' ||
        !Number.isInteger(item.severity)) return [];
    return [{ id: item.id, severity: item.severity, message: item.message.slice(0, 1000),
      source: item.source.slice(0, 120), ...linked(item.parts) }];
  }) };
}

function html(nonce) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'"><style nonce="${nonce}">
    body{margin:0;color:var(--vscode-editor-foreground);background:var(--vscode-panel-background,var(--vscode-editor-background));font:var(--vscode-font-size) var(--vscode-font-family)}
    header{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--vscode-panel-border)}
    h2{font-size:1em;margin:0;flex:1}button{border:0;border-radius:3px;padding:4px 8px;background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);cursor:pointer}
    button:hover{background:var(--vscode-button-secondaryHoverBackground)}button:focus-visible{outline:1px solid var(--vscode-focusBorder)}
    main{overflow:auto;padding:8px 12px}h3{font-size:1em;margin:10px 0}.item{display:flex;gap:10px;align-items:flex-start;padding:8px 2px;border-bottom:1px solid var(--vscode-panel-border)}
    .item p{margin:4px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}.item .body{flex:1}a{color:var(--vscode-textLink-foreground);text-decoration:none}a:hover{text-decoration:underline}.muted{color:var(--vscode-descriptionForeground)}.error{color:var(--vscode-errorForeground)}
  </style></head><body><header><h2>Notifications</h2><button data-action="settings">Settings</button><button data-action="clear-all">Clear All</button></header><main><h3>Timeline</h3><div id="list" role="list"></div></main><script nonce="${nonce}">
    const vscode=acquireVsCodeApi();const list=document.getElementById('list');
    document.addEventListener('click',event=>{const button=event.target.closest('[data-action]');if(!button)return;event.preventDefault();vscode.postMessage({action:button.dataset.action,id:Number(button.dataset.id),index:Number(button.dataset.index)});});
    window.addEventListener('message',event=>{const state=event.data;if(!state||state.type!=='snapshot')return;list.replaceChildren();
      if(!state.available||!state.notifications.length){const empty=document.createElement('p');empty.className='muted';empty.textContent=state.available?'No notifications.':'Notifications are unavailable in this session.';list.append(empty);return;}
      for(const item of state.notifications){const row=document.createElement('div');row.className='item';row.setAttribute('role','listitem');
        const body=document.createElement('div');body.className='body';const source=document.createElement('strong');source.textContent=item.source||(item.severity===3?'Error':'Event');if(item.severity===3)source.className='error';
        const message=document.createElement('p');if(item.parts)item.parts.forEach((part,index)=>{if(typeof part==='string'){message.append(part);return;}const link=document.createElement('a');link.href='#';link.textContent=part.label;link.dataset.action='link';link.dataset.id=String(item.id);link.dataset.index=String(index);message.append(link);});else message.textContent=item.message;body.append(source,message);const clear=document.createElement('button');clear.textContent='Clear';clear.dataset.action='clear';clear.dataset.id=String(item.id);clear.setAttribute('aria-label','Clear notification: '+item.message.slice(0,80));row.append(body,clear);list.append(row);}
    });vscode.postMessage({action:'ready'});
  </script></body></html>`;
}

function registerDatabaseNotifications(vscode) {
  let view, timer, disposed = false, refreshing = false, lastSnapshot = '';
  const disposables = [];
  async function refresh() {
    if (disposed || !view?.visible || refreshing) return;
    refreshing = true;
    let snapshot;
    try { snapshot = normalizeSnapshot(await vscode.commands.executeCommand('rocketbrain.desktop.notificationsSnapshot')); }
    catch { snapshot = { available: false, notifications: [] }; }
    finally { refreshing = false; }
    if (disposed || !view?.visible) return;
    const serialized = JSON.stringify(snapshot);
    if (serialized !== lastSnapshot) {
      lastSnapshot = serialized;
      try { await view.webview.postMessage({ type: 'snapshot', ...snapshot }); }
      catch { lastSnapshot = ''; }
    }
  }
  function stop() { if (timer) clearInterval(timer); timer = undefined; }
  function start() { stop(); lastSnapshot = ''; void refresh(); timer = setInterval(() => { void refresh(); }, 1000); }
  if (vscode.window.registerWebviewViewProvider) disposables.push(vscode.window.registerWebviewViewProvider(VIEW_ID, {
    resolveWebviewView(value) {
      view = value;
      value.webview.options = { enableScripts: true, enableCommandUris: false, localResourceRoots: [] };
      value.webview.html = html(randomBytes(16).toString('base64'));
      disposables.push(value.webview.onDidReceiveMessage(async message => {
        if (disposed || !message || typeof message.action !== 'string') return;
        try {
          if (message.action === 'ready') {
            lastSnapshot = '';
            void refresh();
            return;
          } else if (message.action === 'clear' && Number.isSafeInteger(message.id) && message.id > 0) {
            await vscode.commands.executeCommand('rocketbrain.desktop.notificationClearOne', message.id);
          } else if (message.action === 'link' && Number.isSafeInteger(message.id) && message.id > 0 && Number.isSafeInteger(message.index)) {
            await vscode.commands.executeCommand('rocketbrain.desktop.notificationLink', message.id, message.index);
            return;
          } else if (message.action === 'clear-all') {
            await vscode.commands.executeCommand('rocketbrain.desktop.notificationsClearAll');
          } else if (message.action === 'settings') {
            await vscode.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'notifications' });
          } else return;
          if (message.action !== 'settings') void refresh();
        } catch { /* The snapshot will show the current state on the next refresh. */ }
      }));
      disposables.push(value.onDidChangeVisibility(() => value.visible ? start() : stop()));
      disposables.push(value.onDidDispose(() => { stop(); if (view === value) view = undefined; }));
      if (value.visible) start();
    }
  }));
  disposables.push(vscode.commands.registerCommand('rocketbrain.db.notifications.open', async () => {
    await vscode.commands.executeCommand(VIEW_ID + '.focus');
    return true;
  }));
  return { dispose() { disposed = true; stop(); for (const item of disposables.splice(0)) item?.dispose?.(); } };
}

module.exports = { registerDatabaseNotifications, normalizeSnapshot };
