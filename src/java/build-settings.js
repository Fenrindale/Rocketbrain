'use strict';

// What Settings | Build, Execution, Deployment | Compiler with its pages Annotation Processors, Excludes and Validation keeps in .idea/compiler.xml, workspace.xml and misc.xml, in the form of
// IntelliJ IDEA 2026.3 (docs/desktop-05870-build-settings.md), and what it means for the Java engine. Without VS Code.

const os = require('node:os');
const path = require('node:path');
const { attribute, componentIn, isOn, optionLine, projectIn, valueIn, withElement, withLines } = require('./compiler-settings');

const PROJECT = 'CompilerConfiguration', WORKSPACE = 'CompilerWorkspaceConfiguration', VALIDATION = 'ExcludeFromValidation', MOST = 2000;
/** The files that the pages write, by what they are called here. */
const FILES = { compiler: 'compiler.xml', workspace: 'workspace.xml', misc: 'misc.xml' };
const PATTERNS = ['java', 'form', 'class', 'groovy', 'scala', 'flex', 'kt', 'clj', 'aj'].map(ending => `!?*.${ending}`), GENERATED = 'generated', GENERATED_TESTS = 'generated_tests', DEFAULT = 'Default';
const EMPTY = '<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n</project>\n';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), slashes = file => file.split(path.sep).join('/'), all = (node, name) => (node?.children ?? []).filter(child => child.name === name).slice(0, MOST);
const keyOf = file => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);

/** A path of a file of the project as the disk has it. One with a macro that nobody here knows stays as it is, and so does a relative one. */
function pathOf(text, root, home = os.homedir()) {
  const known = text.replace(/^\$(PROJECT_DIR|USER_HOME)\$(?=\/|\\|$)/u, (_, name) => slashes(name === 'USER_HOME' ? home : root)); return path.isAbsolute(known) && !known.includes('$') ? path.normalize(known) : known === text ? text : path.normalize(known);
}
/** The same the other way: what stands on another drive has its whole path. */
function macroOf(file, root) {
  if (!path.isAbsolute(file)) return slashes(file); const relative = path.relative(root, file); return path.isAbsolute(relative) ? slashes(file) : `$PROJECT_DIR$${relative ? '/' + slashes(relative) : ''}`;
}
const SCHEME = 'file://', fileIn = (url, root) => url.startsWith(SCHEME) ? pathOf(url.slice(SCHEME.length), root) : undefined;

// ----- Reading

const placesIn = (node, root) => (node?.children ?? []).flatMap(({ name, attributes }) => {
  const file = (name === 'file' || name === 'directory') && fileIn(attributes.url ?? '', root); if (!file) return [];
  return [name === 'file' ? { path: file, isFolder: false, deep: false } : { path: file, isFolder: true, deep: attributes.includeSubdirectories === 'true' }];
}).slice(0, MOST);
const profileIn = ({ attributes, children }, root) => {
  const one = name => children.find(child => child.name === name)?.attributes, way = one('processorPath'), named = name => children.filter(child => child.name === name && child.attributes.name).map(child => child.attributes.name).slice(0, MOST);
  return {
    name: attributes.name ?? '', isDefault: attributes.default === 'true', enabled: attributes.enabled === 'true', procOnly: attributes.procOnly === 'true', main: one('sourceOutputDir')?.name ?? GENERATED, test: one('sourceTestOutputDir')?.name ?? GENERATED_TESTS,
    toRoot: one('outputRelativeToContentRoot')?.value === 'true', fromClasspath: way?.useClasspath !== 'false', asModules: way?.useProcessorModulePath === 'true',
    path: all(children.find(child => child.name === 'processorPath'), 'entry').flatMap(entry => entry.attributes.name ? [pathOf(entry.attributes.name, root)] : []),
    processors: named('processor'), options: children.filter(child => child.name === 'option' && child.attributes.name).map(child => ({ name: child.attributes.name, value: child.attributes.value ?? '' })).slice(0, MOST), modules: named('module'),
  };
};
/** Each name once, and each module in the first profile that names it. */
function onceEach(profiles) {
  const names = new Set(), modules = new Set();
  return profiles.filter(one => !names.has(one.name) && names.add(one.name)).map(one => ({ ...one, modules: one.modules.filter(name => !modules.has(name) && modules.add(name)) }));
}
/** A profile as Add makes it. */
const freshProfile = (name, isDefault = false) => profileIn({ attributes: { name, ...isDefault && { default: 'true' } }, children: [] }, '');

/**
 * What the files say. Without a file, or a part of it, that is what the original starts with; auto is undefined as long as nobody has chosen. told: what the engine has nothing for and the page shows
 * all the same.
 */
function readBuild({ compiler, workspace, misc } = {}, root = '') {
  const of = (text, file, name) => componentIn(text?.trim() ? projectIn(text, file) : undefined, name), own = of(compiler, FILES.compiler, PROJECT), local = of(workspace, FILES.workspace, WORKSPACE), patterns = own?.children.find(child => child.name === 'wildcardResourcePatterns');
  const profiles = all(own?.children.find(child => child.name === 'annotationProcessing'), 'profile').map(node => profileIn(node, root)), first = profiles.find(one => one.isDefault) ?? freshProfile(DEFAULT, true), auto = valueIn(local, 'MAKE_PROJECT_ON_SAVE');
  return {
    clear: isOn(local, 'CLEAR_OUTPUT_DIRECTORY', true), ...auto !== undefined && { auto: auto === 'true' }, patterns: patterns ? all(patterns, 'entry').flatMap(entry => entry.attributes.name ? [entry.attributes.name] : []) : [...PATTERNS],
    excludes: placesIn(own?.children.find(child => child.name === 'excludeFromCompile'), root), validation: placesIn(of(misc, FILES.misc, VALIDATION), root), profiles: onceEach([first, ...profiles.filter(one => one !== first && !one.isDefault && one.name)]),
    told: {
      notNull: own?.children.find(child => child.name === 'addNotNullAssertions')?.attributes.enabled !== 'false', follows: isOn(local, 'REBUILD_ON_DEPENDENCY_CHANGE', true), parallel: { Enabled: 'Yes', Disabled: 'No' }[valueIn(own, 'PARALLEL_COMPILATION_OPTION')] ?? 'Automatic',
      heap: valueIn(own, 'BUILD_PROCESS_HEAP_SIZE') ?? '700', options: valueIn(own, 'BUILD_PROCESS_ADDITIONAL_VM_OPTIONS') ?? '', ownHeap: valueIn(local, 'COMPILER_PROCESS_HEAP_SIZE') ?? '', ownOptions: valueIn(local, 'COMPILER_PROCESS_ADDITIONAL_VM_OPTIONS') ?? '',
    },
  };
}

// ----- Writing

const placeLines = (list, root) => list.map(({ path: file, isFolder, deep }) => `<${isFolder ? 'directory' : 'file'} ${attribute('url', SCHEME + macroOf(file, root))}${isFolder ? ` ${attribute('includeSubdirectories', Boolean(deep))}` : ''} />`);
function profileLines(one, root) {
  const head = `profile${one.isDefault ? ` ${attribute('default', true)}` : ''} ${attribute('name', one.name)}${one.enabled ? ` ${attribute('enabled', true)}` : ''}${one.procOnly ? ` ${attribute('procOnly', true)}` : ''}`, named = (name, value) => `  <${name} ${attribute('name', value)} />`;
  const way = `processorPath ${attribute('useClasspath', one.fromClasspath)}${one.asModules ? ` ${attribute('useProcessorModulePath', true)}` : ''}`;
  const inner = [
    ...one.main === GENERATED ? [] : [named('sourceOutputDir', one.main)], ...one.test === GENERATED_TESTS ? [] : [named('sourceTestOutputDir', one.test)], ...one.toRoot ? [`  <outputRelativeToContentRoot ${attribute('value', true)} />`] : [],
    ...one.options.map(({ name, value }) => `  ${optionLine(name, value)}`), ...one.processors.map(name => named('processor', name)),
    ...one.fromClasspath && !one.path.length && !one.asModules ? [] : one.path.length ? [`  <${way}>`, ...one.path.map(entry => '  ' + named('entry', macroOf(entry, root))), '  </processorPath>'] : [`  <${way} />`],
    ...one.isDefault ? [] : one.modules.map(name => named('module', name)),
  ];
  return inner.length ? [`<${head}>`, ...inner, '</profile>'] : [`<${head} />`];
}
/** The lines of an element as they stand in a file, without the space that all of them begin with. */
function linesOf(text, { start, end }) { const indent = /[ \t]*$/u.exec(text.slice(0, start))[0]; return text.slice(start, end).split(/\r\n|\n|\r/u).map((line, index) => index && line.startsWith(indent) ? line.slice(indent.length) : line); }

/**
 * The texts of the files that have to change for these settings. Only what differs is written, and what is as the original starts with is not written at all. A profile that nobody touched keeps what
 * else stands in it.
 */
function writeBuild(texts, wanted, root) {
  const old = readBuild(texts, root), now = Object.fromEntries(Object.keys(FILES).map(name => [name, texts[name]?.trim() ? texts[name] : EMPTY])), put = (name, ...how) => { now[name] = withElement(now[name], ...how, FILES[name]); };
  if (old.clear !== wanted.clear) put('workspace', WORKSPACE, 'option', 'CLEAR_OUTPUT_DIRECTORY', wanted.clear ? undefined : [optionLine('CLEAR_OUTPUT_DIRECTORY', false)]);
  if (old.auto !== wanted.auto) put('workspace', WORKSPACE, 'option', 'MAKE_PROJECT_ON_SAVE', wanted.auto === undefined ? undefined : [optionLine('MAKE_PROJECT_ON_SAVE', wanted.auto)]);
  if (!same(old.excludes, wanted.excludes)) put('compiler', PROJECT, 'excludeFromCompile', undefined, wanted.excludes.length ? ['<excludeFromCompile>', ...placeLines(wanted.excludes, root).map(line => '  ' + line), '</excludeFromCompile>'] : undefined);
  if (!same(old.patterns, wanted.patterns)) put('compiler', PROJECT, 'wildcardResourcePatterns', undefined, same(wanted.patterns, PATTERNS) ? undefined : wanted.patterns.length ? ['<wildcardResourcePatterns>', ...wanted.patterns.map(name => `  <entry ${attribute('name', name)} />`), '</wildcardResourcePatterns>'] : ['<wildcardResourcePatterns />']);
  if (!same(old.profiles, wanted.profiles)) {
    const nodes = texts.compiler?.trim() ? all(componentIn(projectIn(texts.compiler), PROJECT)?.children.find(child => child.name === 'annotationProcessing'), 'profile') : [];
    const lines = wanted.profiles.flatMap(one => { const node = nodes.find(item => same(profileIn(item, root), one)); return node ? linesOf(texts.compiler, node) : profileLines(one, root); });
    put('compiler', PROJECT, 'annotationProcessing', undefined, same(wanted.profiles, [freshProfile(DEFAULT, true)]) ? undefined : ['<annotationProcessing>', ...lines.map(line => '  ' + line), '</annotationProcessing>']);
  }
  if (!same(old.validation, wanted.validation)) now.misc = withLines(now.misc, VALIDATION, wanted.validation.length ? placeLines(wanted.validation, root) : undefined, FILES.misc);
  return Object.fromEntries(Object.entries(now).filter(([name, text]) => text !== (texts[name]?.trim() ? texts[name] : EMPTY)));
}

/** Settings from a window, or undefined when they are none that these files can hold. */
function checkedBuild(value) {
  const text = (item, most = 4096) => typeof item === 'string' && item.length <= most && !/[\0-\x08\x0b\x0c\x0e-\x1f]/u.test(item), flag = item => typeof item === 'boolean', list = (rows, holds) => Array.isArray(rows) && rows.length <= MOST && rows.every(row => row && holds(row)), named = rows => list(rows, row => text(row));
  const places = rows => list(rows, row => text(row.path) && (path.isAbsolute(row.path) || row.path.startsWith('$')) && flag(row.isFolder) && flag(row.deep)) && new Set(rows.map(row => keyOf(row.path))).size === rows.length, isUsual = one => one.isDefault === true;
  const profile = one => text(one.name, 500) && one.name.trim() && ['isDefault', 'enabled', 'procOnly', 'toRoot', 'fromClasspath', 'asModules'].every(name => flag(one[name])) && isFolderName(one.main) && isFolderName(one.test) && named(one.path) && named(one.processors) && list(one.options, row => text(row.name, 500) && row.name && text(row.value)) && named(one.modules);
  if (!value || !flag(value.clear) || value.auto !== undefined && !flag(value.auto) || !named(value.patterns) || !places(value.excludes) || !places(value.validation) || !list(value.profiles, profile)) return undefined;
  const { profiles } = value, names = profiles.map(one => one.name), modules = profiles.flatMap(one => one.modules); if (profiles.filter(isUsual).length !== 1 || !isUsual(profiles[0]) || new Set(names).size !== names.length || new Set(modules).size !== modules.length) return undefined;
  const placesIn = rows => rows.map(({ path: file, isFolder, deep }) => ({ path: path.normalize(file), isFolder, deep: isFolder && deep }));
  return {
    clear: value.clear, ...value.auto !== undefined && { auto: value.auto }, patterns: [...value.patterns], excludes: placesIn(value.excludes), validation: placesIn(value.validation),
    profiles: profiles.map(one => ({ name: one.name, isDefault: one.isDefault, enabled: one.enabled, procOnly: one.procOnly, main: one.main, test: one.test, toRoot: one.toRoot, fromClasspath: one.fromClasspath, asModules: one.asModules,
      path: [...one.path], processors: [...one.processors], options: one.options.map(row => ({ name: row.name, value: row.value })), modules: one.isDefault ? [] : [...one.modules] })),
  };
}
/** Whether generated sources can go to a folder of this name: one below the place that they are relative to. */
function isFolderName(text) { return typeof text === 'string' && text.length <= 500 && !/[\0-\x1f<>:"|?*]/u.test(text) && !path.isAbsolute(text) && !/^[\\/]/u.test(text) && !text.split(/[\\/]/u).includes('..'); }

// ----- What it means

/** The profile that a module has: the one that names it, or else the default one. */
const profileOf = (state, name) => state.profiles.find(one => !one.isDefault && one.modules.includes(name)) ?? state.profiles[0];

const inside = (folder, file) => { const relative = path.relative(folder, file); return !relative.startsWith('..') && !path.isAbsolute(relative); };
/**
 * What of a source folder is not compiled, as patterns of the engine: those of a .classpath, relative to the folder. A folder without those below it holds back only the files in it: a pattern for
 * everything in it would take the folders as well, and no package has a point in its name.
 */
function patternsFor(folder, excludes) {
  const found = new Set();
  for (const { path: file, isFolder, deep } of excludes) {
    const at = slashes(path.relative(folder, file)), isHere = keyOf(folder) === keyOf(file);
    if (isHere) { if (isFolder) found.add(deep ? '**' : '*.*'); } else if (inside(folder, file)) found.add(!isFolder ? at : deep ? `${at}/` : `${at}/*.*`); else if (isFolder && deep && inside(file, folder)) found.add('**');
  }
  return found.has('**') ? ['**'] : [...found];
}

/**
 * The files that are not copied beside the classes, as the engine takes them, or undefined for what it does by itself. A name without ! says which files are resources; the engine copies all that no
 * pattern holds back, so these are left over, and so are patterns with a folder.
 */
function resourceFilter(patterns) {
  if (same(patterns, PATTERNS)) return { unused: [] }; if (!patterns.length) return { filter: '*', unused: [] };
  const names = [], unused = []; for (const one of patterns) if (/^![^/\\:,]+$/u.test(one)) names.push(one.slice(1)); else unused.push(one);
  return { ...names.length && { filter: names.join(',') }, unused };
}

// One unit of UTF-16 after the other, as Java writes such files.
const escaped = (text, isKey) => String(text).replace(/[\\\t\n\r\f]/gu, sign => ({ '\\': '\\\\', '\t': '\\t', '\n': '\\n', '\r': '\\r', '\f': '\\f' })[sign]).replace(isKey ? /[=:#! ]/gu : /^ |[=:#!]/gu, '\\$&').replace(/[^\x20-\x7e]/g, sign => `\\u${sign.charCodeAt(0).toString(16).padStart(4, '0').toUpperCase()}`);
const APT = 'org.eclipse.jdt.apt.';
/** The two files that the engine reads for the processors of a project. main and test: the folders of the generated sources as the engine calls them; jars: the processor path. */
function processingFiles({ main, test, jars, options }) {
  const pairs = [['aptEnabled', true], ['genSrcDir', main], ['genTestSrcDir', test], ...options.map(({ name, value }) => [`processorOptions/${name}`, value]), ['reconcileEnabled', true]];
  const xml = text => slashes(text).replace(/[&<>"]/gu, sign => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[sign]);
  return {
    factory: ['<factorypath>', ...jars.map(file => `    <factorypathentry kind="EXTJAR" id="${xml(file)}" enabled="true" runInBatchMode="false"/>`), '</factorypath>', ''].join('\n'),
    preferences: ['eclipse.preferences.version=1', ...pairs.map(([name, value]) => `${APT}${escaped(name, true)}=${escaped(value)}`), ''].join('\n'),
  };
}
const NO_PROCESSING = ['eclipse.preferences.version=1', `${APT}aptEnabled=false`, ''].join('\n');

module.exports = { FILES, GENERATED, GENERATED_TESTS, NO_PROCESSING, PATTERNS, checkedBuild, freshProfile, isFolderName, macroOf, pathOf, patternsFor, processingFiles, profileOf, readBuild, resourceFilter, writeBuild };
