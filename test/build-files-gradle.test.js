'use strict';

// build.gradle and build.gradle.kts (docs/desktop-05770-build-files.md): what stands at the caret, the list of completion, and the dependency that a
// quick fix writes. No Gradle is started; the scripts are texts.
const assert = require('node:assert/strict');
const test = require('node:test');
const { gradleDependencyEdit } = require('../src/java/build-file-edits');
const { gradleCompletions, readScript } = require('../src/java/gradle-script');
const A = require('../src/java/local-artifacts');
const { chosen, marked, place } = require('./helpers/artifact-repository');

/** Completes at | . */
function at(source, sources = {}) { const { text, offset } = marked(source), rows = gradleCompletions(text, offset, sources), labels = rows.map(row => row.label); return { rows, labels, take: label => { const row = rows.find(item => item.label === label); assert.ok(row, `${label} in ${labels.join(', ')}`); return chosen(text, row); } }; }
const kotlin = { isKotlin: true };
async function known(t) {
  const f = place(t); f.maven('m2', 'org.junit.jupiter:junit-jupiter:5.10.0'); f.gradle('g', 'com.google.guava:guava:33.0-jre'); f.gradle('g', 'com.google.guava:guava:31.1-jre'); f.gradle('g', 'com.google.guava:failureaccess:1.0'); f.gradle('g', 'org.springframework.boot:org.springframework.boot.gradle.plugin:3.2.0', null);
  return A.joinArtifacts([await A.readArtifacts([{ tool: 'maven', folder: f.at('m2') }]), await A.readArtifacts([{ tool: 'gradle', folder: f.at('g') }])]);
}

test('a script is read up to the caret with its blocks, strings and comments', () => {
  const where = source => { const { text, offset } = marked(source), { place: found } = readScript(text, offset); return found && [found.kind, found.blocks.join('/'), found.statement, found.before]; };
  assert.deepEqual(where('buildscript {\n  dependencies {\n    classpath("a:|b")\n  }\n}'), ['string', 'buildscript/dependencies', 'classpath(', 'a:']); assert.deepEqual(where("dependencies { implementation 'x:y:1'; imp|"), ['word', 'dependencies', '', 'imp']);
  assert.deepEqual(where('tasks.register("a") {\n  doLast { println "}" }\n  de|'), ['word', 'tasks.register', '', 'de']); assert.deepEqual(where('val x by tasks.creating {\n |'), ['word', 'tasks.creating', '', '']); assert.deepEqual(where("implementation group: 'a',\n name: 'b|'"), ['string', '', "implementation group: 'a',\n name: ", 'b']);
  assert.deepEqual(where('// dependencies {\n/* { */ a|'), ['word', '', '', 'a']); for (const source of ['// a|', '/* a| */', 'x /* never closed |']) assert.equal(where(source), undefined, source);
  assert.deepEqual(where('def text = """\n } { |\n"""'), ['string', '', 'def text = ', '\n } { ']); assert.deepEqual(where("a 'never closed|\ndependencies {}"), ['string', '', 'a ', 'never closed']); assert.deepEqual(where("a 'it\\'s' + '|'"), ['string', '', "a 'it\\'s' + ", '']);
});

test('the blocks of a script and what they hold', () => {
  const top = at('plug|'); for (const name of ['plugins', 'dependencies', 'repositories', 'java', 'test', 'group']) assert.ok(top.labels.includes(name), name); assert.equal(top.take('plugins'), 'plugins {\n    \n}'); assert.equal(top.take('group'), 'group = ');
  assert.ok(at('|', kotlin).labels.includes('tasks.test')); assert.ok(at('repositories {\n    |\n}').labels.includes('mavenCentral')); assert.equal(at('repositories {\n    m|\n}').take('mavenCentral'), 'repositories {\n    mavenCentral()\n}'); assert.equal(at('repositories {\n    maven { |}\n}', kotlin).take('url'), 'repositories {\n    maven { url = uri("")}\n}');
  assert.equal(at('java {\n    toolchain {\n        l|\n    }\n}').take('languageVersion'), 'java {\n    toolchain {\n        languageVersion = JavaLanguageVersion.of()\n    }\n}'); assert.ok(at('test {\n  |\n}').labels.includes('useJUnitPlatform')); assert.deepEqual(at('somethingOfMyOwn {\n  |\n}').labels, []);
  // A name that is followed by its block already is only named anew, and behind a word nothing of this is offered.
  assert.equal(at('depend| {\n}').take('dependencies'), 'dependencies {\n}'); assert.deepEqual(at('group = |').labels, []);
});

test('the configurations follow from the plugins and from what the script declares', () => {
  const java = at("plugins { id 'java' }\ndependencies {\n    |\n}"); assert.ok(java.labels.includes('testImplementation') && !java.labels.includes('api')); assert.equal(java.take('implementation'), "plugins { id 'java' }\ndependencies {\n    implementation ''\n}"); assert.equal(java.rows[0].again, true);
  assert.equal(at('plugins { `java-library` }\ndependencies {\n    a|\n}', kotlin).take('api'), 'plugins { `java-library` }\ndependencies {\n    api("")\n}'); assert.ok(at('dependencies { | }').labels.includes('api')); assert.deepEqual(at('buildscript { dependencies { | } }').labels, ['classpath']);
  const own = at("apply plugin: 'war'\nconfigurations {\n    special\n}\ndependencies {\n    |\n}\nsourceSets {\n    integrationTest { java { } }\n}"); for (const name of ['special', 'integrationTestImplementation', 'providedCompile']) assert.ok(own.labels.includes(name), name);
  assert.ok(at('configurations {\n  val more by creating\n  create("other")\n}\ndependencies { | }', kotlin).labels.filter(name => ['more', 'other'].includes(name)).length === 2);
  assert.equal(at("dependencies {\n    impl| 'a:b:1'\n}").take('implementation'), "dependencies {\n    implementation 'a:b:1'\n}"); assert.equal(at('dependencies {\n    implementation(pro|)\n}', kotlin).take('project'), 'dependencies {\n    implementation(project(""))\n}');
});

test('coordinates come from both caches, whole or part by part', async t => {
  const artifacts = await known(t), list = at("dependencies {\n    implementation 'gua|'\n}", { artifacts }); assert.deepEqual(list.labels, ['com.google.guava:guava', 'com.google.guava:failureaccess']); assert.equal(list.take('com.google.guava:guava'), "dependencies {\n    implementation 'com.google.guava:guava:33.0-jre'\n}");
  assert.equal(at("dependencies {\n    implementation 'gu|a:b:31.1-jre'\n}", { artifacts }).take('com.google.guava:guava'), "dependencies {\n    implementation 'com.google.guava:guava:31.1-jre'\n}");
  assert.deepEqual(at('dependencies { testImplementation(platform("com.google.guava:guava:3|1")) }', { artifacts, ...kotlin }).labels, ['33.0-jre', '31.1-jre']); assert.equal(at('dependencies { api("com.google.guava:guava:3|1:x@jar") }', { artifacts }).take('33.0-jre'), 'dependencies { api("com.google.guava:guava:33.0-jre:x@jar") }');
  assert.deepEqual(at("dependencies { implementation 'junit|", { artifacts }).labels, ['org.junit.jupiter:junit-jupiter']);
  const map = "dependencies { implementation group: 'com.google.guava', name: 'guava', version: 'x' }"; assert.ok(at(map.replace('com.google.guava', '|'), { artifacts }).labels.includes('org.junit.jupiter')); assert.deepEqual(at(map.replace("'guava'", "'|'"), { artifacts }).labels, ['failureaccess', 'guava']); assert.deepEqual(at(map.replace('x', '|'), { artifacts }).labels, ['33.0-jre', '31.1-jre']);
  assert.deepEqual(at("dependencies { implementation(project(':|')) }", { artifacts, projects: [':core', ':app:web'] }).labels, [':core', ':app:web']); assert.deepEqual(at('dependencies { implementation "a:b:${v|}" }', { artifacts }).labels, []);
  // A string elsewhere is no coordinate, and without a repository there are none.
  assert.deepEqual(at("group = 'gua|'", { artifacts }).labels, []); assert.deepEqual(at("dependencies { implementation 'gua|' }").labels, []);
});

test('plugin ids are those of Gradle and those that were loaded before, with their version', async t => {
  const artifacts = await known(t), list = at("plugins {\n    id 'java'\n    id '|'\n}", { artifacts }); assert.ok(list.labels.includes('java-library') && list.labels.includes('maven-publish') && !list.labels.includes('java')); assert.equal(list.take('application'), "plugins {\n    id 'java'\n    id 'application'\n}");
  assert.equal(list.take('org.springframework.boot'), "plugins {\n    id 'java'\n    id 'org.springframework.boot' version '3.2.0'\n}"); assert.equal(at('plugins {\n    id("org|")\n}', { artifacts, ...kotlin }).take('org.springframework.boot'), 'plugins {\n    id("org.springframework.boot") version "3.2.0"\n}'); assert.equal(at("plugins { id 'org|' version '1' }", { artifacts }).take('org.springframework.boot'), "plugins { id 'org.springframework.boot' version '1' }");
  assert.deepEqual(at("plugins { id 'org.springframework.boot' version '|' }", { artifacts }).labels, ['3.2.0']); assert.ok(at("apply plugin: '|'", { artifacts }).labels.includes('war')); assert.equal(at("apply plugin: 'org|'", { artifacts }).take('org.springframework.boot'), "apply plugin: 'org.springframework.boot'");
  assert.equal(at('plugins {\n    |\n}', kotlin).take('java-library'), 'plugins {\n    `java-library`\n}'); assert.equal(at('plugins {\n    |\n}').take('id'), "plugins {\n    id ''\n}");
});

test('a dependency is written into the block of the script, with the line ends of the file', () => {
  const change = (text, ...more) => { const edit = gradleDependencyEdit(text, ...more); return edit && text.slice(0, edit.start) + edit.text + text.slice(edit.end); }, guava = { group: 'com.google.guava', artifact: 'guava', version: '33.0-jre' };
  const crlf = "// ก dependencies {\r\ndependencies {\r\n\timplementation 'a:b:1' // }\r\n}\r\n"; assert.equal(change(crlf, guava, 'implementation', false), crlf.replace("// }\r\n", "// }\r\n\timplementation 'com.google.guava:guava:33.0-jre'\r\n"));
  assert.equal(change('dependencies {\n    implementation("a:b:1")\n}\n', { project: ':core' }, 'testImplementation', true), 'dependencies {\n    implementation("a:b:1")\n    testImplementation(project(":core"))\n}\n'); assert.equal(change('plugins { java }\n', { project: ':core' }, 'implementation', false), "plugins { java }\n\ndependencies {\n    implementation project(':core')\n}\n");
  assert.equal(change("dependencies { implementation project(':core') }", { project: ':core' }, 'implementation', false), undefined); assert.equal(change("dependencies { api 'com.google.guava:guava' }", guava, 'implementation', false), undefined); assert.equal(change('dependencies {', guava, 'implementation', false), undefined);
  assert.ok(change("include ':core'\ndependencies {}", { project: ':core' }, 'implementation', false));
});
