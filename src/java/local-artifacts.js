'use strict';

// The artifacts that Maven and Gradle have on this computer (docs/desktop-05770-build-files.md), from the names of their folders alone. No tool
// is started and nothing is asked of the network: what was never downloaded is not known here.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { child, readXml, valueOf } = require('./pom-text');

const LIMITS = Object.freeze({ folders: 80_000, depth: 16, settings: 1024 * 1024, together: 16 });
const slashless = value => value.replace(/[\\/]+$/u, '');

/** The local repository of Maven: the one of the setting, else what settings.xml says, else the usual one. */
function mavenRepository({ configured = '', userSettings = '', home = os.homedir(), env = process.env } = {}) {
  if (configured && path.isAbsolute(configured)) return configured;
  const usual = path.join(home, '.m2', 'repository');
  try {
    const file = userSettings || path.join(home, '.m2', 'settings.xml'); if (fs.statSync(file).size > LIMITS.settings) return usual;
    const document = readXml(fs.readFileSync(file, 'utf8')), said = valueOf(document, child(child(document.root, 'settings'), 'localRepository'))
      .replace(/\$\{(?:user\.home|env\.([^}]+))\}/gu, (whole, name) => name ? env[name] ?? whole : home);
    return said && path.isAbsolute(said) ? path.normalize(slashless(said)) : usual;
  } catch { return usual; }
}
const gradleHome = ({ configured = '', home = os.homedir(), env = process.env } = {}) => [configured, env.GRADLE_USER_HOME].find(item => item && path.isAbsolute(item)) ?? path.join(home, '.gradle');

// ----- The order of versions

const WORDS = { alpha: 1, a: 1, beta: 2, b: 2, milestone: 3, m: 3, rc: 4, cr: 4, snapshot: 5, '': 6, final: 6, ga: 6, release: 6, sp: 7 };
const parts = version => version.toLowerCase().match(/\d+|[a-z]+/gu) ?? [];
const rank = part => part === undefined ? [1, 6, ''] : /^\d/u.test(part) ? [2, BigInt(part), ''] : part in WORDS ? [1, WORDS[part], ''] : [1, 8, part];
/** Older versions first, in the way of Maven: 1.0-rc before 1.0, 1.9 before 1.10. */
function compareVersions(a, b) {
  const left = parts(a), right = parts(b);
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const [one, other] = [rank(left[index]), rank(right[index])];
    // A number that is 0 says as much as none.
    const [x, y] = [one, other].map(item => item[0] === 2 && item[1] === 0n && (left[index] === undefined || right[index] === undefined) ? [1, 6, ''] : item);
    for (let at = 0; at < 3; at++) if (x[at] !== y[at]) return x[at] < y[at] ? -1 : 1;
  }
  return 0;
}
const isStable = version => !/(?:^|[^a-z])(?:snapshot|alpha|beta|rc|cr|m|milestone|ea|preview|dev)(?:[^a-z]|$)/iu.test(version);

// ----- What is there

/** group → artifact → version → { jar, folder, tool }. A jar that is not named yet is looked for by jarOf. */
class Artifacts {
  constructor() { this.groups = new Map(); this.count = 0; this.isCut = false; }
  add(group, artifact, version, entry) {
    if (!this.groups.has(group)) this.groups.set(group, new Map());
    const own = this.groups.get(group); if (!own.has(artifact)) own.set(artifact, new Map());
    const versions = own.get(artifact), before = versions.get(version); if (!before) this.count++;
    if (!before || !before.jar && entry.jar) versions.set(version, entry);
  }
  artifactsOf(group) { return [...this.groups.get(group)?.keys() ?? []].sort(); }
  /** The versions that are there, the newest first. */
  versionsOf(group, artifact) { return [...this.groups.get(group)?.get(artifact)?.keys() ?? []].sort((a, b) => compareVersions(b, a)); }
  /** The version that is offered first: the newest one that is no trial version. */
  newestOf(group, artifact) { const all = this.versionsOf(group, artifact); return all.find(isStable) ?? all[0]; }
  get(group, artifact, version) { return this.groups.get(group)?.get(artifact)?.get(version); }
  *all() { for (const [group, artifacts] of this.groups) for (const [artifact, versions] of artifacts) yield { group, artifact, versions }; }
}
/** Several of them as one; the first one counts where two have the same version. */
function joinArtifacts(list) {
  const all = new Artifacts(); for (const one of list) { all.isCut ||= one.isCut; for (const { group, artifact, versions } of one.all()) for (const [version, entry] of versions) all.add(group, artifact, version, entry); }
  return all;
}
const names = async folder => { try { return await fs.promises.readdir(folder, { withFileTypes: true }); } catch { return []; } };
const isFolder = entry => entry.isDirectory() && !entry.name.startsWith('.');
const jarAmong = (files, artifact, version) => files.find(name => name === `${artifact}-${version}.jar`) ?? files.find(name => name.startsWith(`${artifact}-`) && /\.jar$/iu.test(name) && !/-(?:sources|javadoc|tests|test-sources)\.jar$/iu.test(name));

/** Runs `work` for all that are waiting and all that it adds to them, a few at a time. */
function together(waiting, work, most = LIMITS.together) {
  let running = 0;
  return new Promise(resolve => {
    const next = () => {
      while (running < most && waiting.length) { running++; void Promise.resolve(work(waiting.pop())).catch(() => {}).then(() => { running--; next(); }); }
      if (!running && !waiting.length) resolve();
    };
    next();
  });
}
async function readMaven(root, into, limits) {
  const waiting = [[]]; let seen = 0;
  await together(waiting, async way => {
    if (++seen > limits.folders) { into.isCut = true; return; }
    const folder = path.join(root, ...way), entries = await names(folder);
    if (way.length > 2) {
      const [artifact, version] = way.slice(-2), files = entries.filter(entry => entry.isFile()).map(entry => entry.name);
      // A folder with nothing but a note about a download that failed is none.
      if (files.some(name => name.startsWith(`${artifact}-`) && /\.(?:pom|jar)$/iu.test(name))) {
        const jar = jarAmong(files, artifact, version); into.add(way.slice(0, -2).join('.'), artifact, version, { tool: 'maven', folder, ...jar && { jar: path.join(folder, jar) } }); return;
      }
    }
    if (way.length < limits.depth) for (const entry of entries) if (isFolder(entry)) waiting.push([...way, entry.name]);
  });
}
/** files-2.1/<group>/<artifact>/<version>/<digest>/<file>: the files are looked at when somebody asks for the JAR. */
async function readGradle(root, into, limits) {
  const waiting = (await names(root)).filter(isFolder).map(entry => [entry.name]); let seen = 0;
  await together(waiting, async way => {
    if (++seen > limits.folders) { into.isCut = true; return; }
    const folder = path.join(root, ...way);
    for (const entry of await names(folder)) if (isFolder(entry)) { if (way.length < 2) waiting.push([...way, entry.name]); else into.add(way[0], way[1], entry.name, { tool: 'gradle', folder: path.join(folder, entry.name) }); }
  });
}
/** The JAR of an entry, undefined for one that has none, such as a parent. */
async function jarOf(artifact, version, entry) {
  if (entry.jar || entry.tool !== 'gradle' || entry.isLooked) return entry.jar;
  entry.isLooked = true;
  for (const digest of await names(entry.folder)) {
    if (!digest.isDirectory()) continue;
    const folder = path.join(entry.folder, digest.name), found = jarAmong((await names(folder)).filter(item => item.isFile()).map(item => item.name), artifact, version);
    if (found) { entry.jar = path.join(folder, found); break; }
  }
  return entry.jar;
}
/** roots: [{ tool, folder }]. */
async function readArtifacts(roots, limits = LIMITS) {
  const found = new Artifacts();
  for (const { tool, folder } of roots) await (tool === 'gradle' ? readGradle : readMaven)(folder, found, { ...LIMITS, ...limits });
  return found;
}

/**
 * Keeps what was read. roots(): the folders as they are set now. get() answers the last reading and begins another one behind it when that is
 * older than `keeps` ms, so that nobody waits twice. now(): what is there without waiting.
 */
function createArtifactStore({ roots, keeps = 60_000, clock = Date.now, read = readArtifacts }) {
  let known, readAt = -Infinity, key, running;
  function begin(folders) {
    const own = { key: JSON.stringify(folders) };
    own.done = read(folders).then(found => { if (running === own) { known = found; key = own.key; readAt = clock(); running = undefined; } return found; }, error => { if (running === own) running = undefined; throw error; });
    running = own; return own.done;
  }
  function get() {
    const folders = roots(), wanted = JSON.stringify(folders);
    if (known && key === wanted) { if (clock() - readAt >= keeps && !running) begin(folders).catch(() => {}); return Promise.resolve(known); }
    return running?.key === wanted ? running.done : begin(folders);
  }
  return { get, now: () => known && key === JSON.stringify(roots()) ? known : undefined, forget() { readAt = -Infinity; } };
}

module.exports = { Artifacts, compareVersions, createArtifactStore, gradleHome, isStable, jarOf, joinArtifacts, mavenRepository, readArtifacts, together };
