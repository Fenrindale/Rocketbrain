'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{spawnSync}=require('node:child_process');
const {analyzeJavaSources,inspectCompilerJar,snapshotClasspath,sanitizeCompilerJar,crc32}=require('../src/java/signature-compiler');
const {examineJdbcDriver}=require('../src/db/jdbc');
const {inspectSemanticFamily,verifySemanticChange}=require('../src/java/change-signature');
const base=path.resolve('test-output/'+(process.env.ROCKETBRAIN_TEST_REPORT_PREFIX||'v0.20')+'-signature-compiler-unit');fs.mkdirSync(base,{recursive:true});
function folder(){return fs.mkdtempSync(path.join(base,'case-'));}
function jar(file,entries){const locals=[],central=[];let position=0;for(const [name,value]of entries){const data=Buffer.isBuffer(value)?value:Buffer.from(value),encoded=Buffer.from(name),crc=crc32(data),local=Buffer.alloc(30),record=Buffer.alloc(46);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(encoded.length,26);record.writeUInt32LE(0x02014b50);record.writeUInt16LE(20,4);record.writeUInt16LE(20,6);record.writeUInt16LE(0x800,8);record.writeUInt32LE(crc,16);record.writeUInt32LE(data.length,20);record.writeUInt32LE(data.length,24);record.writeUInt16LE(encoded.length,28);record.writeUInt32LE(position,42);locals.push(local,encoded,data);central.push(record,encoded);position+=30+encoded.length+data.length;}const records=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(records.length,12);end.writeUInt32LE(position,16);fs.writeFileSync(file,Buffer.concat([...locals,records,end]));}
test('compiler JAR guards reject plugin services, duplicate names and path traversal',async()=>{for(const entries of [[['META-INF/services/com.sun.source.util.Plugin','Probe']],[['META-INF/versions/9/META-INF/services/com.sun.source.util.Plugin','Probe']],[['x.class','x'],['x.class','y']],[['../x.class','x']]]){const file=path.join(folder(),'bad.jar');jar(file,entries);await assert.rejects(inspectCompilerJar(file),/plugin|duplicate|unsafe|invalid/i);}});
test('JDBC approval keeps exact case-sensitive Java classes and rejects unsafe archive aliases', async () => {
 const file=path.join(folder(),'driver.jar');
 const primary=['com/demo/Driver.class','driver'];
 const classes=[['com/demo/Date.class','lower'],['com/demo/DATE.class','upper']];
 jar(file,[primary,...classes,['META-INF/MANIFEST.MF','Manifest-Version: 1.0\r\nClass-Path: oraclepki.jar\r\n\r\n']]);
 const approved=await examineJdbcDriver(file,'com.demo.Driver');
 assert.equal(approved.driverClass,'com.demo.Driver');
 assert.deepEqual(approved.libraries,[]);
 await assert.rejects(inspectCompilerJar(file),/duplicate/);
 for(const conflicts of [
  [primary],
  [['config/Example.properties','first'],['config/example.properties','second']],
  [['com/demo/DATE.class','class'],['com/demo/Date.CLASS','ambiguous resource']],
  [['../elsewhere.class','traversal']],
  [['com\\demo\\Path.class','backslash']]
 ]){
  jar(file,[primary,...conflicts]);
  await assert.rejects(examineJdbcDriver(file,'com.demo.Driver'),{code:'ROCKETBRAIN_JDBC_JAR'});
 }
 jar(file,[primary]);
 const linked=fs.readFileSync(file);
 const directory=linked.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]));
 linked.writeUInt32LE(0xa0000000,directory+38);
 fs.writeFileSync(file,linked);
 await assert.rejects(examineJdbcDriver(file,'com.demo.Driver'),{code:'ROCKETBRAIN_JDBC_JAR'});
});
test('compiler-only JAR sanitation removes indirect paths and preserves Multi-Release and CRC guards',async()=>{const root=folder(),file=path.join(root,'source.jar'),out=path.join(root,'compiler.jar');jar(file,[['META-INF/INDEX.LIST','JarIndex-Version: 1.0\n\nother.jar\nx\n'],['META-INF/MANIFEST.MF','Manifest-Version: 1.0\r\nMulti-Release: true\r\nClass-Path: other.jar\r\n continuation.jar\r\n\r\n'],['x.class',Buffer.from([1,2,3])]]);assert.equal((await inspectCompilerJar(file)).sanitized,true);await sanitizeCompilerJar(file,out);assert.equal((await inspectCompilerJar(out)).sanitized,false);assert.ok(fs.readFileSync(out).includes(Buffer.from('Multi-Release: true')));assert.ok(!fs.readFileSync(out).includes(Buffer.from('other.jar')));const bad=path.join(root,'crc.jar');jar(bad,[['x.class','abc']]);const bytes=fs.readFileSync(bad);bytes[37]^=1;fs.writeFileSync(bad,bytes);await assert.rejects(sanitizeCompilerJar(bad,path.join(root,'bad-copy.jar')),/CRC/);});
const enabled=!!process.env.ROCKETBRAIN_JAVA_SIGNATURE_COMPILER_TEST;
test('larger bounded framework manifests retain compiler classpath sanitization', async () => {
 const dir=folder(),file=path.join(dir,'osgi.jar'),sanitized=path.join(dir,'sanitized.jar');
 const headers=Array.from({length:2100},(_,i)=>'X-Export-'+i+': org.example.framework.java.binding.package\r\n').join('');
 jar(file,[['META-INF/MANIFEST.MF','Manifest-Version: 1.0\r\n'+headers+'Class-Path: another.jar\r\n\r\n']]);
 await assert.rejects(inspectCompilerJar(file),/manifest exceeds/);
 assert.equal((await inspectCompilerJar(file,256*1024)).sanitized,true);
 await sanitizeCompilerJar(file,sanitized);
 assert.equal((await inspectCompilerJar(sanitized,256*1024)).sanitized,false);
 await assert.rejects(inspectCompilerJar(file,256*1024+1),/Invalid compiler JAR manifest limit/);
});
test('large signed-entry manifests keep the main header limit and indirect-path guard', async () => {
 const dir=folder(),file=path.join(dir,'signed-entries.jar');
 const entries=Array.from({length:9500},(_,index)=>`Name: org/example/Class${index}.class\r\nSHA-256-Digest: ${'A'.repeat(43)}=\r\n\r\n`).join('');
 assert.ok(Buffer.byteLength(entries)>256*1024);
 jar(file,[['META-INF/MANIFEST.MF','Manifest-Version: 1.0\r\nMulti-Release: true\r\n\r\n'+entries]]);
 assert.deepEqual(await inspectCompilerJar(file),{sanitized:false});
 jar(file,[['META-INF/MANIFEST.MF','Manifest-Version: 1.0\r\nClass-Path: another.jar\r\n second.jar\r\n\r\n'+entries]]);
 assert.deepEqual(await inspectCompilerJar(file),{sanitized:true});
});
test('actual compiler uses explicit source mode with a long helper path and a shorter process directory',{skip:!enabled,timeout:120000},async()=>{
 const config=JSON.parse(fs.readFileSync(process.env.ROCKETBRAIN_JAVA_TEST_CONFIG||'test-output/v0.4-java-host-runtime.json')),root=folder();assert.ok(root.length<215,'The owned fixture must allow a process working directory below260 characters.');let storage=root;while(storage.length<215)storage=path.join(storage,'x'.repeat(Math.max(1,Math.min(70,215-storage.length-1))));fs.mkdirSync(storage,{recursive:true});const anticipatedFolder=path.join(storage,'inspection-XXXXXX'),anticipatedHelper=path.join(anticipatedFolder,'rocketbrain','signature','SignatureInspector.java');assert.ok(anticipatedFolder.length<260);assert.ok(anticipatedHelper.length>260);
 const source={uri:pathToFileURL(path.join(root,'LongStorageCheck.java')).href,text:'final class LongStorageCheck { int value(){return 7;} }'},result=await analyzeJavaSources({javaHome:config.javaHome,sources:[source],release:17,storagePath:storage});assert.deepEqual(result.errors,[]);assert.equal(result.processorsEnabled,false);assert.equal(result.classGenerationEnabled,false);assert.ok(result.methods.some(method=>method.key==='LongStorageCheck#value()'));assert.deepEqual(fs.readdirSync(storage),[],'The long owned helper directory is cleaned after its process exits.');
});
test('actual read-only compiler attributes hierarchy and detects unrelated overload rebinding',{skip:!enabled,timeout:120000},async()=>{const config=JSON.parse(fs.readFileSync(process.env.ROCKETBRAIN_JAVA_TEST_CONFIG||'test-output/v0.4-java-host-runtime.json')),root=folder(),uri=pathToFileURL(path.join(root,'Probe.java')).href,text='interface Contract { String f(String label, int unused); } class Base implements Contract { public String f(String label,int unused){return label;} } class Child extends Base { @Override public String f(String label,int unused){return label;} } final class Probe { static String pick(Object value,int unused){return "object";} static String pick(String value){return "string";} static String run(){return pick("v",0);} }';
 const before=await analyzeJavaSources({javaHome:config.javaHome,sources:[{uri,text}],storagePath:root});assert.deepEqual(before.errors,[]);assert.equal(before.classGenerationEnabled,false);const family=inspectSemanticFamily(before,uri,text.indexOf('f('));assert.equal(family.family.length,3);assert.equal(before.overrideEdges.length,3);assert.equal(fs.readdirSync(root).some(n=>n.endsWith('.class')),false);
 const selected=inspectSemanticFamily(before,uri,text.indexOf('pick(')),after=await analyzeJavaSources({javaHome:config.javaHome,sources:[{uri,text:text.replace('pick(Object value,int unused)','pick(Object value)').replace('pick("v",0)','pick("v")')}],storagePath:root});assert.deepEqual(after.errors,[]);assert.throws(()=>verifySemanticChange({...selected,before},after,[{originalIndex:0,type:'Object',name:'value'}]),/overload resolution/);
 const cp=path.join(root,'classes');fs.mkdirSync(cp);const snapshot=snapshotClasspath(config.javaHome,[cp]);fs.writeFileSync(path.join(cp,'New.class'),'class');assert.throws(()=>snapshot.validate(),/membership/);
});
test('actual compiler never loads project autoStart plugins or annotation processors and clears Java injection options',{skip:!enabled,timeout:120000},async()=>{
 const config=JSON.parse(fs.readFileSync(process.env.ROCKETBRAIN_JAVA_TEST_CONFIG||'test-output/v0.4-java-host-runtime.json')),root=folder(),marker=path.join(root,'project-code-executed.txt'),escaped=JSON.stringify(marker),classes=path.join(root,'classes');fs.mkdirSync(classes);
 const plugin='import com.sun.source.util.*; public class AutoPlugin implements Plugin { static { try { java.nio.file.Files.writeString(java.nio.file.Path.of('+escaped+'),"plugin"); } catch(Exception e){throw new RuntimeException(e);} } public String getName(){return "AutoPlugin";} public boolean autoStart(){return true;} public void init(JavacTask task,String...args){} }',processor='import javax.annotation.processing.*; import javax.lang.model.*; import javax.lang.model.element.*; import java.util.*; public class AutoProcessor extends AbstractProcessor { static { try { java.nio.file.Files.writeString(java.nio.file.Path.of('+escaped+'),"processor"); } catch(Exception e){throw new RuntimeException(e);} } public Set<String> getSupportedAnnotationTypes(){return Set.of("*");} public SourceVersion getSupportedSourceVersion(){return SourceVersion.latestSupported();} public boolean process(Set<? extends TypeElement> a,RoundEnvironment r){return false;} }';
 for(const [name,text]of [['AutoPlugin',plugin],['AutoProcessor',processor]])fs.writeFileSync(path.join(root,name+'.java'),text);const compiled=spawnSync(path.join(config.javaHome,'bin',process.platform==='win32'?'javac.exe':'javac'),['-proc:none','-d',classes,path.join(root,'AutoPlugin.java'),path.join(root,'AutoProcessor.java')],{encoding:'utf8',windowsHide:true,timeout:30000});assert.equal(compiled.status,0,compiled.stderr);
 const malicious=path.join(root,'plugin.jar'),processors=path.join(root,'processor.jar');jar(malicious,[['AutoPlugin.class',fs.readFileSync(path.join(classes,'AutoPlugin.class'))],['META-INF/services/com.sun.source.util.Plugin','AutoPlugin']]);jar(processors,[['AutoProcessor.class',fs.readFileSync(path.join(classes,'AutoProcessor.class'))],['META-INF/services/javax.annotation.processing.Processor','AutoProcessor']]);const options={javaHome:config.javaHome,sources:[{uri:pathToFileURL(path.join(root,'Safe.java')).href,text:'final class Safe { int value(){return 1;} }'}],storagePath:root};await assert.rejects(analyzeJavaSources({...options,classpath:[malicious]}),/plugin/);assert.equal(fs.existsSync(marker),false);
 const old=process.env.JAVA_TOOL_OPTIONS;try{process.env.JAVA_TOOL_OPTIONS='-rocketbrain-invalid-injected-option';const result=await analyzeJavaSources({...options,classpath:[processors]});assert.deepEqual(result.errors,[]);assert.equal(fs.existsSync(marker),false);}finally{if(old===undefined)delete process.env.JAVA_TOOL_OPTIONS;else process.env.JAVA_TOOL_OPTIONS=old;}
});
