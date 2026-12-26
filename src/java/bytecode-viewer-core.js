'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const MAX_SOURCE_BYTES = 512 * 1024;
const MAX_CLASS_BYTES = 4 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;
const JAVA_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

const samePath = (left, right) => process.platform === 'win32'
  ? path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase()
  : path.resolve(left) === path.resolve(right);
const within = (parent, child) => {
  const relative = path.relative(parent, child);
  return relative === '' || relative !== '..' && !relative.startsWith('..' + path.sep) &&
    !path.isAbsolute(relative);
};
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function physicalFile(file, limit) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > limit ||
      !samePath(file, fs.realpathSync.native(file))) {
    throw Error('Select a bounded physical Java file in this workspace.');
  }
  return stat;
}

// The folders of sources below a module, and whose classes they become. The generated ones are those of Maven, of the engine for a Gradle
// project and of Gradle itself.
const SOURCE_FOLDERS = [['src/main/java', 'main'], ['src/test/java', 'test'],
  ['target/generated-sources/annotations', 'main'], ['target/generated-test-sources/test-annotations', 'test'],
  ['bin/generated-sources/annotations', 'main'], ['bin/generated-test-sources/annotations', 'test'],
  ['build/generated/sources/annotationProcessor/java/main', 'main'], ['build/generated/sources/annotationProcessor/java/test', 'test']]
  .map(([folder, sourceSet]) => ({ parts: folder.split('/'), sourceSet }));

function sourceLayout(sourcePath, sourceText, workspaceRoot) {
  if (typeof sourceText !== 'string' || Buffer.byteLength(sourceText) > MAX_SOURCE_BYTES ||
      !path.isAbsolute(sourcePath) || !path.isAbsolute(workspaceRoot) ||
      process.platform === 'win32' && /^(?:\\\\|\/\/)/.test(sourcePath) ||
      path.extname(sourcePath).toLowerCase() !== '.java') {
    throw Error('Open a local Java source file below 512 KiB.');
  }
  physicalFile(sourcePath, MAX_SOURCE_BYTES);
  const root = fs.realpathSync.native(workspaceRoot);
  const source = fs.realpathSync.native(sourcePath);
  if (!within(root, source)) throw Error('The Java source is outside its selected workspace.');
  const relative = path.relative(root, source).split(path.sep);
  let marker = -1, folder;
  for (let index = 0; index < relative.length; index++) {
    const found = SOURCE_FOLDERS.find(({ parts }) => index + parts.length < relative.length &&
      parts.every((part, offset) => relative[index + offset] === part));
    if (found) { marker = index; folder = found; }
  }
  if (marker < 0) throw Error('Build a standard Maven or Gradle src/main/java or src/test/java source first.');
  const { sourceSet } = folder;
  const name = path.basename(source, '.java');
  const packageParts = relative.slice(marker + folder.parts.length, -1);
  if (!JAVA_NAME.test(name) || packageParts.some(part => !JAVA_NAME.test(part))) {
    throw Error('Select a Java class with a standard source and package name.');
  }
  const withoutComments = sourceText.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\r\n]*/g, '');
  const declared = /(?:^|[\r\n])\s*package\s+([A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*)\s*;/m
    .exec(withoutComments)?.[1] || '';
  if (declared !== packageParts.join('.')) {
    throw Error('The Java package does not match its physical source directory.');
  }
  const moduleRoot = path.join(root, ...relative.slice(0, marker));
  return { source, root, moduleRoot, sourceSet, name, packageParts,
    internalName: [...packageParts, name].join('/') };
}

function classCandidates(sourcePath, sourceText, workspaceRoot) {
  const layout = sourceLayout(sourcePath, sourceText, workspaceRoot);
  const outputRoots = layout.sourceSet === 'main'
    ? [['Maven target/classes', 'target/classes'], ['Gradle build/classes/java/main', 'build/classes/java/main'],
      ['Eclipse bin/main', 'bin/main'], ['Eclipse bin/default', 'bin/default'], ['Eclipse bin', 'bin']]
    : [['Maven target/test-classes', 'target/test-classes'],
      ['Gradle build/classes/java/test', 'build/classes/java/test'], ['Eclipse bin/test', 'bin/test'],
      ['Eclipse bin', 'bin']];
  const found = [];
  for (const [label, folder] of outputRoots) {
    const output = path.join(layout.moduleRoot, ...folder.split('/'));
    const file = path.join(output, ...layout.packageParts, layout.name + '.class');
    if (!fs.existsSync(file)) continue;
    const stat = physicalFile(file, MAX_CLASS_BYTES);
    if (!within(layout.root, file)) throw Error('Compiled Java output is outside its workspace.');
    const bytes = fs.readFileSync(file);
    if (bytes.length < 8 || bytes.readUInt32BE(0) !== 0xcafebabe) {
      throw Error('The selected compiled Java file has no class-file signature.');
    }
    found.push({ file, label, bytes: stat.size, compiledAt: stat.mtimeMs,
      sourcePath: layout.source, name: layout.name, internalName: layout.internalName });
  }
  if (!found.length) throw Error('Build this Java class, then choose View > Show Bytecode.');
  return found;
}

function javapExecutable(javaHome) {
  if (typeof javaHome !== 'string' || !path.isAbsolute(javaHome) || /^\\\\/.test(javaHome)) {
    throw Error('Configure a local independent JDK before showing bytecode.');
  }
  const home = fs.realpathSync.native(javaHome);
  const release = path.join(home, 'release');
  physicalFile(release, 65536);
  if (/JetBrains|JBR/i.test(fs.readFileSync(release, 'utf8'))) {
    throw Error('Configure an independent full JDK before showing bytecode.');
  }
  const executable = path.join(home, 'bin', process.platform === 'win32' ? 'javap.exe' : 'javap');
  physicalFile(executable, 64 * 1024 * 1024);
  return executable;
}

function runJavap(executable, file, cancellation, spawnProcess = spawn) {
  if (cancellation?.isCancellationRequested) return Promise.reject(Error('Bytecode inspection cancelled.'));
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (['JAVA_TOOL_OPTIONS', 'JDK_JAVA_OPTIONS', '_JAVA_OPTIONS', 'CLASSPATH'].includes(key.toUpperCase())) {
      delete env[key];
    }
  }
  const args = ['-J-Xmx256m', '-J-Duser.language=en', '-J-Duser.country=US',
    '-J-Dfile.encoding=UTF-8', '-v', '-c', '-l', '-p', file];
  return new Promise((resolve, reject) => {
    const child = spawnProcess(executable, args, { windowsHide: true, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = [];
    let bytes = 0, failure;
    const stop = message => { failure ||= Error(message); child.kill('SIGKILL'); };
    const timer = setTimeout(() => stop('Bytecode inspection timed out.'), 15000);
    const subscription = cancellation?.onCancellationRequested?.(() => stop('Bytecode inspection cancelled.'));
    child.stdout.on('data', chunk => {
      bytes += chunk.length;
      if (bytes > MAX_OUTPUT_BYTES) stop('Bytecode display exceeds its two MiB limit.');
      else chunks.push(chunk);
    });
    child.stderr.on('data', () => {});
    child.on('error', () => { failure ||= Error('The configured JDK javap tool could not start.'); });
    child.on('close', code => {
      clearTimeout(timer);
      subscription?.dispose?.();
      if (failure) reject(failure);
      else if (code !== 0) reject(Error('The configured JDK could not read this compiled class.'));
      else resolve(Buffer.concat(chunks).toString('utf8'));
    });
  });
}

async function inspectBytecode({ sourcePath, sourceText, workspaceRoot, chosenFile, javaHome,
  cancellation, spawnProcess }) {
  const candidates = classCandidates(sourcePath, sourceText, workspaceRoot);
  const selected = candidates.find(candidate => samePath(candidate.file, chosenFile));
  if (!selected) throw Error('The selected compiled class changed. Choose it again.');
  const executable = javapExecutable(javaHome);
  const classHash = sha256(fs.readFileSync(selected.file));
  const sourceHash = sha256(fs.readFileSync(selected.sourcePath));
  const text = await runJavap(executable, selected.file, cancellation, spawnProcess);
  if (!samePath(selected.file, fs.realpathSync.native(selected.file)) ||
      sha256(fs.readFileSync(selected.file)) !== classHash ||
      sha256(fs.readFileSync(selected.sourcePath)) !== sourceHash) {
    throw Error('The source or compiled class changed during bytecode inspection.');
  }
  const identity = /^\s*this_class:\s*#\d+\s*\/\/\s*([^\s]+)\s*$/m.exec(text)?.[1];
  if (identity !== selected.internalName) {
    throw Error('The compiled class identity does not match the selected Java source.');
  }
  const sourceStat = fs.statSync(selected.sourcePath);
  return { ...selected, text,
    staleSource: sourceStat.mtimeMs > selected.compiledAt + 1000,
    hasInstructions: /\bCode:\s*\r?\n/.test(text),
    sourceFileAttribute: text.includes('Compiled from "' + selected.name + '.java"') };
}

module.exports = { classCandidates, javapExecutable, runJavap, inspectBytecode };
