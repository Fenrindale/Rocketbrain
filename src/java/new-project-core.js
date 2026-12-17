'use strict';

// Writes a new project: what New Project of IntelliJ IDEA asks for (docs/desktop-03370-new-project.md). A file that is already in the
// chosen folder is never changed.
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { GRADLE_VERSIONS, GROOVY_VERSIONS, layoutOf, versionsFor } = require('./project-layouts');

const RESERVED = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/iu;
const coded = (code, message) => Object.assign(Error(message), { code });
const unit = value => value.split('.').every(part => /^[A-Za-z_][A-Za-z_0-9]*$/u.test(part));

/** A folder name under an existing or a new parent folder. */
function folderName(value, what) {
  const name = String(value ?? '').trim();
  if (!name || name.length > 120 || /[\\/:*?"<>|\0-\x1f]/u.test(name) || /[. ]$/u.test(name) || RESERVED.test(name)) throw coded('invalid-request', `${what} can't be used as the name of a folder.`);
  return name;
}
function absolute(value, what) {
  const folder = String(value ?? '').trim();
  if (!path.isAbsolute(folder) || /[\0\r\n]/u.test(folder)) throw coded('invalid-request', `${what} isn't a full path.`);
  return path.resolve(folder);
}

/** What a language project or a module is made of. The window's texts go in, a checked description comes out. */
function normalizeParts(input) {
  const language = input.kind, buildSystem = input.buildSystem;
  if (!['java', 'kotlin', 'groovy'].includes(language)) throw coded('invalid-request', 'Choose a kind of project.');
  if (!['intellij', 'maven', 'gradle'].includes(buildSystem)) throw coded('invalid-request', 'Choose a build system.');
  const gradleDsl = buildSystem === 'gradle' ? input.gradleDsl === 'groovy' ? 'groovy' : 'kotlin' : undefined;
  const groupId = String(input.groupId ?? '').trim() || 'org.example', artifactId = String(input.artifactId ?? '').trim() || String(input.name ?? '').trim().replace(/[^A-Za-z0-9._-]+/gu, '-');
  if (buildSystem !== 'intellij') {
    if (!unit(groupId)) throw coded('invalid-request', `'${groupId}' can't be a group: it is also the name of the package.`);
    if (!/^[A-Za-z0-9_.-]{1,120}$/u.test(artifactId)) throw coded('invalid-request', "The artifact may hold Latin letters, digits, '_', '-' and '.'.");
  }
  return { kind: 'language', language, buildSystem, gradleDsl, groupId, artifactId, addSampleCode: input.addSampleCode === true, compact: input.compact !== false,
    ...input.groovyVersion ? { groovyVersion: String(input.groovyVersion) } : {}, ...input.gradleVersion ? { gradleVersion: String(input.gradleVersion) } : {}, ...input.moduleName ? { moduleName: folderName(input.moduleName, 'The module name') } : {} };
}

function normalizeNewProject(input) {
  if (!input || typeof input !== 'object') throw coded('invalid-request', 'Choose a kind of project.');
  const name = folderName(input.name, 'The name'), base = { name, target: path.join(absolute(input.parent, 'The location'), name), createGitRepository: input.createGitRepository === true };
  if (input.kind === 'empty') return { kind: 'empty', ...base };
  return { ...normalizeParts(input), ...base, jdkHome: absolute(input.jdkHome, 'The JDK'), sdk: String(input.sdk ?? '') };
}

async function inspectJdk(jdkHome, io = fs) {
  const executable = process.platform === 'win32' ? '.exe' : '';
  try {
    for (const name of ['java', 'javac']) if (!(await io.stat(path.join(jdkHome, 'bin', name + executable))).isFile()) throw Error('missing');
    const value = /^JAVA_VERSION="(\d+)(?:\.(\d+))?/mu.exec(await io.readFile(path.join(jdkHome, 'release'), 'utf8')), major = value && Number(value[1] === '1' ? value[2] : value[1]);
    if (!Number.isInteger(major) || major < 8 || major > 30) throw Error('missing');
    return major;
  } catch { throw coded('invalid-request', 'The selected folder is not a supported JDK.'); }
}

// A version that the window remembered may not run on the JDK that is chosen now.
function fitVersions(project) {
  if (project.groovyVersion && !versionsFor(GROOVY_VERSIONS, project.javaVersion).includes(project.groovyVersion)) delete project.groovyVersion;
  if (project.gradleVersion && !versionsFor(GRADLE_VERSIONS, project.javaVersion).includes(project.gradleVersion)) delete project.gradleVersion;
  return project;
}

/**
 * Writes files and folders under `target`. Nothing that is there already is changed; what is there is answered in `kept`. When it can't
 * be finished, what this call made is taken away again.
 */
async function writeLayout(target, layout, { io = fs, signal, copies = [], onProgress } = {}) {
  const files = [], folders = [], kept = [];
  const check = () => { if (signal?.aborted) throw coded('cancelled', 'Cancelled.'); };
  const folder = async where => {
    const missing = [];
    for (let at = where; ; at = path.dirname(at)) {
      const stat = await io.stat(at).catch(error => { if (error.code === 'ENOENT') return undefined; throw error; });
      if (stat && !stat.isDirectory()) throw coded('not-a-folder', `${at} is a file.`);
      if (stat || at === path.dirname(at)) break;
      missing.push(at);
    }
    for (const at of missing.reverse()) { await io.mkdir(at).then(() => folders.push(at), error => { if (error.code !== 'EEXIST') throw error; }); }
  };
  const place = async (relative, write) => {
    check();
    const file = path.join(target, ...relative.split('/'));
    await folder(path.dirname(file)); onProgress?.({ phase: 'writing', file: relative });
    try { await write(file); files.push(file); } catch (error) { if (error.code !== 'EEXIST') { if (error.code !== 'ENOENT') files.push(file); throw error; } kept.push(relative); }
  };
  const takeBack = async () => {
    for (const file of files.reverse()) await io.unlink(file).catch(() => {});
    for (const at of folders.reverse()) await io.rmdir(at).catch(() => {});
  };
  try {
    check(); await folder(target);
    for (const item of layout.directories) { check(); await folder(path.join(target, ...item.split('/'))); }
    for (const [relative, text] of layout.files) await place(relative, file => io.writeFile(file, text, { flag: 'wx' }));
    for (const [relative, from, mode] of copies) await place(relative, async file => { await io.writeFile(file, await io.readFile(from), { flag: 'wx', ...mode ? { mode } : {} }); });
    check();
  } catch (error) { await takeBack(); throw error; }
  return { kept, takeBack };
}

/** The start scripts and the jar of the Gradle wrapper, from the folder that the desktop app carries them in. */
const wrapperFiles = folder => folder ? [['gradlew', path.join(folder, 'gradlew'), 0o755], ['gradlew.bat', path.join(folder, 'gradlew.bat')], ['gradle/wrapper/gradle-wrapper.jar', path.join(folder, 'gradle-wrapper.jar')]] : [];

async function gitInit(folder, { gitPath = 'git', signal, spawnImpl = spawn } = {}) {
  if (signal?.aborted) return;
  const child = spawnImpl(gitPath, ['init', '-q', '--', folder], { cwd: path.dirname(folder), shell: false, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore'] }), stop = () => child.kill();
  signal?.addEventListener('abort', stop, { once: true });
  try {
    const code = await new Promise(resolve => { child.once('error', () => resolve(undefined)); child.once('close', resolve); });
    if (code !== 0) throw coded('git-failed', "Git couldn't make a repository in the new project.");
  } finally { signal?.removeEventListener('abort', stop); }
}

async function createNewProject(input, options = {}) {
  const io = options.fs || fs;
  try {
    const project = normalizeNewProject(input);
    if (project.kind !== 'empty') { project.javaVersion = await inspectJdk(project.jdkHome, io); fitVersions(project); }
    const layout = layoutOf(project), copies = project.buildSystem === 'gradle' ? wrapperFiles(options.wrapper) : [];
    const { kept } = await writeLayout(project.target, layout, { io, signal: options.signal, copies, onProgress: options.onProgress });
    let problem;
    if (project.createGitRepository && !await io.lstat(path.join(project.target, '.git')).then(() => true, () => false)) {
      options.onProgress?.({ phase: 'git' });
      await gitInit(project.target, { signal: options.signal, gitPath: options.gitPath, spawnImpl: options.spawn }).catch(error => { problem = error.message; });
    }
    return { status: 'created', location: project.target, model: layout.model, kept, ...problem ? { problem } : {}, ...project.jdkHome ? { jdkHome: project.jdkHome, javaVersion: project.javaVersion } : {} };
  } catch (error) {
    if (error.code === 'cancelled') return { status: 'cancelled' };
    const known = ['invalid-request', 'not-a-folder'].includes(error.code);
    return { status: 'failed', code: known ? error.code : 'creation-failed', message: known ? error.message : `The project could not be written: ${error.code ?? error.message}.` };
  }
}

module.exports = { absolute, coded, createNewProject, fitVersions, folderName, gitInit, inspectJdk, normalizeNewProject, normalizeParts, wrapperFiles, writeLayout };
