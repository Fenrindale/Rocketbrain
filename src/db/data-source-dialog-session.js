'use strict';

const {randomUUID}=require('node:crypto');
const {normalizeProfile}=require('./connection-profiles');
const {providers,providerFor}=require('./data-source-provider-catalog');
const {postgresJdbcEndpointUrl,parsePostgresJdbcEndpoint}=require('./postgresql-jdbc');

const tabs=Object.freeze(['General','Options','SSH/SSL','Schemas','Advanced']);
const editable=new Set(['name','group','color','host','port','user','database','tls','ssh',
 'transport','auth','writeProtection','sessionLifecycle']);
const postgresEditable=new Set(['name','host','port','user','database','schema','postgresqlTls','ca','jar',
 'connectionType','jdbcUrl']);
const passwordPolicies=new Set(['never','forSession','untilRestart','forever']);
const clone=value=>structuredClone(value);
const dialogFail=message=>Object.assign(new Error(message),{code:'ROCKETBRAIN_DIALOG'});
const providerProblem=provider=>({kind:'provider',message:provider.name+
 ' has no central dialog adapter yet. '+(provider.legacyCommand?
 'Open its separate setup to use the existing Rocketbrain backend. Test, Apply, and Cancel are not shared with this dialog.':
 'Its documented DataGrip tier does not imply Rocketbrain support.')});

function createDataSourceDialogSession(manager,{isTrusted=()=>true,selectedId,engine,jdbcAdapter}={}) {
 if(!manager||typeof manager.list!=='function'||typeof manager.test!=='function'||
    typeof manager.save!=='function'||typeof manager.remove!=='function')throw Error('A connection profile manager is required.');
 const drafts=new Map(),removed=new Map(),engineLabels=new Map();
 let section='Data Sources',tab='General',selected=selectedId||manager.list()[0]?.id||null;
 let driverId=null,closed=false,busy=false,dialogProblem=null,appliedChanges=0,lastApply=null;

 function savedRows(){return manager.list().concat(jdbcAdapter&&isTrusted()?jdbcAdapter.list():[]);}
 function existing(id){return savedRows().find(row=>row.id===id)||null;}
 function entry(id){
  if(removed.has(id))return null;
  const draft=drafts.get(id);
  if(draft)return draft;
  const saved=existing(id);
  if(!saved)return null;
  return {profile:clone(saved.profile),revision:saved.revision,engine:saved.engine||'mysql-family',created:false,dirty:false,
   passwordPolicy:saved.hasSavedPassword?'forever':'never',hasSavedPassword:saved.hasSavedPassword,
   test:null,problems:[]};
 }
 function current(){return selected?entry(selected):null;}
 function rows(){
  const known=savedRows().filter(row=>!removed.has(row.id)).map(row=>drafts.get(row.id)||{
   profile:row.profile,revision:row.revision,engine:row.engine||'mysql-family',created:false,dirty:false,
   hasSavedPassword:row.hasSavedPassword,passwordPolicy:row.hasSavedPassword?'forever':'never',
   test:null,problems:[]});
  return known.concat([...drafts.values()].filter(row=>row.created&&!removed.has(row.profile.id)));
 }
 function assertOpen(){if(closed)throw Error('The data source dialog is closed.');}
 function assertTrusted(){if(!isTrusted())throw Error('Trust this workspace before managing data sources.');}
 function editableEntry(){
  const row=current();
  if(!row)throw Error('Select a data source first.');
  if(!drafts.has(row.profile.id))drafts.set(row.profile.id,row);
  return drafts.get(row.profile.id);
 }
 function chooseNext(){selected=rows()[0]?.profile.id||null;}
 function displayProfile(row){
  const profile=clone(row.profile);
  if(row.engine==='postgresql'){
   profile.connectionType=profile.connectionType==='url-only'?'url-only':'default';
   if(profile.connectionType==='default'){
    try{profile.jdbcUrl=postgresJdbcEndpointUrl(profile);}catch{profile.jdbcUrl='';}
   }
  }
  return profile;
 }
 function snapshot(){
  assertOpen();
  const chosen=current();
  return {
   section,tab,selectedId:selected,driverId,restricted:!isTrusted(),busy,appliedChanges,
   lastApply:lastApply?clone(lastApply):null,
   dataSources:rows().map(row=>({id:row.profile.id,name:row.profile.name,
    engine:engineLabels.get(row.profile.id)||row.engine||'mysql-family',created:row.created,
    dirty:row.dirty,hasSavedPassword:row.hasSavedPassword===true,
    pendingRemoval:false})),
   drivers:jdbcAdapter?providers:providers.map(provider=>provider.name==='PostgreSQL'
    ?{...provider,dialogAdapter:null,rocketbrainDialogStatus:'separate-flow'}:provider),
   passwordPolicies:[
    {id:'never',enabled:true},{id:'forSession',enabled:false},
    {id:'untilRestart',enabled:false},{id:'forever',enabled:true}
   ],
   selected:chosen?{profile:displayProfile(chosen),revision:chosen.revision??null,
    engine:engineLabels.get(chosen.profile.id)||chosen.engine||'mysql-family',
    passwordPolicy:chosen.passwordPolicy,hasSavedPassword:chosen.hasSavedPassword===true,
    test:chosen.test?clone(chosen.test):null,problems:clone(chosen.problems)}:null,
   pendingRemovals:[...removed.keys()],problem:dialogProblem,
   actions:{test:!!chosen&&!busy&&isTrusted(),apply:!busy&&isTrusted()&&
    (removed.size>0||[...drafts.values()].some(row=>row.dirty)),
    ok:!busy&&isTrusted(),cancel:!busy}
  };
 }
 function problem(error,kind){
  const message=['ROCKETBRAIN_PROFILE','ROCKETBRAIN_DIALOG','ROCKETBRAIN_POSTGRESQL'].includes(error?.code)||
   /^ROCKETBRAIN_JDBC_[A-Z_]+$/.test(error?.code||'')?String(error.message).slice(0,500):
   'The data source operation failed. Review the connection settings and try again.';
  return {kind,message};
 }
 async function perform(request){
  assertOpen();
  if(!request||typeof request!=='object'||Array.isArray(request))throw Error('Choose a dialog action.');
  const {action}=request;
  if(action==='snapshot')return snapshot();
  if(action==='cancel'){
   if(busy)throw Error('Wait for the current data source operation.');
   drafts.clear();removed.clear();engineLabels.clear();closed=true;
   return {closed:true,applied:appliedChanges>0};
  }
  if(busy)throw Error('Wait for the current data source operation.');
  assertTrusted();
  dialogProblem=null;
  if(action==='section'){
   if(!['Data Sources','Drivers'].includes(request.value))throw Error('Select Data Sources or Drivers.');
   section=request.value;return snapshot();
  }
  if(action==='tab'){
   if(!tabs.includes(request.value))throw Error('Select a data source settings tab.');
   tab=request.value;return snapshot();
  }
  if(action==='select'){
   if(!entry(request.id))throw Error('The selected data source no longer exists.');
   selected=request.id;section='Data Sources';return snapshot();
  }
  if(action==='driver'){
   const provider=providerFor(request.id);
   if(!provider)throw Error('Choose a documented database driver.');
   driverId=provider.id;section='Drivers';return snapshot();
  }
  if(action==='add'){
   const provider=providerFor(request.provider||request.engine);
   if(!provider)throw Error('Choose a documented database provider.');
   if(!provider.dialogAdapter||provider.dialogAdapter==='postgresql'&&!jdbcAdapter){
    section='Drivers';driverId=provider.id;
    dialogProblem=providerProblem(provider);
    return snapshot();
   }
   if(rows().length>=32)throw Error('At most 32 data sources are supported.');
   const id=randomUUID(),label=provider.name;
   const profile=provider.dialogAdapter==='postgresql'
    ?{id,name:'New '+label,host:'127.0.0.1',port:5432,user:'',database:'postgres',schema:'public',
      postgresqlTls:'loopback',ca:'',jar:'',connectionType:'default'}
    :{id,name:'New '+label,group:'',color:'none',host:'127.0.0.1',
      port:3306,user:'',database:'',tls:{mode:'disabled'},ssh:null};
   const row={profile,engine:provider.dialogAdapter,created:true,dirty:true,
    passwordPolicy:'never',hasSavedPassword:false,test:null,problems:[]};
   drafts.set(id,row);engineLabels.set(id,provider.dialogAdapter);selected=id;
   section='Data Sources';tab='General';return snapshot();
  }
  if(action==='edit'){
   if(!request.values||typeof request.values!=='object'||Array.isArray(request.values)||
      Object.keys(request.values).some(key=>!(current()?.engine==='postgresql'?postgresEditable:editable).has(key))||
      JSON.stringify(request.values).length>16384)throw Error('The data source edit contains unsupported or oversized fields.');
   const row=editableEntry(),values=clone(request.values);
   if(row.engine==='postgresql'){
    const connectionType=values.connectionType??row.profile.connectionType??'default';
    if(!['default','url-only'].includes(connectionType))throw dialogFail('Choose default or URL only PostgreSQL connection type.');
    const urlEdited=Object.hasOwn(values,'jdbcUrl');
    if(connectionType==='url-only'){
     if(['host','port','database'].some(key=>Object.hasOwn(values,key)))
      throw dialogFail('Edit the PostgreSQL JDBC URL instead of Host, Port or Database in URL only mode.');
     if(urlEdited)Object.assign(values,parsePostgresJdbcEndpoint(values.jdbcUrl));
     else if(row.profile.connectionType!=='url-only')values.jdbcUrl=postgresJdbcEndpointUrl(row.profile);
    }else if(urlEdited)throw dialogFail('The default PostgreSQL JDBC URL is computed from Host, Port and Database.');
    values.connectionType=connectionType;
   }
   row.profile={...row.profile,...values};
   if(row.engine==='postgresql'&&row.profile.connectionType==='default')delete row.profile.jdbcUrl;
   row.dirty=true;
   row.test=null;row.problems=[];
   return snapshot();
  }
  if(action==='passwordPolicy'){
   if(!passwordPolicies.has(request.value))throw Error('Choose a supported password policy.');
   const row=editableEntry();row.passwordPolicy=request.value;row.dirty=true;
   row.test=null;return snapshot();
  }
  if(action==='duplicate'){
   const source=current();if(!source)throw Error('Select a data source to duplicate.');
   if(rows().length>=32)throw Error('At most 32 data sources are supported.');
   const id=randomUUID();let name=source.profile.name+' (copy)',number=2;
   const taken=new Set(rows().map(row=>row.profile.name.toLocaleLowerCase()));
   while(taken.has(name.toLocaleLowerCase()))name=source.profile.name+` (copy ${number++})`;
   const row={profile:{...clone(source.profile),id,name},engine:source.engine,created:true,dirty:true,
    passwordPolicy:'never',hasSavedPassword:false,test:null,problems:[]};
   drafts.set(id,row);engineLabels.set(id,engineLabels.get(source.profile.id)||source.engine||'mysql-family');
   selected=id;section='Data Sources';return snapshot();
  }
  if(action==='remove'){
   const row=current();if(!row)throw Error('Select a data source to remove.');
   const id=row.profile.id;
   if(row.created){drafts.delete(id);engineLabels.delete(id);}
   else{removed.set(id,{revision:row.revision,engine:row.engine});drafts.delete(id);}
   chooseNext();return snapshot();
  }
  if(!['test','apply','ok'].includes(action))throw Error('Choose a data source dialog action.');
  busy=true;
  let batchApplied=0;
  try{
   if(action==='test'){
    const row=current();if(!row)throw Error('Select a data source to test.');
    try{
     const postgres=row.engine==='postgresql';
     const profile=postgres?jdbcAdapter.normalize(row.profile):normalizeProfile(row.profile);
     const result=await (postgres?jdbcAdapter:manager).test({profile:postgres?row.profile:profile,password:request.password,
      openBaoToken:request.openBaoToken,clientIdentityPassphrase:request.clientIdentityPassphrase,
      trustStorePassphrase:request.trustStorePassphrase,sshCredential:request.sshCredential});
     if(!isTrusted())throw Error('Trust changed while testing the data source.');
     const writable=editableEntry();
     writable.test={ok:true,database:result.database,serverVersion:result.serverVersion};
     writable.problems=[];
    }catch(error){
     const writable=editableEntry();writable.test={ok:false};writable.problems=[problem(error,'connection')];
    }
   }else{
    const credentials=request.credentialsById&&typeof request.credentialsById==='object'&&!Array.isArray(request.credentialsById)
     ?request.credentialsById:{};
    lastApply={attempted:removed.size+[...drafts.values()].filter(row=>row.dirty).length,
     applied:0,partial:false,failed:false};
    // Reject local errors before the first persisted mutation. The manager
    // can still fail mid-batch (for example, a lost connection); report that.
    for(const [id,removal] of removed){
     if(existing(id)?.revision!==removal.revision)throw dialogFail('A data source changed since this dialog opened. Reopen it.');
    }
    for(const [id,row] of drafts){
     if(!row.dirty)continue;
     if(row.engine==='postgresql'&&row.passwordPolicy!=='never')throw dialogFail('PostgreSQL passwords are never stored by this dialog. Choose Never.');
     if(row.engine!=='postgresql'&&!['never','forever'].includes(row.passwordPolicy))throw dialogFail('The selected password lifetime is not implemented. Choose Never or Forever.');
     if(row.engine==='postgresql')jdbcAdapter.normalize(row.profile);else normalizeProfile(row.profile);
     if(!row.created&&existing(id)?.revision!==row.revision)throw dialogFail('A data source changed since this dialog opened. Reopen it.');
    }
    for(const [id,removal] of removed){
     const backend=removal.engine==='postgresql'?jdbcAdapter:manager;
     await backend.remove({id,expectedRevision:removal.revision,disconnect:false});
     removed.delete(id);engineLabels.delete(id);appliedChanges++;batchApplied++;
    }
    for(const [id,row] of drafts){
     if(!row.dirty){drafts.delete(id);continue;}
     const postgres=row.engine==='postgresql';
     const profile=postgres?row.profile:normalizeProfile(row.profile);
     const credential=credentials[id]||{};
     const result=await (postgres?jdbcAdapter:manager).save({profile,expectedRevision:row.revision,
      password:credential.password,openBaoToken:credential.openBaoToken,
      clientIdentityPassphrase:credential.clientIdentityPassphrase,
      trustStorePassphrase:credential.trustStorePassphrase,sshCredential:credential.sshCredential,
      rememberPassword:row.passwordPolicy==='forever',verify:row.passwordPolicy==='forever'});
     drafts.delete(id);selected=result.id;appliedChanges++;batchApplied++;
    }
    lastApply={...lastApply,applied:batchApplied};
    if(action==='ok'){closed=true;drafts.clear();removed.clear();engineLabels.clear();return {closed:true,applied:true};}
   }
  }catch(error){
   dialogProblem=problem(error,action==='test'?'connection':'save');
   if(action!=='test')lastApply={attempted:lastApply?.attempted??removed.size+drafts.size,
    applied:batchApplied,partial:batchApplied>0,failed:true};
  }finally{busy=false;}
  return snapshot();
 }

 if(selectedId&&!existing(selectedId))selected=null;
 if(!selectedId&&engine){
  const provider=providerFor(engine);
  if(provider?.dialogAdapter&&(provider.dialogAdapter!=='postgresql'||jdbcAdapter)){
   const id=randomUUID();
   drafts.set(id,{profile:provider.dialogAdapter==='postgresql'
    ?{id,name:'New '+provider.name,host:'127.0.0.1',port:5432,user:'',database:'postgres',schema:'public',
      postgresqlTls:'loopback',ca:'',jar:'',connectionType:'default'}
    :{id,name:'New '+provider.name,group:'',color:'none',host:'127.0.0.1',port:3306,
      user:'',database:'',tls:{mode:'disabled'},ssh:null},engine:provider.dialogAdapter,
    created:true,dirty:true,passwordPolicy:'never',hasSavedPassword:false,test:null,problems:[]});
   engineLabels.set(id,provider.dialogAdapter);selected=id;
  }else if(provider){
   section='Drivers';driverId=provider.id;
   dialogProblem=providerProblem(provider);
  }
 }
 return {snapshot,dispatch:perform,dispose(){drafts.clear();removed.clear();engineLabels.clear();closed=true;}};
}

module.exports={createDataSourceDialogSession,tabs};
