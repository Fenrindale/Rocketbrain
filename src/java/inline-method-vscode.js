'use strict';

const {selectedExtraction,editorAnchor} = require('./extraction-actions');
const {buildInlineDraft,verifyInlineDraft} = require('./inline-method');
const {buildVariableInline,verifyLocalInline} = require('./inline-local');
const {buildConstructorInline,verifyConstructorInline} = require('./inline-constructor');
const {lexJava,matching} = require('../spring/java');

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

  async function prepare({document,range,cancellation,chooseConstantUses}={},local=false,construction=false) {
    assertReady(cancellation);
    if (!localSaved(document) || !range?.start || !range?.end) throw Error('Select Java code in a saved workspace source.');
    const {version}=document,text=document.getText(),current=await snapshot(document.uri,cancellation);
    if (normal(current.text)!==normal(text)) throw Error('Open the exact saved Java source before inlining.');
    const selected=document.validateRange(range),from=document.offsetAt(selected.start),to=document.offsetAt(selected.end);
    const raw=text.slice(from,to), trimmed=raw.trim(), start=trimmed?from+raw.indexOf(trimmed):from, end=start+trimmed.length;
    const state=await projects(cancellation),project=findProject(state.projects,document.uri),sources=await classSources(project,cancellation);
    if (!sources.some(file=>file.uri===current.uri&&file.sha===current.sha)) throw Error('Select Java code in an imported production source root.');
    const hashes=new Map(sources.map(file=>[file.uri,file.sha]));
    function checkAnchor(token) {
      assertReady(token);
      const active=java.getState();
      if (!localSaved(document)||document.version!==version||document.getText()!==text||active.state!=='running'||active.runtimeIdentity!==state.runtimeIdentity) {
        throw Error('The Java source or its runtime changed. Review the inline edit again.');
      }
    }
    const analyze=(input,inspection,token,options)=>compile(state,project,
      sources.map(file=>file.uri===current.uri?{...file,text:input}:file),
      {uri:current.uri,...inspection},token,options);
    checkAnchor(cancellation);
    const initial=await analyze(text,construction ? {kind:'constructorInline',stage:'plan',start,end} : local ? {kind:'localInline',mode:'plan',start,end} :
      {kind:'methodInline',start,end,argumentCount:-1},cancellation);
    let proof=construction ? initial.constructorInline : local ? initial.localInline : initial.methodInline;
    if (local && proof?.variant==='constant' && proof.selectedIndex>=0 && proof.uses.length>1 && chooseConstantUses) {
      const choice=await chooseConstantUses(proof);
      if (!choice) return null;
      if (choice==='selection') proof={...proof,uses:[proof.uses[proof.selectedIndex]]};
    }
    const declaration=proof?.bodyUri && sources.find(file=>vscode.Uri.parse(file.uri).toString()===vscode.Uri.parse(proof.bodyUri).toString());
    if (proof?.bodyUri && !declaration) throw Error('The attributed declaration is outside the reviewed Java sources.');
    const draft=construction ? buildConstructorInline(text,proof) : local ? buildVariableInline(text,proof) :
      buildInlineDraft(text,proof,declaration?.uri===current.uri ? text : declaration?.text);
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
      textDocument:{uri:current.uri,version},edits:[draft.edit]
    }]},{title:construction ? CONSTRUCTOR_TITLE+' · '+proof.method :
      local ? (VARIABLE_TITLES[proof.variant]||LOCAL_TITLE)+' · '+proof.name : TITLE+' · '+proof.method,
      kind:construction ? constructorKind.value : local ? localKind.value : kind.value,anchorDocument:document,cancellation,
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

  let disposed=false;
  const subscriptions=[vscode.commands.registerCommand(COMMAND,async anchor=>{
    try {
      const selected=await selectedExtraction(vscode,anchor);
      const {document,range}=selected;
      const word=range.isEmpty ? document.getWordRangeAtPosition(range.start,WORD) : range;
      const construction=constructorSelection(document,range,word);
      const local=!construction && word && IDENTIFIER.test(document.getText(word).trim()) &&
        !FOLLOWED_BY_CALL.test(document.getText().slice(document.offsetAt(word.end),document.offsetAt(word.end)+4096));
      const plan=await operation(construction ? 'Inspect Java Constructor' : local ? 'Inspect Java Variable' : 'Inspect Java Method Call',
        cancellation=>prepare({...selected,cancellation,chooseConstantUses:proof=>chooseConstantUses(proof,cancellation)},local,construction));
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
