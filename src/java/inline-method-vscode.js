'use strict';

const path=require('node:path');
const {selectedExtraction,editorAnchor} = require('./extraction-actions');
const {buildInlineDraft,verifyInlineDraft} = require('./inline-method');
const {buildVariableInline,verifyLocalInline} = require('./inline-local');
const {buildConstructorInline,verifyConstructorInline} = require('./inline-constructor');
const {lexJava,matching,rangeAt} = require('../spring/java');
const {validIdentifier}=require('./file-templates');
const {destination,requestLocations}=require('./navigation-symbols');

const COMMAND='rocketbrain.java.inlineMethod';
const TITLE='Inline Java Method Call';
const LOCAL_TITLE='Inline Java Local Variable';
const CONSTRUCTOR_TITLE='Inline Java Constructor';
const VARIABLE_TITLES={constant:'Inline Java Constant',pattern:'Inline Java Pattern Variable'};
const WORD=/[$\p{ID_Start}][$\p{ID_Continue}]*/u;
const IDENTIFIER=/^[$\p{ID_Start}][$\p{ID_Continue}]*$/u;
const FOLLOWED_BY_CALL=/^(?:\s|\/\*[^]*?\*\/|\/\/[^\r\n]*(?:\r?\n|$))*\(/u;
const NEW_OWNER=/\bnew\s+(?:[$\p{ID_Start}][$\p{ID_Continue}]*\s*\.\s*)*$/u;

function constructorSelection(document,range,word) {
  const selection=document.getText(range).trimStart();
  if (/^new\s+/u.test(selection)) {
    const {tokens,issues}=lexJava(selection);
    const open=tokens.findIndex(token=>token.text==='(');
    if (!issues.length && open>=0 && matching(tokens,open)===tokens.length-1) return true;
  }
  if (!word || !IDENTIFIER.test(document.getText(word).trim())) return false;
  const start=document.offsetAt(word.start),end=document.offsetAt(word.end),text=document.getText();
  return NEW_OWNER.test(text.slice(Math.max(0,start-1024),start)) && FOLLOWED_BY_CALL.test(text.slice(end,end+4096));
}

const sourceKey=(uri)=>process.platform==='win32'?uri.fsPath.toLowerCase():uri.fsPath;

function sourceOffset(text,{line,character}) {
  let start=0;
  for (let index=0;index<line;index++) {
    const end=text.indexOf('\n',start);
    if (end<0) return -1;
    start=end+1;
  }
  const newline=text.indexOf('\n',start);
  const end=newline<0?text.length:newline;
  const width=end-start-(end>start&&text.charAt(end-1)==='\r'?1:0);
  return character<=width?start+character:-1;
}

async function selectDeclarationCaller(vscode,{java,compile,state,project,origin,sources,initial,chooseCaller,checkAnchor,cancellation}) {
  const {declaration}=initial.methodInline;
  if (!validIdentifier(declaration?.name) || typeof declaration.key!=='string' ||
      !Number.isSafeInteger(declaration.start) || !Number.isSafeInteger(declaration.end) || declaration.start<0 ||
      declaration.end>origin.text.length || origin.text.slice(declaration.start,declaration.end)!==declaration.name ||
      typeof java.navigationLocations!=='function') throw Error('Javac did not identify the exact selected method declaration.');
  const originUri=origin.current.uri;
  const position=rangeAt(origin.text,declaration.start,declaration.end).start;
  const references=await requestLocations(vscode,token=>java.navigationLocations('references',{
    textDocument:{uri:originUri},position,context:{includeDeclaration:false}
  },token),cancellation);
  checkAnchor(cancellation);
  if (!Array.isArray(references) || references.length>4096) throw Error('Choose a direct Java call in the editor.');
  const owned=new Map(sources.map(file=>[sourceKey(vscode.Uri.parse(file.uri)),file]));
  const sites=new Map();
  const key=({uri,start})=>JSON.stringify([uri,start]);
  for (const reference of references) {
    const place=destination(vscode,reference,false);
    const file=place&&owned.get(sourceKey(place.uri));
    if (!file) continue;
    const start=sourceOffset(file.text,place.range.start),reportedEnd=sourceOffset(file.text,place.range.end);
    const end=start+declaration.name.length;
    if (start<0 || reportedEnd<end || file.text.slice(start,end)!==declaration.name ||
        file.uri===originUri&&start===declaration.start) continue;
    const site={uri:file.uri,start,end,file,referenceEnds:new Set([reportedEnd])};
    const identity=key(site),previous=sites.get(identity);
    if (previous) previous.referenceEnds.add(reportedEnd);
    else sites.set(identity,site);
    if (sites.size>=32) break;
  }
  if (!sites.size) throw Error('No indexed direct caller was found for this Java method.');
  const checked=await compile(state,project,sources,{kind:'methodInlineCallers',
    sites:[...sites.values()].map(({uri,start,end})=>({uri,start,end}))},cancellation);
  checkAnchor(cancellation);
  if (checked.classpathFingerprint!==initial.classpathFingerprint) throw Error('The Java classpath changed while finding callers.');
  const choices=[];
  for (const item of checked.methodInlineCallers||[]) {
    const site=sites.get(key(item)),proof=item.proof;
    if (!site || site.end!==item.end || proof?.methodKey!==declaration.key || proof.bodyUri!==originUri ||
        !site.referenceEnds.has(site.end)&&!site.referenceEnds.has(proof.call?.end)) continue;
    let draft;
    try { draft=buildInlineDraft(site.file.text,proof,origin.text); }
    catch { continue; }
    const uri=vscode.Uri.parse(site.uri);
    const line=rangeAt(site.file.text,site.start,site.end).start.line+1;
    const call=site.file.text.slice(proof.call.start,proof.call.end).replace(/\s+/gu,' ').trim();
    choices.push({id:choices.length,label:call.length>120?call.slice(0,117)+'…':call,
      description:path.basename(uri.fsPath)+':'+line,detail:vscode.workspace.asRelativePath(uri),file:site.file,draft,proof});
  }
  if (!choices.length) throw Error('No direct caller passed the Java inline safety checks.');
  const chosen=await chooseCaller(choices.map(({id,label,description,detail})=>({id,label,description,detail})),declaration);
  checkAnchor(cancellation);
  return choices.find(choice=>choice.id===chosen);
}

function createMethodInline(vscode,{
  java,assertReady,projects,findProject,classSources,classpaths,compile,snapshot,assertUnchangedSourceSnapshots,operation
}) {
  const kind=vscode.CodeActionKind.RefactorInline.append('method');
  const localKind=vscode.CodeActionKind.RefactorInline.append('variable');
  const constructorKind=vscode.CodeActionKind.RefactorInline.append('constructor');
  const normal=text=>text.replace(/\r\n/g,'\n');

  function localSaved(document) {
    const uri=document?.uri;
    return document?.languageId==='java'&&!document.isClosed&&!document.isDirty&&uri?.scheme==='file'&&
      !uri.authority&&!uri.query&&!uri.fragment&&vscode.workspace.getWorkspaceFolder(uri);
  }

  async function prepare({document,range,cancellation,chooseConstantUses,chooseCaller}={},local=false,construction=false) {
    assertReady(cancellation);
    if (!localSaved(document) || !range?.start || !range?.end) throw Error('Select Java code in a saved workspace source.');
    const {version}=document,text=document.getText(),current=await snapshot(document.uri,cancellation);
    if (normal(current.text)!==normal(text)) throw Error('Open the exact saved Java source before inlining.');
    const selected=document.validateRange(range),from=document.offsetAt(selected.start),to=document.offsetAt(selected.end);
    const raw=text.slice(from,to), trimmed=raw.trim(), start=trimmed?from+raw.indexOf(trimmed):from, end=start+trimmed.length;
    const state=await projects(cancellation),project=findProject(state.projects,document.uri),sources=await classSources(project,cancellation);
    if (!sources.some(file=>file.uri===current.uri&&file.sha===current.sha)) throw Error('Select Java code in an imported production source root.');
    const hashes=new Map(sources.map(file=>[file.uri,file.sha]));
    const inputs=sources.map(file=>file.uri===current.uri?{...file,text}:file);
    const origin={document,version,current,text};
    let target=origin;
    const currentAnchor=saved=>localSaved(saved.document) && saved.document.version===saved.version &&
      saved.document.getText()===saved.text;
    function checkAnchor(token) {
      assertReady(token);
      const active=java.getState();
      if (!currentAnchor(origin)||target!==origin&&!currentAnchor(target)||active.state!=='running'||
          active.runtimeIdentity!==state.runtimeIdentity) {
        throw Error('The Java source or its runtime changed. Review the inline edit again.');
      }
    }
    const analyze=(input,inspection,token,options)=>compile(state,project,
      inputs.map(file=>file.uri===target.current.uri?{...file,text:input}:file),
      {uri:target.current.uri,...inspection},token,options);
    checkAnchor(cancellation);
    const initial=await analyze(text,construction ? {kind:'constructorInline',stage:'plan',start,end} : local ? {kind:'localInline',mode:'plan',start,end} :
      {kind:'methodInline',start,end,argumentCount:-1},cancellation);
    let proof=construction ? initial.constructorInline : local ? initial.localInline : initial.methodInline;
    if (local && proof?.variant==='constant' && proof.selectedIndex>=0 && proof.uses.length>1 && chooseConstantUses) {
      const choice=await chooseConstantUses(proof);
      if (!choice) return null;
      if (choice==='selection') proof={...proof,uses:[proof.uses[proof.selectedIndex]]};
    }
    let draft;
    if (!local && !construction && proof?.declaration && chooseCaller) {
      const choice=await selectDeclarationCaller(vscode,{java,compile,state,project,origin,sources:inputs,initial,
        chooseCaller,checkAnchor,cancellation});
      if (!choice) return null;
      const caller=choice.file.uri===current.uri?document:await vscode.workspace.openTextDocument(vscode.Uri.parse(choice.file.uri));
      target={document:caller,version:caller.version,current:choice.file,text:choice.file.text};
      proof=choice.proof;
      draft=choice.draft;
    } else {
      const declaration=proof?.bodyUri && inputs.find(file=>vscode.Uri.parse(file.uri).toString()===vscode.Uri.parse(proof.bodyUri).toString());
      if (proof?.bodyUri && !declaration) throw Error('The attributed declaration is outside the reviewed Java sources.');
      draft=construction ? buildConstructorInline(text,proof) : local ? buildVariableInline(text,proof) :
        buildInlineDraft(text,proof,declaration?.text);
    }
    checkAnchor(cancellation);
    const compiled=await analyze(draft.after,construction ? {kind:'constructorInline',stage:'verify',start:draft.start,end:draft.end} :
      local ? {kind:'localInline',mode:'verify',ranges:draft.ranges} :
      {kind:'methodInline',start:draft.start,end:draft.end,argumentCount:proof.arguments.length,receiverKind:proof.receiver.kind},
      cancellation,{errorTitle:'The Java inline edit would fail compiler analysis: '});
    if (compiled.classpathFingerprint!==initial.classpathFingerprint) throw Error('The Java classpath changed during inline analysis.');
    if (construction) verifyConstructorInline(proof,compiled.constructorInline);
    else if (local) verifyLocalInline(proof,draft,compiled.localInline);
    else verifyInlineDraft(proof,draft,compiled.methodInline);
    checkAnchor(cancellation);
    const reviewed=await java.refactoring.previewWorkspaceEdit({documentChanges:[{
      textDocument:{uri:target.current.uri,version:target.version},edits:[draft.edit]
    }]},{title:construction ? CONSTRUCTOR_TITLE+' · '+proof.method :
      local ? (VARIABLE_TITLES[proof.variant]||LOCAL_TITLE)+' · '+proof.name : TITLE+' · '+proof.method,
      kind:construction ? constructorKind.value : local ? localKind.value : kind.value,anchorDocument:target.document,cancellation,
      warnings:construction ? ['This call uses the exact delegated constructor. The original overload remains available.'] :
        local ? (proof.variant==='constant' ? ['The declaration and reads outside this file stay available.'] : []) : [...(proof.receiver.kind==='new'?['The constructed receiver is evaluated once before the call arguments.']:[]),
        ...(proof.receiver.kind==='evaluated'?['The receiver is evaluated once before the arguments and checked for null after them.']:[]),
        ...(proof.arguments.length?['Each argument is evaluated once in its original order.']:[]),'The method declaration stays available.'],
      validate:async token=>{
        checkAnchor(token);
        const live=await classSources(project,token);
        if (live.length!==hashes.size || live.some(file=>file.sha!==hashes.get(file.uri))) throw Error('Java source content or membership changed after inline review.');
        const entries=await classpaths(project,token);
        if (entries.length!==compiled.classpathEntries.length || entries.some((file,index)=>file!==compiled.classpathEntries[index])) {
          throw Error('The Java classpath changed after inline review.');
        }
        compiled.validateClasspath();
      },preApply:token=>{checkAnchor(token);compiled.validateClasspath();assertUnchangedSourceSnapshots(sources);}});
    if (construction) return {...reviewed,inline:{constructor:proof.key,target:proof.target,arguments:proof.arguments.length}};
    if (local) return {...reviewed,inline:{variable:proof.name,type:proof.type,replacedUses:proof.uses.length}};
    return {...reviewed,inline:{method:proof.method,owner:proof.owner,returnType:proof.type,arguments:proof.arguments.length,
      parameterReferences:proof.references.filter(reference=>reference.index!==undefined).length,selectedCalls:1,
      ...(proof.receiver.kind==='static'?{}:{receiverKind:proof.receiver.kind,fieldReads:proof.references.filter(reference=>reference.field).length})}};
  }

  async function chooseConstantUses(proof, cancellation) {
    const choices=[{label:'Inline this read only',scope:'selection'},
      {label:`Inline all ${proof.uses.length} compatible reads in this file`,scope:'file'}];
    const choice=await vscode.window.showQuickPick(choices,{title:VARIABLE_TITLES.constant+' · '+proof.name,
      placeHolder:'Choose which reads to replace'},cancellation);
    return choice?.scope;
  }

  async function chooseCaller(choices,declaration,cancellation) {
    const selected=await vscode.window.showQuickPick(choices,{title:'Inline Java Method · '+declaration.name,
      placeHolder:'Choose the direct call to inline',matchOnDescription:true,matchOnDetail:true},cancellation);
    return selected?.id;
  }

  let disposed=false;
  const subscriptions=[vscode.commands.registerCommand(COMMAND,async anchor=>{
    if (java.refactoringWindows) return java.refactoringWindows.run('inline');
    try {
      const selected=await selectedExtraction(vscode,anchor);
      const {document,range}=selected;
      const word=range.isEmpty ? document.getWordRangeAtPosition(range.start,WORD) : range;
      const construction=constructorSelection(document,range,word);
      const local=!construction && word && IDENTIFIER.test(document.getText(word).trim()) &&
        !FOLLOWED_BY_CALL.test(document.getText().slice(document.offsetAt(word.end),document.offsetAt(word.end)+4096));
      const plan=await operation(construction ? 'Inspect Java Constructor' : local ? 'Inspect Java Variable' : 'Inspect Java Method Call',
        cancellation=>prepare({...selected,cancellation,chooseConstantUses:proof=>chooseConstantUses(proof,cancellation),
          chooseCaller:(choices,declaration)=>chooseCaller(choices,declaration,cancellation)},local,construction));
      return plan ? java.refactoring.review(plan) : null;
    } catch (error) {if (!disposed) void vscode.window.showErrorMessage('Rocketbrain Java: '+error.message);return null;}
  }),vscode.languages.registerCodeActionsProvider({scheme:'file',language:'java'},{
    provideCodeActions(document,range,context,token) {
      if (disposed||!vscode.workspace.isTrusted||!localSaved(document)||token.isCancellationRequested) return [];
      const anchor=range.isEmpty?document.getWordRangeAtPosition(range.start,/[$\p{ID_Start}][$\p{ID_Continue}]*/u):range;
      if (!anchor) return [];
      const construction=constructorSelection(document,range,anchor);
      const actionKind=construction?constructorKind:kind;
      if (context.only&&!context.only.contains(actionKind)) return [];
      if (construction) {
        const action=new vscode.CodeAction(CONSTRUCTOR_TITLE,actionKind);
        action.command={command:COMMAND,title:CONSTRUCTOR_TITLE,arguments:[editorAnchor(document,anchor)]};
        return [action];
      }
      const selection=document.getText(anchor).trim();
      const start=document.offsetAt(anchor.start), previous=document.getText().slice(Math.max(0,start-320),start);
      const simple=/^[$\p{ID_Start}][$\p{ID_Continue}]*$/u.test(selection);
      const follows=simple?document.lineAt(anchor.end.line).text.slice(anchor.end.character):'';
      if (simple) {
        if (!/(?:\breturn|=)\s*(?:\(\s*)*(?:[$\p{ID_Start}][$\p{ID_Continue}]*\s*\.\s*)*$/u.test(previous)||!/^\s*\(/.test(follows)) return [];
      } else if (!/(?:\breturn|=)\s*(?:\(\s*)*$/.test(previous) ||
        !/^(?:(?:[$\p{ID_Start}][$\p{ID_Continue}]*\s*\.|new\s+[\s\S]+\.)\s*)?[$\p{ID_Start}][$\p{ID_Continue}]*\s*\([\s\S]*\)$/u.test(selection)) return [];
      const action=new vscode.CodeAction(TITLE,kind);
      action.command={command:COMMAND,title:TITLE,arguments:[editorAnchor(document,anchor)]};
      return [action];
    }
  },{providedCodeActionKinds:[kind,constructorKind]})];

  return {prepare,dispose(){disposed=true;for (const entry of subscriptions) entry.dispose();}};
}

module.exports={COMMAND,createMethodInline};
