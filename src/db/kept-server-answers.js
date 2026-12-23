'use strict';

// What the SQL editor asks a server for while the pointer rests on a name or the caret moves: read once, and kept for the next request
// for as long as it belongs to the session and the schema that are in use.

/**
 * The schema that a console sees, for its documentation, Go to Declaration and the completion by type. All of it is read over the
 * connection of the console, so it is not read for each of them. `key(document)` names what a console sees now, `read(document, schema)`
 * answers { catalog, assertCurrent, revalidate }, without a schema for the one the session is in. What was changed elsewhere is seen
 * after two minutes.
 */
function keptConsoleTypes({ key, read, life = 120000, most = 4, now = Date.now }) {
  const kept = new Map(), questions = new Map(), reads = new Map();
  let events = 0, cleared = 0;
  function underWay(among, id, work) {
    among.set(work, id);
    return work.finally(() => { among.delete(work); });
  }
  // Those of the same session alone: the read of another console may wait for a statement that runs there for minutes.
  const ofSession = (among, id) => id ? [...among].filter(([, own]) => own === id).map(([work]) => work) : [];
  // A statement that ran since may have set another role or SQL mode. The server is asked for these alone. The question holds the session:
  // a statement that is started meanwhile waits behind it and tells of its end, so the answer holds for the other schemas of this session too.
  async function assertSame(item) {
    const before = events;
    if (!await item.frame.revalidate()) throw Error('The console changed.');
    for (const other of kept.values()) if (other === item || other.id === item.id && other.events === before) other.events = events;
  }
  return {
    async capture(document, schema) {
      const uri = document.uri.toString(), name = JSON.stringify([uri, schema ?? null]);
      // A session that answers one of these is busy, which is not a statement of the user: wait for it.
      let id = key(document);
      for (let own; (own = [...ofSession(questions, id), ...kept.has(name) ? ofSession(reads, id) : []]).length; id = key(document)) await Promise.allSettled(own);
      const item = kept.get(name);
      if (item && (item.id !== id || item.until <= now())) kept.delete(name);
      else if (item) try {
        // Behind a statement that runs there now. Whether it may be shown then is for those to ask who show it.
        if (item.events !== events) await underWay(questions, id, assertSame(item));
        return item.frame;
      } catch { /* It is read anew, as the session allows it now. */ }
      const until = now() + life, since = cleared, frame = await underWay(reads, id, Promise.resolve(read(document, schema)));
      if (id && since === cleared && frame?.revalidate && !document.isClosed && key(document) === id) {
        kept.delete(name); kept.set(name, { uri, id, frame, until, events });
        if (kept.size > most) kept.delete(kept.keys().next().value);
      }
      return frame;
    },
    /** A session of a console started or ended a statement, or is another one. */
    sessionsChanged() { events++; },
    forget(uri) { for (const [name, item] of kept) if (item.uri === uri) kept.delete(name); },
    clear() { cleared++; kept.clear(); }
  };
}

/**
 * The tables and relations that an unfinished JOIN asks for at every caret move. `identity()` names the catalog they belong to. A change
 * that nobody tells of, made with another program or a script, is seen after ten seconds, and applying one of them asks the server again.
 */
function keptJoinCatalog(read, identity, { life = 10000, most = 16, now = Date.now } = {}) {
  const kept = new Map();
  let owner;
  const ask = request => {
    const id = identity(), name = JSON.stringify(request);
    if (id !== owner) { kept.clear(); owner = id; }
    const known = kept.get(name);
    if (known?.until > now()) return known.answer;
    const answer = Promise.resolve(read(request)), item = { answer, until: now() + life };
    kept.delete(name); kept.set(name, item);
    if (kept.size > most) kept.delete(kept.keys().next().value);
    answer.catch(() => { if (kept.get(name) === item) kept.delete(name); });
    return answer;
  };
  return Object.assign(ask, { clear() { kept.clear(); } });
}

module.exports = { keptConsoleTypes, keptJoinCatalog };
