'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {createHash}=require('node:crypto');
const C=require('../src/spring/project-client'),B=require('../src/spring/project-build'),{SpringProjectTools}=require('../src/spring/project-tools'),F=require('./helpers/spring-project-tools-fixture');
test('Initializr uses explicit versioned metadata and compatible dependency resolution without redirects or URL credentials',async()=>{const fetchImpl=F.fakeFetch(),client=new C.InitializrClient('https://example.test/',{fetchImpl}),metadata=await client.metadata();assert.equal(metadata.bootVersion,F.version);assert.ok(metadata.dependencies.some(d=>d.id==='web'));assert.ok(fetchImpl.requests.every(r=>r.accept==='application/vnd.initializr.v2.3+json'&&r.redirect==='manual'));for(const endpoint of ['file:///x','http://example.test','https://u:p@example.test/','https://example.test/?secret=x'])assert.throws(()=>C.endpoint(endpoint));assert.equal(C.endpoint('http://127.0.0.1:1234/').protocol,'http:');await assert.rejects(new C.InitializrClient('https://example.test',{fetchImpl:async()=>new Response('',{status:302,headers:{Location:'https://elsewhere/'}})}).metadata(),/HTTP302|HTTP 302/);});
test('ZIP review rejects traversal, Windows devices, case collisions, links, encryption, corrupt CRC and oversize entries',async()=>{for(const files of [[{name:'../pom.xml'}],[{name:'C:/pom.xml'}],[{name:'a\\b'}],[{name:'CON.txt'}],[{name:'a.'}],[{name:'A',data:'1'},{name:'a',data:'2'}],[{name:'link',mode:0o120777}],[{name:'pom.xml',flags:1}],[{name:'pom.xml',data:'bad',badCrc:true}],[{name:'big',size:5*1024*1024}],[{name:'.vscode/tasks.json'}],[{name:'a',data:'1'},{name:'a/file',data:'2'}]])await assert.rejects(C.unpack(F.zip(files)));const files=await C.unpack(F.zip([{name:'src/' ,mode:0o40755,deflate:true},{name:'src/Demo.java',data:'class Demo {}'}]));assert.equal(files[1].sha256,C.sha(Buffer.from('class Demo {}')));});
test('new project review is private, one-shot and requires explicit initial-import approval inside a workspace',async()=>{const temp=F.temporary(),tools=new SpringProjectTools({getWorkspaceRoots:()=>[temp.root],fetchImpl:F.fakeFetch()});try{const review=await tools.previewCreate({parentUri:temp.uri,selection:F.selection});assert.equal(review.requiresProjectExecutionApproval,true);review.files[0].path='../ignored';await assert.rejects(tools.apply({reviewId:review.reviewId,allowWrite:true}),/initial import/);assert.equal(fs.existsSync(path.join(temp.root,'demo')),false);const result=await tools.apply({reviewId:review.reviewId,allowWrite:true,allowProjectExecution:true});assert.equal(result.state,'created');assert.equal(result.explicitBuildStarted,false);assert.equal(fs.existsSync(path.join(temp.root,'demo','build.gradle')),true);await assert.rejects(tools.apply({reviewId:review.reviewId,allowWrite:true,allowProjectExecution:true}),/again/);}finally{tools.dispose();temp.close();}});
test('an existing destination or changed workspace context refuses without overwriting files',async()=>{const temp=F.temporary();let roots=[];const tools=new SpringProjectTools({getWorkspaceRoots:()=>roots,fetchImpl:F.fakeFetch()});try{const review=await tools.previewCreate({parentUri:temp.uri,selection:F.selection});fs.mkdirSync(path.join(temp.root,'demo'));fs.writeFileSync(path.join(temp.root,'demo','keep.txt'),'retained');await assert.rejects(tools.apply({reviewId:review.reviewId,allowWrite:true}),/absent target changed/);assert.equal(fs.readFileSync(path.join(temp.root,'demo','keep.txt'),'utf8'),'retained');const other=await tools.previewCreate({parentUri:temp.uri,targetName:'other',selection:F.selection});roots=[temp.root];await assert.rejects(tools.apply({reviewId:other.reviewId,allowWrite:true,allowProjectExecution:true}),/workspace set changed/);assert.equal(fs.existsSync(path.join(temp.root,'other')),false);}finally{tools.dispose();temp.close();}});
test('POM and both Gradle dialects preserve unrelated text and edit only direct managed dependencies',()=>{const catalog={dependencies:Object.entries(F.catalog().dependencies).map(([id,v])=>({id,...v}))};for(const[file,text]of [['pom.xml',F.pom],['build.gradle',F.gradle],['build.gradle.kts',F.kotlin]]){const model=B.inspect(text,file),changed=B.change(text,model,catalog,{add:['actuator','mysql'],remove:['web']});assert.match(changed.after,/user comment preserved/);const after=B.inspect(changed.after,file);assert.equal(after.bootVersion,F.version);assert.ok(after.deps.some(d=>d.artifactId==='spring-boot-starter-actuator'));assert.ok(after.deps.some(d=>d.artifactId==='mysql-connector-j'&&d.scope==='runtime'));assert.equal(after.deps.some(d=>d.artifactId==='spring-boot-starter-webmvc'),false);assert.throws(()=>B.change(text,model,catalog,{add:['cloud']}),/BOM/);}});
test('empty Maven profiles preserve the Boot model and unresolved build expressions require review',()=>{
 const empty=B.inspect(F.pom.replace('</project>','<profiles/></project>'),'pom.xml');
 assert.equal(empty.bootVersion,F.version);
 assert.deepEqual(empty.mavenProfiles,[]);
 for(const text of [F.pom.replace(F.version,'${boot.version}'),F.pom.replace('</project>','<dependencyManagement/></project>')]){
  assert.throws(()=>B.inspect(text,'pom.xml'));
 }
 const activated=F.pom.replace('</project>',
  '<profiles><profile><id>implicit</id><activation><activeByDefault>true</activeByDefault></activation></profile></profiles></project>');
 assert.throws(()=>B.inspect(activated,'pom.xml'),/literal Maven profiles/);
 for(const text of [
  F.gradle.replace("version '"+F.version+"'",'version bootVersion'),
  F.gradle.replace("implementation 'org.springframework.boot:spring-boot-starter-webmvc'",'implementation libs.web'),
  F.gradle.replace("implementation 'org.springframework.boot:spring-boot-starter-webmvc'","implementation('g:a') { exclude group: 'x' }"),
  F.gradle+"\ndef hidden=/dependencies { implementation 'g:a' }/\n"
 ])assert.throws(()=>B.inspect(text,'build.gradle'));
});
test('Spring starter review uses the chosen Maven repository and settings for a pinned BOM',async()=>{
 const temp=F.temporary();
 const repository=path.join(temp.root,'maven-repository'),settings=path.join(temp.root,'maven-settings.xml');
 const artifact='fixture-bom',group='fixture.rocketbrain',version='1.0.0';
 const model=`<project><modelVersion>4.0.0</modelVersion><groupId>${group}</groupId>`+
  `<artifactId>${artifact}</artifactId><version>${version}</version><packaging>pom</packaging>`+
  `<dependencyManagement><dependencies><dependency><groupId>org.springframework.boot</groupId>`+
  `<artifactId>spring-boot-starter-actuator</artifactId><version>${F.version}</version>`+
  '</dependency></dependencies></dependencyManagement></project>';
 const file=path.join(repository,'fixture','rocketbrain',artifact,version,`${artifact}-${version}.pom`);
 fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,model);
 fs.writeFileSync(settings,`<settings><localRepository>${repository}</localRepository></settings>`);
 fs.writeFileSync(path.join(temp.root,'.rocketbrain-maven-models.json'),JSON.stringify({version:1,models:[{
  groupId:group,artifactId:artifact,version,sha256:createHash('sha256').update(model).digest('hex')
 }]}));
 const declaration=`<dependency><groupId>${group}</groupId><artifactId>${artifact}</artifactId>`+
  `<version>${version}</version><type>pom</type><scope>import</scope></dependency>`;
 const bootImport=`<dependency><groupId>org.springframework.boot</groupId>`+
  `<artifactId>spring-boot-dependencies</artifactId><version>${F.version}</version>`+
  '<type>pom</type><scope>import</scope></dependency>';
 fs.writeFileSync(path.join(temp.root,'pom.xml'),F.pom.replace(/<parent>.*?<\/parent>\n/u,'')
  .replace('\t<dependencies>',
   `<dependencyManagement><dependencies>${bootImport}${declaration}</dependencies></dependencyManagement>\n\t<dependencies>`));
 const tools=new SpringProjectTools({getWorkspaceRoots:()=>[temp.root],getMavenRepository:()=>repository,
  getMavenUserSettings:()=>settings,fetchImpl:F.fakeFetch(),writeBuildFile:async()=>{throw Error('Stale review must not write.');}});
 try{
  const review=await tools.previewDependencies({projectUri:temp.uri,add:['mysql']});
  assert.equal(review.management.supplemental.length,1);
  fs.writeFileSync(settings,'<settings><localRepository>missing</localRepository></settings>');
  await assert.rejects(tools.apply({reviewId:review.reviewId,allowWrite:true,allowProjectExecution:true}),
   /STALE|changed after review|local repository changed/i);
 }finally{tools.dispose();temp.close();}
});
test('dependency apply detects dirty documents, disk edits and version changes before its native writer',async()=>{const temp=F.temporary(),build=path.join(temp.root,'build.gradle');fs.writeFileSync(build,F.gradle);let document={version:1,dirty:false,text:F.gradle},writes=0;const tools=new SpringProjectTools({fetchImpl:F.fakeFetch(),documentSnapshot:()=>document,writeBuildFile:async()=>{writes++;}});try{const request={projectUri:temp.uri,add:['actuator']},a=await tools.previewDependencies(request);document={...document,version:2};await assert.rejects(tools.apply({reviewId:a.reviewId,allowWrite:true}),/changed after review/);document={version:1,dirty:true,text:F.gradle};await assert.rejects(tools.previewDependencies(request),/Save or reconcile/);document=undefined;const b=await tools.previewDependencies(request);fs.appendFileSync(build,'\n// external edit');await assert.rejects(tools.apply({reviewId:b.reviewId,allowWrite:true}),/changed after review/);assert.equal(writes,0);}finally{tools.dispose();temp.close();}});
test('files-only generation never starts Java and separate resync requires membership and execution approval',async()=>{const temp=F.temporary();let roots=[],resync=0;const tools=new SpringProjectTools({getWorkspaceRoots:()=>roots,fetchImpl:F.fakeFetch(),resyncProject:async()=>{resync++;return{projects:[]};}});try{const review=await tools.previewCreate({parentUri:temp.uri,selection:F.selection});assert.equal(review.requiresProjectExecutionApproval,false);const result=await tools.apply({reviewId:review.reviewId,allowWrite:true});assert.equal(result.initialImportMayRun,false);assert.equal(resync,0);await assert.rejects(tools.resync({projectUri:result.projectUri,allowProjectExecution:true}),/Open or add/);roots=[path.join(temp.root,'demo')];await assert.rejects(tools.resync({projectUri:result.projectUri}),/Explicitly allow/);assert.equal((await tools.resync({projectUri:result.projectUri,allowProjectExecution:true})).state,'resynced');assert.equal(resync,1);}finally{tools.dispose();temp.close();}});
test('cancellation/expiry/disposal never publish an unreviewed project and partial publication is identified',async()=>{const temp=F.temporary();let clock=1;const tools=new SpringProjectTools({fetchImpl:F.fakeFetch(),clock:()=>clock});try{const first=await tools.previewCreate({parentUri:temp.uri,selection:F.selection});clock+=600001;await assert.rejects(tools.apply({reviewId:first.reviewId,allowWrite:true}),/again/);const next=await tools.previewCreate({parentUri:temp.uri,targetName:'partial',selection:F.selection});let checks=0;await assert.rejects(tools.apply({reviewId:next.reviewId,allowWrite:true,guard:()=>++checks<=3}),error=>Boolean(error.partialProject?.filesWritten===1));assert.equal(fs.readFileSync(path.join(temp.root,'partial','build.gradle'),'utf8'),F.gradle);assert.equal(fs.existsSync(path.join(temp.root,'partial','src/main/java/example/DemoApplication.java')),false);tools.dispose();await assert.rejects(tools.metadata(),/closed/);}finally{tools.dispose();temp.close();}});
