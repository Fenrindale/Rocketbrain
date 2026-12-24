'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setFlagsFromString } = require('node:v8');
const { runInNewContext } = require('node:vm');
const java = require('../src/spring/java');

// Counts the parses of the real parser. The model takes the function when it is loaded, so this stands before it.
const parsed = [], { parseJavaFile } = java;
java.parseJavaFile = (file, options) => { parsed.push(file.uri.split('/').at(-1)); return parseJavaFile(file, options); };

const { analyzeSpring, springPlaces } = require('../src/spring/model');
const { keepSources } = require('../src/spring/kept-sources');
const { registerAnalysisTree } = require('../src/analysis-tree');
const { springProject, Range, EventEmitter } = require('./helpers/spring-project');

const HEAD = ['package shop;', 'import org.springframework.stereotype.Component;', 'import org.springframework.beans.factory.annotation.*;', 'import org.springframework.boot.context.properties.ConfigurationProperties;', ''].join('\n');
const MAIN = 'src/main/java/shop/', SETTINGS = 'src/main/resources/application.properties';
const unit = (name, body = '', above = '@Component ', below = '') => `${HEAD}${above}class ${name} ${below}{\n${body}\n}\n`;
const shop = () => ({
  [MAIN + 'Port.java']: 'package shop;\ninterface Port {}\n',
  [MAIN + 'Red.java']: unit('Red', '', '@Component ', 'implements Port '),
  [MAIN + 'Blue.java']: unit('Blue', '', '@Component ', 'implements Port '),
  [MAIN + 'Till.java']: unit('Till', '  @Autowired Port port;\n  @Value("${shop.name}") String name;\n  int sum() { return 1; }'),
  [MAIN + 'Limits.java']: unit('Limits', '  private String most;\n  public void setMost(String value) { most = value; }', '@Component @ConfigurationProperties("shop") '),
  [SETTINGS]: 'shop.name=Corner\nshop.most=7\n'
});
const NEVER = { isCancellationRequested: false };

/** The model of the files as they are now, made anew from nothing kept. */
function anew(project, options = {}) {
  const open = new Map(project.vscode.workspace.textDocuments.map(document => [document.uri.toString(), document.getText()]));
  const files = pattern => [...project.disk].sort(([a], [b]) => a < b ? -1 : 1).filter(([name]) => pattern.test(name) && !/(?:^|\/)(?:target|build)\//.test(name) && !name.split('/').some(part => project.hiddenFolders.has(part)))
    .map(([name, text]) => { const uri = project.at(name).toString(); return { uri, text: open.get(uri) ?? text }; });
  return analyzeSpring(files(/\.java$/), files(/(?:^|\/)application[^/]*\.(?:properties|yml|yaml)$/), { activeProfiles: [], properties: {}, basePackages: [], closedWorld: false, parameterNames: false, ...options });
}
async function isUpToDate(project, message) {
  const { revision, truncated, ...model } = await project.spring.analyze(), wanted = anew(project);
  assert.deepEqual(model, wanted, message);
  assert.equal(truncated, false);
  const shown = [...project.problems].flatMap(([name, items]) => items.map(item => [project.at(name).toString(), item.code, item.message, item.range.start.line, item.range.end.character]));
  assert.deepEqual(shown.sort(), wanted.diagnostics.map(item => [item.uri, item.code, item.message, item.range.start.line, item.range.end.character]).sort(), message);
}
const lines = text => new Range(text.line, text.character, text.line, text.character);
const actionsAt = (project, document, position) => project.providers.actions.provideCodeActions(document, lines(position), { diagnostics: [] }, NEVER);
async function started(t, files = shop(), options) {
  const project = springProject(files, options);
  t.after(() => project.dispose());
  await project.spring.analyze();
  project.asked(); project.stats.length = 0; parsed.length = 0;
  return project;
}

test('typing in one file searches nothing, reads nothing and parses this file only, whoever asks', async t => {
  const project = await started(t), till = project.open(MAIN + 'Till.java'), source = till.getText();
  for (let key = 1; key <= 15; key++) {
    till.edit(source.replace('return 1;', `return 1; /* ${'x'.repeat(key)} */`));
    const bean = till.positionOf('port;'), value = till.positionOf('Value('), plain = till.positionOf('return');
    assert.deepEqual(await actionsAt(project, till, plain), []);
    assert.equal((await actionsAt(project, till, bean)).length, 2, 'the quick fix of the unclear injection');
    assert.match((await project.providers.hover.provideHover(till, value, NEVER)).contents.value, /Value: Corner/);
    assert.equal(await project.providers.hover.provideHover(till, plain, NEVER), null);
    assert.deepEqual((await project.providers.definition.provideDefinition(till, value, NEVER)).map(item => item.uri.toString().split('/').at(-1)), ['application.properties']);
    assert.equal((await project.providers.symbols.provideWorkspaceSymbols('till', NEVER)).length, 1);
    assert.equal((await project.spring.qualifierInputs(project.at('').toString().replace(/\/$/, ''))).valid(), true);
  }
  assert.deepEqual(project.asked(), { searches: 0, reads: [] });
  assert.deepEqual(project.stats, []);
  assert.deepEqual(parsed, Array(15).fill('Till.java'));
  await isUpToDate(project);
});

test('a place without an injection is answered while the project is still searched', async t => {
  let release;
  const project = springProject(shop());
  project.gate = new Promise(resolve => { release = resolve; });
  t.after(() => { release(); project.dispose(); });
  const till = project.open(MAIN + 'Till.java'), port = project.open(MAIN + 'Port.java');
  const answers = Promise.all([
    actionsAt(project, till, till.positionOf('return')), actionsAt(project, till, till.positionOf('String name')), actionsAt(project, port, port.positionOf('Port')),
    project.providers.hover.provideHover(till, till.positionOf('return'), NEVER), project.providers.definition.provideDefinition(till, till.positionOf('sum'), NEVER)]);
  assert.deepEqual(await Promise.race([answers, new Promise(resolve => setImmediate(() => resolve('waits')))]), [[], [], [], null, []]);
  assert.deepEqual(project.searches, []);
  let answered = false;
  const fix = actionsAt(project, till, till.positionOf('port;')).then(found => { answered = true; return found; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(answered, false, 'an injection needs the other files');
  release();
  assert.deepEqual((await fix).map(action => action.title), ['Qualify port with blue', 'Qualify port with red']);
});

test('a document that is too large for the model is not parsed for its places', async t => {
  const name = MAIN + 'Large.java', project = await started(t, { ...shop(), [name]: unit('Large', '  @Autowired Port port;\n  int sum() { return 1; }') + `// ${'x'.repeat(1024 * 1024)}` }), large = project.open(name);
  for (const place of ['port;', 'return']) {
    large.edit('\n' + large.getText());
    assert.deepEqual(await actionsAt(project, large, large.positionOf(place)), []);
    assert.equal(await project.providers.hover.provideHover(large, large.positionOf(place), NEVER), null);
    assert.deepEqual(await project.providers.definition.provideDefinition(large, large.positionOf(place), NEVER), []);
  }
  assert.deepEqual(parsed, []);
});

test('a field of configuration properties leads to its key right after an edit above it', async t => {
  const project = await started(t), limits = project.open(MAIN + 'Limits.java');
  limits.edit(limits.getText().replace('class Limits', '\n\nclass Limits'));
  const [target] = await project.providers.definition.provideDefinition(limits, limits.positionOf('most;'), NEVER);
  assert.deepEqual([target.uri.toString().split('/').at(-1), target.range.start.line], ['application.properties', 1]);
  assert.deepEqual(project.asked(), { searches: 0, reads: [] });
});

test('the rests between the keys start no search and set only the problems that changed', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const project = springProject({ ...shop(), [MAIN + 'Desk.java']: unit('Desk', '  @Autowired Port port;') }), rest = async () => { t.mock.timers.tick(400); await new Promise(resolve => setImmediate(resolve)); };
  t.after(() => project.dispose());
  await rest(); await project.spring.analyze();
  const till = project.open(MAIN + 'Till.java'), source = till.getText();
  assert.deepEqual([...project.problems.keys()].sort(), [MAIN + 'Desk.java', MAIN + 'Till.java']);
  project.asked(); project.marks.length = 0;
  for (let key = 1; key <= 5; key++) { till.edit(source.replace('  @Autowired', '\n'.repeat(key) + '  @Autowired')); await rest(); assert.equal(project.problems.get(MAIN + 'Till.java')[0].range.start.line, till.positionOf('port;').line); }
  assert.deepEqual(project.asked(), { searches: 0, reads: [] });
  assert.deepEqual(project.marks, Array(5).fill('set ' + MAIN + 'Till.java'), 'the problem of the other file stays as it is');

  // The marks of the editor moved with the text while it changed there and back, so they are set again.
  project.marks.length = 0;
  const now = till.getText(); till.edit(''); till.edit(now); await rest();
  assert.deepEqual(project.marks, ['set ' + MAIN + 'Till.java']);
  project.marks.length = 0;
  till.edit(now.replace('@Autowired Port port;', '')); await rest();
  assert.deepEqual(project.marks, ['delete ' + MAIN + 'Till.java']);
  assert.deepEqual([...project.problems.keys()], [MAIN + 'Desk.java']);
});

test('files made, changed, deleted and renamed by another program are seen at the next request', async t => {
  const project = await started(t), green = unit('Green', '', '@Component ', 'implements Port ');
  const names = async () => (await project.spring.analyze()).beans.map(bean => bean.name).sort();
  project.outside.write(MAIN + 'Green.java', green);
  assert.deepEqual(await names(), ['blue', 'green', 'limits', 'red', 'till']);
  assert.deepEqual(project.asked().reads, [MAIN + 'Green.java'], 'only the new file is read');
  await isUpToDate(project);
  project.outside.write(MAIN + 'Green.java', green.replace('@Component', '@Component("lime")'));
  assert.deepEqual(await names(), ['blue', 'lime', 'limits', 'red', 'till']);
  assert.deepEqual(project.asked(), { searches: 0, reads: [MAIN + 'Green.java'] });
  project.outside.write(SETTINGS, 'shop.name=Market\n');
  assert.equal((await project.spring.analyze()).injections.find(item => item.name === 'name').resolution.value, 'Market');
  assert.deepEqual(project.asked(), { searches: 0, reads: [SETTINGS] });
  project.outside.move(MAIN + 'Green.java', MAIN + 'Olive.java');
  assert.equal((await project.spring.analyze()).beans.find(bean => bean.name === 'lime').uri.split('/').at(-1), 'Olive.java');
  project.outside.remove(MAIN + 'Olive.java');
  assert.deepEqual(await names(), ['blue', 'limits', 'red', 'till']);
  await isUpToDate(project);
});

test('a folder that goes, comes or gets another name brings its files along, although only its own name is told', async t => {
  const project = await started(t, { ...shop(), [MAIN + 'extra/Green.java']: unit('Green'), [MAIN + 'extra/deep/Pink.java']: unit('Pink') });
  project.outside.remove(MAIN + 'extra');
  await isUpToDate(project, 'deleted'); assert.equal(project.spring.snapshot().beans.length, 4);
  project.outside.moveIn(MAIN + 'extra', { 'Green.java': unit('Green', '  @Autowired Port port;'), 'org.shop.parts/Gold.java': unit('Gold') });
  await isUpToDate(project, 'put back with other files'); assert.equal(project.spring.snapshot().beans.length, 6);
  project.outside.move(MAIN + 'extra', MAIN + 'more');
  await isUpToDate(project, 'renamed'); assert.ok(project.spring.snapshot().beans.some(bean => bean.uri.endsWith('/more/Green.java')));
  project.outside.move(MAIN + 'more', 'target/more');
  await isUpToDate(project, 'moved to a folder that is not searched'); assert.equal(project.spring.snapshot().beans.length, 4);
  project.outside.move('target/more', MAIN + 'more');
  await isUpToDate(project, 'and back'); assert.equal(project.spring.snapshot().beans.length, 6);
});

test('the files of a folder that moved or went are let go, and those of an open one stay', async t => {
  setFlagsFromString('--expose-gc'); const collect = runInNewContext('gc');
  const project = springProject({ ...shop(), [MAIN + 'extra/Green.java']: unit('Green'), [MAIN + 'extra/Pink.java']: unit('Pink'), 'extra/application-night.yml': 'shop: 1\n' }), sources = keepSources(project.vscode, () => undefined);
  t.after(() => { sources.dispose(); project.dispose(); });
  project.open(MAIN + 'extra/Pink.java');
  /** The files that were read, held by nobody but those who keep them. */
  const read = async () => { const { java, properties } = await sources.read([]); return new Map([...java.files, ...properties.files].map(file => [project.nameOf(file.uri), new WeakRef(file)])); };
  const kept = async files => { await new Promise(resolve => setImmediate(resolve)); collect(); return [...files].filter(([, file]) => file.deref()).map(([name]) => name).sort(); };
  const first = await read(), rest = Object.keys(shop()); assert.deepEqual(await kept(first), [...first.keys()].sort());
  project.outside.move('extra', 'more'); project.outside.move(MAIN + 'extra', MAIN + 'more');
  const second = await read(); assert.deepEqual(await kept(first), [...rest, MAIN + 'extra/Pink.java'].sort());
  project.vscode.workspace.textDocuments[0].close(); project.outside.remove('more'); project.outside.remove(MAIN + 'more');
  await read(); assert.deepEqual([await kept(first), await kept(second)], [[...rest].sort(), [...rest].sort()]);
});

test('files made, deleted and renamed in the app are seen before the disk is told of', async t => {
  const project = await started(t);
  project.inside.create(MAIN + 'Green.java', unit('Green'));
  await isUpToDate(project, 'made'); assert.equal(project.spring.snapshot().beans.length, 5);
  project.inside.rename(MAIN.slice(0, -1), 'src/main/java/market');
  await isUpToDate(project, 'folder renamed'); assert.ok(project.spring.snapshot().beans.every(bean => bean.uri.includes('/market/')));
  project.inside.remove('src/main/java/market/Green.java');
  await isUpToDate(project, 'deleted'); assert.equal(project.spring.snapshot().beans.length, 4);
  project.inside.rename(SETTINGS, 'src/main/resources/application-night.properties');
  await isUpToDate(project, 'settings renamed');
});

test('an open document counts as it is, and gives its place back to the file when it is closed', async t => {
  const project = await started(t), red = project.open(MAIN + 'Red.java'), till = project.open(MAIN + 'Till.java');
  const names = async () => (await project.spring.analyze()).beans.map(bean => bean.name).sort();
  assert.deepEqual(project.asked(), { searches: 0, reads: [] });
  red.edit(red.getText().replace('@Component', '@Component("crimson")'));
  assert.deepEqual((await actionsAt(project, till, till.positionOf('port;'))).map(action => action.title), ['Qualify port with blue', 'Qualify port with crimson'], 'an edit in another file that is not saved');
  red.close();
  assert.deepEqual(await names(), ['blue', 'limits', 'red', 'till'], 'closed without saving');
  assert.deepEqual(project.asked(), { searches: 0, reads: [] });
  const again = project.open(MAIN + 'Red.java');
  again.edit(again.getText().replace('@Component', '@Component("scarlet")'));
  await names(); again.save(); again.close();
  assert.deepEqual(await names(), ['blue', 'limits', 'scarlet', 'till'], 'closed after saving');
  await isUpToDate(project);
  // The text of an opened document may differ from its file, for example where unsaved text of the last session comes back.
  project.disk.set(MAIN + 'Blue.java', project.disk.get(MAIN + 'Blue.java').replace('@Component', '@Component("navy")'));
  project.open(MAIN + 'Blue.java');
  assert.deepEqual(await names(), ['limits', 'navy', 'scarlet', 'till']);
});

test('saving changes nothing: the model stays and no file is read', async t => {
  const project = await started(t), till = project.open(MAIN + 'Till.java');
  till.edit(till.getText() + '\n');
  const model = await project.spring.analyze(), { revision } = model;
  till.save();
  assert.equal(await project.spring.analyze(), model);
  assert.equal(model.revision, revision);
  assert.deepEqual(project.asked(), { searches: 0, reads: [] });
});

test('what a build writes beside the sources starts nothing, and many new names cost one search', async t => {
  const project = await started(t), model = project.spring.snapshot();
  for (let i = 0; i < 50; i++) { project.outside.write(`target/generated-sources/G${i}.java`, unit('G' + i)); project.outside.write(`out/production/G${i}.class`, ''); project.outside.write(`module/build/application-${i}.yml`, 'a: 1\n'); }
  assert.equal(await project.spring.analyze(), model);
  assert.deepEqual([project.asked(), project.stats], [{ searches: 0, reads: [] }, []]);
  for (let i = 0; i < 50; i++) project.outside.write(`logs/day-${i}`, '');
  assert.equal(await project.spring.analyze(), model);
  assert.deepEqual([project.asked(), project.stats], [{ searches: 2, reads: [] }, []]);
  project.outside.write('logs/last', '');
  assert.equal(await project.spring.analyze(), model);
  assert.deepEqual([project.asked(), project.stats], [{ searches: 0, reads: [] }, ['logs/last']]);
});

test('a file the search passes over is searched for once, and found when the excluded files change', async t => {
  const project = await started(t, { ...shop(), 'old/Green.java': unit('Green') });
  project.hiddenFolders.add('old'); project.fire('onDidChangeConfiguration', { affectsConfiguration: name => name === 'files.exclude' });
  await isUpToDate(project); assert.equal(project.spring.snapshot().beans.length, 4);
  project.asked();
  for (let turn = 0; turn < 4; turn++) { project.outside.write('old/Green.java', unit('Green') + '\n'.repeat(turn)); await project.spring.analyze(); }
  assert.equal(project.asked().searches, 1);
  project.hiddenFolders.clear(); project.fire('onDidChangeConfiguration', { affectsConfiguration: name => name === 'files.exclude' });
  await isUpToDate(project); assert.equal(project.spring.snapshot().beans.length, 5);
});

/** The clock of the seconds that pass between two questions. */
function clockOf(t) { const clock = { now: Date.now() }; t.mock.method(Date, 'now', () => clock.now); return () => { clock.now += 10_000; }; }

test('what files.watcherExclude leaves out is looked at again after some seconds, and only that', async t => {
  const pass = clockOf(t), made = 'generated/shop/', settings = { watcherExclude: { '**/generated/**': true, '**/target/**': true } }, project = await started(t, { ...shop(), [made + 'Grey.java']: unit('Grey') }, { settings }); let told = 0; project.spring.onDidChange(() => told++);
  const beans = async () => (await project.spring.analyze()).beans.map(bean => bean.name).filter(name => !['blue', 'limits', 'red', 'till'].includes(name)).sort(), asked = () => [project.asked(), project.stats.splice(0).sort(), told], { revision } = await project.spring.analyze();
  // A generator writes another text of the same length and one more file. Nobody tells of it.
  project.disk.set(made + 'Grey.java', unit('Pink')); project.disk.set(made + 'Extra.java', unit('Extra'));
  assert.deepEqual(await beans(), ['grey']); assert.deepEqual(asked(), [{ searches: 0, reads: [] }, [], 0]);
  pass(); assert.deepEqual(await beans(), ['extra', 'pink']); assert.deepEqual(asked(), [{ searches: 2, reads: [made + 'Extra.java', made + 'Grey.java'] }, [made + 'Extra.java', made + 'Grey.java'], 1]); await isUpToDate(project);
  const model = await project.spring.analyze(); assert.notEqual(model.revision, revision); asked();
  // The same files in another order make the same model.
  const first = project.disk.get(made + 'Grey.java'); project.disk.delete(made + 'Grey.java'); project.disk.set(made + 'Grey.java', first);
  pass(); assert.equal(await project.spring.analyze(), model); assert.deepEqual(asked(), [{ searches: 2, reads: [] }, [made + 'Extra.java', made + 'Grey.java'], 1]); assert.equal(await project.spring.analyze(), model); assert.deepEqual(asked(), [{ searches: 0, reads: [] }, [], 1]);
  project.disk.delete(made + 'Extra.java'); pass(); assert.deepEqual(await beans(), ['pink']);
  // Without Spring support nobody looks.
  settings.enabled = false; project.fire('onDidChangeConfiguration', { affectsConfiguration: name => name === 'rocketbrain.spring' }); const none = await project.spring.analyze(); asked(); pass(); assert.equal(await project.spring.analyze(), none); assert.deepEqual(asked().slice(0, 2), [{ searches: 0, reads: [] }, []]);
});

test('where nothing is watched every file is compared, and where all is told nobody looks', async t => {
  const pass = clockOf(t), share = await started(t, shop(), { settings: { watcherExclude: { '**': true } } }), usual = await started(t, shop(), { settings: { watcherExclude: { '**/.git/objects/**': true, '**/node_modules/*/**': true, '**/target/**': true } } });
  for (const project of [share, usual]) project.disk.set(MAIN + 'Red.java', shop()[MAIN + 'Red.java'].replace('class Red', 'class Tan')); pass();
  assert.ok((await share.spring.analyze()).beans.some(bean => bean.name === 'tan')); assert.deepEqual([share.asked(), share.stats.length], [{ searches: 2, reads: [MAIN + 'Red.java'] }, 6]);
  assert.ok(!(await usual.spring.analyze()).beans.some(bean => bean.name === 'tan')); assert.deepEqual([usual.asked(), usual.stats], [{ searches: 0, reads: [] }, []]);
  // Left out from now on, it is looked at, and at once.
  usual.settings.watcherExclude = { [`${MAIN}**`]: true }; usual.fire('onDidChangeConfiguration', { affectsConfiguration: name => name === 'files.watcherExclude' }); assert.ok((await usual.spring.analyze()).beans.some(bean => bean.name === 'tan'));
});

test('a look that takes longer than those seconds counts for everybody who waited for it', async t => {
  const pass = clockOf(t), share = await started(t, shop(), { settings: { watcherExclude: { '**': true } } }); let free; share.gate = new Promise(resolve => { free = resolve; });
  pass(); const waiting = [1, 2, 3].map(() => share.spring.analyze()); await new Promise(resolve => setImmediate(resolve)); pass(); free(); await Promise.all(waiting); assert.deepEqual([share.asked(), share.stats.length], [{ searches: 2, reads: [] }, 6]);
  pass(); await share.spring.analyze(); assert.deepEqual(share.asked(), { searches: 2, reads: [] });
});

test('a folder that joins the project and leaves it again is seen', async t => {
  const project = springProject({ ...shop(), 'second/Green.java': unit('Green') }), folders = () => project.fire('onDidChangeWorkspaceFolders', { added: [], removed: [] });
  t.after(() => project.dispose());
  project.hiddenFolders.add('second');
  await isUpToDate(project); assert.equal(project.spring.snapshot().beans.length, 4);
  project.hiddenFolders.clear(); folders();
  await isUpToDate(project, 'joined'); assert.equal(project.spring.snapshot().beans.length, 5);
  project.hiddenFolders.add('second'); folders();
  await isUpToDate(project, 'left'); assert.equal(project.spring.snapshot().beans.length, 4);
});

test('other settings make another model of the files that are kept', async t => {
  const project = await started(t, { ...shop(), 'night/application.properties': 'shop.name=Bar\n' }), changed = () => project.fire('onDidChangeConfiguration', { affectsConfiguration: name => name === 'rocketbrain.spring' });
  const value = async () => (await project.spring.analyze()).injections.find(item => item.name === 'name').resolution.value;
  for (const [root, wanted] of [['night', 'Bar'], ['src/main/resources', 'Corner']]) { project.settings.configurationRoots = [root]; changed(); assert.equal(await value(), wanted); }
  project.settings.activeProfiles = ['late']; changed();
  assert.deepEqual([...(await project.spring.analyze()).profiles], ['late']);
  project.settings['diagnostics.enabled'] = false; changed();
  await project.spring.analyze(); assert.equal(project.problems.size, 0);
  assert.deepEqual(project.asked(), { searches: 0, reads: [] });
});

test('a change that arrives while the files are read is not lost', async t => {
  const project = await started(t);
  let release;
  project.gate = new Promise(resolve => { release = resolve; });
  project.outside.write(MAIN + 'Green.java', unit('Green'));
  const early = project.spring.analyze();
  await new Promise(resolve => setImmediate(resolve));
  project.outside.write(MAIN + 'Gold.java', unit('Gold'));
  release(); await early;
  await isUpToDate(project); assert.equal(project.spring.snapshot().beans.length, 6);
});

test('everyone who waits gets the model of the files as they are', async t => {
  const project = await started(t), { fs } = project.vscode.workspace, { readFile } = fs, till = project.open(MAIN + 'Till.java'), source = till.getText();
  let release; const wait = new Promise(resolve => { release = resolve; });
  fs.readFile = async uri => { await wait; return readFile(uri); };
  till.edit(source.replace('@Component', '@Component("first")')); project.outside.write(SETTINGS, 'shop.name=Market\n');
  void project.spring.analyze();
  await new Promise(resolve => setImmediate(resolve));
  till.edit(source.replace('@Component', '@Component("second")')); // Its text was read already, the settings are still waited for.
  const answers = Promise.all([project.spring.analyze(), project.spring.analyze(), project.spring.analyze()]);
  release();
  assert.deepEqual((await answers).map(model => model.beans.some(bean => bean.name === 'second')), [true, true, true]);
});

test('a folder that is gone before the search that found its files ends does not stay', async t => {
  const project = await started(t);
  let release; project.gate = new Promise(resolve => { release = resolve; });
  project.outside.write(MAIN + 'Gold.java', unit('Gold')); project.outside.moveIn(MAIN + 'extra', { 'Green.java': unit('Green') });
  const early = project.spring.analyze();
  await new Promise(resolve => setImmediate(resolve));
  project.outside.remove(MAIN + 'extra');
  release(); await early;
  await isUpToDate(project); assert.equal(project.spring.snapshot().beans.length, 5);
});

test('a document that is closed without saving while the files are read does not leave its text behind', async t => {
  const project = await started(t), { fs } = project.vscode.workspace, { readFile } = fs, till = project.open(MAIN + 'Till.java');
  let release; const wait = new Promise(resolve => { release = resolve; });
  fs.readFile = async uri => { await wait; return readFile(uri); };
  till.edit(till.getText().replace('@Component', '@Component("drawer")'));
  project.outside.write(MAIN + 'Port.java', 'package shop;\ninterface Port {}\n\n');
  const early = project.spring.analyze();
  await new Promise(resolve => setImmediate(resolve));
  till.close(); release(); await early;
  await isUpToDate(project); assert.ok(project.spring.snapshot().beans.some(bean => bean.name === 'till'));
});

test('a search that failed is tried again and Refresh reads every file', async t => {
  const project = await started(t), { findFiles } = project.vscode.workspace;
  project.vscode.workspace.findFiles = async () => { throw Error('the search was stopped'); };
  project.outside.write(MAIN + 'Green.java', unit('Green'));
  await assert.rejects(project.spring.analyze(), /stopped/);
  project.vscode.workspace.findFiles = findFiles;
  await isUpToDate(project); assert.equal(project.spring.snapshot().beans.length, 5);
  project.asked();
  project.disk.set(MAIN + 'Green.java', unit('Lime')); // A change that no event tells of.
  await project.commands.get('rocketbrain.spring.refresh')();
  await isUpToDate(project);
  assert.deepEqual([project.asked().searches, project.spring.snapshot().beans.find(bean => bean.uri.endsWith('/Green.java')).name], [2, 'lime']);
});

test('the model stands in the same order whatever order the files are found in', async t => {
  const first = (await (await started(t)).spring.analyze()), other = await (await started(t, Object.fromEntries(Object.entries(shop()).reverse()))).spring.analyze();
  assert.deepEqual(first.beans.map(bean => bean.name), ['blue', 'limits', 'red', 'till']);
  for (const kind of ['beans', 'injections', 'diagnostics']) assert.deepEqual(other[kind], first[kind], kind);
});

test('the analysis tree lists the entities and the embeddables by their names', async t => {
  const project = await started(t), type = name => ({ name, uri: 'file:///work/shop/' + name + '.java', range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } }, attributes: [] });
  const model = { entities: ['Person', 'customer', 'Address'].map(type), embeddables: ['Price', 'Colour'].map(type) };
  const tree = registerAnalysisTree({}, project.vscode, { spring: project.spring, jpa: { snapshot: async () => model } }); t.after(() => tree.dispose());
  const rows = (await project.providers.tree.getChildren()).flatMap(root => root.children), below = label => rows.find(item => item.label === label).children.map(item => item.label);
  assert.deepEqual(below('Entities'), ['Address', 'customer', 'Person']);
  assert.deepEqual(below('Embeddables'), ['Colour', 'Price']);
  assert.deepEqual(model.entities.map(entity => entity.name), ['Person', 'customer', 'Address'], 'the model itself stays as it is');
});

test('the bean graph knows its sources by their text', async t => {
  const project = await started(t), shown = [];
  project.vscode.workspace.openTextDocument = async uri => { const document = project.vscode.workspace.textDocuments.find(item => item.uri.toString() === uri.toString()) ?? project.open(uri.toString().split('/work/shop/')[1]); document.validateRange = range => range; return document; };
  project.vscode.window.showTextDocument = async document => { shown.push(document.uri.toString().split('/').at(-1)); };
  const report = await project.spring.beanGraph.capture(), bean = name => ({ kind: 'bean', id: report.nodes.find(node => node.name === name).id });
  await project.spring.beanGraph.reveal(report, bean('red'));
  const till = project.open(MAIN + 'Till.java');
  till.edit(till.getText() + '\n');
  await assert.rejects(project.spring.beanGraph.reveal(report, bean('red')), /Spring source changed/);
  await project.spring.analyze();
  await assert.rejects(project.spring.beanGraph.reveal(report, bean('blue')), /Spring source changed/);
  await project.spring.beanGraph.reveal(await project.spring.beanGraph.capture(), bean('blue'));
  assert.deepEqual(shown, ['Red.java', 'Blue.java']);
  // A folder that came unseen by name makes another model too.
  const before = await project.spring.beanGraph.capture();
  project.outside.moveIn(MAIN + 'extra', { 'Green.java': unit('Green') });
  await project.spring.analyze();
  await assert.rejects(project.spring.beanGraph.reveal(before, bean('red')), /Spring source changed/);
});

test('the analysis tree asks again when one of its models is another one, not at every saved file', async t => {
  const project = await started(t, shop()), jpaChanged = new EventEmitter(), asked = { roots: 0 };
  project.spring.runtime = { snapshot: () => ({ state: 'connected', contexts: [{ id: 'shop', beans: [{ name: 'red' }, { name: 'lime' }] }] }) };
  const tree = registerAnalysisTree({}, project.vscode, { spring: project.spring, jpa: { snapshot: async () => { asked.roots++; return { entities: [] }; }, onDidChange: jpaChanged.event } });
  t.after(() => tree.dispose());
  let refreshed = 0;
  project.providers.tree.onDidChangeTreeData(() => { refreshed++; });
  const beans = async () => (await project.providers.tree.getChildren())[0].children.find(item => item.label === 'Bean contexts').children[0].children.map(item => [item.label, item.command?.arguments[1].selection.start.line]);
  assert.deepEqual(await beans(), [['red', 4], ['lime', undefined]]);
  const notes = project.open('notes.properties'), red = project.open(MAIN + 'Red.java');
  notes.edit('a=1'); notes.save(); red.save();
  await project.spring.analyze();
  assert.equal(refreshed, 0);
  red.edit('\n' + red.getText()); await project.spring.analyze();
  assert.equal(refreshed, 1);
  assert.deepEqual(await beans(), [['red', 5], ['lime', undefined]]);
  assert.equal(refreshed, 1, 'drawing the tree asks for no other drawing');
  jpaChanged.fire();
  assert.equal(refreshed, 2);
  assert.deepEqual(project.asked(), { searches: 0, reads: [] });
});

test('the analysis tree follows saved Java files where the Spring model does not tell of its changes', async t => {
  const project = await started(t), { onDidChange, ...spring } = project.spring;
  const tree = registerAnalysisTree({}, project.vscode, { spring, jpa: { snapshot: async () => ({ entities: [] }) } });
  t.after(() => tree.dispose());
  let refreshed = 0;
  project.providers.tree.onDidChangeTreeData(() => { refreshed++; });
  project.open('notes.properties').save();
  assert.equal(refreshed, 0);
  project.open(MAIN + 'Red.java').save();
  assert.equal(refreshed, 1);
});

for (const overlapping of [false, true]) test(`any order of edits, saves and changes on the disk ends in the model of the files as they are${overlapping ? ', also while they are read' : ''}`, async t => {
  let seed = 7; const next = most => (seed = seed * 48271 % 2147483647) % most;
  const project = await started(t), open = new Map(), bodies = ['', '  @Autowired Port port;', '  Till(Port a, Red b) {}', '  @Value("${shop.most}") String text;', '  /*'];
  const text = name => next(5) ? unit(name, bodies[next(bodies.length)], next(4) ? '@Component ' : '', next(2) ? 'implements Port ' : '') : `package shop;\ninterface ${name} extends Port {}\n`;
  for (let step = 0; step < 400; step++) {
    const names = [...project.disk.keys()], folders = [MAIN, MAIN + 'a/', MAIN + 'b/', MAIN + 'b/c/', 'target/a/'], name = names[next(names.length)], fresh = folders[next(5)] + 'N' + next(12) + '.java', where = next(2) ? project.inside : project.outside;
    const quit = gone => { for (const [file, document] of open) if (!gone || file === gone || file.startsWith(gone + '/')) { open.delete(file); document.close(); } };
    if (overlapping) { if (next(2)) void project.spring.analyze(); for (let turns = next(25); turns--;) await null; }
    switch (next(12)) {
      case 0: case 1: case 2: case 3: if (project.disk.has(fresh)) project.outside.write(fresh, text('N')); else if (where === project.inside) where.create(fresh, text('N')); else where.write(fresh, text('N')); break;
      case 4: if (name !== SETTINGS) { quit(name); where.remove(name); } break;
      case 5: { const folder = name.startsWith(MAIN) && name.slice(MAIN.length).includes('/') ? name.slice(0, name.lastIndexOf('/')) : undefined, to = MAIN + 'r' + step; if (folder) { quit(folder); (where.move ?? where.rename)(folder, to); } break; }
      case 6: { const folder = name.startsWith(MAIN) && name.slice(MAIN.length).includes('/') ? name.slice(0, name.lastIndexOf('/')) : undefined; if (folder) { quit(folder); where.remove(folder); } break; }
      case 7: if (!open.has(name)) open.set(name, project.open(name)); break;
      case 8: case 9: { const [file, document] = [...open][next(open.size || 1)] ?? []; if (document) document.edit(file === SETTINGS ? `shop.most=${step}\n` : text(file.split('/').at(-1).slice(0, -5))); break; }
      case 10: { const document = [...open.values()][next(open.size || 1)]; document?.save(); break; }
      default: { const [file] = [...open][next(open.size || 1)] ?? []; if (file) quit(file); else if (name !== SETTINGS) project.outside.write(name, text(name.split('/').at(-1).slice(0, -5))); }
    }
    if (next(3)) await isUpToDate(project, 'step ' + step);
  }
  await isUpToDate(project);
});

test('the injections and configuration fields read from one file are those the whole model has for it', () => {
  const project = shop(), files = Object.entries(project).map(([name, text]) => ({ uri: 'file:///' + name, text })), sources = files.filter(file => file.uri.endsWith('.java')), whole = analyzeSpring(sources, files.filter(file => !file.uri.endsWith('.java')));
  const keys = items => items.map(item => [item.uri, item.name, item.range]);
  for (const kind of ['injections', 'bindings']) assert.deepEqual(keys(sources.flatMap(file => springPlaces(file)[kind])), keys(whole[kind]));
  assert.deepEqual([whole.injections.length, whole.bindings.length], [2, 1]);
});

test('each injection looks at the Beans of its type, not at those of the whole project', () => {
  const count = 300, type = (name, rest) => ({ uri: `file:///${name}.java`, text: `${HEAD}${rest}` }), files = [type('Port', 'interface Port {}')];
  for (let i = 0; i < count; i++) files.push(type('S' + i, `@Component class S${i} ${i % 100 === 50 ? 'implements other.Unseen ' : i % 100 === 70 ? 'implements Port ' : ''}{ @Autowired S${(i * 7 + 1) % count} next; @Autowired Port port; }`));
  const { get } = Map.prototype; let asked = 0, model;
  Map.prototype.get = function (key) { asked++; return get.call(this, key); };
  try { model = analyzeSpring(files); } finally { Map.prototype.get = get; }
  const found = (owner, name) => model.injections.find(item => item.owner === 'shop.' + owner && item.name === name).resolution.candidates.map(id => id.split('/').at(-1).split('.')[0]);
  assert.deepEqual(found('S0', 'port'), ['S50', 'S70', 'S150', 'S170', 'S250', 'S270'], 'in the order of all Beans, the unclear ones among them');
  assert.deepEqual(found('S9', 'next'), ['S50', 'S64', 'S150', 'S250']);
  assert.ok(asked < 100 * count, `${asked} questions for ${count} Beans with two injections each`);
});

test('types above a type are found over several steps, in a circle and past the end of the source', () => {
  const type = (name, rest) => ({ uri: `file:///${name}.java`, text: `${HEAD}${rest}` });
  const model = analyzeSpring([
    type('Base', 'interface Base {}'), type('Middle', 'interface Middle extends Base {}'), type('Leaf', '@Component class Leaf implements Middle {}'),
    type('Ring', 'interface Ring extends Loop {}'), type('Loop', 'interface Loop extends Ring {}'), type('Turn', '@Component class Turn implements Ring {}'),
    type('Far', '@Component class Far implements other.Unseen {}'), type('Lone', 'class Lone {}'),
    type('Client', '@Component class Client { @Autowired Base base; @Autowired Loop loop; @Autowired(required=false) Lone lone; @Autowired Object any; }')
  ]);
  const found = name => { const { resolution } = model.injections.find(item => item.name === name); return [resolution.state, resolution.candidates.map(id => id.split('/').at(-1).split('.')[0])]; };
  assert.deepEqual(found('base'), ['unknown', ['Leaf', 'Far']], 'what is outside the source may be one as well');
  assert.deepEqual(found('loop'), ['unknown', ['Turn', 'Far']]);
  assert.deepEqual(found('lone'), ['unknown', ['Far']]);
  assert.deepEqual(found('any'), ['ambiguous', ['Leaf', 'Turn', 'Far', 'Client']]);
});
