'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const {registerCodeInformation,COMMANDS,DOCUMENTATION_VIEW,OPEN_DOCUMENTATION_WINDOW,DOCUMENTATION_COMMANDS,SHOW_POPUP,FOLLOW_LINK,OPEN_PAGE,UNDER_MOUSE,SET_SIZE,COMMENTS,COMMENT_LINK}=
  require('../src/java/code-information-vscode');

function fixture({readJava,autoUpdate,options={},more={}}={}) {
  const commands=new Map(),calls=[],messages=[],context=new Map(),settings=[];
  const posted=[];
  let onChange,onSelection,onMessage,onConfiguration,viewProvider,readCount=0,text='class Item { void call() {} }';
  const point=(line,character)=>({line,character,isEqual(other){return line===other?.line&&character===other?.character;}});
  const position=point(0,19);
  const document={languageId:'java',version:1,isClosed:false,uri:{scheme:'file',toString:()=>'file:///Item.java'},
    getText:()=>text,validatePosition:value=>value,offsetAt:value=>value.character};
  const editor={document,selection:{active:position}};
  const view={webview:{postMessage:async message=>{posted.push(message);},onDidReceiveMessage:listener=>{onMessage=listener;return {dispose(){}};}},onDidDispose:()=>({dispose(){}})};
  const vscode={
    Position:class {constructor(line,character){Object.assign(this,point(line,character));}},
    workspace:{isTrusted:true,textDocuments:[document],
      onDidChangeConfiguration:listener=>{onConfiguration=listener;return {dispose(){}};},getWorkspaceFolder:()=>({uri:{scheme:'file'}}),
      getConfiguration:section=>{assert.equal(section,'rocketbrain.java');return {get:(key,fallback)=>options[key]??(key==='documentationAutoUpdate'?autoUpdate:undefined)??fallback,
        update:async(key,value)=>{settings.push([key,value]);}};},
      onDidChangeTextDocument:listener=>{onChange=listener;return {dispose(){}};}},
    CancellationTokenSource:class {constructor(){this.token={};}cancel(){}dispose(){}},
    ProgressLocation:{Notification:1},ViewColumn:{Beside:2},
    window:{activeTextEditor:editor,
      onDidChangeTextEditorSelection:listener=>{onSelection=listener;return {dispose(){}};},
      registerWebviewViewProvider:(id,provider)=>{assert.equal(id,DOCUMENTATION_VIEW);viewProvider=provider;return {dispose(){}};},
      withProgress:(_options,run)=>run({}, {isCancellationRequested:false,onCancellationRequested:()=>({dispose(){}})}),
      showInformationMessage:message=>{messages.push(message);return Promise.resolve();},
      createWebviewPanel:()=>{throw Error('Ctrl+Q must not open an editor tab.');}},
    commands:{registerCommand:(id,run)=>{commands.set(id,run);return {dispose(){commands.delete(id);}};},
      executeCommand:async(id,key,value)=>{if(id==='setContext'){context.set(key,value);return;}
        calls.push(key===undefined?id:key?.preserveFocus?id+' (keeps the focus)':[id,key]);if(id===DOCUMENTATION_VIEW+'.focus')viewProvider.resolveWebviewView(view);}}
  };
  const service=registerCodeInformation(vscode,{java:{},
    readJava:async()=>{++readCount;return readJava?readJava():
      {contents:{kind:'markdown',value:'API docs <script>unsafe()</script>'}};},...more});
  return {vscode,editor,document,position,posted,commands,calls,messages,view,service,context,settings,
    configure:(key,value)=>{options[key]=value;onConfiguration({affectsConfiguration:name=>name==='rocketbrain.java.'+key});},
    select:()=>onSelection({textEditor:editor}),message:value=>onMessage(value),
    getReadCount:()=>readCount,moveCaret(character){editor.selection.active=point(0,character);},
    changeSource(){text+='\n// changed';document.version++;onChange({document,contentChanges:[{text:'x'}]});}};
}

test('Ctrl+Q opens native hover, then repeats into a safe Documentation tool window',async()=>{
  const item=fixture();
  try {
    const first=await item.commands.get(COMMANDS.documentation)();
    assert.equal(first.kind,'documentation');
    assert.deepEqual(item.calls,['editor.action.showHover']);
    assert.equal(item.service.getDocumentationState().hasView,false);
    const second=await item.commands.get(OPEN_DOCUMENTATION_WINDOW)();
    assert.equal(second,first,'the same unchanged JDT report is reused for the immediate second press');
    assert.equal(item.getReadCount(),1);
    assert.deepEqual(item.calls,['editor.action.showHover',DOCUMENTATION_VIEW+'.focus (keeps the focus)']);
    assert.match(item.view.webview.html,/API docs/);
    assert.match(item.view.webview.html,/&lt;script&gt;unsafe\(\)&lt;\/script&gt;/);
    // Only the tab row runs a script, under the page's nonce; the documentation stays escaped text.
    assert.equal(item.view.webview.html.match(/<script/g).length,1);
    assert.match(item.view.webview.html,/<script nonce="([^"]+)">const vscode=acquireVsCodeApi\(\);/);
    assert.doesNotMatch(item.view.webview.html,/<img|javascript:/);
    assert.equal(item.view.webview.options.enableScripts,true);
    assert.equal(item.view.webview.options.enableCommandUris,false);
    // IntelliJ IDEA keeps the page while the source changes.
    item.changeSource();
    assert.equal(item.service.getDocumentationState().hasResult,true);
    assert.match(item.view.webview.html,/API docs/);
  }finally{item.service.dispose();}
});

test('a moved caret refreshes documentation instead of reusing the old symbol',async()=>{
  const item=fixture();
  try {
    const first=await item.commands.get(COMMANDS.documentation)();
    item.moveCaret(2);
    const opened=await item.commands.get(OPEN_DOCUMENTATION_WINDOW)();
    assert.notEqual(opened,first);
    assert.equal(item.getReadCount(),2);
    assert.equal(item.calls.includes(DOCUMENTATION_VIEW+'.focus (keeps the focus)'),true);
    assert.equal(item.service.getDocumentationState().hasResult,true);
    assert.equal(first.kind,'documentation');
  }finally{item.service.dispose();}
});

test('a pending JDT response cannot dock documentation after the caret moves',async()=>{
  let respond;
  const pendingResponse=new Promise(resolve=>{respond=resolve;});
  const item=fixture({readJava:()=>pendingResponse});
  try {
    const opening=item.commands.get(OPEN_DOCUMENTATION_WINDOW)();
    const readCount=item.getReadCount();
    item.moveCaret(2);
    respond({contents:'Documentation for the old caret'});
    assert.equal(readCount,1);
    assert.equal(await opening,null);
    assert.equal(item.service.getDocumentationState().hasResult,false);
    assert.equal(item.calls.some(call=>String(call).startsWith(DOCUMENTATION_VIEW)),false);
  }finally{item.service.dispose();}
});

test('the Documentation tool window keeps tabs like IntelliJ IDEA: * name, Keep, a new tab, the menu commands and Auto-Update',async()=>{
  const item=fixture();
  try {
    const tabs=()=>[...item.view.webview.html.matchAll(/<button role="tab"[^>]*aria-selected="(true|false)">([^<]*)<\/button>/g)]
      .map(([,selected,label])=>label+(selected==='true'?' (selected)':''));
    assert.equal(item.context.get('rocketbrain.java.documentationFollowsCaret'),true,'Auto-Update from Source starts checked');
    assert.equal(item.context.get('rocketbrain.java.documentationHasTabs'),false);
    item.moveCaret(13);
    await item.commands.get(OPEN_DOCUMENTATION_WINDOW)();
    assert.deepEqual(tabs(),['* void (selected)']);
    assert.equal(item.context.get('rocketbrain.java.documentationCanKeep'),true);
    await item.commands.get(DOCUMENTATION_COMMANDS.keep)();
    assert.deepEqual(tabs(),['void (selected)']);
    // With kept tabs alone the caret opens no new tab.
    const kept=item.getReadCount();
    item.moveCaret(8);
    item.select();
    await new Promise(resolve=>setTimeout(resolve,600));
    assert.equal(item.getReadCount(),kept);
    assert.deepEqual(tabs(),['void (selected)']);
    item.moveCaret(19);
    await item.commands.get(OPEN_DOCUMENTATION_WINDOW)();
    assert.deepEqual(tabs(),['void','* call (selected)']);
    assert.equal(item.context.get('rocketbrain.java.documentationManyTabs'),true);
    await item.commands.get(DOCUMENTATION_COMMANDS.previousTab)();
    assert.deepEqual(tabs(),['void (selected)','* call']);
    item.message({action:'select-current'});
    assert.deepEqual(tabs(),['void','* call (selected)']);
    // Auto-Update: the caret moves and the tab that follows the source shows the new name.
    const reads=item.getReadCount();
    item.moveCaret(8);
    item.select();
    await new Promise(resolve=>setTimeout(resolve,600));
    assert.equal(item.getReadCount(),reads+1);
    assert.deepEqual(tabs(),['void','* Item (selected)']);
    assert.equal(item.context.get('rocketbrain.java.documentationCanGoBack'),true);
    await item.commands.get(DOCUMENTATION_COMMANDS.back)();
    assert.deepEqual(tabs(),['void','* call (selected)']);
    assert.equal(await item.commands.get(DOCUMENTATION_COMMANDS.follow)(),false);
    assert.deepEqual(item.settings.at(-1),['documentationAutoUpdate',false]);
    item.moveCaret(0);
    item.select();
    await new Promise(resolve=>setTimeout(resolve,600));
    assert.deepEqual(tabs(),['void','* call (selected)'],'nothing follows the caret once Auto-Update is off');
    await item.commands.get(DOCUMENTATION_COMMANDS.closeOthers)();
    assert.deepEqual(tabs(),['* call (selected)']);
    await item.commands.get(DOCUMENTATION_COMMANDS.closeTab)();
    assert.deepEqual(tabs(),[]);
    assert.deepEqual(item.calls.at(-1),['rocketbrain.desktop.hideToolWindow','documentation'],'the last tab hides the tool window');
  }finally{item.service.dispose();}
});

test('Auto-Update from Source stays off when it was turned off',()=>{
  const item=fixture({autoUpdate:false});
  try {
    assert.equal(item.service.getDocumentationState().followCaret,false);
    assert.equal(item.context.get('rocketbrain.java.documentationFollowsCaret'),false);
  }finally{item.service.dispose();}
});

// docs/desktop-04530-documentation-options.md
test('Ctrl+Q opens the tool window at once without the popup first, moves the focus into one that follows, and refreshes one that does not',async()=>{
  const popup='editor.action.showHover',opened=DOCUMENTATION_VIEW+'.focus (keeps the focus)',entered=DOCUMENTATION_VIEW+'.focus';
  const item=fixture({options:{documentationPopupFirst:false}});
  const press=async()=>{item.calls.length=0;await item.commands.get(COMMANDS.documentation)();return item.calls.slice();};
  try {
    assert.deepEqual(await press(),[opened]);
    assert.equal(item.context.get('rocketbrain.java.documentationFollowing'),true);
    item.view.visible=true;
    assert.deepEqual(await press(),[entered]);
    // With the popup first a window that follows the source still takes the focus.
    item.configure('documentationPopupFirst',true);
    assert.deepEqual(await press(),[entered]);
    // Auto-Update from Source off: the name at the caret goes to the window, without a popup.
    await item.commands.get(DOCUMENTATION_COMMANDS.follow)();
    assert.equal(item.context.get('rocketbrain.java.documentationFollowing'),false);
    item.moveCaret(6);
    assert.deepEqual(await press(),[opened]);
    // Kept tabs alone, or a hidden window, leave the key to the popup.
    await item.commands.get(DOCUMENTATION_COMMANDS.follow)();
    await item.commands.get(DOCUMENTATION_COMMANDS.keep)();
    assert.equal(item.context.get('rocketbrain.java.documentationFollowing'),false);
    assert.deepEqual(await press(),[popup]);
    item.view.visible=false;
    assert.deepEqual(await press(),[popup]);
  }finally{item.service.dispose();}
});

test('the name under the mouse goes to the tab that follows the source, and the page has the chosen font size',async()=>{
  let reads=0;const item=fixture({readJava:()=>({contents:'page '+ ++reads})}),hover=(...args)=>item.commands.get(DOCUMENTATION_COMMANDS.hover)(...args);
  try {
    assert.equal(await hover('file:///Item.java',0,3),false,'no window yet');
    await item.commands.get(OPEN_DOCUMENTATION_WINDOW)();
    assert.match(item.view.webview.html,/page 1/);
    assert.match(item.view.webview.html,/:root\{--doc-size:13px\}/);
    assert.equal(await hover('file:///Item.java',0,6),true);
    assert.match(item.view.webview.html,/page 2/);
    assert.equal(await hover('file:///Other.java',0,6),false);
    assert.equal(await hover('file:///Item.java',-1,6),false);
    // The page hears of a new size and keeps its place; a size that is none of the seven is the usual one.
    item.configure('documentationFontSize',18);
    item.configure('documentationFontSize',99);
    await item.commands.get(SET_SIZE)(24);
    assert.deepEqual(item.posted,[{fontSize:18},{fontSize:13},{fontSize:24}]);
    // A tab that does not follow keeps its page.
    await item.commands.get(DOCUMENTATION_COMMANDS.follow)();
    await hover('file:///Item.java',0,8);
    assert.match(item.view.webview.html,/page 2/);
  }finally{item.service.dispose();}
});

test('the editor gets the comments that it draws, and the page behind a link of one while the text is the same',async()=>{
  const text='package shop;\nclass Item {\n    /** Counts {@link Box}. */\n    void call() { return; }\n}\nclass Box {}\n';
  const item=fixture({more:{desktop:true,request:async()=>[],java:{navigationLocations:async relation=>
    relation==='declaration'?[{uri:'file:///Item.java',range:{start:{line:5,character:6},end:{line:5,character:9}}}]:[]}}});
  try {
    assert.ok(item.calls.some(call=>String(call)==='rocketbrain.desktop.renderedComments.again'),'the editors that are open already hear of it');
    const lines=text.split('\n'),offsetAt=({line,character})=>lines.slice(0,line).reduce((sum,value)=>sum+value.length+1,0)+character;
    const positionAt=offset=>{let line=0;while(offset>lines[line].length){offset-=lines[line].length+1;line++;}return {line,character:offset};};
    const uri={scheme:'file',path:'/Item.java',fsPath:'/Item.java',toString:()=>'file:///Item.java'};
    Object.assign(item.document,{uri,getText:()=>text,offsetAt,positionAt});
    item.vscode.workspace.openTextDocument=async()=>item.document;
    item.vscode.Uri={parse:()=>uri};
    const comments=item.commands.get(COMMENTS),link=item.commands.get(COMMENT_LINK),found=comments('file:///Item.java');
    assert.deepEqual([found.version,found.comments.length],[1,1]);
    const page=await link('file:///Item.java',1,0);
    assert.equal(page.page.label,'Box');
    // The page has a number, so its own links lead on.
    assert.equal(await item.commands.get(FOLLOW_LINK)(page.id,99),undefined);
    assert.equal(await item.commands.get(OPEN_PAGE)(page.id),true);
    assert.equal(await link('file:///Item.java',2,0),undefined,'a link of another text');
    assert.equal(await link('file:///Item.java',1,7),undefined);
    assert.equal(await link('file:///Other.java',1,0),undefined);
    assert.equal(comments('file:///Other.java'),undefined);
    item.document.languageId='kotlin';assert.equal(comments('file:///Item.java'),undefined);item.document.languageId='java';
    // A folder that is not trusted has no comments drawn.
    item.vscode.workspace.isTrusted=false;assert.equal(comments('file:///Item.java'),undefined);
  }finally{item.service.dispose();}
  // Without the pages of Java names the editor is not told anything.
  const plain=fixture();
  try{assert.equal(plain.commands.get(COMMENTS)('file:///Item.java'),undefined);assert.deepEqual(plain.calls,[]);}finally{plain.service.dispose();}
});

test('Ctrl+Q on a Java name shows its page in the popup, and a link, the tool window and Escape work on it',async()=>{
  const text='package shop;\nclass Item {\n    /** Counts {@link Box}. */\n    void call() { return; }\n}\nclass Box {}\n';
  const places={Box:{line:5,character:6}};
  const lookups=[];
  const item=fixture({more:{desktop:true,request:async()=>[],java:{navigationLocations:async(relation,{position})=>{
    lookups.push([relation,position.line]);
    return relation==='declaration'?[{uri:'file:///Item.java',range:{start:places.Box,end:{line:5,character:9}}}]:[];}}}});
  try {
    // A document whose lines can be asked for, as the pages need.
    const lines=text.split('\n'),offsetAt=({line,character})=>lines.slice(0,line).reduce((sum,value)=>sum+value.length+1,0)+character;
    const positionAt=offset=>{let line=0;while(offset>lines[line].length){offset-=lines[line].length+1;line++;}return {line,character:offset};};
    const uri={scheme:'file',path:'/Item.java',fsPath:'/Item.java',toString:()=>'file:///Item.java'};
    Object.assign(item.document,{uri,getText:()=>text,offsetAt,positionAt});
    item.vscode.workspace.openTextDocument=async()=>item.document;
    item.vscode.Uri={parse:()=>uri};
    const caret=item.editor.selection.active=new item.vscode.Position(3,10);
    const popup=()=>item.calls.filter(([id])=>id===SHOW_POPUP).at(-1)?.[1];
    await item.commands.get(COMMANDS.documentation)();
    assert.deepEqual([popup().uri,popup().line,popup().character],['file:///Item.java',caret.line,caret.character]);
    assert.deepEqual([popup().page.label,popup().page.owner.text],['call()','shop.Item']);
    assert.equal(item.view.webview.html,undefined,'the tool window stays closed');
    // The link in the text leads to the page of its class, from the popup and from the tool window.
    const link=popup().page.links.findIndex(value=>value.name==='Box');
    assert.notEqual(link,-1);
    const next=await item.commands.get(FOLLOW_LINK)(popup().id,link);
    assert.equal(next.page.label,'Box');
    assert.equal(await item.commands.get(FOLLOW_LINK)(popup().id,99),undefined);
    assert.equal(await item.commands.get(OPEN_PAGE)(popup().id),true);
    assert.match(item.view.webview.html,/<main class="page">/);
    assert.deepEqual(item.commands.get(DOCUMENTATION_COMMANDS.tabList)(),[{title:'* call()',kind:'method',shown:true}]);
    item.message({action:'link',link});
    await new Promise(resolve=>setTimeout(resolve,30));
    assert.equal(item.commands.get(DOCUMENTATION_COMMANDS.tabList)().find(tab=>tab.shown).title,'* Box');
    // Escape in the page goes back to the editor.
    item.calls.length=0;
    item.message({action:'leave'});
    assert.deepEqual(item.calls,['workbench.action.focusActiveEditorGroup']);
    // The name under the mouse: its page without a popup of the caret, whose links work too. Another place ends the question before it.
    item.calls.length=0;item.vscode.workspace.textDocuments=[item.document];
    const under=(...place)=>item.commands.get(UNDER_MOUSE)(...place);
    const [late,found]=await Promise.all([under('file:///Item.java',3,10),under('file:///Item.java',5,7)]);
    assert.equal(late,undefined);assert.equal(found.page.label,'Box');assert.deepEqual(item.calls.filter(([id])=>id===SHOW_POPUP),[]);
    const call=await under('file:///Item.java',3,10);
    assert.equal((await item.commands.get(FOLLOW_LINK)(call.id,call.page.links.findIndex(value=>value.name==='Box'))).page.label,'Box');
    assert.equal(await under('file:///Item.java',3,20),undefined,'a keyword');assert.equal(await under('file:///Other.java',3,10),undefined);assert.equal(await under('file:///Item.java',-1,0),undefined);
    // A keyword has no page.
    item.editor.selection.active=new item.vscode.Position(3,20);
    item.calls.length=0;item.view.visible=false;
    assert.equal(await item.commands.get(COMMANDS.documentation)(),null);
    assert.deepEqual(item.calls.filter(([id])=>id===SHOW_POPUP),[]);
  }finally{item.service.dispose();}
});
