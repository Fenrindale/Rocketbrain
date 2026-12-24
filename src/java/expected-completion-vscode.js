'use strict';

const path = require('node:path');
const { completionHole,substitute,readCompletion,verifyCompletion } = require('./expected-completion');
const { proposalHole,readProposalSite,jdtProposalCandidates,proposalExpression,verifyProposal,staticProposalCandidates,
  instanceProposalCandidates } = require('./expected-completion-proposals');
const { collectionProposalCandidates } = require('./expected-collection-completion');
const { lexJava } = require('../spring/java');
const { anonymousChoices,writeAnonymous } = require('./anonymous-class');
const { closeSuggestions } = require('../close-suggestions');
const { isRocketbrainDesktop } = require('../workspace-mode');

const COMMAND = 'rocketbrain.java.completeExpectedValue';
const REPEAT_COMMAND = 'rocketbrain.java.expandExpectedValue';
const PICKER_CONTEXT = 'rocketbrain.java.expectedCompletionPicker';
const GROWING_LIST = 'rocketbrain.desktop.growingList';
const TITLE = 'Complete Java Value by Expected Type';
const PROBES = ['null','0','false','(byte)0','(short)0',"'\\0'"];
const CALL_DIAGNOSTICS = new Set(['compiler.err.cant.apply.symbol','compiler.err.cant.apply.symbols']);
const OPERATOR_DIAGNOSTICS = new Set(['compiler.err.operator.cant.be.applied','compiler.err.operator.cant.be.applied.1']);

function diagnosticTargetsCall(source,diagnosticEnd,hole) {
  if (typeof source !== 'string' || diagnosticEnd < 0 || diagnosticEnd >= hole.start) return false;
  const {tokens,issues}=lexJava(source.slice(diagnosticEnd,hole.start));
  if (issues.length || tokens[0]?.text !== '(') return false;
  let depth=0;
  for (const token of tokens) {
    if (token.kind !== 'symbol') continue;
    if (token.text === '(') depth++;
    if (token.text === ')' && --depth === 0) return false;
  }
  return depth>0;
}

async function probeExpectedType(analyze,sourceUri,hole,checkAnchor,cancellation,source) {
  let firstFailure;
  for (const probe of PROBES) {
    checkAnchor(cancellation);
    try { return await analyze(probe,'plan',cancellation); }
    catch (error) {
      const diagnostics = error.javaDiagnostics;
      if (!diagnostics?.length || !diagnostics.every(item=>{
        const atHole = item.start<=hole.start+probe.length && item.end>=hole.start;
        return item.uri===sourceUri && (item.code==='compiler.err.prob.found.req' && atHole ||
          atHole && OPERATOR_DIAGNOSTICS.has(item.code) && /\boperator '(?:!|&&|\|\|)'/u.test(item.message) ||
          CALL_DIAGNOSTICS.has(item.code) && (atHole || diagnosticTargetsCall(source,item.end,hole)));
      })) throw error;
      firstFailure ??= error;
    }
  }
  throw firstFailure;
}

function createExpectedCompletion(vscode,{
  java,assertReady,projects,findProject,classSources,classpaths,compile,assertUnchangedSourceSnapshots,operation,repeatPicker=false
}) {
  const reports=new WeakMap();
  let openPicker, openList, lists=0;
  const canRepeat=repeatPicker&&typeof vscode.window.createQuickPick==='function';
  const valid=document=>document?.languageId==='java'&&!document.isClosed&&document.uri?.scheme==='file'&&
    !document.uri.authority&&!document.uri.query&&!document.uri.fragment&&vscode.workspace.getWorkspaceFolder(document.uri);

  async function checkedProposals(report,analyzed,checkAnchor,analyze,available,expression,cancellation) {
    const candidates=[];
    for (let index=0;index<available.length;index+=3) {
      const checked=await Promise.all(available.slice(index,index+3).map(async option=>{
        checkAnchor(cancellation);
        try {
          const candidate=await analyze(expression(option),option.conversion?'collection-verify':'derived',cancellation);
          if (candidate.classpathFingerprint!==analyzed.classpathFingerprint) throw Error('The Java classpath changed during completion.');
          const binding=verifyProposal(report,option,candidate.expectedCompletion);
          return binding&&Object.freeze({...option,type:binding.type,binding:Object.freeze(binding)});
        } catch (error) {
          checkAnchor(cancellation);
          if (!error.javaDiagnostics) throw error;
        }
      }));
      candidates.push(...checked.filter(Boolean));
    }
    return candidates;
  }

  async function inspect({document,position,cancellation}={}) {
    assertReady(cancellation);
    if (!valid(document)||!position) throw Error('Place the cursor inside a Java source file in this workspace.');
    const {version,uri}=document, text=document.getText();
    const point=document.validatePosition(position), cursor=document.offsetAt(point);
    const proposal=typeof java.completionProposals==='function'?proposalHole(text,cursor):undefined;
    const ordinary=proposal?undefined:completionHole(text,cursor);
    const state=await projects(cancellation),project=findProject(state.projects,uri);
    // The other files are read as their editors have them, and none of them stops the completion.
    const sources=await classSources(project,cancellation,uri,{unsaved:true});
    const anchor=sources.find(file=>!path.relative(vscode.Uri.parse(file.uri).fsPath,uri.fsPath));
    if (!anchor) throw Error('Choose a Java file in an imported production source root.');
    const originals=new Map(sources.map(file=>[file.uri,file.sha]));
    function checkAnchor(token) {
      assertReady(token);
      const active=java.getState();
      if (!valid(document)||document.version!==version||document.getText()!==text||
          active.state!=='running'||active.runtimeIdentity!==state.runtimeIdentity) {
        throw Error('The Java source or runtime changed. Request completion again.');
      }
    }
    let site;
    if (proposal) {
      const parsed=await compile(state,project,sources.map(file=>file===anchor?{...file,text:proposal.normalized}:file),
        {kind:'expectedSite',uri:anchor.uri,start:proposal.start,end:proposal.markerEnd},cancellation,{draftUri:uri,unsaved:true});
      site=readProposalSite(proposal,parsed.expectedSite);
      checkAnchor(cancellation);
    }
    const hole=site?{...site,prefix:''}:ordinary;
    const analyze=(name,stage,token)=>compile(state,project,sources.map(file=>file===anchor?{...file,text:substitute(text,hole,name)}:file),
      {kind:'expectedCompletion',uri:anchor.uri,start:hole.start,end:hole.start+name.length,stage},token,
      {draftUri:uri,unsaved:true,errorTitle:stage==='plan'?'Complete the surrounding Java syntax first. Javac: ':'The selected Java completion does not compile: '});
    let probe;
    const analyzed=await probeExpectedType(async (value,stage,token)=>{
      const result=await analyze(value,stage,token);
      probe=value;
      return result;
    },anchor.uri,hole,checkAnchor,cancellation,text);
    checkAnchor(cancellation);
    const data=readCompletion(analyzed.expectedCompletion,hole);
    if (proposal) {
      const params={textDocument:{uri:uri.toString()},position:{line:point.line,character:point.character}};
      const response=await java.completionProposals(params,cancellation);
      checkAnchor(cancellation);
      const offsetAt=value=>{
        if (!Number.isSafeInteger(value?.line)||!Number.isSafeInteger(value?.character)||value.line<0||value.character<0) return NaN;
        const requested=new vscode.Position(value.line,value.character), actual=document.validatePosition(requested);
        return actual.line===requested.line&&actual.character===requested.character?document.offsetAt(actual):NaN;
      };
      const available=jdtProposalCandidates(response,proposal,site,offsetAt,cursor);
      data.candidates=await checkedProposals(data,analyzed,checkAnchor,analyze,available,
        option=>proposalExpression(text,site,proposal,option),cancellation);
      data.completionKind=proposal.kind;
    } else {
      const available=instanceProposalCandidates(analyzed.expectedCompletion.instanceCandidates,hole.prefix);
      data.candidates.push(...await checkedProposals(data,analyzed,checkAnchor,analyze,available,option=>option.insert,cancellation));
    }
    checkAnchor(cancellation);
    const report=Object.freeze({...data,candidates:Object.freeze(data.candidates.map(candidate=>Object.freeze({...candidate})))});
    reports.set(report,{document,uri,text,hole,proposal,site,project,sources,originals,checkAnchor,analyze,analyzed,probe});
    return report;
  }

  async function expand(report,{cancellation}={}) {
    const record=reports.get(report);
    if (!record||record.proposal) return [];
    if (record.expanded) return record.expanded;
    const {hole,checkAnchor,analyze,analyzed,probe}=record;
    checkAnchor(cancellation);
    const plan=await analyze(probe,'static-plan',cancellation);
    const data=plan.expectedCompletion;
    if (data?.error || !['expectedType','context','call'].every(key=>data?.[key]===report[key]) ||
        plan.classpathFingerprint!==analyzed.classpathFingerprint) throw Error('The Java expected type changed during completion.');
    const available=[...staticProposalCandidates(data.staticCandidates,hole.prefix),
      ...collectionProposalCandidates(data.collectionCandidates,hole)];
    const candidates=await checkedProposals(report,analyzed,checkAnchor,analyze,available,option=>option.insert,cancellation);
    checkAnchor(cancellation);
    return record.expanded=Object.freeze(candidates);
  }

  async function apply(report,name,{cancellation}={}) {
    assertReady(cancellation);
    const record=reports.get(report), matching=record&&[...report.candidates,...(record.expanded||[])]
      .filter(item=>item.id?item.id===name:item.name===name);
    const choice=matching?.length===1?matching[0]:undefined;
    if (!choice) throw Error('Choose a type-compatible value from the current Java completion list.');
    const {document,uri,text,hole,proposal,site,project,sources,originals,checkAnchor,analyze,analyzed}=record;
    checkAnchor(cancellation);
    const value=proposal?proposalExpression(text,site,proposal,choice):choice.insert??choice.name;
    const proposed=await analyze(value,choice.conversion?'collection-verify':choice.binding?'derived':'verify',cancellation);
    if (proposed.classpathFingerprint!==analyzed.classpathFingerprint) throw Error('The Java classpath changed during completion. Request it again.');
    if (choice.binding) {
      const binding=verifyProposal(report,choice,proposed.expectedCompletion);
      if (!binding || JSON.stringify(binding)!==JSON.stringify(choice.binding)) {
        throw Error('The Java completion changed its selected member or constructor.');
      }
    } else verifyCompletion(report,choice,proposed.expectedCompletion);
    const editor=await vscode.window.showTextDocument(document,{preview:false});
    const live=await classSources(project,cancellation,uri,{unsaved:true}),entries=await classpaths(project,cancellation);
    if (live.length!==originals.size||live.some(item=>item.sha!==originals.get(item.uri))||
        entries.length!==proposed.classpathEntries.length||entries.some((item,index)=>item!==proposed.classpathEntries[index])) {
      throw Error('The Java project changed during completion. Request it again.');
    }
    checkAnchor(cancellation);
    assertUnchangedSourceSnapshots(sources,uri);
    proposed.validateClasspath();
    const editHole=proposal||hole, insert=choice.insert??choice.name;
    const desired=substitute(text,editHole,insert);
    reports.delete(report);
    if (desired===text) return {state:'already-complete',choice,expectedType:report.expectedType};
    const range=new vscode.Range(document.positionAt(editHole.start),document.positionAt(editHole.end));
    if (!await editor.edit(edit=>edit.replace(range,insert),{undoStopBefore:true,undoStopAfter:true})) {
      throw Error('The Java buffer changed while inserting the completed value.');
    }
    if (document.getText()===desired) {
      const end=document.positionAt(editHole.start+insert.length);
      editor.selection=new vscode.Selection(end,end);
    }
    return {state:'applied',choice,expectedType:report.expectedType};
  }

  const pickerItems=items=>items.map(item=>({id:item.id||item.name,label:item.label||item.name,
    description:item.type,detail:item.detail||item.fqn}));

  async function pickOrdinary(report,current) {
    const picker=vscode.window.createQuickPick();
    const session={picker,report,current,checking:false};
    openPicker=session;
    picker.title='Complete '+report.expectedType;
    picker.placeholder='Press Ctrl+Shift+Space again for static values and collection conversions';
    picker.items=pickerItems(report.candidates);
    let chosen;
    try {
      await vscode.commands.executeCommand('setContext',PICKER_CONTEXT,true);
      if (!current()) return;
      return await new Promise(resolve=>{
        picker.onDidHide(()=>resolve(chosen));
        picker.onDidAccept(()=>{
          if (session.checking||!picker.selectedItems[0]) return;
          chosen=picker.selectedItems[0];
          picker.hide();
        });
        picker.show();
      });
    } finally {
      picker.dispose();
      if (openPicker===session) {
        openPicker=undefined;
        await vscode.commands.executeCommand('setContext',PICKER_CONTEXT,false);
      }
    }
  }

  async function repeat() {
    const session=openPicker;
    if (!session||session.checking||!session.current()) return;
    session.checking=true;
    session.picker.busy=true;
    try {
      const choices=await operation('Find Type-Compatible Java Values and Collection Conversions',cancellation=>expand(session.report,{cancellation}));
      if (openPicker!==session||!session.current()) return;
      const conversions=choices.some(choice=>choice.conversion);
      const staticMembers=choices.some(choice=>!choice.conversion);
      const category=conversions ? staticMembers?'Static members and collection conversions':'Collection conversions' : 'Static members';
      session.picker.title='Complete '+session.report.expectedType+' · '+category;
      session.picker.items=pickerItems(choices);
      session.picker.placeholder=choices.length?'Choose a type-compatible Java value':
        'No type-compatible static values or collection conversions match this prefix';
    } finally {
      session.checking=false;
      if (openPicker===session) session.picker.busy=false;
    }
  }

  /**
   * The classes stand in the list at once, and the constructors come in below them when javac has tried them: that takes many seconds, and
   * writing a class needs nothing of it. What is chosen, or closing the list, ends the search.
   */
  async function pickEarly(classes,editor,position) {
    const id='expected'+ ++lists, items=classes.map(({id,label,description})=>({id,label,description})), search=new vscode.CancellationTokenSource();
    const rowsOf=list=>list.map(({label,description,detail})=>({label,...description&&{description},...detail&&{detail}}));
    const answer=vscode.commands.executeCommand(GROWING_LIST,{id,title:'Complete '+classes[0].head,hint:'Choose a type-compatible Java value',rows:rowsOf(items)});
    let report;
    openList=id;
    void Promise.resolve(operation('Find Type-Compatible Java Values',async token=>{
      const stop=token?.onCancellationRequested?.(()=>search.cancel());
      try { return await inspect({document:editor.document,position,cancellation:search.token}); } finally { stop?.dispose(); }
    })).then(found=>{
      const more=pickerItems(found.candidates);
      if (openList!==id||!more.length) return;
      report=found;
      items.push(...more);
      return vscode.commands.executeCommand(GROWING_LIST+'.add',id,rowsOf(more));
    }).catch(()=>{ /* Where javac can't read the statement the classes are what there is. */ });
    try {
      const at=(await answer)?.[0];
      return {report,choice:items[at]};
    } finally {
      if (openList===id) openList=undefined;
      search.cancel();
      search.dispose();
    }
  }

  async function run() {
    const editor=vscode.window.activeTextEditor;
    const position=editor?.selection.active;
    await closeSuggestions(vscode);
    // An interface or an abstract class that is expected behind `new` is listed first, as an anonymous class with its methods
    // (anonymous-class.js). The engine names it also where javac can't read the statement yet, as before its semicolon.
    const classes=await anonymousChoices(java,editor).catch(()=>[]);
    const current=()=>vscode.window.activeTextEditor===editor&&editor.selection.active.line===position.line&&
      editor.selection.active.character===position.character;
    const take=(report,choice)=>{
      const anonymous=choice&&classes.find(item=>item.id===choice.id);
      if (anonymous) return current()&&writeAnonymous(vscode,java,editor,anonymous);
      return choice&&current()&&operation('Verify Java Value Completion',cancellation=>apply(report,choice.id,{cancellation}));
    };
    if (classes.length && isRocketbrainDesktop(vscode)) {
      if (!current()) return;
      const {report,choice}=await pickEarly(classes,editor,position);
      return take(report,choice);
    }
    const report=await Promise.resolve(operation('Find Type-Compatible Java Values',cancellation=>inspect({
      document:editor?.document,position,cancellation
    }))).catch(error=>{
      if (!classes.length) throw error;
      return {candidates:[],completionKind:'new',expectedType:classes[0].head};
    });
    if (!classes.length && !report.candidates.length && (report.completionKind || !canRepeat)) {
      const category=report.completionKind==='new'?'constructors':'members';
      void vscode.window.showInformationMessage(report.completionKind?'No compatible Java '+category+' match '+report.expectedType+'.':
        'No visible values match '+report.expectedType+'.');
      return null;
    }
    if (!current()) return;
    const choice=!classes.length&&!report.completionKind&&canRepeat
      ? await pickOrdinary(report,current)
      : await vscode.window.showQuickPick([...classes.map(({id,label,description})=>({id,label,description})),...pickerItems(report.candidates)],
        {title:'Complete '+report.expectedType,placeHolder:'Choose a type-compatible Java value'});
    return take(report,choice);
  }

  const dispose=()=>{
    openPicker?.picker.hide();
    if (openList) void vscode.commands.executeCommand(GROWING_LIST+'.close',openList);
  };
  return {inspect,apply,run,expand,repeat,dispose};
}

module.exports={createExpectedCompletion,probeExpectedType,COMMAND,REPEAT_COMMAND,PICKER_CONTEXT,TITLE};
