'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {fileURLToPath,pathToFileURL}=require('node:url');
const {test}=require('node:test');
const {analyzeJavaSources}=require('../src/java/signature-compiler');
const {buildInlineDraft,verifyInlineDraft}=require('../src/java/inline-method');
const {buildConstructorInline,verifyConstructorInline}=require('../src/java/inline-constructor');
const {resolveLaunch,serverSettings}=require('../src/java/runtime');
const {StdioLsp,until}=require('./helpers/stdio-lsp');
const {runJavaFixture}=require('./helpers/instance-inline-fixture');

const config=process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
test('Spring inline calls preserve receiver, null timing, reference identity and constructor overloads',{
  skip:!config,timeout:220000
},async t=>{
  const configuration=JSON.parse(await fs.readFile(config,'utf8'));
  const {javaHome,serverPath}=configuration.settings||configuration;
  const temp=await fs.realpath(os.tmpdir()),root=await fs.mkdtemp(path.join(temp,'rb-inline-evaluated-spring-'));
  const project=path.join(root,'project'),file=path.join(project,'src','main','java','fixture','SpringReceiverInline.java');
  const uri=pathToFileURL(file).href,projectUri=pathToFileURL(project).href;
  const seedFile=path.join(path.dirname(file),'ConstructorDefaults.java'),seedUri=pathToFileURL(seedFile).href;
  const seedSource=[
    'package fixture;',
    'final class ConstructorDefaults {',
    '  private final String value;',
    '  final int bias = 5 + (int)System.currentTimeMillis() * 0;',
    '  int withBias(int x) { return bias + x * 2; }',
    '  static int externalStatic(int x) { return x * 2; }',
    '  ConstructorDefaults(int first, int last) { this(first, "default", last); }',
    '  ConstructorDefaults() { this(7, "empty", -1); }',
    '  ConstructorDefaults(int first, String label, int last) { value = first + ":" + label + ":" + last; }',
    '  ConstructorDefaults(long first, String label, int last) { value = "wrong overload"; }',
    '  String value() { return value; }',
    '}', ''
  ].join('\n');
  const numeric='pick(empty).calculate(step(1), step(2))';
  const reference='pick(false).retrieve(prepare(item))';
  const fresh='new VirtualChoice().read(3)';
  const negative='receiver.read(3)';
  const defaults='new ConstructorDefaults(step(3), step(4))';
  const withoutArguments='new ConstructorDefaults()';
  const crossFile='receiver.withBias(step(5))';
  const externalStatic='ConstructorDefaults.externalStatic(step(6))';
  const reordered='new Reordered(step(1), step(2))';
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
    '  static final class Reordered {',
    '    Reordered(int first, int second) { this(second, "reordered", first); }',
    '    Reordered(int first, String label, int second) {}',
    '  }',
    '  static Reordered refuse() { return '+reordered+'; }',
    '  static ConstructorDefaults defaults() { return '+defaults+'; }',
    '  static ConstructorDefaults fallback() { return '+withoutArguments+'; }',
    '  static int crossFile(ConstructorDefaults receiver) { return '+crossFile+'; }',
    '  static int guardedStatic() { return '+externalStatic+'; }',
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
    '      trace.setLength(0);',
    '      var value = defaults();',
    '      System.out.print(VirtualChoice.fresh() + ":" + VirtualChoice.unknown(new Override()) + "|" +',
    '        value.value() + ":" + trace + "|" + fallback().value());',
    '      trace.setLength(0);',
    '      System.out.print("|" + crossFile(value) + ":" + trace);',
    '      trace.setLength(0);',
    '      try { crossFile(null); throw new AssertionError("null receiver accepted"); }',
    '      catch (NullPointerException expected) { System.out.print("|null:" + trace); }',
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
  await fs.writeFile(seedFile,seedSource,{flag:'wx'});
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
    const report=await analyzeJavaSources({javaHome,classpath,sources:[{uri,text},{uri:seedUri,text:seedSource}],storagePath:root,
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
  for (const [marker,kind] of [[numeric,'evaluated'],[reference,'evaluated'],[fresh,'new'],[crossFile,'evaluated']]) {
    const proof=await select(changed,marker);
    assert.equal(proof.receiver?.kind,kind,proof.error);
    if (marker===crossFile) assert.equal(path.relative(fileURLToPath(proof.bodyUri),seedFile),'');
    const draft=buildInlineDraft(changed,proof,marker===crossFile?seedSource:changed);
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
  assert.match((await select(changed,externalStatic)).error,/class initialization/u);
  const untrustedDispatch=await select(changed,negative);
  assert.match(untrustedDispatch.error,/dispatch to an override/u);
  const inspectConstructor=async(text,start,end,stage)=>{
    const report=await analyzeJavaSources({javaHome,classpath,sources:[{uri,text},{uri:seedUri,text:seedSource}],storagePath:root,
      inspection:{kind:'constructorInline',uri,start,end,stage}});
    assert.deepEqual(report.errors,[]);
    return report.constructorInline;
  };
  for (const [marker,spelling] of [[defaults,'new ConstructorDefaults(((int)(step(3))), "default", ((int)(step(4))))'],
    [withoutArguments,'new ConstructorDefaults(7, "empty", -1)']]) {
    const start=changed.indexOf(marker);
    const proof=await inspectConstructor(changed,start,start+marker.length,'plan');
    assert.ok(proof.target?.endsWith('#<init>(int,java.lang.String,int)'),JSON.stringify(proof));
    const transformed=buildConstructorInline(changed,proof);
    assert.equal(transformed.after.slice(transformed.start,transformed.end),spelling);
    const verified=await inspectConstructor(transformed.after,transformed.start,transformed.end,'verify');
    verifyConstructorInline(proof,verified);
    assert.throws(()=>verifyConstructorInline(proof,{...verified,key:proof.key}),/overload/u);
    changed=transformed.after;
  }
  const rejection=changed.indexOf(reordered);
  assert.match((await inspectConstructor(changed,rejection,rejection+reordered.length,'plan')).error,/original order/u);
  const expected={output:'25:R12|NullPointerException:R12|true:RP|4:-3|3:default:4:34|7:empty:-1|15:5|null:5'};
  for (const [directory,source] of [['before',original],['after',changed]]) {
    await fs.writeFile(file,source);
    assert.deepEqual(await runJavaFixture({javaHome,file,files:[file,seedFile],binaryDirectory:path.join(root,directory),
      className:'fixture.SpringReceiverInline',classpath}),expected);
  }
});
