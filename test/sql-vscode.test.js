'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {registerSQLAnalysis}=require('../src/db/sql-vscode');
const catalog={database:'app',dialect:'mysql',sqlMode:[],tableNameCaseSensitive:false,visibility:'current-account',loadedAt:'observed',coverage:{tables:'loaded',columns:'loaded'},tables:[{name:'people',columns:[{name:'id',type:'bigint',nullable:false},{name:'name',type:'varchar(100)',nullable:false}]}],views:[]};
function host(source,fetchCatalog=async()=>catalog,pluginOptions={}){
  const events={};let collection=new Map();const providers={},commands=new Map();let calls=0;
  class Emitter{listeners=new Set();event=fn=>{this.listeners.add(fn);return{dispose:()=>this.listeners.delete(fn)};};fire(value){for(const fn of this.listeners)fn(value);}dispose(){}}
  class Range{constructor(...args){if(args.length===2){this.start=args[0];this.end=args[1];}else{this.start={line:args[0],character:args[1]};this.end={line:args[2],character:args[3]};}}}
  const uri={toString:()=> 'file:///fixture/query.sql'},doc={uri,languageId:'sql',version:1,isClosed:false,getText:()=>source,positionAt:offset=>{const lines=source.slice(0,offset).split('\n');return {line:lines.length-1,character:lines.at(-1).length};},offsetAt:position=>source.split('\n').slice(0,position.line).reduce((sum,line)=>sum+line.length+1,0)+position.character};
  const vscode={EventEmitter:Emitter,Range,DiagnosticSeverity:{Error:0,Warning:1,Information:2},Diagnostic:class{constructor(range,message,severity){Object.assign(this,{range,message,severity});}},CompletionItemKind:{Field:1,Struct:2},CompletionItem:class{constructor(label){this.label=label;}},MarkdownString:class{value='';appendText(value){this.value+=value;}},Hover:class{constructor(value){this.contents=[value];}},Location:class{constructor(value,range){this.uri=value;this.range=range;}},languages:{createDiagnosticCollection:()=>({clear:()=>collection.clear(),set:(uri,values)=>collection.set(uri.toString(),values),delete:uri=>collection.delete(uri.toString()),dispose(){}})},window:{activeTextEditor:{document:doc},showErrorMessage:async()=>{}},commands:{registerCommand:()=>({dispose(){}})},workspace:{isTrusted:true,textDocuments:[doc],getConfiguration:()=>({get:(key,value)=>value})}};
  for(const name of ['onDidChangeTextDocument','onDidCloseTextDocument','onDidChangeConfiguration']){events[name]=new Emitter();vscode.workspace[name]=events[name].event;}
  for(const [name,key] of [['registerCompletionItemProvider','completion'],['registerHoverProvider','hover'],['registerDefinitionProvider','definition']])vscode.languages[name]=(selector,provider)=>{providers[key]=provider;if(key==='completion')(providers.completions||=[]).push(provider);return {dispose(){}};};
  vscode.commands.registerCommand=(name,action)=>{commands.set(name,action);return {dispose(){commands.delete(name);}};};
  const connection=new Emitter();const api=registerSQLAnalysis({},vscode,{catalog:async()=>{calls++;return fetchCatalog();},onDidChangeDatabase:connection.event,catalogSnapshot:()=>catalog,...pluginOptions});
  return {api,doc,vscode,providers,commands,connection,calls:()=>calls,diagnostics:()=>collection.get(uri.toString())||[]};
}

test('the SQL toolbar reports offline analysis and refuses a different editor resource', async () => {
  const lines = [], shown = [], errors = [];
  const h = host('SELECT * FROM projects;', async () => { throw Error('Offline metadata cannot be read.'); }, {
    liveCatalogIdentity: () => null,
    catalogSnapshot: () => null,
    output: { appendLine: value => lines.push(value), show: preserveFocus => shown.push(preserveFocus) }
  });
  h.vscode.window.showErrorMessage = async message => errors.push(message);
  try {
    const analyze = h.commands.get('rocketbrain.sql.analyze');
    const unrelated = { scheme: 'file', path: '/other.sql', toString: () => 'file:///other.sql' };
    assert.equal(await analyze(unrelated), undefined);
    assert.match(errors[0], /Activate this SQL editor/);
    assert.deepEqual(shown, []);
    const result = await analyze(h.doc.uri);
    assert.equal(result.state, 'not-connected');
    assert.equal(h.calls(), 0);
    assert.match(lines.at(-1), /SQL source analysis: not-connected\. Connect to MySQL or MariaDB/);
    assert.deepEqual(shown, [true]);
  } finally { h.api.dispose(); }
});
test('native SQL diagnostics map multiple statements and CTE definitions without implicit server queries',()=>{
  const source='WITH chosen AS (SELECT p.id AS person_id FROM people p)\nSELECT c.person_id FROM chosen c;\nSELECT p.missing FROM people p;',h=host(source);
  try{const report=h.api.analyzeDocument(h.doc);assert.equal(h.calls(),0);assert.equal(report.statements.length,2);assert.equal(report.state,'invalid');assert.ok(h.diagnostics().some(d=>d.code==='sql.name.column'&&d.range.start.line===2));const pos=h.doc.positionAt(source.indexOf('c.person_id')+3),defs=h.providers.definition.provideDefinition(h.doc,pos);assert.ok(defs.length>0);assert.equal(defs[0].range.start.line,0);const hover=h.providers.hover.provideHover(h.doc,pos);assert.ok(hover.contents[0].value.includes('person_id'));assert.equal(h.api.documentationAt(h.doc,pos),hover.contents[0].value);assert.equal(h.calls(),0);}finally{h.api.dispose();}
});

test('Type Info asks for an editor anchored popup and never leaves a stale type in ordinary hover', async () => {
  const source='SELECT p.name FROM people p',h=host(source);
  const position=h.doc.positionAt(source.indexOf('name')+2);
  h.vscode.window.activeTextEditor.selection={active:position};
  let popup,requests=0;
  h.vscode.commands.executeCommand=async command=>{
    assert.equal(command,'editor.action.showHover');requests++;
    popup=h.providers.hover.provideHover(h.doc,position);
  };
  try {
    const result=await h.commands.get('rocketbrain.sql.typeInfo')();
    assert.equal(result.status,'known');
    assert.equal(result.type,'varchar(100)');
    assert.equal(requests,1);
    assert.match(popup.contents[0].value,/varchar\(100\).*Column name/su);
    const ordinary=h.providers.hover.provideHover(h.doc,position);
    assert.match(ordinary.contents[0].value,/Static SELECT model/u);
    assert.notEqual(ordinary.contents[0].value,popup.contents[0].value);
  } finally { h.api.dispose(); }
});

test('Type Info refuses a stale editor document before the popup provider reads it', async () => {
  const source='SELECT p.id FROM people p',h=host(source);
  const position=h.doc.positionAt(source.indexOf('id')+1);
  h.vscode.window.activeTextEditor.selection={active:position};
  let popup;
  h.vscode.commands.executeCommand=async command=>{
    assert.equal(command,'editor.action.showHover');h.doc.version++;
    popup=h.providers.hover.provideHover(h.doc,position);
  };
  try {
    assert.equal((await h.commands.get('rocketbrain.sql.typeInfo')()).status,'known');
    assert.match(popup.contents[0].value,/Static SELECT model/u);
  } finally { h.api.dispose(); }
});

test('Type Info discards its pending text when Hover first asks about another position', async () => {
  const source='SELECT p.name FROM people p',h=host(source);
  const position=h.doc.positionAt(source.indexOf('name')+2);
  const elsewhere=h.doc.positionAt(source.indexOf('people')+2);
  h.vscode.window.activeTextEditor.selection={active:position};
  let other,original;
  h.vscode.commands.executeCommand=async command=>{
    assert.equal(command,'editor.action.showHover');
    other=h.providers.hover.provideHover(h.doc,elsewhere);
    original=h.providers.hover.provideHover(h.doc,position);
  };
  try {
    assert.equal((await h.commands.get('rocketbrain.sql.typeInfo')()).status,'known');
    assert.match(other.contents[0].value,/Static SELECT model/u);
    assert.match(original.contents[0].value,/Static SELECT model/u);
    assert.doesNotMatch(original.contents[0].value,/Column name/u);
  } finally { h.api.dispose(); }
});

test('Type Info discards its pending text if the editor caret moves before Hover', async () => {
  const source='SELECT p.name FROM people p',h=host(source);
  const position=h.doc.positionAt(source.indexOf('name')+2);
  const elsewhere=h.doc.positionAt(source.indexOf('people')+1);
  h.vscode.window.activeTextEditor.selection={active:position};
  let popup;
  h.vscode.commands.executeCommand=async command=>{
    assert.equal(command,'editor.action.showHover');
    h.vscode.window.activeTextEditor.selection.active=elsewhere;
    popup=h.providers.hover.provideHover(h.doc,position);
  };
  try {
    assert.equal((await h.commands.get('rocketbrain.sql.typeInfo')()).status,'known');
    assert.match(popup.contents[0].value,/Static SELECT model/u);
    h.vscode.window.activeTextEditor.selection.active=position;
    assert.match(h.providers.hover.provideHover(h.doc,position).contents[0].value,/Static SELECT model/u);
  } finally { h.api.dispose(); }
});

test('Type Info shows an explicit unknown result at the caret without a server query', async () => {
  const source='SELECT p.missing FROM people p',h=host(source);
  const position=h.doc.positionAt(source.indexOf('missing')+2);
  h.vscode.window.activeTextEditor.selection={active:position};
  let popup;
  h.vscode.commands.executeCommand=async command=>{
    assert.equal(command,'editor.action.showHover');
    popup=h.providers.hover.provideHover(h.doc,position);
  };
  try {
    const result=await h.commands.get('rocketbrain.sql.typeInfo')();
    assert.equal(result.status,'unavailable');
    assert.match(popup.contents[0].value,/Type information is unavailable/u);
    assert.equal(h.calls(),0);
  } finally { h.api.dispose(); }
});
test('registered SQL type completion edits the scoped INSERT SELECT projection in a multi-statement document', async () => {
  const source = 'SELECT 7;\nINSERT INTO people (id) SELECT p.i FROM people p;';
  const h = host(source, undefined, { desktop: true, catalogSnapshot: () => ({ ...catalog, semanticContextObserved: true }) });
  let change;
  try {
    const at = source.indexOf('p.i') + 3;
    const point = { ...h.doc.positionAt(at), isEqual: value => value === point };
    const selection = { isEmpty: true, active: point };
    Object.assign(h.vscode.window.activeTextEditor, {
      selections: [selection],
      selection,
      edit(build) {
        build({ replace(range, text) { change = [h.doc.offsetAt(range.start), h.doc.offsetAt(range.end), text]; } });
        return true;
      }
    });
    h.vscode.commands.executeCommand = async id => assert.equal(id, 'hideSuggestWidget');
    h.vscode.window.showQuickPick = async (items, options) => {
      assert.equal(options.placeHolder, 'Expected type bigint');
      assert.deepEqual(items.map(item => item.label), ['id']);
      return items[0];
    };
    assert.equal(await h.commands.get('rocketbrain.sql.completeMatchingType')(), true);
    assert.deepEqual(change, [at - 1, at, '`id`']);
    assert.equal(h.calls(), 0);
  } finally { h.api.dispose(); }
});
test('the installed SQL completion route reads a direct CALL signature before any context mutation', async () => {
  const direct = 'CALL schedule_visit(CUR, @selected_day);';
  const live = {
    ...catalog, serverVersion: '8.4.13', semanticContextObserved: true,
    coverage: { ...catalog.coverage, routines: 'loaded' }, routines: [{type:'PROCEDURE',name:'schedule_visit'}]
  };
  for (const [source,enabled] of [[direct,true],['CALL other_procedure();\n'+direct,false]]) {
    const queries=[];
    const h=host(source,undefined,{
      desktop:true,catalogSnapshot:()=>live,
      async routineArgumentTypes(target) {
        queries.push(target);
        return [{ordinal:1,name:'requested',mode:'IN',type:'date'},{ordinal:2,name:'actual',mode:'OUT',type:'date'}];
      }
    });
    try {
      const at=source.indexOf('CUR')+3;
      const point={...h.doc.positionAt(at),isEqual:value=>value===point};
      const selection={isEmpty:true,active:point};
      let inserted;
      Object.assign(h.vscode.window.activeTextEditor,{selections:[selection],selection,edit(build) {
        build({replace(range,text) {inserted=[h.doc.offsetAt(range.start),h.doc.offsetAt(range.end),text];}});
      }});
      h.vscode.commands.executeCommand=async command=>assert.equal(command,'hideSuggestWidget');
      h.vscode.window.showInformationMessage=()=>{};
      h.vscode.window.showQuickPick=async (items,opts)=>{
        assert.equal(opts.placeHolder,'Expected type date');
        assert.deepEqual(items.map(item=>item.label),['CURRENT_DATE']);
        return items[0];
      };
      const statement=h.api.analyzeDocument(h.doc).statements.at(-1);
      assert.equal(statement.contextUncertain,true);
      await h.commands.get('rocketbrain.sql.completeMatchingType')();
      assert.deepEqual(queries,enabled?[{schema:'app',kind:'PROCEDURE',name:'schedule_visit'}]:[]);
      assert.deepEqual(inserted,enabled?[at-3,at,'CURRENT_DATE']:undefined);
      assert.equal(h.calls(),0);
    } finally {h.api.dispose();}
  }
});

test('dedicated SQL type completion uses its own catalog and routine reader and rechecks before editing', async () => {
  const live = { ...catalog, serverVersion: '8.4.13', semanticContextObserved: true,
    coverage: { ...catalog.coverage, routines: 'loaded' }, routines: [{ type: 'PROCEDURE', name: 'schedule_visit' }] };
  const scoped = { ...live, database: 'dedicated', tables: [{ name: 'people', columns: [
    { name: 'profile_day', type: 'date' }, { name: 'value_day', type: 'date' }, { name: 'value_clock', type: 'time' }
  ] }] };
  const scenarios = [
    { source: 'SELECT 1;\nSELECT p.profile_day FROM people p WHERE p.profile_day = p.value_;',
      prefix: 'value_', expected: 'value_day', sql: '\x60value_day\x60', type: 'date' },
    { source: 'CALL schedule_visit(CUR, @selected_day);', prefix: 'CUR', expected: 'CURRENT_DATE', sql: 'CURRENT_DATE', type: 'date', routine: true },
    { source: 'CALL schedule_visit(CUR, @selected_day);', prefix: 'CUR', missingRoutine: true },
    { source: 'USE other;\nSELECT p.profile_day FROM people p WHERE p.profile_day = p.value_;', prefix: 'value_' },
    { source: 'CALL schedule_visit(CUR, @selected_day);', prefix: 'CUR', expected: 'CURRENT_DATE', type: 'date', stale: true, routine: true }
  ];
  for (const { source, prefix, expected, sql, type, routine, missingRoutine, stale } of scenarios) {
    const queries = [];
    const h = host(source, undefined, { desktop: true, isProfileConsole: () => true, catalogSnapshot: () => live,
      routineArgumentTypes() { assert.fail('Dedicated SQL requested routine metadata from the global data source.'); },
      async captureProfileSqlTypeCatalog(document) {
        assert.equal(document.uri.scheme, 'rocketbrain-profile-sql');
        return { catalog: scoped, assertCurrent() {}, revalidate: async () => !stale,
          routineArgumentTypes: missingRoutine ? undefined : target => {
            queries.push(target);
            return [{ ordinal: 1, name: 'day', mode: 'IN', type: 'date' }];
          } };
      } });
    try {
      h.doc.uri.scheme = 'rocketbrain-profile-sql';
      const at = source.indexOf(prefix) + prefix.length;
      const point = { ...h.doc.positionAt(at), isEqual: value => value === point };
      const selection = { isEmpty: true, active: point };
      let change, picker;
      Object.assign(h.vscode.window.activeTextEditor, { selections: [selection], selection, edit(build) {
        build({ replace(range, value) { change = [h.doc.offsetAt(range.start), h.doc.offsetAt(range.end), value]; } });
        return true;
      } });
      h.vscode.commands.executeCommand = async command => assert.equal(command, 'hideSuggestWidget');
      h.vscode.window.showInformationMessage = () => {};
      h.vscode.window.showQuickPick = async (items, options) => {
        picker = options.placeHolder;
        assert.deepEqual(items.map(item => item.label), [expected]);
        return items[0];
      };
      await h.commands.get('rocketbrain.sql.completeMatchingType')();
      assert.equal(picker, expected ? 'Expected type ' + type : undefined);
      assert.deepEqual(queries, routine ? [{ schema: 'dedicated', kind: 'PROCEDURE', name: 'schedule_visit' }] : []);
      assert.deepEqual(change, sql ? [at - prefix.length, at, sql] : undefined);
      assert.equal(h.api.analyzeDocument(h.doc).state, 'disabled');
      assert.equal(h.calls(), 0);
    } finally { h.api.dispose(); }
  }
});

test('managed console Playground and Script resolve the same object from their respective observed schemas', async () => {
  const source = 'USE information_schema;\nSELECT p. FROM people p;';
  const app = { ...catalog, semanticContextObserved: true, serverVersion: '8.4.13', tables: [{ name: 'people',
    columns: [{ name: 'app_only', type: 'int' }] }] };
  const information = { ...app, database: 'information_schema', tables: [{ name: 'people',
    columns: [{ name: 'info_only', type: 'varchar(50)' }] }] };
  let mode = 'Playground', captures = 0, hold = false, release;
  const h = host(source, undefined, {
    isProfileConsole: () => true, isManagedSql: () => true, managedResolveMode: () => mode,
    async captureProfileSqlTypeCatalog() { return { catalog: app, assertCurrent() {}, revalidate: async () => true }; },
    async captureManagedSqlResolveCatalog(_document, schema) {
      captures++;
      assert.equal(schema, 'information_schema');
      if (hold) await new Promise(resolve => { release = resolve; });
      return { catalog: information, assertCurrent() {}, revalidate: async () => true };
    }
  });
  try {
    const at = source.indexOf('p.') + 2, position = h.doc.positionAt(at);
    const choices = () => h.providers.completions[0].provideCompletionItems(h.doc, position);
    assert.deepEqual((await choices()).map(item => item.label), ['app_only']);
    assert.equal(captures, 0);
    mode = 'Script';
    assert.deepEqual((await choices()).map(item => item.label), ['info_only']);
    assert.equal(captures, 1);
    const table = h.doc.positionAt(source.indexOf('people') + 2);
    const hover = await h.providers.hover.provideHover(h.doc, table);
    assert.match(hover.contents[0].value, /information_schema/u);
    mode = 'Playground';
    const restored = await h.providers.hover.provideHover(h.doc, table);
    assert.match(restored.contents[0].value, /database.*app/u);
    mode = 'Script'; hold = true;
    const pending = choices();
    for (let attempt = 0; attempt < 5 && !release; attempt++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(typeof release, 'function');
    mode = 'Playground'; release();
    assert.deepEqual(await pending, [], 'a response from the earlier resolve mode cannot reappear');
  } finally { h.api.dispose(); }
});

test('managed SQL definition opens the physical object on the selected profile schema and discards a changed mode', async () => {
  const source = 'USE information_schema;\nSELECT p.id FROM people p;';
  const app = { ...catalog, semanticContextObserved: true, serverVersion: '8.4.13',
    tables: catalog.tables.map(table => ({ ...table, kind: 'table' })) };
  const information = { ...app, database: 'information_schema' };
  const calls = [];
  let mode = 'Playground', release;
  const h = host(source, undefined, {
    isProfileConsole: () => true, isManagedSql: () => true, managedResolveMode: () => mode,
    async captureProfileSqlTypeCatalog() { return { catalog: app, assertCurrent() {} }; },
    async captureManagedSqlResolveCatalog(_document, schema) {
      assert.equal(schema, 'information_schema');
      return { catalog: information, assertCurrent() {} };
    },
    async managedObjectDefinition(document, target, assertCurrent) {
      assert.equal(document, h.doc);
      assertCurrent();
      calls.push(target);
      if (release) await new Promise(resolve => { release = resolve; });
      return { uri: 'rocketbrain-object-source:' + target.object.schema };
    }
  });
  try {
    const position = h.doc.positionAt(source.lastIndexOf('people') + 2);
    const define = () => h.providers.definition.provideDefinition(h.doc, position, {});
    assert.deepEqual(await define(), [{ uri: 'rocketbrain-object-source:app' }]);
    assert.deepEqual(calls[0].object, { schema: 'app', kind: 'table', name: 'people' });
    mode = 'Script';
    assert.deepEqual(await define(), [{ uri: 'rocketbrain-object-source:information_schema' }]);
    assert.deepEqual(calls[1].object, { schema: 'information_schema', kind: 'table', name: 'people' });
    release = true;
    const pending = define();
    for (let i = 0; i < 5 && release === true; i++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(typeof release, 'function');
    mode = 'Playground';
    release();
    assert.deepEqual(await pending, []);
  } finally { h.api.dispose(); }
});

test('overlapping managed SQL hover and definition resolve one physical table after its catalog arrives', async () => {
  const source = 'SELECT d.name FROM departments d;';
  const observed = { ...catalog, semanticContextObserved: true, serverVersion: '8.4.13',
    tables: [{ name: 'departments', kind: 'table', columns: [{ name: 'name', type: 'varchar(80)', nullable: false }] }] };
  let release, captures = 0;
  const gate = new Promise(resolve => { release = resolve; });
  const h = host(source, undefined, {
    isProfileConsole: () => true, isManagedSql: () => true, managedResolveMode: () => 'Playground',
    async captureProfileSqlTypeCatalog() { captures++; await gate; return { catalog: observed, assertCurrent() {} }; },
    async managedObjectDefinition(_document, target, assertCurrent) {
      assert.equal(assertCurrent(), true);
      assert.deepEqual(target.object, { schema: 'app', kind: 'table', name: 'departments' });
      return { uri: 'rocketbrain-object-source:departments' };
    }
  });
  try {
    const position = h.doc.positionAt(source.indexOf('departments') + 2);
    const hover = h.providers.hover.provideHover(h.doc, position);
    const definition = h.providers.definition.provideDefinition(h.doc, position, {});
    assert.equal(captures, 2);
    release();
    assert.match((await hover).contents[0].value, /app\.departments/u);
    assert.deepEqual(await definition, [{ uri: 'rocketbrain-object-source:departments' }]);
  } finally { h.api.dispose(); }
});

test('SQL statement context changes do not produce false errors from stale catalog metadata',()=>{
  const h=host('ALTER TABLE people ADD extra_column int;\nSELECT p.extra_column FROM people p;');
  try{const report=h.api.analyzeDocument(h.doc);assert.equal(report.contextMayChange,true);assert.equal(report.state,'unknown');assert.equal(h.diagnostics().filter(d=>d.severity===0).length,0);}finally{h.api.dispose();}
});
test('a connection change prevents old SQL catalog responses and diagnostics from reappearing',async()=>{
  let release;const h=host('SELECT p.id FROM people p',()=>new Promise(resolve=>{release=resolve;}));
  try{const work=h.api.refreshMetadata();h.connection.fire({mysql:false});release(catalog);await assert.rejects(()=>work,/changed/);assert.equal(h.api.snapshot(),null);assert.equal(h.api.analyzeDocument(h.doc).state,'not-connected');}finally{h.api.dispose();}
});
test('SQL metadata reads require trust and recheck it after awaiting the server',async()=>{
  let release;const h=host('SELECT 1',()=>new Promise(resolve=>{release=resolve;}));
  try{h.vscode.workspace.isTrusted=false;await assert.rejects(()=>h.api.refreshMetadata(),/Trust/);assert.equal(h.calls(),0);h.vscode.workspace.isTrusted=true;const work=h.api.refreshMetadata();h.vscode.workspace.isTrusted=false;release(catalog);await assert.rejects(()=>work,/changed/);}finally{h.api.dispose();}
});

test('explicitly selected cached metadata can resolve columns but cannot establish live validity or rename authority', () => {
  const source = 'SELECT p.id, p.missing FROM people p;', h = host(source);
  const provenance = { database: 'app', capturedAt: '2026-11-25T07:20:00.000Z' };
  try {
    h.connection.fire({ mysql: false, metadata: { ...catalog, coverage: {}, complete: false,
      visibility: 'cached-current-account', cachedMetadata: provenance } });
    const report = h.api.analyzeDocument(h.doc);
    assert.equal(report.state, 'unknown');
    assert.equal(report.validityVerified, false);
    assert.equal(report.executedSql, false);
    assert.deepEqual(report.cachedMetadata, provenance);
    assert.equal(h.calls(), 0);
    assert.ok(h.diagnostics().some(d => d.code === 'sql.catalog.cached' && d.message.includes(provenance.capturedAt)));
    assert.ok(h.diagnostics().every(d => d.severity === h.vscode.DiagnosticSeverity.Information));
    const position = h.doc.positionAt(source.indexOf('p.id') + 2);
    assert.match(h.providers.hover.provideHover(h.doc, position).contents[0].value, /Cached metadata captured/);
    assert.throws(() => h.api.prepareRename(h.doc, position), /refresh live metadata/);
    h.connection.fire({ mysql: true, metadata: catalog });
    assert.equal(h.api.analyzeDocument(h.doc).state, 'invalid');
    assert.ok(!h.diagnostics().some(d => d.code === 'sql.catalog.cached'));
  } finally { h.api.dispose(); }
});

test('registered JOIN provider uses exact editor ranges and drops changed document versions after remote metadata reads', async () => {
  const people = { name: 'people', kind: 'table', columns: [{ name: 'dept_id', type: 'int' }] };
  const departments = { schema: 'hr', name: 'departments', kind: 'table', columns: [{ name: 'id', type: 'int' }] };
  const active = { ...catalog, tables: [people] };
  const live = { tables: [{ ...people, schema: 'app' }, departments], edges: [
    { name: 'fk_department', kind: 'physical', child: { schema: 'app', table: 'people' }, parent: { schema: 'hr', table: 'departments' },
      parts: [{ column: 'dept_id', parentColumn: 'id', ordinal: 1 }] }
  ] };
  let deferred, release;
  const source = 'SELECT 7;\nSELECT COUNT(*) FROM people p JOIN hr.dep;\nSELECT 8;';
  const h = host(source, async () => active, {
    catalogSnapshot: () => active,
    joinCatalog: () => deferred ? new Promise(resolve => { release = resolve; }) : Promise.resolve(live)
  });
  try {
    const offset = source.indexOf('hr.dep') + 'hr.dep'.length;
    const position = h.doc.positionAt(offset), provide = () => h.providers.completion.provideCompletionItems(h.doc, position, {});
    const [candidate] = await provide();
    assert.match(candidate.detail, /verified foreign key/);
    assert.equal(source.slice(h.doc.offsetAt(candidate.range.start), h.doc.offsetAt(candidate.range.end)), 'hr.dep');
    assert.match(candidate.insertText, /`hr`\.`departments` ON `p`\.`dept_id`/);
    deferred = true;
    const pending = provide();
    h.doc.version++;
    release(live);
    assert.deepEqual(await pending, []);
  } finally { h.api.dispose(); }
});

test('SQL Definition opens scoped paths on demand and keeps hover and cached scopes offline', async () => {
  const source = 'SELECT p.id FROM other.people p';
  const remote = { schema: 'other', name: 'people', kind: 'table', columns: [{ name: 'id', type: 'int', nullable: false }] };
  let graphReads = 0, ddlReads = 0, release, waitForDdl = false;
  const h = host(source, async () => catalog, {
    joinCatalog: async request => {
      graphReads++;
      assert.deepEqual(request, { endpoints: [{ schema: 'other', table: 'people' }], includeEdges: false });
      return { tables: [remote] };
    },
    objectDefinition: async (target, assertCurrent) => {
      ddlReads++;
      assert.deepEqual(target.object, { schema: 'other', kind: 'table', name: 'people' });
      assert.deepEqual(target.member, { name: 'id', kind: 'column' });
      assertCurrent();
      if (waitForDdl) await new Promise(resolve => { release = resolve; });
      return { uri: 'rocketbrain-object-source:exact' };
    }
  });
  try {
    const position = h.doc.positionAt(source.indexOf('id') + 1);
    h.providers.hover.provideHover(h.doc, position);
    assert.equal(graphReads + ddlReads, 0);
    assert.deepEqual(await h.providers.definition.provideDefinition(h.doc, position), [{ uri: 'rocketbrain-object-source:exact' }]);
    assert.equal(graphReads + ddlReads, 2);
    assert.match(h.providers.hover.provideHover(h.doc, position).contents[0].value, /other\.people\.id.*NOT NULL/);
    assert.equal(graphReads + ddlReads, 2);
    waitForDdl = true;
    const pending = h.providers.definition.provideDefinition(h.doc, position);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(typeof release, 'function');
    h.connection.fire({ mysql: false, metadata: { ...catalog, cachedMetadata: { capturedAt: 'fixture' } } });
    release();
    assert.deepEqual(await pending, []);
    assert.deepEqual(await h.providers.definition.provideDefinition(h.doc, position), []);
    assert.equal(graphReads + ddlReads, 4);
  } finally { h.api.dispose(); }
});

test('opening table data resolves the exact SQL table or view and excludes column and profile routes', async () => {
  const metadata = { ...catalog, tables: [{ ...catalog.tables[0], kind: 'table' }],
    views: [{ ...catalog.tables[0], name: 'visible_people', kind: 'view' }] };
  const source = 'SELECT p.id FROM people p;\nSELECT * FROM visible_people;';
  const identity = { connection: 'fixture', database: 'app', epoch: 1 };
  const opened = [], errors = [];
  let profile = false;
  const h = host(source, async () => metadata, {
    catalogSnapshot: () => metadata, liveCatalogIdentity: () => identity, objectDefinition: async () => undefined,
    isProfileConsole: () => profile,
    openTableData(object, document, assertCurrent) {
      assertCurrent();
      assert.equal(document, h.doc);
      opened.push(object);
    }
  });
  try {
    h.doc.uri.scheme = 'file';
    h.vscode.window.showErrorMessage = async error => errors.push(error);
    const at = text => {
      h.vscode.window.activeTextEditor.selection = { active: h.doc.positionAt(source.indexOf(text) + 1) };
      return h.commands.get('rocketbrain.sql.openTableData')();
    };
    await at('people');
    await at('visible_people');
    assert.deepEqual(opened, [{ schema: 'app', name: 'people', kind: 'table' },
      { schema: 'app', name: 'visible_people', kind: 'view' }]);
    await at('id');
    profile = true;
    await at('people');
    assert.equal(opened.length, 2);
    assert.match(errors[0], /table or view name/);
    assert.match(errors[1], /active MySQL or MariaDB connection/);
  } finally { h.api.dispose(); }
});

test('qualified SQL table data keeps the exact foreign schema and refuses a stale connection during lookup', async () => {
  const source = 'SELECT * FROM ledger.people;';
  const metadata = { ...catalog, tables: [{ ...catalog.tables[0], kind: 'table' }] };
  let identity = { connection: 'fixture', database: 'app', epoch: 1 };
  const remote = { ...metadata.tables[0], schema: 'ledger' };
  let resolveRemote;
  const opened = [], errors = [];
  const h = host(source, async () => metadata, {
    catalogSnapshot: () => metadata, liveCatalogIdentity: () => identity, objectDefinition: async () => undefined,
    joinCatalog: request => {
      assert.deepEqual(request, { endpoints: [{ schema: 'ledger', table: 'people' }], includeEdges: false });
      return new Promise(resolve => { resolveRemote = resolve; });
    },
    openTableData(object, document, assertCurrent) { assertCurrent(); opened.push(object); }
  });
  try {
    h.doc.uri.scheme = 'file';
    h.vscode.window.showErrorMessage = async error => errors.push(error);
    h.vscode.window.activeTextEditor.selection = { active: h.doc.positionAt(source.indexOf('people') + 1) };
    const open = h.commands.get('rocketbrain.sql.openTableData');
    const first = open();
    resolveRemote({ tables: [remote] });
    await first;
    const second = open();
    identity = { ...identity, connection: 'other server', epoch: 2 };
    resolveRemote({ tables: [remote] });
    await second;
    assert.deepEqual(opened, [{ schema: 'ledger', name: 'people', kind: 'table' }]);
    assert.match(errors[0], /connection changed/);
  } finally { h.api.dispose(); }
});

test('DML providers keep local aliases local and use live scoped DDL for remote write/read columns', async () => {
  const source='UPDATE archive.people AS p SET p.id = p.id + ? WHERE p.id > ?';
  const snapshot = {...catalog,tables:[{...catalog.tables[0],kind:'table'}]};
  const visible={schema:'archive',name:'people',kind:'table',columns:[{name:'id',type:'int',nullable:false}]};
  let read=0, ddl=0;
  const h=host(source, async()=>snapshot, {
    catalogSnapshot:()=>snapshot,
    joinCatalog:async input=>{read++;assert.deepEqual(input,{endpoints:[{schema:'archive',table:'people'}],includeEdges:false});return{tables:[visible]};},
    objectDefinition:async target=>{ddl++;assert.deepEqual(target.object,{schema:'archive',name:'people',kind:'table'});return{uri:'remote-source',usage:target.usage};}
  });
  try{
    const position=(first)=>h.doc.positionAt((first?source.indexOf('p.id'):source.lastIndexOf('p.id'))+3);
    const dfn=at=>h.providers.definition.provideDefinition(h.doc,at,{});
    assert.deepEqual(await dfn(position(true)),[{uri:'remote-source',usage:'write'}]);
    assert.deepEqual(await dfn(position(false)),[{uri:'remote-source',usage:'read'}]);
    const hover=h.providers.hover.provideHover(h.doc,position(false)).contents[0].value;
    assert.match(hover,/UPDATE read reference · table column archive\.people\.id/);
    assert.equal(read,2);
    assert.equal(ddl,2);
    const alias=h.doc.positionAt(source.indexOf('p.id'));
    const [local]=await dfn(alias);
    assert.equal(local.uri,h.doc.uri);
    assert.equal(local.range.start.character,source.indexOf('AS p')+3);
    assert.equal(ddl,2);
  }finally{h.api.dispose();}
});

test('the desktop app marks problems and not what the analysis did with a file', () => {
  const codes = options => {
    const h = host('CREATE TABLE people(id INT);', undefined, options);
    try { h.vscode.workspace.isTrusted = true; h.connection.fire({ mysql: true, metadata: { ...catalog, dialect: 'mysql', sqlMode: [], serverVersion: '8.0.36', semanticContextObserved: true } }); h.api.analyzeDocument(h.doc); return h.diagnostics().map(item => item.code); }
    finally { h.api.dispose(); }
  };
  assert.deepEqual(codes({}), ['sql.script.incomplete']);
  assert.deepEqual(codes({ desktop: true }), []);
});
