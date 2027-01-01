'use strict';

// What Settings | Build, Execution, Deployment | Compiler | Java Compiler keeps in .idea/compiler.xml, in the form of IntelliJ IDEA 2026.3 (docs/desktop-05610-java-compiler.md),
// and what it means for the compiler of the Java engine. Without VS Code.

const { SaxesParser } = require('saxes');

const LONGEST = 1024 * 1024, MOST = 2000;
const COMPILERS = ['Javac', 'Eclipse'], OLDEST = 8, NEWEST = 27;
/** The bytecode versions as the original lists and writes them. */
const LEVELS = [...Array.from({ length: NEWEST - 4 }, (_, index) => String(NEWEST - index)), '1.4', '1.3', '1.2', '1.1'];
const levelOf = value => { const text = String(value ?? '').trim(), old = /^1\.([5-8])$/u.exec(text); return old ? old[1] : LEVELS.includes(text) ? text : ''; };
const numberOf = level => Number(/^1\.(\d)$/u.exec(level)?.[1] ?? level);

// ----- The file

const TAG = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/gu;
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = text => text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/giu, (whole, number, hex, name) => number || hex ? String.fromCodePoint(Number.parseInt(number ?? hex, number ? 10 : 16)) : NAMED[name] ?? whole);
const written = text => String(text).replace(/[&<>"\t\r\n]/gu, sign => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[sign] ?? `&#${sign.charCodeAt(0)};`);

/** The element <project> with where everything in it stands, or an error for a text that is no such file. */
function projectIn(text, file = 'compiler.xml') {
  if (text.length > LONGEST || /<!\s*(?:DOCTYPE|ENTITY)/iu.test(text)) throw Error(`The file .idea/${file} cannot be read.`);
  try { const parser = new SaxesParser(); parser.on('error', error => { throw error; }); parser.write(text).close(); } catch { throw Error(`The file .idea/${file} is not well-formed.`); }
  const top = { children: [] }, stack = [top];
  for (const found of text.matchAll(TAG)) {
    const [whole, closes, name, given, isEmpty] = found, end = found.index + whole.length; if (!name) continue;
    if (closes) { const node = stack.pop(); node.bodyEnd = found.index; node.end = end; continue; }
    const node = { name, isEmpty: Boolean(isEmpty), attributes: Object.fromEntries([...given.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu)].map(([, key, a, b]) => [key, plain(a ?? b)])), children: [], start: found.index, body: end, bodyEnd: end, end };
    stack.at(-1).children.push(node); if (!isEmpty) stack.push(node);
  }
  const project = top.children[0]; if (project?.name !== 'project') throw Error(`The file .idea/${file} is not that of a project.`);
  return project;
}
const componentIn = (project, name) => project?.children.find(node => node.name === 'component' && node.attributes.name === name);
const optionIn = (node, name) => node?.children.find(child => child.name === 'option' && child.attributes.name === name);
const valueIn = (node, name) => optionIn(node, name)?.attributes.value, isOn = (node, name, usual) => { const value = valueIn(node, name); return value === undefined ? usual : value === 'true'; };
const modulesIn = (node, attribute) => (node?.children ?? []).flatMap(child => child.name === 'module' && child.attributes.name ? [{ name: child.attributes.name, [attribute]: child.attributes[attribute] ?? '' }] : []).slice(0, MOST);

const PROJECT = 'CompilerConfiguration', JAVAC = 'JavacSettings', ECLIPSE = 'EclipseCompilerSettings', OVERRIDES = 'ADDITIONAL_OPTIONS_OVERRIDE', LEVEL = 'bytecodeTargetLevel';
const commonOf = node => ({ debug: isOn(node, 'DEBUGGING_INFO', true), deprecation: isOn(node, 'DEPRECATION', true), noWarnings: isOn(node, 'GENERATE_NO_WARNINGS', false), parameters: valueIn(node, 'ADDITIONAL_OPTIONS_STRING') ?? '', overrides: modulesIn(optionIn(node, OVERRIDES), 'options').map(({ name, options }) => ({ name, parameters: options })) });

/** What the file says. Without a file, or a part of it, that is what the original starts with. */
function readCompiler(text) {
  const project = text?.trim() ? projectIn(text) : undefined, own = componentIn(project, PROJECT), levels = own?.children.find(node => node.name === LEVEL), javac = componentIn(project, JAVAC), eclipse = componentIn(project, ECLIPSE);
  return {
    compiler: valueIn(own, 'DEFAULT_COMPILER') || 'Javac', release: isOn(own, 'USE_RELEASE_OPTION', true), level: levelOf(levels?.attributes.target), levels: modulesIn(levels, 'target').map(({ name, target }) => ({ name, level: levelOf(target) })),
    javac: { ownJdk: isOn(javac, 'PREFER_TARGET_JDK_COMPILER', true), ...commonOf(javac) }, eclipse: { proceed: isOn(eclipse, 'PROCEED_ON_ERROR', true), ...commonOf(eclipse) },
  };
}

// Where an element goes among those that are there. The options come first, in the order of the original.
const ORDER = ['CLEAR_OUTPUT_DIRECTORY', 'MAKE_PROJECT_ON_SAVE', 'DEFAULT_COMPILER', 'BUILD_PROCESS_HEAP_SIZE', 'BUILD_PROCESS_ADDITIONAL_VM_OPTIONS', 'PARALLEL_COMPILATION_OPTION', 'USE_RELEASE_OPTION', 'PROCEED_ON_ERROR', 'PREFER_TARGET_JDK_COMPILER', 'DEBUGGING_INFO', 'GENERATE_NO_WARNINGS', 'DEPRECATION', 'ADDITIONAL_OPTIONS_STRING', 'MAXIMUM_HEAP_SIZE', OVERRIDES];
const PARTS = ['addNotNullAssertions', 'excludeFromCompile', 'resourceExtensions', 'wildcardResourcePatterns', 'annotationProcessing', '', LEVEL];
const rankOf = (name, option) => name === 'option' ? ORDER.includes(option) ? ORDER.indexOf(option) : ORDER.length : ORDER.length + 1 + PARTS.indexOf(PARTS.includes(name) ? name : '');

/** The text with another component, which goes before the first one whose name comes after its own. */
function withComponent(text, component, block, project) {
  const eol = /\r\n|\n|\r/u.exec(text)?.[0] ?? '\n', added = `  <component name="${component}">${eol}${block}${eol}  </component>${eol}`;
  if (project.isEmpty) return `${text.slice(0, project.start)}${text.slice(project.start, project.body).replace(/\s*\/>$/u, '>')}${eol}${added}</project>${text.slice(project.end)}`;
  const next = project.children.find(node => node.name === 'component' && node.attributes.name > component), at = next ? next.start - /[ \t]*$/u.exec(text.slice(0, next.start))[0].length : project.bodyEnd - /[ \t]*$/u.exec(text.slice(0, project.bodyEnd))[0].length;
  return text.slice(0, at) + (at && !/[\r\n]$/u.test(text.slice(0, at)) ? eol : '') + added + text.slice(at);
}
/** The text with a component that holds only these lines, or without it. */
function withLines(text, component, lines, file) {
  const project = projectIn(text, file), own = componentIn(project, component), eol = /\r\n|\n|\r/u.exec(text)?.[0] ?? '\n', block = lines?.map(line => '    ' + line).join(eol);
  if (!own) return lines ? withComponent(text, component, block, project) : text; if (!lines) return without(text, own);
  return `${text.slice(0, own.start)}<component name="${component}">${eol}${block}${eol}  </component>${text.slice(own.end)}`;
}
const without = (text, { start, end }) => { let from = start, to = end; while (/[ \t]/u.test(text[from - 1] ?? '')) from--; const rest = /^[ \t]*(?:\r?\n|\r)/u.exec(text.slice(to)); if (rest && /[\r\n]/u.test(text[from - 1] ?? '')) to += rest[0].length; else from = start; return text.slice(0, from) + text.slice(to); };
/** The text with one element of a component as these lines, or without it. A component that has nothing left goes, one that is missing comes in by its name. */
function withElement(text, component, name, option, lines, file) {
  const eol = /\r\n|\n|\r/u.exec(text)?.[0] ?? '\n', project = projectIn(text, file), own = componentIn(project, component), block = depth => lines.map(line => ' '.repeat(depth * 2) + line).join(eol);
  const there = own?.children.find(node => node.name === name && (name !== 'option' || node.attributes.name === option));
  if (!lines) {
    if (!there) return text; if (own.children.length > 1 || text.slice(own.body, own.bodyEnd).replace(text.slice(there.start, there.end), '').trim()) return without(text, there); return without(text, own);
  }
  if (there) return text.slice(0, there.start) + block(2).trimStart() + text.slice(there.end);
  const open = node => text.slice(node.start, node.body).replace(/\s*\/>$/u, '>');
  if (!own) return withComponent(text, component, block(2), project);
  if (own.isEmpty) return `${text.slice(0, own.start)}${open(own)}${eol}${block(2)}${eol}  </component>${text.slice(own.end)}`;
  const rank = rankOf(name, option), before = own.children.filter(node => rankOf(node.name, node.attributes.name) < rank).at(-1), at = before?.end ?? own.body; return text.slice(0, at) + eol + block(2) + text.slice(at);
}

const attribute = (name, value) => `${name}="${written(value)}"`, optionLine = (name, value) => [`<option ${attribute('name', name)} ${attribute('value', value)} />`];
const listed = (head, end, rows) => rows.length ? [`<${head}>`, ...rows.map(row => `  <module ${row} />`), `</${end}>`] : undefined;
/** The text of the file for these settings. Only what differs from the text is written, and what is as the original starts with is not written at all. */
function writeCompiler(text, wanted) {
  let now = text?.trim() ? text : '<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n</project>\n'; const old = readCompiler(text), usual = readCompiler();
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), set = (component, option, before, value, normal) => { if (!same(before, value)) now = withElement(now, component, 'option', option, same(value, normal) ? undefined : optionLine(option, value)); };
  set(PROJECT, 'DEFAULT_COMPILER', old.compiler, wanted.compiler, 'Javac'); set(PROJECT, 'USE_RELEASE_OPTION', old.release, wanted.release, true);
  if (!same([old.level, old.levels], [wanted.level, wanted.levels])) {
    const head = wanted.level ? `${LEVEL} ${attribute('target', wanted.level)}` : LEVEL; now = withElement(now, PROJECT, LEVEL, undefined, listed(head, LEVEL, wanted.levels.map(({ name, level }) => `${attribute('name', name)} ${attribute('target', level)}`)) ?? (wanted.level ? [`<${head} />`] : undefined));
  }
  const common = (component, before, value, normal) => {
    set(component, 'DEBUGGING_INFO', before.debug, value.debug, normal.debug); set(component, 'GENERATE_NO_WARNINGS', before.noWarnings, value.noWarnings, normal.noWarnings); set(component, 'DEPRECATION', before.deprecation, value.deprecation, normal.deprecation); set(component, 'ADDITIONAL_OPTIONS_STRING', before.parameters, value.parameters, '');
    if (!same(before.overrides, value.overrides)) now = withElement(now, component, 'option', OVERRIDES, listed(`option ${attribute('name', OVERRIDES)}`, 'option', value.overrides.map(({ name, parameters }) => `${attribute('name', name)} ${attribute('options', parameters)}`)));
  };
  set(ECLIPSE, 'PROCEED_ON_ERROR', old.eclipse.proceed, wanted.eclipse.proceed, true); common(ECLIPSE, old.eclipse, wanted.eclipse, usual.eclipse); set(JAVAC, 'PREFER_TARGET_JDK_COMPILER', old.javac.ownJdk, wanted.javac.ownJdk, true); common(JAVAC, old.javac, wanted.javac, usual.javac);
  return now;
}

/** Settings from a window, or undefined when they are none that this file can hold. */
function checkedCompiler(value) {
  const text = (item, most) => typeof item === 'string' && item.length <= most && !/[\0-\x08\x0b\x0c\x0e-\x1f]/u.test(item), flag = item => typeof item === 'boolean', level = item => item === '' || LEVELS.includes(item);
  const rows = (list, holds) => Array.isArray(list) && list.length <= MOST && list.every(row => row && text(row.name, 500) && row.name && holds(row)) && new Set(list.map(row => row.name)).size === list.length;
  const common = part => part && flag(part.debug) && flag(part.deprecation) && flag(part.noWarnings) && text(part.parameters, 8192) && rows(part.overrides, row => text(row.parameters, 8192));
  if (!value || !text(value.compiler, 100) || !value.compiler || !flag(value.release) || !level(value.level) || !rows(value.levels, row => level(row.level)) || !common(value.javac) || !flag(value.javac.ownJdk) || !common(value.eclipse) || !flag(value.eclipse.proceed)) return undefined;
  const commonIn = ({ debug, deprecation, noWarnings, parameters, overrides }) => ({ debug, deprecation, noWarnings, parameters, overrides: overrides.map(row => ({ name: row.name, parameters: row.parameters })) });
  return { compiler: value.compiler, release: value.release, level: value.level, levels: value.levels.map(row => ({ name: row.name, level: row.level })), javac: { ownJdk: value.javac.ownJdk, ...commonIn(value.javac) }, eclipse: { proceed: value.eclipse.proceed, ...commonIn(value.eclipse) } };
}

// ----- The parameters

/** The words of a line of parameters. Quotes hold one together that has spaces. */
const wordsOf = text => [...String(text ?? '').matchAll(/(?:[^\s"\\]|\\.?|"(?:[^"\\]|\\.)*"?)+/gu)].map(([word]) => word.replace(/\\(["\\])|"/gu, (_, sign) => sign ?? ''));

/** The kinds of warnings of javac by the numbers of the engine's problems. */
const KINDS = {
  removal: [1400, 1401, 1402, 1403, 1404, 1410, 1411, 1412, 1413, 1414, 1427, 1428, 1431, 1432], deprecation: [5, 73, 103, 133, 412, 1405, 1406, 1407, 1408, 1409, 1425, 1426, 1429, 1430],
  unchecked: [212, 530, 531, 532, 536, 545, 559, 569, 570, 574, 585, 806], rawtypes: [572, 1915], serial: [96], static: [76, 117], finally: [184], cast: [181], fallthrough: [194], empty: [188], varargs: [801, 802], 'dep-ann': [628, 629, 630],
};
// Kinds that javac knows and for which the engine has no problem of its own.
const OTHER_KINDS = ['auxiliaryclass', 'classfile', 'dangling-doc-comments', 'divzero', 'exports', 'identity', 'incubating', 'initialization', 'lossy-conversions', 'missing-explicit-ctor', 'module', 'opens', 'options', 'output-file-clash', 'overloads', 'overrides', 'path', 'preview', 'processing', 'requires-automatic', 'requires-transitive-automatic', 'restricted', 'strictfp', 'synchronization', 'text-blocks', 'this-escape', 'try', 'value-based'];
// Those that -nowarn leaves.
const MANDATORY = ['removal', 'deprecation', 'unchecked'];

const VALUED = new Set(['-d', '-h', '-s', '-cp', '-classpath', '--class-path', '-sourcepath', '--source-path', '-bootclasspath', '--boot-class-path', '-extdirs', '-endorseddirs', '-processor', '-processorpath', '--processor-path', '--processor-module-path', '-encoding', '-source', '--source', '-target', '--target', '--release', '--system', '--upgrade-module-path', '-p', '--module-path', '--module-source-path', '-m', '--module', '--module-version', '--limit-modules', '--add-modules', '--add-exports', '--add-reads', '-Xmaxerrs', '-Xmaxwarns', '-Xstdout', '-profile', '--default-module-for-created-files']);
const SINGLE = /^(?:-verbose|-implicit:(?:none|class)|-proc:(?:none|only|full)|-A[\w.]+(?:=.*)?|-J.+|-Xdoclint(?::.+|\/package:.+)?|-Xpkginfo:(?:always|legacy|nonempty)|-Xplugin:.+|-Xprefer:(?:source|newer)|-Xdiags:(?:compact|verbose)|-XD.+|-Xbootclasspath(?:\/[ap])?:.+|@.+)$/u;

/**
 * What a line of parameters says. lines, vars, source: whether these are written, where the line says so; lint: the words behind -Xlint; unused: what javac knows and the engine has nothing for;
 * unknown: what javac would refuse.
 */
function parametersOf(line, isJavac = true) {
  const words = wordsOf(line), said = { lint: [], unused: [], unknown: [] };
  for (let at = 0; at < words.length; at++) {
    const word = words[at], [, key, value] = /^(--[\w-]+)=(.*)$/su.exec(word) ?? [];
    if (word === '-parameters') said.names = true; else if (word === '-Werror') said.isStrict = true; else if (word === '-nowarn') said.noWarnings = true; else if (word === '-deprecation') said.lint.push('deprecation'); else if (word === '--enable-preview') said.preview = true;
    else if (word === '-g') Object.assign(said, { lines: true, vars: true, source: true }); else if (word === '-g:none') Object.assign(said, { lines: false, vars: false, source: false });
    else if (/^-g:(?:lines|vars|source)(?:,(?:lines|vars|source))*$/u.test(word)) { const parts = word.slice(3).split(','); for (const part of ['lines', 'vars', 'source']) said[part] = parts.includes(part); }
    else if (isJavac && (word === '-Xlint' || word === '-Xlint:all')) said.lint.push('all');
    else if (isJavac && word.startsWith('-Xlint:') && word.slice(7).split(',').every(kind => kind === 'none' || kind === 'all' || KINDS[kind.replace(/^-/u, '')] || OTHER_KINDS.includes(kind.replace(/^-/u, '')))) said.lint.push(...word.slice(7).split(','));
    else if (key && VALUED.has(key)) said.unused.push(value ? word : key); else if (VALUED.has(word)) { said.unused.push(words[at + 1] === undefined ? word : `${word} ${words[++at]}`); }
    else if (SINGLE.test(word) || !isJavac) said.unused.push(word); else said.unknown.push(word);
  }
  return said;
}

/** The kinds of warnings that a build tells: the removal of something of its own accord, as javac does. */
function warningKinds(options, said) {
  const { lint } = said, names = Object.keys(KINDS), on = new Set(lint.includes('all') ? names : lint.includes('none') ? [] : ['removal']);
  if (options.deprecation) on.add('deprecation'); for (const kind of lint) if (KINDS[kind]) on.add(kind); for (const kind of lint) if (kind.startsWith('-')) on.delete(kind.slice(1));
  return options.noWarnings || said.noWarnings ? new Set([...on].filter(kind => MANDATORY.includes(kind))) : on;
}
const kindOf = number => Object.keys(KINDS).find(kind => KINDS[kind].includes(number));
// The check of the engine that finds each kind, and the kinds that the compiler of Eclipse looks for of its own accord.
const CHECK_OF = { removal: 'terminalDeprecation', deprecation: 'deprecation', unchecked: 'uncheckedTypeOperation', rawtypes: 'rawTypeReference', serial: 'missingSerialVersion', static: 'staticAccessReceiver', finally: 'finallyBlockNotCompletingNormally', cast: 'unnecessaryTypeCheck', fallthrough: 'fallthroughCase', empty: 'emptyStatement', varargs: 'varargsArgumentNeedCast', 'dep-ann': 'missingDeprecatedAnnotation' };
const OF_ECLIPSE = ['removal', 'deprecation', 'unchecked', 'rawtypes', 'serial', 'static', 'finally', 'varargs'];
// Two of these checks find something more: a semicolon too many and an instanceof that is always true.
const FOUND = new Set([...Object.values(KINDS).flat(), 180, 183]);

const C = 'org.eclipse.jdt.core.compiler.', TARGET = `${C}codegen.targetPlatform`, COMPLIANCE = `${C}compliance`, DEBUG = { lines: `${C}debug.lineNumber`, vars: `${C}debug.localVariable`, source: `${C}debug.sourceFile` };
/**
 * What the settings mean for a module. isOwn: whether its own rows count; a build file decides them for a module of Maven. settings: for the engine, only what is not as usual; level: the bytecode
 * version, or '' for that of the language; tells(number): whether a build names the warning with this number; isStrict: whether one ends it; said: what the parameters say.
 */
function meaningFor(state, name, { isOwn = true } = {}) {
  const isJavac = state.compiler !== 'Eclipse', options = isJavac ? state.javac : state.eclipse, own = isOwn ? options.overrides.find(row => row.name === name) : undefined, said = parametersOf(own ? own.parameters : options.parameters, isJavac), kinds = warningKinds(options, said), settings = {};
  const level = isOwn ? state.levels.find(row => row.name === name)?.level || state.level : '';
  if (level && numberOf(level) >= OLDEST) settings[TARGET] = level === '8' ? '1.8' : level;
  if (!state.release) settings[`${C}release`] = 'disabled';
  // Without -g a compiler writes the lines and the name of the file, and no names of variables.
  const written_ = { lines: said.lines ?? true, vars: said.vars ?? options.debug, source: said.source ?? true }; for (const part of ['lines', 'vars', 'source']) if (!written_[part]) settings[DEBUG[part]] = 'do not generate';
  if (said.names) settings[`${C}codegen.methodParameters`] = 'generate'; if (said.preview) settings[`${C}problem.enablePreviewFeatures`] = 'enabled';
  const tells = isJavac ? number => kinds.has(kindOf(number)) : number => !options.noWarnings && !said.noWarnings && (kindOf(number) !== 'deprecation' || options.deprecation);
  return { level, settings, said, tells, isStrict: Boolean(said.isStrict) };
}

/** What the engine has to look for so that the builds with these settings can tell it, in any module, as its options. */
function checksFor(states) {
  const kinds = new Set();
  for (const state of states) {
    const isJavac = state.compiler !== 'Eclipse', options = isJavac ? state.javac : state.eclipse;
    for (const { parameters } of [options, ...options.overrides]) {
      const said = parametersOf(parameters, isJavac), own = isJavac ? warningKinds(options, said) : options.noWarnings || said.noWarnings ? [] : OF_ECLIPSE.filter(kind => kind !== 'deprecation' || options.deprecation);
      for (const kind of own) kinds.add(kind);
    }
  }
  return { ...Object.fromEntries([...kinds].map(kind => [`${C}problem.${CHECK_OF[kind]}`, 'warning'])), [`${C}problem.deprecationWhenOverridingDeprecatedMethod`]: 'enabled' };
}

/** Why a module cannot be compiled as it is set, or undefined. language: its language level; jdk: the version of its JDK, if it is known. */
function problemOf(name, { level, said }, { language, jdk } = {}) {
  if (said.unknown.length) return `Unknown compiler parameter${said.unknown.length > 1 ? 's' : ''} for ${name}: ${said.unknown.join(' ')}`;
  if (!level) return undefined; const wanted = numberOf(level);
  if (wanted < OLDEST) return `${name} cannot be compiled for Java ${level}. The oldest bytecode version is ${OLDEST}.`;
  if (language && wanted < language) return `${name} cannot be compiled for Java ${level}, because its language level is ${language}.`;
  if (jdk && wanted > jdk) return `${name} cannot be compiled for Java ${level}, because its JDK is Java ${jdk}.`;
  return undefined;
}

module.exports = { COMPILERS, COMPLIANCE, FOUND, KINDS, LEVELS, TARGET, attribute, checkedCompiler, checksFor, componentIn, isOn, levelOf, meaningFor, numberOf, parametersOf, optionLine, problemOf, projectIn, readCompiler, valueIn, withElement, withLines, wordsOf, writeCompiler };
