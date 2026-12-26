'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { inspectEclipseMetadata } = require('../src/java/eclipse-isolated-model');
const { signAfter, signBefore } = require('../src/java/lombok-sign');
const { temporary, write } = require('./helpers/lombok-fixture');

const POM = '<project><dependencies><dependency><artifactId>lombok</artifactId></dependency></dependencies></project>', PLAIN = '<project/>';
const project = (t, files) => write(temporary(t, 'rb-lombok-sign-'), files);
const found = root => inspectEclipseMetadata([root]), names = (root, files) => files.map(file => path.relative(root, file).split(path.sep).join('/')).sort();

test('the walk of the start names the files that describe a build and the first sources of each folder', t => {
  const root = project(t, { 'pom.xml': PLAIN, 'web/build.gradle.kts': '', 'web/gradle/libs.versions.toml': '', 'gradle.properties': '', 'app.iml': '', '.idea/libraries/lombok.xml': '', '.idea/workspace.xml': '',
    'src/main/java/a/A.java': '', 'src/main/java/a/B.java': '', 'src/main/java/a/C.java': '', 'src/main/resources/pom.xml': '', 'buildSrc/src/main/groovy/java-conventions.gradle': '', 'target/classes/pom.xml': '', 'node_modules/x/pom.xml': '' });
  const seen = found(root); assert.deepEqual([seen.mavenProject, seen.gradleProject, seen.present], [true, true, false]);
  assert.deepEqual(names(root, seen.buildFiles), ['.idea/libraries/lombok.xml', 'app.iml', 'buildSrc/src/main/groovy/java-conventions.gradle', 'gradle.properties', 'pom.xml', 'web/build.gradle.kts', 'web/gradle/libs.versions.toml']);
  assert.equal(seen.sources.length, 2, 'two of a folder are enough');
  const maven = found(project(t, { 'pom.xml': PLAIN, 'src/main/java/A.java': '' })); assert.deepEqual([maven.mavenProject, maven.gradleProject], [true, false]);
});

test('Lombok is seen in a build file, in a library of the project and in the imports', t => {
  const sign = files => signBefore(found(project(t, files)));
  assert.equal(sign({ 'pom.xml': PLAIN, 'web/pom.xml': POM }), 'build file');
  assert.equal(sign({ 'build.gradle': "plugins { id 'io.freefair.lombok' }" }), 'build file');
  assert.equal(sign({ '.idea/libraries/Lombok.xml': '<root url="jar://$PROJECT_DIR$/lib/lombok.jar!/"/>', 'src/A.java': 'class A {}' }), 'build file');
  assert.equal(sign({ 'pom.xml': PLAIN, 'src/main/java/A.java': 'package a;\r\n\r\nimport java.util.List;\r\nimport lombok.Getter;\r\n' }), 'source');
  assert.equal(sign({ 'src/A.java': 'import static lombok.AccessLevel.NONE;' }), 'source');
  assert.equal(sign({ 'pom.xml': PLAIN, 'src/main/java/A.java': '// import lombok.Getter;\nimport com.lombok.Other;\nclass A { String s = "import lombok.Getter;"; }' }), undefined);
  assert.equal(sign({ 'pom.xml': '<!-- lombok --><project/>' }), undefined); assert.equal(signBefore({}), undefined);
});

test('in a large project the sources are looked at from all its parts', t => {
  const files = { 'pom.xml': PLAIN }; for (let n = 0; n < 200; n++) files[`src/main/java/p${String(n).padStart(3, '0')}/A.java`] = n >= 100 ? 'import lombok.Data;' : 'class A {}';
  assert.equal(signBefore(found(project(t, files))), 'source');
});

test('what the class paths said the last time counts, and a build file that is newer than that', t => {
  const root = project(t, { 'pom.xml': POM, 'src/A.java': 'import lombok.Getter;' }), seen = found(root), now = Date.now(), file = path.join(root, 'pom.xml');
  assert.equal(signBefore({}, { lombok: true, seen: 0 }), 'last time');
  const old = new Date(now - 100000); fs.utimesSync(file, old, old);
  assert.equal(signBefore(seen, { lombok: false, seen: now }), undefined, 'the word was no Lombok on a class path');
  fs.utimesSync(file, new Date(now + 5000), new Date(now + 5000)); assert.equal(signBefore(seen, { lombok: false, seen: now }), 'build file');
});

test('the modules with Lombok on their class path have their names', () => {
  assert.deepEqual(signAfter([{ name: 'web', usesLombok: true }, { name: 'core' }]), ['web']); assert.deepEqual(signAfter([]), []);
});
