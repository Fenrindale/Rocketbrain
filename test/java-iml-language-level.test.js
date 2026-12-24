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

/** A module of an IntelliJ IDEA project in the real workbench, with an engine that keeps its level: 25 until somebody says another one. */
function opened(t, files, { sdks = [20, 21], current = 20, chosen } = {}) {
  const f = F.fixture(t), s = F.fakeVscode(f), base = s.java.requestWorkspaceCommand, engine = { level: '25', pid: 1 }, homes = sdks.map(major => ({ path: path.join(f.parent, 'jdk-' + major), major, name: String(major), detail: '' })), home = major => homes.find(item => item.major === major)?.path ?? '';
  fs.rmSync(path.join(f.root, 'pom.xml')); put(f.root, files); s.java.engineProcess = () => ({ pid: engine.pid });
  s.java.projectSdks = { list: () => homes, current: () => home(chosen ?? current), chosenVersion: () => chosen, choose: async value => { chosen = homes.find(item => item.path === value)?.major; engine.pid++; } };
  s.java.requestWorkspaceCommand = async (name, args, token) => {
    if (name === 'java.project.updateSettings') { engine.level = args[1][COMPLIANCE]; return null; }
    const answer = await base(name, args, token); return name === 'java.project.getSettings' ? { ...answer, [COMPLIANCE]: engine.level } : answer;
  };
  const api = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner }); t.after(() => api.dispose());
  const run = (name, value) => s.commands.get('rocketbrain.java.projectStructure.' + name)(value);
  return { f, engine, home, run, async shown() { const { languageLevel, projects: [{ languageLevel: own, ownLevel, uri, revision }] } = await run('open'); return { project: languageLevel, module: own, ownLevel, uri, revision }; },
    /** What the module has after another start of the engine, which keeps the level or has lost it. */
    async restarted({ isLost = false } = {}) { engine.pid++; if (isLost) engine.level = '25'; return (await api.refresh()).projects[0].compliance; } };
}
const brief = ({ project, module, ownLevel }) => [project, module, ownLevel];

test('Project Structure knows the level of misc.xml as the one of the project, and a level in a module file as the one of the module', async t => {
  for (const [files, options, expected] of [
    [{ 'shop.iml': iml(''), '.idea/misc.xml': misc('JDK_17') }, {}, ['17', '17', false]], [{ 'shop.iml': iml(''), '.idea/misc.xml': misc('JDK_1_8') }, {}, ['8', '8', false]],
    [{ 'shop.iml': iml('JDK_17'), '.idea/misc.xml': misc('JDK_21') }, {}, ['21', '17', true]], [{ 'shop.iml': iml('JDK_17'), '.idea/misc.xml': misc('JDK_17') }, {}, ['17', '17', true]],
    // SDK default is what it says as long as it is the version of the SDK that the window shows.
    [{ 'shop.iml': iml(''), '.idea/misc.xml': misc('JDK_20', true) }, {}, ['', '20', false]], [{ 'shop.iml': iml(''), '.idea/misc.xml': misc('JDK_17', true) }, {}, ['17', '17', false]], [{ 'shop.iml': iml(''), '.idea/misc.xml': misc('JDK_17', true) }, { chosen: 21 }, ['', '21', false]],
    [{}, {}, ['', '25', false]]]) assert.deepEqual(brief(await opened(t, files, options).shown()), expected, JSON.stringify([files, options]));
});

test('what is chosen in Project Structure counts more than the files of IntelliJ IDEA, also after the engine started again', async t => {
  const files = { 'shop.iml': iml(''), '.idea/misc.xml': misc('JDK_17') }, change = ({ uri, revision }, level) => ({ modules: [{ uri, revision, level }] });
  // SDK default for the project: the level of misc.xml does not come back, and the page says so.
  const plain = opened(t, files); assert.equal((await plain.run('save', { ...change(await plain.shown(), '20'), languageLevel: '' })).status, 'applied'); assert.deepEqual([brief(await plain.shown()), await plain.restarted()], [['', '20', false], '20']);
  await plain.run('save', { languageLevel: '21' }); assert.equal((await plain.shown()).project, '21');
  // Another SDK: a default of misc.xml follows it.
  const follows = opened(t, { ...files, '.idea/misc.xml': misc('JDK_17', true) }); await follows.run('save', { sdk: follows.home(21) }); assert.deepEqual(brief(await follows.shown()), ['', '21', false]);
  // A module with a level in its file keeps that when the project gets another one, until the module is given the project's.
  const own = opened(t, { 'shop.iml': iml('JDK_19'), '.idea/misc.xml': misc('JDK_17') }); await own.run('save', { languageLevel: '21' }); assert.deepEqual([brief(await own.shown()), await own.restarted({ isLost: true })], [['21', '19', true], '19']);
  const before = await own.shown(); await own.run('save', { ...change(before, '21'), ownLevels: { [before.uri]: null } }); assert.deepEqual([brief(await own.shown()), await own.restarted()], [['21', '21', false], '21']);
  const both = opened(t, { 'shop.iml': iml('JDK_19'), '.idea/misc.xml': misc('JDK_17') }), first = await both.shown(); await both.run('save', { ...change(first, '17'), ownLevels: { [first.uri]: null } }); assert.deepEqual([brief(await both.shown()), await both.restarted({ isLost: true })], [['17', '17', false], '17']);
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
