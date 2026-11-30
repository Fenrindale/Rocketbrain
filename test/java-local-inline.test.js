'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { analyzeJavaSources } = require('../src/java/signature-compiler');
const { buildLocalInline, verifyLocalInline } = require('../src/java/inline-local');
const { editedText } = require('../src/java/refactoring');
const { execute } = require('../src/java/testing/provision');

test('inline drafts remove one local and preserve comments, line endings and surrounding source', () => {
  const before = 'class Test {\r\n  int run(int input) {\r\n    int count = input * 2;\r\n    return count + count; // note\r\n  }\r\n}';
  const span = (text, from = 0) => {
    const start = before.indexOf(text, from);
    return { start, end: start + text.length };
  };
  const returned = before.indexOf('return');
  const use = span('count', returned);
  const proof = { name: 'count', type: 'int', declaration: span('int count = input * 2;'), initializer: span('input * 2'),
    uses: [{ range: use }, { range: span('count', use.end) }] };
  const draft = buildLocalInline(before, proof);
  assert.equal(draft.after, before.replace('    int count = input * 2;\r\n', '')
    .replace('count + count', '((int)(input * 2)) + ((int)(input * 2))'));
  assert.equal(editedText(before, [draft.edit]), draft.after);
  assert.ok(draft.ranges.every(({start,end}) => draft.after.slice(start,end) === '((int)(input * 2))'));
  assert.throws(() => buildLocalInline(before, { ...proof, uses: [{ range: span('input') }] }), /unexpected Java local usage/);
});

const runtime = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
test('Javac proves local inline bindings, evaluations, overloads and refusal paths', { skip: !runtime, timeout: 200000 }, async t => {
  const config = JSON.parse(await fs.readFile(runtime, 'utf8'));
  const javaHome = config.javaHome || config.settings?.['rocketbrain.java.javaHome'];
  const parent = await fs.realpath(os.tmpdir());
  const owned = await fs.mkdtemp(path.join(parent, 'rb-localinline-'));
  t.after(async () => {
    const real = await fs.realpath(owned);
    assert.equal(real, owned);
    assert.equal(path.dirname(real), parent);
    assert.match(path.basename(real), /^rb-localinline-/);
    await fs.rm(real, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  });

  const source = `class InlineLocal {
    static int side;
    static int observe() { return ++side; }
    static int repeated(int input) { int delta = input * 2; return delta + delta; }
    static int effect(int prefix) { int value = observe(); int next = prefix + value; return next; }
    static String alias(String input) { var copy = input; return copy; }
    static String choose(byte n) { return "byte"; }
    static String choose(int n) { return "int"; }
    static String overload() { byte narrow = 3; return choose(narrow); }
    static int writes(int input) { int changed = input; changed++; return changed; }
    static int changedInput(int input) { int initial = input; input++; return initial; }
    static int unsafeEffects(boolean flag) { int early = observe(); return flag ? early : 0; }
    static int differentOrder() { int early = observe(); return observe() + early; }
    static boolean stringFold() { String prefix = "a"; return (prefix + "b") == "ab"; }
    static int division() { int quotient = 1 / 0; return quotient + quotient; }
    static int shadow(int bias) { int local = bias * 2; class Shadow { int bias = 99; int get() { return local; } } return new Shadow().get(); }
    public static void main(String[] args) { System.out.print(repeated(7) + ":" + effect(30) + ":" + side + ":" + alias("ok") + ":" + overload()); }
  }`;
  const file = path.join(owned, 'InlineLocal.java');
  const uri = pathToFileURL(file).href;
  const inspect = async (text, data) => {
    const report = await analyzeJavaSources({ javaHome, sources: [{uri,text}], storagePath: owned,
      inspection: {kind:'localInline',uri,...data} });
    assert.deepEqual(report.errors, []);
    return report.localInline;
  };
  const plan = async (name, method, fromUsage = false) => {
    const start = source.indexOf(name, source.indexOf(method) + method.length + 1);
    assert.ok(start >= 0);
    const selected = fromUsage ? source.indexOf(name, start + name.length) : start;
    return inspect(source, { mode: 'plan', start: selected + 1, end: selected + 1 });
  };

  const outputs = [source];
  for (const [name, method, count, fromUsage] of [
    ['delta','static int repeated(',2,false], ['value','static int effect(',1,true],
    ['copy','static String alias(',1,false], ['narrow','static String overload(',1,true]
  ]) {
    const original = await plan(name, method, fromUsage);
    assert.equal(original.uses?.length, count, original.error);
    const draft = buildLocalInline(source, original);
    const checked = await inspect(draft.after, { mode:'verify', ranges: draft.ranges });
    verifyLocalInline(original, draft, checked);
    assert.equal(editedText(source, [draft.edit]), draft.after);
    outputs.push(draft.after);
  }
  for (const [name, method, error] of [
    ['changed','static int writes(',/no later writes/], ['initial','static int changedInput(',/one unconditional read/],
    ['early','static int unsafeEffects(',/one unconditional read/], ['early','static int differentOrder(',/one unconditional read/],
    ['prefix','static boolean stringFold(',/compile-time constant/], ['quotient','static int division(',/one unconditional read/]
  ]) assert.match((await plan(name, method)).error, error);

  const shadow = await plan('local','static int shadow(');
  const shadowDraft = buildLocalInline(source, shadow);
  const crossed = await inspect(shadowDraft.after, { mode:'verify', ranges:shadowDraft.ranges });
  assert.throws(() => verifyLocalInline(shadow, shadowDraft, crossed), /changed a Java binding/);

  const binary = name => path.join(javaHome, 'bin', name + (process.platform === 'win32' ? '.exe' : ''));
  for (const [index, text] of outputs.entries()) {
    const directory = path.join(owned, 'run-' + index);
    const input = path.join(directory, 'InlineLocal.java');
    await fs.mkdir(directory);
    await fs.writeFile(input, text, { flag:'wx' });
    const compiled = await execute(binary('javac'), ['-encoding','UTF-8','-d',directory,input]);
    assert.equal(compiled.code, 0, compiled.output);
    const result = await execute(binary('java'), ['-cp',directory,'InlineLocal']);
    assert.equal(result.code, 0, result.output);
    assert.equal(result.output, '28:31:1:ok:byte');
  }
});
