'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { analyzeJavaSources } = require('../src/java/signature-compiler');
const { buildIntroduceParameter, verifyIntroducedParameter } = require('../src/java/introduce-parameter');

const config = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const runProcess = promisify(execFile);
const source = [
  'public final class ParameterWitness {',
  '    private static int score(int seed) {',
  '        System.out.print(seed + ":");',
  '        return 7;',
  '    }',
  '    public static void main(String[] args) {',
  '        java.util.function.IntUnaryOperator callback = ParameterWitness::score;',
  '        System.out.println(score(2) + callback.applyAsInt(3));',
  '    }',
  '}',
  ''
].join('\r\n');
const location = text => { const start = text.indexOf('return 7') + 'return '.length; return {start,end:start+1}; };

test('Introduce Parameter keeps the old private signature and replaces just the selected return literal', () => {
  const input = 'file:///ParameterWitness.java';
  const draft = buildIntroduceParameter(source,input,location(source),'answer','    ');
  assert.match(draft.source,/int score\(int seed\) \{\r\n {8}return score\(seed, 7\);\r\n {4}\}/u);
  assert.match(draft.source,/int score\(int seed, int answer\) \{\r\n {8}System.out.print\(seed \+ ":"\);\r\n {8}return answer;/u);
  assert.match(draft.source,/ParameterWitness::score;\r\n {8}System.out.println\(score\(2\) \+ callback.applyAsInt\(3\)\);/u);
  assert.equal(draft.target.type,'int');
  assert.equal(draft.source.replaceAll('\r\n','').includes('\n'),false);
});

test('Introduce Parameter declines conflicting, computed, nested and recursive values before making a draft', () => {
  const uri = 'file:///ParameterWitness.java';
  assert.throws(() => buildIntroduceParameter(source,uri,location(source),'seed','    '), /conflicts/);
  const nested = source.replace('return 7;','if (seed > 0) { return 7; } return 0;');
  assert.throws(() => buildIntroduceParameter(nested,uri,location(nested),'answer','    '), /Nested returns/);
  const computed = source.replace('return 7;','return 7 + seed;');
  assert.throws(() => buildIntroduceParameter(computed,uri,location(computed),'answer','    '), /scalar literal/);
  const recursive = source.replace('return 7;','if (seed > 0) return score(seed - 1); return 7;');
  assert.throws(() => buildIntroduceParameter(recursive,uri,location(recursive),'answer','    '), /recursive/);
});

test('real Javac verifies the introduced parameter and retains direct and method-reference callers', {
  skip:!config,timeout:85000
},async t => {
  const settings = JSON.parse(await fs.readFile(config,'utf8'));
  const { javaHome } = settings.settings || settings;
  const parent = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(parent,'rb-introduce-parameter-'));
  t.after(async () => {
    const owned = await fs.realpath(root);
    assert.equal(path.dirname(owned),parent);
    assert.match(path.basename(owned),/^rb-introduce-parameter-/);
    await fs.rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:150});
  });
  const file = path.join(root,'ParameterWitness.java');
  const uri = pathToFileURL(file).href;
  const draft = buildIntroduceParameter(source,uri,location(source),'answer','    ');
  const inspect = text => analyzeJavaSources({ javaHome,storagePath:root,sources:[{ uri,text }] });
  const [before,after] = await Promise.all([inspect(source),inspect(draft.source)]);
  assert.deepEqual(before.errors,[]);
  assert.deepEqual(after.errors,[]);
  const verified = verifyIntroducedParameter(before,draft,after);
  assert.match(verified.original,/#score\(int\)$/u);
  assert.match(verified.expanded,/#score\(int,int\)$/u);
  assert.equal(verified.parameter,'answer');
  const altered = { ...after, calls:after.calls.map(item => item.enclosingKey === verified.original
    ? {...item,methodKey:verified.original} : item) };
  assert.throws(() => verifyIntroducedParameter(before,draft,altered),/forwarding call/);
  for (const java of [source,draft.source]) {
    await fs.writeFile(file,java);
    const jdk = name => path.join(javaHome,'bin',process.platform === 'win32' ? name+'.exe' : name);
    await runProcess(jdk('javac'),['-proc:none','-d',root,file],{windowsHide:true,timeout:18000});
    const result = await runProcess(jdk('java'),['-cp',root,'ParameterWitness'],{windowsHide:true,timeout:15000});
    assert.equal(result.stdout.trim(),'2:3:14');
  }
});
