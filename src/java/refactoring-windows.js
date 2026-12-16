'use strict';

// The refactorings of the desktop build that are asked for in the editor or in a window, and Rename, which works in every language
// with a rename provider (docs/desktop-03200-refactoring-windows.md). The windows are drawn by desktop/workbench/rocketbrainRefactoring.ts.

const { changed, declarationAt, isName } = require('./introduce');
const { createIntroduce } = require('./introduce-vscode');
const { javaFile, partsAround } = require('./java-syntax');
const { Hint, createRefactoringTools } = require('./refactoring-flows');
const { createSignatureWindows } = require('./signature-window');
const { usageKinds } = require('./usage-kind');
const { declaredAt, offsetAt, pointAt } = require('./usage-target');

const RENAME = 'rocketbrain.refactoring.rename';
const lowerFirst = text => text.slice(0, 1).toLowerCase() + text.slice(1);
const ICONS = { method: 'symbol-method', constructor: 'symbol-method', class: 'symbol-class', interface: 'symbol-interface', field: 'symbol-field' };
const whatOf = target => target.kind === 'class' || target.kind === 'interface' ? 'type' : target.kind === 'method' || target.kind === 'constructor' ? target.kind : 'field';
const isJavaFile = uri => /\.java$/iu.test(uri.path);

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
  const introduce = createIntroduce(tools), signature = createSignatureWindows(tools, shown);

  /**
   * What another name changes. The Java engine also says which file gets another name; it is asked itself, because an edit of the
   * extension host doesn't tell that. edit: what the provider of another language answered.
   */
  async function planFor(at, position, name, isJava) {
    try {
      if (isJava) return await planOf(await request('textDocument/rename', { textDocument: { uri: at.uri.toString() }, position: { line: position.line, character: position.character }, newName: name }));
      const edit = await execute('vscode.executeDocumentRenameProvider', at.uri, position, name);
      const files = await Promise.all((edit?.entries() ?? []).map(async ([uri, edits]) => { const before = await tools.read(uri), list = offsetEdits(before, edits); return { uri, before, after: changed(before, list), edits: list }; }));
      return { files, resources: [], edit };
    } catch (error) { throw error instanceof Hint ? error : new Hint(error.message); }
  }
  async function rename() {
    const at = place({ language: null }), isJava = at.document.languageId === 'java', position = at.editor.selection.active, nothing = 'There is no name at the caret that can be changed.';
    let prepared;
    try { prepared = await execute('vscode.prepareRename', at.uri, position); } catch (error) { throw new Hint(error.message || nothing); }
    const name = prepared?.placeholder ?? (prepared?.range && at.document.getText(prepared.range));
    if (!name) throw new Hint(nothing);
    const next = unusual(name), trial = await planFor(at, position, next, isJava), own = trial.files.find(file => file.uri.toString() === at.uri.toString())?.edits ?? [];
    if (!trial.files.length) throw new Hint('This name can\'t be changed here.');
    const names = placesOf(at.text, own, name, next), primary = names.findIndex(([start, end]) => start <= at.caret && at.caret <= end);
    let value = name, isWindow = primary < 0;
    if (!isWindow) {
      const answer = await tools.inplace({ uri: at.uri.toString(), kind: 'rename', edits: [], names, primary, sign: 'rename', back: true, window: true });
      if (!answer || answer.action === 'cancel') return;
      value = answer.name || name; isWindow = answer.action === 'more';
    }
    const found = isJava ? await symbol(at).catch(() => undefined) : undefined, chosen = isWindow ? await renameWindow(name, value, isJava, found?.target) : { action: 'refactor', values: { name: value } };
    if (!chosen || chosen.values.name.trim() === name) return;
    await renameTo(at, position, name, chosen, isJava, found);
  }
  async function renameWindow(name, value, isJava, target) {
    const saved = settings().rename ?? {}, scopes = await usages.scopes().catch(() => undefined) ?? [{ id: 'project', label: 'Project Files' }];
    const heading = !target || target.heading === 'Symbol' ? 'symbol' : lowerFirst(target.heading), off = !isJava;
    return ask({ title: 'Rename', width: 430, preview: true, focus: 'name', items: [{ kind: 'label', text: `Rename ${heading} '${target?.title ?? name}' and its usages to:` }, { kind: 'field', id: 'name', value },
      { kind: 'row', gap: 10, items: [{ kind: 'check', id: 'comments', label: 'Search in comments and strings', on: !off && saved.comments === true, off }, { kind: 'check', id: 'texts', label: 'Search for text occurrences', on: !off && saved.texts === true, off }] },
      { kind: 'check', id: 'tests', label: 'Rename test method', off: true }, { kind: 'line', text: 'Scope' }, { kind: 'list', id: 'scope', value: 'project', options: scopes.map(item => ({ id: item.id, label: item.label, off: item.off === true })), more: true }] },
    values => { const now = values.name.trim(), wrong = !now ? 'A name is missing.' : isJava && !isName(now) ? `'${now}' can't be a name in Java.` : undefined; return { error: wrong, block: !!wrong }; });
  }
  async function renameTo(at, position, name, { action, values }, isJava, found) {
    const next = values.name.trim(), target = found?.target;
    if (isJava && !isName(next)) throw new Hint(`'${next}' can't be a name in Java.`);
    if (found && isTaken(found.text, found.offset, target.kind, next)) throw new Hint(`There is already a ${target.kind === 'field' ? 'field' : 'variable'} '${next}' here.`);
    const plan = await planFor(at, position, next, isJava), { files } = plan;
    if (values.comments !== undefined) await keep('rename', { comments: values.comments, texts: values.texts });
    const scope = values.scope && values.scope !== 'project' ? await usages.filesOf({ id: values.scope }, at.uri, files.map(file => file.uri)) : undefined;
    const isDeclaration = (file, one) => found && file.uri.toString() === found.uri.toString() && one.start === found.offset;
    if (scope) for (const file of files) if (!scope(file.uri)) file.edits = file.edits.filter(one => isDeclaration(file, one));
    // Methods that override the renamed one are declarations too: they stand above the references.
    const also = found ? files.flatMap(file => isJavaFile(file.uri) ? file.edits.filter(one => !isDeclaration(file, one)).flatMap(one => { const other = declaredAt(file.before, one.start); return other && other.kind === target.kind && ['method', 'constructor'].includes(other.kind) && declarationAt(file.before, one.start)?.name?.[0] === one.start ? [{ file, one, other }] : []; }) : []) : [];
    const places = files.flatMap(file => file.edits.filter(one => !isDeclaration(file, one) && !also.some(item => item.one === one)).map(one => ({ uri: file.uri, range: { start: pointAt(file.before, one.start), end: pointAt(file.before, one.end) } })));
    const words = values.comments || values.texts ? (await usages.words(name, at.uri, { comments: values.comments, texts: values.texts })).filter(item => !scope || scope(item.uri)) : [];
    for (const { uri, range } of words) {
      let file = files.find(item => item.uri.toString() === uri.toString());
      if (!file) files.push(file = { uri, before: await tools.read(uri), edits: [] });
      file.edits.push({ start: offsetAt(file.before, range.start), end: offsetAt(file.before, range.end), text: next });
    }
    const apply = async (left = []) => {
      // What a provider of another language asks for beside the texts is only kept when nothing was left out.
      if (plan.edit && !left.length && !words.length && !scope) { if (!await vscode.workspace.applyEdit(plan.edit, { isRefactoring: true })) throw new Hint('The new name could not be written.'); return; }
      await write(plan, { left, label: 'Rename' });
    };
    // Words that are no code are shown first.
    if (action === 'refactor' && !words.length) return apply();
    return preview({ caption: `${target?.heading ?? 'Symbol'} to be renamed to ${next}`, name: target?.name ?? name, detail: target?.detail, also: also.map(({ other }) => ({ name: other.name, detail: other.detail })), icon: ICONS[target?.kind] ?? 'symbol-variable', heading: `References in code to ${target ? `${lowerFirst(target.heading)} ${target.name}` : name}`,
      places: [...await shown(places, target ? whatOf(target) : 'field'), ...words.map(item => pointOf(item, undefined, true))] }, apply);
  }

  const run = { signature: tools.command('signature', signature.changeSignature), inline: tools.command('inline', signature.inline), rename: tools.command('rename', rename) };
  for (const kind of ['variable', 'constant', 'field', 'parameter', 'method']) run[kind] = tools.command(kind, () => introduce.run(kind));
  const registration = vscode.commands.registerCommand(RENAME, () => run.rename());
  return { run: kind => run[kind](), dispose() { registration.dispose(); tools.dispose(); } };
}

module.exports = { RENAME, isTaken, offsetEdits, placesOf, registerRefactoringWindows, unusual };
