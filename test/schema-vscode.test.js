'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {registerSchemaRename}=require('../src/db/schema-vscode');
function host(){
 let ddlCalls=0,sourceCalls=0,refreshCalls=0,sourceChanged=false,unknown=false;
 const vscode={Uri:{parse:value=>value},workspace:{isTrusted:true,openTextDocument:async()=>({getText:()=> 'SELECT label FROM people;'}),registerTextDocumentContentProvider:()=>({dispose(){}}),applyEdit:async()=>{sourceCalls++;return true;}},commands:{registerCommand:()=>({dispose(){}})}};
 const database={previewSchemaRename:async request=>({...request,schema:'fixture',reviewId:'ddl',connectionEpoch:7,expiresAt:Date.now()+120000}),applySchemaRename:async()=>{ddlCalls++;sourceChanged=true;if(unknown)throw Object.assign(new Error('connection lost'),{state:'unknown',outcomeUnknown:true});return{state:'applied',verified:true};},refreshSchema:async()=>{refreshCalls++;}};
 const sqlAnalysis={findCatalogReferences:async()=>({coverage:{complete:true},references:[]}),planCatalogRename:async()=>({id:'source',documents:[{uri:'file:///query.sql'}]}),validateCatalogRename:async()=>true,catalogRenameEdit:async()=>{if(sourceChanged)throw new Error('Source file changed after review');return {};}};
 const api=registerSchemaRename({},vscode,{database,sqlAnalysis});
 return {api,vscode,database,sqlAnalysis,get counts(){return{ddlCalls,sourceCalls,refreshCalls};},set changed(value){sourceChanged=value;},set unknown(value){unknown=value;}};
}
test('schema source edits stop when files change during DDL without claiming database rollback',async()=>{
 const h=host();try{const plan=await h.api.preview({kind:'table',table:'people',newName:'members'});const result=await h.api.apply(plan.id,{updateSql:true});assert.equal(result.state,'applied');assert.equal(result.sourceState,'pending');assert.equal(result.atomicAcrossDatabaseAndFiles,false);assert.deepEqual(h.counts,{ddlCalls:1,sourceCalls:0,refreshCalls:1});await assert.rejects(h.api.apply(plan.id),/expired/);}finally{await h.api.dispose();}
});
test('an unknown DDL outcome is preserved and never triggers source edits or automatic retry',async()=>{
 const h=host();h.unknown=true;try{const plan=await h.api.preview({kind:'column',table:'people',column:'name',newName:'label'});const result=await h.api.apply(plan.id,{updateSql:true});assert.equal(result.state,'unknown');assert.equal(result.outcomeUnknown,true);assert.equal(h.counts.ddlCalls,1);assert.equal(h.counts.sourceCalls,0);assert.equal(h.counts.refreshCalls,1);}finally{await h.api.dispose();}
});
test('incomplete SQL scope requires database-only review and trust is rechecked before apply',async()=>{
 const h=host();h.sqlAnalysis.findCatalogReferences=async()=>({coverage:{complete:false,unknownFiles:['migration.sql']},references:[]});
 try{const plan=await h.api.preview({kind:'table',table:'people',newName:'members'});assert.equal(plan.sourcePlanId,undefined);await assert.rejects(h.api.apply(plan.id,{updateSql:true}),/incomplete/);h.vscode.workspace.isTrusted=false;await assert.rejects(h.api.apply(plan.id),/Trust/);assert.equal(h.counts.ddlCalls,0);}finally{await h.api.dispose();}
});
test('hidden dependency acknowledgment is explicit and a rejected default does not consume the review',async()=>{
 const h=host();h.database.previewSchemaRename=async request=>({...request,schema:'fixture',reviewId:'ddl',connectionEpoch:7,requiresUnverifiedDependencyApproval:true,expiresAt:Date.now()+120000});
 try{const plan=await h.api.preview({kind:'table',table:'people',newName:'members'});await assert.rejects(h.api.apply(plan.id),/acknowledge/);assert.equal(h.counts.ddlCalls,0);const result=await h.api.apply(plan.id,{allowUnverifiedDependencies:true});assert.equal(result.state,'applied');assert.equal(h.counts.ddlCalls,1);}finally{await h.api.dispose();}
});
test('the SQL files that use a name are changed after the database, unless one of them was edited meanwhile', async () => {
  const h = host(), target = { kind: 'table', database: 'fixture', table: 'people' };
  try {
    assert.equal(await h.api.sourceRename(target, 'members'), undefined);
    h.sqlAnalysis.findCatalogReferences = async () => ({ coverage: { complete: true }, references: [{}] });
    const document = { version: 3 };
    h.vscode.workspace.openTextDocument = async () => document;
    h.sqlAnalysis.planCatalogRename = async () => ({ id: 'source', documents: [{ uri: 'file:///query.sql', version: 3, edits: [{}] }] });
    const files = await h.api.sourceRename(target, 'members');
    assert.equal(h.counts.sourceCalls, 0);
    assert.equal(await files.write(), true);
    assert.equal(h.counts.sourceCalls, 1);
    document.version = 4;
    assert.equal(await files.write(), false);
    h.sqlAnalysis.planCatalogRename = async () => { throw Error('incomplete'); };
    assert.equal(await (await h.api.sourceRename(target, 'members')).write(), false);
    assert.deepEqual(h.counts, { ddlCalls: 0, sourceCalls: 1, refreshCalls: 0 });
  } finally { await h.api.dispose(); }
});
test('a table of another schema is never renamed as the one with its name in the schema of the connection', async () => {
  const h = host(), commands = new Map(), errors = [], asked = []; await h.api.dispose();
  h.vscode.commands.registerCommand = (id, action) => { commands.set(id, action); return { dispose() {} }; }; h.database.catalogSnapshot = () => ({ database: 'fixture', tables: [{ name: 'people', kind: 'table', columns: [] }] });
  h.vscode.window = { showErrorMessage: async text => { errors.push(text); }, showInputBox: async () => { asked.push('name'); } };
  const api = registerSchemaRename({}, h.vscode, { database: h.database, sqlAnalysis: h.sqlAnalysis }), rename = schemaName => commands.get('rocketbrain.schema.renameTable')({ table: { name: 'people' }, schemaName });
  try { await rename('archive'); assert.deepEqual([errors.length, asked], [1, []]); assert.match(errors[0], /different database/u); await rename('fixture'); assert.deepEqual([errors.length, asked], [1, ['name']]); } finally { await api.dispose(); }
});
// docs/desktop-05800-rename-usages.md: the preview of a rename has the SQL files, and only the SQL inside Java files is left to this plan.
test('a rename that has the SQL files itself only gets the changes of Java files', async () => {
  const h = host(), target = { kind: 'table', database: 'fixture', table: 'people' }, applied = [], uri = value => ({ path: value.replace('file://', ''), toString: () => value });
  try {
    h.vscode.WorkspaceEdit = class { files = new Map(); set(at, list) { this.files.set(String(at), list); } entries() { return [...this.files].map(([at, list]) => [uri(at), list]); } };
    h.vscode.workspace.applyEdit = async edit => { applied.push(edit.entries().map(([at, list]) => [String(at), list])); return true; };
    const versions = { 'file:///Query.java': 2, 'file:///query.sql': 3 }; h.vscode.workspace.openTextDocument = async at => ({ version: versions[at] });
    h.sqlAnalysis.findCatalogReferences = async () => ({ coverage: { complete: true }, references: [{ uri: 'file:///query.sql' }] });
    assert.equal(await h.api.sourceRename(target, 'members', { javaOnly: true }), undefined, 'no Java file uses the name');
    h.sqlAnalysis.findCatalogReferences = async () => ({ coverage: { complete: true }, references: [{ uri: 'file:///query.sql' }, { uri: 'file:///Query.java' }] });
    h.sqlAnalysis.planCatalogRename = async () => ({ id: 'source', documents: [{ uri: 'file:///query.sql', language: 'sql', version: 3, edits: [{}] }, { uri: 'file:///Query.java', language: 'java', version: 2, edits: [{}] }] });
    h.sqlAnalysis.catalogRenameEdit = async () => { const edit = new h.vscode.WorkspaceEdit(); edit.set(uri('file:///query.sql'), ['sql']); edit.set(uri('file:///Query.java'), ['java']); return edit; };
    const files = await h.api.sourceRename(target, 'members', { javaOnly: true });
    // The preview has changed the SQL file by then.
    versions['file:///query.sql'] = 4; assert.equal(await files.write(), true); assert.deepEqual(applied, [[['file:///Query.java', ['java']]]]);
    versions['file:///Query.java'] = 3; assert.equal(await files.write(), false);
  } finally { await h.api.dispose(); }
});
