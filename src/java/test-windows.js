'use strict';

// Create Test and Go to Test of the desktop build (docs/desktop-03360-java-rows.md): the list of the tests of a class or of the classes
// a test is about, the window that makes a new test, and Fix, which gives a Maven or Gradle module the library it lacks.

const fs = require('node:fs');
const path = require('node:path');
const M = require('./class-members');
const model = require('./workbench-model');
const { descriptor } = require('./build-tool-window-model');
const { javaPackageName, javaPackages, javaSourceRoot } = require('./copy-class');
const T = require('./create-test');
const { isName } = require('./introduce');
const { Hint } = require('./refactoring-flows');
const { createTestFinder, testsIn } = require('./test-finder');
const { pointAt } = require('./usage-target');

const CREATE = 'rocketbrain.java.createTest', CHOOSE = 'rocketbrain.desktop.targets.choose', RUN = 'rocketbrain.java.runContextConfiguration';
const ICONS = { enum: 'symbol-enum', interface: 'symbol-interface', '@interface': 'symbol-interface' };
const LABEL = 162, MOST_PARENTS = 8;
const inside = (folder, file) => { const way = path.relative(folder, file); return way !== '' && !way.startsWith('..') && !path.isAbsolute(way); };

function createTestWindows(tools, { inherited }) {
  const { vscode, java, place, ask, execute, write, settings, keep } = tools, finder = createTestFinder(vscode);
  const projects = () => java.workbench?.getSnapshot?.()?.projects ?? [];
  const roots = () => model.workspaceRoots(vscode.workspace.workspaceFolders ?? []);
  const moduleOf = uri => projects().filter(item => !item.buildOnly && inside(item.root, uri.fsPath)).sort((a, b) => b.root.length - a.root.length)[0];
  /** The folders of a module with test classes in Java. */
  const testRoots = project => project.sourceRoots.filter(item => item.scope === 'test' && !item.generated && !item.unavailable && !/[\\/](?:resources|kotlin|groovy)$/iu.test(item.path)).map(item => item.path);
  /** The libraries that tests of a module can use. The module's own list has only those that its programs run with. */
  async function librariesOf(project) {
    const found = project && await Promise.resolve(java.requestWorkspaceCommand?.('java.project.getClasspaths', [project.uri, { scope: 'test' }])).catch(() => undefined);
    return T.librariesIn([...found?.classpaths ?? [], ...found?.modulepaths ?? [], ...(project?.libraries ?? []).map(item => item.path)].filter(file => typeof file === 'string'));
  }
  const placeName = uri => moduleOf(uri)?.name ?? vscode.workspace.getWorkspaceFolder(uri)?.name ?? '';

  // ----- Go to Test

  const show = ({ uri, at }) => { const point = new vscode.Position(at.line, at.character); return vscode.window.showTextDocument(uri, { selection: new vscode.Range(point, point), preview: false }); };
  /** The rows of a list in the Find tool window. */
  const inFind = (title, name, rows) => execute('rocketbrain.desktop.findUsagesWindow', { id: `targets ${title}`, title, caption: title, name, icon: 'symbol-class', where: 'Project Files', heading: `${title} (${rows.length})`,
    places: rows.map(({ uri, at, end }) => ({ uri: uri.toString(), line: at.line + 1, column: at.character + 1, endLine: end.line + 1, endColumn: end.character + 1, type: 'Class' })) });
  async function goToTest() {
    const at = place(), file = M.source(at.text), own = T.subjectAt(file, at.caret); if (!own) throw new Hint('There is no class in this file.');
    const isTest = testsIn(at.text, file).includes(own), rows = isTest ? await finder.subjectsOf(own.name) : await finder.testsOf(own.name, file.package);
    if (isTest && !rows.length) throw new Hint('No test subjects found');
    if (isTest && rows.length === 1) { await show(rows[0]); return; }
    const answer = await execute(CHOOSE, { title: `Choose Test ${isTest ? 'Subject ' : ''}for ${own.name} (${rows.length} found)`,
      rows: rows.map(row => ({ label: row.name, detail: row.package ? `(${row.package})` : '', where: placeName(row.uri), icon: ICONS[row.kind] ?? 'symbol-class', ...isTest ? {} : { isTest: true } })),
      ...isTest ? {} : { create: 'Create New Test…', ...rows.length ? { foot: 'Press Ctrl+Shift+F10 to run selected tests' } : {} } });
    if (!answer) return;
    if (answer.create) { await createTest(); return; }
    if (answer.find) { await inFind(`${isTest ? 'Test Subjects' : 'Tests'} for ${own.name}`, own.name, rows); return; }
    const row = rows[answer.row ?? answer.run]; if (!row) return;
    await show(row); if (answer.run !== undefined) await execute(RUN);
  }

  // ----- Related Symbol (Navigate > Related Symbol…, Ctrl+Alt+Home): in a test, the classes it is about, as Go to Test finds
  // them; elsewhere nothing (_local/qa-0343/observed.md).
  async function relatedSymbol() {
    const document = vscode.window.activeTextEditor?.document; if (document?.languageId !== 'java') throw new Hint('No related symbols');
    const at = place(), file = M.source(at.text), own = T.subjectAt(file, at.caret);
    const rows = own && testsIn(at.text, file).includes(own) ? await finder.subjectsOf(own.name) : [];
    if (!rows.length) throw new Hint('No related symbols');
    if (rows.length === 1) { await show(rows[0]); return; }
    const answer = await execute(CHOOSE, { title: 'Choose Target', caption: 'Tested classes', withoutFind: true,
      rows: rows.map(row => ({ label: row.name, detail: `(${path.basename(row.uri.fsPath)})`, icon: ICONS[row.kind] ?? 'symbol-class' })) });
    const row = answer && rows[answer.row]; if (row) await show(row);
  }

  /** The same on a class of the Project view: also its tests. One opens at once, and without any nothing happens (docs/desktop-04910-project-row-keys.md). */
  async function relatedToRow({ document, offset }) {
    const text = document.getText(), file = M.source(text), own = T.subjectAt(file, offset); if (!own) return;
    const isTest = testsIn(text, file).includes(own), rows = isTest ? await finder.subjectsOf(own.name) : await finder.testsOf(own.name, file.package);
    if (rows.length < 2) { if (rows.length) await show(rows[0]); return; }
    const answer = await execute(CHOOSE, { title: 'Choose Target', caption: isTest ? 'Tested classes' : 'Tests', withoutFind: true, isRow: true,
      rows: rows.map(row => ({ label: row.name, detail: `(${path.basename(row.uri.fsPath)})`, icon: ICONS[row.kind] ?? 'symbol-class', ...isTest ? {} : { isTest: true } })) });
    const row = answer && rows[answer.row]; if (row) await show(row);
  }

  // ----- Create Test

  /** Where the new class goes: {root, isNew}. undefined when the person changed their mind. */
  async function targetOf(at, file, project) {
    const own = javaSourceRoot(at.uri.fsPath, file.package), tests = project ? testRoots(project) : [];
    if (own && tests.some(root => path.relative(root, own) === '')) return { root: own };
    if (tests.length === 1) return { root: tests[0] };
    if (tests.length > 1) {
      const row = await execute('rocketbrain.desktop.refactoring.choose', { title: 'Choose Test Source Folder', plain: true, rows: tests.map(root => ({ label: path.relative(project.root, root) || root })) });
      return row === undefined ? undefined : { root: tests[row] };
    }
    if (project && ['maven', 'gradle'].includes(project.tool)) return { root: path.join(project.root, 'src', 'test', 'java'), isNew: true };
    if (!own) throw new Hint('The folder of this file doesn\'t fit its package.');
    const answer = await vscode.window.showWarningMessage('Put the test beside its class?', { modal: true, detail: 'This module has no folder for test sources.' }, 'Create Test');
    return answer ? { root: own } : undefined;
  }
  const buildFile = project => { try { return ['maven', 'gradle'].includes(project?.tool) ? descriptor(project, roots()) : undefined; } catch { return undefined; } };
  /** The Java engine reads the module again after its build file or its folders changed. */
  async function readAgain(project, title) {
    const file = buildFile(project); if (!file || !java.workbench?.resyncProject) return;
    let graph; try { graph = model.verifiedModuleGraph(project.root, project.tool, roots())?.fingerprint; } catch { /* Without it the engine looks at this module alone. */ }
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title, cancellable: true }, (_, cancellation) => java.workbench.resyncProject({ projectUri: project.uri, allowProjectExecution: true, configurationFile: file,
      expectedDescriptorDigest: model.hash(fs.readFileSync(file, 'utf8')), expectedFingerprint: model.buildFingerprint(project.root), expectedModel: project.tool, ...graph ? { expectedModuleFingerprint: graph } : {}, cancellation }));
  }
  async function addLibrary(project, id) {
    const file = buildFile(project), uri = file && vscode.Uri.file(file); if (!uri) throw new Error('This module has no build file that can be changed.');
    const before = await tools.read(uri), edit = T.dependencyEdit(before, path.basename(file), id);
    if (edit) {
      await write({ files: [{ uri, before, after: before.slice(0, edit.start) + edit.text + before.slice(edit.end), edits: [edit] }], resources: [] }, { label: 'Add Test Library' });
      await vscode.workspace.textDocuments.find(item => item.uri.toString() === uri.toString())?.save();
    }
    await readAgain(project, `Reload ${project.name}`);
  }

  const taken = async (root, packageName, name) => fs.promises.access(path.join(root, ...packageName ? packageName.split('.') : [], `${name}.java`)).then(() => true, () => false);
  async function createTest() {
    const at = place(), file = M.source(at.text), own = T.subjectAt(file, at.caret); if (!own) throw new Hint('There is no class in this file.');
    const project = () => moduleOf(at.uri), saved = settings().createTest ?? {}; let there = await librariesOf(project());
    const rowOf = (id, item) => ({ id, label: item.label, icon: 'symbol-method', visibility: item.visibility, ...item.isStatic ? { isStatic: true } : {}, ...item.isOverriding ? { isOverriding: true } : {} });
    const methods = T.testedMethods(own).map((item, index) => ({ name: item.name, row: rowOf(`own ${index}`, item) })); let above;
    // Methods from above are asked of the engine when the box is turned on.
    const others = () => above ??= inherited(at, file, own).then(list => list.map((item, index) => ({ name: item.name, row: rowOf(`up ${index}`, item) })), () => []);
    const root = javaSourceRoot(at.uri.fsPath, file.package), packages = root ? await javaPackages(root, file.package) : [file.package], parents = Array.isArray(saved.parents) ? saved.parents.filter(item => typeof item === 'string') : [];
    const parentOf = id => T.libraryOf(id)?.superclass ?? ''; let library = T.firstLibrary(there, saved.library), busy, failed;
    let values = { library, name: `${own.name}Test`, superclass: parentOf(library), package: file.package, setUp: false, tearDown: false, inherited: saved.inherited === true, members: { on: [] } };

    const check = async now => {
      if (now.pressed === 'missing') {
        if (busy) return {};
        busy = now.library; failed = undefined;
        try { await addLibrary(project(), busy); there = await librariesOf(project()); if (!there.has(busy)) failed = `${busy} is in the build file now, but the module doesn't have it yet.`; } catch (error) { failed = error.message; } finally { busy = undefined; }
        return {};
      }
      const set = now.library !== library && now.superclass.trim() === parentOf(library) ? { superclass: parentOf(now.library) } : {}; if (now.library !== library) failed = undefined; library = now.library;
      const name = now.name.trim(), parent = set.superclass ?? now.superclass.trim(), known = project();
      const wrong = !name ? 'A class name is missing.' : !isName(name) ? `'${name}' can't be a name in Java.` : parent && !T.isType(parent) ? `'${parent}' can't be a superclass.` : !javaPackageName(now.package.trim()) ? `'${now.package.trim()}' can't be a package.` : undefined;
      const notice = busy ? { text: `Adding ${busy} to the module…`, isBusy: true } : known && !there.has(now.library) ? { text: `${now.library} library not found in the module`, ...buildFile(known) ? {} : { hasButton: false } } : undefined;
      return { error: wrong ?? failed, block: !!wrong, set, rows: { members: [...methods, ...now.inherited ? await others() : []].map(item => item.row) }, ...notice ? { notices: { missing: notice } } : {} };
    };
    for (;;) {
      const chosen = new Set(values.members.on), first = [...methods, ...values.inherited ? await others() : []], answer = await ask({ title: 'Create Test', width: 458, height: 548, ok: 'OK', focus: 'name', items: [
        { kind: 'list', id: 'library', label: 'Testing library:', beside: LABEL, value: values.library, options: T.LIBRARIES.map(item => ({ id: item.id, label: item.id, off: item.off === true })) },
        { kind: 'notice', id: 'missing', button: 'Fix' },
        { kind: 'field', id: 'name', label: 'Class name:', beside: LABEL, value: values.name },
        { kind: 'field', id: 'superclass', label: 'Superclass:', beside: LABEL, value: values.superclass, names: [...new Set([T.TEST_CASE, ...parents])], more: true },
        { kind: 'field', id: 'package', label: 'Destination package:', beside: LABEL, value: values.package, names: packages.filter(Boolean), more: true },
        { kind: 'row', gap: 8, items: [{ kind: 'label', text: 'Generate:', width: LABEL }, { kind: 'check', id: 'setUp', label: 'setUp/@Before', on: values.setUp }] },
        { kind: 'row', gap: 8, items: [{ kind: 'label', text: '', width: LABEL }, { kind: 'check', id: 'tearDown', label: 'tearDown/@After', on: values.tearDown }] },
        { kind: 'row', gap: 8, items: [{ kind: 'label', text: 'Generate test methods for:', width: LABEL }, { kind: 'check', id: 'inherited', label: 'Show inherited methods', on: values.inherited }] },
        { kind: 'members', id: 'members', height: 90, fill: true, rows: first.map(item => ({ ...item.row, on: chosen.has(item.row.id) })) }] }, check);
      if (!answer || answer.action !== 'refactor') return;
      ({ values } = answer); const name = values.name.trim(), packageName = values.package.trim(), superclass = values.superclass.trim();
      const target = await targetOf(at, file, project()); if (!target) return;
      if (await taken(target.root, packageName, name)) { await vscode.window.showWarningMessage(`There is already a class ${packageName ? `${packageName}.` : ''}${name}.`, { modal: true, detail: 'Choose another name or another package.' }); continue; }
      const on = new Set(values.members.on), picked = [...methods, ...values.inherited ? await others() : []].filter(item => on.has(item.row.id)).map(item => item.name);
      await keep('createTest', { library: values.library, inherited: values.inherited, parents: [...new Set([...superclass && superclass !== parentOf(values.library) ? [superclass] : [], ...parents])].slice(0, MOST_PARENTS) });
      const text = T.testClass({ library: values.library, name, superclass, packageName, setUp: values.setUp, tearDown: values.tearDown, methods: picked, step: M.stepOf(own, at.options), eol: M.eolOf(at.text) });
      const uri = vscode.Uri.file(path.join(target.root, ...packageName ? packageName.split('.') : [], `${name}.java`)), isNew = target.isNew && !fs.existsSync(target.root);
      const { after } = (await write({ files: [], resources: [], created: [{ uri, text }] }, { label: 'Create Test', isNew: true, isOwn: true }))(uri);
      await show({ uri, at: pointAt(after, T.caretIn(after)) });
      // A module that had no folder for tests is read again, so that the new one belongs to it.
      if (isNew) await readAgain(project(), `Reload ${project().name}`);
      return;
    }
  }

  /** "Create test" of Alt+Enter: on the head of a class, from its name to the brace. */
  const actions = {
    provideCodeActions(document, range) {
      if (!vscode.workspace.isTrusted) return [];
      const text = document.getText(), at = document.offsetAt(range.start), file = M.source(text), own = T.subjectAt(file, at);
      if (!own || at < own.node.name[0] || at > own.node.body.start || testsIn(text, file).includes(own)) return [];
      const action = new vscode.CodeAction('Create test', vscode.CodeActionKind.RefactorRewrite); action.command = { title: 'Create test', command: CREATE }; return [action];
    }
  };
  return { goToTest, relatedSymbol, relatedToRow, createTest, actions };
}

module.exports = { CHOOSE, CREATE, createTestWindows };
