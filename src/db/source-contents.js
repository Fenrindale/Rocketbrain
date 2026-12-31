'use strict';

// What each data source held when it was read last, kept on the disk for the time without a connection: one folder for a source and the
// server it was read from, one file for each schema. No file says anything about another one, so two windows can write side by side; a read
// that began later stays, whoever made it. Only the fields named below reach the disk. No address, account, password or text of a server
// does: the server and the source stand there as hashes.

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');
const zlib = require('node:zlib');
const { replaceFile } = require('../replace-file');
const { normalizeLocalTransport, transportKey } = require('./local-transport');
const { keepOutline, keepJdbcDetail, sameJdbcObject } = require('./kept-outline');
const { originOf, rememberOrigin } = require('./catalog-origin');
const { filterDefinition } = require('./catalog-definition');

const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip), pause = time => new Promise(done => setTimeout(done, time));
// schema: one of them unpacked, total: all files, days: so long may a source lie unused.
const LIMITS = { schema: 64 * 1024 * 1024, total: 512 * 1024 * 1024, days: 180 }, DAY = 24 * 60 * 60 * 1000;
const VERSION = 1, HEAD = 'rocketbrain-source', SCHEMA = 'rocketbrain-schema', HEAD_FILE = 'source.json', LOCK = 'lock';
const OUTLINE = Symbol('outline');
// Replacing a SQLite outline with a dated empty record also prevents an older
// read in a different window from recreating the forgotten structure.
const FORGOTTEN = Object.freeze({ forgotten: true });
const formatOf = name => name === undefined ? HEAD : name === OUTLINE ? 'rocketbrain-outline' : SCHEMA;
const fileOf = name => name === undefined ? HEAD_FILE : name === OUTLINE ? 'outline.json.gz' : `${short(name)}.json.gz`;
const BUSY = ['EPERM', 'EACCES', 'EBUSY'], hashOf = text => createHash('sha256').update(text).digest('hex'), short = text => hashOf(text).slice(0, 32);
const isHash = value => typeof value === 'string' && /^[0-9a-f]{64}$/u.test(value), isName = value => typeof value === 'string' && value !== '';
const missing = error => ['ENOENT', 'ENOTDIR'].includes(error?.code);
// Ids are compared without their case everywhere: those in the address of a document come in small letters.
const idOf = id => String(id).toLowerCase();

/**
 * Which server and account a profile leads to: a hash of what decides that, undefined while the profile names no server. The name, the
 * default schema and everything else a user may change without reaching another server are not in it.
 */
function targetOf(profile) {
  // What a connection tells of its profile has no user and no address of a tunnel, but this.
  if (isHash(profile?.server)) return profile.server;
  const { provider, host, port, user, transport, ssh, tls } = profile ?? {}, family = ['mysql', 'mariadb', undefined].includes(provider) ? 'mysql' : provider;
  let socket; if (transport) try { socket = transportKey(normalizeLocalTransport(transport)); } catch { /* It is not filled in yet. */ }
  if (!socket && !isName(host)) return undefined;
  return hashOf(JSON.stringify([family, socket ? null : [host.toLowerCase(), port ?? (family === 'mysql' ? 3306 : null)], user ?? '', socket ?? null,
    ssh ? [String(ssh.host).toLowerCase(), ssh.port ?? 22, ssh.user ?? ''] : null, tls?.mode === 'verify' ? String(tls.serverName ?? '').toLowerCase() : null]));
}

// What may be written, level by level. A field that is not named here does not reach the disk.
const plain = value => value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value) ? value : undefined;
const word = value => typeof value === 'string' && /^\w{1,64}$/u.test(value) ? value : undefined;
const record = fields => source => {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return undefined;
  const kept = {};
  for (const key of Object.keys(source)) { const value = Object.hasOwn(fields, key) ? fields[key](source[key]) : undefined; if (value !== undefined) kept[key] = value; }
  return kept;
};
const list = keep => source => Array.isArray(source) ? source.map(item => keep(item)).filter(item => item !== undefined) : undefined;
const all = (names, keep = plain) => Object.fromEntries(names.split(' ').map(name => [name, keep]));
const keepCoverage = record(all('tables columns indexes foreignKeys checks routines triggers', word));
const keepObject = record({ ...all('name kind engine collation comment unread virtual type options incompleteDefinition'),
  columns: list(record(all('name type primaryKey nullable defaultValue autoIncrement generated extra ordinal comment charset collation generationExpression'))),
  indexes: list(record({ ...all('name unique primaryKey type'), columns: list(record(all('name ordinal prefixLength collation'))) })),
  foreignKeys: list(record({ ...all('name referencedSchema referencedTable onUpdate onDelete'), columns: list(record(all('name referencedColumn ordinal'))) })),
  checks: list(record(all('name expression enforced'))) });
const keepObjects = list(value => filterDefinition(keepObject(value)));
/**
 * A new catalog with the fields that may be written. Of a warning that is where it arose and its code, as its text comes from the server;
 * of an object that could not be read again its name.
 */
const keepCatalog = record({ ...all('database level revision loadedAt scope visibility complete dialect serverVersion tableNameCaseSensitive semanticContextObserved'),
  engine: word, collation: word, sqlMode: list(plain), tables: keepObjects, views: keepObjects,
  routines: list(record(all('name type returnType deterministic dataAccess security comment'))), triggers: list(record(all('name table timing event'))),
  coverage: keepCoverage, warnings: list(record(all('area code', word))),
  refresh: record({ ...all('mode checkedAt'), staleObjects: list(record(all('name'))), stableCoverage: keepCoverage }) });
const keepHead = record({ server: value => isHash(value) ? value : undefined, ...all('dialect serverVersion tableNameCaseSensitive truncated'),
  sqlMode: list(plain), names: list(value => isName(value) ? value : undefined), collations: list(value => isName(value) ? value : undefined), kinds: list(value => word(value?.kind ?? value)) });

const isList = (value, test = () => true) => value === undefined || Array.isArray(value) && value.every(item => item !== null && typeof item === 'object' && test(item));
const hasColumns = ({ columns }) => Array.isArray(columns) && isList(columns), isObject = ({ name, columns, indexes, foreignKeys, checks }) => isName(name) && isList(columns) && isList(checks) && isList(indexes, hasColumns) && isList(foreignKeys, hasColumns);
/** Whether a file holds a catalog in the shape everybody who takes one counts on. */
const isCatalog = ({ tables, views, routines, triggers, refresh }) => [tables, views].every(list => Array.isArray(list) && isList(list, isObject)) && [routines, triggers, refresh?.staleObjects].every(list => isList(list, ({ name }) => isName(name)));

/** Windows refuses a file for a moment while another window puts the next one in its place. Undefined when there is none. */
async function patiently(work) {
  for (let attempt = 1; ; attempt++) {
    try { return await work(); } catch (error) {
      if (missing(error)) return undefined;
      if (attempt === 10 || !BUSY.includes(error.code)) throw error;
      await pause(attempt * 10);
    }
  }
}
const identityOf = ({ ino, size, mtimeNs }) => `${ino} ${size} ${mtimeNs}`;
const identityAt = file => patiently(async () => identityOf(await fs.promises.stat(file, { bigint: true })));
/** The bytes of a file, or the first `length` of them, with what tells the file from the one that takes its place: { identity, size, bytes }. No bytes when it is the `known` one. */
const readFile = (file, { known, length = Infinity, most = Infinity } = {}) => patiently(async () => {
  const handle = await fs.promises.open(file);
  try {
    const about = await handle.stat({ bigint: true }), identity = identityOf(about), size = Number(about.size);
    if (identity === known || size > most) return { identity, size };
    const bytes = Buffer.alloc(Math.min(size, length)); let at = 0;
    while (at < bytes.length) { const { bytesRead } = await handle.read(bytes, at, bytes.length - at, at); if (!bytesRead) break; at += bytesRead; }
    return { identity, size, bytes: bytes.subarray(0, at) };
  } finally { await handle.close(); }
});
/** One window at a time compares the files of a folder and replaces them. A window that ended in the middle holds the others up for some seconds only. */
async function alone(folder, work) {
  const lock = path.join(folder, LOCK);
  for (let attempt = 1, refused = 0; ; attempt++) {
    try { await fs.promises.mkdir(lock); break; } catch (error) {
      if (attempt === 3000 || error.code !== 'EEXIST' && (!BUSY.includes(error.code) || ++refused === 50)) throw error;
      const made = await fs.promises.stat(lock).then(({ mtimeMs }) => mtimeMs, () => undefined);
      if (made !== undefined && Math.abs(Date.now() - made) > 10_000) await fs.promises.rmdir(lock).catch(() => {}); else await pause(5 + attempt % 7);
    }
  }
  try { return await work(); } finally { await fs.promises.rm(lock, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 }).catch(() => {}); }
}
const remove = target => fs.promises.rm(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });

/**
 * The store. `root`: the global storage folder of the extension; without one everything stays in memory. `log`: a function for one line of text.
 * A source is { id, target }, with the target of targetOf(); one without a target is kept in memory only.
 *
 * head(source), peekHead(source): { server, dialect, serverVersion, sqlMode: [], tableNameCaseSensitive, names: [], truncated, collations: [], kinds: ['procedure'], readAt }.
 * schema(source, name), peek(source, name): the catalog as MysqlService.metadata() gives it. The same object is handed out until a newer one
 * replaces it, so nobody may write into it. A catalog that was put is handed out itself; after a restart it has no texts of warnings.
 * begin(): call it before a read starts, and give it to putHead or put when the read has ended. The head goes first.
 * An event without a schema is about the source as a whole. 'disk' also tells that something was found on the disk for the first time, and
 * 'read' that a schema or a source is gone.
 */
function createSourceContents({ root, now = Date.now, limits: given = {}, log = () => {} } = {}) {
  const limits = { ...LIMITS, ...given }, base = root === undefined ? undefined : path.join(root, 'source-contents', `v${VERSION}`);
  // leaving: the files, and the hashes of the ids, that are about to be deleted. unswept: what was written since the last cleaning.
  const folders = new Map(), listeners = new Set(), leaving = new Set();
  let last = 0, queue = Promise.resolve(), checking, unswept = Infinity, isDisposed = false;

  // A slot is one file and what is known of it: { value, started, readAt, stale }. seen: the file that was read or written last. The head of a source is the slot without a name.
  const keyOf = ({ id, target }) => `${idOf(id)}\0${isHash(target) ? target : ''}`;
  function slotIn(folder, name) {
    let slot = folder.slots.get(name);
    if (!slot) folder.slots.set(name, slot = { folder, name, file: folder.directory && path.join(folder.directory, fileOf(name)) });
    return slot;
  }
  function slotOf(source, name) {
    if (!source?.id) return undefined;
    const key = keyOf(source); let folder = folders.get(key);
    if (!folder) folders.set(key, folder = { id: source.id, source: hashOf(idOf(source.id)), target: source.target, name: short(key), directory: base && isHash(source.target) ? path.join(base, short(key)) : undefined, slots: new Map() });
    return slotIn(folder, name);
  }
  const known = (source, name) => source?.id ? folders.get(keyOf(source))?.slots.get(name) : undefined;
  const begin = () => last = Math.max(now(), last + 0.001);
  const isLeaving = ({ file, folder }) => leaving.has(file) || leaving.has(folder.source);
  function tell(sourceId, schema, from) {
    if (schema === OUTLINE) return;
    for (const listener of [...listeners]) try { listener({ sourceId, schema, from }); } catch (error) { log(`A listener of the kept contents failed (${error?.name}).`); }
  }
  // The clock of the computer may be set back: a mark from the time to come says nothing.
  const isAhead = mark => mark > now() + 1000, isLater = (one, other) => one > other && !isAhead(one);
  // A path has the name of the user in it, so the log gets the code only.
  const say = text => error => { log(`${text} (${error?.code ?? error?.name}).`); };
  const enqueue = (work, text) => { const run = queue.then(work).catch(say(text)); queue = run; return run; };

  /** Whether a file is what its name says: this format, source, server and schema. */
  const isOwn = ({ folder, name }, found) => found?.format === formatOf(name) && found.version === VERSION && found.source === folder.source &&
    found.target === folder.target && found.schema === (name === OUTLINE ? undefined : name) && Number.isFinite(found.started);
  /** What stands in a file before the catalog, without unpacking all of it. */
  async function startOf(file) {
    const { bytes } = await readFile(file, { length: 4096 }) ?? {}; if (!bytes?.length) return undefined;
    const text = (await gunzip(bytes, { finishFlush: zlib.constants.Z_SYNC_FLUSH })).toString('utf8'), end = text.indexOf(',"catalog":');
    return end < 0 ? undefined : JSON.parse(`${text.slice(0, end)}}`);
  }
  /** Reads the file of a slot when it is another one than before. One that cannot be understood counts as never read; it stays, as another version may know it. */
  async function readSlot(slot, eligible) {
    const { name } = slot, file = await readFile(slot.file, { known: slot.seen, most: limits.schema });
    if (!file || file.identity === slot.seen || isLeaving(slot)) return;
    let found, value;
    try {
      if (file.bytes) found = JSON.parse((name === undefined ? file.bytes : await gunzip(file.bytes, { maxOutputLength: limits.schema })).toString('utf8'));
      if (!isOwn(slot, found)) found = undefined;
      else if (name === undefined) value = { ...keepHead(found), readAt: found.readAt };
      else if (name === OUTLINE) value = slot.folder.id.startsWith('sqlite:') && found.catalog?.forgotten === true
        ? FORGOTTEN : keepOutline(found.catalog);
      else if (found.catalog?.database === name && isCatalog(found.catalog)) {
        value = keepCatalog(found.catalog);
        if (isHash(found.server) && isHash(found.stamp)) {
          rememberOrigin(value, { server: found.server, stamp: found.stamp }, []);
        }
      }
    } catch { /* cut off, or something else */ }
    // At the same address another server answers since: what the one before held is not shown for it.
    if (value && typeof name === 'string') { const head = slotIn(slot.folder, undefined), { server } = await load(head, eligible) ?? {}; if (server && found.server && server !== found.server && found.started < head.started) value = undefined; }
    if (isDisposed || slot.isGone || isLeaving(slot) || file.identity === slot.seen || eligible && !eligible(slot.folder)) return;
    if (!value) { if (slot.value === undefined) slot.seen = file.identity; return; }
    if (slot.value !== undefined && (isLater(slot.started, found.started) || isAhead(found.started) && !isAhead(slot.started) ||
        slot.started === found.started && (name === undefined && slot.readAt === found.readAt ||
          name === OUTLINE && value !== FORGOTTEN && (slot.value === FORGOTTEN || slot.readAt > found.readAt)))) return;
    slot.seen = file.identity;
    if (found.started > slot.stale?.at) slot.stale = undefined;
    Object.assign(slot, { value, started: found.started, readAt: found.readAt }); tell(slot.folder.id, name, 'disk');
  }
  /** One read for all who ask at once. */
  const look = (slot, eligible) => slot.loading ??= readSlot(slot, eligible).catch(say('The kept contents of a data source could not be read')).finally(() => { slot.loading = undefined; });
  async function load(slot, eligible) {
    if (!slot) return undefined;
    if (slot.value === undefined && slot.file && !isLeaving(slot)) { await look(slot, eligible); touch(slot.folder); }
    return slot.value;
  }
  /** The time of the head says when the source was used last. Once in a run is enough. */
  function touch(folder) {
    if (folder.isTouched) return;
    folder.isTouched = true; const time = now() / 1000; fs.promises.utimes(path.join(folder.directory, HEAD_FILE), time, time).catch(() => {});
  }

  async function write(slot) {
    const { folder, name, file, value, started, readAt } = slot, own = { version: VERSION, source: folder.source, target: folder.target };
    if (slot.isGone || value === undefined) return;
    let bytes;
    if (name === undefined) bytes = Buffer.from(JSON.stringify({ format: HEAD, ...own, started, ...value }));
    else {
      const origin = originOf(value);
      const text = name === OUTLINE ? JSON.stringify({ format: formatOf(name), ...own, started, readAt, ...(value === FORGOTTEN && { forgotten: true }), catalog: value }) :
        JSON.stringify({ format: SCHEMA, ...own, server: origin?.server ?? (await load(slotIn(folder, undefined)))?.server, stamp: origin?.stamp,
          schema: name, started, readAt, catalog: keepCatalog(value) });
      if (Buffer.byteLength(text) > limits.schema) { log('A schema is too large to be kept. It is read again after a restart.'); return; }
      bytes = await gzip(text);
    }
    const put = async () => {
      // While this was packed the slot may have got a read that began later: from the file of another window, or from here, and that one is written next.
      if (slot.isGone || slot.value !== value || isLater(slot.started, started)) return;
      // Another window may have written a read that began later.
      if (await identityAt(file) !== slot.seen) {
        let there;
        try { there = name === undefined ? JSON.parse(((await readFile(file))?.bytes ?? 'null').toString()) : await startOf(file); }
        catch (error) {
          // Corrupt data may be replaced. A locked file could hold a newer read.
          if (BUSY.includes(error.code)) throw error;
        }
        // Two windows may have refreshed different tables of the same full
        // read. A partial copy based on the old file cannot replace its peer.
        if (isOwn(slot, there) && (isLater(there.started, started) ||
            there.started === started && (typeof name === 'string' && value.refresh?.mode === 'object' ||
              name === OUTLINE && there.forgotten === true && value !== FORGOTTEN))) return;
      }
      // The folder says whose it is even when the names of the schemas were never read.
      if (name !== undefined) await fs.promises.writeFile(path.join(folder.directory, HEAD_FILE), JSON.stringify({ format: HEAD, ...own }), { flag: 'wx' }).catch(error => { if (error.code !== 'EEXIST') throw error; });
      await replaceFile(file, bytes); slot.seen = await identityAt(file); unswept += bytes.length;
    };
    for (let attempt = 1; ; attempt++) {
      try {
        await fs.promises.mkdir(folder.directory, { recursive: true });
        await alone(folder.directory, put);
        break;
      } catch (error) {
        // Windows can also refuse the directory or the new temporary file.
        // Release the lock and compare the other window's timestamp again.
        if (attempt === 3 || !missing(error) && !BUSY.includes(error.code)) throw error;
        await pause(attempt * 25);
      }
    }
    if (unswept > limits.total / 16) { unswept = 0; void clean(); }
  }
  /** Takes what was read from the server. What waits to be written is written once, as it is then. */
  function take(slot, value, started = begin(), readAt = now()) {
    if (!slot || isDisposed || slot.value !== undefined && (isLater(slot.started, started) || slot.value === value && slot.started === started)) return slot?.saving ?? Promise.resolve();
    Object.assign(slot, { value, started, readAt, stale: undefined });
    if (slot.file && !slot.isWaiting) { slot.isWaiting = true; slot.saving = enqueue(() => { slot.isWaiting = false; return write(slot); }, 'The contents of a data source could not be kept'); }
    tell(slot.folder.id, slot.name, 'read');
    return slot.saving ?? Promise.resolve();
  }

  const folderNames = async () => (await fs.promises.readdir(base).catch(() => [])).filter(name => /^[0-9a-f]{32}$/u.test(name));
  const filesOf = async directory => (await Promise.all((await fs.promises.readdir(directory).catch(() => [])).map(async name => {
    const file = path.join(directory, name), about = await fs.promises.stat(file).catch(() => undefined); return about?.isFile() ? { name, file, size: about.size, time: about.mtimeMs } : undefined;
  }))).filter(Boolean);
  /** The hash of the id a folder belongs to. */
  async function ownerOf(directory) {
    const head = await readFile(path.join(directory, HEAD_FILE)).then(found => JSON.parse(found.bytes.toString('utf8'))).catch(() => undefined);
    if (isHash(head?.source)) return head.source;
    for (const { name, file } of await filesOf(directory)) if (name.endsWith('.json.gz')) { const start = await startOf(file).catch(() => undefined); if (isHash(start?.source)) return start.source; }
    return undefined;
  }
  /**
   * Deletes what nobody used for a long time and, while all of it is too large, the schemas of the sources that were used longest ago. What this
   * run works with stays, and so does a source this window does not know: the folder belongs to all projects.
   */
  const clean = () => !base ? Promise.resolve() : enqueue(async () => {
    const isUsed = name => [...folders.values()].some(folder => folder.name === name), sources = [], isOld = time => now() - time > limits.days * DAY; let total = 0;
    for (const name of await folderNames()) {
      const directory = path.join(base, name), files = [];
      for (const file of await filesOf(directory)) if (/\.[0-9a-f]{8}$/u.test(file.name) && now() - file.time > DAY) await remove(file.file).catch(() => {}); else files.push(file);
      const time = files.length ? Math.max(...files.map(file => file.time)) : (await fs.promises.stat(directory).catch(() => undefined))?.mtimeMs ?? now();
      if (isOld(time) && !isUsed(name)) { await remove(directory).catch(() => {}); continue; }
      sources.push({ name, files, time }); total += files.reduce((sum, { size }) => sum + size, 0);
    }
    for (const { name, files } of sources.sort((one, other) => one.time - other.time)) for (const file of files.sort((one, other) => one.time - other.time)) {
      if (total <= limits.total) return;
      if (file.name !== HEAD_FILE && !isUsed(name)) await remove(file.file).then(() => { total -= file.size; }, () => {});
    }
  }, 'The kept contents could not be cleaned');

  function leave(slot) { slot.isGone = true; slot.folder.slots.delete(slot.name); }
  /** Deletes something behind the writes that were asked for before. It counts as gone at once. */
  function away(keys, work, text) {
    for (const key of keys) leaving.add(key);
    return enqueue(() => work().finally(() => { for (const key of keys) leaving.delete(key); }), text);
  }

  return {
    head: source => load(slotOf(source, undefined)),
    peekHead: source => known(source, undefined)?.value,
    schema: async (source, name) => isName(name) ? load(slotOf(source, name)) : undefined,
    peek: (source, name) => isName(name) ? known(source, name)?.value : undefined,
    // A selected-object refresh must not advance the start of the full read.
    startedAt(source, name, catalog) {
      const slot = isName(name) ? known(source, name) : undefined;
      if (slot && slot.value === catalog && !slot.stale && !slot.isGone && !isLeaving(slot) && !isAhead(slot.started)) return slot.started;
    },
    /** Whether a schema is there after a restart too: what waits is written first, and then the file answers. Without a folder the memory does. */
    async has(source, name) {
      const slot = isName(name) ? slotOf(source, name) : undefined;
      if (!slot?.file) return slot?.value !== undefined;
      await slot.saving; const identity = isLeaving(slot) ? undefined : await identityAt(slot.file).catch(() => undefined);
      return identity !== undefined && (identity !== slot.seen || slot.value !== undefined);
    },
    /** When a schema was read last, in milliseconds, also of one that was not loaded. */
    async readAt(source, name) {
      const slot = isName(name) ? slotOf(source, name) : undefined;
      if (!slot || slot.value !== undefined || !slot.file || isLeaving(slot)) return slot?.readAt;
      return patiently(async () => (await fs.promises.stat(slot.file)).mtimeMs).catch(() => undefined);
    },
    begin,
    outline: source => load(slotOf(source, OUTLINE)),
    peekOutline: source => known(source, OUTLINE)?.value,
    async sqliteForgotten(source) {
      const slot = slotOf(source, OUTLINE);
      // The marker is under 512 bytes. Avoid unpacking a large saved tree
      // just to decide whether to start a normal SQLite read.
      if (slot?.file && !slot.value && !isLeaving(slot)) {
        const size = await patiently(async () => (await fs.promises.stat(slot.file)).size).catch(() => undefined);
        if (size <= 512) await load(slot);
      }
      return slot?.value === FORGOTTEN;
    },
    forgetSqlite(source) {
      if (!source?.id?.startsWith('sqlite:') || !isHash(source.target)) throw Error('Choose a saved SQLite data source.');
      return take(slotOf(source, OUTLINE), FORGOTTEN);
    },
    putOutline(source, outline, started) {
      const kept = keepOutline(outline);
      return kept ? take(slotOf(source, OUTLINE), kept, started) : Promise.resolve();
    },
    // A late answer cannot attach to another window's list of tables, even if
    // it has the same length. Do not advance the timestamp of the list itself.
    putJdbcDetail(source, started, { objectIndex: index, object }, value) {
      const slot = known(source, OUTLINE);
      if (slot?.started !== started || !slot?.value?.jdbc || !Number.isSafeInteger(index) || !sameJdbcObject(slot.value.objects[index], object)) return;
      const detail = keepJdbcDetail(value);
      if (!detail) return;
      const objects = slot.value.objects.slice();
      objects[index] = { ...objects[index], detail };
      return take(slot, { ...slot.value, objects }, started);
    },
    putHead(source, head, started) { const readAt = now(); return take(slotOf(source, undefined), { ...keepHead(head), readAt }, started, readAt); },
    put(source, name, catalog, started, previous) {
      if (!isName(name) || catalog?.database !== name || (catalog.scope ?? 'database') !== 'database') { log('Contents that are not those of the schema were not kept.'); return Promise.resolve(); }
      const slot = slotOf(source, name);
      // A disk check may already have picked up the other window's copy.
      if (previous && slot?.value !== previous) return Promise.resolve();
      return take(slot, catalog, started);
    },
    markStale(source, name, reason) { const slot = isName(name) ? slotOf(source, name) : undefined; if (!slot) return; slot.stale = { reason: String(reason ?? ''), at: begin() }; tell(slot.folder.id, name, 'stale'); },
    /** Why the contents of a schema are only the last known ones: what markStale was given. Undefined when they are as they were read. */
    staleReason: (source, name) => isName(name) ? known(source, name)?.stale?.reason : undefined,
    /** Schemas that are gone from the server. */
    drop(source, names) {
      const gone = source?.id ? [...new Set([names].flat())].filter(isName).map(name => slotOf(source, name)) : [];
      if (!gone.length) return Promise.resolve();
      gone.forEach(leave); const files = gone.map(({ file }) => file).filter(Boolean);
      const done = files.length ? away(files, () => Promise.all(files.map(remove)), 'The kept contents of a schema could not be deleted') : Promise.resolve();
      for (const { folder, name } of gone) tell(folder.id, name, 'read');
      return done;
    },
    /** A data source that was removed: all that was kept of it, whatever server it led to. */
    forget(id) {
      const source = hashOf(idOf(id));
      for (const [key, folder] of [...folders]) if (folder.source === source) { [...folder.slots.values()].forEach(leave); folders.delete(key); }
      const done = !base ? Promise.resolve() : away([source], async () => {
        for (const name of await folderNames()) { const directory = path.join(base, name); if (await ownerOf(directory) === source) await remove(directory); }
      }, 'The kept contents of a data source could not be deleted');
      tell(id, undefined, 'read');
      return done;
    },
    /** Looks what other windows have written since, also of the schemas that were asked for and had never been read. */
    check: eligible => checking ??= (async () => {
      const outlines = [];
      for (const folder of [...folders.values()]) {
        if (isDisposed || !folder.directory || eligible && !eligible(folder)) continue;
        // Check the server identity before considering a schema from disk.
        const slots = [...folder.slots.values()].sort((a, b) => Number(a.name !== undefined) - Number(b.name !== undefined));
        for (const slot of slots) {
          if (isDisposed || eligible && !eligible(folder)) break;
          if (slot.isGone || isLeaving(slot)) continue;
          const before = slot.value;
          await look(slot, eligible);
          if (slot.name === OUTLINE && slot.value !== before && !slot.isGone) outlines.push({ id: folder.id, target: folder.target });
        }
      }
      return outlines;
    })().finally(() => { checking = undefined; }),
    clean,
    onDidChange(listener) { listeners.add(listener); return { dispose: () => { listeners.delete(listener); } }; },
    /** Nothing is taken any more. Resolves when what waits is written. */
    async dispose() { isDisposed = true; listeners.clear(); let seen; do { seen = queue; await seen; } while (seen !== queue); }
  };
}

module.exports = { targetOf, keepCatalog, createSourceContents };
