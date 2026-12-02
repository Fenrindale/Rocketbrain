'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const test = require('node:test');
const { compactJavaDefinitionHover, signatureParts, sourceDeclaration } = require('../src/java/definition-hover');

class MarkdownString {
  constructor(value = '') { this.value = value; }
  appendText(value) { this.value += value; return this; }
  appendMarkdown(value) { this.value += value; return this; }
  appendCodeblock(value, language) { this.value += `\n\`\`\`${language}\n${value}\n\`\`\``; return this; }
}
class Hover {
  constructor(contents, range) { this.contents = contents; this.range = range; }
}
const vscode = { MarkdownString, Hover };

test('JDT source method hover becomes the class and exact declaration while preserving documentation', async () => {
  const source = path.join(__dirname, 'fixtures', 'java', 'maven', 'src', 'main', 'java',
    'dev', 'rocketbrain', 'Greeter.java');
  const range = { start: { line: 4, character: 12 }, end: { line: 4, character: 17 } };
  const docs = new MarkdownString('Javadoc content');
  const hover = new Hover([
    new MarkdownString('\n```java\nString dev.rocketbrain.Greeter.greet(String name)\n```\n'),
    new MarkdownString(`Source: *[java-smoke](${pathToFileURL(source).href}#4)*`),
    docs
  ], range);
  const compact = await compactJavaDefinitionHover(vscode, hover);
  assert.notEqual(compact, hover);
  assert.equal(compact.range, range);
  assert.match(compact.contents[0].value, /^Greeter\n\n/);
  assert.match(compact.contents[0].value, /public String greet\(String name\)/);
  assert.doesNotMatch(compact.contents[0].value, /Source:/);
  assert.equal(compact.contents[1], docs);
});

test('unrecognized and virtual Java hovers keep their original contents', async () => {
  const plain = new Hover([new MarkdownString('A description')], null);
  assert.equal(await compactJavaDefinitionHover(vscode, plain), plain);
  const virtual = new Hover([
    new MarkdownString('```java\nint a.B.method()\n```'),
    new MarkdownString('Source: *[JDK](jdt://contents/Map.class)*')
  ], null);
  assert.equal(await compactJavaDefinitionHover(vscode, virtual), virtual);
  assert.equal(signatureParts('```java\nint fixture.core.CoreService.answer()\n```').owner, 'CoreService');
});

test('inline class and method declaration yields the method rather than the class', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-hover-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const source = path.join(directory, 'CoreService.java');
  await fs.writeFile(source, 'package fixture.core;\npublic final class CoreService { public static int answer() { return 42; } }\n');
  const declaration = await sourceDeclaration(`${pathToFileURL(source).href}#2`, 'answer');
  assert.equal(declaration, 'public static int answer()');
});
