'use strict';

const { jdbcTarget, sqliteTarget } = require('./kept-outline');

// A second window can refresh the same data source. Only consult files that
// this window already asked for, and never replace a live session's catalog.
function watchSourceContents(vscode, { contents, database, live, sqliteTree, inUse, trusted }) {
  let disposed = false, running, again = false;
  const current = () => !disposed && trusted();
  function eligible(source) {
    if (!current()) return false;
    if (source.id.startsWith('jdbc:')) {
      const row = live.find(source.id.slice(5));
      return !!row && row.engine !== 'sqlite' && !row.active() && !row.adapter?.connectionPending?.(row.id) &&
        !inUse?.(row.id) && jdbcTarget(row).target === source.target;
    }
    if (source.id.startsWith('sqlite:')) {
      const row = live.find(source.id.slice(7));
      return row?.engine === 'sqlite' && !inUse?.(row.id) && sqliteTarget(row.id, row.revision, row.endpoint).target === source.target &&
        !!sqliteTree?.unavailable(row.id, row.revision);
    }
    return !inUse?.(source.id) && !!database.sources?.canReadSaved?.(source);
  }
  async function check() {
    do {
      again = false;
      const outlines = await contents.check(eligible);
      let refresh = false;
      for (const source of outlines) {
        if (!eligible(source)) continue;
        if (source.id.startsWith('jdbc:')) refresh = true;
        else if (sqliteTree.useSaved(source.id.slice(7), source.target)) refresh = true;
      }
      // MySQL sends an event for each schema it takes. Outlines share one
      // redraw, without firing the connection or profile change events.
      if (refresh && current()) database.refreshDatabaseExplorer?.();
    } while (again && current());
  }
  const listener = vscode.window.onDidChangeWindowState(({ focused }) => {
    if (!focused || !current()) return;
    if (running) { again = true; return running; }
    running = check().catch(() => {
      if (current()) database.writeOutput?.('Could not check saved database structures from other windows.');
    }).finally(() => { running = undefined; });
    return running;
  });
  return { dispose() { disposed = true; listener.dispose(); } };
}

module.exports = { watchSourceContents };
