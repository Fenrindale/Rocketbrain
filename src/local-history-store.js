'use strict';

// Local History of one folder: what its files were before every change, for some days. It works without version control. The log names
// each change (`log.jsonl`), the contents lie compressed under their hash, and `files.json` says how the files were last seen, so that
// changes made while the IDE was closed are found as well. What was seen after that list was written stands in `files.jsonl`, one line for
// a file: a save adds a line and leaves the list of all files alone. A line names the list it follows, so that one left behind says nothing.
// Two windows can write one history. They share the list: who finds another one than before goes on with that. They share the log as well, and
// both hear of every change: it is written down once, and the name a window gave to what it did stands before "External change".

const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');
const zlib = require('node:zlib');

const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);
// lines: so many may follow the list of all files before it is written again.
const LIMITS = { file: 2 * 1024 * 1024, files: 50_000, total: 400 * 1024 * 1024, days: 5, merge: 15_000, entries: 10_000, lines: 1000 };
/** What a change is called that nothing in the application did. */
const OUTSIDE = 'External change';
const SKIPPED = new Set(['.git', '.hg', '.svn', '.gradle', '.vscode', 'node_modules', '.venv', 'venv', '__pycache__', '.next', '.cache', '.settings']);
// What a build writes, when it stands in the root or beside the file of a module. Elsewhere it may be a package of that name.
const OUTPUT = new Set(['target', 'build', 'out', 'dist', 'bin', 'obj', 'classes']), MODULES = ['pom.xml', 'build.gradle', 'build.gradle.kts', 'package.json', '.git', '.classpath'];
const windows = process.platform === 'win32', fold = text => windows ? text.toLowerCase() : text;
const hashOf = bytes => createHash('sha256').update(bytes).digest('hex');
const base = file => file.slice(file.lastIndexOf('/') + 1);
const under = (folder, file) => folder === '' || fold(file) === fold(folder) || fold(file).startsWith(`${fold(folder)}/`);
const rowOf = ({ name, size, time, hash }) => [name, size, time, hash];
const isSame = (one, other) => one === other || Boolean(one && other) && ['name', 'size', 'time', 'hash'].every(key => one[key] === other[key]);
const missing = error => ['ENOENT', 'ENOTDIR'].includes(error?.code);

/** Adds lines to a file. Its last line can be cut off, when a window ended or the disk was full in the middle of it: nothing may follow that. */
async function addLines(file, text) {
  const [last] = await partOf(file, 1, size => size - 1);
  await fs.promises.appendFile(file, last === undefined || last === 10 ? text : `\n${text}`);
}
/** Some bytes of a file, none when there is no such file. */
async function partOf(file, length, from = () => 0) {
  const handle = await fs.promises.open(file).catch(error => { if (missing(error)) return undefined; throw error; });
  if (!handle) return Buffer.alloc(0);
  try { const { size } = await handle.stat(); return size ? (await handle.read(Buffer.alloc(length), 0, length, from(size))).buffer : Buffer.alloc(0); } finally { await handle.close(); }
}

/** Puts a file in place in one step. Windows refuses that for a moment while another program, such as a virus scanner, has the old one open. */
async function replace(file, content) {
  const part = `${file}.${randomUUID().slice(0, 8)}`;
  await fs.promises.writeFile(part, content);
  for (let attempt = 1; ; attempt++) {
    try { return await fs.promises.rename(part, file); }
    catch (error) {
      if (attempt === 10 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) { await fs.promises.rm(part, { force: true }).catch(() => {}); throw error; }
      await new Promise(done => setTimeout(done, attempt * 20));
    }
  }
}

// A content is known by its hash. `null` stands for a file that was too large to keep, `undefined` for no file.
class LocalHistoryStore {
  // #folders: how many of #files lie below each folder. #unsaved: the files that were seen in another way since #save. #list: the id of files.json, and #lines how many lines follow it.
  // #said: how the log leaves each file, { entry, change, hash }. #log: which file the log is, and how far it was read. #written: the lines of this window behind that.
  #entries = []; #byId = new Map(); #said = new Map(); #log = { at: 0 }; #written = new Set();
  #files = new Map(); #folders = new Map(); #unsaved = new Set(); #list; #lines = Infinity; #modules = new Map(); #queue = Promise.resolve(); #ready; #disposed = false;
  /** `root`: the folder, `directory`: where its history is kept. */
  constructor({ root, directory, now = Date.now, limits = {} }) {
    this.root = path.resolve(root); this.directory = directory; this.now = now; this.limits = { ...LIMITS, ...limits };
  }
  #skips(name, parent) {
    if (SKIPPED.has(name)) return true;
    if (!OUTPUT.has(name)) return false;
    if (parent === '') return true;
    if (!this.#modules.has(parent)) this.#modules.set(parent, MODULES.some(file => fs.existsSync(path.join(this.absolute(parent), file))));
    return this.#modules.get(parent);
  }
  /** The path below the root with `/`, '' for the root itself, undefined for a file that has no history here. */
  relative(file) {
    const at = path.relative(this.root, path.resolve(file));
    if (at === '') return '';
    if (at === '..' || at.startsWith(`..${path.sep}`) || path.isAbsolute(at)) return undefined;
    const parts = at.split(path.sep);
    return parts.some((name, index) => this.#skips(name, parts.slice(0, index).join('/'))) ? undefined : parts.join('/');
  }
  absolute(file) { return path.join(this.root, ...file.split('/')); }
  #count(key, by) {
    for (let end = key.lastIndexOf('/'); end > 0; end = key.lastIndexOf('/', end - 1)) { const folder = key.slice(0, end), number = (this.#folders.get(folder) ?? 0) + by; if (number) this.#folders.set(folder, number); else this.#folders.delete(folder); }
  }
  #put(key, file) { if (!this.#files.has(key)) this.#count(key, 1); this.#files.set(key, file); this.#unsaved.add(key); }
  #drop(key) { if (this.#files.delete(key)) this.#count(key, -1); this.#unsaved.add(key); }
  /** The files that were seen at a path or below it: [[key, file]]. All of them are looked through for a folder only. */
  #seen(name) {
    const at = fold(name), only = this.#files.get(at), found = [];
    if (at !== '' && !this.#folders.has(at)) return only ? [[at, only]] : [];
    for (const [key, file] of this.#files) if (at === '' || key === at || key.startsWith(`${at}/`)) found.push([key, file]);
    return found;
  }
  #run(work) { const run = this.#queue.then(work); this.#queue = run.catch(() => {}); return run; }
  /** Everything that was told so far is in the log. */
  settled() { return this.#run(async () => { await this.#hear().catch(() => {}); await this.#save(); }); }

  async #load() {
    await fs.promises.mkdir(this.directory, { recursive: true });
    const lines = await this.#hear(), seen = await this.#readList();
    for (const [key, file] of seen.files) this.#put(key, file);
    this.#unsaved.clear();
    const days = [...new Set(this.#entries.map(entry => new Date(entry.time).toDateString()))], kept = new Set(days.slice(-this.limits.days));
    const stay = this.#entries.filter(entry => kept.has(new Date(entry.time).toDateString())).slice(-this.limits.entries);
    if (stay.length < this.#entries.length || lines > stay.length + 200) { this.#entries = stay; await this.#rewrite(); await this.#sweep(); }
    return { first: !seen.isThere };
  }
  /** Takes in the lines that other windows have written into the log since the last look: how many. The first look reads all of it. */
  async #hear() {
    const handle = await fs.promises.open(path.join(this.directory, 'log.jsonl')).catch(error => { if (missing(error)) return undefined; throw error; });
    if (!handle) return 0;
    let lines;
    try {
      const { ino, size } = await handle.stat({ bigint: true });
      // Another window has written the log anew, without the days that are over.
      if (ino !== this.#log.ino || size < this.#log.at) { this.#log = { ino, at: 0 }; this.#entries = []; for (const known of [this.#byId, this.#said, this.#written]) known.clear(); }
      const bytes = Buffer.alloc(Number(size) - this.#log.at), { bytesRead } = bytes.length ? await handle.read(bytes, 0, bytes.length, this.#log.at) : { bytesRead: 0 };
      // What stands behind the last end of a line is being written, or was cut off when the IDE ended.
      const end = bytes.subarray(0, bytesRead).lastIndexOf(10) + 1; this.#log.at += end; lines = bytes.toString('utf8', 0, end).split('\n');
    } finally { await handle.close(); }
    for (const line of lines) if (line && !this.#written.delete(line)) try { const entry = JSON.parse(line); if (entry?.id && Array.isArray(entry.changes)) this.#take(entry); } catch { /* not a whole line */ }
    return lines.length;
  }
  /** Puts an entry of the log, or one that comes into it, behind the others. A later line of the same id replaces the earlier one. Undefined when the log says all of it already. */
  #take(line) {
    const known = this.#byId.get(line.id), changes = this.#newsOf(line);
    if (line.changes.length && !changes.length) { if (known) this.#leave(known); return undefined; }
    const entry = Object.assign(known ?? {}, line, { changes });
    if (!known) { this.#entries.push(entry); this.#byId.set(entry.id, entry); if (this.#entries.length > this.limits.entries) this.#leave(this.#entries[0]); }
    for (const change of changes) { if (change.from !== undefined) this.#said.set(fold(change.from), { entry, change }); this.#said.set(fold(change.file), { entry, change, hash: change.after }); }
    return entry;
  }
  #leave(entry) { const at = this.#entries.indexOf(entry); if (at >= 0) this.#entries.splice(at, 1); this.#byId.delete(entry.id); }
  /** The changes that leave a file in another way than the log does. One that stands there as a change from outside only is taken from that entry when `name` says more. */
  #newsOf({ id, name, time, changes }) {
    const taken = new Map(), news = changes.filter(({ file, from, after }) => {
      const places = [[file, after], ...from !== undefined && fold(from) !== fold(file) ? [[from, undefined]] : []];
      // Nothing is known of a content that was too large but that it is there: only one of the same moment counts as the same.
      const twins = places.map(([place, hash]) => { const said = this.#said.get(fold(place)); return said && said.entry.id !== id && said.hash === hash && (hash !== null || Math.abs(time - said.entry.time) < this.limits.merge) ? said : undefined; }).filter(Boolean);
      const outside = name === OUTSIDE ? [] : twins.filter(({ entry }) => entry.name === OUTSIDE);
      for (const { entry, change } of outside) taken.set(entry, (taken.get(entry) ?? new Set()).add(change));
      return twins.length < places.length || outside.length > 0;
    });
    for (const [entry, gone] of taken) { entry.changes = entry.changes.filter(change => !gone.has(change)); if (!entry.changes.length) this.#leave(entry); }
    return news;
  }
  /** Which list files.json holds now, without reading all of it. */
  async #listNow() { return /^\{"id":"(\w+)"/u.exec(await partOf(path.join(this.directory, 'files.json'), 40))?.[1]; }
  /** The list of all files as it stands on the disk, with the lines that follow it. The next lines are written for this list. */
  async #readList() {
    // One that the computer cut off when it went down is no list, and the next one is written in its place.
    const seen = await fs.promises.readFile(path.join(this.directory, 'files.json'), 'utf8').then(JSON.parse).catch(() => undefined), files = new Map();
    const put = (key, [name, size, time, hash]) => files.set(key, { name, size, time, hash: hash ?? null });
    for (const row of seen?.files ?? []) put(fold(row[0]), row);
    this.#list = seen?.id; this.#lines = Infinity;
    if (seen?.id) {
      const later = await fs.promises.readFile(path.join(this.directory, 'files.jsonl'), 'utf8').catch(error => { if (missing(error)) return ''; throw error; }), lines = later.split('\n');
      for (const line of lines) if (line) try { const [list, key, row] = JSON.parse(line); if (list !== seen.id) continue; if (row) put(key, row); else files.delete(key); } catch { /* not a whole line */ }
      this.#lines = lines.length - 1;
      // Its lines are gone when another window has just written the next list.
      if (await this.#listNow() !== seen.id) return this.#readList();
    }
    return { isThere: Boolean(seen), files };
  }
  /**
   * What another window wrote into the list joined with what this one has seen: { files, own }, all files and the keys of those that this window
   * has to write. Where the two differ the one is right who knows the file as it is now.
   */
  async #join(theirs, unsaved) {
    const files = new Map(this.#files), own = new Set(unsaved);
    for (const key of new Set([...theirs.keys(), ...files.keys()])) {
      const mine = this.#files.get(key), other = theirs.get(key);
      if (own.has(key) || isSame(mine, other)) continue;
      const about = await fs.promises.lstat(this.absolute((mine ?? other).name)).catch(() => undefined), isThere = Boolean(about?.isFile());
      if (mine ? isThere && mine.size === about.size && mine.time === about.mtimeMs : !isThere) own.add(key);
      else if (other) files.set(key, other); else files.delete(key);
    }
    return { files, own: [...own] };
  }
  async #rewrite() {
    const file = path.join(this.directory, 'log.jsonl');
    await replace(file, this.#entries.map(entry => `${JSON.stringify(entry)}\n`).join(''));
    // The next look reads the new file from its start, together with what another window has added by then.
    this.#log = { at: 0 };
  }
  async #sweep() {
    const used = new Set([...this.#files.values()].map(({ hash }) => hash));
    for (const { changes } of this.#entries) for (const { before, after } of changes) { used.add(before); used.add(after); }
    const all = path.join(this.directory, 'content');
    for (const part of await fs.promises.readdir(all).catch(() => [])) for (const name of await fs.promises.readdir(path.join(all, part)).catch(() => [])) {
      if (!used.has(name)) await fs.promises.unlink(path.join(all, part, name)).catch(() => {});
    }
  }
  async #save() {
    const unsaved = [...this.#unsaved], later = path.join(this.directory, 'files.jsonl'); let keys = unsaved, files = this.#files;
    if (!unsaved.length) return;
    this.#unsaved.clear();
    try {
      // When another window has written the list, or this one is about to, what the others have seen counts as well.
      if (await this.#listNow() !== this.#list || this.#lines + keys.length > this.limits.lines) ({ files, own: keys } = await this.#join((await this.#readList()).files, unsaved));
      if (this.#lines + keys.length <= this.limits.lines) {
        await addLines(later, keys.map(key => { const file = this.#files.get(key); return `${JSON.stringify(file ? [this.#list, key, rowOf(file)] : [this.#list, key])}\n`; }).join(''));
        this.#lines += keys.length;
      } else {
        const id = randomUUID().slice(0, 8);
        await replace(path.join(this.directory, 'files.json'), JSON.stringify({ id, files: [...files.values()].map(rowOf) })); this.#list = id;
        // The old lines say nothing about this list, so they may stay while another program keeps them from going.
        await fs.promises.rm(later, { force: true }).then(() => { this.#lines = 0; }, () => {});
      }
    } catch (error) { for (const key of unsaved) this.#unsaved.add(key); this.#lines = Infinity; throw error; }
  }

  async #keep(bytes) {
    const hash = hashOf(bytes), folder = path.join(this.directory, 'content', hash.slice(0, 2)), file = path.join(folder, hash);
    if (fs.existsSync(file)) return hash;
    await fs.promises.mkdir(folder, { recursive: true });
    await replace(file, await gzip(bytes, { level: 1 }));
    return hash;
  }
  /** The bytes of a content, undefined when they were not kept. */
  async content(hash) {
    if (!/^[0-9a-f]{64}$/u.test(hash ?? '')) return undefined;
    return fs.promises.readFile(path.join(this.directory, 'content', hash.slice(0, 2), hash)).then(gunzip, error => { if (missing(error)) return undefined; throw error; });
  }
  /** How a file is now: { size, time, hash }, undefined when there is none. `known`: how it was last seen, under this name or the one before. */
  async #look(name, known = this.#files.get(fold(name))) {
    const file = this.absolute(name);
    const stat = await fs.promises.lstat(file).catch(error => { if (missing(error)) return undefined; throw error; });
    if (!stat?.isFile()) return undefined;
    if (known && known.size === stat.size && known.time === stat.mtimeMs) return known;
    if (stat.size > this.limits.file) return { name, size: stat.size, time: stat.mtimeMs, hash: null };
    const bytes = await fs.promises.readFile(file).catch(error => { if (missing(error)) return undefined; throw error; });
    return bytes && { name, size: stat.size, time: stat.mtimeMs, hash: await this.#keep(bytes) };
  }
  async #walk(folder, each, signal) {
    const below = await fs.promises.readdir(this.absolute(folder), { withFileTypes: true }).catch(error => { if (missing(error) || ['EACCES', 'EPERM'].includes(error.code)) return []; throw error; });
    for (const entry of below) {
      if (signal?.aborted || this.#disposed) return;
      const name = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.isDirectory()) { if (!this.#skips(entry.name, folder)) await this.#walk(name, each, signal); }
      else if (entry.isFile()) await each(name);
    }
  }
  /** Reads the folder. What changed since the folder was last seen becomes one entry. */
  scan({ name = OUTSIDE, signal } = {}) {
    return this.#ready ??= this.#run(async () => {
      const { first } = await this.#load(), seen = new Set(), changes = [];
      let total = 0;
      await this.#walk('', async file => {
        seen.add(fold(file));
        const known = this.#files.get(fold(file));
        if (!known && (this.#files.size >= this.limits.files || total > this.limits.total)) return;
        const now = await this.#look(file).catch(() => known);
        if (!now || now === known) return;
        total += now.size; this.#put(fold(file), now);
        if (!first && known?.hash !== now.hash) changes.push(known ? { kind: 'modify', file, before: known.hash, after: now.hash } : { kind: 'create', file, after: now.hash });
      }, signal);
      if (!signal?.aborted && !this.#disposed) for (const [key, { name: file, hash }] of [...this.#files]) if (!seen.has(key)) {
        changes.push({ kind: 'delete', file, before: hash }); this.#drop(key);
      }
      if (changes.length) await this.#add({ name, changes });
      // What could not be written is tried again with the next change.
      await this.#save().catch(() => {});
    });
  }
  async #add({ name, changes: found, kind, system }) {
    // Another window may have written the same down. When the log cannot be read just now, the next look finds out.
    await this.#hear().catch(() => {});
    const time = this.now(), changes = this.#newsOf({ name, time, changes: found }), last = this.#entries.at(-1), [only] = changes;
    if (found.length && !only) return undefined;
    const write = async line => { const entry = this.#take(line), text = JSON.stringify(entry); this.#written.add(text); await addLines(path.join(this.directory, 'log.jsonl'), `${text}\n`); return entry; };
    // Saving the same file again and again while one types is one change.
    if (last && changes.length === 1 && only.kind === 'modify' && last.name === name && last.changes.length === 1 && last.changes[0].kind === 'modify' && last.changes[0].file === only.file && last.changes[0].after === only.before && time - last.time < this.limits.merge) {
      return write({ ...last, changes: [{ ...last.changes[0], after: only.after }] });
    }
    return write({ id: randomUUID(), time, name, ...(kind && { kind }), ...(system && { system }), changes });
  }
  /**
   * Compares files or folders with how they were last seen and writes the difference down, but for what another window has written down already.
   * `name`: what happened, or a function of the changes. `moved`: [[from, to]] for what was renamed.
   */
  async record(paths, name, { kind, moved = [] } = {}) {
    await this.scan();
    return this.#run(async () => {
      const changes = [], done = new Set();
      for (const [from, to] of moved) {
        const old = this.relative(from), next = this.relative(to);
        if (old === undefined || next === undefined) { paths = [...paths, from, to]; continue; }
        for (const [key, known] of this.#seen(old)) {
          const file = next + known.name.slice(old.length), now = await this.#look(file, known);
          if (!now) continue;
          this.#drop(key); this.#put(fold(file), { ...now, name: file }); done.add(fold(file));
          changes.push({ kind: 'rename', from: known.name, file, before: known.hash, after: now.hash });
        }
      }
      const look = async file => {
        const key = fold(file);
        if (done.has(key)) return;
        done.add(key);
        const known = this.#files.get(key), now = await this.#look(file);
        if (!known && !now || now === known) return;
        if (now) this.#put(key, now); else this.#drop(key);
        if (known?.hash === now?.hash && known && now && now.hash !== null) return;
        changes.push(!known ? { kind: 'create', file, after: now.hash } : !now ? { kind: 'delete', file: known.name, before: known.hash } : { kind: 'modify', file, before: known.hash, after: now.hash });
      };
      for (const given of paths) {
        const file = this.relative(given);
        if (file === undefined) continue;
        const stat = await fs.promises.lstat(this.absolute(file)).catch(() => undefined);
        if (stat?.isDirectory()) await this.#walk(file, look);
        else if (file) await look(file);
        // What was seen here and is gone: files below a folder, also when a file has taken its place, and a file whose place a folder has taken.
        for (const [key, { name: known }] of this.#seen(file)) if (!done.has(key)) await look(known);
      }
      const entry = changes.length ? await this.#add({ name: typeof name === 'function' ? name(changes) : name, changes, kind }) : undefined;
      await this.#save().catch(() => {});
      return entry;
    });
  }
  /** A label is a place in the history without a change. The `system` ones can be hidden. */
  async label(name, { system = false } = {}) { await this.scan(); return this.#run(() => this.#add({ name, changes: [], kind: 'label', system })); }

  // Newest first, with the name the file or folder had when the change was done.
  #about(target) {
    const rows = []; let file = target;
    for (const entry of [...this.#entries].reverse()) {
      const touched = entry.changes.filter(change => under(file, change.file) || change.from !== undefined && under(file, change.from));
      if (touched.length || !entry.changes.length) rows.push({ entry, file, touched });
      const move = touched.find(change => change.kind === 'rename' && fold(change.file) === fold(file));
      if (move) file = move.from;
    }
    return rows;
  }
  /** The rows of the list of a file or folder. `text`: only those whose file has the text; `names`: only those that touched a file with such a name. */
  async rows(target, { text, names } = {}) {
    await this.scan(); await this.settled();
    let rows = this.#about(target);
    if (names) rows = rows.filter(({ touched }) => touched.some(({ file, from }) => [file, from].some(name => name && fold(base(name)).includes(fold(names)))));
    if (text) {
      const found = new Map(), kept = [], wanted = text.replace(/\r\n/gu, '\n').toLowerCase();
      for (const row of rows) {
        const hash = this.#before(target, row.entry.id)?.hash;
        if (hash && !found.has(hash)) found.set(hash, (await this.content(hash))?.toString('utf8').replace(/\r\n/gu, '\n').toLowerCase().includes(wanted) ?? false);
        if (hash && found.get(hash)) kept.push(row);
      }
      rows = kept;
    }
    return rows.map(({ entry: { id, time, name, kind, system } }) => ({ id, time, name, ...(kind && { kind }), ...(system && { system }) }));
  }
  #before(file, id) { return this.#compare(file, [id], false).find(change => fold(change.file ?? change.was) === fold(file)) ?? { file, was: file, hash: this.#files.get(fold(file))?.hash, now: this.#files.get(fold(file))?.hash }; }
  /**
   * What lies between the state before the oldest of the entries and now, or with `next` the state after the newest of them.
   * Each: { file: its name at the end, was: its name at the start, hash: the content at the start, now: the content at the end }.
   */
  #compare(target, ids, next) {
    const chosen = new Set(ids), at = this.#entries.map(({ id }) => chosen.has(id)), oldest = at.indexOf(true), newest = next ? at.lastIndexOf(true) : this.#entries.length - 1, states = [], byName = new Map();
    if (oldest < 0) throw Error('This entry is no longer in the history.');
    for (let index = newest; index >= oldest; index--) for (const change of [...this.#entries[index].changes].reverse()) {
      const key = fold(change.file); let state = byName.get(key);
      if (!state) { state = change.kind === 'delete' ? { was: change.file } : { file: change.file, now: change.after, was: change.file, hash: change.after }; states.push(state); }
      byName.delete(key);
      if (change.kind === 'create') { state.was = undefined; state.hash = undefined; continue; }
      state.hash = change.before; state.was = change.from ?? change.file;
      byName.set(fold(state.was), state);
    }
    // A file that went away and came back is one file.
    for (const state of states) if (state.file !== undefined && state.was === undefined) {
      const gone = states.find(other => other.file === undefined && other.was !== undefined && fold(other.was) === fold(state.file));
      if (gone) { state.was = gone.was; state.hash = gone.hash; gone.was = undefined; }
    }
    return states.filter(({ file, was, hash, now }) => (file !== undefined || was !== undefined) && (file !== was || hash !== now || hash === null) && (under(target, file ?? '\0') || under(target, was ?? '\0')));
  }
  /** The files that differ, sorted by name: { file, was, kind, before, after } with the hashes of the contents. */
  async changes(target, ids, { next = false } = {}) {
    await this.scan(); await this.settled();
    return this.#compare(target, ids, next).map(({ file, was, hash, now }) => ({ file: file ?? was, ...(was !== undefined && was !== file && file !== undefined && { was }), kind: was === undefined ? 'create' : file === undefined ? 'delete' : was === file ? 'modify' : 'rename', before: hash, after: now }))
      .sort((left, right) => left.file.localeCompare(right.file));
  }
  /** A file before an entry: { name, hash }. No hash: there was no such file. */
  async before(file, id) { await this.scan(); await this.settled(); const { was, hash } = this.#before(file, id); return { name: was, hash }; }
  has(file) { return this.#files.has(fold(file)); }
  async dispose() { this.#disposed = true; await this.#run(async () => { if (this.#ready) await this.#save(); }).catch(() => {}); }
}

module.exports = { LocalHistoryStore, OUTSIDE };
