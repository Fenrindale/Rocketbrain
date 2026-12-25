'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {fileURLToPath,pathToFileURL} = require('node:url');
const {test} = require('node:test');
const {analyzeJavaSources} = require('../src/java/signature-compiler');
const {createExpectedCompletion} = require('../src/java/expected-completion-vscode');
const {resolveLaunch,serverSettings} = require('../src/java/runtime');
const {StdioLsp,until} = require('./helpers/stdio-lsp');
const {runJavaFixture} = require('./helpers/instance-inline-fixture');

const config = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const source = [
  'package fixture;',
  'import org.springframework.beans.factory.config.BeanDefinition;',
  'import org.springframework.beans.factory.support.RootBeanDefinition;',
  'import org.springframework.context.annotation.*;',
  'class DefinitionParent<T> {',
  '    private final T base;',
  '    DefinitionParent(T base) { this.base=base; }',
  '    protected T ancestorDefinition() { return base; }',
  '    private T ancestorPrivate() { return base; }',
  '}',
  '@Configuration(proxyBeanMethods = false)',
  'public class SpringMemberProbe extends DefinitionParent<BeanDefinition> {',
  '    public SpringMemberProbe() { super(new RootBeanDefinition(Integer.class)); }',
  '    private final BeanDefinition fieldName = new RootBeanDefinition(String.class);',
  '    private final int fieldNumber = 7;',
  '    private BeanDefinition makeStudent() { return new RootBeanDefinition(Long.class); }',
  '    private int makeStudioCount() { return 9; }',
  '    private BeanDefinition makeStudioArguments(int count) { return fieldName; }',
  '    private BeanDefinition makeStudioVarargs(int... count) { return fieldName; }',
  '    private BeanDefinition makeStudioChecked() throws java.io.IOException { return fieldName; }',
  '    BeanDefinition readField() { return fieldName; }',
  '    BeanDefinition shadowed(String fieldName) { return this.fieldName; }',
  '    BeanDefinition callGetter() { return makeStudent(); }',
  '    BeanDefinition loadInherited() { return ancestorDefinition(); }',
  '    BeanDefinition makeSelfOnly() { return fieldName; }',
  '    static BeanDefinition staticSite() { return new RootBeanDefinition(Object.class); }',
  '    private int sequence;',
  '    private int nextNumber() { return ++sequence; }',
  '    private String findName(int id) { return "I" + id; }',
  '    private int findName(String id) { return -1; }',
  '    private int findNumber(int id) { return id; }',
  '    private String findNarrow(String id) { return id; }',
  '    private Object findNode(int id) { return new Object(); }',
  '    private String consume(String text) { return text; }',
  '    private String consume(Object value) { return "wrong"; }',
  '    String withTypedArguments() { return consume(findName(nextNumber() /* argument */)); }',
  '    private static String formatValue(int number) { return "S" + number; }',
  '    private static int formatVariant(int number) { return number; }',
  '    static String withStaticArguments() { return formatValue(2); }',
  '    @Bean String evidence() {',
  '        return readField().getBeanClassName() + "|" + shadowed("decoy").getBeanClassName() + "|" +',
  '            callGetter().getBeanClassName() + "|" + loadInherited().getBeanClassName() + "|" +',
  '            withTypedArguments() + "|" + sequence + "|" + withStaticArguments();',
  '    }',
  '    public static void main(String[] arguments) {',
  '        try (var context = new AnnotationConfigApplicationContext(SpringMemberProbe.class)) {',
  '            System.out.print(context.getBean("evidence",String.class));',
  '        }',
  '    }',
  '}', ''
].join('\n');

test('Spring Maven/JDT offers exact implicit fields and no-argument members, excluding unsafe alternatives', {
  skip:!config,timeout:180000
},async t=>{
  const runtime=JSON.parse(await fs.readFile(config,'utf8'));
  const {javaHome,serverPath}=runtime.settings||runtime;
  const parent=await fs.realpath(os.tmpdir());
  const root=await fs.mkdtemp(path.join(parent,'rb-expected-instance-'));
  const project=path.join(root,'project');
  const file=path.join(project,'src','main','java','fixture','SpringMemberProbe.java');
  const uri=pathToFileURL(file).href, projectUri=pathToFileURL(project).href;
  let lsp;
  t.after(async()=>{
    await lsp?.close();
    const owned=await fs.realpath(root);
    assert.equal(path.dirname(owned),parent);
    assert.match(path.basename(owned),/^rb-expected-instance-/u);
    await fs.rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:180});
  });
  await fs.mkdir(path.dirname(file),{recursive:true});
  await fs.writeFile(file,source,{flag:'wx'});
  await fs.writeFile(path.join(project,'pom.xml'),[
    '<project xmlns="http://maven.apache.org/POM/4.0.0">',
    '<modelVersion>4.0.0</modelVersion><groupId>fixture</groupId><artifactId>spring-expected-instance</artifactId><version>1</version>',
    '<properties><maven.compiler.release>25</maven.compiler.release></properties>',
    '<dependencies><dependency><groupId>org.springframework</groupId><artifactId>spring-context</artifactId>',
    '<version>7.0.10</version></dependency></dependencies></project>'
  ].join('\n'),{flag:'wx'});
  const launch=resolveLaunch({javaHome,serverPath,storagePath:path.join(root,'engine')});
  lsp=new StdioLsp(launch);
  const settings=serverSettings([{name:'JavaSE-25',path:javaHome,default:true}]);
  await lsp.request('initialize',{
    processId:process.pid,rootUri:projectUri,workspaceFolders:[{uri:projectUri,name:'spring-expected-instance'}],
    capabilities:{workspace:{configuration:true,workspaceFolders:true},textDocument:{completion:{completionItem:{snippetSupport:true}}}},
    initializationOptions:{workspaceFolders:[projectUri],settings}
  },70000);
  lsp.notify('initialized',{});
  lsp.notify('workspace/didChangeConfiguration',{settings});
  const command=(name,...args)=>lsp.request('workspace/executeCommand',{command:name,arguments:args},30000);
  const classpath=await until(async()=>{
    const projects=await command('java.project.getAll');
    if (!projects?.some(value=>!path.relative(fileURLToPath(value),project))) return;
    const result=await command('java.project.getClasspaths',projectUri,{scope:'runtime'});
    return result?.classpaths?.some(item=>/spring-context-7\.0\.10\.jar$/u.test(item)) ?
      result.classpaths.filter(item=>/\.jar$/iu.test(item)) : undefined;
  },65000);

  const sourceUri={scheme:'file',fsPath:file,toString:()=>uri};
  let buffer=source;
  class Position {constructor(line,character){this.line=line;this.character=character;}}
  class Range {constructor(start,end){this.start=start;this.end=end;}}
  class Selection {constructor(anchor,active){this.anchor=anchor;this.active=active;}}
  const document={uri:sourceUri,languageId:'java',version:1,getText:()=>buffer,
    positionAt(offset){
      const lines=buffer.slice(0,offset).split('\n');
      return new Position(lines.length-1,lines.at(-1).length);
    },
    offsetAt(point){return buffer.split('\n').slice(0,point.line).reduce((size,line)=>size+line.length+1,point.character);},
    validatePosition:point=>point
  };
  lsp.notify('textDocument/didOpen',{textDocument:{uri,version:1,languageId:'java',text:buffer}});
  const change=text=>{
    buffer=text;
    lsp.notify('textDocument/didChange',{textDocument:{uri,version:++document.version},contentChanges:[{text}]});
  };
  const editor={document,async edit(action){
    action({replace:(range,value)=>change(buffer.slice(0,document.offsetAt(range.start))+value+buffer.slice(document.offsetAt(range.end)))});
    return true;
  }};
  const vscode={Position,Range,Selection,Uri:{parse:value=>({fsPath:fileURLToPath(value)})},
    workspace:{getWorkspaceFolder:()=>({})},window:{showTextDocument:async()=>editor}};
  const state={state:'running',javaHome,runtimeIdentity:'spring-member-probe',projects:[{uri:projectUri}]};
  const java={getState:()=>state,completionProposals:params=>
    lsp.request('textDocument/completion',{...params,context:{triggerKind:1}},25000)};
  const stable=[{uri,text:source,sha:'owned-sample'}];
  const service=createExpectedCompletion(vscode,{
    java,assertReady(){},projects:async()=>state,findProject:()=>state.projects[0],
    classSources:async()=>stable,classpaths:async()=>classpath,assertUnchangedSourceSnapshots(){},
    async compile(_state,_project,sources,inspection){
      const report=await analyzeJavaSources({javaHome,storagePath:root,sources,classpath,inspection});
      if (report.errors.length) throw Object.assign(Error(report.errors[0].message),{javaDiagnostics:report.errors});
      return {...report,classpathEntries:classpath};
    }
  });
  const samples=[
    ['readField() { return ','fieldName','fieldN','fixture.SpringMemberProbe#fieldName','final BeanDefinition fieldName'],
    ['shadowed(String fieldName) { return ','this.fieldName','fieldN','fixture.SpringMemberProbe#fieldName','final BeanDefinition fieldName'],
    ['callGetter() { return ','makeStudent()','makeStu','fixture.SpringMemberProbe#makeStudent()','private BeanDefinition makeStudent'],
    ['loadInherited() { return ','ancestorDefinition()','ancestor','fixture.DefinitionParent#ancestorDefinition()','protected T ancestorDefinition']
  ];
  for (const [context,original,prefix,binding,declaration] of samples) {
    const start=source.indexOf(context)+context.length;
    assert.equal(source.slice(start,start+original.length),original);
    change(source.slice(0,start)+prefix+source.slice(start+original.length));
    const position=document.positionAt(start+prefix.length);
    editor.selection=new Selection(position,position);
    const report=await service.inspect({document,position});
    assert.equal(report.expectedType,'org.springframework.beans.factory.config.BeanDefinition');
    assert.deepEqual(report.candidates.map(item=>[item.insert,item.binding?.binding]),[[original,binding]]);
    assert.equal((await service.apply(report,'instance:'+binding)).state,'applied');
    assert.equal(buffer,source);
    assert.equal(document.offsetAt(editor.selection.active),start+original.length);
    const name=binding.split('#').at(-1).split('(')[0];
    const anchor=start+original.indexOf(name)+1;
    const declarationLine=document.positionAt(source.indexOf(declaration)).line;
    await until(async()=>{
      const locations=await lsp.request('textDocument/definition',{textDocument:{uri},position:document.positionAt(anchor)},25000);
      return locations?.some(location=>{
        const target=location.targetUri||location.uri,range=location.targetSelectionRange||location.range||location.targetRange;
        return target?.startsWith('file:')&&!path.relative(fileURLToPath(target),file)&&range?.start.line===declarationLine;
      });
    },25000);
  }
  for (const [context,original,prefix] of [
    ['staticSite() { return ','new RootBeanDefinition(Object.class)','fieldN'],
    ['makeSelfOnly() { return ','fieldName','makeSelfO']
  ]) {
    const start=source.indexOf(context)+context.length;
    change(source.slice(0,start)+prefix+source.slice(start+original.length));
    const result=await service.inspect({document,position:document.positionAt(start+prefix.length)});
    assert.deepEqual(result.candidates,[]);
  }
  for (const [context,name,prefix,enclosing] of [
    ['return consume(findName','findName','findN','fixture.SpringMemberProbe#consume(java.lang.String)'],
    ['return formatValue','formatValue','formatV','']
  ]) {
    const start=source.indexOf(context)+context.indexOf(name);
    assert.ok(start>0);
    change(source.slice(0,start)+prefix+source.slice(start+name.length));
    const report=await service.inspect({document,position:document.positionAt(start+prefix.length)});
    assert.equal(report.completionKind,'unqualified-call');
    assert.equal(report.expectedType,'java.lang.String');
    assert.equal(report.call,enclosing);
    assert.deepEqual(report.candidates.map(item=>[item.name,item.binding?.binding]),
      [[name,'fixture.SpringMemberProbe#'+name+'(int)']]);
    assert.equal((await service.apply(report,'method:'+name)).state,'applied');
    assert.equal(buffer,source);
  }
  assert.equal(await fs.readFile(file,'utf8'),source);
  const actual=await runJavaFixture({javaHome,file,binaryDirectory:path.join(root,'classes'),
    className:'fixture.SpringMemberProbe',classpath});
  assert.deepEqual(actual,{output:'java.lang.String|java.lang.String|java.lang.Long|java.lang.Integer|I1|1|S2'});
  if (process.env.ROCKETBRAIN_EXPECTED_INSTANCE_RECEIPT) {
    await fs.writeFile(process.env.ROCKETBRAIN_EXPECTED_INSTANCE_RECEIPT,JSON.stringify({
      project:'Spring Context 7.0.10 Maven',implicitField:true,shadowedFieldQualified:true,zeroArgumentGetter:true,
      inheritedGenericReturn:true,referenceNavigationVerified:true,staticRecursiveAndUnsafeCandidatesExcluded:true,
      unqualifiedArgumentsAndCommentPreserved:true,outerOverloadVerified:true,staticCallVerified:true,actual:actual.output
    },null,2)+'\n');
  }
});
