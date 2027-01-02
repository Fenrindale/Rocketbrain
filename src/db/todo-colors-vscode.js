'use strict';

const { kindOfFile, kindOfLanguage } = require('./comment-pieces');
const { lookStyle, scanTodoText } = require('./todo-model');
const { normalizedSettings } = require('./todo-vscode');

// TODO items have a color of their own in the text: what the tool window lists is what is colored, by the same rule. The colors are those of
// Settings | Editor | Color Scheme | General | Code | TODO defaults.

const FOREGROUND = 'rocketbrain.todoForeground', MARK = 'rocketbrain.todoMark', SETTINGS = ['todoPatterns', 'todoMultiline'].map(name => `rocketbrain.database.${name}`);
// The tool window leaves out longer files, too. A text that takes longer to read waits longer after each letter, in ms.
const MAX_TEXT = 1024 * 1024, MAX_RANGES = 5000, SHORTEST = 20, LONGEST = 500, REST = 20;
const LEFT_OUT = new Set(['output', 'search-editor', 'comment']);
// The language of an editor may be chosen by hand. The editor calls plain text what it does not know, such as TOML.
const kindOf = (path, languageId) => languageId !== 'plaintext' && kindOfLanguage(languageId) || kindOfFile(path) || kindOfLanguage(languageId);

function registerTodoColors(context, vscode, { now = () => performance.now() } = {}) {
  // A letter behind the last one of an item belongs to it at once.
  const look = vscode.window.createTextEditorDecorationType({ color: new vscode.ThemeColor(FOREGROUND), fontStyle: 'italic', overviewRulerColor: new vscode.ThemeColor(MARK),
    overviewRulerLane: vscode.OverviewRulerLane?.Right, rangeBehavior: vscode.DecorationRangeBehavior?.ClosedOpen });
  // The patterns that have a look of their own, by what it says.
  const own = new Map();
  const typeOf = look => {
    const key = JSON.stringify(look); if (!own.has(key)) own.set(key, vscode.window.createTextEditorDecorationType({ ...lookStyle(look), ...look.mark && { overviewRulerColor: look.mark, overviewRulerLane: vscode.OverviewRulerLane?.Right }, rangeBehavior: vscode.DecorationRangeBehavior?.ClosedOpen }));
    return own.get(key);
  };
  const waiting = new Map(), colored = new WeakSet(), took = new WeakMap();
  let settings, isDisposed = false;
  const editorsOf = document => vscode.window.visibleTextEditors.filter(editor => editor.document === document);

  function rangesOf(document) {
    const { uri, languageId } = document, kind = LEFT_OUT.has(uri.scheme) ? undefined : kindOf(uri.path ?? document.fileName, languageId);
    const text = kind ? document.getText() : '';
    if (!text || text.length > MAX_TEXT) return [];
    settings ??= normalizedSettings(vscode);
    const ranges = [], looks = new Map(settings.patterns.map(row => [row.id, row.look]));
    for (const { line, column, length, more, patternId } of scanTodoText(text, '', settings.patterns, { multiline: settings.multiline, kind })) {
      for (const part of [{ line, column, length }, ...more]) ranges.push({ look: looks.get(patternId), range: new vscode.Range(part.line - 1, part.column - 1, part.line - 1, part.column - 1 + part.length) });
      if (ranges.length >= MAX_RANGES) break;
    }
    return ranges;
  }
  function draw(document) {
    clearTimeout(waiting.get(document)); waiting.delete(document);
    const editors = isDisposed ? [] : editorsOf(document);
    if (!editors.length) return;
    const since = now(), ranges = rangesOf(document);
    took.set(document, now() - since);
    for (const editor of editors) {
      if (!ranges.length && !colored.has(editor)) continue;
      editor.setDecorations(look, ranges.filter(item => !item.look).map(item => item.range));
      const mine = new Map(); for (const item of ranges) if (item.look) { const type = typeOf(item.look); mine.set(type, [...mine.get(type) ?? [], item.range]); }
      for (const type of own.values()) editor.setDecorations(type, mine.get(type) ?? []);
      if (ranges.length) colored.add(editor); else colored.delete(editor);
    }
  }
  const drawAll = () => { for (const document of new Set(vscode.window.visibleTextEditors.map(editor => editor.document))) draw(document); };
  const drawSoon = document => {
    if (!editorsOf(document).length) return;
    clearTimeout(waiting.get(document));
    const timer = setTimeout(() => draw(document), Math.min(LONGEST, Math.max(SHORTEST, (took.get(document) ?? 0) * REST)));
    timer.unref?.(); waiting.set(document, timer);
  };
  const subscriptions = [look,
    vscode.window.onDidChangeVisibleTextEditors(drawAll),
    vscode.workspace.onDidChangeTextDocument(({ document, contentChanges }) => { if (contentChanges.length) drawSoon(document); }),
    // A text that gets another language is closed and opened again.
    vscode.workspace.onDidOpenTextDocument(drawSoon),
    vscode.workspace.onDidCloseTextDocument(document => { clearTimeout(waiting.get(document)); waiting.delete(document); }),
    vscode.workspace.onDidChangeConfiguration(event => { if (SETTINGS.some(name => event.affectsConfiguration(name))) { settings = undefined; for (const type of own.values()) type.dispose(); own.clear(); drawAll(); } })];
  drawAll();
  const registered = { dispose() { isDisposed = true; for (const timer of waiting.values()) clearTimeout(timer); waiting.clear(); for (const item of [...own.values(), ...subscriptions]) item?.dispose?.(); } };
  context.subscriptions.push(registered);
  return registered;
}

module.exports = { FOREGROUND, MARK, registerTodoColors };
