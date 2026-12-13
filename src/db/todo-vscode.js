'use strict';

const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { DEFAULT_PATTERNS, languageForFile, normalizePatterns, normalizeFilters, scanTodoText } = require('./todo-model');
const { matchesScope } = require('./scopes-model');

const VIEW_ID = 'rocketbrain.todo.view';
const CONTAINER_ID = 'rocketbrain-db-todo';
const MAX_FILES = 1500;
const MAX_SCANNED_FILES = 50000;
const MAX_DIRECTORIES = 2500;
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_RESULTS = 2000;
const MAX_DEPTH = 14;
const OMIT_DIRECTORIES = new Set(['.git', '.gradle', '.idea', 'node_modules', 'target', 'build', 'dist', '.next']);
const TABS = new Set(['project', 'current', 'scope']);

function normalizedSettings(vscode) {
  const settings = vscode.workspace.getConfiguration('rocketbrain.database');
  let patterns, filters, problem = '';
  try {
    patterns = normalizePatterns(settings.get('todoPatterns', DEFAULT_PATTERNS));
    filters = normalizeFilters(settings.get('todoFilters', []), patterns);
  } catch (error) {
    patterns = normalizePatterns(DEFAULT_PATTERNS);
    filters = [];
    problem = 'Saved TODO patterns or filters are invalid. Review Editor > TODO settings.';
  }
  return { patterns, filters, multiline: settings.get('todoMultiline', true) !== false, problem };
}

function safeRootId(uri) { return uri.toString(); }

async function projectRoots(vscode, defaultProject) {
  const roots = [], seen = new Set();
  const add = (uri, label) => {
    if (uri?.scheme !== 'file' || !uri.fsPath || seen.has(uri.fsPath.toLocaleLowerCase())) return;
    seen.add(uri.fsPath.toLocaleLowerCase());
    roots.push({ id: safeRootId(uri), uri, label });
  };
  for (const folder of vscode.workspace.workspaceFolders || []) add(folder.uri, folder.name);
  if (defaultProject) {
    const project = await defaultProject.read();
    for (const directory of project.attachedDirectories || []) {
      if (typeof directory === 'string') add(vscode.Uri.file(directory), path.basename(directory));
    }
  }
  return roots;
}

async function collectFiles(vscode, roots, { maxFiles = MAX_FILES,
  includeFile, maxScannedFiles = MAX_SCANNED_FILES } = {}) {
  const files = [], queue = roots.map(root => ({ uri: root.uri, rootId: root.id, depth: 0 }));
  const visited = new Set();
  let truncated = false, scannedFiles = 0;
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const entry = queue[cursor];
    const directoryId = entry.uri.fsPath.toLocaleLowerCase();
    if (visited.has(directoryId)) continue;
    visited.add(directoryId);
    let children;
    try { children = await vscode.workspace.fs.readDirectory(entry.uri); }
    catch { continue; }
    for (const [name, kind] of children.sort((left, right) => left[0].localeCompare(right[0]))) {
      if (kind & vscode.FileType.SymbolicLink) continue;
      const uri = vscode.Uri.joinPath(entry.uri, name);
      if (kind & vscode.FileType.Directory) {
        if (entry.depth < MAX_DEPTH && !OMIT_DIRECTORIES.has(name.toLocaleLowerCase())) {
          if (queue.length >= MAX_DIRECTORIES) { truncated = true; break; }
          queue.push({ uri, rootId: entry.rootId, depth: entry.depth + 1 });
        }
      } else if (kind & vscode.FileType.File) {
        if (++scannedFiles > maxScannedFiles) { truncated = true; break; }
        if (languageForFile(name) && (!includeFile || includeFile(uri, entry.rootId))) {
          files.push({ uri, rootId: entry.rootId });
          if (files.length >= maxFiles) { truncated = true; break; }
        }
      }
    }
    if (truncated) break;
  }
  return { files, truncated };
}

function webviewHtml(webview) {
  const nonce = randomBytes(16).toString('base64');
  return `<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<style nonce="${nonce}">
body{margin:0;color:var(--vscode-foreground);font:var(--vscode-font-size) var(--vscode-font-family);background:var(--vscode-sideBar-background)}
button,select{font:inherit;color:inherit;background:var(--vscode-input-background);border:1px solid var(--vscode-widget-border);border-radius:3px;padding:4px 7px}
button:hover{background:var(--vscode-list-hoverBackground)}button:focus-visible,select:focus-visible{outline:1px solid var(--vscode-focusBorder)}
.tabs,.toolbar{display:flex;align-items:center;gap:4px;padding:5px 8px;border-bottom:1px solid var(--vscode-panel-border);flex-wrap:wrap}
.tabs button[aria-selected="true"]{border-bottom:2px solid var(--vscode-focusBorder)}.toolbar select{max-width:190px}
#scope{display:none}#scope.visible{display:inline-block}#status{padding:5px 8px;color:var(--vscode-descriptionForeground)}
#rows{max-height:calc(100vh - 120px);overflow:auto}.row{display:flex;width:100%;align-items:flex-start;text-align:left;border:0;border-radius:0;background:none;gap:8px;padding:4px 8px}
.row[aria-selected="true"]{background:var(--vscode-list-activeSelectionBackground);color:var(--vscode-list-activeSelectionForeground)}
.row small{color:var(--vscode-descriptionForeground)}.row span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#preview{display:none;white-space:pre-wrap;border-top:1px solid var(--vscode-panel-border);padding:8px;max-height:30vh;overflow:auto}#preview.visible{display:block}
</style></head><body><div class="tabs" role="tablist" aria-label="TODO source">
<button data-tab="project" role="tab" aria-selected="true">Project</button><button data-tab="current" role="tab" aria-selected="false">Current File</button>
<button data-tab="scope" role="tab" aria-selected="false">Scope Based</button><select id="scope" aria-label="TODO scope"></select></div>
<div class="toolbar"><button id="previous" aria-label="Previous TODO">↑</button><button id="next" aria-label="Next TODO">↓</button>
<select id="filter" aria-label="Filter TODO Items"></select><button id="single" aria-pressed="false">Navigate with Single Click</button>
<button id="preview-toggle" aria-pressed="false">Preview Source</button><button id="refresh">Refresh</button><button id="settings">TODO Settings…</button></div>
<div id="status" role="status"></div><div id="rows" role="listbox" aria-label="TODO items"></div><div id="preview"></div>
<script nonce="${nonce}">
const vscode=acquireVsCodeApi(), rows=document.getElementById('rows'), status=document.getElementById('status');
const scope=document.getElementById('scope'), filter=document.getElementById('filter'), preview=document.getElementById('preview');
let items=[], selected=-1, single=false, showingPreview=false, tab='project';
function send(type,value){vscode.postMessage({type,value});}
function choose(index,navigate=false){if(index<0||index>=items.length)return;selected=index;
  for(const [i,row]of [...rows.children].entries())row.setAttribute('aria-selected',String(i===index));
  if(showingPreview){preview.textContent=items[index].preview;preview.classList.add('visible');}
  rows.children[index]?.scrollIntoView({block:'nearest'});
  if(navigate)send('navigate',index);
}
function render(message){items=message.items||[];selected=items.length?Math.min(Math.max(Number.isInteger(message.selected)?message.selected:selected,0),items.length-1):-1;
  tab=message.tab||'project';single=message.singleClick===true;showingPreview=message.preview===true;
  for(const button of document.querySelectorAll('[data-tab]'))button.setAttribute('aria-selected',String(button.dataset.tab===tab));
  scope.replaceChildren();for(const root of message.roots||[]){const option=document.createElement('option');option.value=root.id;option.textContent=root.label;scope.append(option)}
  scope.value=message.scopeId||'';scope.classList.toggle('visible',tab==='scope');
  filter.replaceChildren();for(const choice of [{name:'',label:'All TODO Items'},...(message.filters||[]).map(name=>({name,label:name}))]){
    const option=document.createElement('option');option.value=choice.name;option.textContent=choice.label;filter.append(option)}
  filter.value=message.filter||'';document.getElementById('single').setAttribute('aria-pressed',String(single));
  document.getElementById('preview-toggle').setAttribute('aria-pressed',String(showingPreview));
  status.textContent=message.status||'';rows.replaceChildren();
  for(const [index,item]of items.entries()){const row=document.createElement('button');row.type='button';row.className='row';row.setAttribute('role','option');
    row.setAttribute('aria-selected',String(index===selected));const icon=document.createElement('span');icon.textContent=item.icon==='warning'?'⚠':'•';
    const main=document.createElement('span');main.textContent=item.text;const detail=document.createElement('small');detail.textContent=item.location;
    row.append(icon,main,detail);row.addEventListener('click',()=>{choose(index,single);send('select',index)});row.addEventListener('dblclick',()=>choose(index,true));rows.append(row)}
  if(selected>=0)rows.children[selected]?.scrollIntoView({block:'nearest'});
  if(showingPreview&&selected>=0){preview.textContent=items[selected].preview;preview.classList.add('visible')}
  else{preview.textContent='';preview.classList.remove('visible')}
}
window.addEventListener('message',event=>{if(event.data?.type==='results')render(event.data)});
for(const button of document.querySelectorAll('[data-tab]'))button.addEventListener('click',()=>send('tab',button.dataset.tab));
scope.addEventListener('change',()=>send('scope',scope.value));filter.addEventListener('change',()=>send('filter',filter.value));
document.getElementById('previous').addEventListener('click',()=>send('previous'));
document.getElementById('next').addEventListener('click',()=>send('next'));
document.getElementById('single').addEventListener('click',()=>send('singleClick',!single));
document.getElementById('preview-toggle').addEventListener('click',()=>send('preview',!showingPreview));
document.getElementById('refresh').addEventListener('click',()=>send('refresh'));
document.getElementById('settings').addEventListener('click',()=>send('settings'));
document.addEventListener('keydown',event=>{if(event.key==='F4'){event.preventDefault();send('navigate',selected)}
  else if(event.ctrlKey&&event.altKey&&event.key==='ArrowDown'){event.preventDefault();send('next')}
  else if(event.ctrlKey&&event.altKey&&event.key==='ArrowUp'){event.preventDefault();send('previous')}});
send('ready');
</script></body></html>`;
}

function registerDataGripTodo(context, vscode, { defaultProject, fileScopes,
  getMode = () => 'datagrip', desktop = true } = {}) {
  let view, disposed = false, generation = 0, rows = [], roots = [];
  const savedScopeId = context.workspaceState?.get('rocketbrain.todo.selectedScope.v1');
  const state = { tab: 'project', scopeId: typeof savedScopeId === 'string' ? savedScopeId : undefined, filter: '', selected: -1,
    singleClick: false, preview: false, status: '' };
  const subscriptions = [];
  // IntelliJ IDEA and DataGrip both have the TODO tool window (orig-idea/todo-toolwindow-0281.png).
  const active = () => !disposed && ['datagrip', 'intellij'].includes(getMode());
  const openSettings = () => vscode.commands.executeCommand(desktop
    ? 'rocketbrain.desktop.settingsDialog' : 'workbench.action.openSettings',
  desktop ? { page: 'todo' } : 'rocketbrain.database.todoPatterns');
  const send = () => {
    if (!view || disposed) return;
    const shown = rows.map(row => ({ text: row.text, icon: row.icon,
      location: `${path.basename(row.uri.fsPath)}:${row.line}`, preview: row.preview }));
    void view.webview.postMessage({ type: 'results', items: shown, tab: state.tab,
      roots: [...roots.map(root => ({ id: root.id, label: root.label })),
        ...(fileScopes?.snapshot().scopes || []).map(scope => ({ id: scope.id, label: scope.name }))],
      scopeId: state.scopeId,
      filter: state.filter, filters: normalizedSettings(vscode).filters.map(row => row.name),
      selected: state.selected, singleClick: state.singleClick, preview: state.preview, status: state.status })
      .then(undefined, () => {});
  };
  const load = async () => {
    const revision = ++generation;
    if (!active()) { rows = []; state.status = ''; send(); return; }
    rows = []; state.selected = -1; state.status = 'Scanning TODO comments…'; send();
    try {
      const settings = normalizedSettings(vscode);
      // DataGrip's attached directories belong to its default project; IntelliJ IDEA scans the open project only.
      roots = await projectRoots(vscode, getMode() === 'datagrip' ? defaultProject : undefined);
      if (revision !== generation || disposed) return;
      const filter = settings.filters.find(row => row.name === state.filter);
      if (state.filter && !filter) state.filter = '';
      const filterPatternIds = filter && new Set(filter.patterns);
      let candidates = [], truncated = false;
      if (state.tab === 'current') {
        const document = vscode.window.activeTextEditor?.document;
        if (document && languageForFile(document.uri.fsPath || document.fileName)) {
          candidates = [{ uri: document.uri, text: document.getText(), rootId: undefined }];
        }
      } else {
        const selectedFileScope = state.tab === 'scope'
          ? fileScopes?.snapshot().scopes.find(scope => scope.id === state.scopeId) : undefined;
        if (state.tab === 'scope' && !selectedFileScope && !roots.some(root => root.id === state.scopeId)) {
          state.scopeId = roots[0]?.id;
        }
        const chosenRoots = state.tab === 'scope' && !selectedFileScope
          ? roots.filter(root => root.id === state.scopeId) : roots;
        const rootById = new Map(roots.map(root => [root.id, root]));
        const result = await collectFiles(vscode, chosenRoots, {
          includeFile: selectedFileScope ? (uri, rootId) => {
            const root = rootById.get(rootId);
            return Boolean(root && matchesScope(selectedFileScope, path.relative(root.uri.fsPath, uri.fsPath)));
          } : undefined
        });
        if (revision !== generation || disposed) return;
        truncated = result.truncated;
        candidates = result.files;
      }
      const next = [];
      for (const candidate of candidates) {
        if (revision !== generation || disposed) return;
        let text = candidate.text;
        if (text === undefined) {
          try {
            const stat = await vscode.workspace.fs.stat(candidate.uri);
            if (stat.size > MAX_FILE_BYTES) continue;
            const bytes = await vscode.workspace.fs.readFile(candidate.uri);
            if (bytes.length > MAX_FILE_BYTES || bytes.includes(0)) continue;
            text = new TextDecoder().decode(bytes);
          } catch { continue; }
        }
        const sourceLines = text.split(/\r?\n/);
        for (const item of scanTodoText(text, candidate.uri.fsPath, settings.patterns,
          { multiline: settings.multiline, filterPatternIds })) {
          next.push({ ...item, uri: candidate.uri,
            preview: String(sourceLines[item.line - 1] || '').slice(0, 500) });
          if (next.length >= MAX_RESULTS) { truncated = true; break; }
        }
        if (next.length >= MAX_RESULTS) break;
      }
      if (revision !== generation || disposed) return;
      rows = next.sort((a, b) => a.uri.toString().localeCompare(b.uri.toString()) ||
        a.line - b.line || a.column - b.column);
      state.selected = rows.length ? Math.min(Math.max(state.selected, 0), rows.length - 1) : -1;
      state.status = `${rows.length} TODO item${rows.length === 1 ? '' : 's'}` +
        (truncated ? ' · Scanning limited by file, directory or result budget' : '') +
        (settings.problem ? ` · ${settings.problem}` : '');
      send();
    } catch {
      if (revision !== generation || disposed) return;
      rows = []; state.selected = -1; state.status = 'TODO scan could not read project files.'; send();
    }
  };
  const navigate = async index => {
    if (!active() || !Number.isSafeInteger(index) || index < 0 || index >= rows.length) return;
    const row = rows[index];
    try {
      const activeDocument = vscode.window.activeTextEditor?.document;
      const document = activeDocument?.uri.toString() === row.uri.toString()
        ? activeDocument : await vscode.workspace.openTextDocument(row.uri);
      if (!active()) return;
      const settings = normalizedSettings(vscode);
      const found = scanTodoText(document.getText(), row.uri.fsPath, settings.patterns,
        { multiline: settings.multiline }).some(item => item.line === row.line &&
          item.column === row.column && item.patternId === row.patternId && item.text === row.text);
      if (!found) { state.status = 'This TODO changed. Refresh to locate it again.'; send(); return; }
      const editor = await vscode.window.showTextDocument(document, { preview: false });
      const position = new vscode.Position(row.line - 1, row.column - 1);
      editor.selection = new vscode.Selection(position, position);
      editor.revealRange?.(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
      state.selected = index; send();
    } catch { state.status = 'This TODO file could not be opened.'; send(); }
  };
  const step = offset => {
    if (!rows.length) return;
    state.selected = (state.selected + offset + rows.length) % rows.length;
    send();
    void navigate(state.selected);
  };
  const handleMessage = async message => {
    if (!active() || !message || typeof message !== 'object') return;
    switch (message.type) {
      case 'ready': case 'refresh': await load(); break;
      case 'tab': if (TABS.has(message.value)) { state.tab = message.value; state.selected = -1; await load(); } break;
      case 'scope': if (roots.some(root => root.id === message.value) ||
        fileScopes?.snapshot().scopes.some(scope => scope.id === message.value)) {
        state.scopeId = message.value; state.selected = -1; await load();
        void context.workspaceState?.update('rocketbrain.todo.selectedScope.v1', state.scopeId)
          ?.then(undefined, () => {});
      } break;
      case 'filter': if (message.value === '' || normalizedSettings(vscode).filters.some(row => row.name === message.value)) {
        state.filter = message.value; state.selected = -1; await load();
      } break;
      case 'singleClick': state.singleClick = message.value === true; send(); break;
      case 'preview': state.preview = message.value === true; send(); break;
      case 'next': step(1); break;
      case 'previous': step(-1); break;
      case 'select': if (Number.isSafeInteger(message.value) && message.value >= 0 && message.value < rows.length) {
        state.selected = message.value; send();
      } break;
      case 'navigate': await navigate(message.value); break;
      case 'settings': await openSettings(); break;
    }
  };
  subscriptions.push(vscode.window.registerWebviewViewProvider(VIEW_ID, {
    resolveWebviewView(resolved) {
      view = resolved;
      resolved.webview.options = { enableScripts: true };
      resolved.webview.html = webviewHtml(resolved.webview);
      subscriptions.push(resolved.webview.onDidReceiveMessage(message => { void handleMessage(message); }));
      subscriptions.push(resolved.onDidDispose?.(() => { if (view === resolved) view = undefined; }) || { dispose() {} });
      subscriptions.push(resolved.onDidChangeVisibility?.(() => {
        if (view === resolved && resolved.visible) void load();
      }) || { dispose() {} });
    }
  }, { webviewOptions: { retainContextWhenHidden: true } }));
  const register = (name, run) => subscriptions.push(vscode.commands.registerCommand('rocketbrain.todo.' + name, run));
  register('open', async () => {
    if (!active()) return;
    await vscode.commands.executeCommand('workbench.view.extension.' + CONTAINER_ID);
    view?.show?.(false);
    await load();
  });
  register('refresh', () => load());
  register('next', () => step(1));
  register('previous', () => step(-1));
  register('settings', () => active() ? openSettings() : undefined);
  subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
    if (event.affectsConfiguration('rocketbrain.database.todoPatterns') ||
        event.affectsConfiguration('rocketbrain.database.todoFilters') ||
        event.affectsConfiguration('rocketbrain.database.todoMultiline')) void load();
  }));
  subscriptions.push(vscode.window.onDidChangeActiveTextEditor?.(() => {
    if (state.tab === 'current') void load();
  }) || { dispose() {} });
  if (defaultProject?.onDidChange) subscriptions.push(defaultProject.onDidChange(() => {
    if (view?.visible) void load();
  }));
  if (fileScopes?.onDidChange) subscriptions.push(fileScopes.onDidChange(() => {
    if (view?.visible) void load();
  }));
  subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders?.(() => {
    if (view?.visible) void load();
  }) || { dispose() {} });
  subscriptions.push(vscode.workspace.onDidSaveTextDocument?.(() => { if (view?.visible) void load(); }) || { dispose() {} });
  const result = { refresh: load, dispose() { disposed = true; generation++; for (const item of subscriptions) item?.dispose?.(); } };
  context.subscriptions.push(result);
  return result;
}

module.exports = { VIEW_ID, CONTAINER_ID, projectRoots, collectFiles, normalizedSettings,
  registerDataGripTodo };
