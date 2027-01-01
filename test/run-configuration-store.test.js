'use strict';

// Run configurations of every kind: what they keep, their project files, the common storage and the commands of the dialog.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const Model = require('../src/java/run-configuration-model');
const Xml = require('../src/java/run-configuration-xml');
const { expand, macroContext } = require('../src/java/run-macros');
const { createRunConfigurationStore, OTHERS_KEY } = require('../src/java/run-configuration-store');
const { createTemporaryRunConfigurations } = require('../src/java/temporary-run-configurations');
const { createRunSelection } = require('../src/java/run-selection');
const { COMMANDS, registerRunConfigurationDialog } = require('../src/java/run-configuration-dialog-vscode');

const memory = (values = new Map()) => ({ values, get: (key, usual) => structuredClone(values.get(key) ?? usual), update: async (key, value) => { values.set(key, structuredClone(value)); } });
const vault = (values = new Map()) => ({ values, get: async key => values.get(key), store: async (key, value) => { values.set(key, value); }, delete: async key => { values.delete(key); } });

function fixture(t, { trusted = () => true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-runs-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const project = { uri: pathToFileURL(root).href, name: 'shop', tool: 'maven', root, jdk: path.join(root, 'jdk'), buildOnly: false };
  const state = memory(), secrets = vault(), records = [], secretOf = new Map();
  // The part of the workbench that keeps Java programs.
  const workbench = { getSnapshot: () => ({ projects: [project] }), listRunConfigurations: () => structuredClone(records),
    async storeRunConfiguration({ env, ...value }) { const row = { prelaunch: null, environmentKeys: Object.keys(env), ...structuredClone(value) }, at = records.findIndex(item => item.id === value.id); secretOf.set(value.id, env); if (at < 0) records.push(row); else records[at] = row; return row; },
    async readRunConfiguration(id) { const row = records.find(item => item.id === id); return row && { ...structuredClone(row), env: secretOf.get(id) ?? {} }; },
    async deleteRunConfiguration(id) { records.splice(records.findIndex(item => item.id === id), 1); },
    async mainClasses() { return [{ mainClass: 'demo.Zoo', projectName: 'shop' }, { mainClass: 'demo.App', projectName: 'shop' }]; } };
  const temporary = createTemporaryRunConfigurations(state);
  const open = () => createRunConfigurationStore({ workspaceState: state, secrets, workbench, temporary, root: () => root, trusted });
  return { root, project, state, secrets, records, workbench, temporary, store: open(), open };
}
const row = (type, name, values = {}, more = {}) => ({ type, name, folder: '', values: { ...Model.defaults(type), ...values }, ...more });
const write = (root, name, text) => { const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };

test('an HTTP Request is kept as IntelliJ IDEA keeps it, in its file and after a run from the editor', async t => {
  const told = change => Model.problem('http', 'One', { ...Model.defaults('http'), ...change }, { exists: file => file === 'D:/p/a.http' });
  assert.deepEqual([told({}), told({ file: 'D:/p/b.http' }), told({ file: 'D:/p/a.http', runType: 'one' }), told({ file: 'D:/p/a.http' }), told({ file: 'D:/p/a.http', runType: 'one', request: 'list' })], ['Choose a file with requests.', 'There is no file D:/p/b.http.', 'Choose a request.', '', '']);
  const f = fixture(t), at = { root: f.root, projects: [f.project], configurations: [] }, file = path.join(f.root, 'api', 'a.http');
  const text = '<component name="ProjectRunConfigurationManager"><configuration default="false" name="a | list" type="HttpClient.HttpRequestRunConfigurationType" factoryName="HTTP Request" nameIsGenerated="true" environment="dev" index="2" path="$PROJECT_DIR$/api/a.http" requestIdentifier="list" runType="Run single request"><method v="2" /></configuration></component>';
  const [read] = Xml.readFile(text, at).rows; assert.deepEqual([read.type, read.name, path.normalize(read.values.file), read.values.runType, read.values.request, read.values.index, read.values.environment], ['http', 'a | list', file, 'one', 'list', '2', 'dev']);
  // What is not known here stays; all requests of a file need neither a name nor a place.
  const all = Xml.writeFile({ ...read, values: { ...read.values, runType: 'all', environment: '' } }, at, text); assert.match(all, /nameIsGenerated="true"/u); assert.match(all, /runType="Run all in file"/u); assert.match(all, /path="\$PROJECT_DIR\$\/api\/a\.http"/u); assert.doesNotMatch(all, /environment=|index=|requestIdentifier=/u);
  // A run from the editor is kept for a while, once for each request.
  const run = (name, values) => f.temporary.record({ type: 'http', name, values: { ...Model.defaults('http'), file, ...values } }), first = await run('a | list', { runType: 'one', request: 'list', environment: 'dev' }); await run('a', { runType: 'all' }); const again = await run('a | list', { runType: 'one', request: 'list', environment: 'prod' });
  // Run Current File of a SQL file is kept once for each file; a data source chosen in the dialog stays when it runs again.
  const sql = path.join(f.root, 'notes.sql'), script = () => f.temporary.record({ type: 'database-script', name: 'notes.sql', values: { scriptMode: 'files', files: [sql], targets: [] } }), made = script();
  const chosen = { ...f.store.list().find(item => item.id === made.id).values, targets: [{ id: 'source-1', namespace: 'main' }] };
  await f.store.save({ id: made.id, type: 'database-script', name: 'notes.sql', folder: '', shared: null, temporary: true, values: chosen });
  const kept = script(); assert.equal(kept.id, made.id);
  const listed = f.store.list().find(item => item.id === made.id);
  assert.deepEqual([listed.temporary, listed.name, listed.values.scriptMode, listed.values.files, listed.values.targets], [true, 'notes.sql', 'files', [sql], [{ id: 'source-1', namespace: 'main' }]]);
  assert.equal(again.id, first.id); const rows = f.store.list().filter(item => item.type === 'http'); assert.deepEqual(rows.map(item => [item.name, item.temporary, item.values.runType, item.values.environment]), [['a', true, 'all', ''], ['a | list', true, 'one', 'prod']]);
});

test('a configuration keeps only what its kind has, and says what keeps it from running', () => {
  const values = Model.shape('application', { mainClass: 'demo.App', vmArgs: 7, shorten: 'other', env: { A: '1', '': 'x', 'B=': 'y', C: 3 }, steps: [{ kind: 'build', extra: 1 }, { kind: 'format' }], host: 'x', allowMultiple: 'yes' });
  assert.deepEqual([values.mainClass, values.vmArgs, values.shorten, values.env, values.steps, values.host, values.allowMultiple], ['demo.App', '', '', { A: '1' }, [{ kind: 'build' }], undefined, false]);
  const told = (type, change, about = {}) => Model.problem(type, 'One', { ...Model.defaults(type), ...change }, { projects: [{ uri: 'p', name: 'shop' }], ...about });
  assert.equal(told('application', {}), 'Choose a main class.');
  assert.equal(told('application', { mainClass: 'demo.App' }), 'Choose a module.');
  assert.equal(told('application', { mainClass: 'demo.App', projectUri: 'p' }), '');
  assert.match(told('application', { mainClass: 'demo.App', projectUri: 'p', args: '"open' }), /quot|Quot|unclosed/u);
  assert.match(told('jar', { jar: 'C:/none.jar' }, { exists: () => false }), /There is no file/u);
  assert.equal(told('remote', { port: '70000' }), 'Enter a port from 1 to 65535.');
  assert.equal(told('compound', { configurations: ['gone'] }), 'Add a configuration to run.');
  assert.equal(told('shell', { workingDirectory: '$PROJECT_DIR$', scriptKind: 'text', scriptText: 'dir' }, { exists: () => false }), '', 'a macro is told only when it runs');
  assert.deepEqual(Model.split(Model.join(['a b', '', 'c"d', 'C:\\x'])), ['a b', '', 'c"d', 'C:\\x']);
  assert.deepEqual(Model.envFile('# no\nexport A=1 # one\nB="x\\ny"\nC=\'$z\'\n bad line\n'), { A: '1', B: 'x\ny', C: '$z' });
});

test('macros stand for the file, the module and the project, and a question answered with nothing ends the run', async () => {
  const root = path.resolve('shop'), file = path.join(root, 'web', 'src', 'App.java');
  const vscode = { window: { activeTextEditor: { document: { uri: { scheme: 'file', fsPath: file }, getText: () => 'chosen' }, selection: { active: { line: 4, character: 2 }, start: { line: 4, character: 0 }, end: { line: 4, character: 2 } } }, showInputBox: async () => undefined } };
  const context = macroContext(vscode, { root, project: { name: 'web', root: path.join(root, 'web') } });
  assert.equal(await expand('$FileName$:$LineNumber$ $ModuleName$ $MODULE_WORKING_DIR$ $SelectedText$ $Nothing$ 5$', context), `App.java:5 web ${path.join(root, 'web')} chosen $Nothing$ 5$`);
  assert.equal(await expand('$/FileRelativePath$ $UnixSeparators(a\\b)$', context), 'web/src/App.java a/b');
  assert.equal(await expand('$Prompt(Name)$', context, { preview: true }), '$Prompt(Name)$');
  await assert.rejects(expand('$Prompt(Name)$', context), /cancelled/u);
});

test('a project file is read and written back as it was, with what is unknown here', t => {
  const { root } = fixture(t), home = os.homedir(), at = { root, home };
  const source = `<component name="ProjectRunConfigurationManager">
  <configuration default="false" name="Web &amp; &lt;one&gt;" type="Application" factoryName="Application" folderName="Servers" singleton="false">
    <option name="ALTERNATIVE_JRE_PATH" value="$USER_HOME$/jdk" />
    <option name="ALTERNATIVE_JRE_PATH_ENABLED" value="true" />
    <option name="MAIN_CLASS_NAME" value="demo.Web" />
    <module name="shop" />
    <option name="PROGRAM_PARAMETERS" value="--port=1 &quot;a b&quot;" />
    <option name="WORKING_DIRECTORY" value="$PROJECT_DIR$/web" />
    <extension name="coverage">
      <pattern>
        <option name="PATTERN" value="demo.*" />
      </pattern>
    </extension>
    <method v="2">
      <option name="Make" enabled="true" />
      <option name="ToolBeforeRunTask" enabled="true" actionId="Tool_Mine_x" />
      <option name="OtherBeforeRunTask" enabled="true" target="x" />
    </method>
  </configuration>
</component>`;
  const { rows: [found], unknown } = Xml.readFile(source, at);
  assert.deepEqual([found.type, found.name, found.folder, found.values.module, found.values.args, found.values.allowMultiple, unknown], ['application', 'Web & <one>', 'Servers', 'shop', '--port=1 "a b"', true, []]);
  assert.deepEqual([found.values.workingDirectory, found.values.jre, found.values.steps], [path.join(root, 'web'), path.join(home, 'jdk'), [{ kind: 'build' }, { kind: 'external', tool: 'Tool_Mine_x' }]]);
  assert.equal(Xml.writeFile(found, at, source), source);
  assert.deepEqual(Xml.readFile(source.replace('type="Application"', 'type="Other"'), at), { rows: [], unknown: ['Web & <one>'] });
  assert.throws(() => Xml.readFile('<!DOCTYPE a [<!ENTITY b "c">]><component/>', at));
});

test('the classes whose coverage is measured stand in the file', t => {
  const { root } = fixture(t), at = { root, home: os.homedir() }, values = { ...Model.defaults('application'), mainClass: 'demo.App', coverageInclude: [{ name: 'demo.*', enabled: true }, { name: 'more.Crate', enabled: false }], coverageExclude: [{ name: 'demo.old.*', enabled: true }] };
  const text = Xml.writeFile({ type: 'application', name: 'One', folder: '', values }, at), back = Xml.readFile(text, at).rows[0];
  assert.match(text, /<extension name="coverage">\n {6}<pattern>\n {8}<option name="PATTERN" value="demo\.\*" \/>\n {8}<option name="ENABLED" value="true" \/>\n {6}<\/pattern>/u);
  assert.deepEqual([back.values.coverageInclude, back.values.coverageExclude], [values.coverageInclude, values.coverageExclude]);
  // Other settings of the extension stay when the last name goes, and an empty one goes as well.
  const none = { ...back, values: { ...values, coverageInclude: [], coverageExclude: [] } }; assert.doesNotMatch(Xml.writeFile(none, at, text), /coverage/u);
  assert.match(Xml.writeFile(none, at, text.replace('<extension name="coverage">', '<extension name="coverage"><option name="X" value="1" />')), /<extension name="coverage">\s*<option name="X" value="1" \/>\s*<\/extension>/u);
});

test('every kind comes back from its file with the same fields', t => {
  const { root } = fixture(t), at = { root, home: os.homedir(), configurations: [{ id: 'one', type: 'application', name: 'Web' }] };
  const filled = { application: { mainClass: 'demo.App', noModulePath: true, shorten: 'argfile', changeClasspath: true, classpath: [{ path: path.join(root, 'a.jar') }, { path: path.join(root, 'b.jar'), exclude: true }], redirect: true, input: path.join(root, 'in.txt'), envFiles: [path.join(root, '.env')] },
    'spring-boot': { mainClass: 'demo.App', profiles: 'dev,local', properties: [{ key: 'server.port', value: '0', enabled: false }], hideBanner: true, debugOutput: true, noOptimization: true },
    junit: { testKind: 'method', className: 'demo.CasesTest', methodName: 'adds', packageName: 'demo' }, testng: { testKind: 'package', packageName: 'demo' },
    maven: { command: 'clean verify -Dx=1', workingDirectory: root, profiles: 'dev -slow', offline: true, skipTests: true, threads: '2', properties: [{ key: 'a', value: 'b', enabled: true }], jre: path.join(root, 'jdk') },
    gradle: { command: ':web:test --info', workingDirectory: root, vmArgs: '-Xmx1g' }, jar: { jar: path.join(root, 'app.jar'), args: 'x' }, remote: { host: 'build', port: '8000' },
    shell: { scriptKind: 'text', scriptText: 'echo 1\necho 2', terminal: false, interpreter: path.join(root, 'sh') }, npm: { packageJson: path.join(root, 'package.json'), scripts: 'dev', args: '--host', nodeOptions: '--inspect' } };
  filled['database-script'] = { scriptText: 'select 1;\n  select 2;', targets: [{ id: 'source-1', namespace: 'main' }, { id: 'source-2' }] };
  for (const type of Object.keys(Model.TYPES)) {
    const values = { ...Model.defaults(type), ...filled[type], ...('env' in Model.defaults(type) && { env: { A: 'x<y', B: '' } }), showSettings: true, activate: false, showStderr: true, steps: [{ kind: 'configuration', id: 'one' }, { kind: 'gradle', command: 'build', workingDirectory: root }, { kind: 'browser', url: 'http://localhost/' }] };
    const text = Xml.writeFile({ type, name: 'One', folder: '', values }, at), back = Xml.readFile(text, at).rows[0];
    const want = { ...values, steps: [{ ...values.steps[0], id: 'application:Web' }, ...values.steps.slice(1)], ...(type === 'junit' && { packageName: 'demo' }) };
    assert.deepEqual(back.values, want, type);
    assert.equal(Xml.writeFile({ ...back, values }, at, text), text, type);
    assert.ok(!text.includes(root), `${type} names no folder of this computer`);
  }
});

test('a Database Script of DataGrip reads with its files and data sources and writes back the same', t => {
  const { root } = fixture(t), at = { root, home: os.homedir() };
  const source = `<component name="ProjectRunConfigurationManager">
  <configuration default="false" name="observe.sql" type="DatabaseScript" editBeforeRun="true">
    <script-file value="$PROJECT_DIR$/observe.sql" />
    <script-file value="$PROJECT_DIR$/more/load.sql" />
    <script-mode>FILE</script-mode>
    <data-source id="0b8f2c55" />
    <method v="2" />
  </configuration>
</component>`;
  const { rows: [found] } = Xml.readFile(source, at);
  assert.deepEqual([found.type, found.values.scriptMode, found.values.files, found.values.targets, found.values.showSettings],
    ['database-script', 'files', [path.join(root, 'observe.sql'), path.join(root, 'more', 'load.sql')], [{ id: '0b8f2c55' }], true]);
  assert.equal(Xml.writeFile(found, at, source), source);
  const text = Xml.writeFile({ ...found, values: { ...found.values, scriptMode: 'text', scriptText: 'select 1', files: [] } }, at, source);
  assert.match(text, /<script-text>select 1<\/script-text>\n    <data-source id="0b8f2c55" \/>/u);
  assert.doesNotMatch(text, /script-mode|script-file/u);
  assert.equal(Model.problem('database-script', 'One', { ...Model.defaults('database-script'), scriptText: 'select 1' }), 'Choose a data source to run the SQL on.');
});

test('all kinds stand in one list, and the values of environment variables stay in the secret storage', async t => {
  const f = fixture(t), { store } = f;
  const app = await store.save(row('application', 'App', { mainClass: 'demo.App', projectUri: f.project.uri, args: 'a "b c"', vmArgs: '-Xmx1g', env: { TOKEN: 'secret-one' }, redirect: true, input: 'in.txt' }));
  const maven = await store.save(row('maven', 'Build', { command: 'verify', workingDirectory: f.root, env: { PASS: 'secret-two' } }, { folder: 'Tools' }));
  f.temporary.record({ projectUri: f.project.uri, mainClass: 'demo.Try', projectName: 'shop', name: 'Try' });
  assert.deepEqual(store.list().map(item => [item.type, item.name, item.folder, item.temporary === true]), [['application', 'App', '', false], ['application', 'Try', '', true], ['maven', 'Build', 'Tools', false]]);
  assert.deepEqual([f.records[0].args, f.records[0].vmArgs, f.records[0].javaHome, f.records[0].projectName], [['a', 'b c'], ['-Xmx1g'], f.project.jdk, '']);
  assert.ok(!JSON.stringify([...f.state.values]).includes('secret-'), 'nothing of a value is in the project state');
  assert.deepEqual([store.get(maven).values.env, (await store.read(maven)).values.env, (await store.read(app)).values.env], [{}, { PASS: 'secret-two' }, { TOKEN: 'secret-one' }]);
  assert.deepEqual([(await store.read(app)).values.args, store.get(app).values.redirect, store.get(app).values.module], ['a "b c"', true, 'shop']);
  await store.save({ ...await store.read(maven), values: { ...(await store.read(maven)).values, env: {} } });
  assert.equal(f.secrets.values.size, 0);
  await store.remove(maven);
  assert.deepEqual(f.open().list().map(item => item.name), ['App', 'Try']);
});

test('configurations of earlier versions are taken over', async t => {
  const f = fixture(t);
  f.records.push({ id: 'old', name: 'Old', projectUri: f.project.uri, mainClass: 'demo.App', projectName: 'shop', javaHome: f.project.jdk, args: ['a b'], vmArgs: [], environmentKeys: [], prelaunch: { tool: 'maven', name: 'compile' } });
  f.state.values.set('rocketbrain.java.runDialog.templates.v1', [{ id: 'cases', type: 'junit', name: 'Cases', projectUri: f.project.uri, testKind: 'method', className: 'demo.Cases', methodName: 'adds', packageName: '' }, { id: 'task', type: 'gradle', name: 'Task', projectUri: f.project.uri, taskName: ':test' }, { id: 'bad', type: 'other' }]);
  const rows = Object.fromEntries(f.store.list().map(item => [item.id, item]));
  assert.deepEqual([rows.old.values.args, rows.old.values.jre, rows.old.values.steps], ['"a b"', '', [{ kind: 'maven', workingDirectory: f.root, command: 'compile' }, { kind: 'build' }]]);
  assert.deepEqual([rows.cases.values.methodName, rows.task.values.command, rows.task.values.workingDirectory, rows.bad], ['adds', ':test', f.root.replace(/[\\/]$/u, ''), undefined]);
  await f.store.save({ ...rows.task, name: 'Tests' });
  assert.deepEqual(f.state.values.get(OTHERS_KEY).map(item => item.name), ['Cases', 'Tests']);
});

test('a temporary configuration keeps its changes and stays temporary until it is saved', async t => {
  const f = fixture(t), made = f.temporary.record({ projectUri: f.project.uri, mainClass: 'demo.App', projectName: 'shop', name: 'App' });
  assert.deepEqual(f.store.get(made.id).values.coverageInclude, [{ name: 'demo.*', enabled: true }], 'one made from a class measures its package');
  const change = { ...f.store.get(made.id), name: 'App two', temporary: true };
  change.values = { ...change.values, args: '--x', env: { A: 'secret-one' } };
  assert.equal(await f.store.save(change), made.id);
  assert.deepEqual([f.store.get(made.id).temporary, f.store.get(made.id).values.args, f.records.length], [true, '--x', 0]);
  assert.deepEqual([(await f.store.read(made.id)).values.env, JSON.stringify([...f.state.values]).includes('secret-')], [{ A: 'secret-one' }, false]);
  // Started again from its source it is the same one.
  assert.deepEqual([f.temporary.record({ projectUri: f.project.uri, mainClass: 'demo.App', projectName: 'shop', name: 'App' }).name, f.temporary.list().length], ['App two', 1]);
  const saved = await f.store.save({ ...await f.store.read(made.id), temporary: false });
  assert.notEqual(saved, made.id);
  assert.deepEqual([f.store.list().map(item => [item.name, item.temporary === true]), (await f.store.read(saved)).values.env, f.secrets.values.size], [[['App two', false]], { A: 'secret-one' }, 0]);
});

test('a shared configuration is a file of the project, and the file is right when the two differ', async t => {
  const f = fixture(t), { store, root } = f, changes = []; store.onDidChange(() => changes.push(1));
  const web = await store.save(row('application', 'Web one', { mainClass: 'demo.Web', projectUri: f.project.uri }, { shared: true }));
  const file = path.join(root, '.run', 'Web_one.run.xml');
  assert.equal(store.get(web).shared, '.run/Web_one.run.xml');
  assert.match(fs.readFileSync(file, 'utf8'), /name="MAIN_CLASS_NAME" value="demo\.Web"/u);
  const before = changes.length;
  assert.deepEqual([await store.sync(), changes.length], [false, before], 'its own file is no news');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('demo.Web', 'demo.Other'));
  assert.deepEqual([await store.sync(), store.get(web).values.mainClass], [true, 'demo.Other']);
  // Files of the team: one names the other by kind and name.
  write(root, '.idea/runConfigurations/All.xml', '<component name="ProjectRunConfigurationManager"><configuration default="false" name="All" type="CompoundRunConfigurationType"><toRun name="Web one" type="Application" /><toRun name="Gone" type="Application" /><method v="2" /></configuration></component>');
  write(root, '.run/broken.run.xml', '<component');
  await store.sync();
  const all = store.list().find(item => item.name === 'All');
  assert.deepEqual([all.type, all.shared, all.values.configurations], ['compound', '.idea/runConfigurations/All.xml', [web, 'application:Gone']]);
  fs.rmSync(path.join(root, all.shared)); await store.sync();
  assert.equal(store.get(all.id), undefined);
  await store.save({ ...await store.read(web), shared: null });
  assert.deepEqual([fs.existsSync(file), store.get(web).shared], [false, null]);
  await assert.rejects(store.save(row('jar', 'Out', {}, { shared: '../out.xml' })), /file of this project/u);
});

test('a shared configuration finds its module by the name of the build, and the file keeps that name', async t => {
  const f = fixture(t), file = write(f.root, '.idea/runConfigurations/Zoo.xml', '<component name="ProjectRunConfigurationManager"><configuration default="false" name="Zoo" type="Application" factoryName="Application"><option name="MAIN_CLASS_NAME" value="demo.Zoo" /><module name="zoo-app" /><method v="2" /></configuration></component>');
  const other = { ...f.project, root: path.join(f.root, 'other'), uri: pathToFileURL(path.join(f.root, 'other')).href, name: 'other' }; let projects = [f.project]; f.workbench.getSnapshot = () => ({ projects });
  const read = async () => { await f.store.sync?.(); return f.store.list().find(item => item.name === 'Zoo').values; };
  await read(); assert.equal((await read()).projectUri, '', 'no build has this name');
  write(f.root, 'pom.xml', '<project><parent><artifactId>all</artifactId></parent><artifactId>zoo-app</artifactId></project>'); await new Promise(resolve => setTimeout(resolve, 1100));
  const values = await read(); assert.deepEqual([values.projectUri, values.module], [f.project.uri, 'shop']);
  const own = f.store.list().find(item => item.name === 'Zoo'); await f.store.save({ ...own, values: { ...values, args: 'one' } }); const source = fs.readFileSync(file, 'utf8'); assert.match(source, /<module name="zoo-app"/u); assert.match(source, /value="one"/u);
  write(f.root, 'other/pom.xml', '<project><artifactId>zoo-app</artifactId></project>'); projects = [f.project, other]; fs.writeFileSync(file, source.replace('"one"', '"two"')); assert.equal((await read()).projectUri, '', 'two builds have it');
  projects = [f.project, { ...other, tool: 'gradle', name: 'web' }]; fs.writeFileSync(file, source.replace('zoo-app', 'zoo.web.main')); assert.equal((await read()).projectUri, other.uri, 'a source set of Gradle');
});

test('a project that is new begins with the templates for new projects, and keeps its own from then on', async t => {
  const f = fixture(t), global = memory(), open = state => createRunConfigurationStore({ workspaceState: state, globalState: global, secrets: f.secrets, workbench: f.workbench, temporary: f.temporary, root: () => f.root });
  const old = open(f.state); await old.begin(); await old.applyNewProjects({ application: { vmArgs: '-Xmx2g' }, unknown: {} });
  assert.equal(old.template('application').vmArgs, ''); assert.equal(old.newProjectTemplates().application.vmArgs, '-Xmx2g'); assert.equal(old.newProjectTemplates().unknown, undefined);
  // Opened again the project of before stays as it is.
  const again = open(f.state); await again.begin(); assert.equal(again.template('application').vmArgs, '');
  const state = memory(), fresh = open(state); await fresh.begin(); assert.equal(fresh.template('application').vmArgs, '-Xmx2g'); await fresh.apply({ templates: { application: { vmArgs: '-Xmx3g' } } });
  await old.applyNewProjects({ application: { vmArgs: '-Xmx4g' } }); const later = open(state); await later.begin(); assert.equal(later.template('application').vmArgs, '-Xmx3g');
});

test('the dialog gets every configuration, checks its drafts and stores them together', async t => {
  const trust = { on: true }, f = fixture(t, { trusted: () => trust.on }), commands = new Map(), ran = [], selection = createRunSelection(f.state);
  const vscode = { workspace: { get isTrusted() { return trust.on; } }, window: {}, commands: { registerCommand(name, run) { commands.set(name, run); return { dispose: () => commands.delete(name) }; } } };
  const testing = { snapshot: () => ({ state: 'ready', projects: [{ id: 'p', framework: 'junit', workspace: f.root }], tests: [{ projectId: 'p', className: 'demo.CasesTest', methodName: 'adds' }, { projectId: 'p', className: 'demo.CasesTest' }, { projectId: 'q', className: 'demo.Other' }] }) };
  const dialog = registerRunConfigurationDialog(vscode, { store: f.store, runner: () => ({ run: async (id, options) => ran.push([id, options]) }), workbench: f.workbench, selection, testing: () => testing, sdks: () => { throw Error('gone'); } });
  t.after(() => dialog.dispose());
  const web = await f.store.save(row('application', 'Web', { mainClass: 'demo.Web', projectUri: f.project.uri })), gone = await f.store.save(row('shell', 'Gone', { scriptKind: 'text', scriptText: 'x' }));
  const state = await commands.get(COMMANDS.open)({ selectedId: web }), act = (action, request) => commands.get(COMMANDS.action)({ sessionId: state.sessionId, action, ...request });
  assert.deepEqual([state.selectedId, state.restricted, state.configurations.map(item => item.name), state.projects[0].name, state.jdks, state.templates.jar.workingDirectory, state.templates.application.module],
    [web, false, ['Web', 'Gone'], 'shop', [], f.root, 'shop']);
  const all = row('compound', 'All', { configurations: ['new-1', web] }, { key: 'new-2' }), lib = row('gradle', 'Lib', { command: 'build', workingDirectory: f.root, steps: [{ kind: 'configuration', id: web }] }, { key: 'new-1' });
  assert.deepEqual(await act('check', { rows: [all, lib, row('npm', 'Dev', {}, { key: 'new-3' })] }), { 'new-3': 'Choose a package.json file.' });
  assert.deepEqual((await act('mainClasses', {})).map(item => [item.name, item.module]), [['demo.App', 'shop'], ['demo.Zoo', 'shop']]);
  assert.deepEqual(await act('testClasses', { type: 'junit', projectUri: f.project.uri }), { classes: ['demo.CasesTest'], methods: { 'demo.CasesTest': ['adds'] }, packages: ['demo'] });
  assert.deepEqual(await act('scripts', { packageJson: write(f.root, 'package.json', '{"scripts":{"dev":"x","test":"y"}}') }), ['dev', 'test']);
  assert.deepEqual(await act('scripts', { packageJson: write(f.root, 'other.json', '{"scripts":{"dev":"x"}}') }), []);
  assert.equal((await act('macros', {})).find(item => item.name === 'PROJECT_DIR').preview, f.root);
  await selection.used(gone);
  const { ids, configurations } = await act('apply', { rows: [all, lib], removed: [gone], order: [web, 'new-1', 'new-2'], templates: { jar: { ...Model.defaults('jar'), vmArgs: '-Xmx2g' } }, selected: 'new-2' });
  assert.deepEqual(configurations.map(item => [item.type, item.name]), [['application', 'Web'], ['compound', 'All'], ['gradle', 'Lib']]);
  assert.deepEqual([f.store.get(ids['new-2']).values.configurations, selection.get(), f.store.template('jar').vmArgs], [[ids['new-1'], web], { selected: ids['new-2'], recent: [], pinned: [], expanded: false }, '-Xmx2g']);
  await assert.rejects(act('apply', { rows: [row('gradle', ' Lib ', {}, { key: 'again' })] }), /two configurations named Lib/u);
  await act('run', { id: web, debug: true });
  assert.deepEqual([ran, selection.get().recent], [[[web, { debug: true, asked: true }]], [web]]);
  trust.on = false;
  await assert.rejects(act('apply', { rows: [lib] }), /Trust this workspace/u);
  await act('close');
  await assert.rejects(act('check', { rows: [] }), /Open Run\/Debug Configurations again/u);
});

test('each mode has configurations of its own, and a choice of its own', async t => {
  const f = fixture(t), commands = new Map(); let mode = 'intellij';
  const selection = createRunSelection(f.state, { getMode: () => mode }), vscode = { workspace: { isTrusted: true }, window: {}, commands: { registerCommand(name, run) { commands.set(name, run); return { dispose() {} }; } } };
  const dialog = registerRunConfigurationDialog(vscode, { store: f.store, workbench: f.workbench, selection, getMode: () => mode }); t.after(() => dialog.dispose());
  const script = (name, more) => row('database-script', name, { scriptText: 'select 1', targets: [{ id: 'shop' }] }, more);
  const web = await f.store.save(row('application', 'Web', { mainClass: 'demo.Web', projectUri: f.project.uri })), nightly = await f.store.save(script('Nightly'));
  const [java, sql, mixed, empty] = [await f.store.save(row('compound', 'Programs', { configurations: [web] })), await f.store.save(row('compound', 'Scripts', { configurations: [nightly] })), await f.store.save(row('compound', 'Mixed', { configurations: [web, nightly] })), await f.store.save(row('compound', 'Empty'))];
  // A compound that starts itself through another one ends the search.
  const round = await f.store.save(row('compound', 'Round')); await f.store.save({ ...f.store.get(round), values: { ...f.store.get(round).values, configurations: [round, sql] } });
  const open = async options => { const state = await commands.get(COMMANDS.open)(options); return { ...state, names: state.configurations.map(item => item.name), act: (action, request) => commands.get(COMMANDS.action)({ sessionId: state.sessionId, action, ...request }) }; };
  await selection.used(web);
  let now = await open(); assert.deepEqual([now.names, now.selectedId, now.others.map(item => [item.type, item.name])], [['Web', 'Empty', 'Mixed', 'Programs'], web, [['compound', 'Round'], ['compound', 'Scripts'], ['database-script', 'Nightly']]]);
  mode = 'datagrip'; assert.equal(selection.get().selected, null); await selection.used(nightly);
  now = await open(); assert.deepEqual([now.names, now.selectedId], [['Empty', 'Mixed', 'Round', 'Scripts', 'Nightly'], nightly]);
  // The part of a compound that this mode does not show still counts for it.
  assert.deepEqual(await now.act('check', { rows: [{ key: 'x', type: 'compound', name: 'Mixed', values: { ...Model.defaults('compound'), configurations: [web] } }] }), {});
  // The order told here leaves that of the other mode alone.
  mode = 'intellij'; await (await open()).act('apply', { rows: [], removed: [], order: [web, java, mixed, empty] }); mode = 'datagrip'; now = await open();
  const done = await now.act('apply', { rows: [script('Hourly', { key: 'new' })], removed: [], order: ['new', nightly, sql], selected: 'new' });
  assert.deepEqual([done.configurations.map(item => item.name).filter(name => /ly$/.test(name)), done.others.map(item => item.name)], [['Hourly', 'Nightly'], ['Web', 'Programs']]);
  mode = 'intellij'; assert.deepEqual([selection.get().selected, (await open()).names], [web, ['Web', 'Programs', 'Mixed', 'Empty']]);
  // Both may use a name; one mode may not use it twice.
  mode = 'datagrip'; await (await open()).act('apply', { rows: [row('compound', 'Programs', { configurations: [nightly] }, { key: 'same' })] });
  await assert.rejects((await open()).act('apply', { rows: [row('compound', 'Mixed', { configurations: [nightly] }, { key: 'again' })] }), /two configurations named Mixed/u);
  // One that is opened by name is there, whatever the mode.
  now = await open({ selectedId: web }); assert.deepEqual([now.names.includes('Web'), now.selectedId, now.others.some(item => item.name === 'Web')], [true, web, false]);
});
