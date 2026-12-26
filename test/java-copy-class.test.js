'use strict';

// IntelliJ IDEA mode F5: Copy Class for a Java class and Copy for any other file (0.177.0).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { copiedJavaSource, describeJavaSource, javaIdentifier, javaPackageName, javaPackages, javaSourceRoot, registerJavaCopy, withSiblingImports } =
  require('../src/java/copy-class');

const source = [
  '/* App is the entry point. */',
  'package demo.app;',
  '',
  'import java.util.List;',
  '',
  'public class App {',
  '  private static final String NAME = "App";',
  '  App() {}',
  '  static App create() { return new App(); } // App',
  '  char quote = \'"\';',
  '  String block = """',
  '      App "quoted" App',
  '      """;',
  '  class Inner { App owner; }',
  '}',
  ''].join('\n');

test('Copy Class reads the package and the top-level type, outside comments and strings', () => {
  assert.deepEqual({ ...describeJavaSource(source, 'App'), packageRange: undefined }, { packageName: 'demo.app', packageRange: undefined, hasType: true, type: { kind: 'class', start: source.indexOf('class App') + 6, end: source.indexOf('class App') + 9 } });
  assert.equal(describeJavaSource(source, 'Inner').hasType, false, 'a nested class is not the file\'s class');
  assert.equal(describeJavaSource('// class App\nclass Other {}', 'App').hasType, false);
  assert.equal(describeJavaSource('record Point(int x, int y) {}', 'Point').hasType, true);
  assert.equal(describeJavaSource('public @interface Marker {}', 'Marker').hasType, true);
  assert.equal(javaIdentifier('App2'), true);
  assert.equal(javaIdentifier('class'), false);
  assert.equal(javaIdentifier('2App'), false);
  assert.equal(javaPackageName(''), true);
  assert.equal(javaPackageName('demo.copy'), true);
  assert.equal(javaPackageName('demo..copy'), false);
});

test('the copy renames the class and its own uses, and moves the package declaration', () => {
  const copied = copiedJavaSource(source, { oldName: 'App', newName: 'Copy', newPackage: 'demo.other' });
  assert.match(copied, /^\/\* App is the entry point\. \*\/\npackage demo\.other;\n/);
  assert.match(copied, /public class Copy \{/);
  assert.match(copied, / {2}Copy\(\) \{\}/);
  assert.match(copied, /static Copy create\(\) \{ return new Copy\(\); \} \/\/ App/);
  assert.match(copied, /NAME = "App";/, 'strings keep the old name');
  assert.match(copied, / {6}App "quoted" App/, 'text blocks keep it too');
  assert.match(copied, /class Inner \{ Copy owner; \}/);
  // To the default package and back.
  const plain = copiedJavaSource(source, { oldName: 'App', newName: 'App2', newPackage: '' });
  assert.match(plain, /^\/\* App is the entry point\. \*\/\nimport java\.util\.List;/);
  assert.equal(copiedJavaSource('class A {}\n', { oldName: 'A', newName: 'B', newPackage: 'p' }), 'package p;\n\nclass B {}\n');
});

test('the source root and its packages come from the file\'s folder and package', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-copy-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const java = path.join(root, 'src', 'main', 'java');
  for (const folder of ['demo/app', 'demo/model', 'other', 'not-a-package']) fs.mkdirSync(path.join(java, folder), { recursive: true });
  const file = path.join(java, 'demo', 'app', 'App.java');
  assert.equal(javaSourceRoot(file, 'demo.app'), java);
  assert.equal(javaSourceRoot(file, 'elsewhere'), undefined);
  assert.equal(javaSourceRoot(file, ''), path.dirname(file));
  assert.deepEqual((await javaPackages(java, 'demo.app')).sort(), ['demo', 'demo.app', 'demo.model', 'other'].sort());
  assert.equal((await javaPackages(java, 'demo.app'))[0], 'demo.app', 'the class\'s own package comes first');
});

test('F5 opens Copy Class for a class and writes the renamed copy to the chosen package', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-copy-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const java = path.join(root, 'src', 'main', 'java');
  fs.mkdirSync(path.join(java, 'demo', 'app'), { recursive: true });
  const file = path.join(java, 'demo', 'app', 'App.java');
  fs.writeFileSync(file, source);
  fs.writeFileSync(path.join(root, 'pom.xml'), '<project/>');
  const uri = fsPath => ({ scheme: 'file', fsPath, toString: () => 'file:///' + fsPath.replace(/\\/g, '/') });
  const requests = [], opened = [], errors = [], told = [];
  let respond, command;
  const vscode = {
    workspace: { isTrusted: true, workspaceFolders: [{ uri: uri(root) }], textDocuments: [],
      openTextDocument: async target => ({ uri: target }) },
    window: { activeTextEditor: { document: { uri: uri(file) } }, showTextDocument: async document => opened.push(document.uri.fsPath),
      showErrorMessage: async (message, ...actions) => { errors.push(message); return actions.includes('Reopen Copy Class') && errors.length === 1 ? 'Reopen Copy Class' : undefined; } },
    commands: {
      registerCommand(id, handler) { assert.equal(id, 'rocketbrain.java.copy'); command = handler; return { dispose() {} }; },
      async executeCommand(id, request) { if (id === 'rocketbrain.project.sourceRoots') return [java, path.join(root, 'src', 'test', 'java')]; if (id === 'rocketbrain.localHistory.created') { told.push(...request.map(({ fsPath }) => path.basename(fsPath))); return undefined; } requests.push([id, request]); return respond(request); }
    },
    Uri: { file: uri }
  };
  registerJavaCopy(vscode, { mode: () => 'intellij' });
  respond = (() => {
    const answers = [
      { action: 'ok', checks: [], name: 'App', package: 'demo.app', folder: java, open: true },
      { action: 'ok', checks: [], name: 'Copy', package: 'demo.copied', folder: java, open: true }];
    return () => answers.shift();
  })();
  const result = await command();
  assert.deepEqual(requests.map(([id, request]) => [id, request.heading, request.name.value, request.package.value]), [
    ['rocketbrain.desktop.projectItemDialog', 'Copy class demo.app.App', 'App', 'demo.app'],
    ['rocketbrain.desktop.projectItemDialog', 'Copy class demo.app.App', 'App', 'demo.app']]);
  assert.deepEqual(requests[0][1].package.names, ['demo.app', 'demo']);
  assert.deepEqual(requests[0][1].folder.choices.map(choice => path.relative(root, choice).split(path.sep).join('/')), ['src/main/java', 'src/test/java']);
  assert.deepEqual(errors, ['Copy Class: App.java already exists in demo.app.'], 'the same name in the same package reopens the dialog');
  const target = path.join(java, 'demo', 'copied', 'Copy.java');
  assert.equal(result.fsPath, target);
  assert.match(fs.readFileSync(target, 'utf8'), /package demo\.copied;[\s\S]*public class Copy \{/);
  assert.deepEqual(opened, [target]);

  // Another source root takes the copy with the folders of its package; a directory outside the project does not.
  respond = () => ({ action: 'ok', checks: [], name: 'AppTest', package: 'demo.app', folder: path.join(root, 'src', 'test', 'java'), open: false });
  assert.equal((await command()).fsPath, path.join(root, 'src', 'test', 'java', 'demo', 'app', 'AppTest.java'));
  errors.length = 0; respond = () => ({ action: 'ok', checks: [], name: 'Away', package: 'demo.app', folder: path.join(root, '..', 'elsewhere'), open: false });
  errors.push('earlier'); assert.equal(await command(), undefined); assert.equal(errors.at(-1), 'Copy Class: The directory is outside the project.');
  errors.length = 0;

  // pom.xml opens the Copy dialog with the project's folders.
  vscode.window.activeTextEditor = { document: { uri: uri(path.join(root, 'pom.xml')) } };
  requests.length = 0; opened.length = 0;
  respond = () => ({ action: 'copy', values: { newName: 'pom-copy.xml', directory: root, openInEditor: false } });
  await command();
  assert.equal(requests[0][0], 'rocketbrain.desktop.copyProjectFileDialog');
  assert.equal(requests[0][1].name, 'pom.xml');
  assert.equal(requests[0][1].destinations[0].path, root);
  assert.equal(fs.readFileSync(path.join(root, 'pom-copy.xml'), 'utf8'), '<project/>');
  assert.deepEqual(opened, []);

  assert.deepEqual(told, ['Copy.java', 'AppTest.java', 'pom-copy.xml'], 'Local History names the copies');

  // Cancel writes nothing, and DataGrip mode refuses.
  respond = () => undefined;
  vscode.window.activeTextEditor = { document: { uri: uri(file) } };
  assert.equal(await command(), undefined);
  registerJavaCopy(vscode, { mode: () => 'datagrip' });
  errors.length = 0;
  await command();
  assert.deepEqual(errors, ['Copy: Switch to IntelliJ IDEA mode before copying a class.']);
});

test('a copy in another package imports the classes of the old one that it names', () => {
  const more = { oldPackage: 'demo', newPackage: 'demo.other', newName: 'Copy', siblings: ['Shape', 'Level', 'Box', 'Unused', 'List'] };
  const source = 'package demo.other;\n\nimport java.util.List;\n\npublic class Copy extends Shape {\n  // Unused\n  List<Level> all; String s = "Unused"; int n = tools.Box.SIZE;\n  static class Box {}\n}\n';
  assert.equal(withSiblingImports(source, more), source.replace('import java.util.List;', 'import java.util.List;\nimport demo.Level;\nimport demo.Shape;'));
  assert.equal(withSiblingImports('package demo.other;\r\n\r\nclass Copy { Level a; }\r\n', more), 'package demo.other;\r\n\r\nimport demo.Level;\r\n\r\nclass Copy { Level a; }\r\n');
  for (const text of ['package demo.other;\n\nimport demo.*;\n\nclass Copy { Level a; }\n', 'package demo.other;\n\nclass Copy { int a; }\n']) assert.equal(withSiblingImports(text, more), text);
  assert.equal(withSiblingImports('class Copy { Level a; }\n', { ...more, oldPackage: '', newPackage: 'demo' }), 'class Copy { Level a; }\n', 'nothing can be imported from the default package');
  assert.equal(withSiblingImports('class Copy { Level a; }\n', { ...more, newPackage: '' }), 'import demo.Level;\n\nclass Copy { Level a; }\n');
});
