'use strict';

// What Create Test writes (docs/desktop-03360-java-rows.md): the libraries it knows and how a module shows that it has one, the text of a
// test class made from the templates of File and Code Templates, and the dependency that Fix puts into a build file. Text only.

const path = require('node:path');
const M = require('./class-members');
const { gradleDependencyEdit, pomDependencyEdit } = require('./build-file-edits');
const { changed, isName } = require('./introduce');
const { BUILTIN } = require('../file-code-templates');

const TEST_CASE = 'junit.framework.TestCase';
// jar: the library as it stands on a class path. prefixed: the names of its tests begin with "test" in the template.
const LIBRARIES = Object.freeze([
  { id: 'Groovy JUnit', off: true },
  { id: 'JUnit3', superclass: TEST_CASE, jar: /^junit-(?:dep-)?[34][.\d]/iu, dependency: ['junit', 'junit', '4.13.2'], prefixed: true },
  { id: 'JUnit4', asserts: 'org.junit.Assert', jar: /^junit-(?:dep-)?4[.\d]/iu, dependency: ['junit', 'junit', '4.13.2'] },
  { id: 'JUnit5', asserts: 'org.junit.jupiter.api.Assertions', jar: /^(?:junit-jupiter-api-5|junit-platform-console-standalone-1)\./iu, dependency: ['org.junit.jupiter', 'junit-jupiter', '5.13.4'] },
  { id: 'JUnit6', templates: 'JUnit5', asserts: 'org.junit.jupiter.api.Assertions', jar: /^(?:junit-jupiter-api|junit-platform-console-standalone)-6\./iu, dependency: ['org.junit.jupiter', 'junit-jupiter', '6.0.3'] },
  { id: 'Spock', off: true },
  { id: 'TestNG', asserts: 'org.testng.Assert', jar: /^testng-\d/iu, dependency: ['org.testng', 'testng', '7.11.0'], prefixed: true }
]);
/** The one to begin with: what was used last when the module has it, else the newest one the module has. */
const PREFERRED = ['JUnit6', 'JUnit5', 'JUnit4', 'TestNG', 'JUnit3'];
const libraryOf = id => LIBRARIES.find(item => item.id === id && !item.off);
const librariesIn = files => new Set(LIBRARIES.filter(item => item.jar && files.some(file => item.jar.test(path.basename(file)))).map(item => item.id));
const firstLibrary = (there, last) => there.has(last) ? last : PREFERRED.find(id => there.has(id)) ?? (libraryOf(last) ? last : 'JUnit5');

/** The class a test is made for: the outer one of the place. */
function subjectAt(file, offset) {
  const list = M.classesOf(file).filter(item => !item.node.parent && item.kind !== '@interface');
  return list.find(item => item.at <= offset && offset <= item.end) ?? list.sort((a, b) => a.at - b.at)[0];
}
/** Its methods that can be called from a test, those that override something behind the others. */
function testedMethods(own) {
  const list = own.members.filter(item => item.kind === 'method' && item.visibility !== 'private');
  return [...list.filter(item => !item.isOverriding), ...list.filter(item => item.isOverriding)];
}

// ----- The text of the class

const template = name => BUILTIN.find(item => item.group === 'code' && item.name === name && item.extension === 'java').text;
const filled = (text, values) => text.replace(/\$\{(\w+)\}/gu, (_, name) => values[name] ?? '').replace(/\{\n[ \t]*\n\}/gu, '{\n}');
const upper = name => name.slice(0, 1).toUpperCase() + name.slice(1);
/** Every class has these: a test with such a name would override them. */
const OF_OBJECT = new Set(['equals', 'hashCode', 'toString', 'getClass', 'clone', 'finalize', 'notify', 'notifyAll', 'wait']);

/** The names of the tests, each once. */
function testNames(library, methods, taken = []) {
  const used = new Set(taken);
  return methods.map(method => {
    const name = library.prefixed ? upper(method) : OF_OBJECT.has(method) ? `test${upper(method)}` : method;
    let next = name; for (let count = 1; used.has(next); count++) next = `${name}${count}`;
    used.add(next); return next;
  });
}
/** A qualified name with type arguments, as it may stand behind extends. */
const isType = text => /^[^<>]+(?:<.+>)?$/u.test(text) && text.replace(/<.*$/u, '').split('.').every(part => isName(part.trim()));

/** The whole file. superclass: a qualified name, or the name of a class of the same package. */
function testClass({ library: id, name, superclass = '', packageName = '', setUp = false, tearDown = false, methods = [], step = '    ', eol = '\n' }) {
  const library = libraryOf(id), family = library.templates ?? id, imports = new Map(), parts = [];
  const role = (what, values) => parts.push(filled(template(`${family} ${what} Method`), { BODY: '', ...values }));
  if (setUp) role('SetUp', { NAME: 'setUp' });
  if (tearDown) role('TearDown', { NAME: 'tearDown' });
  for (const test of testNames(library, methods, ['setUp', 'tearDown'])) role('Test', { NAME: test });
  const inner = parts.map(part => part.split('\n').map(line => line && `    ${line}`).join('\n')).join('\n\n');
  let text = filled(template(`${family} Test Class`), { NAME: name }).replace(/ extends [\w.]+/u, '');
  if (superclass) text = text.replace(/ \{/u, () => ` extends ${superclass} {`);
  if (inner) text = text.replace(/\{\n\}$/u, () => `{\n\n${inner}\n}`);
  // The templates name classes in full; here they are imported, unless their short name means something else.
  const simple = new Map([[name, undefined]]);
  text = text.replace(/(?<![\w.])((?:[\p{Ll}_$][\p{L}\p{N}_$]*\.)+)(\p{Lu}[\p{L}\p{N}_$]*)/gu, (whole, owner, short) => {
    if (simple.has(short) && simple.get(short) !== whole) return whole;
    simple.set(short, whole); if (owner.slice(0, -1) !== packageName) imports.set(whole, { name: whole, isStatic: false }); return short;
  });
  if (library.asserts && superclass !== TEST_CASE) imports.set(library.asserts, { name: `${library.asserts}.*`, isStatic: true });
  text = `${packageName ? `package ${packageName};\n\n` : ''}${text}\n`;
  text = changed(text, M.importEdits(M.source(text), [...imports.values()]));
  if (step !== '    ') text = text.split('\n').map(line => line.replace(/^(?: {4})+/u, blanks => step.repeat(blanks.length / 4))).join('\n');
  return eol === '\n' ? text : text.replaceAll('\n', eol);
}
/** Where the caret goes: into the first method, else behind the head of the class. */
function caretIn(text) {
  const file = M.source(text), [own] = M.classesOf(file), first = own.members.find(item => item.kind === 'method');
  return first?.node.body ? first.node.body.start + 1 : own.node.body.start + 1;
}

// ----- The dependency in the build file

/** The change that gives a module a library, or undefined when its build file names it already or can't be read. */
function dependencyEdit(text, fileName, id) {
  const library = libraryOf(id); if (!library) return undefined;
  const [group, artifact, version] = library.dependency, wanted = { group, artifact, version };
  try { return fileName === 'pom.xml' ? pomDependencyEdit(text, { ...wanted, scope: 'test' }) : /^build\.gradle(?:\.kts)?$/u.test(fileName) ? gradleDependencyEdit(text, wanted, 'testImplementation', fileName.endsWith('.kts')) : undefined; } catch { return undefined; }
}

module.exports = { LIBRARIES, TEST_CASE, caretIn, dependencyEdit, firstLibrary, isType, librariesIn, libraryOf, subjectAt, testClass, testNames, testedMethods };
