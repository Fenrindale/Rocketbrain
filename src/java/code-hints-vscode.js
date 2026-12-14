'use strict';

const {javaInlayHints,hintedMethod,kotlinInlayHints,lineStarts,positionAt,semanticTokenAt}=require('./code-hints');
const {SETTING,readHintOptions,exclusion}=require('../inlay-hint-settings');
const {protocolRange}=require('./format-edits');

const COMMANDS={inspect:'rocketbrain.editor.inspectSemanticToken',method:'rocketbrain.java.hintedMethod'};
const hoverText=hover=>[hover?.contents??[]].flat().map(item=>typeof item==='string'?item:item?.value??'').join('\n');

// readHover(document,position,token): the hover of the Java language server, which names the parameters of library methods.
function registerCodeHints(vscode,{readJava,readHover,readKotlin,output}) {
  const changes=new vscode.EventEmitter(),subscriptions=[changes];
  let disposed=false;
  const available=document=>!disposed&&vscode.workspace.isTrusted&&document&&!document.isClosed&&
    ['java','kotlin'].includes(document.languageId)&&document.uri?.scheme==='file'&&
    !document.uri.authority&&!document.uri.query&&!document.uri.fragment&&vscode.workspace.getWorkspaceFolder(document.uri);
  // The hovers already read, for the text they were read from.
  const signatures=new WeakMap();
  function signaturesOf(document,text,token) {
    let own=signatures.get(document);
    if(own?.version!==document.version)signatures.set(document,own={version:document.version,starts:lineStarts(text),read:new Map()});
    return offset=>{
      if(!own.read.has(offset)) {
        const reading=Promise.resolve(readHover(document,positionAt(own.starts,offset),token)).then(hoverText);
        own.read.set(offset,reading);
        reading.then(value=>{if(!value)own.read.delete(offset);},()=>own.read.delete(offset));
      }
      return own.read.get(offset);
    };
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
      const shown=java?await javaInlayHints(raw,{text,range:bounds,options,excluded:exclusion(options['params.java.exclude']),
        signature:signaturesOf(document,text,token)}):kotlinInlayHints(raw,{text,range:bounds,options});
      if(!current())return [];
      return shown.map(item=>{
        const hint=new vscode.InlayHint(new vscode.Position(item.position.line,item.position.character),item.label,
          item.kind===1?vscode.InlayHintKind.Type:vscode.InlayHintKind.Parameter);
        if(item.paddingLeft)hint.paddingLeft=true;
        if(item.paddingRight)hint.paddingRight=true;
        return hint;
      });
    }catch(error){
      if(!disposed&&!token.isCancellationRequested)output.appendLine('Code hints: '+error.message);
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

  return {available,inspect,refresh(){if(!disposed)changes.fire();},
    dispose(){disposed=true;for(const subscription of subscriptions)subscription.dispose();}};
}

module.exports={registerCodeHints,COMMANDS};
