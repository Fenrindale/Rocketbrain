'use strict';

// A small stand-in for the code editor of the workbench, with the parts of Monaco that Rocketbrain's modules use.

/** An editor: a text, marks that move with it, one step of undo for everything between two stops. Runs on the page. */
function fakeEditor(text, uri = 'file:///p/A.java') {
  const listeners = { content: [], model: [], mouse: [], keys: [], dispose: [] }, collections = new Set(), widgets = new Map(), undo = [];
  // The options as Code OSS keeps them: a new value goes into the object of the old one (applyUpdate in editorOptions.ts), and quickSuggestions is one.
  const raw = { quickSuggestions: { other: 'on', comments: 'off', strings: 'off' }, suggestOnTriggerCharacters: true, wordBasedSuggestions: 'off', occurrencesHighlight: 'singleFile', selectionHighlight: true, parameterHints: { enabled: true, cycle: true } };
  const updated = (into, fresh) => { for (const [key, value] of Object.entries(structuredClone(fresh))) { const next = key === 'quickSuggestions' && typeof value === 'boolean' ? { other: value ? 'on' : 'off', comments: value ? 'on' : 'off', strings: value ? 'on' : 'off' } : value; if (next && typeof next === 'object' && into[key] && typeof into[key] === 'object') updated(into[key], next); else into[key] = next; } };
  let version = 1, newest = 1, selection = { start: 0, end: 0 }, stopped = true, isUndone = false;
  const offset = ({ lineNumber, column }) => text.split('\n').slice(0, lineNumber - 1).reduce((sum, line) => sum + line.length + 1, 0) + column - 1;
  const position = at => { const before = text.slice(0, at).split('\n'); return { lineNumber: before.length, column: before.at(-1).length + 1 }; };
  const ranged = ({ start, end }) => { const from = position(start), to = position(end); return { startLineNumber: from.lineNumber, startColumn: from.column, endLineNumber: to.lineNumber, endColumn: to.column }; };
  const plain = range => ({ start: offset({ lineNumber: range.startLineNumber, column: range.startColumn }), end: offset({ lineNumber: range.endLineNumber, column: range.endColumn }) });
  const on = kind => run => { listeners[kind].push(run); return { dispose: () => { listeners[kind] = listeners[kind].filter(item => item !== run); } }; };
  const tell = (kind, value) => { for (const run of [...listeners[kind]]) run(value); };
  const shift = (mark, { start, end, text: fresh }) => {
    const more = fresh.length - (end - start), grows = mark.stickiness === 0;
    // A place that is written anew keeps what is written. At its edges only a place that grows takes it.
    if (start >= mark.start && end <= mark.end && (grows || start > mark.start || end > start) && (grows || end < mark.end || end > start)) mark.end += more;
    else if (end <= mark.start) { mark.start += more; mark.end += more; }
  };
  const change = (edits, flags = {}) => {
    const list = edits.map(edit => ({ ...plain(edit.range), text: edit.text })).sort((a, b) => b.start - a.start), changes = edits.map(edit => ({ range: edit.range, text: edit.text }));
    isUndone = flags.isUndoing === true; if (!flags.isUndoing) { if (stopped) undo.push({ text, version, selection: { ...selection } }); stopped = false; }
    for (const edit of list) { text = text.slice(0, edit.start) + edit.text + text.slice(edit.end); for (const marks of collections) for (const mark of marks) shift(mark, edit); for (const key of ['start', 'end']) if (selection[key] >= edit.end) selection[key] += edit.text.length - (edit.end - edit.start); }
    version = flags.version ?? ++newest; tell('content', { changes, isFlush: false, isUndoing: false, isRedoing: false, ...flags });
  };
  const model = { uri: { toString: () => uri }, getValue: () => text, getAlternativeVersionId: () => version, getVersionId: () => version, getPositionAt: position, getOffsetAt: offset, getValueInRange: range => { const { start, end } = plain(range); return text.slice(start, end); },
    // Without a step to undo; the edits that bring the text back when they are asked for.
    applyEdits: (edits, wantsBack) => { const [{ start, end }] = edits.map(edit => plain(edit.range)), old = text.slice(start, end), last = undo.length; change(edits); undo.length = last; return wantsBack ? [{ range: ranged({ start, end: start + edits[0].text.length }), text: old }] : undefined; },
    getFullModelRange: () => ranged({ start: 0, end: text.length }), canUndo: () => undo.length > 0, undo: async () => { const last = undo.pop(); if (!last) return; let from = 0, to = text.length, until = last.text.length; while (from < to && from < until && text[from] === last.text[from]) from++; while (to > from && until > from && text[to - 1] === last.text[until - 1]) { to--; until--; }
      stopped = true; change([{ range: ranged({ start: from, end: to }), text: last.text.slice(from, until) }], { isUndoing: true, version: last.version }); selection = last.selection; } };
  const node = document.createElement('div'); node.tabIndex = 0; node.className = 'monaco-editor'; document.querySelector('.monaco-workbench').append(node);
  const editor = { model, node, listeners, undo, getDomNode: () => node, getScrolledVisiblePosition: () => ({ left: 60, top: 40, height: 20 }), getModel: () => model, getSelections: () => [ranged(selection)], getSelection: () => ({ ...ranged(selection), getStartPosition: () => position(selection.start), getEndPosition: () => position(selection.end) }), getPosition: () => position(selection.end), setSelection: range => { selection = plain(range); }, setSelections: ([range]) => { selection = plain(range); }, setPosition: spot => { const at = offset(spot); selection = { start: at, end: at }; },
    getScrollTop: () => 0, getScrollLeft: () => 0, setScrollTop() {}, setScrollLeft() {}, getRawOptions: () => raw, updateOptions: value => updated(raw, value), pushUndoStop: () => { stopped = true; },
    // While something can be redone no step is opened again; who has asked for the steps before can bring them back as they were.
    popUndoStop: () => { if (!isUndone) stopped = false; }, invokeWithinContext: run => run({ get: () => ({ createSnapshot: () => ({}), restoreSnapshot: () => { isUndone = false; } }) }), executeEdits: (_source, edits) => change(edits),
    createDecorationsCollection: list => { const marks = []; const set = items => { marks.splice(0, marks.length, ...items.map(item => ({ ...plain(item.range), stickiness: item.options.stickiness, options: item.options }))); }; set(list); collections.add(marks); return { get length() { return marks.length; }, getRange: index => marks[index] ? ranged(marks[index]) : null, set, clear: () => { marks.length = 0; } }; },
    addContentWidget: widget => { widgets.set(widget.getId(), widget); node.after(widget.getDomNode()); }, removeContentWidget: widget => { widgets.delete(widget.getId()); widget.getDomNode().remove(); }, layoutContentWidget() {}, focus: () => node.focus(),
    onDidChangeModelContent: on('content'), onDidChangeModel: on('model'), onMouseDown: on('mouse'), onKeyDown: on('keys'), onDidDispose: on('dispose'), isSimpleWidget: false,
    // What the editor is told to do: typing is done, the rest is only noted. suggestion: the chosen row of its suggestions. The command of Tab
    // replaces the name behind the caret as well.
    told: [], suggestion: undefined, getContribution: id => id === 'editor.contrib.suggestController' ? { widget: { value: { getFocusedItem: () => editor.suggestion && { item: { completion: editor.suggestion } } } } } : null,
    trigger: (_source, command, payload) => {
      if (command === 'type') { editor.type(payload.text); return; } if (command === 'deleteLeft') { if (selection.start === selection.end) selection = { start: Math.max(0, selection.start - 1), end: selection.end }; change([{ range: ranged(selection), text: '' }]); return; }
      const isByTab = command === 'rocketbrain.java.acceptSuggestionByTab';
      if ((isByTab || command === 'acceptSelectedSuggestion') && editor.suggestion) { const word = /[\p{L}\p{N}_]*$/u.exec(text.slice(0, selection.end))[0].length, spot = { start: selection.start === selection.end ? selection.start - word : selection.start, end: selection.end + (isByTab ? /^[\p{L}\p{N}_]*/u.exec(text.slice(selection.end))[0].length : 0) }, { insertText } = editor.suggestion; editor.suggestion = undefined; change([{ range: ranged(spot), text: insertText }]); selection = { start: spot.start + insertText.length, end: spot.start + insertText.length }; return; }
      if (command === 'hideSuggestWidget') editor.suggestion = undefined; editor.told.push(command);
    }, onDidBlurEditorWidget: () => ({ dispose() {} }), onDidChangeCursorPosition: () => ({ dispose() {} }),
    text: () => text, marks: name => [...collections].flat().filter(mark => mark.options.className === name).map(mark => text.slice(mark.start, mark.end)),
    // What the marks write after their text, with its class.
    signs: () => [...collections].flat().filter(mark => mark.options.after).map(mark => [mark.options.after.inlineClassName, mark.options.after.content]), chosen: () => text.slice(selection.start, selection.end), caret: () => text.slice(0, selection.end) + '|' + text.slice(selection.end),
    key: (key, more = {}) => { const browserEvent = { key, code: '', altKey: false, shiftKey: false, ctrlKey: false, metaKey: false, ...more }; let taken = false; tell('keys', { browserEvent, preventDefault: () => { taken = true; }, stopPropagation() {} }); return taken; },
    type: (word, at = selection) => { for (const letter of word) { const spot = { ...at }; change([{ range: ranged(spot), text: letter }]); at = selection = { start: spot.start + 1, end: spot.start + 1 }; } } };
  return editor;
}

module.exports = { fakeEditor };
