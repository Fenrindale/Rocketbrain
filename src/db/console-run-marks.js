'use strict';

/**
 * What DataGrip shows in a console beside the statements it ran: a check mark or an error mark after the line number, the time at the
 * end of the line, a frame around the last statement, and the server's error in a bar under the editor. A statement that was not sent, because its data
 * source is read-only or because it changes every row, has a warning mark, and the bar can run it all the same. Editing the text clears it all.
 */
const icon = body => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">${body}</svg>`).toString('base64')}`;
const CHECK = icon('<path d="M3 8.5l3.2 3.2L13 5" fill="none" stroke="#57965C" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>');
const ERROR = icon('<circle cx="8" cy="8" r="7" fill="#DB5C5C"/><path d="M8 4v5M8 11.2v.9" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/>');
const HELD = icon('<path d="M8 1.6L15 14H1z" fill="#D6AE58"/><path d="M8 6v4M8 11.4v.9" stroke="#1E1F22" stroke-width="1.5" stroke-linecap="round"/>');

/** 329 ms, 1 s 38 ms, 2 m 43 s 593 ms. */
function duration(ms) {
  const all = Math.max(0, Math.round(ms)), minutes = Math.floor(all / 60000), seconds = Math.floor(all % 60000 / 1000), rest = all % 1000;
  return [minutes && `${minutes} m`, (minutes || seconds) && `${seconds} s`, `${rest} ms`].filter(Boolean).join(' ');
}

// Every drawing hands all marks of a kind to the editor. So a run of thousands of statements gathers them for this long, and longer
// once a drawing takes its time: REST times as long as the last one took goes by before the next. A run is over when nothing came
// for half of that rest, or for QUIET_MS.
const GATHER_MS = 50, REST = 50, QUIET_MS = 250;
const KINDS = ['running', 'frame', 'done', 'failed', 'held', 'time'];

/** The desktop draws the marks behind the line numbers (showMarks, desktop/workbench/rocketbrainConsoleMarks.ts); elsewhere they stand before them. */
function createConsoleRunMarks(vscode, { showError = () => {}, showMarks } = {}) {
  // For each console its marks in their order, the last of them, the kinds that changed since they were drawn, and when that was.
  const consoles = new Map();
  let types;
  const decorations = () => types ??= vscode.window.createTextEditorDecorationType && {
    running: vscode.window.createTextEditorDecorationType({ backgroundColor: 'rgba(59, 130, 88, 0.45)' }),
    frame: vscode.window.createTextEditorDecorationType({ border: '1px solid #4E8052' }),
    ...showMarks ? {} : { done: vscode.window.createTextEditorDecorationType({ gutterIconPath: vscode.Uri.parse(CHECK), gutterIconSize: 'contain' }),
      failed: vscode.window.createTextEditorDecorationType({ gutterIconPath: vscode.Uri.parse(ERROR), gutterIconSize: 'contain' }),
      held: vscode.window.createTextEditorDecorationType({ gutterIconPath: vscode.Uri.parse(HELD), gutterIconSize: 'contain' }) },
    time: vscode.window.createTextEditorDecorationType({ after: { margin: '0 0 0 2em', color: new vscode.ThemeColor('editorLineNumber.foreground') } })
  };
  const editorsOf = document => (vscode.window.visibleTextEditors ?? []).filter(editor => editor.document === document && editor.setDecorations);
  const rangeOf = (document, { start, end }) => new vscode.Range(document.positionAt(start), document.positionAt(end));
  const startOf = (document, mark) => mark.at ??= document.positionAt(mark.start);
  // Which statements have a mark beside the number of their line.
  const MARKED = {
    // A refused statement marks its line, even after others of that line ran.
    done(document, marks) {
      const refused = new Set(marks.filter(item => item.state === 'failed' || item.state === 'held').map(item => startOf(document, item).line));
      return marks.filter(item => item.state === 'done' && !item.undone && !refused.has(startOf(document, item).line));
    },
    failed: (document, marks) => marks.filter(item => item.state === 'failed' && !item.undone),
    held: (document, marks) => marks.filter(item => item.state === 'held' && !item.undone)
  };
  const LISTS = {
    running: (document, marks) => marks.filter(item => item.state === 'running').map(item => rangeOf(document, item)),
    frame: (document, marks, last) => last && last.state !== 'running' ? [rangeOf(document, last)] : [],
    done: (document, marks) => MARKED.done(document, marks).map(item => new vscode.Range(item.at, item.at)),
    failed: (document, marks) => MARKED.failed(document, marks).map(item => new vscode.Range(startOf(document, item), item.at)),
    held: (document, marks) => MARKED.held(document, marks).map(item => new vscode.Range(startOf(document, item), item.at)),
    time(document, marks) {
      // Two statements of one line share its end; the later one says its time there.
      const times = new Map(marks.filter(item => item.ms !== undefined && !item.undone).map(item => [document.positionAt(item.end).line, item]));
      return [...times].map(([line, item]) => {
        const end = document.lineAt(line).range.end;
        return { range: new vscode.Range(end, end), renderOptions: { after: { contentText: duration(item.ms) } } };
      });
    }
  };
  /** Hands the lists that changed to the editors of a console, or all of them to editors that may have none yet. */
  function draw(shown, all = false) {
    clearTimeout(shown.timer); shown.timer = undefined;
    const { document, last } = shown, from = performance.now(), editors = editorsOf(document), kinds = editors.length && decorations();
    // These belong to the text, not to an editor: they go also while the console is behind another tab.
    if (showMarks && (all || ['done', 'failed', 'held'].some(kind => shown.changed.has(kind)))) {
      const lines = kind => [...new Set(MARKED[kind](document, [...shown.marks]).map(item => startOf(document, item).line))];
      void showMarks({ resource: document.uri.toString(), done: lines('done'), failed: lines('failed'), held: lines('held') });
    }
    if (kinds) {
      const marks = [...shown.marks];
      for (const kind of all ? KINDS : shown.changed) {
        if (!kinds[kind]) continue;
        const list = LISTS[kind](document, marks, last);
        for (const editor of editors) editor.setDecorations(kinds[kind], list);
      }
    }
    shown.changed.clear();
    shown.drawn = performance.now(); shown.rest = Math.max(GATHER_MS, REST * (shown.drawn - from));
  }
  /** Draws at once for a statement that is alone or comes after a while. The marks of a longer run are gathered. */
  function follow(shown) {
    shown.told = performance.now();
    if (shown.marks.size < 2 || shown.told - shown.drawn >= shown.rest) draw(shown);
    else shown.timer ??= later(shown);
  }
  function later(shown) {
    const timer = setTimeout(() => {
      const now = performance.now();
      // While statements still come a drawing that took long has its rest, also where each of them waits for a distant server.
      if (now - shown.told < Math.min(shown.rest / 2, QUIET_MS) && now - shown.drawn < shown.rest) shown.timer = later(shown);
      else draw(shown);
    }, GATHER_MS);
    timer.unref?.();
    return timer;
  }
  const change = (shown, ...kinds) => { for (const kind of kinds) shown.changed.add(kind); };
  function clear(document) {
    const key = document?.uri?.toString(), shown = consoles.get(key);
    if (!shown) return;
    consoles.delete(key);
    Object.assign(shown, { document, marks: new Set(), last: undefined });
    draw(shown, true);
    void showError({ resource: key });
  }
  return {
    clear,
    /** Marks a statement as running. `range` holds the offsets of its code without the semicolon. */
    begin(document, range) {
      const key = document.uri.toString(), mark = { ...range, state: 'running' };
      let shown = consoles.get(key);
      if (!shown) consoles.set(key, shown = { document, marks: new Set(), last: undefined, changed: new Set(), timer: undefined, told: 0, drawn: 0, rest: 0 });
      shown.document = document; shown.marks.add(mark); shown.last = mark;
      change(shown, 'running', 'frame');
      follow(shown);
      const end = (state, ms) => {
        if (consoles.get(key) !== shown || !shown.marks.has(mark)) return false;
        Object.assign(mark, { state, ms });
        change(shown, 'running', 'frame', state, 'time');
        return true;
      };
      return {
        done(ms) { if (!end('done', ms)) return false; follow(shown); return true; },
        /** `held`: what it takes to run the statement all the same, for one that was not sent (heldIn). */
        failed(ms, message, held) {
          if (!end(held ? 'held' : 'failed', ms)) return;
          shown.held = held && { ...held, range, version: document.version };
          change(shown, 'done');
          draw(shown);
          // DataGrip puts the caret on the statement the server refused.
          const at = document.positionAt(range.start);
          for (const editor of editorsOf(document)) { editor.selection = new vscode.Selection(at, at); editor.revealRange?.(new vscode.Range(at, at)); }
          void showError({ resource: key, message, ...(held && { isHeld: true }), ...(held?.allows === 'unsafe' && { canSuppress: true }) });
        },
        drop() {
          if (consoles.get(key) !== shown || !shown.marks.delete(mark)) return;
          if (shown.last === mark) shown.last = [...shown.marks].at(-1);
          draw(shown, true);
        }
      };
    },
    /** After a rollback the statements did nothing: their marks go, the frame stays. */
    undone(document) {
      const shown = consoles.get(document?.uri?.toString());
      if (!shown) return;
      shown.document = document;
      for (const mark of shown.marks) mark.undone = true;
      change(shown, 'done', 'failed', 'held', 'time');
      draw(shown);
    },
    /** The last statement of a console when it was not sent, and is still written there as it was. */
    heldIn(document) {
      const held = consoles.get(document?.uri?.toString())?.held;
      return held && held.version === document.version ? held : undefined;
    },
    redraw() {
      for (const [key, document] of new Map((vscode.window.visibleTextEditors ?? []).map(({ document }) => [document.uri.toString(), document]))) {
        const shown = consoles.get(key);
        if (shown) { shown.document = document; draw(shown, true); }
      }
    },
    dispose() { for (const { timer } of consoles.values()) clearTimeout(timer); for (const type of Object.values(types ?? {})) type.dispose(); consoles.clear(); }
  };
}

module.exports = { createConsoleRunMarks, duration };
