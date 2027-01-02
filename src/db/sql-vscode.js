'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {fileURLToPath}=require('node:url');
const { inspectDmlScope } = require('./sql-dml-scope');
const { isProfileConsole: isVirtualProfileConsole } = require('./profile-console-files');
const { createOverlayStore, overlayScope, buildOverlay } = require('./virtual-schema-overlays');
const { callCompletions, callSignature } = require('./sql-call-completion');
const { sqlEditorForAction } = require('./sql-editor-target');
const { unreadTables, withColumns } = require('./named-columns');
const { NAMES, findSqlFiles, keepContext } = require('../inspections/sql-files');
const overlaySourceScheme='rocketbrain-virtual-schema-source';
// What the analysis did with a file is nothing the file has wrong. The desktop app marks only problems, as DataGrip does.
const NOTES=new Set(['sql.script.sessionMode','sql.script.incomplete','sql.script.catalog','sql.virtual.overlay.active','sql.catalog.cached']);
// Where the inspections look at a text (src/inspections/sql-live.js), the older checks only tell what no inspection does: the syntax, and the notes about what a file is read with.
const STAYS=/^sql\.(?:syntax$|(?:script|virtual|scope|catalog)\.)/,ABOUT_FILE=/^sql\.(?:virtual|scope)\./;
// The analysis of a window, for the features that show what it has read already.
const analyses=new WeakMap();

// So many definitions of one name are read, where several data sources have it.
const MOST_PLACES=8;

function registerSQLAnalysis(context,vscode,{catalog,catalogSnapshot,onDidChangeDatabase,output,joinCatalog,joinLogicalRelationships,objectDefinition,managedObjectDefinition,objectColumnOrigin,liveCatalogIdentity,completeRelations,confirmObjectReference,routineArgumentTypes,captureProfileSqlTypeCatalog,captureManagedSqlResolveCatalog,isManagedSql=()=>false,managedResolveMode=()=>undefined,desktop=false,
  openTableData,revealDatabaseObject,isProfileConsole=isVirtualProfileConsole,sourceDefinition,fileNames,definitionIn=()=>undefined,onDidChangeSqlFileProfile,profileCatalog,liveDialect,onDidChangeProfileSessions,
  isProjectExcluded=()=>false,readOnlyOf=()=>false,providerOf=()=>undefined,onProjectExclusionsChanged,knownTable=()=>false,onKnownTablesChanged,inspectionOn=()=>false,onInspectionsChanged,sources,editorSource}={}) {
  keepContext(context,vscode);
  const collection=vscode.languages.createDiagnosticCollection('rocketbrain-sql');
  const events=new vscode.EventEmitter(),subscriptions=[collection,events];
  // Each text is read with what is known of its own data source, and one without a source with what is in front. Nobody writes into a catalog.
  const documents=require('./document-catalog').createDocumentCatalogs({sources,editorSource,isOwn:document=>isProfileConsole(document),catalogSnapshot,onDidChangeDatabase,isTrusted:()=>vscode.workspace.isTrusted});
  subscriptions.push(documents);
  let metadata=documents.front()||null,epoch=0,request=0,disposed=false;
  const cache=new Map(),preparedRenames=new Map(),projectPlans=new Map(),ddlPreviews=new Map();let projectGeneration=0,lastProjectReport=null;
  const overlays=context.workspaceState&&createOverlayStore(context.workspaceState,()=>!disposed&&vscode.workspace.isTrusted);
  const resolutionScopes=require('./sql-resolution-scopes');
  const scopeCache=new Map();
  const navigationCache=new Map();
  const columnOrigins=new Map();
  const engine=()=>require('./sql-analysis');
  const config=()=>vscode.workspace.getConfiguration('rocketbrain.sql.analysis');
  /** Forgets what was said with the catalog before. The texts of which `isLeft` is true are read with another one: their marks stay. */
  function invalidate(isLeft){
    epoch++;request++;metadata=null;lastProjectReport=null;cache.clear();navigationCache.clear();columnOrigins.clear();
    if(!isLeft){keptModels.clear();collection.clear();}
    else for(const document of vscode.workspace.textDocuments)if(!isLeft(document)){keptModels.delete(document.uri.toString());collection.delete(document.uri);}
    if(!disposed)events.fire();
  }
  function catalogOptions(snapshot){return {dialect:snapshot?.dialect||'mysql',database:snapshot?.database,serverVersion:snapshot?.serverVersion,catalogComplete:Boolean(snapshot?.coverage?.tables==='loaded'&&snapshot?.coverage?.columns==='loaded'),tableNameCaseSensitive:snapshot?.tableNameCaseSensitive,sqlMode:snapshot?.sqlMode};}
  const options = () => catalogOptions(metadata);
  function configuredScope(document){
    if(!vscode.workspace.isTrusted||document.uri.scheme!=='file')return null;
    const folder=vscode.workspace.getWorkspaceFolder?.(document.uri);
    if(folder?.uri.scheme!=='file')return null;
    const rules=vscode.workspace.getConfiguration('rocketbrain.sql.analysis',document.uri).get('resolutionScopes',[]);
    const rule=resolutionScopes.selectScope(folder.uri.fsPath,document.uri.fsPath,rules);
    return rule&&{folder:folder.uri.fsPath,rule};
  }
  // The names in a definition of MySQL or MariaDB are those of a connected source, also while its text is changed.
  const isForeignDefinition=uri=>uri.scheme==='rocketbrain-object-edit'&&!['mysql','mariadb'].includes(require('./definition-editor-vscode').dialectOf(uri));
  const analysisOnly=document=>Boolean(document&&(document.uri.scheme===overlaySourceScheme||isForeignDefinition(document.uri)||
    ddlPreviews.get(document.uri.toString())?.type==='overlay'));
  const virtualActive=document=>analysisOnly(document)||ddlPreviews.has(document.uri.toString())||
    vscode.workspace.isTrusted&&Boolean(configuredScope(document));
  // The SQL inspections of the profile. Only the desktop app has them. What a text is to them stands in looked: 'inspected', 'foreign' for a dialect that the analysis of MySQL
  // cannot read, or 'silent' where, as in DataGrip, nothing is told of a file that has neither a dialect nor a data source.
  const inspections=desktop?require('../inspections/inspections-vscode').inspectionsOf(vscode):undefined,looked=new Map();
  const ownDialects=desktop&&require('./sql-dialects-vscode').dialectsOf(vscode);
  const fileMode=document=>ownDialects && document.uri.scheme==='file' && !isProfileConsole(document) && !isManagedSql(document) ?
    ownDialects.resolveMode(document) : undefined;
  const sqlLive=inspections&&require('../inspections/sql-live').createSqlLive(vscode,{inspections,isConsole:document=>isProfileConsole(document),knowsTable:(document,name)=>knownTable(document,name),
    analyze:document=>analyzeDocument(document),lacksDialect:document=>looked.get(document.uri.toString())?.state==='silent',prepareRename:(document,position)=>prepareRename(document,position),log:line=>output?.appendLine(line)});
  if(sqlLive)subscriptions.push(sqlLive);
  /** What a text and its data source are to the inspections: { given, state, dialect }. */
  function inspectionSource(document,preview){
    const from=(dialect,catalog,more)=>({given:{dialect,catalog,ansiQuotes:Boolean(catalog?.sqlMode?.some?.(mode=>/^ANSI(?:_QUOTES)?$/iu.test(mode))),readOnly:readOnlyOf(document)===true,...more}});
    const isReadable=catalog=>!catalog?.sqlMode?.includes?.('NO_BACKSLASH_ESCAPES'),{scheme}=document.uri;
    // Until its catalog is there, the saved data source says whether the server of a console is MariaDB, which has more than MySQL: NEXTVAL (numbers).
    if(isProfileConsole(document)){const base=consoleCatalog(document);return isReadable(base)?from(liveDialect?.(document)??base?.dialect??providerOf(document)??'mysql',base,{isUnread:!base||isBehind(document)}):{};}
    if(preview)return isReadable(preview.model)?from(preview.model.dialect??'mysql',preview.model):{};
    const isOwn=scheme==='file'&&!isManagedSql(document),known=isReadable(metadata)?metadata:undefined,isCached=Boolean(metadata?.cachedMetadata);
    // A file of a DDL data source has the names and, where it has none of its own, the dialect of that.
    const isDatabase=inspections.mode()==='database',files=isOwn&&isDatabase?fileNames?.now(document):undefined,id=isOwn?require('./sql-dialects-vscode').dialectsOf(vscode)?.dialectIdFor(document.uri)??(files?.isDdl?files.id:undefined):undefined;
    if(!id){
      if(isOwn&&isDatabase)return {state:'silent'};
      return known&&(scheme==='file'||scheme==='untitled'||isManagedSql(document))?from(known.dialect??'mysql',known,{isCached}):{};
    }
    const family=name=>{const own=require('./syntax').dialectOf(name);return own==='mariadb'?'mysql':own;},isFitting=Boolean(known)&&family(known.dialect??'mysql')===family(id);
    // DataGrip looks for the names of such a file in every data source with its dialect. What was read of them is one catalog here, and as long as a part of it is missing nobody is told
    // that there is no such name.
    if(files){
      const own=require('./syntax').dialectOf(id),{parts=[]}=files,held=parts.some(part=>part.catalogs.length)?files.catalog:undefined,isMysql=family(id)==='mysql';
      if(!isReadable(held))return {};
      const made=from(isMysql?parts.length&&parts.every(part=>part.engine==='mariadb')?'mariadb':own:id,held,{isCached:Boolean(files.isKept),isUnread:!held});
      return isMysql?made:{...made,state:'foreign',dialect:own};
    }
    const source=from(isFitting&&family(id)==='mysql'?known.dialect??'mysql':id,isFitting?known:undefined,{isCached:isFitting&&isCached,isUnread:!isFitting,isPart:isDatabase});
    return family(id)==='mysql'?source:{...source,state:'foreign',dialect:require('./syntax').dialectOf(id)};
  }
  /** Hands a text to the inspections. The answer is what the older checks still have to do for it. */
  function lookAt(document,preview){
    if(!sqlLive)return undefined;
    const key=document.uri.toString(),source=vscode.workspace.isTrusted?inspectionSource(document,preview):{},isInspected=sqlLive.look(document,source.given),state=source.state??(isInspected?'inspected':undefined);
    if(looked.get(key)?.state!==state){forgetLong(key);consoleReports.delete(key);}
    if(state)looked.set(key,{state,dialect:source.dialect,isInspected});else looked.delete(key);
    return looked.get(key);
  }
  function unmark(document){collection.delete(document.uri);sqlLive?.forget(document);looked.delete(document.uri.toString());}
  function mark(document,found){
    const own=looked.get(document.uri.toString());
    collection.set(document.uri,(own?found.filter(({code})=>(own.state==='silent'?ABOUT_FILE:own.isInspected?STAYS:/^/).test(code)):found).slice(0,500));
  }
  function dmlDiagnostics(document, text, parts, sqlMode) {
    return parts.slice(0, 100).flatMap(part => {
      let scope;
      try { scope = inspectDmlScope(text.slice(part.start, part.end), part.sqlMode??sqlMode); }
      catch { return []; }
      if (!scope || scope.hasWhere) return [];
      return [noWhere(document, part.start, scope)];
    });
  }
  function noWhere(document, start, scope) {
    const range = new vscode.Range(document.positionAt(start + scope.start), document.positionAt(start + scope.end));
    const item = new vscode.Diagnostic(range, scope.command + ' has no outer WHERE clause.' +
      (scope.hasLimit ? ' LIMIT constrains rows but does not select them by predicate.' : ' It may affect every target row.'),
    vscode.DiagnosticSeverity.Warning);
    item.source = 'Rocketbrain SQL';
    item.code = 'sql.dml.noWhere';
    return item;
  }
  // A text of more than a hundred statements, or longer than the analysis reads at once, is checked statement by statement
  // (sql-long-checks.js): once the typing pauses, and in pieces that leave the editor its time. Nothing tells that it is long.
  const LONG_TEXT=128*1024,LONG_STATEMENTS=100,longChecks=require('./sql-long-checks').createLongChecks(),longTimers=new Map();
  const dialectChecks=require('./sql-dialect-checks').createDialectChecks();
  const isLongText=text=>text.length>LONG_TEXT||Buffer.byteLength(text)>LONG_TEXT;
  // The end of a pause in the typing. A host that stood still finds the time over before it hears of the keys that waited meanwhile: they
  // are let in first, and each of them begins the pause anew.
  function afterPause(run,delay){const timer=setTimeout(()=>setImmediate(()=>run(timer)),delay);timer.unref?.();return timer;}
  function forgetLong(key){clearTimeout(longTimers.get(key));longTimers.delete(key);longChecks.forget(key);}
  function checkLong(document,live,base,delay=250){
    const key=document.uri.toString();
    clearTimeout(longTimers.get(key));
    longTimers.set(key,afterPause(timer=>{
      if(longTimers.get(key)!==timer)return;
      longTimers.delete(key);
      if(disposed||document.isClosed)return;
      if(live){checkLive(document,live,base);return;}
      const text=document.getText(),opts=catalogOptions(base),isInspected=looked.get(key)?.isInspected,known=!isInspected&&base&&['mysql','mariadb'].includes(base.dialect),isMysql=base&&['mysql','mariadb'].includes(base.dialect);
      const dialect=['mysql','mariadb'].includes(opts.dialect)?opts.dialect:'mysql';
      const read=(source,changed)=>{
        let scope;
        try{scope=inspectDmlScope(source,opts.sqlMode);}catch{/* A statement that cannot be read yet has nothing to warn about. */}
        const unfiltered=scope&&!scope.hasWhere?scope:undefined,wrong=isMysql||isProfileConsole(document)?grammarOf(source,opts):[];
        if(!known)return {report:unfiltered||wrong.length?{scope:unfiltered,diagnostics:wrong}:undefined,changes:false};
        const model=engine().analyzeSql(source,changed?{tables:[],views:[],complete:false}:base,changed?{...opts,catalogComplete:false,sqlMode:undefined}:opts);
        const head=source.replace(/^(?:\s+|--[^\r\n]*(?:\r?\n|$)|#[^\r\n]*(?:\r?\n|$)|\/\*[\s\S]*?\*\/)+/g,'');
        const diagnostics=model.diagnostics?.length||wrong.length?[...model.diagnostics??[],...wrong]:undefined,inspections=model.inspections?.length?model.inspections:undefined;
        return {report:diagnostics||inspections||unfiltered?{scope:unfiltered,diagnostics,inspections}:undefined,
          changes:/^(?:CREATE|ALTER|DROP|RENAME|TRUNCATE|USE|SET)\b/i.test(head)||/\/\*!/.test(source)};
      };
      const {reports,pending}=longChecks.pass(key,text,{dialect,noBackslashEscapes:Boolean(opts.sqlMode?.includes('NO_BACKSLASH_ESCAPES'))},base??'',read);
      const found=reports.flatMap(({start,end,report})=>[...(report.scope?[noWhere(document,start,report.scope)]:[]),
        ...statementIssues(document,[{start,end,model:{diagnostics:report.diagnostics,inspections:report.inspections}}],{text})]);
      if(!pending&&(isMysql||isProfileConsole(document))&&!opts.sqlMode?.includes('NO_BACKSLASH_ESCAPES'))found.push(...openEnd(document,text,{dialect,noBackslashEscapes:false}));
      mark(document,found);
      if(pending)checkLong(document,live,base,20);
    },delay));
  }
  /** The quoted text or comment that is still open where the text ends. The statement it stands in has no end, so no pass reads it. */
  function openEnd(document,text,options){
    const {ends,failure}=require('./query-execution-settings').statementBounds(text,options),open=failure&&dialectChecks.openText(text,ends.at(-1)??0,options.dialect);
    return open?statementIssues(document,[{start:0,end:text.length,model:{diagnostics:[open]}}],{text}):[];
  }
  // The consoles of the other engines, by the rules of their own dialect (sql-dialect-checks.js): each statement as those of a long text are.
  function checkLive(document,live,base){
    const {unfilteredChange}=require('./sql-lexis'),key=document.uri.toString(),text=document.getText(),options={dialect:live};
    const unread=unreadIn.get(key)??new Set();
    const {reports,pending,changers}=longChecks.pass(key,text,options,base??live,source=>{
      for(const name of unreadTables(base,source))unread.add(name);
      const scope=unfilteredChange(source,live),unfiltered=scope&&!scope.hasWhere?scope:undefined,{diagnostics,changes}=dialectChecks.read(source,live,base);
      return {report:unfiltered||diagnostics.length?{scope:unfiltered,diagnostics}:undefined,names:changes};
    });
    // A name that the script itself gives or takes away is not judged by the catalog, wherever in the text it does so: it may have run already.
    let written;
    const names=()=>written??=new Set(changers.flatMap(({start,end})=>text.slice(start,end).toLowerCase().match(/[\p{L}_][\p{L}\p{N}_$]*/gu)??[]));
    const own=(at,{name})=>name!==undefined&&changers.length>0&&(changers.some(item=>item.names==='all'&&item.start<at)||(name.match(/[\p{L}_][\p{L}\p{N}_$]*/gu)??[]).some(word=>names().has(word.toLowerCase())));
    const found=reports.flatMap(({start,end,report})=>[...(report.scope?[noWhere(document,start,report.scope)]:[]),
      ...statementIssues(document,[{start,end,model:{diagnostics:report.diagnostics.filter(issue=>!own(start,issue))}}],{text})]);
    if(!pending)found.push(...openEnd(document,text,options));
    mark(document,found);
    if(pending){unreadIn.set(key,unread);checkLong(document,live,base,20);return;}
    // With the columns of the tables it names the text is checked again.
    unreadIn.delete(key);
    if(unread.size)void readColumns(document,[...unread]);
  }
  // A file with a dialect of another engine: its syntax is that of this engine. Of one that no check here can read nothing is told.
  const liveOf=own=>own?.state==='foreign'&&own.dialect!=='generic'?own.dialect:undefined;
  function checkOwn(document,own){const live=liveOf(own);if(live)checkLong(document,live,undefined);else{forgetLong(document.uri.toString());mark(document,[]);}}
  // MySQL and MariaDB: what no engine takes. A statement that is being typed is not finished, so what is wrong with it is told once the
  // typing pauses; the marks of the other statements stay meanwhile. At a key only the statement that changed is read again.
  const grammars=new Map();
  function forgetGrammar(key){clearTimeout(grammars.get(key)?.timer);grammars.delete(key);}
  const grammarOf=(source,opts)=>!['mysql','mariadb'].includes(opts.dialect)||opts.sqlMode?.includes('NO_BACKSLASH_ESCAPES')?[]:dialectChecks.grammar(source,opts.dialect);
  function grammarDiagnostics(document,text,parts,opts){
    const key=document.uri.toString(),before=grammars.get(key),rules=opts.dialect+' '+(opts.sqlMode??[]),kept=before?.rules===rules?before.read:new Map(),read=new Map();
    clearTimeout(before?.timer);
    const wrong=parts.slice(0,LONG_STATEMENTS).map(({start,end})=>{
      const source=text.slice(start,end);
      if(!read.has(source))read.set(source,kept.get(source)??grammarOf(source,opts));
      return {start,end,source,model:{diagnostics:read.get(source)}};
    }).filter(part=>part.model.diagnostics.length);
    const known=wrong.filter(part=>before?.told.has(part.source)),state={rules,read,told:new Set(known.map(part=>part.source))};
    grammars.set(key,state);
    if(known.length<wrong.length){
      state.timer=afterPause(()=>{
        if(disposed||document.isClosed||grammars.get(key)!==state)return;
        for(const part of wrong)state.told.add(part.source);
        cache.delete(key);consoleReports.delete(key);analyzeDocument(document);
      },250);
    }
    return statementIssues(document,known,{text});
  }
  // What the analysis says of a statement is kept by the text of the statement while the catalog is the same one: at a key only the
  // statement that changed is read again. Those behind a statement that may change the catalog are read without it and kept apart.
  const keptModels=new Map();
  function statementModels(document,text,base,opts,parts){
    const key=document.uri.toString(),known=keptModels.get(key),before=known?.base===base?known.models:[new Map(),new Map()],models=[new Map(),new Map()];
    keptModels.set(key,{base,models});
    let contextChanged=false;
    const statements=parts.slice(0,100).map(part=>{
      const priorContextChange=contextChanged,source=text.slice(part.start,part.end),side=Number(contextChanged);
      let model=models[side].get(source)??before[side].get(source);
      // A copy of the statement, which does not hold on to the whole text it was cut from.
      model??=engine().analyzeSql((' '+source).slice(1),contextChanged?{tables:[],views:[],complete:false}:base,contextChanged?{...opts,catalogComplete:false,sqlMode:undefined}:opts);
      models[side].set(model.text,model);
      const head=source.replace(/^(?:\s+|--[^\r\n]*(?:\r?\n|$)|#[^\r\n]*(?:\r?\n|$)|\/\*[\s\S]*?\*\/)+/g,'');
      if(/^(?:CREATE|ALTER|DROP|RENAME|TRUNCATE|USE|SET)\b/i.test(head)||/\/\*!/.test(source))contextChanged=true;
      return {start:part.start,end:part.end,model,priorContextChange};
    });
    return {statements,contextChanged};
  }
  function statementIssues(document,statements,{cached,virtual,text}={}){
    const found=[];
    for(const statement of statements)for(const issue of statement.model.diagnostics||[]){
      const start=statement.start+(issue.start??0),end=statement.start+(issue.end??issue.start??0);
      // A table that a DDL data source has is not missing (installed 0.483.0).
      if(issue.code==='sql.name.table'&&knownTable(document,(text??document.getText()).slice(start,end)))continue;
      const item=new vscode.Diagnostic(new vscode.Range(document.positionAt(start),document.positionAt(end)),issue.message,
        cached ? vscode.DiagnosticSeverity.Information : issue.severity==='error'?vscode.DiagnosticSeverity.Error:issue.severity==='warning'?vscode.DiagnosticSeverity.Warning:vscode.DiagnosticSeverity.Information);
      item.source=cached?'Rocketbrain SQL (cached metadata)':virtual?'Rocketbrain SQL (virtual DDL preview)':
        statement.scriptShadow?'Rocketbrain SQL (script catalog)':'Rocketbrain SQL (source model)';item.code=issue.code;found.push(item);
    }
    // Checks that only report when the inspection profile asks for them.
    for(const statement of statements)for(const issue of (statement.model.inspections||[]).filter(item=>inspectionOn(item.code)).slice(0,500)){
      const item=new vscode.Diagnostic(new vscode.Range(document.positionAt(statement.start+issue.start),document.positionAt(statement.start+issue.end)),
        issue.message,issue.severity==='error'?vscode.DiagnosticSeverity.Error:vscode.DiagnosticSeverity.Warning);
      item.source='Rocketbrain SQL';item.code=issue.code;found.push(item);
    }
    return found;
  }
  // The console of a data source is checked with the catalog of its own session. It is read once the typing stops, dropped when the
  // session or its schema changes, and read again after two minutes for changes that were made elsewhere. Consoles that see the same
  // share one catalog. Typing on does not start a second read, and what cannot be read is asked for less and less often.
  const consoleCatalogs=new Map(),consoleReports=new Map(),consoles=new Map();
  // The tables without columns that the statements of a console name, while its text is read in pieces.
  const unreadIn=new Map(),COLUMNS_AT_ONCE=100,COLUMNS_WAIT=1000;
  function leaveConsole(key){
    const id=consoles.get(key)?.id;consoles.delete(key);
    if(id===undefined||[...consoles.values()].some(item=>item.id===id))return;
    clearTimeout(consoleCatalogs.get(id)?.timer);consoleCatalogs.delete(id);
  }
  const consolesOf=id=>[...consoles.values()].filter(item=>item.id===id&&!item.document.isClosed).map(item=>item.document);
  const analysisKey=document=>profileCatalog?.analysisKey?.(document)??profileCatalog?.key(document);
  /**
   * Reads the columns of tables that the catalog of a console came without, as its data source has very many. Answers whether there are new
   * ones (isNew), and whether some are still to come (isLate) after `most` ms: a data source that is slow, or busy with something longer, is not
   * waited for. What was asked for once is not asked for again before the catalog is read anew, nor waited for from the beginning.
   */
  async function readColumns(document,names,most=Infinity){
    const id=consoles.get(document.uri.toString())?.id,known=consoleCatalogs.get(id),before=known?.catalog;
    if(!names.length||!before||!profileCatalog.columnsOf)return {isNew:false,isLate:false};
    const {asked}=known,fresh=names.filter(name=>!asked.has(name)).slice(0,COLUMNS_AT_ONCE);
    if(fresh.length){
      const reading=profileCatalog.columnsOf(document,fresh).then(columns=>{
        if(disposed||known.asked!==asked||consoleCatalogs.get(id)!==known||!consolesOf(id).some(own=>analysisKey(own)===id))return;
        known.catalog=withColumns(known.catalog,columns);
        known.named=[...new Set([...known.named,...columns.keys()])].slice(-COLUMNS_AT_ONCE);
        for(const own of consolesOf(id))events.fire(own);
        analyzeInTurn(consolesOf(id));
      }).catch(()=>{/* They stay unread, and nothing is said about them. */});
      for(const name of fresh)asked.set(name,{reading,at:Date.now()});
    }
    const awaited=names.map(name=>asked.get(name)).filter(Boolean),until=Math.max(0,...awaited.map(({at})=>at))+most;let isLate=false,timer;
    await Promise.race([Promise.all(awaited.map(({reading})=>reading)),
      ...(until<Infinity?[new Promise(resolve=>{timer=setTimeout(()=>{isLate=true;resolve();},Math.max(0,until-Date.now()));})]:[])]);
    clearTimeout(timer);
    return {isNew:known.catalog!==before,isLate};
  }
  function forgetConsole(key){unreadIn.delete(key);forgetLong(key);forgetGrammar(key);keptModels.delete(key);consoleReports.delete(key);leaveConsole(key);}
  /**
   * What is known of the data source of a console. Without a session it is what was read last of the source, as Database Explorer shows it. A session has
   * a read of its own, as it sees what its statements made. Until that is there, it is what this session saw before or what was read last of its schema.
   */
  function consoleCatalog(document){
    const own=documents.sourceOf(document);
    if(own?.isKnown&&own.schema===undefined){leaveConsole(document.uri.toString());return documents.peek(document);}
    const catalog=sessionCatalog(document,own);
    if(catalog||!own?.isKnown)return catalog;
    const last=documents.peek(document),{before}=consoleCatalogs.get(consoles.get(document.uri.toString())?.id)??{};
    return before&&!(last?.loadedAt>before.loadedAt)?before:last;
  }
  /** Whether consoleCatalog answers with what was there before the last change in the session. A name that is not there may be a new one, so none is judged then. */
  function isBehind(document){
    const own=documents.sourceOf(document);
    return Boolean(own?.isKnown)&&own.schema!==undefined&&!sessionCatalog(document,own)&&consoleCatalogs.get(consoles.get(document.uri.toString())?.id)?.isChanged===true;
  }
  function sessionCatalog(document,own){
    const key=document.uri.toString(),id=analysisKey(document);
    if(!id)return undefined;
    const seen=consoles.get(key),place=own?.isKnown?JSON.stringify([own.id,own.schema]):undefined,old=seen&&seen.id!==id&&seen.place===place&&place!==undefined?consoleCatalogs.get(seen.id):undefined;
    if(seen?.id!==id)leaveConsole(key);
    consoles.set(key,{document,id,place});
    let known=consoleCatalogs.get(id);
    if(!known)consoleCatalogs.set(id,known={catalog:undefined,before:old?.catalog??old?.before,isChanged:Boolean(old),until:0,failures:0,changes:0,reading:false,timer:undefined,asked:new Map(),named:[]});
    if(known.reading||known.until>Date.now())return known.catalog;
    clearTimeout(known.timer);
    known.timer=setTimeout(()=>readConsoles(id,known),350);known.timer.unref?.();
    return known.catalog;
  }
  async function readConsoles(id,known){
    if(disposed)return;
    const open=()=>consolesOf(id);
    const reader=open().find(document=>analysisKey(document)===id);
    if(reader){
      let catalog;
      const {changes}=known;
      known.reading=true;
      try{catalog=await profileCatalog.read(reader,known.named);}catch{/* Without a catalog only the checks of the text stay; another try follows after a while. */}
      known.reading=false;
      if(disposed||consoleCatalogs.get(id)!==known)return;
      if(analysisKey(reader)===id){
        if(catalog?.semanticContextObserved||catalog&&liveDialect?.(reader)){known.catalog=catalog;known.before=undefined;known.asked=new Map();}
        known.failures=catalog?0:known.failures+1;
        known.until=changes!==known.changes?0:Date.now()+(catalog?120000:Math.min(120000,15000*2**known.failures));
        for(const document of open())events.fire(document);
      }
    }
    analyzeInTurn(open());
  }
  // Database Explorer connected or was refreshed. The lists stay until they are read again.
  function renewConsoles(isMeant=()=>true){for(const [id,known] of consoleCatalogs)if(consolesOf(id).some(isMeant)){known.changes++;known.until=0;}}
  /** A session takes over what was read of its schema for Database Explorer or another console, when that is newer than its own read. */
  function takeNewer(document){
    const known=consoleCatalogs.get(consoles.get(document.uri.toString())?.id),now=documents.peek(document);
    if(!known?.catalog||known.reading||!now?.semanticContextObserved||!(now.loadedAt>known.catalog.loadedAt))return;
    clearTimeout(known.timer);
    Object.assign(known,{catalog:now,until:Date.now()+120000,failures:0,asked:new Map()});
  }
  function inspectConsole(document){
    lookAt(document);
    // The inspections know what to leave out while the catalog is behind, the older checks do not.
    const key=document.uri.toString(),base=looked.get(key)?.isInspected||!isBehind(document)?consoleCatalog(document):undefined,seen=consoleReports.get(key),text=document.getText();
    if(seen?.version===document.version&&seen.base===base)return;
    consoleReports.set(key,{version:document.version,base});
    const live=liveDialect?.(document);
    // While somebody types, a statement is not finished: what is wrong with it is told once the typing pauses, also when the catalog comes
    // in between.
    if(isLongText(text)||live&&(longTimers.has(key)||seen&&seen.version!==document.version)){checkLong(document,live,base);return;}
    if(live){checkLive(document,live,base);return;}
    const opts=catalogOptions(base),known=base&&['mysql','mariadb'].includes(base.dialect),ddlModel=require('./ddl-model');
    const split=engine().statementRanges(text,{...opts,documentSqlModes:Boolean(known)&&ddlModel.scriptCatalogSupported(base)});
    if(split.statements.length>LONG_STATEMENTS||split.unknown.some(issue=>issue.reason==='SQL token limit reached.')){checkLong(document,live,base);return;}
    forgetLong(key);
    if(!known){mark(document,[...dmlDiagnostics(document,text,split.statements,undefined),...grammarDiagnostics(document,text,split.statements,opts)]);return;}
    // The inspections find what the statements have wrong.
    if(looked.get(key)?.isInspected){mark(document,grammarDiagnostics(document,text,split.statements,opts));return;}
    const statements=ddlModel.analyzeLiveDdlScript(text,base,split)?.statements??statementModels(document,text,base,opts,split.statements).statements;
    mark(document,[...dmlDiagnostics(document,text,statements.filter(statement=>!statement.contextUncertain),opts.sqlMode),...statementIssues(document,statements),...grammarDiagnostics(document,text,split.statements,opts)]);
  }
  // When something changed for many consoles at once, one of them is analyzed at once, and the others one after the other: those on the screen first. Between two the editor hears of the keys.
  const waiting=new Set();let isAnalyzing=false;
  function analyzeInTurn(documents){
    for(const document of documents)waiting.add(document);
    if(!isAnalyzing&&waiting.size){isAnalyzing=true;analyzeNext();}
  }
  function analyzeNext(){
    const shown=(vscode.window.visibleTextEditors??[]).map(editor=>editor.document).find(document=>waiting.has(document)),document=shown??waiting.values().next().value;
    if(!document||disposed){waiting.clear();isAnalyzing=false;return;}
    waiting.delete(document);setImmediate(analyzeNext);
    try{if(!document.isClosed)analyzeDocument(document);}catch(error){output?.appendLine(`SQL analysis: ${error.stack??error}`);}
  }
  function analyzeDocument(document){
    if(disposed||!config().get('enabled',true)||document.languageId!=='sql'){sqlLive?.forget(document);return {state:'disabled',statements:[]};}
    if(document.uri.scheme==='file'&&isProjectExcluded(document.uri)){
      unmark(document);
      return {state:'disabled',reason:'project-excluded',statements:[]};
    }
    if(require('./federated-select').isFederatedDocument(document)){unmark(document);return {state:'disabled',statements:[]};}
    if(isProfileConsole(document)){if(vscode.workspace.isTrusted)inspectConsole(document);else unmark(document);return {state:'disabled',statements:[]};}
    const key=document.uri.toString(),previous=cache.get(key),trusted=vscode.workspace.isTrusted;
    if(document.uri.scheme===overlaySourceScheme){
      unmark(document);
      return {state:'unknown',reason:'virtual-schema-source',virtualPreview:true,statements:[],executedSql:false};
    }
    let preview=vscode.workspace.isTrusted?ddlPreviews.get(key):null;
    if(ddlPreviews.get(key)?.type==='overlay'&&(!preview||!overlayCurrent(preview))){
      const diagnostic=new vscode.Diagnostic(new vscode.Range(0,0,0,0),
        'Reapply this saved virtual schema to the editor or exit the preview. The catalog or saved definition changed.',
        vscode.DiagnosticSeverity.Information);
      diagnostic.code='sql.virtual.overlay.stale';diagnostic.source='Rocketbrain SQL (saved virtual schema)';
      unmark(document);collection.set(document.uri,[diagnostic]);
      return {state:'unknown',reason:'virtual-schema-stale',virtualPreview:true,statements:[],executedSql:false};
    }
    const configured=preview?null:configuredScope(document);
    if(configured){
      try{preview=resolutionScopes.loadScope(configured.folder,configured.rule,scopeCache);}
      catch(error){
        const diagnostic=new vscode.Diagnostic(new vscode.Range(0,0,0,0),
          error.code==='ENOENT'?'The configured DDL catalog could not be opened.':error.message,
          vscode.DiagnosticSeverity.Information);
        diagnostic.code='sql.scope.unavailable';diagnostic.source='Rocketbrain SQL (resolution scope)';
        unmark(document);collection.set(document.uri,[diagnostic]);
        return {state:'unknown',reason:'configured-catalog-unavailable',virtualPreview:true,statements:[],executedSql:false};
      }
    }
    const own=lookAt(document,preview),seed=preview?.model??metadata,mode=preview?undefined:fileMode(document);
    if(previous?.version===document.version&&previous.epoch===epoch&&previous.preview===preview&&previous.trusted===trusted&&previous.mode===mode)return previous.value;
    const text=document.getText(),opts=options();
    let statements=[];
    if(isLongText(text)){if(own?.state==='foreign')checkOwn(document,own);else checkLong(document,undefined,seed);return {state:'unknown',reason:'document-size-limit',statements:[]};}
    if (!seed) {
      const parts = engine().statementRanges(text, opts).statements;
      if (own?.state === 'foreign') checkOwn(document, own);
      else if (parts.length > LONG_STATEMENTS) checkLong(document, undefined, undefined);
      else { forgetLong(key); mark(document, dmlDiagnostics(document, text, parts, undefined)); }
      return { state:'not-connected', statements:[] };
    }
    const ddlModel=require('./ddl-model');
    const observeLocalModes=vscode.workspace.isTrusted&&ddlModel.scriptCatalogSupported(seed);
    const split=preview?null:engine().statementRanges(text,{...opts,documentSqlModes:observeLocalModes});
    const virtual=preview?ddlModel.analyzeDdlScript(text,seed):null;
    // Playground does not apply preceding DDL to the live catalog. Keep the normal priorContextChange
    // guard for navigation and refactoring, including after a USE or a SQL mode change.
    const automatic=!preview&&mode!=='Playground'&&vscode.workspace.isTrusted?ddlModel.analyzeLiveDdlScript(text,seed,split):null;
    const parts=split?.statements||[];
    const read=virtual?.statements||automatic?.statements?{statements:virtual?.statements||automatic.statements,contextChanged:false}:statementModels(document,text,metadata,opts,parts),{contextChanged}=read;
    statements=read.statements;
    const cached = preview?.type === 'local' ? undefined : metadata?.cachedMetadata;
    const diagnostics=dmlDiagnostics(document, text, statements.filter(statement=>!statement.contextUncertain), opts.sqlMode);
    for(const transition of automatic?.modeTransitions||[]){
      const item=new vscode.Diagnostic(new vscode.Range(document.positionAt(transition.start),document.positionAt(transition.end)),
        'Later statements are analyzed with the declared document SQL mode. This does not change an open console session.',
        vscode.DiagnosticSeverity.Information);
      item.code='sql.script.sessionMode';item.source='Rocketbrain SQL (script mode)';diagnostics.push(item);
    }
    if(preview?.type==='overlay'){
      const diagnostic=new vscode.Diagnostic(new vscode.Range(0,0,0,0),
        'Using saved virtual schema '+preview.report.label+'. This editor is for SQL analysis.',
        vscode.DiagnosticSeverity.Information);
      diagnostic.source='Rocketbrain SQL (saved virtual schema)';
      diagnostic.code='sql.virtual.overlay.active';
      diagnostics.push(diagnostic);
    }
    if (cached) {
      const diagnostic = new vscode.Diagnostic(new vscode.Range(0, 0, 0, 0),
        'Using cached ' + cached.database + ' metadata captured ' + cached.capturedAt + '. Live schema and query validity are unverified.',
        vscode.DiagnosticSeverity.Information);
      diagnostic.source = 'Rocketbrain SQL (cached metadata)';
      diagnostic.code = 'sql.catalog.cached';
      diagnostics.push(diagnostic);
    }
    diagnostics.push(...statementIssues(document,statements,{cached,virtual}));
    if(split&&!cached&&own?.state!=='foreign')diagnostics.push(...grammarDiagnostics(document,text,parts,opts));
    for(const issue of virtual?.unknown||[]){
      const at=document.positionAt(issue.start||0);
      const item=new vscode.Diagnostic(new vscode.Range(at,at),issue.reason,vscode.DiagnosticSeverity.Information);
      item.source='Rocketbrain SQL (virtual DDL preview)';item.code='sql.virtual.incomplete';diagnostics.push(item);
    }
    for(const issue of automatic?.unknown||[]){
      const at=document.positionAt(issue.start||0);
      const item=new vscode.Diagnostic(new vscode.Range(at,at),issue.reason,vscode.DiagnosticSeverity.Information);
      item.source='Rocketbrain SQL (script catalog)';item.code='sql.script.incomplete';diagnostics.push(item);
    }
    if(automatic?.changes.length){
      const at=document.positionAt(automatic.changes[0].start);
      const item=new vscode.Diagnostic(new vscode.Range(at,at),
        'Supported changes are modeled for later statements in this editor. No DDL was sent to the database.',vscode.DiagnosticSeverity.Information);
      item.source='Rocketbrain SQL (script catalog)';item.code='sql.script.catalog';diagnostics.push(item);
    }
    if(own?.state==='foreign')checkOwn(document,own);else mark(document,desktop?diagnostics.filter(item=>!NOTES.has(item.code)):diagnostics);
    // Behind the hundredth statement of a plain script the checks go on statement by statement.
    if(own?.state==='foreign'){/* It is checked by its own dialect. */}else if(!preview&&!virtual&&!automatic&&!cached&&parts.length>LONG_STATEMENTS)checkLong(document,undefined,seed);else forgetLong(key);
    const states=statements.map(s=>s.model.state),value={state:states.includes('invalid')?'invalid':states.includes('unknown')||contextChanged||parts.length>100||split?.unknown.length?'unknown':'known',contextMayChange:contextChanged,unknown:split?.unknown||[],catalogObservedAt:metadata?.loadedAt||null,catalogVisibility:metadata?.visibility||'not-observed',validityVerified:false,executedSql:false,statements};
    if(virtual)Object.assign(value,{state:virtual.state,contextMayChange:virtual.contextMayChange,
      unknown:virtual.unknown,catalogObservedAt:seed.loadedAt||null,catalogVisibility:seed.visibility,
      virtualPreview:true,ddlChanges:virtual.changes,...(preview.configuredScope?{configuredScope:preview.configuredScope}:{}),
      ...(preview.type==='overlay'&&{virtualSchema:structuredClone(preview.report)})});
    if(automatic)Object.assign(value,{state:automatic.state,contextMayChange:automatic.contextMayChange,
      scriptCatalog:true,unknown:automatic.unknown,ddlChanges:automatic.changes,sqlModeTransitions:automatic.modeTransitions});
    if (cached) Object.assign(value, { state: 'unknown', cachedMetadata: structuredClone(cached) });
    cache.set(key,{version:document.version,epoch,preview,trusted,mode,value});return value;
  }
  function locate(document,position){const offset=document.offsetAt(position),report=analyzeDocument(document),statement=report.statements.find(s=>offset>=s.start&&offset<=s.end);return statement?{...statement,offset:offset-statement.start,scriptCatalog:statement.scriptCatalog}:null;}
  function scriptContextAt(document,offset){
    if(document.languageId!=='sql'||!Number.isInteger(offset))return false;
    const scope=locate(document,document.positionAt(offset));
    return Boolean(scope?.priorContextChange||scope?.contextUncertain);
  }
  function navigationReady(document, scope) {
    return Boolean(objectDefinition && metadata && !metadata.cachedMetadata && scope && !scope.priorContextChange &&
      !disposed && !document.isClosed && vscode.workspace.isTrusted && config().get('enabled', true) &&
      !virtualActive(document) && !require('./federated-select').isFederatedDocument(document));
  }
  function retainedNavigation(document, scope) {
    const snapshot=navigationCache.get(document.uri.toString());
    return snapshot?.version===document.version&&snapshot.epoch===epoch&&snapshot.start===scope.start?snapshot:undefined;
  }
  function localDefinitions(document, scope) {
    return engine().definitionsAt(scope.model,scope.offset,{skipImplicit:true}).map(value=>new vscode.Location(document.uri,
      new vscode.Range(document.positionAt(scope.start+value.start),document.positionAt(scope.start+value.end))));
  }
  async function resolveLiveTarget(scope, snapshot, observed, assertCurrent) {
    const { liveNavigation } = require('./sql-live-navigation');
    assertCurrent();
    let remote = [];
    let target = liveNavigation(scope.model.text, scope.offset, snapshot, observed);
    if (target?.endpoints && joinCatalog) {
      const found = await joinCatalog({ endpoints: target.endpoints, includeEdges: false });
      assertCurrent();
      remote = found.tables;
      target = liveNavigation(scope.model.text, scope.offset, snapshot, observed, remote);
    }
    return { target, remote };
  }
  function reportCallDefinitionFailure(document, scope, phase, error, currentLine) {
    if (!output) return;
    const statement = scope?.model.text ?? currentLine;
    if (typeof statement !== 'string') return;
    const { standaloneProcedureCall } = require('./sql-routine-references');
    let tokens;
    try { tokens = engine().sourceTokens(statement, options()); } catch { return; }
    if (tokens[0]?.kind !== 'word' || tokens[0].upper !== 'CALL') return;
    const call = standaloneProcedureCall(tokens, metadata?.database);
    const matches = call && Array.isArray(metadata?.routines) ?
      metadata.routines.filter(routine => String(routine?.type).toLowerCase() === 'procedure' &&
        typeof routine.name === 'string' && routine.name.toLowerCase() === call.name.toLowerCase()).length : undefined;
    const code = typeof error?.code === 'string' && /^(?:ER_|ROCKETBRAIN_)[A-Z0-9_]{1,72}$/.test(error.code) ? error.code : undefined;
    output.appendLine('Stored procedure declaration unavailable: ' + JSON.stringify({
      phase, dialect: metadata?.dialect, revision: epoch, catalog: !metadata ? 'missing' : metadata.cachedMetadata ? 'cached' : 'live',
      routinesLoaded: metadata?.coverage?.routines === 'loaded', localProcedureMatches: matches,
      directCall: Boolean(call), qualified: Boolean(call && tokens[2]?.value === '.'),
      nameAtCursor: call && scope ? call.start <= scope.offset && scope.offset <= call.end : undefined,
      earlierContextChanged: Boolean(scope?.priorContextChange), statementContextUncertain: Boolean(scope?.contextUncertain),
      profileConsole: Boolean(isProfileConsole(document)), code
    }));
  }
  async function liveDefinition(document, scope, token) {
    const navigation=require('./sql-live-navigation');
    const snapshot=metadata, generation=epoch, version=document.version, observed=options();
    const revision=ownDialects?.revision;
    const current=()=>!token?.isCancellationRequested&&document.version===version&&generation===epoch&&snapshot===metadata&&revision===ownDialects?.revision&&navigationReady(document,scope);
    const assertCurrent=()=>{if(!current())throw Error('The SQL editor or database changed. Resolve the definition again.');};
    let phase = 'resolve-routine-target';
    try {
      const { target, remote } = await resolveLiveTarget(scope, snapshot, observed, assertCurrent);
      assertCurrent();
      if(target?.local)return [new vscode.Location(document.uri,new vscode.Range(
        document.positionAt(scope.start+target.local.start),document.positionAt(scope.start+target.local.end)))];
      if(!target?.object){
        reportCallDefinitionFailure(document,scope,phase);
        return [];
      }
      phase = 'resolve-live-definition';
      const destination=await objectDefinition({...target,sqlMode:observed.sqlMode},assertCurrent,stage=>{phase=stage;});
      assertCurrent();
      if(!destination){
        reportCallDefinitionFailure(document,scope,phase);
        return [];
      }
      const key=document.uri.toString();
      let currentFrame=retainedNavigation(document,scope);
      if(!currentFrame){
        if(navigationCache.size>=32)navigationCache.delete(navigationCache.keys().next().value);
        currentFrame={version,epoch:generation,start:scope.start,remote,verified:new Set()};
        navigationCache.set(key,currentFrame);
      }else if(remote.length)currentFrame.remote=remote;
      if(currentFrame.verified.size<32)currentFrame.verified.add(navigation.identityOf(target.object));
      return [destination];
    } catch (error) {
      if (!token?.isCancellationRequested) reportCallDefinitionFailure(document, scope, current() ? phase : 'stale-source-or-catalog', error);
      return [];
    }
  }
  function provideDefinition(document,position,token){
    const scope=locate(document,position);
    if(!scope){
      reportCallDefinitionFailure(document,undefined,'statement-not-available',undefined,document.lineAt?.(position.line)?.text);
      return [];
    }
    const local=localDefinitions(document,scope);
    if (local.length) return local;
    if (!navigationReady(document,scope)) {
      reportCallDefinitionFailure(document,scope,'navigation-unavailable');
      return local;
    }
    return liveDefinition(document,scope,token);
  }
  async function provideManagedDefinition(document, position, token) {
    const scope = await captureDedicatedCompletion(document, position);
    if (!scope || token?.isCancellationRequested || !scope.isCurrent()) return [];
    const local = localDefinitions(document, scope);
    if (local.length) return local;
    const target = require('./sql-live-navigation').liveNavigation(
      scope.model.text, scope.offset, scope.catalog, scope.options);
    if (!scope.isCurrent()) return [];
    if (target?.local) return [new vscode.Location(document.uri, new vscode.Range(
      document.positionAt(scope.start + target.local.start), document.positionAt(scope.start + target.local.end)))];
    if (!target?.object || !managedObjectDefinition) return [];
    try {
      const destination = await managedObjectDefinition(document,
        { ...target, sqlMode: scope.options.sqlMode },
        () => !token?.isCancellationRequested && scope.isCurrent());
      return scope.isCurrent() && !token?.isCancellationRequested && destination ? [destination] : [];
    } catch (error) {
      if (!token?.isCancellationRequested && scope.isCurrent()) {
        output?.appendLine('Managed SQL definition unavailable: ' + error.message);
      }
      return [];
    }
  }
  async function resolveObjectAtCursor(resource, { copying = false } = {}) {
    const editor = sqlEditorForAction(vscode, resource);
    const document = editor?.document;
    if (document?.languageId !== 'sql' || !['file', 'untitled'].includes(document.uri.scheme) || isProfileConsole(document)) {
      if (copying) return;
      throw Error('Open a SQL editor on the active MySQL or MariaDB connection.');
    }
    const frame = liveCatalogIdentity?.();
    const scope = locate(document, editor.selection.active);
    const snapshot = metadata, generation = epoch, version = document.version;
    const offset = document.offsetAt(editor.selection.active);
    if (!frame || frame.database !== snapshot?.database || !navigationReady(document, scope) || scope.contextUncertain) {
      if (copying) return;
      throw Error('Open a trusted SQL editor with current server metadata.');
    }
    const assertCurrent = () => {
      const live = liveCatalogIdentity();
      if (!live || live.connection !== frame.connection || live.epoch !== frame.epoch || live.database !== frame.database ||
          generation !== epoch || snapshot !== metadata || document.version !== version ||
          !navigationReady(document, scope) || isProfileConsole(document) || document.offsetAt(editor.selection.active) !== offset ||
          vscode.window.activeTextEditor !== editor) {
        throw Error('The SQL editor or connection changed. Choose the table again.');
      }
    };
    const local = localDefinitions(document, scope);
    if (local.length) {
      if (copying) return { position: local.length === 1 ? local[0].range.start : undefined, document, assertCurrent };
      throw Error('Place the cursor on a physical database object or column.');
    }
    try {
      let { target } = await resolveLiveTarget(scope, snapshot, options(), assertCurrent);
      if (copying && Number.isInteger(target?.local?.start)) {
        assertCurrent();
        return { position: document.positionAt(scope.start + target.local.start), document, assertCurrent };
      }
      if (copying && target?.object && !target.observed && confirmObjectReference) {
        target = await confirmObjectReference(target.object, assertCurrent);
      }
      assertCurrent();
      return { target, editor, document, assertCurrent, dialect: snapshot.dialect };
    } catch (error) {
      if (!copying) throw error;
      assertCurrent();
    }
  }
  async function openTableAtCursor(resource) {
    const { target, document, assertCurrent } = await resolveObjectAtCursor(resource);
    if (!target?.observed || target.member || !['table', 'view'].includes(target.object?.kind)) {
      throw Error('Place the cursor on a live table or view name.');
    }
    return openTableData(target.object, document, assertCurrent);
  }
  async function revealObjectAtCursor(resource) {
    const { target, editor, document, assertCurrent } = await resolveObjectAtCursor(resource);
    if (!target?.object) throw Error('Place the cursor on a live database object or column.');
    return revealDatabaseObject(target.object, target.member?.name, document, () => {
      assertCurrent();
      if (vscode.window.activeTextEditor !== editor) throw Error('Return to the SQL editor and choose the object again.');
    });
  }
  async function captureExplorerTarget(resource) {
    const { target, document, assertCurrent } = await resolveObjectAtCursor(resource);
    return target?.object && { object: target.object, column: target.member?.name, document, assertCurrent };
  }
  async function captureCopyReference(resource) {
    const captured = await resolveObjectAtCursor(resource, { copying: true });
    if (!captured) return;
    const { target, position, document, assertCurrent, dialect } = captured;
    const { observedObjectReference, fileReference } = require('./sql-copy-reference');
    const text = position ? fileReference(vscode, document, position.line) : observedObjectReference(target, dialect);
    if (text) return { text, assertCurrent };
  }
  async function resolveColumnOrigin(document,position,token){
    const scope=locate(document,position);
    if(!objectColumnOrigin||!navigationReady(document,scope))throw Error('Open a SQL SELECT editor with live database metadata.');
    const version=document.version,generation=epoch,snapshot=metadata,key=document.uri.toString();
    columnOrigins.delete(key);
    const assertCurrent=()=>{
      if(token?.isCancellationRequested||document.version!==version||epoch!==generation||snapshot!==metadata||!navigationReady(document,scope))
        throw Error('The SQL editor or database changed. Resolve the column origin again.');
    };
    const found=await objectColumnOrigin({text:scope.model.text,offset:scope.offset,catalog:snapshot,options:options()},assertCurrent);
    assertCurrent();
    if(columnOrigins.size>=32&&!columnOrigins.has(key))columnOrigins.delete(columnOrigins.keys().next().value);
    columnOrigins.set(key,{version,generation,start:scope.start+found.selectedStart,end:scope.start+found.selectedEnd,quickExplanation:found.quickExplanation});
    return found;
  }
  function provideHover(document,position){
    const scope=locate(document,position);
    if(!scope)return null;
    const value=engine().hoverAt(scope.model,scope.offset),markdown=new vscode.MarkdownString();
    if(value)markdown.appendText(value);
    if(value&&scope.scriptShadow)markdown.appendText('\n\nScript catalog from preceding statements in this editor.');
    const traced=columnOrigins.get(document.uri.toString()),offset=document.offsetAt(position);
    if(navigationReady(document,scope)&&traced?.version===document.version&&traced.generation===epoch&&offset>=traced.start&&offset<traced.end){
      if(value)markdown.appendText('\n\n');
      markdown.appendText(traced.quickExplanation);
      return new vscode.Hover(markdown);
    }
    if(metadata?.cachedMetadata&&!virtualActive(document)&&value){
      markdown.appendText('\nCached metadata captured '+metadata.cachedMetadata.capturedAt);
    }
    if(navigationReady(document,scope)){
      const navigation=require('./sql-live-navigation'),retained=retainedNavigation(document,scope);
      const target=engine().definitionsAt(scope.model,scope.offset,{skipImplicit:true}).length?undefined:
        navigation.liveNavigation(scope.model.text,scope.offset,metadata,options(),retained?.remote);
      const verified=target?.object&&retained?.verified.has(navigation.identityOf(target.object));
      const info=navigation.quickInfo(target,verified);
      if(info){if(value)markdown.appendText('\n\n');markdown.appendText(info);return new vscode.Hover(markdown);}
    }
    return value?new vscode.Hover(markdown):null;
  }
  async function provideManagedHover(document, position) {
    const scope = await captureDedicatedCompletion(document, position);
    if (!scope || !scope.isCurrent()) return null;
    const value = engine().hoverAt(scope.model, scope.offset);
    const navigation = require('./sql-live-navigation');
    const target = navigation.liveNavigation(scope.model.text, scope.offset, scope.catalog, scope.options);
    const info = navigation.quickInfo(target);
    if (!scope.isCurrent() || !value && !info) return null;
    const markdown = new vscode.MarkdownString();
    if (value) markdown.appendText(value);
    if (info) markdown.appendText((value ? '\n\n' : '') + info);
    return new vscode.Hover(markdown);
  }
  function documentationAt(document,position){
    const hover=provideHover(document,position);
    const text=hover?.contents?.map(part=>typeof part==='string'?part:part?.value||'').filter(Boolean).join('\n\n');
    return text||null;
  }
  const renameEngine=()=>require('./sql-rename');
  // Without the analysis of MySQL and its metadata, names that only one statement knows can still be followed in it.
  const renamedInStatement=document=>document.languageId!=='sql'||isProfileConsole(document)||!metadata;
  function statementNames(document,token){
    if(disposed||document.isClosed||token?.isCancellationRequested)throw new Error('SQL rename was cancelled or the document was closed.');
    if(document.languageId==='sql'&&virtualActive(document))throw new Error('Exit the virtual DDL preview before renaming SQL symbols.');
    const catalog=document.languageId!=='sql'?undefined:isProfileConsole(document)?consoleCatalog(document):metadata;
    return {dialect:(document.languageId==='sql'?liveDialect?.(document):undefined)??catalog?.dialect??{'rocketbrain-sqlite':'sqlite','duckdb-sql':'duckdb','rocketbrain-jdbc':'generic'}[document.languageId]??'mysql',ansiQuotes:(catalog?.sqlMode??[]).includes?.('ANSI_QUOTES')===true};
  }
  /** The names of the statement at a place, or of the whole text, as Find Usages reads them: { start, end, references } of the text from start to end. */
  function namesAt(document,position,token,whole=false){
    const {catalogLookup,sqlReferences}=require('./sql-usages'),options=statementNames(document,token),text=document.getText(),offset=document.offsetAt(position);
    const catalog=isProfileConsole(document)?consoleCatalog(document):undefined,lookup=catalog&&catalogLookup(catalog);
    if(whole)return {start:0,end:text.length,references:sqlReferences(text,{...options,lookup})};
    const {starts,ends}=require('./query-execution-settings').statementBounds(text,{dialect:options.dialect,noBackslashEscapes:Boolean(catalog?.sqlMode?.includes?.('NO_BACKSLASH_ESCAPES'))});
    const at=ends.findIndex(end=>offset<=end),start=starts[at],end=ends[at];
    return at<0||offset<start?undefined:{start,end,references:sqlReferences(text.slice(start,end),{...options,lookup})};
  }
  // The analysis of MySQL reads neither the consoles of the other engines nor a file without a connection. What their names stand for is read
  // in the statement alone and in the catalog of the console.
  const followsNames=document=>!disposed&&document.languageId==='sql'&&renamedInStatement(document)&&config().get('enabled',true)&&vscode.workspace.isTrusted&&!virtualActive(document)&&!require('./federated-select').isFederatedDocument(document);
  const placeIn=(document,{start,end},from=0)=>new vscode.Location(document.uri,new vscode.Range(document.positionAt(from+start),document.positionAt(from+end)));
  async function provideNamedDefinition(document,position,token){
    if(!followsNames(document))return [];
    try{
      const {version}=document,names=namesAt(document,position,token),revision=ownDialects?.revision;
      if(!names)return [];
      const found=require('./sql-usages').declarationAt(document.getText().slice(names.start,names.end),document.offsetAt(position)-names.start,names);
      if(!found?.object)return found?[placeIn(document,found,names.start)]:[];
      const place=await sourceDefinition?.(document,found.object);
      return place&&!token?.isCancellationRequested&&!document.isClosed&&document.version===version&&revision===ownDialects?.revision&&followsNames(document)?[place]:[];
    }catch(error){
      if(!token?.isCancellationRequested)output?.appendLine?.('SQL definition unavailable: '+error.message);
      return [];
    }
  }
  // A file of Database mode that belongs to no data source (known-names.js).
  const isLooseFile=document=>!disposed&&fileNames?.isFor(document)===true&&config().get('enabled',true)&&vscode.workspace.isTrusted&&!isProfileConsole(document)&&!configuredScope(document)&&!virtualActive(document)&&!require('./federated-select').isFederatedDocument(document);
  /** What a name of such a file stands for: a place in its own statement, or the definitions in all the data sources of its dialect that have it. */
  async function provideFileDefinition(document,position,token){
    try{
      const {version}=document,text=document.getText(),offset=document.offsetAt(position),file=await fileNames.read(document),isCurrent=()=>!token?.isCancellationRequested&&document.version===version&&isLooseFile(document);if(!file||!isCurrent())return [];
      const {catalogLookup,declarationAt}=require('./sql-usages'),dialect=require('./syntax').dialectOf(file.id)??'generic',{starts,ends}=require('./query-execution-settings').statementBounds(text,{dialect}),at=ends.findIndex(end=>offset<=end),start=starts[at];if(at<0||offset<start)return [];
      const part=text.slice(start,ends[at]),find=options=>declarationAt(part,offset-start,{dialect,...options}),own=find({});if(own&&!own.object)return [placeIn(document,own,start)];
      // The names of DDL files lead there by a provider of their own (ddl-sources.js).
      if(file.isDdl)return [];
      const targets=new Map();
      for(const {id,catalogs} of file.parts??[])for(const catalog of catalogs){
        const lookup=catalogLookup(catalog),object=find({lookup,ansiQuotes:Boolean(catalog.sqlMode?.includes?.('ANSI_QUOTES'))})?.object;if(!object||!['table','view','column'].includes(object.kind))continue;
        const name=object.table??object.name,table=lookup([...object.schema?[{value:object.schema}]:[],{value:name}]);if(!table||object.kind==='column'&&!table.columns.some(column=>column.toLowerCase()===object.name.toLowerCase()))continue;
        targets.set(JSON.stringify([id,table.schema,table.name,object.kind,object.name]),{id,object:{...object,schema:table.schema}});
      }
      const places=await Promise.all([...targets.values()].slice(0,MOST_PLACES).map(async target=>{try{return await definitionIn(target.id,target.object);}catch(error){output?.appendLine?.('SQL definition unavailable: '+error.message);return undefined;}}));
      return isCurrent()?places.filter(Boolean):[];
    }catch(error){if(!token?.isCancellationRequested)output?.appendLine?.('SQL definition unavailable: '+error.message);return [];}
  }
  /** Related Symbol: the definition of what the caret is on, or a list with the foreign keys around it. On a keyword, an alias and a name that nobody knows it does nothing. */
  async function relatedSymbol(){
    const document=vscode.window.activeTextEditor?.document,position=vscode.window.activeTextEditor?.selection.active;
    if(disposed||document?.languageId!=='sql'||!position||!vscode.workspace.isTrusted||virtualActive(document))return undefined;
    const {version}=document,isCurrent=()=>!disposed&&!document.isClosed&&document.version===version,go=places=>places.length?vscode.commands.executeCommand('editor.action.goToLocations',document.uri,position,places,'goto'):undefined;
    if(!isProfileConsole(document)){const places=await provideAnyDefinition(document,position);return isCurrent()?go((places??[]).filter(place=>String(place.uri)!==String(document.uri))):undefined;}
    const names=namesAt(document,position);if(!names)return undefined;
    const {constraintIn,relatedSymbols}=require('./related-symbol'),catalog=consoleCatalog(document),target=require('./sql-usages').declarationAt(document.getText().slice(names.start,names.end),document.offsetAt(position)-names.start,names)?.object;
    const rows=relatedSymbols(catalog,target);if(!rows.length)return undefined;
    const answer=rows.length>1?await vscode.commands.executeCommand('rocketbrain.desktop.targets.choose',{title:'Choose Target',withoutFind:true,rows:rows.map(({label,detail,icon})=>({label,detail,icon}))}):{row:0},chosen=rows[answer?.row];
    if(!chosen||!isCurrent())return undefined;
    const {object,constraint}=chosen;
    try{
      let place=await sourceDefinition?.(document,object);
      if(!place&&managedObjectDefinition)place=await managedObjectDefinition(document,{object:{schema:object.schema??catalog?.database,kind:object.table?object.tableKind??'table':object.kind,name:object.table??object.name},...(object.table&&{member:{kind:'column',name:object.name}}),sqlMode:catalog?.sqlMode},isCurrent);
      if(!place||!isCurrent())return undefined;
      const text=constraint?await vscode.workspace.openTextDocument(place.uri):undefined,at=text&&constraintIn(text.getText(),constraint);
      return await go([at?placeIn(text,at):place]);
    }catch(error){return vscode.window.showErrorMessage(error.message);}
  }
  const relatedCommand=vscode.commands?.registerCommand?.('rocketbrain.sql.relatedSymbol',relatedSymbol);if(relatedCommand)subscriptions.push(relatedCommand);
  function provideNamedReferences(document,position,context,token){
    try{
      const {isLocal,usageTarget}=require('./sql-usages'),offset=document.offsetAt(position);
      const read=whole=>{const names=namesAt(document,position,token,whole);return names&&{...names,target:usageTarget(document.getText().slice(names.start,names.end),offset-names.start,names)};};
      let names=read(false);
      if(names?.target&&!isLocal(names.target))names=read(true);
      const {target}=names??{};
      return target?names.references.filter(item=>item.means.includes(target.key)&&(context.includeDeclaration||!item.declares)).map(item=>placeIn(document,item,names.start)):[];
    }catch{return [];}
  }
  const projectEngine=()=>require('./sql-project');
  const textHash=text=>require('node:crypto').createHash('sha256').update(text).digest('hex');
  function renameSnapshot(document,position,token){
    if(disposed||document.isClosed)throw new Error('SQL rename document is closed.');
    if(isProfileConsole(document))throw Error('Use the active database console for SQL rename.');
    if(token?.isCancellationRequested)throw new Error('SQL rename was cancelled.');
    if(!vscode.workspace.isTrusted)throw new Error('Trust the workspace before renaming SQL symbols.');
    if(virtualActive(document))throw new Error('Exit the virtual DDL preview before renaming SQL symbols.');
    if(metadata?.cachedMetadata)throw new Error('Connect and refresh live metadata before renaming SQL symbols.');
    if(!metadata)throw new Error('Refresh SQL metadata before renaming a local symbol.');
    if(document.languageId!=='sql')throw new Error('Open a SQL document first.');
    const text=document.getText(),scope=locate(document,position);
    if(scope?.priorContextChange||scope?.contextUncertain)throw Error('Open the live statement separately before renaming symbols in a script with preceding DDL.');
    if(!scope||scope.model.state!=='known')throw new Error('SQL rename requires a fully resolved statement and current metadata.');
    return {uri:document.uri.toString(),version:document.version,epoch,hash:textHash(text),text,scope,offset:document.offsetAt(position),options:options(),metadata};
  }
  function assertRenameSnapshot(document,snapshot,token){
    if(disposed||document.isClosed||token?.isCancellationRequested)throw new Error('SQL rename was cancelled or the document was closed.');
    if(!vscode.workspace.isTrusted||document.version!==snapshot.version||epoch!==snapshot.epoch||textHash(document.getText())!==snapshot.hash)throw new Error('SQL rename source or connection changed. Start Rename again.');
  }
  function prepareRename(document,position,token){
    if(renamedInStatement(document)){
      const text=document.getText(),offset=document.offsetAt(position),{name,places}=require('./sql-local-names').localName(text,offset,statementNames(document,token));
      const place=places.find(item=>item.start<=offset&&offset<=item.end)??places[0];
      return {range:new vscode.Range(document.positionAt(place.start),document.positionAt(place.end)),placeholder:name};
    }
    const snapshot=renameSnapshot(document,position,token),s=snapshot.scope;
    const value=renameEngine().prepareSqlRename(snapshot.text.slice(s.start,s.end),snapshot.metadata,snapshot.options,s.offset);
    assertRenameSnapshot(document,snapshot,token);
    preparedRenames.set(snapshot.uri,{version:snapshot.version,epoch:snapshot.epoch,hash:snapshot.hash,offset:snapshot.offset});
    return {range:new vscode.Range(document.positionAt(s.start+value.start),document.positionAt(s.start+value.end)),placeholder:value.name};
  }
  async function renameDocument(document,position,newName,token){
    if(renamedInStatement(document)){
      const edit=new vscode.WorkspaceEdit();
      for(const item of require('./sql-local-names').renameLocal(document.getText(),document.offsetAt(position),newName,statementNames(document,token)))edit.replace(document.uri,new vscode.Range(document.positionAt(item.start),document.positionAt(item.end)),item.text,{label:'Rename local SQL symbol'});
      return edit;
    }
    const snapshot=renameSnapshot(document,position,token),previous=preparedRenames.get(snapshot.uri);
    if(previous&&(previous.version!==snapshot.version||previous.epoch!==snapshot.epoch||previous.hash!==snapshot.hash))throw new Error('SQL rename source or connection changed after preparation. Start Rename again.');
    // Yield once so cancellation, document changes and connection changes cannot race planning.
    await Promise.resolve();assertRenameSnapshot(document,snapshot,token);
    const s=snapshot.scope,plan=renameEngine().planSqlRename(snapshot.text.slice(s.start,s.end),snapshot.metadata,snapshot.options,s.offset,newName);
    assertRenameSnapshot(document,snapshot,token);
    const edit=new vscode.WorkspaceEdit();
    for(const change of plan.edits)edit.replace(document.uri,new vscode.Range(document.positionAt(s.start+change.start),document.positionAt(s.start+change.end)),change.newText,{label:'Rename local SQL symbol'});
    preparedRenames.delete(snapshot.uri);return edit;
  }
  const inside=(root,file)=>{const relative=path.relative(root,file);return relative!== '..'&&!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative);};
  function projectTrusted(token){if(disposed)throw new Error('SQL project analysis is closed.');if(token?.isCancellationRequested)throw new Error('SQL project analysis was cancelled.');if(!config().get('enabled',true))throw new Error('SQL source analysis is disabled. Enable it before inspecting project references.');if(!vscode.workspace.isTrusted)throw new Error('Trust the workspace before inspecting SQL project references.');if(!metadata||metadata.cachedMetadata)throw new Error('Refresh live SQL metadata before inspecting project references.');}
  function projectRoots(scanOptions={}){
    const folders=(vscode.workspace.workspaceFolders||[]).filter(f=>f.uri.scheme==='file').map(f=>f.uri.fsPath);
    if(!folders.length)throw new Error('Open a local workspace before inspecting SQL project references.');
    const settings=vscode.workspace.getConfiguration('rocketbrain.sql.project');
    const configured=scanOptions.scope?.roots??settings.get('roots',[]);
    const configuredJava=scanOptions.scope?.javaRoots??settings.get('javaRoots',[]);
    function resolve(selected){
      if(!Array.isArray(selected)||selected.length>20)throw new Error('Configure at most 20 local roots for each SQL source language.');
      return [...new Set(selected.map(raw=>{
        if(typeof raw!=='string'||!raw||raw.includes('\0'))throw new Error('Use local SQL source-root paths.');
        if(!path.isAbsolute(raw)&&!raw.startsWith('file:')&&folders.length!==1)throw new Error('Use absolute SQL source-root paths in a multi-folder workspace.');
        const file=raw.startsWith('file:')?fileURLToPath(raw):path.resolve(folders[0],raw),real=fs.realpathSync(file);
        if(!folders.some(root=>inside(root,file)&&inside(fs.realpathSync(root),real))||!fs.statSync(real).isDirectory())throw new Error('SQL source roots and links must stay inside an open local workspace.');
        return real;
      }))].sort();
    }
    return {roots:resolve(Array.isArray(configured)&&!configured.length?folders:configured),javaRoots:resolve(configuredJava)};
  }
  const projectExclude='**/{node_modules,.git,.vscode-test,test-output,build,target,bin,out,.gradle,dist}/**';
  const sourceLanguage=uri=>path.extname(uri.fsPath).toLowerCase()==='.java'?'java':'sql';
  async function projectFiles({roots,javaRoots},token){
    const found=new Map();let limited=false;
    for(const [language,selected] of [['sql',roots],['java',javaRoots]])for(const root of selected){
      projectTrusted(token);const isSql=language==='sql',search={folder:root,exclude:projectExclude,most:201,token},pattern='**/*.{java,JAVA}';
      const {uris:files,isFull}=isSql?await findSqlFiles(vscode,search):{uris:await vscode.workspace.findFiles(vscode.RelativePattern?new vscode.RelativePattern(root,pattern):pattern,projectExclude,201,token)};projectTrusted(token);
      if(isFull||files.length>200)limited=true;
      for(const uri of files){
        if(uri.scheme!=='file'||!inside(root,uri.fsPath)||!isSql&&path.extname(uri.fsPath).toLowerCase()!=='.java')continue;
        found.set(uri.toString(),uri);if(found.size>200)limited=true;
      }
    }
    return {files:[...found.values()].sort((a,b)=>Number(sourceLanguage(a)==='java')-Number(sourceLanguage(b)==='java')||
      a.toString().localeCompare(b.toString())),limited};
  }
  function assertProjectFrame(frame,token,{allowCatalogChange=false}={}){
    projectTrusted(token);if(frame.projectGeneration!==projectGeneration)throw new Error('SQL source roots or workspace configuration changed. Start the source operation again.');
    if(!allowCatalogChange&&frame.epoch!==epoch)throw new Error('SQL project metadata or connection changed. Start the source operation again.');
    if(frame.database!==metadata.database||frame.dialect!==metadata.dialect)throw new Error('The SQL project database changed. Start the source operation again.');
  }
  function assertSourceRecord(record){
    const stat=fs.lstatSync(record.file);if(!stat.isFile()||stat.isSymbolicLink()||fs.realpathSync(record.file)!==record.file||stat.size>128*1024||textHash(fs.readFileSync(record.file,'utf8'))!==record.diskHash)throw new Error('SQL source changed on disk. Review the rename again.');
    if(record.document.isClosed||record.document.version!==record.version||textHash(record.document.getText())!==record.hash)throw new Error('SQL source buffer changed. Review the rename again.');
  }
  async function scanProject(target,token,scanOptions={},forRename=false){
    projectTrusted(token);
    const routine = !forRename && scanOptions.retainedRoutine === true && target?.kind === 'routine';
    const scope=projectRoots(routine ? {scope:{...scanOptions.scope,javaRoots:[]}} : scanOptions),frame={epoch,projectGeneration,database:metadata.database,dialect:metadata.dialect},observed=metadata,opts=options();
    const includeEmbeddedJava=scanOptions.includeEmbeddedJava===true;
    const sameDatabase=!target?.database||(opts.tableNameCaseSensitive===false
      ? String(target.database).toLowerCase()===observed.database.toLowerCase() : target.database===observed.database);
    let joinTables=[];
    if(routine){
      projectEngine().validateIdentifier(target.database);
      projectEngine().validateIdentifier(target.routine);
      if(!require('./sql-routine-references').routineKinds.has(target.routineKind))throw new Error('Choose a retained standalone routine definition.');
    }
    else if(sameDatabase||forRename||!joinCatalog)target=projectEngine().normalizeTarget(target,observed,opts);
    else{
      projectEngine().validateIdentifier(target.database);projectEngine().validateIdentifier(target.table);
      const visible=await joinCatalog({endpoints:[{schema:target.database,table:target.table}],includeEdges:false});
      assertProjectFrame(frame,token);
      joinTables=visible.tables;
      const catalog={database:target.database,tables:joinTables.filter(table=>table.schema===target.database),views:[]};
      target=projectEngine().normalizeTarget(target,catalog,{...opts,database:target.database});
    }
    const usageOptions={...opts,usageParameters:!forRename,dmlUsages:!forRename,joinOrigins:joinTables.length>0,joinTables};
    const inventory=await projectFiles(scope,token);assertProjectFrame(frame,token);
    const documents=[],unknownFiles=[],references=[];let totalBytes=0;
    let recognizedJavaFragments=0;
    if(inventory.limited)unknownFiles.push({reason:'SQL usage scanning is limited to 200 files across the selected roots.'});
    for(const uri of inventory.files.slice(0,200)){
      projectTrusted(token);assertProjectFrame(frame,token);
      const language=sourceLanguage(uri),java=language==='java';
      if(!java&&isProfileConsole({uri})){
        unknownFiles.push({uri:uri.toString(),reason:'This SQL file has a dedicated database profile.'});
        continue;
      }
      if(!java&&configuredScope({uri})){
        unknownFiles.push({uri:uri.toString(),reason:'A local DDL resolution scope supplies this SQL file’s catalog.'});
        continue;
      }
      try{
        const stat=fs.lstatSync(uri.fsPath),real=fs.realpathSync(uri.fsPath);
        if(!stat.isFile()||stat.isSymbolicLink()||!(java?scope.javaRoots:scope.roots).some(root=>inside(root,real)))throw new Error('SQL source files must be regular local files inside the selected roots.');
        if(stat.size>128*1024)throw new Error('SQL project files are limited to128KiB.');
        totalBytes+=stat.size;if(totalBytes>8*1024*1024)throw new Error('SQL project scanning is limited to8MiB.');
        const disk=fs.readFileSync(real,'utf8'),document=await vscode.workspace.openTextDocument(uri);assertProjectFrame(frame,token);
        if(document.isClosed)throw new Error('The SQL source document closed during project inspection.');
        const text=document.getText();totalBytes+=Math.max(0,Buffer.byteLength(text)-stat.size);if(totalBytes>8*1024*1024)throw new Error('SQL project scanning is limited to8MiB.');
        const record={uri:uri.toString(),file:real,document,version:document.version,hash:textHash(text),diskHash:textHash(disk),text,language};
        documents.push(record);
        let usages,unknown;
        if(java){
          const embedded=require('./sql-usage-sources'),report=embedded.analyzeJavaUsageDocument(text,observed,usageOptions);
          const found=embedded.usagesInJava(report,target,opts);
          usages=found.references;unknown=[...report.unknown,...found.unknown];recognizedJavaFragments+=report.fragments.length;
        }else if(routine){
          const report=require('./sql-routine-references').routineProjectReferences(text,observed,usageOptions,target);
          usages=report.references;unknown=report.unknown;
        }else{
          const report=projectEngine().analyzeProjectDocument(text,observed,usageOptions);
          usages=projectEngine().referencesInDocument(report,target,opts);unknown=report.unknown;
        }
        references.push(...usages.map(ref=>({...ref,uri:record.uri})));
        if(unknown.length)unknownFiles.push({uri:record.uri,language,unresolvedCount:unknown.length,reasons:unknown.slice(0,10),
          reason:java?'Some embedded SQL has uncertain binding, source context or source location.':'Some SQL statements have unresolved bindings.'});
      }catch(error){assertProjectFrame(frame,token);unknownFiles.push({uri:uri.toString(),reason:error.message});}
    }
    const completedInventory=await projectFiles(scope,token);assertProjectFrame(frame,token);if(completedInventory.limited!==inventory.limited||JSON.stringify(completedInventory.files.map(u=>u.toString()))!==JSON.stringify(inventory.files.map(u=>u.toString())))throw new Error('The SQL project file set changed during inspection. Try again.');for(const record of documents)assertSourceRecord(record);
    const javaReferences=references.filter(ref=>ref.language==='java').length;
    const coverage={complete:unknownFiles.length===0,scope:scope.javaRoots.length?'selected-local-sql-and-java-roots':'selected-local-sql-roots',
      ...scope,excluded:projectExclude,files:inventory.files.length,analyzedFiles:documents.length,totalBytes,
      limits:{files:200,fileBytes:128*1024,totalBytes:8*1024*1024},unknownFiles,
      java:{enabled:scope.javaRoots.length>0,analyzedFiles:documents.filter(record=>record.language==='java').length,
        recognizedFragments:recognizedJavaFragments,references:javaReferences,...(includeEmbeddedJava&&{renameEnabled:true})},
      dml:{readReferences:references.filter(ref=>ref.usage==='read').length,writeReferences:references.filter(ref=>ref.usage==='write').length},
      sourceRenameEligible:!routine&&unknownFiles.length===0&&(includeEmbeddedJava||javaReferences===0)&&!references.some(ref=>ref.command),
      embeddedSql:routine?'Routine usage search checks static SQL files. Embedded SQL and runtime strings are outside scope.':
        'Recognized native Java SQL in selected Java roots. Other embedded languages and runtime strings are outside scope.',
      ...(routine&&{routine:'Direct CALL and qualified function calls in supported SELECT/WITH statements.'})};
    return {target,frame,...scope,options:opts,metadata:observed,inventory:inventory.files.map(u=>u.toString()),documents,references,coverage};
  }
  function publicProjectReport(scan){return structuredClone({target:scan.target,references:scan.references,coverage:scan.coverage,executedSql:false});}
  async function findCatalogReferences(target,token,scanOptions={}){const scan=await scanProject(target,token,scanOptions);return lastProjectReport=publicProjectReport(scan);}
  async function captureCatalogFileUsages(target,token,scanOptions={}){
    const scan=await scanProject(target,token,scanOptions);
    const references=scan.references.slice(0,512);
    return {
      report:structuredClone({target:scan.target,references,coverage:scan.coverage,truncated:scan.references.length>references.length}),
      async open(index){
        assertProjectFrame(scan.frame,undefined);
        const hit=references[index], record=hit&&scan.documents.find(document=>document.uri===hit.uri);
        if(!record)throw Error('The captured SQL location is unavailable. Find usages again.');
        try{assertSourceRecord(record);}
        catch{throw Error('The SQL source changed. Find usages again.');}
        const selection=new vscode.Range(record.document.positionAt(hit.start),record.document.positionAt(hit.end));
        const editor=await vscode.window.showTextDocument(record.document,{preview:false,selection});
        assertProjectFrame(scan.frame,undefined);
        try{assertSourceRecord(record);}
        catch{throw Error('The SQL source changed. Find usages again.');}
        return {documentUri:editor.document.uri.toString()};
      }
    };
  }
  function javaReport(document,observed){
    if(document.uri.scheme!=='file'||sourceLanguage(document.uri)!=='java'||document.isClosed)return null;
    const configured=vscode.workspace.getConfiguration('rocketbrain.sql.project').get('javaRoots',[]);
    if(!Array.isArray(configured)||!configured.length)return null;
    const {javaRoots}=projectRoots();
    if(!javaRoots.some(root=>inside(root,document.uri.fsPath)))return null;
    let stat,real;
    try{stat=fs.lstatSync(document.uri.fsPath);real=fs.realpathSync(document.uri.fsPath);}
    catch{return null;}
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size>128*1024||!javaRoots.some(root=>inside(root,real)))return null;
    const text=document.getText();
    if(Buffer.byteLength(text)>128*1024)return null;
    return require('./sql-usage-sources').analyzeJavaUsageDocument(text,metadata,observed);
  }
  function usageTarget(document,position,joinTables=[]){
    const offset=document.offsetAt(position),observed={...options(),usageParameters:true,dmlUsages:true,joinOrigins:joinTables.length>0,joinTables};
    if(document.languageId==='java'){
      const report=javaReport(document,observed);
      return report?{report,selected:require('./sql-usage-sources').targetAtJava(report,offset,observed),embedded:true}:null;
    }
    const report=projectEngine().analyzeProjectDocument(document.getText(),metadata,observed);
    return {report,selected:projectEngine().targetAtDocument(report,offset,observed),embedded:false};
  }
  function catalogTargetAt(document,position){
    if(isProfileConsole(document)||virtualActive(document)||scriptContextAt(document,document.offsetAt(position)))return null;
    projectTrusted();const target=usageTarget(document,position)?.selected;
    return !target||['local','pending-dml'].includes(target.kind)?null:target;
  }
  function buildCatalogEdit(plan,{reviewed=false}={}){
    const edit=new vscode.WorkspaceEdit();for(const record of plan.documents)for(const change of record.changes)edit.replace(vscode.Uri.parse(record.uri),new vscode.Range(record.document.positionAt(change.start),record.document.positionAt(change.end)),change.newText,{label:'Rename physical SQL reference',needsConfirmation:!reviewed});return edit;
  }
  async function planCatalogRename(target,newName,token,scanOptions={}){
    const scan=await scanProject(target,token,scanOptions,true);lastProjectReport=publicProjectReport(scan);
    if(!scan.coverage.complete)throw Object.assign(new Error('Unsupported, incomplete or excluded-by-limit SQL prevents a complete source rename plan. Select query-only roots or review a database-only rename explicitly.'),{code:'SQL_PROJECT_INCOMPLETE',coverage:scan.coverage});
    if(!scan.coverage.sourceRenameEligible)throw Object.assign(new Error('The selected database object has embedded Java SQL usages. Review those sources separately before renaming.'),{code:'SQL_PROJECT_EMBEDDED_READ_ONLY',coverage:scan.coverage});
    const documents=scan.documents.map(record=>{
      let changes;
      if(record.language==='java')changes=scan.coverage.java.renameEnabled
        ?require('./sql-usage-sources').planJavaCatalogRename(record.text,scan.metadata,scan.options,scan.target,newName).edits:[];
      else changes=projectEngine().planCatalogDocumentRename(record.text,scan.metadata,scan.options,scan.target,newName).edits;
      return {...record,changes};
    });
    const plan={id:crypto.randomUUID(),createdAt:Date.now(),...scan,documents,newName};
    for(const [id,value]of projectPlans)if(Date.now()-value.createdAt>120000)projectPlans.delete(id);while(projectPlans.size>=5)projectPlans.delete(projectPlans.keys().next().value);projectPlans.set(plan.id,plan);
    await validateCatalogRename(plan.id,token);
    const edit=buildCatalogEdit(plan);return {id:plan.id,target:structuredClone(plan.target),newName,edit,edits:edit,expiresAt:plan.createdAt+120000,documents:structuredClone(documents.map(r=>({uri:r.uri,language:r.language,version:r.version,hash:r.hash,edits:r.changes}))),coverage:structuredClone(plan.coverage),executedSql:false,atomicWithDatabaseDDL:false};
  }
  async function validateCatalogRename(id,token,validationOptions={}){
    const plan=projectPlans.get(typeof id==='string'?id:id?.id);if(!plan||Date.now()-plan.createdAt>120000)throw new Error('The SQL source rename plan expired. Review it again.');
    assertProjectFrame(plan.frame,token,validationOptions);for(const root of [...plan.roots,...plan.javaRoots])if(fs.realpathSync(root)!==root||!fs.statSync(root).isDirectory())throw new Error('SQL source roots changed on disk. Review the rename again.');const inventory=await projectFiles(plan,token);assertProjectFrame(plan.frame,token,validationOptions);
    if(inventory.limited||JSON.stringify(inventory.files.map(u=>u.toString()))!==JSON.stringify(plan.inventory))throw new Error('The SQL project file set changed. Review the rename again.');
    for(const record of plan.documents){
      assertSourceRecord(record);
      const document=await vscode.workspace.openTextDocument(vscode.Uri.parse(record.uri));assertProjectFrame(plan.frame,token,validationOptions);
      if(document.isClosed||document.version!==record.version||textHash(document.getText())!==record.hash)throw new Error('SQL source buffer changed. Review the rename again.');record.document=document;
    }
    const finalInventory=await projectFiles(plan,token);assertProjectFrame(plan.frame,token,validationOptions);if(finalInventory.limited||JSON.stringify(finalInventory.files.map(u=>u.toString()))!==JSON.stringify(plan.inventory))throw new Error('The SQL project file set changed. Review the rename again.');for(const record of plan.documents)assertSourceRecord(record);
    return {state:'fresh',id:plan.id,documents:plan.documents.length,catalogChangeAllowed:validationOptions.allowCatalogChange===true,rootMustVerifyDatabaseDDL:validationOptions.allowCatalogChange===true};
  }
  async function catalogRenameEdit(id,token,validationOptions={}){await validateCatalogRename(id,token,validationOptions);return buildCatalogEdit(projectPlans.get(typeof id==='string'?id:id?.id),validationOptions);}
  async function provideReferences(document,position,context={},token){
    if(followsNames(document))return provideNamedReferences(document,position,context,token);
    if(!config().get('enabled',true)||isProfileConsole(document)||virtualActive(document)||!metadata||metadata.cachedMetadata||!vscode.workspace.isTrusted||
        scriptContextAt(document,document.offsetAt(position)))return [];
    projectTrusted(token);
    const version=document.version,generation=epoch;
    let usage=usageTarget(document,position);
    if(usage?.selected?.kind==='pending-dml'){
      if(!joinCatalog)return [];
      try{
        const observed=await joinCatalog({endpoints:usage.selected.endpoints,includeEdges:false});
        projectTrusted(token);
        if(document.isClosed||document.version!==version||epoch!==generation)return [];
        usage=usageTarget(document,position,observed.tables);
      }catch{return [];}
    }
    const selected=usage?.selected;
    if(!selected||selected.kind==='pending-dml')return [];
    if(selected.kind==='local')return selected.statement.model.references.filter(ref=>!ref.implicit&&ref.start<ref.end&&sameDefinition(ref.definition,selected.definition)&&(context.includeDeclaration||!ref.kind.endsWith('-definition'))).map(ref=>new vscode.Location(document.uri,new vscode.Range(document.positionAt(selected.statement.start+ref.start),document.positionAt(selected.statement.start+ref.end))));
    const found=await findCatalogReferences(selected,token),locations=found.references.map(ref=>new vscode.Location(vscode.Uri.parse(ref.uri),new vscode.Range(ref.range.start,ref.range.end)));
    if(document.isClosed||document.version!==version)return [];
    if(!found.coverage.complete){vscode.window.setStatusBarMessage?.('SQL usages are partial: '+found.coverage.unknownFiles.length+' sources or limits need review. Check the SQL usage coverage report.',10000);output?.appendLine('SQL project reference coverage: '+JSON.stringify(found.coverage));}
    if(!usage.embedded&&!found.references.some(ref=>ref.uri===document.uri.toString()))for(const ref of projectEngine().referencesInDocument(usage.report,selected,options()))locations.push(new vscode.Location(document.uri,new vscode.Range(ref.range.start,ref.range.end)));
    return locations;
  }
  const sameDefinition=(a,b)=>Boolean(a&&b&&a.start===b.start&&a.end===b.end);
  function reanalyze(isLeft=()=>false){
    const open=vscode.workspace.textDocuments.filter(doc=>doc.languageId==='sql'&&!doc.isClosed&&!isLeft(doc));
    cache.clear();for(const document of open)consoleReports.delete(document.uri.toString());
    analyzeInTurn(open);events.fire();
  }
  async function refreshMetadata(){
    if(disposed)throw new Error('SQL analysis is closed.');if(!vscode.workspace.isTrusted)throw new Error('Trust the workspace before reading SQL metadata.');
    const generation=epoch,sequence=++request,result=await catalog();
    if(disposed||generation!==epoch||sequence!==request||!vscode.workspace.isTrusted)throw new Error('The SQL analysis connection changed during metadata inspection. Refresh again.');
    metadata=result;epoch++;reanalyze();return {database:result.database,loadedAt:result.loadedAt,dialect:result.dialect,coverage:result.coverage,visibility:result.visibility};
  }
  async function useDdlPreview(document,source={}){
    if(disposed||!vscode.workspace.isTrusted)throw Error('Trust the workspace before previewing a SQL schema.');
    if(!document||document.isClosed||document.languageId!=='sql')throw Error('Open a SQL editor.');
    if(!config().get('enabled',true))throw Error('Enable SQL analysis before previewing a schema.');
    if(analysisOnly(document))throw Error('Exit the saved virtual schema preview before opening another DDL preview.');
    const uri=document.uri.toString();
    const version=document.version;
    let preview;
    if(source.file){
      if(source.file.scheme!=='file')throw Error('Choose a local DDL file.');
      const handle=await fs.promises.open(source.file.fsPath,'r');
      try{
        const stats=await handle.stat();
        if(!stats.isFile()||stats.size>128*1024)throw Error('Use a regular DDL file up to 128 KiB.');
        const bytes=Buffer.alloc(128*1024+1);
        let read=0;
        while(read<bytes.length){
          const {bytesRead}=await handle.read(bytes,read,bytes.length-read,read);
          if(!bytesRead)break;
          read+=bytesRead;
        }
        if(read>128*1024)throw Error('Use a regular DDL file up to 128 KiB.');
        const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,read));
        const {model}=require('./ddl-model').parseSchema(text,source.database,source.dialect);
        preview={type:'local',model};
      }finally{await handle.close();}
    }else{
      if(!metadata)await refreshMetadata();
      if(metadata?.coverage?.tables!=='loaded'||metadata.coverage.columns!=='loaded'){
        throw Error('Refresh the complete visible SQL catalog before previewing its DDL changes.');
      }
      preview={type:'observed'};
    }
    if(disposed||!vscode.workspace.isTrusted||document.isClosed||document.version!==version){
      throw Error('The SQL editor changed. Start the DDL preview again.');
    }
    if(ddlPreviews.size>=24&&!ddlPreviews.has(uri))throw Error('Close a SQL preview before opening another.');
    ddlPreviews.set(uri,preview);cache.delete(uri);preparedRenames.delete(uri);
    const report=analyzeDocument(document);
    events.fire(document);
    return report;
  }
  function clearDdlPreview(document){
    if(!document||!ddlPreviews.delete(document.uri.toString()))return false;
    cache.delete(document.uri.toString());
    if(!document.isClosed){analyzeDocument(document);events.fire(document);}
    return true;
  }
  function overlayContext(){
    if(disposed||!vscode.workspace.isTrusted||!overlays)throw Error('Trust the workspace before using its saved virtual schemas.');
    const identity=liveCatalogIdentity?.(), observed=metadata, generation=epoch;
    const scope=overlayScope(identity,observed);
    const assertCurrent=()=>{
      const current=liveCatalogIdentity?.();
      if(disposed||!vscode.workspace.isTrusted||metadata!==observed||epoch!==generation||
          !current||current.epoch!==identity.epoch||overlayScope(current,observed)!==scope){
        throw Error('The live database catalog changed. Review the virtual schema again.');
      }
    };
    return {scope,observed,assertCurrent};
  }
  function overlayCurrent(preview){
    try{
      preview.assertCurrent();
      return overlays.read(preview.scope,preview.report.id).revision===preview.report.revision;
    }catch{return false;}
  }
  function overlayDocument(document){
    if(!document||document.isClosed||document.languageId!=='sql'||isProfileConsole(document)||
        require('./federated-select').isFederatedDocument(document))throw Error('Open a SQL editor for the active database.');
    if(!config().get('enabled',true))throw Error('Enable SQL analysis before using a saved virtual schema.');
  }
  const listOverlays=()=>overlays.list(overlayContext().scope);
  const readOverlay=id=>overlays.read(overlayContext().scope,id);
  async function saveOverlay(value){
    const {scope,observed,assertCurrent}=overlayContext();
    const {changes,externalInputs}=await buildOverlay(value,observed,{loadForeign:joinCatalog,assertCurrent});
    const saved=await overlays.save(scope,value,assertCurrent);
    reanalyze();
    return {...saved,changes,externalInputs,executedSql:false};
  }
  async function removeOverlay(id,revision){
    const {scope,assertCurrent}=overlayContext();
    const removed=await overlays.remove(scope,id,revision,assertCurrent);
    reanalyze();
    return removed;
  }
  async function useOverlay(document,id){
    overlayDocument(document);
    const {scope,observed,assertCurrent}=overlayContext(), version=document.version, uri=document.uri.toString();
    if(document.uri.scheme===overlaySourceScheme)throw Error('Apply a saved virtual schema to a query editor.');
    const value=overlays.read(scope,id);
    const {model,changes,externalInputs}=await buildOverlay(value,observed,{loadForeign:joinCatalog,assertCurrent});
    if(document.isClosed||document.version!==version||overlays.read(scope,id).revision!==value.revision)
      throw Error('The SQL editor or virtual schema changed. Reapply the virtual schema.');
    if(ddlPreviews.size>=24&&!ddlPreviews.has(uri))throw Error('Close a SQL preview before opening another.');
    ddlPreviews.set(uri,{type:'overlay',model,scope,assertCurrent,report:{id,label:value.label,revision:value.revision,changes,externalInputs}});
    cache.delete(uri);
    preparedRenames.delete(uri);
    const report=analyzeDocument(document);
    events.fire(document);
    return report;
  }
  const virtualSchemas={list:listOverlays,read:readOverlay,save:saveOverlay,remove:removeOverlay,use:useOverlay};
  if(overlays)subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(overlaySourceScheme,{
    provideTextDocumentContent(uri){
      const match=/^\/([0-9a-f-]+)\/overlay\.sql$/u.exec(uri.path);
      if(match){
        try{return readOverlay(match[1]).source+'\n';}catch{/* A saved definition needs its matching live scope. */}
      }
      return '-- The saved virtual schema is unavailable for the current database.\n';
    }
  }));
  function callOptions(document, scope) {
    if (!vscode.workspace.isTrusted || !metadata?.semanticContextObserved || metadata.cachedMetadata ||
        virtualActive(document) || scope.priorContextChange) return {};
    return options();
  }
  function captureCompletion(document, position, { allowDirectRoutine = false } = {}) {
    const snapshot = metadata, generation = epoch, version = document.version;
    const isCurrent = () => !disposed && !document.isClosed && document.version === version &&
      snapshot === metadata && generation === epoch && vscode.workspace.isTrusted &&
      config().get('enabled', true) && !isProfileConsole(document) && !virtualActive(document) &&
      !require('./federated-select').isFederatedDocument(document) && snapshot?.semanticContextObserved &&
      !snapshot.cachedMetadata && ['mysql','mariadb'].includes(snapshot.dialect) && Array.isArray(snapshot.sqlMode);
    if (!isCurrent()) return;
    const scope = locate(document, position);
    if (!scope || scope.priorContextChange) return;
    const observedOptions = options();
    let model = scope.model;
    if (scope.contextUncertain) {
      if (!allowDirectRoutine) return;
      // Modeling treats CALL as a potential context mutation. Read its signature
      // in the current session only when no previous statement can change context.
      const split = engine().statementRanges(document.getText(), observedOptions);
      if (split.unknown.length || split.statements.length!==1 || split.statements[0].start!==scope.start ||
          split.statements[0].end!==scope.end || !/^CALL$/iu.test(engine().sourceTokens(model.text,observedOptions)[0]?.value)) return;
      model = engine().analyzeSql(model.text, snapshot, observedOptions);
    }
    return { model, start: scope.start, offset: scope.offset, options: observedOptions, catalog: snapshot, isCurrent };
  }
  // Each of these reads the whole schema of the console, so its documentation, declarations and completion by type share what was read.
  const consoleTypes = require('./kept-server-answers').keptConsoleTypes({ key: document => profileCatalog?.key(document),
    read: (document, schema) => schema === undefined ? captureProfileSqlTypeCatalog?.(document) : captureManagedSqlResolveCatalog?.(document, schema) });
  async function captureDedicatedCompletion(document, position) {
    if (liveDialect?.(document)) return;
    const version = document.version;
    const managed = isManagedSql(document);
    const resolveMode = managed ? managedResolveMode(document) : undefined;
    const editorCurrent = () => !disposed && !document.isClosed && document.version === version &&
      vscode.workspace.isTrusted && config().get('enabled', true) && isProfileConsole(document) && !virtualActive(document) &&
      !require('./federated-select').isFederatedDocument(document);
    if (!editorCurrent()) return;
    const text = document.getText();
    if (Buffer.byteLength(text) > 128 * 1024) return;
    const scoped = await consoleTypes.capture(document);
    if (!editorCurrent() || !scoped?.catalog.semanticContextObserved || scoped.catalog.cachedMetadata ||
        !['mysql', 'mariadb'].includes(scoped.catalog.dialect) || !Array.isArray(scoped.catalog.sqlMode)) return;
    let snapshot = scoped.catalog, observed = catalogOptions(snapshot);
    const offset = document.offsetAt(position);
    let selected, targeted = scoped;
    if (managed) {
      const resolved = require('./sql-console-resolve-mode').resolveManagedConsoleStatement(text, offset,
        { mode: resolveMode, startSchema: snapshot.database, dialect: snapshot.dialect, sqlMode: snapshot.sqlMode });
      if (resolved.state !== 'resolved') return;
      selected = resolved.statement;
      if (resolved.schema !== snapshot.database) {
        targeted = await consoleTypes.capture(document, resolved.schema);
        if (!targeted?.catalog.semanticContextObserved || targeted.catalog.cachedMetadata ||
            targeted.catalog.database !== resolved.schema || targeted.catalog.dialect !== snapshot.dialect ||
            JSON.stringify(targeted.catalog.sqlMode) !== JSON.stringify(snapshot.sqlMode)) return;
        snapshot = targeted.catalog; observed = catalogOptions(snapshot);
      }
    } else {
      const split = engine().statementRanges(text, observed);
      const index = split.statements.findIndex(part => part.start <= offset && offset <= part.end);
      if (split.unknown.length || split.statements.length > 100 || index < 0) return;
      const firstWord = part => engine().sourceTokens(text.slice(part.start, part.end), observed)[0]?.upper;
      if (split.statements.slice(0, index).some(part => !['SELECT', 'WITH'].includes(firstWord(part)))) return;
      selected = split.statements[index];
      const head = firstWord(selected);
      if (!['SELECT', 'WITH', 'INSERT', 'UPDATE', 'CALL'].includes(head) || (head === 'CALL' && split.statements.length !== 1)) return;
    }
    const model = engine().analyzeSql(text.slice(selected.start, selected.end), snapshot, observed);
    const isCurrent = () => {
      if (!editorCurrent() || managed && (managedResolveMode(document) !== resolveMode || !isManagedSql(document))) return false;
      try { scoped.assertCurrent(); targeted.assertCurrent(); return true; } catch { return false; }
    };
    if (!isCurrent()) return;
    return { model, start: selected.start, offset: offset - selected.start, options: observed, catalog: snapshot, isCurrent,
      readRoutineArguments: targeted.routineArgumentTypes, revalidate: targeted.revalidate };
  }
  if (desktop) {
    subscriptions.push(require('./sql-type-completion').registerSqlTypeCompletion(vscode, (document, position, flags) =>
      isProfileConsole(document) ? captureDedicatedCompletion(document, position) : captureCompletion(document, position, flags),
    routineArgumentTypes));
    if (completeRelations) subscriptions.push(require('./sql-second-completion').registerSqlSecondCompletion(vscode, (document, position) => {
      const identity = liveCatalogIdentity?.();
      const frame = identity && captureCompletion(document, position);
      if (!frame) return;
      return { ...frame, isCurrent() {
        const current = liveCatalogIdentity?.();
        return frame.isCurrent() && current?.connection === identity.connection && current.epoch === identity.epoch &&
          current.database === identity.database;
      } };
    }, completeRelations));
  }
  if (desktop) subscriptions.push(require('./sql-inspection-shortcut').registerSqlInspectionShortcut(vscode, (document, ruleCodes) => {
    const snapshot = metadata, generation = epoch, version = document.version;
    const isCurrent = () => !disposed && !document.isClosed && document.version === version && generation === epoch &&
      metadata === snapshot && vscode.workspace.isTrusted && config().get('enabled', true) && !virtualActive(document) &&
      !isProfileConsole(document) && !require('./federated-select').isFederatedDocument(document);
    if (!isCurrent()) return;
    const report = analyzeDocument(document);
    if (report.reason === 'document-size-limit' || report.state === 'not-connected' && !ruleCodes.includes('sql.dml.noWhere')) return;
    const diagnostics = (collection.get(document.uri) || []).filter(item => ruleCodes.includes(item.code));
    for (const statement of report.statements) {
      if (statement.contextUncertain || statement.priorContextChange && !statement.scriptCatalog) continue;
      for (const item of statement.model.inspections || []) {
        if (!ruleCodes.includes(item.code)) continue;
        const range = new vscode.Range(document.positionAt(statement.start + item.start), document.positionAt(statement.start + item.end));
        diagnostics.push({ code: item.code, message: item.message, range });
      }
    }
    return { diagnostics, isCurrent };
  }));
  // The desktop app has one list for every SQL editor (sql-suggest-vscode.js).
  if (!desktop) subscriptions.push(vscode.languages.registerCompletionItemProvider({ language: 'sql' }, {
    provideCompletionItems(document, position, token) {
      const managed = isManagedSql(document);
      const items = scope => {
        if (!scope || token?.isCancellationRequested) return [];
        const observed = managed ? scope.options : callOptions(document, scope);
        const cached = !managed && metadata?.cachedMetadata && !virtualActive(document);
        const ordinary = engine().completionsAt(scope.model, scope.offset);
        const extra = vscode.workspace.isTrusted && !scope.priorContextChange
          ? callCompletions(scope.model.text, scope.offset, observed, scope.model) : [];
        if (managed && !scope.isCurrent()) return [];
        return [...ordinary, ...extra].map(value => {
          const kind = value.kind === 'function' ? vscode.CompletionItemKind.Function : value.kind === 'alias' ? vscode.CompletionItemKind.Reference :
            value.kind === 'column' ? vscode.CompletionItemKind.Field : vscode.CompletionItemKind.Struct;
          const label = value.description ? { label: value.label, detail: ' · ' + value.description } : value.label;
          const item = new vscode.CompletionItem(label, kind);
          item.detail = cached ? 'Cached metadata · ' + value.detail : value.detail;
          if (value.parts) {
            const snippet = new vscode.SnippetString();
            for (const part of value.parts) {
              if (typeof part === 'string') snippet.appendText(part);
              else snippet.appendPlaceholder(part.placeholder);
            }
            item.insertText = snippet;
          } else item.insertText = value.insertText || value.label;
          if (value.filterText) item.filterText = value.filterText;
          if (value.rank !== undefined) item.sortText = `${value.rank + 1}:${value.label}:${value.description || ''}`;
          if (value.start !== undefined) item.range = new vscode.Range(document.positionAt(scope.start + value.start), document.positionAt(scope.start + value.end));
          return item;
        });
      };
      return managed ? captureDedicatedCompletion(document, position).then(items) : items(locate(document, position));
    }
  }, '.'));
  if (vscode.languages.registerSignatureHelpProvider) subscriptions.push(vscode.languages.registerSignatureHelpProvider({ language: 'sql' }, {
    async provideSignatureHelp(document, position, token, context) {
      if (!await require('./parameter-popup').popupIsWanted(vscode, document, token, context) || disposed) return;
      const scope = locate(document, position);
      if (!scope || token?.isCancellationRequested) return;
      const signatures = callSignature(scope.model.text, scope.offset, callOptions(document, scope));
      if (!signatures?.length) return;
      const help = new vscode.SignatureHelp();
      help.signatures = signatures.map(entry => {
        const info = new vscode.SignatureInformation(entry.label);
        info.parameters = entry.parameters.map(parameter => new vscode.ParameterInformation(parameter));
        info.activeParameter = entry.active;
        return info;
      });
      help.activeSignature = 0;
      help.activeParameter = signatures[0].active;
      return help;
    }
  }, '(', ','));
  if (!desktop) subscriptions.push(vscode.languages.registerCompletionItemProvider({language:'sql'}, {
    async provideCompletionItems(document,position,token) {
      if(disposed||!vscode.workspace.isTrusted||!config().get('enabled',true)||!metadata||isProfileConsole(document)||virtualActive(document)||require('./federated-select').isFederatedDocument(document))return [];
      const scope=locate(document,position), shadow=scope?.scriptCatalog;
      if (scope?.contextUncertain || scope?.priorContextChange&&!shadow) return [];
      const projected=Boolean(scope?.sqlMode&&shadow);
      const text=projected?scope.model.text:document.getText(), offset=projected?scope.offset:document.offsetAt(position);
      const observed={...options(),...(projected&&{sqlMode:scope.sqlMode})};
      const snapshot = metadata, version = document.version, generation = epoch;
      const current = () => !disposed && !token?.isCancellationRequested && !document.isClosed && document.version === version &&
        epoch === generation && snapshot === metadata && vscode.workspace.isTrusted && config().get('enabled', true) && !virtualActive(document);
      const activeCatalog=shadow||snapshot;
      const fields = require('./sql-field-lists').sqlFieldLists(text, offset, activeCatalog, observed);
      const [mutations, joins] = await Promise.all([
        require('./sql-dml-completion').scopedDmlColumns(text, offset, activeCatalog, observed, shadow?undefined:joinCatalog, current),
        shadow?[]:require('./foreign-key-joins').scopedForeignKeyJoins(text, offset, snapshot,
          { ...observed, readLogical: joinLogicalRelationships }, joinCatalog, current)
      ]);
      if (!current()) return [];
      const indexes=shadow?require('./ddl-script-indexes').indexHintCompletions(scope.model.text,scope.offset,shadow)
        .map(candidate=>({...candidate,start:scope.start+candidate.start,end:scope.start+candidate.end})):[];
      const candidates=[...fields,...mutations,...joins].map(candidate=>projected
        ? {...candidate,start:candidate.start+scope.start,end:candidate.end+scope.start} : candidate);
      return [...candidates, ...indexes].map(candidate=>{
        const kind = candidate.kind === 'column' ? vscode.CompletionItemKind.Field :
          candidate.kind && candidate.kind !== 'table' ? vscode.CompletionItemKind.Snippet : vscode.CompletionItemKind.Reference;
        const item=new vscode.CompletionItem(candidate.label,kind);
        item.detail=candidate.detail;
        item.insertText=candidate.insertText;
        item.range=new vscode.Range(document.positionAt(candidate.start),document.positionAt(candidate.end));
        return item;
      });
    }
  },' ','.'));
  function provideAnyDefinition(document, position, token) {
      if (token?.isCancellationRequested) return [];
      if (!disposed && fileMode(document) && config().get('enabled', true) && !isProjectExcluded(document.uri) &&
        !virtualActive(document) && !require('./federated-select').isFederatedDocument(document)) {
        const range = require('./sql-file-resolve').fileDeclaration(document.getText(), document.offsetAt(position), ownDialects.dialectIdFor(document.uri));
        if (range) return [placeIn(document, range)];
      }
      if (isLooseFile(document) && !isProjectExcluded(document.uri)) return provideFileDefinition(document, position, token);
      const found = isManagedSql(document) ? provideManagedDefinition(document, position, token) : provideDefinition(document, position, token);
      const orNamed = places => places?.length || token?.isCancellationRequested ? places : provideNamedDefinition(document, position, token);
      return !followsNames(document) ? found : found?.then ? found.then(orNamed) : orNamed(found);
  }
  subscriptions.push(vscode.languages.registerDefinitionProvider({language:'sql'}, { provideDefinition: provideAnyDefinition }));
  subscriptions.push(vscode.languages.registerHoverProvider({language:'sql'}, {
    provideHover: (document, position) => isManagedSql(document)
      ? provideManagedHover(document, position) : provideHover(document, position)
  }));
  if(vscode.languages.registerRenameProvider)subscriptions.push(vscode.languages.registerRenameProvider(['sql','rocketbrain-sqlite','duckdb-sql','rocketbrain-jdbc'].map(language=>({language})),{prepareRename,provideRenameEdits:renameDocument}));
  if(vscode.languages.registerReferenceProvider)subscriptions.push(vscode.languages.registerReferenceProvider(
    [{language:'sql'},{language:'java',scheme:'file'}],{provideReferences}));
  if(vscode.workspace.onDidOpenTextDocument)subscriptions.push(vscode.workspace.onDidOpenTextDocument(document=>{
    if(document.languageId==='sql'&&(configuredScope(document)||isProfileConsole(document)))analyzeDocument(document);
  }));
  subscriptions.push(vscode.workspace.onDidChangeTextDocument(event=>{if(event.document.languageId==='sql')analyzeDocument(event.document);}),vscode.workspace.onDidCloseTextDocument(document=>{cache.delete(document.uri.toString());navigationCache.delete(document.uri.toString());columnOrigins.delete(document.uri.toString());ddlPreviews.delete(document.uri.toString());preparedRenames.delete(document.uri.toString());forgetConsole(document.uri.toString());looked.delete(document.uri.toString());consoleTypes.forget(document.uri.toString());collection.delete(document.uri);}),vscode.workspace.onDidChangeConfiguration(event=>{if(event.affectsConfiguration('rocketbrain.sql.analysis')){scopeCache.clear();navigationCache.clear();columnOrigins.clear();reanalyze();}}));
  if(fileNames)subscriptions.push(fileNames.onDidChange(()=>{if(!disposed)analyzeInTurn(vscode.workspace.textDocuments.filter(document=>document.languageId==='sql'&&!document.isClosed&&isLooseFile(document)));}));
  if(onProjectExclusionsChanged)subscriptions.push(onProjectExclusionsChanged(()=>reanalyze()));
  if(onInspectionsChanged)subscriptions.push(onInspectionsChanged(()=>reanalyze()));
  if(ownDialects)subscriptions.push(ownDialects.onDidChange(document=>{
    if (!document) return reanalyze();
    const key = document.uri.toString();
    cache.delete(key); navigationCache.delete(key); columnOrigins.delete(key); preparedRenames.delete(key);
    analyzeInTurn([document]); events.fire();
  }));
  // A file shows what it has wrong as soon as it is there to be seen, not from the first key on.
  if(sqlLive&&vscode.window.onDidChangeVisibleTextEditors)subscriptions.push(vscode.window.onDidChangeVisibleTextEditors(()=>{for(const {document} of vscode.window.visibleTextEditors??[])if(document?.languageId==='sql'&&!document.isClosed)analyzeDocument(document);}));
  if(onKnownTablesChanged)subscriptions.push(onKnownTablesChanged(()=>reanalyze()));
  if(onDidChangeDatabase)subscriptions.push(onDidChangeDatabase(value=>{
    for(const [uri,preview] of ddlPreviews)if(preview.type==='observed')ddlPreviews.delete(uri);
    consoleTypes.clear();
    // With several data sources a console is told below when something was read of its own one. Until then its marks stay.
    if(sources){
      const id=(value?.sourceId??sources.front()?.id)?.toLowerCase(),isMeant=document=>id!==undefined&&documents.sourceOf(document)?.id?.toLowerCase()===id;
      renewConsoles(isMeant);
      for(const {document} of [...consoles.values()])if(!document.isClosed&&isMeant(document))consoleCatalog(document);
    }else renewConsoles();
    const isLeft=sources&&(document=>isProfileConsole(document));
    invalidate(isLeft);
    metadata=value?.metadata??(sources?documents.front():null)??null;
    reanalyze(isLeft);
  }));
  // Something was read of a data source, for whatever reason: only the texts that are read with it are looked at again.
  if(sources)subscriptions.push(documents.onDidChange(({isMeant,isFront})=>{
    if(disposed)return;
    const isLeft=document=>isProfileConsole(document),front=documents.front()??null;
    if(isFront&&front!==metadata){invalidate(isLeft);metadata=front;reanalyze(isLeft);}
    if(!vscode.workspace.isTrusted)return;
    const changed=vscode.workspace.textDocuments.filter(document=>{
      if(document.languageId!=='sql'||document.isClosed||!isLeft(document)||!isMeant(document))return false;
      takeNewer(document);
      return consoleReports.get(document.uri.toString())?.base!==consoleCatalog(document);
    });
    for(const document of changed)events.fire(document);
    analyzeInTurn(changed);
  }));
  const command=(name,action)=>subscriptions.push(vscode.commands.registerCommand(name,async(...args)=>{try{return await action(...args);}catch(error){output?.appendLine(error.message);await vscode.window.showErrorMessage('Rocketbrain SQL: '+error.message);}}));
  command('rocketbrain.sql.refreshAnalysisMetadata',refreshMetadata);
  command('rocketbrain.sql.previewDdl',async resource=>{
    const document=sqlEditorForAction(vscode,resource)?.document;
    if(document?.languageId!=='sql')throw Error('Open a SQL editor.');
    const basis=await vscode.window.showQuickPick(['Observed database catalog','Local DDL snapshot'],{title:'Preview SQL with a Virtual Schema'});
    if(!basis)return;
    let source;
    if(basis==='Local DDL snapshot'){
      const [file]=await vscode.window.showOpenDialog({canSelectMany:false,filters:{SQL:[...NAMES]}})||[];
      if(!file)return;
      const database=await vscode.window.showInputBox({title:'Virtual Schema Name',prompt:'Use the schema identifier from the DDL file'});
      if(!database)return;
      const dialect=await vscode.window.showQuickPick(['mysql','mariadb'],{title:'SQL Dialect'});
      if(!dialect)return;
      source={file,database,dialect};
    }
    const report=await useDdlPreview(document,source);
    vscode.window.setStatusBarMessage(`Virtual SQL schema · ${report.ddlChanges?.length??0} scripted changes · no SQL executed`,10000);
    return report;
  });
  command('rocketbrain.sql.clearDdlPreview',resource=>clearDdlPreview(sqlEditorForAction(vscode,resource)?.document));
  command('rocketbrain.sql.manageVirtualSchemas',async resource=>{
    const editor=sqlEditorForAction(vscode,resource);
    const selectedContext=overlayContext();
    const saved=overlays.list(selectedContext.scope);
    const choices=[
      {label:'Save Selected SQL as a Virtual Schema',create:true},
      ...saved.map(item=>({label:item.label,description:'Saved virtual schema',item}))
    ];
    const selected=await vscode.window.showQuickPick(choices,{title:'Manage Saved Virtual Schemas'});
    if(!selected)return;
    if(selected.create){
      overlayDocument(editor?.document);
      const source=editor.document.getText(editor.selection);
      if(!source.trim())throw Error('Select the SQL definitions for this virtual schema.');
      const label=await vscode.window.showInputBox({title:'Virtual Schema Name'});
      selectedContext.assertCurrent();
      if(label!==undefined)return saveOverlay({label,source});
      return;
    }
    const actions=['Apply to Current SQL Editor','Open Saved Definitions','Replace with Selected SQL','Remove Saved Virtual Schema'];
    const action=await vscode.window.showQuickPick(actions,{title:selected.item.label});
    selectedContext.assertCurrent();
    if(action===actions[0]){
      const report=await useOverlay(editor?.document,selected.item.id);
      vscode.window.setStatusBarMessage('Saved virtual schema · '+selected.item.label,10000);
      return report;
    }
    if(action===actions[1]){
      const uri=vscode.Uri.from({scheme:overlaySourceScheme,path:'/'+selected.item.id+'/overlay.sql'});
      const document=await vscode.workspace.openTextDocument(uri);
      return vscode.window.showTextDocument(document,{preview:false});
    }
    if(action===actions[2]){
      overlayDocument(editor?.document);
      return saveOverlay({...selected.item,source:editor.document.getText(editor.selection)});
    }
    if(action===actions[3]&&await vscode.window.showWarningMessage('Remove saved virtual schema '+selected.item.label+'?',
        {modal:true},'Remove')==='Remove'){
      selectedContext.assertCurrent();
      return removeOverlay(selected.item.id,selected.item.revision);
    }
  });
  function showOrigin(explain,resource){
    const editor=sqlEditorForAction(vscode,resource);
    if(!editor||editor.document.languageId!=='sql')throw Error('Place the cursor inside a SQL column name.');
    const version=editor.document.version,generation=epoch;
    return vscode.window.withProgress({location:vscode.ProgressLocation.Notification,title:'Tracing the database column origin',cancellable:true},
      async(_,token)=>{
        const result=await resolveColumnOrigin(editor.document,editor.selection.active,token);
        const document=explain?await vscode.workspace.openTextDocument({language:'plaintext',content:result.quickExplanation+'\n'}):
          await vscode.workspace.openTextDocument(result.location.uri);
        if(token.isCancellationRequested)return;
        if(!vscode.workspace.isTrusted||editor.document.isClosed||editor.document.version!==version||epoch!==generation)
          throw Error('The SQL editor or database changed. Resolve the column origin again.');
        await vscode.window.showTextDocument(document,{preview:false,...(!explain&&{selection:result.location.range})});
        return result;
      });
  }
  command('rocketbrain.sql.goToColumnOrigin',resource=>showOrigin(false,resource));
  command('rocketbrain.sql.explainColumnOrigin',resource=>showOrigin(true,resource));
  if (openTableData) command('rocketbrain.sql.openTableData', openTableAtCursor);
  if (revealDatabaseObject) command('rocketbrain.sql.revealObjectInDatabaseExplorer', revealObjectAtCursor);
  command('rocketbrain.sql.findReferences',async resource=>{
    const editor=sqlEditorForAction(vscode,resource);
    if(!editor||!['sql','java'].includes(editor.document.languageId))throw new Error('Open SQL or a configured Java source file.');
    lastProjectReport=null;
    const locations=await provideReferences(editor.document,editor.selection.active,{includeDeclaration:true});
    await vscode.commands.executeCommand('editor.action.showReferences',editor.document.uri,editor.selection.active,locations);
    return {references:locations.length,coverage:lastProjectReport?.coverage};
  });
  command('rocketbrain.sql.showUsageCoverage',async()=>{
    if(!lastProjectReport)throw Error('Run SQL Find References before opening its coverage.');
    projectTrusted();
    const report=lastProjectReport;
    const document=await vscode.workspace.openTextDocument({language:'json',content:JSON.stringify({
      target:report.target,references:report.references.length,coverage:report.coverage
    },null,2)+'\n'});
    await vscode.window.showTextDocument(document,{preview:true});
    return structuredClone(report.coverage);
  });
  command('rocketbrain.sql.analyze',async resource=>{
    const document=sqlEditorForAction(vscode,resource)?.document;
    if(!document||document.languageId!=='sql')throw new Error('Open a SQL document first.');
    if(!isProfileConsole(document)&&!virtualActive(document)&&!metadata?.cachedMetadata&&(!liveCatalogIdentity||liveCatalogIdentity()))await refreshMetadata();
    const report=analyzeDocument(document);
    const summary=report.state==='not-connected'?'not-connected. Connect to MySQL or MariaDB for catalog-backed checks.':
      report.state+'; '+report.statements.length+' statements.';
    output?.appendLine('SQL source analysis: '+summary+' No user query was executed.');
    output?.show?.(true);
    return report;
  });
  if(vscode.workspace.onDidChangeWorkspaceFolders)subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(()=>{projectGeneration++;projectPlans.clear();lastProjectReport=null;}));
  if(onDidChangeSqlFileProfile)subscriptions.push(onDidChangeSqlFileProfile(document=>{
    projectGeneration++;projectPlans.clear();lastProjectReport=null;
    consoleTypes.clear();
    analyzeDocument(document);
  }));
  subscriptions.push(vscode.workspace.onDidChangeConfiguration(event=>{if(event.affectsConfiguration('rocketbrain.sql.project')){projectGeneration++;projectPlans.clear();lastProjectReport=null;}}));
  if(onDidChangeProfileSessions)subscriptions.push(onDidChangeProfileSessions(()=>{
    consoleTypes.sessionsChanged();
    const open=vscode.workspace.textDocuments.filter(document=>document.languageId==='sql'&&!document.isClosed&&isProfileConsole(document));
    // The tables of another session are asked for now, not when it is the turn of its console.
    if(vscode.workspace.isTrusted)for(const document of open)consoleCatalog(document);
    analyzeInTurn(open);
  }));
  /** Reads the columns of the tables that a text of a console names, for the completion, and waits a moment for them (readColumns). */
  const columnsNamed=async(document,text)=>isProfileConsole(document)?readColumns(document,unreadTables(consoleCatalog(document),text),COLUMNS_WAIT):{isNew:false,isLate:false};
  const api={consoleCatalog,columnsNamed,fileNames:fileNames&&{isFor:isLooseFile,now:document=>isLooseFile(document)?fileNames.now(document):undefined,read:async document=>isLooseFile(document)?fileNames.read(document):undefined},catalogOf:document=>isProfileConsole(document)?consoleCatalog(document):metadata,analyzeDocument,refreshMetadata,useDdlPreview,clearDdlPreview,virtualActive,analysisOnly,scriptContextAt,virtualSchemas,documentationAt,resolveColumnOrigin,prepareRename,renameDocument,findCatalogReferences,captureCatalogFileUsages,catalogTargetAt,planCatalogRename,validateCatalogRename,catalogRenameEdit,captureExplorerTarget,captureCopyReference,projectSnapshot:()=>lastProjectReport?structuredClone(lastProjectReport):null,invalidate,onDidChange:events.event,snapshot:()=>metadata?{database:metadata.database,dialect:metadata.dialect,loadedAt:metadata.loadedAt,...(Array.isArray(metadata.sqlMode)&&{sqlMode:[...metadata.sqlMode]})}:null,dispose(){disposed=true;if(analyses.get(vscode)===api)analyses.delete(vscode);scopeCache.clear();ddlPreviews.clear();preparedRenames.clear();projectPlans.clear();consoleTypes.clear();invalidate();for(const sub of subscriptions)sub.dispose();}};
  analyses.set(vscode,api);
  return api;
}
module.exports={registerSQLAnalysis,analysisOf:vscode=>analyses.get(vscode)};
