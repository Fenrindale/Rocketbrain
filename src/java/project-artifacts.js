'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { inside, physicalWorkspacePath } = require('./workbench-model');

const execFileAsync = promisify(execFile);
const MAX_DEFINITIONS = 32;
const MAX_LIBRARY_COUNT = 128;
const MAX_LIBRARY_BYTES = 1024 * 1024 * 1024;
const MAX_OUTPUT_FILES = 50000;
const MAX_OUTPUT_BYTES = 1024 * 1024 * 1024;
const className = /^(?:[A-Za-z_$][A-Za-z0-9_$]*\.)*[A-Za-z_$][A-Za-z0-9_$]*$/;
const safeName = /^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/;
const same = (a, b) => path.normalize(a).toLowerCase() === path.normalize(b).toLowerCase();
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const definitionFile = project => path.join(project.root, '.rocketbrain', 'artifacts.json');
const fail = message => { throw Error(message); };

function readArtifactStore(project, roots) {
  physicalWorkspacePath(project.root, roots);
  const file = definitionFile(project);
  let raw = '';
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 256 * 1024) fail('Artifact definitions are not a bounded regular file.');
    raw = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (!raw) return { revision: digest(''), artifacts: [] };
  const parsed = JSON.parse(raw);
  if (parsed?.version !== 1 || !Array.isArray(parsed.artifacts) || parsed.artifacts.length > MAX_DEFINITIONS) {
    fail('Artifact definitions have an unsupported format.');
  }
  for (const item of parsed.artifacts) validateArtifact(item, project, roots, true);
  if (new Set(parsed.artifacts.map(item => item.id)).size !== parsed.artifacts.length) fail('Artifact identifiers overlap.');
  return { revision: digest(raw), artifacts: parsed.artifacts };
}

function validateArtifact(item, project, roots, persisted = false) {
  if (!item || typeof item !== 'object' || !safeName.test(item.name || '') ||
      (item.mainClass && !className.test(item.mainClass)) ||
      !['copy', 'extract'].includes(item.libraryMode) || typeof item.includeTests !== 'boolean' ||
      (item.outputDirectory && (!path.isAbsolute(item.outputDirectory) || item.outputDirectory.length > 4096)) ||
      (item.manifestDirectory && (!path.isAbsolute(item.manifestDirectory) || item.manifestDirectory.length > 4096)) ||
      (persisted && !/^[a-f0-9-]{36}$/.test(item.id || ''))) fail('The JAR artifact fields are invalid.');
  const root = physicalWorkspacePath(project.root, roots);
  if (item.moduleUri !== project.uri) fail('The artifact module does not match this imported project.');
  const outputDirectory = path.resolve(item.outputDirectory || path.join(root, 'out', 'artifacts', item.name));
  if (!inside(root, outputDirectory) || same(root, outputDirectory) ||
      inside(path.join(root, '.rocketbrain'), outputDirectory) ||
      (project.outputRoots || []).some(output => inside(output.path, outputDirectory) || inside(outputDirectory, output.path))) {
    fail('Choose an artifact output directory inside the module and outside compiled output and metadata.');
  }
  const manifestDirectory = path.resolve(item.manifestDirectory || root);
  if (!inside(root, manifestDirectory)) fail('The manifest directory must be inside the module.');
  return { id: item.id, name: item.name, moduleUri: item.moduleUri,
    mainClass: item.mainClass || '', libraryMode: item.libraryMode, includeTests: item.includeTests,
    manifestDirectory, outputDirectory };
}

function writeArtifactStore(project, roots, previousRevision, artifacts) {
  if (readArtifactStore(project, roots).revision !== previousRevision) fail('Artifact definitions changed. Reopen Project Structure.');
  const directory = path.join(project.root, '.rocketbrain');
  if (fs.existsSync(directory)) physicalWorkspacePath(directory, roots);
  else fs.mkdirSync(directory);
  const file = definitionFile(project), temporary = file + '.' + crypto.randomUUID() + '.tmp';
  const raw = JSON.stringify({ version: 1, artifacts }, null, 2) + '\n';
  try { fs.writeFileSync(temporary, raw, { flag: 'wx' }); fs.renameSync(temporary, file); }
  finally { if (fs.existsSync(temporary)) fs.rmSync(temporary); }
  return { revision: digest(raw), artifacts };
}

function saveArtifact(project, roots, request, modelRevision) {
  if (request?.projectUri !== project.uri || request?.modelRevision !== modelRevision) {
    fail('The imported module changed. Reopen Project Structure.');
  }
  const previous = readArtifactStore(project, roots);
  if (previous.revision !== request.artifactRevision) fail('Artifact definitions changed. Reopen Project Structure.');
  const draft = validateArtifact(request.artifact, project, roots);
  const existing = draft.id && previous.artifacts.find(item => item.id === draft.id);
  if (draft.id && !existing) fail('The selected artifact no longer exists.');
  if (previous.artifacts.some(item => item.name.toLowerCase() === draft.name.toLowerCase() && item.id !== draft.id)) {
    fail('An artifact with this name already exists.');
  }
  if (!existing && previous.artifacts.length >= MAX_DEFINITIONS) fail('The module already has 32 artifact definitions.');
  draft.id ||= crypto.randomUUID();
  const artifacts = existing ? previous.artifacts.map(item => item.id === draft.id ? draft : item)
    : [...previous.artifacts, draft];
  const result = writeArtifactStore(project, roots, previous.revision, artifacts);
  return { ...result, artifact: draft };
}

function checkedDirectory(directory, root, roots) {
  if (!fs.existsSync(directory)) fail('The compiled output directory is missing. Build the module first.');
  const actual = physicalWorkspacePath(directory, roots);
  if (!inside(root, actual) || same(root, actual)) fail('The compiled output is outside the selected module.');
  return actual;
}

function scanOutput(directory) {
  let files = 0, bytes = 0;
  const visit = (current, depth) => {
    if (depth > 48) fail('Compiled output directory is too deep.');
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const file = path.join(current, entry.name), stat = fs.lstatSync(file);
      if (stat.isSymbolicLink()) fail('Compiled output contains a symbolic link.');
      if (stat.isDirectory()) visit(file, depth + 1);
      else if (stat.isFile()) {
        files++; bytes += stat.size;
        if (files > MAX_OUTPUT_FILES || bytes > MAX_OUTPUT_BYTES) fail('Compiled output exceeds the bounded JAR build limit.');
      } else fail('Compiled output contains an unsupported file.');
    }
  };
  visit(directory, 0);
  return { files, bytes };
}

function checkedLibraries(project) {
  const seen = new Set(), libraries = [];
  let bytes = 0;
  for (const item of project.libraries || []) {
    if (!item.path || !/\.jar$/i.test(item.path)) continue;
    const stat = fs.lstatSync(item.path);
    if (!stat.isFile() || stat.isSymbolicLink()) fail('A module library is no longer a regular JAR.');
    const name = path.basename(item.path);
    if (!safeName.test(name) || seen.has(name.toLowerCase())) fail('Module library names are unsafe or overlap.');
    seen.add(name.toLowerCase()); libraries.push({ path: item.path, name }); bytes += stat.size;
    if (libraries.length > MAX_LIBRARY_COUNT || bytes > MAX_LIBRARY_BYTES) fail('Module libraries exceed the bounded JAR build limit.');
  }
  return libraries;
}

function manifestText(lines) {
  return lines.map(line => {
    const pieces = [line.slice(0, 72)];
    for (let offset = 72; offset < line.length; offset += 71) pieces.push(' ' + line.slice(offset, offset + 71));
    return pieces.join('\r\n');
  }).join('\r\n') + '\r\n\r\n';
}

function fileIdentity(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink()) fail('Artifact output contains a linked or non-regular file.');
  const hash = crypto.createHash('sha256'), buffer = Buffer.allocUnsafe(1024 * 1024);
  const handle = fs.openSync(file, 'r');
  try {
    for (let read; (read = fs.readSync(handle, buffer, 0, buffer.length, null)) > 0;) hash.update(buffer.subarray(0, read));
  } finally { fs.closeSync(handle); }
  return { size: stat.size, sha256: hash.digest('hex') };
}

function verifyOwnedOutput(output, identity) {
  const stat = fs.lstatSync(output), owner = path.join(output, '.rocketbrain-artifact-owner.json');
  const ownerStat = fs.lstatSync(owner, { throwIfNoEntry: false });
  if (!stat.isDirectory() || stat.isSymbolicLink() || !ownerStat?.isFile() || ownerStat.isSymbolicLink() || ownerStat.size > 16 * 1024) {
    fail('Artifact output contains files not owned by this artifact.');
  }
  let marker;
  try { marker = JSON.parse(fs.readFileSync(owner, 'utf8')); }
  catch { fail('Artifact output ownership metadata is invalid.'); }
  if (marker?.id !== identity.id || marker?.moduleUri !== identity.moduleUri ||
      !Array.isArray(marker.files) || marker.files.length > MAX_LIBRARY_COUNT + 1) {
    fail('Artifact output belongs to another or invalid artifact.');
  }
  const listed = new Map(marker.files.map(file => [file?.path, file]));
  if (listed.size !== marker.files.length || marker.files.some(file => !file ||
      typeof file.path !== 'string' || !Number.isSafeInteger(file.size) || file.size < 0 ||
      !/^[a-f0-9]{64}$/.test(file.sha256 || '') ||
      (file.path !== path.basename(file.path) && !/^lib\/[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(file.path))) ||
      marker.files.filter(file => !file.path.includes('/')).length !== 1 ||
      !marker.files.filter(file => !file.path.includes('/')).every(file => safeName.test(file.path) && file.path.endsWith('.jar'))) {
    fail('Artifact output ownership metadata is invalid.');
  }
  const actual = [];
  for (const entry of fs.readdirSync(output, { withFileTypes: true })) {
    if (entry.name === '.rocketbrain-artifact-owner.json') continue;
    if (entry.name === 'lib' && entry.isDirectory() && !entry.isSymbolicLink()) {
      for (const nested of fs.readdirSync(path.join(output, 'lib'), { withFileTypes: true })) {
        if (!nested.isFile() || nested.isSymbolicLink()) fail('Artifact output contains files not owned by this artifact.');
        actual.push('lib/' + nested.name);
      }
    } else if (entry.isFile() && !entry.isSymbolicLink()) actual.push(entry.name);
    else fail('Artifact output contains files not owned by this artifact.');
  }
  if (actual.length !== listed.size || actual.some(file => !listed.has(file))) {
    fail('Artifact output contains files not owned by this artifact.');
  }
  for (const relative of actual) {
    const expected = listed.get(relative), current = fileIdentity(path.join(output, ...relative.split('/')));
    if (expected.size !== current.size || expected.sha256 !== current.sha256) {
      fail('Artifact output contains a modified file; the previous build was preserved.');
    }
  }
}

function makeSafeDirectory(directory, root) {
  if (!inside(root, directory)) fail('Artifact output parent is outside the module.');
  let current = root;
  for (const part of path.relative(root, directory).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    if (fs.existsSync(current)) {
      const stat = fs.lstatSync(current);
      if (!stat.isDirectory() || stat.isSymbolicLink() || !inside(root, fs.realpathSync.native(current))) {
        fail('Artifact output path contains a link or non-directory.');
      }
    } else fs.mkdirSync(current);
  }
}

async function buildArtifact(project, roots, artifact, { runJar } = {}) {
  if (artifact.libraryMode !== 'copy') fail('Extract-to-target-JAR builds are not supported yet. Select Copy to the output directory in Project Structure.');
  if (artifact.includeTests) fail('Include tests builds are not supported yet. Clear Include tests in Project Structure.');
  const root = physicalWorkspacePath(project.root, roots), output = artifact.outputDirectory;
  validateArtifact(artifact, project, roots, true);
  const outputRoots = (project.outputRoots || []).filter(item => !item.scopes?.length || item.scopes.includes('main'));
  if (!outputRoots.length) fail('The imported module does not report a compiled main output directory. Build it first.');
  const directories = outputRoots.map(item => checkedDirectory(item.path, root, roots));
  for (const directory of directories) {
    scanOutput(directory);
    if (fs.existsSync(path.join(directory, 'META-INF', 'MANIFEST.MF'))) {
      fail('Compiled output already contains a manifest. Review the module packaging before building this artifact.');
    }
  }
  if (artifact.mainClass && !directories.some(dir => fs.existsSync(path.join(dir, ...artifact.mainClass.split('.')) + '.class'))) {
    fail('The selected main class is not present in compiled module output. Build the module first.');
  }
  const libraries = checkedLibraries(project);
  const jdk = project.jdk;
  const jar = path.join(jdk || '', 'bin', process.platform === 'win32' ? 'jar.exe' : 'jar');
  if (!jdk || !fs.statSync(jar, { throwIfNoEntry: false })?.isFile()) fail('Select a full JDK with the jar tool in Project Structure.');
  const parent = path.dirname(output);
  if (!inside(root, parent)) fail('Artifact output parent is outside the module.');
  makeSafeDirectory(parent, root);
  physicalWorkspacePath(parent, roots);
  const stage = path.join(parent, '.rocketbrain-artifact-' + crypto.randomUUID());
  const backup = stage + '-backup';
  const outputFiles = [artifact.name + '.jar', ...libraries.map(item => 'lib/' + item.name)];
  const marker = { id: artifact.id, moduleUri: project.uri, files: [] };
  fs.mkdirSync(stage);
  let movedOld = false;
  try {
    if (libraries.length) fs.mkdirSync(path.join(stage, 'lib'));
    for (const library of libraries) fs.copyFileSync(library.path, path.join(stage, 'lib', library.name), fs.constants.COPYFILE_EXCL);
    const manifest = path.join(stage, '.rocketbrain-manifest.mf');
    const lines = ['Manifest-Version: 1.0'];
    if (artifact.mainClass) lines.push('Main-Class: ' + artifact.mainClass);
    if (libraries.length) lines.push('Class-Path: ' + libraries.map(item => 'lib/' + item.name).join(' '));
    fs.writeFileSync(manifest, manifestText(lines), { flag: 'wx' });
    const outputJar = path.join(stage, artifact.name + '.jar');
    const args = ['--create', '--file', outputJar, '--manifest', manifest];
    for (const directory of directories) args.push('-C', directory, '.');
    if (runJar) await runJar(jar, args); else await execFileAsync(jar, args, { timeout: 120000, maxBuffer: 1024 * 1024, windowsHide: true });
    fs.unlinkSync(manifest);
    if (!fs.statSync(outputJar, { throwIfNoEntry: false })?.isFile()) fail('The JDK jar tool did not produce an artifact.');
    marker.files = outputFiles.map(relative => ({ path: relative,
      ...fileIdentity(path.join(stage, ...relative.split('/'))) }));
    fs.writeFileSync(path.join(stage, '.rocketbrain-artifact-owner.json'), JSON.stringify(marker));
    if (fs.existsSync(output)) {
      verifyOwnedOutput(output, marker);
      fs.renameSync(output, backup); movedOld = true;
    }
    fs.renameSync(stage, output);
    if (movedOld) fs.rmSync(backup, { recursive: true, force: true });
    return { status: 'built', file: path.join(output, artifact.name + '.jar'), libraries: libraries.length };
  } catch (error) {
    if (movedOld && !fs.existsSync(output) && fs.existsSync(backup)) fs.renameSync(backup, output);
    throw error;
  } finally {
    if (fs.existsSync(stage)) fs.rmSync(stage, { recursive: true, force: true });
  }
}

module.exports = { readArtifactStore, saveArtifact, buildArtifact, validateArtifact };
