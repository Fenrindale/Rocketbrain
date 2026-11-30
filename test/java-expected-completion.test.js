'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath,pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { analyzeJavaSources } = require('../src/java/signature-compiler');
const { completionHole,substitute,readCompletion,verifyCompletion } = require('../src/java/expected-completion');
const { probeExpectedType } = require('../src/java/expected-completion-vscode');
const { resolveLaunch,serverSettings } = require('../src/java/runtime');
const { StdioLsp,until } = require('./helpers/stdio-lsp');
const { expectedCompletionFixture,springJdbcClasspath,executeExpectedFixture } = require('./helpers/expected-completion-fixture');

const javaConfig=process.env.ROCKETBRAIN_JAVA_TEST_CONFIG,classpathFile=process.env.ROCKETBRAIN_EXPECTED_COMPLETION_CLASSPATH;
const dbFiles=['mysql','mariadb'].map(engine=>[engine,process.env['ROCKETBRAIN_EXPECTED_COMPLETION_'+engine.toUpperCase()+'_CONFIG']]);
const read=async file=>JSON.parse(await fs.readFile(file,'utf8'));

test('Java completion targets one bounded token and checks the same overload and declaration on insertion',()=>{
  const text='Value<String> result = suitable;';
  const hole=completionHole(text,text.indexOf('suitable')+3);
  assert.equal(hole.prefix,'sui');
  assert.equal(substitute(text,hole,'null'),'Value<String> result = null;');
  assert.throws(()=>completionHole('return holder.',14),/standalone unfinished/u);
  assert.throws(()=>completionHole('return '+ 'a'.repeat(400),207),/standalone unfinished/u);
  assert.throws(()=>completionHole(String.raw`// x \u000a return`,5),/Unicode escapes/u);
  const candidate={name:'choice',type:'Value<String>',kind:'PARAMETER',declarationStart:12};
  const receipt={expectedType:candidate.type,context:'lambda',call:'Sample#select(java.util.List)'};
  assert.throws(()=>verifyCompletion(receipt,candidate,{...receipt,call:'Sample#select(java.util.Collection)',selected:candidate}),/enclosing overload/u);
  assert.throws(()=>verifyCompletion(receipt,candidate,{...receipt,selected:{...candidate,declarationStart:42}}),/declaration/u);
});

test('primitive probes only retry a type diagnostic at the owned completion hole',async()=>{
  const uri='file:///workspace/Expected.java',hole={start:30},calls=[];
  const error=Object.assign(Error('Could not convert the probe.'),{javaDiagnostics:[
    {uri,start:30,end:34,code:'compiler.err.prob.found.req'}
  ]});
  const proof=await probeExpectedType(async probe=>{
    calls.push(probe);
    if (probe!=='false') throw error;
    return 'boolean';
  },uri,hole,()=>{});
  assert.equal(proof,'boolean');
  assert.deepEqual(calls,['null','0','false']);
  await assert.rejects(probeExpectedType(async probe=>{
    assert.equal(probe,'null');
    throw Object.assign(Error('Unrelated source has errors.'),{javaDiagnostics:[{...error.javaDiagnostics[0],uri:'file:///other.java'}]});
  },uri,hole,()=>{}),/Unrelated source/u);
  const currentCall='Math.abs(partial)';
  const callError=Object.assign(Error('No numeric overload.'),{javaDiagnostics:[{
    uri,start:0,end:'Math.abs'.length,code:'compiler.err.cant.apply.symbols'
  }]});
  assert.equal(await probeExpectedType(async probe=>{
    if (probe==='null') throw callError;
    assert.equal(probe,'0');
    return 'int';
  },uri,{start:currentCall.indexOf('partial')},()=>{},undefined,currentCall),'int');
  const unrelatedCall='Math.abs(()); method(partial)';
  await assert.rejects(probeExpectedType(async probe=>{
    assert.equal(probe,'null');
    throw callError;
  },uri,{start:unrelatedCall.indexOf('partial')},()=>{},undefined,unrelatedCall),/No numeric overload/u);
});

async function configure(t,spring=false) {
  const {javaHome}=await read(javaConfig),namespace='fixture',name='ValueCompletion';
  const parent=await fs.realpath(os.tmpdir()),root=await fs.mkdtemp(path.join(parent,'rb-expected-completion-'));
  t.after(async()=>{
    assert.equal(await fs.realpath(root),root);
    assert.equal(path.dirname(root),parent);
    await fs.rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:200});
  });
  const sample=expectedCompletionFixture(namespace,name,{spring});
  const file=path.join(root,name+'.java'),uri=pathToFileURL(file).href;
  const analyze=(source,start,end,stage,classpath)=>analyzeJavaSources({javaHome,classpath,storagePath:root,sources:[{uri,text:source}],
    inspection:{kind:'expectedCompletion',uri,start,end,stage}});
  async function inspect(marker,original,prefix,classpath=[]) {
    const position=sample.source.indexOf(marker)+marker.lastIndexOf(original);
    assert.ok(position>=0);
    const draft=sample.source.slice(0,position)+prefix+sample.source.slice(position+original.length);
    const hole=completionHole(draft,position+prefix.length);
    const probe=await analyze(substitute(draft,hole,'null'),hole.start,hole.start+4,'plan',classpath);
    assert.deepEqual(probe.errors,[]);
    const report=readCompletion(probe.expectedCompletion,hole);
    const candidate=report.candidates.find(item=>item.name===original);
    assert.ok(candidate,JSON.stringify(report));
    const fixed=substitute(draft,hole,candidate.name);
    const checked=await analyze(fixed,hole.start,hole.start+candidate.name.length,'verify',classpath);
    assert.deepEqual(checked.errors,[]);
    verifyCompletion(report,candidate,checked.expectedCompletion);
    return {report,candidate,fixed};
  }
  async function run(text,options={}) {
    const binaryDirectory=await fs.mkdtemp(path.join(root,'classes-'));
    await fs.writeFile(file,text);
    return executeExpectedFixture({javaHome,file,binaryDirectory,className:namespace+'.'+name,...options});
  }
  return {sample,inspect,run,analyze};
}

test('Javac selects compatible generic locals in an unfinished Stream lambda and preserves the selected Java overload',{
  skip:!javaConfig,timeout:115000
},async t=>{
  const {sample,inspect,run,analyze}=await configure(t);
  const stream=await inspect(sample.marker,sample.value,sample.prefix);
  assert.equal(stream.report.expectedType,sample.type);
  assert.equal(stream.report.context,'lambda');
  assert.match(stream.report.call,/java\.util\.stream\.Stream#map/u);
  assert.deepEqual(stream.report.candidates.map(item=>item.name),['ticketReady']);
  assert.equal(stream.candidate.kind,'LOCAL_VARIABLE');
  const empty=await inspect(sample.marker,sample.value,'');
  assert.deepEqual(empty.report.candidates.map(item=>item.name),['ticketReady']);
  const overload=await inspect('return choose(rows,row -> stable);','stable','sta');
  assert.match(overload.report.call,/#choose\(java\.util\.List<T>,java\.util\.function\.Function<T,R>\)/u);
  assert.equal(overload.candidate.kind,'PARAMETER');
  for (const [marker,context] of [['Number> result = scores','initializer'],['{ return scores; }','return']]) {
    const result=await inspect(marker,'scores','score');
    assert.equal(result.report.context,context);
    assert.equal(result.report.expectedType,'java.util.List<? extends java.lang.Number>');
    assert.deepEqual(result.report.candidates.map(item=>item.name),['scores']);
  }
  const unsupported='class ValueCompletion { void m(int number) { var inferred = null; } }';
  const pos=unsupported.indexOf('null');
  const unknown=await analyze(unsupported,pos,pos+4,'plan',[]);
  assert.ok(unknown.errors.length>0);
  assert.deepEqual(await run(stream.fixed),{output:sample.output});
});

test('actual Spring Maven classpath from JDT provides generic and array expected types and compiles the selected expressions',{
  skip:!javaConfig,timeout:185000
},async t=>{
  const {javaHome,serverPath,debugBundlePath}=await read(javaConfig);
  const parent=await fs.realpath(os.tmpdir()),root=await fs.mkdtemp(path.join(parent,'rb-target-type-spring-'));
  let lsp;
  t.after(async()=>{
    await lsp?.close();
    const owned=await fs.realpath(root);
    assert.equal(path.dirname(owned),parent);
    assert.match(path.basename(owned),/^rb-target-type-spring-/);
    await fs.rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:180});
  });
  const project=path.join(root,'project'),file=path.join(project,'src','main','java','fixture','ExpectedInSpring.java');
  const uri=pathToFileURL(file).href,projectUri=pathToFileURL(project).href;
  const source=[
    'package fixture;',
    'import java.util.List;',
    'import java.util.function.Supplier;',
    'import org.springframework.beans.factory.config.BeanDefinition;',
    'import org.springframework.beans.factory.config.BeanDefinitionHolder;',
    'import org.springframework.beans.factory.support.GenericBeanDefinition;',
    'import org.springframework.context.annotation.*;',
    'import org.springframework.core.env.ConfigurableEnvironment;',
    '@Configuration(proxyBeanMethods = false)',
    'public class ExpectedInSpring {',
    '    @Bean String report(ConfigurableEnvironment environment) {',
    '        Integer countFallback = 16;',
    '        String countWrong = "wrong";',
    '        Integer result;',
    '        result = countFallback; // ASSIGNMENT',
    '        Integer property = environment.getProperty("rb.completion.missing", Integer.class, countFallback); // GENERIC_CALL',
    '        BeanDefinition beanCandidate = new GenericBeanDefinition();',
    '        String beanWrong = "wrong";',
    '        var holder = new BeanDefinitionHolder(beanCandidate, "typedBean"); // CONSTRUCTOR',
    '        String tagCandidate = "x";',
    '        int tagWrong = 1;',
    '        String[] tagValues = new String[]{tagCandidate}; // ARRAY_ELEMENT',
    '        String single = join("", tagValues); // VARARG_ARRAY',
    '        String doubleTag = join("", tagCandidate, tagValues[0]); // VARARG_ELEMENTS',
    '        Supplier<BeanDefinition> supplier = () -> { return beanCandidate; }; // BLOCK_LAMBDA',
    '        return holder.getBeanName() + ":" + property + ":" + result + single + doubleTag + ":" +',
    '            primitive(5, "not a number") + ":" + truth(true) + ":" + (supplier.get() != null);',
    '    }',
    '    static int primitive(int integerNumber, String integerText) {',
    '        int observed = java.lang.Math.abs(integerNumber); // PRIMITIVE_METHOD',
    '        return observed;',
    '    }',
    '    static boolean truth(boolean flagCandidate) { return flagCandidate; } // BOOLEAN_RETURN',
    '    static String join(String leader, String... tails) { return leader + String.join("", tails); }',
    '    public static void main(String[] args) {',
    '        try (var context = new AnnotationConfigApplicationContext(ExpectedInSpring.class)) {',
    '            System.out.print(context.getBean("report", String.class));',
    '        }',
    '    }',
    '}', ''
  ].join('\n');
  await fs.mkdir(path.dirname(file),{recursive:true});
  await fs.writeFile(file,source,{flag:'wx'});
  await fs.writeFile(path.join(project,'pom.xml'),`<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>fixture</groupId><artifactId>jdt-spring-expected-type</artifactId><version>1.0</version>
  <properties><maven.compiler.release>25</maven.compiler.release></properties>
  <dependencies><dependency><groupId>org.springframework</groupId><artifactId>spring-context</artifactId><version>7.0.10</version></dependency></dependencies>
</project>`,{flag:'wx'});
  const launch=resolveLaunch({javaHome,serverPath,debugBundlePath,storagePath:path.join(root,'jdt')});
  const settings=serverSettings([{name:'JavaSE-25',path:javaHome,default:true}]);
  lsp=new StdioLsp(launch);
  const command=(name,...args)=>lsp.request('workspace/executeCommand',{command:name,arguments:args},40000);
  await lsp.request('initialize',{processId:process.pid,rootUri:projectUri,workspaceFolders:[{uri:projectUri,name:'spring-completion'}],
    capabilities:{workspace:{configuration:true,workspaceFolders:true}},initializationOptions:{bundles:launch.bundles,
      workspaceFolders:[projectUri],settings}},85000);
  lsp.notify('initialized',{});
  lsp.notify('workspace/didChangeConfiguration',{settings});
  lsp.notify('textDocument/didOpen',{textDocument:{uri,text:source,languageId:'java',version:1}});
  const classpath=await until(async()=>{
    const imported=await command('java.project.getAll');
    if (!imported?.some(value=>path.relative(fileURLToPath(value),project)==='')) return;
    const paths=await command('java.project.getClasspaths',projectUri,{scope:'runtime'});
    return paths?.classpaths?.some(value=>/spring-context-7\.0\.10\.jar$/u.test(value)) ?
      paths.classpaths.filter(value=>/\.jar$/iu.test(value)) : undefined;
  },75000);
  assert.ok(classpath.some(value=>/spring-beans-7\.0\.10\.jar$/u.test(value)));
  assert.ok(classpath.some(value=>/spring-core-7\.0\.10\.jar$/u.test(value)));

  async function at(marker,original,prefix) {
    const line=source.split('\n').find(value=>value.endsWith('// '+marker));
    assert.ok(line?.includes(original),marker);
    const index=source.indexOf(line)+line.lastIndexOf(original);
    const draft=source.slice(0,index)+prefix+source.slice(index+original.length);
    const hole=completionHole(draft,index+prefix.length);
    const analyze=async (value,stage)=>{
      const evidence=await analyzeJavaSources({javaHome,classpath,storagePath:root,sources:[{uri,text:substitute(draft,hole,value)}],
        inspection:{kind:'expectedCompletion',uri,start:hole.start,end:hole.start+value.length,stage}});
      if (evidence.errors.length) throw Object.assign(Error(evidence.errors[0].message),{javaDiagnostics:evidence.errors});
      return evidence.expectedCompletion;
    };
    const report=readCompletion(await probeExpectedType(analyze,uri,hole,()=>{},undefined,draft),hole);
    const candidate=report.candidates.find(value=>value.name===original);
    assert.ok(candidate,JSON.stringify(report));
    verifyCompletion(report,candidate,await analyze(candidate.name,'verify'));
    return report;
  }
  const assignment=await at('ASSIGNMENT','countFallback','count');
  assert.equal(assignment.context,'assignment');
  assert.equal(assignment.expectedType,'java.lang.Integer');
  assert.deepEqual(assignment.candidates.map(item=>item.name),['countFallback']);
  const argument=await at('GENERIC_CALL','countFallback','count');
  assert.equal(argument.context,'argument');
  assert.equal(argument.expectedType,'java.lang.Integer');
  assert.match(argument.call,/#getProperty/u);
  assert.deepEqual(argument.candidates.map(item=>item.name),['countFallback']);
  const ctor=await at('CONSTRUCTOR','beanCandidate','bean');
  assert.equal(ctor.context,'constructor-argument');
  assert.equal(ctor.expectedType,'org.springframework.beans.factory.config.BeanDefinition');
  assert.match(ctor.call,/BeanDefinitionHolder#/u);
  const item=await at('ARRAY_ELEMENT','tagCandidate','tag');
  assert.equal(item.context,'array-element');
  assert.deepEqual(item.candidates.map(value=>value.name),['tagCandidate']);
  const aggregate=await at('VARARG_ARRAY','tagValues','tag');
  assert.equal(aggregate.expectedType,'java.lang.String[] or java.lang.String');
  assert.deepEqual(aggregate.candidates.map(value=>value.name),['tagCandidate','tagValues']);
  const element=await at('VARARG_ELEMENTS','tagCandidate','tag');
  assert.equal(element.expectedType,'java.lang.String');
  assert.deepEqual(element.candidates.map(value=>value.name),['tagCandidate']);
  const block=await at('BLOCK_LAMBDA','beanCandidate','bean');
  assert.equal(block.context,'lambda');
  assert.equal(block.expectedType,ctor.expectedType);
  const primitive=await at('PRIMITIVE_METHOD','integerNumber','integer');
  assert.equal(primitive.expectedType,'int');
  assert.match(primitive.call,/java\.lang\.Math#abs\(int\)/u);
  assert.equal((await at('BOOLEAN_RETURN','flagCandidate','flag')).expectedType,'boolean');

  const bytecode=await fs.mkdtemp(path.join(root,'classes-'));
  const result=await executeExpectedFixture({javaHome,file,binaryDirectory:bytecode,className:'fixture.ExpectedInSpring',classpath});
  assert.match(result.output,/typedBean:16:16xxx:5:true:true/u);
});

test('actual Spring JDBC reads both owned database engines in the Java program completed by its generic expected type',{
  skip:!javaConfig||!classpathFile||!dbFiles.every(([,file])=>file),timeout:120000
},async t=>{
  const {sample,inspect,run}=await configure(t,true),results=[];
  for (const [engine,configFile] of dbFiles) {
    const classpath=await springJdbcClasspath(classpathFile,engine),config=await read(configFile);
    const result=await inspect(sample.marker,sample.value,sample.prefix,classpath);
    assert.equal(result.report.expectedType,sample.type);
    assert.equal(result.candidate.name,'ticketReady');
    const observed=await run(result.fixed,{engine,config,classpath});
    assert.equal(observed.output,sample.output);
    results.push(observed);
  }
  if (process.env.ROCKETBRAIN_EXPECTED_COMPLETION_RECEIPT) await fs.writeFile(process.env.ROCKETBRAIN_EXPECTED_COMPLETION_RECEIPT,
    JSON.stringify({jdk:'Temurin 25.0.5+8',springJdbc:'7.0.10',expectedType:sample.type,selected:sample.value,results})+'\n');
});
