'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { registerJavaDefinitionStartup, readyJdtDefinitionProvider } = require('../src/java/startup');

// Load the pinned language client's actual definition feature against a small
// editor registry. This checks the provider registration contract that the
// startup provider relies on after JDT is ready.
function loadDefinitionFeature(vscode) {
  const main = require.resolve('vscode-languageclient/node');
  const common = path.resolve(path.dirname(main), '../common');
  const featuresPath = path.join(common, 'features.js');
  const definitionPath = path.join(common, 'definition.js');
  const evaluate = (filename, overrides = {}) => {
    const module = { exports: {} };
    const nativeRequire = createRequire(filename);
    const source = fs.readFileSync(filename, 'utf8');
    const localRequire = name => name === 'vscode' ? vscode :
      Object.hasOwn(overrides, name) ? overrides[name] : nativeRequire(name);
    vm.runInNewContext('(function(require,module,exports){' + source + '\n})', {})(
      localRequire, module, module.exports);
    return module.exports;
  };
  const features = evaluate(featuresPath);
  return evaluate(definitionPath, { './features': features }).DefinitionFeature;
}

function editorFixture() {
  const registered = [];
  const document = { version: 1, isClosed: false, languageId: 'java',
    uri: { scheme: 'file', toString: () => 'file:///fixture/App.java' } };
  const position = { line: 2, character: 5 };
  const token = { isCancellationRequested: false };
  const matches = selector => (Array.isArray(selector) ? selector : [selector])
    .some(item => item.scheme === document.uri.scheme && item.language === document.languageId);
  const vscode = {
    CancellationError: class CancellationError extends Error {},
    languages: {
      match: (selector, candidate) => candidate === document && matches(selector) ? 1 : 0,
      registerDefinitionProvider(selector, provider) {
        const entry = { selector, provider };
        registered.push(entry);
        return { dispose() { const index = registered.indexOf(entry);
          if (index >= 0) registered.splice(index, 1); } };
      },
    },
  };
  async function executeDefinitionRequest() {
    const results = [];
    // Editor request providers are captured when the request starts. A provider
    // registered during startup cannot retroactively receive that request.
    const providers = registered.filter(row => matches(row.selector)).map(row => row.provider);
    for (const provider of providers) {
      const result = await provider.provideDefinition(document, position, token);
      if (result) results.push(result);
    }
    return results;
  }
  return { vscode, document, position, token, registered, executeDefinitionRequest };
}

function languageClientFeature(fixture, target, requests) {
  const client = {
    middleware: {},
    protocol2CodeConverter: {
      asDocumentSelector: selector => selector,
      asDefinitionResult: result => result,
    },
    code2ProtocolConverter: {
      asTextDocumentPositionParams: (document, position) => ({ document, position }),
    },
    sendRequest: async (_type, params) => { requests.push(params); return target; },
    handleFailedRequest: (_type, _token, error) => { throw error; },
  };
  const Feature = loadDefinitionFeature(fixture.vscode);
  const feature = new Feature(client);
  feature.register({ id: 'jdt-definition', registerOptions: {
    documentSelector: [{ scheme: 'file', language: 'java' }],
  } });
  return feature;
}

test('ready JDT feature owns the editor definition result exactly once', async () => {
  const fixture = editorFixture();
  const target = { uri: 'file:///fixture/Greeter.java', range: { start: { line: 4, character: 2 } } };
  const requests = [], phases = [];
  let starts = 0, feature;
  registerJavaDefinitionStartup(fixture.vscode, {
    start: async () => { starts++; },
    provider: document => feature?.getProvider(document),
    isAvailable: () => true,
    onAttempt: phase => phases.push(phase),
  });
  feature = languageClientFeature(fixture, target, requests);
  assert.equal(fixture.registered.length, 2);
  assert.equal(feature.getProvider(fixture.document), fixture.registered[1].provider);
  assert.deepEqual(await fixture.executeDefinitionRequest(), [target]);
  assert.equal(starts, 0);
  assert.equal(requests.length, 1);
  assert.deepEqual(phases, ['request', 'provider-ready']);
});

test('cold click forwards once, then a ready click uses the registered JDT feature', async () => {
  const fixture = editorFixture();
  const target = { uri: 'file:///fixture/Greeter.java', range: { start: { line: 4, character: 2 } } };
  const requests = [], phases = [];
  let starts = 0, feature;
  registerJavaDefinitionStartup(fixture.vscode, {
    start: async () => { starts++; feature = languageClientFeature(fixture, target, requests); },
    provider: document => feature?.getProvider(document),
    isAvailable: () => true,
    onAttempt: phase => phases.push(phase),
  });
  assert.equal(fixture.registered.length, 1);
  assert.deepEqual(await fixture.executeDefinitionRequest(), [target]);
  assert.equal(starts, 1);
  assert.equal(requests.length, 1);
  assert.deepEqual(await fixture.executeDefinitionRequest(), [target]);
  assert.equal(starts, 1);
  assert.equal(requests.length, 2);
  assert.deepEqual(phases, ['request', 'forwarded', 'request', 'provider-ready']);
});

test('a stale registered JDT provider is hidden until the engine and index are ready', () => {
  const expected = { provideDefinition() {} };
  let featureReads = 0;
  const client = { getFeature() { featureReads++; return { getProvider: () => expected }; } };
  const document = { languageId: 'java' };
  const indexed = { isReady: true }, pending = { isReady: false };
  assert.equal(readyJdtDefinitionProvider(client, { state: 'error' }, indexed, document), undefined);
  assert.equal(readyJdtDefinitionProvider(client, { state: 'starting' }, indexed, document), undefined);
  assert.equal(readyJdtDefinitionProvider(client, { state: 'running' }, pending, document), undefined);
  assert.equal(featureReads, 0, 'a stale feature is not queried');
  assert.equal(readyJdtDefinitionProvider(client, { state: 'running' }, indexed, document), expected);
  assert.equal(readyJdtDefinitionProvider(client,
    { state: 'running', gradleImportIssue: 'broken import' }, indexed, document), expected,
  'a ready source-index provider may still navigate when Gradle import needs review');
  assert.equal(featureReads, 2);
});

test('a pending JDT feature lets failed startup use the safe local fallback', async () => {
  const fixture = editorFixture();
  let feature, starts = 0, fallbackCalls = 0;
  const local = { uri: 'file:///fixture/Greeter.java' };
  registerJavaDefinitionStartup(fixture.vscode, {
    start: async () => { starts++; return false; },
    providerRegistered: document => feature?.getProvider(document),
    provider: () => undefined,
    isAvailable: () => true,
    fallback: async () => { fallbackCalls++; return local; }
  });
  feature = languageClientFeature(fixture, undefined, []);
  assert.equal(await fixture.registered[0].provider.provideDefinition(fixture.document,
    fixture.position, fixture.token), local);
  assert.equal(starts, 1);
  assert.equal(fallbackCalls, 1);
});

test('a new non-direct JDT provider registered during recovery is forwarded once', async () => {
  const fixture = editorFixture();
  const target = { uri: 'file:///fixture/Greeter.java' };
  const requests = [];
  let feature, ready = false;
  registerJavaDefinitionStartup(fixture.vscode, {
    start: async () => false,
    providerRegistered: document => feature?.getProvider(document),
    provider: document => ready ? feature?.getProvider(document) : undefined,
    isAvailable: () => true,
    fallback: async () => {
      feature = languageClientFeature(fixture, target, requests);
      ready = true;
    }
  });
  assert.equal(await fixture.registered[0].provider.provideDefinition(fixture.document,
    fixture.position, fixture.token), target);
  assert.equal(requests.length, 1);
  assert.equal(fixture.registered.length, 2);
});

test('an indexing click returns one result when the registered JDT provider becomes ready', async () => {
  const fixture = editorFixture();
  const target = { uri: 'file:///fixture/Greeter.java' };
  const requests = [];
  let feature, ready = false, starts = 0;
  registerJavaDefinitionStartup(fixture.vscode, {
    start: async () => { starts++; ready = true; },
    providerRegistered: document => feature?.getProvider(document),
    provider: document => ready ? feature?.getProvider(document) : undefined,
    isAvailable: () => true,
    fallback: async () => { throw Error('JDT should win'); }
  });
  feature = languageClientFeature(fixture, target, requests);
  assert.deepEqual(await fixture.executeDefinitionRequest(), [target]);
  assert.equal(starts, 1);
  assert.equal(requests.length, 1);
});
