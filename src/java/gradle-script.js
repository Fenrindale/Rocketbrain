'use strict';

// Completion in build.gradle and build.gradle.kts (docs/desktop-05770-build-files.md): configurations, blocks, plugin ids and coordinates. The script
// is read as text up to the caret and is never run, so what a script computes is not known here.

const words = text => text.split(/\s+/u).filter(Boolean);
const NAME = /[\p{L}\p{N}_$]/u;

/**
 * Reads a script up to a place. Answers { place, statements }: place is what stands there, undefined in a comment:
 * { kind: 'string' | 'word', blocks, statement, start, end, before }, with the names of the blocks around it from the outside to the inside and what stands
 * before it in its statement. statements: every statement that was seen, as { blocks, text }.
 */
function readScript(text, until = text.length) {
  const blocks = [], statements = []; let at = 0, begin = 0, depth = 0;
  const closeStatement = end => { const own = text.slice(begin, end).trim(); if (own) statements.push({ blocks: blocks.map(item => item.name), text: own }); };
  const place = (kind, start, end) => ({ kind, start, end, before: text.slice(start, until), blocks: blocks.map(item => item.name), statement: text.slice(begin, kind === 'string' ? start - 1 : start).trimStart() });
  while (at < until) {
    const sign = text[at];
    if (sign === '/' && (text[at + 1] === '/' || text[at + 1] === '*')) {
      const isLine = text[at + 1] === '/', found = isLine ? text.indexOf('\n', at) : text.indexOf('*/', at + 2), end = found < 0 ? text.length : isLine ? found : found + 2;
      if (until < end || until === end && (isLine || found < 0)) return { statements };
      // A comment before a statement is no part of it.
      if (!text.slice(begin, at).trim()) begin = end;
      at = end; continue;
    }
    if (sign === '"' || sign === "'") {
      const quote = text.startsWith(sign.repeat(3), at) ? sign.repeat(3) : sign, start = at + quote.length; let end = start;
      while (end < text.length && !text.startsWith(quote, end) && (quote.length > 1 || text[end] !== '\n' && text[end] !== '\r')) end += text[end] === '\\' ? 2 : 1;
      end = Math.min(end, text.length); if (until >= start && until <= end) return { statements, place: { ...place('string', start, end), statement: text.slice(begin, at).trimStart(), quote } };
      at = text.startsWith(quote, end) ? end + quote.length : end; continue;
    }
    if (sign === '{') { const head = text.slice(begin, at).trim(); closeStatement(at); blocks.push({ name: /^(?:(?:val|def)\s+\S+\s*(?:=|by)\s*)?([\p{L}_][\p{L}\p{N}_.]*)/u.exec(head)?.[1] ?? '', depth }); depth = 0; begin = at + 1; }
    else if (sign === '}') { closeStatement(at); depth = blocks.pop()?.depth ?? 0; begin = at + 1; }
    else if (sign === '(' || sign === '[') depth++; else if (sign === ')' || sign === ']') depth = Math.max(0, depth - 1);
    // A list of arguments goes on in the next line.
    else if ((sign === ';' || sign === '\n' && !/,[ \t\r]*$/u.test(text.slice(begin, at))) && !depth) { closeStatement(at); begin = at + 1; }
    at++;
  }
  let start = until; while (start > begin && NAME.test(text[start - 1])) start--;
  let end = until; while (end < text.length && NAME.test(text[end])) end++;
  closeStatement(until);
  return { statements, place: place('word', start, end) };
}

// name{ is a block, name= a value, name() a call, and a name alone is written with a blank behind it.
const TOP = 'plugins{ buildscript{ repositories{ dependencies{ configurations{ sourceSets{ java{ application{ publishing{ tasks{ allprojects{ subprojects{ group= version= description= defaultTasks';
const TEST = 'useJUnitPlatform() useJUnit() useTestNG() testLogging{ filter{ reports{ maxHeapSize= maxParallelForks= failFast= jvmArgs systemProperty environment include exclude';
const BLOCKS = {
  '': TOP, allprojects: TOP.replace('plugins{ ', ''), subprojects: TOP.replace('plugins{ ', ''), buildscript: 'repositories{ dependencies{ configurations{',
  repositories: 'mavenCentral() mavenLocal() google() gradlePluginPortal() maven{ ivy{ flatDir{ exclusiveContent{', maven: 'url= name= credentials{ content{ mavenContent{ metadataSources{', credentials: 'username= password=', content: 'includeGroup includeGroupByRegex includeModule excludeGroup excludeModule',
  java: 'toolchain{ sourceCompatibility= targetCompatibility= withSourcesJar() withJavadocJar() modularity{', toolchain: 'languageVersion= vendor= implementation=', application: 'mainClass= mainModule= applicationName= applicationDefaultJvmArgs=',
  sourceSets: 'main{ test{', 'sourceSets/main': 'java{ resources{', 'sourceSets/test': 'java{ resources{', 'main/java': 'srcDir srcDirs include exclude', 'test/java': 'srcDir srcDirs include exclude', resources: 'srcDir srcDirs include exclude',
  publishing: 'publications{ repositories{', test: TEST, 'tasks.test': TEST, testLogging: 'events exceptionFormat= showStandardStreams= showExceptions= showCauses= showStackTraces=', jar: 'manifest{ archiveBaseName= archiveFileName= archiveClassifier= from exclude', 'tasks.jar': 'manifest{ archiveBaseName= archiveFileName= archiveClassifier= from exclude', manifest: 'attributes'
};
const TASKS = { groovy: words('test{ jar{ javadoc{ compileJava{ compileTestJava{ processResources{ wrapper{ clean{'), kotlin: words('tasks.test{ tasks.jar{ tasks.javadoc{ tasks.compileJava{ tasks.compileTestJava{ tasks.processResources{ tasks.wrapper{ tasks.clean{') };
const listFor = (blocks, isKotlin) => {
  const name = blocks.at(-1) ?? '', own = BLOCKS[blocks.slice(-2).join('/')] ?? (Object.hasOwn(BLOCKS, name) ? BLOCKS[name] : undefined); if (!own) return [];
  return [...words(own), ...!blocks.length ? TASKS[isKotlin ? 'kotlin' : 'groovy'] : name === 'tasks' ? TASKS.groovy : []];
};
/** The plugins that Gradle itself brings. */
const CORE_PLUGINS = words('java java-library java-platform java-test-fixtures application groovy groovy-base groovy-gradle-plugin scala scala-base antlr war ear distribution java-library-distribution maven-publish ivy-publish signing base java-base java-gradle-plugin jvm-toolchains jvm-test-suite test-suite-base jacoco jacoco-report-aggregation test-report-aggregation checkstyle pmd codenarc idea eclipse eclipse-wtp visual-studio xcode cpp-application cpp-library cpp-unit-test swift-application swift-library xctest assembler assembler-lang c c-lang cpp cpp-lang objective-c objective-cpp windows-resources version-catalog project-report project-reports help-tasks build-dashboard reporting-base build-init wrapper');

/** The ids of the plugins a script asks for, as they are written in it. */
function pluginsOf(statements) {
  const found = new Set();
  for (const { blocks, text } of statements) {
    if (blocks.length === 1 && blocks[0] === 'plugins') { const [, call, id] = /^(id|kotlin)\s*\(?\s*["']([^"']+)["']/u.exec(text) ?? []; found.add(id ? call === 'kotlin' ? `org.jetbrains.kotlin.${id}` : id : text.replace(/`/gu, '').split(/[\s(]/u)[0]); }
    const [, applied] = /^apply\s*\(?\s*plugin\s*[:=]\s*["']([^"']+)["']/u.exec(text) ?? []; if (applied) found.add(applied);
  }
  return found;
}
/** The configurations that a dependency can be written for. */
function configurationsOf(statements, blocks) {
  if (blocks.includes('buildscript')) return ['classpath'];
  const plugins = pluginsOf(statements), has = pattern => [...plugins].some(id => pattern.test(id)), found = ['implementation'];
  // Without a plugin in this script another one gives it its configurations, so nothing is left out.
  if (!plugins.size || has(/^(?:java-library|java-platform)$|kotlin|android/u)) found.push('api');
  found.push('compileOnly', 'runtimeOnly', 'annotationProcessor', 'testImplementation', 'testCompileOnly', 'testRuntimeOnly', 'testAnnotationProcessor');
  if (!plugins.size || has(/^java-library$/u)) found.push('compileOnlyApi');
  if (has(/^java-test-fixtures$/u)) found.push('testFixturesApi', 'testFixturesImplementation', 'testFixturesCompileOnly', 'testFixturesRuntimeOnly');
  if (has(/^war$/u)) found.push('providedCompile', 'providedRuntime');
  if (has(/^org\.springframework\.boot$/u)) found.push('developmentOnly', 'testAndDevelopmentOnly');
  if (has(/kapt$/u)) found.push('kapt', 'kaptTest'); if (has(/^com\.google\.devtools\.ksp$/u)) found.push('ksp', 'kspTest');
  const named = text => /^(?:val\s+(\w+)\s+by\b|(?:create|register|maybeCreate)\s*\(\s*["'](\w+)["']|(\w+)$)/u.exec(text)?.slice(1).find(Boolean);
  for (const { blocks: [first, ...more], text } of statements) {
    const name = !more.length && named(text); if (!name) continue;
    if (first === 'configurations') found.push(name);
    if (first === 'sourceSets' && name !== 'main' && name !== 'test') for (const kind of ['Implementation', 'CompileOnly', 'RuntimeOnly', 'AnnotationProcessor']) found.push(name + kind);
  }
  return [...new Set(found)];
}

const MOST = 400, MARKER = '.gradle.plugin';
const groupsOf = artifacts => [...artifacts?.groups.keys() ?? []].sort();
/** Plugins that were loaded on this computer before: Gradle keeps a marker for each by its id. */
function* knownPlugins(artifacts) { for (const { group, artifact } of artifacts?.all() ?? []) if (artifact === group + MARKER) yield { id: group, version: artifacts.newestOf(group, artifact) }; }

/** The rows of a coordinate "group:artifact:version" that is written in one string. */
function coordinateRows(place, text, artifacts) {
  const value = text.slice(place.start, place.end), parts = place.before.split(':'), rest = value.slice(place.before.length); if (!artifacts || /[$\s]/u.test(place.before)) return [];
  if (parts.length > 2) {
    if (parts.length > 3) return [];
    const start = place.end - rest.length - parts[2].length, end = place.end - rest.length + /^[^:@]*/u.exec(rest)[0].length;
    return artifacts.versionsOf(parts[0], parts[1]).map((version, order) => ({ label: version, kind: 'version', insert: version, start, end, order }));
  }
  const typed = place.before.toLowerCase(), fits = [], second = value.split(':');
  // A version that stands there already stays.
  const end = second.length > 2 ? place.start + second[0].length + 1 + second[1].length : place.end;
  for (const { group, artifact } of artifacts.all()) if (artifact !== group + MARKER && `${group}:${artifact}`.toLowerCase().includes(typed)) fits.push([group, artifact]);
  const start = ([group, artifact]) => group.toLowerCase().startsWith(typed) || artifact.toLowerCase().startsWith(typed) ? 0 : 1;
  fits.sort((a, b) => start(a) - start(b) || (a.join(':') < b.join(':') ? -1 : 1));
  return Object.assign(fits.slice(0, MOST).map(([group, artifact], order) => {
    const version = second.length > 2 ? '' : artifacts.newestOf(group, artifact);
    return { label: `${group}:${artifact}`, detail: version, kind: 'artifact', insert: [group, artifact, version].filter(Boolean).join(':'), filter: `${group}:${artifact} ${artifact}`, start: place.start, end, order };
  }), { isCut: fits.length > MOST });
}
function stringRows(place, text, { artifacts, projects = [], isKotlin }, statements) {
  const { statement, blocks, start, end } = place, last = blocks.at(-1), row = kind => (label, order) => ({ label, kind, insert: label, start, end, order });
  const inPlugins = last === 'plugins', core = [...CORE_PLUGINS].map(id => ({ id }));
  if (inPlugins && /^id\s*\(?\s*$/u.test(statement) || /^apply\s*\(?\s*plugin\s*[:=]\s*$/u.test(statement)) {
    const there = pluginsOf(statements), known = [...knownPlugins(artifacts)].sort((a, b) => a.id < b.id ? -1 : 1), after = text.slice(end), closing = /^["'](\s*\))?/u.exec(after);
    return [...core, ...known].filter(({ id }) => id === place.before || !there.has(id)).map(({ id, version }, order) => {
      // Gradle's own plugins have its version. Another one needs one, unless it is written already.
      const needs = inPlugins && version && closing && !/^\s*(?:version|apply|\()/u.test(after.slice(closing[0].length)), at = end + (closing?.[0].length ?? 0);
      return { label: id, detail: version, kind: 'plugin', insert: id, start, end, order, ...needs && { extra: [{ start: at, end: at, text: isKotlin ? ` version "${version}"` : ` version '${version}'` }] } };
    });
  }
  const [, , plugin] = inPlugins && /^id\s*\(?\s*(["'])([^"']+)\1\s*\)?\s*version\s*\(?\s*$/u.exec(statement) || []; if (plugin) return artifacts?.versionsOf(plugin, plugin + MARKER).map(row('version')) ?? [];
  if (!blocks.includes('dependencies') && !blocks.includes('configurations')) return [];
  if (/\bproject\s*\(\s*(?:path\s*[:=]\s*)?$/u.test(statement)) return projects.map(row('project'));
  // group: 'g', name: 'a', version: 'v', and the two that exclude has.
  const [, part] = /\b(group|name|module|version)\s*[:=]\s*$/u.exec(statement) ?? [];
  if (part) {
    const said = name => new RegExp(`\\b${name}\\s*[:=]\\s*(["'])([^"']*)\\1`, 'u').exec(statement)?.[2], group = said('group'), artifact = said('name') ?? said('module'); if (!artifacts) return [];
    if (part === 'group') return groupsOf(artifacts).map(row('group'));
    if (part === 'version') return artifacts.versionsOf(group, artifact).map(row('version'));
    return (group ? artifacts.artifactsOf(group) : [...new Set([...artifacts.all()].map(item => item.artifact))].sort().slice(0, MOST)).map(row('artifact'));
  }
  return last === 'dependencies' && /^[\w`]+\s*\(?\s*(?:(?:platform|enforcedPlatform|testFixtures)\s*\(\s*)?$/u.test(statement) ? coordinateRows(place, text, artifacts) : [];
}

function wordRows(place, text, { isKotlin }, statements) {
  const { statement, blocks, start, end } = place, last = blocks.at(-1), quote = isKotlin ? '"' : "'", isCalled = /^\s*[({"'=]/u.test(text.slice(end));
  // A name that has something behind it already is only named anew.
  const row = (label, body, order, more) => isCalled ? { label, kind: 'word', insert: label, start, end, order } : { label, kind: 'word', insert: body, isSnippet: true, start, end, order, ...more };
  if (last === 'dependencies') {
    if (!statement) return configurationsOf(statements.slice(0, -1).concat(place.all ?? []), blocks).map((name, order) => ({ ...row(name, isKotlin ? `${name}("$0")` : `${name} '$0'`, order, { again: true }), kind: 'configuration' }));
    if (/^[\w`]+\s*(?:\(\s*|\s)$/u.test(statement)) return [['project', `project(${quote}$0${quote})`], ['platform', `platform(${quote}$0${quote})`], ['enforcedPlatform', `enforcedPlatform(${quote}$0${quote})`], ['testFixtures', isKotlin ? 'testFixtures(project("$0"))' : "testFixtures(project('$0'))"], ['files', `files(${quote}$0${quote})`], ['fileTree', `fileTree(${quote}$0${quote})`]].map(([name, body], order) => row(name, body, order, { again: name === 'project' || name.endsWith('latform') }));
    return [];
  }
  if (statement) return [];
  if (last === 'plugins') {
    const there = pluginsOf(statements.slice(0, -1)), named = isKotlin ? CORE_PLUGINS.filter(id => !there.has(id)).slice(0, 40).map((id, order) => ({ label: id, kind: 'plugin', insert: /^\w+$/u.test(id) ? id : `\`${id}\``, start, end, order: order + 2 })) : [];
    return [row('id', isKotlin ? 'id("$0")' : "id '$0'", 0, { again: true }), ...isKotlin ? [row('kotlin', 'kotlin("${1:jvm}")', 1)] : [], ...named];
  }
  return listFor(blocks, isKotlin).map((item, order) => {
    const [, name, form] = /^([\w.]+)(\{|=|\(\))?$/u.exec(item);
    if (name === 'languageVersion') return row(name, 'languageVersion = JavaLanguageVersion.of($0)', order);
    if (name === 'url' && form) return row(name, isKotlin ? 'url = uri("$0")' : "url = '$0'", order);
    return { ...row(name, form === '{' ? `${name} {\n\t$0\n}` : form === '=' ? `${name} = $0` : form ? `${name}()` : `${name} $0`, order), kind: form === '{' ? 'block' : 'word' };
  });
}

/** sources: { artifacts, projects, isKotlin }. artifacts is undefined when nothing outside of the project may be read, projects are the paths of the build. */
function gradleCompletions(text, offset, sources) {
  const { place, statements } = readScript(text, offset); if (!place) return [];
  if (place.kind === 'string') return stringRows(place, text, sources, statements);
  // What the script says behind the caret counts as well: its plugins mostly stand above, its source sets may not.
  return wordRows({ ...place, all: readScript(text).statements }, text, sources, statements);
}

module.exports = { CORE_PLUGINS, configurationsOf, gradleCompletions, pluginsOf, readScript };
