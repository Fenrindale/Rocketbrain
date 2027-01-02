'use strict';

const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { addRow, deleteRow, fragmentText, openDelimited, openXlsx, editCell, readFragment, saveDelimited } = require('./tabular-file');

const commandId = 'rocketbrain.db.editAsTable', fragmentCommandId = 'rocketbrain.db.editFragmentAsTable';
const pageSize = 20;

function fileUri(vscode, target) {
  const uri = target?.resourceUri || target || vscode.window.activeTextEditor?.document?.uri;
  if (uri?.scheme !== 'file' || uri.authority || typeof uri.fsPath !== 'string') {
    throw Error('Open a local CSV, TSV or XLSX file in Files or the editor.');
  }
  if (!/\.(?:csv|tsv|xlsx)$/i.test(uri.fsPath)) throw Error('Edit as Table supports local .csv, .tsv and .xlsx files.');
  return uri;
}

/** How a delimited text is read: { delimiter, hasHeader }, or undefined when the question was left. Of a piece of a text the sign that it has comes first. */
async function chooseDelimiter(vscode, title, text) {
  const all = [
    { label: 'CSV · comma-separated', description: 'Quoted fields and multiline values', delimiter: ',' },
    { label: 'TSV · tab-separated', description: 'Quoted fields and multiline values', delimiter: '\t' }
  ];
  const format = await vscode.window.showQuickPick(text?.includes('\t') ? all.reverse() : all, { title, placeHolder: text === undefined ? 'Choose the separator for the file' : 'Choose the separator for the selected text' });
  if (!format) return undefined;
  const headers = await vscode.window.showQuickPick([
    { label: 'First row contains column names', value: true },
    { label: 'First row is data', value: false }
  ], { title: `${title} · Headers` });
  return headers && { delimiter: format.delimiter, hasHeader: headers.value };
}

async function chooseFormat(vscode, file) {
  const extension = path.extname(file).toLowerCase();
  if (extension === '.xlsx') {
    const listing = await openXlsx(file);
    const sheet = await vscode.window.showQuickPick(listing.sheets.map(item => ({
      label: item.name, description: `Sheet ${item.id}${item.state !== 'visible' ? ` · ${item.state}` : ''}`, sheetId: item.id
    })), { title: 'Edit as Table · Choose Worksheet', placeHolder: 'XLSX opens read-only' });
    if (!sheet) return;
    const headers = await vscode.window.showQuickPick([
      { label: 'First row contains column names', value: true },
      { label: 'First row is data', value: false }
    ], { title: 'Edit as Table · Worksheet Headers' });
    if (!headers) return;
    return openXlsx(file, { sheetId: sheet.sheetId, hasHeader: headers.value });
  }
  const format = await chooseDelimiter(vscode, 'Configure CSV Format');
  return format && openDelimited(file, format);
}

function pageSnapshot(model, page) {
  const pages = Math.max(1, Math.ceil(model.rows.length / pageSize));
  const current = Math.max(0, Math.min(page, pages - 1));
  return { kind: 'snapshot', file: path.basename(model.file), format: model.kind === 'xlsx' ?
    `XLSX · ${model.sheetName} · read-only` : model.delimiter === ',' ? 'CSV' : 'TSV',
    headers: model.headers, rows: model.rows.slice(current * pageSize, (current + 1) * pageSize),
    offset: current * pageSize, page: current + 1, pages, total: model.rows.length,
    dirty: model.dirty, readOnly: model.readOnly, ...model.isFragment && { isFragment: true } };
}

function webviewHtml(nonce) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<style nonce="${nonce}">body{font:13px var(--vscode-font-family);color:var(--vscode-foreground);background:var(--vscode-editor-background);margin:0}
header{display:flex;align-items:center;gap:9px;padding:9px;border-bottom:1px solid var(--vscode-panel-border);position:sticky;top:0;background:var(--vscode-editor-background);z-index:1}
button{color:var(--vscode-button-foreground);background:var(--vscode-button-background);border:0;padding:5px 10px;cursor:pointer}
button:disabled{opacity:.45;cursor:default} .muted{color:var(--vscode-descriptionForeground)} #status{margin-left:auto}
.scroll{overflow:auto;height:calc(100vh - 50px)} table{border-collapse:collapse;white-space:nowrap} th,td{border:1px solid var(--vscode-panel-border);padding:2px 5px;min-width:100px}
th{background:var(--vscode-editorGroupHeader-tabsBackground);position:sticky;top:0;text-align:left}td textarea{font:inherit;box-sizing:border-box;width:100%;min-width:100px;min-height:23px;color:inherit;background:transparent;border:0;resize:vertical}td textarea:focus{outline:1px solid var(--vscode-focusBorder)}
td .cell{white-space:pre-wrap;max-width:320px;overflow-wrap:anywhere}.rownum{min-width:40px;color:var(--vscode-descriptionForeground)}</style></head>
<body><header><strong id="filename">Table</strong><span id="format" class="muted"></span>
<button id="configure">Configure format</button><button id="add" disabled title="Add Row">Add Row</button><button id="delete" disabled title="Delete Row">Delete Row</button><button id="save" disabled>Save file</button><button id="previous" disabled>Previous</button>
<span id="page" class="muted"></span><button id="next">Next</button><span id="status" role="status"></span></header>
<div class="scroll"><table><thead id="columns"></thead><tbody id="rows"></tbody></table></div>
<script nonce="${nonce}">const vscode=acquireVsCodeApi();let current,chosen;
const byId=id=>document.getElementById(id);const send=(kind,extra={})=>vscode.postMessage({kind,...extra});
byId('configure').onclick=()=>send('configure');byId('save').onclick=()=>send('save');
byId('add').onclick=()=>send('addRow',{row:chosen===undefined?undefined:chosen+1});byId('delete').onclick=()=>{if(chosen!==undefined)send('deleteRow',{row:chosen})};
byId('previous').onclick=()=>send('page',{page:current.page-2});byId('next').onclick=()=>send('page',{page:current.page});
window.addEventListener('message',event=>{const value=event.data;if(value.kind==='error'){byId('status').textContent=value.message;return}
if(value.kind==='changed'){byId('status').textContent=value.isFragment?'Written into the text':'Unsaved changes';byId('save').disabled=Boolean(value.isFragment);return}
if(value.kind!=='snapshot')return;current=value;byId('filename').textContent=value.file;byId('format').textContent=value.format;
byId('page').textContent=value.page+' / '+value.pages+' · '+value.total+' rows';byId('status').textContent=value.note||(value.dirty?'Unsaved changes':value.readOnly?'Read-only':value.isFragment?'':'Saved');byId('save').hidden=Boolean(value.isFragment);
chosen=value.row;byId('add').disabled=value.readOnly;byId('delete').disabled=value.readOnly||chosen===undefined;
byId('save').disabled=value.readOnly||!value.dirty;byId('previous').disabled=value.page<=1;byId('next').disabled=value.page>=value.pages;
const head=byId('columns'),body=byId('rows');head.replaceChildren();body.replaceChildren();const tr=document.createElement('tr');
const number=document.createElement('th');number.textContent='#';number.className='rownum';tr.append(number);
value.headers.forEach(label=>{const th=document.createElement('th');th.textContent=label;tr.append(th)});head.append(tr);
value.rows.forEach((row,index)=>{const line=document.createElement('tr'),n=document.createElement('td');n.textContent=String(value.offset+index+1);n.className='rownum';line.append(n);
if(value.offset+index===value.row)line.dataset.chosen='true';row.forEach((cell,column)=>{const td=document.createElement('td');if(value.readOnly){const span=document.createElement('span');span.className='cell';span.textContent=cell;td.append(span)}
else{const input=document.createElement('textarea');input.rows=1;input.value=cell;input.addEventListener('focus',()=>{chosen=value.offset+index;byId('delete').disabled=false});input.addEventListener('change',()=>send('edit',{row:value.offset+index,column,value:input.value}));td.append(input)}line.append(td)});body.append(line)});
const line=body.querySelector('[data-chosen] textarea');if(line)line.focus()});send('ready');</script></body></html>`;
}

function registerTabularFiles(context, vscode) {
  const panels = new Set();
  let disposed = false;
  function show(title) {
    const panel = vscode.window.createWebviewPanel('rocketbrain.tabularFile', title, vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
    panels.add(panel); panel.webview.html = webviewHtml(randomBytes(16).toString('base64')); return panel;
  }
  /**
   * Edit as Table… of the selected text of an editor, in a tab below it. Each change is written into the text at once, where Undo takes it back, and the table follows what somebody changes
   * in that part of the text. Once the text is closed the table can only be read.
   */
  async function openFragment() {
    if (disposed) throw Error('The file table view is closed.');
    const editor = vscode.window.activeTextEditor, document = editor?.document; if (!document || editor.selection.isEmpty) throw Error('Select the lines that are a table first.');
    const { selection } = editor, name = path.basename(document.uri.fsPath || document.uri.path), version = document.version, selected = document.getText(selection);
    let from = document.offsetAt(selection.start), to = document.offsetAt(selection.end), format = await chooseDelimiter(vscode, `Configure CSV Format for ${name} Fragment`, selected); if (!format) return { state: 'cancelled' };
    if (document.isClosed || document.version !== version) throw Error('The text changed meanwhile. Select the lines again.');
    const eol = document.eol === vscode.EndOfLine?.CRLF ? '\r\n' : '\n', read = () => readFragment(document.getText(new vscode.Range(document.positionAt(from), document.positionAt(to))), { name: `${name} (fragment)`, ...format, eol });
    let model = read(), page = 0, row, isOwn = false, queue = Promise.resolve();
    await vscode.commands.executeCommand('workbench.action.newGroupBelow'); const panel = show(`${name} (fragment)`);
    const display = note => panel.webview.postMessage({ ...pageSnapshot(model, page), ...row !== undefined && { row }, ...note && { note } });
    async function write() {
      if (document.isClosed) throw Error('The text is closed.');
      const text = fragmentText(model), old = document.getText(new vscode.Range(document.positionAt(from), document.positionAt(to))); let head = 0, tail = 0; const most = Math.min(old.length, text.length);
      while (head < most && old[head] === text[head]) head++; while (tail < most - head && old.at(-1 - tail) === text.at(-1 - tail)) tail++;
      // No half of a line end and no half of a character.
      const isSplit = at => /[\r\ud800-\udbff]/u.test(old[at - 1] ?? '') || /[\r\ud800-\udbff]/u.test(text[at - 1] ?? ''); while (head && isSplit(head)) head--; while (tail && /[\n\udc00-\udfff]/u.test(old[old.length - tail])) tail--;
      if (old === text) return; const change = new vscode.WorkspaceEdit(); change.replace(document.uri, new vscode.Range(document.positionAt(from + head), document.positionAt(from + old.length - tail)), text.slice(head, text.length - tail)); isOwn = true;
      let isDone = false; try { isDone = await vscode.workspace.applyEdit(change); } finally { isOwn = false; }
      if (!isDone) { model = read(); await display(); throw Error('The text cannot be changed.'); } model.dirty = false;
    }
    const handle = async message => {
      if (message?.kind === 'ready') return display();
      if (message?.kind === 'page') { if (!Number.isSafeInteger(message.page)) throw Error('Invalid table page.'); page = message.page; row = undefined; return display(); }
      if (message?.kind === 'edit') { editCell(model, message.row, message.column, message.value); await write(); return panel.webview.postMessage({ kind: 'changed', isFragment: true }); }
      if (message?.kind === 'addRow' || message?.kind === 'deleteRow') { row = message.kind === 'addRow' ? addRow(model, message.row) : deleteRow(model, message.row); if (!model.rows.length) row = undefined; page = Math.floor((row ?? 0) / pageSize); await write(); return display('Written into the text'); }
      if (message?.kind === 'configure') { const next = await chooseDelimiter(vscode, `Configure CSV Format for ${name} Fragment`, selected); if (!next) return display(); const before = format; format = next; try { model = read(); } catch (error) { format = before; throw error; } page = 0; row = undefined; return display(); }
    };
    const take = work => { queue = queue.then(work).catch(error => panel.webview.postMessage({ kind: 'error', message: error.message })); };
    const listeners = [panel.webview.onDidReceiveMessage(message => take(() => handle(message))), vscode.workspace.onDidChangeTextDocument(event => {
      if (event.document !== document) return; let isInside = false;
      for (const { rangeOffset, rangeLength, text } of [...event.contentChanges].sort((a, b) => b.rangeOffset - a.rangeOffset)) {
        const end = rangeOffset + rangeLength, grown = text.length - rangeLength;
        if (end <= from && !(isOwn && end === from && rangeLength === 0)) { from += grown; to += grown; } else if (rangeOffset < to || isOwn) { isInside = true; if (rangeOffset < from) from = rangeOffset; to = Math.max(from, Math.max(to, end) + grown); }
      }
      // The rows come again without one in front, or the table would take the focus from the editor.
      if (isInside && !isOwn) take(() => { row = undefined; try { model = read(); } catch (error) { model = { ...model, readOnly: true }; void display(); throw error; } return display(); });
    }), vscode.workspace.onDidCloseTextDocument(closed => { if (closed === document) take(() => { row = undefined; model = { ...model, readOnly: true }; return display('The text is closed'); }); })];
    panel.onDidDispose(() => { for (const listener of listeners) listener.dispose(); panels.delete(panel); });
    return { state: 'opened', panel, get model() { return model; }, get place() { return [from, to]; }, whenIdle: () => queue };
  }
  async function open(target) {
    if (disposed) throw Error('The file table view is closed.');
    const uri = fileUri(vscode, target);
    let model = await chooseFormat(vscode, uri.fsPath);
    if (!model) return { state: 'cancelled' };
    const panel = show(`${path.basename(uri.fsPath)} · Data`);
    let page = 0, row, queue = Promise.resolve();
    const display = () => panel.webview.postMessage({ ...pageSnapshot(model, page), ...row !== undefined && { row } });
    const handle = async message => {
      if (!message || typeof message.kind !== 'string') return;
      if (message.kind === 'ready') return display();
      if (message.kind === 'page') {
        if (!Number.isSafeInteger(message.page)) throw Error('Invalid table page.');
        page = message.page; row = undefined;
        return display();
      }
      if (message.kind === 'addRow' || message.kind === 'deleteRow') {
        row = message.kind === 'addRow' ? addRow(model, message.row) : deleteRow(model, message.row); if (!model.rows.length) row = undefined; page = Math.floor((row ?? 0) / pageSize);
        return display();
      }
      if (message.kind === 'edit') {
        editCell(model, message.row, message.column, message.value);
        return panel.webview.postMessage({ kind: 'changed' });
      }
      if (message.kind === 'save') {
        if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before saving a CSV or TSV file.');
        const currentPath = process.platform === 'win32' ? uri.fsPath.toLowerCase() : uri.fsPath;
        if (vscode.workspace.textDocuments?.some(document => document.isDirty && document.uri?.scheme === 'file' &&
          (process.platform === 'win32' ? document.uri.fsPath.toLowerCase() : document.uri.fsPath) === currentPath)) {
          throw Error('Save or discard changes in the text editor before saving this table.');
        }
        await saveDelimited(model);
        return display();
      }
      if (message.kind === 'configure') {
        if (model.dirty) {
          const answer = await vscode.window.showWarningMessage('Discard unsaved table edits and configure the format again?',
            { modal: true }, 'Discard edits');
          if (answer !== 'Discard edits') return display();
        }
        const next = await chooseFormat(vscode, uri.fsPath);
        if (next) { model = next; page = 0; row = undefined; }
        return display();
      }
    };
    const listener = panel.webview.onDidReceiveMessage(message => {
      queue = queue.then(() => handle(message)).catch(error => panel.webview.postMessage({ kind: 'error', message: error.message }));
    });
    panel.onDidDispose(() => { listener.dispose(); panels.delete(panel); });
    return { state: 'opened', uri, panel, get model() { return model; }, whenIdle: () => queue };
  }
  const commands = [vscode.commands.registerCommand(commandId, open), vscode.commands.registerCommand(fragmentCommandId, () => openFragment().catch(error => vscode.window.showErrorMessage(error.message)))];
  context.subscriptions.push(...commands);
  return { commandId, open, openFragment, dispose() { disposed = true; for (const command of commands) command.dispose(); for (const panel of panels) panel.dispose(); } };
}

module.exports = { registerTabularFiles, fileUri, chooseFormat, pageSnapshot, webviewHtml, commandId, fragmentCommandId };
