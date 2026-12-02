'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

const KOTLIN_VERSION = '2.4.21';
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,79}$/u;
const SEGMENT = /^[A-Za-z_][A-Za-z_0-9]*$/;
const ARTIFACT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const RESERVED = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i;

function failed(code, message) { return { status: 'failed', code, message }; }
function codedError(code, message) { return Object.assign(Error(message), { code }); }
function hash(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function xml(value) { return String(value).replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]); }
function groovy(value) { return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'"); }

function normalizeNewProject(input) {
  if (!input || typeof input !== 'object') throw Error('Choose a new project type.');
  const kind = input.kind === 'empty' ? 'empty' : input.kind === 'language' ? 'language' : null;
  if (!kind) throw Error('Choose an empty project or a language project.');
  const name = String(input.name || '').trim();
  if (!NAME.test(name) || /[. ]$/.test(name) || RESERVED.test(name)) {
    throw Error('Choose a project name without path characters or a reserved device name.');
  }
  const location = String(input.location || '');
  if (!path.isAbsolute(location) || /[\0\r\n]/.test(location)) throw Error('Choose an absolute project location.');
  const target = path.resolve(location);
  const leaf = path.basename(target);
  if (target === path.parse(target).root || /[. ]$/.test(leaf) || RESERVED.test(leaf)) {
    throw Error('Choose a project folder below a drive root.');
  }
  const base = { kind, name, target, createGitRepository: input.createGitRepository === true };
  if (kind === 'empty') return base;
  const language = input.language;
  if (!['java', 'kotlin'].includes(language)) throw Error('Choose Java or Kotlin.');
  const buildSystem = input.buildSystem;
  if (!['intellij', 'maven', 'gradle'].includes(buildSystem)) throw Error('Choose the native, Maven or Gradle build system.');
  const gradleDsl = buildSystem === 'gradle' ? input.gradleDsl || 'kotlin' : undefined;
  if (buildSystem === 'gradle' && !['kotlin', 'groovy'].includes(gradleDsl)) {
    throw Error('Choose Groovy or Kotlin for the Gradle build script.');
  }
  const groupId = String(input.groupId || 'org.example').trim();
  if (!groupId.split('.').every(segment => SEGMENT.test(segment))) throw Error('Enter a valid package-style group ID.');
  const derivedArtifact = name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  const artifactId = String(input.artifactId || derivedArtifact || 'app').trim();
  if (!ARTIFACT.test(artifactId)) throw Error('Enter a valid artifact ID.');
  const javaVersion = input.javaVersion === undefined ? undefined : Number(input.javaVersion);
  if (javaVersion !== undefined && (!Number.isInteger(javaVersion) || javaVersion < 8 || javaVersion > 30)) {
    throw Error('Choose a supported Java version from 8 through 30.');
  }
  const kotlinVersion = language === 'kotlin' ? String(input.kotlinVersion || KOTLIN_VERSION) : undefined;
  if (kotlinVersion && !/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(kotlinVersion)) {
    throw Error('Choose a valid Kotlin compiler version.');
  }
  const jdkHome = String(input.jdkHome || '').trim();
  if (!path.isAbsolute(jdkHome) || /[\0\r\n]/.test(jdkHome)) {
    throw Error('Select a local JDK before creating a language project.');
  }
  return { ...base, language, buildSystem, gradleDsl, groupId, artifactId, javaVersion,
    kotlinVersion, jdkHome: path.resolve(jdkHome), addSampleCode: input.addSampleCode === true };
}

async function inspectJdk(jdkHome, io = fs) {
  const executable = process.platform === 'win32' ? '.exe' : '';
  try {
    for (const name of ['java', 'javac']) {
      const stat = await io.stat(path.join(jdkHome, 'bin', name + executable));
      if (!stat.isFile()) throw Error('missing');
    }
    const release = await io.readFile(path.join(jdkHome, 'release'), 'utf8');
    const value = /^JAVA_VERSION="(\d+)(?:\.(\d+))?/m.exec(release);
    if (!value) throw Error('missing');
    const major = value[1] === '1' ? Number(value[2]) : Number(value[1]);
    if (!Number.isInteger(major) || major < 8 || major > 30) throw Error('missing');
    return major;
  } catch {
    throw Error('The selected folder is not a supported JDK.');
  }
}

function sourceFile(project) {
  if (!project.addSampleCode) return null;
  const packagePath = project.buildSystem === 'intellij' ? '' : project.groupId.replaceAll('.', '/');
  const root = project.buildSystem === 'intellij' ? 'src' :
    `src/main/${project.language}`;
  const suffix = project.language === 'java' ? 'java' : 'kt';
  const packageLine = packagePath ? `package ${project.groupId};\n\n` : '';
  const content = project.language === 'java'
    ? `${packageLine}public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello, world!");\n    }\n}\n`
    : `${packageLine.replace(';', '')}fun main() {\n    println("Hello, world!")\n}\n`;
  return [`${root}/${packagePath ? packagePath + '/' : ''}Main.${suffix}`, content];
}

function mavenPom(project) {
  const junit = project.javaVersion >= 17 ? '6.0.0' : '5.13.4';
  const kotlin = project.language === 'kotlin' ? `\n    <kotlin.version>${xml(project.kotlinVersion)}</kotlin.version>\n    <kotlin.compiler.jvmTarget>${project.javaVersion}</kotlin.compiler.jvmTarget>` : '';
  const kotlinDependency = project.language === 'kotlin' ? `\n    <dependency><groupId>org.jetbrains.kotlin</groupId><artifactId>kotlin-stdlib</artifactId><version>\${kotlin.version}</version></dependency>` : '';
  const kotlinPlugin = project.language === 'kotlin' ? `\n      <plugin><groupId>org.jetbrains.kotlin</groupId><artifactId>kotlin-maven-plugin</artifactId><version>\${kotlin.version}</version><extensions>true</extensions></plugin>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<project xmlns="http://maven.apache.org/POM/4.0.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd">\n  <modelVersion>4.0.0</modelVersion>\n  <groupId>${xml(project.groupId)}</groupId>\n  <artifactId>${xml(project.artifactId)}</artifactId>\n  <version>1.0-SNAPSHOT</version>\n  <name>${xml(project.name)}</name>\n  <properties>\n    <project.build.sourceEncoding>UTF-8</project.build.sourceEncoding>\n    <maven.compiler.release>${project.javaVersion}</maven.compiler.release>${kotlin}\n  </properties>\n  <dependencyManagement><dependencies>\n    <dependency><groupId>org.junit</groupId><artifactId>junit-bom</artifactId><version>${junit}</version><type>pom</type><scope>import</scope></dependency>\n  </dependencies></dependencyManagement>\n  <dependencies>${kotlinDependency}\n    <dependency><groupId>org.junit.jupiter</groupId><artifactId>junit-jupiter</artifactId><scope>test</scope></dependency>\n  </dependencies>\n  <build><plugins>${kotlinPlugin}\n    <plugin><groupId>org.apache.maven.plugins</groupId><artifactId>maven-compiler-plugin</artifactId><version>3.14.1</version></plugin>\n    <plugin><groupId>org.apache.maven.plugins</groupId><artifactId>maven-surefire-plugin</artifactId><version>3.5.4</version></plugin>\n  </plugins></build>\n</project>\n`;
}

function gradleFiles(project) {
  const kotlin = project.language === 'kotlin';
  const dsl = project.gradleDsl;
  const junit = project.javaVersion >= 17 ? '6.0.0' : '5.13.4';
  if (dsl === 'kotlin') {
    const plugin = kotlin ? `kotlin("jvm") version "${project.kotlinVersion}"` : '`java`';
    const application = project.addSampleCode ? '\n    application' : '';
    const main = project.addSampleCode ? `\napplication { mainClass = "${project.groupId}.Main${kotlin ? 'Kt' : ''}" }` : '';
    return [
      ['settings.gradle.kts', `rootProject.name = ${JSON.stringify(project.name)}\n`],
      ['build.gradle.kts', `plugins {\n    ${plugin}${application}\n}\ngroup = ${JSON.stringify(project.groupId)}\nversion = "1.0-SNAPSHOT"\nrepositories { mavenCentral() }\n${kotlin ? `kotlin { jvmToolchain(${project.javaVersion}) }` : `java { toolchain { languageVersion = JavaLanguageVersion.of(${project.javaVersion}) } }`}\ndependencies {\n    testImplementation(platform("org.junit:junit-bom:${junit}"))\n    testImplementation("org.junit.jupiter:junit-jupiter")\n    testRuntimeOnly("org.junit.platform:junit-platform-launcher")\n}\ntasks.test { useJUnitPlatform() }${main}\n`]
    ];
  }
  const plugin = kotlin ? `id 'org.jetbrains.kotlin.jvm' version '${project.kotlinVersion}'` : "id 'java'";
  const application = project.addSampleCode ? "\n    id 'application'" : '';
  const main = project.addSampleCode ? `\napplication { mainClass = '${groovy(project.groupId)}.Main${kotlin ? 'Kt' : ''}' }` : '';
  return [
    ['settings.gradle', `rootProject.name = '${groovy(project.name)}'\n`],
    ['build.gradle', `plugins {\n    ${plugin}${application}\n}\ngroup = '${groovy(project.groupId)}'\nversion = '1.0-SNAPSHOT'\nrepositories { mavenCentral() }\n${kotlin ? `kotlin { jvmToolchain(${project.javaVersion}) }` : `java { toolchain { languageVersion = JavaLanguageVersion.of(${project.javaVersion}) } }`}\ndependencies {\n    testImplementation platform('org.junit:junit-bom:${junit}')\n    testImplementation 'org.junit.jupiter:junit-jupiter'\n    testRuntimeOnly 'org.junit.platform:junit-platform-launcher'\n}\ntest { useJUnitPlatform() }${main}\n`]
  ];
}

function projectFiles(project) {
  const files = [['.gitignore', '.idea/\n*.iml\n.gradle/\nbuild/\ntarget/\nout/\n*.class\n']];
  if (project.kind === 'empty') return { files, directories: [], model: 'empty' };
  const sourceRoot = project.buildSystem === 'intellij' ? 'src' : `src/main/${project.language}`;
  const directories = project.buildSystem === 'intellij' ? [sourceRoot] :
    [sourceRoot, `src/test/${project.language}`];
  if (project.buildSystem === 'maven') files.push(['pom.xml', mavenPom(project)]);
  if (project.buildSystem === 'gradle') files.push(...gradleFiles(project));
  const sample = sourceFile(project);
  if (sample) files.push(sample);
  return { files, directories, model: project.buildSystem === 'intellij' ? 'sources' : project.buildSystem };
}

async function prepareNewProject(input, io = fs) {
  const project = normalizeNewProject(input);
  const parent = path.dirname(project.target);
  const parentStat = await io.stat(parent);
  if (!parentStat.isDirectory()) throw Error('The project parent is not a directory.');
  try {
    await io.lstat(project.target);
    throw codedError('destination-exists', 'The project folder already exists.');
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (project.kind !== 'empty') {
    const detected = await inspectJdk(project.jdkHome, io);
    if (project.javaVersion !== undefined && project.javaVersion !== detected) {
      throw Error('The selected Java version does not match the JDK.');
    }
    project.javaVersion = detected;
  }
  const layout = projectFiles(project);
  const summaries = layout.files.map(([relative, content]) => ({ path: relative, bytes: Buffer.byteLength(content), sha256: hash(content) }));
  const reviewId = hash(JSON.stringify({ project, parentIdentity: [parentStat.dev, parentStat.ino],
    files: summaries, directories: layout.directories }));
  return { project, parent, layout, summaries, reviewId };
}

async function reviewNewProject(input, options = {}) {
  try {
    const prepared = await prepareNewProject(input, options.fs || fs);
    const { target, kind, language, buildSystem } = prepared.project;
    return { status: 'ready', location: target, kind, language, buildSystem,
      model: prepared.layout.model, files: prepared.summaries, reviewId: prepared.reviewId,
      requiresGradleWrapper: buildSystem === 'gradle' };
  } catch (error) { return failed(error.code === 'destination-exists' ? error.code : 'invalid-request', error.message); }
}

async function gitInit(folder, { gitPath = 'git', signal, spawnImpl = spawn } = {}) {
  if (signal?.aborted) throw Object.assign(Error('Project creation cancelled.'), { code: 'cancelled' });
  const child = spawnImpl(gitPath, ['init', '-q', '--', folder], { cwd: path.dirname(folder),
    shell: false, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore'] });
  const stop = () => child.kill();
  signal?.addEventListener('abort', stop, { once: true });
  try {
    const result = await new Promise(resolve => {
      let settled = false;
      const done = value => { if (!settled) { settled = true; resolve(value); } };
      child.once('error', error => done({ error }));
      child.once('close', code => done({ code }));
    });
    if (signal?.aborted) throw Object.assign(Error('Project creation cancelled.'), { code: 'cancelled' });
    if (result.error || result.code !== 0) throw Object.assign(Error('Git could not initialize the project.'), { code: 'git-failed' });
  } finally { signal?.removeEventListener('abort', stop); }
}

function safeStage(parent, stage, prefix) {
  const relative = path.relative(path.resolve(parent), path.resolve(stage));
  return relative && relative !== '..' && !relative.startsWith('..' + path.sep) &&
    !path.isAbsolute(relative) && path.basename(stage).startsWith(prefix);
}

async function createNewProject(input, options = {}) {
  const io = options.fs || fs;
  let prepared;
  try { prepared = await prepareNewProject(input, io); }
  catch (error) { return failed(error.code === 'destination-exists' ? error.code : 'invalid-request', error.message); }
  if (!options.reviewId || options.reviewId !== prepared.reviewId) {
    return failed('review-required', 'Review the current project options and file list before creating.');
  }
  const { project, parent, layout } = prepared;
  const prefix = `.${path.basename(project.target)}.rocketbrain-new-`;
  let stage;
  let result;
  try {
    if (options.signal?.aborted) return { status: 'cancelled' };
    try { await io.lstat(project.target); return failed('destination-exists', 'The project folder already exists.'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    stage = await io.mkdtemp(path.join(parent, prefix));
    for (const directory of layout.directories) {
      if (options.signal?.aborted) throw codedError('cancelled', 'Project creation cancelled.');
      await io.mkdir(path.join(stage, ...directory.split('/')), { recursive: true });
    }
    for (const [relative, content] of layout.files) {
      if (options.signal?.aborted) throw codedError('cancelled', 'Project creation cancelled.');
      const absolute = path.join(stage, ...relative.split('/'));
      await io.mkdir(path.dirname(absolute), { recursive: true });
      await io.writeFile(absolute, content, { flag: 'wx' });
      options.onProgress?.({ phase: 'writing', file: relative });
    }
    if (project.createGitRepository) {
      options.onProgress?.({ phase: 'git' });
      await gitInit(stage, { signal: options.signal, gitPath: options.gitPath, spawnImpl: options.spawn });
    }
    if (options.signal?.aborted) throw codedError('cancelled', 'Project creation cancelled.');
    try { await io.lstat(project.target); throw codedError('destination-exists', 'The project folder was created by another process.'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    await io.rename(stage, project.target);
    stage = undefined;
    result = { status: 'created', location: project.target, model: layout.model,
      gitInitialized: project.createGitRepository, requiresGradleWrapper: project.buildSystem === 'gradle' };
  } catch (error) {
    result = error.code === 'cancelled' ? { status: 'cancelled' } :
      failed(error.code === 'destination-exists' || error.code === 'EEXIST' || error.code === 'ENOTEMPTY' ? 'destination-exists' :
        error.code === 'git-failed' ? 'git-failed' : 'creation-failed',
      error.code === 'git-failed' ? error.message : 'The project could not be created.');
  } finally {
    if (stage && safeStage(parent, stage, prefix)) {
      try { await io.rm(stage, { recursive: true, force: true }); }
      catch { result = failed('cleanup-failed', 'A temporary project folder could not be removed.'); }
    }
  }
  return result;
}

module.exports = { KOTLIN_VERSION, normalizeNewProject, inspectJdk, projectFiles,
  reviewNewProject, createNewProject, safeStage };
