'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {fileURLToPath,pathToFileURL}=require('node:url');
const {test}=require('node:test');
const {proposalHole,readProposalSite,jdtProposalCandidates,withUsualConstructors,proposalExpression,verifyProposal}=require('../src/java/expected-completion-proposals');
const {collectionProposalCandidates}=require('../src/java/expected-collection-completion');
const {createExpectedCompletion,probeExpectedType,PICKER_CONTEXT}=require('../src/java/expected-completion-vscode');
const {analyzeJavaSources}=require('../src/java/signature-compiler');
const {resolveLaunch,serverSettings}=require('../src/java/runtime');
const {StdioLsp,until}=require('./helpers/stdio-lsp');

const config=process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;

test('advanced Java completion anchors one terminal token and keeps constructor, member, and unqualified call arguments',()=>{
  const text='List<String> values = new ArrayL(7);';
  const hole=proposalHole(text,text.indexOf('ArrayL')+6);
  const site=readProposalSite(hole,{kind:'new',start:text.indexOf('new'),end:text.indexOf(';'),argumentCount:1});
  const offsetAt=point=>point?.character;
  const constructor={label:'ArrayList(int initialCapacity)',kind:4,detail:'java.util.ArrayList.ArrayList(int initialCapacity)',
    insertText:'ArrayList',textEdit:{range:{start:{character:hole.start},end:{character:hole.end}},newText:'ArrayList<>'}};
  assert.deepEqual(jdtProposalCandidates([constructor],hole,site,offsetAt,hole.end).map(item=>item.insert),['java.util.ArrayList<>']);
  assert.deepEqual(jdtProposalCandidates([{...constructor,textEdit:{...constructor.textEdit,range:{
    start:{character:0},end:{character:hole.end}}}}],hole,site,offsetAt,hole.end),[]);
  assert.equal(proposalHole('String value = "new ArrayL";',24),undefined);
  const empty='List<String> values = new ;';
  const blank=proposalHole(empty,empty.indexOf(';'));
  assert.equal(blank.appendParens,true);
  assert.match(blank.normalized,/new RocketbrainExpectedCompletionHole\(\);/u);
  assert.equal(readProposalSite(blank,{kind:'new',start:empty.indexOf('new'),
    end:blank.normalized.indexOf(';'),argumentCount:0}).end,empty.indexOf(';'));
  assert.throws(()=>readProposalSite(blank,{kind:'member',start:0,end:1,argumentCount:-1}),/complete Java expression/u);
  const direct='String value = findNa(id /* keep */);';
  const callStart=direct.indexOf('findNa'), callEnd=direct.indexOf(';');
  const unqualified=proposalHole(direct,callStart+'findNa'.length);
  const ownedCall=readProposalSite(unqualified,{kind:'unqualified-call',start:callStart,end:callEnd,argumentCount:1});
  const method={label:'findName(int id)',kind:2,insertText:'findName',
    textEdit:{range:{start:{character:callStart},end:{character:unqualified.end}},newText:'findName(${1:id})'}};
  const [chosen]=jdtProposalCandidates([method],unqualified,ownedCall,offsetAt,unqualified.end);
  assert.equal(proposalExpression(direct,ownedCall,unqualified,chosen),'findName(id /* keep */)');
  const coveringArguments={...method,textEdit:{...method.textEdit,range:{
    start:{character:callStart},end:{character:callEnd}}}};
  assert.deepEqual(jdtProposalCandidates([coveringArguments],unqualified,ownedCall,offsetAt,unqualified.end),[]);
  const before={expectedType:'java.lang.String',context:'argument',call:'fixture.Probe#use(java.lang.String)'};
  const option={kind:'method',name:'name'};
  const selected={...option,type:'java.lang.String',owner:'fixture.Report',binding:'fixture.Report#name()'};
  assert.equal(verifyProposal(before,option,{...before,selected}),selected);
  assert.equal(verifyProposal(before,option,{...before,call:'fixture.Probe#use(java.lang.Object)',selected}),undefined);
});

test('closed packages of the JDK take no place among the constructors that javac tries',()=>{
  const text='Runnable job = new Runnable();', hole=proposalHole(text,text.indexOf('new')+4), offsetAt=point=>point?.character;
  const site=readProposalSite(hole,{kind:'new',start:text.indexOf('new'),end:text.indexOf(';'),argumentCount:0});
  const named=detail=>{
    const name=detail.split('(')[0].split('.').at(-1);
    return {label:name,kind:4,insertText:name,detail,textEdit:{range:{start:{character:hole.start},end:{character:hole.end}},newText:name}};
  };
  const closed=Array.from({length:14},(_,index)=>'sun.awt.Closed'+index), names=[...closed,'com.sun.media.sound.Mixer.Mixer(int)','jdk.internal.ref.CleanerImpl','java.lang.Thread','demo.Typing.Typing()'];
  const found=list=>jdtProposalCandidates(list.map(named),hole,site,offsetAt,hole.start).map(item=>item.name);
  assert.deepEqual(found(names),['Thread','Typing']);
  assert.equal(found(Array.from({length:20},(_,index)=>'demo.Own'+index)).length,12);
});

test('the usual classes of an expected collection come first behind a bare new, and only there',()=>{
  const of=(text,at,type,site={},found=[])=>withUsualConstructors(found,type,proposalHole(text,text.indexOf(at)+at.length),site).map(item=>item.insert);
  const bare='List<String> values = new ;';
  assert.deepEqual(of(bare,'new ','java.util.List<java.lang.String>'),['java.util.ArrayList<>()','java.util.LinkedList<>()']);
  assert.deepEqual(of(bare,'new ','java.util.List'),['java.util.ArrayList()','java.util.LinkedList()']);
  assert.deepEqual(of(bare,'new ','java.util.concurrent.ConcurrentMap<K,V>'),['java.util.concurrent.ConcurrentHashMap<>()']);
  assert.deepEqual(of(bare,'new ','java.lang.Iterable<K>').length,2);
  assert.deepEqual(of(bare,'new ','java.lang.Runnable'),[]);
  assert.deepEqual(of(bare,'new ','constructor'),[]);
  const known={id:'constructor:java.util.LinkedList',insert:'java.util.LinkedList<>()'}, own={id:'constructor:demo.Own',insert:'demo.Own<>()'};
  assert.deepEqual(of(bare,'new ','java.util.Deque<K>',{},[own,known]),['java.util.ArrayDeque<>()','java.util.LinkedList<>()','demo.Own<>()']);
  assert.deepEqual(of('List<String> values = new Arr;','new Arr','java.util.List<java.lang.String>'),[]);
  assert.deepEqual(of('Object value = text.;','text.','java.util.List<java.lang.String>'),[]);
});

test('the collection conversion picker requires the same scoped source binding and enclosing overload',()=>{
  const source={name:'entries',kind:'PARAMETER',type:'fixture.Bean[][]',declarationStart:14};
  const hole={prefix:'ent',start:90};
  const [choice]=collectionProposalCandidates([{conversion:'collection-array',source,component:'fixture.Bean[]'}],hole);
  assert.equal(choice.insert,'((java.util.Collection<?>) entries).toArray(new fixture.Bean[0][])');
  assert.deepEqual(collectionProposalCandidates([{conversion:'collection-array',source,component:'fixture.Bean[bad]'}],hole),[]);
  const before={expectedType:'fixture.Bean[][]',context:'argument',call:'fixture.Bean#run(fixture.Bean[][])'};
  const selected={kind:'method',owner:'java.util.Collection',name:'toArray',binding:'java.util.Collection#toArray(T[])',
    type:before.expectedType,reads:[source]};
  assert.deepEqual(verifyProposal(before,choice,{...before,selected}),selected);
  assert.equal(verifyProposal(before,choice,{...before,selected:{...selected,reads:[{...source,declarationStart:15}]}}),undefined);
  assert.equal(verifyProposal(before,choice,{...before,call:'fixture.Bean#run(java.lang.Object)',selected}),undefined);
});

test('only Java boolean operator diagnostics allow probing another primitive value',async()=>{
  const uri='file:///Probe.java',source='class Probe { boolean f(){ return !guard; }}';
  const start=source.indexOf('guard'),hole={start,end:start+5};
  const samples=[];
  async function analyze(value) {
    samples.push(value);
    if (value==='false') return 'boolean';
    throw Object.assign(Error('Bad operand'),{javaDiagnostics:[{uri,start:start-1,end:start+value.length,
      code:'compiler.err.operator.cant.be.applied',message:"bad operand type for unary operator '!'"}]});
  }
  assert.equal(await probeExpectedType(analyze,uri,hole,()=>{},undefined,source),'boolean');
  assert.deepEqual(samples,['null','0','false']);
  await assert.rejects(probeExpectedType(async()=>{
    throw Object.assign(Error('Bad arithmetic operand'),{javaDiagnostics:[{uri,start:start-1,end:start+4,
      code:'compiler.err.operator.cant.be.applied',message:"bad operand type for unary operator '-'"}]});
  },uri,hole,()=>{},undefined,source),/Bad arithmetic operand/u);
});

test('real JDT and Javac complete a Spring constructor, generic subtype and typed chain without running project code',{
  skip:!config,timeout:420000
},async t=>{
  const settingsConfig=JSON.parse(await fs.readFile(config,'utf8'));
  const {javaHome,serverPath}=settingsConfig.settings||settingsConfig;
  const base=await fs.realpath(os.tmpdir()),root=await fs.mkdtemp(path.join(base,'rb-expected-proposals-'));
  const project=path.join(root,'project'),file=path.join(project,'src','main','java','fixture','SpringExpected.java');
  const uri=pathToFileURL(file).href,projectUri=pathToFileURL(project).href;
  const source=[
    'package fixture;',
    'import org.springframework.beans.factory.config.BeanDefinition;',
    'import org.springframework.context.ApplicationContext;',
    'import java.util.List;',
    'import java.util.Optional;',
    'public class SpringExpected {',
    '  private static final Optional<String> emptyLabel = Optional.empty();',
    '  private static final int emptyWrong = 0;',
    '  BeanDefinition definition = new org.springframework.beans.factory.support.GenericBeanDefinition();',
    '  record Report(String description, Integer descriptionCount) {}',
    '  List<String> create() { return new java.util.ArrayList<>(7); }',
    '  List<String> empty() { List<String> chosen = new java.util.ArrayList<>(); return chosen; }',
    '  String environment(ApplicationContext context) { return context.getEnvironment().getProperty("rb.key"); }',
    '  String typed(Report report) { return copy(report).description(); }',
    '  Optional<String> staticChoices() { return java.util.Optional.empty(); }',
    '  String formatKnown(int quantity) { return java.lang.String.valueOf(quantity); }',
    '  String formatAmbiguous(int lions, int bears) { return java.lang.String.valueOf(lions); }',
    '  List<BeanDefinition> definitions(BeanDefinition[] beanDefinitions, Integer[] beanCounts) {',
    '    return java.util.Arrays.asList(beanDefinitions);',
    '  }',
    '  BeanDefinition[] queued(java.util.Collection<BeanDefinition> pendingDefinitions) {',
    '    return ((java.util.Collection<?>) pendingDefinitions).toArray(new org.springframework.beans.factory.config.BeanDefinition[0]);',
    '  }',
    '  java.util.Set<BeanDefinition> unique(List<BeanDefinition> submittedDefinitions) {',
    '    return new java.util.LinkedHashSet<>(submittedDefinitions);',
    '  }',
    '  List<Integer> countList(int[] rawCounts) {',
    '    return java.util.Arrays.stream(rawCounts).boxed().collect(java.util.stream.Collectors.toList());',
    '  }',
    '  int[] countArray(List<Integer> selectedCounts) {',
    '    return selectedCounts.stream().mapToInt(java.lang.Integer::intValue).toArray();',
    '  }',
    '  int consume(String value) { return value.length(); }',
    '  int consume(Object value) { return -1; }',
    '  int conditional(boolean test, String candidateName, Integer candidateNumber) {',
    '    return consume(test ? candidateName : "other");',
    '  }',
    '  String alternate(boolean test, String otherName, boolean otherFlag) {',
    '    return test ? "" : otherName;',
    '  }',
    '  String arrow(int selector, String arrowName, int arrowNumber) {',
    '    return switch (selector) { case 0 -> arrowName; default -> ""; };',
    '  }',
    '  String yieldValue(int selector, String yieldName, int yieldNumber) {',
    '    return switch (selector) { case 0 -> { yield yieldName; } default -> ""; };',
    '  }',
    '  boolean guard(boolean guardValue, Integer guardNumber) {',
    '    if (!guardValue) return true;',
    '    return false;',
    '  }',
    '  Report copy(Report report) { return report; }',
    '}', ''
  ].join('\n');
  let lsp;
  t.after(async()=>{
    await lsp?.close();
    const owned=await fs.realpath(root);
    assert.equal(path.dirname(owned),base);
    assert.match(path.basename(owned),/^rb-expected-proposals-/);
    await fs.rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:180});
  });
  await fs.mkdir(path.dirname(file),{recursive:true});
  await fs.writeFile(file,source,{flag:'wx'});
  await fs.writeFile(path.join(project,'pom.xml'),`<project xmlns="http://maven.apache.org/POM/4.0.0">
    <modelVersion>4.0.0</modelVersion><groupId>fixture</groupId><artifactId>spring-expected-proposals</artifactId><version>1.0</version>
    <properties><maven.compiler.release>25</maven.compiler.release></properties>
    <dependencies><dependency><groupId>org.springframework</groupId><artifactId>spring-context</artifactId><version>7.0.10</version></dependency></dependencies>
  </project>`,{flag:'wx'});
  const launch=resolveLaunch({javaHome,serverPath,storagePath:path.join(root,'jdt')});
  const settings=serverSettings([{name:'JavaSE-25',path:javaHome,default:true}]);
  lsp=new StdioLsp(launch);
  await lsp.request('initialize',{
    processId:process.pid,rootUri:projectUri,workspaceFolders:[{uri:projectUri,name:'spring-expected-proposals'}],
    capabilities:{workspace:{configuration:true,workspaceFolders:true},textDocument:{completion:{completionItem:{snippetSupport:true}}}},
    initializationOptions:{workspaceFolders:[projectUri],settings}
  },65000);
  lsp.notify('initialized',{});
  lsp.notify('workspace/didChangeConfiguration',{settings});
  lsp.notify('textDocument/didOpen',{textDocument:{uri,languageId:'java',version:1,text:source}});
  const command=(command,...args)=>lsp.request('workspace/executeCommand',{command,arguments:args},30000);
  const classpath=await until(async()=>{
    const projects=await command('java.project.getAll');
    if (!projects?.some(value=>!path.relative(fileURLToPath(value),project))) return;
    const result=await command('java.project.getClasspaths',projectUri,{scope:'runtime'});
    return result?.classpaths?.some(value=>/spring-context-7\.0\.10\.jar$/u.test(value)) ?
      result.classpaths.filter(value=>/\.jar$/iu.test(value)) : undefined;
  },65000);
  let buffer=source,lastProposals;
  const sourceUri={scheme:'file',fsPath:file,toString:()=>uri};
  const document={uri:sourceUri,languageId:'java',version:1,getText:()=>buffer};
  function change(text) {
    buffer=text;
    lsp.notify('textDocument/didChange',{textDocument:{uri,version:++document.version},contentChanges:[{text:buffer}]});
  }
  class Position {constructor(line,character){this.line=line;this.character=character;}}
  class Range {constructor(start,end){this.start=start;this.end=end;}}
  class Selection {constructor(anchor,active){this.anchor=anchor;this.active=active;}}
  document.positionAt=offset=>{
    const lines=buffer.slice(0,offset).split('\n');
    return new Position(lines.length-1,lines.at(-1).length);
  };
  document.offsetAt=position=>{
    const lines=buffer.split('\n');
    return lines.slice(0,position.line).reduce((length,line)=>length+line.length+1,0)+position.character;
  };
  document.validatePosition=position=>{
    const lines=buffer.split('\n'),line=Math.min(position.line,lines.length-1);
    return new Position(line,Math.min(position.character,lines[line].length));
  };
  const editor={document,async edit(callback) {
    callback({replace(range,value){
      const from=document.offsetAt(range.start),to=document.offsetAt(range.end);
      change(buffer.slice(0,from)+value+buffer.slice(to));
    }});
    return true;
  }};
  const contexts=new Map();
  let opened;
  const vscode={Position,Range,Selection,workspace:{getWorkspaceFolder:()=>({})},
    Uri:{parse:value=>({fsPath:fileURLToPath(value)})},
    commands:{async executeCommand(command,key,value) { if (command==='setContext') contexts.set(key,value); }},
    window:{activeTextEditor:editor,showTextDocument:async()=>editor,createQuickPick(){
      let accept,hide;
      return {selectedItems:[],items:[],onDidHide(callback){hide=callback;},
        onDidAccept(callback){accept=callback;},show(){opened=this;},hide(){hide();},dispose(){opened=undefined;},
        accept(item){this.selectedItems=[item];accept();}};
    }}};
  const state={state:'running',javaHome,runtimeIdentity:'spring-maven'};
  const projects=[{uri:projectUri}];
  const snapshots=[{uri,text:source,sha:'fixture-original'}];
  const java={getState:()=>state,async completionProposals(params) {
    lastProposals=await lsp.request('textDocument/completion',{...params,context:{triggerKind:1}},30000);
    return lastProposals;
  }};
  const service=createExpectedCompletion(vscode,{java,repeatPicker:true,assertReady(){},projects:async()=>({...state,projects}),
    findProject:()=>projects[0],classSources:async()=>snapshots,classpaths:async()=>classpath,
    assertUnchangedSourceSnapshots(){},operation:async(_title,work)=>work(),async compile(_state,_project,sources,inspection){
      const result=await analyzeJavaSources({javaHome,classpath,storagePath:root,sources,inspection});
      if (result.errors.length) throw Object.assign(Error(result.errors[0].message),{javaDiagnostics:result.errors});
      return {...result,classpathEntries:classpath};
    }});
  const specimens=[
    {original:'new java.util.ArrayList<>(7)',draft:'new ArrayL(7)',marker:'ArrayL',
      expected:'java.util.List<java.lang.String>',candidate:'constructor:java.util.ArrayList',value:'new java.util.ArrayList<>(7)'},
    {original:'new org.springframework.beans.factory.support.GenericBeanDefinition()',draft:'new GenericBeanD()',marker:'GenericBeanD',
      expected:'org.springframework.beans.factory.config.BeanDefinition',candidate:'constructor:org.springframework.beans.factory.support.GenericBeanDefinition',
      value:'new org.springframework.beans.factory.support.GenericBeanDefinition()'},
    {original:'chosen = new java.util.ArrayList<>()',draft:'chosen = new ',marker:'chosen = new ',
      expected:'java.util.List<java.lang.String>',candidate:'constructor:java.util.ArrayList',value:'chosen = new java.util.ArrayList<>()'},
    {original:'getEnvironment().getProperty("rb.key")',draft:'getEnvironment().getProp("rb.key")',marker:'getProp',
      expected:'java.lang.String',candidate:'method:getProperty',value:'getEnvironment().getProperty("rb.key")'},
    {original:'copy(report).description()',draft:'copy(report).des',marker:'copy(report).des',
      expected:'java.lang.String',candidate:'method:description',value:'copy(report).description()',excluded:'descriptionCount'}
  ];
  for (const sample of specimens) {
    const draft=source.replace(sample.original,sample.draft);
    change(draft);
    const offset=draft.indexOf(sample.marker)+sample.marker.length,position=document.positionAt(offset);
    editor.selection=new Selection(position,position);
    const report=await service.inspect({document,position});
    assert.equal(report.expectedType,sample.expected,sample.draft);
    assert.ok(report.candidates.some(item=>item.id===sample.candidate),
      JSON.stringify({sample,candidates:report.candidates,raw:(lastProposals?.items||lastProposals)?.slice(0,6)}));
    if (sample.excluded) {
      assert.ok((lastProposals?.items||lastProposals).some(item=>item.insertText===sample.excluded));
      assert.equal(report.candidates.some(item=>item.name===sample.excluded),false);
    }
    assert.equal((await service.apply(report,sample.candidate)).state,'applied');
    assert.equal(buffer,draft.replace(sample.draft,sample.value));
    assert.equal(await fs.readFile(file,'utf8'),source);
  }
  const draft=source.replace('return java.util.Optional.empty();','return emp;');
  change(draft);
  const point=document.positionAt(draft.indexOf('return emp;')+'return emp'.length);
  editor.selection=new Selection(point,point);
  const choosing=service.run();
  await until(()=>opened,30000);
  assert.equal(contexts.get(PICKER_CONTEXT),true);
  assert.equal(opened.title,'Complete java.util.Optional<java.lang.String>');
  assert.deepEqual(opened.items,[]);
  await service.repeat();
  assert.equal(opened.title,'Complete java.util.Optional<java.lang.String> · Static members');
  assert.deepEqual(opened.items.map(item=>item.label).sort(),['Optional.empty()','SpringExpected.emptyLabel']);
  opened.accept(opened.items.find(item=>item.label==='Optional.empty()'));
  assert.equal((await choosing).state,'applied');
  assert.equal(contexts.get(PICKER_CONTEXT),false);
  assert.equal(buffer,source);

  const knownFormat='java.lang.String.valueOf(quantity)';
  const partialFormat=source.replace(knownFormat,'valueO');
  change(partialFormat);
  const formatPoint=document.positionAt(partialFormat.indexOf('return valueO;')+'return valueO'.length);
  editor.selection=new Selection(formatPoint,formatPoint);
  const formatting=service.run();
  await until(()=>opened,30000);
  await service.repeat();
  const formats=opened.items.filter(item=>item.label==='String.valueOf(quantity)');
  assert.equal(formats.length,1);
  opened.accept(formats[0]);
  assert.equal((await formatting).state,'applied');
  assert.equal(buffer,source);

  const ambiguousFormat=source.replace('java.lang.String.valueOf(lions)','valueO');
  change(ambiguousFormat);
  const ambiguousPoint=document.positionAt(ambiguousFormat.indexOf('return valueO;')+'return valueO'.length);
  editor.selection=new Selection(ambiguousPoint,ambiguousPoint);
  const ambiguousReport=await service.inspect({document,position:ambiguousPoint});
  const ambiguousChoices=await service.expand(ambiguousReport);
  assert.equal(ambiguousChoices.some(item=>item.name==='valueOf'),false);

  const conversions=[
    ['java.util.Arrays.asList(beanDefinitions)','bean','reference-array-list','beanDefinitions'],
    ['((java.util.Collection<?>) pendingDefinitions).toArray(new org.springframework.beans.factory.config.BeanDefinition[0])',
      'pend','collection-array','pendingDefinitions'],
    ['new java.util.LinkedHashSet<>(submittedDefinitions)','subm','collection-set','submittedDefinitions'],
    ['java.util.Arrays.stream(rawCounts).boxed().collect(java.util.stream.Collectors.toList())','rawCo','primitive-array-list','rawCounts'],
    ['selectedCounts.stream().mapToInt(java.lang.Integer::intValue).toArray()','select','collection-primitive-array','selectedCounts']
  ];
  for (const [conversion,partial,action,variable] of conversions) {
    const start=source.indexOf('return '+conversion)+'return '.length;
    assert.ok(start>7);
    change(source.slice(0,start)+partial+source.slice(start+conversion.length));
    const point=document.positionAt(start+partial.length),id='conversion:'+action+':'+variable;
    editor.selection=new Selection(point,point);
    const choosing=service.run();
    await until(()=>opened,30000);
    try {
      assert.equal(opened.items.some(item=>item.id===id),false);
      await service.repeat();
      assert.ok(opened.title.endsWith(' · Collection conversions'),opened.title);
      const option=opened.items.find(item=>item.id===id);
      assert.ok(option,JSON.stringify(opened.items));
      assert.equal(opened.items.some(item=>item.id.endsWith(':beanCounts')),false);
      opened.accept(option);
      assert.equal((await choosing).state,'applied');
      assert.equal(buffer,source);
    } finally {
      opened?.hide();
    }
  }
  assert.equal(await fs.readFile(file,'utf8'),source);

  const nested=[
    ['test ? candidateName :','candidateName','candidate','conditional-branch','java.lang.String','fixture.SpringExpected#consume(java.lang.String)'],
    [': otherName;','otherName','other','conditional-branch','java.lang.String',''],
    ['case 0 -> arrowName;','arrowName','arrow','switch-result','java.lang.String',''],
    ['yield yieldName;','yieldName','yieldN','switch-result','java.lang.String',''],
    ['if (!guardValue)','guardValue','guard','boolean-condition','boolean','']
  ];
  for (const [context,name,partial,kind,type,call] of nested) {
    const start=source.indexOf(context)+context.indexOf(name);
    assert.ok(start>0);
    change(source.slice(0,start)+partial+source.slice(start+name.length));
    const report=await service.inspect({document,position:document.positionAt(start+partial.length)});
    assert.equal(report.context,kind,JSON.stringify(report));
    assert.equal(report.call,call);
    assert.equal(report.expectedType,type);
    assert.deepEqual(report.candidates.map(option=>option.name),[name]);
    assert.equal((await service.apply(report,name)).state,'applied');
    assert.equal(buffer,source);
  }
});
