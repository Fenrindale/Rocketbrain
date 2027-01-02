'use strict';

const { randomBytes } = require('node:crypto');

// The inside of the SQL Generator tool window as DataGrip 2026.3 draws it below the editors (orig-dg/pages-0462, sg0-sg8, 2026-12-22):
// a column of two tabs on the left (the options, and Dump), the options of the chosen tab, the generated text with line numbers, and a
// column of three tools on the right (Copy to Clipboard, Save into File, Open in Console). The tool window's header with its name, Options
// and Hide is the workbench's own. The icons are Rocketbrain's own drawings, and the words of the tips are Rocketbrain's own.
const icon = path => `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor"
stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
const ICONS = {
  options: icon('<circle cx="8" cy="8" r="2"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"/>'),
  dump: icon('<path d="M2.5 2.5h9l2 2v9h-11z"/><path d="M5 2.5v3.5h5V2.5M5 13.5V9.5h6v4"/>'),
  copy: icon('<rect x="5.5" y="5.5" width="8" height="8" rx="1"/><path d="M3.5 10.5h-1v-8h8v1"/>'),
  save: icon('<path d="M2.5 2.5h9l2 2v9h-11z"/><path d="M5 2.5v3.5h5V2.5M5 13.5V9.5h6v4"/>'),
  console: icon('<rect x="1.5" y="2.5" width="13" height="11" rx="1"/><path d="M4 6l2.5 2L4 10M8 10.5h4"/>'),
  folder: icon('<path d="M1.5 3.5h4.5l1.5 1.5h7v8h-13z"/>'),
  gear: icon('<circle cx="8" cy="8" r="2"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"/>')
};
const MODES = [['create', 'Creation script completely'], ['asIs', "Definitions 'as is'"], ['truncate', 'Truncate table'], ['drop', 'Drop objects']];
const QUALIFY = [['auto', 'Auto'], ['never', 'Never'], ['always', 'Always']];
const PLACES = [['column', 'Inside column'], ['table', 'Inside table'], ['after', 'After table']];
const FILES = [['database', 'File per object by schema and database'], ['type', 'File per object by schema and type'], ['schema', 'File per object by schema'], ['order', 'File per object with order'], ['object', 'File per object']];

const escapeHtml = text => String(text).replace(/[&<>"']/gu, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const select = (id, rows, tip) => `<select id="${id}" title="${escapeHtml(tip)}">${rows.map(([value, label]) => `<option value="${value}">${escapeHtml(label)}</option>`).join('')}</select>`;
// A box that does nothing in Rocketbrain stays off, so its row can be seen but not changed.
const box = (id, label, tip, { checked = false, off = false } = {}) =>
  `<label class="box" id="${id}-row" title="${escapeHtml(tip)}"><input type="checkbox" id="${id}"${checked ? ' checked' : ''}${off ? ' disabled' : ''}><span>${escapeHtml(label)}</span></label>`;

function webviewHtml(webview) {
  const nonce = randomBytes(16).toString('base64');
  return `<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<style nonce="${nonce}">
html,body{height:100%}
/* No padding: Code OSS gives webview bodies 20 px on each side. */
body{margin:0;padding:0;overflow:hidden;color:var(--vscode-foreground);font:var(--vscode-font-size) var(--vscode-font-family);background:var(--vscode-panel-background);
  display:grid;grid-template-columns:50px 345px minmax(0,1fr) 40px;user-select:none}
.tabs{display:flex;flex-direction:column;align-items:center;gap:3px;padding-top:6px;border-right:1px solid var(--vscode-panel-border,var(--vscode-widget-border))}
.tool{width:30px;height:30px;display:grid;place-items:center;padding:0;border:0;border-radius:4px;background:none;color:inherit}
.tool:hover:not(:disabled){background:var(--vscode-toolbar-hoverBackground)}
.tool[aria-selected="true"]{background:var(--vscode-inputOption-activeBackground,var(--vscode-toolbar-activeBackground))}
.tool:disabled{opacity:.4}
.tool:focus-visible,select:focus-visible,input:focus-visible,button:focus-visible{outline:1px solid var(--vscode-focusBorder)}
.pane{padding:6px 8px 0 8px;overflow:auto;border-right:1px solid var(--vscode-panel-border,var(--vscode-widget-border))}
.pane[hidden]{display:none}
.row{display:flex;align-items:center;gap:6px;height:38px;white-space:nowrap}.row[hidden]{display:none}
.row label{flex:none}
select,input[type=text]{flex:1;min-width:0;height:34px;box-sizing:border-box;font:inherit;color:var(--vscode-dropdown-foreground);background:var(--vscode-dropdown-background);
  border:1px solid var(--vscode-dropdown-border,var(--vscode-widget-border));border-radius:4px;padding:0 8px;margin:0}
input[type=text]{color:var(--vscode-input-foreground);background:var(--vscode-input-background)}
select:disabled,input:disabled,button:disabled{opacity:.5}
.square{width:34px;height:34px;flex:none;display:grid;place-items:center;padding:0;color:inherit;background:none;border:1px solid var(--vscode-widget-border);border-radius:4px}
.box{display:flex;align-items:center;gap:8px;height:29px;padding-left:4px}.box[hidden]{display:none}
.box input{margin:0}
.wide{height:30px;padding:0 14px;font:inherit;color:var(--vscode-button-secondaryForeground);background:var(--vscode-button-secondaryBackground);border:1px solid var(--vscode-widget-border);border-radius:4px}
.text{display:flex;min-width:0;overflow:auto;outline:none;font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size);line-height:22px;
  background:var(--vscode-editor-background);user-select:text}
.lines{flex:none;padding:0 14px 0 8px;text-align:right;color:var(--vscode-editorLineNumber-foreground);user-select:none;white-space:pre}
.code{flex:1;margin:0;padding:0 8px 0 4px;white-space:pre;font:inherit;line-height:inherit}
.problem{padding:8px;color:var(--vscode-descriptionForeground);white-space:normal;font-family:var(--vscode-font-family)}
.k{color:var(--vscode-debugTokenExpression-name,#cf8e6d)}.n{color:var(--vscode-debugTokenExpression-number,#2aacb8)}
.s{color:var(--vscode-debugTokenExpression-string,#6aab73)}.c{color:var(--vscode-editorLineNumber-foreground);font-style:italic}
.side{display:flex;flex-direction:column;align-items:center;gap:0;padding-top:6px}
</style></head><body>
<div class="tabs" role="tablist" aria-orientation="vertical">
  <button class="tool" role="tab" id="tab-options" aria-selected="true" title="Options">${ICONS.options}</button>
  <button class="tool" role="tab" id="tab-dump" aria-selected="false" title="Dump">${ICONS.dump}</button>
</div>
<div class="pane" id="options" role="tabpanel">
  <div class="row"><label for="mode">Generate:</label>${select('mode', MODES, 'What the text makes or does')}</div>
  <div class="row" id="qualify-row"><label for="qualify">Qualify objects with schema names:</label>${select('qualify', QUALIFY,
    'Whether the schema stands in front of the names. Never: in front of none. Always: in front of every name the statements make or use.')}</div>
  <div class="row" id="place-row"><label for="place">Place constraints:</label>${select('place', PLACES,
    'Where the keys of a table go. Inside column: a key of one column stands below that column. Inside table: every key stands below the columns. After table: statements after the table add them.')}</div>
  ${box('surrogate', 'Use surrogate (auto-generated) names', 'Write the names that the server made itself for constraints without one. Without it they are left out, and the server makes them again.')}
  ${box('regenerate', 'Regenerate database-provided code', 'Rocketbrain does not do this yet.', { off: true })}
  ${box('exists', 'Use IF EXISTS syntax', 'Drop only what is there.')}
  ${box('cascade', 'Use DROP CASCADE syntax', 'Drop what depends on the object as well, where the engine has CASCADE. SQLite has none.', { off: true })}
  ${box('reformat', 'Reformat generated code', 'Lay the text out as the code style of SQL says.')}
</div>
<div class="pane" id="dump" role="tabpanel" hidden>
  <div class="row"><label for="path">Path:</label><input type="text" id="path" spellcheck="false" title="The folder the files go to. It is made when it is not there."><button class="square" id="folder" title="Choose a folder">${ICONS.folder}</button></div>
  <div class="row"><label for="layout">Layout:</label><select id="layout" title="Which files the objects go to"><option value="" hidden>&lt;unknown&gt;</option>${FILES.map(([value, label]) => `<option value="${value}">${escapeHtml(label)}</option>`).join('')}</select><button class="square" disabled title="Rocketbrain has no layouts of your own yet.">${ICONS.gear}</button></div>
  <div class="row"><button class="wide" id="dump-run" disabled>Dump</button></div>
</div>
<div class="text" id="text" tabindex="0" aria-label="Generated SQL"><div class="lines" id="lines">1</div><pre class="code" id="code"></pre></div>
<div class="side">
  <button class="tool" id="copy" title="Copy to Clipboard" disabled>${ICONS.copy}</button>
  <button class="tool" id="save" title="Save into File" disabled>${ICONS.save}</button>
  <button class="tool" id="console" title="Open in Console" disabled>${ICONS.console}</button>
</div>
<script nonce="${nonce}">
const api = acquireVsCodeApi(), $ = id => document.getElementById(id);
const KEYWORDS = new Set(('abort action add after all alter always analyze and as asc autoincrement before begin between by cascade case cast check collate column commit conflict constraint ' +
  'create cross current default deferrable deferred delete desc distinct drop each else end escape except exists fail filter foreign from full generated glob group having if ignore immediate ' +
  'in index initially inner insert instead intersect into is isnull join key left like limit match natural no not notnull null of offset on or order outer primary recursive references ' +
  'regexp reindex release rename replace restrict right rollback row rowid select set stored strict table temp temporary then to transaction trigger union unique update using values view ' +
  'virtual when where with without integer int text real blob numeric varchar decimal boolean date datetime char double float bigint smallint tinyint').split(' '));
const WORDS = /(--[^\\n]*)|('(?:[^']|'')*')|("(?:[^"]|"")*"|\`[^\`]*\`|\\[[^\\]\\n]*\\])|(\\b\\d+(?:\\.\\d+)?\\b)|([A-Za-z_][A-Za-z0-9_$]*)|([^])/gu;
const esc = text => text.replace(/[&<>]/gu, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]);
function paint(text) {
  return text.replace(WORDS, (all, comment, string, quoted, number, word) => comment ? '<span class="c">' + esc(comment) + '</span>' : string ? '<span class="s">' + esc(string) + '</span>'
    : number ? '<span class="n">' + number + '</span>' : word && KEYWORDS.has(word.toLowerCase()) ? '<span class="k">' + word + '</span>' : esc(all));
}
let state = { options: {}, text: '', ready: false };
function draw() {
  const { options, text, problem, ready } = state, mode = options.mode ?? 'create', can = state.can ?? {};
  // What the engine of the object cannot do stays in its place, turned off.
  for (const choice of $('mode').options) choice.disabled = Array.isArray(can.modes) && !can.modes.includes(choice.value);
  $('place').disabled = can.place === false;
  for (const choice of $('place').options) choice.disabled = choice.value === 'after' && can.after === false;
  $('surrogate').disabled = can.surrogate !== true;
  $('reformat').disabled = can.reformat !== true;
  $('surrogate').checked = options.surrogate === true;
  $('reformat').checked = options.reformat === true;
  $('exists').disabled = can.exists === false;
  $('cascade').disabled = can.cascade !== true;
  for (const id of ['mode', 'qualify', 'place']) if (options[id] !== undefined) $(id).value = options[id];
  $('exists').checked = options.ifExists === true;
  $('cascade').checked = options.cascade === true;
  // Truncate shows Generate alone, and Drop its own boxes.
  $('qualify-row').hidden = mode === 'truncate';
  $('place-row').hidden = mode === 'truncate' || mode === 'drop';
  for (const id of ['surrogate', 'regenerate']) $(id + '-row').hidden = mode === 'truncate' || mode === 'drop';
  for (const id of ['exists', 'cascade']) $(id + '-row').hidden = mode !== 'drop';
  $('reformat-row').hidden = mode === 'truncate';
  const code = $('code'), lines = $('lines');
  if (problem) { code.innerHTML = '<div class="problem">' + esc(problem) + '</div>'; lines.textContent = ''; }
  else { code.innerHTML = paint(text); lines.textContent = text.split('\\n').map((_line, at) => at + 1).join('\\n'); }
  for (const id of ['copy', 'save', 'console']) $(id).disabled = !ready || !text;
  const dump = state.dump ?? {};
  // What is being typed stays as it is.
  if (document.activeElement !== $('path')) $('path').value = dump.path ?? '';
  $('layout').value = dump.layout ?? ''; $('dump-run').disabled = dump.ready !== true;
}
$('path').addEventListener('input', () => api.postMessage({ type: 'dumpPath', value: $('path').value }));
$('layout').addEventListener('change', () => api.postMessage({ type: 'dumpLayout', value: $('layout').value }));
$('folder').addEventListener('click', () => api.postMessage({ type: 'dumpFolder' }));
$('dump-run').addEventListener('click', () => api.postMessage({ type: 'dump' }));
for (const id of ['mode', 'qualify', 'place']) $(id).addEventListener('change', () => api.postMessage({ type: 'option', key: id, value: $(id).value }));
for (const id of ['surrogate', 'reformat']) $(id).addEventListener('change', () => api.postMessage({ type: 'option', key: id, value: $(id).checked }));
$('exists').addEventListener('change', () => api.postMessage({ type: 'option', key: 'ifExists', value: $('exists').checked }));
$('cascade').addEventListener('change', () => api.postMessage({ type: 'option', key: 'cascade', value: $('cascade').checked }));
for (const id of ['copy', 'save', 'console']) $(id).addEventListener('click', () => api.postMessage({ type: id }));
function choose(tab) {
  for (const name of ['options', 'dump']) { $('tab-' + name).setAttribute('aria-selected', String(name === tab)); $(name).hidden = name !== tab; }
}
$('tab-options').addEventListener('click', () => choose('options'));
$('tab-dump').addEventListener('click', () => choose('dump'));
// Ctrl+A in the text chooses all of it, as in an editor.
$('text').addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'a') {
    event.preventDefault(); const range = document.createRange(); range.selectNodeContents($('code')); const chosen = getSelection(); chosen.removeAllRanges(); chosen.addRange(range);
  }
});
window.addEventListener('message', ({ data }) => {
  if (data?.type === 'state') { state = data; draw(); }
  else if (data?.type === 'focusText') $('text').focus();
});
api.postMessage({ type: 'ready' });
</script></body></html>`;
}

module.exports = { webviewHtml, MODES, QUALIFY, PLACES };
