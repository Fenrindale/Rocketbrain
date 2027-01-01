'use strict';

const {randomUUID}=require('node:crypto');
const {normalizeProfile,sameCredentialTarget,normalizeProfileComment,normalizeDeclaredServerVersion,onlyDeclaredServerVersionChanged}=require('./connection-profiles');
const {sessionControl}=require('./session-control');
const {providers,providerFor,userJdbcEntryAvailable}=require('./data-source-provider-catalog');
const {postgresJdbcEndpointUrl,postgresUrlValues,postgresUrlExtras}=require('./postgresql-jdbc');
const {connectionProtection}=require('./connection-protection');
const {mysqlJdbcEndpointUrl,parseMysqlJdbcEndpoint}=require('./mysql-jdbc-endpoint');
const {sqlServerJdbcUrl}=require('./sqlserver-dialog-adapter');
const {localDbUrlTemplate}=require('./localdb-setup');
const {oracleJdbcEndpoint}=require('./oracle-jdbc-endpoint');
const {h2Profile,h2JdbcUrl,h2Host}=require('./h2-jdbc-route');
const {hsqldbJdbcUrl}=require('./hsqldb-jdbc-route');
const {cockroachJdbcUrl}=require('./cockroach-jdbc-route');
const {firebirdJdbcUrl}=require('./firebird-jdbc-route');
const {clickhouseJdbcUrl}=require('./clickhouse-jdbc-route');
const {dynamoDbLocalUrl}=require('./dynamodb-local-dialog-adapter');
const {createDataSourceAdapterRegistry}=require('./data-source-adapter-registry');
const {safeJdbcError,engineSentenceOf}=require('./jdbc-safe-error');
const {connectionTestDiagnostics,driverDetails}=require('./connection-test-diagnostics');
const {DEFAULTS:defaultOptions,changedOptions,hasTimeZone,optionsOf:optionsOfProfile,sameOptions}=require('./source-options');
const {isOnlyNamed}=require('./engine-sessions');
const {createNetworkPage}=require('./data-source-network-page');

const tabs=Object.freeze(['General','Options','SSH/SSL','Schemas','Advanced']);
const editable=new Set(['name','group','color','comment','declaredServerVersion','host','port','user','database','tls','ssh',
 'transport','auth','writeProtection','sessionLifecycle','sessionControl','connectionType','jdbcUrl','socketPath','authMode','provider']);
const postgresEditable=new Set(['name','host','port','user','database','schema','postgresqlTls','ca','jar',
 'connectionType','jdbcUrl']);
const sqliteEditable=new Set(['name','file','connectionType']);
const duckDbEditable=new Set(['name','client','file','connectionType','jdbcUrl']);
const sqlServerEditable=new Set(['name','host','port','instance','database','user','jar','connectionType','trustServerCertificate']);
const localDbEditable=new Set(['name','instance','database','user','domain','authMode','connectionType','jdbcUrl']);
const oracleEditable=new Set(['name','host','port','user','sid','service','jar','connectionType']);
const h2Editable=new Set(['name','host','port','database','file','user','jar','connectionType','jdbcUrl']);
const hsqldbEditable=new Set(['name','host','port','database','path','user','jar','connectionType']);
const derbyEditable=new Set(['name','host','port','database','path','user','jar','connectionType']);
const cockroachEditable=new Set(['name','host','port','database','schema','user','jar','connectionType','authMode','tlsMode','ca']);
const firebirdEditable=new Set(['name','host','port','database','user','jar','connectionType']);
const clickhouseEditable=new Set(['name','host','port','database','user','authMode','jar','connectionType']);
const dynamoDbLocalEditable=new Set(['name','host','port','region','connectionType','authMode']);
const customJdbcEditable=new Set(['name','driverId','jdbcUrl','user']);
const urlParts=['host','port','instance','database','sid','service','path','file'];
const passwordPolicies=new Set(['never','forSession','untilRestart','forever']);
const clone=value=>structuredClone(value);
const passwordless={sqlite:'SQLite snapshot profiles do not store passwords.',duckdb:'DuckDB file profiles do not store passwords.',
 localdb:'LocalDB setup drafts do not store passwords.','dynamodb-local':'DynamoDB Local does not store a password.'};
const engineNames={sqlserver:'SQL Server',oracle:'Oracle',h2:'H2',hsqldb:'HSQLDB',derby:'Derby',cockroach:'CockroachDB',firebird:'Firebird',clickhouse:'ClickHouse','custom-jdbc':'Custom JDBC'};
const dialogFail=message=>Object.assign(new Error(message),{code:'ROCKETBRAIN_DIALOG'});
const providerProblem=provider=>({kind:'provider',message:provider.name+
 ' has no central dialog adapter yet. '+(provider.legacyCommand?
 'Open its separate setup to use the existing Rocketbrain backend. Test, Apply, and Cancel are not shared with this dialog.':
 'Its documented DataGrip tier does not imply Rocketbrain support.')});
const newProfile=(provider,id)=>provider.dialogAdapter==='postgresql'
 ?{id,name:'postgres@localhost',host:'localhost',port:5432,user:'',database:'postgres',schema:'public',
   postgresqlTls:'loopback',ca:'',jar:'',connectionType:'default'}
 :provider.dialogAdapter==='dynamodb-local'?{id,name:'New DynamoDB Local Data Source',host:'localhost',port:8000,
   region:'us-east-1',connectionType:'default',authMode:'no-auth'}
 :provider.dialogAdapter==='sqlite'?{id,name:'New SQLite Data Source',file:'',connectionType:'default'}
 :provider.dialogAdapter==='duckdb'?{id,name:'New DuckDB Data Source',client:'',file:'',connectionType:'default'}
 :provider.dialogAdapter==='sqlserver'
  ?{id,name:'@localhost',host:'localhost',port:1433,
    instance:'',database:'',user:'',jar:'',connectionType:'default'}
 :provider.dialogAdapter==='localdb'
  ?{id,name:'New Microsoft SQL Server LocalDB Data Source',instance:'MSSQLLocalDB',database:'master',
    authMode:'windows',user:'',domain:'',jdbcUrl:'',connectionType:'default'}
 :provider.dialogAdapter==='oracle'?{id,name:'@localhost',host:'localhost',port:1521,
   user:'',sid:'XE',connectionType:'sid',jar:''}
 :provider.dialogAdapter==='h2'?{id,name:'default@localhost',host:'localhost',port:9092,
   user:'sa',database:'default',file:'',connectionType:'remote',jar:''}
 :provider.dialogAdapter==='hsqldb'?{id,name:'HSQLDB (Local)',host:'localhost',port:9001,
   user:'SA',database:'',path:'',connectionType:'embedded',jar:''}
  :provider.dialogAdapter==='derby'?{id,name:'Apache Derby (Embedded)',host:'localhost',port:1527,
    user:'APP',database:'test',path:'',connectionType:'embedded',jar:''}
 :provider.dialogAdapter==='cockroach'?{id,name:'defaultdb@localhost',host:'localhost',port:26257,
   user:'root',database:'defaultdb',schema:'public',jar:'',connectionType:'default',
   authMode:'user-password',tlsMode:'loopback'}
 :provider.dialogAdapter==='firebird'?{id,name:'New Firebird Data Source',host:'localhost',port:3050,
   user:'SYSDBA',database:'',jar:'',connectionType:'default'}
 :provider.dialogAdapter==='clickhouse'?{id,name:'New ClickHouse Data Source',host:'localhost',port:8123,
   user:'default',authMode:'user-password',database:'default',jar:'',connectionType:'default'}
 :{id,name:'@localhost',group:'',color:'none',host:'localhost',port:3306,user:'',database:'',
   provider:provider.dialogAdapter,connectionType:'default',tls:{mode:'disabled'},ssh:null,
   sessionControl:'single-shared'};
const legacyProvider=saved=>{
 if(saved.profile?.provider)return saved.profile.provider;
 if(['mysql','mariadb','oracle','postgresql','sqlite','duckdb','sqlserver','localdb','h2','hsqldb','derby','cockroach','firebird','clickhouse','dynamodb-local','custom-jdbc'].includes(saved.engine))return saved.engine;
 const version=typeof saved.observed?.serverVersion==='string'?saved.observed.serverVersion:'';
 return /mariadb/i.test(version)?'mariadb':/mysql/i.test(version)?'mysql':'mysql-family';
};

function editMysqlProfile(row,patch){
 const values={...patch},profile=clone(row.profile);
 if(Object.hasOwn(values,'sessionControl'))sessionControl(values.sessionControl);
 if(Object.hasOwn(values,'provider')){
  if(row.engine!=='mysql-family'||!['mysql','mariadb'].includes(values.provider))
   throw dialogFail('Only an unclassified saved source can choose MySQL or MariaDB.');
  profile.provider=values.provider;
  delete values.provider;
 }
 const provider=profile.provider||(row.engine==='mariadb'?'mariadb':row.engine==='mysql'?'mysql':null);
 const previousType=profile.connectionType||(profile.transport?'unix-socket':'default');
 const connectionType=values.connectionType??(Object.hasOwn(values,'jdbcUrl')&&previousType==='default'
  ?'url-only':previousType);
 if(!['default','unix-socket','url-only'].includes(connectionType))
  throw dialogFail('Choose default, Unix Socket or URL only connection type.');
 if(connectionType==='url-only'&&!provider)
  throw dialogFail('Choose MySQL or MariaDB as the driver before using URL only.');
 if(connectionType!==previousType){
  if(connectionType==='unix-socket'){
   delete profile.host;delete profile.port;delete profile.jdbcUrl;
   profile.transport={kind:'unix-socket'};
  }else{
   delete profile.transport;profile.host=profile.host||'localhost';profile.port=profile.port||3306;
   if(connectionType==='url-only')profile.jdbcUrl=mysqlJdbcEndpointUrl({...profile,provider});
   else delete profile.jdbcUrl;
  }
 }
 if(provider)profile.provider=provider;
 profile.connectionType=connectionType;
 delete values.connectionType;
 if(Object.hasOwn(values,'authMode')){
  if(!['user-password','no-auth'].includes(values.authMode))throw dialogFail('Choose User & Password or No auth.');
  if(Object.hasOwn(values,'auth'))throw dialogFail('Choose one authentication mode at a time.');
  if(values.authMode==='no-auth')profile.auth={kind:'password-free'};
  else delete profile.auth;
  delete values.authMode;
 }
 if(Object.hasOwn(values,'socketPath')){
  if(connectionType!=='unix-socket')throw dialogFail('Choose Unix Socket before entering a socket path.');
  const path=values.socketPath;
  if(typeof path!=='string')throw dialogFail('Enter a local socket or named pipe path.');
  profile.transport=path?{kind:/^\\\\\.\\pipe\\/i.test(path)?'named-pipe':'unix-socket',address:path}:
   {kind:'unix-socket'};
  delete values.socketPath;
 }
 if(connectionType==='unix-socket'&&['host','port','jdbcUrl'].some(key=>Object.hasOwn(values,key)))
  throw dialogFail('Edit the local socket path instead of Host, Port or URL in Unix Socket mode.');
 if(connectionType==='url-only'){
  if(['host','port','database'].some(key=>Object.hasOwn(values,key)))
   throw dialogFail('Edit the JDBC URL instead of Host, Port or Database in URL only mode.');
  if(Object.hasOwn(values,'jdbcUrl')){
   const parsed=parseMysqlJdbcEndpoint(values.jdbcUrl,provider);
   profile.jdbcUrl=values.jdbcUrl;
   profile.host=parsed.host;profile.port=parsed.port;profile.database=parsed.database;
   delete values.jdbcUrl;
  }
 }else if(Object.hasOwn(values,'jdbcUrl'))throw dialogFail('Choose URL only before editing the JDBC URL.');
 Object.assign(profile,values);
 return profile;
}

function createDataSourceDialogSession(manager,{isTrusted=()=>true,selectedId,engine,startDuplicate=false,clipboardProfile,
 jdbcAdapter,driverAdapter,customJdbcAdapter,sqliteAdapter,duckDbAdapter,sqlServerAdapter,localDbAdapter,oracleAdapter,h2Adapter,hsqldbAdapter,derbyAdapter,cockroachAdapter,firebirdAdapter,clickhouseAdapter,dynamoDbLocalAdapter,
 templateAdapter,schemaCatalog,schemaScopes,database,connectSaved,sourceNetwork,sshConfigurations}={}) {
 if(!manager||typeof manager.list!=='function'||typeof manager.test!=='function'||
    typeof manager.save!=='function'||typeof manager.remove!=='function')throw Error('A connection profile manager is required.');
 const drafts=new Map(),removed=new Map(),engineLabels=new Map();
 const driverDrafts=new Map(),driverRemovals=new Map();
 const templateDrafts=new Map(),templateRemovals=new Map();
 // Which schemas are read of a source whose driver tells the catalog (schema-scope-vscode.js). They are kept beside the source as well.
 const scopeDrafts=new Map(),takesScope=row=>Boolean(row&&schemaScopes?.takes(row.engine));
 const scopeDirty=([id,scope])=>JSON.stringify(scope)!==JSON.stringify(schemaScopes.get(id));
 const scopeFor=row=>scopeDrafts.get(row.profile.id)??schemaScopes.get(row.profile.id);
 const schemaScope=row=>takesScope(row)?{...schemaScopes.known(row.profile.id),id:row.profile.id,name:row.profile.name,scope:clone(scopeFor(row)),isConnected:!row.created&&schemaScopes.isConnected(row.profile.id),
  current:schemaScopes.known(row.profile.id)?.current??(row.profile.schema||undefined)}:null;
 const schemaDrafts=new Map(),schemaIssues=new Map();
 // Default level of a source of MySQL or MariaDB (Introspection Level): 0 is Auto select. It is kept beside the source and not in it.
 const levelDrafts=new Map(),savedLevel=id=>existing(id)&&database?.sources?.has?.(id)&&database.sources.levelOf?.(id).own||0;
 const levelDirty=([id,level])=>level!==savedLevel(id);
 const introspectionLevel=row=>['mysql','mariadb'].includes(row?.engine)&&database?.sources?.levelOf?levelDrafts.get(row.profile.id)??savedLevel(row.profile.id):null;
 // Options of a source (source-options.js), which are kept beside it as well.
 const sourceOptions=database?.sourceOptions,optionDrafts=new Map();
 const savedOptions=id=>{const saved=existing(id);return !saved?defaultOptions:sourceOptions.has(id)?sourceOptions.get(id):optionsOfProfile(saved.profile);};
 const optionsDirty=([id,options])=>!sameOptions(options,savedOptions(id));
 const takesOptions=row=>Boolean(sourceOptions&&row)&&!['duckdb','localdb','dynamodb-local'].includes(row.engine);
 const optionsFor=row=>takesOptions(row)?optionDrafts.get(row.profile.id)??savedOptions(row.profile.id):null;
 // The page SSH/SSL (source-network.js). Its settings are kept beside the source, except what the profile of an engine has of them.
 const networkPage=createNetworkPage({network:sourceNetwork,configurations:sshConfigurations,rows:()=>rows()});
 const registry=createDataSourceAdapterRegistry(manager,{postgresql:jdbcAdapter,sqlite:sqliteAdapter,
  duckdb:duckDbAdapter,sqlserver:sqlServerAdapter,localdb:localDbAdapter,oracle:oracleAdapter,h2:h2Adapter,
  hsqldb:hsqldbAdapter,derby:derbyAdapter,cockroach:cockroachAdapter,firebird:firebirdAdapter,clickhouse:clickhouseAdapter,
  'dynamodb-local':dynamoDbLocalAdapter,'custom-jdbc':customJdbcAdapter});
 let section='Data Sources',tab='General',selected=selectedId||manager.list()[0]?.id||null;
 let driverId=null,selectedDriverId=null,selectedTemplateId=null,closed=false,busy=false,dialogProblem=null,
  appliedChanges=0,lastApply=null,pendingConnection=null;
 const backRoutes=[],forwardRoutes=[],routeLimit=32;

 function route(){return {section,tab,selectedId:selected,driverId,selectedDriverId,selectedTemplateId};}
 function routeAvailable(target){
  if(!target||!tabs.includes(target.tab))return false;
  if(target.section==='Data Sources')return !!target.selectedId&&!!entry(target.selectedId);
  if(target.section==='Drivers')return target.driverId?!!providerFor(target.driverId):
   !!target.selectedDriverId&&customDriverRows().some(row=>row.profile.id===target.selectedDriverId);
  return false;
 }
 function clearRoutes(){backRoutes.length=0;forwardRoutes.length=0;}
 function pushRoute(stack,target){
  if(!routeAvailable(target))return;
  stack.push(target);
  if(stack.length>routeLimit)stack.shift();
 }
 async function travel(from,to){
  while(from.length){
   const target=from.pop();
   if(!routeAvailable(target))continue;
   pushRoute(to,route());
   section=target.section;tab=target.tab;selected=target.selectedId;
   driverId=target.driverId;selectedDriverId=target.selectedDriverId;
   selectedTemplateId=target.selectedTemplateId;
   return tab==='Schemas'&&section==='Data Sources'?loadSchemas():snapshot();
  }
  return snapshot();
 }

 function savedRows(){return registry.savedRows(isTrusted);}
 function savedDrivers(){return driverAdapter&&isTrusted()?driverAdapter.list():[];}
 function templateRows(){
  const saved=templateAdapter&&isTrusted()?templateAdapter.list():[];
  return saved.filter(row=>!templateRemovals.has(row.id)).map(row=>templateDrafts.get(row.id)||row)
   .concat([...templateDrafts.values()].filter(row=>!saved.some(savedRow=>savedRow.id===row.id)));
 }
 function currentTemplate(){return templateRows().find(row=>row.id===selectedTemplateId)||null;}
 function customDriverRows(){return savedDrivers().filter(row=>!driverRemovals.has(row.id)).map(row=>
  driverDrafts.get(row.id)||{profile:row.profile,revision:row.revision,created:false,dirty:false,test:null,
   selectedVersion:row.selectedVersion??null,versions:row.versions||[]})
  .concat([...driverDrafts.values()].filter(row=>row.created&&!driverRemovals.has(row.profile.id)));}
 function currentDriver(){return customDriverRows().find(row=>row.profile.id===selectedDriverId)||null;}
 function existing(id){return savedRows().find(row=>row.id===id)||null;}
 function declaredVersionOnly(row,credential){
  const saved=!row.created&&!registry.dedicated(row.engine)&&existing(row.profile.id);
  return saved&&!networkPage.has(row.profile.id)&&row.passwordPolicy===(saved.passwordPolicy||(saved.hasSavedPassword?'forever':'never'))&&
   Object.values(credential||{}).every(value=>value===undefined)&&onlyDeclaredServerVersionChanged(saved.profile,row.profile);
 }
 function entry(id){
  if(removed.has(id))return null;
  const draft=drafts.get(id);
  if(draft)return draft;
  const saved=existing(id);
  if(!saved)return null;
  return {profile:clone(saved.profile),revision:saved.revision,engine:legacyProvider(saved),created:false,dirty:false,
   scope:saved.scope||'project',
   passwordPolicy:saved.passwordPolicy||(saved.hasSavedPassword?'forever':'never'),hasSavedPassword:saved.hasSavedPassword,
   hasAvailablePassword:saved.hasAvailablePassword===true,
   driverStatus:saved.driverStatus,test:null,problems:[]};
 }
 function current(){return selected?entry(selected):null;}
 const sameOffer=(left,right)=>Boolean(left&&right&&left.connection===right.connection&&
  left.epoch===right.epoch&&left.database===right.database&&left.generation===right.generation);
 const schemaDirty=draft=>JSON.stringify(draft.selected)!==JSON.stringify(draft.baseline);
 function schemaSelection(){
  const row=current();
  if(!row||!['mysql','mariadb'].includes(row.engine))return null;
  const draft=schemaDrafts.get(row.profile.id);
  if(draft)return {available:true,names:[...draft.names],selected:[...draft.selected],
   truncated:draft.truncated,dirty:schemaDirty(draft),sourceId:draft.sourceId};
  return {available:false,names:[],selected:[],truncated:false,dirty:false,
   sourceId:row.profile.id,note:schemaIssues.get(row.profile.id)||
    (row.created?'Apply this data source and connect before choosing schemas.':
     row.dirty?'Apply the connection settings before choosing schemas.':
     'Connect this saved data source before choosing schemas.')};
 }
 /** Whether the tree of a source is connected. Several can be at once. */
 const isConnected=id=>database?.sources?Boolean(database.sources.has(id)&&database.sources.record(id).db):database?.activeConnectionProfile?.()?.id===id;
 function assertSchemaBinding(draft){
  const row=entry(draft.sourceId),saved=existing(draft.sourceId);
  if(!row||row.created||row.dirty||!saved||saved.revision!==draft.revision||
   row.profile.database!==draft.database||!isConnected(draft.sourceId)||
   !sameOffer(schemaCatalog?.currentOffer?.(draft.sourceId),draft.offer))
   throw dialogFail('The selected data source or schema catalog changed. Reopen Schemas.');
 }
 async function loadSchemas(){
  const row=current();
  // What the server lists, or what is kept of it. Without either the list has the default schema and what was chosen before.
  if(takesScope(row)){if(!row.created)await schemaScopes.stateOf(row.profile.id).catch(()=>undefined);return snapshot();}
  if(!row||!['mysql','mariadb'].includes(row.engine)||schemaDrafts.has(row.profile.id))return snapshot();
  const id=row.profile.id,saved=existing(id),offer=saved&&isConnected(id)?schemaCatalog?.currentOffer?.(id):undefined;
  schemaIssues.delete(id);
  if(!schemaCatalog||!database||row.created||row.dirty||!saved||
   saved.revision!==row.revision||!offer||offer.database!==row.profile.database)return snapshot();
  try{
   const visible=await schemaCatalog.visibleSchemas(id);
   if(!isConnected(id)||!sameOffer(schemaCatalog.currentOffer(id),offer)||existing(id)?.revision!==row.revision)throw dialogFail('The schema catalog changed. Reopen Schemas.');
   const baseline=schemaCatalog.selection(id)?.schemas;
   if(!Array.isArray(baseline)||baseline.some(name=>!visible.names.includes(name)))
    throw dialogFail('The selected schemas are outside the loaded catalog pages. Load them in Database Explorer first.');
   schemaDrafts.set(id,{sourceId:id,revision:row.revision,database:row.profile.database,offer,
    names:[...visible.names],baseline:[...baseline],selected:[...baseline],truncated:Boolean(visible.truncated)});
  }catch(error){schemaIssues.set(id,error.message||'Could not load this schema catalog.');}
  return snapshot();
 }
 function rows(){
  const known=savedRows().filter(row=>!removed.has(row.id)).map(row=>drafts.get(row.id)||{
   profile:row.profile,revision:row.revision,engine:legacyProvider(row),created:false,dirty:false,
   scope:row.scope||'project',
   hasSavedPassword:row.hasSavedPassword,hasAvailablePassword:row.hasAvailablePassword===true,
   passwordPolicy:row.passwordPolicy||(row.hasSavedPassword?'forever':'never'),
   driverStatus:row.driverStatus,test:null,problems:[]});
  return known.concat([...drafts.values()].filter(row=>row.created&&!removed.has(row.profile.id)));
 }
 function pendingSessionModeChanges(){
  return [...drafts.values()].flatMap(row=>{
   if(!row.dirty||row.created||!['mysql','mariadb','mysql-family'].includes(row.engine))return [];
   const saved=existing(row.profile.id);
   if(!saved||saved.profile.sessionControl===row.profile.sessionControl||
      !isConnected(row.profile.id)&&!database?.hasProfileConsole?.(row.profile.id))return [];
   return [{id:row.profile.id,name:row.profile.name,
    from:saved.profile.sessionControl||'legacy',to:row.profile.sessionControl||'legacy'}];
  });
 }
 /** Whether something keeps the passwords of an engine, so that its Save box has more to offer than Never. */
 const storesPasswords=engine=>['mysql','mariadb','mysql-family','postgresql'].includes(engine)||registry.get(engine)?.storesPasswords===true;
 const newPolicy=engine=>!registry.dedicated(engine)||registry.get(engine).storesPasswords===true?'forever':'never';
 /** Whether what was typed as the password of one of these two sources may also go to the other. */
 const sameTarget=(engine,left,right)=>registry.dedicated(engine)?registry.get(engine).sameTarget?.(left,right)===true:
  left.provider===right.provider&&sameCredentialTarget(left,right);
 function assertPolicy(engine,policy){
  if(policy!=='never'&&!storesPasswords(engine))
   throw dialogFail((passwordless[engine]||`${engineNames[engine]||engine} passwords are not stored by this dialog.`)+' Choose Never.');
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
 /** The name of a new data source: the next one with the same name gets a number behind it, and a `copy` always has one. */
 function freeName(name,copy){
  const taken=new Set(rows().map(row=>row.profile.name.toLocaleLowerCase()));
  let free=copy?'':name;
  for(let number=copy||2;!free||taken.has(free.toLocaleLowerCase());number++){
   const ending=` [${number}]`;
   free=name.slice(0,120-ending.length).replace(/[\uD800-\uDBFF]$/u,'').trimEnd()+ending;
  }
  return free;
 }
 function addNew(provider){
  const id=randomUUID(),profile=newProfile(provider,id);
  profile.name=freeName(profile.name);
  drafts.set(id,{profile,engine:provider.dialogAdapter,created:true,dirty:true,
   passwordPolicy:newPolicy(provider.dialogAdapter),hasSavedPassword:false,test:null,problems:[]});
  engineLabels.set(id,provider.dialogAdapter);selected=id;
 }
 function duplicateCurrent(){
  assertTrusted();
  const source=current();if(!source)throw Error('Select a data source to duplicate.');
  if(rows().length>=32)throw Error('At most 32 data sources are supported.');
  const suffix=/^(.*) \[(\d{1,4})\]$/.exec(source.profile.name);
  const name=freeName(suffix?.[1]||source.profile.name,suffix?Math.max(2,Number(suffix[2])+1):2),id=randomUUID();
  const profile={...clone(source.profile),id,name};
  if(['mysql','mariadb','mysql-family'].includes(source.engine)&&!profile.sessionControl)
   profile.sessionControl='single-shared';
  const saved=existing(source.profile.id);
  const duplicateFrom=!registry.dedicated(source.engine)||typeof registry.get(source.engine).duplicate==='function'
   ?(saved?{id:saved.id,revision:saved.revision}:source.duplicateFrom):null;
  const row={profile,engine:source.engine,created:true,dirty:true,
   scope:source.scope||'project',
   passwordPolicy:duplicateFrom||storesPasswords(source.engine)?source.passwordPolicy:'never',hasSavedPassword:false,
   hasAvailablePassword:duplicateFrom&&source.hasAvailablePassword===true,
   duplicateFrom,test:null,problems:[]};
  drafts.set(id,row);engineLabels.set(id,engineLabels.get(source.profile.id)||source.engine||'mysql-family');
  const options=optionsFor(source);if(options&&!sameOptions(options,defaultOptions))optionDrafts.set(id,{...options});
  if(takesScope(source)&&scopeDirty([id,scopeFor(source)]))scopeDrafts.set(id,clone(scopeFor(source)));
  networkPage.duplicate(source,id);
  selected=id;section='Data Sources';tab='General';return snapshot();
 }
 function displayProfile(row){
  const profile=clone(row.profile);
  if(row.engine==='dynamodb-local'){
   try{profile.jdbcUrl=dynamoDbLocalUrl(profile);}catch{profile.jdbcUrl='';}
   return profile;
  }
  if(row.engine==='sqlite'||row.engine==='duckdb'||row.engine==='custom-jdbc')return profile;
  if(row.engine==='derby'){
   // The page shows the URL before the driver is chosen, which the route itself asks for.
   profile.jdbcUrl=profile.connectionType==='embedded'?(profile.path?'jdbc:derby:'+profile.path.replaceAll('\\','/'):''):
    `jdbc:derby://${profile.host||'localhost'}:${profile.port||1527}/${profile.database||''}`;
   return profile;
  }
  if(row.engine==='sqlserver'){
   try{profile.jdbcUrl=sqlServerJdbcUrl(profile);}catch{profile.jdbcUrl='';}
   return profile;
  }
  if(row.engine==='localdb'){
   profile.jdbcUrl=localDbUrlTemplate(profile);
   return profile;
  }
  if(row.engine==='oracle'){
   try{profile.jdbcUrl=oracleJdbcEndpoint(profile);}catch{profile.jdbcUrl='';}
   return profile;
  }
  if(row.engine==='h2'){
   try{profile.jdbcUrl=h2JdbcUrl(profile);}catch{profile.jdbcUrl=profile.jdbcUrl||'';}
   return profile;
  }
  if(row.engine==='hsqldb'){
   try{profile.jdbcUrl=hsqldbJdbcUrl(profile);}catch{profile.jdbcUrl='';}
   return profile;
  }
  if(row.engine==='cockroach'){
   try{profile.jdbcUrl=cockroachJdbcUrl(profile);}catch{profile.jdbcUrl='';}
   return profile;
  }
  if(row.engine==='firebird'){
   try{profile.jdbcUrl=firebirdJdbcUrl(profile);}catch{profile.jdbcUrl='';}
   return profile;
  }
  if(row.engine==='clickhouse'){
   try{profile.jdbcUrl=clickhouseJdbcUrl(profile);}catch{profile.jdbcUrl='';}
   return profile;
  }
  if(row.engine==='postgresql'){
   profile.connectionType=profile.connectionType==='url-only'?'url-only':'default';
   if(profile.connectionType==='default'){
    try{profile.jdbcUrl=postgresJdbcEndpointUrl(profile);}catch{profile.jdbcUrl='';}
   }
  }else{
   profile.provider=profile.provider||(row.engine==='mariadb'?'mariadb':row.engine==='mysql'?'mysql':'mysql-family');
   profile.connectionType=profile.connectionType||(profile.transport?'unix-socket':'default');
   profile.authMode=profile.auth?.kind==='password-free'?'no-auth':profile.auth?'advanced':'user-password';
   profile.socketPath=profile.transport?.kind==='named-pipe'
    ?'\\\\.\\pipe\\'+(profile.transport.address||''):profile.transport?.address||'';
   if(profile.connectionType==='default'&&profile.provider!=='mysql-family'){
    try{profile.jdbcUrl=mysqlJdbcEndpointUrl(profile);}catch{profile.jdbcUrl='';}
   }
  }
  return profile;
 }
 /** What the page says about a connection to another computer. */
 function protectionOf(row){
  const protection=connectionProtection(row.engine,row.engine==='h2'?{host:h2Host(row.profile)}:row.profile,networkPage.takes(row)?networkPage.settingsOf(row):undefined);
  return protection?{protection}:{};
 }
 /** The fields that the options of a PostgreSQL URL decide: they are edited there. */
 function urlFieldsOf(row){
  if(row.engine!=='postgresql'||row.profile.connectionType!=='url-only')return {};
  try{return {urlFields:Object.keys(postgresUrlValues(row.profile.jdbcUrl)).filter(key=>['schema','postgresqlTls','ca'].includes(key))};}catch{return {};}
 }
 // What the fields of the page make of the URL while they are typed. The draft stays as it is; fields that make no URL give none.
 function calculatedUrl(values){
  const row=current(),profile={...row?.profile};
  for(const key of urlParts)if(['string','number'].includes(typeof values?.[key])&&String(values[key]).length<=4096)profile[key]=values[key];
  // Of a SQLite file the page itself makes the URL.
  if(row?.engine==='sqlite')return 'jdbc:sqlite:'+(profile.file||'');
  return row?displayProfile({engine:row.engine,profile}).jdbcUrl||'':'';
 }
 function snapshot(){
  assertOpen();
  const chosen=current(),keepsPassword=!!chosen&&storesPasswords(chosen.engine)&&!chosen.profile.auth&&chosen.profile.authMode!=='no-auth';
  return {
   section,tab,selectedId:selected,driverId,selectedDriverId,selectedTemplateId,
   canBack:backRoutes.some(routeAvailable),canForward:forwardRoutes.some(routeAvailable),
   clouds:[],ddlMappings:[],
   sectionAvailability:section==='Clouds'?{canAdd:false,reason:'Cloud data sources are not yet supported in this dialog.'}:
    section==='DDL Mappings'?{canAdd:false,reason:'DDL mappings are not yet supported in this dialog.'}:null,
   clipboardImport:!!clipboardProfile && selected === clipboardProfileId && chosen?.created===true,
   restricted:!isTrusted(),busy,appliedChanges,
   customJdbcRouteAvailable:Boolean(driverAdapter&&customJdbcAdapter),
   lastApply:lastApply?clone(lastApply):null,
   pendingConnection:pendingConnection?clone(pendingConnection):null,
   dataSources:rows().map(row=>({id:row.profile.id,name:row.profile.name,
    scope:row.scope||'project',
    engine:engineLabels.get(row.profile.id)||row.engine||row.profile.provider||'mysql-family',created:row.created,
    dirty:row.dirty||optionDrafts.has(row.profile.id)&&optionsDirty([row.profile.id,optionDrafts.get(row.profile.id)])||scopeDrafts.has(row.profile.id)&&scopeDirty([row.profile.id,scopeDrafts.get(row.profile.id)]),hasSavedPassword:row.hasSavedPassword===true,
    ...(row.engine==='custom-jdbc'&&storesPasswords(row.engine)&&{keepsPassword:true}),
    pendingRemoval:false,...(row.driverStatus&&{driverStatus:row.driverStatus})})),
   drivers:providers.map(provider=>provider.name==='PostgreSQL'&&!jdbcAdapter||
     provider.name==='SQLite'&&!sqliteAdapter||provider.name==='DuckDB'&&!duckDbAdapter||
    provider.name==='Microsoft SQL Server'&&!sqlServerAdapter||
    provider.name==='Microsoft SQL Server LocalDB'&&!localDbAdapter||
     provider.name==='Oracle'&&!oracleAdapter||provider.name==='H2'&&!h2Adapter||
     provider.name==='HSQLDB'&&!hsqldbAdapter||provider.name==='CockroachDB'&&!cockroachAdapter
     ||provider.name==='Firebird'&&!firebirdAdapter||provider.name==='ClickHouse'&&!clickhouseAdapter||
     provider.name==='Amazon DynamoDB'&&!dynamoDbLocalAdapter
    ?{...provider,dialogAdapter:null,rocketbrainDialogStatus:'separate-flow'}:
    userJdbcEntryAvailable(provider,driverAdapter,customJdbcAdapter)
    ?{...provider,rocketbrainDialogStatus:'user-jdbc-entry'}:provider),
   customDrivers:customDriverRows().map(row=>({id:row.profile.id,name:row.profile.name,
    created:row.created,dirty:row.dirty,pendingRemoval:false})),
   templates:templateRows().map(row=>({id:row.id,name:row.name,engine:row.engine,
    created:templateDrafts.has(row.id)&&!templateAdapter?.list().some(saved=>saved.id===row.id)})),
   selectedTemplate:currentTemplate()?clone(currentTemplate()):null,
   selectedDriver:currentDriver()?{profile:clone(currentDriver().profile),
    revision:currentDriver().revision??null,created:currentDriver().created,
    selectedVersion:currentDriver().selectedVersion??null,
    versions:clone(currentDriver().versions||[]),
    test:currentDriver().test?clone(currentDriver().test):null}:null,
   passwordPolicies:[
    {id:'never',enabled:true},
    {id:'untilRestart',enabled:keepsPassword},
    {id:'forSession',enabled:keepsPassword},
    {id:'forever',enabled:keepsPassword}
   ],
   schemaSelection:schemaSelection(),schemaScope:schemaScope(chosen),introspectionLevel:introspectionLevel(chosen),
   selected:chosen?{profile:displayProfile(chosen),revision:chosen.revision??null,
    scope:chosen.scope||'project',
    engine:engineLabels.get(chosen.profile.id)||chosen.engine||chosen.profile.provider||'mysql-family',
    passwordPolicy:chosen.passwordPolicy,hasSavedPassword:chosen.hasSavedPassword===true,
    hasAvailablePassword:chosen.hasAvailablePassword===true,
    ...protectionOf(chosen),...urlFieldsOf(chosen),...(networkPage.takes(chosen)&&{network:networkPage.view(chosen,displayProfile(chosen).jdbcUrl,urlFieldsOf(chosen).urlFields)}),
    ...(takesOptions(chosen)&&{options:{...optionsFor(chosen)},optionTraits:{timeZone:hasTimeZone(chosen.engine),isolation:chosen.engine!=='sqlite'}}),
    ...(chosen.driverStatus&&{driverStatus:chosen.driverStatus}),
    ...(chosen.rebindDriver&&{rebindDriver:true}),
    test:chosen.test?clone(chosen.test):null,problems:clone(chosen.problems)}:null,
   pendingRemovals:[...removed.keys()],pendingTemplateRemovals:[...templateRemovals.keys()],problem:dialogProblem,
   pendingSessionModeChanges:pendingSessionModeChanges(),
   actions:{test:!!(section==='Drivers'?currentDriver():section==='Data Sources'?chosen:null)&&
     chosen?.engine!=='localdb'&&!busy&&isTrusted(),
    saveTemplate:section==='Data Sources'&&!!chosen&&chosen.engine!=='mysql-family'&&chosen.engine!=='localdb'&&
     !!templateAdapter&&!busy&&isTrusted(),apply:!busy&&isTrusted()&&
    ![...drafts.values()].some(row=>row.engine==='localdb')&&
    (Boolean(pendingConnection)||removed.size>0||driverRemovals.size>0||templateRemovals.size>0||templateDrafts.size>0||
     [...schemaDrafts.values()].some(schemaDirty)||[...levelDrafts].some(levelDirty)||[...optionDrafts].some(optionsDirty)||[...scopeDrafts].some(scopeDirty)||
     [...drafts.values(),...driverDrafts.values()].some(row=>row.dirty)),
    ok:!busy&&isTrusted()&&chosen?.engine!=='localdb',cancel:!busy}
  };
 }
 function problem(error,kind){
  // The process of the consoles hands on what the engine said; the workers of jdbc.js keep it aside for the window.
  const message=/^ROCKETBRAIN_JDBC(?:_|$)/u.test(error?.code||'')?safeJdbcError(error):
   engineSentenceOf(driverDetails(error))||
   (['ROCKETBRAIN_PROFILE','ROCKETBRAIN_DIALOG','ROCKETBRAIN_SSH','ROCKETBRAIN_SOURCE_NETWORK','ROCKETBRAIN_CONNECTION_SECURITY','ROCKETBRAIN_POSTGRESQL','ROCKETBRAIN_MYSQL_JDBC','ROCKETBRAIN_LOCAL_TRANSPORT','ROCKETBRAIN_DYNAMODB_LOCAL','ROCKETBRAIN_DATABASE_PROCESS'].includes(error?.code)||
   /^ROCKETBRAIN_(?:SQLITE|DUCKDB|SQLSERVER|ORACLE|CLICKHOUSE|H2|HSQLDB|DERBY|FIREBIRD|COCKROACH|LOCALDB)_[A-Z_]+$/.test(error?.code||'')
    ?String(error.message).slice(0,500):
    'The data source operation failed. Review the connection settings and try again.');
  return {kind,message};
 }
 async function perform(request){
  assertOpen();
  if(!request||typeof request!=='object'||Array.isArray(request))throw Error('Choose a dialog action.');
  const {action}=request;
  if(action==='snapshot')return snapshot();
  if(action==='calculateUrl')return {jdbcUrl:calculatedUrl(request.values)};
  if(action==='cancel'){
   if(busy)throw Error('Wait for the current data source operation.');
   drafts.clear();removed.clear();engineLabels.clear();driverDrafts.clear();driverRemovals.clear();
   templateDrafts.clear();templateRemovals.clear();schemaDrafts.clear();schemaIssues.clear();levelDrafts.clear();optionDrafts.clear();scopeDrafts.clear();networkPage.clear();
   pendingConnection=null;closed=true;
   return {closed:true,applied:appliedChanges>0};
  }
  if(busy)throw Error('Wait for the current data source operation.');
  assertTrusted();
  dialogProblem=null;
  if(action==='back')return travel(backRoutes,forwardRoutes);
  if(action==='forward')return travel(forwardRoutes,backRoutes);
  if(action==='section'){
   if(!['Data Sources','Drivers','Data Source Templates','Clouds','DDL Mappings'].includes(request.value))
    throw Error('Select Data Sources, Data Source Templates, Clouds, Drivers or DDL Mappings.');
   if(section!==request.value)clearRoutes();
   section=request.value;
   if(section==='Data Source Templates'){
    selectedTemplateId=templateRows().some(row=>row.id===selectedTemplateId)?selectedTemplateId:
     templateRows()[0]?.id||null;
    tab='General';
   }
   return snapshot();
  }
  if((section==='Clouds'||section==='DDL Mappings')&&!['apply','ok'].includes(action))
   throw dialogFail(section==='Clouds'?'Cloud data sources are not yet supported in this dialog.':
    'DDL mappings are not yet supported in this dialog.');
  if(action==='templateSave'){
   if(section!=='Data Sources'||!templateAdapter)throw dialogFail('Select a data source to save as a template.');
   const source=current();
   if(!source||source.engine==='mysql-family')
    throw dialogFail('Choose a supported data source with a specific driver first.');
   const template=templateAdapter.prepare({name:request.name,engine:source.engine,profile:source.profile});
   if(templateRows().some(row=>row.name.toLocaleLowerCase()===template.name.toLocaleLowerCase()))
    throw dialogFail('Choose a distinct template name.');
   templateDrafts.set(template.id,template);
   selectedTemplateId=template.id;section='Data Source Templates';tab='General';return snapshot();
  }
  if(action==='templateSelect'){
   if(!templateRows().some(row=>row.id===request.id))
    throw dialogFail('The selected data source template no longer exists.');
   selectedTemplateId=request.id;section='Data Source Templates';tab='General';return snapshot();
  }
  if(action==='templateRemove'){
   const chosen=currentTemplate();if(!chosen)throw dialogFail('Select a data source template first.');
   if(templateDrafts.has(chosen.id))templateDrafts.delete(chosen.id);
   else templateRemovals.set(chosen.id,chosen.revision);
   selectedTemplateId=templateRows()[0]?.id||null;return snapshot();
  }
  if(action==='templateCreateSource'){
   const template=currentTemplate();if(!template)throw dialogFail('Select a data source template first.');
   if(rows().length>=32)throw dialogFail('At most 32 data sources are supported.');
   const provider=providerFor(template.engine);
   if(template.engine==='custom-jdbc'){
    if(!customJdbcAdapter||!driverAdapter?.list().some(row=>row.id===template.profile.driverId))
     throw dialogFail('The approved JDBC driver for this template is unavailable.');
   }else if(!provider?.dialogAdapter||
    provider.dialogAdapter==='postgresql'&&!jdbcAdapter||
    provider.dialogAdapter==='sqlite'&&!sqliteAdapter||
    provider.dialogAdapter==='duckdb'&&!duckDbAdapter||
    provider.dialogAdapter==='sqlserver'&&!sqlServerAdapter||
    provider.dialogAdapter==='localdb'&&!localDbAdapter||
    provider.dialogAdapter==='oracle'&&!oracleAdapter||
    provider.dialogAdapter==='h2'&&!h2Adapter||
    provider.dialogAdapter==='hsqldb'&&!hsqldbAdapter||
    provider.dialogAdapter==='cockroach'&&!cockroachAdapter||
    provider.dialogAdapter==='firebird'&&!firebirdAdapter||
    provider.dialogAdapter==='clickhouse'&&!clickhouseAdapter||
    provider.dialogAdapter==='dynamodb-local'&&!dynamoDbLocalAdapter)
    throw dialogFail('The database driver for this template is unavailable.');
   const id=randomUUID(),engine=template.engine;
   const baseline=engine==='custom-jdbc'?{id,name:template.name,driverId:template.profile.driverId,
    jdbcUrl:'',user:''}:newProfile(provider,id);
   if((engine==='mysql'||engine==='mariadb')&&template.profile.transport){
    delete baseline.host;delete baseline.port;
   }
   const profile={...baseline,...clone(template.profile),id,name:freeName(template.name)};
   if(!['sqlite','duckdb'].includes(engine))profile.user='';
   // The template keeps the URL, and not what the pages show of its options.
   if(engine==='postgresql'&&profile.connectionType==='url-only')try{Object.assign(profile,postgresUrlValues(profile.jdbcUrl));}catch{}
   const row={profile,engine,created:true,dirty:true,passwordPolicy:'never',
    hasSavedPassword:false,hasAvailablePassword:false,test:null,problems:[]};
   drafts.set(id,row);engineLabels.set(id,engine);selected=id;
   section='Data Sources';tab='General';return snapshot();
  }
  if(action==='tab'){
   if(!tabs.includes(request.value))throw Error('Select a data source settings tab.');
   tab=request.value;return tab==='Schemas'?loadSchemas():snapshot();
  }
  if(action==='select'){
   if(!entry(request.id))throw Error('The selected data source no longer exists.');
   if(section!=='Data Sources'||selected!==request.id)clearRoutes();
   selected=request.id;section='Data Sources';return tab==='Schemas'?loadSchemas():snapshot();
  }
  if(action==='introspectionLevel'){
   const row=current();if(section!=='Data Sources'||introspectionLevel(row)===null||![0,1,2,3].includes(request.level))throw dialogFail('Choose an introspection level for a MySQL or MariaDB data source.');
   levelDrafts.set(row.profile.id,request.level);return snapshot();
  }
  if(action==='schemaSelect'){
   try{
    const row=current(),draft=row&&schemaDrafts.get(row.profile.id);
    if(section!=='Data Sources'||tab!=='Schemas'||!draft)
     throw dialogFail('Open Schemas for a connected MySQL or MariaDB data source.');
    assertSchemaBinding(draft);
    if(typeof request.name!=='string'||!draft.names.includes(request.name)||typeof request.checked!=='boolean')
     throw dialogFail('Choose a visible schema from this data source.');
    const chosen=new Set(draft.selected);
    if(request.checked)chosen.add(request.name);else chosen.delete(request.name);
    if(chosen.size>16)throw dialogFail('Choose up to 16 visible schemas.');
    draft.selected=draft.names.filter(name=>chosen.has(name));
   }catch(error){dialogProblem=problem(error,'save');}
   return snapshot();
  }
  if(action==='driver'){
   const provider=providerFor(request.id);
   if(!provider)throw Error('Choose a documented database driver.');
   if(section==='Data Sources'&&current()){
    pushRoute(backRoutes,route());forwardRoutes.length=0;
   }else if(section!=='Drivers')clearRoutes();
   driverId=provider.id;selectedDriverId=null;section='Drivers';tab='General';return snapshot();
  }
  if(action==='driverAdd'){
   if(!driverAdapter)throw dialogFail('Custom JDBC drivers are unavailable in this workspace.');
   if(customDriverRows().length>=20)throw dialogFail('At most 20 custom JDBC drivers are supported.');
   const id=randomUUID();
   const provider=providerFor(driverId);
   const name=userJdbcEntryAvailable(provider,driverAdapter,customJdbcAdapter)
    ?provider.name:'User Driver';
   driverDrafts.set(id,{profile:{id,name,driverClass:'',jar:'',
    libraries:[],urlTemplate:'',user:''},revision:null,created:true,dirty:true,test:null,
    selectedVersion:null,versions:[]});
   selectedDriverId=id;driverId=null;section='Drivers';tab='General';return snapshot();
  }
  if(action==='driverSelect'){
   if(!customDriverRows().some(row=>row.profile.id===request.id))
    throw dialogFail('The selected custom JDBC driver no longer exists.');
   if(section==='Data Sources'&&current()){
    pushRoute(backRoutes,route());forwardRoutes.length=0;
   }else if(section!=='Drivers')clearRoutes();
   selectedDriverId=request.id;driverId=null;section='Drivers';tab='General';return snapshot();
  }
  if(action==='driverDuplicate'){
   const row=currentDriver();if(!row)throw dialogFail('Select a custom JDBC driver first.');
   if(customDriverRows().length>=20)throw dialogFail('At most 20 custom JDBC drivers are supported.');
   const existingNames=new Set(customDriverRows().map(item=>item.profile.name.toLowerCase()));
   let number=2,name;
   do {const suffix=' ('+(number++)+')';name=row.profile.name.slice(0,80-suffix.length)+suffix;}
   while(existingNames.has(name.toLowerCase()));
   const id=randomUUID();
   driverDrafts.set(id,{profile:{...clone(row.profile),id,name},revision:null,created:true,dirty:true,test:null,
    selectedVersion:null,versions:[]});
   selectedDriverId=id;driverId=null;section='Drivers';tab='General';return snapshot();
  }
  if(action==='driverSelectVersion'){
   const row=currentDriver();
   if(!row||row.created)throw dialogFail('Select a saved custom JDBC driver first.');
   const version=row.versions?.find(item=>item.id===request.versionId);
   if(!version)throw dialogFail('Choose an approved JDBC driver version.');
   if(!driverDrafts.has(row.profile.id))driverDrafts.set(row.profile.id,{...row,profile:clone(row.profile)});
   const draft=driverDrafts.get(row.profile.id);
   draft.selectedVersion=version.id;
   Object.assign(draft.profile,{driverClass:version.driverClass,jar:version.jar,
    libraries:clone(version.libraries)});
   const saved=driverAdapter.list().find(item=>item.id===row.profile.id);
   draft.dirty=JSON.stringify(draft.profile)!==JSON.stringify(saved.profile)||
    draft.selectedVersion!==saved.selectedVersion;
   draft.test=null;
   if(!draft.dirty)driverDrafts.delete(row.profile.id);
   return snapshot();
  }
  if(action==='driverResetChanges'){
   const row=currentDriver();if(!row)throw dialogFail('Select a custom JDBC driver first.');
   driverDrafts.delete(row.profile.id);
   if(row.created)selectedDriverId=customDriverRows()[0]?.profile.id||null;
   return snapshot();
  }
  if(action==='driverEdit'){
   if(!request.values||typeof request.values!=='object'||Array.isArray(request.values)||
      Object.keys(request.values).some(key=>!['name','driverClass','jar','libraries','urlTemplate','user'].includes(key))||
      JSON.stringify(request.values).length>16384)throw dialogFail('The custom JDBC driver edit contains unsupported fields.');
   const row=currentDriver();if(!row)throw dialogFail('Select a custom JDBC driver first.');
   if(!driverDrafts.has(row.profile.id))driverDrafts.set(row.profile.id,{...row,profile:clone(row.profile)});
   const draft=driverDrafts.get(row.profile.id);
   Object.assign(draft.profile,clone(request.values));draft.dirty=true;draft.test=null;
   return snapshot();
  }
  if(action==='driverRemove'){
   const row=currentDriver();if(!row)throw dialogFail('Select a custom JDBC driver first.');
   if(row.created)driverDrafts.delete(row.profile.id);
   else{driverRemovals.set(row.profile.id,row.revision);driverDrafts.delete(row.profile.id);}
   selectedDriverId=customDriverRows()[0]?.profile.id||null;return snapshot();
  }
  if(action==='driverTest'){
   const row=currentDriver();if(!row||!driverAdapter)throw dialogFail('Select a custom JDBC driver first.');
   if(!driverDrafts.has(row.profile.id))driverDrafts.set(row.profile.id,{...row,profile:clone(row.profile)});
   busy=true;
   try{
    const result=await driverAdapter.test({profile:row.profile,url:request.url,
     user:request.user,password:request.password,signal:request.signal});
    if(!isTrusted())throw dialogFail('Trust changed while testing the driver.');
    const writable=driverDrafts.get(row.profile.id)||row;
    writable.test={ok:true,database:result.database,serverVersion:result.serverVersion,
     product:result.product,objects:result.objects};
   }catch(error){
    const writable=driverDrafts.get(row.profile.id)||row;
    const diagnostics=connectionTestDiagnostics(error,'custom-jdbc',null,request.url);
    writable.test={ok:false,diagnostics,problem:{kind:'connection',message:diagnostics.message}};
   }finally{busy=false;}
   return snapshot();
  }
  if(action==='addCustomSource'){
   if(!customJdbcAdapter||!driverAdapter)throw dialogFail('Custom JDBC data sources are unavailable.');
   if(rows().length>=32)throw dialogFail('At most 32 data sources are supported.');
   const driver=driverAdapter.list().find(row=>row.id===(request.driverId||selectedDriverId));
   if(!driver)throw dialogFail('Save and select an approved custom JDBC driver first.');
   const id=randomUUID();
   const row={profile:{id,name:freeName('New '+driver.profile.name+' Data Source'),driverId:driver.id,
    jdbcUrl:driver.profile.urlTemplate||'',user:driver.profile.user||''},
    engine:'custom-jdbc',created:true,dirty:true,passwordPolicy:newPolicy('custom-jdbc'),
    hasSavedPassword:false,test:null,problems:[]};
   drafts.set(id,row);engineLabels.set(id,'custom-jdbc');selected=id;
   section='Data Sources';tab='General';return snapshot();
  }
  if(action==='rebindCustomSource'){
   const row=current();
   if(row?.engine!=='custom-jdbc'||row.created)
    throw dialogFail('Select a saved custom JDBC data source first.');
   if(!driverAdapter?.list().some(driver=>driver.id===row.profile.driverId))
    throw dialogFail('The approved JDBC driver is missing. Choose another driver.');
   const draft=editableEntry();draft.rebindDriver=true;draft.dirty=true;
   draft.rebindProof=null;draft.test=null;draft.problems=[];return snapshot();
  }
  if(action==='add'){
   const provider=providerFor(request.provider||request.engine);
   if(!provider)throw Error('Choose a documented database provider.');
    if(!provider.dialogAdapter||!registry.has(provider.dialogAdapter)){
    section='Drivers';driverId=provider.id;
    dialogProblem=userJdbcEntryAvailable(provider,driverAdapter,customJdbcAdapter)
     ?null:providerProblem(provider);
    return snapshot();
   }
   if(rows().length>=32)throw Error('At most 32 data sources are supported.');
   addNew(provider);section='Data Sources';tab='General';return snapshot();
  }
  if(action==='edit'&&request.values&&typeof request.values==='object'&&Object.hasOwn(request.values,'options')){
   const {options,...others}=request.values,row=current();
   if(section!=='Data Sources'||!takesOptions(row))throw dialogFail('This data source has no connection options.');
   const next=changedOptions(optionsFor(row),options);
   if(next.timeZone&&!hasTimeZone(row.engine))throw dialogFail('The time zone of this data source cannot be chosen.');
   optionDrafts.set(row.profile.id,next);
   if(!Object.keys(others).length)return snapshot();
   request={...request,values:others};
  }
  if(action==='edit'&&request.values&&typeof request.values==='object'&&Object.hasOwn(request.values,'schemaScope')){
   const {schemaScope:scope,...others}=request.values,row=current();
   if(section!=='Data Sources'||!takesScope(row))throw dialogFail('The schemas of this data source cannot be chosen here.');
   const why=schemaScopes.whyNot(scope);if(why)throw dialogFail(why);
   scopeDrafts.set(row.profile.id,schemaScopes.normal(scope));
   if(!Object.keys(others).length)return snapshot();
   request={...request,values:others};
  }
  if(action==='edit'&&request.values&&typeof request.values==='object'&&Object.hasOwn(request.values,'network')){
   const {network,...others}=request.values,pendingSchema=schemaDrafts.get(current()?.profile.id);
   if(section!=='Data Sources'||!networkPage.takes(current()))throw dialogFail('This data source has no SSH and SSL settings.');
   if(pendingSchema&&schemaDirty(pendingSchema))throw dialogFail('Apply the schema selection before editing this data source.');
   // The fields that came along are first: a host of another computer decides what no SSL means.
   if(Object.keys(others).length)await perform({...request,values:others});
   if(pendingSchema)schemaDrafts.delete(pendingSchema.sourceId);
   const row=editableEntry();
   Object.assign(row.profile,networkPage.edit(row,network));
   row.dirty=true;row.test=null;row.problems=[];
   if(row.engine==='custom-jdbc')row.rebindProof=null;
   return snapshot();
  }
  if(action==='edit'){
   const pendingSchema=schemaDrafts.get(current()?.profile.id);
   if(pendingSchema&&schemaDirty(pendingSchema))
    throw dialogFail('Apply the schema selection before editing this data source.');
   if(pendingSchema)schemaDrafts.delete(pendingSchema.sourceId);
   if(!request.values||typeof request.values!=='object'||Array.isArray(request.values)||
      Object.keys(request.values).some(key=>!(current()?.engine==='postgresql'?postgresEditable:
      current()?.engine==='sqlite'?sqliteEditable:
      current()?.engine==='duckdb'?duckDbEditable:
      current()?.engine==='sqlserver'?sqlServerEditable:
      current()?.engine==='localdb'?localDbEditable:
      current()?.engine==='oracle'?oracleEditable:
      current()?.engine==='h2'?h2Editable:
      current()?.engine==='hsqldb'?hsqldbEditable:
       current()?.engine==='derby'?derbyEditable:
       current()?.engine==='cockroach'?cockroachEditable:
       current()?.engine==='firebird'?firebirdEditable:
       current()?.engine==='clickhouse'?clickhouseEditable:
       current()?.engine==='dynamodb-local'?dynamoDbLocalEditable:
      current()?.engine==='custom-jdbc'?customJdbcEditable:editable).has(key))||
      JSON.stringify(request.values).length>16384)throw Error('The data source edit contains unsupported or oversized fields.');
   const row=editableEntry(),values=clone(request.values);
   if(Object.hasOwn(values,'declaredServerVersion')){
    const version=normalizeDeclaredServerVersion(values.declaredServerVersion);
    if(Object.keys(values).length===1){
     if(row.profile.declaredServerVersion!==version){
      const onlyVersionWasDirty=declaredVersionOnly(row);
      if(version===undefined)delete row.profile.declaredServerVersion;
      else row.profile.declaredServerVersion=version;
      row.dirty=!onlyVersionWasDirty||existing(row.profile.id).profile.declaredServerVersion!==version;
     }
     return snapshot();
    }
    values.declaredServerVersion=version;
   }
   let clearComment=false;
   if(Object.hasOwn(values,'comment')){
    values.comment=normalizeProfileComment(values.comment);
    if(!values.comment){delete values.comment;clearComment=true;}
   }
   if(row.engine==='postgresql'){
    const connectionType=values.connectionType??row.profile.connectionType??'default';
    if(!['default','url-only'].includes(connectionType))throw dialogFail('Choose default or URL only PostgreSQL connection type.');
    const urlEdited=Object.hasOwn(values,'jdbcUrl');
    if(connectionType==='url-only'){
     if(['host','port','database'].some(key=>Object.hasOwn(values,key)))
      throw dialogFail('Edit the PostgreSQL JDBC URL instead of Host, Port or Database in URL only mode.');
     if(!urlEdited&&row.profile.connectionType!=='url-only')values.jdbcUrl=postgresJdbcEndpointUrl(row.profile);
     else{
      const decided=postgresUrlValues(values.jdbcUrl??row.profile.jdbcUrl),other=['schema','postgresqlTls','ca'].find(key=>
       Object.hasOwn(values,key)&&Object.hasOwn(decided,key)&&values[key]!==decided[key]);
      if(other)throw dialogFail(`The PostgreSQL JDBC URL has the option ${{schema:'currentSchema',postgresqlTls:'sslmode',ca:'sslrootcert'}[other]}. Edit it there.`);
      Object.assign(values,decided);
     }
    }else{
     if(urlEdited)throw dialogFail('The default PostgreSQL JDBC URL is computed from Host, Port and Database.');
     const lost=row.profile.connectionType==='url-only'?postgresUrlExtras(row.profile.jdbcUrl):[];
     if(lost.length)throw dialogFail(`Only URL only keeps ${lost.join(', ')}. Remove ${lost.length>1?'these options':'this option'} from the URL first.`);
    }
    values.connectionType=connectionType;
   }
   if(Object.hasOwn(values,'trustServerCertificate')&&typeof values.trustServerCertificate!=='boolean')
    throw dialogFail('Choose whether to trust the certificate of the server.');
   if(row.engine==='sqlite'&&Object.hasOwn(values,'connectionType')&&values.connectionType!=='default')
    throw dialogFail('Only an existing SQLite file in default connection mode is supported.');
   if(row.engine==='duckdb'){
    const next=values.connectionType??row.profile.connectionType??'default';
    if(!['default','in-memory','url-only'].includes(next))
     throw dialogFail('Choose default, In-memory or URL only DuckDB connection type.');
    if(next==='url-only'){
     if(Object.hasOwn(values,'file'))throw dialogFail('Edit the DuckDB URL instead of File in URL only mode.');
     if(row.profile.connectionType!=='url-only'&&!Object.hasOwn(values,'jdbcUrl'))
      values.jdbcUrl=row.profile.file&&row.profile.file!==':memory:'?'jdbc:duckdb:'+row.profile.file:'jdbc:duckdb:';
    }else if(Object.hasOwn(values,'jdbcUrl'))
     throw dialogFail('Choose URL only before editing the DuckDB URL.');
    if(next==='in-memory'){
     if(Object.hasOwn(values,'file'))throw dialogFail('In-memory DuckDB does not use a file.');
     values.file=':memory:';
    }else if(next==='default'&&row.profile.file===':memory:'&&!Object.hasOwn(values,'file'))values.file='';
   }
   if(row.engine==='sqlserver'&&Object.hasOwn(values,'connectionType')&&values.connectionType!=='default')
    throw dialogFail('Only default SQL Server connection mode is supported.');
   if(row.engine==='localdb'){
    const next=values.connectionType??row.profile.connectionType;
    if(!['default','url-only'].includes(next))throw dialogFail('Choose default or URL only LocalDB connection type.');
    if(next==='url-only'&&['instance','database'].some(key=>Object.hasOwn(values,key)))
     throw dialogFail('Edit the URL instead of Instance or Database in URL only mode.');
    if(next==='default'&&Object.hasOwn(values,'jdbcUrl'))
     throw dialogFail('Choose URL only before editing a LocalDB URL.');
    if(Object.hasOwn(values,'connectionType')&&next==='url-only'&&row.profile.connectionType!=='url-only')
     values.jdbcUrl=localDbUrlTemplate(row.profile);
   }
   if(row.engine==='oracle'){
    const connectionType=values.connectionType??row.profile.connectionType;
    if(!['sid','service'].includes(connectionType))throw dialogFail('Choose Oracle SID or Service name connection type.');
    if(Object.hasOwn(values,'connectionType')&&values.connectionType!==row.profile.connectionType){
     if(connectionType==='sid')delete row.profile.service;
     else delete row.profile.sid;
    }
   }
   if(row.engine==='h2'){
    const next=values.connectionType??row.profile.connectionType;
    if(!['remote','embedded','url-only'].includes(next))
     throw dialogFail('In-memory H2 requires a persistent JDBC worker and is unavailable.');
    if(Object.hasOwn(values,'connectionType')&&next==='url-only'&&row.profile.connectionType!=='url-only'){
     try{values.jdbcUrl=h2JdbcUrl(row.profile);}catch{values.jdbcUrl='';}
    }
    if(next==='url-only'&&['host','port','database','file'].some(key=>Object.hasOwn(values,key)))
     throw dialogFail('Edit the H2 URL instead of separate fields in URL only mode.');
    if(next!=='url-only'&&Object.hasOwn(values,'jdbcUrl'))
     throw dialogFail('Choose URL only before editing the H2 URL.');
   }
   if(row.engine==='hsqldb'){
    const next=values.connectionType??row.profile.connectionType;
    if(!['remote','embedded'].includes(next))
     throw dialogFail('In-memory HSQLDB requires a persistent JDBC worker; URL only is unavailable.');
    if(Object.hasOwn(values,'jdbcUrl'))
     throw dialogFail('The HSQLDB JDBC URL is computed from connection fields.');
    if(next==='embedded'&&['host','port'].some(key=>Object.hasOwn(values,key)))
     throw dialogFail('Edit Path and Database for Embedded HSQLDB.');
    if(next==='remote'&&Object.hasOwn(values,'path'))
     throw dialogFail('Edit Host, Port and Database for Remote HSQLDB.');
   }
    if(row.engine==='derby'){
     const next=values.connectionType??row.profile.connectionType;
     if(!['embedded','remote'].includes(next))
      throw dialogFail('Choose Embedded or Remote Derby connection type.');
     if(next==='embedded'&&['host','port','database'].some(key=>Object.hasOwn(values,key)))
      throw dialogFail('Edit the existing database Path for Embedded Derby.');
     if(next==='remote'&&Object.hasOwn(values,'path'))
      throw dialogFail('Edit Host, Port and Database for Remote Derby.');
    }
   if(row.engine==='cockroach'&&Object.hasOwn(values,'connectionType')&&values.connectionType!=='default')
    throw dialogFail('CockroachDB URL only is unavailable. Use Host, Port and Database.');
   if(row.engine==='firebird'&&Object.hasOwn(values,'connectionType')&&values.connectionType!=='default')
    throw dialogFail('This Firebird route supports a default TCP connection only.');
   if(row.engine==='firebird'&&Object.hasOwn(values,'jdbcUrl'))
    throw dialogFail('The Firebird JDBC URL is computed from the connection fields.');
   if(row.engine==='clickhouse'&&Object.hasOwn(values,'connectionType')&&values.connectionType!=='default')
    throw dialogFail('This ClickHouse route supports its default HTTP connection only.');
   if(row.engine==='clickhouse'&&Object.hasOwn(values,'jdbcUrl'))
    throw dialogFail('The ClickHouse JDBC URL is computed from the connection fields.');
    if(row.engine==='clickhouse'){
     const authMode=values.authMode??row.profile.authMode??'user-password';
     if(!['user-password','no-auth'].includes(authMode))
      throw dialogFail('Choose User & Password or No auth for ClickHouse.');
     if(Object.hasOwn(values,'authMode')&&authMode==='no-auth'){
      if(Object.hasOwn(values,'user')&&values.user!=='')
       throw dialogFail('No auth does not use a ClickHouse user name.');
      values.user='';
     }
     if(Object.hasOwn(values,'authMode')&&authMode==='user-password'&&
        (row.profile.authMode??'user-password')==='no-auth'&&!Object.hasOwn(values,'user'))
      values.user='default';
     if(authMode==='no-auth'&&Object.hasOwn(values,'user')&&values.user!=='')
      throw dialogFail('No auth does not use a ClickHouse user name.');
    }
   if(row.engine==='dynamodb-local'){
    if(Object.hasOwn(values,'jdbcUrl'))throw dialogFail('The DynamoDB Local endpoint is computed from Host and Port.');
    if(values.connectionType&&values.connectionType!=='default')throw dialogFail('Only the default local endpoint is supported.');
    if(values.authMode&&values.authMode!=='no-auth')throw dialogFail('AWS Profile is unavailable in this local route.');
   }
   const previousProfile=row.profile;
   row.profile=registry.dedicated(row.engine)?
    {...row.profile,...values}:editMysqlProfile(row,values);
   if(row.engine==='duckdb'&&row.profile.connectionType!=='url-only')delete row.profile.jdbcUrl;
   if(clearComment)delete row.profile.comment;
   if(Object.hasOwn(values,'declaredServerVersion')&&values.declaredServerVersion===undefined)delete row.profile.declaredServerVersion;
   if(row.engine==='postgresql'&&row.profile.connectionType==='default')delete row.profile.jdbcUrl;
    if(!['postgresql','sqlite','duckdb','sqlserver','h2','hsqldb','derby','cockroach','firebird','clickhouse'].includes(row.engine)&&row.profile.auth?.kind==='password-free')row.passwordPolicy='never';
   row.dirty=true;
   if(row.engine==='custom-jdbc'){
    delete row.driverStatus;
    row.rebindProof=null;
   }
   if(!Object.hasOwn(values,'declaredServerVersion')||!onlyDeclaredServerVersionChanged(previousProfile,row.profile)){
    row.test=null;row.problems=[];
   }
   return snapshot();
  }
  if(action==='passwordPolicy'){
   const pendingSchema=schemaDrafts.get(current()?.profile.id);
   if(pendingSchema&&schemaDirty(pendingSchema))
    throw dialogFail('Apply the schema selection before changing this data source.');
   if(pendingSchema)schemaDrafts.delete(pendingSchema.sourceId);
   if(!passwordPolicies.has(request.value))throw Error('Choose a supported password policy.');
   const row=editableEntry();
   assertPolicy(row.engine,request.value);
   if(row.profile.auth?.kind==='password-free'&&request.value!=='never')
    throw dialogFail('No auth cannot retain a database password. Choose Never.');
   if(row.profile.auth&&request.value!=='never')
    throw dialogFail('This authentication mode does not retain a database password. Choose Never.');
   row.passwordPolicy=request.value;row.dirty=true;
   if(row.engine==='custom-jdbc')row.rebindProof=null;
   row.test=null;return snapshot();
  }
  if(action==='duplicate'){
   return duplicateCurrent();
  }
  if(action==='remove'){
   const row=current();if(!row)throw Error('Select a data source to remove.');
   const id=row.profile.id;
   if(pendingConnection?.id===id)pendingConnection=null;
   schemaDrafts.delete(id);schemaIssues.delete(id);levelDrafts.delete(id);optionDrafts.delete(id);scopeDrafts.delete(id);networkPage.drop(id);
   if(row.created){drafts.delete(id);engineLabels.delete(id);}
   else{removed.set(id,{revision:row.revision,engine:row.engine});drafts.delete(id);}
   chooseNext();return snapshot();
  }
  if(!['test','apply','ok'].includes(action))throw Error('Choose a data source dialog action.');
  busy=true;
  let batchApplied=0,connectionFailed=false;
  try{
   if(action==='test'){
    const row=current();if(!row)throw Error('Select a data source to test.');
    let testedProfile=row.profile;
    try{
      networkPage.settle(row);networkPage.check(row);
      const backend=registry.get(row.engine);
      const profile=registry.dedicated(row.engine)?backend.normalize(row.profile):normalizeProfile(row.profile);
      testedProfile=profile;
      const result=await networkPage.trying(row,()=>backend.test({profile:row.engine==='postgresql'?row.profile:profile,password:request.password,
       rebindDriver:row.engine==='custom-jdbc'&&row.rebindDriver===true,
      openBaoToken:request.openBaoToken,clientIdentityPassphrase:request.clientIdentityPassphrase,
      trustStorePassphrase:request.trustStorePassphrase,sshCredential:request.sshCredential}));
     if(!isTrusted())throw Error('Trust changed while testing the data source.');
     const writable=editableEntry();
     writable.test={ok:true,database:result.database,serverVersion:result.serverVersion};
      if(row.engine==='custom-jdbc'&&row.rebindDriver===true)writable.rebindProof=result.rebindProof||null;
     writable.problems=[];
    }catch(error){
     const diagnostics=connectionTestDiagnostics(error,row.engine,testedProfile);
     const writable=editableEntry();writable.test={ok:false,diagnostics};writable.rebindProof=null;
     writable.problems=[{kind:'connection',message:diagnostics.message}];
    }
   }else{
    const credentials=request.credentialsById&&typeof request.credentialsById==='object'&&!Array.isArray(request.credentialsById)
     ?request.credentialsById:{};
    // A password that was typed for a saved source changes it as well, unless it is not to be kept. Only the connect that failed after the
    // last Apply takes it without that.
    for(const [id,credential] of Object.entries(credentials)){
     const row=credential?.password?entry(id):null;
     if(!row||row.created||row.dirty||row.passwordPolicy==='never'||pendingConnection?.id===id)continue;
     row.dirty=true;drafts.set(id,row);
    }
    lastApply={attempted:removed.size+driverRemovals.size+templateRemovals.size+templateDrafts.size+
     [...schemaDrafts.values()].filter(schemaDirty).length+[...levelDrafts].filter(levelDirty).length+[...optionDrafts].filter(optionsDirty).length+[...scopeDrafts].filter(scopeDirty).length+
     [...drafts.values(),...driverDrafts.values()].filter(row=>row.dirty).length,
     applied:0,partial:false,failed:false};
    if([...drafts.values()].some(row=>row.engine==='localdb'))
     throw dialogFail('LocalDB is a setup preview. A reviewed jTDS named-pipe driver and Windows authentication bridge are required before Test or Apply. No source was saved. Remove the draft or Cancel.');
    // Reject local errors before the first persisted mutation. The manager
    // can still fail mid-batch (for example, a lost connection); report that.
    for(const [id,removal] of removed){
     if(existing(id)?.revision!==removal.revision)throw dialogFail('A data source changed since this dialog opened. Reopen it.');
    }
    for(const [id,revision] of driverRemovals){
     if(driverAdapter.list().find(row=>row.id===id)?.revision!==revision)
      throw dialogFail('A custom JDBC driver changed since this dialog opened. Reopen it.');
     if(rows().some(row=>row.engine==='custom-jdbc'&&row.profile.driverId===id))
      throw dialogFail('Remove or reassign data sources using this custom JDBC driver first.');
    }
    for(const [id,revision] of templateRemovals){
     if(templateAdapter.list().find(row=>row.id===id)?.revision!==revision)
      throw dialogFail('A data source template changed since this dialog opened. Reopen it.');
    }
    for(const [id,row] of driverDrafts){
     if(!row.dirty)continue;
     driverAdapter.normalize(row.profile);
     if(!row.created&&driverAdapter.list().find(item=>item.id===id)?.revision!==row.revision)
      throw dialogFail('A custom JDBC driver changed since this dialog opened. Reopen it.');
    }
    for(const [id,row] of drafts){
     if(!row.dirty)continue;
     if(row.duplicateFrom&&removed.has(row.duplicateFrom.id))
      throw dialogFail('Apply the duplicate before removing its original data source.');
     if(row.duplicateFrom&&existing(row.duplicateFrom.id)?.revision!==row.duplicateFrom.revision)
      throw dialogFail('The source data source changed since this dialog opened. Reopen it.');
     assertPolicy(row.engine,row.passwordPolicy);
     networkPage.settle(row);networkPage.check(row);
     if(row.engine==='custom-jdbc'&&row.rebindDriver===true&&
       (!row.test?.ok||typeof row.rebindProof!=='string'))
      throw dialogFail('Test the changed JDBC driver connection before applying this data source.');
      if(registry.dedicated(row.engine))registry.get(row.engine).normalize(row.profile);
      else normalizeProfile(row.profile,{allowUnconfigured:declaredVersionOnly(row,credentials[id])});
     if(!row.created&&existing(id)?.revision!==row.revision)throw dialogFail('A data source changed since this dialog opened. Reopen it.');
    }
    for(const row of drafts.values()){
     if(row.engine!=='custom-jdbc'||row.rebindDriver!==true)continue;
     const staged=driverDrafts.get(row.profile.driverId);
     if(!staged?.dirty)continue;
     const saved=driverAdapter.list().find(item=>item.id===row.profile.driverId);
     if(!saved||staged.selectedVersion!==saved.selectedVersion||
       staged.profile.driverClass!==saved.profile.driverClass||
       staged.profile.jar!==saved.profile.jar||
       JSON.stringify(staged.profile.libraries)!==JSON.stringify(saved.profile.libraries)){
      throw dialogFail('A JDBC driver version and its data source rebind cannot be applied together. Roll back the driver draft, or cancel and apply the driver version separately before testing the source again.');
     }
    }
    for(const draft of schemaDrafts.values())if(schemaDirty(draft))assertSchemaBinding(draft);
    const sessionModeChanges=pendingSessionModeChanges(),savedIds=new Map();
    const modeDecisions=request.sessionModeApplyById;
    if(sessionModeChanges.some(change=>!modeDecisions||typeof modeDecisions!=='object'||
       Array.isArray(modeDecisions)||!['keep','disconnect'].includes(modeDecisions[change.id])))
     throw dialogFail('Choose No or Yes in Apply Changes before changing a connected data source session mode.');
    for(const [id,removal] of removed){
     const backend=registry.get(removal.engine);
     await backend.remove({id,expectedRevision:removal.revision,disconnect:false});
     await sourceOptions?.forget(id);await schemaScopes?.forget(id);await sourceNetwork?.forget(id);
     removed.delete(id);engineLabels.delete(id);appliedChanges++;batchApplied++;
    }
    for(const [id,row] of driverDrafts){
     if(!row.dirty){driverDrafts.delete(id);continue;}
     const saved=await driverAdapter.save({profile:row.profile,expectedRevision:row.revision,
      ...(row.selectedVersion&&{selectedVersion:row.selectedVersion})});
     driverDrafts.delete(id);selectedDriverId=saved.id;appliedChanges++;batchApplied++;
    }
    // A duplicate refers to the saved source revision; persist it before an
    // edited source changes that revision in the same Apply batch.
    const orderedDrafts=[...drafts].sort((a,b)=>
     Number(Boolean(b[1].duplicateFrom))-Number(Boolean(a[1].duplicateFrom)));
    for(const [id,row] of orderedDrafts){
     if(!row.dirty){drafts.delete(id);continue;}
     const customJdbc=row.engine==='custom-jdbc';
     const credential=credentials[id]||{};
     if(declaredVersionOnly(row,credential)){
      const result=await registry.get(row.engine).save({profile:row.profile,expectedRevision:row.revision,declaredVersionOnly:true});
      drafts.delete(id);selected=result.id;appliedChanges++;batchApplied++;
      continue;
     }
     const profile=registry.dedicated(row.engine)?row.profile:normalizeProfile(row.profile);
     // What was typed for the original goes with the copy only to the same server. The original is saved after it, so its draft still stands.
     const original=row.duplicateFrom&&entry(row.duplicateFrom.id);
     const password=credential.password===undefined&&original&&row.passwordPolicy!=='never'&&sameTarget(row.engine,row.profile,original.profile)
      ?credentials[original.profile.id]?.password:credential.password;
     const duplicateSource=row.duplicateFrom&&existing(row.duplicateFrom.id);
     const sourcePolicy=duplicateSource&&(duplicateSource.passwordPolicy||
      (duplicateSource.hasSavedPassword?'forever':'never'));
     const copied=duplicateSource&&row.passwordPolicy===sourcePolicy&&
      password===undefined&&typeof registry.get(row.engine).duplicate==='function';
     const before=existing(id);
     // Saving may try the connection first.
     const result=await networkPage.trying(row,()=>copied
      ?registry.get(row.engine).duplicate({id:row.duplicateFrom.id,
       revision:row.duplicateFrom.revision,profile})
      :registry.get(row.engine).save({profile,expectedRevision:row.revision,
      ...(row.duplicateFrom&&{duplicateSourceId:row.duplicateFrom.id}),
      rebindDriver:customJdbc&&row.rebindDriver===true,
      rebindProof:customJdbc&&row.rebindDriver===true?row.rebindProof:undefined,
      password,openBaoToken:credential.openBaoToken,
      ...(sessionModeChanges.some(change=>change.id===id)&&{sessionModeApply:modeDecisions[id]}),
      clientIdentityPassphrase:credential.clientIdentityPassphrase,
      trustStorePassphrase:credential.trustStorePassphrase,sshCredential:credential.sshCredential,
      passwordPolicy:row.passwordPolicy,
      rememberPassword:row.passwordPolicy==='forever',verify:row.passwordPolicy==='forever'}));
     const isOtherWay=await networkPage.keep(row,result.id);
     drafts.delete(id);selected=result.id;savedIds.set(id,result.id);appliedChanges++;batchApplied++;
     // Another name says nothing of the connection: what is open goes on under it, and nothing is connected.
     const isNamed=!isOtherWay&&password===undefined&&before&&result.profile&&isOnlyNamed(before.profile,result.profile);
     if(before&&result.profile&&before.profile.name!==result.profile.name&&!['mysql','mariadb'].includes(row.engine))database?.nameProfileConsoles?.(result.id,result.profile.name);
     // Rename… of Database Explorer saves the new name only; it does not connect (docs/desktop-03480-rename-data-source.md).
     if(!isNamed&&connectSaved&&request.connect!==false&&['mysql','mariadb','postgresql','sqlserver','oracle','clickhouse'].includes(row.engine))
      pendingConnection={id:result.id,revision:result.revision,engine:row.engine,draftId:id,
       ...(row.created===true&&['mysql','mariadb'].includes(row.engine)&&{openConsole:true})};
    }
    for(const [id,revision] of driverRemovals){
     await driverAdapter.remove({id,expectedRevision:revision});
     driverRemovals.delete(id);appliedChanges++;batchApplied++;
    }
    for(const [id,revision] of templateRemovals){
     await templateAdapter.remove({id,expectedRevision:revision});
     templateRemovals.delete(id);appliedChanges++;batchApplied++;
    }
    for(const [id,template] of templateDrafts){
     await templateAdapter.save({template});
     templateDrafts.delete(id);appliedChanges++;batchApplied++;
    }
    for(const draft of schemaDrafts.values())if(schemaDirty(draft)){
     assertSchemaBinding(draft);
     await schemaCatalog.select(draft.selected,draft.offer);
     draft.baseline=[...draft.selected];draft.offer=schemaCatalog.currentOffer(draft.sourceId);
     appliedChanges++;batchApplied++;
    }
    // Before a new source is connected, whose first connection has them already. Open ones follow at once, and what a connection begins with counts for the next one.
    for(const [id,options] of optionDrafts){
     optionDrafts.delete(id);const own=savedIds.get(id)??id;
     if(!existing(own)||sameOptions(options,savedOptions(own)))continue;
     await sourceOptions.set(own,options);appliedChanges++;batchApplied++;
    }
    // The first connection of a new source reads by its scope already. A connected one is read again.
    for(const [id,scope] of scopeDrafts){
     scopeDrafts.delete(id);const own=savedIds.get(id)??id;
     if(!existing(own)||!await schemaScopes.set(own,scope))continue;
     appliedChanges++;batchApplied++;
     if(schemaScopes.isConnected(own)&&pendingConnection?.id!==own)void Promise.resolve(schemaScopes.refresh(own)).catch(error=>schemaScopes.failed?.(own,error));
    }
    // Before a new source is connected, so that it is read that way from the beginning. A connected one is read again.
    for(const [id,level] of levelDrafts){
     levelDrafts.delete(id);if(!existing(id)||level===savedLevel(id))continue;
     const names=await database.sources.setLevel(id,undefined,level||undefined);appliedChanges++;batchApplied++;
     if(names.length&&isConnected(id))void Promise.resolve(database.sources.refresh(id,{schemas:names,force:true,front:false})).catch(()=>{/* The row of the source tells it. */});
    }
    lastApply={...lastApply,applied:batchApplied};
    if(pendingConnection){
     const pending=pendingConnection;
     if(!registry.get(pending.engine)?.list().some(row=>
       row.id===pending.id&&row.revision===pending.revision))
      throw dialogFail('The saved data source changed before connecting. Reopen it.');
     try{
      await connectSaved({...pending,credential:credentials[pending.id]||credentials[pending.draftId]||{}});
      pendingConnection=null;
      lastApply.connected=true;
     }catch(error){
      // Saved without a password: the first connection from Database Explorer asks for it.
      if(error?.passwordNeeded)pendingConnection=null;
      else{
       dialogProblem=problem(error,'connection');
       lastApply.connectionFailed=true;
       connectionFailed=true;
      }
     }
    }
    if(action==='ok'&&!connectionFailed){closed=true;drafts.clear();removed.clear();engineLabels.clear();
     driverDrafts.clear();driverRemovals.clear();templateDrafts.clear();templateRemovals.clear();
     schemaDrafts.clear();schemaIssues.clear();levelDrafts.clear();optionDrafts.clear();scopeDrafts.clear();networkPage.clear();
     return {closed:true,applied:true};}
   }
  }catch(error){
   dialogProblem=problem(error,action==='test'?'connection':'save');
   if(action!=='test')lastApply={attempted:lastApply?.attempted??removed.size+drafts.size+
    driverRemovals.size+driverDrafts.size+templateRemovals.size+templateDrafts.size+
    [...schemaDrafts.values()].filter(schemaDirty).length,
    applied:batchApplied,partial:batchApplied>0,failed:true};
  }finally{busy=false;}
  return snapshot();
 }

 let clipboardProfileId = null;
 if(clipboardProfile){
  if(!isTrusted())throw dialogFail('Trust this workspace before importing a data source.');
  if(rows().length>=32)throw dialogFail('At most 32 data sources are supported.');
  if(!['mysql','mariadb'].includes(clipboardProfile.provider))
   throw dialogFail('Only a local MySQL or MariaDB clipboard data source is supported.');
  const id=randomUUID(),profile=normalizeProfile({id,name:freeName(clipboardProfile.name),group:clipboardProfile.group||'',
   host:clipboardProfile.host,port:clipboardProfile.port,user:clipboardProfile.user,
   database:clipboardProfile.database,provider:clipboardProfile.provider,
   tls:{mode:'disabled'},sessionControl:'single-shared'},{allowUnconfigured:true});
  drafts.set(id,{profile,engine:profile.provider,created:true,dirty:true,
   passwordPolicy:'never',hasSavedPassword:false,hasAvailablePassword:false,test:null,problems:[]});
  engineLabels.set(id,profile.provider);selected=id;clipboardProfileId=id;
 }
 if(selectedId&&!existing(selectedId))selected=null;
 if(!selectedId&&!selected&&!engine)selected=savedRows()[0]?.id||null;
 if(startDuplicate){
  if(!selectedId)throw Error('Select a saved data source to duplicate.');
  duplicateCurrent();
 }
 if(!selectedId&&engine){
  const provider=providerFor(engine);
  if(provider?.dialogAdapter&&registry.has(provider.dialogAdapter)){
   addNew(provider);
  }else if(provider){
   section='Drivers';driverId=provider.id;
   dialogProblem=userJdbcEntryAvailable(provider,driverAdapter,customJdbcAdapter)
    ?null:providerProblem(provider);
  }
 }
 return {snapshot,dispatch:perform,dispose(){drafts.clear();removed.clear();engineLabels.clear();
  driverDrafts.clear();driverRemovals.clear();templateDrafts.clear();templateRemovals.clear();
  schemaDrafts.clear();schemaIssues.clear();levelDrafts.clear();optionDrafts.clear();scopeDrafts.clear();networkPage.clear();closed=true;}};
}

module.exports={createDataSourceDialogSession,tabs};
