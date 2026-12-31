'use strict';

// What is on this computer for Maven and Gradle (docs/desktop-05770-build-files.md): the repositories, the order of versions, the classes in JAR
// files, and the search of the window over them. Everything is real files in a temporary folder.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { artifactRows, createArtifactSearch } = require('../src/java/artifact-window');
const { classesIn, createJarClasses, wantedClass } = require('../src/java/jar-classes');
const A = require('../src/java/local-artifacts');
const { classes, jar, place } = require('./helpers/artifact-repository');

test('versions stand in the order of Maven', () => {
  const list = ['1.0', '1.10', '1.9', '1.0-rc1', '1.0-SNAPSHOT', '2.0-alpha-1', '2.0-beta1', '2.0', '1.0.1', '31.1-jre', '1.0-sp1'];
  assert.deepEqual([...list].sort(A.compareVersions), ['1.0-rc1', '1.0-SNAPSHOT', '1.0', '1.0-sp1', '1.0.1', '1.9', '1.10', '2.0-alpha-1', '2.0-beta1', '2.0', '31.1-jre']);
  assert.equal(A.compareVersions('1.0', '1'), 0); assert.equal(A.compareVersions('1.0.0', '1.0.1'), -1);
  assert.deepEqual(['1.0', '2.0.Final', '31.1-jre', '1.0-SNAPSHOT', '2.0-M3', '3.0-rc-1', '4.0.0-beta2'].map(A.isStable), [true, true, true, false, false, false, false]);
});

test('the local repository is the one of the setting, of settings.xml or the usual one', t => {
  const f = place(t), home = f.at('home'), usual = path.join(home, '.m2', 'repository');
  assert.equal(A.mavenRepository({ home, env: {} }), usual);
  f.write('home/.m2/settings.xml', `<settings>\r\n  <!-- <localRepository>C:/no</localRepository> -->\r\n  <localRepository>\r\n    ${f.at('repo ก')}/\r\n  </localRepository>\r\n</settings>`);
  assert.equal(A.mavenRepository({ home, env: {} }), f.at('repo ก'));
  f.write('other.xml', '<settings><localRepository>${user.home}/own &amp; more</localRepository></settings>'); assert.equal(A.mavenRepository({ home, userSettings: f.at('other.xml'), env: {} }), path.join(home, 'own & more'));
  f.write('env.xml', '<settings><localRepository>${env.REPO}/x</localRepository></settings>'); assert.equal(A.mavenRepository({ home, userSettings: f.at('env.xml'), env: { REPO: f.root } }), f.at('x'));
  assert.equal(A.mavenRepository({ home, userSettings: f.at('env.xml'), env: {} }), usual);
  assert.equal(A.mavenRepository({ home, configured: f.at('set'), env: {} }), f.at('set'));
  f.write('broken.xml', '<settings><localRepository>'); assert.equal(A.mavenRepository({ home, userSettings: f.at('broken.xml'), env: {} }), usual);
  assert.equal(A.gradleHome({ home, env: {} }), path.join(home, '.gradle')); assert.equal(A.gradleHome({ home, env: { GRADLE_USER_HOME: f.at('g') } }), f.at('g')); assert.equal(A.gradleHome({ home, configured: f.at('s'), env: { GRADLE_USER_HOME: f.at('g') } }), f.at('s'));
});

test('both repositories are read from the names of their folders, without notes about failed downloads', async t => {
  const f = place(t);
  const guava = f.maven('m2', 'com.google.guava:guava:31.1-jre'); f.maven('m2', 'com.google.guava:guava:33.0-jre'); f.maven('m2', 'com.google.guava:guava:34.0-rc1'); f.maven('m2', 'org.example:parent:1', null); f.maven('m2', 'junit:junit:4.13.2');
  f.write('m2/org/example/lost/2.0/lost-2.0.pom.lastUpdated', 'failed'); f.write('m2/org/example/lost/maven-metadata-local.xml', '<metadata/>'); f.write('m2/.cache/a/b/1/b-1.pom', '');
  f.write('m2/org/example/snap/1.0-SNAPSHOT/snap-1.0-20260102.030405-6.jar', classes()); f.write('m2/org/example/snap/1.0-SNAPSHOT/snap-1.0-20260102.030405-6-sources.jar', classes());
  const one = f.gradle('g', 'com.google.guava:guava:32.0-jre'); f.gradle('g', 'io.example:only:1.0', null); f.gradle('g', 'com.google.guava:guava:33.0-jre');
  const maven = await A.readArtifacts([{ tool: 'maven', folder: f.at('m2') }]), gradle = await A.readArtifacts([{ tool: 'gradle', folder: f.at('g') }]);
  assert.deepEqual([...maven.all()].map(item => `${item.group}:${item.artifact}`).sort(), ['com.google.guava:guava', 'junit:junit', 'org.example:parent', 'org.example:snap']);
  assert.deepEqual(maven.versionsOf('com.google.guava', 'guava'), ['34.0-rc1', '33.0-jre', '31.1-jre']); assert.equal(maven.newestOf('com.google.guava', 'guava'), '33.0-jre');
  assert.equal(maven.get('com.google.guava', 'guava', '31.1-jre').jar, guava); assert.equal(maven.get('org.example', 'parent', '1').jar, undefined); assert.match(maven.get('org.example', 'snap', '1.0-SNAPSHOT').jar, /snap-1\.0-20260102\.030405-6\.jar$/u);
  assert.equal(await A.jarOf('guava', '32.0-jre', gradle.get('com.google.guava', 'guava', '32.0-jre')), one); assert.equal(await A.jarOf('only', '1.0', gradle.get('io.example', 'only', '1.0')), undefined);
  const all = A.joinArtifacts([maven, gradle]); assert.deepEqual(all.versionsOf('com.google.guava', 'guava'), ['34.0-rc1', '33.0-jre', '32.0-jre', '31.1-jre']); assert.equal(all.get('com.google.guava', 'guava', '33.0-jre').tool, 'maven');
  assert.equal((await A.readArtifacts([{ tool: 'maven', folder: f.at('nothing') }])).count, 0); assert.equal((await A.readArtifacts([{ tool: 'maven', folder: f.at('m2') }], { folders: 3 })).isCut, true);
});

test('what was read is answered at once, and read again behind it when it is old', async () => {
  let now = 0, folder = 'a', turn = 0; const reads = [], store = A.createArtifactStore({ roots: () => [{ tool: 'maven', folder }], keeps: 100, clock: () => now, read: async roots => { reads.push(roots[0].folder); return { number: ++turn }; } });
  assert.equal(store.now(), undefined); const [one, other] = await Promise.all([store.get(), store.get()]); assert.equal(one, other); assert.deepEqual(reads, ['a']);
  now = 99; assert.equal((await store.get()).number, 1); now = 100; assert.equal((await store.get()).number, 1); await new Promise(setImmediate); assert.equal(store.now().number, 2); assert.equal((await store.get()).number, 2); assert.equal(reads.length, 2);
  store.forget(); await store.get(); await new Promise(setImmediate); assert.equal(store.now().number, 3);
  folder = 'b'; assert.equal(store.now(), undefined); assert.equal((await store.get()).number, 4); assert.equal(reads.at(-1), 'b');
});

test('the classes of a JAR are read from its directory and kept as long as the file is the same', async t => {
  const f = place(t), file = f.write('lib/ก.jar', jar({ 'META-INF/MANIFEST.MF': 'm', 'org/shop/Crate.class': 'x', 'org/shop/Crate$Lid.class': 'x', 'org/shop/CrateList.class': 'x', 'org/shop/package-info.class': 'x', 'module-info.class': 'x', 'META-INF/versions/9/org/shop/New.class': 'x', 'org/Crate.class': 'x', 'Bare.class': 'x', 'org/shop/note.txt': 'x' }, 'a comment behind the directory'));
  const names = createJarClasses(), look = async (query, options) => { const found = []; await names.find([file], wantedClass(query, options), (_, list) => found.push(...list)); return found.sort(); };
  assert.deepEqual(await look('Crate', { isWhole: true }), ['org.Crate', 'org.shop.Crate']); assert.deepEqual(await look('Crate'), ['org.Crate', 'org.shop.Crate', 'org.shop.CrateList']); assert.deepEqual(await look('crate'), ['org.Crate', 'org.shop.Crate', 'org.shop.CrateList']);
  assert.deepEqual(await look('org.shop.Crate', { isWhole: true }), ['org.shop.Crate']); assert.deepEqual(await look('*List'), ['org.shop.CrateList']); assert.deepEqual(await look('Bare'), ['Bare']); assert.deepEqual(await look('Lid'), []); assert.deepEqual(await look('New'), []); assert.deepEqual(await look('info'), []);
  assert.equal(wantedClass(''), undefined); assert.equal(wantedClass('*'), undefined); assert.equal(wantedClass('a b'), undefined); assert.equal(names.reads, 1);
  // Another time or size is another file.
  fs.writeFileSync(file, classes('org.shop.Box')); fs.utimesSync(file, new Date(), new Date(Date.now() + 5000)); assert.deepEqual(await look('Crate'), []); assert.deepEqual(await look('Box'), ['org.shop.Box']); assert.equal(names.reads, 2);
  fs.rmSync(file); assert.deepEqual(await look('Box'), []); assert.equal(names.weight, 0);
});

test('files that are no JAR have no classes, and what is kept has a limit', async t => {
  const f = place(t), bad = f.write('bad.jar', 'PK no archive at all'), empty = f.write('empty.jar', ''), one = f.write('one.jar', classes('a.One')), two = f.write('two.jar', classes('a.Two'));
  const names = createJarClasses({ kept: 8, together: 1 }), found = [], answer = await names.find([bad, empty, one, two, f.at('gone.jar')], wantedClass('T*'), (file, list) => found.push([file, list])); assert.deepEqual(found, [[two, ['a.Two']]]); assert.deepEqual(answer, { done: 5, all: 5, isCut: false });
  assert.ok(names.weight <= 8); assert.equal((await createJarClasses({ files: 1 }).find([one, two], wantedClass('One'), () => {})).isCut, true);
  let asked = 0; const stopped = await createJarClasses({ together: 1 }).find([one, two], wantedClass('One'), () => {}, { isOver: () => ++asked > 1 }); assert.equal(stopped.done, 1);
  assert.deepEqual(classesIn('a;One;Two;\nb;One;', wantedClass('One', { isWhole: true })), ['a.One', 'b.One']);
});

test('the window finds artifacts by the words of their coordinates and by a class of their newest JAR', async t => {
  const f = place(t); f.maven('m2', 'com.google.guava:guava:31.1-jre', classes('com.google.common.collect.Lists', 'com.google.common.collect.OldOnly')); f.maven('m2', 'com.google.guava:guava:33.0-jre', classes('com.google.common.collect.Lists')); f.maven('m2', 'org.lists:lists:1', classes('org.lists.Lists', 'org.lists.ListsMore'));
  for (const name of ['a', 'b', 'c', 'd']) f.maven('m2', `org.many:${name}:1`, null);
  const all = await A.readArtifacts([{ tool: 'maven', folder: f.at('m2') }]), show = ({ rows }) => rows.map(({ group, artifact, version, name }) => [group, artifact, version, ...name ? [name] : []].join(':'));
  assert.deepEqual(show(artifactRows(all, 'google guava')), ['com.google.guava:guava:33.0-jre', 'com.google.guava:guava:31.1-jre']); assert.deepEqual(show(artifactRows(all, 'guava:31')), show(artifactRows(all, 'guava'))); assert.equal(artifactRows(all, '').rows.length, 6); assert.deepEqual(artifactRows(all, 'nothing').rows, []);
  const search = createArtifactSearch({ artifacts: async () => all, classes: createJarClasses() }); let answer; const until = async text => { do answer = await search.search({ kind: 'class', text }); while (!answer.isOver); return show(answer); };
  assert.deepEqual(await until('Lists'), ['com.google.guava:guava:33.0-jre:com.google.common.collect.Lists', 'org.lists:lists:1:org.lists.Lists', 'org.lists:lists:1:org.lists.ListsMore']); assert.equal(answer.all, 2);
  assert.deepEqual(await until('OldOnly'), []); assert.deepEqual(await until('org.lists.Lists'), ['org.lists:lists:1:org.lists.Lists', 'org.lists:lists:1:org.lists.ListsMore']); assert.deepEqual(await until(''), []);
});
