'use strict';

// In the trees of IntelliJ IDEA and DataGrip the arrow keys and a typed name select the row they go to. The trees of Code OSS move the
// focus only, so Delete or Rename would act on the row that was clicked before. Runs after the other patches of the same file.
const anchor = '\t\tthis.treeDisposables.add(this.tree.onDidChangeSelection(e => {';

// A row the program selects without taking the keyboard, such as a renamed file, is the one the arrow keys go on from as well.
const selecting = '\tsetSelection(items: ITreeItem[]): void {\n\t\tthis.tree?.setSelection(items);\n';

function patchTreeKeys(source) {
  const at = source.indexOf(selecting), end = at + selecting.length;
  if (at < 0 || source.indexOf(selecting, end) >= 0) throw new Error('The pinned tree selection was not unique.');
  source = `${source.slice(0, end)}\t\tthis.tree?.setFocus(items);\n${source.slice(end)}`;
  const start = source.indexOf(anchor);
  if (start < 0 || source.indexOf(anchor, start + anchor.length) >= 0) throw new Error('The pinned tree key insertion point was not unique.');
  return source.slice(0, start) + [
    '// The row the arrow keys or a typed name go to is selected too. Shift with an arrow key extends the selection by itself.',
    'let rocketbrainKey: KeyboardEvent | undefined;',
    "this.treeDisposables.add(DOM.addDisposableListener(this.treeContainer!, 'keydown', e => { rocketbrainKey = e; }, true));",
    "this.treeDisposables.add(DOM.addDisposableListener(this.treeContainer!, 'mousedown', () => { rocketbrainKey = undefined; }, true));",
    'this.treeDisposables.add(this.tree.onDidChangeFocus(e => {',
    '\tconst key = rocketbrainKey;',
    '\tif (!key || !e.elements.length || key.ctrlKey || key.altKey || key.metaKey || key.shiftKey && key.key.length > 1) {',
    '\t\treturn;',
    '\t}',
    '\tthis.tree?.setSelection([...e.elements]);',
    '}));', ''].map(line => line && '\t\t' + line).join('\n') + source.slice(start);
}

// When one selected row is drawn again, such as after a menu condition changed, the list of Code OSS forgets every selected row below
// it: the replaced row ends the copying of the old marks. Two files chosen with Ctrl or Shift then became one.
const marks = '\t\twhile (i < this.sortedIndexes.length && this.sortedIndexes[i] >= end) {';

function patchListMarks(source) {
  const start = source.indexOf(marks);
  if (start < 0 || source.indexOf(marks, start + marks.length) >= 0) throw new Error('The pinned list mark insertion point was not unique.');
  return source.slice(0, start) + [
    '// The marks of the replaced rows came with `elements`; those below them follow.',
    'while (i < this.sortedIndexes.length && this.sortedIndexes[i] < end) {',
    '\ti++;',
    '}', '', ''].map(line => line && '\t\t' + line).join('\n') + source.slice(start);
}

// The context menu is the intersection of the menus for the clicked rows. Its
// actual targets can differ from the previous selection (right-click outside it).
const groups = '\t\tlet secondaryGroups: Map<string, IAction>[] = [];';
const overlay = '\t\t\tconst contextKeyService = this.contextKeyService.createOverlay(this.getElementOverlayContexts(element));';
function patchTreeMenuSelection(source) {
  for (const text of [groups, overlay]) if (source.split(text).length !== 2) throw Error('The pinned tree menu insertion point was not unique.');
  return source.replace(groups, `${groups}
		let sqliteSelection = '';
		if (this.id === 'rocketbrain.databases' && elements.length > 1) {
			const sources = elements.filter(row => /^rocketbrain\\.sqliteProfile(?:Active)?$/.test(row.contextValue ?? '')).length;
			if (sources) {
				const schemas = elements.filter(row => /^rocketbrain\\.tree\\.sqlite\\.schema\\b/.test(row.contextValue ?? '')).length;
				sqliteSelection = sources === elements.length ? 'sources' : sources + schemas === elements.length ? 'schema' : 'mixed';
			}
		}`).replace(overlay, `			const contexts = this.getElementOverlayContexts(element);
			if (sqliteSelection) { contexts.set('rocketbrain.db.sqliteSelection', sqliteSelection); }
			const contextKeyService = this.contextKeyService.createOverlay(contexts);`);
}

// The keys of a row below a data source go by its place (src/db/tree-place.js). The extension tells it, which takes a moment, and a key that
// was pressed right behind the click did nothing or what the row before allowed. The context value of the row says the same at once. What a
// data source itself allows only the extension knows.
function patchTreePlace(source) {
  const start = source.indexOf(anchor); if (start < 0 || source.indexOf(anchor, start + anchor.length) >= 0) throw new Error('The pinned tree place insertion point was not unique.');
  return source.slice(0, start) + [
    '// A key that is pressed right behind the click goes by the row that was clicked.',
    "if (this.id === 'rocketbrain.databases') {",
    '\tthis.treeDisposables.add(this.tree.onDidChangeSelection(e => {',
    '\t\tconst row = this.tree?.getFocus()[0] ?? e.elements[0], value = (row?.contextValue ?? \'\').split(\'#\')[0];',
    '\t\tif (!e.elements.length) {',
    '\t\t\treturn;',
    '\t\t}',
    "\t\tconst place = value.startsWith('rocketbrain.tree.') ? value.slice(17) : value.startsWith('rocketbrain.server.') ? 'server-' + value.slice(19) : value.startsWith('rocketbrain.names.') ? 'names-' + value.slice(18) : '';",
    "\t\tconst tell = (key: string, to: string | boolean) => void this.commandService.executeCommand('setContext', key, to);",
    "\t\ttell('rocketbrain.databaseTreePlace', place);",
    "\t\ttell('rocketbrain.databaseTreeSeveral', e.elements.length > 1);",
    '\t\tif (place) {',
    "\t\t\ttell('rocketbrain.databaseTreeRow', 'other');",
    "\t\t\ttell('rocketbrain.databaseRowSelected', true);",
    "\t\t\ttell('rocketbrain.db.explorer.profileSelected', false);",
    "\t\t\ttell('rocketbrain.db.explorer.consoleSourceSelected', false);",
    '\t\t}',
    '\t}));',
    '}', ''].map(line => line && '\t\t' + line).join('\n') + source.slice(start);
}

module.exports = { patchTreePlace, anchor, marks, selecting, groups, overlay, patchListMarks, patchTreeKeys, patchTreeMenuSelection };
