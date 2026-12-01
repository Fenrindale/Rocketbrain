'use strict';

const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { openDelimited, openXlsx, editCell, saveDelimited } = require('./tabular-file');

const commandId = 'rocketbrain.db.editAsTable';
const pageSize = 20;

function fileUri(vscode, target) {
  const uri = target?.resourceUri || target || vscode.window.activeTextEditor?.document?.uri;
  if (uri?.scheme !== 'file' || uri.authority || typeof uri.fsPath !== 'string') {
    throw Error('Open a local CSV, TSV or XLSX file in Files or the editor.');
  }
  if (!/\.(?:csv|tsv|xlsx)$/i.test(uri.fsPath)) throw Error('Edit as Table supports local .csv, .tsv and .xlsx files.');
  return uri;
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
  const format = await vscode.window.showQuickPick([
    { label: 'CSV · comma-separated', description: 'Quoted fields and multiline values', delimiter: ',' },
    { label: 'TSV · tab-separated', description: 'Quoted fields and multiline values', delimiter: '\t' }
  ], { title: 'Configure CSV Format', placeHolder: 'Choose the separator for the file' });
  if (!format) return;
  const headers = await vscode.window.showQuickPick([
    { label: 'First row contains column names', value: true },
    { label: 'First row is data', value: false }
  ], { title: 'Configure CSV Format · Headers' });
  if (!headers) return;
  return openDelimited(file, { delimiter: format.delimiter, hasHeader: headers.value });
}

function pageSnapshot(model, page) {
  const pages = Math.max(1, Math.ceil(model.rows.length / pageSize));
  const current = Math.max(0, Math.min(page, pages - 1));
  return { kind: 'snapshot', file: path.basename(model.file), format: model.kind === 'xlsx' ?
    `XLSX · ${model.sheetName} · read-only` : model.delimiter === ',' ? 'CSV' : 'TSV',
    headers: model.headers, rows: model.rows.slice(current * pageSize, (current + 1) * pageSize),
    offset: current * pageSize, page: current + 1, pages, total: model.rows.length,
    dirty: model.dirty, readOnly: model.readOnly };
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
<button id="configure">Configure format</button><button id="save" disabled>Save file</button><button id="previous" disabled>Previous</button>
<span id="page" class="muted"></span><button id="next">Next</button><span id="status" role="status"></span></header>
<div class="scroll"><table><thead id="columns"></thead><tbody id="rows"></tbody></table></div>
<script nonce="${nonce}">const vscode=acquireVsCodeApi();let current;
const byId=id=>document.getElementById(id);const send=(kind,extra={})=>vscode.postMessage({kind,...extra});
byId('configure').onclick=()=>send('configure');byId('save').onclick=()=>send('save');
byId('previous').onclick=()=>send('page',{page:current.page-2});byId('next').onclick=()=>send('page',{page:current.page});
window.addEventListener('message',event=>{const value=event.data;if(value.kind==='error'){byId('status').textContent=value.message;return}
if(value.kind==='changed'){byId('status').textContent='Unsaved changes';byId('save').disabled=false;return}
if(value.kind!=='snapshot')return;current=value;byId('filename').textContent=value.file;byId('format').textContent=value.format;
byId('page').textContent=value.page+' / '+value.pages+' · '+value.total+' rows';byId('status').textContent=value.dirty?'Unsaved changes':value.readOnly?'Read-only':'Saved';
byId('save').disabled=value.readOnly||!value.dirty;byId('previous').disabled=value.page<=1;byId('next').disabled=value.page>=value.pages;
const head=byId('columns'),body=byId('rows');head.replaceChildren();body.replaceChildren();const tr=document.createElement('tr');
const number=document.createElement('th');number.textContent='#';number.className='rownum';tr.append(number);
value.headers.forEach(label=>{const th=document.createElement('th');th.textContent=label;tr.append(th)});head.append(tr);
value.rows.forEach((row,index)=>{const line=document.createElement('tr'),n=document.createElement('td');n.textContent=String(value.offset+index+1);n.className='rownum';line.append(n);
row.forEach((cell,column)=>{const td=document.createElement('td');if(value.readOnly){const span=document.createElement('span');span.className='cell';span.textContent=cell;td.append(span)}
else{const input=document.createElement('textarea');input.rows=1;input.value=cell;input.addEventListener('change',()=>send('edit',{row:value.offset+index,column,value:input.value}));td.append(input)}line.append(td)});body.append(line)});
});send('ready');</script></body></html>`;
}

function registerTabularFiles(context, vscode) {
  const panels = new Set();
  let disposed = false;
  async function open(target) {
    if (disposed) throw Error('The file table view is closed.');
    const uri = fileUri(vscode, target);
    let model = await chooseFormat(vscode, uri.fsPath);
    if (!model) return { state: 'cancelled' };
    const panel = vscode.window.createWebviewPanel('rocketbrain.tabularFile',
      `${path.basename(uri.fsPath)} · Data`, vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
    panels.add(panel);
    const nonce = randomBytes(16).toString('base64');
    panel.webview.html = webviewHtml(nonce);
    let page = 0, queue = Promise.resolve();
    const display = () => panel.webview.postMessage(pageSnapshot(model, page));
    const handle = async message => {
      if (!message || typeof message.kind !== 'string') return;
      if (message.kind === 'ready') return display();
      if (message.kind === 'page') {
        if (!Number.isSafeInteger(message.page)) throw Error('Invalid table page.');
        page = message.page;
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
        if (next) { model = next; page = 0; }
        return display();
      }
    };
    const listener = panel.webview.onDidReceiveMessage(message => {
      queue = queue.then(() => handle(message)).catch(error => panel.webview.postMessage({ kind: 'error', message: error.message }));
    });
    panel.onDidDispose(() => { listener.dispose(); panels.delete(panel); });
    return { state: 'opened', uri, panel, get model() { return model; }, whenIdle: () => queue };
  }
  const command = vscode.commands.registerCommand(commandId, open);
  context.subscriptions.push(command);
  return { commandId, open, dispose() { disposed = true; command.dispose(); for (const panel of panels) panel.dispose(); } };
}

module.exports = { registerTabularFiles, fileUri, chooseFormat, pageSnapshot, webviewHtml, commandId };
