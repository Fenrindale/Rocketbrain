'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { independentJavaExecutable } = require('./debug-runtime');
const { packageName,cancelled,inside,buildFingerprint,fail } = require('./workbench-model');
const { createKeptFiles } = require('./kept-files');
const helper = require('./mixed-jvm-classfile-source.json');

const run = promisify(execFile);
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const MAIN_SOURCES = ['src/main/java','src/main/kotlin'];
// The names buildFingerprint reads (src/java/workbench-model.js).
const BUILD_FILES = ['pom.xml','build.gradle','build.gradle.kts','settings.gradle','settings.gradle.kts','gradle.properties'];
const CLASS_PATHS = {gradle:['build/classes/java/main','build/classes/kotlin/main'],maven:['target/classes']};
// What the Java engine writes into a class whose source it could not compile, as one that uses a Kotlin class it does not know.
const UNCOMPILED = 'Unresolved compilation problem';
const normalizeMixedText = text => text.replace(/\r\n/g,'\n');

/**
 * The accepted files below the roots, each as take() makes it of its bytes. kept: what an earlier inspection has made of them; only the files
 * that are other ones since then are read again.
 */
async function inspectFiles(project,roots,accept,{count,bytes:budget,cancellation},take,kept = createKeptFiles()) {
  const files = [], found = [];
  let size = 0, entries = 0;
  const unfit = () => fail('Mixed JVM inspection requires bounded physical files in the selected source or class roots.');
  async function visit(directory,depth) {
    if (depth > 32) throw fail('Mixed JVM files exceed 32 directory levels.');
    for await (const entry of await fsp.opendir(directory)) {
      if (++entries > 8000 || cancelled(cancellation)) throw fail('Mixed JVM inspection exceeded its directory limit or was cancelled.');
      const file = path.join(directory,entry.name);
      if (entry.isDirectory()) await visit(file,depth+1);
      else if (entry.isFile() && accept(entry.name) && files.push(file) > count) throw unfit();
    }
  }
  async function inspect(file) {
    const asked = Date.now(), stat = await fsp.lstat(file);
    if (!stat.isFile() || stat.size > 512*1024 || (size += stat.size) > budget) throw unfit();
    const place = kept.at(file,stat,asked);
    if (place.value) return place.value;
    if (path.relative(file,fs.realpathSync(file))) throw unfit();
    const bytes = await fsp.readFile(file);
    if (bytes.length !== stat.size) throw fail('A mixed JVM file changed during inspection.');
    return place.keep(take({file,bytes,sha:digest(bytes)}));
  }
  for (const relative of roots) {
    const directory = path.join(project.root,relative);
    if (!fs.existsSync(directory)) continue;
    const stat = fs.lstatSync(directory), real = fs.realpathSync(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink() || path.relative(directory,real) || !inside(project.root,real)) {
      throw fail('Use physical main source and output directories inside the mixed JVM project.');
    }
    await visit(real,0);
  }
  for (let at = 0; at < files.length; at += 32) {
    if (cancelled(cancellation)) throw fail('Mixed JVM inspection was cancelled.');
    found.push(...await Promise.all(files.slice(at,at+32).map(inspect)));
  }
  return found.sort((a,b) => a.file.localeCompare(b.file));
}

function mixedSources(project,cancellation,kept) {
  return inspectFiles(project,MAIN_SOURCES,name => /\.(?:kt|java)$/.test(name),{count:240,bytes:8*1024*1024,cancellation},({file,bytes,sha}) => {
    const text = normalizeMixedText(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    const language = file.endsWith('.kt') ? 'kotlin' : 'java';
    const pkg = packageName(text,language);
    return {file,text,sha,language,package:pkg};
  },kept);
}

async function compiledClasses(project,cancellation,take,kept) {
  const roots = CLASS_PATHS[project.tool];
  if (!roots) throw fail('Choose a mixed Gradle or Maven project.');
  return inspectFiles(project,roots,name => name.endsWith('.class'),{count:500,bytes:24*1024*1024,cancellation},take,kept);
}

/**
 * The Java engine compiles into the same folder as Maven, also what it cannot compile. For Maven such a class is newer than its source, so that it
 * stays as it is and the calls in it are never found. Where there is one, the class of every Java source goes, and Maven compiles them all.
 * Whether there was one. A class that cannot be removed now stays: Maven brings the others back.
 */
async function removeUncompiledClasses(project,sources,cancellation) {
  const out = path.join(project.root,CLASS_PATHS.maven[0]), files = await compiledClasses(project,cancellation,({file,bytes}) => ({file,uncompiled:bytes.includes(UNCOMPILED)}));
  if (!files.some(item => item.uncompiled)) return false;
  const main = new Set(sources.files.filter(source => source.language === 'java' && source.package !== null).map(source =>
    path.join(...source.package.split('.'),path.basename(source.file,'.java')+'.class')));
  for (const {file,uncompiled} of files) if (uncompiled || main.has(path.relative(out,file))) await fsp.rm(file,{force:true}).catch(() => {});
  return true;
}

// buildFingerprint, asked for again when one of the files it is made of is another one.
async function keptBuild(root,kept) {
  const asked = Date.now(), stats = await Promise.all(BUILD_FILES.map(name => fsp.lstat(path.join(root,name)).catch(() => undefined)));
  const place = kept.at(root,stats,asked);
  return place.value || place.keep(buildFingerprint(root));
}

const fingerprint = files => JSON.stringify(files.map(({file,sha}) => [file,sha]));

async function snapshotMixedSources(project,cancellation,kept = createKeptFiles()) {
  const files = await mixedSources(project,cancellation,kept);
  if (!files.some(file => file.language === 'java') || !files.some(file => file.language === 'kotlin')) {
    throw fail('The conventional main roots must contain saved Java and Kotlin sources.');
  }
  return {files,fingerprint:fingerprint(files),buildFingerprint:await keptBuild(project.root,kept)};
}

function parseClasses(output,count) {
  const classes = [], names = new Set();
  for (const row of output.replace(/\r?\n$/,'').split(/\r?\n/)) {
    const [kind,rawIndex,...values] = row.split('\t'), index = Number(rawIndex);
    if (!Number.isSafeInteger(index) || index < 0 || index >= count) throw fail('Invalid JDK class-file report.');
    if (kind === 'class' && values.length === 3) {
      const [name,source,superName] = values;
      if (classes[index] || names.has(name)) throw fail('Mixed JVM compilation returned duplicate binary names.');
      names.add(name);
      classes[index] = {name,source,superName,methods:[],calls:[]};
    } else if (classes[index] && kind === 'method' && values.length === 3) {
      const [name,descriptor,line] = values;
      classes[index].methods.push({name,descriptor,line:Number(line)});
    } else if (classes[index] && kind === 'call' && values.length === 4) {
      const [line,owner,name,descriptor] = values;
      classes[index].calls.push({line:Number(line),owner,name,descriptor});
    } else {
      throw fail('Invalid JDK class-file report.');
    }
  }
  if (classes.filter(Boolean).length !== count) throw fail('The JDK class-file report is incomplete.');
  return classes;
}

async function readMixedClassMetadata(files,javaHome,cancellation) {
  const executable = independentJavaExecutable(path.join(javaHome,'bin',process.platform === 'win32' ? 'java.exe' : 'java'));
  // VS Code's profile/workspace storage can exceed the Windows mkdtemp path limit.
  const parent = await fsp.realpath(os.tmpdir());
  const workspace = await fsp.mkdtemp(path.join(parent,'mixed-classfiles-'));
  const controller = new AbortController();
  const subscription = cancellation?.onCancellationRequested?.(() => controller.abort());
  try {
    const program = path.join(workspace,'MixedClassInspector.java'), list = path.join(workspace,'classes.txt');
    const copies = files.map((_,index) => path.join(workspace,index+'.class'));
    await fsp.writeFile(program,helper,{flag:'wx'});
    await fsp.writeFile(list,copies.map(file => Buffer.from(file).toString('base64')).join('\n'),{flag:'wx'});
    for (const [index,file] of files.entries()) {
      if (cancelled(cancellation)) throw fail('Mixed JVM inspection was cancelled.');
      await fsp.writeFile(copies[index],file.bytes,{flag:'wx'});
    }
    if (cancelled(cancellation)) throw fail('Mixed JVM inspection was cancelled.');
    const env = {...process.env};
    for (const key of Object.keys(env)) if (['JAVA_TOOL_OPTIONS','JDK_JAVA_OPTIONS','_JAVA_OPTIONS','CLASSPATH'].includes(key.toUpperCase())) delete env[key];
    const {stdout} = await run(executable,['--source','25',program,list],{
      cwd:workspace,env,windowsHide:true,timeout:30000,maxBuffer:8*1024*1024,signal:controller.signal
    });
    return parseClasses(stdout,files.length);
  } finally {
    subscription?.dispose();
    const verified = await fsp.realpath(workspace);
    if (path.relative(workspace,verified) || path.dirname(verified) !== parent ||
        !path.basename(verified).startsWith('mixed-classfiles-')) {
      throw fail('Mixed JVM compiler inspection storage changed before cleanup.');
    }
    await fsp.rm(verified,{recursive:true,force:true,maxRetries:5,retryDelay:150});
  }
}

async function analyzeMixedClasses({project,sources,javaHome,cancellation}) {
  const files = await compiledClasses(project,cancellation,item => item);
  if (!files.length) throw fail('Build the conventional main output folders before indexing mixed Java/Kotlin classes.');
  const classes = await readMixedClassMetadata(files,javaHome,cancellation);
  const index = {project,sources,classes,classFingerprint:fingerprint(files),kept:createKeptFiles()};
  await assertMixedCurrent(index,cancellation);
  return index;
}

async function readStagedKotlinClasses(directory,javaHome,cancellation) {
  const files = await inspectFiles({root:directory},['.'],name=>name.endsWith('.class'),{count:500,bytes:24*1024*1024,cancellation},item => item);
  if (!files.length) throw fail('Kotlin staging did not produce inspectable JVM classes.');
  return readMixedClassMetadata(files,javaHome,cancellation);
}

async function assertMixedCurrent({project,sources,classFingerprint,kept},cancellation) {
  const current = await snapshotMixedSources(project,cancellation,kept);
  if (current.fingerprint !== sources.fingerprint || current.buildFingerprint !== sources.buildFingerprint ||
      fingerprint(await compiledClasses(project,cancellation,({file,sha}) => ({file,sha}),kept)) !== classFingerprint) {
    throw fail('Mixed JVM source, build or output files changed. Build and index the project again.');
  }
}

module.exports = { normalizeMixedText,removeUncompiledClasses,snapshotMixedSources,analyzeMixedClasses,assertMixedCurrent,readStagedKotlinClasses };
