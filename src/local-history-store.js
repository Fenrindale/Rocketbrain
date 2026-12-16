'use strict';

// Local History of one folder: what its files were before every change, for some days. It works without version control. The log names
// each change (`log.jsonl`), the contents lie compressed under their hash, and `files.json` says how the files were last seen, so that
// changes made while the IDE was closed are found as well.

const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');
const zlib = require('node:zlib');

const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);
const LIMITS = { file: 2 * 1024 * 1024, files: 50_000, total: 400 * 1024 * 1024, days: 5, merge: 15_000, entries: 10_000 };
const SKIPPED = new Set(['.git', '.hg', '.svn', '.gradle', '.vscode', 'node_modules', '.venv', 'venv', '__pycache__', '.next', '.cache', '.settings']);
// What a build writes, when it stands in the root or beside the file of a module. Elsewhere it may be a package of that name.
const OUTPUT = new Set(['target', 'build', 'out', 'dist', 'bin', 'obj', 'classes']), MODULES = ['pom.xml', 'build.gradle', 'build.gradle.kts', 'package.json', '.git', '.classpath'];
const windows = process.platform === 'win32', fold = text => windows ? text.toLowerCase() : text;
const hashOf = bytes => createHash('sha256').update(bytes).digest('hex');
const base = file => file.slice(file.lastIndexOf('/') + 1);
const under = (folder, file) => folder === '' || fold(file) === fold(folder) || fold(file).startsWith(`${fold(folder)}/`);
const missing = error => ['ENOENT', 'ENOTDIR'].includes(error?.code);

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
  #entries = []; #files = new Map(); #modules = new Map(); #queue = Promise.resolve(); #ready; #saving; #dirty = false; #disposed = false;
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
  #run(work) { const run = this.#queue.then(work); this.#queue = run.catch(() => {}); return run; }
  /** Everything that was told so far is in the log. */
  settled() { return this.#run(async () => { await this.#save(); }); }

  async #load() {
    await fs.promises.mkdir(this.directory, { recursive: true });
    const byId = new Map(), log = await fs.promises.readFile(path.join(this.directory, 'log.jsonl'), 'utf8').catch(error => { if (missing(error)) return ''; throw error; });
    // A line that was cut off when the IDE ended is left out. A later line of the same id replaces the earlier one.
    for (const line of log.split('\n')) { if (!line) continue; try { const entry = JSON.parse(line); if (entry?.id && Array.isArray(entry.changes)) byId.set(entry.id, entry); } catch { /* not a whole line */ } }
    this.#entries = [...byId.values()];
    const seen = await fs.promises.readFile(path.join(this.directory, 'files.json'), 'utf8').then(JSON.parse, () => undefined);
    for (const [name, size, time, hash] of seen?.files ?? []) this.#files.set(fold(name), { name, size, time, hash: hash ?? null });
    const days = [...new Set(this.#entries.map(entry => new Date(entry.time).toDateString()))], kept = new Set(days.slice(-this.limits.days));
    const stay = this.#entries.filter(entry => kept.has(new Date(entry.time).toDateString())).slice(-this.limits.entries);
    if (stay.length < byId.size || log.split('\n').length > byId.size + 200) { this.#entries = stay; await this.#rewrite(); await this.#sweep(); }
    return { first: !seen };
  }
  async #rewrite() {
    await replace(path.join(this.directory, 'log.jsonl'), this.#entries.map(entry => `${JSON.stringify(entry)}\n`).join(''));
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
    clearTimeout(this.#saving); this.#saving = undefined;
    if (!this.#dirty) return;
    this.#dirty = false;
    try { await replace(path.join(this.directory, 'files.json'), JSON.stringify({ files: [...this.#files.values()].map(({ name, size, time, hash }) => [name, size, time, hash]) })); }
    catch (error) { this.#dirty = true; throw error; }
  }
  #changed() { this.#dirty = true; if (!this.#disposed) { this.#saving ??= setTimeout(() => { void this.#run(() => this.#save()).catch(() => {}); }, 5000); this.#saving.unref?.(); } }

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
  /** How a file is now: { size, time, hash }, undefined when there is none. */
  async #look(name) {
    const file = this.absolute(name);
    const stat = await fs.promises.lstat(file).catch(error => { if (missing(error)) return undefined; throw error; });
    if (!stat?.isFile()) return undefined;
    const known = this.#files.get(fold(name));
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
  scan({ name = 'External change', signal } = {}) {
    return this.#ready ??= this.#run(async () => {
      const { first } = await this.#load(), seen = new Set(), changes = [];
      let total = 0;
      await this.#walk('', async file => {
        seen.add(fold(file));
        const known = this.#files.get(fold(file));
        if (!known && (this.#files.size >= this.limits.files || total > this.limits.total)) return;
        const now = await this.#look(file).catch(() => known);
        if (!now || now === known) return;
        total += now.size; this.#files.set(fold(file), now); this.#changed();
        if (!first && known?.hash !== now.hash) changes.push(known ? { kind: 'modify', file, before: known.hash, after: now.hash } : { kind: 'create', file, after: now.hash });
      }, signal);
      if (!signal?.aborted && !this.#disposed) for (const [key, { name: file, hash }] of [...this.#files]) if (!seen.has(key)) {
        changes.push({ kind: 'delete', file, before: hash }); this.#files.delete(key); this.#changed();
      }
      if (changes.length) await this.#add({ name, changes });
      await this.#save();
    });
  }
  async #add({ name, changes, kind, system }) {
    const last = this.#entries.at(-1), time = this.now(), [only] = changes;
    // Saving the same file again and again while one types is one change.
    if (last && changes.length === 1 && only.kind === 'modify' && last.name === name && last.changes.length === 1 && last.changes[0].kind === 'modify' && last.changes[0].file === only.file && last.changes[0].after === only.before && time - last.time < this.limits.merge) {
      last.changes[0].after = only.after;
      await fs.promises.appendFile(path.join(this.directory, 'log.jsonl'), `${JSON.stringify(last)}\n`);
      return last;
    }
    const entry = { id: randomUUID(), time, name, ...(kind && { kind }), ...(system && { system }), changes };
    this.#entries.push(entry); if (this.#entries.length > this.limits.entries) this.#entries.shift();
    await fs.promises.appendFile(path.join(this.directory, 'log.jsonl'), `${JSON.stringify(entry)}\n`);
    return entry;
  }
  /**
   * Compares files or folders with how they were last seen and writes the difference down.
   * `name`: what happened, or a function of the changes. `moved`: [[from, to]] for what was renamed.
   */
  async record(paths, name, { kind, moved = [] } = {}) {
    await this.scan();
    return this.#run(async () => {
      const changes = [], done = new Set();
      for (const [from, to] of moved) {
        const old = this.relative(from), next = this.relative(to);
        if (old === undefined || next === undefined) { paths = [...paths, from, to]; continue; }
        for (const [key, known] of [...this.#files]) if (under(old, known.name)) {
          const file = next + known.name.slice(old.length), now = await this.#look(file);
          if (!now) continue;
          this.#files.delete(key); this.#files.set(fold(file), { ...now, name: file }); done.add(fold(file));
          changes.push({ kind: 'rename', from: known.name, file, before: known.hash, after: now.hash });
        }
      }
      const look = async file => {
        const key = fold(file);
        if (done.has(key)) return;
        done.add(key);
        const known = this.#files.get(key), now = await this.#look(file);
        if (!known && !now || now === known) return;
        if (now) this.#files.set(key, now); else this.#files.delete(key);
        this.#changed();
        if (known?.hash === now?.hash && known && now && now.hash !== null) return;
        changes.push(!known ? { kind: 'create', file, after: now.hash } : !now ? { kind: 'delete', file: known.name, before: known.hash } : { kind: 'modify', file, before: known.hash, after: now.hash });
      };
      for (const given of paths) {
        const file = this.relative(given);
        if (file === undefined) continue;
        const stat = await fs.promises.lstat(this.absolute(file)).catch(() => undefined);
        if (stat?.isDirectory()) await this.#walk(file, look);
        else if (file) await look(file);
        for (const { name: known } of [...this.#files.values()]) if (known !== file && under(file, known) && !done.has(fold(known))) await look(known);
      }
      if (!changes.length) return undefined;
      this.#changed();
      return this.#add({ name: typeof name === 'function' ? name(changes) : name, changes, kind });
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
  async dispose() { this.#disposed = true; clearTimeout(this.#saving); await this.#run(async () => { if (this.#ready) await this.#save(); }).catch(() => {}); }
}

module.exports = { LocalHistoryStore };
