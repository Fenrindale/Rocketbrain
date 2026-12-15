'use strict';

/**
 * What DataGrip shows in a console beside the statements it ran: a check mark or an error mark after the line number, the time at the
 * end of the line, a frame around the last statement, and the server's error in a bar under the editor. Editing the text clears it all.
 */
const icon = body => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">${body}</svg>`).toString('base64')}`;
const CHECK = icon('<path d="M3 8.5l3.2 3.2L13 5" fill="none" stroke="#57965C" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>');
const ERROR = icon('<circle cx="8" cy="8" r="7" fill="#DB5C5C"/><path d="M8 4v5M8 11.2v.9" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/>');

/** 329 ms, 1 s 38 ms, 2 m 43 s 593 ms. */
function duration(ms) {
  const all = Math.max(0, Math.round(ms)), minutes = Math.floor(all / 60000), seconds = Math.floor(all % 60000 / 1000), rest = all % 1000;
  return [minutes && `${minutes} m`, (minutes || seconds) && `${seconds} s`, `${rest} ms`].filter(Boolean).join(' ');
}

function createConsoleRunMarks(vscode, { showError = () => {} } = {}) {
  const consoles = new Map();
  let types;
  const decorations = () => types ??= vscode.window.createTextEditorDecorationType && {
    running: vscode.window.createTextEditorDecorationType({ backgroundColor: 'rgba(59, 130, 88, 0.45)' }),
    frame: vscode.window.createTextEditorDecorationType({ border: '1px solid #4E8052' }),
    done: vscode.window.createTextEditorDecorationType({ gutterIconPath: vscode.Uri.parse(CHECK), gutterIconSize: 'contain' }),
    failed: vscode.window.createTextEditorDecorationType({ gutterIconPath: vscode.Uri.parse(ERROR), gutterIconSize: 'contain' }),
    time: vscode.window.createTextEditorDecorationType({ after: { margin: '0 0 0 2em', color: new vscode.ThemeColor('editorLineNumber.foreground') } })
  };
  const editorsOf = document => (vscode.window.visibleTextEditors ?? []).filter(editor => editor.document === document && editor.setDecorations);
  const rangeOf = (document, { start, end }) => new vscode.Range(document.positionAt(start), document.positionAt(end));
  function draw(document) {
    const editors = editorsOf(document), kinds = editors.length && decorations();
    if (!kinds) return;
    const marks = consoles.get(document.uri.toString()) ?? [], last = marks.at(-1);
    const at = state => marks.filter(item => item.state === state).map(item => rangeOf(document, item));
    // A refused statement marks its line, even after others of that line ran.
    const refused = new Set(marks.filter(item => item.state === 'failed').map(item => document.positionAt(item.start).line));
    const starts = state => marks.filter(item => item.state === state && !item.undone && (state !== 'done' || !refused.has(document.positionAt(item.start).line))).map(item => { const from = document.positionAt(item.start); return new vscode.Range(from, from); });
    // Two statements of one line share its end; the later one says its time there.
    const times = new Map(marks.filter(item => item.ms !== undefined && !item.undone).map(item => [document.positionAt(item.end).line, item]));
    for (const editor of editors) {
      editor.setDecorations(kinds.running, at('running'));
      editor.setDecorations(kinds.frame, last && last.state !== 'running' ? [rangeOf(document, last)] : []);
      editor.setDecorations(kinds.done, starts('done'));
      editor.setDecorations(kinds.failed, starts('failed'));
      editor.setDecorations(kinds.time, [...times].map(([line, item]) => {
        const end = document.lineAt(line).range.end;
        return { range: new vscode.Range(end, end), renderOptions: { after: { contentText: duration(item.ms) } } };
      }));
    }
  }
  function clear(document) {
    const key = document?.uri?.toString();
    if (!consoles.delete(key)) return;
    draw(document);
    void showError({ resource: key });
  }
  return {
    clear,
    /** Marks a statement as running. `range` holds the offsets of its code without the semicolon. */
    begin(document, range) {
      const key = document.uri.toString(), mark = { ...range, state: 'running' };
      consoles.set(key, [...consoles.get(key) ?? [], mark]);
      draw(document);
      const end = (state, ms) => { if (!consoles.get(key)?.includes(mark)) return false; Object.assign(mark, { state, ms }); draw(document); return true; };
      return {
        done: ms => end('done', ms),
        failed(ms, message) {
          if (!end('failed', ms)) return;
          // DataGrip puts the caret on the statement the server refused.
          const at = document.positionAt(range.start);
          for (const editor of editorsOf(document)) { editor.selection = new vscode.Selection(at, at); editor.revealRange?.(new vscode.Range(at, at)); }
          void showError({ resource: key, message });
        },
        drop() { consoles.set(key, (consoles.get(key) ?? []).filter(item => item !== mark)); draw(document); }
      };
    },
    /** After a rollback the statements did nothing: their marks go, the frame stays. */
    undone(document) {
      for (const mark of consoles.get(document?.uri?.toString()) ?? []) mark.undone = true;
      if (document) draw(document);
    },
    redraw() { for (const editor of vscode.window.visibleTextEditors ?? []) if (consoles.has(editor.document.uri.toString())) draw(editor.document); },
    dispose() { for (const type of Object.values(types ?? {})) type.dispose(); consoles.clear(); }
  };
}

module.exports = { createConsoleRunMarks, duration };
