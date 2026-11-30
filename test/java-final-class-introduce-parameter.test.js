'use strict';

const assert = require('node:assert/strict');
const { hash } = require('node:crypto');
const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { analyzeJavaSources } = require('../src/java/signature-compiler');
const { buildIntroduceParameter, registerIntroduceParameter, verifyIntroducedParameter } = require('../src/java/introduce-parameter');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { rangeAt } = require('../src/spring/java');
const { StdioLsp, until } = require('./helpers/stdio-lsp');
const { runJavaFixture } = require('./helpers/instance-inline-fixture');

const config = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const runProcess = promisify(execFile);
const expression = 'doubled + 5';
const rulesSource = [
  'package fixture.dispatch;',
  'public final class PriceRules implements PriceGateway {',
  '    @Override',
  '    public int score(int rate, int salt) {',
  '        System.out.print("S" + rate + "/" + salt + ",");',
  '        final int doubled = rate * 2;',
  '        return '+expression+';',
  '    }',
  '    public int score(long rate, int salt) { return -9; }',
  '}', ''
].join('\n');
const gatewaySource = 'package fixture.dispatch;\npublic interface PriceGateway { int score(int rate, int salt); }\n';
const application = [
  'package fixture.app;',
  'import java.util.function.IntBinaryOperator;',
  'import fixture.dispatch.PriceGateway;',
  'import fixture.dispatch.PriceRules;',
  'import org.springframework.context.annotation.*;',
  '@Configuration(proxyBeanMethods = false)',
  'public class PricingApplication {',
  '    private int count;',
  '    private int next() { System.out.print("N" + ++count + ","); return count; }',
  '    private PriceRules acquire(PriceRules rules, boolean present) {',
  '        System.out.print("R" + present + ","); return present ? rules : null;',
  '    }',
  '    @Bean PriceRules rules() { return new PriceRules(); }',
  '    @Bean String receipt(PriceRules rules) {',
  '        PriceGateway gateway = rules;',
  '        IntBinaryOperator callback = rules::score;',
  '        int direct = acquire(rules, true).score(5, next());',
  '        int retained = rules.score(next(), next());',
  '        int dispatched = gateway.score(4, next());',
  '        String missing;',
  '        try { acquire(rules, false).score(9, next()); missing = "unexpected"; }',
  '        catch (NullPointerException error) { missing = error.getClass().getSimpleName(); }',
  '        return direct + ":" + retained + ":" + dispatched + ":" + callback.applyAsInt(7, next()) + ":" + missing + ":" + rules.score(42L, 1);',
  '    }',
  '    public static void main(String[] args) {',
  '        try (var context = new AnnotationConfigApplicationContext(PricingApplication.class)) {',
  '            System.out.print("|" + context.getBean("receipt", String.class));',
  '        }',
  '    }',
  '}', ''
].join('\n');

async function ownedFixture(t) {
  const configData = JSON.parse(await fs.readFile(config,'utf8'));
  const {javaHome,serverPath} = configData.settings || configData;
  const tmp = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(tmp, 'rb-final-parameter-'));
  const project = path.join(root,'project');
  const sourceFolder = path.join(project,'src','main','java','fixture');
  const rules = path.join(sourceFolder,'dispatch','PriceRules.java');
  const gateway = path.join(sourceFolder,'dispatch','PriceGateway.java');
  const app = path.join(sourceFolder,'app','PricingApplication.java');
  const absolute = [rules,gateway,app];
  const documents = [rulesSource,gatewaySource,application];
  for (const [index,file] of absolute.entries()) {
    await fs.mkdir(path.dirname(file),{recursive:true});
    await fs.writeFile(file,documents[index],{flag:'wx'});
  }
  await fs.writeFile(path.join(project,'pom.xml'),[
    '<project xmlns="http://maven.apache.org/POM/4.0.0">',
    '<modelVersion>4.0.0</modelVersion><groupId>fixture</groupId><artifactId>final-instance-parameter</artifactId><version>1</version>',
    '<properties><maven.compiler.release>25</maven.compiler.release></properties>',
    '<dependencies><dependency><groupId>org.springframework</groupId><artifactId>spring-context</artifactId>',
    '<version>7.0.10</version></dependency></dependencies></project>'
  ].join('\n'),{flag:'wx'});
  let lsp;
  t.after(async()=>{
    await lsp?.close();
    const owned = await fs.realpath(root);
    assert.equal(path.dirname(owned),tmp);
    assert.match(path.basename(owned),/^rb-final-parameter-/u);
    await fs.rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:180});
  });
  const sources = await Promise.all(absolute.map(async file=>{
    const text = await fs.readFile(file,'utf8');
    return {uri:pathToFileURL(file).href,text,sha:hash('sha256',text)};
  }));
  const set = {javaHome,root,project,absolute,sources};
  async function importSpring() {
    const launch = resolveLaunch({javaHome,serverPath,storagePath:path.join(root,'jdt')});
    lsp = new StdioLsp(launch);
    const uri = pathToFileURL(project).href;
    const settings = serverSettings([{name:'JavaSE-25',path:javaHome,default:true}]);
    await lsp.request('initialize',{
      processId:process.pid,rootUri:uri,workspaceFolders:[{uri,name:'final-instance-parameter'}],
      capabilities:{workspace:{configuration:true,workspaceFolders:true}},
      initializationOptions:{workspaceFolders:[uri],settings}
    },70000);
    lsp.notify('initialized',{});
    lsp.notify('workspace/didChangeConfiguration',{settings});
    const command = (name,...args)=>lsp.request('workspace/executeCommand',{command:name,arguments:args},30000);
    const classpath = await until(async()=>{
      const projects = await command('java.project.getAll');
      if (!projects?.some(item=>!path.relative(fileURLToPath(item),project))) return;
      const paths = await command('java.project.getClasspaths',uri,{scope:'runtime'});
      return paths?.classpaths?.some(item=>/spring-context-7\.0\.10\.jar$/u.test(item)) ?
        paths.classpaths.filter(item=>/\.jar$/iu.test(item)) : undefined;
    },65000);
    await until(()=>lsp.notifications.some(item=>item.method==='language/status'&&item.params.type==='ServiceReady'),35000);
    for (const source of sources) lsp.notify('textDocument/didOpen',{
      textDocument:{uri:source.uri,text:source.text,languageId:'java',version:1}
    });
    return {lsp,classpath};
  }
  return {...set,importSpring};
}

const spanOf = text => {
  const start = text.indexOf(expression);
  return {start,end:start+expression.length};
};
const selected = text => {
  const {start,end} = spanOf(text);
  return rangeAt(text,start,end);
};
function fileUri(value) {
  const uri = new URL(value);
  return {scheme:uri.protocol.slice(0,-1),fsPath:fileURLToPath(uri),path:uri.pathname,toString:()=>value};
}
function offsetAt(text,{line,character}) {
  return text.split('\n').slice(0,line).reduce((count,part)=>count+part.length+1,character);
}
function applyEdits(original,changes) {
  const text = original.text;
  const offsets = changes.edits.map(edit=>({
    start:offsetAt(text,edit.range.start),end:offsetAt(text,edit.range.end),text:edit.newText
  }));
  return offsets.sort((a,b)=>b.start-a.start).reduce((source,edit)=>
    source.slice(0,edit.start)+edit.text+source.slice(edit.end),text);
}

test('Spring Maven/JDT independently verifies public callers of a final implementation and keeps dynamic dispatch', {
  skip:!config,timeout:160000
},async t=>{
  const {root,project,sources,absolute,javaHome,importSpring} = await ownedFixture(t);
  const {lsp,classpath} = await importSpring();
  const [rule,,app] = sources;
  const document = {uri:fileUri(rule.uri),getText:()=>rule.text,version:1,languageId:'java',
    offsetAt:point=>offsetAt(rule.text,point)};
  const imported = {uri:pathToFileURL(project).href,name:'final-instance-parameter'};
  const state = {runtimeIdentity:'observed-spring',javaHome,projects:[imported]};
  const directLocations = ['score(5, next())','score(9, next())'].map(token=>{
    const start = app.text.indexOf(token);
    return [start+'score'.length,start+token.length].map(end=>rangeAt(app.text,start,end));
  });
  let mode = 'actual';
  let lastRequest, lastReferenceError;
  const api = {
    getState:()=>state,
    async navigationLocations(kind,params) {
      assert.equal(kind,'references');
      assert.deepEqual(params.context,{includeDeclaration:false});
      const references = await until(async()=>{
        const rows = await lsp.request('textDocument/references',params,24000);
        lastRequest = {params,rows};
        const owned = rows?.filter(row=>row.uri?.startsWith('file:')&&!path.relative(fileURLToPath(row.uri),fileURLToPath(app.uri)));
        return directLocations.every(ranges=>owned?.some(row=>ranges.some(range=>
          row.range.start.line===range.start.line && row.range.start.character===range.start.character &&
          row.range.end.line===range.end.line && row.range.end.character===range.end.character))) ? rows : undefined;
      },25000).catch(error=>{
        lastReferenceError = error.message;
        throw error;
      });
      if (mode==='unmatched') return references.map(row=>({...row,range:{...row.range,start:{
        ...row.range.start,character:row.range.start.character+1
      }}}));
      return references;
    },
    refactoring:{async previewWorkspaceEdit(workspace,options) {
      await options.validate({});
      options.preApply({});
      return {workspace};
    }}
  };
  const vscode = {Uri:{parse:fileUri},CancellationTokenSource:class {token={};cancel(){}dispose(){}},
    workspace:{getWorkspaceFolder:()=>({uri:fileUri(imported.uri)})},
    commands:{registerCommand:()=>({dispose(){}})}};
  const compile = (inputs,inspection)=>analyzeJavaSources({javaHome,storagePath:root,classpath,sources:inputs,inspection});
  const service = registerIntroduceParameter(vscode,{
    java:api,assertReady(){},projects:async()=>state,findProject:()=>imported,classSources:async()=>sources,
    classpaths:async()=>classpath,
    compile:async (_state,_project,inputs,inspection)=>({...await compile(inputs,inspection),classpathEntries:classpath}),
    assertUnchangedSourceSnapshots:original=>assert.equal(original,sources)
  });
  t.after(()=>service.dispose());
  const report = await service.prepare(document,selected(rule.text),'prepared','    ',{},async (calls,isLiteral,retained)=>{
    assert.equal(isLiteral,false);
    assert.equal(calls.length,2);
    assert.ok(calls.every(call=>call.uri===app.uri));
    assert.equal(retained,1);
    for (const call of calls) assert.equal(app.text.slice(call.introduceNameStart,call.introduceNameStart+5),'score');
    return 'update';
  });
  assert.deepEqual(report.introduceParameter,{
    original:'fixture.dispatch.PriceRules#score(int,int)',expanded:'fixture.dispatch.PriceRules#score(int,int,int)',
    parameter:'prepared',updatedCalls:2
  },JSON.stringify({lastRequest,lastReferenceError,directLocations}));
  const changed = new Map(report.workspace.documentChanges.map(entry=>
    [entry.textDocument.uri,applyEdits(sources.find(source=>source.uri===entry.textDocument.uri),entry)]));
  assert.match(changed.get(rule.uri),/@Override\n {4}public int score\(int rate, int salt\)/u);
  assert.equal([...changed.get(rule.uri).matchAll(/@Override/gu)].length,1);
  assert.match(changed.get(rule.uri),/public int score\(int rate, int salt, int prepared\)/u);
  assert.match(changed.get(app.uri),/acquire\(rules, true\)\.score\(5, next\(\), /u);
  assert.match(changed.get(app.uri),/acquire\(rules, false\)\.score\(9, next\(\), /u);
  assert.match(changed.get(app.uri),/gateway\.score\(4, next\(\)\)/u);
  assert.match(changed.get(app.uri),/rules\.score\(next\(\), next\(\)\)/u);
  assert.match(changed.get(app.uri),/rules::score;/u);
  assert.match(changed.get(app.uri),/rules\.score\(42L, 1\)/u);

  mode='unmatched';
  const retained = await service.prepare(document,selected(rule.text),'prepared','    ',{},()=>assert.fail('Unmatched JDT references'));
  assert.equal(retained.introduceParameter.updatedCalls,0);
  assert.deepEqual(retained.workspace.documentChanges.map(entry=>entry.textDocument.uri),[rule.uri]);

  const run = binary=>runJavaFixture({javaHome,file:absolute.at(-1),files:absolute,binaryDirectory:path.join(root,binary),
    className:'fixture.app.PricingApplication',classpath});
  const expected = {output:'Rtrue,N1,S5/1,N2,N3,S2/3,N4,S4/4,Rfalse,N5,N6,S7/6,|15:9:13:19:NullPointerException:-9'};
  assert.deepEqual(await run('original'),expected);
  for (const [uri,text] of changed) {
    lsp.notify('textDocument/didChange',{textDocument:{uri,version:2},contentChanges:[{text}]});
    await fs.writeFile(fileURLToPath(uri),text);
  }
  assert.deepEqual(await run('introduced'),expected);

  const openRule=rule.text.replace('public final class PriceRules','public class PriceRules')
    .replace(/        System\.out\.print[^\n]+\n        final int doubled = rate \* 2;\n/u,'')
    .replace('doubled + 5','rate * 2 + 5');
  const openApp=app.text.replace('return new PriceRules();','return new PriceRules() { @Override public int score(int r, int s) { return super.score(r, s) + 3; } };');
  const openInputs=sources.map(source=>source.uri===rule.uri ? {...source,text:openRule} : source.uri===app.uri ? {...source,text:openApp}:source);
  const span=rangeAt(openRule,openRule.indexOf('rate * 2 + 5'),openRule.indexOf('rate * 2 + 5')+'rate * 2 + 5'.length);
  const openSource={...document,getText:()=>openRule,offsetAt:point=>offsetAt(openRule,point)};
  const compatibleService=registerIntroduceParameter(vscode,{
    java:api,assertReady(){},projects:async()=>state,findProject:()=>imported,classSources:async()=>openInputs,
    classpaths:async()=>classpath,
    compile:async (_state,_project,inputs,inspection)=>({...await compile(inputs,inspection),classpathEntries:classpath}),
    assertUnchangedSourceSnapshots:original=>assert.equal(original,openInputs)
  });
  t.after(()=>compatibleService.dispose());
  const openReport=await compatibleService.prepare(openSource,span,'prepared','    ',{},
    ()=>assert.fail('The open class must preserve every virtual call.'));
  assert.equal(openReport.introduceParameter.updatedCalls,0);
  assert.deepEqual(openReport.workspace.documentChanges.map(row=>row.textDocument.uri),[rule.uri]);
  const compatible=applyEdits({text:openRule},openReport.workspace.documentChanges[0]);
  assert.match(compatible,/@Override\n {4}public int score\(int rate, int salt\)/u);
  assert.match(compatible,/private int score\(int rate, int salt, int prepared\)/u);
  await fs.writeFile(fileURLToPath(app.uri),openApp);
  await fs.writeFile(fileURLToPath(rule.uri),openRule);
  const openBefore=await run('open-before');
  await fs.writeFile(fileURLToPath(rule.uri),compatible);
  assert.deepEqual(await run('open-after'),openBefore);
  assert.match(openBefore.output,/\|18:12:16:22:NullPointerException:-9$/u);
  if (process.env.ROCKETBRAIN_FINAL_PARAMETER_RECEIPT) await fs.writeFile(process.env.ROCKETBRAIN_FINAL_PARAMETER_RECEIPT,
    JSON.stringify({project:'Spring Context 7.0.10 Maven',matchingJdtAndJavacCallers:2,exactRangesRequired:true,
      retainedOverrideAnnotation:true,originalJvmDispatch:true,receiverAndArgumentsOnce:true,
      methodReferenceAndSiblingPreserved:true,openClassPrivateDelegate:true,actual:expected.output,openClass:openBefore.output},null,2)+'\n');
});

test('compiler detects inherited overloads and declines an open method that contains earlier statements', {
  skip:!config,timeout:90000
},async t=>{
  const {root,javaHome,sources} = await ownedFixture(t);
  const [rule,gateway] = sources;
  const withParent = rulesSource.replace('implements PriceGateway','extends ParentRates implements PriceGateway');
  const inherited = 'package fixture.dispatch;\npublic class ParentRates { public int score(int a, int b, int c) { return -99; } }\n';
  const parent = path.join(root,'ParentRates.java');
  const parentClass = path.join(root,'parent-classes');
  const jar = path.join(root,'parent.jar');
  await fs.writeFile(parent,inherited);
  await fs.mkdir(parentClass);
  const javaTool = (tool,args)=>runProcess(path.join(javaHome,'bin',tool+(process.platform==='win32'?'.exe':'')),args,
    {windowsHide:true,timeout:20000});
  await javaTool('javac',['-proc:none','-d',parentClass,parent]);
  await javaTool('jar',['--create','--file',jar,'-C',parentClass,'.']);
  const parentSource = {uri:pathToFileURL(parent).href,text:inherited};
  const query = text=>({kind:'introduceParameter',uri:rule.uri,...spanOf(text)});
  const inspect = (inputs,inspection,classpath=[])=>analyzeJavaSources({javaHome,storagePath:root,sources:inputs,inspection,classpath});
  for (const [inputs,classpath] of [
    [[{...rule,text:withParent},gateway,parentSource],[]],
    [[{...rule,text:withParent},gateway],[jar]]
  ]) {
    const before = await inspect(inputs,query(withParent),classpath);
    assert.deepEqual(before.errors,[]);
    const draft = buildIntroduceParameter(withParent,rule.uri,spanOf(withParent),'prepared','    ',before.introduceParameter);
    const after = await inspect(inputs.map(source=>source.uri===rule.uri?{...source,text:draft.source}:source),undefined,classpath);
    assert.deepEqual(after.errors,[]);
    assert.throws(()=>verifyIntroducedParameter(before,draft,after),/change inherited method dispatch/u);
  }
  const open = rulesSource.replace('public final class PriceRules','public class PriceRules')
    .replace('public int score(int','public final int score(int');
  const unsafe = await inspect([{...rule,text:open},gateway],query(open));
  assert.deepEqual(unsafe.errors,[]);
  assert.match(unsafe.introduceParameter.error,/single return/u);

  const runtimeAnnotation = rulesSource.replace('@Override','@Deprecated');
  const annotated = await inspect([{...rule,text:runtimeAnnotation},gateway],query(runtimeAnnotation));
  assert.deepEqual(annotated.errors,[]);
  assert.match(annotated.introduceParameter.error,/unannotated/u);
});
