'use strict';

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const READER = require('./dependency-reader-source.json');

// Asks the compiler of a JDK which files the Java sources of a project use (runtime/java-dependencies/DependencyReader.java).

const java = process.platform === 'win32' ? 'java.exe' : 'java', spoken = /^(?:_JAVA_OPTIONS|JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|CLASSPATH)$/iu;
const plain = value => { const text = String(value); if (/[\t\r\n]/u.test(text)) throw Error('A path of the project holds a line break or a tab.'); return text; };

/** What the reader wrote. The files keep the numbers they were asked with. */
function readFacts(text) {
  const files = new Map(), targets = [], uses = []; let isDone = false;
  for (const line of text.split('\n')) {
    const [what, ...parts] = line.split('\t');
    if (what === 'file') { const [number, own, kind, access] = parts; files.set(Number(number), { package: own, kind, access }); }
    else if (what === 'target') { const [number, kind, access, place, own, name, address] = parts; targets[Number(number)] = { kind, access, place, package: own, name, address }; }
    else if (what === 'use') { const [file, target, start, end, kind] = parts; uses.push({ file: Number(file), target: Number(target), start: Number(start), end: Number(end), kind }); }
    else if (what === 'end') { isDone = true; break; }
  }
  if (!isDone) throw Error('The reading of the sources ended before it was done.');
  return { files, targets, uses };
}

/**
 * modules: { system?: the JDK of the project, sources: folders, classpath: files, files: [{ number, path, text? }] }. A file with a
 * text is read from it, not from the disk.
 */
async function readDependencies(modules, { home, signal, run = execFile, folder = os.tmpdir() }) {
  if (!home || !fs.existsSync(path.join(home, 'bin', java))) throw Error('A JDK is needed to analyze dependencies. Choose one under Settings > Java.');
  const work = await fs.promises.mkdtemp(path.join(folder, 'rb-dependencies-'));
  try {
    const answer = path.join(work, 'answer.txt'), lines = [`result\t${answer}`]; let copies = 0;
    for (const { system, sources, classpath, files } of modules) {
      lines.push('module', ...system ? [`system\t${plain(system)}`] : [], ...sources.map(item => `sources\t${plain(item)}`), ...classpath.map(item => `classpath\t${plain(item)}`));
      for (const { number, path: file, text } of files) {
        // The reader sees a module without its module-info: its libraries stand on the classpath.
        if (path.basename(file) === 'module-info.java') continue;
        let copy; if (text !== undefined) { copy = path.join(work, `copy-${++copies}.txt`); await fs.promises.writeFile(copy, text); }
        lines.push(`file\t${number}\t${plain(file)}${copy ? `\t${copy}` : ''}`);
      }
    }
    const request = path.join(work, 'request.txt'), source = path.join(work, 'DependencyReader.java');
    await fs.promises.writeFile(request, `${lines.join('\n')}\n`); await fs.promises.writeFile(source, READER);
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !spoken.test(name)));
    await new Promise((resolve, reject) => run(path.join(home, 'bin', java), ['-Xmx2g', '-Dfile.encoding=UTF-8', '-Duser.language=en', source, request],
      { cwd: work, env, windowsHide: true, encoding: 'utf8', timeout: 1_800_000, maxBuffer: 32 * 1024 * 1024, signal },
      (error, stdout, stderr) => error ? reject(signal?.aborted ? error : Error(`The sources could not be read. ${String(stderr || error.message).trim().split(/\r?\n/u)[0]}`)) : resolve(stdout)));
    return readFacts(await fs.promises.readFile(answer, 'utf8'));
  } finally { await fs.promises.rm(work, { recursive: true, force: true }).catch(() => {}); }
}

module.exports = { readDependencies, readFacts };
