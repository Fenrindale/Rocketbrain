'use strict';

// The bar of a bookmark as the editor gets it: what src/bookmarks-vscode.js registers, in the form Code OSS gives the decoration of an
// extension (mainThreadEditors.ts, abstractCodeEditorService.ts). A bookmark has nothing in the gutter, only this bar on its whole line.

const { registerBookmarks } = require('../../src/bookmarks-vscode');
const { name, publisher } = require('../../package.json');

function bookmarkBar() {
  let registered; const isKnown = Error('That is all there is to know.');
  const window = { createTextEditorDecorationType(options) { registered = options; throw isKnown; } };
  try { registerBookmarks({ EventEmitter: class {}, ThemeColor: class {}, OverviewRulerLane: { Left: 1 }, workspace: {}, window }, { workspaceState: { get: (_key, value) => value } }); } catch (error) { if (error !== isKnown) throw error; }
  const { isWholeLine = false, borderWidth, gutterIconPath } = registered;
  return { description: `exthost-api-${publisher}.${name}`, isWholeLine, className: borderWidth ? 'ced-1-TextEditorDecorationType9-0' : null, glyphMarginClassName: gutterIconPath ? 'ced-1-TextEditorDecorationType9-4' : null };
}

module.exports = { bookmarkBar };
