'use strict';

// Add as Library… through its command, on a JAR file and on a folder of JAR files (docs/desktop-03960-add-as-library.md). The installed
// 0.396.0 refused every JAR file as a path outside the workspace; a folder worked.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const test = require('node:test');
const { registerProjectStructure } = require('../src/java/project-structure-vscode');

const moduleLines = ['<?xml version="1.0" encoding="UTF-8"?>', '<module type="JAVA_MODULE" version="4">', '  <component name="NewModuleRootManager" inherit-compiler-output="true">',
  '    <exclude-output />', '    <content url="file://$MODULE_DIR$">', '      <sourceFolder url="file://$MODULE_DIR$/src" isTestSource="false" />', '    </content>',
  '    <orderEntry type="inheritedJdk" />', '    <orderEntry type="sourceFolder" forTests="false" />', '  </component>', '</module>', ''];

function fixture(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-add-library-command-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const files = {
    '.idea/modules.xml': ['<?xml version="1.0" encoding="UTF-8"?>', '<project version="4">', '  <component name="ProjectModuleManager">', '    <modules>',
      '      <module fileurl="file://$PROJECT_DIR$/till.iml" filepath="$PROJECT_DIR$/till.iml" />', '    </modules>', '  </component>', '</project>', ''].join('\n'),
    'till.iml': moduleLines.join('\n'), 'src/shop/Till.java': 'package shop;\nclass Till {}\n', 'more/extra.jar': 'jar', 'kits/a.jar': 'jar', 'kits/b.jar': 'jar',
  };
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(root, ...name.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  const at = (...parts) => path.join(root, ...parts), commands = new Map(), errors = [], asked = [], answers = [];
  const snapshot = () => ({ projects: [{ id: 'till', uri: pathToFileURL(root).href, root, name: 'till', tool: 'java', buildOnly: false, natures: [],
    buildFingerprint: 'same', jdk: 'C:\\jdk', compliance: '21', sourceRoots: [{ path: at('src'), name: 'src', scope: 'unspecified', generated: false, unavailable: false }],
    outputRoots: [], libraries: [] }] });
  const vscode = { workspace: { isTrusted: true }, Uri: { file: fsPath => ({ fsPath }) }, window: { async showErrorMessage(message) { errors.push(message); } },
    commands: { registerCommand(name, handler) { commands.set(name, handler); return { dispose() { commands.delete(name); } }; },
      async executeCommand(name, request) { if (name === 'rocketbrain.desktop.createLibraryDialog') { asked.push(request); return answers.shift(); } } } };
  const java = { async requestWorkspaceCommand(name) { return name === 'java.project.getClasspaths' ? { classpaths: [], modulepaths: [] } : { status: true }; } };
  const registration = registerProjectStructure(vscode, { getSnapshot: snapshot, refresh: snapshot, workspaceRoots: () => [root], java, state: { get() {}, async update() {} } });
  t.after(() => registration.dispose());
  const add = (...parts) => commands.get('rocketbrain.java.addAsLibrary')({ resourceUri: { scheme: 'file', fsPath: at(...parts) } });
  return { at, errors, asked, answers, add, text: (...parts) => fs.readFileSync(at(...parts), 'utf8') };
}

test('a JAR file and a folder of JAR files both reach Create Library and are written to the project', async t => {
  const f = fixture(t);
  f.answers.push({ name: 'extra', level: 'project', module: 'till' });
  assert.deepEqual(await f.add('more', 'extra.jar'), { status: 'added', file: f.at('.idea', 'libraries', 'extra.xml') });
  assert.deepEqual(f.errors, []);
  assert.deepEqual(f.asked.map(request => [request.name, request.module]), [['extra', 'till']]);
  assert.match(f.text('.idea', 'libraries', 'extra.xml'), /<root url="jar:\/\/\$PROJECT_DIR\$\/more\/extra\.jar!\/" \/>/u);
  assert.match(f.text('till.iml'), /<orderEntry type="library" name="extra" level="project" \/>/u);
  f.answers.push({ name: 'kits', level: 'module', module: 'till' });
  assert.equal((await f.add('kits')).status, 'added');
  assert.match(f.text('till.iml'), /<orderEntry type="module-library">\n {6}<library name="kits">/u);
  assert.deepEqual(f.errors, []);
  // Cancel writes nothing.
  f.answers.push(undefined);
  const before = f.text('till.iml');
  assert.equal(await f.add('kits', 'a.jar'), undefined);
  assert.equal(f.asked.length, 3);
  assert.equal(f.text('till.iml'), before);
});
