'use strict';

// Generate disposable, public, paired Java import inputs. The generator never
// removes an existing run, and verify mode never writes to it.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const scenarios = [
  'existing-source-collision', 'existing-source-plain', 'eclipse-workspace',
  'maven-reactor', 'gradle-linked-roots'
];
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const utf8 = text => Buffer.from(text.replace(/\r\n/g, '\n'), 'utf8');

function crc32(bytes) {
  let value = 0xffffffff;
  for (const byte of bytes) {
    value ^= byte;
    for (let i = 0; i < 8; i++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  }
  return (value ^ 0xffffffff) >>> 0;
}

function smallJar(label) {
  const entries = [
    ['META-INF/MANIFEST.MF', 'Manifest-Version: 1.0\r\n\r\n'],
    ['fixture/marker.txt', 'public import fixture ' + label + '\n']
  ];
  const local = [], central = [];
  let offset = 0;
  for (const [name, value] of entries) {
    const encoded = utf8(name), data = utf8(value), checksum = crc32(data);
    const header = Buffer.alloc(30), record = Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x800, 6);
    header.writeUInt32LE(checksum, 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(encoded.length, 26);
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt16LE(20, 4);
    record.writeUInt16LE(20, 6);
    record.writeUInt16LE(0x800, 8);
    record.writeUInt32LE(checksum, 16);
    record.writeUInt32LE(data.length, 20);
    record.writeUInt32LE(data.length, 24);
    record.writeUInt16LE(encoded.length, 28);
    record.writeUInt32LE(offset, 42);
    local.push(header, encoded, data);
    central.push(record, encoded);
    offset += header.length + encoded.length + data.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

function projectDescription(name) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<projectDescription><name>${name}</name><comment></comment><projects></projects>
<buildSpec><buildCommand><name>org.eclipse.jdt.core.javabuilder</name><arguments></arguments></buildCommand></buildSpec>
<natures><nature>org.eclipse.jdt.core.javanature</nature></natures></projectDescription>
`;
}

function mavenPom(artifact, { parent = false, modules = [], dependencies = [] } = {}) {
  const parentBlock = parent ? '' : `<parent><groupId>fixture.imports</groupId><artifactId>import-reactor</artifactId><version>1.0.0</version></parent>`;
  const ownGav = parent ? '<groupId>fixture.imports</groupId><artifactId>import-reactor</artifactId><version>1.0.0</version><packaging>pom</packaging>' : `<artifactId>${artifact}</artifactId>`;
  const moduleBlock = modules.length ? `<modules>${modules.map(item => `<module>${item}</module>`).join('')}</modules>` : '';
  const dependencyBlock = dependencies.length ? `<dependencies>${dependencies.map(([name, scope]) =>
    `<dependency><groupId>fixture.imports</groupId><artifactId>${name}</artifactId><version>1.0.0</version><scope>${scope}</scope></dependency>`).join('')}</dependencies>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion>${parentBlock}${ownGav}${moduleBlock}${dependencyBlock}</project>
`;
}

function recipes() {
  const result = new Map(scenarios.map(id => [id, new Map()]));
  const put = (scenario, name, value) => result.get(scenario).set(name, Buffer.isBuffer(value) ? value : utf8(value));
  const sourceFiles = [
    ['project/src/main/java/fixture/imports/Hello.java', 'package fixture.imports; public class Hello { public String message() { return "hello"; } }\n'],
    ['project/src/test/java/fixture/imports/HelloCheck.java', 'package fixture.imports; public class HelloCheck { public boolean works() { return new Hello().message().equals("hello"); } }\n'],
    ['project/module-a/src/fixture/imports/A.java', 'package fixture.imports; public class A {}\n'],
    ['project/module-b/src/fixture/imports/B.java', 'package fixture.imports; public class B {}\n'],
    ['project/module-c/src/fixture/imports/C.java', 'package fixture.imports; public class C {}\n']
  ];
  for (const scenario of ['existing-source-collision', 'existing-source-plain']) {
    for (const [name, text] of sourceFiles) put(scenario, name, text);
    put(scenario, 'project/lib/alpha.jar', smallJar('alpha'));
    put(scenario, 'project/lib/beta.jar', smallJar('beta'));
    put(scenario, 'project/config/spring/context.xml', '<beans xmlns="http://www.springframework.org/schema/beans"/>\n');
  }
  put('existing-source-collision', 'project/.idea/misc.xml',
    '<project version="4"><component name="ProjectRootManager" version="2" project-jdk-name="legacy-fixture-jdk" project-jdk-type="JavaSDK"/></project>\n');
  put('existing-source-collision', 'project/.idea/modules.xml',
    '<project version="4"><component name="ProjectModuleManager"><modules><module fileurl="file://$PROJECT_DIR$/legacy.iml" filepath="$PROJECT_DIR$/legacy.iml"/></modules></component></project>\n');
  put('existing-source-collision', 'project/legacy.iml',
    '<module type="JAVA_MODULE" version="4"><component name="NewModuleRootManager"><content url="file://$MODULE_DIR$"><sourceFolder url="file://$MODULE_DIR$/src/main/java" isTestSource="false"/></content><orderEntry type="inheritedJdk"/><orderEntry type="sourceFolder" forTests="false"/></component></module>\n');

  put('eclipse-workspace', 'workspace/.metadata/.plugins/org.eclipse.core.runtime/.settings/org.eclipse.jdt.core.prefs',
    'eclipse.preferences.version=1\norg.eclipse.jdt.core.formatter.tabulation.char=space\n');
  put('eclipse-workspace', 'workspace/EclipseCore/.project', projectDescription('EclipseCore'));
  put('eclipse-workspace', 'workspace/EclipseCore/.classpath',
    '<?xml version="1.0" encoding="UTF-8"?><classpath><classpathentry kind="src" path="src"/><classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER"/><classpathentry kind="output" path="bin"/></classpath>\n');
  put('eclipse-workspace', 'workspace/EclipseCore/src/fixture/imports/Core.java',
    'package fixture.imports; public class Core { public static String value() { return "core"; } }\n');
  put('eclipse-workspace', 'workspace/EclipseApp/.project', projectDescription('EclipseApp'));
  put('eclipse-workspace', 'workspace/EclipseApp/.classpath',
    '<?xml version="1.0" encoding="UTF-8"?><classpath><classpathentry kind="src" path="src/main"/><classpathentry kind="src" path="testCustom"><attributes><attribute name="test" value="true"/></attributes></classpathentry><classpathentry kind="src" path="/EclipseCore"/><classpathentry kind="lib" path="lib/local.jar"/><classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER"/><classpathentry kind="output" path="bin"/></classpath>\n');
  put('eclipse-workspace', 'workspace/EclipseApp/.settings/org.eclipse.jdt.core.prefs',
    'eclipse.preferences.version=1\norg.eclipse.jdt.core.formatter.tabulation.char=space\norg.eclipse.jdt.core.formatter.lineSplit=80\n');
  put('eclipse-workspace', 'workspace/EclipseApp/lib/local.jar', smallJar('eclipse-local'));
  put('eclipse-workspace', 'workspace/EclipseApp/src/main/fixture/imports/App.java',
    'package fixture.imports; public class App { public String value() { return Core.value(); } }\n');
  put('eclipse-workspace', 'workspace/EclipseApp/testCustom/fixture/imports/AppCheck.java',
    'package fixture.imports; public class AppCheck { public boolean works() { return new App().value().equals("core"); } }\n');

  const modules = ['compile-lib', 'runtime-lib', 'provided-lib', 'test-lib', 'app'];
  put('maven-reactor', 'reactor/pom.xml', mavenPom('import-reactor', { parent: true, modules }));
  for (const name of modules.filter(item => item !== 'app')) {
    put('maven-reactor', `reactor/${name}/pom.xml`, mavenPom(name));
    const type = name.split('-')[0];
    put('maven-reactor', `reactor/${name}/src/main/java/fixture/imports/${type[0].toUpperCase() + type.slice(1)}Lib.java`,
      `package fixture.imports; public class ${type[0].toUpperCase() + type.slice(1)}Lib { public static String value() { return "${type}"; } }\n`);
  }
  put('maven-reactor', 'reactor/app/pom.xml', mavenPom('app', {
    dependencies: modules.filter(item => item !== 'app').map(name => [name, name.split('-')[0]])
  }));
  put('maven-reactor', 'reactor/app/src/main/java/fixture/imports/App.java',
    'package fixture.imports; public class App { public String value() { return CompileLib.value(); } }\n');
  put('maven-reactor', 'reactor/app/src/test/java/fixture/imports/AppCheck.java',
    'package fixture.imports; public class AppCheck { public String value() { return TestLib.value(); } }\n');
  put('maven-reactor', 'reactor/app/target/generated-sources/annotations/fixture/imports/GeneratedFlag.java',
    'package fixture.imports; public class GeneratedFlag {}\n');

  put('gradle-linked-roots', 'primary/settings.gradle', "rootProject.name = 'fixture-primary'\ninclude ':core', ':app'\n");
  put('gradle-linked-roots', 'primary/build.gradle',
    "allprojects { group = 'fixture.imports'; version = '1.0.0' }\ntasks.named('wrapper') { gradleVersion = '8.10.2' }\n");
  put('gradle-linked-roots', 'primary/core/build.gradle',
    "plugins { id 'java' }\njava { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }\n");
  put('gradle-linked-roots', 'primary/app/build.gradle',
    "plugins { id 'java' }\njava { sourceCompatibility = JavaVersion.VERSION_21; targetCompatibility = JavaVersion.VERSION_21 }\ndependencies { implementation project(':core') }\nsourceSets { integrationTest { java.srcDir 'src/integrationTest/java' } }\n");
  put('gradle-linked-roots', 'primary/gradle/wrapper/gradle-wrapper.properties',
    'distributionBase=GRADLE_USER_HOME\ndistributionPath=wrapper/dists\ndistributionUrl=https\\://services.gradle.org/distributions/gradle-8.9-bin.zip\nzipStoreBase=GRADLE_USER_HOME\nzipStorePath=wrapper/dists\n');
  put('gradle-linked-roots', 'primary/core/src/main/java/fixture/imports/Core.java',
    'package fixture.imports; public class Core { public static String value() { return "core"; } }\n');
  put('gradle-linked-roots', 'primary/app/src/main/java/fixture/imports/App.java',
    'package fixture.imports; public class App { public String value() { return Core.value(); } }\n');
  put('gradle-linked-roots', 'primary/app/src/test/java/fixture/imports/AppCheck.java',
    'package fixture.imports; public class AppCheck { public boolean works() { return new App().value().equals("core"); } }\n');
  put('gradle-linked-roots', 'primary/app/src/integrationTest/java/fixture/imports/IntegrationCheck.java',
    'package fixture.imports; public class IntegrationCheck { public boolean works() { return true; } }\n');
  put('gradle-linked-roots', 'secondary/settings.gradle', "rootProject.name = 'fixture-secondary'\n");
  put('gradle-linked-roots', 'secondary/build.gradle', "plugins { id 'java' }\ngroup = 'fixture.imports'\nversion = '1.0.0'\n");
  put('gradle-linked-roots', 'secondary/src/main/java/fixture/imports/Secondary.java',
    'package fixture.imports; public class Secondary {}\n');
  return result;
}

function expectedManifest() {
  return { schemaVersion: 1, fixtureSetId: 'public-import-fixtures-139',
    scenarios: [...recipes()].map(([id, files]) => ({ id,
      files: [...files].sort(([a], [b]) => a.localeCompare(b)).map(([name, bytes]) =>
        ({ path: name, bytes: bytes.length, sha256: sha256(bytes) })) })) };
}

function createFixtureSet(root) {
  if (fs.existsSync(root)) throw Error('Choose a new public import fixture directory.');
  const parent = path.dirname(root);
  fs.mkdirSync(parent, { recursive: true });
  const expected = recipes();
  fs.mkdirSync(root);
  for (const [scenario, files] of expected) {
    for (const side of ['reference', 'rocketbrain']) {
      const sideRoot = path.join(root, scenario, side);
      for (const [name, bytes] of files) {
        const file = path.join(sideRoot, ...name.split('/'));
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, bytes, { flag: 'wx' });
      }
    }
  }
  fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify(expectedManifest(), null, 2) + '\n', { flag: 'wx' });
  return verifyFixtureSet(root);
}

function filesUnder(root) {
  const found = [];
  const visit = (directory, relative = '') => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const name = relative ? relative + '/' + entry.name : entry.name;
      if (entry.isSymbolicLink()) throw Error('Fixture contains a link: ' + name);
      if (entry.isDirectory()) visit(path.join(directory, entry.name), name);
      else if (entry.isFile()) found.push(name);
      else throw Error('Fixture contains an unsupported entry: ' + name);
    }
  };
  visit(root);
  return found.sort();
}

function physicalFile(root, relative) {
  let current = root;
  const pieces = relative.split('/');
  for (let index = 0; index < pieces.length; index++) {
    current = path.join(current, pieces[index]);
    const stat = fs.lstatSync(current);
    if (stat.isSymbolicLink() || index < pieces.length - 1 && !stat.isDirectory() ||
        index === pieces.length - 1 && !stat.isFile()) {
      throw Error('Fixture path is not a physical file: ' + relative);
    }
  }
  return current;
}

function verifyFixtureSet(root) {
  const rootStat = fs.lstatSync(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw Error('Fixture directory must be physical.');
  const expected = expectedManifest(), manifestFile = path.join(root, 'manifest.json');
  const manifestStat = fs.lstatSync(manifestFile);
  if (!manifestStat.isFile() || manifestStat.isSymbolicLink() || manifestStat.size > 256 * 1024) {
    throw Error('Fixture manifest must be a bounded physical file.');
  }
  const saved = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  if (JSON.stringify(saved) !== JSON.stringify(expected)) throw Error('Fixture manifest differs from the generator.');
  const required = ['manifest.json'];
  for (const [scenario, files] of recipes()) {
    for (const side of ['reference', 'rocketbrain']) {
      for (const [name, bytes] of files) {
        const relative = scenario + '/' + side + '/' + name;
        required.push(relative);
        const actual = fs.readFileSync(physicalFile(root, relative));
        if (actual.length !== bytes.length || sha256(actual) !== sha256(bytes)) {
          throw Error('Fixture file differs from the generator: ' + relative);
        }
      }
    }
  }
  const actualFiles = filesUnder(root);
  if (JSON.stringify(actualFiles) !== JSON.stringify(required.sort())) {
    throw Error('Fixture contains missing or unexpected files.');
  }
  return { root, scenarios: expected.scenarios.length, filesPerSide: expected.scenarios.reduce(
    (total, scenario) => total + scenario.files.length, 0), totalFiles: actualFiles.length,
    manifestSha256: sha256(fs.readFileSync(manifestFile)) };
}

function main(argv) {
  if (argv.length < 1 || argv.length > 2 || !['--create', '--verify'].includes(argv[0])) {
    throw Error('Usage: node scripts/create-public-import-fixtures.js --create|--verify [run-name]');
  }
  const run = argv[1] || 'public-import-fixtures-139';
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(run)) throw Error('Use a short local run name.');
  let parent = fs.realpathSync.native(path.join(__dirname, '..'));
  for (const part of ['research', 'captures', 'paired']) {
    parent = path.join(parent, part);
    if (!fs.existsSync(parent)) {
      if (argv[0] === '--verify') throw Error('Fixture directory is missing.');
      fs.mkdirSync(parent);
    }
    const stat = fs.lstatSync(parent);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('Fixture parent must be a physical directory.');
  }
  const root = path.join(parent, run);
  const result = argv[0] === '--create' ? createFixtureSet(root) : verifyFixtureSet(root);
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}

if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (error) { process.stderr.write(error.message + '\n'); process.exitCode = 1; }
}

module.exports = { createFixtureSet, verifyFixtureSet, recipes, expectedManifest, smallJar, scenarios };
