'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {fileURLToPath,pathToFileURL}=require('node:url');
const {test}=require('node:test');
const {analyzeJavaSources}=require('../src/java/signature-compiler');
const {buildInlineDraft,verifyInlineDraft}=require('../src/java/inline-method');
const {resolveLaunch,serverSettings}=require('../src/java/runtime');
const {StdioLsp,until}=require('./helpers/stdio-lsp');
const {runJavaFixture}=require('./helpers/instance-inline-fixture');

const config=process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
test('Spring instance inlining preserves the receiver, argument effects, null timing and reference identity',{
  skip:!config,timeout:180000
},async t=>{
  const configuration=JSON.parse(await fs.readFile(config,'utf8'));
  const {javaHome,serverPath}=configuration.settings||configuration;
  const temp=await fs.realpath(os.tmpdir()),root=await fs.mkdtemp(path.join(temp,'rb-inline-evaluated-spring-'));
  const project=path.join(root,'project'),file=path.join(project,'src','main','java','fixture','SpringReceiverInline.java');
  const uri=pathToFileURL(file).href,projectUri=pathToFileURL(project).href;
  const numeric='pick(empty).calculate(step(1), step(2))';
  const reference='pick(false).retrieve(prepare(item))';
  const fresh='new VirtualChoice().read(3)';
  const negative='receiver.read(3)';
  const original=[
    'package fixture;',
    'import org.springframework.context.annotation.AnnotationConfigApplicationContext;',
    'import org.springframework.stereotype.Component;',
    'import org.springframework.beans.factory.config.BeanDefinition;',
    'import org.springframework.beans.factory.support.GenericBeanDefinition;',
    '@Component public final class SpringReceiverInline {',
    '  private static SpringReceiverInline current;',
    '  private static final StringBuilder trace = new StringBuilder();',
    '  private int offset = 10;',
    '  private BeanDefinition stored;',
    '  static SpringReceiverInline pick(boolean empty) { trace.append("R"); return empty ? null : current; }',
    '  static int step(int delta) { trace.append(delta); current.offset += delta; return delta; }',
    '  static BeanDefinition prepare(BeanDefinition value) { trace.append("P"); return value; }',
    '  public final int calculate(int first, int second) { return offset + first * 10 + second; }',
    '  public BeanDefinition retrieve(BeanDefinition fallback) { return stored == null ? fallback : stored; }',
    '  static int numeric(boolean empty) {',
    '    return '+numeric+';',
    '  }',
    '  static BeanDefinition reference(BeanDefinition item) {',
    '    var result = '+reference+';',
    '    return result;',
    '  }',
    '  static class VirtualChoice {',
    '    int read(int number) { return number + 1; }',
    '    static int fresh() { return '+fresh+'; }',
    '    static int unknown(VirtualChoice receiver) { return '+negative+'; }',
    '  }',
    '  static final class Override extends VirtualChoice { @java.lang.Override int read(int number) { return -number; } }',
    '  public static void main(String[] args) {',
    '    try (var context = new AnnotationConfigApplicationContext(SpringReceiverInline.class)) {',
    '      current = context.getBean(SpringReceiverInline.class);',
    '      int ordinary = numeric(false);',
    '      System.out.print(ordinary + ":" + trace + "|"); trace.setLength(0);',
    '      try { numeric(true); throw new AssertionError("null receiver was accepted"); }',
    '      catch (NullPointerException expected) { System.out.print(expected.getClass().getSimpleName() + ":" + trace + "|"); }',
    '      trace.setLength(0);',
    '      BeanDefinition definition = new GenericBeanDefinition();',
    '      System.out.print((reference(definition) == definition) + ":" + trace + "|");',
    '      System.out.print(VirtualChoice.fresh() + ":" + VirtualChoice.unknown(new Override()));',
    '    }',
    '  }',
    '}', ''
  ].join('\n');
  let lsp;
  t.after(async()=>{
    await lsp?.close();
    const owned=await fs.realpath(root);
    assert.equal(path.dirname(owned),temp);
    assert.match(path.basename(owned),/^rb-inline-evaluated-spring-/u);
    await fs.rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:180});
  });
  await fs.mkdir(path.dirname(file),{recursive:true});
  await fs.writeFile(file,original,{flag:'wx'});
  await fs.writeFile(path.join(project,'pom.xml'),[
    '<project xmlns="http://maven.apache.org/POM/4.0.0">',
    '<modelVersion>4.0.0</modelVersion><groupId>fixture</groupId><artifactId>spring-receiver-inline</artifactId><version>1</version>',
    '<properties><maven.compiler.release>25</maven.compiler.release></properties>',
    '<dependencies><dependency><groupId>org.springframework</groupId><artifactId>spring-context</artifactId><version>7.0.10</version></dependency></dependencies>',
    '</project>'
  ].join('\n'),{flag:'wx'});
  const settings=serverSettings([{name:'JavaSE-25',path:javaHome,default:true}]);
  lsp=new StdioLsp(resolveLaunch({javaHome,serverPath,storagePath:path.join(root,'jdt')}));
  await lsp.request('initialize',{
    processId:process.pid,rootUri:projectUri,workspaceFolders:[{uri:projectUri,name:'spring-receiver-inline'}],
    capabilities:{workspace:{configuration:true,workspaceFolders:true}},
    initializationOptions:{workspaceFolders:[projectUri],settings}
  },65000);
  lsp.notify('initialized',{});
  lsp.notify('workspace/didChangeConfiguration',{settings});
  lsp.notify('textDocument/didOpen',{textDocument:{uri,languageId:'java',version:1,text:original}});
  const command=(command,...args)=>lsp.request('workspace/executeCommand',{command,arguments:args},30000);
  const classpath=await until(async()=>{
    const projects=await command('java.project.getAll');
    if (!projects?.some(value=>!path.relative(fileURLToPath(value),project))) return;
    const result=await command('java.project.getClasspaths',projectUri,{scope:'runtime'});
    if (result?.classpaths?.some(value=>/spring-context-7\.0\.10\.jar$/u.test(value))) {
      return result.classpaths.filter(value=>/\.jar$/iu.test(value));
    }
  },65000);
  async function inspect(text,start,end,argumentCount=-1,receiverKind='static') {
    const report=await analyzeJavaSources({javaHome,classpath,sources:[{uri,text}],storagePath:root,
      inspection:{kind:'methodInline',uri,start,end,argumentCount,receiverKind}});
    assert.deepEqual(report.errors,[]);
    return report.methodInline;
  }
  const select=(source,marker)=>{
    const start=source.indexOf(marker);
    assert.ok(start>=0,marker);
    return inspect(source,start,start+marker.length);
  };
  let changed=original;
  for (const [marker,kind] of [[numeric,'evaluated'],[reference,'evaluated'],[fresh,'new']]) {
    const proof=await select(changed,marker);
    assert.equal(proof.receiver?.kind,kind,proof.error);
    const draft=buildInlineDraft(changed,proof);
    const checked=await inspect(draft.after,draft.start,draft.end,proof.arguments.length,kind);
    verifyInlineDraft(proof,draft,checked);
    if (marker===numeric) {
      assert.match(draft.after,/rbInlineReceiver\d+ = pick\(empty\);\n\s*int rbInlineArgument\d+ = step\(1\);\n\s*int rbInlineArgument\d+ = step\(2\);\n\s*java\.util\.Objects\.requireNonNull/u);
      const premature=draft.after.replace(
        /(\s+)(int rbInlineArgument\d+ = step\(2\);)\n(\s+)(java\.util\.Objects\.requireNonNull\(rbInlineReceiver\d+\);)/u,
        '$1$4\n$3$2');
      assert.notEqual(premature,draft.after);
      const rejected=await inspect(premature,draft.start,draft.end,proof.arguments.length,kind);
      assert.match(rejected.error,/argument|receiver/u);
    }
    if (marker===reference) assert.equal(proof.type,'org.springframework.beans.factory.config.BeanDefinition');
    changed=draft.after;
  }
  const untrustedDispatch=await select(changed,negative);
  assert.match(untrustedDispatch.error,/dispatch to an override/u);
  const expected={output:'25:R12|NullPointerException:R12|true:RP|4:-3'};
  for (const [directory,source] of [['before',original],['after',changed]]) {
    await fs.writeFile(file,source);
    assert.deepEqual(await runJavaFixture({javaHome,file,binaryDirectory:path.join(root,directory),
      className:'fixture.SpringReceiverInline',classpath}),expected);
  }
});
