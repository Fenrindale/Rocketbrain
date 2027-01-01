'use strict';

// The refactorings of the desktop build that are asked for in the editor or in a window, and Rename, which works in every language
// with a rename provider (docs/desktop-03200-refactoring-windows.md). With a class, names that hold its name can go along
// (docs/desktop-05860-rename-and-delete.md). The windows are drawn by desktop/workbench/rocketbrainRefactoring.ts.

const fs = require('node:fs/promises');
const { changed, declarationAt, isName } = require('./introduce');
const { createIntroduce } = require('./introduce-vscode');
const { javaFile, partsAround } = require('./java-syntax');
const { createClassSignatureWindow } = require('./class-signature-window');
const { createClassWindows } = require('./class-windows');
const { createDelegateWindows } = require('./delegate-windows');
const { createFunctionalWindows } = require('./functional-windows');
const { createGenerateWindows } = require('./generate-windows');
const { acceptConflicts } = require('./lombok-conflicts');
const { madeNames, usesMade } = require('./lombok-names');
const { madeFrom } = require('./lombok-rename');
const { createMethodWindows } = require('./method-windows');
const { createMigrationWindows } = require('./migration-windows');
const { createMoveWindows } = require('./move-windows');
const { createObjectWindows } = require('./object-windows');
const { createRefactorThis } = require('./refactor-this');
const { Hint, createRefactoringTools } = require('./refactoring-flows');
const { createRenameFollowers, isMet } = require('./rename-followers');
const { realPlace } = require('./rename-guard');
const { createSignatureWindows } = require('./signature-window');
const { createTestFinder } = require('./test-finder');
const { createTestWindows } = require('./test-windows');
const { createTypeWindows } = require('./type-windows');
const { usageKinds } = require('./usage-kind');
const { declaredAt, isOutput, offsetAt, packageOf, pointAt } = require('./usage-target');

/** How long Rename waits for the engine before it begins with the places that are marked in the file. */
const FOLLOWERS = ['tests', 'inheritors', 'variables'], SOON = 300, FIXED = 'This name can\'t be changed here.', LEFT_BY_LOMBOK = 'Names that Lombok makes are not changed everywhere. Build the project to find the rest.';
/** After so long a rename shows that it is at work, and can be stopped. */
const SLOW = 1000;
const RENAME = 'rocketbrain.refactoring.rename', SUPERCLASS = 'rocketbrain.java.extractSuperclass';
const lowerFirst = text => text.slice(0, 1).toLowerCase() + text.slice(1);
const ICONS = { method: 'symbol-method', constructor: 'symbol-method', class: 'symbol-class', interface: 'symbol-interface', field: 'symbol-field' };
const whatOf = target => target.kind === 'class' || target.kind === 'interface' ? 'type' : target.kind === 'method' || target.kind === 'constructor' ? target.kind : 'field';
const isJavaFile = uri => /\.java$/iu.test(uri.path);
/** The refactorings of a method or a variable that only the desktop build has. */
const OF_METHODS = { makeStatic: 'rocketbrain.java.makeStatic', makeInstance: 'rocketbrain.java.convertToInstanceMethod', invertBoolean: 'rocketbrain.java.invertBoolean' };
/** Those that make an object of something. */
const OF_OBJECTS = { parameterObject: 'rocketbrain.java.introduceParameterObject', methodObject: 'rocketbrain.java.extractMethodObject', extractDelegate: 'rocketbrain.java.extractDelegate', delegation: 'rocketbrain.java.replaceInheritanceWithDelegation' };
/** Those that make a function of a piece of code. */
const OF_FUNCTIONS = { functionalVariable: 'rocketbrain.java.introduceFunctionalVariable', functionalParameter: 'rocketbrain.java.introduceFunctionalParameter' };
/** Those that give something another type. */
const OF_TYPES = { typeMigration: 'rocketbrain.java.typeMigration', useInterface: 'rocketbrain.java.useInterface' };
const DELEGATE = 'rocketbrain.java.delegateMethods';
/** The refactorings of a class file in the project tree. */
const OF_FILES = { extractInterface: 'rocketbrain.project.refactor.extractInterface', extractSuperclass: 'rocketbrain.project.refactor.extractSuperclass', pullUp: 'rocketbrain.project.refactor.pullUpMembers', pushDown: 'rocketbrain.project.refactor.pushDownMembers', encapsulate: 'rocketbrain.project.refactor.encapsulateFields', extractDelegate: 'rocketbrain.project.refactor.extractDelegate', useInterface: 'rocketbrain.project.refactor.useInterface', delegation: 'rocketbrain.project.refactor.replaceInheritanceWithDelegation' };
/** A name that changes with that of its class, in the tree of the preview. */
const alsoOf = row => ({ name: row.shown, detail: `(${row.word}) to be renamed to ${row.next}` });
/** Where the class of a file has its name. */
function classOffset(text, fileName) {
  const types = javaFile(text).parts.filter(node => node.type === 'type' && !node.parent), nameOf = node => text.slice(...node.name);
  return (types.find(node => `${nameOf(node)}.java` === fileName) ?? types[0])?.name[0];
}

/** A name that stands nowhere else, to see where a new one would go. */
const unusual = name => `${name.length > 80 ? name.slice(-80) : name}Rocketbrain`;
/** The edits of a file as offsets, with its own line ends. */
function offsetEdits(text, edits) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  return edits.map(edit => ({ start: offsetAt(text, edit.range.start), end: offsetAt(text, edit.range.end), text: edit.newText.replace(/\r\n|\n/gu, eol) }));
}
/** The places of a name in the edits that put another one there. */
function placesOf(text, edits, name, next) {
  return edits.flatMap(edit => { const at = edit.text.indexOf(next), start = edit.start + at; return at >= 0 && text.slice(start, start + name.length) === name && start + name.length <= edit.end ? [[start, start + name.length]] : []; });
}
/** Whether a variable or a field beside the one that is renamed has the new name already. */
function isTaken(text, offset, kind, next) {
  if (!['symbol', 'local', 'parameter', 'field'].includes(kind)) return false;
  const { parts, tokens } = javaFile(text), around = partsAround(parts, offset);
  if (kind === 'field') return around.find(node => node.type === 'class-body')?.members.some(node => node.type === 'field' && node.names.some(name => text.slice(...name) === next)) ?? false;
  const method = around.find(node => node.type === 'method');
  return !!method && tokens.some(token => token.value === next && token.start >= method.start && token.end <= method.end && declarationAt(text, token.start)?.name?.[0] === token.start);
}

function registerRefactoringWindows(vscode, { java, request, state, usages }) {
  const tools = createRefactoringTools(vscode, { java, request, state, describe: usages.describe }), { execute, place, planOf, write, symbol, ask, preview, pointOf, settings, keep } = tools;

  /** The usages with the words for how each is used, for the preview. */
  async function shown(places, what) {
    const kinds = new Map();
    return Promise.all(places.map(async item => {
      const id = item.uri.toString();
      if (!isJavaFile(item.uri)) return pointOf(item);
      if (!kinds.has(id)) kinds.set(id, tools.read(item.uri).then(text => ({ text, kind: usageKinds(text) })));
      const { text, kind } = await kinds.get(id);
      return pointOf(item, kind(offsetAt(text, item.range.start), what));
    }));
  }
  const introduce = createIntroduce(tools, shown), signature = createSignatureWindows(tools, shown, (at, found) => classSignature.changeClass(at, found)), classes = createClassWindows(tools, shown), methods = createMethodWindows(tools, shown, classes), moves = createMoveWindows(tools, shown, classes, { usages, withoutParameter: signature.withoutParameter }), makers = createObjectWindows(tools, shown, classes, methods, { classByName: moves.classByName, introduce }), objects = { ...makers, ...createDelegateWindows(tools, shown, classes, methods, makers) }, functions = createFunctionalWindows(tools, classes, methods, introduce), types = createTypeWindows(tools, shown, classes, methods, { usages });
  const classSignature = createClassSignatureWindow(tools, shown, classes, methods, types);

  /**
   * What another name changes. The Java engine also says which file gets another name; it is asked itself, because an edit of the
   * extension host doesn't tell that. edit: what the provider of another language answered. unsure: places that Lombok has to do with and
   * that stay as they are, isComplete: no other can be left. isTrial: the plan is not written, so nobody looks for those.
   */
  async function planFor(at, position, name, isJava, { isTrial = false, token } = {}) {
    try {
      if (isJava) {
        const answer = await request('textDocument/rename', { textDocument: { uri: at.uri.toString() }, position: { line: position.line, character: position.character }, newName: name, ...isTrial && { engineOnly: true } }, token);
        return { ...await planOf(answer), unsure: answer?.lombok?.unsure, isComplete: answer?.lombok?.isComplete };
      }
      const edit = await execute('vscode.executeDocumentRenameProvider', at.uri, position, name);
      const files = await Promise.all((edit?.entries() ?? []).map(async ([uri, edits]) => { const before = await tools.read(uri), list = offsetEdits(before, edits); return { uri, before, after: changed(before, list), edits: list }; }));
      return { files, resources: [], edit };
    } catch (error) { throw error instanceof Hint ? error : new Hint(error.message); }
  }
  async function marked(at, position, name) {
    const found = await execute('vscode.executeDocumentHighlights', at.uri, position).then(list => list ?? [], () => []);
    return found.map(({ range }) => [offsetAt(at.text, range.start), offsetAt(at.text, range.end)]).filter(([start, end]) => at.text.slice(start, end) === name).sort(([a], [b]) => a - b);
  }
  /** Work that may take the engine many seconds. It can be stopped then, and nothing is answered. */
  async function patiently(title, work) {
    const source = new vscode.CancellationTokenSource(), done = work(source.token); let timer;
    const isSlow = await Promise.race([done.then(() => false, () => false), new Promise(resolve => { timer = setTimeout(resolve, SLOW, true); })]); clearTimeout(timer);
    try {
      return isSlow ? await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title, cancellable: true }, (_, token) => Promise.race([done, new Promise(resolve => token.onCancellationRequested(() => { source.cancel(); resolve(); }))])) : await done;
    } finally { done.catch(() => {}); source.dispose(); }
  }
  const isOwn = id => { const uri = vscode.Uri.parse(id); return uri.scheme === 'file' && !!vscode.workspace.getWorkspaceFolder(uri) && !isOutput(vscode.workspace.asRelativePath(uri, false)); };
  const followers = createRenameFollowers({ request, read: uri => tools.read(vscode.Uri.parse(uri)), ask, finder: createTestFinder(vscode), isOwn, patiently, exists: uri => fs.lstat(vscode.Uri.parse(uri).fsPath).then(() => true, () => false), accept: unsure => acceptConflicts(vscode, unsure, tools.read),
    tell: async (title, message) => (await execute('rocketbrain.desktop.question', { title, message, ok: 'Continue', cancel: 'Cancel', width: 480 }))?.isAccepted === true });
  async function rename() {
    const at = place({ language: null }), isJava = at.document.languageId === 'java', position = at.editor.selection.active, nothing = 'There is no name at the caret that can be changed.';
    // The engine refuses the methods that Lombok makes, but not the class of a builder and the constants of the names. Whoever wants another name for
    // one of them means the name that it is made from. An engine that isn't there yet is not waited for: nothing can be renamed then.
    let refused; const origin = isJava && ['running', undefined].includes(java.getState?.().state) ? madeFrom({ uri: at.uri.toString(), position: { line: position.line, character: position.character } }, { ask: request, textOf: sourceText }).catch(() => undefined) : undefined;
    const prepared = await execute('vscode.prepareRename', at.uri, position).then(answer => answer, error => { refused = new Hint(error.message || nothing); }), made = await origin;
    const name = prepared?.placeholder ?? (prepared?.range && at.document.getText(prepared.range));
    if (made && !(name && made.isNamed)) return renameMade(made);
    if (!name) throw refused ?? new Hint(nothing);
    // A name that many libraries have takes the engine a second or two. The places that are marked in the file begin the writing then.
    // They are asked for first: the engine answers one thing after the other.
    const marks = await marked(at, position, name), next = unusual(name), trial = planFor(at, position, next, isJava, { isTrial: true }), isHere = ([start, end]) => start <= at.caret && at.caret <= end; trial.catch(() => {});
    let timer, names = await Promise.race([trial.then(() => undefined), new Promise(resolve => { timer = setTimeout(resolve, SOON, true); })]) ? marks : undefined; clearTimeout(timer);
    if (!names?.some(isHere)) {
      const { files } = await trial, own = files.find(file => file.uri.toString() === at.uri.toString())?.edits ?? [];
      if (!files.length) throw new Hint(FIXED);
      names = placesOf(at.text, own, name, next);
    }
    const primary = names.findIndex(isHere);
    let value = name, isWindow = primary < 0 || tools.inWindows();
    if (!isWindow) {
      const answer = await tools.inplace(at, { uri: at.uri.toString(), kind: 'rename', edits: [], names, primary, sign: 'rename', back: true, window: true, ...tools.selectsName() ? {} : { keepsCaret: true } });
      if (!answer || answer.action === 'cancel') return;
      value = answer.name || name; isWindow = answer.action === 'more';
    }
    const found = isJava ? await symbol(at).catch(() => undefined) : undefined, chosen = isWindow ? await renameWindow(name, value, isJava, found?.target) : { action: 'refactor', values: { name: value } };
    if (!chosen || chosen.values.name.trim() === name) return;
    await renameTo(at, position, name, chosen, isJava, found);
  }
  /** The text of a Java file of the project. */
  const sourceText = id => { const uri = vscode.Uri.parse(id); return uri.scheme === 'file' && isJavaFile(uri) && vscode.workspace.getWorkspaceFolder(uri) ? tools.read(uri) : undefined; };
  /** The caret stands at another name than the one that is changed, so it isn't written there but in the window. */
  async function renameMade({ uri, offset, name }) {
    const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(uri)), at = { document, uri: document.uri, text: document.getText(), caret: offset }, { line, character } = pointAt(at.text, offset);
    const found = await symbol(at).catch(() => undefined), chosen = await renameWindow(name, name, true, found?.target); if (!chosen || chosen.values.name.trim() === name) return;
    await renameTo(at, new vscode.Position(line, character), name, chosen, true, found);
  }
  /** Whether names that Lombok made from the renamed one are still used somewhere. The first argument is the declaration as it was. */
  async function leftByLombok({ text, offset }, name) {
    const made = madeNames(text, realPlace(text, offset, name)); if (!made) return false;
    for (const uri of await vscode.workspace.findFiles('**/*.java', '**/{node_modules,.git,.gradle}/**', 20000)) { const own = await tools.read(uri).catch(() => ''); if (usesMade(own, made) && !isOutput(vscode.workspace.asRelativePath(uri, false), packageOf(own))) return true; }
    return false;
  }
  async function renameWindow(name, value, isJava, target) {
    const saved = settings().rename ?? {}, scopes = await usages.scopes().catch(() => undefined) ?? [{ id: 'project', label: 'Project Files' }];
    const heading = !target || target.heading === 'Symbol' ? 'symbol' : lowerFirst(target.heading), off = !isJava, isType = isJava && ['class', 'interface'].includes(target?.kind), box = (id, label) => ({ kind: 'check', id, label, on: saved[id] !== false });
    return ask({ title: 'Rename', width: 430, preview: true, focus: 'name', items: [{ kind: 'label', text: `Rename ${heading} '${target?.title ?? name}' and its usages to:` }, { kind: 'field', id: 'name', value },
      { kind: 'row', gap: 10, items: [{ kind: 'check', id: 'comments', label: 'Search in comments and strings', on: !off && saved.comments === true, off }, { kind: 'check', id: 'texts', label: 'Search for text occurrences', on: !off && saved.texts === true, off }] },
      ...isType ? [{ kind: 'row', gap: 10, items: [box('tests', 'Rename tests'), box('inheritors', 'Rename inheritors')] }, box('variables', 'Rename variables')] : [{ kind: 'check', id: 'method', label: 'Rename test method', off: true }], { kind: 'line', text: 'Scope' }, { kind: 'list', id: 'scope', value: 'project', options: scopes.map(item => ({ id: item.id, label: item.label, off: item.off === true })), more: true }] },
    values => { const now = values.name.trim(), wrong = !now ? 'A name is missing.' : isJava && !isName(now) ? `'${now}' can't be a name in Java.` : undefined; return { error: wrong, block: !!wrong }; });
  }
  async function renameTo(at, position, name, { action, values }, isJava, found) {
    const next = values.name.trim(), target = found?.target;
    if (isJava && !isName(next)) throw new Hint(`'${next}' can't be a name in Java.`);
    if (found && isTaken(found.text, found.offset, target.kind, next)) throw new Hint(`There is already a ${target.kind === 'field' ? 'field' : 'variable'} '${next}' here.`);
    const plan = await patiently(`Renaming '${name}'`, token => planFor(at, position, next, isJava, { token })); if (!plan) return; const { files } = plan;
    // The name was typed over the marked places before the engine had an answer.
    if (!files.length) throw new Hint(FIXED);
    // The engine changes a name also where the new one means something else.
    if (found && ['symbol', 'local', 'parameter', 'field'].includes(target.kind) && files.some(file => isJavaFile(file.uri) && isMet(file.before, placesOf(file.before, file.edits, name, next).map(([start]) => start), next))) throw new Hint(`A method that uses '${name}' has another '${next}'. Nothing was renamed.`);
    if (!await acceptConflicts(vscode, plan.unsure, tools.read)) return;
    if (values.comments !== undefined) await keep('rename', { comments: values.comments, texts: values.texts, ...Object.fromEntries(FOLLOWERS.filter(id => values[id] !== undefined).map(id => [id, values[id]])) });
    // In the place of the name the windows come as they were wanted the last time.
    let along; if (isJava && found && ['class', 'interface'].includes(target.kind)) {
      const saved = settings().rename ?? {}, places = files.filter(file => isJavaFile(file.uri)).map(file => [file.uri.toString(), file.edits.filter(one => file.before.slice(one.start, one.end) === name).map(one => one.start)]);
      along = await followers.follow({ uri: found.uri.toString(), position: pointAt(found.text, found.offset), old: name, next, packageName: packageOf(found.text), places }, FOLLOWERS.filter(id => (values[id] ?? saved[id]) !== false)); if (!along) return;
    }
    const scope = values.scope && values.scope !== 'project' ? await usages.filesOf({ id: values.scope }, at.uri, files.map(file => file.uri)) : undefined;
    const isDeclaration = (file, one) => found && file.uri.toString() === found.uri.toString() && one.start === found.offset;
    if (scope) for (const file of files) if (!scope(file.uri)) file.edits = file.edits.filter(one => isDeclaration(file, one));
    const isFollower = (file, one) => along?.rows.some(row => row.uri === file.uri.toString() && row.start === one.start) === true;
    for (const [id, edits] of along?.edits ?? []) {
      const uri = vscode.Uri.parse(id); let file = files.find(item => item.uri.toString() === uri.toString()); if (scope && !scope(uri) && !along.declared.has(id)) continue;
      if (!file) files.push(file = { uri, before: await tools.read(uri), edits: [] }); file.edits.push(...offsetEdits(file.before, edits).filter(one => !file.edits.some(other => other.start < one.end && one.start < other.end)));
    }
    plan.resources.push(...(along?.moves ?? []).map(move => ({ kind: 'rename', ...move })));
    // Methods that override the renamed one are declarations too: they stand above the references.
    const also = found ? files.flatMap(file => isJavaFile(file.uri) ? file.edits.filter(one => !isDeclaration(file, one)).flatMap(one => { const other = declaredAt(file.before, one.start); return other && other.kind === target.kind && ['method', 'constructor'].includes(other.kind) && declarationAt(file.before, one.start)?.name?.[0] === one.start ? [{ file, one, other }] : []; }) : []) : [];
    const places = files.flatMap(file => file.edits.filter(one => !isDeclaration(file, one) && !isFollower(file, one) && !also.some(item => item.one === one)).map(one => ({ uri: file.uri, range: { start: pointAt(file.before, one.start), end: pointAt(file.before, one.end) } })));
    const words = [], hits = values.comments || values.texts ? (await usages.words(name, at.uri, { comments: values.comments, texts: values.texts })).filter(item => !scope || scope(item.uri)) : [];
    for (const word of hits) {
      const { uri, range } = word; let file = files.find(item => item.uri.toString() === uri.toString());
      const before = file?.before ?? await tools.read(uri), start = offsetAt(before, range.start), end = offsetAt(before, range.end);
      // The engine changes a link in a documentation comment itself.
      if (file?.edits.some(one => one.start < end && start < one.end)) continue;
      if (!file) files.push(file = { uri, before, edits: [] });
      file.edits.push({ start, end, text: next }); words.push(word);
    }
    const apply = async (left = []) => {
      // What a provider of another language asks for beside the texts is only kept when nothing was left out.
      if (plan.edit && !left.length && !words.length && !scope) { if (!await vscode.workspace.applyEdit(plan.edit, { isRefactoring: true })) throw new Hint('The new name could not be written.'); return; }
      await write(plan, { left, label: 'Rename' });
      // Whoever kept a place out knows that the old name is still there.
      if (isJava && !plan.isComplete && !left.length && !scope && found) void leftByLombok(found, name).then(isLeft => isLeft && tools.hint(LEFT_BY_LOMBOK), () => {});
    };
    // Words that are no code are shown first.
    if (action === 'refactor' && !words.length) return apply();
    return preview({ caption: `${target?.heading ?? 'Symbol'} to be renamed to ${next}`, name: target?.name ?? name, detail: target?.detail, also: [...also.map(({ other }) => ({ name: other.name, detail: other.detail })), ...(along?.rows ?? []).map(alsoOf)], icon: ICONS[target?.kind] ?? 'symbol-variable', heading: `References in code to ${target ? `${lowerFirst(target.heading)} ${target.name}` : name}`,
      places: [...await shown(places, target ? whatOf(target) : 'field'), ...words.map(item => pointOf(item, undefined, true))] }, apply);
  }

  const run = { signature: tools.command('signature', signature.changeSignature), inline: tools.command('inline', signature.inline), rename: tools.command('rename', rename) };
  for (const kind of ['variable', 'constant', 'field', 'parameter', 'method']) run[kind] = tools.command(kind, spot => introduce.run(kind, spot));
  for (const kind of ['extractInterface', 'extractSuperclass', 'pullUp', 'pushDown', 'encapsulate']) run[kind] = tools.command(kind, classes[kind]);
  for (const kind of ['move', 'safeDelete']) run[kind] = tools.command(kind, moves[kind]);
  for (const kind of Object.keys(OF_METHODS)) run[kind] = tools.command(kind, methods[kind]);
  for (const kind of Object.keys(OF_OBJECTS)) run[kind] = tools.command(kind, objects[kind]);
  for (const kind of Object.keys(OF_FUNCTIONS)) run[kind] = tools.command(kind, functions[kind]);
  for (const kind of Object.keys(OF_TYPES)) run[kind] = tools.command(kind, types[kind]);
  // What was chosen begins when the popup is done, or it would wait for itself.
  const choose = tools.command('refactorThis', createRefactorThis(tools)); run.refactorThis = async () => (await choose())?.();
  const generate = createGenerateWindows(tools, classes, methods), chooseMember = tools.command('generate', generate.choose);
  run.generate = async () => { const start = await chooseMember(); return start && tools.command('generateMember', start)(); };
  for (const kind of ['override', 'implement', 'delegate']) run[kind] = tools.command('generateMember', generate[kind]);
  const tests = createTestWindows(tools, generate);
  for (const kind of ['createTest', 'goToTest', 'relatedSymbol']) run[kind] = tools.command(kind, tests[kind]);
  const registrations = [vscode.commands.registerCommand('rocketbrain.java.createTest', () => run.createTest()), vscode.languages.registerCodeActionsProvider({ language: 'java', scheme: 'file' }, tests.actions, { providedCodeActionKinds: [vscode.CodeActionKind.RefactorRewrite] }), vscode.commands.registerCommand(RENAME, () => run.rename()), vscode.commands.registerCommand(SUPERCLASS, () => run.extractSuperclass()), vscode.commands.registerCommand(DELEGATE, () => run.delegate()), ...Object.entries({ ...OF_METHODS, ...OF_OBJECTS, ...OF_FUNCTIONS, ...OF_TYPES }).map(([kind, id]) => vscode.commands.registerCommand(id, () => run[kind]()))];
  /** A refactoring that begins at the class of a file, without an editor on it. */
  const atClass = async (uri, begin) => {
    if (!uri || !isJavaFile(uri)) throw new Hint('Choose a Java class first.');
    const document = await vscode.workspace.openTextDocument(uri), offset = classOffset(document.getText(), uri.path.split('/').at(-1)); if (offset === undefined) throw new Hint('There is no class in this file.');
    tools.from(document, offset); return begin();
  };
  const atRow = Object.fromEntries(['signature', 'inline'].map(kind => [kind, tools.command(kind, uri => atClass(uri, signature[kind === 'inline' ? 'inline' : 'changeSignature']))]));
  for (const [kind, id] of Object.entries(OF_FILES)) {
    const start = tools.command(kind, item => atClass(item?.resourceUri, classes[kind] ?? objects[kind] ?? types[kind]));
    registrations.push(vscode.commands.registerCommand(id, start));
  }
  registrations.push(createMigrationWindows(tools, shown, classes, { usages }));
  /** spot: the code that something is introduced for, as { text, start, end, isJoined }, where it is not the selected one. Answers true when it was introduced. */
  /** For a rename that begins in a tree of files: words that are no code, the scopes, and the preview of { code, what, words } with its heading. */
  const files = {
    nesting: moves.nesting,
    follow: (target, checks) => followers.follow(target, checks.filter(id => FOLLOWERS.includes(id))), alsoOf,
    words: (title, word, uri, options) => patiently(title, token => usages.words(word, uri, options, token)), scopes: () => usages.scopes(), filesOf: (...given) => usages.filesOf(...given),
    preview: async ({ code, what, words, ...shape }, apply) => preview({ ...shape, places: [...await shown(code, what), ...words.map(item => pointOf(item, undefined, true))] }, apply)
  };
  return { files, run: (kind, spot) => run[kind](spot), runAt: (kind, uri) => atRow[kind](uri), related: row => tests.relatedToRow(row), dispose() { for (const item of registrations) item.dispose(); tools.dispose(); } };
}

module.exports = { OF_FILES, RENAME, isTaken, offsetEdits, placesOf, registerRefactoringWindows, unusual };
