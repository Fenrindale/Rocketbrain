'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const { anonymousProcedureCall, targetForAnonymousCall, captureAnonymousProcedure } =
  require('../src/db/oracle-debug/probe-anonymous-call');

test('bounded Oracle blocks contain one direct same-owner procedure invocation and typed literals', () => {
  const source = [
    '-- whole saved test block',
    'begin',
    "  Fixture.Probe_$(+7, -1.25e+2, 'O''Brien; End;', '');",
    'end;', '/', ''
  ].join('\n');
  const call = anonymousProcedureCall(source);
  assert.deepEqual(call, {owner:'FIXTURE',name:'PROBE_$',args:[
    {type:'NUMBER',value:'+7'}, {type:'NUMBER',value:'-1.25e+2'},
    {type:'VARCHAR2',value:"O'Brien; End;"}, {type:'VARCHAR2',value:''}
  ]});
  assert.deepEqual(targetForAnonymousCall(call,'FIXTURE'), {owner:'FIXTURE',name:'PROBE_$',type:'PROCEDURE'});
  assert.throws(() => targetForAnonymousCall(call,'DIFFERENT'), /owned by the approved Oracle login/);
  assert.deepEqual(anonymousProcedureCall('BEGIN local_probe(); END;')?.args,[]);
});

test('block parsing refuses arbitrary SQL, PL/SQL expressions, unknown binds and ambiguous context', () => {
  const forbidden = [
    'BEGIN p(1); COMMIT; END;',
    "BEGIN EXECUTE IMMEDIATE('SELECT 1'); END;",
    'BEGIN p(:input); END;',
    'BEGIN p(FOREIGN(1)); END;',
    'BEGIN p(1 + 2); END;',
    'BEGIN p(NULL); END;',
    'BEGIN p(1,); END;',
    'BEGIN p(1) END;',
    'BEGIN p(); END; BEGIN q(); END;',
    'BEGIN pkg.p(1); EXCEPTION WHEN OTHERS THEN NULL; END;',
    'BEGIN link.owner.pkg.p(1); END;',
    "BEGIN p('unterminated); END;",
    'BEGIN p(1); END; /* missing',
    'BEGIN p(1); END; /',
    'BEGIN p@link(1); END;',
    'BEGIN p(' + Array(65).fill('1').join(',') + '); END;'
  ];
  for (const text of forbidden) assert.equal(anonymousProcedureCall(text),undefined,text);
  assert.deepEqual(anonymousProcedureCall("BEGIN execute_immediate('SELECT 1'); END;")?.args,
    [{type:'VARCHAR2',value:'SELECT 1'}]);
});

test('fully qualified Oracle package callers pin the package-body source and package specification', async () => {
  const call = anonymousProcedureCall("BEGIN app.demo_pack.run_job(3, 'data'); END;");
  const target = {owner:'APP',name:'DEMO_PACK',type:'PACKAGE BODY',entry:'RUN_JOB'};
  const text = 'PACKAGE BODY DEMO_PACK AS\n  PROCEDURE RUN_JOB IS BEGIN NULL; END;\nEND;\n';
  const sourceHash = createHash('sha256').update(text).digest('hex'), specHash = '7'.repeat(64);
  assert.deepEqual(targetForAnonymousCall(call,'APP'),target);
  assert.throws(() => targetForAnonymousCall(call,'FOREIGN'), {code:'invalid-routine'});
  assert.throws(() => targetForAnonymousCall(anonymousProcedureCall('BEGIN demo_pack.run_job(); END;'),'APP'), {code:'invalid-routine'});
  let revision = specHash;
  const transport = {async openController() { return {
    async inspectCallee(routine) {
      assert.deepEqual(routine,target);
      return {source:text,sourceHash,specHash:revision,debuggable:true};
    },
    async rollback() {},
    async close() {}
  }; }};
  assert.deepEqual(await captureAnonymousProcedure(transport,{owner:'APP'},call),{
    routine:{...target,sourceHash,specHash},text
  });
  revision = undefined;
  await assert.rejects(captureAnonymousProcedure(transport,{owner:'APP'},call),{code:'invalid-routine'});
});

test('saved Oracle blocks can sequence two to four literal-input calls to the same explicit package', () => {
  const text = "BEGIN app.example.one(1); app.example.two('two; END;'); app.example.one(3); END;\n/\n";
  const sequence = [{ entry: 'ONE', count: 1 }, { entry: 'TWO', count: 1 }, { entry: 'ONE', count: 1 }];
  const call = anonymousProcedureCall(text);
  assert.deepEqual(call, { owner: 'APP', name: 'ONE', packageName: 'EXAMPLE', sequence, args: [
    { type: 'NUMBER', value: '1' }, { type: 'VARCHAR2', value: 'two; END;' }, { type: 'NUMBER', value: '3' }] });
  assert.deepEqual(targetForAnonymousCall(call, 'APP'), { owner: 'APP', name: 'EXAMPLE', type: 'PACKAGE BODY', entry: 'ONE', sequence });
  assert.throws(() => targetForAnonymousCall(call, 'OTHER'), { code: 'invalid-routine' });
  for (const rejected of [
    'BEGIN app.example.one(1); app.other.two(2); END;',
    'BEGIN app.example.one(1); other.example.two(2); END;',
    'BEGIN app.example.one(1); app.two(2); END;',
    'BEGIN app.one(1); app.one(2); END;',
    'BEGIN app.example.one(1); app.example.two(1 + 2); END;',
    'BEGIN app.example.one(1); COMMIT; END;',
    'BEGIN app.example.one(1); app.example.two(2); ROLLBACK; END;',
    'BEGIN ' + 'app.example.one(1); '.repeat(5) + 'END;',
    'BEGIN app.example.one(' + Array(64).fill('1').join(',') + '); app.example.two(2); END;'
  ]) assert.equal(anonymousProcedureCall(rejected), undefined, rejected);
});

test('anonymous launch pins the deployed source through a separate observation lease', async () => {
  const call = anonymousProcedureCall('BEGIN fixture.owned_procedure(8); END;');
  const text = 'PROCEDURE OWNED_PROCEDURE(p_seed IN NUMBER) AS\nBEGIN\n NULL;\nEND;\n';
  const sourceHash = createHash('sha256').update(text).digest('hex');
  const origin = {owner:'FIXTURE'};
  const calls = [];
  let debug = true, brokenRollback = false, revision = sourceHash;
  const transport = {
    async openController(profile, deadline) {
      assert.equal(profile,origin);
      assert.equal(deadline.signal.aborted,false);
      calls.push('open');
      return {
        async inspectCallee(routine) {
          calls.push('inspect');
          assert.deepEqual(routine,{owner:'FIXTURE',name:'OWNED_PROCEDURE',type:'PROCEDURE'});
          return {source:text,sourceHash:revision,debuggable:debug};
        },
        async rollback() {
          calls.push('rollback');
          if (brokenRollback) throw Error('Rollback acknowledgement unavailable');
        },
        async abort() { calls.push('abort'); },
        async close() { calls.push('close'); }
      };
    },
    openTarget() { assert.fail('Reference observation must never open an execution target.'); }
  };
  assert.deepEqual(await captureAnonymousProcedure(transport,origin,call),{
    routine:{owner:'FIXTURE',name:'OWNED_PROCEDURE',type:'PROCEDURE',sourceHash},text
  });
  assert.deepEqual(calls.splice(0),['open','inspect','rollback','close']);
  debug=false;
  brokenRollback=true;
  await assert.rejects(captureAnonymousProcedure(transport,origin,call),{code:'stale-source'});
  assert.deepEqual(calls.splice(0),['open','inspect','rollback','abort','close']);
  debug=true;
  revision='0'.repeat(64);
  await assert.rejects(captureAnonymousProcedure(transport,origin,call),{code:'stale-source'});
  assert.deepEqual(calls.splice(0),['open','inspect','rollback','abort','close']);
  await assert.rejects(captureAnonymousProcedure(transport,{owner:'OTHER'},call),{code:'invalid-routine'});
  assert.deepEqual(calls,[]);
});
