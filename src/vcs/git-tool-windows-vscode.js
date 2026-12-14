'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { inside, supportedPath } = require('./changelist-git');
const model = require('./git-tool-window-model');
const { issueRules, issueSegments } = require('./issue-links');

const VIEWS = Object.freeze({ log: 'rocketbrain.gitLog', commit: 'rocketbrain.gitCommit' });
const COMMANDS = Object.freeze({
  showLog: 'rocketbrain.vcs.log.show', showCommit: 'rocketbrain.vcs.commit.show',
  refreshLog: 'rocketbrain.vcs.log.refresh', refreshCommit: 'rocketbrain.vcs.commit.refresh',
  newTag: 'rocketbrain.vcs.tag.new'
});
const safe = value => String(value ?? '').replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const short = id => String(id || '').slice(0, 8);

function commonHeader(type, repos, selected) {
  const options = repos.map(repo => `<option value="${safe(repo.key)}"${repo.key === selected?.key ? ' selected' : ''}>${
    safe(path.basename(repo.root))}</option>`).join('');
  return `<header><strong>${type === 'log' ? 'Git Log' : 'Commit'}</strong><label>Repository <select id="repository">${
    options || '<option value="">No local Git repository</option>'}</select></label>${type === 'log' && selected ?
      '<button data-action="tagNew">New Tag…</button>' : ''}<button data-action="refresh">Refresh</button></header>`;
}

// Settings > Version Control > Issue Navigation: the patterns that turn commit message text into links.
const issueSetting = vscode => issueRules(vscode.workspace.getConfiguration?.('rocketbrain.vcs')?.get?.('issueNavigation', []));
// The commit message with each issue ID as a link button; the button carries only the link's place, and the window looks the
// link up again from the selected commit before opening it.
function issueHtml(message, rules) {
  let index = 0;
  return issueSegments(message, rules).map(item => item.url ? `<button class="issue-link" data-action="issueLink" data-link="${
    index++}" title="${safe(item.url)}">${safe(item.text)}</button>` : safe(item.text)).join('');
}

function logBody(log, details, tagDialog, tagDraft, rules = []) {
  if (!log) return '<p class="empty">Open a trusted local Git workspace to inspect its history.</p>';
  const branches = [`<button data-action="branch" data-ref="" class="${log.branchRef ? '' : 'selected'}">All Branches</button>`,
    ...log.refs.map(item => `<button data-action="branch" data-ref="${safe(item.ref)}" class="${
      item.ref === log.branchRef ? 'selected' : ''}">${item.current ? '● ' : ''}${safe(item.ref.replace(/^refs\//, ''))}</button>`)].join('');
  const tags = log.tags.map(item => `<div class="tag-row"><button data-action="tagView" data-tag="${safe(item.name)}" data-object="${safe(item.object)}" title="View tagged commit">${
    safe(item.name)}</button><button data-action="tagPush" data-tag="${safe(item.name)}" data-object="${safe(item.object)}" title="Push tag">Push</button><button data-action="tagDelete" data-tag="${
      safe(item.name)}" data-object="${safe(item.object)}" title="Delete local tag">Delete</button></div>`).join('');
  const commits = log.commits.map(item => `<button data-action="commit" data-id="${safe(item.id)}" class="${
    item.id === details?.id ? 'selected' : ''}"><span class="subject">${safe(item.subject || '(no subject)')}</span><span class="meta">${
      safe(item.author)} · ${safe(item.date.slice(0, 16))} · ${short(item.id)}</span><span class="decor">${
      safe(item.decoration)}</span></button>`).join('');
  const files = details?.files.map(item => `<li><span class="status">${safe(item.status)}</span><span>${
    safe(item.path)}</span><button data-action="commitDiff" data-id="${safe(details.id)}" data-file="${
    safe(item.path)}">Diff</button></li>`).join('') || '';
  const detail = details ? `<div class="detail-head"><strong>${safe(details.message.split('\n')[0])}</strong><small>${
    short(details.id)} · ${safe(details.author)} · ${safe(details.authored)}</small><button data-action="tagNew" data-id="${
      safe(details.id)}">New Tag…</button></div><h3>Changed Files</h3><ul>${
      files || '<li>No changed files found for this commit.</li>'}</ul><h3>Commit Details</h3><pre>${
        issueHtml(details.message, rules)}</pre><small>Committer: ${safe(details.committer)} · ${safe(details.committed)}</small>` :
    '<p class="empty">Select a commit to inspect its files and details.</p>';
  const dialog = tagDialog ? `<div class="tag-backdrop"><form id="tagForm" class="tag-dialog" role="dialog" aria-modal="true" aria-label="New Tag"><h2>New Tag</h2><label>Git Root<input value="${
    safe(tagDialog.root)}" readonly></label><label>Tag Name<input id="tagName" required maxlength="200" value="${
      safe(tagDraft?.name || '')}"></label><label>Commit<input id="tagRevision" required maxlength="200" value="${
        safe(tagDraft?.revision || tagDialog.revision)}"></label><label>Message (optional, creates annotated tag)<textarea id="tagMessage" maxlength="10000">${
          safe(tagDraft?.message || '')}</textarea></label><label><input type="checkbox" id="tagForce"${
            tagDraft?.force ? ' checked' : ''}> Force (replace an existing local tag)</label><div class="tag-actions"><button type="button" data-action="tagCancel">Cancel</button><button type="submit" class="primary">Create Tag</button></div></form></div>` : '';
  return `<div class="log-layout"><section class="branches"><h2>Branches</h2>${branches}<h2>Tags${
    log.tagsTruncated ? ' · first 500' : ''}</h2>${tags || '<p class="empty">No local tags.</p>'}</section><section class="commits"><h2>Commits${
    log.truncated ? ' · first 120' : ''}</h2>${commits || '<p class="empty">No commits in the selected branch.</p>'}</section><section class="details">${
      detail}</section></div>${dialog}`;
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

function page(type, repos, selected, data, details, options, draft, error, nonce, tagDialog = null, tagDraft = null, limits = undefined, rules = []) {
  const body = type === 'log' ? logBody(data, details, tagDialog, tagDraft, rules) : commitBody(data, options, draft, limits);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
    :root{color-scheme:dark light}*{box-sizing:border-box}body{font:12px var(--vscode-font-family,Segoe UI,sans-serif);color:var(--vscode-foreground);background:var(--vscode-editor-background);margin:0;min-width:300px}button,select,textarea,input{font:inherit;color:inherit}button,select,input,textarea{border:1px solid var(--vscode-input-border,transparent);background:var(--vscode-button-secondaryBackground,var(--vscode-editorWidget-background));border-radius:3px;padding:5px 8px}button{cursor:pointer}button:hover{background:var(--vscode-list-hoverBackground)}button.selected{background:var(--vscode-list-activeSelectionBackground);color:var(--vscode-list-activeSelectionForeground)}button.primary{background:var(--vscode-button-background);color:var(--vscode-button-foreground)}button:disabled{opacity:.5;cursor:default}header{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid var(--vscode-panel-border);min-height:42px}header strong{font-size:13px;margin-right:auto}header label{display:flex;gap:5px;align-items:center}header select{max-width:220px}.error{color:var(--vscode-errorForeground);padding:8px;border-bottom:1px solid var(--vscode-panel-border)}h2,h3{font-size:12px;margin:0;padding:9px 8px;border-bottom:1px solid var(--vscode-panel-border)}h2 small{font-weight:normal}.empty,.notice,.hint{opacity:.72;padding:8px;line-height:1.4}.limit{margin:4px 0 0;color:var(--vscode-editorWarning-foreground,#cca700);line-height:1.4}.issue-link{display:inline;padding:0;border:0;border-radius:0;background:none;color:var(--vscode-textLink-foreground);font:inherit;text-decoration:underline;cursor:pointer}.issue-link:hover{background:none;color:var(--vscode-textLink-activeForeground,var(--vscode-textLink-foreground))}.limit:empty{display:none}.log-layout{display:grid;grid-template-columns:minmax(140px,22%) minmax(220px,42%) minmax(210px,1fr);height:calc(100vh - 43px);min-height:220px}.log-layout>section{min-width:0;overflow:auto;border-right:1px solid var(--vscode-panel-border)}.branches button,.commits button{display:block;text-align:left;width:100%;border:0;background:transparent;border-radius:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.branches button.selected,.commits button.selected{background:var(--vscode-list-activeSelectionBackground);color:var(--vscode-list-activeSelectionForeground)}.tag-row{display:flex;align-items:center}.tag-row button:first-child{flex:1}.tag-row button:not(:first-child){width:auto;font-size:10px;opacity:.8;padding:4px}.commits .subject,.commits .meta,.commits .decor{display:block;overflow:hidden;text-overflow:ellipsis}.commits .meta,.commits .decor{opacity:.65;font-size:11px}.details{padding:0 8px}.details ul,.changes ul{list-style:none;padding:0;margin:0}.details li{display:flex;align-items:center;gap:6px;padding:4px 0;overflow:hidden}.details li span:nth-child(2){overflow:hidden;text-overflow:ellipsis;flex:1}.status{font-weight:bold}.details pre{white-space:pre-wrap;overflow-wrap:anywhere}.detail-head{display:grid;gap:4px;padding:9px 0}.detail-head small{opacity:.7}.commit-layout{display:grid;grid-template-columns:minmax(240px,1fr) minmax(260px,36%);height:calc(100vh - 43px);min-height:220px}.change-pane{overflow:auto;border-right:1px solid var(--vscode-panel-border)}.changes li{display:flex;align-items:center;gap:5px;padding:4px 7px;border-bottom:1px solid var(--vscode-panel-border)}.changes li:hover{background:var(--vscode-list-hoverBackground)}.changes .file{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.changes .state{opacity:.6}.options{padding:8px;border-bottom:1px solid var(--vscode-panel-border)}.options label{display:block;padding:4px 0}.commit-pane{padding:10px;display:flex;flex-direction:column;gap:9px}.commit-pane h2{padding:0;border:0;font-size:14px}.commit-pane small{opacity:.65}.commit-pane textarea{resize:vertical;min-height:110px;background:var(--vscode-input-background);border:1px solid var(--vscode-input-border);padding:7px}.commit-pane .primary{align-self:flex-start}.hint{padding:0;margin:0}.tag-backdrop{position:fixed;inset:0;background:#0009;display:grid;place-items:center;z-index:5}.tag-dialog{width:min(440px,94vw);max-height:94vh;overflow:auto;background:var(--vscode-editorWidget-background,var(--vscode-editor-background));border:1px solid var(--vscode-panel-border);box-shadow:0 12px 32px #0007;padding:12px;display:grid;gap:9px}.tag-dialog h2{padding:2px 0 7px}.tag-dialog label{display:grid;gap:4px}.tag-dialog label:has(#tagForce){display:flex;align-items:center}.tag-dialog input:not([type=checkbox]),.tag-dialog textarea{width:100%;background:var(--vscode-input-background)}.tag-dialog textarea{min-height:72px;resize:vertical}.tag-actions{display:flex;justify-content:flex-end;gap:7px}@media(max-width:650px){.log-layout{grid-template-columns:28% 72%}.log-layout .details{grid-column:1/-1;min-height:180px;border-top:1px solid var(--vscode-panel-border)}.commit-layout{grid-template-columns:1fr}.commit-pane{border-top:1px solid var(--vscode-panel-border)}}
    </style></head><body>${commonHeader(type, repos, selected)}${error ? `<div class="error" role="alert">${safe(error)}</div>` : ''}${body}<script nonce="${nonce}">
    const api=acquireVsCodeApi();const send=(action,extra={})=>api.postMessage({action,...extra});
    document.addEventListener('click',event=>{const target=event.target.closest('[data-action]');if(!target)return;send(target.dataset.action,{ref:target.dataset.ref,id:target.dataset.id,file:target.dataset.file,kind:target.dataset.kind,tag:target.dataset.tag,object:target.dataset.object,link:target.dataset.link,message:document.getElementById('message')?.value})});
    document.getElementById('tagForm')?.addEventListener('submit',event=>{event.preventDefault();send('tagCreate',{name:document.getElementById('tagName').value,revision:document.getElementById('tagRevision').value,message:document.getElementById('tagMessage').value,force:document.getElementById('tagForce').checked})});
    document.addEventListener('contextmenu',event=>{const commit=event.target.closest('.commits button[data-action="commit"]');const tag=event.target.closest('.tag-row button[data-action="tagView"]');if(!commit&&!tag)return;event.preventDefault();document.getElementById('gitContextMenu')?.remove();const menu=document.createElement('div');menu.id='gitContextMenu';menu.setAttribute('role','menu');menu.style.cssText='position:fixed;z-index:4;left:'+Math.min(event.clientX,innerWidth-140)+'px;top:'+Math.min(event.clientY,innerHeight-100)+'px;background:var(--vscode-menu-background,var(--vscode-editorWidget-background));border:1px solid var(--vscode-panel-border);box-shadow:0 4px 12px #0007;padding:4px;min-width:130px';for(const [label,action] of (commit?[['New Tag…','tagNew']]:[['View Tag','tagView'],['Push Tag…','tagPush'],['Delete Tag…','tagDelete']])){const button=document.createElement('button');button.textContent=label;button.dataset.action=action;if(commit)button.dataset.id=commit.dataset.id;else{button.dataset.tag=tag.dataset.tag;button.dataset.object=tag.dataset.object}button.style.cssText='display:block;width:100%;text-align:left;border:0;background:transparent';menu.append(button)}document.body.append(menu);menu.querySelector('button')?.focus()});
    document.addEventListener('click',event=>{if(!event.target.closest('#gitContextMenu'))document.getElementById('gitContextMenu')?.remove();else setTimeout(()=>document.getElementById('gitContextMenu')?.remove(),0)});
    document.addEventListener('keydown',event=>{if(event.key==='Escape'&&document.getElementById('tagForm'))send('tagCancel')});
    document.addEventListener('dblclick',event=>{const item=event.target.closest('[data-file][data-kind]');if(item)send('openChanged',{file:item.dataset.file,kind:item.dataset.kind})});
    document.getElementById('repository')?.addEventListener('change',event=>send('repository',{key:event.target.value}));
    document.querySelector('.commits button.selected')?.scrollIntoView({block:'nearest'});
    const limitNote=document.getElementById('messageLimit');const overLimits=${overLimits.toString()};const limitText=${limitText.toString()};
    const limits=limitNote&&{on:limitNote.dataset.on==='1',body:Number(limitNote.dataset.body),subject:limitNote.dataset.subject?Number(limitNote.dataset.subject):null};
    document.getElementById('message')?.addEventListener('input',event=>{send('draft',{message:event.target.value});if(limitNote)limitNote.textContent=limitText(overLimits(event.target.value,limits))});
    for(const id of ['showStaged','showUnstaged','openMode'])document.getElementById(id)?.addEventListener('change',event=>send('options',{key:id,value:id==='openMode'?event.target.value:event.target.checked}));
    </script></body></html>`;
}

function registerGitToolWindows(context, vscode, { getMode = () => 'intellij', getMappedGitRoots = () => null } = {}) {
  let disposed = false, repositories = [], selectedKey, branchRef = null, selectedCommit = null;
  let log = null, details = null, changes = null, draft = '', error = null;
  let tagDialog = null, tagDraft = null;
  const generation = { log: 0, commit: 0 };
  const views = {}, subscriptions = [];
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
      branchRef = null; selectedCommit = null; details = null; tagDialog = null; tagDraft = null;
    }
    return selected();
  }
  function render(type) {
    const view = views[type];
    if (!view || disposed) return;
    const nonce = randomBytes(16).toString('base64');
    view.webview.html = page(type, repositories, selected(), type === 'log' ? log : changes,
      details, options, draft, error, nonce, tagDialog, tagDraft, commitLimits(vscode), issueSetting(vscode));
  }
  const reading = {};
  function refresh(type) { return reading[type] = read(type); }
  // A newer reading takes the place of one that is under way: wait for the last one.
  async function settled(type) {
    for (let last; last !== reading[type];) { last = reading[type]; await last; }
  }
  async function read(type) {
    const ticket = ++generation[type];
    try {
      const repo = await refreshRepositories();
      if (disposed || ticket !== generation[type]) return;
      if (type === 'log') {
        log = repo ? await model.logSnapshot(repo, branchRef) : null;
        if (!log?.commits.some(item => item.id === selectedCommit)) { selectedCommit = null; details = null; }
      } else changes = repo ? await model.commitSnapshot(repo) : null;
      if (disposed || ticket !== generation[type]) return;
      error = null;
      render(type);
    } catch (problem) {
      if (disposed || ticket !== generation[type]) return;
      error = problem.message; render(type);
    }
  }
  async function refreshBoth() {
    await refresh('log');
    await refresh('commit');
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
  async function handle(type, message) {
    if (!message || typeof message !== 'object' || typeof message.action !== 'string') return;
    if (type === 'log' && message.action === 'tagCancel') {
      tagDialog = null; tagDraft = null; error = null; render('log'); return;
    }
    if (message.action === 'draft' && type === 'commit') {
      draft = typeof message.message === 'string' ? message.message.slice(0, 10000) : draft;
      return;
    }
    if (message.action === 'options' && type === 'commit') {
      if (message.key === 'openMode' && ['diff', 'source'].includes(message.value)) options.openMode = message.value;
      if (['showStaged', 'showUnstaged'].includes(message.key) && typeof message.value === 'boolean') options[message.key] = message.value;
      await context.workspaceState?.update('rocketbrain.gitToolWindows.options', options);
      render('commit'); return;
    }
    try {
      if (message.action === 'repository') {
        const repo = repositories.find(item => item.key === message.key);
        if (!repo) throw Error('The selected repository is no longer available.');
        selectedKey = repo.key; branchRef = null; selectedCommit = null; details = null; tagDialog = null; tagDraft = null;
        await refreshBoth(); return;
      }
      if (message.action === 'refresh') { await refresh(type); return; }
      const repo = requireSelection();
      await model.currentRepository(repo, vscode.workspace.workspaceFolders || [],
        getMode() === 'intellij' ? getMappedGitRoots() : null);
      if (type === 'log') {
        if (!log || log.repositoryKey !== repo.key) throw Error('Refresh the Log window after changing repositories.');
        if (message.action === 'tagNew') {
          if (message.id && !log.commits.some(item => item.id === message.id)) {
            throw Error('Select a current commit from the Log window.');
          }
          tagDialog = { repositoryKey: repo.key, root: repo.root,
            revision: message.id || selectedCommit || 'HEAD' };
          tagDraft = null; error = null; render('log'); return;
        }
        if (message.action === 'tagCreate') {
          if (tagDialog?.repositoryKey !== repo.key) throw Error('Reopen New Tag for the current repository.');
          tagDraft = { name: message.name, revision: message.revision, message: message.message,
            force: message.force === true };
          const existing = log.tags.find(item => item.name === tagDraft.name);
          if (existing && tagDraft.force) {
            const answer = await vscode.window.showWarningMessage(
              `Replace local tag ${existing.name}?`, { modal: true }, 'Replace Tag');
            if (answer !== 'Replace Tag') return;
          }
          await model.createTag(repo, vscode.workspace.workspaceFolders || [],
            getMode() === 'intellij' ? getMappedGitRoots() : null,
            { ...tagDraft, force: Boolean(existing && tagDraft.force), expectedObject: existing?.object || null });
          tagDialog = null; tagDraft = null; await refresh('log'); return;
        }
        if (['tagView', 'tagPush', 'tagDelete'].includes(message.action)) {
          const tag = log.tags.find(item => item.name === message.tag && item.object === message.object);
          if (!tag) throw Error('The selected tag changed. Refresh the Log window.');
          if (message.action === 'tagView') {
            details = await model.commitDetails(repo, tag.target);
            selectedCommit = details.id; error = null; render('log'); return;
          }
          if (message.action === 'tagDelete') {
            const answer = await vscode.window.showWarningMessage(
              `Delete local tag ${tag.name}?`, { modal: true }, 'Delete Tag');
            if (answer !== 'Delete Tag') return;
            await model.deleteTag(repo, vscode.workspace.workspaceFolders || [],
              getMode() === 'intellij' ? getMappedGitRoots() : null, tag);
            await refresh('log'); return;
          }
          if (!log.remotes.length) throw Error('Configure a Git remote before pushing this tag.');
          const remote = await vscode.window.showQuickPick(log.remotes,
            { title: `Push tag ${tag.name}`, placeHolder: 'Choose Git remote' });
          if (!remote) return;
          const url = await model.remotePushUrl(repo, remote);
          const answer = await vscode.window.showWarningMessage(
            `Push tag ${tag.name} to ${remote}?`, { modal: true }, 'Push Tag');
          if (answer !== 'Push Tag') return;
          await model.pushTag(repo, vscode.workspace.workspaceFolders || [],
            getMode() === 'intellij' ? getMappedGitRoots() : null, tag, remote, url);
          await vscode.window.showInformationMessage(`Pushed tag ${tag.name} to ${remote}.`);
          await refresh('log'); return;
        }
        if (message.action === 'branch') {
          branchRef = message.ref || null;
          if (branchRef && !log?.refs.some(item => item.ref === branchRef)) throw Error('Select a current branch.');
          selectedCommit = null; details = null;
          await refresh('log'); return;
        }
        if (message.action === 'commit') {
          if (!log?.commits.some(item => item.id === message.id)) throw Error('Select a current commit.');
          details = await model.commitDetails(repo, message.id);
          selectedCommit = message.id; error = null; render('log'); return;
        }
        if (message.action === 'commitDiff') {
          if (details?.id !== message.id || !details.files.some(item => item.path === message.file)) {
            throw Error('Select a file from the current commit.');
          }
          await openDiff(await model.commitFileDiff(repo, details.id, message.file), message.file); return;
        }
        if (message.action === 'issueLink') {
          const links = details ? issueSegments(details.message, issueSetting(vscode)).filter(item => item.url) : [];
          const target = /^\d+$/.test(String(message.link)) ? links[Number(message.link)] : undefined;
          if (!target) throw Error('Select a current issue link.');
          await vscode.env.openExternal(vscode.Uri.parse(target.url)); return;
        }
      } else {
        if (!changes || changes.repositoryKey !== repo.key) throw Error('Refresh the Commit window.');
        if (message.action === 'stage') {
          changes = await model.stageFile(repo, vscode.workspace.workspaceFolders, changes, message.file);
          error = null; render('commit'); return;
        }
        if (message.action === 'unstage') {
          changes = await model.unstageFile(repo, vscode.workspace.workspaceFolders, changes, message.file);
          error = null; render('commit'); return;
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
          draft = ''; await refreshBoth(); return;
        }
      }
    } catch (problem) {
      error = problem.message;
      render(type);
    }
  }

  for (const type of ['log', 'commit']) {
    subscriptions.push(vscode.window.registerWebviewViewProvider(VIEWS[type], {
      resolveWebviewView(view) {
        views[type] = view;
        view.webview.options = { enableScripts: true, localResourceRoots: [] };
        subscriptions.push(view.webview.onDidReceiveMessage(message => handle(type, message)));
        subscriptions.push(view.onDidDispose?.(() => { if (views[type] === view) delete views[type]; }) || { dispose() {} });
        void refresh(type);
      }
    }));
  }
  subscriptions.push(vscode.workspace.onDidChangeConfiguration?.(event => {
    if (['git.inputValidation', 'git.inputValidationLength', 'git.inputValidationSubjectLength'].some(key => event.affectsConfiguration(key))) render('commit');
    if (event.affectsConfiguration('rocketbrain.vcs.issueNavigation')) render('log');
  }) || { dispose() {} });
  // With a commit, its row is selected and its details show: an annotation at the left of an editor opens it.
  subscriptions.push(vscode.commands.registerCommand(COMMANDS.showLog, async ({ root, commit } = {}) => {
    await vscode.commands.executeCommand(VIEWS.log + '.focus');
    if (!commit) return;
    void refresh('log');
    await settled('log');
    const same = value => path.resolve(String(value)).toLowerCase(), repo = root && repositories.find(item => same(item.root) === same(root));
    if (repo && repo.key !== selectedKey) await handle('log', { action: 'repository', key: repo.key });
    if (branchRef && !log?.commits.some(item => item.id === commit)) await handle('log', { action: 'branch', ref: '' });
    await handle('log', { action: 'commit', id: commit });
  }));
  subscriptions.push(vscode.commands.registerCommand(COMMANDS.showCommit, () => vscode.commands.executeCommand(VIEWS.commit + '.focus')));
  subscriptions.push(vscode.commands.registerCommand(COMMANDS.refreshLog, () => refresh('log')));
  subscriptions.push(vscode.commands.registerCommand(COMMANDS.refreshCommit, () => refresh('commit')));
  subscriptions.push(vscode.commands.registerCommand(COMMANDS.newTag, async () => {
    await refresh('log');
    const repo = requireSelection();
    tagDialog = { repositoryKey: repo.key, root: repo.root, revision: selectedCommit || 'HEAD' };
    tagDraft = null; error = null;
    await vscode.commands.executeCommand(VIEWS.log + '.focus');
    render('log');
  }));
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.vcs.mappingsChanged', refreshBoth));
  if (vscode.workspace.onDidChangeWorkspaceFolders) subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => {
    selectedKey = undefined; branchRef = null; selectedCommit = null; details = null; tagDialog = null; tagDraft = null;
    void refreshBoth();
  }));
  return { VIEWS, COMMANDS, refresh, refreshBoth, handle,
    getState: () => ({ repositories, selectedKey, branchRef, selectedCommit, log, details,
      changes, options, draft, tagDialog, tagDraft, error }),
    dispose() { disposed = true; ++generation.log; ++generation.commit; for (const item of subscriptions) item.dispose(); }
  };
}

module.exports = { VIEWS, COMMANDS, page, registerGitToolWindows, overLimits, limitText };
