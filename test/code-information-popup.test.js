'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const {registerCodeInformation,COMMANDS,DOCUMENTATION_VIEW,OPEN_DOCUMENTATION_WINDOW}=
  require('../src/java/code-information-vscode');

function fixture({readJava}={}) {
  const commands=new Map(),calls=[],messages=[];
  let onChange,viewProvider,readCount=0,text='class Item { void call() {} }';
  const point=(line,character)=>({line,character,isEqual(other){return line===other?.line&&character===other?.character;}});
  const position=point(0,19);
  const document={languageId:'java',version:1,isClosed:false,uri:{scheme:'file'},
    getText:()=>text,validatePosition:value=>value,offsetAt:value=>value.character};
  const editor={document,selection:{active:position}};
  const view={webview:{},onDidDispose:()=>({dispose(){}})};
  const vscode={
    workspace:{isTrusted:true,getWorkspaceFolder:()=>({uri:{scheme:'file'}}),
      onDidChangeTextDocument:listener=>{onChange=listener;return {dispose(){}};}},
    CancellationTokenSource:class {constructor(){this.token={};}cancel(){}dispose(){}},
    ProgressLocation:{Notification:1},ViewColumn:{Beside:2},
    window:{activeTextEditor:editor,
      registerWebviewViewProvider:(id,provider)=>{assert.equal(id,DOCUMENTATION_VIEW);viewProvider=provider;return {dispose(){}};},
      withProgress:(_options,run)=>run({}, {isCancellationRequested:false,onCancellationRequested:()=>({dispose(){}})}),
      showInformationMessage:message=>{messages.push(message);return Promise.resolve();},
      createWebviewPanel:()=>{throw Error('Ctrl+Q must not open an editor tab.');}},
    commands:{registerCommand:(id,run)=>{commands.set(id,run);return {dispose(){commands.delete(id);}};},
      executeCommand:async id=>{calls.push(id);if(id===DOCUMENTATION_VIEW+'.focus')viewProvider.resolveWebviewView(view);}}
  };
  const service=registerCodeInformation(vscode,{java:{},
    readJava:async()=>{++readCount;return readJava?readJava():
      {contents:{kind:'markdown',value:'API docs <script>unsafe()</script>'}};}});
  return {vscode,editor,document,position,commands,calls,messages,view,service,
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
    assert.deepEqual(item.calls,['editor.action.showHover',DOCUMENTATION_VIEW+'.focus']);
    assert.match(item.view.webview.html,/API docs/);
    assert.match(item.view.webview.html,/&lt;script&gt;unsafe\(\)&lt;\/script&gt;/);
    assert.doesNotMatch(item.view.webview.html,/<script|<img|javascript:/);
    assert.equal(item.view.webview.options.enableScripts,false);
    assert.equal(item.view.webview.options.enableCommandUris,false);
    item.changeSource();
    assert.equal(item.service.getDocumentationState().hasResult,false);
    assert.doesNotMatch(item.view.webview.html,/API docs/);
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
    assert.equal(item.calls.includes(DOCUMENTATION_VIEW+'.focus'),true);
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
    assert.equal(item.calls.includes(DOCUMENTATION_VIEW+'.focus'),false);
  }finally{item.service.dispose();}
});
