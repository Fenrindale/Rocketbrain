'use strict';

// Imports that come by themselves, by Editor > General > Auto Import (docs/desktop-05580-auto-import.md): with pasted code, for a name that only one class has, and away again when nothing
// needs them. What a name means says the inspector (runtime/java-inspections/ImportFacts.java), where a line goes the code style (import-layout.js).

const { codeStyleOf } = require('./code-style-vscode');
const { copiedNames, entriesOf, hasSpareImports, isExcluded, lackedNames, movedRanges, pastedRanges } = require('./auto-import');
const { applied, importEdits, joinedEdits, mayJoin, optimizeEdits, readFacts, readImports, replaced } = require('./import-layout');
const { FACTS } = require('./optimize-imports-vscode');

const SECTION = 'rocketbrain.java.autoImport', COPIED = 'application/vnd.rocketbrain.java-names', EDIT = 'rocketbrain.desktop.importHint.edit', LONGEST = 1024 * 1024;
const NOT_FOUND = '268435846';

/** The entries of Exclude from auto-import and completion: those of the IDE and those of the project count together. */
function excludedNames(vscode) {
  const found = vscode.workspace.getConfiguration?.(SECTION)?.inspect?.('exclude'); return entriesOf([...found?.globalValue ?? found?.defaultValue ?? [], ...found?.workspaceValue ?? []]);
}
const settingOf = (vscode, name, usual) => vscode.workspace.getConfiguration?.(SECTION)?.get?.(name, usual) ?? usual;

async function factsOf(vscode, uri, text) {
  for (let left = 2; left; left--) { const lines = await Promise.resolve(vscode.commands.executeCommand(FACTS, uri, text)).catch(() => undefined); if (Array.isArray(lines)) return lines; } return undefined;
}
/** The edits { start, end, text } that give a text some imports: [{ name, isStatic }]. An import that leads nowhere from this file is not written. */
async function addedImports(vscode, document, text, list) {
  const style = codeStyleOf(vscode, document), first = importEdits(text, list, style); if (!first.length) return [];
  let wanted = list, now = applied(text, first), lines = await factsOf(vscode, document.uri, now); const lost = lines ? readFacts(lines).unknown : new Set();
  if (list.some(({ name }) => lost.has(name))) { wanted = list.filter(({ name }) => !lost.has(name)); if (!wanted.length) return []; now = applied(text, importEdits(text, wanted, style)); lines = mayJoin(now, wanted, style) ? await factsOf(vscode, document.uri, now) : undefined; }
  if (lines && mayJoin(now, wanted, style)) now = applied(now, joinedEdits(now, wanted, lines, style)); return replaced(text, 0, text.length, now);
}

function registerAutoImport(vscode, { hint, delay = 400, clock = Date.now, wait = ms => new Promise(resolve => { setTimeout(resolve, ms); }) } = {}) {
  let disposed = false, number = 0, copy, pasting, timer, turn = Promise.resolve();
  const isJava = document => document?.languageId === 'java' && document.uri.scheme === 'file' && !document.isClosed, isOn = document => isJava(document) && vscode.workspace.isTrusted !== false && document.getText().length <= LONGEST;
  const editorOf = document => vscode.window.activeTextEditor?.document === document ? vscode.window.activeTextEditor : vscode.window.visibleTextEditors?.find(editor => editor.document === document);
  /** One Undo takes the edit back together with what was done before it, when nothing else was done since. */
  async function change(document, version, edits, joins) {
    if (!edits.length || document.isClosed || document.version !== version) return false; const uri = document.uri.toString(), made = edits.map(({ start, end, text }) => { const from = document.positionAt(start), to = document.positionAt(end); return { from: [from.line, from.character], to: [to.line, to.character], text }; });
    if (await Promise.resolve(vscode.commands.executeCommand(EDIT, { uri, version, edits: made, joins })).catch(() => false) === true) return true;
    if (document.isClosed || document.version !== version) return false; const edit = new vscode.WorkspaceEdit(); for (const { start, end, text } of edits) edit.replace(document.uri, new vscode.Range(document.positionAt(start), document.positionAt(end)), text); return vscode.workspace.applyEdit(edit);
  }

  // ----- Pasted code

  const provider = {
    // A cut takes the code away right after this, so the text is kept as it was.
    prepareDocumentPaste(document, ranges, transfer) {
      if (!isOn(document) || settingOf(vscode, 'insertOnPaste', 'always') === 'never') return; const parts = ranges.map(range => ({ start: document.offsetAt(range.start), end: document.offsetAt(range.end) })).filter(range => range.start < range.end); if (!parts.length) return;
      const text = document.getText(), id = `${++number}`; copy = { id, uri: document.uri, text, parts, content: parts.map(({ start, end }) => text.slice(start, end)).join('').replace(/\s+/gu, '') }; transfer.set(COPIED, new vscode.DataTransferItem(id));
    },
    // The editor writes the text itself: the imports come behind it.
    async provideDocumentPasteEdits(document, ranges, transfer) {
      const id = await transfer.get(COPIED)?.asString(); if (!id || id !== copy?.id || !isOn(document) || settingOf(vscode, 'insertOnPaste', 'always') === 'never') return undefined;
      pasting = { copy, document, until: clock() + 5000 }; return undefined;
    },
  };
  /** What the names in the copied code mean. Its file must be open for that, and may have been closed since. */
  async function namesOf(from) {
    if (from.names) return from.names; let lines; try { if (!vscode.workspace.textDocuments.some(item => item.uri.toString() === from.uri.toString())) await vscode.workspace.openTextDocument(from.uri); lines = await factsOf(vscode, from.uri, from.text); } catch { /* The import lines tell something then. */ }
    from.names = copiedNames(from.text, from.parts, lines); return from.names;
  }
  /** pasted: { document, copy, ranges, version }. The version is that of the text when nothing but the paste has changed it. */
  async function complete(pasted) {
    const { document } = pasted, names = await namesOf(pasted.copy); if (!names.length) return;
    // Letters that are typed meanwhile make the answer old.
    for (let left = 4; left && !disposed && !document.isClosed; left--) {
      const { version } = document, text = document.getText(), lines = await factsOf(vscode, document.uri, text); if (!lines) return; if (document.version !== version) { await wait(delay); continue; }
      let { imports, full } = lackedNames(text, pasted.ranges, lines, names); if (!imports.length && !full.length) return;
      if (settingOf(vscode, 'insertOnPaste', 'always') === 'ask') {
        const rows = [...imports, ...full.filter((item, index) => full.findIndex(other => other.text === item.text) === index).map(item => ({ name: item.text, isStatic: false }))].sort((a, b) => a.name < b.name ? -1 : 1);
        const answer = await vscode.commands.executeCommand('rocketbrain.desktop.refactoring.window', { title: 'Select Classes to Import', width: 420, ok: 'OK', help: false, focus: 'names', items: [{ kind: 'line', text: 'The pasted code uses names that mean nothing here without an import.' }, { kind: 'members', id: 'names', height: 180, rows: rows.map(({ name, isStatic }) => ({ id: name, label: name, icon: isStatic ? 'symbol-method' : 'symbol-class', on: true })) }] });
        const chosen = answer?.action === 'refactor' ? answer.values.names : undefined; if (!Array.isArray(chosen) || document.version !== version) return; imports = imports.filter(({ name }) => chosen.includes(name)); full = full.filter(item => chosen.includes(item.text));
      }
      const head = imports.length ? await addedImports(vscode, document, text, imports) : []; if (document.version !== version) { await wait(delay); continue; }
      await change(document, version, [...head, ...full], pasted.version === version); return;
    }
  }

  // ----- While one types

  /** Files that were changed here, by their address. A file that is only looked at stays as it is; so does one after Undo, until the next change. */
  const edited = new Map();
  const canChange = document => isOn(document) && edited.get(document.uri.toString())?.isUndone === false;
  const isWanted = () => settingOf(vscode, 'unambiguous', false) === true || settingOf(vscode, 'optimize', false) === true;
  /** The names with one class to import, but none that the caret touches: one is still writing it. Answers whether something was changed. */
  async function addKnown(editor) {
    const { document } = editor, { version } = document, answer = await hint.candidates({ uri: document.uri.toString(), caret: editor.selection.active.line, kinds: ['class'] }); if (answer?.version !== version || document.version !== version) return false;
    const { active } = editor.selection, own = answer.items.filter(item => item.candidates.length === 1 && !(active.line === item.line && item.character <= active.character && active.character <= item.end)), names = [...new Set(own.map(item => item.candidates[0]))];
    if (!names.length) return false; const text = document.getText(), edits = await addedImports(vscode, document, text, names.map(name => ({ name, isStatic: false }))); return change(document, version, edits, true);
  }
  /** Errors other than an import that leads nowhere: which imports are needed can't be told then. */
  function hasErrors(document) {
    const { imports } = readImports(document.getText()), end = imports.at(-1)?.end ?? 0;
    return vscode.languages.getDiagnostics(document.uri).some(item => item.severity === vscode.DiagnosticSeverity.Error && !(String(item.code?.value ?? item.code) === NOT_FOUND && document.offsetAt(item.range.start) <= end));
  }
  async function optimize(editor) {
    const { document } = editor, { version } = document; if (hasErrors(document)) return false; const text = document.getText(); if (!readImports(text).imports.length) return false;
    const lines = await factsOf(vscode, document.uri, text), style = codeStyleOf(vscode, document); if (!lines || document.version !== version || hasErrors(document) || readFacts(lines).lost.size || !hasSpareImports(text, lines, style)) return false;
    return change(document, version, optimizeEdits(text, lines, style), true);
  }
  async function look() {
    const editor = vscode.window.activeTextEditor, document = editor?.document; if (disposed || !document || !canChange(document) || !isWanted()) return; const state = edited.get(document.uri.toString());
    // The engine tells its problems again after each change; those of before say nothing about the text of now.
    if (state.told < document.version) return;
    if (settingOf(vscode, 'unambiguous', false) === true && await addKnown(editor) || disposed || !canChange(document) || state.told < document.version) return;
    if (settingOf(vscode, 'optimize', false) === true && state.looked !== document.version) { state.looked = document.version; await optimize(editor); }
  }
  const soon = () => { clearTimeout(timer); if (!disposed && isWanted()) timer = setTimeout(() => { turn = turn.then(look).catch(() => undefined); }, delay); };

  const changed = vscode.workspace.onDidChangeTextDocument(event => {
    const { document, contentChanges, reason } = event; if (!contentChanges.length || document.languageId !== 'java') return;
    if (pasting?.document === document && pasting.ranges) { pasting.ranges = movedRanges(pasting.ranges, contentChanges); if (contentChanges.every(item => !item.text.trim())) pasting.version = document.version; }
    else if (pasting?.document === document && clock() <= pasting.until && contentChanges.map(item => item.text).join('').replace(/\s+/gu, '').includes(pasting.copy.content)) {
      const own = pasting; own.ranges = pastedRanges(contentChanges); own.version = document.version; setTimeout(() => { void complete(own).catch(() => undefined).finally(() => { if (pasting === own) pasting = undefined; }); }, Math.min(delay, 150));
    }
    const uri = document.uri.toString(), state = edited.get(uri), isUndone = reason !== undefined; if (!state && (isUndone || editorOf(document) === undefined)) return;
    edited.set(uri, { told: state?.told ?? -1, looked: state?.looked, isUndone }); if (!isUndone) soon();
  });
  const told = vscode.languages.onDidChangeDiagnostics(event => {
    for (const uri of event.uris) { const state = edited.get(uri.toString()), document = state && vscode.workspace.textDocuments.find(item => item.uri.toString() === uri.toString()); if (!document) continue; state.told = document.version; if (vscode.window.activeTextEditor?.document === document) soon(); }
  });
  const subscriptions = [changed, told, vscode.window.onDidChangeTextEditorSelection?.(({ textEditor }) => { if (edited.has(textEditor.document.uri.toString()) && settingOf(vscode, 'unambiguous', false) === true) soon(); }), vscode.window.onDidChangeActiveTextEditor?.(soon),
    vscode.workspace.onDidCloseTextDocument?.(document => edited.delete(document.uri.toString())), vscode.workspace.onDidChangeConfiguration?.(event => { if (event.affectsConfiguration(SECTION)) soon(); }),
    vscode.languages.registerDocumentPasteEditProvider?.({ language: 'java', scheme: 'file' }, provider, { providedPasteEditKinds: [vscode.DocumentDropOrPasteEditKind.Empty.append('rocketbrain', 'java', 'imports')], copyMimeTypes: [COPIED], pasteMimeTypes: [COPIED] })];
  return { provider, look, settled: () => turn, dispose() { disposed = true; clearTimeout(timer); for (const item of subscriptions) item?.dispose(); edited.clear(); } };
}

module.exports = { COPIED, EDIT, addedImports, excludedNames, isLeftOut: (vscode, name) => isExcluded(name, excludedNames(vscode)), registerAutoImport };
