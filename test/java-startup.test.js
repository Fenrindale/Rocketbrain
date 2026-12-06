'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const {registerJavaAutostart, shouldRestartJavaAfterSettings,
  registerJavaDefinitionStartup, definitionUnavailableReason, createDefinitionReadiness,
  createProjectModelRefresh, javaEngineAllowed, javaDocumentSelector}=require('../src/java/startup');

const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('a direct-open Java workspace fills its project model after JDT becomes ready', async () => {
  const server = {}, stale = {}, errors = [];
  let current = server, running = false, trusted = true, workspaceOpen = true, reads = 0;
  let snapshot = { projects: [], sourceRoots: 0 };
  const refresh = createProjectModelRefresh({
    eligible: candidate => candidate === current && running && trusted && workspaceOpen,
    async refresh() {
      reads++;
      snapshot = { projects: Array.from({ length: 16 }, (_, id) => ({ id })), sourceRoots: 44 };
    },
    reportError: error => errors.push(error)
  });
  refresh(server); // ServiceReady can arrive before the client start promise settles.
  refresh(stale);
  await tick();
  assert.equal(reads, 0);
  running = true;
  trusted = false;
  refresh(server);
  await tick();
  assert.equal(reads, 0);
  trusted = true;
  refresh(server); // The post-start readiness check supplies this trigger.
  refresh(server); // Concurrent readiness calls share one metadata scan.
  await tick();
  assert.equal(reads, 1);
  assert.equal(snapshot.projects.length, 16);
  assert.equal(snapshot.sourceRoots, 44);
  refresh(server); // A later import-ready event can update the model again.
  await tick();
  assert.equal(reads, 2);
  current = {};
  workspaceOpen = false;
  refresh(current);
  await tick();
  assert.equal(reads, 2);
  assert.deepEqual(errors, []);
});

test('Java project model refresh abandons stale sessions and can retry a failed metadata read', async () => {
  const first = {}, second = {}, errors = [];
  let current = first, release, reads = 0;
  const pending = new Promise(resolve => { release = resolve; });
  const refresh = createProjectModelRefresh({
    eligible: candidate => candidate === current,
    async refresh() {
      reads++;
      if (reads === 1) await pending;
      if (reads === 1) throw Error('metadata not ready');
    },
    reportError: error => errors.push(error.message)
  });
  refresh(first);
  current = second;
  await tick();
  assert.equal(reads, 0);
  refresh(second);
  refresh(second);
  await tick();
  assert.equal(reads, 1);
  release();
  await tick();
  assert.equal(reads, 1);
  assert.deepEqual(errors, ['metadata not ready']);
  refresh(first);
  refresh(second);
  await tick();
  assert.equal(reads, 2);
  refresh(second);
  await tick();
  assert.equal(reads, 3);
});

test('late Gradle metadata is retried after timeout or an empty observed model', async () => {
  const server = {}, waits = [], retries = [], errors = [];
  let reads = 0, model;
  const refresh = createProjectModelRefresh({
    eligible: candidate => candidate === server,
    async refresh() {
      reads++;
      if (reads === 1) throw Error('Java project metadata timed out. Wait for import to finish and refresh again.');
      model = reads === 2 ? { projects: [] } : { projects: Array.from({ length: 16 }, (_, id) => ({ id })) };
      return model;
    },
    retryable: error => /^Java project metadata timed out\./.test(error.message),
    retryResult: value => value.projects.length === 0,
    delays: [10000, 20000, 40000],
    wait: async ms => { waits.push(ms); },
    onRetry: (attempt, delay) => retries.push([attempt, delay]),
    reportError: error => errors.push(error.message)
  });
  refresh(server);
  await tick();
  assert.equal(reads, 3);
  assert.equal(model.projects.length, 16);
  assert.deepEqual(waits, [10000, 20000]);
  assert.deepEqual(retries, [[1, 10000], [2, 20000]]);
  assert.deepEqual(errors, []);
});

test('stopping or replacing a Java workspace cancels pending project metadata reads', async () => {
  const server = {}, errors = [];
  let reads = 0, firstSignal, releaseSecond;
  const second = new Promise(resolve => { releaseSecond = resolve; });
  const refresh = createProjectModelRefresh({
    eligible: candidate => candidate === server,
    async refresh(signal) {
      reads++;
      if (reads === 1) {
        firstSignal = signal;
        return new Promise((_, reject) => signal.addEventListener('abort',
          () => reject(Error('cancelled')), { once: true }));
      }
      await second;
      return { projects: [{ id: 'reopened-workspace' }] };
    },
    reportError: error => errors.push(error.message)
  });
  refresh(server);
  await tick();
  assert.equal(reads, 1);
  refresh.cancelAll();
  assert.equal(firstSignal.aborted, true);
  refresh(server); // The same JDT process can be reused after workspace folders change.
  await tick();
  refresh(server);
  assert.equal(reads, 2);
  releaseSecond();
  await tick();
  assert.deepEqual(errors, []);
});

test('Java project metadata retry is bounded and never repeats a structural failure', async () => {
  const server = {}, errors = [];
  let reads = 0, failure = 'Java project metadata timed out. Wait for import to finish and refresh again.';
  const refresh = createProjectModelRefresh({
    eligible: candidate => candidate === server,
    async refresh() { reads++; throw Error(failure); },
    retryable: error => /^Java project metadata timed out\./.test(error.message),
    delays: [0, 0], wait: async () => {},
    reportError: error => errors.push(error.message)
  });
  refresh(server);
  await tick();
  assert.equal(reads, 3);
  assert.deepEqual(errors, [failure]);
  failure = 'Logical Java browsing exceeds its source bound.';
  refresh(server);
  await tick();
  assert.equal(reads, 4);
  assert.deepEqual(errors, ['Java project metadata timed out. Wait for import to finish and refresh again.', failure]);
});

test('Database layout keeps Java definition navigation available only when a local Java editor is open', () => {
  const java = { languageId: 'java', uri: { scheme: 'file' }, isClosed: false };
  const sql = { languageId: 'sql', uri: { scheme: 'file' }, isClosed: false };
  assert.equal(javaEngineAllowed(true, 'datagrip', []), false);
  assert.equal(javaEngineAllowed(true, 'datagrip', [sql]), false);
  assert.equal(javaEngineAllowed(true, 'datagrip', [{ ...java, isClosed: true }]), false);
  assert.equal(javaEngineAllowed(true, 'datagrip', [{ ...java, uri: { scheme: 'untitled' } }]), false);
  assert.equal(javaEngineAllowed(true, 'datagrip', [sql, java]), true);
  assert.equal(javaEngineAllowed(true, 'intellij', []), true);
  assert.equal(javaEngineAllowed(true, undefined, []), false);
  assert.equal(javaEngineAllowed(true, undefined, [java]), true);
  assert.equal(javaEngineAllowed(false, undefined, []), true);
});

test('global extension startup leaves unrelated workspaces idle and admits local JVM context',async () => {
  const events=new Map(),errors=[];
  const event=name=>callback=>{events.set(name,callback);return {dispose(){events.delete(name);}};};
  let starts=0, scans=0, matches=[];
  const start=async()=>{starts++;};
  const workspace={
    isTrusted:true,workspaceFolders:[],textDocuments:[],
    async findFiles(_query,_exclude,limit){assert.equal(limit,1);scans++;return matches;},
    onDidOpenTextDocument:event('open'),onDidChangeWorkspaceFolders:event('folders'),onDidGrantWorkspaceTrust:event('trust')
  };
  const disposable=registerJavaAutostart({workspace},start,error=>errors.push(error));
  try {
    await tick();
    assert.equal(scans,0);
    assert.equal(starts,0);
    workspace.workspaceFolders=[{}];
    events.get('folders')();
    await tick();
    assert.equal(scans,1);
    assert.equal(starts,0);
    events.get('open')({languageId:'java',uri:{scheme:'untitled'}});
    events.get('open')({languageId:'sql',uri:{scheme:'file'}});
    assert.equal(starts,0);
    workspace.isTrusted=false;
    events.get('open')({languageId:'java',uri:{scheme:'file'}});
    assert.equal(starts,0);
    workspace.isTrusted=true;
    matches=[{scheme:'file'}];
    events.get('trust')();
    await tick();
    assert.equal(starts,1);
    events.get('open')({languageId:'java',uri:{scheme:'file'}});
    await tick();
    assert.equal(starts,1);
    assert.deepEqual(errors,[]);
  } finally {
    disposable.dispose();
  }
  assert.equal(events.size,0);
});

test('opening a local Java document starts support and explicit commands remain available',async () => {
  let callback,starts=0;
  const start=async()=>{starts++;};
  const workspace={
    isTrusted:true,workspaceFolders:[],textDocuments:[],
    onDidOpenTextDocument(fn){callback=fn;return {dispose(){}};},
    onDidChangeWorkspaceFolders:()=>({dispose(){}}),onDidGrantWorkspaceTrust:()=>({dispose(){}})
  };
  const registered=registerJavaAutostart({workspace},start,assert.fail);
  try {
    await tick();
    assert.equal(starts,0);
    await start();
    assert.equal(starts,1);
    callback({languageId:'java',uri:{scheme:'file'}});
    assert.equal(starts,2);
  } finally {registered.dispose();}
});

test('standalone Java startup waits through Database mode and rechecks deferred start after the switch', async () => {
  let enabled = false, starts = 0, resolveStart;
  const subscribe = () => ({ dispose() {} });
  const workspace = { isTrusted: true, workspaceFolders: [{}], textDocuments: [],
    findFiles: async () => [{ scheme: 'file' }], onDidOpenTextDocument: subscribe,
    onDidChangeWorkspaceFolders: subscribe, onDidGrantWorkspaceTrust: subscribe };
  const startup = registerJavaAutostart({ workspace }, () => {
    starts++;
    return new Promise(resolve => { resolveStart = resolve; });
  }, assert.fail, () => enabled);
  try {
    await tick();
    assert.equal(starts, 0);
    enabled = true;
    startup.check();
    await tick();
    assert.equal(starts, 1);
    enabled = false;
    resolveStart(false);
    await tick();
    assert.equal(startup.admitted, false);
    assert.equal(starts, 1);
    enabled = true;
    startup.check();
    await tick();
    assert.equal(startup.admitted, true);
    assert.equal(starts, 2);
    resolveStart();
  } finally {
    startup.dispose();
  }
});

test('failed automatic Java startup is eligible again after a later Java file event', async () => {
  let onOpen, starts = 0, errors = 0;
  const workspace = { isTrusted: true, workspaceFolders: [], textDocuments: [],
    onDidOpenTextDocument(fn) { onOpen = fn; return { dispose() {} }; },
    onDidChangeWorkspaceFolders: () => ({ dispose() {} }),
    onDidGrantWorkspaceTrust: () => ({ dispose() {} }) };
  const startup = registerJavaAutostart({ workspace }, async () => {
    starts++;
    if (starts === 1) throw Error('JDT terminated before initialization');
  }, () => { errors++; });
  const java = { languageId: 'java', uri: { scheme: 'file' } };
  try {
    await tick();
    onOpen(java);
    await tick();
    assert.equal(starts, 1);
    assert.equal(errors, 1);
    assert.equal(startup.admitted, false);
    onOpen(java);
    await tick();
    assert.equal(starts, 2);
    assert.equal(startup.admitted, true);
  } finally { startup.dispose(); }
});

test('incomplete engine states release automatic admission without retrying the same missing setting', async () => {
  const events = new Map();
  const subscribe = name => callback => { events.set(name, callback); return { dispose() { events.delete(name); } }; };
  const java = { languageId: 'java', uri: { scheme: 'file' }, isClosed: false };
  const workspace = { isTrusted: true, workspaceFolders: [{}], textDocuments: [java],
    onDidOpenTextDocument: subscribe('open'),
    onDidChangeWorkspaceFolders: subscribe('folders'),
    onDidGrantWorkspaceTrust: subscribe('trust') };
  let engineState = 'configuration-required', starts = 0;
  const startup = registerJavaAutostart({ workspace }, async () => {
    starts++;
    return { state: engineState };
  }, assert.fail);
  try {
    await tick();
    assert.equal(starts, 1);
    assert.equal(startup.admitted, false);
    await tick();
    assert.equal(starts, 1, 'a missing configuration must not trigger a retry loop');
    engineState = 'disabled';
    events.get('folders')();
    await tick();
    assert.equal(starts, 2);
    assert.equal(startup.admitted, false);
    engineState = 'running';
    events.get('folders')();
    await tick();
    assert.equal(starts, 3);
    assert.equal(startup.admitted, true);
    events.get('folders')();
    await tick();
    assert.equal(starts, 3, 'a running engine retains its admission');
  } finally { startup.dispose(); }
});

test('engine settings recover an incomplete desktop start only with Java context', () => {
  const base = { desktop: true, modeActive: true, admitted: false,
    hasClient: false, canStart: true };
  for (const state of ['configuration-required', 'disabled', 'error']) {
    assert.equal(shouldRestartJavaAfterSettings({ ...base, state }), true, state);
  }
  assert.equal(shouldRestartJavaAfterSettings({ ...base, state: 'stopped' }), false);
  assert.equal(shouldRestartJavaAfterSettings({ ...base, state: 'container' }), false);
  assert.equal(shouldRestartJavaAfterSettings({ ...base, modeActive: false,
    state: 'configuration-required' }), false);
  assert.equal(shouldRestartJavaAfterSettings({ ...base, canStart: false,
    state: 'configuration-required' }), false);
  assert.equal(shouldRestartJavaAfterSettings({ ...base, admitted: true,
    state: 'running' }), true);
  assert.equal(shouldRestartJavaAfterSettings({ ...base, desktop: false,
    modeActive: false, state: 'stopped' }), true);
});

test('native definition requested during startup delegates once to the real provider', async () => {
  const document = { version: 1 };
  const position = { line: 2, character: 10 };
  const token = { isCancellationRequested: false };
  const target = { uri: 'file:///Greeter.java' };
  let definition, real, complete;
  let ready = false, starts = 0;
  const starting = new Promise(resolve => { complete = resolve; });
  registerJavaDefinitionStartup({ languages: {
    registerDefinitionProvider(selector, provider) {
      assert.equal(selector,javaDocumentSelector);
      assert.deepEqual(selector, [
        { scheme: 'file', language: 'java' }, { scheme: 'jdt', language: 'java' }
      ]);
      definition = provider.provideDefinition;
    }
  } }, {
    start: async () => { starts++; await starting; ready = true; },
    provider: () => ready && real,
    isAvailable: () => true
  });
  const request = definition(document, position, token);
  assert.equal(starts, 1);
  real = { provideDefinition(...args) {
    assert.deepEqual(args, [document, position, token]);
    return target;
  } };
  complete();
  assert.equal(await request, target);
  assert.equal(await definition(document, position, token), undefined);
  assert.equal(starts, 1);
});

test('a separate Java engine returns its definition directly after start and on later clicks', async () => {
  let definition, ready = false, starts = 0, requests = 0;
  const target = [{ uri: 'file:///Original.java' }];
  const document = { version: 1, isClosed: false };
  const position = { line: 0, character: 4 };
  const token = { isCancellationRequested: false };
  registerJavaDefinitionStartup({ languages: {
    registerDefinitionProvider(_selector, provider) { definition = provider.provideDefinition; }
  } }, {
    async start() { starts++; ready = true; },
    provider: () => ready && { direct: true, provideDefinition(source, at, cancellation) {
      assert.equal(source, document);
      assert.equal(at, position);
      assert.equal(cancellation, token);
      requests++;
      return target;
    } },
    isAvailable: () => true
  });
  assert.equal(await definition(document, position, token), target);
  assert.equal(await definition(document, position, token), target);
  assert.equal(starts, 1);
  assert.equal(requests, 2);
});

test('native definition abandons requests when setup is missing or source changes during startup', async () => {
  const document = { version: 1 };
  const token = { isCancellationRequested: false };
  let definition, ready, allowed = false, starts = 0;
  registerJavaDefinitionStartup({ languages: {
    registerDefinitionProvider(_selector, provider) { definition = provider.provideDefinition; }
  } }, {
    start: async () => { starts++; document.version++; ready = true; },
    provider: () => ready && { provideDefinition: assert.fail },
    isAvailable: () => allowed
  });
  assert.equal(await definition(document, {}, token), undefined);
  assert.equal(starts, 0);
  allowed = true;
  assert.equal(await definition(document, {}, token), undefined);
  assert.equal(starts, 1);
});

test('unavailable definition diagnostics identify the blocked startup gate without source paths', async () => {
  const ready = { disposed: false, containerOwner: false, modeActive: true, trusted: true,
    enabled: true, hasClient: false, javaHome: 'configured', serverPath: 'configured' };
  assert.equal(definitionUnavailableReason(ready), undefined);
  for (const [change, expected] of [
    [{ modeActive: false }, 'java-mode-inactive'],
    [{ trusted: false }, 'workspace-untrusted'],
    [{ enabled: false }, 'java-disabled'],
    [{ javaHome: undefined }, 'engine-unconfigured'],
    [{ serverPath: undefined }, 'engine-unconfigured'],
    [{ disposed: true }, 'disposed'],
    [{ containerOwner: true }, 'container-owned'],
  ]) assert.equal(definitionUnavailableReason({ ...ready, ...change }), expected);
  assert.equal(definitionUnavailableReason({ ...ready, hasClient: true, javaHome: undefined, serverPath: undefined }), undefined);
  let definition;
  const phases = [];
  registerJavaDefinitionStartup({ languages: { registerDefinitionProvider(_selector, provider) {
    definition = provider.provideDefinition;
  } } }, { start: async () => assert.fail('unavailable request must not start JDT'), provider: () => undefined,
    isAvailable: () => false, unavailableReason: () => 'workspace-untrusted',
    onAttempt: (phase, reason) => phases.push([phase, reason]) });
  assert.equal(await definition({ version: 1 }, {}, { isCancellationRequested: false }), undefined);
  assert.deepEqual(phases, [['request', undefined], ['unavailable', 'workspace-untrusted']]);
});

test('a definition request can retry after a language server start error', async () => {
  let definition, starts = 0, available = true;
  const phases = [];
  const target = { uri: 'file:///Recovered.java' };
  const document = { version: 1, isClosed: false };
  const token = { isCancellationRequested: false };
  registerJavaDefinitionStartup({ languages: {
    registerDefinitionProvider(_selector, provider) { definition = provider.provideDefinition; }
  } }, {
    async start() {
      starts++;
      if (starts === 1) throw Error('JDT exited');
    },
    provider: () => starts > 1 && { provideDefinition: () => target },
    isAvailable: () => available,
    onAttempt: phase => phases.push(phase)
  });
  assert.equal(await definition(document, {}, token), undefined);
  assert.equal(starts, 1);
  assert.equal(await definition(document, {}, token), target);
  assert.equal(starts, 2);
  available = false;
  assert.equal(await definition(document, {}, token), undefined);
  assert.deepEqual(phases, ['request', 'startup-error', 'request', 'forwarded', 'request', 'unavailable']);
});

test('Java definitions wait for the project import signal and stop waiting on cancellation', async () => {
  const readiness = createDefinitionReadiness();
  let cancel, live = 0, settled = false;
  const token = {
    isCancellationRequested: false,
    onCancellationRequested(callback) {
      live++;
      cancel = callback;
      return { dispose() { live--; } };
    }
  };
  const request = readiness.wait(token).then(result => { settled = true; return result; });
  await tick();
  assert.equal(settled, false);
  cancel();
  assert.equal(await request, false);
  assert.equal(live, 0);

  settled = false;
  const next = readiness.wait(token).then(result => { settled = true; return result; });
  await tick();
  assert.equal(settled, false);
  readiness.complete();
  assert.equal(await next, true);
  assert.equal(await readiness.wait(token), true);
  assert.equal(live, 0);
});

test('Java definition readiness keeps slow imports pending and does not query after timeout or stop', async () => {
  const token = { isCancellationRequested: false,
    onCancellationRequested() { return { dispose() {} }; } };
  const slow = createDefinitionReadiness(80);
  const pending = slow.wait(token);
  await new Promise(resolve => setTimeout(resolve, 35));
  slow.complete();
  assert.equal(await pending, true);

  const expired = createDefinitionReadiness(2);
  assert.equal(await expired.wait(token), false);
  expired.complete();
  assert.equal(await expired.wait(token), true);

  const stopped = createDefinitionReadiness(80);
  const abandoned = stopped.wait(token);
  stopped.stop();
  stopped.complete();
  assert.equal(await abandoned, false);
  assert.equal(await stopped.wait(token), false);
});

test('default Java import wait still accepts a definition after thirty seconds', async () => {
  let time = 0;
  const token = { isCancellationRequested: false,
    onCancellationRequested() { return { dispose() {} }; } };
  const readiness = createDefinitionReadiness(undefined, () => time);
  time = 31000;
  let settled = false;
  const waiting = readiness.wait(token).then(value => { settled = true; return value; });
  await tick();
  assert.equal(settled, false);
  readiness.complete();
  assert.equal(await waiting, true);
});

test('a Java definition clicked after the server wait window gets a fresh import wait', async () => {
  let time = 0;
  const token = { isCancellationRequested: false,
    onCancellationRequested() { return { dispose() {} }; } };
  const readiness = createDefinitionReadiness(20, () => time);
  time = 21;
  let settled = false;
  const lateClick = readiness.wait(token).then(value => { settled = true; return value; });
  await tick();
  assert.equal(settled, false, 'a late click must wait instead of immediately returning no definition');
  readiness.complete();
  assert.equal(await lateClick, true);
});
