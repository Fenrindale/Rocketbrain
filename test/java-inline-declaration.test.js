'use strict';

const assert = require('node:assert/strict');
const {hash} = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {fileURLToPath,pathToFileURL} = require('node:url');
const {test} = require('node:test');
const {analyzeJavaSources} = require('../src/java/signature-compiler');
const {createMethodInline,COMMAND} = require('../src/java/inline-method-vscode');
const {resolveLaunch,serverSettings} = require('../src/java/runtime');
const {rangeAt} = require('../src/spring/java');
const {StdioLsp,until} = require('./helpers/stdio-lsp');
const {runJavaFixture} = require('./helpers/instance-inline-fixture');

const config=process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const rules=[
  'package fixture.rules;',
  'public final class ScoreRules {',
  '    public final int bias;',
  '    public ScoreRules(int bias) { this.bias = bias; }',
  '    public int score(int first, int second) { return bias + first * 10 + second; }',
  '    public int score(long first, long second) { return -9; }',
  '}', ''
].join('\n');
const application=[
  'package fixture.app;',
  'import fixture.rules.ScoreRules;',
  'import java.util.function.IntBinaryOperator;',
  'import org.springframework.context.annotation.*;',
  'class OpenScoring { int dynamic(int count) { return count + 1; } }',
  'class OtherScoring extends OpenScoring { @Override int dynamic(int count) { return 77; } }',
  '@Configuration(proxyBeanMethods = false)',
  'public class InlineApplication {',
  '    private ScoreRules acquire(boolean present) {',
  '        System.out.print("R" + present + ","); return present ? new ScoreRules(3) : null;',
  '    }',
  '    private int mark(int value) { System.out.print("A" + value + ","); return value; }',
  '    int chosen() { return acquire(true).score(mark(1), mark(2)); }',
  '    int retained() { int number = acquire(false).score(mark(3), mark(4)); return number; }',
  '    int reference(ScoreRules rules) { IntBinaryOperator work=rules::score; return work.applyAsInt(5, 6); }',
  '    int nested(ScoreRules rules) { return Math.abs(rules.score(7, 8)); }',
  '    int otherOverload(ScoreRules rules) { return rules.score(9L, 10L); }',
  '    int open(OpenScoring rules) { return rules.dynamic(1); }',
  '    @Bean String evidence() {',
  '        int selected = chosen();',
  '        String nullCase;',
  '        try { retained(); nullCase="unexpected"; }',
  '        catch (NullPointerException error) { nullCase=error.getClass().getSimpleName(); }',
  '        var rules=new ScoreRules(4);',
  '        return selected + ":" + nullCase + ":" + reference(rules) + ":" + nested(rules) + ":" + otherOverload(rules) + ":" + open(new OtherScoring());',
  '    }',
  '    public static void main(String[] args) {',
  '        try (var context=new AnnotationConfigApplicationContext(InlineApplication.class)) {',
  '            System.out.print("|" + context.getBean("evidence",String.class));',
  '        }',
  '    }',
  '}', ''
].join('\n');

function uriFor(value) {
  const parsed=new URL(value);
  return {scheme:parsed.protocol.slice(0,-1),path:parsed.pathname,authority:parsed.host,fsPath:fileURLToPath(parsed),toString:()=>value};
}

test('a Spring method declaration finds safe direct callers through JDT and reviews exactly one caller', {
  skip:!config,timeout:165000
},async t=>{
  const runtime=JSON.parse(await fs.readFile(config,'utf8'));
  const {javaHome,serverPath}=runtime.settings||runtime;
  const temp=await fs.realpath(os.tmpdir());
  const root=await fs.mkdtemp(path.join(temp,'rb-inline-declaration-'));
  const project=path.join(root,'project');
  const src=path.join(project,'src','main','java','fixture');
  const ruleFile=path.join(src,'rules','ScoreRules.java'),appFile=path.join(src,'app','InlineApplication.java');
  const projectUri=pathToFileURL(project).href,ruleUri=pathToFileURL(ruleFile).href,appUri=pathToFileURL(appFile).href;
  let lsp;
  t.after(async()=>{
    await lsp?.close();
    const owned=await fs.realpath(root);
    assert.equal(path.dirname(owned),temp);
    assert.match(path.basename(owned),/^rb-inline-declaration-/u);
    await fs.rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:180});
  });
  for (const [file,text] of [[ruleFile,rules],[appFile,application]]) {
    await fs.mkdir(path.dirname(file),{recursive:true});
    await fs.writeFile(file,text,{flag:'wx'});
  }
  await fs.writeFile(path.join(project,'pom.xml'),[
    '<project xmlns="http://maven.apache.org/POM/4.0.0">',
    '<modelVersion>4.0.0</modelVersion><groupId>fixture</groupId><artifactId>spring-inline-declaration</artifactId><version>1</version>',
    '<properties><maven.compiler.release>25</maven.compiler.release></properties>',
    '<dependencies><dependency><groupId>org.springframework</groupId><artifactId>spring-context</artifactId>',
    '<version>7.0.10</version></dependency></dependencies></project>'
  ].join('\n'),{flag:'wx'});
  const launch=resolveLaunch({javaHome,serverPath,storagePath:path.join(root,'engine')});
  lsp=new StdioLsp(launch);
  const settings=serverSettings([{name:'JavaSE-25',path:javaHome,default:true}]);
  await lsp.request('initialize',{
    processId:process.pid,rootUri:projectUri,workspaceFolders:[{uri:projectUri,name:'spring-inline-declaration'}],
    capabilities:{workspace:{configuration:true,workspaceFolders:true}},
    initializationOptions:{workspaceFolders:[projectUri],settings}
  },70000);
  lsp.notify('initialized',{});
  lsp.notify('workspace/didChangeConfiguration',{settings});
  const command=(name,...args)=>lsp.request('workspace/executeCommand',{command:name,arguments:args},30000);
  const classpath=await until(async()=>{
    const projects=await command('java.project.getAll');
    if (!projects?.some(item=>!path.relative(fileURLToPath(item),project))) return;
    const got=await command('java.project.getClasspaths',projectUri,{scope:'runtime'});
    return got?.classpaths?.some(item=>/spring-context-7\.0\.10\.jar$/u.test(item)) ?
      got.classpaths.filter(item=>/\.jar$/iu.test(item)) : undefined;
  },65000);
  await until(()=>lsp.notifications.some(item=>item.method==='language/status'&&item.params.type==='ServiceReady'),35000);

  const sources=[[ruleUri,rules],[appUri,application]].map(([uri,text])=>({uri,text,sha:hash('sha256',text)}));
  const documents=new Map(sources.map(file=>{
    const doc={uri:uriFor(file.uri),getText:()=>file.text,languageId:'java',version:1,validateRange:range=>range,
      offsetAt({line,character}){return file.text.split('\n').slice(0,line).reduce((size,row)=>size+row.length+1,character);}};
    lsp.notify('textDocument/didOpen',{textDocument:{uri:file.uri,text:file.text,languageId:'java',version:1}});
    return [file.uri,doc];
  }));
  const directLabels=['acquire(false).score(mark(3), mark(4))','acquire(true).score(mark(1), mark(2))'];
  const declarationStart=rules.indexOf('score(int first');
  const declarationRange=rangeAt(rules,declarationStart+1,declarationStart+1);
  const projectState={state:'running',runtimeIdentity:'spring-inline-declaration',javaHome,projects:[{uri:projectUri}]};
  let inspectInvocation;
  const inlineBase={append:value=>({value:'refactor.inline.'+value})};
  const vscode={CodeActionKind:{RefactorInline:inlineBase},Uri:{parse:uriFor},
    CancellationTokenSource:class {token={};cancel(){}dispose(){}},
    workspace:{getWorkspaceFolder:()=>({uri:uriFor(projectUri)}),asRelativePath:value=>path.relative(project,value.fsPath),
      openTextDocument:async uri=>documents.get(uri.toString())},
    commands:{registerCommand(name,execute){assert.equal(name,COMMAND);inspectInvocation=execute;return {dispose(){}};}},
    languages:{registerCodeActionsProvider:()=>({dispose(){}})},
    window:{activeTextEditor:{document:documents.get(ruleUri),selection:{...declarationRange,isEmpty:true}},
      showQuickPick:async (choices,options)=>{
        assert.equal(options.title,'Inline Java Method · score');
        assert.deepEqual(choices.map(choice=>choice.label).sort(),directLabels);
        assert.ok(choices.every(choice=>/^InlineApplication\.java:\d+$/u.test(choice.description)));
        return choices.find(choice=>choice.label===directLabels[1]);
      },showErrorMessage:message=>assert.fail(message)}
  };
  const getRule=()=>documents.get(ruleUri);
  getRule().getWordRangeAtPosition=()=>rangeAt(rules,declarationStart,declarationStart+'score'.length);
  let previewOptions;
  const java={getState:()=>projectState,
    async navigationLocations(relation,params) {
      assert.equal(relation,'references');
      assert.deepEqual(params.context,{includeDeclaration:false});
      return until(async()=>{
        const locations=await lsp.request('textDocument/references',params,24000);
        const expectedText=params.textDocument.uri===ruleUri?application.indexOf('score(mark(1)'):application.indexOf('dynamic(1)');
        const expectedLine=application.slice(0,expectedText).split('\n').length-1;
        return locations?.some(row=>row.uri?.endsWith('/InlineApplication.java')&&row.range.start.line===expectedLine) ?
          locations : undefined;
      },25000);
    },
    refactoring:{
      async previewWorkspaceEdit(workspace,options) {
        previewOptions=options;
        assert.equal(options.anchorDocument,documents.get(appUri));
        await options.validate({});
        options.preApply({});
        return {workspace};
      },
      async review(plan){return plan;}
    }};
  const compile=async (_state,_project,inputs,inspection)=>{
    const analysis=await analyzeJavaSources({javaHome,classpath,storagePath:root,sources:inputs,inspection});
    assert.deepEqual(analysis.errors,[]);
    return {...analysis,classpathEntries:classpath};
  };
  const service=createMethodInline(vscode,{java,assertReady(){},projects:async()=>projectState,
    findProject:()=>projectState.projects[0],classSources:async()=>sources,classpaths:async()=>classpath,
    compile,snapshot:async uri=>sources.find(source=>source.uri===uri.toString()),
    assertUnchangedSourceSnapshots:values=>assert.equal(values,sources),operation:(_title,work)=>work({})});
  t.after(()=>service.dispose());
  const plan=await inspectInvocation();
  assert.equal(plan.inline.method,'score');
  assert.equal(plan.inline.selectedCalls,1);
  assert.equal(plan.inline.receiverKind,'evaluated');
  assert.equal(plan.inline.arguments,2);
  assert.equal(plan.inline.fieldReads,1);
  const [change]=plan.workspace.documentChanges;
  assert.equal(plan.workspace.documentChanges.length,1);
  assert.equal(change.textDocument.uri,appUri);
  const [edit]=change.edits,app=documents.get(appUri);
  const editFrom=app.offsetAt(edit.range.start),editTo=app.offsetAt(edit.range.end);
  const changed=application.slice(0,editFrom)+edit.newText+application.slice(editTo);
  assert.match(changed,/rbInlineReceiver1 = acquire\(true\);/u);
  assert.match(changed,/rbInlineArgument1 = mark\(1\);/u);
  assert.match(changed,/rbInlineArgument2 = mark\(2\);/u);
  assert.match(changed,/requireNonNull\(rbInlineReceiver1\)/u);
  assert.ok(changed.includes(directLabels[0]));
  assert.match(changed,/rules::score/u);
  assert.match(changed,/Math\.abs\(rules\.score\(7, 8\)\)/u);
  assert.match(changed,/rules\.score\(9L, 10L\)/u);
  assert.equal(await fs.readFile(ruleFile,'utf8'),rules);
  assert.equal(await fs.readFile(appFile,'utf8'),application);

  getRule().version++;
  await assert.rejects(previewOptions.validate({}),/source or its runtime changed/u);
  getRule().version--;
  app.version++;
  await assert.rejects(previewOptions.validate({}),/source or its runtime changed/u);
  app.version--;
  const openOffset=application.indexOf('dynamic(int count');
  const openRange=rangeAt(application,openOffset,openOffset+'dynamic'.length);
  await assert.rejects(service.prepare({document:app,range:openRange,chooseCaller:()=>assert.fail('Uncertain dispatch offered')}),
    /No direct caller passed/u);
  const cancelled=await service.prepare({document:getRule(),range:declarationRange,chooseCaller:()=>undefined});
  assert.equal(cancelled,null);

  const run=binary=>runJavaFixture({javaHome,file:appFile,files:[ruleFile,appFile],binaryDirectory:path.join(root,binary),
    className:'fixture.app.InlineApplication',classpath});
  const expected={output:'Rtrue,A1,A2,Rfalse,A3,A4,|15:NullPointerException:60:82:-9:77'};
  assert.deepEqual(await run('before'),expected);
  await fs.writeFile(appFile,changed);
  assert.deepEqual(await run('after'),expected);
  if (process.env.ROCKETBRAIN_INLINE_DECLARATION_RECEIPT) await fs.writeFile(process.env.ROCKETBRAIN_INLINE_DECLARATION_RECEIPT,
    JSON.stringify({project:'Spring Context 7.0.10 Maven',jdtCandidateLocations:true,implementationProof:true,
      eligibleCallers:2,selectedCalls:1,reviewCallerDocument:true,originalDeclarationPreserved:true,
      methodReferenceOverloadNestedAndVirtualRefused:true,staleOriginAndCallerRefused:true,actual:expected.output},null,2)+'\n');
});
