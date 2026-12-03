'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { parseJavaFile } = require('../spring/java');
const { pomFacts } = require('./dependency-builds');
const { inside } = require('./workbench-model');

const MAX_SOURCE_BYTES = 1024 * 1024;
const MAX_METHODS = 40;
const identifier = /^[$_\p{L}][$_\p{L}\p{M}\p{N}]*$/u;
const keywords = new Set('abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while record sealed permits non-sealed var yield true false null'.split(' '));
const digest = text => createHash('sha256').update(text).digest('hex');
const same = (left, right) => process.platform === 'win32'
  ? path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase()
  : path.resolve(left) === path.resolve(right);
const validName = value => typeof value === 'string' && identifier.test(value) && !keywords.has(value);
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_CREATE_TEST_SCOPE' });

function packageParts(value) {
  if (typeof value !== 'string' || value.length > 255) throw fail('Enter a valid destination package.');
  if (!value) return [];
  const parts = value.split('.');
  if (parts.length > 16 || !parts.every(validName)) throw fail('Enter a valid destination package.');
  return parts;
}

function importedMavenProject(projects, moduleRoot, mainRoot, testRoot) {
  return Array.isArray(projects) && projects.some(project =>
    project && !project.buildOnly && project.tool === 'maven' &&
    typeof project.root === 'string' && same(project.root, moduleRoot) &&
    ['main', 'test'].every((scope, index) => project.sourceRoots?.some(root =>
      root && typeof root.path === 'string' && !root.generated && !root.unavailable && root.scope === scope &&
      same(root.path, index === 0 ? mainRoot : testRoot))));
}

async function regularFile(file, label) {
  const stat = await fs.lstat(file).catch(() => null);
  if (!stat?.isFile() || stat.isSymbolicLink() || stat.size > MAX_SOURCE_BYTES)
    throw fail(`Use a regular ${label} no larger than 1 MiB.`);
  return fs.readFile(file, 'utf8');
}

async function prepareTestModel({ workspaceRoot, sourceFile, sourceText, sourceVersion, projects }) {
  if (typeof sourceText !== 'string' || Buffer.byteLength(sourceText) > MAX_SOURCE_BYTES)
    throw fail('Save a Java source file no larger than 1 MiB.');
  const workspace = await fs.realpath(workspaceRoot);
  const source = await fs.realpath(sourceFile);
  if (!inside(workspace, source) || !same(source, sourceFile))
    throw fail('Open a regular Java source inside the current workspace.');
  if (await regularFile(source, 'Java source') !== sourceText)
    throw fail('Save the Java source before creating a test.');
  const relative = path.relative(workspace, source).split(path.sep);
  let sourceIndex = -1;
  for (let index = relative.length - 4; index >= 0; index--) {
    if (relative[index] === 'src' && relative[index + 1] === 'main' && relative[index + 2] === 'java') {
      sourceIndex = index;
      break;
    }
  }
  if (sourceIndex < 0) throw fail('Create Test supports imported Maven main sources.');
  const moduleRoot = path.join(workspace, ...relative.slice(0, sourceIndex));
  const mainRoot = path.join(moduleRoot, 'src', 'main', 'java');
  const testRoot = path.join(moduleRoot, 'src', 'test', 'java');
  if (!importedMavenProject(projects, moduleRoot, mainRoot, testRoot))
    throw fail('Import the Maven project with main and test source roots before creating a test.');
  const testStat = await fs.lstat(testRoot).catch(() => null);
  if (!testStat?.isDirectory() || testStat.isSymbolicLink() ||
      !inside(moduleRoot, await fs.realpath(testRoot)))
    throw fail('Create an ordinary Maven Test Sources Root first.');
  const parsed = parseJavaFile({ text: sourceText });
  if (parsed.issues.length || parsed.types.length !== 1 || parsed.types[0].kind !== 'class')
    throw fail('Create Test supports one unambiguous Java class in a saved file.');
  const type = parsed.types[0];
  if (!validName(type.name) || path.basename(source) !== `${type.name}.java`)
    throw fail('The Java class and source filename must match.');
  const sourcePackage = parsed.packageName || '';
  const sourceParts = packageParts(sourcePackage);
  const actualParts = relative.slice(sourceIndex + 3, -1);
  if (sourceParts.length !== actualParts.length ||
      sourceParts.some((part, index) => part !== actualParts[index]))
    throw fail('The Java package must match the main source directory.');
  const pomPath = path.join(moduleRoot, 'pom.xml');
  const pomText = await regularFile(pomPath, 'Maven POM');
  const pom = pomFacts({ path: pomPath, text: pomText });
  if (!pom.dependencies.some(dependency => dependency.group === 'org.junit.jupiter' &&
      ['junit-jupiter', 'junit-jupiter-api'].includes(dependency.artifact) &&
      dependency.scope === 'test'))
    throw fail('Add a direct JUnit 5 test dependency to this Maven module before creating a test.');
  const methods = (type.methods || []).filter(method => !method.constructor &&
    method.modifiers.includes('public') && validName(method.name));
  if (!methods.length || methods.length > MAX_METHODS ||
      new Set(methods.map(method => method.name)).size !== methods.length)
    throw fail('Create Test supports 1–40 public methods with distinct names.');
  return {
    workspace, source, sourceVersion, sourceHash: digest(sourceText), pomPath, pomHash: digest(pomText),
    moduleRoot, mainRoot, testRoot, sourceClass: type.name, sourcePackage,
    defaultClassName: `${type.name}Test`,
    methods: methods.map(method => ({ id: method.name, label: method.name }))
  };
}

function renderTest(model, selection) {
  const className = selection?.className;
  if (!validName(className) || className.length > 128)
    throw fail('Enter a valid Java test class name.');
  const destinationPackage = selection?.destinationPackage;
  const parts = packageParts(destinationPackage);
  const selected = selection?.methods;
  if (!Array.isArray(selected) || !selected.length || selected.length > model.methods.length ||
      new Set(selected).size !== selected.length ||
      selected.some(id => !model.methods.some(method => method.id === id)))
    throw fail('Choose at least one listed method to test.');
  const names = selected.map(name => 'test' + name[0].toUpperCase() + name.slice(1));
  if (new Set(names).size !== names.length || names.some(name => !validName(name)))
    throw fail('The selected methods need distinct Java test names.');
  const setUp = selection.setUp === true, tearDown = selection.tearDown === true;
  const imports = ['import org.junit.jupiter.api.Test;'];
  if (setUp) imports.push('import org.junit.jupiter.api.BeforeEach;');
  if (tearDown) imports.push('import org.junit.jupiter.api.AfterEach;');
  imports.push('import static org.junit.jupiter.api.Assertions.fail;');
  const members = [];
  if (setUp) members.push('    @BeforeEach\n    void setUp() {\n    }');
  if (tearDown) members.push('    @AfterEach\n    void tearDown() {\n    }');
  for (const name of names)
    members.push(`    @Test\n    void ${name}() {\n        fail("Not yet implemented");\n    }`);
  const content = `${destinationPackage ? `package ${destinationPackage};\n\n` : ''}${imports.join('\n')}\n\nclass ${className} {\n${members.join('\n\n')}\n}\n`;
  const target = path.join(model.testRoot, ...parts, `${className}.java`);
  if (!inside(model.testRoot, target)) throw fail('The test destination must stay in Test Sources Root.');
  return { content, target, destinationPackage, className };
}

async function checkFresh(model, current) {
  if (current.sourceVersion !== model.sourceVersion ||
      typeof current.sourceText !== 'string' || digest(current.sourceText) !== model.sourceHash ||
      await regularFile(model.source, 'Java source') !== current.sourceText ||
      digest(await regularFile(model.pomPath, 'Maven POM')) !== model.pomHash ||
      !importedMavenProject(current.projects, model.moduleRoot, model.mainRoot, model.testRoot))
    throw fail('The Java source or Maven project changed. Open Create Test again.');
  const testStat = await fs.lstat(model.testRoot).catch(() => null);
  if (!testStat?.isDirectory() || testStat.isSymbolicLink() ||
      !same(await fs.realpath(model.testRoot), model.testRoot))
    throw fail('The Test Sources Root changed. Open Create Test again.');
}

async function publishTest(model, selection, current) {
  await checkFresh(model, current);
  const { content, target } = renderTest(model, selection);
  const parts = path.relative(model.testRoot, path.dirname(target)).split(path.sep).filter(Boolean);
  const created = [];
  let folder = model.testRoot, temp, published = false;
  try {
    for (const part of parts) {
      folder = path.join(folder, part);
      try { await fs.mkdir(folder); created.push(folder); }
      catch (error) { if (error.code !== 'EEXIST') throw error; }
      const stat = await fs.lstat(folder);
      if (!stat.isDirectory() || stat.isSymbolicLink() || !inside(model.testRoot, await fs.realpath(folder)))
        throw fail('The destination package contains an unsafe directory.');
    }
    if (!same(await fs.realpath(path.dirname(target)), path.dirname(target)))
      throw fail('The destination package changed. Open Create Test again.');
    temp = path.join(path.dirname(target), `.rocketbrain-test-${randomUUID()}.tmp`);
    await fs.writeFile(temp, content, { flag: 'wx' });
    try { await fs.link(temp, target); }
    catch (error) {
      if (error.code === 'EEXIST') throw fail('A test class already exists at this destination.');
      throw error;
    }
    published = true;
    return { target, content };
  } finally {
    if (temp) await fs.unlink(temp).catch(() => {});
    if (!published) for (const directory of created.reverse())
      await fs.rmdir(directory).catch(() => {});
  }
}

module.exports = { prepareTestModel, renderTest, publishTest };
