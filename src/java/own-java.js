'use strict';

const { execFile } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Java programs of our own that run beside the Java engine with its JDK: the inspector (runtime/java-inspections) and the layout (runtime/java-layout). Each is
// compiled once for its sources and the versions of the engine.

const program = name => process.platform === 'win32' ? `${name}.exe` : name, spoken = /^(?:_JAVA_OPTIONS|JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|CLASSPATH)$/iu;
/** What the program inherits: not the options of Java that somebody set for his own programs. */
const clean = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !spoken.test(name)));
// The programs read and write lines whose parts stand between tabs.
const escaped = text => text.replaceAll('\\', '\\\\').replaceAll('\t', '\\t').replaceAll('\r', '\\r').replaceAll('\n', '\\n');
const unescaped = text => text.replace(/\\([\\tnr])/gu, (_, letter) => ({ '\\': '\\', t: '\t', n: '\n', r: '\r' })[letter]);

const preparing = new Map();
/**
 * engine: { javaHome, root }; name: the folder of the classes in the engine of the desktop app; main: the class that is started; sources: { file: text }; jars: what the program needs
 * of the engine; what: its name in a message. Answers its classpath. The desktop app has the classes in the folder of its engine; where they aren't there for this engine and these
 * sources, they are compiled into the folder.
 */
function prepareClasses({ engine, folder, name, main, sources, jars = [], what }) {
  const prepared = `${main}.class`, id = crypto.createHash('sha256').update(JSON.stringify([sources, jars.map(file => path.basename(file)), fs.readFileSync(path.join(engine.javaHome, 'release'), 'utf8')])).digest('hex').slice(0, 20), classes = path.join(folder, id);
  const carried = engine.root && path.join(engine.root, name, id); if (carried && fs.existsSync(path.join(carried, prepared))) return Promise.resolve([...jars, carried]);
  const classpath = [...jars, classes];
  if (fs.existsSync(path.join(classes, prepared))) return Promise.resolve(classpath);
  if (!preparing.has(classes)) preparing.set(classes, (async () => {
    await fs.promises.mkdir(folder, { recursive: true }); const work = await fs.promises.mkdtemp(path.join(folder, 'new-'));
    try {
      const made = path.join(work, 'classes'); await fs.promises.mkdir(made); for (const [file, text] of Object.entries(sources)) await fs.promises.writeFile(path.join(work, file), text);
      // Only the names, from the folder they are in: Windows takes no command line with some hundred whole paths.
      await new Promise((resolve, reject) => execFile(path.join(engine.javaHome, 'bin', program('javac')), ['-J-Duser.language=en', '-nowarn', '-proc:none', '-encoding', 'UTF-8', ...jars.length ? ['-cp', jars.join(path.delimiter)] : [], '-d', made, ...Object.keys(sources)],
        { cwd: work, env: clean(), windowsHide: true, encoding: 'utf8', timeout: 300_000, maxBuffer: 16 * 1024 * 1024 }, (error, _out, stderr) => error ? reject(Error(`${what} could not be prepared. ${String(stderr || error.message).trim().split(/\r?\n/u)[0]}`)) : resolve()));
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

module.exports = { clean, escaped, prepareClasses, program, unescaped };
