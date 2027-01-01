'use strict';

// The refactorings of the desktop build: what the windows and the name in the editor (desktop/workbench/rocketbrainRefactoring.ts)
// ask for is made by the Java engine and written as a change of single words. The strict commands outside of it stay as they are.

const fs = require('node:fs/promises');
const { changed, keepCalls, smallChange } = require('./introduce');
const { nameIn } = require('./usage-kind');
const { javaFile, partsAround } = require('./java-syntax');
const { offsetAt, packageOf, pointAt } = require('./usage-target');

const SETTINGS = 'rocketbrain.java.refactoring';
const DESKTOP = 'rocketbrain.desktop.refactoring.';
const CHECK = 'rocketbrain.java.refactoring.check', APPLY = 'rocketbrain.java.refactoring.apply';
/** Something the person can do nothing wrong about: shown at the caret. */
class Hint extends Error {}
const CHANGED = 'The code changed in the meantime. Start the refactoring again.';

const overlaps = (a, b) => a.start < b.end && b.start < a.end || a.start === b.start && a.end === b.end;

function createRefactoringTools(vscode, { java, request: send, state, describe }) {
  // The engine begins its refactorings without waiting for the newest text. So it is asked first for something that does wait, once for
  // every change.
  let known;
  const request = async (method, params) => {
    const uri = (params?.context?.textDocument ?? params?.textDocument)?.uri, now = vscode.workspace.textDocuments.map(item => `${item.uri} ${item.version}`).join('\n');
    if (uri && method.startsWith('java/') && now !== known) { await send('textDocument/definition', { textDocument: { uri }, position: { line: 0, character: 0 } }).catch(() => {}); known = now; }
    return send(method, params);
  };
  const execute = (command, ...args) => vscode.commands.executeCommand(command, ...args), same = (a, b) => a.toString() === b.toString();
  const opened = uri => vscode.workspace.textDocuments.find(item => !item.isClosed && same(item.uri, uri));
  const read = async uri => opened(uri)?.getText() ?? (await fs.readFile(uri.fsPath, 'utf8')).replace(/^﻿/u, '');
  const eol = text => /\r\n/u.test(text) ? '\r\n' : '\n', lines = (text, as) => text.replace(/\r\n|\r|\n/gu, as);

  /** The editor a refactoring starts in, with the place and the settings the engine asks for. language: null for any. */
  let given;
  function place({ language = 'java' } = {}) {
    const editor = given ?? vscode.window.activeTextEditor, document = editor?.document; given = undefined;
    if (!document || language && document.languageId !== language) throw new Hint(language ? 'Open a Java file first.' : 'Open a file first.');
    if (document.languageId === 'java' && !vscode.workspace.isTrusted) throw new Hint('Trust this project before changing its code.');
    const { tabSize, insertSpaces } = editor.options, text = document.getText(), { selection } = editor;
    return { editor, document, uri: document.uri, version: document.version, text, start: document.offsetAt(selection.start), end: document.offsetAt(selection.end), caret: document.offsetAt(selection.active),
      options: { tabSize: Number.isInteger(tabSize) ? tabSize : 4, insertSpaces: insertSpaces !== false } };
  }
  const context = (uri, text, start, end, only) => ({ textDocument: { uri: uri.toString() }, range: { start: pointAt(text, start), end: pointAt(text, end) }, context: { diagnostics: [], ...only ? { only } : {} } });
  const engine = async (command, at, range, args = []) => {
    const answer = await request('java/getRefactorEdit', { command, context: context(at.uri, at.text, ...range), options: at.options, commandArguments: args });
    if (answer?.errorMessage) throw new Hint(answer.errorMessage);
    return answer;
  };

  /**
   * An answer of the engine as changes of single words, one for each file.
   * Files keep their line ends, so the places that the engine names are moved with them.
   */
  async function planOf(edit) {
    const files = new Map(), resources = [];
    const items = edit?.documentChanges ?? Object.entries(edit?.changes ?? {}).map(([uri, edits]) => ({ textDocument: { uri }, edits }));
    for (const item of items) {
      if (item.kind) { resources.push(item); continue; }
      const uri = vscode.Uri.parse(item.textDocument.uri), id = uri.toString(), before = files.get(id)?.after ?? await read(uri), as = eol(before);
      const edits = item.edits.map(one => ({ start: offsetAt(before, one.range.start), end: offsetAt(before, one.range.end), text: lines(one.newText, as) }));
      files.set(id, { uri, before: files.get(id)?.before ?? before, after: changed(before, edits) });
    }
    for (const file of files.values()) { const { edits, fresh } = smallChange(file.before, file.after); file.edits = edits; file.fresh = fresh; }
    return { files: [...files.values()].filter(file => file.edits.length), resources };
  }
  /** One file after the engine's change. Other files aren't touched by what is introduced. */
  async function textAfter(at, answer) {
    const plan = await planOf(answer?.edit), file = plan.files.find(item => same(item.uri, at.uri));
    if (!file) return undefined;
    const named = answer.command?.arguments?.[0], own = answer.edit.documentChanges?.find(item => item.edits && same(vscode.Uri.parse(item.textDocument.uri), at.uri))?.edits ?? [];
    // The engine counts in its own text, where a line may end with one sign less than in the file.
    const raw = changed(file.before, own.map(one => ({ start: offsetAt(file.before, one.range.start), end: offsetAt(file.before, one.range.end), text: one.newText })));
    const near = named && lines(raw.slice(0, named.offset), eol(file.before)).length;
    return { plan, after: file.after, name: named && file.after.slice(near, near + named.length), near };
  }

  const isSame = async file => await read(file.uri) === file.before;
  /** Writes a plan. Its created are new files with their text, its deleted are files that go away. left: places of usages that were excluded in the preview. calls: all of them, when their values change as well, and name: what they call then.
   * isNew: the change brings new code, which gets the layout of Editor > Code Style > Java; isOwn: that code is of makers of our own, which write as the usual settings of that page want it. caret: where the caret goes in the text that the plan has for its one file. Answers what was written: written(uri) => { after, placeOf }, the text of the file and where a place of the text that the plan has for it stands there. */
  async function write(plan, { left = [], calls, name, label = 'Refactoring', isNew = false, isOwn = false, caret } = {}) {
    const written = new Map(plan.files.map(file => [String(file.uri), { after: file.after, placeOf: offset => offset }]));
    for (const file of plan.files) if (!await isSame(file)) throw new Hint(CHANGED);
    for (const { uri } of plan.created ?? []) if (await fs.stat(uri.fsPath).then(() => true, () => false)) throw new Hint(`There is already a file '${uri.path.split('/').at(-1)}' in this folder.`);
    const edit = new vscode.WorkspaceEdit(), metadata = { needsConfirmation: false, label };
    for (const { uri, text } of plan.created ?? []) {
      const laid = isNew && /\.java$/iu.test(uri.path) ? await java.layout?.withLayout({ uri, languageId: 'java' }, [{ start: 0, end: 0, text }], { before: '', isOwn }) : undefined;
      const after = laid?.changes[0].text ?? text; written.set(String(uri), { after, placeOf: laid?.placeOf ?? (offset => offset) });
      edit.createFile(uri, { overwrite: false, ignoreIfExists: false, contents: new TextEncoder().encode(after) }, metadata);
    }
    for (const file of plan.files) {
      const point = offset => { const { line, character } = pointAt(file.before, offset); return new vscode.Position(line, character); };
      const out = left.filter(item => item.uri === file.uri.toString()).map(item => ({ start: offsetAt(file.before, { line: item.line - 1, character: item.column - 1 }), end: offsetAt(file.before, { line: item.endLine - 1, character: item.endColumn - 1 }) }));
      const own = calls?.filter(item => item.uri.toString() === file.uri.toString()).map(item => [offsetAt(file.before, item.range.start), offsetAt(file.before, item.range.end)]), after = calls && out.length ? keepCalls(file.before, file.after, own, out.map(item => [item.start, item.end]), name) : file.after;
      const edits = !out.length ? file.edits : calls ? after !== undefined && smallChange(file.before, after).edits : file.edits.filter(one => !out.some(item => overlaps(item, one) || one.start === one.end && item.start <= one.start && one.start <= item.end));
      if (!edits) throw new Hint('Nothing was changed: the excluded calls can\'t be told apart from the others here.');
      const laid = isNew && /\.java$/iu.test(file.uri.path) ? await java.layout?.withLayout(opened(file.uri) ?? { uri: file.uri, languageId: 'java' }, edits, { before: file.before, isOwn, caret }) : undefined; if (laid && laid.changes !== edits) { if (!await isSame(file)) throw new Hint(CHANGED); written.set(String(file.uri), { after: changed(file.before, laid.changes), placeOf: laid.placeOf }); }
      for (const one of laid?.changes ?? edits) edit.replace(file.uri, new vscode.Range(point(one.start), point(one.end)), one.text, metadata);
    }
    for (const uri of plan.deleted ?? []) edit.deleteFile(uri, { recursive: false, ignoreIfNotExists: false }, metadata);
    for (const item of plan.resources) {
      if (item.kind === 'rename') edit.renameFile(vscode.Uri.parse(item.oldUri), vscode.Uri.parse(item.newUri), { overwrite: false, ignoreIfExists: false });
      else if (item.kind === 'create') edit.createFile(vscode.Uri.parse(item.uri), { ignoreIfExists: true });
      else throw new Hint('This change would delete a file and was not made.');
    }
    // The engine would change the texts once more for a file that gets another place.
    const moves = plan.resources.filter(item => item.kind === 'rename').map(item => [vscode.Uri.parse(item.oldUri), vscode.Uri.parse(item.newUri)]), guard = java.projectFiles?.guard, apply = () => vscode.workspace.applyEdit(edit, { isRefactoring: true });
    if (plan.beforeApply) await plan.beforeApply();
    if (!await (moves.length && guard ? guard.during(moves, apply) : apply())) throw new Hint('The change could not be written.');
    return uri => written.get(String(uri));
  }

  // ----- Windows and the preview
  const checks = new Map(), waiting = new Map();
  let number = 0;
  /** Shows a window and answers what was chosen. check: what the window says about the values while they are typed. */
  async function ask(request, check) {
    const token = String(++number);
    if (check) checks.set(token, check);
    try { return await execute(`${DESKTOP}window`, { ...request, ...check ? { check: CHECK, token } : {} }) ?? undefined; }
    finally { checks.delete(token); }
  }
  const pointOf = ({ uri, range }, type, nonCode) => ({ uri: uri.toString(), line: range.start.line + 1, column: range.start.character + 1, endLine: range.end.line + 1, endColumn: range.end.character + 1, type: type ?? 'Unclassified', ...nonCode ? { nonCode } : {} });
  /** The usages that a change touches, in the Find tool window with the buttons Refactor and Cancel. */
  async function preview({ caption, name, detail, also, icon, heading, places, where = 'Project Files', button = 'Refactor' }, apply) {
    const token = String(++number);
    waiting.clear(); waiting.set(token, apply);
    await execute('rocketbrain.desktop.findUsagesWindow', { id: 'refactoring-preview', title: 'Refactoring Preview', caption, name, detail, ...also?.length ? { also } : {}, icon, where, heading: `${heading} ${counted(places)}`, places,
      actions: [{ label: button, command: APPLY, args: [token] }, { label: 'Cancel' }] }, true);
  }
  /** Buttons of another window that each do something once: [label, what to do]. */
  function offer(list) { waiting.clear(); return list.map(([label, run]) => { if (!run) return { label }; const token = String(++number); waiting.set(token, run); return { label, command: APPLY, args: [token] }; }); }
  const counted = places => { const files = new Set(places.map(item => item.uri)).size; return `(${places.length} ${places.length === 1 ? 'reference' : 'references'} in ${files} ${files === 1 ? 'file' : 'files'})`; };

  /** Popups at the caret. Answers the number of the row. */
  const choose = (name, choices, foot, { isWide = false } = {}) => execute('rocketbrain.desktop.chooseUnwrap', { name, choices, ...foot ? { foot } : {}, ...isWide ? { isWide } : {} });
  const hint = message => execute(`${DESKTOP}hint`, { message }).then(shown => { if (!shown) void vscode.window.showInformationMessage(message); });

  const settings = () => state?.get?.(SETTINGS) ?? {};
  const keep = (kind, values) => state?.update?.(SETTINGS, { ...settings(), [kind]: { ...settings()[kind], ...values } });

  /** Where the symbol at a place is declared, and what it is. */
  async function symbol(at, offset = at.caret) {
    const found = await describe(at.document, vscodePoint(at.text, offset));
    return found && { ...found, offset: offsetAt(found.text, found.point) };
  }
  const vscodePoint = (text, offset) => { const { line, character } = pointAt(text, offset); return new vscode.Position(line, character); };
  /** Every place that names a symbol, without its declaration. */
  async function references(uri, text, offset) {
    const found = await java.navigationLocations('references', { textDocument: { uri: uri.toString() }, position: pointAt(text, offset), context: { includeDeclaration: false } }) ?? [];
    // The engine names a whole call or a whole expression that makes an object. The name in it is the place.
    return Promise.all(found.map(async item => {
      const place = vscode.Uri.parse(item.uri), source = /\.java$/iu.test(place.path) && await read(place).catch(() => undefined);
      if (!source) return { uri: place, range: item.range };
      const [start, end] = nameIn(source, offsetAt(source, item.range.start), offsetAt(source, item.range.end));
      return { uri: place, range: { start: pointAt(source, start), end: pointAt(source, end) } };
    }));
  }

  /**
   * The method that a method overrides, the topmost one: { uri, text, offset, label, owner, isInterface }, or { isLibrary: true } when that
   * one can't be changed. undefined when it overrides none.
   */
  async function baseOf({ uri, text, offset }) {
    const seen = new Set(); let now = { uri, text, offset }, found;
    for (;;) {
      const key = `${now.uri} ${now.offset}`; if (seen.has(key)) break; seen.add(key);
      const [up] = await java.navigationLocations('super', { textDocument: { uri: now.uri.toString() }, position: pointAt(now.text, now.offset) }) ?? []; if (!up) break;
      const place = vscode.Uri.parse(up.uri); if (place.scheme !== 'file' || !/\.java$/iu.test(place.path)) return { isLibrary: true };
      const source = await read(place), point = offsetAt(source, up.range.start), node = partsAround(javaFile(source).parts, point).find(item => item.type === 'method'); if (!node?.name) break;
      now = { uri: place, text: source, offset: node.name[0] }; if (!seen.has(`${place} ${now.offset}`)) found = now;
    }
    if (!found) return undefined;
    const { label, owner } = methodLabel(found.text, found.offset); return { ...found, label, owner: owner?.name ? [packageOf(found.text), found.text.slice(...owner.name)].filter(Boolean).join('.') : '', isInterface: owner?.word === 'interface' };
  }
  /** "Crate.fill(int, String)" */
  function methodLabel(text, offset) {
    const around = partsAround(javaFile(text).parts, offset), node = around.find(item => item.type === 'method'), owner = around.find(item => item.type === 'type' || item.type === 'creation');
    return { owner, label: `${owner?.name ? `${text.slice(...owner.name)}.` : ''}${node?.name ? text.slice(...node.name) : ''}(${(node?.parameters ?? []).map(item => item.type).join(', ')})` };
  }

  const running = new Map(), again = kind => execute(`${DESKTOP}again`, { kind });
  /**
   * Runs one refactoring at a time and says at the caret why one isn't possible. The same one once more, while its name is written,
   * opens its window; another one is begun when the name that is written has been taken.
   */
  const command = (kind, run) => async (...args) => {
    if (running.has(kind)) { await again(kind); return undefined; }
    const others = [...running.values()], work = (async () => {
      if (others.length) { await again(kind); await Promise.allSettled(others); }
      return run(...args);
    })();
    running.set(kind, work);
    try { return await work; }
    catch (error) {
      // The message stays until it is closed, and the next refactoring doesn't wait for that.
      if (error instanceof Hint) await hint(error.message); else void vscode.window.showErrorMessage(`Refactoring: ${error.message}`);
      return undefined;
    } finally { running.delete(kind); }
  };
  const subscriptions = [
    vscode.commands.registerCommand(CHECK, (token, values) => checks.get(String(token))?.(values)),
    vscode.commands.registerCommand(APPLY, command('apply', async (token, left) => { const apply = waiting.get(String(token)); waiting.delete(String(token)); if (!apply) throw new Hint('This preview is out of date. Start the refactoring again.'); await apply(Array.isArray(left) ? left : []); }))
  ];
  /** A row of Editor > Code Editing > Refactorings (desktop/workbench/rocketbrainEditorSettings.ts). */
  const wanted = key => vscode.workspace.getConfiguration?.('rocketbrain.editor')?.get?.(key);
  return { vscode, java, request, execute, place, context, inWindows: () => wanted('refactoringOptions') === 'dialog', selectsName: () => wanted('preselectRename') !== false, asksForLocals: () => wanted('inlineDialogForLocals') !== false, engine, planOf, textAfter, write, ask, preview, offer, pointOf, choose, hint, settings, keep, symbol, references, baseOf, methodLabel, command, read,
    /** The next refactoring starts in this document, which needn't be open in an editor. */
    from(document, offset) { const point = document.positionAt(offset); given = { document, options: {}, selection: { start: point, end: point, active: point } }; },
    /** Lets a name be written in the editor. Its places are those of the text that was read, so they mean nothing in another one. */
    inplace(at, value) { if (at.document.getText() !== at.text) throw new Hint(CHANGED); return execute(`${DESKTOP}inplace`, { ...value, version: at.document.version }); }, dispose() { for (const item of subscriptions) item.dispose(); } };
}

module.exports = { APPLY, CHANGED, CHECK, DESKTOP, Hint, createRefactoringTools };
