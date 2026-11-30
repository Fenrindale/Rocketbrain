'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {fileURLToPath,pathToFileURL}=require('node:url');
const {test}=require('node:test');
const {analyzeJavaSources}=require('../src/java/signature-compiler');
const {buildVariableInline,verifyLocalInline}=require('../src/java/inline-local');
const {resolveLaunch,serverSettings}=require('../src/java/runtime');
const {execute}=require('../src/java/testing/provision');
const {StdioLsp,until}=require('./helpers/stdio-lsp');

const config=process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
test('inline a Spring pattern and constant reads with real project bindings and identical runtime behavior',{
  skip:!config,timeout:200000
},async t=>{
  const runtime=JSON.parse(await fs.readFile(config,'utf8'));
  const {javaHome,serverPath}=runtime.settings||runtime;
  const temp=await fs.realpath(os.tmpdir());
  const owned=await fs.mkdtemp(path.join(temp,'rb-variable-inline-'));
  const project=path.join(owned,'project'),filename='SpringInline.java';
  const input=path.join(project,'src','main','java','fixture',filename);
  const uri=pathToFileURL(input).href,rootUri=pathToFileURL(project).href;
  const original=[
    'package fixture;',
    'import org.springframework.context.ApplicationContext;',
    'import org.springframework.context.annotation.*;',
    '@Configuration(proxyBeanMethods=false)',
    'public class SpringInline {',
    '  static int initialized, evaluated;',
    '  static class Keys {',
    '    static { initialized++; }',
    '    static final String KEY = "rb" + "-key";',
    '    static final char LETTER = 65;',
    '    static final float NEGATIVE_ZERO = -0.0f;',
    '    static final Integer BOX = 42;',
    '  }',
    '  static Keys receiver() { evaluated++; return null; }',
    '  @Bean("rb-key") String value() { return "alive"; }',
    '  static String resolve(Object input) {',
    '    if (input instanceof ApplicationContext context && context.containsBean(Keys.KEY))',
    '      return context.getBean(Keys.KEY, String.class);',
    '    return "missing";',
    '  }',
    '  static String receiverRead() { return receiver().KEY; }',
    '  static String changed(Object input) {',
    '    if (input instanceof String stable) { input = new Object(); return stable; }',
    '    return "";',
    '  }',
    '  static String unstable(Object input) {',
    '    if (java.util.Objects.requireNonNull(input) instanceof String capture) { return capture; }',
    '    return "";',
    '  }',
    '  static boolean identity() { return Keys.KEY == "rb-key"; }',
    '  static int bits() { return Float.floatToIntBits(Keys.NEGATIVE_ZERO); }',
    '  static char letter() { return Keys.LETTER; }',
    '  static int boxed() { return Keys.BOX; }',
    '  public static void main(String[] args) {',
    '    try (var context = new AnnotationConfigApplicationContext(SpringInline.class)) {',
    '      System.out.print(resolve(context) + ":" + resolve(null) + ":" + receiverRead() + ":" +',
    '        initialized + ":" + evaluated + ":" + identity() + ":" + bits() + ":" + letter());',
    '    }',
    '  }',
    '}', ''
  ].join('\n');
  let lsp;
  t.after(async()=>{
    await lsp?.close();
    const real=await fs.realpath(owned);
    assert.equal(path.dirname(real),temp);
    assert.match(path.basename(real),/^rb-variable-inline-/u);
    await fs.rm(real,{recursive:true,force:true,maxRetries:8,retryDelay:200});
  });
  await fs.mkdir(path.dirname(input),{recursive:true});
  await fs.writeFile(input,original,{flag:'wx'});
  await fs.writeFile(path.join(project,'pom.xml'),[
    '<project xmlns="http://maven.apache.org/POM/4.0.0">',
    '<modelVersion>4.0.0</modelVersion><groupId>fixture</groupId><artifactId>spring-inline</artifactId><version>1</version>',
    '<properties><maven.compiler.release>25</maven.compiler.release></properties>',
    '<dependencies><dependency><groupId>org.springframework</groupId><artifactId>spring-context</artifactId><version>7.0.10</version></dependency></dependencies>',
    '</project>'
  ].join('\n'),{flag:'wx'});
  const settings=serverSettings([{name:'JavaSE-25',path:javaHome,default:true}]);
  lsp=new StdioLsp(resolveLaunch({javaHome,serverPath,storagePath:path.join(owned,'jdt')}));
  await lsp.request('initialize',{
    processId:process.pid,rootUri,workspaceFolders:[{uri:rootUri,name:'spring-inline'}],
    capabilities:{workspace:{configuration:true,workspaceFolders:true}},
    initializationOptions:{workspaceFolders:[rootUri],settings}
  },65000);
  lsp.notify('initialized',{});
  lsp.notify('workspace/didChangeConfiguration',{settings});
  lsp.notify('textDocument/didOpen',{textDocument:{uri,languageId:'java',version:1,text:original}});
  const command=(command,...args)=>lsp.request('workspace/executeCommand',{command,arguments:args},30000);
  const classpath=await until(async()=>{
    const projects=await command('java.project.getAll');
    if (!projects?.some(value=>!path.relative(fileURLToPath(value),project))) return;
    const result=await command('java.project.getClasspaths',rootUri,{scope:'runtime'});
    if (result?.classpaths?.some(value=>/spring-context-7\.0\.10\.jar$/u.test(value))) {
      return result.classpaths.filter(value=>/\.jar$/iu.test(value));
    }
  },65000);
  const inspect=async(text,params)=>{
    const report=await analyzeJavaSources({javaHome,sources:[{uri,text}],storagePath:owned,classpath,
      inspection:{kind:'localInline',uri,...params}});
    assert.deepEqual(report.errors,[]);
    return report.localInline;
  };
  const plan=(text,before,name)=>{
    const anchor=text.indexOf(before);
    assert.ok(anchor>=0,before);
    const start=text.indexOf(name,anchor);
    return inspect(text,{mode:'plan',start,end:start+name.length});
  };
  const draft=async(text,proof)=>{
    const change=buildVariableInline(text,proof);
    verifyLocalInline(proof,change,await inspect(change.after,{mode:'verify',ranges:change.ranges}));
    return change.after;
  };

  const field=await plan(original,'context.containsBean(Keys.','KEY');
  assert.equal(field.selectedIndex,0,field.error);
  assert.equal(field.uses.length,3);
  assert.ok(field.uses.every(use=>use.spelling==='Keys.KEY'));
  const justSelected=await draft(original,{...field,uses:[field.uses[field.selectedIndex]]});
  assert.match(justSelected,/containsBean\(\(\(java\.lang\.String\)\("rb-key"\)\)\)/u);
  assert.match(justSelected,/getBean\(Keys.KEY,/u);
  const all=await draft(original,field);
  assert.match(all,/static final String KEY = "rb" \+ "-key";/u);
  assert.match(all,/return receiver\(\)\.KEY;/u);
  assert.doesNotMatch(all,/Keys\.KEY/u);
  assert.match((await plan(original,'return receiver().','KEY')).error,/evaluated instance receiver/u);
  assert.match((await plan(original,'return Keys.BOX','BOX')).error,/compile-time constants/u);

  const pattern=await plan(all,'input instanceof ApplicationContext ','context');
  assert.equal(pattern.variant,'pattern',pattern.error);
  assert.equal(pattern.uses.length,2);
  const casts=await draft(all,pattern);
  assert.match(casts,/instanceof ApplicationContext &&/u);
  assert.equal((casts.match(/\(\(org\.springframework\.context\.ApplicationContext\)\(input\)\)/gu)||[]).length,2);
  assert.match((await plan(original,'return stable','stable')).error,/stable local variable or parameter/u);
  assert.match((await plan(original,'return capture','capture')).error,/stable local variable or parameter/u);

  const floats=await draft(casts,await plan(casts,'Float.floatToIntBits(Keys.','NEGATIVE_ZERO'));
  const chars=await draft(floats,await plan(floats,'return Keys.LETTER','LETTER'));
  assert.match(chars,/-0x0\.0p0f/u);
  assert.match(chars,/\(char\)65/u);
  const binary=name=>path.join(javaHome,'bin',name+(process.platform==='win32'?'.exe':''));
  for (const [index,text] of [original,justSelected,chars].entries()) {
    const directory=path.join(owned,'run-'+index),file=path.join(directory,filename);
    await fs.mkdir(directory);
    await fs.writeFile(file,text,{flag:'wx'});
    const compiled=await execute(binary('javac'),['-encoding','UTF-8','-proc:none','-cp',classpath.join(path.delimiter),'-d',directory,file]);
    assert.equal(compiled.code,0,compiled.output);
    const output=await execute(binary('java'),['-cp',[directory,...classpath].join(path.delimiter),'fixture.SpringInline']);
    assert.equal(output.code,0,output.output);
    assert.equal(output.output,'alive:missing:rb-key:0:1:true:-2147483648:A');
  }
});
