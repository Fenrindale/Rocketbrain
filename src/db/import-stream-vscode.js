'use strict';
const path=require('node:path');
const {withBackgroundProgress}=require('../desktop-background-tasks');
function registerStreamImports(context,vscode,{inspect:inspectSource,prepare:prepareSource,run:runPrepared,commit:commitPending,rollback:rollbackPending,discard:discardPrepared,pending:readPending=()=>[],tables:readTables,dispose:disposeBackend,backgroundTasks}={}){
 const plans=new Map(),reports=new Map(),operations=new Set(),controllers=new Set(),subscriptions=[];let closed=false;
 const trusted=()=>{if(closed)throw Error('Streaming import is closed.');if(!vscode.workspace.isTrusted)throw Error('Trust the workspace before importing database rows.');};
 const progress=(label,execute)=>withBackgroundProgress(vscode,backgroundTasks,'database',{label},execute);
 const bounded=map=>{while(map.size>=10)map.delete(map.keys().next().value);};
 const duplicateLabel=policy=>policy==='skip'?'Skip duplicate rows':'Abort on duplicate key';
 const encodingLabel=value=>value.textEncoding.toUpperCase()+(value.byteOrderMark?' (BOM)':'');
 function reviewText(reviewId){const plan=plans.get(reviewId);if(!plan)return'-- This import review expired.';return ['-- Streaming import review',`-- File: ${plan.fileName}`,...(plan.xlsxVariant?['-- OOXML variant: '+(plan.xlsxVariant==='strict'?'Strict':'Transitional')]:[]),...(plan.textEncoding?['-- Text encoding: '+encodingLabel(plan)]:[]),`-- Table: ${plan.database}.${plan.table}`,`-- Rows: ${plan.rowCount}; batch rows <= ${plan.batchRows}; batch bytes <= ${plan.batchBytes}`,`-- Source SHA-256: ${plan.sourceSha256}`,'-- A single dedicated transaction holds every batch until explicit Commit or Roll Back.','-- Failed or cancelled imports roll back; a lost COMMIT acknowledgment is uncertain and is never replayed.','-- Pending imports expire after five minutes and roll back automatically.','-- The whole import is preflight validated; server constraints are still enforced while inserting.','-- Duplicate-key policy: '+duplicateLabel(plan.duplicatePolicy),`-- Formulas: ${plan.formulaPolicy}; blanks: ${plan.blankPolicy}`,`-- Field mapping: ${JSON.stringify(plan.mapping)}`,'-- Source values are omitted from this SQL review.',plan.sql+';'].join('\n');}
 function outcomeText(id){const r=reports.get(id);return r?['# Streaming import '+r.state,`Table: ${r.database}.${r.table}`,`Rows: ${r.rows}; batches: ${r.batches}`,`Committed: ${r.committed===true}; rolled back: ${r.rolledBack===true}; outcome uncertain: ${r.outcomeUnknown===true}`,r.expiresAt?'Pending transaction expires: '+new Date(r.expiresAt).toISOString():'',r.error?.message||'',...(Number.isInteger(r.insertedRows)?['Insertions before transaction finish: '+r.insertedRows+'; duplicates skipped: '+r.duplicateRows]:[]),...(r.textEncoding?['Text encoding: '+encodingLabel(r)]:[]),'No import or COMMIT is automatically retried. An unconfirmed server result needs inspection before starting again.'].join('\n'):'# Streaming import report unavailable';}
 async function inspect(input){trusted();const result=await inspectSource(input);trusted();return result;}
 async function prepare(input){trusted();const result=await prepareSource(input);try{trusted();if(input.cancellation?.isCancellationRequested||input.cancellation?.aborted)throw Error('Import cancelled.');}catch(error){await discardPrepared?.(result.reviewId);throw error;}bounded(plans);plans.set(result.reviewId,structuredClone(result));return structuredClone(result);}
 async function run(reviewId,{cancellation,onProgress}={}){
  trusted();
  const plan=plans.get(reviewId);
  if(!plan||plan.expiresAt<=Date.now())throw Error('Prepare a current streaming import review.');
  plans.delete(reviewId);
  const controller=new AbortController();
  controllers.add(controller);
  const stop=()=>controller.abort();
  let external;
  if(cancellation?.onCancellationRequested)external=cancellation.onCancellationRequested(stop);
  else if(cancellation?.addEventListener){
    cancellation.addEventListener('abort',stop,{once:true});
    external={dispose:()=>cancellation.removeEventListener('abort',stop)};
  }
  if(cancellation?.isCancellationRequested||cancellation?.aborted)stop();
  const lease=backgroundTasks?.track('database',{
    label:'Streaming reviewed rows into an uncommitted transaction',description:plan.database+'.'+plan.table,
    detail:'Requests cancellation and rolls back the uncommitted import.',hasProgress:Boolean(cancellation),
    isCurrent:()=>!closed&&controllers.has(controller)&&!controller.signal.aborted,cancel:stop
  });
  try{
    const result=await runPrepared({reviewId,connectionEpoch:plan.connectionEpoch,cancellation:controller.signal,onProgress});
    bounded(reports);
    const id=result.transactionId||result.reviewId;
    reports.set(id,structuredClone(result));
    return{...result,reportId:id};
  }finally{lease?.dispose();external?.dispose();controllers.delete(controller);}
 }
 async function pending(){return await readPending();}
 async function finish(transactionId,commit){if(commit)trusted();const item=(await pending()).find(item=>item.transactionId===transactionId);if(!item)throw Error('No pending import remains. It may have expired and rolled back.');const result=await (commit?commitPending:rollbackPending)({transactionId,connectionEpoch:item.connectionEpoch});bounded(reports);reports.set(transactionId,structuredClone(result));return{...result,reportId:transactionId};}
 const tracked=fn=>(...args)=>{const work=fn(...args);operations.add(work);void work.finally(()=>operations.delete(work)).catch(()=>{});return work;};
 subscriptions.push(vscode.workspace.registerTextDocumentContentProvider('rocketbrain-stream-import',{provideTextDocumentContent(uri){const [id,file]=uri.path.split('/').filter(Boolean);return file==='review.sql'?reviewText(id):outcomeText(id);}}));
 async function showReport(result){const document=await vscode.workspace.openTextDocument(vscode.Uri.parse('rocketbrain-stream-import:/'+result.reportId+'/outcome.md'));await vscode.window.showTextDocument(document,{preview:false});}
 async function finishCommand(commit,transactionId){try{const items=await api.pending();if(!items.length)throw Error('No pending streamed import.');let item=items.find(item=>item.transactionId===transactionId);if(!item){const chosen=await vscode.window.showQuickPick(items.map(item=>({label:item.table+' · '+item.rows+' rows',transactionId:item.transactionId})),{title:commit?'Commit a pending streaming import':'Roll back a pending streaming import'});if(!chosen)return;item=items.find(item=>item.transactionId===chosen.transactionId);}const result=await(commit?api.commit(item.transactionId):api.rollback(item.transactionId));await showReport(result);return result;}catch(error){if(!closed)await vscode.window.showErrorMessage('Rocketbrain import: '+error.message);}}
 async function finishChoice(item){const choice=await vscode.window.showQuickPick(['Commit','Roll Back','Keep Pending'],{title:item.rows+' streamed rows · '+item.table+' · uncommitted; five-minute expiry'});if(choice==='Commit')return finishCommand(true,item.transactionId);if(choice==='Roll Back')return finishCommand(false,item.transactionId);}
 async function command(request={}){try{
  trusted();const existing=await api.pending();if(existing.length){const chosen=existing.length===1?existing[0]:await vscode.window.showQuickPick(existing.map(item=>({...item,label:item.table+' · '+item.rows+' rows'})),{title:'Finish a pending import before starting another'});if(chosen)return finishChoice(chosen);return;}
  const chosen=await vscode.window.showOpenDialog({canSelectMany:false,filters:{'Streaming import sources':['csv','tsv','xlsx']},title:'Choose a CSV, TSV or XLSX file for streaming import'});if(!chosen?.length)return;const uri=chosen[0];if(uri.scheme!=='file'||uri.authority)throw Error('Choose a local import file.');trusted();let table;if(readTables){const options=(await readTables()).map(item=>({label:typeof item==='string'?item:item.name}));if(request.table!==undefined){if(typeof request.table!=='string'||!options.some(item=>item.label===request.table))throw Error('The selected InnoDB table is no longer available. Open it again.');table=request.table;}else{const selected=await vscode.window.showQuickPick(options,{title:'Target InnoDB table'});if(!selected)return;table=selected.label;}}else{table=await vscode.window.showInputBox({title:'Target table',prompt:'Exact existing InnoDB table name in the connected database'});if(!table)return;}
  const hasHeader=await vscode.window.showQuickPick(['First row contains headers','No header row'],{title:'Source header'});if(!hasHeader)return;const input={file:uri.fsPath,format:path.extname(uri.fsPath).slice(1).toLowerCase(),table,hasHeader:hasHeader==='First row contains headers',formulaPolicy:'reject',blankPolicy:'empty',...(request.connectionEpoch!==undefined&&{connectionEpoch:request.connectionEpoch})};
  if(input.format==='xlsx'){const book=await progress('Inspecting workbook sheets',(_,cancellation)=>api.inspect({...input,cancellation}));const sheet=await vscode.window.showQuickPick(book.sheets.map(sheet=>({label:sheet.name,description:sheet.state,sheetId:sheet.id})),{title:'Select worksheet · only this worksheet is streamed'});if(!sheet)return;input.sheetId=sheet.sheetId;const formula=await vscode.window.showQuickPick(['Reject formula cells','Use stored cached results (may be stale)'],{title:'Formula policy · formulas are never evaluated'});if(!formula)return;input.formulaPolicy=formula.startsWith('Use')?'cached':'reject';const blank=await vscode.window.showQuickPick(['Absent blank cells are empty text','Absent blank cells are SQL NULL'],{title:'Explicit empty strings always stay text'});if(!blank)return;input.blankPolicy=blank.endsWith('NULL')?'null':'empty';}
  else{const token=await vscode.window.showInputBox({title:'Unquoted SQL NULL token',prompt:'Leave empty to keep every field as text; quoted tokens always stay text',value:''});if(token===undefined)return;if(token)input.nullToken=token;}
  const source=await progress('Inspecting streaming source · no database writes',(_,cancellation)=>api.inspect({...input,cancellation}));const mapping=[];
  for(let index=0;index<source.width;index++){const name=source.headers?.[index]||'Field '+(index+1),columns=source.tableColumns.filter(c=>c.insertable&&!c.generated&&!c.autoIncrement),choices=[...columns.filter(c=>c.name===name),...columns.filter(c=>c.name!==name)].map(c=>({label:c.name,description:c.type+(c.required?' · required':''),target:c.name}));choices.push({label:'Ignore source field',target:null});const selected=await vscode.window.showQuickPick(choices,{title:'Map '+name+' to target column'});if(!selected)return;mapping.push({source:index,target:selected.target});}
  const duplicate=await vscode.window.showQuickPick(['Abort on duplicate key','Skip duplicate rows'],{title:'Primary or unique key conflict',placeHolder:'Other server errors roll back the import'});
  if(!duplicate)return;
  input.duplicatePolicy=duplicate==='Skip duplicate rows'?'skip':'abort';
  const plan=await progress('Validating every streamed row · no writes',(_,cancellation)=>api.prepare({...input,mapping,cancellation}));const document=await vscode.workspace.openTextDocument(vscode.Uri.parse('rocketbrain-stream-import:/'+plan.reviewId+'/review.sql'));await vscode.window.showTextDocument(document,{preview:false});const accepted=await vscode.window.showWarningMessage('Import '+plan.rowCount+' reviewed rows into '+plan.database+'.'+plan.table+'? '+duplicateLabel(plan.duplicatePolicy)+'. Batches remain uncommitted until you explicitly Commit.',{modal:true},'Run Reviewed Import');if(accepted!=='Run Reviewed Import'){await discardPrepared?.(plan.reviewId);plans.delete(plan.reviewId);return;}
  const result=await vscode.window.withProgress({location:vscode.ProgressLocation.Notification,title:'Streaming reviewed rows into an uncommitted transaction',cancellable:true},(progress,cancellation)=>api.run(plan.reviewId,{cancellation,onProgress:value=>progress.report({message:value.rows+' / '+value.totalRows+' rows · '+value.batches+' batches'})}));await showReport(result);if(result.state==='awaiting-commit')return finishChoice(result);return result;
 }catch(error){if(!closed)await vscode.window.showErrorMessage('Rocketbrain import: '+error.message);}}
 subscriptions.push(vscode.commands.registerCommand('rocketbrain.import.stream',command),vscode.commands.registerCommand('rocketbrain.import.commitStream',()=>finishCommand(true)),vscode.commands.registerCommand('rocketbrain.import.rollbackStream',()=>finishCommand(false)));
 const api={inspect:tracked(inspect),prepare:tracked(prepare),run:tracked(run),commit:tracked(id=>finish(id,true)),rollback:tracked(id=>finish(id,false)),pending:tracked(pending),reviewText,outcomeText,async dispose(){if(closed)return;closed=true;for(const c of controllers)c.abort();await Promise.allSettled([...operations]);await disposeBackend?.();for(const id of plans.keys())await discardPrepared?.(id);plans.clear();reports.clear();for(const item of subscriptions)item.dispose();}};return api;
}
module.exports={registerStreamImports};
