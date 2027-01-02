'use strict';

const path = require('node:path');
const {GROUPS,normalizeStructure,filterStructure,currentSymbol} = require('./file-structure');
const {JAVA_GROUPS} = require('./typed-file-structure');

const COMMAND='rocketbrain.java.fileStructure';
// The popup of every other file, which only the desktop application has.
const POPUP='rocketbrain.files.fileStructure';
// The popup with the members of a Java file (structure-members-vscode.js).
const MEMBERS='rocketbrain.desktop.javaFileStructure';
const MAX_SOURCE_BYTES=2*1024*1024;
const KINDS=['File','Module','Namespace','Package','Class','Method','Property','Field','Constructor','Enum','Interface','Function',
  'Variable','Constant','String','Number','Boolean','Array','Object','Key','Null','Enum member','Struct','Event','Operator','Type parameter'];

// How long to wait before a reading that failed is tried again.
const RETRIES=[2000,5000,15000,30000,60000];

function registerFileStructure(vscode,{java,readJava,output,retries=RETRIES,members}) {
  const reviews=new WeakMap();
  const typedReviews=new WeakSet();
  const waiting=new Map();
  let disposed=false,typedService,renewed;

  function registerJavaInspection(service) {
    if (disposed||typedService) throw Error('Java File Structure is already registered or closed.');
    typedService=service;
    return {dispose(){if(typedService===service)typedService=undefined;}};
  }

  function available(document) {
    const uri=document?.uri;
    return !disposed && vscode.workspace.isTrusted && ['java','kotlin'].includes(document?.languageId) && uri?.scheme==='file' &&
      !uri.authority && !uri.query && !uri.fragment && vscode.workspace.getWorkspaceFolder(uri);
  }

  function anchored(document,version,text) {
    if (!available(document) || document.isClosed || document.version!==version || document.getText()!==text) {
      throw Error('The source changed. Open the file structure again.');
    }
  }

  async function request(document,token) {
    const upstream=new vscode.CancellationTokenSource();
    let timer,subscription;
    try {
      const interrupt=new Promise((_,reject)=>{
        const fail=message=>{upstream.cancel();reject(Error(message));};
        timer=setTimeout(()=>fail('File structure timed out. Try after the project import completes.'),35000);
        subscription=token?.onCancellationRequested?.(()=>fail('File structure was cancelled.'));
        if (token?.isCancellationRequested) fail('File structure was cancelled.');
      });
      const lookup=document.languageId==='java'?readJava:java.kotlinEditor.documentSymbols;
      return await Promise.race([interrupt,Promise.resolve().then(()=>lookup(document,upstream.token))]);
    } finally {clearTimeout(timer);subscription?.dispose();upstream.dispose();}
  }

  async function read(document,token) {
    if (!available(document) || document.isClosed) throw Error('Open a trusted Java or Kotlin workspace source.');
    if (token?.isCancellationRequested) throw Error('File structure was cancelled.');
    const {version,languageId}=document,text=document.getText();
    if (Buffer.byteLength(text)>MAX_SOURCE_BYTES) throw Error('File structure supports source files up to 2 MiB.');
    const response=await request(document,token);
    anchored(document,version,text);
    const symbols=normalizeStructure(response,text,{language:languageId,sameFile:value=>{
      if (typeof value!=='string' || value.length>8192) return false;
      try {
        const uri=vscode.Uri.parse(value);
        return uri.scheme==='file' && !uri.authority && !uri.query && !uri.fragment && !path.relative(document.uri.fsPath,uri.fsPath);
      } catch {return false;}
    }});
    return {document,version,text,symbols};
  }

  function nativeRange({start,end}) {
    return new vscode.Range(start.line,start.character,end.line,end.character);
  }

  function toOutline(node) {
    const result=new vscode.DocumentSymbol(node.name,node.detail||node.signature,node.kind-1,
      nativeRange(node.range),nativeRange(node.selectionRange));
    if (node.deprecated) result.tags=[vscode.SymbolTag.Deprecated];
    result.children=node.children.map(toOutline);
    return result;
  }

  async function outline(document,token,next) {
    if (!available(document)) return next(document,token);
    try {
      const found=await read(document,token);
      if (isUnknown(found)&&!token?.isCancellationRequested) readAgain(document);
      return found.symbols.roots.map(toOutline);
    } catch (error) {
      if (!token?.isCancellationRequested && !disposed) {output.appendLine('File structure: '+error.message);readAgain(document);}
      return [];
    }
  }

  // A text with a body and not one declaration: the engine has answered, but does not know the file yet.
  const isUnknown=({text,symbols})=>!symbols.roots.length&&text.includes('{');

  // Code OSS keeps the outline of a text until the text changes, an empty one as well, so a file that was opened while
  // the engine was busy would stay without structure and code vision. Read it again later and let go of what was kept.
  function readAgain(document,attempt=0) {
    const key=document.uri.toString(),{version}=document;
    if (waiting.get(key)?.version===version&&!attempt) return;
    clearTimeout(waiting.get(key)?.timer);
    waiting.delete(key);
    if (attempt>=retries.length||Buffer.byteLength(document.getText())>MAX_SOURCE_BYTES) return;
    const timer=setTimeout(async ()=>{
      const current=()=>!disposed&&!document.isClosed&&document.version===version&&waiting.get(key)?.timer===timer;
      try {
        if (current()&&isUnknown(await read(document))) throw Error('The file is not known yet.');
        if (!current()) return;
        waiting.delete(key);
        // Providers that change drop the outlines that were kept. This one has no symbols of its own.
        const former=renewed;
        renewed=vscode.languages.registerDocumentSymbolProvider([{language:'java',scheme:'file'},{language:'kotlin',scheme:'file'}],
          {provideDocumentSymbols:()=>undefined});
        former?.dispose();
        void Promise.resolve(vscode.commands.executeCommand('rocketbrain.desktop.codeVisionChanged')).catch(()=>undefined);
      } catch {
        if (current()) readAgain(document,attempt+1);
        else if (waiting.get(key)?.timer===timer) waiting.delete(key);
      }
    },retries[attempt]);
    timer.unref?.();
    waiting.set(key,{timer,version});
  }

  async function inspect({document,position,group='all',cancellation}={}) {
    if (!available(document)) throw Error('Open a trusted Java or Kotlin workspace source.');
    if (Object.hasOwn(JAVA_GROUPS,group)) {
      if (document.languageId!=='java'||!typedService) throw Error('Choose a Java source for compiler File Structure.');
      const result=await typedService.inspect({document,position,group,cancellation});
      typedReviews.add(result);
      return result;
    }
    const started=await (document.languageId==='java'?java.start():java.kotlinEditor.start({document}));
    if (started.state!=='running') throw Error(started.message || 'Start the language server to inspect this file.');
    const record=await read(document,cancellation), {rows,stats,positionOffset}=record.symbols;
    const selected=filterStructure(rows,group), cursor=currentSymbol(selected,positionOffset(position));
    const result=Object.freeze({language:document.languageId,group,currentId:cursor?.id,
      stats:Object.freeze({...stats}),members:Object.freeze(selected.map(row=>Object.freeze({id:row.id,label:row.name,
        kind:KINDS[row.kind-1],signature:row.signature,detail:row.detail,path:row.path,depth:row.depth,repaired:row.repaired,
        range:Object.freeze(structuredClone(row.selectionRange))})))});
    reviews.set(result,record);
    return result;
  }

  async function reveal(result,id) {
    if (typedService&&typedReviews.has(result)) return typedService.reveal(result,id);
    const record=reviews.get(result);
    if (!record || !Number.isSafeInteger(id) || !result.members.some(item=>item.id===id)) throw Error('Select a known file structure member.');
    const {document,version,text}=record;
    anchored(document,version,text);
    const row=record.symbols.rows[id];
    const editor=await vscode.window.showTextDocument(document,{selection:nativeRange(row.selectionRange),preview:true,preserveFocus:false});
    anchored(document,version,text);
    return editor;
  }

  async function jumpToMethod(direction) {
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    if (document?.languageId !== 'java' || !available(document) || document.isClosed) return;
    const { selection } = editor;
    const { version } = document;
    const isCurrent = () => available(document) && !document.isClosed && document.version === version &&
      vscode.window.activeTextEditor === editor && editor.selection.active.isEqual(selection.active) &&
      editor.selection.anchor.isEqual(selection.anchor);
    try {
      const started = await java.start();
      if (!isCurrent()) return;
      if (started.state !== 'running') throw Error(started.message || 'Start the Java language server to navigate methods.');
      const { symbols } = await read(document);
      if (!isCurrent()) return;
      const offset = symbols.positionOffset(selection.active);
      let closest, distance = Infinity;
      for (const row of symbols.rows) {
        if (row.kind !== 6 && row.kind !== 9) continue;
        const gap = direction * (row.start - offset);
        if (gap > 0 && gap < distance) {
          closest = row;
          distance = gap;
        }
      }
      if (!closest) return;
      const range = nativeRange(closest.selectionRange);
      editor.selection = new vscode.Selection(range.start, range.start);
      editor.revealRange(editor.selection, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    } catch (error) {
      if (isCurrent()) void vscode.window.showErrorMessage('Rocketbrain: ' + error.message);
    }
  }

  const action=vscode.commands.registerCommand(COMMAND,async ()=>{
    try {
      const editor=vscode.window.activeTextEditor;
      // The engine reads the sources of the project; any other one shows what the languages tell about it.
      const known = editor && (members || !available(editor.document) || editor.document.languageId==='kotlin') ? await vscode.commands.getCommands(true) : [];
      if (members && editor.document.languageId==='java' && known.includes(MEMBERS) && await members.popup()) return;
      if (editor && (!available(editor.document) || editor.document.languageId==='kotlin') && known.includes(POPUP)) return await vscode.commands.executeCommand(POPUP);
      if (!available(editor?.document)) throw Error('Open a trusted Java or Kotlin workspace source.');
      const {document}=editor, {active:position}=editor.selection, {version}=document,text=document.getText();
      const groups=document.languageId==='java'&&typedService?{...GROUPS,...JAVA_GROUPS}:GROUPS;
      const scope=await vscode.window.showQuickPick(Object.entries(groups).map(([group,label])=>({group,label})),{title:'File Structure'});
      if (!scope) return;
      anchored(document,version,text);
      const report=await vscode.window.withProgress({title:'Read File Structure',location:vscode.ProgressLocation.Notification,cancellable:true},
        (_progress,cancellation)=>inspect({document,position,group:scope.group,cancellation}));
      if (!report.members.length) {
        void vscode.window.showInformationMessage('No verified source declarations were found for this filter.');
        return report;
      }
      const items=report.members.map(member=>({
        label:member.label+member.signature,description:member.kind+(member.range?' · line '+(member.range.start.line+1):' · source unavailable'),
        detail:[member.path,member.detail].filter(Boolean).join(' · '),member
      }));
      const current=items.find(item=>item.member.id===report.currentId);
      if (current) {items.splice(items.indexOf(current),1);items.unshift(current);}
      const limited=report.stats.limited?' · Result limit reached':'';
      const picked=await vscode.window.showQuickPick(items,{title:(report.type||path.basename(document.uri.fsPath))+' · '+groups[scope.group]+limited,
        matchOnDescription:true,matchOnDetail:true});
      if (picked?.member.range) await reveal(report,picked.member.id);
      else if (picked) void vscode.window.showInformationMessage('The declaration source is unavailable in the analyzed Java project.');
      return report;
    } catch (error) { if (!disposed) void vscode.window.showErrorMessage('Rocketbrain: '+error.message); return null; }
  });

  const nextMethod = vscode.commands.registerCommand('rocketbrain.java.nextMethod', () => jumpToMethod(1));
  const previousMethod = vscode.commands.registerCommand('rocketbrain.java.previousMethod', () => jumpToMethod(-1));

  return {outline,inspect,reveal,registerJavaInspection,dispose(){
    disposed=true;typedService=undefined;renewed?.dispose();
    for (const {timer} of waiting.values()) clearTimeout(timer);
    waiting.clear();
    action.dispose();nextMethod.dispose();previousMethod.dispose();
  }};
}

module.exports = {registerFileStructure};
