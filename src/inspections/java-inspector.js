'use strict';

const { execFile, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { inspectorSources } = require('./inspector-sources');

// Runs the Java inspector (runtime/java-inspections) beside the Java engine: it uses the engine's JDK and its compiler, and is compiled
// itself once for each of their versions.

// The plugins of the engine that its parser needs without the rest of Eclipse.
const PLUGINS = ['org.eclipse.jdt.core_', 'org.eclipse.jdt.core.compiler.batch_', 'org.eclipse.core.resources_', 'org.eclipse.core.runtime_', 'org.eclipse.equinox.common_', 'org.eclipse.osgi_',
  'org.eclipse.core.jobs_', 'org.eclipse.core.contenttype_', 'org.eclipse.equinox.preferences_', 'org.eclipse.text_', 'org.osgi.service.prefs_'];
// Where the compiled inspector stands in the engine's folder of the desktop app.
const INSPECTOR_FOLDER = 'java-inspections';
const program = name => process.platform === 'win32' ? `${name}.exe` : name, spoken = /^(?:_JAVA_OPTIONS|JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|CLASSPATH)$/iu;
// VS Code writes the letter of a drive small, the Java engine writes it big: the compiler would take one file for two.
const plain = value => { const text = String(value).replace(/^[a-z](?=:[\\/])/u, letter => letter.toUpperCase()); if (/[\t\r\n]/u.test(text)) throw Error('A path of the project holds a line break or a tab.'); return text; };
const clean = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !spoken.test(name)));
const escaped = text => text.replaceAll('\\', '\\\\').replaceAll('\t', '\\t').replaceAll('\r', '\\r').replaceAll('\n', '\\n');
const unescaped = text => text.replace(/\\([\\tnr])/gu, (_, letter) => ({ '\\': '\\', t: '\t', n: '\n', r: '\r' })[letter]);

const preparing = new Map(), prepared = 'Inspector.class';
/** engine: { javaHome, serverPath, root }. Answers the classpath of the inspector. The desktop app has it compiled in the folder of its engine
 * (scripts/java-engine-bundle.js); where it isn't there for this engine and these sources, it is compiled into the folder. */
function prepareInspector(engine, folder) {
  const plugins = path.join(engine.serverPath, 'plugins'), names = fs.readdirSync(plugins), jars = PLUGINS.map(start => names.filter(name => name.startsWith(start) && name.endsWith('.jar')).sort().at(-1)).filter(Boolean).map(name => path.join(plugins, name));
  if (!jars.length) throw Error('The Java engine has no compiler that can inspect code.');
  const sources = inspectorSources();
  const id = crypto.createHash('sha256').update(JSON.stringify([sources, jars.map(file => path.basename(file)), fs.readFileSync(path.join(engine.javaHome, 'release'), 'utf8')])).digest('hex').slice(0, 20), classes = path.join(folder, id);
  const carried = engine.root && path.join(engine.root, INSPECTOR_FOLDER, id); if (carried && fs.existsSync(path.join(carried, prepared))) return Promise.resolve([...jars, carried]);
  const classpath = [...jars, classes];
  if (fs.existsSync(path.join(classes, prepared))) return Promise.resolve(classpath);
  if (!preparing.has(classes)) preparing.set(classes, (async () => {
    await fs.promises.mkdir(folder, { recursive: true }); const work = await fs.promises.mkdtemp(path.join(folder, 'new-'));
    try {
      const made = path.join(work, 'classes'); await fs.promises.mkdir(made); for (const [name, text] of Object.entries(sources)) await fs.promises.writeFile(path.join(work, name), text);
      // Only the names, from the folder they are in: Windows takes no command line with some hundred whole paths.
      await new Promise((resolve, reject) => execFile(path.join(engine.javaHome, 'bin', program('javac')), ['-J-Duser.language=en', '-nowarn', '-proc:none', '-encoding', 'UTF-8', '-cp', jars.join(path.delimiter), '-d', made, ...Object.keys(sources)],
        { cwd: work, env: clean(), windowsHide: true, encoding: 'utf8', timeout: 300_000, maxBuffer: 16 * 1024 * 1024 }, (error, _out, stderr) => error ? reject(Error(`The Java inspector could not be prepared. ${String(stderr || error.message).trim().split(/\r?\n/u)[0]}`)) : resolve()));
      // A virus scanner can hold the new files for a moment, and another window may have been faster.
      for (let turn = 0; ; turn++) {
        try { await fs.promises.rename(made, classes); break; }
        catch (error) { if (fs.existsSync(path.join(classes, prepared))) break; if (turn > 40 || !/^(?:EPERM|EACCES|EBUSY)$/u.test(error.code)) throw error; await new Promise(resolve => { setTimeout(resolve, 250); }); }
      }
      return classpath;
    } finally { await fs.promises.rm(work, { recursive: true, force: true }).catch(() => {}); }
  })().finally(() => preparing.delete(classes)));
  return preparing.get(classes);
}

const FLAGS = ['-Dfile.encoding=UTF-8', '-Duser.language=en', '--enable-native-access=ALL-UNNAMED', '--sun-misc-unsafe-memory-access=allow'];
// The editor asks with the same modules and the same list of files after every key, so what is made of them is made once.
const keep = () => { const kept = new WeakMap(); return (item, make) => { if (!kept.has(item)) kept.set(item, make(item)); return kept.get(item); }; }, lomboks = keep(), written = keep();
// The agent of Lombok lets the compiler see what its annotations make.
const lombokOf = modules => modules.flatMap(item => lomboks(item, ({ classpath }) => classpath.filter(file => /^lombok-\d[\w.-]*\.jar$/iu.test(path.basename(file))))).find(file => fs.existsSync(file)), agent = lombok => lombok ? [`-javaagent:${lombok}=ECJ`] : [];
const settings = ({ level, preview, system, sources, classpath }) => ['module', `level\t${level}`, ...preview ? ['preview'] : [], ...system ? [`system\t${plain(system)}`] : [], ...sources.map(item => `sources\t${plain(item)}`), ...classpath.map(item => `classpath\t${plain(item)}`)];
const settingsOf = module => written(module, item => [...settings(item), ...item.roots?.map(root => `root\t${plain(root)}`) ?? []].join('\n'));

const asked = ({ checks, names, options, texts }) => [...Object.entries(options).map(([name, value]) => `option\t${name}\t${value}`), ...checks.map(id => `check\t${id}`), ...names.map(([number, id]) => `name\t${number}\t${id}`), ...texts.map(file => `text\t${plain(file)}`)];

/** What the inspector wrote: the problems of each file, and the declarations they stand in. */
function readInspection(text) {
  const files = new Map(), owners = new Map(); let now, last, way, isDone = false;
  for (const line of Array.isArray(text) ? text : text.split(/\r?\n/u)) {
    const [what, ...parts] = line.split('\t');
    if (what === 'in') { const number = Number(parts[0]); if (!files.has(number)) files.set(number, []); now = files.get(number); }
    else if (what === 'owner') { const [number, up, kind, access, isStatic, from, start, end, label] = parts; owners.set(Number(number), { up: Number(up) || undefined, kind, access, isStatic: isStatic === 'static', from: Number(from), start: Number(start), end: Number(end), label: unescaped(label) }); }
    else if (what === 'problem') { const [id, start, end, level, owner, message] = parts; now.push(last = { id, start: Number(start), end: Number(end), ...level ? { level } : {}, ...Number(owner) ? { owner: Number(owner) } : {}, message: unescaped(message) }); }
    else if (what === 'statement') last.statement = { start: Number(parts[0]), declares: parts[1] === '1' };
    else if (what === 'parameter') last.parameter = Number(parts[0]);
    else if (what === 'offered') last.isOffered = true;
    // A problem can have several fixes: the first stands with it, the others behind it.
    else if (what === 'fix') { if (last.fix === undefined) way = last; else (last.more ??= []).push(way = {}); way.fix = unescaped(parts[0]); way.edits = []; }
    else if (what === 'edit') way.edits.push([Number(parts[0]), Number(parts[1]), unescaped(parts[2])]);
    else if (what === 'end') { isDone = true; break; }
  }
  if (!isDone) throw Error('The inspection ended before it was done.');
  return { files, owners };
}

const PREVIEW = 'org.eclipse.jdt.core.compiler.problem.enablePreviewFeatures';
/** What a module is compiled with: { level, preview }. Only the engine knows whether the preview features are on. */
async function compiledWith(java, module) {
  const found = module.uri ? await Promise.resolve(java.requestWorkspaceCommand('java.project.getSettings', [module.uri, [PREVIEW]])).catch(() => undefined) : undefined;
  return { level: Number(/\d+$/u.exec(String(module.level ?? ''))?.[0]) || 21, ...found?.[PREVIEW] === 'enabled' ? { preview: true } : {} };
}

/**
 * checks: names of inspections; names: [a problem number of the compiler, its inspection]; options: of the compiler; texts: files that may name classes; modules: { level, preview?, system?: the JDK,
 * sources: folders, classpath: files, files: [{ number, path, wanted }] }.
 */
async function inspectJava({ checks, names = [], options, texts = [], modules }, { engine, storage, signal, progress, folder = os.tmpdir() }) {
  if (!engine) throw Error('The Java engine is needed to inspect code.');
  const classpath = await prepareInspector(engine, storage), work = await fs.promises.mkdtemp(path.join(folder, 'rb-inspection-'));
  try {
    const answer = path.join(work, 'answer.txt'), request = path.join(work, 'request.txt'), lines = [`result\t${answer}`, ...asked({ checks, names, options, texts })];
    for (const item of modules) lines.push(...settings(item), ...item.files.map(file => `file\t${file.number}\t${plain(file.path)}\t${file.wanted ? 1 : 0}`));
    await fs.promises.writeFile(request, `${lines.join('\n')}\n`);
    await new Promise((resolve, reject) => {
      const child = spawn(path.join(engine.javaHome, 'bin', program('java')), ['-Xmx2g', ...FLAGS, ...agent(lombokOf(modules)), '-cp', classpath.join(path.delimiter), 'Inspector', request], { cwd: work, env: clean(), windowsHide: true, signal });
      let errors = '', rest = ''; child.stderr.setEncoding('utf8').on('data', part => { if (errors.length < 65536) errors += part; });
      child.stdout.setEncoding('utf8').on('data', part => { const all = (rest + part).split(/\r?\n/u); rest = all.pop(); const at = all.findLast(line => line.startsWith('at ')); if (at) progress?.(...at.split(' ').slice(1).map(Number)); });
      child.on('error', reject); child.on('close', code => code === 0 ? resolve() : reject(signal?.aborted ? signal.reason : Error(`The code could not be inspected. ${errors.trim().split(/\r?\n/u).find(line => !/^WARNING|^Picked up/u.test(line)) ?? ''}`.trim())));
    });
    return readInspection(await fs.promises.readFile(answer, 'utf8'));
  } finally { await fs.promises.rm(work, { recursive: true, force: true }).catch(() => {}); }
}

/**
 * The inspector for the editor: one process that inspects a file again whenever its text changed. onReady: the names of the project are
 * known now, so the uses of the members can be looked up. It ends when nobody asked for a while.
 */
class LiveInspector {
  constructor({ engine, storage, onReady = () => {}, onError = () => {}, rest = 15 * 60_000 }) { Object.assign(this, { engine, storage, onReady, onError, rest }); this.waiting = []; this.asked = new Map(); this.offer = 0; }
  async #start() {
    const classpath = await prepareInspector(this.engine, this.storage); if (this.isDisposed) throw Error('The inspector was closed.');
    const child = this.child = spawn(path.join(this.engine.javaHome, 'bin', program('java')), [...FLAGS, '-Xmx768m', '-XX:+UseSerialGC', ...agent(this.lombok), '-cp', classpath.join(path.delimiter), 'Inspector', 'live'], { env: clean(), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let rest = '', errors = ''; child.stderr.setEncoding('utf8').on('data', part => { if (errors.length < 65536) errors += part; }); child.stdin.on('error', () => {});
    child.stdout.setEncoding('utf8').on('data', part => { const lines = (rest + part).split(/\r?\n/u); rest = lines.pop(); for (const line of lines) this.#line(line); });
    const ended = error => { if (this.child !== child) return; this.#forget(); this.child = this.starting = undefined; const job = this.job; this.job = undefined; if (job) job.reject(error ?? Error(errors.trim().split(/\r?\n/u).find(line => !/^WARNING/u.test(line)) || 'The inspector ended.')); this.#next(); };
    child.on('error', ended); child.on('close', () => ended());
  }
  #line(line) {
    if (this.block) { if (line !== 'offered') { this.block.lines.push(line); return; } const { number, lines } = this.block; this.block = undefined; this.asked.get(number)?.(lines); this.asked.delete(number); return; }
    if (line.startsWith('offers\t')) { this.block = { number: Number(line.slice(7)), lines: [] }; return; }
    if (line === 'ready') { this.onReady(); return; }
    const job = this.job; if (!job) return; job.lines.push(line);
    if (line === 'part') { job.lines[job.lines.length - 1] = 'end'; job.onPart(readInspection(job.lines)); job.lines = []; }
    else if (line === 'broken') job.isBroken = true; else if (line === 'later') job.isLater = true; else if (line.startsWith('failed\t')) job.failed = unescaped(line.slice(7));
    else if (line === 'end') { this.job = undefined; if (job.failed) job.reject(Error(job.failed)); else job.resolve({ ...readInspection(job.lines), isBroken: job.isBroken === true, isLater: job.isLater === true }); this.#next(); }
  }
  #next() {
    clearTimeout(this.timer); if (this.job || this.isDisposed) return; const job = this.waiting.shift();
    if (!job) { this.#untilRest(); return; }
    if (this.starting && this.lombok !== job.lombok) this.#stop();
    this.job = job; this.lombok = job.lombok; this.starting ??= this.#start(); this.starting.then(() => { this.child?.stdin.write(job.text); }, error => { this.starting = undefined; if (this.job === job) this.job = undefined; job.reject(error); this.#next(); });
  }
  #untilRest() { clearTimeout(this.timer); this.timer = setTimeout(() => this.#stop(), this.rest); this.timer.unref?.(); }
  #forget() { this.block = undefined; for (const answer of this.asked.values()) answer([]); this.asked.clear(); }
  #stop() { this.#forget(); const child = this.child; this.child = this.starting = undefined; child?.kill(); }
  /**
   * checks, names, options and texts as for inspectJava; modules: { level, preview?, system?, sources, classpath, roots }, of which the file is in the first. A file that waits is asked for once. onPart gets what the file
   * shows by itself; the answer holds what its uses in other files show.
   */
  inspect({ path: file, text, checks, names = [], options = {}, modules, texts = [] }, onPart = () => {}) {
    const lines = asked({ checks, names, options, texts: [] }); if (texts.length) lines.push(written(texts, list => list.map(name => `text\t${plain(name)}`).join('\n')));
    // Whatever file is asked about, the modules stand in the same order: for source folders in another order the inspector looks through all of them anew.
    for (const item of [...modules].sort((a, b) => settingsOf(a) < settingsOf(b) ? -1 : settingsOf(a) > settingsOf(b) ? 1 : 0)) lines.push(settingsOf(item), ...item === modules[0] ? [`file\t0\t${plain(file)}\t1`, `unsaved\t0\t${escaped(text)}`] : []);
    for (const old of this.waiting.filter(item => item.file === file)) { this.waiting.splice(this.waiting.indexOf(old), 1); old.reject(new Superseded()); }
    return new Promise((resolve, reject) => { this.waiting.push({ file, lombok: lombokOf(modules), text: `${lines.join('\n')}\ngo\n`, lines: [], onPart, resolve, reject }); this.#next(); });
  }
  /** What can be done at a place of a text, also while a file is inspected: [{ title, edits }]. */
  async offers(source, at) { return readOffers(await this.#ask(source, at)); }
  /** The expressions around a place, the smallest first, and their types: [{ start, end, type }]. */
  async types(source, at) { return (await this.#ask(source, at, '\ttypes')).map(line => line.split('\t')).filter(part => part[0] === 'type').map(part => ({ start: Number(part[1]), end: Number(part[2]), type: unescaped(part[3]) })); }
  async #ask({ path: file, text, options = {}, modules }, at, wanted = '') {
    if (this.isDisposed) return []; if (!this.starting) { this.lombok = lombokOf(modules); this.starting = this.#start(); this.starting.catch(() => { this.starting = undefined; }); }
    if (!this.job) this.#untilRest(); try { await this.starting; } catch { return []; } if (!this.child) return [];
    const number = ++this.offer, lines = [`offer\t${number}\t${at}${wanted}`, ...asked({ checks: [], names: [], options, texts: [] })];
    // The other modules matter only for the uses in other files, which nobody asks for here.
    for (const item of modules.slice(0, 1)) lines.push(settingsOf(item), `file\t0\t${plain(file)}\t1`, `unsaved\t0\t${escaped(text)}`);
    return new Promise(resolve => { this.asked.set(number, resolve); this.child.stdin.write(`${lines.join('\n')}\ngo\n`); });
  }
  dispose() { this.isDisposed = true; clearTimeout(this.timer); for (const job of this.waiting.splice(0)) job.reject(new Superseded()); this.#stop(); }
}
function readOffers(lines) {
  const found = []; for (const line of lines) { const part = line.split('\t'); if (part[0] === 'title') found.push({ title: unescaped(part[1]), edits: [] }); else if (part[0] === 'value') found.at(-1).value = [Number(part[1]), Number(part[2])]; else if (part[0] === 'way') (found.at(-1).ways ??= []).push({ name: unescaped(part[1]), isNow: part[2] === '1', edits: [] }); else if (part[0] === 'copy') found.at(-1).copied = unescaped(part[1]); else if (part[0] === 'edit') (found.at(-1).ways?.at(-1) ?? found.at(-1)).edits.push([Number(part[1]), Number(part[2]), unescaped(part[3])]); }
  return found;
}
/** A newer text of the same file is waiting. */
class Superseded extends Error { constructor() { super('A newer text is inspected instead.'); } }

module.exports = { INSPECTOR_FOLDER, LiveInspector, Superseded, compiledWith, inspectJava, prepareInspector, readInspection };
