'use strict';
const crypto=require('node:crypto');
const { createParameterPresets, presetSignature } = require('./parameter-presets');
const { clientStatementAt, selectedClientStatement } = require('./sql-format-script');
const { LIMITS } = require('./sql-script');
const { sqlEditorForAction } = require('./sql-editor-target');
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');

function registerSqlScripts(context,vscode,{database,analysisOnly=()=>false}={}) {
  const descriptions=new Map(),reviews=new Map(),runs=new Map(),priorValues=new Map(),operations=new Set(),controllers=new Set(),subscriptions=[];let closed=false;
  const presets = createParameterPresets({ state: context.workspaceState, secrets: context.secrets });
  const trusted=()=>{if(closed)throw new Error('SQL scripts are closed.');if(!vscode.workspace.isTrusted)throw new Error('Trust the workspace before preparing or running SQL.');};
  function bounded(map,limit=16){while(map.size>=limit)map.delete(map.keys().next().value);}
  function retainRun(id, capture) {
    if (runs.size >= 8) {
      const expired = [...runs.keys()].find(previous => !database.scriptResultRetained?.(previous));
      runs.delete(expired ?? runs.keys().next().value);
    }
    runs.set(id, capture);
  }
  function frame(document,range){
    trusted();if(!document||document.isClosed||document.languageId!=='sql')throw new Error('Open a SQL document first.');
    if(analysisOnly(document))throw Error('Exit the saved virtual schema preview before reviewing or running this SQL.');
    const text=document.getText(),start=range?document.offsetAt(range.start):0,end=range?document.offsetAt(range.end):text.length,sql=text.slice(start,end);
    if(Buffer.byteLength(sql)>128*1024||Buffer.byteLength(text)>8*1024*1024)throw new Error('Choose a script or selection no larger than 128 KiB.');
    return {document,uri:document.uri.toString(),version:document.version,hash:digest(text),sql,start,end};
  }
  function assertFrame(saved){trusted();if(analysisOnly(saved.document))throw Error('Exit the saved virtual schema preview before reviewing or running this SQL.');if(saved.document.isClosed||saved.document.version!==saved.version||digest(saved.document.getText())!==saved.hash)throw new Error('The SQL source changed after preparation. Prepare it again.');}
  async function describeFrame(saved, previous) {
    const value=await database.describeSqlScript(saved.sql,{document:saved.document,inspectParameters:Boolean(presets)});
    assertFrame(saved);
    if (previous && (value.connectionId !== previous.connectionId || value.connectionEpoch !== previous.connectionEpoch ||
        value.serverConnectionId !== previous.serverConnectionId || value.sessionId !== previous.sessionId ||
        JSON.stringify(value.sqlMode) !== JSON.stringify(previous.sqlMode))) {
      throw Error('The console connection or SQL mode changed. Select the statement again.');
    }
    const id=crypto.randomUUID();bounded(descriptions);descriptions.set(id,{...saved,description:structuredClone(value),expiresAt:Date.now()+120000});
    return {id,...structuredClone(value),sourceVersion:saved.version,sourceSqlHash:digest(saved.sql)};
  }
  async function describe(document,{range}={}) {
    return describeFrame(frame(document,range));
  }

  async function describeCurrent(document, offset, range) {
    if (range && document?.languageId === 'sql' && Buffer.byteLength(document.getText()) > LIMITS.sqlBytes) return;
    const saved = frame(document);
    const observed = await database.describeSqlScript('SELECT 1', { document });
    assertFrame(saved);
    const options = {sqlMode:observed.sqlMode,dialect:observed.dialect};
    let selected;
    if (range) {
      try { selected = selectedClientStatement(saved.sql,range,options); }
      catch { return; }
      if (!selected) return;
    } else {
      selected = clientStatementAt(saved.sql,offset,options);
    }
    const result = await describeFrame({ ...saved, ...selected },observed);
    return { ...result, editorRange:{start:selected.start,end:selected.end}, compound:selected.compound };
  }
  function currentDescription(id) {
    const saved = descriptions.get(id);
    if (!saved || saved.expiresAt < Date.now()) throw Error('The script preparation expired. Prepare it again.');
    assertFrame(saved);
    return saved;
  }
  function presetDescription(saved) {
    return { ...saved.description, sourceSqlHash: digest(saved.sql) };
  }
  function assertPresetSource(saved) {
    assertFrame(saved);
    if (saved.expiresAt < Date.now() || database.savedQueryTarget?.()?.connectionEpoch !== saved.description.connectionEpoch) {
      throw Error('The SQL source or connection changed. Prepare it again.');
    }
  }
  function matchingPresets(descriptionId) {
    const saved = currentDescription(descriptionId), signature = presetSignature(presetDescription(saved));
    return signature && presets ? presets.list(signature) : [];
  }
  async function refreshPresetDescription(saved) {
    assertPresetSource(saved);
    const live = await database.describeSqlScript(saved.sql, { document: saved.document, inspectParameters: true });
    assertPresetSource(saved);
    const fresh = { ...live, sourceSqlHash: digest(saved.sql) };
    if (live.connectionId !== saved.description.connectionId ||
      presetSignature(fresh) !== presetSignature(presetDescription(saved))) {
      throw Error('The account or parameter metadata changed. Prepare the preset again.');
    }
    return fresh;
  }
  async function savePreset(descriptionId, name, parameters) {
    const saved = currentDescription(descriptionId);
    if (!presets) throw Error('SQL parameter preset storage is unavailable.');
    const fresh = await refreshPresetDescription(saved);
    return presets.save(fresh, name, parameters, () => assertPresetSource(saved));
  }
  async function previewPreset(descriptionId, presetId) {
    const saved = currentDescription(descriptionId);
    if (!presets) throw Error('SQL parameter preset storage is unavailable.');
    const entry = matchingPresets(descriptionId).find(record => record.id === presetId);
    if (!entry) throw Error('This preset does not match the SQL source, parameters or current connection account.');
    const fresh = await refreshPresetDescription(saved);
    const parameters = await presets.load(fresh, presetId, () => assertPresetSource(saved));
    return preview(descriptionId, parameters, {}, entry);
  }
  async function preview(descriptionId,parameters,options={},savedPreset){
    const saved=currentDescription(descriptionId);
    const presetContext = savedPreset ? {
      accountScope: saved.description.parameterAccountScope, evidence: saved.description.parameterEvidence
    } : undefined;
    const value=await database.previewSqlScript(saved.sql,{document:saved.document,parameters,connectionEpoch:saved.description.connectionEpoch,maxRows:options.maxRows,timeoutMs:options.timeoutMs,totalTimeoutMs:options.totalTimeoutMs,presetContext});assertFrame(saved);
    if(value.connectionId!==saved.description.connectionId||JSON.stringify(value.sqlMode)!==JSON.stringify(saved.description.sqlMode))throw new Error('The SQL console or SQL mode changed while entering parameters. Prepare again.');
    const id=crypto.randomUUID(),review={id,...saved,backend:structuredClone(value),preset:savedPreset,expiresAt:value.expiresAt||Date.now()+120000};bounded(reviews);reviews.set(id,review);descriptions.delete(descriptionId);
    return {id,...structuredClone(value),sourceVersion:saved.version,parameterValuesIncluded:false,
      ...(review.preset && { savedPreset: review.preset.name })};
  }
  async function run(id,{allowImplicitCommit=false,allowUnboundedDml=false,allowTransactionCommit=false,approvePreset=false,cancellation}={}){
    trusted();const review=reviews.get(id);if(!review||review.expiresAt<Date.now())throw new Error('The script review expired or was already consumed. Preview again.');assertFrame(review);
    if (review.preset && approvePreset !== true) throw Error('Approve the reviewed script before running saved parameter values.');
    if (review.preset && !presets.list().some(record => record.id === review.preset.id)) {
      throw Error('The saved parameter preset was removed. Prepare the script again.');
    }
    if(review.backend.requiresImplicitCommitApproval&&!allowImplicitCommit)throw new Error('Review and explicitly acknowledge schema changes that can commit on the server.');
    if (review.backend.unboundedDml?.length && !allowUnboundedDml) {
      throw Error('Review and explicitly acknowledge the statements without an outer WHERE clause.');
    }
    if (review.backend.transactionBlock?.requiresCommitApproval && allowTransactionCommit!==true) {
      throw Error('Explicitly approve committing the reviewed transaction writes.');
    }
    const b=review.backend,source=database.source(),summaryId=database.scriptResultBegin(review.sql,source+' · script',{readOnly:b.readOnly,sessionId:b.sessionId});
    // Reserve a result tab before execution: a full set of protected tabs must not
    // cause an executed batch to lose its visible outcome.
    reviews.delete(id);const abort=new AbortController();controllers.add(abort);let external;
    if(cancellation?.isCancellationRequested||cancellation?.aborted)abort.abort();
    if(cancellation?.onCancellationRequested)external=cancellation.onCancellationRequested(()=>abort.abort());
    else if(cancellation?.addEventListener){const stop=()=>abort.abort();cancellation.addEventListener('abort',stop,{once:true});external={dispose:()=>cancellation.removeEventListener('abort',stop)};}
    try{
      assertFrame(review);
      const report=await database.runSqlScript({reviewId:b.reviewId,sessionId:b.sessionId,connectionEpoch:b.connectionEpoch,
        documentUri:b.documentUri,allowImplicitCommit,allowUnboundedDml,allowTransactionCommit,cancellation:abort.signal});
      retainRun(summaryId,{source,report});
      const rows=report.statements.map(statement=>[statement.index+1,statement.status,statement.result?.rowCount??0,statement.result?.affectedRows??0,statement.durationMs??0,statement.error?.message||(statement.result?.resultOmitted?'Result omitted: script result limit reached.':'')]);
      if (report.transactionOutcome) rows.push(['Transaction',report.transactionOutcome,0,0,0,'']);
      const scriptStatements = report.statements.flatMap(capturedStatements);
      const summary={columns:['Statement','Status','Rows','Affected','Milliseconds','Error'],rows,rowCount:rows.length,affectedRows:report.statements.reduce((sum,s)=>sum+(s.result?.affectedRows||0),0),durationMs:report.durationMs,truncated:false,state:report.stateAfter,scriptStatements};
      database.scriptResultFinish(summaryId,summary,undefined,report.stateAfter);
      return {resultId:summaryId,...structuredClone(report)};
    }catch(error){database.scriptResultFinish(summaryId,undefined,error.message,error.state);throw error;}
    finally{external?.dispose();controllers.delete(abort);}
  }
  function capturedStatements(statement) {
    if(!statement.result||statement.result.resultOmitted)return [];
    const label='Statement '+(statement.index+1)+' · ';
    if(Array.isArray(statement.result.resultSets))return statement.result.resultSets.map((set,resultSet)=>({
      index:statement.index,resultSet,label:label+(set.procedureOutput?'CALL output parameters':'CALL result '+(resultSet+1))
    }));
    return [{index:statement.index,label:label+statement.sql.replace(/\s+/g,' ').slice(0,88)}];
  }
  async function openStatement(resultId,index,resultSet){
    if (closed) throw new Error('SQL scripts are closed.');
    if (!Number.isInteger(resultId) || !Number.isInteger(index) || index < 0 ||
        resultSet!==undefined&&(!Number.isInteger(resultSet)||resultSet<0||resultSet>=8)) throw Error('Choose a retained statement result.');
    let existing=database.scriptStatementResult?.(resultId,index,resultSet);
    if(!existing&&resultSet===undefined) {
      const firstSet=database.scriptStatementResult?.(resultId,index,0);
      if(firstSet){existing=firstSet;resultSet=0;}
    }
    if (existing) {
      await database.showResults();
      await database.activateResult?.(existing);
      return { resultId:existing,executedSql:false,index,...(resultSet!==undefined&&{resultSet}) };
    }
    const cached = runs.get(resultId), statement = cached?.report.statements[index];
    if (!statement?.result || statement.result.resultOmitted) throw Error('This statement has no retained result to display.');
    const multiple=Array.isArray(statement.result.resultSets), retained=multiple?statement.result.resultSets[resultSet??0]:statement.result;
    if(!retained||!multiple&&resultSet!==undefined)throw Error('Choose a retained result set from this statement.');
    const capture={resultId,index,...(multiple&&{resultSet:resultSet??0})};
    const label=multiple?' · result '+(capture.resultSet+1):'';
    const id = database.scriptResultBegin(statement.sql, cached.source + ' · cached statement ' + (index + 1) + label, {
      readOnly: true, sessionId: cached.report.sessionId, scriptCapture:capture
    });
    database.scriptResultFinish(id,structuredClone(retained),undefined,statement.stateAfter);
    await database.showResults();
    await database.activateResult?.(id);
    return {resultId:id,executedSql:false,index,...(multiple&&{resultSet:capture.resultSet})};
  }
  function reviewText(review){
    const b=review.backend;
    return ['-- Rocketbrain SQL script review','-- '+b.statementCount+' statement(s) · '+b.parameterDefinitions.length+' parameter(s)',
      '-- Console: '+b.sessionId+' · '+(b.readOnly?'read only':'writes enabled')+' · '+(b.autocommit?'auto commit':'manual commit'),
      '-- Statements run in order. A failure stops later statements; completed work is not retried.',
      ...(b.transactionBlock
        ? ['-- Explicit '+b.transactionBlock.mode+' transaction ending in '+b.transactionBlock.finish.toUpperCase()+'.',
          '-- An interruption before the final control attempts to roll back the owned transaction.']
        : ['-- Earlier successful changes can remain applied.']),
      '-- Boundaries, mode, policy and bindings are checked; the server can still reject syntax, permissions or data.',
      ...(review.preset ? ['-- Saved parameter preset ' + review.preset.name] : []),
      ...(b.requiresImplicitCommitApproval?['-- Schema changes can implicitly commit earlier work and cannot be rolled back as a group.']:[]),
      ...b.statements.filter(statement=>statement.program).map(statement=>'-- Statement '+(statement.index+1)+' creates a '+statement.program.toLowerCase()+'.'),
      ...b.statements.filter(statement=>statement.call).map(statement=>'-- Statement '+(statement.index+1)+' calls the reviewed read-only '+statement.call.procedure+' procedure.'),
      ...b.statements.flatMap(statement=>(statement.call?.outputParameters||[]).map(parameter=>
        '-- Captured output '+(parameter.label||parameter.name)+' · '+parameter.mode+' · '+parameter.type)),
      ...(b.unboundedDml || []).map(({ index, command, hasLimit }) => '-- Statement ' + (index + 1) + ' uses ' +
        command + ' without an outer WHERE clause.' + (hasLimit ? ' A LIMIT is present.' : ' It can affect every target row.')),
      ...b.parameterDefinitions.map(p=>'-- Parameter '+(p.name||p.key)+': '+p.valueKind+' (value kept private)'),'',review.sql].join('\n');
  }
  subscriptions.push(vscode.workspace.registerTextDocumentContentProvider('rocketbrain-script-review',{provideTextDocumentContent(uri){const review=reviews.get(uri.path.split('/').filter(Boolean)[0]);return review?reviewText(review):'-- This script review expired.';}}));
  const valueSignature=(description,document)=>JSON.stringify([description.connectionEpoch,description.connectionId,description.sqlMode,description.parameterStyle,description.parameterDefinitions.map(p=>p.key),description.parameterScope,description.parameterEvidence,description.sourceSqlHash,digest(document.getText())]);
  async function values(description,document){
    const definitions=description.parameterDefinitions;if(!definitions.length)return description.parameterStyle==='named'?{}:[];
    const signature=valueSignature(description,document),previous=priorValues.get(document.uri.toString());
    if(previous?.signature===signature){const choice=await vscode.window.showQuickPick(['Enter values','Reuse previous values'],{title:'SQL parameters'});if(!choice)return null;if(choice==='Reuse previous values')return structuredClone(previous.values);}
    const result=description.parameterStyle==='named'?Object.create(null):[],types=[['Text','text'],['Integer (exact)','integer'],['Decimal (exact)','decimal'],['Number','number'],['Boolean','boolean'],['SQL NULL','null'],['Date / timestamp','date'],['JSON text','json'],['Binary (hex)','binary']];
    for(const parameter of definitions){
      const hint = description.parameterHints?.find(item => item.key === parameter.key);
      const choices = types.map(([label, kind]) => ({ label, kind }));
      if (hint) {
        const index = choices.findIndex(item => item.kind === hint.kind);
        if (index >= 0) {
          const [suggested] = choices.splice(index, 1);
          choices.unshift({ ...suggested, description: hint.columnType + ' · ' + hint.schema + '.' + hint.table + '.' + hint.column });
        }
      }
      const type=await vscode.window.showQuickPick(choices,{title:'Parameter '+(parameter.name||parameter.key)});if(!type)return null;
      let value;if(type.kind==='boolean'){const selected=await vscode.window.showQuickPick(['true','false'],{title:'Boolean value'});if(selected===undefined)return null;value=selected==='true';}
      else if(type.kind!=='null'){value=await vscode.window.showInputBox({title:'Value for '+(parameter.name||parameter.key),prompt:type.label,placeHolder:type.kind==='binary'?'0x0123ABCD':type.kind==='date'?'YYYY-MM-DD or YYYY-MM-DD HH:mm:ss':undefined,ignoreFocusOut:true,password:/password|secret|token/i.test(parameter.name||'')});if(value===undefined)return null;}
      if(type.kind==='number'){if(!value.trim()||!Number.isFinite(Number(value)))throw new Error('Enter a finite number. Use exact Integer or Decimal for values that must retain precision.');value=Number(value);}
      const descriptor={kind:type.kind,...(type.kind==='null'?{}:{value})};if(Array.isArray(result))result[parameter.index]=descriptor;else result[parameter.name]=descriptor;
    }
    return result;
  }
  async function prepareActive(current, wholeDocument) {
    if (wholeDocument) return { editor: { document: wholeDocument }, description: await api.describe(wholeDocument) };
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.languageId !== 'sql') throw Error('Open SQL to prepare a script or selection.');
    if (current && (editor.document.uri.toString() !== current.uri || editor.document.version !== current.version)) {
      throw Error('The selected SQL editor changed. Select the statement again.');
    }
    const description = current ? await api.describeCurrent(editor.document,current.offset,current.selection) :
      await api.describe(editor.document, { range: editor.selection.isEmpty ? undefined : editor.selection });
    return { editor, description };
  }
  async function savePresetCommand(resource) {
    sqlEditorForAction(vscode, resource);
    const { editor, description } = await prepareActive();
    if (!presetSignature(description)) throw Error('Select SQL with parameters on an observed MySQL or MariaDB connection.');
    const parameters = await values(description, editor.document);
    if (parameters === null) return;
    const name = await vscode.window.showInputBox({
      title: 'Save SQL Parameter Preset', prompt: 'Typed values will be kept in VS Code Secret Storage.', ignoreFocusOut: true
    });
    if (name === undefined) return;
    const saved = await api.savePreset(description.id, name, parameters);
    void vscode.window.showInformationMessage('Saved SQL parameter preset ' + saved.name + '.');
  }
  async function removePresetCommand() {
    trusted();
    const chosen = await vscode.window.showQuickPick((presets?.list() || []).map(item => ({ ...item, label: item.name })),
      { title: 'Remove SQL Parameter Preset' });
    if (chosen) await api.removePreset(chosen.id);
  }
  function discardPresetReview(id) {
    const review = reviews.get(id);
    if (!review?.preset) return;
    reviews.delete(id);
    database.discardSqlScript?.(review.backend.reviewId, review.backend.connectionEpoch);
  }
  async function removePreset(id) {
    trusted();
    const removed = await presets?.remove(id, trusted);
    if (removed) for (const [reviewId, review] of reviews) if (review.preset?.id === id) discardPresetReview(reviewId);
    return removed;
  }
  async function command(reviewOnly=false,current,resource,execution){
    try{
      if (execution) execution.assertCurrent();
      else sqlEditorForAction(vscode, resource);
      const { editor, description } = await prepareActive(current, execution?.document);
      if (!description && current?.selection) return {useDirectSelection:true};
      const matches = api.matchingPresets(description.id);
      let selected;
      if (matches.length) {
        selected = await vscode.window.showQuickPick([{ label: 'Enter or reuse console values' },
          ...matches.map(item => ({ ...item, label: item.name, description: 'Saved parameter preset' }))],
        { title: 'Choose SQL parameter values' });
        if (!selected) return;
      }
      let plan;
      if (selected?.id) plan = await api.previewPreset(description.id, selected.id);
      else {
        const parameters = await values(description, editor.document);
        if (parameters === null) return;
        plan = await api.preview(description.id, parameters);
        if (!editor.document.isClosed && description.parameterDefinitions.length) {
          bounded(priorValues, 20);
          priorValues.set(editor.document.uri.toString(), { signature: valueSignature(description, editor.document), values: structuredClone(parameters) });
        }
      }
      const allowUnboundedDml = Boolean(plan.unboundedDml?.length);
      const block=plan.transactionBlock;
      if(reviewOnly||plan.savedPreset||plan.requiresImplicitCommitApproval||allowUnboundedDml||block){const doc=await vscode.workspace.openTextDocument(vscode.Uri.parse('rocketbrain-script-review:/'+plan.id+'/script.sql'));await vscode.window.showTextDocument(doc,{preview:false});
        const details = [block
          ? 'This script opens an owned '+block.mode+' transaction and ends with '+block.finish.toUpperCase()+'.'
          : 'Earlier completed statements can remain applied if a later one fails.'];
        if (plan.savedPreset) details.push('The script will use saved typed values from ' + plan.savedPreset + '.');
        if (plan.requiresImplicitCommitApproval) details.push('Schema statements can commit earlier changes on the server.');
        if (allowUnboundedDml) details.push('The review contains UPDATE or DELETE statements without an outer WHERE clause.');
        const runLabel=block?.requiresCommitApproval?'Run and Commit':'Run Script';
        const accepted=await vscode.window.showWarningMessage('Run the reviewed script in its console?',{modal:true,detail:details.join('\n')},runLabel);
        if(accepted!==runLabel) {
          discardPresetReview(plan.id);
          return;
        }
      }
      try { execution?.assertCurrent(); }
      catch (error) { discardPresetReview(plan.id); throw error; }
      const report=await api.run(plan.id,{allowImplicitCommit:plan.requiresImplicitCommitApproval===true,allowUnboundedDml,
        allowTransactionCommit:block?.requiresCommitApproval===true,
        approvePreset:Boolean(plan.savedPreset),cancellation:execution?.signal});
      // A run configuration tells the statements in its own console.
      if(execution?.quiet)return {resultId:report.resultId,state:report.state,completed:report.completed,failed:report.failed,notRun:report.notRun,durationMs:report.durationMs,
        statements:report.statements.map(s=>({index:s.index,sql:s.sql,status:s.status,durationMs:s.durationMs??0,rowCount:s.result?.rowCount??0,affectedRows:s.result?.affectedRows??0,error:s.error?.message??''}))};
      await database.showResults();
      if(report.state!=='completed')await vscode.window.showWarningMessage('Script '+report.state+': '+report.completed+' completed, '+report.failed+' failed, '+report.notRun+' not run. Inspect the summary before retrying.');
      return {resultId:report.resultId,state:report.state,completed:report.completed,failed:report.failed,notRun:report.notRun};
    }catch(error){if(execution)throw error;if(!closed)await vscode.window.showErrorMessage('Rocketbrain SQL: '+error.message);}
  }
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.sql.runScript',resource=>command(false,undefined,resource)),vscode.commands.registerCommand('rocketbrain.sql.reviewScript',resource=>command(true,undefined,resource)),vscode.commands.registerCommand('rocketbrain.sql.runWithParameters',resource=>command(false,undefined,resource)),vscode.commands.registerCommand('rocketbrain.sql.openScriptResult',async selection=>{
    if (selection !== undefined) return api.openStatement(selection?.resultId,selection?.index,selection?.resultSet);
    const choices=[];for(const [id,cached]of runs)for(const statement of cached.report.statements)for(const result of capturedStatements(statement))choices.push({...result,label:'Run '+id+' · '+result.label,id});
    const selected=await vscode.window.showQuickPick(choices,{title:'Open retained statement result · no SQL rerun'});if(selected)return api.openStatement(selected.id,selected.index,selected.resultSet);
  }));
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.sql.runClientStatement', current=>command(false,current ?? {})));
  const tracked=fn=>(...args)=>{const work=fn(...args);operations.add(work);void work.finally(()=>operations.delete(work)).catch(()=>{});return work;};
  for (const [id, action] of [['rocketbrain.sql.saveParameterPreset', savePresetCommand], ['rocketbrain.sql.removeParameterPreset', removePresetCommand]]) {
    subscriptions.push(vscode.commands.registerCommand(id, resource => action(resource).catch(error => vscode.window.showErrorMessage(error.message))));
  }
  subscriptions.push(vscode.workspace.onDidCloseTextDocument(document=>{
    const uri=document.uri.toString();
    priorValues.delete(uri);
    for(const [id,value]of descriptions)if(value.uri===uri)descriptions.delete(id);
    for(const [id,value]of reviews)if(value.uri===uri) {
      if (value.preset) discardPresetReview(id);
      else reviews.delete(id);
    }
  }));
  const api={describe:tracked(describe),describeCurrent:tracked(describeCurrent),
    preview:tracked((id,parameters,options)=>preview(id,parameters,options)),run:tracked(run),openStatement:tracked(openStatement),
    runDocument: (document, assertCurrent, signal, { quiet = false } = {}) => command(false, undefined, undefined, { document, assertCurrent, signal, quiet }),
    matchingPresets,savePreset:tracked(savePreset),previewPreset:tracked(previewPreset),
    removePreset:tracked(removePreset),
    async dispose(){closed=true;for(const controller of controllers)controller.abort();await Promise.allSettled([...operations]);descriptions.clear();reviews.clear();runs.clear();priorValues.clear();for(const item of subscriptions)item.dispose();}};return api;
}
module.exports={registerSqlScripts};
