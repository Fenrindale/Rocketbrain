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

module.exports = { anchor, marks, selecting, patchListMarks, patchTreeKeys };
