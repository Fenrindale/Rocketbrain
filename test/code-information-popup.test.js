'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const {registerCodeInformation,COMMANDS,DOCUMENTATION_VIEW,OPEN_DOCUMENTATION_WINDOW,DOCUMENTATION_COMMANDS}=
  require('../src/java/code-information-vscode');

function fixture({readJava,autoUpdate,options={}}={}) {
  const commands=new Map(),calls=[],messages=[],context=new Map(),settings=[];
  let onChange,onSelection,onMessage,onConfiguration,viewProvider,readCount=0,text='class Item { void call() {} }';
  const point=(line,character)=>({line,character,isEqual(other){return line===other?.line&&character===other?.character;}});
  const position=point(0,19);
  const document={languageId:'java',version:1,isClosed:false,uri:{scheme:'file',toString:()=>'file:///Item.java'},
    getText:()=>text,validatePosition:value=>value,offsetAt:value=>value.character};
  const editor={document,selection:{active:position}};
  const view={webview:{onDidReceiveMessage:listener=>{onMessage=listener;return {dispose(){}};}},onDidDispose:()=>({dispose(){}})};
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
      {contents:{kind:'markdown',value:'API docs <script>unsafe()</script>'}};}});
  return {vscode,editor,document,position,commands,calls,messages,view,service,context,settings,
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
    assert.match(item.view.webview.html,/main table\{font-size:13px\}/);
    assert.equal(await hover('file:///Item.java',0,6),true);
    assert.match(item.view.webview.html,/page 2/);
    assert.equal(await hover('file:///Other.java',0,6),false);
    assert.equal(await hover('file:///Item.java',-1,6),false);
    item.configure('documentationFontSize',18);
    assert.match(item.view.webview.html,/main table\{font-size:18px\}/);
    // A size that is none of the seven is the usual one.
    item.configure('documentationFontSize',99);
    assert.match(item.view.webview.html,/main table\{font-size:13px\}/);
    // A tab that does not follow keeps its page.
    await item.commands.get(DOCUMENTATION_COMMANDS.follow)();
    await hover('file:///Item.java',0,8);
    assert.match(item.view.webview.html,/page 2/);
  }finally{item.service.dispose();}
});
