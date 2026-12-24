'use strict';

// The language level of IntelliJ IDEA's files for projects without a build tool, and how it reaches the Java engine.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { moduleFileLevel } = require('../src/java/iml-language-level');
const { engineTexts } = require('../src/java/iml-engine-files');
const { registerJavaWorkbench } = require('../src/java/workbench');
const F = require('./java-workbench-fixture');

const COMPLIANCE = 'org.eclipse.jdt.core.compiler.compliance';
const put = (root, files) => { for (const [name, text] of Object.entries(files)) { const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); } };
const misc = (level, isDefault = false) => `<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n  <component name="ProjectRootManager" version="2" ${level && `languageLevel="${level}"`} default="${isDefault}" project-jdk-name="jdk" project-jdk-type="JavaSDK" />\n</project>\n`;
const iml = (level, jdk = 'type="inheritedJdk"') => `<?xml version="1.0" encoding="UTF-8"?>\n<module type="JAVA_MODULE" version="4">\n  <component name="NewModuleRootManager" ${level && `LANGUAGE_LEVEL="${level}"`} inherit-compiler-output="true">\n    <content url="file://$MODULE_DIR$">\n      <sourceFolder url="file://$MODULE_DIR$/src" isTestSource="false" />\n    </content>\n    <orderEntry ${jdk} />\n  </component>\n</module>\n`;

test('the level is that of the module, else that of the project, and a default follows the JDK that was chosen', t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-level-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const web = path.join(root, 'web'), level = (at = root, tool = 'java', sdk) => moduleFileLevel({ root: at, tool }, [root], sdk);
  put(root, { 'shop.iml': iml(''), '.idea/misc.xml': misc('JDK_17'), 'web/web.iml': iml('JDK_21') });
  assert.deepEqual([level(), level(web), level(root, 'java', 21)], ['17', '21', '17']);
  put(root, { '.idea/misc.xml': misc('JDK_17', true) }); assert.deepEqual([level(), level(root, 'java', 21), level(web, 'java', 25)], ['17', '21', '21']);
  for (const [written, expected] of [['JDK_1_8', '1.8'], ['JDK_21_PREVIEW', '21'], ['JDK_1_7', undefined], ['JDK_X', undefined], ['JDK_99', undefined], ['', undefined]]) { put(root, { '.idea/misc.xml': misc(written) }); assert.equal(level(), expected, written); }
  // The project may have no module file in its own folder, and a module can have a JDK of its own.
  put(root, { '.idea/misc.xml': misc('JDK_17'), 'web/web.iml': iml('', 'type="jdk" jdkName="11" jdkType="JavaSDK"') }); assert.equal(level(web), undefined); fs.rmSync(path.join(root, 'shop.iml')); assert.equal(level(), '17');
  // The engine has the level of a build from the build, and that of an Eclipse project from its own settings.
  assert.deepEqual([level(root, 'maven'), level(root, 'eclipse')], [undefined, undefined]);
  const { project, classpath } = engineTexts({ name: 'shop', sources: [{ path: 'src', scope: 'main' }] }); put(root, { '.project': project, '.classpath': classpath }); assert.equal(level(root, 'eclipse'), '17');
  put(root, { 'pom.xml': '<project/>' }); assert.equal(level(), undefined);
});

test('the engine is told the level of IntelliJ IDEA once, and what Project Structure chose stays', async t => {
  const f = F.fixture(t), s = F.fakeVscode(f), given = [], base = s.java.requestWorkspaceCommand; let now = '25', pid = 1, refuses = false;
  fs.rmSync(path.join(f.root, 'pom.xml')); put(f.root, { 'shop.iml': iml(''), '.idea/misc.xml': misc('JDK_17') });
  s.java.engineProcess = () => ({ pid }); const lines = []; s.output.appendLine = line => lines.push(line);
  s.java.requestWorkspaceCommand = async (name, args, token) => {
    if (name === 'java.project.updateSettings') { given.push(args); if (refuses) return { status: false, message: 'no' }; now = args[1][COMPLIANCE]; return null; }
    const answer = await base(name, args, token); return name === 'java.project.getSettings' ? { ...answer, [COMPLIANCE]: now } : answer;
  };
  const api = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner }); t.after(() => api.dispose());
  const level = async () => (await api.refresh()).projects[0].compliance, asked = () => given.splice(0).map(([uri, values]) => [uri, ...new Set(Object.values(values))]);
  assert.deepEqual([await level(), await level(), asked()], ['17', '17', [[f.uri, '17']]]);
  now = '21'; assert.deepEqual([await level(), asked()], ['21', []], 'the window of Project Structure changes it in the engine itself');
  put(f.root, { '.idea/misc.xml': misc('JDK_11') }); assert.deepEqual([await level(), asked()], ['11', [[f.uri, '11']]]);
  now = '25'; pid = 2; assert.deepEqual([await level(), asked()], ['11', [[f.uri, '11']]], 'another engine has lost it');
  await s.context.workspaceState.update('rocketbrain.java.languageLevels.v1', { project: '', modules: { [f.uri]: '21' } }); now = '21'; pid = 3; assert.deepEqual([await level(), asked()], ['21', []]);
  await s.context.workspaceState.update('rocketbrain.java.languageLevels.v1', undefined); refuses = true; assert.deepEqual([await level(), await level(), asked().length], ['21', '21', 1]); assert.match(lines.at(-1), /language level 11 .*: no$/u);
});

test('a project that is opened through a link has its level as well, and keeps one that was chosen', async t => {
  const f = F.fixture(t), s = F.fakeVscode(f), given = [], base = s.java.requestWorkspaceCommand, link = path.join(f.parent, 'link'), opened = s.vscode.Uri.file(link); let now = '25', pid = 1;
  fs.symlinkSync(f.root, link, process.platform === 'win32' ? 'junction' : 'dir'); s.vscode.workspace.workspaceFolders = [{ uri: opened, name: 'link', index: 0 }];
  fs.rmSync(path.join(f.root, 'pom.xml')); put(f.root, { '.idea/misc.xml': misc('JDK_17') }); s.java.engineProcess = () => ({ pid });
  s.java.requestWorkspaceCommand = async (name, args, token) => {
    if (name === 'java.project.updateSettings') { given.push(now = args[1][COMPLIANCE]); return null; }
    const answer = await base(name, args, token); return name === 'java.project.getSettings' ? { ...answer, [COMPLIANCE]: now } : answer;
  };
  const api = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner }); t.after(() => api.dispose());
  const [project] = (await api.refresh()).projects; assert.deepEqual([project.root, project.compliance, given], [link, '17', ['17']]);
  // Chosen in the window of Project Structure, which has names of its own for the modules.
  const structure = (name, value) => s.commands.get('rocketbrain.java.projectStructure.' + name)(value), [{ uri, revision }] = (await structure('open')).projects;
  assert.equal((await structure('save', { modules: [{ uri, revision, level: '21' }], ownLevels: { [uri]: '21' } })).status, 'applied');
  pid = 2; assert.deepEqual([(await api.refresh()).projects[0].compliance, given], ['21', ['17', '21']], 'another engine is not told the level of the file');
});
