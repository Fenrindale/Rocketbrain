'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { COMMANDS,registerJavaInspections } = require('../src/java/inspections-vscode');
const { resolveLaunch,serverSettings } = require('../src/java/runtime');
const { StdioLsp,until } = require('./helpers/stdio-lsp');

const javaHome = process.env.ROCKETBRAIN_INSPECTION_JAVA_HOME;
const springProject = process.env.ROCKETBRAIN_INSPECTION_SPRING_PROJECT;
const runtimeConfig = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;

function fixtureUri(file) {
  const url = pathToFileURL(file);
  return { scheme: 'file', fsPath: file, path: url.pathname, toString: () => url.href };
}

test('a named compiler inspection reports only the redundant cast in an unopened Spring project source',
  { skip: !(javaHome && springProject) && 'Use a local JDK and a compiled Spring test project.', timeout: 90000 }, async () => {
    const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-named-lint-'));
    const root = path.join(scratch, 'src', 'main', 'java', 'fixture', 'boot');
    await fs.mkdir(root, { recursive: true });
    const target = path.join(root, 'SpringCastFinding.java');
    const policy = path.join(root, 'RiskPolicy.java');
    await fs.copyFile(path.join(springProject, 'src', 'main', 'java', 'fixture', 'boot', 'RiskPolicy.java'), policy);
    const targetSource = [
      'package fixture.boot;',
      'import org.springframework.stereotype.Component;',
      '@Component class SpringCastFinding {',
      '    String result(RiskPolicy policy) { return (String) policy.category(200); }',
      '    java.util.List absentType;',
      '}'
    ].join('\n');
    await fs.writeFile(target, targetSource, { flag: 'wx' });
    const springPaths = (await fs.readFile(path.join(springProject, 'build', 'test-runtime-classpath.txt'), 'utf8')).trim()
      .split(path.delimiter).filter(file => /^spring-(?:context|core|beans)-\d[^\\/]*\.jar$/.test(path.basename(file)));
    assert.ok(springPaths.some(file => /^spring-context-/.test(path.basename(file))));
    const folder = { name: 'Spring component inspection fixture', uri: fixtureUri(scratch) };
    const disposable = () => ({ dispose() {} });
    const requests = [], published = new Map();
    const project = { uri: folder.uri.toString(), root: scratch, compliance: '25',
      sourceRoots: [{ path: path.join(scratch, 'src', 'main', 'java') }] };
    const model = { state: 'running', javaHome, runtimeIdentity: 'owned-project-jdk' };
    const java = {
      start: async () => ({ ...model }), getState: () => ({ ...model }), workbench: { getSnapshot: () => ({ projects: [project] }) },
      async requestWorkspaceCommand(name, arguments_) {
        requests.push([name, arguments_]);
        return { classpaths: springPaths, modulepaths: [] };
      }
    };
    let revealed;
    const vscode = {
      Uri: { parse: value => fixtureUri(fileURLToPath(value)) },
      RelativePattern: class { constructor(base, pattern) { Object.assign(this, { base, pattern }); } },
      DiagnosticSeverity: { Warning: 1 },
      Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
      Range: class { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } },
      commands: { registerCommand: disposable },
      window: { showTextDocument: async (document, options) => { revealed = { document, options }; } },
      languages: { createDiagnosticCollection: () => ({
        clear: () => published.clear(), get: uri => published.get(uri.toString()),
        set: entries => entries.forEach(([uri, items]) => published.set(uri.toString(), items)), dispose() {}
      }) },
      workspace: {
        isTrusted: true, workspaceFolders: [folder], textDocuments: [],
        getWorkspaceFolder: () => folder, getConfiguration: () => ({ get: (_key, otherwise) => otherwise }),
        findFiles: async () => [target, policy].map(fixtureUri),
        openTextDocument: async uri => ({ uri, getText: () => targetSource }),
        createFileSystemWatcher: () => ({ dispose() {}, onDidChange: disposable, onDidDelete: disposable }),
        registerTextDocumentContentProvider: disposable, onDidCloseTextDocument: disposable,
        onDidChangeTextDocument: disposable, onDidChangeWorkspaceFolders: disposable, onDidChangeConfiguration: disposable
      }
    };
    let service;
    try {
      service = registerJavaInspections({}, vscode, { java });
      const report = await service.scan({ ruleId: 'cast', folderUri: folder.uri });
      assert.equal(report.profile, 'Redundant cast');
      assert.equal(report.scannedFiles, 2);
      assert.deepEqual(report.skipped, []);
      assert.deepEqual(report.findings.map(item => [item.id, item.uri, item.range.start.line]),
        [['cast', fixtureUri(target).toString(), 3]]);
      assert.deepEqual(requests, [['java.project.getClasspaths', [project.uri, { scope: 'runtime' }]]]);
      assert.deepEqual(published.get(fixtureUri(target).toString()).map(item => item.code), ['cast']);
      await service.reveal(report, report.findings[0]);
      assert.equal(revealed.document.uri.fsPath, target);
      assert.match(targetSource.split('\n')[3].slice(revealed.options.selection.start.character, revealed.options.selection.end.character), /\(String\)/);
      assert.equal(vscode.workspace.textDocuments.length, 0);
      const raw = await service.scan({ ruleId: 'rawtypes', folderUri: folder.uri });
      assert.deepEqual(raw.findings.map(item => [item.id, item.range.start.line]), [['rawtypes', 4]]);
      assert.deepEqual(published.get(fixtureUri(target).toString()).map(item => item.code), ['cast', 'rawtypes']);
      model.runtimeIdentity = 'restarted-java-engine';
      await assert.rejects(service.reveal(report, report.findings[0]), /language engine changed/);
    } finally {
      await service?.dispose();
      const resolved = await fs.realpath(scratch);
      assert.equal(path.dirname(resolved), await fs.realpath(os.tmpdir()));
      assert.match(path.basename(resolved), /^rocketbrain-named-lint-[a-z0-9]+$/i);
      await fs.rm(resolved, { recursive: true, force: true });
    }
  });

test('named compiler warnings and inherited Spring methods respect the chosen Java file mask', {
  skip: !runtimeConfig, timeout: 190000
},async t=>{
  const configuration=JSON.parse(await fs.readFile(runtimeConfig,'utf8'));
  const {javaHome,serverPath}=configuration.settings||configuration;
  const temporary=await fs.realpath(os.tmpdir()),scratch=await fs.mkdtemp(path.join(temporary,'rb-named-inspection-spring-'));
  const projectRoot=path.join(scratch,'project'),sourceRoot=path.join(projectRoot,'src','main','java');
  const folder={name:'Spring named inspections',uri:fixtureUri(projectRoot)};
  const projectUri=folder.uri.toString();
  const target=path.join(sourceRoot,'fixture','PrecisionProbe.java'),outside=path.join(sourceRoot,'fixture','OutsideProbe.java');
  const targetUri=fixtureUri(target),outsideUri=fixtureUri(outside);
  const source=[
    'package fixture;',
    'import java.util.List;',
    'import org.springframework.context.ApplicationListener;',
    'import org.springframework.context.event.ContextRefreshedEvent;',
    'import org.springframework.stereotype.Component;',
    '@Component public class PrecisionProbe implements ApplicationListener<ContextRefreshedEvent> {',
    '    public void /* checked location */ onApplicationEvent(ContextRefreshedEvent event) {}',
    '    public void onApplicationEvent(Object overload) {}',
    '    int sum(double rate) { int value = 7; value += rate; return value; }',
    '    double full(double rate) { double value = 7; value += rate; return value; }',
    '    int divide(int amount) { return amount / 0; }',
    '    double floating(double amount) { return amount / 0.0; }',
    '    List<String> checked(Object value) { return (List<String>) value; }',
    '    void resources() throws java.io.IOException {',
    '        try (var unused = new java.io.ByteArrayInputStream(new byte[0])) { }',
    '    }',
    '    public String toString() { return "intentionally ignored"; }',
    '    interface Contract<T> { T format(T value); }',
    '    static class Implementation implements Contract<String> {',
    '        @Override public String format(String value) { return value; }',
    '    }',
    '    @SuppressWarnings("MissingOverrideAnnotation")',
    '    static class Suppressed implements Runnable { public void run() {} }',
    '}', ''
  ].join('\n');
  const outsideSource=[
    'package fixture;',
    'import org.springframework.stereotype.Component;',
    '@Component class OutsideProbe implements Runnable {',
    '    public void run() {}',
    '    int sum(double rate) { int value = 7; value += rate; return value; }',
    '}', ''
  ].join('\n');
  let service,lsp;
  t.after(async()=>{
    await service?.dispose();
    await lsp?.close();
    const owned=await fs.realpath(scratch);
    assert.equal(path.dirname(owned),temporary);
    assert.match(path.basename(owned),/^rb-named-inspection-spring-/u);
    await fs.rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:180});
  });
  await fs.mkdir(path.dirname(target),{recursive:true});
  await fs.writeFile(target,source,{flag:'wx'});
  await fs.writeFile(outside,outsideSource,{flag:'wx'});
  await fs.writeFile(path.join(projectRoot,'pom.xml'),[
    '<project xmlns="http://maven.apache.org/POM/4.0.0">',
    '<modelVersion>4.0.0</modelVersion><groupId>fixture</groupId><artifactId>spring-named-inspections</artifactId><version>1</version>',
    '<properties><maven.compiler.release>25</maven.compiler.release></properties>',
    '<dependencies><dependency><groupId>org.springframework</groupId><artifactId>spring-context</artifactId><version>7.0.10</version></dependency></dependencies>',
    '</project>'
  ].join('\n'),{flag:'wx'});
  const settings=serverSettings([{name:'JavaSE-25',path:javaHome,default:true}]);
  lsp=new StdioLsp(resolveLaunch({javaHome,serverPath,storagePath:path.join(scratch,'jdt')}));
  await lsp.request('initialize',{
    processId:process.pid,rootUri:projectUri,workspaceFolders:[{uri:projectUri,name:folder.name}],
    capabilities:{workspace:{configuration:true,workspaceFolders:true}},
    initializationOptions:{workspaceFolders:[projectUri],settings}
  },65000);
  lsp.notify('initialized',{});
  lsp.notify('workspace/didChangeConfiguration',{settings});
  lsp.notify('textDocument/didOpen',{textDocument:{uri:targetUri.toString(),languageId:'java',version:1,text:source}});
  const workspaceCommand=(command,...args)=>lsp.request('workspace/executeCommand',{command,arguments:args},30000);
  await until(async()=>{
    const projects=await workspaceCommand('java.project.getAll');
    if (!projects?.some(value=>!path.relative(fileURLToPath(value),projectRoot))) return;
    const classpath=await workspaceCommand('java.project.getClasspaths',projectUri,{scope:'runtime'});
    return classpath?.classpaths?.find(value=>/spring-context-7\.0\.10\.jar$/u.test(value));
  },65000);
  const compliance='org.eclipse.jdt.core.compiler.compliance';
  const projectSettings=await workspaceCommand('java.project.getSettings',projectUri,[compliance]);
  assert.equal(projectSettings[compliance],'25');
  const project={uri:projectUri,root:projectRoot,compliance:projectSettings[compliance],sourceRoots:[{path:sourceRoot}]};
  const model={state:'running',javaHome,runtimeIdentity:'spring-named-inspections',indexGeneration:1};
  const java={
    start:async()=>model,getState:()=>model,workbench:{getSnapshot:()=>({projects:[project]})},
    requestWorkspaceCommand:(command,args)=>workspaceCommand(command,...args)
  };
  const disposable=()=>({dispose(){}});
  const handlers=new Map(),published=new Map(),requests=[];
  const uiRules=['Possible loss of precision in compound assignment','Missing @Override annotation'];
  const masks='Precision*.java, src/main/java/**/OtherMissing.java';
  let revealed;
  const vscode={
    Uri:{parse:value=>fixtureUri(fileURLToPath(value))},
    RelativePattern:class{constructor(base,pattern){Object.assign(this,{base,pattern});}},
    DiagnosticSeverity:{Warning:1},
    Diagnostic:class{constructor(range,message,severity){Object.assign(this,{range,message,severity});}},
    Range:class{constructor(a,b,c,d){this.start={line:a,character:b};this.end={line:c,character:d};}},
    ProgressLocation:{Notification:15},
    commands:{registerCommand(command,callback){handlers.set(command,callback);return disposable();}},
    window:{
      activeTextEditor:{document:{languageId:'java',uri:outsideUri}},
      withProgress:(_options,task)=>task({},{}),
      async showQuickPick(items,options){
        if (options.title==='Run Inspection by Name') {
          const label=uiRules.shift();
          return items.find(item=>item.label===label);
        }
        if (options.title==='Java Inspection Scope') return items.find(item=>item.label==='File Masks…');
        assert.match(options.title,/1 findings in 1 saved Java files/u);
        return items.find(item=>item.finding);
      },
      async showInputBox(options){
        assert.equal(options.title,'Java Inspection File Masks');
        assert.match(options.validateInput('../outside/*.java'),/no traversal/u);
        assert.equal(options.validateInput(masks),undefined);
        return masks;
      },
      async showErrorMessage(message){assert.fail(message);},
      async showTextDocument(document,options){revealed={document,options};}
    },
    languages:{createDiagnosticCollection:()=>({
      clear:()=>published.clear(),get:uri=>published.get(uri.toString()),
      set:entries=>entries.forEach(([uri,items])=>published.set(uri.toString(),items)),dispose(){}
    })},
    workspace:{
      isTrusted:true,workspaceFolders:[folder],textDocuments:[],getWorkspaceFolder:()=>folder,
      getConfiguration:()=>({get:(_key,otherwise)=>otherwise}),
      async findFiles(pattern){requests.push(pattern.pattern);return [targetUri,outsideUri];},
      async openTextDocument(uri){return {uri,getText:()=>uri.fsPath===target?source:outsideSource};},
      createFileSystemWatcher:()=>({dispose(){},onDidChange:disposable,onDidDelete:disposable}),
      registerTextDocumentContentProvider:disposable,onDidCloseTextDocument:disposable,
      onDidChangeTextDocument:disposable,onDidChangeWorkspaceFolders:disposable,onDidChangeConfiguration:disposable
    }
  };
  service=registerJavaInspections({},vscode,{java});
  const runNamed=handlers.get(COMMANDS.byName);
  const loss=await runNamed();
  assert.deepEqual(loss.fileMasks,['**/Precision*.java','src/main/java/**/OtherMissing.java']);
  assert.deepEqual(requests,loss.fileMasks);
  assert.deepEqual(loss.skipped,[]);
  assert.deepEqual(loss.findings.map(item=>[item.uri,item.range.start.line]),[[targetUri.toString(),8]]);
  assert.equal(revealed.document.uri.fsPath,target);

  const override=await runNamed();
  assert.deepEqual(override.findings.map(item=>[item.uri,item.range.start.line]),[[targetUri.toString(),6]]);
  const range=revealed.options.selection;
  assert.equal(source.split('\n')[range.start.line].slice(range.start.character,range.end.character),'onApplicationEvent');
  assert.equal(published.has(outsideUri.toString()),false);

  for (const [ruleId,line] of [['divzero',10],['unchecked',12],['try',14]]) {
    const report=await service.scan({ ruleId,folderUri:folder.uri,fileUri:targetUri });
    assert.deepEqual(report.skipped,[]);
    assert.deepEqual(report.findings.map(item=>[item.id,item.uri,item.range.start.line]),[[ruleId,targetUri.toString(),line]]);
  }
  assert.deepEqual(published.get(targetUri.toString()).map(item=>item.code),[
    'lossy-conversions','missing-override','divzero','unchecked','try'
  ]);
  const full=await service.scan({ruleId:'lossy-conversions',folderUri:folder.uri});
  assert.deepEqual(new Set(full.findings.map(item=>item.uri)),new Set([targetUri.toString(),outsideUri.toString()]));
});
