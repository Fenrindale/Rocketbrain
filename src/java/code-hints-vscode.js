'use strict';

const {javaInlayHints,hintedMethod,kotlinInlayHints,lineStarts,positionAt,semanticTokenAt}=require('./code-hints');
const {SETTING,readHintOptions,exclusion}=require('../inlay-hint-settings');
const {protocolRange}=require('./format-edits');

const COMMANDS={inspect:'rocketbrain.editor.inspectSemanticToken',method:'rocketbrain.java.hintedMethod'};
// For each hover the engine reads the whole method around the call, and one it has begun goes on after the text was changed. A long method
// asked about all at once took every processor for many seconds.
const HOVERS=4;
// How long after an answer that did not come the names are asked for again.
const RETRIES=[2000,5000,15000,30000,60000];
const hoverText=hover=>[hover?.contents??[]].flat().map(item=>typeof item==='string'?item:item?.value??'').join('\n');

// readHover(document,position,token): the hover of the Java language server, which names the parameters of library methods.
function registerCodeHints(vscode,{readJava,readHover,readKotlin,output,retries=RETRIES}) {
  const changes=new vscode.EventEmitter(),subscriptions=[changes];
  let disposed=false;
  const available=document=>!disposed&&vscode.workspace.isTrusted&&document&&!document.isClosed&&
    ['java','kotlin'].includes(document.languageId)&&document.uri?.scheme==='file'&&
    !document.uri.authority&&!document.uri.query&&!document.uri.fragment&&vscode.workspace.getWorkspaceFolder(document.uri);
  // A few hovers at a time, the others in their order. One that nobody waits for any more by its turn is not sent.
  const waiting=[];
  let under=0;
  function sendHovers() {
    while(under<HOVERS&&waiting.length) {
      const {ask,token,resolve,reject}=waiting.shift();
      if(disposed||token.isCancellationRequested){resolve(undefined);continue;}
      under++;
      Promise.resolve().then(ask).then(resolve,reject).finally(()=>{under--;sendHovers();});
    }
  }
  const hoverInTurn=(document,position,token)=>new Promise((resolve,reject)=>{
    waiting.push({ask:()=>readHover(document,position,token),token,resolve,reject});sendHovers();
  });
  // The hovers already read, for the text they were read from.
  const signatures=new WeakMap();
  function signaturesOf(document,text,token) {
    let own=signatures.get(document);
    if(own?.version!==document.version)signatures.set(document,own={version:document.version,starts:lineStarts(text),read:new Map()});
    const read=offset=>{
      const kept=own.read.get(offset);
      // One that is still under way for a reader who went away brings nothing.
      if(kept&&(kept.isRead||!kept.token.isCancellationRequested)) {
        // Of two editors with one file the other one may have asked, and can go away before its turn.
        const again=()=>!token.isCancellationRequested&&!kept.isRead&&kept.token.isCancellationRequested?read(offset):undefined;
        return kept.reading.then(value=>value||again()||'',error=>{const next=again();if(next)return next;throw error;});
      }
      const item={token,reading:hoverInTurn(document,positionAt(own.starts,offset),token).then(hoverText)},drop=()=>{if(own.read.get(offset)===item)own.read.delete(offset);};
      own.read.set(offset,item);
      item.reading.then(value=>{if(value)item.isRead=true;else drop();},drop);
      return item.reading;
    };
    return read;
  }

  // Code OSS keeps the hints of a text, the missing ones as well, until the text changes, the editor is scrolled or it hears that there are others.
  let missed=new WeakMap();
  const timers=new Set();
  function forgetTries(){for(const timer of timers)clearTimeout(timer);timers.clear();missed=new WeakMap();}
  function askAgain(document) {
    const {version}=document,kept=missed.get(document),tries=kept?.version===version?kept.tries:0;
    if(kept?.version===version&&kept.timer||tries>=retries.length)return;
    if(kept?.timer){clearTimeout(kept.timer);timers.delete(kept.timer);}
    const item={version,tries:tries+1,timer:setTimeout(()=>{
      timers.delete(item.timer);item.timer=undefined;
      if(!disposed&&!document.isClosed&&document.version===version)changes.fire();
    },retries[tries])};
    missed.set(document,item);timers.add(item.timer);item.timer.unref?.();
  }

  async function provide(document,range,token) {
    if(!available(document)||token.isCancellationRequested)return [];
    const java=document.languageId==='java',options=readHintOptions(vscode,document.uri);
    if(!Object.entries(options).some(([name,value])=>value===true&&/^(?:params|types)\./.test(name)&&name.includes('.'+document.languageId)))return [];
    const version=document.version,text=document.getText();
    if(Buffer.byteLength(text)>2*1024*1024)return [];
    try{
      const bounds=protocolRange(range);
      const raw=await (java?readJava:readKotlin)(document,bounds,token);
      const current=()=>available(document)&&!token.isCancellationRequested&&document.version===version;
      if(!current())return [];
      const signature=signaturesOf(document,text,token);
      let asked=0,answered=0,failed=0;
      const shown=java?await javaInlayHints(raw,{text,range:bounds,options,excluded:exclusion(options['params.java.exclude']),
        signature:async offset=>{
          asked++;
          try{const value=await signature(offset);if(value)answered++;return value;}catch(error){failed++;throw error;}
        }}):kotlinInlayHints(raw,{text,range:bounds,options});
      if(!current())return [];
      // An engine that does not know the file yet has nothing to say to any of its names.
      if(failed||asked&&!answered)askAgain(document);
      return shown.map(item=>{
        const hint=new vscode.InlayHint(new vscode.Position(item.position.line,item.position.character),item.label,
          item.kind===1?vscode.InlayHintKind.Type:vscode.InlayHintKind.Parameter);
        if(item.paddingLeft)hint.paddingLeft=true;
        if(item.paddingRight)hint.paddingRight=true;
        return hint;
      });
    }catch(error){
      if(!disposed&&!token.isCancellationRequested) {
        output.appendLine('Code hints: '+error.message);
        if(document.version===version)askAgain(document);
      }
      return [];
    }
  }

  async function inspect({document,position}={}) {
    if(!available(document)||!position)throw Error('Place the cursor in a trusted Java or Kotlin workspace source.');
    const {version}=document,text=document.getText();
    if(Buffer.byteLength(text)>2*1024*1024)throw Error('Inspect a source file of at most 2 MiB.');
    const [legend,tokens]=await Promise.all([
      vscode.commands.executeCommand('vscode.provideDocumentSemanticTokensLegend',document.uri),
      vscode.commands.executeCommand('vscode.provideDocumentSemanticTokens',document.uri)
    ]);
    if(!available(document)||document.version!==version)throw Error('The source changed. Inspect the token again.');
    const found=semanticTokenAt(text,position,legend,tokens?.data);
    return found?{language:document.languageId,...found}:null;
  }

  function command(id,action) {
    return vscode.commands.registerCommand(id,async ()=>{
      try{return await action(vscode.window.activeTextEditor);}
      catch(error){if(!disposed)void vscode.window.showInformationMessage('Rocketbrain: '+error.message);return null;}
    });
  }

  subscriptions.push(vscode.languages.registerInlayHintsProvider(['java','kotlin'].map(language=>({scheme:'file',language})),{
    provideInlayHints:provide,onDidChangeInlayHints:changes.event
  }),vscode.workspace.onDidChangeConfiguration(event=>{
    if(event.affectsConfiguration(SETTING))changes.fire();
  }),vscode.commands.registerCommand(COMMANDS.method,async ({uri,line,character}={})=>{
    // For the menu of a parameter name: the method that the exclude list would name.
    const document=vscode.workspace.textDocuments.find(item=>item.uri.toString()===uri);
    if(!available(document)||document.languageId!=='java')return null;
    const source=new vscode.CancellationTokenSource(),limit=setTimeout(()=>source.cancel(),5000),text=document.getText();
    try{return await hintedMethod(text,document.offsetAt(new vscode.Position(line,character)),signaturesOf(document,text,source.token))??null;}
    catch{return null;}
    finally{clearTimeout(limit);source.dispose();}
  }),command(COMMANDS.inspect,async editor=>{
    const at=editor?.selection.active;
    const info=await inspect({document:editor?.document,position:at});
    if(vscode.window.activeTextEditor===editor&&at?.isEqual(editor.selection.active)) {
      void vscode.window.showInformationMessage(info?info.text+' · '+[info.type,...info.modifiers].join(' · '):
        'The language server supplied no semantic token at the cursor.');
    }
    return info;
  }));

  return {available,inspect,
    // An engine that has just started gets all its turns: what was asked while there was none has used them up.
    refresh(){if(disposed)return;forgetTries();changes.fire();},
    dispose(){disposed=true;forgetTries();for(const subscription of subscriptions)subscription.dispose();}};
}

module.exports={registerCodeHints,COMMANDS};
