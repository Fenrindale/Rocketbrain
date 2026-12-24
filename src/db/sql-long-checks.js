'use strict';

const { statementBounds } = require('./query-execution-settings');

// A text of thousands of statements is not read anew at every key. What was said about a statement is kept by its text, so only
// a changed statement is read again, and a pass that would take long stops and goes on later where it stopped.

/** A copy that does not hold on to the whole text it was cut from. */
const own = text => (' ' + text).slice(1);

/**
 * `read(source, changed)` reads one statement and answers { report, changes }: `report` is what there is to say about it (undefined
 * for nothing), `changes` whether the statements after it see another catalog. `changed` tells that an earlier one did so. With
 * `names` too, the answer of `pass` lists the statement under `changers`, for a reader that tells by its text what it changed.
 */
function createLongChecks({ budgetMs = 30, most = 500, now = () => performance.now() } = {}) {
  const texts = new Map();
  return {
    /**
     * Reads on for at most `budgetMs`. Answers { reports: [{ start, end, report }], pending, changers }: the first `most` statements
     * that have a report, and whether statements are left for another pass. `token` names the catalog: with another one all is read anew.
     */
    pass(key, text, options, token, read) {
      let state = texts.get(key);
      if (!state || state.token !== token) texts.set(key, state = { token, kept: [new Map(), new Map()], walk: 0, text: undefined });
      const { starts, ends } = statementBounds(text, options);
      // The same text again: the pass goes on behind the last statement it read.
      if (state.text !== text) Object.assign(state, { text, next: 0, changed: false, reports: [], changers: [], walk: state.walk + 1 });
      const until = now() + budgetMs;
      let { next, changed } = state;
      for (; next < starts.length; next++) {
        const source = text.slice(starts[next], ends[next]), kept = state.kept[Number(changed)];
        let known = kept.get(source);
        if (!known) {
          if (now() > until) break;
          kept.set(own(source), known = { entry: read(source, changed) });
        }
        known.walk = state.walk;
        const { report, changes, names } = known.entry;
        if (report !== undefined && state.reports.length < most) state.reports.push({ start: starts[next], end: ends[next], report });
        if (names) state.changers.push({ start: starts[next], end: ends[next], names });
        if (changes) changed = true;
      }
      Object.assign(state, { next, changed });
      const pending = next < starts.length;
      // After the last statement only what the text still holds is kept.
      if (!pending) for (const kept of state.kept) for (const [source, known] of kept) if (known.walk !== state.walk) kept.delete(source);
      return { reports: state.reports, pending, changers: state.changers };
    },
    forget(key) { texts.delete(key); }
  };
}

module.exports = { createLongChecks };
