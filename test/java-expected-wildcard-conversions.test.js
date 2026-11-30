'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {fileURLToPath,pathToFileURL} = require('node:url');
const {test} = require('node:test');
const {analyzeJavaSources} = require('../src/java/signature-compiler');
const {collectionProposalCandidates} = require('../src/java/expected-collection-completion');
const {verifyProposal} = require('../src/java/expected-completion-proposals');
const {resolveLaunch,serverSettings} = require('../src/java/runtime');
const {StdioLsp,until} = require('./helpers/stdio-lsp');
const {runJavaFixture} = require('./helpers/instance-inline-fixture');

const config = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const source = [
  'package fixture;',
  'import org.springframework.beans.factory.config.BeanDefinition;',
  'import org.springframework.beans.factory.support.GenericBeanDefinition;',
  'import org.springframework.context.annotation.*;',
  'import java.util.*;',
  '@Configuration(proxyBeanMethods = false)',
  'public class WildcardConversions {',
  '  Set<? extends BeanDefinition> upper(List<GenericBeanDefinition> upperBeans, List<String> upperNames) {',
  '    return new java.util.LinkedHashSet<>(upperBeans);',
  '  }',
  '  Set<? super GenericBeanDefinition> lower(List<BeanDefinition> lowerBeans, List<String> lowerNames) {',
  '    return new java.util.LinkedHashSet<>(lowerBeans);',
  '  }',
  '  BeanDefinition[] wider(List<? extends GenericBeanDefinition> widerBeans, List<? super GenericBeanDefinition> widerSink) {',
  '    return ((java.util.Collection<?>) widerBeans).toArray(new org.springframework.beans.factory.config.BeanDefinition[0]);',
  '  }',
  '  List<? extends Number> boxedBounds(int[] boundedCounts, boolean[] boundedFlags) {',
  '    return java.util.Arrays.stream(boundedCounts).boxed().collect(java.util.stream.Collectors.toList());',
  '  }',
  '  @Bean String evidence() {',
  '    var bean = new GenericBeanDefinition();',
  '    return upper(List.of(bean),List.of("no")).size() + ":" + lower(List.of(bean),List.of("no")).size() + ":" +',
  '      (wider(List.of(bean),List.of("no"))[0] == bean) + ":" + boxedBounds(new int[]{42},new boolean[]{true}).getFirst();',
  '  }',
  '  public static void main(String[] args) {',
  '    try (var context = new AnnotationConfigApplicationContext(WildcardConversions.class)) {',
  '      System.out.print(context.getBean("evidence", String.class));',
  '    }',
  '  }',
  '}', ''
].join('\n');

test('actual Spring Maven/JDT supplies wildcard collection bounds for verified conversion choices', {
  skip:!config,timeout:135000
},async t=>{
  const runtime=JSON.parse(await fs.readFile(config,'utf8'));
  const {javaHome,serverPath}=runtime.settings||runtime;
  const parent=await fs.realpath(os.tmpdir());
  const root=await fs.mkdtemp(path.join(parent,'rb-wildcard-conversions-'));
  const project=path.join(root,'project'),file=path.join(project,'src','main','java','fixture','WildcardConversions.java');
  const uri=pathToFileURL(file).href,projectUri=pathToFileURL(project).href;
  let lsp;
  t.after(async()=>{
    await lsp?.close();
    const owned=await fs.realpath(root);
    assert.equal(path.dirname(owned),parent);
    assert.match(path.basename(owned),/^rb-wildcard-conversions-/u);
    await fs.rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:180});
  });
  await fs.mkdir(path.dirname(file),{recursive:true});
  await fs.writeFile(file,source,{flag:'wx'});
  await fs.writeFile(path.join(project,'pom.xml'),[
    '<project xmlns="http://maven.apache.org/POM/4.0.0">',
    '<modelVersion>4.0.0</modelVersion><groupId>fixture</groupId><artifactId>spring-wildcard-completion</artifactId><version>1</version>',
    '<properties><maven.compiler.release>25</maven.compiler.release></properties>',
    '<dependencies><dependency><groupId>org.springframework</groupId><artifactId>spring-context</artifactId>',
    '<version>7.0.10</version></dependency></dependencies></project>'
  ].join('\n'),{flag:'wx'});
  const launch=resolveLaunch({javaHome,serverPath,storagePath:path.join(root,'engine')});
  lsp=new StdioLsp(launch);
  const settings=serverSettings([{name:'JavaSE-25',path:javaHome,default:true}]);
  await lsp.request('initialize',{
    processId:process.pid,rootUri:projectUri,workspaceFolders:[{uri:projectUri,name:'spring-wildcard-completion'}],
    capabilities:{workspace:{configuration:true,workspaceFolders:true}},
    initializationOptions:{workspaceFolders:[projectUri],settings}
  },65000);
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

  const specimens=[
    ['new java.util.LinkedHashSet<>(upperBeans)','upper','collection-set','upperBeans','upperNames'],
    ['new java.util.LinkedHashSet<>(lowerBeans)','lower','collection-set','lowerBeans','lowerNames'],
    ['((java.util.Collection<?>) widerBeans).toArray(new org.springframework.beans.factory.config.BeanDefinition[0])',
      'wider','collection-array','widerBeans','widerSink'],
    ['java.util.Arrays.stream(boundedCounts).boxed().collect(java.util.stream.Collectors.toList())',
      'bounded','primitive-array-list','boundedCounts','boundedFlags']
  ];
  const run=(text,start,value,stage)=>analyzeJavaSources({javaHome,classpath,storagePath:root,sources:[{uri,text}],
    inspection:{kind:'expectedCompletion',uri,start,end:start+value.length,stage}});
  for (let index=0;index<specimens.length;index+=2) {
    const batch=specimens.slice(index,index+2);
    await Promise.all(batch.map(async ([value,prefix,kind,name,decoy])=>{
      const start=source.indexOf(value);
      const placeholder='null',draft=source.slice(0,start)+placeholder+source.slice(start+value.length);
      const inspected=await run(draft,start,placeholder,'static-plan');
      assert.deepEqual(inspected.errors,[]);
      const choices=collectionProposalCandidates(inspected.expectedCompletion.collectionCandidates,{start,prefix});
      assert.deepEqual(choices.map(option=>option.source.name),[name],JSON.stringify({name,decoy,choices}));
      const [choice]=choices;
      assert.equal(choice.conversion,kind);
      assert.equal(choice.insert,value);
      const completed=draft.slice(0,start)+choice.insert+draft.slice(start+placeholder.length);
      const verified=await run(completed,start,choice.insert,'collection-verify');
      assert.deepEqual(verified.errors,[]);
      assert.ok(verifyProposal(inspected.expectedCompletion,choice,verified.expectedCompletion));
      assert.equal(completed,source);
    }));
  }
  assert.equal(await fs.readFile(file,'utf8'),source);
  const actual=await runJavaFixture({javaHome,file,binaryDirectory:path.join(root,'classes'),
    className:'fixture.WildcardConversions',classpath});
  assert.deepEqual(actual,{output:'1:1:true:42'});
  if (process.env.ROCKETBRAIN_EXPECTED_WILDCARD_RECEIPT) await fs.writeFile(process.env.ROCKETBRAIN_EXPECTED_WILDCARD_RECEIPT,
    JSON.stringify({project:'Spring Context 7.0.10 Maven',upperAndLowerBounds:true,widenedReferenceArray:true,
      boxedPrimitiveArray:true,allWrongCandidatesExcluded:true,actual:actual.output},null,2)+'\n');
});
