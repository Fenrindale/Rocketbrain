'use strict';

const { execFile, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const SOURCES = require('./java-inspector-sources.json');

// Runs the Java inspector (runtime/java-inspections) beside the Java engine: it uses the engine's JDK and its compiler, and is compiled
// itself once for each of their versions.

// The plugins of the engine that its parser needs without the rest of Eclipse.
const PLUGINS = ['org.eclipse.jdt.core_', 'org.eclipse.jdt.core.compiler.batch_', 'org.eclipse.core.resources_', 'org.eclipse.core.runtime_', 'org.eclipse.equinox.common_', 'org.eclipse.osgi_',
  'org.eclipse.core.jobs_', 'org.eclipse.core.contenttype_', 'org.eclipse.equinox.preferences_', 'org.eclipse.text_', 'org.osgi.service.prefs_'];
const program = name => process.platform === 'win32' ? `${name}.exe` : name, spoken = /^(?:_JAVA_OPTIONS|JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|CLASSPATH)$/iu;
// VS Code writes the letter of a drive small, the Java engine writes it big: the compiler would take one file for two.
const plain = value => { const text = String(value).replace(/^[a-z](?=:[\\/])/u, letter => letter.toUpperCase()); if (/[\t\r\n]/u.test(text)) throw Error('A path of the project holds a line break or a tab.'); return text; };
const clean = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !spoken.test(name)));
const unescaped = text => text.replace(/\\([\\tnr])/gu, (_, letter) => ({ '\\': '\\', t: '\t', n: '\n', r: '\r' })[letter]);

const preparing = new Map();
/** engine: { javaHome, serverPath }. Answers the classpath of the inspector, which is compiled into the folder when it isn't there. */
function prepareInspector(engine, folder) {
  const plugins = path.join(engine.serverPath, 'plugins'), names = fs.readdirSync(plugins), jars = PLUGINS.map(start => names.filter(name => name.startsWith(start) && name.endsWith('.jar')).sort().at(-1)).filter(Boolean).map(name => path.join(plugins, name));
  if (!jars.length) throw Error('The Java engine has no compiler that can inspect code.');
  const id = crypto.createHash('sha256').update(JSON.stringify([SOURCES, jars.map(file => path.basename(file)), fs.readFileSync(path.join(engine.javaHome, 'release'), 'utf8')])).digest('hex').slice(0, 20), classes = path.join(folder, id);
  const classpath = [...jars, classes];
  if (fs.existsSync(path.join(classes, 'Inspector.class'))) return Promise.resolve(classpath);
  if (!preparing.has(classes)) preparing.set(classes, (async () => {
    await fs.promises.mkdir(folder, { recursive: true }); const work = await fs.promises.mkdtemp(path.join(folder, 'new-'));
    try {
      const made = path.join(work, 'classes'), files = []; await fs.promises.mkdir(made);
      for (const [name, text] of Object.entries(SOURCES)) { files.push(path.join(work, name)); await fs.promises.writeFile(files.at(-1), text); }
      await new Promise((resolve, reject) => execFile(path.join(engine.javaHome, 'bin', program('javac')), ['-J-Duser.language=en', '-nowarn', '-proc:none', '-encoding', 'UTF-8', '-cp', jars.join(path.delimiter), '-d', made, ...files],
        { cwd: work, env: clean(), windowsHide: true, encoding: 'utf8', timeout: 300_000, maxBuffer: 16 * 1024 * 1024 }, (error, _out, stderr) => error ? reject(Error(`The Java inspector could not be prepared. ${String(stderr || error.message).trim().split(/\r?\n/u)[0]}`)) : resolve()));
      // A virus scanner can hold the new files for a moment, and another window may have been faster.
      for (let turn = 0; ; turn++) {
        try { await fs.promises.rename(made, classes); break; }
        catch (error) { if (fs.existsSync(path.join(classes, 'Inspector.class'))) break; if (turn > 40 || !/^(?:EPERM|EACCES|EBUSY)$/u.test(error.code)) throw error; await new Promise(resolve => { setTimeout(resolve, 250); }); }
      }
      return classpath;
    } finally { await fs.promises.rm(work, { recursive: true, force: true }).catch(() => {}); }
  })().finally(() => preparing.delete(classes)));
  return preparing.get(classes);
}

/** What the inspector wrote: the problems of each file, and the declarations they stand in. */
function readInspection(text) {
  const files = new Map(), owners = new Map(); let now, last, isDone = false;
  for (const line of text.split(/\r?\n/u)) {
    const [what, ...parts] = line.split('\t');
    if (what === 'in') { const number = Number(parts[0]); if (!files.has(number)) files.set(number, []); now = files.get(number); }
    else if (what === 'owner') { const [number, up, kind, access, isStatic, from, start, end, label] = parts; owners.set(Number(number), { up: Number(up) || undefined, kind, access, isStatic: isStatic === 'static', from: Number(from), start: Number(start), end: Number(end), label: unescaped(label) }); }
    else if (what === 'problem') { const [id, start, end, level, owner, message] = parts; now.push(last = { id, start: Number(start), end: Number(end), ...level ? { level } : {}, ...Number(owner) ? { owner: Number(owner) } : {}, message: unescaped(message) }); }
    else if (what === 'fix') { last.fix = unescaped(parts[0]); last.edits = []; }
    else if (what === 'edit') last.edits.push([Number(parts[0]), Number(parts[1]), unescaped(parts[2])]);
    else if (what === 'end') { isDone = true; break; }
  }
  if (!isDone) throw Error('The inspection ended before it was done.');
  return { files, owners };
}

/**
 * checks: names of inspections; names: [a problem number of the compiler, its inspection]; options: of the compiler; texts: files that may name classes; modules: { level, system?: the JDK,
 * sources: folders, classpath: files, files: [{ number, path, wanted }] }.
 */
async function inspectJava({ checks, names = [], options, texts = [], modules }, { engine, storage, signal, progress, folder = os.tmpdir() }) {
  if (!engine) throw Error('The Java engine is needed to inspect code.');
  const classpath = await prepareInspector(engine, storage), work = await fs.promises.mkdtemp(path.join(folder, 'rb-inspection-'));
  try {
    const answer = path.join(work, 'answer.txt'), request = path.join(work, 'request.txt'), lines = [`result\t${answer}`, ...Object.entries(options).map(([name, value]) => `option\t${name}\t${value}`), ...checks.map(id => `check\t${id}`), ...names.map(([number, id]) => `name\t${number}\t${id}`), ...texts.map(file => `text\t${plain(file)}`)]; let lombok;
    for (const { level, system, sources, classpath: own, files } of modules) {
      lines.push('module', `level\t${level}`, ...system ? [`system\t${plain(system)}`] : [], ...sources.map(item => `sources\t${plain(item)}`), ...own.map(item => `classpath\t${plain(item)}`), ...files.map(file => `file\t${file.number}\t${plain(file.path)}\t${file.wanted ? 1 : 0}`));
      lombok ??= own.find(file => /^lombok-\d[\w.-]*\.jar$/iu.test(path.basename(file)) && fs.existsSync(file));
    }
    await fs.promises.writeFile(request, `${lines.join('\n')}\n`);
    await new Promise((resolve, reject) => {
      // The agent of Lombok lets the compiler see what its annotations make.
      const child = spawn(path.join(engine.javaHome, 'bin', program('java')), ['-Xmx2g', '-Dfile.encoding=UTF-8', '-Duser.language=en', '--enable-native-access=ALL-UNNAMED', '--sun-misc-unsafe-memory-access=allow', ...lombok ? [`-javaagent:${lombok}=ECJ`] : [], '-cp', classpath.join(path.delimiter), 'Inspector', request], { cwd: work, env: clean(), windowsHide: true, signal });
      let errors = '', rest = ''; child.stderr.setEncoding('utf8').on('data', part => { if (errors.length < 65536) errors += part; });
      child.stdout.setEncoding('utf8').on('data', part => { const all = (rest + part).split(/\r?\n/u); rest = all.pop(); const at = all.findLast(line => line.startsWith('at ')); if (at) progress?.(...at.split(' ').slice(1).map(Number)); });
      child.on('error', reject); child.on('close', code => code === 0 ? resolve() : reject(signal?.aborted ? signal.reason : Error(`The code could not be inspected. ${errors.trim().split(/\r?\n/u).find(line => !/^WARNING|^Picked up/u.test(line)) ?? ''}`.trim())));
    });
    return readInspection(await fs.promises.readFile(answer, 'utf8'));
  } finally { await fs.promises.rm(work, { recursive: true, force: true }).catch(() => {}); }
}

module.exports = { inspectJava, prepareInspector, readInspection };
