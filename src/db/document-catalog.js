'use strict';

// What is known of the data source a SQL text belongs to, for all who read the names of a text: the checks, the hints, Alt+Enter, Format and Find
// Usages. They get the objects that src/db/mysql-sources.js keeps, which nobody copies and nobody writes into.

const idOf = id => String(id).toLowerCase();

/**
 * sources: src/db/mysql-sources.js. Without it every text is read with `catalogSnapshot`, as before there were several sources.
 * editorSource(uri) => { profileId, database }: the data source of an editor, and the schema of its session while that is connected. Undefined for a text without a source of its own.
 * isOwn(document): the text has a data source of its own, even when editorSource cannot tell which one just now.
 * catalogSnapshot() => the catalog of what is in front without being a source, as saved metadata that was opened. It is a copy, so one is kept for each state of the database.
 */
function createDocumentCatalogs({ sources, editorSource = () => undefined, isOwn = () => false, catalogSnapshot, onDidChangeDatabase, isTrusted = () => true } = {}) {
  const asked = new Set(), subscriptions = [];
  let copy;

  /**
   * { id, schema, isKnown } for a text with a data source of its own; `schema` is undefined while it has no session, and then the default one counts. isKnown is false for a source
   * that was removed or is of another engine: nothing is known of it here. Undefined for a text without a source, which is read with the one in front.
   */
  function sourceOf(document) {
    if (!sources) return undefined;
    const { profileId: id, database: schema } = editorSource(document.uri) ?? {};
    if (id === undefined && !isOwn(document)) return undefined;
    return { id, schema, isKnown: id !== undefined && sources.has(id) };
  }
  function lastRead({ id, schema }) {
    const found = sources.peek(id, schema);
    if (found || !isTrusted()) return found;
    // The first question reads it from the disk, and an event tells when it is there.
    const key = JSON.stringify([idOf(id), sources.record(id).target, schema]);
    if (!asked.has(key)) { asked.add(key); sources.load(id, schema).catch(() => { asked.delete(key); }); }
    return undefined;
  }
  /** The catalog for the texts without a data source of their own. */
  function front() {
    const own = sources?.front();
    if (own) return sources.peek(own.id);
    return (onDidChangeDatabase ? copy ??= catalogSnapshot?.() : catalogSnapshot?.()) ?? undefined;
  }
  /** The catalog for a text: what was read last of the schema it is in. Undefined while nothing is known; never that of another source. */
  function peek(document) {
    const own = sourceOf(document);
    return own ? own.isKnown ? lastRead(own) : undefined : front();
  }
  /** The same, also from the disk. */
  async function load(document) {
    const own = sourceOf(document);
    return own ? own.isKnown ? sources.load(own.id, own.schema) : undefined : front();
  }
  /** By which rules the server of a text reads it. What nobody knows is undefined. */
  function rulesOf(document) {
    const own = sourceOf(document), id = own ? own.isKnown ? own.id : undefined : sources?.front()?.id;
    const { dialect, sqlMode } = peek(document) ?? (id === undefined ? undefined : sources.peekHead(id) ?? { dialect: sources.record(id).profile?.provider }) ?? {};
    return { dialect, sqlMode };
  }

  // Everything that happens at once is told at once, when it is over: a catalog may be there before it is the one of its source.
  const listeners = new Set(); let changes, isFrontChanged = false;
  function noteSource({ sourceId, kind, schema, from }) {
    // A row of the tree looks different, or the objects are marked as the last known ones. They are the same.
    if (kind === 'state' && from !== 'front' || from === 'stale') return;
    if (!changes) { changes = new Map(); setImmediate(tell); }
    const id = idOf(sourceId), schemas = changes.get(id) ?? new Set();
    changes.set(id, schemas.add(kind === 'contents' ? schema : undefined)); if (kind !== 'contents') isFrontChanged = true;
  }
  function isChanged({ id, schema }, known) {
    const schemas = known.get(idOf(id)); if (!schemas) return false;
    if (schemas.has(undefined) || !sources.has(id)) return true;
    const { db, database, profile } = sources.record(id);
    return schemas.has(schema ?? (db ? database : undefined) ?? profile?.database);
  }
  function tell() {
    const known = changes, isOther = isFrontChanged; changes = undefined; isFrontChanged = false;
    const inFront = sources.front(), isFront = isOther || inFront !== undefined && isChanged({ id: inFront.id }, known);
    const isMeant = document => { const own = sourceOf(document); return own ? own.id !== undefined && isChanged(own, known) : isFront; };
    for (const listener of [...listeners]) listener({ isMeant, isFront });
  }
  if (sources) subscriptions.push(sources.onDidChange(noteSource));
  if (onDidChangeDatabase) subscriptions.push(onDidChangeDatabase(() => { copy = undefined; }));

  return { sourceOf, front, peek, load, rulesOf,
    /** listener({ isMeant, isFront }): something was read, or a connection changed. isMeant(document): it was the source and the schema of this text. isFront: what `front` answers may be another one. */
    onDidChange(listener) { listeners.add(listener); return { dispose: () => { listeners.delete(listener); } }; },
    dispose() { listeners.clear(); copy = undefined; for (const subscription of subscriptions.splice(0)) subscription.dispose(); } };
}

module.exports = { createDocumentCatalogs };
