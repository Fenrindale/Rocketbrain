'use strict';

const { randomBytes } = require('node:crypto');

// The inside of the TODO tool window as IntelliJ IDEA and DataGrip draw it (orig-idea/todo-toolwindow-0281.png,
// todo-current-file-0282.png, todo-item-preview-0282.png, todo-scope-based-0282.png; orig-dg/todo-toolwindow-0282.png):
// a column of tools on the left (Previous TODO, Next TODO, Filter TODO Items, Navigate with Single Click, Expand All, Collapse All,
// View Options on Project and Scope Based, Preview Source), the tree, and the preview of the selected item's source on the right.
// Scope Based puts a Scope: row above the tree. The tabs themselves sit in the tool window's header (rocketbrain.todo.tab).
// The icons are Rocketbrain's own drawings.
const icon = path => `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor"
stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
const ICONS = {
  previous: icon('<path d="M8 13V3M4 7l4-4 4 4"/>'),
  next: icon('<path d="M8 3v10M4 9l4 4 4-4"/>'),
  filter: icon('<path d="M2.5 3h9L8 7.5V12l-2 1V7.5z"/><path d="M12 11.5h2.5L13.2 13z" fill="currentColor"/>'),
  single: icon('<path d="M3 2.5h10M8 13.5V5M5 8l3-3 3 3"/>'),
  expand: icon('<path d="M5 6l3-3 3 3M5 10l3 3 3-3"/>'),
  collapse: icon('<path d="M5 3l3 3 3-3M5 13l3-3 3 3"/>'),
  options: icon('<path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>'),
  preview: icon('<rect x="2" y="2.5" width="12" height="11" rx="1"/><path d="M9 2.5v11M10.5 5.5h2M10.5 7.5h2M10.5 9.5h2"/>'),
  gear: icon('<circle cx="8" cy="8" r="2"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"/>'),
  chevronRight: icon('<path d="M6 4l4 4-4 4"/>'),
  chevronDown: icon('<path d="M4 6l4 4 4-4"/>'),
  file: icon('<path d="M4 1.5h5l3 3v10H4z"/><path d="M9 1.5v3h3"/>'),
  folder: icon('<path d="M1.5 3.5h4.5l1.5 1.5h7v8h-13z"/>'),
  search: icon('<circle cx="7" cy="7" r="4"/><path d="M10 10l3.5 3.5"/>'),
  root: icon('<rect x="2" y="2.5" width="12" height="11" rx="1"/><path d="M2 6h12"/>'),
};

function webviewHtml(webview) {
  const nonce = randomBytes(16).toString('base64');
  return `<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<style nonce="${nonce}">
html,body{height:100%}
/* No padding: Code OSS gives webview bodies 20 px on each side, which put the whole window 20 px right in the installed 0.283.0. */
body{margin:0;padding:0;overflow:hidden;color:var(--vscode-foreground);font:var(--vscode-font-size) var(--vscode-font-family);background:var(--vscode-panel-background);
  display:grid;grid-template-columns:39px minmax(0,1fr);user-select:none}
.tools{display:flex;flex-direction:column;padding:5px 0 0 7px;gap:0}
.tool{width:24px;height:26px;display:grid;place-items:center;padding:0;border:0;border-radius:4px;background:none;color:inherit}
.tool:hover:not(:disabled){background:var(--vscode-toolbar-hoverBackground)}
.tool[aria-pressed="true"]{background:var(--vscode-inputOption-activeBackground,var(--vscode-toolbar-activeBackground))}
.tool:disabled{opacity:.4}.tool[hidden]{display:none}
.tool:focus-visible,.menu-item:focus-visible{outline:1px solid var(--vscode-focusBorder)}
.main{display:flex;min-width:0;height:100vh}
.left{flex:1 1 50%;min-width:0;display:flex;flex-direction:column}
.main.no-preview .left{flex-basis:100%}
.scope{display:flex;align-items:center;height:38px;flex:none;padding-left:8px}.scope[hidden]{display:none}/* The label box is 36 px with 6 px after it (orig-idea/todo-scope-based-0282.json: label 96-132, combo from 138), whatever the font. */
.scope label{flex:none;width:36px;margin-right:6px;white-space:nowrap}
.scope select{width:300px;height:34px;box-sizing:border-box;font:inherit;color:var(--vscode-dropdown-foreground);background:var(--vscode-dropdown-background);
  border:1px solid var(--vscode-dropdown-border,var(--vscode-widget-border));border-radius:4px;padding:0 8px;margin:0}
.scope button{width:34px;height:34px;flex:none;font:inherit;color:inherit;background:var(--vscode-button-secondaryBackground);border:1px solid var(--vscode-widget-border);border-radius:4px}
#tree{flex:1;overflow:auto;outline:none;padding-top:4px}
.row{position:relative;display:flex;align-items:center;height:24px;margin:0 12px;border-radius:3px;white-space:nowrap;box-sizing:border-box}
.row.item{height:17px}
.row[aria-selected="true"]{background:var(--vscode-list-inactiveSelectionBackground)}
#tree:focus .row[aria-selected="true"]{background:var(--vscode-list-activeSelectionBackground);color:var(--vscode-list-activeSelectionForeground)}
.twisty{position:absolute;width:19px;height:100%;display:grid;place-items:center;opacity:.8}
.glyph{width:16px;height:16px;flex:none;margin-right:2px;opacity:.85}
.label{overflow:hidden;text-overflow:ellipsis;padding-left:2px}
.detail,.line{color:var(--vscode-descriptionForeground)}.detail{margin-left:8px}.line{margin-right:4px}
.todo{color:var(--vscode-editorInfo-foreground);font-style:italic}
/* The name of a file has the color of what Git tells of it. */
.label[data-state="A"],.label[data-state="C"]{color:var(--vscode-gitDecoration-addedResourceForeground)}.label[data-state="?"]{color:var(--vscode-gitDecoration-untrackedResourceForeground)}
.label[data-state="M"],.label[data-state="R"],.label[data-state="T"]{color:var(--vscode-gitDecoration-modifiedResourceForeground)}.label[data-state="U"]{color:var(--vscode-gitDecoration-conflictingResourceForeground)}
/* Speed Search: the typed text over the top of the tree, red when no row has it. */
.left{position:relative}
.search{position:absolute;z-index:5;top:2px;left:8px;display:flex;align-items:center;gap:6px;height:26px;box-sizing:border-box;padding:0 10px 0 6px;border:1px solid var(--vscode-focusBorder);border-radius:4px;
  color:var(--vscode-input-foreground);background:var(--vscode-input-background);white-space:pre}
.search[hidden]{display:none}.search svg{flex:none;opacity:.8}.search.none{color:var(--vscode-errorForeground)}
::highlight(rb-speed-search){color:var(--vscode-editor-foreground);background-color:var(--vscode-editor-findMatchBackground)}
.preview{flex:1 1 50%;min-width:0;border-left:1px solid var(--vscode-panel-border);position:relative;overflow:auto}
.preview[hidden]{display:none}
/* The empty preview's text sits across the middle a third of the way down, as in the originals. */
.empty{position:absolute;left:0;right:0;top:calc((100% - 17px) / 3);line-height:17px;text-align:center;color:var(--vscode-descriptionForeground)}
.empty[hidden]{display:none}
.code{font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size);line-height:22px;white-space:pre;user-select:text}
.code-line{display:flex}.code-line.current{background:var(--vscode-editor-lineHighlightBackground,rgba(128,128,128,.12))}
.gutter{width:30px;flex:none;text-align:right;padding-right:12px;color:var(--vscode-editorLineNumber-foreground)}
.current .gutter{color:var(--vscode-editorLineNumber-activeForeground)}
.mark{background:var(--vscode-editor-findMatchHighlightBackground)}
.menu{position:fixed;z-index:10;min-width:100px;padding:4px 0;background:var(--vscode-menu-background);color:var(--vscode-menu-foreground);
  border:1px solid var(--vscode-menu-border,var(--vscode-widget-border));border-radius:6px;box-shadow:0 2px 8px var(--vscode-widget-shadow)}
.menu[hidden]{display:none}
.menu-item{display:flex;align-items:center;height:26px;padding:0 12px 0 8px;margin:0 4px;border-radius:4px;gap:6px;white-space:nowrap}
.menu-item[aria-disabled="true"]{opacity:.5}
.menu-item:not([aria-disabled="true"]):hover,.menu-item.active{background:var(--vscode-menu-selectionBackground);color:var(--vscode-menu-selectionForeground)}
.menu-item .check{width:16px;flex:none;text-align:center}.menu-item .keys{margin-left:auto;padding-left:24px;opacity:.7}
.menu-item.indent .check{margin-left:16px}
.menu-heading{height:22px;line-height:22px;padding:0 12px;font-size:.92em;opacity:.65}
.menu-separator{height:1px;margin:4px 12px;background:var(--vscode-menu-separatorBackground,var(--vscode-widget-border))}
</style></head><body>
<div class="tools" role="toolbar" aria-orientation="vertical" aria-label="TODO">
<button class="tool" id="previous" title="Previous TODO" aria-label="Previous TODO">${ICONS.previous}</button>
<button class="tool" id="next" title="Next TODO" aria-label="Next TODO">${ICONS.next}</button>
<button class="tool" id="filter" title="Filter TODO Items" aria-label="Filter TODO Items" aria-haspopup="menu">${ICONS.filter}</button>
<button class="tool" id="single" title="Navigate with Single Click" aria-label="Navigate with Single Click" aria-pressed="false">${ICONS.single}</button>
<button class="tool" id="expand" title="Expand All" aria-label="Expand All">${ICONS.expand}</button>
<button class="tool" id="collapse" title="Collapse All" aria-label="Collapse All">${ICONS.collapse}</button>
<button class="tool" id="options" title="View Options" aria-label="View Options" aria-haspopup="menu">${ICONS.options}</button>
<button class="tool" id="preview-toggle" title="Preview Source" aria-label="Preview Source" aria-pressed="true">${ICONS.preview}</button>
</div>
<div class="main" id="main"><div class="left">
<div class="scope" id="scope-row" hidden><label for="scope">Scope:</label><select id="scope"></select>
<button id="scopes" title="Edit the scopes" aria-label="Edit the scopes">...</button></div>
<div class="search" id="search" role="search" hidden>${ICONS.search}<span id="search-text" role="textbox" aria-label="Search for"></span></div>
<div id="tree" role="tree" tabindex="0" aria-label="TODO items"></div></div>
<div class="preview" id="preview"><div class="empty" id="empty">Select a TODO item to see its source here.</div><div class="code" id="code"></div></div></div>
<div class="menu" id="menu" role="menu" hidden></div>
<script nonce="${nonce}">
const vscode=acquireVsCodeApi(),ICONS=${JSON.stringify({ chevronRight: ICONS.chevronRight, chevronDown: ICONS.chevronDown, file: ICONS.file,
    folder: ICONS.folder, root: ICONS.root, gear: ICONS.gear })};
const $=id=>document.getElementById(id),tree=$('tree'),menu=$('menu');
let state={rows:[],selected:'',tab:'project',filters:[],filter:'',singleClick:false,preview:true,modules:false,packages:true,flatten:false},menuAnchor=null;
function send(type,value){vscode.postMessage({type,value});}
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function svg(name){const s=el('span');s.innerHTML=ICONS[name];return s.firstChild;}
function row(id){return state.rows.find(r=>r.id===id);}
function select(id){if(!id||id===state.selected)return;state.selected=id;renderRows();send('select',id);}
// Rows that come again with the same choice leave the list where it was scrolled to.
// Another choice among the same rows only moves the mark: a list of thousands isn't drawn for it.
let drawn='';
function renderRows(at){
  const now=JSON.stringify([state.rows,state.singleClick]);
  if(now===drawn&&tree.childElementCount===state.rows.length){
    for(const line of tree.querySelectorAll('[aria-selected="true"]'))line.setAttribute('aria-selected','false');
    const line=tree.children[state.rows.findIndex(r=>r.id===state.selected)];line?.setAttribute('aria-selected','true');
    if(at===undefined)line?.scrollIntoView({block:'nearest'});markSearch();return;
  }
  drawn=now;const lines=[];
  for(const r of state.rows){
    const line=el('div','row '+r.kind);line.setAttribute('role','treeitem');line.dataset.id=r.id;line.setAttribute('aria-level',String(r.depth));
    line.setAttribute('aria-selected',String(r.id===state.selected));if(!r.leaf)line.setAttribute('aria-expanded',String(r.expanded));
    const left=21+(r.depth-1)*19;line.style.paddingLeft=left+'px';
    if(!r.leaf){const t=el('span','twisty');t.style.left=(left-21)+'px';t.append(svg(r.expanded?'chevronDown':'chevronRight'));
      t.addEventListener('click',e=>{e.stopPropagation();send('toggle',r.id);});line.append(t);}
    if(r.kind==='file'||r.kind==='folder'||r.kind==='root'){const g=el('span','glyph');g.append(svg(r.kind));line.append(g);}
    if(r.kind==='item'){
      const label=el('span','label');label.append(el('span','line',String(r.line)));
      const text=r.label,start=Math.min(r.start,text.length),end=Math.min(text.length,start+r.length);
      const found=el('span','todo',text.slice(start,end));if(r.style)Object.assign(found.style,{color:'inherit',fontStyle:'normal'},r.style);
      label.append(document.createTextNode(text.slice(0,start)),found,document.createTextNode(text.slice(end)));
      line.append(label);line.setAttribute('aria-label',r.line+' '+text);
    } else {const name=el('span','label',r.label);if(r.state)name.dataset.state=r.state;line.append(name);if(r.detail)line.append(el('span','detail',r.detail));
      line.setAttribute('aria-label',r.detail?r.label+' '+r.detail:r.label);}
    line.addEventListener('mousedown',()=>tree.focus());
    line.addEventListener('click',()=>{select(r.id);if(state.singleClick&&(r.kind==='item'))send('navigate',{id:r.id,focus:false});});
    line.addEventListener('dblclick',()=>{if(r.kind==='item'||r.kind==='file')send('navigate',{id:r.id,focus:true});else send('toggle',r.id);});
    line.addEventListener('contextmenu',e=>{e.preventDefault();select(r.id);rowMenu({left:e.clientX,bottom:e.clientY,top:e.clientY});});
    lines.push(line);
  }
  tree.replaceChildren(...lines);
  if(at===undefined)tree.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest'});else tree.scrollTop=at;markSearch();
}
// Speed Search looks at the rows on show, from the selected one on.
let searching='';
const rowText=r=>(r.kind==='item'?r.line+' '+r.label:r.label).toLowerCase(),fits=r=>searching!==''&&rowText(r).includes(searching.toLowerCase());
function markSearch(){
  const box=$('search'),open=!box.hidden;$('search-text').textContent=searching;box.classList.toggle('none',open&&searching!==''&&!state.rows.some(fits));
  if(!window.Highlight||!CSS.highlights)return;const ranges=[];
  if(open&&searching)for(const label of tree.querySelectorAll('.label')){
    const whole=label.textContent.toLowerCase(),from=whole.indexOf(searching.toLowerCase());if(from<0)continue;
    const range=document.createRange(),walker=document.createTreeWalker(label,NodeFilter.SHOW_TEXT);let at=0,part,begun=false;
    while((part=walker.nextNode())){const end=at+part.length;if(!begun&&from<end){range.setStart(part,from-at);begun=true;}
      if(begun&&from+searching.length<=end){range.setEnd(part,from+searching.length-at);ranges.push(range);break;}at=end;}
  }
  if(ranges.length)CSS.highlights.set('rb-speed-search',new Highlight(...ranges));else CSS.highlights.delete('rb-speed-search');
}
function searchFor(step){
  const rows=state.rows,at=Math.max(0,rows.findIndex(r=>r.id===state.selected)),count=rows.length;
  for(let i=step?1:0;i<=count;i++){const r=rows[(at+(step<0?-i:i)+count*2)%count];if(r&&fits(r)){if(r.id!==state.selected)select(r.id);break;}}
  markSearch();
}
function openSearch(letter=''){$('search').hidden=false;searching+=letter;searchFor(0);}
function closeSearch(){$('search').hidden=true;searching='';markSearch();}
// A key that is left to the main window may begin a shortcut of two strokes, such as Ctrl+Alt+X, F; Code OSS waits 5 seconds for the second.
// The letter behind it goes there too, and is looked for only when the focus is still here a moment later.
let leftAt=-Infinity,held=null,holding=0;
function dropHeld(){if(held===null)return null;const letter=held;clearTimeout(holding);held=null;return letter;}
function takeHeld(){const letter=dropHeld();if(letter!==null)openSearch(letter);}
function searchLetter(e,letter){
  if(e.timeStamp-leftAt<5000){leftAt=-Infinity;held=letter;holding=setTimeout(takeHeld,200);e.preventDefault();return true;}
  openSearch(letter);return false;
}
function searchKey(e){
  takeHeld();
  const open=!$('search').hidden;if(e.isComposing||e.metaKey||e.altKey)return false;
  if(e.ctrlKey){if(e.code!=='KeyF'||e.shiftKey)return false;if(searchLetter(e,''))return true;}
  else if(e.key.length===1&&(open||e.key!==' ')){if(searchLetter(e,e.key))return true;}
  else if(!open)return false;
  else if(e.key==='Backspace'){searching=searching.slice(0,-1);markSearch();}
  else if(e.key==='ArrowDown'||e.key==='ArrowUp')searchFor(e.key==='ArrowDown'?1:-1);
  else if(e.key==='Escape')closeSearch();
  else{if(!['Shift','Control','Alt','Meta'].includes(e.key))closeSearch();return false;}
  e.preventDefault();e.stopPropagation();return true;
}
tree.addEventListener('blur',()=>{dropHeld();if(!$('search').hidden)closeSearch();});
function render(message){
  const at=message.tab===state.tab&&message.selected===state.selected?tree.scrollTop:undefined;
  Object.assign(state,message);
  for(const button of document.querySelectorAll('.tool'))button.disabled=false;
  $('previous').disabled=!message.canPrevious;$('next').disabled=!message.canNext;
  $('single').setAttribute('aria-pressed',String(state.singleClick));$('preview-toggle').setAttribute('aria-pressed',String(state.preview));
  $('options').hidden=state.tab==='current';
  $('scope-row').hidden=state.tab!=='scope';
  const scope=$('scope');scope.replaceChildren();
  for(const s of message.scopes||[]){const o=el('option','',s.label);o.value=s.id;o.disabled=Boolean(s.disabled);scope.append(o);}
  scope.value=message.scopeId||'';
  placePreview();
  renderRows(at);
}
// The app has an editor beside this page. Until it says that it has none, the page leaves the place free.
function placePreview(){const own=state.preview&&!(state.beside??state.desktop);$('main').classList.toggle('no-preview',!own);$('preview').hidden=!own;}
function showPreview(message){
  const code=$('code'),empty=$('empty');code.replaceChildren();state.beside=message.beside===true;placePreview();if(state.beside)return;
  if(!message.lines){empty.hidden=false;return;}
  empty.hidden=true;
  for(const [offset,text]of message.lines.entries()){
    const number=message.first+offset,line=el('div','code-line'+(number===message.line?' current':''));
    line.append(el('span','gutter',String(number)));
    const body=el('span');
    if(number===message.line){const s=Math.max(0,message.column-1),e=s+message.length;
      body.append(document.createTextNode(text.slice(0,s)),el('span','mark',text.slice(s,e)),document.createTextNode(text.slice(e)));}
    else body.textContent=text;
    line.append(body);code.append(line);
    if(number===message.line)requestAnimationFrame(()=>line.scrollIntoView({block:'center'}));
  }
}
// The row with the focus goes away with the menu, and the page would be left without a focus.
function closeMenu(){const a=menuAnchor,held=menu.contains(document.activeElement);menuAnchor=null;menu.hidden=true;menu.replaceChildren();if(a&&held)a.focus();}
function openMenu(box,entries,anchor){
  menu.replaceChildren();menuAnchor=anchor||tree;
  for(const entry of entries){
    if(entry.separator){menu.append(el('div','menu-separator'));continue;}
    if(entry.heading){menu.append(el('div','menu-heading',entry.heading));continue;}
    const item=el('div','menu-item'+(entry.indent?' indent':''));item.setAttribute('role',entry.check===undefined?'menuitem':'menuitemcheckbox');
    item.tabIndex=-1;if(entry.check!==undefined)item.setAttribute('aria-checked',String(entry.check));
    if(entry.disabled)item.setAttribute('aria-disabled','true');
    const mark=el('span','check');if(entry.icon)mark.append(svg(entry.icon));else if(entry.check)mark.textContent='\\u2713';
    item.append(mark,el('span','',entry.label));if(entry.keys)item.append(el('span','keys',entry.keys));
    item.addEventListener('click',()=>{if(entry.disabled)return;closeMenu();entry.run();});
    item.addEventListener('mousemove',()=>item.focus());
    menu.append(item);
  }
  menu.hidden=false;
  const width=menu.offsetWidth,height=menu.offsetHeight;
  menu.style.left=Math.max(0,Math.min(box.left,innerWidth-width-2))+'px';
  menu.style.top=(box.bottom+height<=innerHeight?box.bottom:Math.max(0,box.top-height))+'px';
  menu.querySelector('.menu-item:not([aria-disabled="true"])')?.focus();
}
menu.addEventListener('keydown',e=>{
  const items=[...menu.querySelectorAll('.menu-item:not([aria-disabled="true"])')],at=items.indexOf(document.activeElement);
  if(e.key==='ArrowDown'){e.preventDefault();items[(at+1)%items.length]?.focus();}
  else if(e.key==='ArrowUp'){e.preventDefault();items[(at-1+items.length)%items.length]?.focus();}
  else if(e.key==='Enter'||e.key===' '){e.preventDefault();document.activeElement?.click();}
  // The key ends here: the main window takes an Escape that leaves the page as the way to the editor.
  else if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();e.stopPropagation();closeMenu();}
});
document.addEventListener('mousedown',e=>{if(!menu.hidden&&!menu.contains(e.target))closeMenu();});
// A press or a key beside this page is not told to it. The focus is somewhere else by then and stays there.
window.addEventListener('blur',()=>{menuAnchor=null;if(!menu.hidden)closeMenu();});
function filterMenu(){
  const anchor=$('filter'),box=anchor.getBoundingClientRect();
  openMenu(box,[{label:'Show All',check:!state.filter,run:()=>send('filter','')},
    ...state.filters.map(name=>({label:name,check:state.filter===name,run:()=>send('filter',name)})),
    {separator:true},{label:'Edit Filters',icon:'gear',run:()=>send('settings')}],anchor);
}
function optionsMenu(){
  const anchor=$('options'),box=anchor.getBoundingClientRect();
  openMenu(box,[{label:'Navigate with Single Click',check:state.singleClick,run:()=>send('singleClick',!state.singleClick)},{separator:true},
    {heading:'Group By'},{label:'Modules',check:state.modules,keys:'Ctrl+Alt+M',run:()=>send('group',{modules:!state.modules})},
    {label:'Packages',check:state.packages,keys:'Ctrl+Alt+P',run:()=>send('group',{packages:!state.packages})},
    {label:'Flatten View',check:state.flatten,keys:'Ctrl+Alt+C',indent:true,disabled:!state.packages,run:()=>send('group',{flatten:!state.flatten})}],anchor);
}
function rowMenu(box){
  if(state.desktop){send('menu',{x:box.left,y:box.bottom});return;}
  const r=row(state.selected);
  openMenu(box,[{label:'Jump to Source',keys:'F4',disabled:!r||(r.kind!=='item'&&r.kind!=='file'),run:()=>send('navigate',{id:state.selected,focus:true})},
    {separator:true},{label:'Expand All',keys:'Ctrl+NumPad +',run:()=>send('expandAll')},{label:'Collapse All',keys:'Ctrl+NumPad -',run:()=>send('collapseAll')}],tree);
}
window.addEventListener('message',event=>{if(event.data?.type==='results')render(event.data);else if(event.data?.type==='preview')showPreview(event.data);
  else if(event.data?.type==='speedSearch'){tree.focus();openSearch();}});
$('previous').addEventListener('click',()=>send('previous'));$('next').addEventListener('click',()=>send('next'));
$('filter').addEventListener('click',filterMenu);$('options').addEventListener('click',optionsMenu);
$('single').addEventListener('click',()=>send('singleClick',!state.singleClick));
$('expand').addEventListener('click',()=>send('expandAll'));$('collapse').addEventListener('click',()=>send('collapseAll'));
$('preview-toggle').addEventListener('click',()=>send('preview',!state.preview));
$('scope').addEventListener('change',()=>send('scope',$('scope').value));$('scopes').addEventListener('click',()=>send('scopes'));
tree.addEventListener('keydown',e=>{
  if(searchKey(e))return;
  const rows=state.rows,at=rows.findIndex(r=>r.id===state.selected),r=rows[at];
  const go=index=>{e.preventDefault();if(rows[index])select(rows[index].id);};
  if(e.key==='ArrowDown')go(at<0?0:Math.min(rows.length-1,at+1));
  else if(e.key==='ArrowUp')go(at<0?0:Math.max(0,at-1));
  else if(e.key==='Home')go(0);
  else if(e.key==='End')go(rows.length-1);
  else if(e.key==='ArrowRight'&&r){e.preventDefault();if(!r.leaf&&!r.expanded)send('toggle',r.id);else if(!r.leaf&&rows[at+1]?.depth>r.depth)select(rows[at+1].id);}
  else if(e.key==='ArrowLeft'&&r){e.preventDefault();if(!r.leaf&&r.expanded)send('toggle',r.id);
    else{for(let i=at-1;i>=0;i--)if(rows[i].depth<r.depth){select(rows[i].id);break;}}}
  else if((e.key==='Enter'||e.key==='F4')&&r){e.preventDefault();if(r.kind==='item'||r.kind==='file')send('navigate',{id:r.id,focus:true});else if(e.key==='Enter'&&!r.leaf)send('toggle',r.id);}
  else if(e.ctrlKey&&!e.altKey&&e.code==='NumpadAdd'){e.preventDefault();send('expandAll');}
  else if(e.ctrlKey&&!e.altKey&&e.code==='NumpadSubtract'){e.preventDefault();send('collapseAll');}
  else if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();const b=tree.querySelector('[aria-selected="true"]')?.getBoundingClientRect()||tree.getBoundingClientRect();rowMenu({left:b.left+20,top:b.top,bottom:b.bottom});}
});
document.addEventListener('keydown',e=>{
  if(e.ctrlKey&&e.altKey&&e.key==='ArrowDown'){e.preventDefault();send('next');}
  else if(e.ctrlKey&&e.altKey&&e.key==='ArrowUp'){e.preventDefault();send('previous');}
  else if(e.ctrlKey&&e.altKey&&/^Key[MPC]$/.test(e.code)){e.preventDefault();
    if(e.code==='KeyM')send('group',{modules:!state.modules});else if(e.code==='KeyP')send('group',{packages:!state.packages});
    else if(state.packages)send('group',{flatten:!state.flatten});}
  if(!['Shift','Control','Alt','Meta'].includes(e.key))leftAt=(e.ctrlKey||e.altKey||e.metaKey)&&!e.defaultPrevented?e.timeStamp:-Infinity;
});
send('ready');
</script></body></html>`;
}

module.exports = { webviewHtml };
