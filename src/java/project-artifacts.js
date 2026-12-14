'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { inside, physicalWorkspacePath } = require('./workbench-model');
const { testOutput } = require('./engine-output');

const execFileAsync = promisify(execFile);
const MAX_DEFINITIONS = 32;
const MAX_LIBRARY_COUNT = 128;
const MAX_LIBRARY_BYTES = 1024 * 1024 * 1024;
const MAX_OUTPUT_FILES = 50000;
const MAX_OUTPUT_BYTES = 1024 * 1024 * 1024;
const className = /^(?:[A-Za-z_$][A-Za-z0-9_$]*\.)*[A-Za-z_$][A-Za-z0-9_$]*$/;
const safeName = /^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/;
// 'demo:jar': the name in the list. The file it makes has a name of its own.
const artifactName = /^[^\\/*?"<>|\x00-\x1f]{1,96}$/;
const jarFile = artifact => artifact.jarName || artifact.name + '.jar';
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
  if (!item || typeof item !== 'object' || !artifactName.test(item.name || '') || item.name !== item.name.trim() ||
      !safeName.test(jarFile(item)) || !/\.jar$/i.test(jarFile(item)) ||
      (item.allModules !== undefined && typeof item.allModules !== 'boolean') ||
      (item.mainClass && !className.test(item.mainClass)) ||
      !['copy', 'extract'].includes(item.libraryMode) || typeof item.includeTests !== 'boolean' ||
      (item.outputDirectory && (!path.isAbsolute(item.outputDirectory) || item.outputDirectory.length > 4096)) ||
      (item.manifestDirectory && (!path.isAbsolute(item.manifestDirectory) || item.manifestDirectory.length > 4096)) ||
      (persisted && !/^[a-f0-9-]{36}$/.test(item.id || ''))) fail('The JAR artifact fields are invalid.');
  const root = physicalWorkspacePath(project.root, roots);
  if (item.moduleUri !== project.uri) fail('The artifact module does not match this imported project.');
  const outputDirectory = path.resolve(item.outputDirectory || path.join(root, 'out', 'artifacts', item.name.replace(/[^\p{L}\p{N}]/gu, '_')));
  if (!inside(root, outputDirectory) || same(root, outputDirectory) ||
      inside(path.join(root, '.rocketbrain'), outputDirectory) ||
      (project.outputRoots || []).some(output => inside(output.path, outputDirectory) || inside(outputDirectory, output.path))) {
    fail('Choose an artifact output directory inside the module and outside compiled output and metadata.');
  }
  const manifestDirectory = path.resolve(item.manifestDirectory || root);
  if (!inside(root, manifestDirectory)) fail('The manifest directory must be inside the module.');
  return { id: item.id, name: item.name, ...(item.jarName && { jarName: item.jarName }), moduleUri: item.moduleUri,
    ...(item.allModules && { allModules: true }),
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

function removeArtifact(project, roots, id) {
  const previous = readArtifactStore(project, roots);
  if (!previous.artifacts.some(item => item.id === id)) return previous;
  return writeArtifactStore(project, roots, previous.revision, previous.artifacts.filter(item => item.id !== id));
}

function checkedDirectory(directory, root, roots) {
  if (!fs.existsSync(directory)) fail('The compiled output directory is missing. Build the module first.');
  const actual = physicalWorkspacePath(directory, roots);
  if (!inside(root, actual) || same(root, actual)) fail('The compiled output is outside the selected module.');
  return actual;
}

// Without a build file the Java engine compiles the module into a folder of its own, outside the project.
function engineDirectory(directory) {
  const stat = fs.lstatSync(directory, { throwIfNoEntry: false });
  if (!stat) fail('The compiled output directory is missing. Build the module first.');
  if (!stat.isDirectory() || stat.isSymbolicLink()) fail('The compiled output is not a regular folder.');
  return directory;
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

// The module, the modules it depends on and theirs, or every module for <All Modules>.
function sourceModules(project, artifact, projects) {
  if (artifact.allModules) return [project, ...projects.filter(item => item.id !== project.id && !item.buildOnly)];
  const found = [project];
  for (const module of found) for (const library of module.libraries || []) {
    const needed = library.projectDependency && projects.find(item => item.id === library.projectDependency.id);
    if (needed && !found.includes(needed)) found.push(needed);
  }
  return found;
}

function checkedLibraries(modules) {
  const seen = new Set(), files = new Set(), libraries = [];
  let bytes = 0;
  for (const item of modules.flatMap(module => module.libraries || [])) {
    if (!item.path || !/\.jar$/i.test(item.path) || files.has(path.normalize(item.path).toLowerCase())) continue;
    files.add(path.normalize(item.path).toLowerCase());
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

// Signature files of an extracted library no longer match the new JAR, and Java would refuse to open it.
function dropSignatures(directory) {
  const meta = path.join(directory, 'META-INF');
  for (const name of fs.existsSync(meta) ? fs.readdirSync(meta) : []) {
    if (/^MANIFEST\.MF$|\.(?:SF|RSA|DSA|EC)$/i.test(name)) fs.rmSync(path.join(meta, name), { force: true, recursive: true });
  }
  fs.rmSync(path.join(directory, 'module-info.class'), { force: true });
}

// The jar tool of `jarHome` packs the output; a project's own JDK may be too old for its options.
async function buildArtifact(project, roots, artifact, { runJar, projects = [project], jarHome } = {}) {
  const root = physicalWorkspacePath(project.root, roots), output = artifact.outputDirectory;
  validateArtifact(artifact, project, roots, true);
  const modules = sourceModules(project, artifact, projects);
  const wanted = item => !item.scopes?.length || item.scopes.includes('main') || artifact.includeTests && item.scopes.includes('test');
  const tests = new Map();
  const directories = modules.flatMap(module => {
    const moduleRoot = module === project ? root : physicalWorkspacePath(module.root, roots);
    const outputRoots = (module.outputRoots || []).filter(wanted);
    if (!outputRoots.length && module.engineOutput) {
      const directory = engineDirectory(module.engineOutput);
      if (!artifact.includeTests) tests.set(directory, testOutput(directory, module.sourceRoots));
      return [directory];
    }
    // A module without Java sources has nothing compiled, such as the parent of the others.
    if (!outputRoots.length && module !== project) return [];
    if (!outputRoots.length) fail('The imported module does not report a compiled main output directory. Build it first.');
    const required = item => module === project && (!item.scopes?.length || item.scopes.includes('main'));
    return outputRoots.filter(item => required(item) || fs.existsSync(item.path))
      .map(item => checkedDirectory(item.path, moduleRoot, roots));
  });
  for (const directory of directories) {
    scanOutput(directory);
    if (fs.existsSync(path.join(directory, 'META-INF', 'MANIFEST.MF'))) {
      fail('Compiled output already contains a manifest. Review the module packaging before building this artifact.');
    }
  }
  if (artifact.mainClass && !directories.some(dir => fs.existsSync(path.join(dir, ...artifact.mainClass.split('.')) + '.class'))) {
    fail('The selected main class is not present in compiled module output. Build the module first.');
  }
  const libraries = checkedLibraries(modules), extract = artifact.libraryMode === 'extract';
  const jdk = jarHome || project.jdk;
  const jar = path.join(jdk || '', 'bin', process.platform === 'win32' ? 'jar.exe' : 'jar');
  if (!jdk || !fs.statSync(jar, { throwIfNoEntry: false })?.isFile()) fail('Select a full JDK with the jar tool in Project Structure.');
  const parent = path.dirname(output);
  if (!inside(root, parent)) fail('Artifact output parent is outside the module.');
  makeSafeDirectory(parent, root);
  physicalWorkspacePath(parent, roots);
  const stage = path.join(parent, '.rocketbrain-artifact-' + crypto.randomUUID());
  const backup = stage + '-backup';
  const outputFiles = [jarFile(artifact), ...(extract ? [] : libraries.map(item => 'lib/' + item.name))];
  const marker = { id: artifact.id, moduleUri: project.uri, files: [] };
  fs.mkdirSync(stage);
  let movedOld = false;
  try {
    const run = (args, cwd) => runJar ? runJar(jar, args, cwd) : execFileAsync(jar, args, { cwd, timeout: 120000, maxBuffer: 1024 * 1024, windowsHide: true });
    let contents = directories;
    const copy = (directory, target) => fs.cpSync(directory, target, { recursive: true,
      filter: file => !tests.get(directory)?.has(path.relative(directory, file).split(path.sep).join('/')) });
    if (extract && libraries.length) {
      const merged = path.join(stage, '.rocketbrain-contents');
      fs.mkdirSync(merged);
      for (const library of libraries) { await run(['--extract', '--file', library.path], merged); dropSignatures(merged); }
      // The modules' own files win over a library's.
      for (const directory of directories) copy(directory, merged);
      scanOutput(merged);
      contents = [merged];
    } else {
      if (libraries.length) fs.mkdirSync(path.join(stage, 'lib'));
      if ([...tests.values()].some(files => files.size)) {
        const merged = path.join(stage, '.rocketbrain-contents');
        for (const directory of directories) copy(directory, merged);
        contents = [merged];
      }
    }
    if (!extract) for (const library of libraries) fs.copyFileSync(library.path, path.join(stage, 'lib', library.name), fs.constants.COPYFILE_EXCL);
    const manifest = path.join(stage, '.rocketbrain-manifest.mf');
    const lines = ['Manifest-Version: 1.0'];
    if (artifact.mainClass) lines.push('Main-Class: ' + artifact.mainClass);
    if (libraries.length && !extract) lines.push('Class-Path: ' + libraries.map(item => 'lib/' + item.name).join(' '));
    fs.writeFileSync(manifest, manifestText(lines), { flag: 'wx' });
    const outputJar = path.join(stage, jarFile(artifact));
    const args = ['--create', '--file', outputJar, '--manifest', manifest];
    for (const directory of contents) args.push('-C', directory, '.');
    await run(args, stage);
    fs.unlinkSync(manifest);
    fs.rmSync(path.join(stage, '.rocketbrain-contents'), { recursive: true, force: true });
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
    return { status: 'built', file: path.join(output, jarFile(artifact)), libraries: libraries.length };
  } catch (error) {
    if (movedOld && !fs.existsSync(output) && fs.existsSync(backup)) fs.renameSync(backup, output);
    throw error;
  } finally {
    if (fs.existsSync(stage)) fs.rmSync(stage, { recursive: true, force: true });
  }
}

// Clean removes what a build made, and only that.
function cleanArtifact(project, roots, artifact) {
  validateArtifact(artifact, project, roots, true);
  if (!fs.existsSync(artifact.outputDirectory)) return { status: 'cleaned' };
  physicalWorkspacePath(artifact.outputDirectory, roots);
  verifyOwnedOutput(artifact.outputDirectory, { id: artifact.id, moduleUri: project.uri });
  fs.rmSync(artifact.outputDirectory, { recursive: true, force: true });
  return { status: 'cleaned' };
}

module.exports = { cleanArtifact, readArtifactStore, saveArtifact, removeArtifact, buildArtifact, validateArtifact, jarFile };
