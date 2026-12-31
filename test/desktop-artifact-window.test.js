'use strict';

// Maven Artifact Search as the workbench draws it (desktop/workbench/rocketbrainRefactoring.ts, docs/desktop-05770-build-files.md), with the request that
// src/java/artifact-window.js makes: the list changes while the field is typed in, and the arrows of the field move the choice.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { CHECK, createArtifactWindow, WINDOW } = require('../src/java/artifact-window');
const { createJarClasses } = require('../src/java/jar-classes');
const { readArtifacts } = require('../src/java/local-artifacts');
const { browserRuntime } = require('./helpers/browser-runtime');
const { classes, place } = require('./helpers/artifact-repository');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const contents = `export const ICodeEditorService = 'ICodeEditorService', IUndoRedoService = 'undoRedoService'; export const FoldingController = { get: () => undefined }, MessageController = { get: () => undefined }; export const CommandsRegistry = { registerCommand: () => ({ dispose() {} }), getCommand: () => undefined };`;
const codeOss = { name: 'code-oss', setup(build) { build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, () => ({ path: 'all', namespace: 'code-oss' })); build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' })); } };

/** The window of the workbench in a browser, whose checks are answered by the real search over real JAR files. */
async function open(t, ask) {
  const f = place(t); f.maven('m2', 'org.alpha:alpha:1.0', classes('org.alpha.Crate')); f.maven('m2', 'org.alpha:alpha:2.0', classes('org.alpha.Crate', 'org.alpha.CrateList')); f.maven('m2', 'org.beta:beta:1.0', classes('org.beta.Crate')); for (const name of ['c', 'd', 'e']) f.maven('m2', `org.more:${name}:1`);
  const artifacts = await readArtifacts([{ tool: 'maven', folder: f.at('m2') }]), bundle = await esbuild.build({ entryPoints: [path.join(workbench, 'rocketbrainRefactoring.ts')], plugins: [codeOss], bundle: true, write: false, logLevel: 'silent', format: 'iife', globalName: 'made' });
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 700 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}</style><div class="monaco-workbench rb-workbench vs-dark" style="position:absolute;inset:0"></div>`); await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const commands = new Map(); let requests = 0; await page.exposeFunction('runCommand', (id, ...args) => { requests++; return commands.get(id)(...args); });
  const vscode = { commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async (id, request) => { assert.equal(id, WINDOW); return page.evaluate(value => made.showRefactorWindow({ root: document.querySelector('.monaco-workbench'), closeDialog: undefined, run: (id, ...args) => runCommand(id, ...args) }, value).then(answer => answer ?? null), request); } } };
  const own = createArtifactWindow(vscode, { artifacts: async () => artifacts, classes: createJarClasses() }); t.after(() => { own.dispose(); assert.equal(commands.has(CHECK), false); });
  const answer = ask(own); await page.locator('.rb-rf').waitFor(); const rows = page.locator('.rb-rf-choice');
  return { page, answer, rows, requests: () => requests, texts: async wanted => { await page.waitForFunction(count => document.querySelectorAll('.rb-rf-choice').length === count, wanted); return rows.allTextContents(); }, chosen: () => page.locator('.rb-rf-choice.rb-selected').textContent() };
}

test('the list follows what is typed, and the arrows of the field choose', options, async t => {
  const { page, answer, texts, chosen } = await open(t, own => own.choose()); assert.deepEqual(await texts(5), ['org.alpha:alpha:2.0', 'org.beta:beta:1.0', 'org.more:c:1', 'org.more:d:1', 'org.more:e:1']);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Name:'); await page.keyboard.type('alp'); assert.deepEqual(await texts(2), ['org.alpha:alpha:2.0', 'org.alpha:alpha:1.0']); assert.equal(await chosen(), 'org.alpha:alpha:2.0');
  await page.keyboard.press('ArrowDown'); assert.equal(await chosen(), 'org.alpha:alpha:1.0'); assert.equal(await page.evaluate(() => document.activeElement.value), 'alp'); await page.keyboard.press('Enter'); assert.deepEqual(await answer, { group: 'org.alpha', artifact: 'alpha', version: '1.0' });
});

test('a class is looked for in the JAR files, and nothing found leaves Add off', options, async t => {
  const { page, answer, texts, requests } = await open(t, own => own.choose({ kind: 'class', text: 'Crate' })); assert.deepEqual(await texts(3), ['Crate  (org.alpha)  org.alpha:alpha:2.0', 'Crate  (org.beta)  org.beta:beta:1.0', 'CrateList  (org.alpha)  org.alpha:alpha:2.0']);
  const add = page.getByRole('button', { name: 'Add', exact: true }), field = page.getByRole('textbox', { name: 'Name:' }); assert.equal(await add.isDisabled(), false); await page.waitForFunction(() => document.querySelector('.rb-rf-notice').hidden);
  // When the search is over the window doesn't ask any more.
  const before = requests(); await page.waitForTimeout(700); assert.equal(requests(), before);
  await field.fill('Nowhere'); await texts(0); await page.waitForFunction(() => /Nothing on this computer/u.test(document.querySelector('.rb-rf-notice').textContent)); assert.equal(await add.isDisabled(), true);
  await field.fill('org.beta.Crate'); assert.deepEqual(await texts(1), ['Crate  (org.beta)  org.beta:beta:1.0']); await page.getByRole('option').first().dblclick(); assert.deepEqual(await answer, { group: 'org.beta', artifact: 'beta', version: '1.0', name: 'org.beta.Crate' });
});

test('managed dependencies are chosen from a list, and Escape chooses none', options, async t => {
  const rows = [{ group: 'a', artifact: 'one', version: '1', type: '' }, { group: 'b', artifact: 'two', version: '2', type: 'test-jar' }], { page, answer, texts } = await open(t, async own => [await own.chooseManaged(rows), await own.chooseManaged(rows)]);
  assert.deepEqual(await texts(2), ['a:one:1', 'b:two:test-jar:2']); await page.keyboard.type('two'); await texts(1); await page.keyboard.press('Enter'); await texts(2); await page.keyboard.press('Escape'); assert.deepEqual(await answer, [rows[1], undefined]);
});
