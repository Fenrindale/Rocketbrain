'use strict';

// The SDKs of Project Structure: the JDKs found on this computer, the ones the user added from disk, and without the ones the user
// removed from the list. One table serves every project, as Platform Settings does in the original.
const fs = require('node:fs');
const path = require('node:path');

const TABLE = 'rocketbrain.java.sdkTable.v1', JDKS = 'rocketbrain.java.newProject.jdks.v1', LIMIT = 64;
const key = value => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
const paths = value => Array.isArray(value) ? value.filter(item => typeof item === 'string' && path.isAbsolute(item)).slice(0, LIMIT) : [];

function createSdkTable(state, { discover, inspect }) {
  const read = () => { const saved = state?.get?.(TABLE); return { added: paths(saved?.added), removed: paths(saved?.removed) }; };
  const list = () => {
    const { added, removed } = read(), hidden = new Set(removed.map(key)), found = [];
    const add = jdk => { if (found.length < LIMIT && !hidden.has(key(jdk.path)) && !found.some(item => key(item.path) === key(jdk.path))) found.push(jdk); };
    for (const jdk of discover()) add(jdk);
    for (const home of added) { try { add(inspect(home)); } catch { /* Uninstalled since; it comes back with the folder. */ } }
    return found;
  };
  // An added JDK is no longer a removed one, and the other way round.
  const update = async ({ added = [], removed = [] }) => {
    const before = read(), on = paths(added), off = paths(removed), onKeys = new Set(on.map(key)), offKeys = new Set(off.map(key));
    const merged = (old, more, without) => [...new Map([...old, ...more].map(home => [key(home), home])).values()].filter(home => !without.has(key(home))).slice(-LIMIT);
    await state.update(TABLE, { added: merged(before.added, on, offKeys), removed: merged(before.removed, off, onKeys) });
  };
  return { list, update };
}

// What a JDK gives a project, as the Classpath and Sourcepath tabs list it: its modules, or the runtime's JARs before Java 9.
function sdkContents(home, version) {
  const root = path.resolve(home), show = (...parts) => [root, ...parts].join(path.sep);
  if (Number(/^(?:1\.)?(\d+)/.exec(version || '')?.[1]) < 9) {
    const jars = [];
    for (const folder of [['jre', 'lib'], ['jre', 'lib', 'ext']]) {
      let names = [];
      try { names = fs.readdirSync(path.join(root, ...folder)); } catch { continue; }
      jars.push(...names.filter(name => /\.jar$/i.test(name)).sort().map(name => show(...folder, name)));
    }
    return { classpath: jars.slice(0, 200), sourcepath: fs.existsSync(path.join(root, 'src.zip')) ? [show('src.zip')] : [] };
  }
  let release = '';
  try { release = fs.readFileSync(path.join(root, 'release'), 'utf8').slice(0, 64 * 1024); } catch { /* Nothing to list. */ }
  const modules = (/(?:^|\n)MODULES="([^"\n]*)"/.exec(release)?.[1] || '').split(/\s+/).filter(name => /^[A-Za-z][\w.]*$/.test(name)).sort().slice(0, 300);
  const sources = fs.existsSync(path.join(root, 'lib', 'src.zip'));
  return { classpath: modules.map(name => `${root}!${path.sep}${name}`),
    sourcepath: sources ? modules.map(name => `${show('lib', 'src.zip')}!${path.sep}${name}`) : [] };
}

// The JDK chosen in New Project goes to the window that opens the project: its own memory doesn't exist before it is open.
const kept = state => { const saved = state?.get?.(JDKS); return Array.isArray(saved) ? saved.filter(item => typeof item?.folder === 'string' && typeof item.home === 'string') : []; };
const keepProjectJdk = (state, folder, home) => state?.update?.(JDKS, [...kept(state).filter(item => key(item.folder) !== key(folder)), { folder, home }].slice(-20));
const keptProjectJdk = (state, folder) => kept(state).find(item => key(item.folder) === key(folder))?.home;

module.exports = { TABLE, createSdkTable, keepProjectJdk, keptProjectJdk, sdkContents };
