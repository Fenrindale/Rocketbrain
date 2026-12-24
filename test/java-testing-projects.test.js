'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {resolveTestingProjects}=require('../src/java/testing-projects');
function fixture(jars){
 const root=path.resolve('test/fixtures/spring-boot-app'),uri=file=>({scheme:'file',fsPath:file,toString:()=>pathToFileURL(file).href});
 const vscode={workspace:{isTrusted:true,workspaceFolders:[{uri:uri(root)}],getConfiguration:()=>({get:(key,fallback)=>key==='javaHome'?root:fallback}),findFiles:async()=>[uri(path.join(root,'src/test/java/fixture/boot/RocketbrainSpringTest.java'))]}};
 const java={requestWorkspaceCommand:async command=>command==='java.project.getClasspaths'?{projectRoot:root,classpaths:[path.join(root,'build/classes/java/main'),path.join(root,'build/classes/java/test'),...jars.map(file=>path.join(root,file))]}:{'org.eclipse.jdt.ls.core.vm.location':root}};
 return {root,vscode,java,context:{globalStorageUri:uri(root)}};
}
test('automatic test profiles separate imported JUnit and TestNG frameworks',async()=>{
 const h=fixture(['junit-jupiter-api-6.0.3.jar','testng-7.11.0.jar']);const projects=await resolveTestingProjects(h.context,h.vscode,h.java);
 assert.deepEqual(projects.map(p=>p.framework),['junit','testng']);assert.notEqual(projects[0].id,projects[1].id);assert.equal(projects[0].workspace,projects[1].workspace);
 const only=fixture(['testng-7.11.0.jar']);assert.deepEqual((await resolveTestingProjects(only.context,only.vscode,only.java)).map(p=>p.framework),['testng']);
});
test('explicit test framework profiles reject unsupported runners',async()=>{
 const h=fixture([]);await assert.rejects(resolveTestingProjects(h.context,h.vscode,h.java,[{workspace:h.root,classPath:[h.root],framework:'invented'}]),/junit or testng/);
 const projects=await resolveTestingProjects(h.context,h.vscode,h.java,[{workspace:h.root,classPath:[h.root],framework:'testng'}]);assert.equal(projects[0].framework,'testng');
});
test('a test file outside every imported project does not take the tests of the projects away',async t=>{
 const fs=require('node:fs'),os=require('node:os'),root=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'rb-stray-')));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const uri=file=>({scheme:'file',fsPath:file,toString:()=>pathToFileURL(file).href}),put=name=>{const file=path.join(root,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'');return file;};
 // One beside the modules, one in a folder of a module that is no test root, and those that belong to the two modules.
 const files=['src/test/java/stray/StrayTest.java','app/src/test/data/Sample.java','app/src/test/java/AppTest.java','lib/src/test/java/LibTest.java'].map(put),jar=put('junit-4.13.2.jar'),asked=[];let fails=file=>!/[\\/]src[\\/]test[\\/]java[\\/](?:App|Lib)Test/u.test(file);
 const modules=['app','lib'].map(name=>({root:path.join(root,name),sourceRoots:[{path:path.join(root,name,'src/test/java'),scope:'test'}]})),token={isCancellationRequested:false};let known=modules;
 const vscode={Uri:{file:uri},workspace:{isTrusted:true,workspaceFolders:[{uri:uri(root)}],getConfiguration:()=>({get:(key,fallback)=>key==='javaHome'?root:fallback}),findFiles:async()=>files.map(uri)}};
 const java={workbench:{getSnapshot:()=>({projects:known})},requestWorkspaceCommand:async(command,[address])=>{const file=require('node:url').fileURLToPath(address);asked.push(path.basename(file));if(fails(file))throw Error('The engine has no project all.');
  const project=path.join(root,path.relative(root,file).split(path.sep)[0]);return command==='java.project.getClasspaths'?{projectRoot:project,classpaths:[jar]}:{};}};
 const found=async()=>(await resolveTestingProjects({globalStorageUri:uri(root)},vscode,java,undefined,token)).map(item=>path.basename(item.workspace));
 assert.deepEqual([await found(),asked.splice(0)],[['app','lib'],['AppTest.java','AppTest.java','LibTest.java','LibTest.java','StrayTest.java']]);
 // Nothing was read of the projects yet: what the engine answers is all that is known.
 known=[];files.splice(1,1);assert.deepEqual(await found(),['app','lib']);
 // A module of the build that fails is told, and so is that nothing was found at all.
 known=modules;fails=file=>/LibTest/u.test(file);await assert.rejects(found(),/no project all/);fails=()=>true;known=[];await assert.rejects(found(),/no project all/);
 fails=file=>{token.isCancellationRequested=true;return /Stray/u.test(file);};await assert.rejects(found(),/no project all/,'called off');
});
// A folder with no build file and a module file's module are projects the Java engine keeps in this window's storage
// (docs/desktop-04220-tests-outside-src-test.md).
test('a project the engine keeps in its storage runs from the open folder, with test files of the module file test roots', async () => {
 const fs = require('node:fs'), os = require('node:os');
 const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-tests-')), root = path.join(base, 'shop'), storage = path.join(base, 'storage');
 const kept = path.join(storage, 'java', 'workspaces', 'w1', 'shop_1'), bin = path.join(kept, 'bin'), jar = path.join(root, 'lib', 'junit-4.13.2.jar');
 for (const folder of [path.join(root, 'checks', 'demo'), path.join(root, 'src', 'demo'), bin, path.dirname(jar)]) fs.mkdirSync(folder, { recursive: true });
 fs.writeFileSync(path.join(root, 'checks', 'demo', 'TillTest.java'), 'package demo;\nclass TillTest {}\n');
 fs.writeFileSync(path.join(root, 'src', 'demo', 'Till.java'), 'package demo;\nclass Till {}\n');
 fs.writeFileSync(jar, '');
 try {
  const uri = file => ({ scheme: 'file', fsPath: file, toString: () => pathToFileURL(file).href });
  const asked = [];
  const vscode = { Uri: { file: uri }, workspace: { isTrusted: true, workspaceFolders: [{ uri: uri(root) }], getConfiguration: () => ({ get: (key, fallback) => key === 'javaHome' ? root : fallback }), findFiles: async () => [] } };
  const java = { workbench: { getSnapshot: () => ({ projects: [{ root, sourceRoots: [{ path: path.join(root, 'checks'), scope: 'test' }, { path: path.join(root, 'src'), scope: 'unspecified' }] }] }) },
   requestWorkspaceCommand: async (command, args) => { asked.push([command, args[0]]); return command === 'java.project.getClasspaths' ? { projectRoot: pathToFileURL(kept).href, classpaths: [bin, jar], modulepaths: [] } : {}; } };
  const projects = await resolveTestingProjects({ globalStorageUri: uri(storage), storageUri: uri(storage) }, vscode, java);
  assert.equal(projects.length, 1);
  assert.deepEqual([projects[0].workspace, projects[0].framework, projects[0].testClassPaths], [root, 'junit', [bin]]);
  assert.deepEqual(asked[0], ['java.project.getClasspaths', pathToFileURL(path.join(root, 'checks', 'demo', 'TillTest.java')).href]);
  // A project outside the open folders and outside this window's storage is still refused.
  await assert.rejects(resolveTestingProjects({ globalStorageUri: uri(storage), storageUri: uri(path.join(base, 'elsewhere')) }, vscode, java), /inside an open local workspace/);
 } finally { fs.rmSync(base, { recursive: true, force: true }); }
});
