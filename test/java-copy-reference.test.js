'use strict';

const assert = require('node:assert/strict');
const { mkdir, mkdtemp, readFile, realpath, rm, rmdir, unlink, writeFile } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { createCopyReference } = require('../src/java/copy-reference');
const { analyzeJavaSources } = require('../src/java/signature-compiler');
const { resolveLaunch,serverSettings } = require('../src/java/runtime');
const { StdioLsp,until } = require('./helpers/stdio-lsp');

const config=process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;

function uri(file) {
  const url = pathToFileURL(file);
  return { scheme:'file', fsPath:file, path:url.pathname, toString:() => url.href };
}

function source(file, text) {
  const lines = text.split('\n');
  return {
    languageId:'java', uri:uri(file), version:1, isClosed:false,
    getText:() => text,
    offsetAt:point => lines.slice(0,point.line).join('\n').length + Number(point.line > 0) + point.character,
    positionAt:offset => {
      const before = text.slice(0,offset).split('\n');
      return { line:before.length - 1, character:before.at(-1).length };
    },
    validatePosition:point => ({
      line:Math.min(point.line,lines.length - 1),
      character:Math.min(point.character,lines[Math.min(point.line,lines.length - 1)].length)
    })
  };
}

const selection = point => ({ start:point, end:point, anchor:point, active:point });

async function fixture(t) {
  const root = await mkdtemp(path.join(await realpath(os.tmpdir()),'rb-copy-reference-'));
  const origin = source(path.join(root,'Source.java'),'class Source {\n    void run() { Target.call(); }\n    // Target\n}');
  const target = source(path.join(root,'Target.java'),'class Target {\n    static void call() {}\n}');
  t.after(async () => {
    await Promise.all([unlink(origin.uri.fsPath),unlink(target.uri.fsPath)]);
    await rmdir(root);
  });
  await Promise.all([origin,target].map(document => writeFile(document.uri.fsPath,document.getText(),{flag:'wx'})));
  const folder = { uri:uri(root),name:'Fixture' };
  const writes = [];
  const editor = { document:origin, selection:selection({line:1,character:25}) };
  Object.defineProperty(editor,'selections',{ get:() => [editor.selection] });
  const vscode = {
    window:{ activeTextEditor:editor },
    workspace:{
      isTrusted:true, textDocuments:[origin,target],
      getWorkspaceFolder:item => (item.fsPath === origin.uri.fsPath || item.fsPath === target.uri.fsPath) ? folder : undefined,
      openTextDocument:async item => item.fsPath === origin.uri.fsPath ? origin : target
    },
    Uri:{ parse:value => uri(fileURLToPath(value)) },
    Position:class { constructor(line,character) { this.line=line; this.character=character; } },
    CancellationTokenSource:class { token={}; cancel() {} dispose() {} },
    env:{ clipboard:{ writeText:async value => writes.push(value) } }
  };
  const java = { getState:() => ({ state:'running',runtimeIdentity:'test' }) };
  const hit = { uri:target.uri.toString(),range:{ start:{line:1,character:16},end:{line:1,character:20} } };
  return { vscode,java,editor,origin,target,hit,writes };
}

test('Java Copy Reference prefers the exact JDT declaration and falls back on comments or ambiguity', async t => {
  const { vscode,java,editor,origin,target,hit,writes } = await fixture(t);
  let observed;
  java.navigationLocations = async (kind,params) => {
    observed = { kind,params };
    return [hit];
  };
  const run = createCopyReference(vscode,java);
  assert.equal(await run(),target.uri.fsPath + ':2');
  assert.equal(observed.kind,'declaration');
  assert.equal(observed.params.position.line,1);
  assert.equal(origin.getText().split('\n')[1].slice(observed.params.position.character, observed.params.position.character+4),'call');
  observed = undefined;
  editor.selection = selection({line:2,character:9});
  assert.equal(await run(),origin.uri.fsPath + ':3');
  assert.equal(observed,undefined);
  editor.selection = selection({line:1,character:25});
  java.navigationLocations = async () => [hit,{ ...hit,range:{start:{line:0,character:6},end:{line:0,character:12}} }];
  assert.equal(await run(),origin.uri.fsPath + ':2');
  assert.deepEqual(writes,[target.uri.fsPath + ':2',origin.uri.fsPath + ':3',origin.uri.fsPath + ':2']);
});

test('Copy Reference does not overwrite the clipboard when the Java editor changes during resolution', async t => {
  const { vscode,java,editor,hit,writes } = await fixture(t);
  java.navigationLocations = async () => {
    editor.selection = selection({line:2,character:9});
    return [hit];
  };
  assert.equal(await createCopyReference(vscode,java)(),undefined);
  assert.deepEqual(writes,[]);
});

test('Copy Reference puts a qualified Java symbol ahead of the location fallback',async t=>{
  const {vscode,java,editor,origin,hit,writes}=await fixture(t);
  java.navigationLocations=async()=>[hit];
  const run=createCopyReference(vscode,java,async ({document,start,end})=>{
    assert.equal(document,origin);
    assert.equal(document.getText().slice(start,end),'call');
    return 'Target#call()';
  });
  assert.equal(await run(),'Target#call()');
  editor.selection=selection(origin.positionAt(origin.getText().indexOf('call')+'call'.length));
  assert.equal(await run(),'Target#call()');
  editor.selection=selection({line:2,character:9});
  assert.equal(await run(),origin.uri.fsPath+':3');
  assert.deepEqual(writes,['Target#call()','Target#call()',origin.uri.fsPath+':3']);
});

test('Copy Reference resolves Java declarations, overload calls and binary Spring symbols on the Maven classpath',{
  skip:!config,timeout:120000
},async t=>{
  const parsed=JSON.parse(await readFile(config,'utf8'));
  const settingsConfig=parsed.settings || parsed;
  const javaHome=settingsConfig.javaHome || settingsConfig['rocketbrain.java.javaHome'];
  const serverPath=settingsConfig.serverPath || settingsConfig['rocketbrain.java.serverPath'];
  const parent=await realpath(os.tmpdir()),root=await mkdtemp(path.join(parent,'rb-copy-reference-spring-'));
  const project=path.join(root,'project'),sourceRoot=path.join(project,'src','main','java','fixture');
  const file=path.join(sourceRoot,'ReferenceProbe.java');
  const text=[
    'package fixture;',
    'import org.springframework.stereotype.Component;',
    'import org.springframework.context.annotation.AnnotationConfigApplicationContext;',
    '@Component public class ReferenceProbe {',
    '    public static final int SALT = 7;',
    '    public ReferenceProbe() {}',
    '    String choose(String value) { return value; }',
    '    String choose(int value) { return Integer.toString(value); }',
    '    public static final class Nested {}',
    '    public static void main(String[] args) {',
    '        try (var context = new AnnotationConfigApplicationContext(ReferenceProbe.class)) {',
    '            final var bean = context.getBean(ReferenceProbe.class);',
    '            System.out.println(bean.choose(SALT));',
    '        }',
    '    }',
    '}', ''
  ].join('\n');
  let lsp;
  t.after(async()=>{
    await lsp?.close();
    const owned=await realpath(root);
    assert.equal(path.dirname(owned),parent);
    assert.match(path.basename(owned),/^rb-copy-reference-spring-/);
    await rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:180});
  });
  await mkdir(sourceRoot,{recursive:true});
  await writeFile(file,text,{flag:'wx'});
  await writeFile(path.join(project,'pom.xml'),`<project xmlns="http://maven.apache.org/POM/4.0.0">
    <modelVersion>4.0.0</modelVersion><groupId>fixture</groupId><artifactId>spring-copy-reference</artifactId><version>1.0</version>
    <properties><maven.compiler.release>25</maven.compiler.release></properties>
    <dependencies><dependency><groupId>org.springframework</groupId><artifactId>spring-context</artifactId><version>7.0.10</version></dependency></dependencies>
  </project>`,{flag:'wx'});
  const document=source(file,text), sourceUri=document.uri.toString(), projectUri=uri(project).toString();
  const launch=resolveLaunch({javaHome,serverPath,storagePath:path.join(root,'jdt')});
  const settings=serverSettings([{name:'JavaSE-25',path:javaHome,default:true}]);
  lsp=new StdioLsp(launch);
  await lsp.request('initialize',{
    processId:process.pid,rootUri:projectUri,workspaceFolders:[{uri:projectUri,name:'spring-copy-reference'}],
    capabilities:{workspace:{configuration:true,workspaceFolders:true}},initializationOptions:{workspaceFolders:[projectUri],settings}
  },65000);
  lsp.notify('initialized',{});
  lsp.notify('workspace/didChangeConfiguration',{settings});
  lsp.notify('textDocument/didOpen',{textDocument:{uri:sourceUri,languageId:'java',version:1,text}});
  const command=(name,...args)=>lsp.request('workspace/executeCommand',{command:name,arguments:args},30000);
  const classpath=await until(async()=>{
    const projects=await command('java.project.getAll');
    if (!projects?.some(value=>!path.relative(fileURLToPath(value),project))) return;
    const result=await command('java.project.getClasspaths',projectUri,{scope:'runtime'});
    return result?.classpaths?.some(value=>/spring-context-7\.0\.10\.jar$/u.test(value)) ?
      result.classpaths.filter(value=>/\.jar$/iu.test(value)) : undefined;
  },65000);
  const editor={document,selections:[{}]},writes=[];
  const vscode={window:{activeTextEditor:editor},workspace:{isTrusted:true,textDocuments:[document],
    getWorkspaceFolder:item=>item.fsPath===file?{uri:uri(project)}:undefined,openTextDocument:async()=>document},
    Uri:{parse:value=>value.startsWith('file:')?uri(fileURLToPath(value)):undefined},
    Position:class {constructor(line,character){this.line=line;this.character=character;}},
    CancellationTokenSource:class {token={};cancel(){} dispose(){}},
    env:{clipboard:{writeText:async value=>writes.push(value)}}};
  let compilerAssertions=0;
  const run=createCopyReference(vscode,{getState:()=>({state:'running',runtimeIdentity:'fixture'}),
    navigationLocations:(_kind,params)=>lsp.request('textDocument/definition',params,25000)},async ({start,end})=>{
    const report=await analyzeJavaSources({javaHome,classpath,storagePath:root,sources:[{uri:sourceUri,text}],
      inspection:{kind:'copyReference',uri:sourceUri,start,end}});
    assert.deepEqual(report.errors,[]);
    compilerAssertions++;
    return report.copyReference;
  });
  const specimens=[
    ['public class ReferenceProbe','ReferenceProbe','fixture.ReferenceProbe'],
    ['public ReferenceProbe()','ReferenceProbe','fixture.ReferenceProbe#ReferenceProbe()'],
    ['choose(String','choose','fixture.ReferenceProbe#choose(java.lang.String)'],
    ['bean.choose(SALT)','choose','fixture.ReferenceProbe#choose(int)'],
    ['int SALT =','SALT','fixture.ReferenceProbe#SALT'],
    ['choose(SALT)','SALT','fixture.ReferenceProbe#SALT'],
    ['class Nested','Nested','fixture.ReferenceProbe.Nested'],
    ['context.getBean','getBean','org.springframework.context.support.AbstractApplicationContext#getBean(java.lang.Class<T>)'],
    ['out.println','println','java.io.PrintStream#println(java.lang.String)']
  ];
  for (const [marker,name,value] of specimens) {
    const loc=text.indexOf(marker)+marker.indexOf(name);
    editor.selection=selection(document.positionAt(loc+1));
    assert.equal(await run(),value,marker);
  }
  assert.equal(compilerAssertions,specimens.length);
  assert.deepEqual(writes,specimens.map(([, , value])=>value));
});
