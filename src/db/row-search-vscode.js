'use strict';

const { randomBytes } = require('node:crypto');
const { availableObjects, limits, validateTerm } = require('./row-search');

const matchModes = [
  { value: 'contains', label: 'Contains', description: 'Literal text anywhere in the value' },
  { value: 'startsWith', label: 'Starts with', description: 'Literal text at the beginning' },
  { value: 'endsWith', label: 'Ends with', description: 'Literal text at the end' },
  { value: 'matches', label: 'Matches', description: 'Exact full value' },
  { value: 'likePattern', label: 'LIKE pattern', description: 'Use SQL % and _ wildcards' }
];
const columnScopes = [
  { value: 'supported', label: 'Supported columns', description: 'Current default: text, numeric, date and JSON values' },
  { value: 'text', label: 'Text columns', description: 'Character, text, ENUM and SET columns' },
  { value: 'numeric', label: 'Numeric columns', description: 'Integer, decimal and floating-point columns' },
  { value: 'all', label: 'All observed columns', description: 'Attempt every column; failed conversions are reported' },
  { value: 'fullTextIndex', label: 'Only FULLTEXT indexed columns',
    description: 'Single-column indexes; server natural-language matching only' }
];

function initialDraft(initial = {}) {
  const draft = { term: initial.term ?? '', matchMode: initial.matchMode ?? 'contains',
    columnScope: initial.columnScope ?? 'supported', caseSensitive: initial.caseSensitive ?? false,
    maxMatchesPerTable: initial.maxMatchesPerTable ?? undefined };
  if (typeof draft.term !== 'string' || !matchModes.some(item => item.value === draft.matchMode) ||
      !columnScopes.some(item => item.value === draft.columnScope) || typeof draft.caseSensitive !== 'boolean' ||
      draft.maxMatchesPerTable !== undefined && (!Number.isSafeInteger(draft.maxMatchesPerTable) ||
        draft.maxMatchesPerTable < 1 || draft.maxMatchesPerTable > limits.matches)) {
    throw Error('The initial full-text search options are invalid.');
  }
  return draft;
}

function searchIssue(draft, { catalog, tables } = {}) {
  const termIssue = validateTerm(draft.term);
  if (termIssue) return termIssue;
  if (draft.columnScope !== 'fullTextIndex') return;
  if (catalog?.coverage?.indexes !== 'loaded') {
    return 'FULLTEXT index metadata is unavailable. Refresh the database catalog before searching indexed columns.';
  }
  if (draft.caseSensitive || draft.matchMode !== 'contains') {
    return 'FULLTEXT indexes use server natural-language matching. Choose Contains and turn Match case off.';
  }
  const indexed = availableObjects(catalog, 'fullTextIndex');
  if (tables === undefined ? !indexed.length : !Array.isArray(tables) || !tables.length ||
      tables.some(name => !indexed.some(table => table.name === name))) {
    return 'No supported single-column FULLTEXT index exists in the selected tables or views.';
  }
}

async function pickRowSearchOptions(vscode, { catalog, tables, initial } = {}) {
  const draft = initialDraft(initial);
  for (;;) {
    const issue = searchIssue(draft, { catalog, tables });
    const selected = await vscode.window.showQuickPick([
      { action: 'search', label: 'Search', description: issue || 'Run full-text search with these options' },
      { action: 'term', label: 'Search for', description: draft.term || 'Enter search text' },
      { action: 'matchMode', label: 'Match mode', description: matchModes.find(item => item.value === draft.matchMode).label },
      { action: 'columnScope', label: 'Columns', description: columnScopes.find(item => item.value === draft.columnScope).label,
        detail: draft.columnScope === 'fullTextIndex' ? 'Uses server natural-language matching; Match case and other modes are unavailable.' : undefined },
      { action: 'caseSensitive', label: 'Match case', description: draft.caseSensitive ? 'On' : 'Off' },
      { action: 'maxMatchesPerTable', label: 'Show first N matches per table/view',
        description: draft.maxMatchesPerTable === undefined ? 'Default search limits' : String(draft.maxMatchesPerTable) },
      { action: 'cancel', label: 'Cancel' }
    ], { title: 'Full-Text Search', placeHolder: 'Set search options, then choose Search', ignoreFocusOut: true });
    if (!selected || selected.action === 'cancel') return;
    if (selected.action === 'search') {
      if (issue) { await vscode.window.showWarningMessage(issue); continue; }
      return { ...draft };
    }
    if (selected.action === 'term') {
      const value = await vscode.window.showInputBox({ title: 'Full-Text Search · Search for',
        value: draft.term, placeHolder: 'Text or SQL LIKE pattern', ignoreFocusOut: true,
        validateInput: text => text === '' ? undefined : validateTerm(text) });
      if (value !== undefined) draft.term = value;
    } else if (selected.action === 'matchMode') {
      const choice = await vscode.window.showQuickPick(matchModes, { title: 'Full-Text Search · Match mode',
        placeHolder: 'Choose how the text matches each value', ignoreFocusOut: true });
      if (choice) draft.matchMode = choice.value;
    } else if (selected.action === 'columnScope') {
      const choice = await vscode.window.showQuickPick(columnScopes, { title: 'Full-Text Search · Columns',
        placeHolder: 'Choose which columns to search', ignoreFocusOut: true });
      if (choice) draft.columnScope = choice.value;
    } else if (selected.action === 'caseSensitive') {
      draft.caseSensitive = !draft.caseSensitive;
    } else if (selected.action === 'maxMatchesPerTable') {
      const value = await vscode.window.showInputBox({ title: 'Full-Text Search · Show first N matches per table/view',
        value: draft.maxMatchesPerTable === undefined ? '' : String(draft.maxMatchesPerTable),
        placeHolder: `Leave blank for default, or enter 1–${limits.matches}`, ignoreFocusOut: true,
        validateInput: text => !text || /^\d+$/.test(text) && Number.isSafeInteger(Number(text)) &&
          Number(text) >= 1 && Number(text) <= limits.matches ? undefined : `Enter a whole number from 1 to ${limits.matches}.` });
      if (value !== undefined) {
        if (value && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) ||
            Number(value) < 1 || Number(value) > limits.matches)) {
          await vscode.window.showWarningMessage(`Enter a whole number from 1 to ${limits.matches}.`);
        } else draft.maxMatchesPerTable = value ? Number(value) : undefined;
      }
    }
  }
}

function searchDialogRequest(input, { catalog, focused } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Choose search options.');
  const rawCap = input.maxMatchesPerTable;
  if (rawCap !== '' && rawCap != null &&
      !(typeof rawCap === 'number' && Number.isSafeInteger(rawCap)) &&
      !(typeof rawCap === 'string' && /^\d+$/.test(rawCap))) {
    throw Error(`Enter a whole number from 1 to ${limits.matches}.`);
  }
  const draft = initialDraft({ term: input.term, matchMode: input.matchMode,
    columnScope: input.columnScope, caseSensitive: input.caseSensitive,
    maxMatchesPerTable: rawCap === '' || rawCap == null ? undefined : Number(rawCap) });
  const objects = availableObjects(catalog, draft.columnScope);
  if (!objects.length) throw Error('The selected column scope has no searchable tables or views in the current database.');
  let tables;
  if (input.scope === 'focused') {
    if (!focused || !objects.some(object => object.name === focused.name)) {
      throw Error('The focused table or view is unavailable for these search options.');
    }
    tables = [focused.name];
  } else if (input.scope === 'selected') {
    if (!Array.isArray(input.tables) || !input.tables.length || input.tables.length > limits.tables ||
        input.tables.some(name => typeof name !== 'string') || new Set(input.tables).size !== input.tables.length ||
        input.tables.some(name => !objects.some(object => object.name === name))) {
      throw Error(`Choose between 1 and ${limits.tables} searchable tables or views in this database.`);
    }
    tables = [...input.tables];
  } else if (input.scope !== 'all') throw Error('Choose a search scope.');
  const issue = searchIssue(draft, { catalog, tables });
  if (issue) throw Error(issue);
  return { options: draft, tables };
}

function dialogHtml(nonce) {
  return `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>body{font:var(--vscode-font-size) var(--vscode-font-family);color:var(--vscode-foreground);background:var(--vscode-editor-background);max-width:800px;margin:24px auto;padding:0 24px}h1{font-size:20px;margin:0 0 8px}p{color:var(--vscode-descriptionForeground)}form{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:24px}label{display:flex;flex-direction:column;gap:5px}input,select,button{font:inherit;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border);padding:7px}button{cursor:pointer}fieldset{border:1px solid var(--vscode-panel-border);grid-column:1/-1;padding:12px;display:flex;gap:20px;flex-wrap:wrap}fieldset label{flex-direction:row;align-items:center}.wide{grid-column:1/-1}.actions{display:flex;justify-content:flex-end;gap:8px;grid-column:1/-1}#table-list{min-height:130px;max-height:240px}#error{color:var(--vscode-errorForeground);grid-column:1/-1;min-height:20px}[hidden]{display:none!important}</style></head>
<body><h1>Full-Text Search</h1><p id="context"></p><form id="form"><label class="wide">Search for<input id="term" type="text" maxlength="128" required autofocus autocomplete="off"></label>
<label>Match mode<select id="match-mode"></select></label><label>Columns<select id="column-scope"></select></label>
<label class="wide"><span>Show first N matches per table or view</span><input id="max-matches" type="number" min="1" max="${limits.matches}" placeholder="Default limits"></label>
<label class="wide" style="flex-direction:row;align-items:center"><input id="case-sensitive" type="checkbox">Match case</label>
<fieldset><legend>Scope</legend><label><input type="radio" name="scope" value="all">Entire current database</label><label id="focused-label"><input type="radio" name="scope" value="focused">Focused table or view</label><label><input type="radio" name="scope" value="selected">Selected tables and views</label></fieldset>
<label id="table-choice" class="wide" hidden>Tables and views<select id="table-list" multiple size="7"></select><span>Select multiple with Ctrl or Shift. Up to ${limits.tables} objects.</span></label>
<div id="error" role="alert" aria-live="polite"></div><div class="actions"><button id="cancel" type="button">Cancel</button><button type="submit">Search</button></div></form>
<script nonce="${nonce}">const api=acquireVsCodeApi(),$=id=>document.getElementById(id);let catalog,focused,options;
function choices(id,items){$(id).replaceChildren(...items.map(item=>{const node=document.createElement('option');node.value=item.value;node.textContent=item.label;return node;}));}
function showTables(){if(!catalog)return;const scope=$('column-scope').value,old=new Set([...$('table-list').selectedOptions].map(option=>option.value));choices('table-list',(catalog.objects[scope]||[]).map(item=>({value:item.name,label:item.name+' · '+item.kind})));for(const option of $('table-list').options)option.selected=old.has(option.value);$('table-choice').hidden=document.querySelector('input[name="scope"]:checked')?.value!=='selected';$('focused-label').hidden=!focused||!catalog.objects[scope].some(item=>item.name===focused);if($('focused-label').hidden&&document.querySelector('input[name="scope"]:checked')?.value==='focused')document.querySelector('input[name="scope"][value="all"]').checked=true;}
window.addEventListener('message',event=>{const message=event.data;if(message.type==='init'){catalog=message.catalog;focused=message.focused;options=message.options;$('context').textContent=message.catalog.database+' · '+message.catalog.label;$('term').value=options.term;$('match-mode').value=options.matchMode;$('column-scope').value=options.columnScope;$('case-sensitive').checked=options.caseSensitive;$('max-matches').value=options.maxMatchesPerTable??'';document.querySelector('input[name="scope"][value="'+(focused?'focused':'all')+'"]').checked=true;showTables();$('term').focus();}else if(message.type==='error')$('error').textContent=message.message;});
choices('match-mode',${JSON.stringify(matchModes.map(({ value, label }) => ({ value, label })))});choices('column-scope',${JSON.stringify(columnScopes.map(({ value, label }) => ({ value, label })))});
$('column-scope').onchange=showTables;for(const radio of document.querySelectorAll('input[name="scope"]'))radio.onchange=showTables;
$('cancel').onclick=()=>api.postMessage({type:'cancel'});document.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();api.postMessage({type:'cancel'});}});$('form').onsubmit=event=>{event.preventDefault();if(!catalog)return;$('error').textContent='';api.postMessage({type:'submit',request:{term:$('term').value,matchMode:$('match-mode').value,columnScope:$('column-scope').value,caseSensitive:$('case-sensitive').checked,maxMatchesPerTable:$('max-matches').value,scope:document.querySelector('input[name="scope"]:checked')?.value,tables:[...$('table-list').selectedOptions].map(option=>option.value)}});};api.postMessage({type:'ready'});</script></body></html>`;
}

async function pickRowSearchDialog(vscode, { catalog, focused, label = 'Current connection', initial } = {}) {
  const draft = initialDraft(initial);
  if (!vscode.window.createWebviewPanel) {
    const options = await pickRowSearchOptions(vscode, { catalog, initial: draft });
    if (!options) return;
    const objects = availableObjects(catalog, options.columnScope);
    if (!objects.length) throw Error('The selected column scope has no searchable tables or views in the current database.');
    const scope = await vscode.window.showQuickPick([
      ...objects.filter(table => table.name === focused?.name).map(table => ({ label: table.name, tables: [table.name] })),
      { label: 'Entire Current Database' }, { label: 'Choose Tables and Views…', selectTables: true }
    ], { title: 'Full-Text Search', placeHolder: 'Choose where to search row values' });
    if (!scope) return;
    let tables = scope.tables;
    if (scope.selectTables) {
      const chosen = await vscode.window.showQuickPick(objects.map(table => ({ label: table.name, description: table.kind })),
        { title: 'Search Tables and Views', canPickMany: true, placeHolder: `Choose up to ${limits.tables} tables or views` });
      if (!chosen?.length) return;
      tables = chosen.map(item => item.label);
    }
    return searchDialogRequest({ ...options, scope: tables ? 'selected' : 'all', tables }, { catalog, focused });
  }
  const nonce = randomBytes(18).toString('base64');
  const panel = vscode.window.createWebviewPanel('rocketbrain.rowSearch', 'Full-Text Search',
    vscode.ViewColumn.One, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
  return new Promise(resolve => {
    let closed = false;
    const finish = value => {
      if (closed) return;
      closed = true;
      resolve(value);
      panel.dispose();
    };
    panel.onDidDispose(() => finish(undefined));
    panel.webview.onDidReceiveMessage(async message => {
      if (closed) return;
      if (message?.type === 'cancel') return finish(undefined);
      if (message?.type === 'ready') {
        const objects = Object.fromEntries(columnScopes.map(scope => [scope.value,
          availableObjects(catalog, scope.value).map(table => ({ name: table.name, kind: table.kind }))]));
        await panel.webview.postMessage({ type: 'init', catalog: { database: catalog.database, label, objects },
          focused: focused?.name, options: draft });
      } else if (message?.type === 'submit') {
        try { finish(searchDialogRequest(message.request, { catalog, focused })); }
        catch (error) { await panel.webview.postMessage({ type: 'error', message: error.message }); }
      }
    });
    panel.webview.html = dialogHtml(nonce);
  });
}

module.exports = { pickRowSearchOptions, pickRowSearchDialog, searchDialogRequest, searchIssue };
