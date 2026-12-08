'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { inspectLocalDefinition, registerLocalDefinitionHover } = require('../src/java/local-definition');
const { registerJavaDefinitionStartup } = require('../src/java/startup');

const app = `package dev.rocketbrain;

public class App {
    public static void main(String[] args) {
        Greeter greeter = new Greeter();
        System.out.println(greeter.greet("Rocketbrain"));
    }
}
`;
const greeter = `package dev.rocketbrain;

public class Greeter {
    public String greet(String name) {
        return "Hello " + name;
    }
}
`;

function fixture(t, source = app, target = greeter) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-local-definition-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const folder = path.join(root, 'src', 'main', 'java', 'dev', 'rocketbrain');
  fs.mkdirSync(folder, { recursive: true });
  const appFile = path.join(folder, 'App.java'), targetFile = path.join(folder, 'Greeter.java');
  fs.writeFileSync(appFile, source);
  fs.writeFileSync(targetFile, target);
  return { root, appFile, targetFile, document: documentFor(appFile, source) };
}

function documentFor(file, text) {
  const lines = text.split('\n');
  return {
    uri: { scheme: 'file', fsPath: file, toString: () => pathToFileURL(file).href },
    languageId: 'java', version: 1, isClosed: false,
    getText: () => text,
    lineAt: line => ({ text: lines[line] }),
    offsetAt(position) { return lines.slice(0, position.line)
      .reduce((sum, line) => sum + line.length + 1, 0) + position.character; },
    positionOf(needle, shift = 0) {
      const offset = text.indexOf(needle) + shift;
      assert.ok(offset >= shift, needle);
      const prefix = text.slice(0, offset);
      return { line: prefix.split('\n').length - 1,
        character: prefix.length - prefix.lastIndexOf('\n') - 1 };
    }
  };
}

const position = document => document.positionOf('greeter.greet(', 'greeter.'.length + 2);
const token = { isCancellationRequested: false };

test('an unconfigured Java engine can locate one physical local method declaration', t => {
  const { root, document, targetFile } = fixture(t);
  const target = inspectLocalDefinition(document, position(document), root, token);
  assert.equal(target.file, targetFile);
  assert.deepEqual(target.range.start, { line: 3, character: 18 });
  assert.equal(target.signature, 'public String greet(String name)');
  assert.equal(target.owner, 'Greeter');
});

test('a canonical path spelling may expand a Windows short-path alias without escaping the workspace', t => {
  const { root, document, targetFile } = fixture(t);
  const native = fs.realpathSync.native;
  const expandedRoot = path.join(path.dirname(root), 'expanded-profile-name');
  fs.realpathSync.native = file => {
    const real = native(file);
    const relative = path.relative(root, file);
    const withinFixture = relative === '' ||
      relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
    return withinFixture ? path.join(expandedRoot, relative) : real;
  };
  try {
    assert.equal(inspectLocalDefinition(document, position(document), root, token)?.file, targetFile);
  } finally {
    fs.realpathSync.native = native;
  }
});

test('a canonical source escaping the workspace is never accepted', t => {
  const { root, document, targetFile } = fixture(t);
  const native = fs.realpathSync.native;
  fs.realpathSync.native = file => file === targetFile
    ? path.join(path.dirname(root), 'outside', 'Greeter.java') : native(file);
  try {
    assert.equal(inspectLocalDefinition(document, position(document), root, token), undefined);
  } finally {
    fs.realpathSync.native = native;
  }
});

test('a directory junction inside the workspace cannot disguise a Java source path', t => {
  const { root, appFile } = fixture(t);
  const linked = path.join(root, 'linked-source');
  try {
    fs.symlinkSync(path.dirname(appFile), linked, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) return t.skip('Directory links unavailable');
    throw error;
  }
  try {
    const document = documentFor(path.join(linked, 'App.java'), app);
    assert.equal(inspectLocalDefinition(document, position(document), root, token), undefined);
  } finally {
    fs.unlinkSync(linked);
  }
});

test('a source changed while its physical path is checked is not used for navigation', t => {
  const { root, document, targetFile } = fixture(t);
  const native = fs.realpathSync.native;
  let replaced = false;
  fs.realpathSync.native = file => {
    if (file === targetFile && !replaced) {
      replaced = true;
      fs.writeFileSync(targetFile, 'package dev.rocketbrain; class Greeter {}\n');
    }
    return native(file);
  };
  try {
    assert.equal(inspectLocalDefinition(document, position(document), root, token), undefined);
    assert.equal(replaced, true);
  } finally {
    fs.realpathSync.native = native;
  }
});

test('unrelated Spring and library imports preserve a proven same-package binding', t => {
  const springSource = app.replace('public class App',
    'import org.springframework.stereotype.Service;\nimport java.util.List;\n@Service\npublic class App');
  const importedTarget = greeter.replace('public class Greeter',
    'import java.util.Objects;\npublic class Greeter');
  const { root, document, targetFile } = fixture(t, springSource, importedTarget);
  assert.equal(inspectLocalDefinition(document, position(document), root, token)?.file, targetFile);
  assert.equal(inspectLocalDefinition(document, document.positionOf('new Greeter()', 5),
    root, token)?.file, targetFile);
});

test('a proven local constructor type opens its class declaration', t => {
  const { root, document, targetFile } = fixture(t);
  const target = inspectLocalDefinition(document, document.positionOf('new Greeter()', 5), root, token);
  assert.equal(target.file, targetFile);
  assert.deepEqual(target.range.start, { line: 2, character: 13 });
  assert.equal(target.signature, 'class Greeter');
  const inaccessible = greeter.replace('public class Greeter {',
    'public class Greeter {\n    private Greeter() {}');
  fs.writeFileSync(targetFile, inaccessible);
  assert.equal(inspectLocalDefinition(document, document.positionOf('new Greeter()', 5),
    root, token), undefined);
});

test('local navigation abstains when binding, scope or source integrity is uncertain', t => {
  const { root, appFile, targetFile } = fixture(t);
  const inspect = (source = app, target = greeter) => {
    fs.writeFileSync(appFile, source);
    fs.writeFileSync(targetFile, target);
    const document = documentFor(appFile, source);
    return inspectLocalDefinition(document, position(document), root, token);
  };
  assert.equal(inspect(app, greeter.replace('    public String greet(String name) {',
    '    public String greet(String name) {\n        return name;\n    }\n    public String greet(Object name) {')), undefined);
  assert.equal(inspect(app.replace('public class App', 'import dev.other.Greeter;\npublic class App')), undefined);
  assert.equal(inspect(app.replace('public class App', 'import dev.other.*;\npublic class App')), undefined);
  assert.equal(inspect(app, greeter.replace('public class Greeter',
    'import dev.other.String;\npublic class Greeter')), undefined);
  assert.equal(inspect(app.replace('public class App', 'import static dev.other.Types.Greeter;\npublic class App')),
    undefined, 'a static-imported nested type is not locally proven');
  assert.equal(inspect(app.replace('System.out.println', 'greeter = new Greeter();\n        System.out.println')), undefined);
  assert.equal(inspect(app.replace('Greeter greeter = new Greeter();',
    'class Greeter { String greet(String name) { return name; } }\n        Greeter greeter = new Greeter();')),
  undefined, 'a local class with the same name takes precedence over the sibling file');
  assert.equal(inspect(app, greeter.replace('class Greeter {', 'class Greeter extends Base {')), undefined);
  fs.writeFileSync(path.join(path.dirname(targetFile), 'String.java'),
    'package dev.rocketbrain; class String {}\n');
  assert.equal(inspect(), undefined, 'a same-package String shadows java.lang.String');
  fs.rmSync(path.join(path.dirname(targetFile), 'String.java'));
  assert.equal(inspect(app.replace('greeter.greet("Rocketbrain")',
    'greeter.greet("Rocketbrain") + "greeter.greet()"'))?.file,
  targetFile, 'a string mentioning the method does not change the real call');
  assert.equal(inspect(app.replace('greeter.greet("Rocketbrain")', 'greeter.greet(42)')),
    undefined, 'same arity with an incompatible argument is not a proven binding');
  const comment = app.replace('System.out.println(greeter.greet("Rocketbrain"));',
    '// System.out.println(greeter.greet("Rocketbrain"));');
  assert.equal(inspectLocalDefinition(documentFor(appFile, comment),
    position(documentFor(appFile, comment)), root, token), undefined);
  assert.equal(inspectLocalDefinition(documentFor(appFile, app), position(documentFor(appFile, app)),
    root, { isCancellationRequested: true }), undefined);
  const otherRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-other-root-'));
  t.after(() => fs.rmSync(otherRoot, { recursive: true, force: true }));
  assert.equal(inspectLocalDefinition(documentFor(appFile, app), position(documentFor(appFile, app)),
    otherRoot, token), undefined, 'an unrelated workspace does not authorize a source');
});

test('the local hover uses the same proof and is disabled when the Java engine is configured', t => {
  const { root, document } = fixture(t);
  let provider, eligible = true;
  class MarkdownString {
    value = '';
    appendText(value) { this.value += value; return this; }
    appendMarkdown(value) { this.value += value; return this; }
    appendCodeblock(value) { this.value += value; return this; }
  }
  class Range { constructor(sl, sc, el, ec) { this.start = { line: sl, character: sc };
    this.end = { line: el, character: ec }; } }
  class Hover { constructor(contents, range) { Object.assign(this, { contents, range }); } }
  registerLocalDefinitionHover({
    MarkdownString, Range, Hover,
    languages: { registerHoverProvider(_selector, value) { provider = value; return { dispose() {} }; } },
    workspace: { isTrusted: true, textDocuments: [], getWorkspaceFolder: () => ({ uri: { fsPath: root } }) }
  }, () => eligible);
  const hover = provider.provideHover(document, position(document), token);
  assert.match(hover.contents[0].value, /^Greeter\npublic String greet\(String name\)/);
  eligible = false;
  assert.equal(provider.provideHover(document, position(document), token), undefined);
});

test('native definition fallback runs only for an unconfigured engine and never starts JDT', async () => {
  let provider, starts = 0, fallbackCalls = 0, reason = 'engine-unconfigured', ready = false;
  const phases = [];
  const document = { version: 1, isClosed: false };
  registerJavaDefinitionStartup({ languages: { registerDefinitionProvider(_selector, value) {
    provider = value; return { dispose() {} };
  } } }, {
    start: async () => { starts++; }, provider: () => ready ? {
      direct: true, provideDefinition: async () => ({ uri: 'jdt:///Greeter.java' })
    } : undefined,
    isAvailable: () => ready, unavailableReason: () => reason,
    fallback: async () => { fallbackCalls++; return { uri: 'file:///Greeter.java' }; },
    onAttempt: phase => phases.push(phase)
  });
  assert.deepEqual(await provider.provideDefinition(document, {}, token), { uri: 'file:///Greeter.java' });
  assert.equal(starts, 0);
  assert.equal(fallbackCalls, 1);
  assert.deepEqual(phases, ['request', 'local-source-result']);
  reason = 'workspace-untrusted';
  assert.equal(await provider.provideDefinition(document, {}, token), undefined);
  assert.equal(fallbackCalls, 1);
  assert.equal(starts, 0);
  ready = true;
  reason = undefined;
  assert.deepEqual(await provider.provideDefinition(document, {}, token),
    { uri: 'jdt:///Greeter.java' });
  assert.equal(fallbackCalls, 1);
  assert.equal(starts, 0);
});

test('a configured but failed Java startup uses a proven local declaration', async () => {
  for (const failure of ['startup-error', 'startup-incomplete', 'provider-missing']) {
    let definition, fallbackCalls = 0;
    const phases = [];
    registerJavaDefinitionStartup({ languages: { registerDefinitionProvider(_selector, provider) {
      definition = provider.provideDefinition; return { dispose() {} };
    } } }, {
      start: async () => {
        if (failure === 'startup-error') throw Error('JDT did not launch');
        return failure !== 'startup-incomplete';
      },
      provider: () => undefined,
      isAvailable: () => true,
      fallback: async () => { fallbackCalls++; return { uri: 'file:///Greeter.java' }; },
      onAttempt: phase => phases.push(phase)
    });
    assert.deepEqual(await definition({ version: 1, isClosed: false }, {}, token),
      { uri: 'file:///Greeter.java' }, failure);
    assert.equal(fallbackCalls, 1, failure);
    assert.deepEqual(phases, ['request', 'local-source-result'], failure);
  }
});

test('failed-engine fallback abstains when the declaration or eligibility changes', async () => {
  let definition, available = true, providerReady = false, fallbackCalls = 0;
  const phases = [];
  registerJavaDefinitionStartup({ languages: { registerDefinitionProvider(_selector, provider) {
    definition = provider.provideDefinition; return { dispose() {} };
  } } }, {
    start: async () => { throw Error('JDT did not launch'); },
    provider: () => providerReady ? { direct: true, provideDefinition: async () => 'JDT' } : undefined,
    isAvailable: () => available,
    fallback: async () => { fallbackCalls++; available = false; return { uri: 'file:///Greeter.java' }; },
    onAttempt: phase => phases.push(phase)
  });
  assert.equal(await definition({ version: 1, isClosed: false }, {}, token), undefined);
  assert.equal(fallbackCalls, 1);
  assert.deepEqual(phases, ['request', 'startup-error']);
  available = true;
  providerReady = true;
  assert.equal(await definition({ version: 1, isClosed: false }, {}, token), 'JDT');
  assert.equal(fallbackCalls, 1, 'a ready JDT provider stays ahead of local fallback');
});

test('a JDT provider that appears during local inspection wins the race', async () => {
  let definition, providerReady = false;
  const phases = [];
  registerJavaDefinitionStartup({ languages: { registerDefinitionProvider(_selector, provider) {
    definition = provider.provideDefinition; return { dispose() {} };
  } } }, {
    start: async () => { throw Error('transient startup failure'); },
    provider: () => providerReady ? {
      direct: true, provideDefinition: async () => ({ uri: 'jdt:///Greeter.java' })
    } : undefined,
    isAvailable: () => true,
    fallback: async () => { providerReady = true; return { uri: 'file:///Greeter.java' }; },
    onAttempt: phase => phases.push(phase)
  });
  assert.deepEqual(await definition({ version: 1, isClosed: false }, {}, token),
    { uri: 'jdt:///Greeter.java' });
  assert.deepEqual(phases, ['request', 'provider-ready']);
});

test('a source edit during failed startup cannot redirect the original click', async () => {
  let definition, fallbackCalls = 0;
  const document = { version: 1, isClosed: false };
  registerJavaDefinitionStartup({ languages: { registerDefinitionProvider(_selector, provider) {
    definition = provider.provideDefinition; return { dispose() {} };
  } } }, {
    start: async () => { document.version++; throw Error('JDT did not launch'); },
    provider: () => undefined,
    isAvailable: () => true,
    fallback: async () => { fallbackCalls++; return { uri: 'file:///Greeter.java' }; }
  });
  assert.equal(await definition(document, {}, token), undefined);
  assert.equal(fallbackCalls, 0);
});
