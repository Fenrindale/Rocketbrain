'use strict';

// Implementation(s) (Ctrl+Alt+B): opens the only implementation of what stands at the caret, or lists them like Go to Test does
// (_local/qa-0336/observed.md). The workbench draws the list (rocketbrainTargetList.ts).

const { source } = require('./class-members');
const { calledAt, definitionAt, placeOf } = require('./definition-rows');
const { destination, requestLocations } = require('./navigation-symbols');
const { placeNames } = require('./quick-definition-vscode');
const { offsetAt } = require('./usage-target');

const COMMAND = 'rocketbrain.java.goToImplementation', CHOOSE = 'rocketbrain.desktop.targets.choose', FIND = 'rocketbrain.desktop.findUsagesWindow', HINT = 'rocketbrain.desktop.refactoring.hint';
const MOST = 500;
const ICONS = { enum: 'symbol-enum', interface: 'symbol-interface', annotation: 'symbol-interface' };

function registerGoToImplementation(vscode, { java, output } = {}) {
  let disposed = false, asked = 0;
  const execute = (...args) => vscode.commands.executeCommand(...args), open = uri => vscode.workspace.openTextDocument(uri), isSame = (a, b) => a.toString() === b.toString();
  const show = async ({ uri, range: { start } }) => { const point = new vscode.Position(start.line, start.character); await vscode.window.showTextDocument(await open(uri), { selection: new vscode.Range(point, point), preview: false }); };

  async function run() {
    const editor = vscode.window.activeTextEditor, document = editor?.document, position = editor?.selection?.active;
    if (disposed || !vscode.workspace.isTrusted || !document || document.isClosed || document.languageId !== 'java' || !position) return { status: 'unavailable' };
    const own = ++asked, version = document.version, { uri } = document, isStale = () => disposed || own !== asked || document.isClosed || document.version !== version || vscode.window.activeTextEditor !== editor || !editor.selection.active.isEqual(position);
    try {
      const find = async kind => { const found = await requestLocations(vscode, token => java.navigationLocations(kind, { textDocument: { uri: uri.toString() }, position: { line: position.line, character: position.character } }, token)); return (found ? [found].flat() : []).slice(0, MOST).map(item => destination(vscode, item, true)).filter(Boolean); };
      const texts = new Map(), read = async place => { const key = place.uri.toString(); if (!texts.has(key)) { const text = (await open(place.uri)).getText(); texts.set(key, { text, file: source(text) }); } return texts.get(key); };
      const text = document.getText(), caret = document.offsetAt(position), here = definitionAt(text, caret), isDeclared = here !== undefined && here.kind !== 'variable';
      const all = await find('implementation'); if (isStale()) return { status: 'stale' };
      // A declaration with a body of its own is one of them, but nobody asks for the place where the caret is.
      const places = isDeclared ? all.filter(place => !isSame(place.uri, uri) || definitionAt(text, offsetAt(text, place.range.start))?.at !== here.at) : all;
      if (!places.length) { await execute(HINT, { message: 'No implementations found' }); return { status: 'none' }; }
      if (places.length === 1) { await show(places[0]); return { status: 'opened', count: 1 }; }
      const names = await placeNames(vscode, java), list = [];
      for (const place of places) {
        const { text: body, file } = await read(place), row = definitionAt(body, offsetAt(body, place.range.start), file), { where, isLibrary } = names(place.uri, uri);
        list.push({ place, row: { label: row?.owner ?? row?.name ?? place.label, detail: file.package ? `(${file.package})` : '', where, icon: ICONS[row?.ownerKind ?? row?.kind] ?? 'symbol-class', ...isLibrary ? { isLibrary } : {} } });
      }
      list.sort((a, b) => a.row.label.localeCompare(b.row.label, 'en'));
      let title = isDeclared ? titleOf(here) : undefined;
      if (title === undefined) {
        const [place] = await find('declaration'), called = calledAt(text, caret), there = place && await read(place), start = there && offsetAt(there.text, place.range.start);
        // The engine names only the file for some methods of libraries.
        title = there && titleOf(definitionAt(there.text, start || (called && placeOf(there.text, called)) || 0, there.file)) || called?.name || '';
      }
      if (isStale()) return { status: 'stale' };
      const rows = list.map(item => item.row), answer = await execute(CHOOSE, { title: `Choose Implementation of ${title} (${rows.length} found)`, rows });
      if (answer?.find) {
        const tab = `Implementations of ${title}`;
        await execute(FIND, { id: `targets ${title}`, title: tab, caption: tab, name: title, icon: 'symbol-class', where: 'Project Files', heading: `Implementations (${rows.length})`,
          places: list.map(({ place: { uri: file, range: { start, end } } }) => ({ uri: file.toString(), line: start.line + 1, column: start.character + 1, endLine: end.line + 1, endColumn: end.character + 1, type: 'Class' })) });
        return { status: 'listed', count: rows.length };
      }
      const chosen = list[answer?.row]?.place; if (!chosen) return { status: 'dismissed' };
      await show(chosen); return { status: 'opened', count: rows.length };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error); output?.appendLine?.(`Implementation(s): ${message}`);
      // Outside Rocketbrain's own window the editor's own view does it.
      if (/command .* not found/iu.test(message)) { await execute('editor.action.goToImplementation'); return { status: 'native' }; }
      if (!disposed) void vscode.window.showErrorMessage(`Implementation(s): ${message}`);
      return { status: 'error' };
    }
  }
  const command = vscode.commands.registerCommand(COMMAND, run);
  return { dispose() { disposed = true; command.dispose(); } };
}

/** "Shape.area(double, boolean)" for a method, the name alone for a type. */
const titleOf = own => !own || own.isType || !own.owner ? own?.name : `${own.owner}.${own.name}`;

module.exports = { COMMAND, registerGoToImplementation };
