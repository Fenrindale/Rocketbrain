'use strict';

// Tells the running Java engine what the module files of IntelliJ IDEA say (iml-classpath.js) and waits until it has taken it. The engine
// makes the libraries of a folder of sources anew by itself when a JAR file changes, without their order and scope: then they are told again.
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { TEST_OUTPUT, syncClasspaths } = require('./iml-classpath');

const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const FORBIDDEN = 'org.eclipse.jdt.core.compiler.problem.forbiddenReference';
const folderOf = uri => { try { return fileURLToPath(uri); } catch { return undefined; } };

/** `engine` answers { request, notify, data } while the engine is ready, `roots` the open folders and `jreOf` the container of a JDK by its name. */
function createModuleClasspaths({ engine, roots, jreOf, settingsOf, output, wait = 10000, pause = 500, limit = 5 }) {
  let work = Promise.resolve(), projects = [], missing = [], maven = [], processing = [], problems = [], edited = new Set(), timer, disposed = false;
  const waiting = new Set(), told = new Map(), strict = new WeakMap();
  const taken = root => new Promise(resolve => {
    const entry = { root, done(is) { clearTimeout(entry.timer); waiting.delete(entry); resolve(is); } };
    entry.timer = setTimeout(() => entry.done(false), wait); waiting.add(entry);
  });
  async function bring(isAgain) {
    const running = !disposed && engine();
    if (!running) return { fed: [], changed: [], missing: [] };
    if (isAgain) for (const [root, { count, at }] of told) if (Date.now() - at > 60 * wait) told.delete(root); else if (count >= limit) { output?.appendLine(`Module classpath of ${path.basename(root)}: the Java engine keeps changing it.`); return { fed: [], changed: [], missing: [] }; }
    const result = syncClasspaths({ data: running.data, roots: roots(), jreOf, maven, settingsOf });
    ({ projects, missing, processing, problems } = result);
    for (const item of result.changed) {
      if (isAgain) told.set(item.root, { count: (told.get(item.root)?.count ?? 0) + 1, at: Date.now() }); else told.delete(item.root); if (!projects.some(one => same(one.root, item.root))) edited.add(item.root);
      const answer = taken(item.root);
      // Another import of a module of Maven would write its class path anew: the engine reads the file again when it hears that it is another one.
      if (item.isWatched) await running.notify('workspace/didChangeWatchedFiles', { changes: [{ uri: pathToFileURL(path.join(item.root, '.classpath')).href, type: 2 }] });
      else await running.notify('java/projectConfigurationUpdate', { uri: pathToFileURL(item.root).href });
      item.taken = await answer;
      output?.appendLine(`Module classpath of ${path.basename(item.root)}: ${item.taken ? 'written' : 'written, the Java engine has not confirmed it'}.`);
    }
    // The engine passes over what a Runtime library forbids unless the project says otherwise.
    const known = strict.get(running.owner ?? running) ?? new Set(); strict.set(running.owner ?? running, known);
    for (const { root, hasRuntime } of projects) {
      if (!hasRuntime || known.has(root)) continue;
      known.add(root);
      await running.request('java.project.updateSettings', [pathToFileURL(root).href, { [FORBIDDEN]: 'error' }]).catch(error => { known.delete(root); output?.appendLine('Runtime scope: ' + error.message); });
    }
    return result;
  }
  const sync = isAgain => { const run = work.then(() => bring(isAgain)); work = run.catch(() => {}); return run; };
  return {
    /** Answers the folders of the engine's projects that follow the module files (`fed`), what was `changed` and what is `missing`. */
    sync: () => sync(false),
    /** The same with the modules that the engine has, whose class paths are its own work with a build tool. */
    follow(modules) { maven = modules.filter(one => one.tool === 'maven' && !one.buildOnly).map(one => one.root); return sync(false); },
    /** The annotation processors that a project of the engine runs because of the compiler settings, as a text that is another one with everything that counts. */
    processingOf: root => processing.find(one => same(one.root, root))?.mark,
    /** What of these settings the engine cannot do. */
    problems: () => problems,
    /** The engine says that the classpath of a project is another one: the answer to a change from here, or its own doing. */
    changed(uri) {
      const folder = folderOf(uri), mine = [...waiting].find(entry => folder && same(entry.root, folder));
      if (mine) { mine.done(true); return; }
      if (!folder || !projects.some(item => same(item.root, folder)) && ![...edited].some(root => same(root, folder))) return;
      clearTimeout(timer); timer = setTimeout(() => void sync(true).catch(error => output?.appendLine('Module classpath: ' + error.message)), pause);
    },
    /** Whether the engine's project of this folder is made from its module files. */
    follows: root => projects.some(item => same(item.root, root)),
    /** A source folder or a library that a module file names was not on the disk the last time. */
    isMissing: file => missing.some(item => { const relative = path.relative(item, file); return !relative.startsWith('..') && !path.isAbsolute(relative); }),
    /** The classpath of a program without the libraries that its module has as Provided. The tests of the module have them. */
    withoutProvided(files, projectName) {
      if (!files?.length || files.some(file => [TEST_OUTPUT, 'bin-tests'].includes(path.basename(file)))) return files;
      const project = projects.find(item => item.name === projectName) ?? projects.find(item => files.some(file => same(file, item.classes)));
      return project ? files.filter(file => !project.provided.some(item => same(item, file))) : files;
    },
    dispose() { disposed = true; clearTimeout(timer); for (const entry of [...waiting]) entry.done(false); }
  };
}

module.exports = { createModuleClasspaths };
