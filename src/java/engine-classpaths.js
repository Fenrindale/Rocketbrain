'use strict';

// What a build leaves out and the annotation processors of a project, in the files that the Java engine keeps for it in its own storage (docs/desktop-05870-build-settings.md). The class path of a
// module of Maven and that of a folder of sources without module files are the work of the engine: here only what the settings add comes into them, with a mark, so that it goes again without a
// trace. Those that follow module files are written as a whole (iml-classpath.js).

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { entryOf } = require('./annotation-processing');
const { NO_PROCESSING, patternsFor, processingFiles } = require('./build-settings');

const HELD = 'rocketbrain.excluding', MADE = 'rocketbrain.generated', SERVICE = 'META-INF/services/javax.annotation.processing.Processor', LARGEST = 64 * 1024 * 1024;
const LINE = /[ \t]*<classpathentry\b[^>]*?(?:\/>|>[\s\S]*?<\/classpathentry>)[ \t]*(?:\r?\n)?/gu;
const keyOf = file => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);
const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return undefined; } };
const plain = text => text.replace(/&(amp|lt|gt|quot|apos);/gu, (_, name) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[name]);
const xml = text => String(text).replace(/&/gu, '&amp;').replace(/"/gu, '&quot;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');
const projectsIn = data => path.join(data, '.metadata', '.plugins', 'org.eclipse.core.resources', '.projects');

/** The folder in the storage of the engine for the project of this name. */
const folderOf = (data, name) => path.join(projectsIn(data), name);
/** Where a project of the engine stands on the disk, from the file that the engine keeps of it. */
function locationIn(folder) {
  let bytes; try { bytes = fs.readFileSync(path.join(folder, '.location')); } catch { return undefined; } const at = bytes.indexOf('URI//file:'); if (at < 2) return undefined;
  try { return fileURLToPath(new URL(bytes.toString('utf8', at + 5, at + bytes.readUInt16BE(at - 2)))); } catch { return undefined; }
}
/** The folder of the engine for the project in this place, when the engine keeps its class path there and not beside the sources. */
function storedFolder(data, root) {
  let names; try { names = fs.readdirSync(projectsIn(data)); } catch { return undefined; }
  return names.map(name => folderOf(data, name)).find(folder => { const place = locationIn(folder); return place && keyOf(place) === keyOf(root) && fs.existsSync(path.join(folder, '.classpath')); });
}

const attributesIn = text => Object.fromEntries([...text.matchAll(/([\w.:-]+)\s*=\s*"([^"]*)"/gu)].map(([, name, value]) => [name, plain(value)]));
const extrasIn = body => [...body.matchAll(/<attribute\b([^>]*?)\/?>/gu)].map(([, text]) => attributesIn(text));
const list = text => (text ?? '').split('|').filter(Boolean), isSame = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

/**
 * A class path with what these settings leave out. folderOf(path): the folder on the disk of a source folder. generated: the source folders of what the processors make, as { path, isTest, output }.
 * Everything else stays as it was, also the patterns that somebody else gave a folder.
 */
function changedClasspath(text, { folderOf: placeOf, excludes = [], generated = [] }) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'; let made = [];
  const next = text.replace(LINE, line => {
    const [, attributes, isShort] = /<classpathentry\b([^>]*?)(\/?)>/u.exec(line), own = attributesIn(attributes); if (own.kind !== 'src' || !own.path || own.path.startsWith('/')) return line;
    const extras = extrasIn(line); if (extras.some(({ name }) => name === MADE)) { made.push(own.path); return ''; }
    const before = list(extras.find(({ name }) => name === HELD)?.value), others = list(own.excluding).filter(one => !before.includes(one)), place = placeOf(own.path), held = place ? patternsFor(place, excludes).filter(one => !others.includes(one)) : [];
    if (isSame(before, held)) return line; const all = [...others, ...held], [, space] = /^([ \t]*)/u.exec(line), end = /[ \t]*(?:\r?\n)?$/u.exec(line)[0];
    const head = attributes.replace(/\s+excluding\s*=\s*"[^"]*"/u, '').trimEnd() + (all.length ? ` excluding="${xml(all.join('|'))}"` : ''), mark = held.length ? `<attribute name="${HELD}" value="${xml(held.join('|'))}"/>` : '';
    let inner = isShort ? '' : line.slice(line.indexOf('>') + 1, line.lastIndexOf('</classpathentry>')).replace(new RegExp(`\\s*<attribute\\b[^>]*name="${HELD.replaceAll('.', '\\.')}"[^>]*?(?:/>|></attribute>)`, 'u'), '').replace(/<attributes>\s*<\/attributes>|<attributes\s*\/>/u, '');
    if (mark) inner = inner.includes('</attributes>') ? inner.replace('</attributes>', `${mark}</attributes>`) : `${inner.trimEnd()}<attributes>${mark}</attributes>`;
    return `${space}<classpathentry${head}${inner.trim() ? `>${inner}</classpathentry>` : '/>'}${end}`;
  });
  const wanted = generated.map(one => one.path); if (isSame(made, wanted)) return next === text || !made.length ? next : changedLines(text, next);
  made = generated.map(one => `\t<classpathentry kind="src"${one.isTest && one.output ? ` output="${xml(one.output)}"` : ''} path="${xml(one.path)}"><attributes><attribute name="optional" value="true"/>${one.isTest ? '<attribute name="test" value="true"/>' : ''}<attribute name="${MADE}" value="true"/></attributes></classpathentry>${eol}`);
  return next.replace(/([ \t]*)<\/classpath>/u, (_, space) => `${made.join('')}${space}</classpath>`);
}
/** The folders of generated sources stand where they stood, when only the patterns of other lines are new. */
function changedLines(text, next) {
  const lines = [...text.matchAll(LINE)].map(([line]) => line).filter(line => extrasIn(line).some(({ name }) => name === MADE)); return next.replace(/([ \t]*)<\/classpath>/u, (_, space) => `${lines.join('')}${space}</classpath>`);
}
/** The class files that a class path names, and where the classes of its tests go. */
function readClasspath(text) {
  const entries = [...text.matchAll(/<classpathentry\b([^>]*?)\/?>/gu)].map(([, attributes]) => attributesIn(attributes));
  return { jars: entries.filter(one => one.kind === 'lib' && /\.jar$/iu.test(one.path ?? '')).map(one => path.normalize(one.path)), testOutput: entries.find(one => one.kind === 'src' && one.output)?.output };
}

const seen = new Map();
/** The annotation processors that a JAR file offers. */
function processorsIn(file) {
  let known; try { known = fs.statSync(file); } catch { return []; } if (!known.isFile() || known.size > LARGEST) return []; const mark = `${known.mtimeMs}:${known.size}`, before = seen.get(file); if (before?.mark === mark) return before.names;
  let names = []; try { names = (entryOf(fs.readFileSync(file), SERVICE)?.toString('utf8') ?? '').split(/\r?\n/u).map(line => line.replace(/#.*$/u, '').trim()).filter(Boolean); } catch { /* It is no JAR file. */ }
  seen.set(file, { mark, names }); return names;
}

/**
 * The processor path of a profile, and what cannot be had. libraries: the class path of the module. The engine takes JAR files only and runs every processor that one of them offers: where a profile
 * names processors, a JAR file that has none of these stays away.
 */
function processorPath(profile, { root, libraries, home = os.homedir() }) {
  if (!profile.enabled) return { jars: [], problems: [] }; const problems = [];
  const files = profile.fromClasspath ? libraries : profile.path.map(entry => path.resolve(root, entry.replace(/^\$MAVEN_REPOSITORY\$(?=[\\/]|$)/u, () => path.join(home, '.m2', 'repository'))));
  const found = files.filter(file => { if (!/\.jar$/iu.test(file)) { problems.push(`The Java engine takes annotation processors from JAR files only: ${file}`); return false; } return fs.existsSync(file); }), offered = new Map(found.map(file => [file, processorsIn(file)])), wanted = profile.processors;
  const jars = found.filter(file => { const own = offered.get(file); return !own.length || !wanted.length || own.some(name => wanted.includes(name)); });
  for (const name of wanted) if (![...offered.values()].some(own => own.includes(name))) problems.push(`No JAR file of the processor path has the annotation processor ${name}.`);
  return { jars: jars.some(file => offered.get(file).length) ? jars : [], problems };
}

/** The folders of generated sources that the preferences of a project name, as the engine calls them. */
const foldersIn = preferences => [...(preferences ?? '').matchAll(/^org\.eclipse\.jdt\.apt\.gen(?:Test)?SrcDir=(.*)$/gmu)].map(([, name]) => name.trim().replace(/\\(?:u([\da-f]{4})|(.))/giu, (_, code, sign) => code ? String.fromCharCode(parseInt(code, 16)) : sign));
/** Empties a folder. The engine may be writing in it: what cannot go stays. */
function empty(folder) {
  let names; try { if (!fs.lstatSync(folder).isDirectory()) return; names = fs.readdirSync(folder); } catch { return; } for (const name of names) try { fs.rmSync(path.join(folder, name), { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch { /* It is in use. */ }
}

/**
 * Gives a project of the engine these processors, or takes them from it. folders: those for the generated sources, which have to be there. ownOf(name): the folder on the disk of generated sources
 * that are kept beside the classes; one that is no longer used is emptied, as the engine does not always do it. Answers whether it is another thing than before.
 */
function putProcessing(folder, wanted, ownOf = () => undefined) {
  const factory = path.join(folder, '.factorypath'), preferences = path.join(folder, '.settings', 'org.eclipse.jdt.apt.core.prefs'), before = [read(factory), read(preferences)]; let isNew = false;
  const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); isNew = true; };
  if (!/aptEnabled=false/u.test(before[1] ?? '')) for (const name of foldersIn(before[1])) { const at = ownOf(name); if (at && !wanted?.folders.some(one => keyOf(one) === keyOf(at))) empty(at); }
  if (!wanted) { if (before[0] !== undefined) { fs.rmSync(factory, { force: true }); isNew = true; } if (before[1] !== undefined && !/aptEnabled=false/u.test(before[1])) put(preferences, NO_PROCESSING); return isNew; }
  const now = processingFiles(wanted); if (before[0] !== now.factory) put(factory, now.factory); if (before[1] !== now.preferences) put(preferences, now.preferences);
  for (const at of wanted.folders) if (!fs.existsSync(at)) { fs.mkdirSync(at, { recursive: true }); isNew = true; } return isNew;
}

module.exports = { changedClasspath, folderOf, locationIn, processorPath, processorsIn, putProcessing, readClasspath, storedFolder };
