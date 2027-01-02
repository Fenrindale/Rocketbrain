'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const mysql=require('mysql2/promise'),{MysqlService}=require('../src/db/mysql');
const {clientStatementAt}=require('../src/db/sql-format-script');
const configFile=process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG||process.env.ROCKETBRAIN_MYSQL_TEST_CONFIG;
let config;if(configFile){const owner=JSON.parse(fs.readFileSync(path.join(path.dirname(configFile),'owner.json'),'utf8'));if(!['RocketbrainDisposableMariaDbFixture-v1','RocketbrainDisposableOracleMysqlFixture-v1'].includes(owner.kind))throw new Error('Script write tests require an owned disposable database.');config=JSON.parse(fs.readFileSync(configFile));if(config.host!=='127.0.0.1'||config.database!=='rocketbrain_fixture')throw new Error('Script tests refuse a non-fixture database.');}
const records=[],q=name=>'`'+name.replaceAll('`','``')+'`',pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const live=(name,fn)=>test(name,{skip:!config&&'Use the owned Spring/MySQL or MariaDB fixture.',timeout:60000},fn);
async function fixture(fn){
 const table='rb_script_'+crypto.randomBytes(6).toString('hex'),actor=await mysql.createConnection({...config,supportBigNumbers:true,bigNumberStrings:true,dateStrings:true,jsonStrings:true}),db=new MysqlService(config);
 await actor.query('CREATE TABLE '+q(table)+' (id BIGINT UNSIGNED PRIMARY KEY,label VARCHAR(200),amount DECIMAL(24,8),bytes VARBINARY(20),payload JSON,at_value DATETIME(6)) ENGINE=InnoDB');
 try{await fn({db,actor,table});}finally{await db.dispose();await actor.query('DROP TABLE IF EXISTS '+q(table));await actor.end();}
}
const text=value=>({kind:'text',value});
live('LIVE SCRIPT: repeated named binary-protocol values preserve exact typed data and literal injection text',()=>fixture(async({db,actor,table})=>{
 await db.setReadOnly(false);
 const hostile="한글 '; DROP TABLE anything; --",sql='INSERT INTO '+q(table)+' VALUES(:id,:label,:amount,:bytes,:payload,:at);SELECT id,label,amount,bytes,payload,at_value FROM '+q(table)+' WHERE id=:id;SELECT :nothing AS sql_null,:jsonNull AS json_null;';
 const parameters={id:{kind:'integer',value:'9007199254740993'},label:text(hostile),amount:{kind:'decimal',value:'1234567890123456.12345678'},bytes:{kind:'binary',value:'0x00ff'},payload:{kind:'json',value:'{"text":"semi;colon :unused ?"}'},at:{kind:'date',value:'2024-02-29 12:30:59.123456'},nothing:{kind:'null'},jsonNull:{kind:'json',value:'null'}};
 const described=await db.describeScript(sql);assert.equal(described.statementCount,3);assert.equal(described.parameterDefinitions.find(p=>p.key==='id').occurrences,2);assert.ok(Array.isArray(described.sqlMode));
 const plan=await db.previewScript(sql,{parameters});assert.ok(!JSON.stringify(plan).includes(hostile));const result=await db.runScript({reviewId:plan.reviewId});assert.equal(result.state,'completed',JSON.stringify(result));assert.equal(result.completed,3);const row=result.statements[1].result.rows[0];assert.equal(String(row[0]),'9007199254740993');assert.equal(row[1],hostile);assert.equal(row[2],'1234567890123456.12345678');assert.equal(row[3],'0x00ff');assert.deepEqual(JSON.parse(row[4]),{text:'semi;colon :unused ?'});assert.equal(row[5],'2024-02-29 12:30:59.123456');assert.deepEqual(result.statements[2].result.rows,[[null,'null']]);assert.equal(String((await actor.query('SELECT COUNT(*) AS n FROM '+q(table)))[0][0].n),'1');
 records.push({case:'exact-typed-repeated-parameters',statements:result.completed,parameterStyle:plan.parameterStyle,parameterBindingsIncluded:result.parameterBindingsIncluded,exactInteger:true,exactDecimal:true,binary:true,jsonNullDistinct:true,dateText:true,injectionLiteral:true});
}));
live('LIVE SCRIPT: policy and binding failures in later statements produce no earlier write',()=>fixture(async({db,actor,table})=>{
 await db.setReadOnly(false);
 await assert.rejects(db.previewScript('INSERT INTO '+q(table)+" (id,label) VALUES(1,'never');COMMIT;"),/controls/);
 await assert.rejects(db.previewScript('INSERT INTO '+q(table)+" (id,label) VALUES(1,'never');SELECT :missing;"),/plain object/);
 await assert.rejects(db.previewScript('INSERT INTO '+q(table)+" (id,label) VALUES(1,'never');DELIMITER $$\nCREATE PROCEDURE nope() BEGIN SELECT 1; END$$"),/supported|controls/);
 assert.equal(String((await actor.query('SELECT COUNT(*) AS n FROM '+q(table)))[0][0].n),'0');records.push({case:'whole-script-policy-and-binding-preflight',noUserWrites:true});
}));
live('LIVE SCRIPT: reviewed delimiter batches create compound procedures, functions and triggers',()=>fixture(async({db,actor,table})=>{
 const proc=q(table+'_proc'),func=q(table+'_func'),trigger=q(table+'_trigger');
 const sql=[
  'DELIMITER $$',
  'CREATE PROCEDURE '+proc+"(IN n INT) BEGIN IF n > 0 THEN SELECT 'literal $$:?' AS marker, n AS received; ELSE SELECT 0; END IF; END$$",
  'DELIMITER //',
  'CREATE FUNCTION '+func+'(n INT) RETURNS INT DETERMINISTIC NO SQL BEGIN RETURN n+1; END//',
  'CREATE TRIGGER '+trigger+' BEFORE INSERT ON '+q(table)+" FOR EACH ROW BEGIN SET NEW.label=CONCAT(NEW.label,'//trigger'); END//",
  'DELIMITER ;',
  'INSERT INTO '+q(table)+' (id,label) VALUES(1,:label);',
  'SELECT label,'+func+'(9) AS n FROM '+q(table)+' WHERE id=1;'
 ].join('\r\n');
 try{
  await assert.rejects(db.describeScript(sql),/read\/write mode/);
  await db.setReadOnly(false);
  const description=await db.describeScript(sql);
  assert.deepEqual(description.statements.map(item=>item.program??null),['PROCEDURE','FUNCTION','TRIGGER',null,null]);
  assert.equal(description.parameterDefinitions[0].name,'label');
  assert.ok(description.statements.every(item=>item.sql===sql.slice(item.start,item.end)));
  assert.ok(!description.statements.some(item=>/^DELIMITER/m.test(item.sql)));
  await db.begin();
  await assert.rejects(db.previewScript(sql,{parameters:{label:text('fixture')}}),/existing transaction/);
  await db.rollback();
  const reviewed=await db.previewScript(sql,{parameters:{label:text('fixture')}});
  assert.equal(reviewed.requiresImplicitCommitApproval,true);
  await assert.rejects(db.runScript({reviewId:reviewed.reviewId}),/acknowledge/);
  const [uncreated]=await actor.execute('SELECT ROUTINE_NAME FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE() AND ROUTINE_NAME=?',[table+'_proc']);
  assert.equal(uncreated.length,0);
  const result=await db.runScript({reviewId:reviewed.reviewId,allowImplicitCommit:true});
  assert.equal(result.state,'completed',JSON.stringify(result));
  assert.equal(result.completed,5);
  assert.deepEqual(result.statements[4].result.rows,[['fixture//trigger',10]]);
  const [[rows]]=await actor.query('CALL '+proc+'(7)');
  assert.deepEqual(rows.map(row=>[row.marker,Number(row.received)]),[['literal $$:?',7]]);
  records.push({case:'reviewed-compound-creation',completion:result.completed,exactRanges:true,
   ddlApproval:true,liveProcedure:true,liveFunction:true,liveTrigger:true,binaryBindingAfterReset:true});
 }finally{
  for(const [type,name]of [['TRIGGER',trigger],['FUNCTION',func],['PROCEDURE',proc]])await actor.query('DROP '+type+' IF EXISTS '+name);
 }
}));
live('LIVE SCRIPT: cursor inside a custom delimiter sends one complete statement',()=>fixture(async({db,actor,table})=>{
 const procedure=q(table+'_at');
 const script=['INSERT INTO '+q(table)+" (id,label) VALUES(1,'before');",'DELIMITER //',
  'CREATE PROCEDURE '+procedure+"() BEGIN SELECT 'returns // exact'; SELECT 8; END//",
  'DELIMITER ;','INSERT INTO '+q(table)+" (id,label) VALUES(2,'after');"].join('\n');
 try {
  await db.setReadOnly(false);
  const observed=await db.describeScript('SELECT 1');
  const selected=clientStatementAt(script,script.indexOf('SELECT 8'),observed);
  const plan=await db.previewScript(selected.sql);
  assert.equal(plan.statementCount,1);
  assert.equal(plan.statements[0].program,'PROCEDURE');
  const outcome=await db.runScript({reviewId:plan.reviewId,allowImplicitCommit:true});
  assert.equal(outcome.completed,1);
  assert.equal(Number((await actor.query('SELECT COUNT(*) AS n FROM '+q(table)))[0][0].n),0);
  const [returns]=await actor.query('CALL '+procedure+'()');
  assert.deepEqual(returns.slice(0,2).map(rows=>Object.values(rows[0]).map(String)),[['returns // exact'],['8']]);
  records.push({case:'cursor-delimiter-selection',selectedOnly:true,adjacentWritesSkipped:true,typedProgram:true});
 } finally { await actor.query('DROP PROCEDURE IF EXISTS '+procedure); }
}));
live('LIVE SCRIPT: runtime errors stop after acknowledged autocommit writes without false atomicity',()=>fixture(async({db,actor,table})=>{
 await db.setReadOnly(false);const plan=await db.previewScript('INSERT INTO '+q(table)+" (id,label) VALUES(1,'acknowledged');SELECT missing_column FROM "+q(table)+';INSERT INTO '+q(table)+" (id,label) VALUES(2,'not-run');"),result=await db.runScript({reviewId:plan.reviewId});
 assert.equal(result.state,'failed');assert.equal(result.completed,1);assert.equal(result.failed,1);assert.equal(result.notRun,1);assert.equal(result.statements[1].error.code,'ER_BAD_FIELD_ERROR');assert.equal(result.atomic,false);assert.equal(result.autoRetried,false);assert.deepEqual((await actor.query('SELECT id,label FROM '+q(table)))[0].map(row=>[String(row.id),row.label]),[['1','acknowledged']]);records.push({case:'runtime-stop-non-atomic',completed:result.completed,failed:result.failed,notRun:result.notRun,earlierWriteAcknowledged:true});
}));
live('LIVE SCRIPT: existing transactions are preserved and rollback remains an explicit console action',()=>fixture(async({db,actor,table})=>{
 await db.setReadOnly(false);await db.begin();await db.query('INSERT INTO '+q(table)+" (id,label) VALUES(1,'prior-console');");const plan=await db.previewScript('INSERT INTO '+q(table)+" (id,label) VALUES(2,'script');SELECT COUNT(*) FROM "+q(table)+';'),result=await db.runScript({reviewId:plan.reviewId});
 assert.equal(result.state,'completed');assert.equal(result.stateBefore.inTransaction,true);assert.equal(result.stateAfter.inTransaction,true);assert.equal(String(result.statements[1].result.rows[0][0]),'2');assert.equal(String((await actor.query('SELECT COUNT(*) AS n FROM '+q(table)))[0][0].n),'0');
 await assert.rejects(db.previewScript('ALTER TABLE '+q(table)+' ADD marker INT NULL;'),/existing transaction/);assert.equal(db.getSessionState().inTransaction,true);await db.rollback();assert.equal(String((await actor.query('SELECT COUNT(*) AS n FROM '+q(table)))[0][0].n),'0');records.push({case:'preexisting-transaction-preserved',implicitCommit:false,ddlBlockedWhileActive:true,explicitRollback:true});
}));
live('LIVE SCRIPT: DDL needs acknowledgment and failed DDL exposes its real implicit commit',()=>fixture(async({db,actor,table})=>{
 await db.setReadOnly(false);await db.setAutocommit(false);const plan=await db.previewScript('INSERT INTO '+q(table)+" (id,label) VALUES(1,'implicit-commit');CREATE TABLE "+q(table)+' (id INT);SELECT 2;');assert.equal(plan.requiresImplicitCommitApproval,true);await assert.rejects(db.runScript({reviewId:plan.reviewId}),/acknowledge/);assert.equal(String((await actor.query('SELECT COUNT(*) AS n FROM '+q(table)))[0][0].n),'0');
 const result=await db.runScript({reviewId:plan.reviewId,allowImplicitCommit:true});assert.equal(result.state,'failed');assert.equal(result.completed,1);assert.equal(result.failed,1);assert.equal(result.notRun,1);assert.equal(result.statements[1].error.code,'ER_TABLE_EXISTS_ERROR');assert.equal(result.stateAfter.inTransaction,false);assert.equal(String((await actor.query('SELECT COUNT(*) AS n FROM '+q(table)))[0][0].n),'1');await db.rollback();assert.equal(String((await actor.query('SELECT COUNT(*) AS n FROM '+q(table)))[0][0].n),'1');records.push({case:'failed-DDL-implicit-commit',acknowledgmentRequired:true,priorScriptWriteCommitted:true,transactionStateObserved:true,noRollbackClaim:true});
}));
live('LIVE SCRIPT: observed SQL mode changes invalidate reviews and NO_BACKSLASH_ESCAPES is lexed explicitly',()=>fixture(async({db,actor,table})=>{
 await db.setReadOnly(false);const plan=await db.previewScript('INSERT INTO '+q(table)+" (id,label) VALUES(1,'never');");const connection=db._sessions.get('default').connection.promise(),original=(await connection.query('SELECT @@SESSION.sql_mode AS mode'))[0][0][0];
 await connection.execute('SET SESSION sql_mode=?',[[...new Set(original.split(',').filter(Boolean).concat('NO_BACKSLASH_ESCAPES'))].join(',')]);await assert.rejects(db.runScript({reviewId:plan.reviewId}),/SQL mode changed/);assert.equal(String((await actor.query('SELECT COUNT(*) AS n FROM '+q(table)))[0][0].n),'0');
 const next=await db.previewScript(String.raw`SELECT 'literal\n;:unused?' AS text;SELECT :value;`,{parameters:{value:text('bound')}}),result=await db.runScript({reviewId:next.reviewId});assert.equal(result.state,'completed');assert.equal(result.statements[0].result.rows[0][0],String.raw`literal\n;:unused?`);assert.equal(result.statements[1].result.rows[0][0],'bound');await connection.execute('SET SESSION sql_mode=?',[original]);records.push({case:'observed-mode-stale-and-explicit-escaping',staleReviewRejected:true,noEarlierWrite:true,noBackslashEscapesVerified:true});
}));
live('LIVE SCRIPT: same-console work cannot interleave and cancellation prevents following writes',()=>fixture(async({db,actor,table})=>{
 await db.setReadOnly(false);const order=[],first=await db.previewScript('SELECT SLEEP(0.1) AS slow;SELECT 2 AS second;'),running=db.runScript({reviewId:first.reviewId,onStatement:entry=>order.push('script'+entry.index)}),outside=db.query("SELECT 'outside'").then(()=>order.push('outside'));await Promise.all([running,outside]);assert.deepEqual(order,['script0','script1','outside']);
 const next=await db.previewScript('SELECT SLEEP(5) AS wait;INSERT INTO '+q(table)+" (id,label) VALUES(1,'never');"),execution=db.runScript({reviewId:next.reviewId}),id=db.getSessionState().connectionId;
 let sleeping=false;for(let count=0;count<100;count++){const rows=(await actor.execute('SELECT INFO FROM information_schema.PROCESSLIST WHERE ID=?',[id]))[0];if(rows.some(row=>row.INFO?.includes('SLEEP(5)'))){sleeping=true;break;}await pause(20);}assert.equal(sleeping,true,'The actual managed server query reached its cancellable statement');await db.cancel();const cancelled=await execution;assert.equal(cancelled.state,'cancelled');assert.equal(cancelled.notRun,1);assert.deepEqual([db.getSessionState().needsReconnect,db.getSessionState().connectionId],[false,id],'the session stays');assert.equal(String((await actor.query('SELECT COUNT(*) AS n FROM '+q(table)))[0][0].n),'0');records.push({case:'queue-and-cancellation',order,followingWritePrevented:true,sessionKept:true});
}));
live('LIVE SCRIPT: aggregate retained results stay within4MiB and future statements stop',()=>fixture(async({db})=>{
 const plan=await db.previewScript("SELECT REPEAT('x',2500000) AS wide;SELECT REPEAT('y',2500000) AS wide;SELECT 3;"),result=await db.runScript({reviewId:plan.reviewId});assert.equal(result.state,'stopped');assert.equal(result.stopReason,'script-result-limit');assert.equal(result.completed,2);assert.equal(result.notRun,1);assert.equal(result.statements[1].result.resultOmitted,true);assert.ok(result.resultBytes<=4*1024*1024);assert.equal(db.getSessionState().needsReconnect,false);records.push({case:'aggregate-result-cap',retainedBytes:result.resultBytes,completed:2,notRun:1,healthyConsolePreserved:true});
}));
test.after(async()=>{
 if(!config)return;const engine=process.env.ROCKETBRAIN_TEST_MYSQL_ENGINE||'mariadb';let isolation;
 if(process.env.ROCKETBRAIN_SPRING_PROJECT_CONFIG){const runtime=JSON.parse(fs.readFileSync(process.env.ROCKETBRAIN_SPRING_PROJECT_CONFIG));isolation=await(await fetch(runtime.baseUrl+'/probe/testing-state')).json();assert.deepEqual(isolation,{people:2,departments:1,rolledBackNames:0});}
 const report={asOf:new Date().toISOString(),version:process.env.ROCKETBRAIN_RELEASE_VERSION||'0.11.0',engine,cases:records,isolation,scope:'Fresh marked disposable tables; actual binary bound script values, mode/status observations and cancellation; no original application table is changed.'},serialized=JSON.stringify(report,null,2);assert.ok(!serialized.includes(config.password));fs.writeFileSync(path.resolve('test-output/'+(process.env.ROCKETBRAIN_TEST_REPORT_PREFIX||'v0.11')+'-sql-script-'+engine+'.json'),serialized+'\n');
});
