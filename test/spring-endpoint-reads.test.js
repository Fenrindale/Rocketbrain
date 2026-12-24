'use strict';

// What the endpoints and the configuration names of the project ask of the disk (src/java/spring.js): once for all requests until a file is
// another one, and what they show is always what a first request would show.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { registerSpringFeatures } = require('../src/java/spring');
const { registerMicronautWorkbench } = require('../src/java/micronaut-vscode');
const { registerAnalysisTree } = require('../src/analysis-tree');
const { countedEditor, NEVER } = require('./helpers/counted-editor');

const JAVA = 'src/main/java/shop/', NOTHING = { searches: [], stats: [], reads: [] };
const controller = (name, ...paths) => `package shop;\n@RestController\nclass ${name} {\n${paths.map((path, at) => `  @GetMapping("/${path}") String at${at}() { return ""; }\n`).join('')}}\n`;
const shop = () => ({ [JAVA + 'Till.java']: controller('Till', 'till'), [JAVA + 'Desk.java']: controller('Desk', 'desk'), [JAVA + 'Plain.java']: 'package shop;\nclass Plain {}\n',
  'target/generated/Old.java': controller('Old', 'old'), 'notes.txt': 'nothing' });
const listOf = async editor => (await editor.vscode.commands.executeCommand('rocketbrain.spring.endpointList')).map(item => `${item.name} ${item.container}`).sort();

async function started(t, files = shop(), options) {
  const editor = countedEditor(t, files, options), lines = [], output = { appendLine: line => lines.push(line) }, spring = registerSpringFeatures(editor.vscode, { subscriptions: [] }, output);
  t.after(() => spring.dispose());
  await spring.analyze(); editor.asked();
  return Object.assign(editor, { spring, lines, list: () => listOf(editor) });
}
/** What somebody who has kept nothing finds now. */
async function anew(editor) {
  const other = countedEditorView(editor), spring = registerSpringFeatures(other, { subscriptions: [] }, { appendLine() {} });
  try { return (await spring.endpoints()).map(item => JSON.stringify(item)).sort(); } finally { spring.dispose(); }
}
const countedEditorView = editor => ({ ...editor.vscode, commands: { ...editor.vscode.commands, registerCommand: () => ({ dispose() {} }) }, languages: Object.fromEntries(Object.keys(editor.vscode.languages).map(name => [name,
  name === 'createDiagnosticCollection' ? editor.vscode.languages[name] : () => ({ dispose() {} })])) });
/** The endpoints that the requests of a search see, with all their parts. */
async function isUpToDate(editor, message) {
  const names = await editor.list(), wanted = (await anew(editor)).map(text => JSON.parse(text));
  assert.deepEqual(names, wanted.map(item => `${item.name} ${item.containerName}.${item.method}`).sort(), message);
  const symbols = await editor.providers.symbols.provideWorkspaceSymbols('', NEVER);
  assert.deepEqual(symbols.map(item => JSON.stringify([item.name, item.location.uri.toString(), item.location.range.start])).sort(), wanted.map(item => JSON.stringify([item.name, item.uri, item.range.start])).sort(), message);
}

test('a word typed into a search after edits searches nothing and reads nothing again', async t => {
  const editor = await started(t); assert.deepEqual(await editor.list(), ['GET /desk Desk.at0', 'GET /till Till.at0']);
  const first = editor.asked(); assert.deepEqual([first.searches, first.reads], [['**/*.java'], [JAVA + 'Desk.java', JAVA + 'Plain.java', JAVA + 'Till.java']]);
  const till = editor.open(JAVA + 'Till.java'), plain = editor.open('notes.txt');
  for (const typed of ['t', 'to', 'tol', 'toll']) {
    till.edit(controller('Till', typed)); plain.edit(typed);
    assert.deepEqual(await editor.list(), ['GET /desk Desk.at0', `GET /${typed} Till.at0`], 'an open document counts as it is now');
    assert.deepEqual((await editor.providers.symbols.provideWorkspaceSymbols(`@/${typed}`, NEVER)).map(item => item.name), [`GET /${typed}`]);
  }
  assert.deepEqual(editor.asked(), NOTHING);
  await isUpToDate(editor);
});

test('files made, changed, renamed and deleted are in the next answer, whoever did it', async t => {
  for (const by of ['disk', 'app']) await t.test(by, async t => {
    const editor = await started(t), names = async () => (await editor.list()).map(item => item.split(' ')[1]); await names(); editor.asked();
    const does = editor[by], news = async (...wanted) => { assert.deepEqual(await names(), wanted); const { searches, reads } = editor.asked(); await isUpToDate(editor); editor.asked(); return { searches: searches.length, reads: [...new Set(reads)] }; };
    does.write(JAVA + 'Cart.java', controller('Cart', 'cart')); assert.deepEqual((await news('/cart', '/desk', '/till')).reads, [JAVA + 'Cart.java'], 'only the new file is read');
    editor.disk.write(JAVA + 'Cart.java', controller('Cart', 'cars')); const changed = await news('/cars', '/desk', '/till'); assert.deepEqual([changed.searches, changed.reads], [0, [JAVA + 'Cart.java']]);
    does.move(JAVA + 'Cart.java', JAVA + 'Sack.java'); await news('/cars', '/desk', '/till');
    does.remove(JAVA + 'Sack.java'); await news('/desk', '/till');
    // A folder is told by its own name only.
    does.move('src/main', 'src/basic'); assert.deepEqual((await news('/desk', '/till')).reads.length, 3); does.move('src/basic', 'target/main'); await news(); does.move('target/main', 'src/main'); await news('/desk', '/till');
  });
});

test('what is saved, and what is closed without saving, counts as it is on the disk', async t => {
  const editor = await started(t); await editor.list(); editor.asked();
  const till = editor.open(JAVA + 'Till.java'); till.edit(controller('Till', 'toll')); till.save(); till.close(); await isUpToDate(editor, 'saved'); assert.match((await editor.list())[1], /^GET \/toll/u);
  const desk = editor.open(JAVA + 'Desk.java'); desk.edit(controller('Desk', 'board')); assert.match((await editor.list())[0], /^GET \/board/u); desk.close(); assert.match((await editor.list())[0], /^GET \/desk/u); await isUpToDate(editor, 'thrown away');
});

test('a file that comes or changes while the project is searched is not lost', async t => {
  const editor = await started(t); let release; editor.gate = new Promise(resolve => { release = resolve; });
  const early = editor.list(); await new Promise(resolve => setImmediate(resolve));
  editor.disk.write(JAVA + 'Cart.java', controller('Cart', 'cart')); release(); await early; editor.gate = undefined;
  assert.equal((await editor.list()).length, 3);
  // This one is told after it was read, as the editor tells of a change a moment later.
  fs.writeFileSync(editor.at(JAVA + 'Desk.java'), controller('Desk', 'table')); await editor.list(); editor.fire('disk changed', editor.uri(editor.at(JAVA + 'Desk.java')));
  await isUpToDate(editor);
});

test('Navigate to Spring Endpoint and the programs beside the editor also find what nobody told of', async t => {
  const editor = await started(t); await editor.list(); editor.asked();
  fs.writeFileSync(editor.at(JAVA + 'Cart.java'), controller('Cart', 'cart')); fs.writeFileSync(editor.at(JAVA + 'Desk.java'), controller('Desk', 'long', 'table'));
  await editor.vscode.commands.executeCommand('rocketbrain.spring.endpoints'); assert.deepEqual(editor.picks.map(item => item.label).sort(), ['GET /cart', 'GET /long', 'GET /table', 'GET /till']);
  const { searches, reads } = editor.asked(); assert.deepEqual([searches, reads], [['**/*.java'], [JAVA + 'Cart.java', JAVA + 'Desk.java']], 'what is the same is not read again');
  fs.rmSync(editor.at(JAVA + 'Cart.java')); assert.equal((await editor.spring.endpoints()).length, 3); assert.equal((await editor.list()).length, 3);
});

test('the button of the analysis view lists the endpoints whatever row is in focus, and always in the same order', async t => {
  const editor = await started(t), pick = async (...args) => { editor.picks = undefined; await editor.vscode.commands.executeCommand('rocketbrain.spring.endpoints', ...args); return editor.picks?.map(item => item.label); };
  const wanted = ['GET /desk', 'GET /till']; assert.deepEqual(await pick(), wanted);
  const jpa = { snapshot: async () => ({ entities: [{ name: 'Coin', uri: 'file:///Coin.java', attributes: [] }] }) };
  const tree = registerAnalysisTree({ subscriptions: [] }, { ...editor.vscode, TreeItemCollapsibleState: { None: 0, Collapsed: 1 } }, { spring: editor.spring, jpa }); t.after(() => tree.dispose());
  const rows = []; const walk = items => { for (const item of items ?? []) { rows.push(item); walk(item.children); } }; walk(await editor.providers.tree.getChildren());
  assert.ok(rows.length > 5); for (const row of rows) assert.deepEqual(await pick(row, [row]), wanted, String(row.label));
  const { findFiles } = editor.vscode.workspace; editor.vscode.workspace.findFiles = async (...args) => (await findFiles(...args)).reverse();
  fs.writeFileSync(editor.at(JAVA + 'Cart.java'), controller('Cart', 'cart')); assert.deepEqual(await pick(), ['GET /cart', ...wanted]);
  // So does the list that Search Everywhere shows a part of.
  assert.deepEqual((await editor.vscode.commands.executeCommand('rocketbrain.spring.endpointList')).map(item => item.name), ['GET /cart', ...wanted]);
  // An endpoint of another tool window is opened at once.
  const [till] = (await editor.spring.endpoints()).filter(item => item.path === '/till'); assert.equal(await pick(till), undefined); assert.equal(editor.shown.name, JAVA + 'Till.java');
});

const META = 'target/classes/META-INF/spring-configuration-metadata.json', MANUAL = 'src/main/resources/META-INF/additional-spring-configuration-metadata.json', SETTINGS = 'src/main/resources/application.properties';
const metadata = (...names) => JSON.stringify({ properties: names.map(name => ({ name, type: 'java.lang.String', sourceType: 'shop.Limits' })) });
const LIMITS = 'package shop;\n@ConfigurationProperties("shop")\nclass Limits {\n  String most;\n}\n';

test('completing the keys of an application file searches for the metadata once', async t => {
  const editor = await started(t, { [SETTINGS]: 'shop.', [META]: metadata('shop.most'), [JAVA + 'Limits.java']: LIMITS }), settings = editor.open(SETTINGS);
  const own = async () => (await editor.providers.completion.provideCompletionItems(settings, { line: 0, character: settings.getText().length }, NEVER)).map(item => item.label).filter(label => label.startsWith('shop.'));
  assert.deepEqual(await own(), ['shop.most']); assert.deepEqual(editor.asked(), { searches: ['**/META-INF/*spring-configuration-metadata.json'], stats: [META], reads: [META] });
  for (const typed of ['shop.m', 'shop.mo', 'shop.mos']) { settings.edit(typed); assert.deepEqual(await own(), ['shop.most']); }
  assert.deepEqual(editor.asked(), NOTHING);
  settings.edit('shop.most=1'); const [target] = await editor.providers.definition.provideDefinition(settings, { line: 0, character: 7 }, NEVER); assert.match(target.uri.toString(), /Limits\.java$/u); assert.equal(target.range.start.line, 3);
  assert.deepEqual(editor.asked().searches, ['**/Limits.java'], 'only the class is looked for when somebody goes to it');

  // What a build does with its folder.
  settings.edit('shop.'); editor.disk.write(META, metadata('shop.most', 'shop.least')); assert.deepEqual(await own(), ['shop.most', 'shop.least']); assert.deepEqual(editor.asked(), { searches: [], stats: [META], reads: [META] });
  editor.disk.remove('target'); assert.deepEqual(await own(), []);
  fs.mkdirSync(editor.at('target/classes/META-INF'), { recursive: true }); fs.writeFileSync(editor.at(META), metadata('shop.new')); editor.fire('disk new', editor.uri(editor.at('target'))); assert.deepEqual(await own(), ['shop.new']);
  editor.disk.write(META, '{'); assert.deepEqual(await own(), []); assert.deepEqual(editor.lines, ['Spring metadata file was unavailable or malformed.']); await own(); assert.equal(editor.lines.length, 1, 'told once for each text');
});

test('a setting that the Micronaut support lists is not listed once more out of what its build wrote', async t => {
  const pom = '<project><modelVersion>4.0.0</modelVersion><parent><groupId>io.micronaut.platform</groupId><artifactId>micronaut-parent</artifactId><version>5.0.1</version></parent><groupId>shop</groupId><artifactId>till</artifactId><version>1.0</version></project>';
  const till = 'package shop;\nimport io.micronaut.context.annotation.Property;\nclass Till {\n  @Property(name = "shop.most") String most;\n}\n', yaml = 'src/main/resources/application-dev.yml';
  const editor = countedEditor(t, { 'pom.xml': pom, [JAVA + 'Till.java']: till, [JAVA + 'Limits.java']: LIMITS, [SETTINGS]: 'shop.', [yaml]: 'shop:\n  \n', [META]: metadata('shop.most', 'shop.built') }), sources = [];
  const vscode = { ...editor.vscode, window: { ...editor.vscode.window, createOutputChannel: () => ({ append() {}, appendLine() {}, dispose() {} }) } }, take = () => sources.push({ ...editor.providers });
  let micronaut; const spring = registerSpringFeatures(vscode, { subscriptions: [] }, { appendLine() {} }, { micronautNames: document => micronaut?.settingNames(document) }); take();
  t.after(async () => { spring.dispose(); await micronaut.dispose(); });
  const listed = async (name, position) => { const document = editor.open(name), found = []; for (const { completion } of sources) found.push(...await completion.provideCompletionItems(document, position ?? { line: 0, character: 5 }, NEVER) ?? []); return found.map(item => item.label).filter(label => /^(?:shop\.)?(?:most|built)$/u.test(label)); };
  const named = editor.open(SETTINGS); named.edit('shop.most=1'); const goesTo = async () => { const found = []; for (const { definition } of sources) found.push(...[await definition.provideDefinition(named, { line: 0, character: 7 }, NEVER) ?? []].flat()); return found.map(item => path.basename(item.uri.fsPath)); };
  assert.deepEqual(await goesTo(), ['Limits.java']); named.close();
  assert.deepEqual(await listed(SETTINGS), ['shop.most', 'shop.built'], 'as long as only Spring answers');
  const project = { name: 'till', root: editor.root, uri: editor.uri(editor.root).toString(), tool: 'maven', sourceRoots: [] };
  micronaut = registerMicronautWorkbench(vscode, { workbench: { getSnapshot: () => ({ projects: [project] }), onDidChange: () => ({ dispose() {} }) }, getState: () => ({ state: 'running', ready: true }), debug: { processes: {} } }); take();
  assert.deepEqual((await listed(SETTINGS)).sort(), ['shop.built', 'shop.most']); assert.deepEqual(await goesTo(), ['Till.java']);
  assert.deepEqual(await sources[1].completion.provideCompletionItems(editor.open(yaml), { line: 1, character: 2 }, NEVER), undefined);
  assert.deepEqual((await sources[0].completion.provideCompletionItems(editor.open(yaml), { line: 1, character: 2 }, NEVER)).map(item => item.label), ['most', 'built'], 'in YAML only Spring lists them');
});

test('a metadata file written by hand counts as it is typed, and as it was saved while it is no JSON', async t => {
  const editor = await started(t, { [SETTINGS]: 'shop.', [MANUAL]: metadata('shop.most') }), settings = editor.open(SETTINGS), manual = editor.open(MANUAL);
  const own = async () => (await editor.providers.completion.provideCompletionItems(settings, { line: 0, character: 5 }, NEVER)).map(item => item.label).filter(label => label.startsWith('shop.'));
  assert.deepEqual(await own(), ['shop.most']); manual.edit(metadata('shop.least')); assert.deepEqual(await own(), ['shop.least']); manual.edit('{ "properties": ['); assert.deepEqual(await own(), ['shop.most']);
});

test('the analysis tree hears of a Bean that another program changed', async t => {
  const bean = name => `package shop;\nimport org.springframework.stereotype.Component;\n@Component("${name}") class Bean {}\n`;
  const editor = await started(t, { [JAVA + 'Bean.java']: bean('red') }), jpa = { snapshot: async () => ({}), refresh: async () => {} };
  const tree = registerAnalysisTree({ subscriptions: [] }, { ...editor.vscode, TreeItemCollapsibleState: { None: 0, Collapsed: 1 } }, { spring: editor.spring, jpa }); t.after(() => tree.dispose());
  let drawn = 0; editor.providers.tree.onDidChangeTreeData(() => { drawn++; });
  editor.disk.write(JAVA + 'Bean.java', bean('blue')); await editor.spring.analyze(); assert.equal(drawn, 1);
  editor.fire('saved', { uri: editor.uri(editor.at(JAVA + 'Bean.java')), languageId: 'java' }); await editor.spring.analyze(); assert.equal(drawn, 1, 'a saved file that says the same is no news');
});
