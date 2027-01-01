'use strict';

const { duration } = require('./console-run-marks');

// The rows of the Services window (desktop/workbench/rocketbrainDatabaseServices.ts): data sources, below them their sessions, below those the
// consoles, files and data tabs that use them, as DataGrip 2026.3 shows them (docs/desktop-05880-services.md).

const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) || (a.id < b.id ? -1 : 1);
/** "console [shop]" is `console` below its source. */
const withoutSource = (name, source) => name.endsWith(` [${source}]`) ? name.slice(0, -source.length - 3) : name;

/** What the log says of a client: the time its last statement took, or since when one runs. A line of its own, as that of a commit, takes the time away. */
function timeOf(entries) {
  const running = entries.findLast(entry => entry.status === 'running');
  if (running) return { since: running.timestamp };
  const last = entries.at(-1);
  if (!last || last.status === 'note') return {};
  const ms = Number.isFinite(last.elapsedMs) ? last.elapsedMs : Date.parse(last.finishedAt) - Date.parse(last.timestamp);
  return Number.isFinite(ms) && ms >= 0 ? { time: duration(ms), at: last.finishedAt } : {};
}

/**
 * Keeps in which order the sessions came, and the names they were given. A session that is gone is forgotten, so that a later one with its id starts anew.
 */
function createServiceMemory() {
  const turns = new Map(), names = new Map(), homes = new Map();
  let turn = 0;
  const isWaiting = id => id.startsWith('waiting:');
  return {
    /** A console that gets its connection, or loses it, has another session for us. For who looks at the window its row stays: at its place and with its name. */
    follow(sessions) {
      const ids = new Set(sessions.map(session => session.id));
      for (const { id, clients } of sessions) {
        const before = turns.has(id) ? undefined : clients.map(client => homes.get(client.uri)).find(home => home && !ids.has(home) && turns.has(home) && isWaiting(home) !== isWaiting(id));
        if (before) { turns.set(id, turns.get(before)); if (names.has(before)) names.set(id, names.get(before)); }
      }
      homes.clear();
      for (const { id, clients } of sessions) for (const { uri } of clients) if (uri) homes.set(uri, id);
    },
    turnOf(id) { if (!turns.has(id)) turns.set(id, ++turn); return turns.get(id); },
    nameOf: id => names.get(id),
    rename(id, name) { if (name) names.set(id, name); else names.delete(id); },
    keep(ids) { for (const map of [turns, names]) for (const id of map.keys()) if (!ids.has(id)) map.delete(id); }
  };
}

/**
 * sources: [{ id, name, engine, icon, info }], every saved one. sessions: [{ id, sourceId, kind, connected, busy, autocommit, inTransaction, outcomeUnknown,
 * readOnly, clients: [{ id, kind: 'console' | 'file' | 'table', name, uri, resultId, log }] }]; `log` is the id of the client in Output.
 * waiting: open consoles that have no session yet: [{ uri, sourceId, name }]. entries: the log of Output, oldest first.
 */
function serviceRows({ sources = [], sessions = [], waiting = [], entries = [], memory = createServiceMemory() } = {}) {
  const logs = new Map();
  for (const entry of entries) { if (!logs.has(entry.clientId)) logs.set(entry.clientId, []); logs.get(entry.clientId).push(entry); }
  const all = [...sessions, ...waiting.map(({ uri, sourceId, name, kind = 'console' }) => ({ id: `waiting:${uri}`, sourceId, kind: 'waiting', connected: false,
    clients: [{ id: uri, kind, name, uri }] }))];
  memory.follow(all);
  memory.keep(new Set(all.map(session => session.id)));
  const rowOf = (session, source) => {
    const clients = session.clients.map(client => {
      const own = session.connected ? timeOf(logs.get(client.log) ?? []) : {};
      return { ...client, name: withoutSource(client.name, source.name), ...own, order: memory.turnOf(session.id) };
    });
    const given = memory.nameOf(session.id), first = clients[0], name = given ?? (session.name || first?.name || 'session');
    const running = clients.find(client => client.since), last = clients.filter(client => client.time).sort((a, b) => a.at < b.at ? 1 : -1)[0];
    return { id: session.id, sourceId: source.id, name, kind: session.kind, connected: session.connected === true, busy: session.busy === true || Boolean(running),
      manual: session.autocommit === false, inTransaction: session.inTransaction === true, outcomeUnknown: session.outcomeUnknown === true, readOnly: session.readOnly === true,
      ...(running ? { since: running.since } : last && { time: last.time }), turn: memory.turnOf(session.id),
      // A client says the name of its session only where that was given another one.
      clients: clients.map(({ order: _order, at: _at, ...client }) => ({ ...client, ...(given && given !== client.name && { note: `[session: ${given}]` }) })) };
  };
  return sources.map(source => ({ ...source, sessions: all.filter(session => session.sourceId === source.id).map(session => rowOf(session, source)).sort((a, b) => b.turn - a.turn)
    .map(({ turn: _turn, ...session }) => session) })).filter(source => source.sessions.length).sort(byName);
}

/** Why something of a session cannot be done now, by the name of the action; what can be done is not named. */
function offReasons(session) {
  const off = {}, say = (names, reason) => { for (const name of names) off[name] ??= reason; };
  if (session.kind === 'internal') say(['mode', 'commit', 'rollback', 'rename', 'close', 'switch', 'delete'], 'Rocketbrain reads the data source over this session.');
  if (session.busy) say(['mode', 'commit', 'rollback', 'close', 'switch', 'delete'], 'A statement runs in this session.');
  else say(['cancel'], 'No statement runs in this session.');
  if (!session.connected) say(['mode', 'commit', 'rollback', 'switch'], 'The session is not connected.');
  if (session.outcomeUnknown) say(['mode', 'commit', 'rollback', 'switch'], 'The connection ended during a write. Reconnect the session first.');
  if (session.inTransaction) say(['mode', 'switch'], 'Commit or roll back the open transaction first.');
  else say(['commit', 'rollback'], 'There is no open transaction.');
  return off;
}

module.exports = { serviceRows, offReasons, createServiceMemory, timeOf };
