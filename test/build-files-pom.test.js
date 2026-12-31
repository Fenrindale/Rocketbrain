'use strict';

// pom.xml (docs/desktop-05770-build-files.md): what stands at the caret, the list of completion and what a chosen row writes, what a POM means with
// its parents, its problems, and the elements that Generate and the quick fixes write. Text and real files, no editor.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { elementEdit, pomDependencyEdit } = require('../src/java/build-file-edits');
const { pomTree } = require('../src/java/dependency-builds');
const A = require('../src/java/local-artifacts');
const { goalsIn, pomCompletions } = require('../src/java/pom-completion');
const { createPomModel, problemsOf } = require('../src/java/pom-model');
const { child, placeAt, readXml, valueOf } = require('../src/java/pom-text');
const { chosen, marked, place } = require('./helpers/artifact-repository');

const read = async file => { try { return fs.readFileSync(file, 'utf8'); } catch { return undefined; } };
const labels = rows => rows.map(row => row.label);
/** Completes at | in a POM without files around it. */
async function at(source, sources = {}) { const { text, offset } = marked(source), rows = await pomCompletions(readXml(text), offset, sources); return { text, rows, labels: labels(rows), take: label => { const row = rows.find(item => item.label === label); assert.ok(row, `${label} in ${labels(rows).join(', ')}`); return chosen(text, row); } }; }
const project = inner => `<project>\n    <modelVersion>4.0.0</modelVersion>\n${inner}\n</project>\n`;
async function repository(t) {
  const f = place(t);
  for (const name of ['com.google.guava:guava:31.1-jre', 'com.google.guava:guava:33.0-jre', 'com.google.guava:failureaccess:1.0', 'org.junit.jupiter:junit-jupiter:5.10.0', 'org.apache.maven.plugins:maven-compiler-plugin:3.11.0', 'org.apache.maven.plugins:maven-compiler-plugin:3.13.0', 'org.springframework.boot:spring-boot-maven-plugin:3.2.0']) f.maven('m2', name);
  f.maven('m2', 'org.springframework.boot:spring-boot-starter-parent:3.2.0', null);
  return { f, artifacts: await A.readArtifacts([{ tool: 'maven', folder: f.at('m2') }]) };
}

test('the text is read with its comments, CDATA and what is not closed yet', () => {
  const document = readXml('<?xml version="1.0"?>\n<!-- <project><no/></project> -->\n<project a="1>2">\n  <name>A<!-- no -->&amp;<![CDATA[<b> & ]]>c &#48;</name>\n  <url/>\n  <dependencies>\n    <dependency>\n      <groupId>org.example\n    </dependency>\n    <!-- <dependency/> -->\n  </dependencies>\n'), [root] = document.root.children;
  assert.deepEqual([root.name, root.isClosed, root.children.map(item => item.name)], ['project', false, ['name', 'url', 'dependencies']]); assert.equal(valueOf(document, child(root, 'name')), 'A&<b> & c 0');
  const [dependency] = child(root, 'dependencies').children; assert.deepEqual([dependency.isClosed, dependency.children[0].isClosed, valueOf(document, dependency.children[0])], [true, false, 'org.example']);
  const where = source => { const { text, offset } = marked(source), found = placeAt(readXml(text), offset); return found && [found.kind, found.node.name, found.before]; };
  assert.deepEqual(where('<project><de|</project>'), ['tag', 'project', 'de']); assert.deepEqual(where('<project>\n  <dependencies>\n    <|\n  </dependencies></project>'), ['tag', 'dependencies', '']); assert.deepEqual(where('<project><build></bu|'), ['close', 'build', 'bu']);
  assert.deepEqual(where('<project><version> 1.|0 </version></project>'), ['value', 'version', '1.']); assert.deepEqual(where('<project><version>1.|\n  <name>a</name></project>'), ['value', 'version', '1.']);
  for (const source of ['<project><!-- <de| --></project>', '<project><name><![CDATA[a|]]></name></project>', '<project xmlns="a|"></project>', '|<project/>', '<project><!-- never closed |']) assert.equal(where(source), undefined, source);
  assert.deepEqual(where('<project><!-- a -->|</project>'), ['value', 'project', '']); assert.deepEqual(where('<project><version><!-- a --> 1.|0</version></project>'), ['value', 'version', '1.']);
});

test('the elements that Maven allows at a place are listed, without those that are there', async () => {
  const top = await at(project('    <artifactId>a</artifactId>\n    <|')); assert.ok(!top.labels.includes('artifactId') && !top.labels.includes('modelVersion') && !top.labels.includes('dependency')); for (const name of ['parent', 'groupId', 'dependencies', 'dependencyManagement', 'build', 'profiles', 'properties', 'modules']) assert.ok(top.labels.includes(name), name);
  assert.equal(top.take('dependencies'), project('    <artifactId>a</artifactId>\n    <dependencies>\n        \n    </dependencies>')); assert.equal(top.take('groupId'), project('    <artifactId>a</artifactId>\n    <groupId></groupId>'));
  const list = await at(project('    <dependencies>\n        <dependency/>\n        <d|\n    </dependencies>')); assert.deepEqual(list.labels, ['dependency']);
  assert.equal(list.take('dependency'), project('    <dependencies>\n        <dependency/>\n        <dependency>\n            <groupId></groupId>\n            <artifactId></artifactId>\n        </dependency>\n    </dependencies>'));
  assert.deepEqual((await at(project('<dependencies><dependency><groupId>a</groupId><|</dependency></dependencies>'))).labels, ['artifactId', 'version', 'type', 'classifier', 'scope', 'systemPath', 'exclusions', 'optional']);
  assert.ok((await at(project('<build><plugins><plugin><|</plugin></plugins></build>'))).labels.includes('executions')); assert.ok(!(await at(project('<profiles><profile><build><|</build></profile></profiles>'))).labels.includes('sourceDirectory')); assert.ok((await at(project('<build><|</build>'))).labels.includes('sourceDirectory'));
  assert.ok((await at(project('<reporting><plugins><plugin><|</plugin></plugins></reporting>'))).labels.includes('reportSets')); assert.deepEqual((await at(project('<build><plugins><plugin><configuration><|</configuration></plugin></plugins></build>'))).labels, []);
  assert.equal((await at(project('<build><plugins><plugin><executions><|</executions></plugin></plugins></build>'))).take('execution').replace(/\s/gu, ''), project('<build><plugins><plugin><executions><execution><goals><goal></goal></goals></execution></executions></plugin></plugins></build>').replace(/\s/gu, ''));
  // Without the bracket it is written as well, and where the tag has its end only the name is.
  assert.equal((await at(project('    dep|'))).take('dependencies'), project('    <dependencies>\n        \n    </dependencies>')); assert.equal((await at(project('    <nam|></name>'))).take('name'), project('    <name></name>'));
  assert.deepEqual((await at('<|')).labels, ['project']); assert.equal((await at('<project>\n    <build>\n    </|\n</project>')).take('build'), '<project>\n    <build>\n    </build>\n</project>'); assert.deepEqual((await at(project('<!-- <| -->'))).labels, []);
});

test('scope, type, packaging, phases and the like have their words', async () => {
  const say = async (path, more = '') => { const names = path.split('/'); return (await at(project(`${names.map(name => `<${name}>`).join('')}${more}|${[...names].reverse().map(name => `</${name}>`).join('')}`))).labels; };
  assert.deepEqual(await say('dependencies/dependency/scope'), ['compile', 'provided', 'runtime', 'test', 'system']); assert.equal((await say('dependencyManagement/dependencies/dependency/scope')).at(-1), 'import');
  assert.ok((await say('dependencies/dependency/type')).includes('test-jar')); assert.ok((await say('packaging')).includes('war')); assert.ok((await say('build/plugins/plugin/executions/execution/phase')).includes('generate-sources')); assert.deepEqual(await say('build/plugins/plugin/extensions'), ['true', 'false']);
  assert.deepEqual(await say('build/plugins/plugin/configuration/type'), []); assert.deepEqual(await say('properties/project.build.sourceEncoding'), ['UTF-8']); assert.deepEqual(await say('name'), []);
  assert.equal((await at(project('<dependencies><dependency><scope>te|xx</scope></dependency></dependencies>'))).take('test'), project('<dependencies><dependency><scope>test</scope></dependency></dependencies>'));
});

test('a chosen artifact brings the coordinates that are missing', async t => {
  const { artifacts } = await repository(t), sources = { artifacts }, dependency = inner => project(`    <dependencies>\n        <dependency>\n${inner}\n        </dependency>\n    </dependencies>`);
  const first = await at(dependency('            <artifactId>gua|</artifactId>'), sources); assert.ok(first.labels.includes('guava') && !first.labels.includes('maven-compiler-plugin'));
  assert.equal(first.take('guava'), dependency('            <groupId>com.google.guava</groupId>\n            <artifactId>guava</artifactId>\n            <version>33.0-jre</version>'));
  // What is written already stays, and what is empty is filled in.
  assert.equal((await at(dependency('            <groupId></groupId>\n            <artifactId>|</artifactId>\n            <version>1</version>'), sources)).take('guava'), dependency('            <groupId>com.google.guava</groupId>\n            <artifactId>guava</artifactId>\n            <version>1</version>'));
  assert.deepEqual((await at(dependency('            <groupId>com.google.guava</groupId>\n            <artifactId>|</artifactId>'), sources)).labels.sort(), ['failureaccess', 'guava']);
  const group = await at(dependency('            <groupId>guava|</groupId>'), sources); assert.equal(group.take('com.google.guava:guava'), dependency('            <groupId>com.google.guava</groupId>\n            <artifactId>guava</artifactId>\n            <version>33.0-jre</version>')); assert.ok(group.labels.includes('org.junit.jupiter'));
  assert.deepEqual((await at(dependency('            <groupId>com.google.guava</groupId>\n            <artifactId>guava</artifactId>\n            <version>3|</version>'), sources)).labels, ['33.0-jre', '31.1-jre']);
  // A word in the dependency itself is the short way, on one line and on its own.
  const whole = dependency('            <groupId>com.google.guava</groupId>\n            <artifactId>guava</artifactId>\n            <version>33.0-jre</version>');
  assert.equal((await at(dependency('            guava|'), sources)).take('com.google.guava:guava'), whole); assert.equal((await at(project('    <dependencies>\n        <dependency>guava|</dependency>\n    </dependencies>'), sources)).take('com.google.guava:guava'), whole);
  // CRLF, an exclusion without a version, and a dependency that is not closed yet.
  const crlf = await at(dependency('            <artifactId>|</artifactId>').replaceAll('\n', '\r\n'), sources); assert.equal(crlf.take('guava'), whole.replaceAll('\n', '\r\n'));
  assert.equal((await at(project('<exclusions><exclusion><artifactId>|</artifactId></exclusion></exclusions>'), sources)).take('guava'), project('<exclusions><exclusion><groupId>com.google.guava</groupId><artifactId>guava</artifactId></exclusion></exclusions>'));
  const open = await at('<project>\n  <dependencies>\n    <dependency>\n      <artifactId>gu|', sources); assert.equal(open.take('guava'), '<project>\n  <dependencies>\n    <dependency>\n      <groupId>com.google.guava</groupId>\n      <artifactId>guava');
  // Nothing may be read: nothing is known.
  assert.deepEqual((await at(dependency('            <artifactId>|</artifactId>'))).labels, []);
});

test('plugins, parents and goals', async t => {
  const { artifacts } = await repository(t), sources = { artifacts, goals: async (...one) => { assert.deepEqual(one, ['org.apache.maven.plugins', 'maven-compiler-plugin', '3.13.0']); return [{ name: 'compile', phase: 'compile' }, { name: 'testCompile', phase: 'test-compile' }]; } };
  const plugin = inner => project(`<build><plugins><plugin>${inner}</plugin></plugins></build>`);
  assert.equal((await at(plugin('<artifactId>comp|</artifactId>'), sources)).take('maven-compiler-plugin'), plugin('<groupId>org.apache.maven.plugins</groupId><artifactId>maven-compiler-plugin</artifactId><version>3.13.0</version>')); assert.ok(!(await at(plugin('<artifactId>|</artifactId>'), sources)).labels.includes('guava'));
  assert.deepEqual((await at(plugin('<artifactId>maven-compiler-plugin</artifactId><version>|</version>'), sources)).labels, ['3.13.0', '3.11.0']);
  assert.deepEqual((await at(plugin('<artifactId>maven-compiler-plugin</artifactId><executions><execution><goals><goal>compile</goal><goal>|</goal></goals></execution></executions>'), sources)).labels, ['testCompile']);
  assert.equal((await at(project('    <parent>\n        <artifactId>|</artifactId>\n    </parent>'), sources)).take('spring-boot-starter-parent'), project('    <parent>\n        <groupId>org.springframework.boot</groupId>\n        <artifactId>spring-boot-starter-parent</artifactId>\n        <version>3.2.0</version>\n    </parent>'));
  assert.deepEqual(goalsIn(readXml('<plugin><mojos><mojo><goal>run</goal><parameters><goal>no</goal></parameters></mojo><mojo><goal>build-info</goal><phase>package</phase></mojo></mojos></plugin>')), [{ name: 'build-info', phase: 'package' }, { name: 'run', phase: '' }]);
});

/** Three POMs: the root with properties and managed versions, a module between and a module that has it all from them. */
function family(t) {
  const f = place(t);
  f.write('pom.xml', '<?xml version="1.0"?>\r\n<!-- the root --><project>\r\n  <groupId>org.shop</groupId>\r\n  <artifactId>root</artifactId>\r\n  <version>2.0</version>\r\n  <packaging>pom</packaging>\r\n  <modules><module>core</module><module>gone ก</module><module>${dir}</module></modules>\r\n  <properties><guava.version>33.0-jre</guava.version><dir>app</dir><loop>${loop}</loop></properties>\r\n  <profiles><profile><id>p</id><properties><only.there>1</only.there></properties></profile></profiles>\r\n  <dependencyManagement><dependencies>\r\n    <dependency><groupId>com.google.guava</groupId><artifactId>guava</artifactId><version>${guava.version}</version></dependency>\r\n    <dependency><groupId>org.bom</groupId><artifactId>bom</artifactId><version>1</version><type>pom</type><scope>import</scope></dependency>\r\n  </dependencies></dependencyManagement>\r\n</project>');
  f.write('core/pom.xml', '<project><parent><groupId>org.shop</groupId><artifactId>root</artifactId><version>2.0</version></parent><artifactId>core</artifactId></project>');
  const app = '<project>\n  <parent><groupId>org.shop</groupId><artifactId>root</artifactId><version>2.0</version></parent>\n  <artifactId>app</artifactId>\n  <properties><own>${guava.version}</own></properties>\n  <dependencies>\n    <dependency><groupId>com.google.guava</groupId><artifactId>guava</artifactId></dependency>\n    <dependency><groupId>org.in</groupId><artifactId>bom</artifactId></dependency>\n  </dependencies>\n</project>';
  f.write('app/pom.xml', app); f.maven('m2', 'org.bom:bom:1', null, '<project><groupId>org.bom</groupId><artifactId>bom</artifactId><version>1</version><properties><v>7</v></properties><dependencyManagement><dependencies><dependency><groupId>org.in</groupId><artifactId>bom</artifactId><version>${v}</version></dependency></dependencies></dependencyManagement></project>');
  return { f, app, modules: [{ file: f.at('core/pom.xml'), group: 'org.shop', artifact: 'core', version: '2.0', packaging: 'jar' }, { file: f.at('pom.xml'), group: 'org.shop', artifact: 'root', version: '2.0', packaging: 'pom' }, { file: f.at('app/pom.xml'), group: 'org.shop', artifact: 'app', version: '2.0', packaging: 'jar' }] };
}

test('a POM gets properties and managed versions from its parents and from lists of the repository', async t => {
  const { f, app, modules } = family(t), models = createPomModel({ read, repository: () => f.at('m2') }), found = await models.effective(f.at('app/pom.xml'));
  assert.deepEqual([found.own.group, found.own.version, found.isWhole, found.isManagedWhole, found.chain.length], ['org.shop', '2.0', true, true, 2]);
  assert.equal(found.resolve('${own}-${project.parent.version}-${project.artifactId}'), '33.0-jre-2.0-app'); assert.equal(found.resolve('${nothing}'), '${nothing}'); assert.match(found.resolve('${loop}'), /loop/u);
  assert.equal(found.managed.get('com.google.guava:guava:jar').version, '33.0-jre'); assert.equal(found.managed.get('org.in:bom:jar').version, '7');
  const complete = async source => { const { text, offset } = marked(source), model = await models.effective(f.at('app/pom.xml'), text), rows = await pomCompletions(model.document, offset, { model, modules }); return { text, rows, labels: labels(rows) }; };
  const property = await complete(app.replace('${guava.version}', '${gua|')); assert.ok(['guava.version', 'dir', 'only.there', 'project.version', 'project.build.directory'].every(name => property.labels.includes(name))); assert.ok(!property.labels.includes('own'));
  assert.equal(chosen(property.text, property.rows.find(row => row.label === 'guava.version')), app); const closed = await complete(app.replace('${guava.version}', '${gua|va}')); assert.equal(chosen(closed.text, closed.rows.find(row => row.label === 'guava.version')), app);
  // A managed artifact gets no version, a module of the project has its own.
  const list = await complete(app.replace('<dependency><groupId>com.google.guava</groupId><artifactId>guava</artifactId></dependency>', '<dependency><artifactId>|</artifactId></dependency>')); assert.equal(chosen(list.text, list.rows.find(row => row.label === 'guava')), app);
  assert.match(chosen(list.text, list.rows.find(row => row.label === 'core')), /<groupId>org\.shop<\/groupId><artifactId>core<\/artifactId><version>2\.0<\/version>/u); assert.ok(!list.labels.includes('app'));
  const root = marked(fs.readFileSync(f.at('pom.xml'), 'utf8').replace('gone ก', '|')), model = await models.effective(f.at('pom.xml'), root.text); assert.deepEqual(labels(await pomCompletions(model.document, root.offset, { model, modules })), ['app']);
});

test('problems are told only when every file that could say otherwise was read', async t => {
  const { f, app } = family(t), models = createPomModel({ read, repository: () => f.at('m2') }), hasModule = place => fs.existsSync(path.join(place, 'pom.xml'));
  const tell = async (file, text, own = models) => { const model = await own.effective(f.at(file), text); return problemsOf(model, { hasModule }).map(item => [item.code, item.severity, model.document.text.slice(item.start, item.end)]); };
  assert.deepEqual(await tell('app/pom.xml'), []); assert.deepEqual(await tell('pom.xml'), [['no-module', 'error', 'gone ก']]);
  const lacking = app.replace('org.in</groupId>', 'org.out</groupId>').replace('${guava.version}', '${no.version}');
  assert.deepEqual(await tell('app/pom.xml', lacking), [['no-property', 'error', '${no.version}'], ['no-version', 'error', 'bom']]);
  const twice = app.replace('  </dependencies>', '    <dependency><groupId>com.google.guava</groupId>\n<artifactId> guava </artifactId><version>1</version></dependency>\n<dependency><groupId>com.google.guava</groupId><artifactId>guava</artifactId><type>test-jar</type><version>1</version></dependency>  </dependencies>'); assert.deepEqual(await tell('app/pom.xml', twice), [['duplicate', 'warning', 'guava'], ['duplicate', 'warning', 'guava']]);
  // Without the list of the repository, and without the parent, nobody can know.
  const poor = createPomModel({ read }); assert.deepEqual(await tell('app/pom.xml', lacking, poor), [['no-property', 'error', '${no.version}']]);
  const orphan = lacking.replace('<version>2.0</version>', '<version>2.0</version><relativePath/>').replaceAll('org.shop', 'org.else'); assert.deepEqual(await tell('app/pom.xml', orphan), []);
  // Plugins give properties a value while Maven builds, and what is being written or commented out is no problem.
  const quiet = `<project><artifactId>a</artifactId><build><plugins><plugin><configuration><argLine>\${made.later}</argLine></configuration></plugin></plugins></build><!-- \${not.read} --><name>\${env.HOME} \${java.version} \${project.nothing}</name><dependencies><dependency><groupId>a</groupId><artifactId>b`;
  assert.deepEqual(await tell('app/pom.xml', quiet), []);
});

test('an element goes into the list at the caret, or into a new list, in the layout of the file', () => {
  const change = (text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end), caret = (text, edit) => { const all = change(text, edit), at = edit.select; return `${all.slice(0, at)}|${all.slice(at)}`; };
  const wanted = { group: 'a', artifact: 'new', version: '1' }, pom = '<project>\r\n\t<artifactId>x</artifactId>\r\n\t<dependencies>\r\n\t\t<!-- first -->\r\n\t\t<dependency><groupId>a</groupId><artifactId>one</artifactId></dependency>\r\n\t\t<dependency><groupId>a</groupId><artifactId>two</artifactId></dependency>\r\n\t</dependencies>\r\n</project>', added = '\t\t<dependency>\r\n\t\t\t<groupId>a</groupId>\r\n\t\t\t<artifactId>new</artifactId>\r\n\t\t\t<version>1</version>\r\n\t\t</dependency>\r\n';
  const second = pom.indexOf('\t\t<dependency><groupId>a</groupId><artifactId>two'), end = pom.indexOf('\t</dependencies>');
  assert.equal(change(pom, pomDependencyEdit(pom, wanted, { near: second })), pom.slice(0, second) + added + pom.slice(second)); assert.equal(change(pom, pomDependencyEdit(pom, wanted, { near: 5 })), pom.slice(0, end) + added + pom.slice(end));
  assert.equal(pomDependencyEdit(pom, { group: 'a', artifact: 'one', version: '3' }), undefined); assert.ok(pomDependencyEdit(pom, { group: 'a', artifact: 'one', version: '3', classifier: 'x' }).text.includes('<classifier>x</classifier>'));
  assert.ok(!pomDependencyEdit('<project><dependencies/></project>', { group: 'a&b', artifact: 'c', type: 'jar' }).text.includes('type')); assert.match(change('<project><dependencies/></project>', pomDependencyEdit('<project><dependencies/></project>', { group: 'a&b', artifact: 'c' })), /^<project><dependencies>\n[\s\S]*<groupId>a&amp;b<\/groupId>[\s\S]*<\/dependencies><\/project>$/u);
  const bare = '<project>\n  <modelVersion>4.0.0</modelVersion>\n  <artifactId>x</artifactId>\n</project>\n';
  assert.equal(caret(bare, elementEdit(bare, ['build', 'plugins'], ['plugin', [['groupId', ''], ['artifactId', '']]])), '<project>\n  <modelVersion>4.0.0</modelVersion>\n  <artifactId>x</artifactId>\n  <build>\n    <plugins>\n      <plugin>\n        <groupId>|</groupId>\n        <artifactId></artifactId>\n      </plugin>\n    </plugins>\n  </build>\n</project>\n');
  assert.equal(caret(bare, elementEdit(bare, [], ['parent', [['groupId', 'g']]], { near: bare.indexOf('</modelVersion>') + 15 })), '<project>\n  <modelVersion>4.0.0</modelVersion>\n  <parent>\n    <groupId>g</groupId>\n  </parent>|\n  <artifactId>x</artifactId>\n</project>\n');
  const line = '<project><dependencies><dependency><groupId>a</groupId><artifactId>b</artifactId></dependency></dependencies></project>', made = change(line, pomDependencyEdit(line, wanted)); assert.equal(pomTree({ text: made }).children[0].children.length, 2);
  for (const text of ['<project>', '<project><dependencies></project>', '', '<settings></settings>', '<project/>']) assert.equal(pomDependencyEdit(text, wanted), undefined, text);
  // Commented out is not there.
  assert.ok(pomDependencyEdit('<project><!-- <dependencies><dependency><groupId>a</groupId><artifactId>new</artifactId></dependency></dependencies> --></project>', wanted));
});
