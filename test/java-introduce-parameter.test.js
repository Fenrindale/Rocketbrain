'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { fileURLToPath,pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { analyzeJavaSources } = require('../src/java/signature-compiler');
const { buildIntroduceParameter, introduceParameterEdits, selectedCallers, verifyIntroducedParameter } = require('../src/java/introduce-parameter');
const { resolveLaunch,serverSettings } = require('../src/java/runtime');
const { StdioLsp,until } = require('./helpers/stdio-lsp');
const { runJavaFixture } = require('./helpers/instance-inline-fixture');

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

test('moving a complete String constant expression retains its interned identity', {skip:!config,timeout:65000},async t=>{
  const options=JSON.parse(await fs.readFile(config,'utf8'));
  const {javaHome}=options.settings||options;
  const temporary=await fs.realpath(os.tmpdir());
  const root=await fs.mkdtemp(path.join(temporary,'rb-parameter-string-'));
  t.after(async()=>{
    const owned=await fs.realpath(root);
    assert.equal(path.dirname(owned),temporary);
    assert.match(path.basename(owned),/^rb-parameter-string-/);
    await fs.rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:180});
  });
  const file=path.join(root,'StringParameterWitness.java');
  const uri=pathToFileURL(file).href;
  const expression='TAG + "\\042"';
  const original=[
    'public final class StringParameterWitness {',
    '    private static final String TAG = "A\\t";',
    '    private static String label() {',
    '        return '+expression+';',
    '    }',
    '    public static void main(String[] args) {',
    '        java.util.function.Supplier<String> old = StringParameterWitness::label;',
    '        System.out.print((label() == "A\\t\\042") + ":" + (old.get() == "A\\t\\042"));',
    '    }',
    '}', ''
  ].join('\n');
  const start=original.indexOf(expression), span={start,end:start+expression.length};
  const inspect=(text,inspection)=>analyzeJavaSources({javaHome,storagePath:root,sources:[{uri,text}],inspection});
  const before=await inspect(original,{kind:'introduceParameter',uri,...span});
  assert.deepEqual(before.errors,[]);
  assert.equal(before.introduceParameter.argument,'("A\\011") + "\\042"');
  const unsafe=await inspect(original,{kind:'introduceParameter',uri,start,end:start+3});
  assert.match(unsafe.introduceParameter.error,/complete scalar expression/u);
  const draft=buildIntroduceParameter(original,uri,span,'value','    ',before.introduceParameter);
  const {documents,updated}=introduceParameterEdits([{uri,text:original}],draft,selectedCallers(before,draft));
  const transformed=documents.get(uri).source;
  const after=await inspect(transformed);
  assert.deepEqual(after.errors,[]);
  assert.equal(verifyIntroducedParameter(before,draft,after,updated).updatedCalls,1);
  for (const [binary,text] of [['before',original],['after',transformed]]) {
    await fs.writeFile(file,text);
    assert.deepEqual(await runJavaFixture({javaHome,file,binaryDirectory:path.join(root,binary),
      className:'StringParameterWitness'}),{output:'true:true'});
  }
});

test('Spring Maven calls preserve order and overloads when introducing constant and argument-dependent parameters', {
  skip:!config,timeout:210000
},async t=>{
  const options=JSON.parse(await fs.readFile(config,'utf8'));
  const {javaHome,serverPath}=options.settings||options;
  const temporary=await fs.realpath(os.tmpdir());
  const root=await fs.mkdtemp(path.join(temporary,'rb-parameter-spring-'));
  const project=path.join(root,'project');
  const ruleFile=path.join(project,'src','main','java','fixture','rules','PriceRules.java');
  const appFile=path.join(project,'src','main','java','fixture','app','PriceApplication.java');
  const ruleUri=pathToFileURL(ruleFile).href, appUri=pathToFileURL(appFile).href;
  const expression='(localRate * 2) + PriceRules.FEE / 1';
  const rules=[
    'package fixture.rules;',
    'public final class PriceRules {',
    '    private static final int BASE = 6;',
    '    private static final int FEE = 5;',
    '    public static int score(int rate) {',
    '        System.out.print("S" + rate);',
    '        final int localRate = BASE;',
    '        return '+expression+';',
    '    }',
    '    public static int fromOwner() { return score(8); }',
    '}', ''
  ].join('\n');
  const application=[
    'package fixture.app;',
    'import java.util.function.IntUnaryOperator;',
    'import fixture.rules.PriceRules;',
    'import org.springframework.context.annotation.*;',
    '@Configuration(proxyBeanMethods = false)',
    'public class PriceApplication {',
    '    private static int sequence;',
    '    private static int next() { System.out.print("N" + ++sequence); return sequence; }',
    '    @Bean String receipt() {',
    '        IntUnaryOperator methodReference = PriceRules::score;',
    '        int direct = PriceRules.score(next());',
    '        int callback = methodReference.applyAsInt(next());',
    '        return direct + ":" + callback + ":" + PriceRules.fromOwner();',
    '    }',
    '    public static void main(String[] args) {',
    '        try (var context = new AnnotationConfigApplicationContext(PriceApplication.class)) {',
    '            System.out.print("|" + context.getBean("receipt", String.class));',
    '        }',
    '    }',
    '}', ''
  ].join('\n');
  let lsp;
  t.after(async()=>{
    await lsp?.close();
    const owned=await fs.realpath(root);
    assert.equal(path.dirname(owned),temporary);
    assert.match(path.basename(owned),/^rb-parameter-spring-/);
    await fs.rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:180});
  });
  for (const [file,text] of [[ruleFile,rules],[appFile,application]]) {
    await fs.mkdir(path.dirname(file),{recursive:true});
    await fs.writeFile(file,text,{flag:'wx'});
  }
  await fs.writeFile(path.join(project,'pom.xml'),`<project xmlns="http://maven.apache.org/POM/4.0.0">
    <modelVersion>4.0.0</modelVersion><groupId>fixture</groupId><artifactId>spring-introduce-parameter</artifactId><version>1.0</version>
    <properties><maven.compiler.release>25</maven.compiler.release></properties>
    <dependencies><dependency><groupId>org.springframework</groupId><artifactId>spring-context</artifactId><version>7.0.10</version></dependency></dependencies>
  </project>`,{flag:'wx'});
  const projectUri=pathToFileURL(project).href;
  const launch=resolveLaunch({javaHome,serverPath,storagePath:path.join(root,'jdt')});
  const settings=serverSettings([{name:'JavaSE-25',path:javaHome,default:true}]);
  lsp=new StdioLsp(launch);
  await lsp.request('initialize',{
    processId:process.pid,rootUri:projectUri,workspaceFolders:[{uri:projectUri,name:'spring-introduce-parameter'}],
    capabilities:{workspace:{configuration:true,workspaceFolders:true}},initializationOptions:{workspaceFolders:[projectUri],settings}
  },65000);
  lsp.notify('initialized',{});
  lsp.notify('workspace/didChangeConfiguration',{settings});
  lsp.notify('textDocument/didOpen',{textDocument:{uri:appUri,languageId:'java',version:1,text:application}});
  const command=(name,...args)=>lsp.request('workspace/executeCommand',{command:name,arguments:args},30000);
  const classpath=await until(async()=>{
    const projects=await command('java.project.getAll');
    if (!projects?.some(value=>!path.relative(fileURLToPath(value),project))) return;
    const result=await command('java.project.getClasspaths',projectUri,{scope:'runtime'});
    return result?.classpaths?.some(value=>/spring-context-7\.0\.10\.jar$/u.test(value)) ?
      result.classpaths.filter(value=>/\.jar$/iu.test(value)) : undefined;
  },65000);
  lsp.notify('textDocument/didClose',{textDocument:{uri:appUri}});
  const sources=[{uri:ruleUri,text:rules},{uri:appUri,text:application}];
  const compile=(sourceFiles,inspection)=>analyzeJavaSources({javaHome,storagePath:root,sources:sourceFiles,classpath,inspection});
  const span={start:rules.indexOf(expression),end:rules.indexOf(expression)+expression.length};
  const inspection={kind:'introduceParameter',uri:ruleUri,...span};
  const before=await compile(sources,inspection);
  assert.deepEqual(before.errors,[]);
  const proof=before.introduceParameter;
  assert.equal(proof.key,'fixture.rules.PriceRules#score(int)');
  assert.equal(proof.type,'int');
  assert.equal(proof.argument,'((6) * 2) + (5) / 1');
  const draft=buildIntroduceParameter(rules,ruleUri,span,'discount','    ',proof);
  const callers=selectedCallers(before,draft);
  assert.equal(callers.length,2);
  assert.deepEqual(new Set(callers.map(item=>item.uri)),new Set([ruleUri,appUri]));
  const {documents,updated}=introduceParameterEdits(sources,draft,callers);
  const changedRules=documents.get(ruleUri).source,changedApp=documents.get(appUri).source;
  assert.match(changedRules,/int score\(int rate, int discount\)/u);
  assert.match(changedRules,/return discount;/u);
  assert.match(changedRules,/return score\(8, \(\(\(6\) \* 2\) \+ \(5\) \/ 1\)\);/u);
  assert.match(changedApp,/PriceRules\.score\(next\(\), \(\(\(6\) \* 2\) \+ \(5\) \/ 1\)\)/u);
  assert.match(changedApp,/PriceRules::score;/u);
  const after=await compile(sources.map(item=>({...item,text:documents.get(item.uri).source})));
  assert.deepEqual(after.errors,[]);
  const verified=verifyIntroducedParameter(before,draft,after,updated);
  assert.deepEqual(verified,{original:'fixture.rules.PriceRules#score(int)',
    expanded:'fixture.rules.PriceRules#score(int,int)',parameter:'discount',updatedCalls:2});
  assert.throws(()=>verifyIntroducedParameter(before,draft,after),/binding/);
  const run=directory=>runJavaFixture({javaHome,file:appFile,files:[ruleFile,appFile],
    binaryDirectory:path.join(root,directory),className:'fixture.app.PriceApplication',classpath});
  const expected={output:'N1S1N2S2S8|17:17:17'};
  assert.deepEqual(await run('before'),expected);
  await fs.writeFile(ruleFile,changedRules);
  await fs.writeFile(appFile,changedApp);
  assert.deepEqual(await run('after'),expected);

  for (const negative of ['10 / (rate - rate)','10 / 0']) {
    const rejectedRules=rules.replace(expression,negative);
    const start=rejectedRules.indexOf(negative);
    const rejected=await compile([{uri:ruleUri,text:rejectedRules},sources[1]],{...inspection,start,end:start+negative.length});
    assert.deepEqual(rejected.errors,[]);
    assert.match(rejected.introduceParameter.error,/complete scalar expression/u);
  }

  const dependent='doubled + PriceRules.FEE';
  const dynamicRules=[
    'package fixture.rules;',
    'public final class PriceRules {',
    '    private static final int FEE = 5;',
    '    public static int score(int rate, int salt) {',
    '        System.out.print("S" + rate + "/" + salt + ",");',
    '        final int doubled = rate * 2;',
    '        return '+dependent+';',
    '    }',
    '    public static int score(long rate, int salt) { return -9; }',
    '}', ''
  ].join('\n');
  const dynamicApplication=application.replaceAll('IntUnaryOperator','IntBinaryOperator')
    .replace('        int direct = PriceRules.score(next());\n        int callback = methodReference.applyAsInt(next());\n'+
      '        return direct + ":" + callback + ":" + PriceRules.fromOwner();',[
      '        int direct = PriceRules.score(5, next());',
      '        int retained = PriceRules.score(next(), next());',
      '        final int fixed = 8;',
      '        int captured = PriceRules.score(fixed + 1, next());',
      '        int mutable = 2;',
      '        int snapshot = PriceRules.score(mutable, mutable++);',
      '        int narrow = PriceRules.score((byte)3, 0);',
      '        int callback = methodReference.applyAsInt(6, next());',
      '        return direct + ":" + retained + ":" + captured + ":" + snapshot + ":" + narrow + ":" + callback + ":" + PriceRules.score(42L, 5);'
    ].join('\n'));
  const dynamicSources=[{uri:ruleUri,text:dynamicRules},{uri:appUri,text:dynamicApplication}];
  const dynamicStart=dynamicRules.indexOf(dependent), dynamicSpan={start:dynamicStart,end:dynamicStart+dependent.length};
  const dynamicBefore=await compile(dynamicSources,{...inspection,...dynamicSpan});
  assert.deepEqual(dynamicBefore.errors,[]);
  assert.deepEqual(dynamicBefore.introduceParameter.parameterReads,[0]);
  const dynamicDraft=buildIntroduceParameter(dynamicRules,ruleUri,dynamicSpan,'discount','    ',dynamicBefore.introduceParameter);
  const dynamicCalls=selectedCallers(dynamicBefore,dynamicDraft);
  assert.equal(dynamicCalls.length,3);
  const dynamicEdits=introduceParameterEdits(dynamicSources,dynamicDraft,dynamicCalls);
  const newApp=dynamicEdits.documents.get(appUri).source;
  assert.match(newApp,/PriceRules\.score\(5, next\(\), .*?\(\(int\)\(5\)\)/u);
  assert.match(newApp,/PriceRules\.score\(fixed \+ 1, next\(\), .*?\(\(int\)\(fixed \+ 1\)\)/u);
  assert.match(newApp,/PriceRules\.score\(\(byte\)3, 0, .*?\(\(int\)\(\(byte\)3\)\)/u);
  assert.match(newApp,/PriceRules\.score\(next\(\), next\(\)\);/u);
  assert.match(newApp,/PriceRules\.score\(mutable, mutable\+\+\);/u);
  assert.match(newApp,/PriceRules\.score\(42L, 5\)/u);
  assert.match(newApp,/PriceRules::score;/u);
  const dynamicAfter=await compile(dynamicSources.map(item=>({...item,text:dynamicEdits.documents.get(item.uri)?.source??item.text})));
  assert.deepEqual(dynamicAfter.errors,[]);
  assert.deepEqual(verifyIntroducedParameter(dynamicBefore,dynamicDraft,dynamicAfter,dynamicEdits.updated),{
    original:'fixture.rules.PriceRules#score(int,int)',expanded:'fixture.rules.PriceRules#score(int,int,int)',
    parameter:'discount',updatedCalls:3
  });
  const dynamicExpected={output:'N1S5/1,N2N3S2/3,N4S9/4,S2/2,S3/0,N5S6/5,|15:9:23:9:11:17:-9'};
  await fs.writeFile(ruleFile,dynamicRules);
  await fs.writeFile(appFile,dynamicApplication);
  assert.deepEqual(await run('dynamic-before'),dynamicExpected);
  await fs.writeFile(ruleFile,dynamicEdits.documents.get(ruleUri).source);
  await fs.writeFile(appFile,newApp);
  assert.deepEqual(await run('dynamic-after'),dynamicExpected);

  const writtenRules=dynamicRules.replace('        final int doubled', '        rate++;\n        final int doubled');
  const changedStart=writtenRules.indexOf(dependent);
  const changed=await compile([{uri:ruleUri,text:writtenRules},dynamicSources[1]],{
    ...inspection,start:changedStart,end:changedStart+dependent.length
  });
  assert.deepEqual(changed.errors,[]);
  assert.match(changed.introduceParameter.error,/complete scalar expression/u);

  const instanceExpression = 'rate * 2 + 5';
  const instanceRules = [
    'package fixture.rules;',
    'import java.util.function.IntBinaryOperator;',
    'public final class PriceRules {',
    '    private static int sequence;',
    '    private static int next() { System.out.print("N" + ++sequence + ","); return sequence; }',
    '    private static PriceRules receiver(boolean present) {',
    '        System.out.print("R" + present + ","); return present ? new PriceRules() : null;',
    '    }',
    '    private int score(int rate, int salt) {',
    '        System.out.print("S" + rate + "/" + salt + ",");',
    '        return ' + instanceExpression + ';',
    '    }',
    '    private int score(long rate, int salt) { return -9; }',
    '    public static String proof() {',
    '        var owner = new PriceRules();',
    '        IntBinaryOperator callback = owner::score;',
    '        int accepted = receiver(true).score(5, next());',
    '        int retained = owner.score(next(), next());',
    '        String nullFailure;',
    '        try { receiver(false).score(9, next()); nullFailure = "unexpected"; }',
    '        catch (NullPointerException error) { nullFailure = error.getClass().getSimpleName(); }',
    '        return accepted + ":" + retained + ":" + callback.applyAsInt(7, next()) + ":" + nullFailure + ":" + owner.score(42L, 5);',
    '    }',
    '}', ''
  ].join('\n');
  const instanceApplication = application.replace(/    @Bean String receipt\(\) \{[\s\S]*?\n    \}/u,
    '    @Bean String receipt() { return PriceRules.proof(); }');
  const instanceSources = [{uri:ruleUri,text:instanceRules},{uri:appUri,text:instanceApplication}];
  const instanceStart = instanceRules.indexOf(instanceExpression);
  const instanceSpan = {start:instanceStart,end:instanceStart+instanceExpression.length};
  const instanceBefore = await compile(instanceSources,{...inspection,...instanceSpan});
  assert.deepEqual(instanceBefore.errors,[]);
  assert.deepEqual(instanceBefore.introduceParameter.parameterReads,[0]);
  const instanceDraft = buildIntroduceParameter(instanceRules,ruleUri,instanceSpan,'discount','    ',instanceBefore.introduceParameter);
  const instanceCalls = selectedCallers(instanceBefore,instanceDraft);
  assert.equal(instanceCalls.length,2);
  const instanceEdits = introduceParameterEdits(instanceSources,instanceDraft,instanceCalls);
  const changedInstance = instanceEdits.documents.get(ruleUri).source;
  assert.match(changedInstance,/receiver\(true\)\.score\(5, next\(\),/u);
  assert.match(changedInstance,/receiver\(false\)\.score\(9, next\(\),/u);
  assert.match(changedInstance,/owner\.score\(next\(\), next\(\)\)/u);
  assert.match(changedInstance,/owner::score;/u);
  assert.match(changedInstance,/owner\.score\(42L, 5\)/u);
  const instanceAfter = await compile([{uri:ruleUri,text:changedInstance},instanceSources[1]]);
  assert.deepEqual(instanceAfter.errors,[]);
  assert.equal(verifyIntroducedParameter(instanceBefore,instanceDraft,instanceAfter,instanceEdits.updated).updatedCalls,2);
  const instanceExpected = {output:'Rtrue,N1,S5/1,N2,N3,S2/3,Rfalse,N4,N5,S7/5,|15:9:19:NullPointerException:-9'};
  await fs.writeFile(ruleFile,instanceRules);
  await fs.writeFile(appFile,instanceApplication);
  assert.deepEqual(await run('instance-before'),instanceExpected);
  await fs.writeFile(ruleFile,changedInstance);
  assert.deepEqual(await run('instance-after'),instanceExpected);
  const virtual = instanceRules.replace('public final class PriceRules','public class PriceRules')
    .replace('private int score(int','public int score(int');
  const virtualAt = virtual.indexOf(instanceExpression);
  const rejected = await compile([{uri:ruleUri,text:virtual},instanceSources[1]],{
    ...inspection,start:virtualAt,end:virtualAt+instanceExpression.length
  });
  assert.deepEqual(rejected.errors,[]);
  assert.match(rejected.introduceParameter.error,/complete scalar expression/u);
});
