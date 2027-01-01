'use strict';

// Reformat Code and Optimize Imports on rows of the Project tree, as recorded in IntelliJ IDEA 2026.3 (_local/qa-0351/observed.md,
// "Reformat Code and Optimize Imports from the Project tree"; docs/desktop-03550-project-reformat.md).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { maskPattern, shownPath, createProjectReformat, createFilesReformat } = require('../src/project-reformat-vscode');

const runtime = browserRuntime();
const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');

test('the directory line writes the path with forward slashes and a capital drive letter', () => {
  assert.equal(shownPath('d:\\work\\src\\chain'), 'D:/work/src/chain');
  assert.equal(shownPath('/work/src'), '/work/src');
});

test('a file mask takes names with * and ?, several split by commas, and refuses paths', () => {
  const mask = maskPattern(' *.java, Build?.xml ;');
  assert.ok(mask.test('Shape.java') && mask.test('SHAPE.JAVA') && mask.test('Build1.xml'));
  assert.ok(!mask.test('Shape.java.bak') && !mask.test('Build12.xml') && !mask.test('a.kt'));
  assert.ok(maskPattern('a+b(1).txt').test('a+b(1).txt'), 'other characters stand for themselves');
  for (const bad of ['', ' , ', 'src/*.java', 'a\\b']) assert.throws(() => maskPattern(bad), /file masks/u);
});

// A small vscode: files on disk, documents that know whether they are saved, a formatter that trims the spaces at line ends, and an
// import organizer that drops "import java.util.List;" from Java files.
function host(root) {
  const asked = [], saved = [], statuses = [], answers = [];
  class Uri { constructor(fsPath) { this.scheme = 'file'; this.authority = ''; this.query = ''; this.fragment = ''; this.fsPath = fsPath; } toString() { return 'file:///' + this.fsPath.replace(/\\/gu, '/'); }
    static file(fsPath) { return new Uri(fsPath); } static joinPath(base, name) { return new Uri(path.join(base.fsPath, name)); } }
  const documents = new Map();
  const document = uri => {
    if (!documents.has(uri.fsPath)) {
      const text = fs.readFileSync(uri.fsPath, 'utf8');
      if (text.includes('\0')) throw Error('binary');
      documents.set(uri.fsPath, { uri, text, isDirty: false, languageId: uri.fsPath.endsWith('.java') ? 'java' : 'plaintext',
        get lineCount() { return this.text.split('\n').length; }, async save() { fs.writeFileSync(uri.fsPath, this.text); this.isDirty = false; saved.push(path.relative(root, uri.fsPath)); } });
    }
    return documents.get(uri.fsPath);
  };
  class WorkspaceEdit { constructor() { this.changes = []; } set(uri, edits) { this.changes.push([uri, edits]); } }
  const vscode = { Uri, WorkspaceEdit, Range: class { constructor(...at) { this.at = at; } }, FileType: { File: 1, Directory: 2, SymbolicLink: 64 },
    CodeActionKind: { SourceOrganizeImports: { value: 'source.organizeImports' } }, ProgressLocation: { Window: 10 },
    workspace: { isTrusted: true,
      fs: { async readDirectory(uri) { return fs.readdirSync(uri.fsPath, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? 2 : 1]); },
        async stat(uri) { return { size: fs.statSync(uri.fsPath).size }; } },
      async openTextDocument(uri) { return document(uri); },
      getConfiguration: () => ({ get: (_, fallback) => fallback }),
      async applyEdit(edit) { for (const [uri, value] of edit.changes) { const open = document(uri); for (const change of [].concat(value)) open.text = change(open.text); open.isDirty = true; } return true; } },
    window: { async withProgress(_, work) { return work(); }, setStatusBarMessage: text => statuses.push(text) },
    commands: { async executeCommand(command, ...args) {
      if (command === 'rocketbrain.desktop.projectItemDialog') { asked.push(args[0]); return answers.shift(); }
      const open = document(args[0]);
      if (command === 'vscode.executeFormatDocumentProvider') return /[ \t]+\n/u.test(open.text) ? [text => text.replace(/[ \t]+\n/gu, '\n')] : [];
      if (command === 'vscode.executeCodeActionProvider') {
        assert.equal(args[2], 'source.organizeImports');
        assert.equal(args[3], 1, 'the action is resolved, or the Java support gives no edit');
        if (!open.text.includes('import java.util.List;\n')) return [];
        const edit = new WorkspaceEdit(); edit.set(open.uri, text => text.replace('import java.util.List;\n\n', '')); return [{ title: 'Organize imports', edit }];
      }
      throw Error(`unexpected ${command}`);
    } } };
  return { vscode, Uri, asked, saved, statuses, answers, documents };
}

function project(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-reformat-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (name, text) => { fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); fs.writeFileSync(path.join(root, name), text); };
  write('src/chain/Far.java', 'package chain;\n\nimport java.util.List;\n\npublic class Far {   \n}\n');
  write('src/chain/near/Near.java', 'package chain.near;\n\npublic class Near {\t\n}\n');
  write('src/chain/notes.txt', 'loose   \nend\n');
  write('src/chain/target/Built.java', 'class Built {   \n}\n');
  write('src/chain/Tidy.java', 'class Tidy {\n}\n');
  const made = host(root), rows = [];
  const row = (name, directory) => { const item = { resourceUri: made.Uri.file(path.join(root, name)), viewMode: 'project', contextValue: `rocketbrain.project.${directory ? 'directory' : 'file'}` }; rows.push(item); return item; };
  const projectView = { visible: true, selection: [], activeItem: undefined };
  const reformat = createProjectReformat(made.vscode, { project: { viewMode: 'project', containingFolder: uri => uri.fsPath.startsWith(root) }, projectView, isDisposed: () => false });
  made.vscode.workspace.getWorkspaceFolder = uri => uri.fsPath.startsWith(root) ? { uri: made.Uri.file(root) } : undefined;
  const read = name => fs.readFileSync(path.join(root, name), 'utf8');
  return { root, ...made, row, projectView, reformat, read, write };
}

test('Reformat Code of a directory asks in "Reformat Code", then formats the files the options and the mask leave', async t => {
  const view = project(t), chain = view.row('src/chain', true);
  view.answers.push({ action: 'ok', checks: ['subdirectories', 'imports'], mask: '*.java' });
  await view.reformat.reformatCode(chain);
  const request = view.asked[0];
  assert.deepEqual({ ...request, checks: undefined, label: request.label.replace(/\\/gu, '/').endsWith("src/chain'") },
    { kind: 'reformat', title: 'Reformat Code', width: 585, ok: 'Run', label: true, mask: { value: '*.java' }, checks: undefined });
  assert.ok(request.label.startsWith("Directory '") && !request.label.includes('\\'), 'the path is written with forward slashes');
  assert.deepEqual(request.checks.map(item => [item.label, item.checked === true, item.off === true]), [['Include subdirectories', true, false], ['Optimize imports', false, false],
    ['Rearrange entries', false, true], ['Only changes uncommitted to VCS', false, true], ['Cleanup code', false, true]]);
  assert.equal(view.read('src/chain/Far.java'), 'package chain;\n\npublic class Far {\n}\n');
  assert.equal(view.read('src/chain/near/Near.java'), 'package chain.near;\n\npublic class Near {\n}\n');
  assert.equal(view.read('src/chain/notes.txt'), 'loose   \nend\n', 'the mask leaves other files');
  assert.equal(view.read('src/chain/target/Built.java'), 'class Built {   \n}\n', 'an excluded folder is left out');
  assert.deepEqual(view.saved.sort(), [path.join('src', 'chain', 'Far.java'), path.join('src', 'chain', 'near', 'Near.java')]);
  assert.deepEqual(view.statuses, ['Reformatted 2 files']);
  // Without subdirectories and without a mask: the files of the directory itself, of every kind.
  view.write('src/chain/near/Near.java', 'class Near {  \n}\n'); view.documents.clear();
  view.answers.push({ action: 'ok', checks: [] });
  await view.reformat.reformatCode(chain);
  assert.equal(view.read('src/chain/notes.txt'), 'loose\nend\n');
  assert.equal(view.read('src/chain/near/Near.java'), 'class Near {  \n}\n');
  // Cancel changes nothing.
  view.answers.push(undefined);
  await view.reformat.reformatCode(chain);
  assert.equal(view.asked.length, 3);
});

test('Reformat Code of files asks in "Reformat Files"; Optimize Imports runs at once on files and asks first on a directory', async t => {
  const view = project(t), far = view.row('src/chain/Far.java'), tidy = view.row('src/chain/Tidy.java');
  view.projectView.selection = [far, tidy];
  view.answers.push({ action: 'ok', checks: [] });
  await view.reformat.reformatCode(far);
  assert.deepEqual(view.asked[0], { kind: 'form', title: 'Reformat Files', width: 264, ok: 'OK', help: false, label: 'Reformat selected files?',
    checks: [{ id: 'imports', label: 'Optimize imports' }, { id: 'rearrange', label: 'Rearrange entries', off: true },
      { id: 'vcs', label: 'Only changes uncommitted to VCS', off: true }, { id: 'cleanup', label: 'Cleanup code', off: true }] });
  assert.equal(view.read('src/chain/Far.java'), 'package chain;\n\nimport java.util.List;\n\npublic class Far {\n}\n', 'imports stay unless asked for');
  assert.deepEqual(view.saved, [path.join('src', 'chain', 'Far.java')], 'a file already in shape is not saved');
  view.projectView.selection = [];
  await view.reformat.optimizeImports(far);
  assert.equal(view.asked.length, 1, 'no question for files');
  assert.equal(view.read('src/chain/Far.java'), 'package chain;\n\npublic class Far {\n}\n');
  assert.deepEqual(view.statuses, ['Reformatted 1 file'], 'Optimize Imports of files says nothing, as the original');
  view.write('src/chain/near/Near.java', 'package chain.near;\n\nimport java.util.List;\n\nclass Near {\n}\n'); view.documents.clear();
  view.answers.push({ action: 'ok', checks: [] });
  await view.reformat.optimizeImports(view.row('src/chain', true));
  assert.deepEqual(view.asked[1], { kind: 'form', title: 'Optimize Imports', width: 356, ok: 'Run', label: "Directory 'chain'",
    checks: [{ id: 'vcs', label: 'Only process files with changes uncommitted to VCS', off: true, wide: true }] });
  assert.equal(view.read('src/chain/near/Near.java'), 'package chain.near;\n\nclass Near {\n}\n');
  assert.equal(view.statuses.at(-1), 'Optimized imports in 1 file');
  // A file with unsaved changes keeps them unsaved.
  const open = await view.vscode.workspace.openTextDocument(tidy.resourceUri); open.text = 'class Tidy {  \n}\n'; open.isDirty = true;
  view.answers.push({ action: 'ok', checks: [] });
  await view.reformat.reformatCode(tidy);
  assert.equal(open.text, 'class Tidy {\n}\n'); assert.equal(open.isDirty, true); assert.equal(view.read('src/chain/Tidy.java'), 'class Tidy {\n}\n');
  // A row that is not a local Project file or directory is refused.
  await assert.rejects(view.reformat.reformatCode({ resourceUri: tidy.resourceUri, viewMode: 'packages', contextValue: 'rocketbrain.project.file' }), /local files or directories/u);
});

test('Include subdirectories is off and unavailable for a directory without directories; an untrusted project is refused', async t => {
  const view = project(t), near = view.row('src/chain/near', true);
  view.answers.push(undefined);
  await view.reformat.reformatCode(near);
  assert.deepEqual(view.asked[0].checks[0], { id: 'subdirectories', label: 'Include subdirectories', off: true });
  view.vscode.workspace.isTrusted = false;
  await assert.rejects(view.reformat.reformatCode(near), /Trust the project/u);
  await assert.rejects(view.reformat.optimizeImports(near), /Trust the project/u);
  assert.equal(view.asked.length, 1);
});

test('the Files window runs Reformat Code on its file and directory rows with DataGrip\'s mask and without Optimize imports for SQL', async t => {
  const view = project(t);
  view.write('sql/notes.sql', 'select 1   \nfrom dual\n');
  view.write('sql/daily/run.sql', 'select 2  \n');
  let chosen;
  const files = createFilesReformat(view.vscode, { filesSelection: () => chosen, isDisposed: () => false });
  const row = (name, directory) => ({ resourceUri: view.Uri.file(path.join(view.root, name)), contextValue: `rocketbrain.dbFiles.${directory ? 'directory' : 'file'}` });
  chosen = row('sql/notes.sql');
  view.answers.push({ action: 'ok', checks: [] });
  await files.reformatCode();
  assert.deepEqual(view.asked[0].checks[0], { id: 'imports', label: 'Optimize imports', off: true });
  assert.equal(view.read('sql/notes.sql'), 'select 1\nfrom dual\n');
  view.answers.push({ action: 'ok', checks: ['subdirectories'], mask: '*.sql' });
  await files.reformatCode(row('sql', true));
  assert.deepEqual({ ...view.asked[1], label: undefined, checks: view.asked[1].checks.slice(0, 1) },
    { kind: 'reformat', title: 'Reformat Code', width: 574, ok: 'Run', label: undefined, mask: { value: '*.sql' }, checks: [{ id: 'subdirectories', label: 'Include subdirectories', checked: true }] });
  assert.equal(view.read('sql/daily/run.sql'), 'select 2\n');
  // A file whose file type is overridden is a file row too (docs/desktop-04030-files-override-file-type.md).
  view.write('sql/typed.sql', 'select 3   \n');
  view.answers.push({ action: 'ok', checks: [] });
  await files.reformatCode({ ...row('sql/typed.sql'), contextValue: 'rocketbrain.dbFiles.file.typed' });
  assert.equal(view.read('sql/typed.sql'), 'select 3\n');
  // Several chosen rows are asked about together; a menu on another row is for that row alone.
  for (const name of ['a', 'b', 'c']) view.write(`sql/${name}.sql`, 'select 4   \n');
  chosen = [row('sql/a.sql'), row('sql/b.sql')]; view.answers.push({ action: 'ok', checks: [] }); await files.reformatCode();
  assert.equal(view.asked.at(-1).title, 'Reformat Files'); assert.deepEqual(['a', 'b', 'c'].map(name => view.read(`sql/${name}.sql`).endsWith('4\n')), [true, true, false]);
  view.answers.push({ action: 'ok', checks: [] }); await files.reformatCode(row('sql/c.sql')); assert.equal(view.read('sql/c.sql'), 'select 4\n');
  // A console is a file too. Scratches and Consoles itself stands for no place.
  view.write('sql/console.sql', 'select 5   \n'); view.answers.push({ action: 'ok', checks: [] });
  await files.reformatCode({ resourceUri: view.Uri.file(path.join(view.root, 'sql/console.sql')), contextValue: 'rocketbrain.dbFiles.console' }); assert.equal(view.read('sql/console.sql'), 'select 5\n');
  await assert.rejects(files.reformatCode({ contextValue: 'rocketbrain.dbFiles.special' }), /in Files/u);
});

test('the Project rows and keys run Reformat Code and Optimize Imports', () => {
  const lines = fs.readFileSync(path.join(workbenchDir, 'rocketbrainTitlebarMenu.ts'), 'utf8').split('\n');
  const line = lines.find(item => item.startsWith('export const intellijContextMenuSpec'));
  const spec = JSON.parse(line.slice(line.indexOf('= [') + 2, line.lastIndexOf(']') + 1));
  for (const place of ['project-file', 'project-directory']) {
    const rows = spec.find(menu => menu.place === place).items.filter(row => row !== '-' && ['Reformat Code', 'Optimize Imports'].includes(row.t));
    assert.deepEqual(rows.map(row => [row.t, row.k, row.c]), [['Reformat Code', 'Ctrl+Alt+L', 'rocketbrain.project.reformatCode'], ['Optimize Imports', 'Ctrl+Alt+O', 'rocketbrain.project.optimizeImports']]);
  }
  // DataGrip's Files window: the file row's Reformat Code, and Ctrl+Alt+L on a file or directory row there.
  const dataGrip = lines.find(item => item.startsWith('export const datagripContextMenuSpec'));
  const files = JSON.parse(dataGrip.slice(dataGrip.indexOf('= [') + 2, dataGrip.lastIndexOf(']') + 1)).find(menu => menu.place === 'files-file').items;
  assert.deepEqual(files.filter(row => row !== '-' && row.t === 'Reformat Code').map(row => [row.k, row.c]), [['Ctrl+Alt+L', 'rocketbrain.db.files.reformatCode']]);
  const manifest = require('../package.json');
  assert.ok(manifest.contributes.commands.some(item => item.command === 'rocketbrain.db.files.reformatCode'));
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'src', 'extension.js'), 'utf8'), /registerCommand\('rocketbrain\.db\.files\.reformatCode'/u);
  const { newBindings } = require('../desktop/keyboard-defaults.cjs');
  const filesKey = newBindings.find(([, command]) => command === 'rocketbrain.db.files.reformatCode');
  assert.equal(filesKey[0], 'ctrl+alt+l'); assert.match(filesKey[2], /focusedView == rocketbrain\.dbFiles/u);
  const bindings = newBindings.filter(([, command]) => /^rocketbrain\.project\.(?:reformatCode|optimizeImports)$/u.test(command));
  assert.deepEqual(bindings.map(([key, command]) => [key, command]), [['ctrl+alt+l', 'rocketbrain.project.reformatCode'], ['ctrl+alt+o', 'rocketbrain.project.optimizeImports']]);
  assert.ok(bindings.every(([, , when]) => when.includes('focusedView == rocketbrain.project')));
});

test('"Reformat Code" lays out the options and filters; File mask(s) opens its field, and Run needs a mask', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  const css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await page.setContent(`<style>body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px "Segoe UI"}${css}</style><div class="monaco-workbench rb-workbench" style="height:800px"></div>`);
  const bundle = buildSync({ stdin: { contents: "export * from './rocketbrainProjectDialogs';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text;
  await page.addScriptTag({ content: bundle });
  await page.evaluate(() => {
    const commands = {}; window.results = [];
    made.connectProjectDialogs({ dialogs: { root: document.querySelector('.monaco-workbench'), closeDialog: undefined }, run: async () => undefined, command: (id, run) => { commands[id] = run; } });
    window.ask = request => { void commands['rocketbrain.desktop.projectItemDialog'](request).then(answer => results.push(answer ?? null)); };
  });
  const request = { kind: 'reformat', title: 'Reformat Code', width: 585, ok: 'Run', label: "Directory 'D:/work/src/chain'", mask: { value: '*.java' },
    checks: [{ id: 'subdirectories', label: 'Include subdirectories', checked: true }, { id: 'imports', label: 'Optimize imports' }, { id: 'rearrange', label: 'Rearrange entries', off: true }] };
  await page.evaluate(value => ask(value), request);
  const dialog = page.locator('.rb-gitd');
  assert.equal(Math.round((await dialog.boundingBox()).width), 585);
  assert.deepEqual(await page.locator('.rb-gitd .rb-pd-scope').allTextContents(), ['Options', 'Filters']);
  assert.deepEqual(await page.locator('.rb-gitd .rb-dialog-choice').evaluateAll(list => list.map(row => `${row.textContent}${row.querySelector('input').checked ? ' *' : ''}${row.querySelector('input').disabled ? ' (off)' : ''}`)),
    ['Include subdirectories *', 'Optimize imports', 'Rearrange entries (off)', 'Scope (off)', 'File mask(s)']);
  const buttons = () => page.locator('.rb-gitd .rb-dialog-actions button').evaluateAll(list => list.map(item => item.textContent + (item.disabled ? ' (off)' : '')));
  assert.deepEqual(await buttons(), ['? (off)', 'Run', 'Cancel']);
  const mask = page.locator('.rb-gitd input[aria-label="File mask(s)"]');
  assert.equal(await mask.isDisabled(), true);
  assert.equal(await mask.inputValue(), '*.java');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Run', 'Run has the focus, as in the original');
  await page.locator('.rb-gitd .rb-dialog-choice', { hasText: 'File mask(s)' }).click();
  assert.equal(await mask.isDisabled(), false);
  await mask.fill(' ');
  assert.deepEqual(await buttons(), ['? (off)', 'Run (off)', 'Cancel']);
  await mask.fill('*.java, *.xml');
  await page.locator('.rb-gitd .rb-dialog-choice', { hasText: 'Optimize imports' }).click();
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(() => results), [{ action: 'ok', checks: ['subdirectories', 'imports'], mask: '*.java, *.xml' }]);
  // Reformat Files has no Help.
  await page.evaluate(() => ask({ kind: 'form', title: 'Reformat Files', width: 264, ok: 'OK', help: false, label: 'Reformat selected files?', checks: [{ id: 'imports', label: 'Optimize imports' }] }));
  assert.deepEqual(await buttons(), ['OK', 'Cancel']);
  await page.keyboard.press('Escape');
  assert.deepEqual((await page.evaluate(() => results)).at(-1), null);
});
