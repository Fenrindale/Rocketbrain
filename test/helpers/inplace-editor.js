'use strict';

// The name that is written in the editor for a refactoring, as the window does it (desktop/workbench/rocketbrainRefactoring.ts), in the editor
// of two-sided-editor.js. Its steps of undo are those of Code OSS. The small windows beside the name are made, but nobody sees them.

const path = require('node:path');
const esbuild = require('esbuild');

const contents = `export const ICodeEditorService = 'editors', IUndoRedoService = 'undoRedoService'; export const MessageController = { get: () => undefined }, FoldingController = { get: () => undefined };
export const CommandsRegistry = { registerCommand(id, run) { registered.set(id, run); return { dispose() {} }; }, getCommand: () => undefined };`;
const codeOss = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, () => ({ path: 'all', namespace: 'code-oss' })); build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' }));
} };

/** The commands of the window for a refactoring. Asked for once the page is there (smallPage). Answers what connects them to an editor of twoSides. */
async function loadInplace() {
  const { outputFiles: [{ text }] } = await esbuild.build({ entryPoints: [path.join(__dirname, '..', '..', 'desktop', 'workbench', 'rocketbrainRefactoring.ts')], plugins: [codeOss], bundle: true, write: false, format: 'cjs', logLevel: 'silent' });
  return (page, list) => {
    const module = { exports: {} }, registered = new Map(), { editor, model } = page, { setSelection, onKeyDown } = editor, root = document.createElement('div'); Function('module', 'exports', 'registered', text)(module, module.exports, registered);
    Object.assign(editor, { getRawOptions: () => ({}), updateOptions() {}, getScrollLeft: () => 0, setScrollTop() {}, setScrollLeft() {}, addContentWidget() {}, layoutContentWidget() {}, removeContentWidget() {}, onKeyDown: run => onKeyDown(event => run({ ...event, preventDefault() {}, stopPropagation() {} })),
      setSelection: range => setSelection(range.selectionStartLineNumber === undefined ? new list.Selection(range.startLineNumber, range.startColumn, range.endLineNumber, range.endColumn) : range),
      createDecorationsCollection(rows) { let ids = model.deltaDecorations([], rows); return { get length() { return ids.length; }, getRange: index => ids[index] ? model.getDecorationRange(ids[index]) : null, set(next) { ids = model.deltaDecorations(ids, next); }, clear() { ids = model.deltaDecorations(ids, []); } }; } });
    module.exports.connectRefactoring({ root, dialogs: {}, run: async () => undefined, say(error) { throw error; } });
    for (const [id, run] of registered) page.on(id, (...given) => run({ get: () => ({ getFocusedCodeEditor: () => editor, getActiveCodeEditor: () => editor }) }, ...given));
  };
}

module.exports = { loadInplace };
