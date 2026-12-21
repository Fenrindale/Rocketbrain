'use strict';

const {randomBytes}=require('node:crypto');
const {normalizeHover,normalizeSignatures,informationHtml,informationBody,INFORMATION_STYLE}=require('./code-information');
const {createDocumentationTabs,TAB_STYLE,TAB_SCRIPT,sizeStyle}=require('../documentation-tabs');

const COMMANDS={documentation:'rocketbrain.editor.quickDocumentation',signatures:'rocketbrain.editor.callSignatures'};
const DOCUMENTATION_VIEW='rocketbrain.java.documentation';
const OPEN_DOCUMENTATION_WINDOW='rocketbrain.editor.documentationToolWindow';
// The rows of the Documentation tool window's menus (docs/desktop-04510-java-documentation-tabs.md).
const DOCUMENTATION_COMMANDS=Object.freeze({back:'rocketbrain.java.documentationBack',forward:'rocketbrain.java.documentationForward',
  keep:'rocketbrain.java.documentationPin',closeTab:'rocketbrain.java.documentationCloseTab',closeAll:'rocketbrain.java.documentationCloseAll',
  closeOthers:'rocketbrain.java.documentationCloseOthers',nextTab:'rocketbrain.java.documentationNextTab',
  previousTab:'rocketbrain.java.documentationPreviousTab',hover:'rocketbrain.java.documentationHover',tabList:'rocketbrain.java.documentationTabList',
  showTab:'rocketbrain.java.documentationShowTab',follow:'rocketbrain.java.documentationFollowCaret'});
const TITLES={documentation:'Quick Code Documentation',signatures:'Show Call Signatures'};
const PROTOCOL={documentation:{method:'textDocument/hover',capability:'hoverProvider'},
  signatures:{method:'textDocument/signatureHelp',capability:'signatureHelpProvider'}};
const freeze=value=>{
  for(const child of Object.values(value))if(child&&typeof child==='object')freeze(child);
  return Object.freeze(value);
};

function registerCodeInformation(vscode,{java,readJava}) {
  const receipts=new WeakMap();
  let panel,viewedDocument,documentationView,popupAnchor,closed=false,generation=0,following,followTimer;
  const tabs=createDocumentationTabs(vscode,{keys:'rocketbrain.java.documentation',render:()=>renderDocumentationView(),
    hasView:()=>Boolean(documentationView)});
  const setting=(name,usual)=>vscode.workspace.getConfiguration?.('rocketbrain.java')?.get?.(name,usual)??usual;
  const available=document=>!closed&&vscode.workspace.isTrusted&&document&&!document.isClosed&&
    ['java','kotlin'].includes(document.languageId)&&document.uri?.scheme==='file'&&
    !document.uri.authority&&!document.uri.query&&!document.uri.fragment&&vscode.workspace.getWorkspaceFolder(document.uri);

  async function inspect({document,position,kind,cancellation}={}) {
    if(!available(document)||!position||!Object.hasOwn(PROTOCOL,kind))throw Error('Open a Java or Kotlin workspace source and place the cursor on the target.');
    if(cancellation?.isCancellationRequested)throw Error('Code information was cancelled.');
    const version=document.version,text=document.getText(),validated=document.validatePosition(position);
    if(Buffer.byteLength(text)>2*1024*1024||validated.line!==position.line||validated.character!==position.character)throw Error('Select a valid position in a source file of at most 2 MiB.');
    const source=new vscode.CancellationTokenSource();
    let timer,listener;
    function checkAnchor() {
      if(!available(document)||version!==document.version||text!==document.getText())throw Error('The source changed. Request code information again.');
    }
    try {
      const interrupted=new Promise((_,reject)=>{
        const cancel=message=>{source.cancel();reject(Error(message));};
        listener=cancellation?.onCancellationRequested?.(()=>cancel('Code information was cancelled.'));
        timer=setTimeout(()=>cancel('The language provider timed out. Try again after project import.'),45000);
        if(cancellation?.isCancellationRequested)cancel('Code information was cancelled.');
      });
      const params={line:validated.line,character:validated.character};
      const response=await Promise.race([interrupted,document.languageId==='java'?
        readJava(document,params,PROTOCOL[kind],source.token):
        java.kotlinEditor.codeInformation(document,params,PROTOCOL[kind],source.token)]);
      checkAnchor();
      const normalized=kind==='documentation'?normalizeHover(response,text,document.offsetAt(validated)):normalizeSignatures(response);
      if(!normalized)throw Error(kind==='documentation'?'No documentation was returned for this position.':'Place the cursor inside a call with available signatures.');
      const report=freeze({...normalized,language:document.languageId});
      receipts.set(report,{document,checkAnchor});
      return report;
    }finally{clearTimeout(timer);listener?.dispose();source.dispose();}
  }

  function show(report) {
    const receipt=receipts.get(report);
    if(!receipt)throw Error('Request code information before opening this view.');
    receipt.checkAnchor();
    const title=(report.language==='java'?'Java':'Kotlin')+(report.kind==='documentation'?' Documentation':' Call Signatures');
    if(!panel) {
      panel=vscode.window.createWebviewPanel('rocketbrainCodeInformation',title,{viewColumn:vscode.ViewColumn.Beside,preserveFocus:true},
        {enableScripts:false,enableCommandUris:false,localResourceRoots:[]});
      panel.onDidDispose(()=>{panel=undefined;viewedDocument=undefined;});
    }else{
      panel.title=title;
      panel.reveal(vscode.ViewColumn.Beside,true);
    }
    viewedDocument=receipt.document;
    panel.webview.html=informationHtml(report);
    return panel;
  }

  // The tabs of the window over the page of the tab on show. Only the tab row runs a script; the page is escaped text.
  function renderDocumentationView() {
    if(!documentationView)return;
    const page=tabs.page(),nonce=randomBytes(16).toString('base64');
    documentationView.webview.options={enableScripts:true,enableCommandUris:false,localResourceRoots:[]};
    documentationView.webview.html='<!doctype html><html lang="en"><head><meta charset="utf-8">'+
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'nonce-'+nonce+'\'; script-src \'nonce-'+nonce+'\'">'+
      '<style nonce="'+nonce+'">'+INFORMATION_STYLE+'body{padding:0}main{padding:16px 24px}'+TAB_STYLE+sizeStyle(setting('documentationFontSize',13))+'</style></head><body>'+tabs.header()+
      '<main>'+(page?page.text:'<p class="muted">Place the cursor on a Java or Kotlin symbol and press Ctrl+Q twice.</p>')+'</main>'+
      '<script nonce="'+nonce+'">const vscode=acquireVsCodeApi();'+TAB_SCRIPT+'</script></body></html>';
  }

  // A page of the window: the report under the name at the caret, as the original names its tab.
  function documentationPage(document,position,report) {
    const source=document.getText(),offset=document.offsetAt(position);
    const name=/[\w$]*$/u.exec(source.slice(Math.max(0,offset-80),offset))[0]+/^[\w$]*/u.exec(source.slice(offset,offset+80))[0]||
      document.uri?.path?.split('/').at(-1)||'Documentation';
    return {id:++generation,key:'java:'+String(document.uri?.toString?.()??'')+':'+document.version+':'+position.line+':'+position.character,
      label:name.slice(0,80),text:informationBody(report)};
  }

  // The tab that follows the source shows the name at a place, unless something else was asked meanwhile.
  async function followAt(document,position,still=()=>true) {
    following?.cancel();
    const cancellation=new vscode.CancellationTokenSource();
    following=cancellation;
    try {
      const report=await inspect({document,position,kind:'documentation',cancellation:cancellation.token});
      if(following===cancellation&&tabs.following()&&still())tabs.remember(documentationPage(document,position,report));
    }catch{}finally{if(following===cancellation)following=undefined;cancellation.dispose();}
  }
  // Auto-Update from Source: while the window is on show, the tab that follows the source follows the caret.
  function followCaret(event) {
    clearTimeout(followTimer);
    following?.cancel();
    const editor=event?.textEditor;
    if(!tabs.following()||!documentationView||documentationView.visible===false||editor!==vscode.window.activeTextEditor||!available(editor?.document))return;
    const position=editor.selection?.active;
    followTimer=setTimeout(()=>void followAt(editor.document,position,()=>vscode.window.activeTextEditor===editor&&editor.selection.active.isEqual(position)),400);
  }
  // Show on Mouse Move: the workbench tells the place under the mouse while the window follows the source.
  async function hover(uri,line,character) {
    const document=vscode.workspace.textDocuments?.find(item=>item.uri?.toString?.()===uri);
    if(!documentationView||!available(document)||!Number.isSafeInteger(line)||!Number.isSafeInteger(character)||line<0||character<0)return false;
    clearTimeout(followTimer);
    await followAt(document,new vscode.Position(line,character));
    return true;
  }

  async function openDocumentationToolWindow() {
    const editor=vscode.window.activeTextEditor||popupAnchor?.editor;
    const position=editor?.selection?.active||popupAnchor?.position;
    try {
      let report;
      if(popupAnchor?.editor===editor&&popupAnchor.position.isEqual(position)) {
        const receipt=receipts.get(popupAnchor.report);
        if(receipt) {
          receipt.checkAnchor();
          report=popupAnchor.report;
        }
      }
      if(!report)report=await vscode.window.withProgress({title:TITLES.documentation,
        location:vscode.ProgressLocation.Notification,cancellable:true},
        (_progress,cancellation)=>inspect({document:editor?.document,position,kind:'documentation',cancellation}));
      if((vscode.window.activeTextEditor&&vscode.window.activeTextEditor!==editor)||
          !editor?.selection?.active?.isEqual(position))return null;
      tabs.remember(documentationPage(editor.document,position,report));
      // The focus stays in the editor, as in IntelliJ IDEA.
      await vscode.commands.executeCommand(DOCUMENTATION_VIEW+'.focus',{preserveFocus:true});
      return report;
    }catch(error){if(!closed)void vscode.window.showInformationMessage('Rocketbrain: '+error.message);return null;}
  }

  const subscriptions=[];
  subscriptions.push(vscode.window.registerWebviewViewProvider(DOCUMENTATION_VIEW,{
    resolveWebviewView(value){documentationView=value;
      const messages=value.webview.onDidReceiveMessage?.(message=>{if(!closed&&message&&typeof message.action==='string')tabs.handle(message);});
      value.onDidDispose?.(()=>{messages?.dispose();if(documentationView===value)documentationView=undefined;});
      tabs.update();}
  }));
  subscriptions.push(vscode.commands.registerCommand(OPEN_DOCUMENTATION_WINDOW,openDocumentationToolWindow));
  async function follow() {
    const value=!tabs.follows();
    await vscode.workspace.getConfiguration?.('rocketbrain.java')?.update?.('documentationAutoUpdate',value,vscode.ConfigurationTarget?.Global);
    tabs.setFollows(value);
    if(value)followCaret({textEditor:vscode.window.activeTextEditor});
    return value;
  }
  for(const [name,id] of Object.entries(DOCUMENTATION_COMMANDS))
    subscriptions.push(vscode.commands.registerCommand(id,name==='follow'?follow:name==='hover'?hover:(...args)=>tabs[name](...args)));
  if(vscode.workspace.onDidChangeConfiguration)subscriptions.push(vscode.workspace.onDidChangeConfiguration(event=>{
    if(event.affectsConfiguration('rocketbrain.java.documentationFontSize'))renderDocumentationView();}));
  if(vscode.window.onDidChangeTextEditorSelection)subscriptions.push(vscode.window.onDidChangeTextEditorSelection(followCaret));
  // IntelliJ IDEA had Auto-Update from Source checked.
  tabs.setFollows(setting('documentationAutoUpdate',true)!==false);

  const commands=Object.entries(COMMANDS).map(([kind,id])=>vscode.commands.registerCommand(id,async ()=>{
    // An open Documentation tool window, or Show Documentation Popup First turned off, comes before the popup.
    const step=kind==='documentation'?tabs.keyStep(setting('documentationPopupFirst',true)!==false,documentationView?.visible===true):'popup';
    if(step==='focus'){await vscode.commands.executeCommand(DOCUMENTATION_VIEW+'.focus');return;}
    if(step==='page')return openDocumentationToolWindow();
    const editor=vscode.window.activeTextEditor;
    const position=editor?.selection.active;
    try {
      const report=await vscode.window.withProgress({title:TITLES[kind],location:vscode.ProgressLocation.Notification,cancellable:true},
        (_progress,cancellation)=>inspect({document:editor?.document,position,kind,cancellation}));
      if(vscode.window.activeTextEditor!==editor||!editor.selection.active.isEqual(position)) {
        return;
      }
      if(kind==='documentation') {
        popupAnchor={editor,position,report};
        await vscode.commands.executeCommand('editor.action.showHover');
      }else show(report);
      return report;
    }catch(error){if(!closed)void vscode.window.showInformationMessage('Rocketbrain: '+error.message);return null;}
  }));
  const changes=vscode.workspace.onDidChangeTextDocument(event=>{
    if(event.document===viewedDocument&&event.contentChanges.length)panel?.dispose();
    if(event.document===popupAnchor?.editor?.document&&event.contentChanges.length)popupAnchor=undefined;
  });
  return {inspect,show,openDocumentationToolWindow,
    getDocumentationState:()=>({hasView:Boolean(documentationView),hasResult:Boolean(tabs.page()),...tabs.snapshot(),followCaret:tabs.follows()}),
    documentationTabs:tabs,
    dispose(){closed=true;clearTimeout(followTimer);following?.cancel();changes.dispose();panel?.dispose();for(const command of [...commands,...subscriptions])command.dispose();}};
}

module.exports={registerCodeInformation,COMMANDS,PROTOCOL,DOCUMENTATION_VIEW,OPEN_DOCUMENTATION_WINDOW,DOCUMENTATION_COMMANDS};
