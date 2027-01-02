'use strict';

const {randomBytes}=require('node:crypto');
const {normalizeHover,normalizeSignatures,informationHtml,informationBody,INFORMATION_STYLE}=require('./code-information');
const {createDocumentationTabs,documentationSize,TAB_STYLE,TAB_SCRIPT,sizeStyle}=require('../documentation-tabs');
const {pageHtml,PAGE_SCRIPT,PAGE_STYLE}=require('../documentation-html');
const {createJavaDocumentation}=require('./documentation-lookup-vscode');
const {noPage}=require('./documentation-page');
const {placeNames}=require('./quick-definition-vscode');
const {renderedComments}=require('./rendered-comments');
const {filePage,languageName}=require('./row-subject');

const COMMANDS={documentation:'rocketbrain.editor.quickDocumentation',signatures:'rocketbrain.editor.callSignatures'};
const DOCUMENTATION_VIEW='rocketbrain.java.documentation';
const OPEN_DOCUMENTATION_WINDOW='rocketbrain.editor.documentationToolWindow';
// The rows of the Documentation tool window's menus (docs/desktop-04510-java-documentation-tabs.md).
const DOCUMENTATION_COMMANDS=Object.freeze({back:'rocketbrain.java.documentationBack',forward:'rocketbrain.java.documentationForward',
  keep:'rocketbrain.java.documentationPin',closeTab:'rocketbrain.java.documentationCloseTab',closeAll:'rocketbrain.java.documentationCloseAll',
  closeOthers:'rocketbrain.java.documentationCloseOthers',nextTab:'rocketbrain.java.documentationNextTab',
  previousTab:'rocketbrain.java.documentationPreviousTab',hover:'rocketbrain.java.documentationHover',tabList:'rocketbrain.java.documentationTabList',
  showTab:'rocketbrain.java.documentationShowTab',follow:'rocketbrain.java.documentationFollowCaret'});
// The popup of a Java name (docs/desktop-04540-java-documentation-page.md): the workbench shows it and asks for the page behind a link
// and for the tool window with its page.
const SHOW_POPUP='rocketbrain.desktop.javaDocumentation',FOLLOW_LINK='rocketbrain.java.documentationLink',OPEN_PAGE='rocketbrain.java.documentationOpenPage',
  SET_SIZE='rocketbrain.java.documentationSize',UNDER_MOUSE='rocketbrain.java.documentationUnderMouse',POPUP_PAGES=64;
// The comments that the editor draws in place of their text, and the page behind a link of one (docs/desktop-05620-rendered-comments.md).
const COMMENTS='rocketbrain.java.renderedComments',COMMENT_LINK='rocketbrain.java.renderedCommentLink',COMMENTS_READY='rocketbrain.desktop.renderedComments.again',DRAWN_FILES=16,DRAWN_BYTES=4*1024*1024;
const TITLES={documentation:'Quick Code Documentation',signatures:'Show Call Signatures'};
const PROTOCOL={documentation:{method:'textDocument/hover',capability:'hoverProvider'},
  signatures:{method:'textDocument/signatureHelp',capability:'signatureHelpProvider'}};
const freeze=value=>{
  for(const child of Object.values(value))if(child&&typeof child==='object')freeze(child);
  return Object.freeze(value);
};

/** request: any question to the Java engine; with it, and in the desktop app, a Java name has a page of its own. */
function registerCodeInformation(vscode,{java,readJava,request,desktop}) {
  const receipts=new WeakMap(),popupPages=new Map(),drawnLinks=new Map();
  const lookup=desktop&&request?createJavaDocumentation(vscode,{java,request,
    readHover:(document,{line,character},cancellation)=>readJava(document,{line,character},PROTOCOL.documentation,cancellation)}):undefined;
  let panel,viewedDocument,documentationView,popupAnchor,closed=false,generation=0,following,followTimer;
  const tabs=createDocumentationTabs(vscode,{keys:'rocketbrain.java.documentation',render:()=>renderDocumentationView(),
    hasView:()=>Boolean(documentationView),inTitle:Boolean(desktop)});
  const setting=(name,usual)=>vscode.workspace.getConfiguration?.('rocketbrain.java')?.get?.(name,usual)??usual;
  const available=document=>!closed&&vscode.workspace.isTrusted&&document&&!document.isClosed&&
    ['java','kotlin'].includes(document.languageId)&&document.uri?.scheme==='file'&&
    !document.uri.authority&&!document.uri.query&&!document.uri.fragment&&vscode.workspace.getWorkspaceFolder(document.uri);

  /** Java source that has pages: of the workspace, or of a library. */
  const hasPages=document=>Boolean(lookup)&&!closed&&vscode.workspace.isTrusted&&document?.languageId==='java'&&!document.isClosed&&
    (document.uri?.scheme==='jdt'||available(document));
  // A page of the window from the page of a Java name. The popup and the tool window ask for it by its number.
  function keepPage(page) {
    const item={id:++generation,key:'java:'+(page.key??page.kind+':'+page.name),label:page.label.slice(0,200)||'Documentation',text:pageHtml(page),page};
    popupPages.set(item.id,item);
    if(popupPages.size>POPUP_PAGES)popupPages.delete(popupPages.keys().next().value);
    return item;
  }
  async function pageBehind(from,link) {
    const found=from?.page?.links[link];
    const page=found&&lookup?await lookup.follow(found):undefined;
    return page?keepPage(page):undefined;
  }
  function drawnComments(uri) {
    const document=vscode.workspace.textDocuments?.find(item=>item.uri.toString()===uri);
    if(!hasPages(document))return undefined;
    const {version}=document,text=document.getText();
    if(text.length>DRAWN_BYTES)return {version,comments:[]};
    const {comments,links}=renderedComments(text,uri,document.uri.scheme!=='file');
    drawnLinks.delete(uri);drawnLinks.set(uri,{version,links});
    if(drawnLinks.size>DRAWN_FILES)drawnLinks.delete(drawnLinks.keys().next().value);
    return {version,comments};
  }
  async function behindComment(uri,version,link) {
    const drawn=drawnLinks.get(uri),found=drawn?.version===version?drawn.links[link]:undefined,page=found&&lookup?await lookup.follow(found):undefined;
    if(!page)return undefined;
    const {id}=keepPage(page);
    return {id,page};
  }
  // A link of the page on show leads to another page of the tab that follows the source.
  async function followLink(link) {
    const from=tabs.page(),next=await pageBehind(from,link);
    if(next&&tabs.page()===from)tabs.remember(next);
  }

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
      '<style nonce="'+nonce+'">'+INFORMATION_STYLE+'body{padding:0}main{padding:16px 24px}'+PAGE_STYLE+TAB_STYLE+sizeStyle(setting('documentationFontSize',13))+'</style></head><body>'+tabs.header()+
      '<main'+(page?.page?' class="page"':'')+'>'+(page?page.text:'<p class="muted">Place the cursor on a Java or Kotlin symbol and press Ctrl+Q twice.</p>')+'</main>'+
      '<script nonce="'+nonce+'">const vscode=acquireVsCodeApi();'+TAB_SCRIPT+PAGE_SCRIPT+'</script></body></html>';
  }

  // Adjust Font Size… reaches the page before the setting is written.
  function showSize(value) {void documentationView?.webview.postMessage?.({fontSize:documentationSize(value)});}

  // A page of the window: the report under the name at the caret, as the original names its tab.
  function documentationPage(document,position,report) {
    const source=document.getText(),offset=document.offsetAt(position);
    const name=/[\w$]*$/u.exec(source.slice(Math.max(0,offset-80),offset))[0]+/^[\w$]*/u.exec(source.slice(offset,offset+80))[0]||
      document.uri?.path?.split('/').at(-1)||'Documentation';
    return {id:++generation,key:'java:'+String(document.uri?.toString?.()??'')+':'+document.version+':'+position.line+':'+position.character,
      label:name.slice(0,80),text:informationBody(report)};
  }

  // Whether a place is in the name that another place of the document is in.
  const isSameName=(document,first,second)=>Boolean(first&&second)&&hasPages(document)&&lookup.isSameName(document,first,second);
  // Whether the question under way is about the name at a place already, and nothing changed since it was asked.
  const isAsked=(document,position)=>following?.document===document&&following.version===document.version&&isSameName(document,following.position,position)&&following.changes===lookup.changes();
  function stopFollowing(){following?.cancellation.cancel();following=undefined;}
  // The tab that follows the source shows the name at a place, unless something else was asked meanwhile.
  async function followAt(document,position,still=()=>true) {
    if(isAsked(document,position))return;
    stopFollowing();
    const cancellation=new vscode.CancellationTokenSource(),own={cancellation,document,version:document.version,position,changes:lookup?.changes()};
    following=own;
    try {
      if(hasPages(document)) {
        const page=await lookup.pageAt(document,position,cancellation.token,{canBeKept:true});
        // A page that is on show already is not drawn again: it would go back to its first line.
        const isShown=page&&tabs.snapshot().selectedPin===undefined&&JSON.stringify(tabs.page()?.page)===JSON.stringify(page);
        if(page&&page.kind!=='none'&&!isShown&&following===own&&tabs.following()&&still())tabs.remember(keepPage(page));
        return;
      }
      const report=await inspect({document,position,kind:'documentation',cancellation:cancellation.token});
      if(following===own&&tabs.following()&&still())tabs.remember(documentationPage(document,position,report));
    }catch{}finally{if(following===own)following=undefined;cancellation.dispose();}
  }
  // Auto-Update from Source: while the window is on show, the tab that follows the source follows the caret.
  function followCaret(event) {
    clearTimeout(followTimer);
    const editor=event?.textEditor,isFollowed=tabs.following()&&documentationView&&documentationView.visible!==false&&editor===vscode.window.activeTextEditor&&(hasPages(editor?.document)||available(editor?.document));
    const position=isFollowed?editor.selection?.active:undefined;
    // The question goes on while the caret stays in the name it is about.
    if(!isFollowed||!isAsked(editor.document,position))stopFollowing();
    if(!isFollowed)return;
    const isThere=()=>editor.selection.active.isEqual(position)||isSameName(editor.document,position,editor.selection.active);
    followTimer=setTimeout(()=>void followAt(editor.document,position,()=>vscode.window.activeTextEditor===editor&&isThere()),400);
  }
  // Show on Mouse Move: the workbench tells the place under the mouse while the window follows the source.
  async function hover(uri,line,character) {
    const document=vscode.workspace.textDocuments?.find(item=>item.uri?.toString?.()===uri);
    if(!documentationView||!hasPages(document)&&!available(document)||!Number.isSafeInteger(line)||!Number.isSafeInteger(character)||line<0||character<0)return false;
    clearTimeout(followTimer);
    await followAt(document,new vscode.Position(line,character));
    return true;
  }

  // The page of the name at the caret, while the caret stays there. The status bar shows that the engine is still asked.
  const pageAtCaret=(editor,position)=>vscode.window.withProgress({title:TITLES.documentation,location:vscode.ProgressLocation.Window},
    (_progress,cancellation)=>lookup.pageAt(editor.document,position,cancellation)).then(page=>
    page&&vscode.window.activeTextEditor===editor&&editor.selection.active.isEqual(position)?keepPage(page):null);
  // The focus stays in the editor, as in IntelliJ IDEA.
  async function openPage(page) {
    tabs.remember(page);
    await vscode.commands.executeCommand(DOCUMENTATION_VIEW+'.focus',{preserveFocus:true});
    return page;
  }
  /** The popup of a row of the Project view: the page of its class or its package, what is known about another file, or that there is nothing. */
  async function showRow(row) {
    let page;
    if(row.kind==='class'&&hasPages(row.document))page=await lookup.pageAt(row.document,row.document.positionAt(row.offset));
    else if(row.kind==='package'&&row.packageName&&lookup)page=await lookup.packageThere(row.packageName);
    else if(['java','file'].includes(row.kind))page=filePage(row,{type:await languageName(vscode,row.uri),where:(await placeNames(vscode,java))(row.uri,row.uri).where});
    if(!page?.content.length&&!page?.definition.length)page=noPage();
    const {id}=keepPage(page);
    await vscode.commands.executeCommand(SHOW_POPUP,{id,page,uri:row.uri.toString(),isRow:true});
  }
  async function openDocumentationToolWindow() {
    const editor=vscode.window.activeTextEditor||popupAnchor?.editor;
    const position=editor?.selection?.active||popupAnchor?.position;
    try {
      if(hasPages(editor?.document)&&position) {
        const page=await pageAtCaret(editor,position);
        return page?await openPage(page):null;
      }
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
      await openPage(documentationPage(editor.document,position,report));
      return report;
    }catch(error){if(!closed)void vscode.window.showInformationMessage('Rocketbrain: '+error.message);return null;}
  }

  // The page of the name under the mouse, for its popup. The next place ends the question.
  let hovering;
  async function underMouse(uri,line,character) {
    hovering?.cancel();
    const document=vscode.workspace.textDocuments?.find(item=>item.uri.toString()===uri);
    if(!hasPages(document)||!Number.isSafeInteger(line)||!Number.isSafeInteger(character)||line<0||character<0)return undefined;
    const cancellation=hovering=new vscode.CancellationTokenSource(),version=document.version;
    try {
      const page=await lookup.pageAt(document,new vscode.Position(line,character),cancellation.token,{canBeKept:true});
      if(!page||page.kind==='none'||hovering!==cancellation||document.version!==version)return undefined;
      const {id}=keepPage(page);
      return {id,page};
    }finally{if(hovering===cancellation)hovering=undefined;cancellation.dispose();}
  }

  const subscriptions=[];
  subscriptions.push(vscode.window.registerWebviewViewProvider(DOCUMENTATION_VIEW,{
    resolveWebviewView(value){documentationView=value;
      const messages=value.webview.onDidReceiveMessage?.(message=>{if(closed||!message||typeof message.action!=='string'||tabs.handle(message))return;
        if(message.action==='link')void followLink(message.link).catch(error=>void vscode.window.showInformationMessage('Rocketbrain: '+error.message));});
      value.onDidDispose?.(()=>{messages?.dispose();if(documentationView===value)documentationView=undefined;});
      tabs.update();}
  }));
  subscriptions.push(vscode.commands.registerCommand(OPEN_DOCUMENTATION_WINDOW,openDocumentationToolWindow),
    vscode.commands.registerCommand(FOLLOW_LINK,async (id,link)=>{const next=await pageBehind(popupPages.get(id),link);return next&&{id:next.id,page:next.page};}),
    vscode.commands.registerCommand(OPEN_PAGE,async id=>{const page=popupPages.get(id);if(page)await openPage(page);return Boolean(page);}),
    vscode.commands.registerCommand(UNDER_MOUSE,underMouse),
    vscode.commands.registerCommand(COMMENTS,drawnComments),
    vscode.commands.registerCommand(COMMENT_LINK,behindComment),
    vscode.commands.registerCommand(SET_SIZE,showSize));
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
    if(event.affectsConfiguration('rocketbrain.java.documentationFontSize'))showSize(setting('documentationFontSize',13));}));
  if(vscode.window.onDidChangeTextEditorSelection)subscriptions.push(vscode.window.onDidChangeTextEditorSelection(followCaret));
  // The editors that are open already draw their comments now, and once the folder is trusted.
  const tellReady=()=>void Promise.resolve(vscode.commands.executeCommand?.(COMMENTS_READY)).catch(()=>undefined);
  if(lookup){tellReady();if(vscode.workspace.onDidGrantWorkspaceTrust)subscriptions.push(vscode.workspace.onDidGrantWorkspaceTrust(tellReady));}
  // IntelliJ IDEA had Auto-Update from Source checked.
  tabs.setFollows(setting('documentationAutoUpdate',true)!==false);

  const commands=Object.entries(COMMANDS).map(([kind,id])=>vscode.commands.registerCommand(id,async ()=>{
    // An open Documentation tool window, or Show Documentation Popup First turned off, comes before the popup.
    const step=kind==='documentation'?tabs.keyStep(setting('documentationPopupFirst',true)!==false,documentationView?.visible===true):'popup';
    if(step==='focus'){await vscode.commands.executeCommand(DOCUMENTATION_VIEW+'.focus');return;}
    if(step==='page')return openDocumentationToolWindow();
    const editor=vscode.window.activeTextEditor;
    const position=editor?.selection.active;
    if(kind==='documentation'&&hasPages(editor?.document)&&position) {
      try {
        const page=await pageAtCaret(editor,position);
        if(!page)return null;
        await vscode.commands.executeCommand(SHOW_POPUP,{id:page.id,page:page.page,uri:editor.document.uri.toString(),line:position.line,character:position.character});
        return page;
      }catch(error){if(!closed)void vscode.window.showInformationMessage('Rocketbrain: '+error.message);return null;}
    }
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
  return {inspect,show,showRow,openDocumentationToolWindow,
    getDocumentationState:()=>({hasView:Boolean(documentationView),hasResult:Boolean(tabs.page()),...tabs.snapshot(),followCaret:tabs.follows()}),
    documentationTabs:tabs,
    dispose(){closed=true;clearTimeout(followTimer);stopFollowing();lookup?.dispose();changes.dispose();panel?.dispose();for(const command of [...commands,...subscriptions])command.dispose();}};
}

module.exports={registerCodeInformation,COMMANDS,PROTOCOL,DOCUMENTATION_VIEW,OPEN_DOCUMENTATION_WINDOW,DOCUMENTATION_COMMANDS,SHOW_POPUP,FOLLOW_LINK,OPEN_PAGE,SET_SIZE,UNDER_MOUSE,COMMENTS,COMMENT_LINK};
