'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { inside, supportedPath } = require('./changelist-git');
const model = require('./git-tool-window-model');

// The Commit tool window. The Git tool window with the log is in git-window-vscode.js.
const VIEW = 'rocketbrain.gitCommit';
const COMMANDS = Object.freeze({ showCommit: 'rocketbrain.vcs.commit.show', refreshCommit: 'rocketbrain.vcs.commit.refresh' });
const safe = value => String(value ?? '').replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

function commonHeader(repos, selected) {
  const options = repos.map(repo => `<option value="${safe(repo.key)}"${repo.key === selected?.key ? ' selected' : ''}>${
    safe(path.basename(repo.root))}</option>`).join('');
  return `<header><strong>Commit</strong><label>Repository <select id="repository">${
    options || '<option value="">No local Git repository</option>'}</select></label><button data-action="refresh">Refresh</button></header>`;
}

function changeList(title, entries, kind, visible) {
  if (!visible) return '';
  return `<section class="changes"><h2>${title} <small>${entries.length}</small></h2>${entries.length ?
    `<ul>${entries.map(item => `<li data-file="${safe(item.path)}" data-kind="${kind}"><span class="file">${
      safe(item.path)}</span><span class="state">${safe(item.statuses.join(' · '))}</span><button data-action="changeDiff" data-file="${
      safe(item.path)}" data-kind="${kind}">Diff</button><button data-action="${kind === 'staged' ? 'unstage' : 'stage'}" data-file="${
        safe(item.path)}">${kind === 'staged' ? 'Unstage' : 'Stage'}</button></li>`).join('')}</ul>` :
    '<p class="empty">No files here.</p>'}</section>`;
}

// Settings > Version Control > Commit: Limit body line (git.inputValidation, git.inputValidationLength) and Limit subject line
// (git.inputValidationSubjectLength), the same checks as the Source Control input. Without a limit of its own the first line follows
// the body limit.
function commitLimits(vscode) {
  const git = vscode.workspace.getConfiguration?.('git');
  const whole = value => Number.isInteger(value) && value > 0 ? value : null;
  return { on: git?.get('inputValidation') === true, body: whole(git?.get('inputValidationLength')) ?? 72,
    subject: whole(git?.get('inputValidationSubjectLength')) };
}
// The lines of a commit message that go past their limit, as the note under the message tells them.
function overLimits(message, limits) {
  if (!limits?.on) return [];
  return String(message).split(/\r?\n/).flatMap((line, index) => {
    const limit = index === 0 ? limits.subject ?? limits.body : limits.body;
    return line.length > limit ? [{ line: index + 1, over: line.length - limit, limit }] : [];
  });
}
function limitText(found) {
  if (!found.length) return '';
  const shown = found.slice(0, 3).map(item => `Line ${item.line} is ${item.over} ${item.over === 1 ? 'character' : 'characters'} past ${item.limit}`);
  return shown.join(' · ') + (found.length > 3 ? ` · ${found.length - 3} more` : '');
}

function commitBody(snapshot, options, draft, limits = { on: false, body: 72, subject: null }) {
  if (!snapshot) return '<p class="empty">Open a trusted local Git workspace to inspect changes.</p>';
  return `<div class="commit-layout"><div class="change-pane"><details class="options"><summary>Options</summary><label><input type="checkbox" id="showStaged"${
    options.showStaged ? ' checked' : ''}> Show staged files</label><label><input type="checkbox" id="showUnstaged"${
    options.showUnstaged ? ' checked' : ''}> Show unstaged files</label><label>Double click <select id="openMode"><option value="diff"${
      options.openMode === 'diff' ? ' selected' : ''}>Diff</option><option value="source"${options.openMode === 'source' ? ' selected' : ''}>Source</option></select></label></details>${
      changeList('Staged', snapshot.staged, 'staged', options.showStaged)}${
      changeList('Unstaged and Unversioned', snapshot.unstaged, 'unstaged', options.showUnstaged)}${
      snapshot.omitted ? `<p class="notice">${snapshot.omitted} unsupported paths were omitted.</p>` : ''}</div><div class="commit-pane"><h2>Commit Changes</h2><small>${
        safe(snapshot.branch || 'Detached HEAD')} · ${snapshot.staged.length} staged files</small><label for="message">Commit message</label><textarea id="message" placeholder="Describe your change">${
          safe(draft)}</textarea><p class="limit" id="messageLimit" role="status" data-on="${limits.on ? 1 : 0}" data-body="${
            limits.body}" data-subject="${limits.subject ?? ''}">${safe(limitText(overLimits(draft, limits)))}</p><p class="hint">Git checks the staged diff and runs the repository's commit hooks.</p><button data-action="commitStaged" class="primary"${
            snapshot.canCommit ? '' : ' disabled'}>Commit</button></div></div>`;
}

function page(repos, selected, snapshot, options, draft, error, nonce, limits = undefined) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
    :root{color-scheme:dark light}*{box-sizing:border-box}body{font:12px var(--vscode-font-family,Segoe UI,sans-serif);color:var(--vscode-foreground);background:var(--vscode-editor-background);margin:0;min-width:300px}button,select,textarea,input{font:inherit;color:inherit}button,select,input,textarea{border:1px solid var(--vscode-input-border,transparent);background:var(--vscode-button-secondaryBackground,var(--vscode-editorWidget-background));border-radius:3px;padding:5px 8px}button{cursor:pointer}button:hover{background:var(--vscode-list-hoverBackground)}button.selected{background:var(--vscode-list-activeSelectionBackground);color:var(--vscode-list-activeSelectionForeground)}button.primary{background:var(--vscode-button-background);color:var(--vscode-button-foreground)}button:disabled{opacity:.5;cursor:default}header{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid var(--vscode-panel-border);min-height:42px}header strong{font-size:13px;margin-right:auto}header label{display:flex;gap:5px;align-items:center}header select{max-width:220px}.error{color:var(--vscode-errorForeground);padding:8px;border-bottom:1px solid var(--vscode-panel-border)}h2,h3{font-size:12px;margin:0;padding:9px 8px;border-bottom:1px solid var(--vscode-panel-border)}h2 small{font-weight:normal}.empty,.notice,.hint{opacity:.72;padding:8px;line-height:1.4}.limit{margin:4px 0 0;color:var(--vscode-editorWarning-foreground,#cca700);line-height:1.4}.limit:empty{display:none}.changes ul{list-style:none;padding:0;margin:0}.commit-layout{display:grid;grid-template-columns:minmax(240px,1fr) minmax(260px,36%);height:calc(100vh - 43px);min-height:220px}.change-pane{overflow:auto;border-right:1px solid var(--vscode-panel-border)}.changes li{display:flex;align-items:center;gap:5px;padding:4px 7px;border-bottom:1px solid var(--vscode-panel-border)}.changes li:hover{background:var(--vscode-list-hoverBackground)}.changes .file{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.changes .state{opacity:.6}.options{padding:8px;border-bottom:1px solid var(--vscode-panel-border)}.options label{display:block;padding:4px 0}.commit-pane{padding:10px;display:flex;flex-direction:column;gap:9px}.commit-pane h2{padding:0;border:0;font-size:14px}.commit-pane small{opacity:.65}.commit-pane textarea{resize:vertical;min-height:110px;background:var(--vscode-input-background);border:1px solid var(--vscode-input-border);padding:7px}.commit-pane .primary{align-self:flex-start}.hint{padding:0;margin:0}@media(max-width:650px){.commit-layout{grid-template-columns:1fr}.commit-pane{border-top:1px solid var(--vscode-panel-border)}}
    </style></head><body>${commonHeader(repos, selected)}${error ? `<div class="error" role="alert">${safe(error)}</div>` : ''}${commitBody(snapshot, options, draft, limits)}<script nonce="${nonce}">
    const api=acquireVsCodeApi();const send=(action,extra={})=>api.postMessage({action,...extra});
    document.addEventListener('click',event=>{const target=event.target.closest('[data-action]');if(!target)return;send(target.dataset.action,{file:target.dataset.file,kind:target.dataset.kind,message:document.getElementById('message')?.value})});
    document.addEventListener('dblclick',event=>{const item=event.target.closest('[data-file][data-kind]');if(item)send('openChanged',{file:item.dataset.file,kind:item.dataset.kind})});
    document.getElementById('repository')?.addEventListener('change',event=>send('repository',{key:event.target.value}));
    const limitNote=document.getElementById('messageLimit');const overLimits=${overLimits.toString()};const limitText=${limitText.toString()};
    const limits=limitNote&&{on:limitNote.dataset.on==='1',body:Number(limitNote.dataset.body),subject:limitNote.dataset.subject?Number(limitNote.dataset.subject):null};
    document.getElementById('message')?.addEventListener('input',event=>{send('draft',{message:event.target.value});if(limitNote)limitNote.textContent=limitText(overLimits(event.target.value,limits))});
    for(const id of ['showStaged','showUnstaged','openMode'])document.getElementById(id)?.addEventListener('change',event=>send('options',{key:id,value:id==='openMode'?event.target.value:event.target.checked}));
    </script></body></html>`;
}

// onMappingsChanged: the Git tool window reads the same folders.
function registerGitToolWindows(context, vscode, { getMode = () => 'intellij', getMappedGitRoots = () => null, onMappingsChanged = () => {} } = {}) {
  let disposed = false, repositories = [], selectedKey, changes = null, draft = '', error = null, view, generation = 0;
  const subscriptions = [];
  const saved = context.workspaceState?.get('rocketbrain.gitToolWindows.options') || {};
  const options = { showStaged: saved.showStaged !== false, showUnstaged: saved.showUnstaged !== false,
    openMode: saved.openMode === 'source' ? 'source' : 'diff' };
  const trusted = () => !disposed && vscode.workspace.isTrusted;
  const selected = () => repositories.find(item => item.key === selectedKey);

  async function refreshRepositories() {
    if (!trusted()) { repositories = []; selectedKey = undefined; return null; }
    repositories = await model.workspaceRepositories(vscode.workspace.workspaceFolders || [],
      getMode() === 'intellij' ? getMappedGitRoots() : null);
    if (!repositories.some(item => item.key === selectedKey)) {
      selectedKey = repositories[0]?.key;
    }
    return selected();
  }
  function render() {
    if (!view || disposed) return;
    view.webview.html = page(repositories, selected(), changes, options, draft, error, randomBytes(16).toString('base64'), commitLimits(vscode));
  }
  async function refresh() {
    const ticket = ++generation;
    let found = null;
    try {
      const repo = await refreshRepositories();
      if (disposed || ticket !== generation) return;
      found = repo ? await model.commitSnapshot(repo) : null;
      if (disposed || ticket !== generation) return;
      changes = found; error = null;
    } catch (problem) {
      if (disposed || ticket !== generation) return;
      error = problem.message;
    }
    render();
  }
  function requireSelection() {
    if (!trusted()) throw Error('Open a trusted local Git workspace.');
    const repo = selected();
    if (!repo) throw Error('Select a local Git repository in the workspace.');
    return repo;
  }
  async function openDiff(text, title) {
    if (!text) { await vscode.window.showInformationMessage('There is no textual diff for this selection.'); return; }
    const document = await vscode.workspace.openTextDocument({ language: 'diff', content: text });
    await vscode.window.showTextDocument(document, { preview: true });
  }
  async function openSource(repo, file) {
    if (!supportedPath(file)) throw Error('Select a current changed file.');
    const target = path.resolve(repo.root, ...file.split('/'));
    if (!inside(repo.root, target) || !inside(repo.root, await fs.realpath(target))) {
      throw Error('The selected file is outside this Git working tree.');
    }
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(target)),
      { preview: true });
  }
  async function handle(message) {
    if (!message || typeof message !== 'object' || typeof message.action !== 'string') return;
    if (message.action === 'draft') {
      draft = typeof message.message === 'string' ? message.message.slice(0, 10000) : draft;
      return;
    }
    if (message.action === 'options') {
      if (message.key === 'openMode' && ['diff', 'source'].includes(message.value)) options.openMode = message.value;
      if (['showStaged', 'showUnstaged'].includes(message.key) && typeof message.value === 'boolean') options[message.key] = message.value;
      await context.workspaceState?.update('rocketbrain.gitToolWindows.options', options);
      render(); return;
    }
    try {
      if (message.action === 'repository') {
        const repo = repositories.find(item => item.key === message.key);
        if (!repo) throw Error('The selected repository is no longer available.');
        selectedKey = repo.key;
        await refresh(); return;
      }
      if (message.action === 'refresh') { await refresh(); return; }
      const repo = requireSelection();
      await model.currentRepository(repo, vscode.workspace.workspaceFolders || [],
        getMode() === 'intellij' ? getMappedGitRoots() : null);
      if (!changes || changes.repositoryKey !== repo.key) throw Error('Refresh the Commit window.');
      if (message.action === 'stage') {
        changes = await model.stageFile(repo, vscode.workspace.workspaceFolders, changes, message.file);
        error = null; render(); return;
      }
      if (message.action === 'unstage') {
        changes = await model.unstageFile(repo, vscode.workspace.workspaceFolders, changes, message.file);
        error = null; render(); return;
      }
      if (['changeDiff', 'openChanged'].includes(message.action)) {
        const staged = message.kind === 'staged';
        if (!['staged', 'unstaged'].includes(message.kind) || !(staged ? changes.staged : changes.unstaged)
          .some(item => item.path === message.file)) throw Error('Select a current changed file.');
        if (message.action === 'openChanged' && options.openMode === 'source') {
          await openSource(repo, message.file); return;
        }
        await openDiff(await model.workingFileDiff(repo, changes, message.file, staged), message.file);
        return;
      }
      if (message.action === 'commitStaged') {
        draft = typeof message.message === 'string' ? message.message.slice(0, 10000) : draft;
        if (!changes.canCommit || !draft.trim()) throw Error('Stage changes and enter a commit message.');
        const choice = await vscode.window.showWarningMessage(
          `Commit ${changes.staged.length} staged files on ${changes.branch}?`, { modal: true }, 'Commit');
        if (choice !== 'Commit') return;
        await model.commitStaged(repo, vscode.workspace.workspaceFolders, changes, draft);
        draft = ''; await refresh(); return;
      }
    } catch (problem) {
      error = problem.message;
      render();
    }
  }

  subscriptions.push(vscode.window.registerWebviewViewProvider(VIEW, {
    resolveWebviewView(shown) {
      view = shown;
      view.webview.options = { enableScripts: true, localResourceRoots: [] };
      subscriptions.push(view.webview.onDidReceiveMessage(handle));
      subscriptions.push(view.onDidDispose?.(() => { if (view === shown) view = undefined; }) || { dispose() {} });
      void refresh();
    }
  }));
  subscriptions.push(vscode.workspace.onDidChangeConfiguration?.(event => {
    if (['git.inputValidation', 'git.inputValidationLength', 'git.inputValidationSubjectLength'].some(key => event.affectsConfiguration(key))) render();
  }) || { dispose() {} });
  // With a message, it becomes the draft: Undo Commit, Fixup and Squash Into of the Git window.
  subscriptions.push(vscode.commands.registerCommand(COMMANDS.showCommit, async ({ message } = {}) => {
    if (typeof message === 'string') { draft = message.slice(0, 10000); render(); }
    await vscode.commands.executeCommand(VIEW + '.focus');
  }));
  subscriptions.push(vscode.commands.registerCommand(COMMANDS.refreshCommit, () => refresh()));
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.vcs.mappingsChanged', () => { onMappingsChanged(); return refresh(); }));
  if (vscode.workspace.onDidChangeWorkspaceFolders) subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => { selectedKey = undefined; void refresh(); }));
  return { VIEW, COMMANDS, refresh, handle, getState: () => ({ repositories, selectedKey, changes, options, draft, error }),
    dispose() { disposed = true; ++generation; for (const item of subscriptions) item.dispose(); } };
}

module.exports = { VIEW, COMMANDS, page, registerGitToolWindows, overLimits, limitText };
