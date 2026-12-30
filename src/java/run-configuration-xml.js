'use strict';

const path = require('node:path');
const { SaxesParser } = require('saxes');
const Model = require('./run-configuration-model');

// Run configurations kept as project files: `.run/Name.run.xml`, and the older `.idea/runConfigurations/Name.xml`. The files are
// the ones IntelliJ IDEA writes, so a project opens with the configurations its team already has. What is in a file and is not
// known here stays in it.

const LIMIT = 256 * 1024;
const KINDS = {
  application: ['Application', 'Application'], 'spring-boot': ['SpringBootApplicationConfigurationType', 'Spring Boot'],
  junit: ['JUnit', 'JUnit'], testng: ['TestNG', 'TestNG'], maven: ['MavenRunConfiguration', 'Maven'],
  gradle: ['GradleRunConfiguration', 'Gradle'], jar: ['JarApplication'], remote: ['Remote', 'Remote'],
  compound: ['CompoundRunConfigurationType'], shell: ['ShConfigurationType'], npm: ['js.build_tools.npm'], 'database-script': ['DatabaseScript'],
  http: ['HttpClient.HttpRequestRunConfigurationType', 'HTTP Request']
};
const ONE_REQUEST = 'Run single request', ALL_REQUESTS = 'Run all in file';
const typeOf = kind => Object.keys(KINDS).find(type => KINDS[type][0] === kind);

function parse(source) {
  if (Buffer.byteLength(source) > LIMIT || /<!DOCTYPE|<!ENTITY/iu.test(source)) throw Error('The run configuration file cannot be read.');
  const root = { name: '', attributes: {}, children: [] }, stack = [root], parser = new SaxesParser({ xmlns: false });
  parser.on('error', error => { throw error; });
  parser.on('opentag', tag => {
    const node = { name: tag.name, attributes: { ...tag.attributes }, children: [], text: '' };
    stack.at(-1).children.push(node); stack.push(node);
  });
  const text = value => { if (stack.length > 1) stack.at(-1).text += value; };
  parser.on('text', text); parser.on('cdata', text);
  parser.on('closetag', () => stack.pop());
  parser.write(source.replace(/^﻿/u, '')).close();
  return root.children[0];
}
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\n': '&#10;', '\r': '&#13;', '\t': '&#9;' };
const escape = value => String(value).replace(/[&<>"\n\r\t]/gu, char => ESCAPES[char]);
function write(node, level = 0) {
  const space = '  '.repeat(level), attributes = Object.entries(node.attributes).map(([key, value]) => ` ${key}="${escape(value)}"`).join('');
  const text = node.text?.trim() ? escape(node.text) : '', open = `${space}<${node.name}${attributes}`;
  if (!node.children.length) return text ? `${open}>${text}</${node.name}>` : `${open} />`;
  return `${open}>\n${node.children.map(child => write(child, level + 1)).join('\n')}\n${space}</${node.name}>`;
}

const element = (name, attributes = {}, children = []) => ({ name, attributes, children, text: '' });
const child = (node, name) => node?.children.find(item => item.name === name);
const named = (node, name) => node?.children.find(item => item.name === 'option' && item.attributes.name === name);
const option = (node, name) => named(node, name)?.attributes.value;
const truth = (value, usual = false) => value === undefined ? usual : value === 'true';
const value = (name, text) => element('option', { name, value: String(text) });
function setChild(node, name, next) {
  const at = node.children.findIndex(item => item.name === name);
  if (!next) { if (at >= 0) node.children.splice(at, 1); }
  else if (at >= 0) node.children[at] = next;
  else node.children.push(next);
}
function replaceNamed(node, name, next) {
  const found = named(node, name), at = node.children.indexOf(found);
  if (!next) { if (found) node.children.splice(at, 1); }
  else if (found) node.children[at] = next;
  else node.children.push(next);
}
// A value that is the usual one is not written.
const setOption = (node, name, text, usual = '') => replaceNamed(node, name, String(text) === String(usual) ? undefined : value(name, text));
const always = Symbol('written in any case');
const setAttribute = (node, name, text, usual) => { if (String(text) === String(usual)) delete node.attributes[name]; else node.attributes[name] = String(text); };
const optionList = (node, name) => child(named(node, name), 'list')?.children.map(item => item.attributes.value ?? '') ?? [];
const setList = (node, name, rows) => replaceNamed(node, name, element('option', { name }, [element('list', {}, rows.map(text => element('option', { value: text })))]));
const entries = holder => child(holder, 'map')?.children.filter(item => item.attributes.key).map(item => [item.attributes.key, item.attributes.value ?? '']) ?? [];
const setMap = (node, name, rows) => replaceNamed(node, name, rows.length
  ? element('option', { name }, [element('map', {}, rows.map(([key, text]) => element('entry', { key, value: text })))]) : undefined);

// The folders of the project and of the user are written as names, so that the file is right on another computer.
function folded(text, { root, home }) {
  for (const [name, folder] of [['$PROJECT_DIR$', root], ['$USER_HOME$', home]]) {
    if (!folder || text.length < folder.length) continue;
    const start = text.slice(0, folder.length).replaceAll('\\', '/'), want = folder.replaceAll('\\', '/');
    const same = process.platform === 'win32' ? start.toLowerCase() === want.toLowerCase() : start === want;
    if (same && ['', '/', '\\'].includes(text.charAt(folder.length))) return name + text.slice(folder.length).replaceAll('\\', '/');
  }
  return text;
}
function unfolded(text, { root, home }) {
  const found = /^\$(PROJECT_DIR|USER_HOME)\$(.*)$/su.exec(text ?? ''), folder = found && (found[1] === 'PROJECT_DIR' ? root : home);
  return folder ? found[2] ? path.join(folder, found[2]) : folder : text ?? '';
}

const readEnv = node => Object.fromEntries((child(node, 'envs')?.children ?? []).filter(item => item.name === 'env' && item.attributes.name)
  .map(item => [item.attributes.name, item.attributes.value ?? '']));
const writeEnv = (node, env, empty = false) => setChild(node, 'envs', Object.keys(env).length || empty
  ? element('envs', {}, Object.entries(env).map(([name, text]) => element('env', { name, value: text }))) : undefined);
const SHORTEN = { none: 'NONE', jarmanifest: 'MANIFEST', argfile: 'ARGS_FILE' };
const TEST_KINDS = { package: 'package', class: 'class', method: 'method' };
const back = (table, text) => Object.keys(table).find(key => table[key] === text);
const readModule = node => child(node, 'module')?.attributes.name ?? '';
const writeModule = (node, name) => setChild(node, 'module', name ? element('module', { name }) : undefined);

const readJre = (node, at) => truth(option(node, 'ALTERNATIVE_JRE_PATH_ENABLED')) ? unfolded(option(node, 'ALTERNATIVE_JRE_PATH'), at) : '';
function writeJre(node, jre, at) {
  setOption(node, 'ALTERNATIVE_JRE_PATH', folded(jre, at));
  setOption(node, 'ALTERNATIVE_JRE_PATH_ENABLED', Boolean(jre), false);
}
const readProgram = (node, at) => ({
  vmArgs: option(node, 'VM_PARAMETERS') ?? '', args: option(node, 'PROGRAM_PARAMETERS') ?? '', jre: readJre(node, at),
  workingDirectory: unfolded(option(node, 'WORKING_DIRECTORY'), at), env: readEnv(node), parentEnv: truth(option(node, 'PASS_PARENT_ENVS'), true),
  redirect: truth(option(node, 'REDIRECT_INPUT')), input: unfolded(option(node, 'INPUT_FILE'), at),
  envFiles: optionList(node, 'envFilePaths').map(item => unfolded(item, at))
});
function writeProgram(node, values, at) {
  writeJre(node, values.jre, at);
  setOption(node, 'PROGRAM_PARAMETERS', values.args); setOption(node, 'VM_PARAMETERS', values.vmArgs);
  setOption(node, 'WORKING_DIRECTORY', folded(values.workingDirectory, at)); setOption(node, 'PASS_PARENT_ENVS', values.parentEnv, true);
  setOption(node, 'REDIRECT_INPUT', values.redirect, false); setOption(node, 'INPUT_FILE', folded(values.input, at));
  if (values.envFiles.length || named(node, 'envFilePaths')) setList(node, 'envFilePaths', values.envFiles.map(item => folded(item, at)));
  writeEnv(node, values.env);
}
function readMain(node, at) {
  const classpath = (child(node, 'classpathModifications')?.children ?? []).filter(item => item.attributes.path)
    .map(item => ({ path: unfolded(item.attributes.path, at), ...(item.attributes.exclude === 'true' && { exclude: true }) }));
  return { ...readProgram(node, at), module: readModule(node), shorten: back(SHORTEN, option(node, 'SHORTEN_COMMAND_LINE')) ?? '',
    noModulePath: !truth(option(node, 'USE_MODULE_PATH'), true), classpath, changeClasspath: classpath.length > 0 };
}
function writeMain(node, values, at) {
  writeModule(node, values.module); writeProgram(node, values, at);
  setOption(node, 'SHORTEN_COMMAND_LINE', SHORTEN[values.shorten] ?? ''); setOption(node, 'USE_MODULE_PATH', !values.noModulePath, true);
  setChild(node, 'classpathModifications', values.changeClasspath && values.classpath.length ? element('classpathModifications', {},
    values.classpath.map(item => element('entry', { ...(item.exclude && { exclude: 'true' }), path: folded(item.path, at) }))) : undefined);
}
// The classes a configuration measures; the ones it leaves out say so.
const coverageOf = node => node.children.find(item => item.name === 'extension' && item.attributes.name === 'coverage');
function readCoverage(node) {
  const rows = { coverageInclude: [], coverageExclude: [] };
  for (const item of coverageOf(node)?.children ?? []) {
    const name = item.name === 'pattern' && option(item, 'PATTERN');
    if (name) rows[truth(option(item, 'INCLUDE'), true) ? 'coverageInclude' : 'coverageExclude'].push({ name, enabled: truth(option(item, 'ENABLED'), true) });
  }
  return rows;
}
function writeCoverage(node, { coverageInclude, coverageExclude }) {
  const plain = rows => JSON.stringify(rows.map(({ name, enabled }) => [name, enabled])), before = readCoverage(node);
  if (plain(before.coverageInclude) === plain(coverageInclude) && plain(before.coverageExclude) === plain(coverageExclude)) return;
  const old = coverageOf(node), rows = [...coverageInclude.map(item => [item, true]), ...coverageExclude.map(item => [item, false])].map(([item, include]) =>
    element('pattern', {}, [value('PATTERN', item.name), value('ENABLED', item.enabled), ...include ? [] : [value('INCLUDE', false)]]));
  const kept = old?.children.filter(item => item.name !== 'pattern') ?? [];
  if (old) { if (rows.length || kept.length) old.children = [...rows, ...kept]; else node.children.splice(node.children.indexOf(old), 1); }
  else if (rows.length) node.children.push(element('extension', { name: 'coverage' }, rows));
}
const words = text => { try { return Model.split(text); } catch { return text.split(/\s+/u).filter(Boolean); } };

const tests = type => ({
  read(node, at) {
    const packageName = option(node, 'PACKAGE_NAME') ?? '', kind = (option(node, 'TEST_OBJECT') ?? 'class').toLowerCase();
    return { ...readProgram(node, at), module: readModule(node), packageName, testKind: kind === 'package' && !packageName ? 'all' : back(TEST_KINDS, kind) ?? 'class',
      className: option(node, 'MAIN_CLASS_NAME') ?? '', methodName: (option(node, 'METHOD_NAME') ?? '').replace(/\(.*$/u, ''),
      workingDirectory: unfolded(option(node, 'WORKING_DIRECTORY') ?? '$MODULE_WORKING_DIR$', at), vmArgs: option(node, 'VM_PARAMETERS') ?? '-ea' };
  },
  write(node, values, at) {
    const kind = TEST_KINDS[values.testKind] ?? 'package', named = ['class', 'method'].includes(values.testKind);
    writeModule(node, values.module); writeJre(node, values.jre, at);
    setOption(node, 'PACKAGE_NAME', values.testKind === 'package' ? values.packageName : named ? values.className.split('.').slice(0, -1).join('.') : '');
    setOption(node, 'MAIN_CLASS_NAME', named ? values.className : ''); setOption(node, 'METHOD_NAME', values.testKind === 'method' ? values.methodName : '');
    setOption(node, 'TEST_OBJECT', type === 'testng' ? kind.toUpperCase() : kind, type === 'testng' ? 'CLASS' : always);
    setOption(node, 'VM_PARAMETERS', values.vmArgs, '-ea'); setOption(node, 'WORKING_DIRECTORY', folded(values.workingDirectory, at), '$MODULE_WORKING_DIR$');
    setOption(node, 'PASS_PARENT_ENVS', values.parentEnv, true); writeEnv(node, values.env);
  }
});

const CODECS = {
  application: {
    read: (node, at) => ({ ...readMain(node, at), mainClass: option(node, 'MAIN_CLASS_NAME') ?? '' }),
    write(node, values, at) { setOption(node, 'MAIN_CLASS_NAME', values.mainClass); writeMain(node, values, at); }
  },
  'spring-boot': {
    read: (node, at) => ({ ...readMain(node, at), mainClass: option(node, 'SPRING_BOOT_MAIN_CLASS') ?? '', profiles: option(node, 'ACTIVE_PROFILES') ?? '',
      debugOutput: truth(option(node, 'DEBUG_MODE')), hideBanner: truth(option(node, 'HIDE_BANNER')), noOptimization: !truth(option(node, 'ENABLE_LAUNCH_OPTIMIZATION'), true),
      properties: (child(node, 'additionalParameters')?.children ?? []).map(item => ({ key: option(item, 'name'), value: option(item, 'value') ?? '', enabled: truth(option(item, 'enabled'), true) })) }),
    write(node, values, at) {
      setOption(node, 'SPRING_BOOT_MAIN_CLASS', values.mainClass); writeMain(node, values, at);
      setOption(node, 'ACTIVE_PROFILES', values.profiles); setOption(node, 'DEBUG_MODE', values.debugOutput, false); setOption(node, 'HIDE_BANNER', values.hideBanner, false);
      setOption(node, 'ENABLE_LAUNCH_OPTIMIZATION', !values.noOptimization, true);
      setChild(node, 'additionalParameters', values.properties.length ? element('additionalParameters', {}, values.properties.map(item =>
        element('param', {}, [value('enabled', item.enabled), value('name', item.key), value('value', item.value)]))) : undefined);
    }
  },
  junit: tests('junit'), testng: tests('testng'),
  maven: {
    read(node, at) {
      const settings = child(node, 'MavenSettings'), part = (name, tag) => child(named(settings, name), tag);
      const run = part('myRunnerParameters', 'MavenRunnerParameters'), general = part('myGeneralSettings', 'MavenGeneralSettings'), runner = part('myRunnerSettings', 'MavenRunnerSettings');
      return { command: [...optionList(run, 'goals'), option(run, 'cmdOptions')].filter(Boolean).join(' '), workingDirectory: unfolded(option(run, 'workingDirPath'), at),
        profiles: entries(named(run, 'profilesMap')).map(([key, text]) => text === 'false' ? `-${key}` : key).join(' '), multiModule: unfolded(option(run, 'multimoduleDir'), at),
        offline: truth(option(general, 'workOffline')), nonRecursive: truth(option(general, 'nonRecursive')), stackTraces: truth(option(general, 'printErrorStackTraces')),
        updateSnapshots: truth(option(general, 'alwaysUpdateSnapshots')), userSettings: unfolded(option(general, 'userSettingsFile'), at), localRepository: unfolded(option(general, 'localRepository'), at),
        jre: /^[^#]/u.test(option(runner, 'jreName') ?? '') ? unfolded(option(runner, 'jreName'), at) : '', threads: option(general, 'threads') ?? '', mavenHome: unfolded(option(general, 'mavenHome'), at), skipTests: truth(option(runner, 'skipTests')), vmArgs: option(runner, 'vmOptions') ?? '',
        parentEnv: truth(option(runner, 'passParentEnv'), true), properties: entries(named(runner, 'mavenProperties')).map(([key, text]) => ({ key, value: text })), env: Object.fromEntries(entries(named(runner, 'environmentProperties'))) };
    },
    write(node, values, at) {
      const old = child(node, 'MavenSettings'), keep = (name, tag) => child(named(old, name), tag) ?? element(tag);
      const general = keep('myGeneralSettings', 'MavenGeneralSettings'), runner = keep('myRunnerSettings', 'MavenRunnerSettings'), run = keep('myRunnerParameters', 'MavenRunnerParameters');
      for (const [name, key] of [['workOffline', 'offline'], ['nonRecursive', 'nonRecursive'], ['printErrorStackTraces', 'stackTraces'], ['alwaysUpdateSnapshots', 'updateSnapshots']]) setOption(general, name, values[key], false);
      for (const [name, key] of [['userSettingsFile', 'userSettings'], ['localRepository', 'localRepository'], ['mavenHome', 'mavenHome']]) setOption(general, name, folded(values[key], at));
      setOption(general, 'threads', values.threads); if (values.jre || !/^#/u.test(option(runner, 'jreName') ?? '')) setOption(runner, 'jreName', folded(values.jre, at));
      setOption(runner, 'skipTests', values.skipTests, false); setOption(runner, 'vmOptions', values.vmArgs); setOption(runner, 'passParentEnv', values.parentEnv, true);
      setMap(runner, 'mavenProperties', values.properties.map(item => [item.key, item.value])); setMap(runner, 'environmentProperties', Object.entries(values.env));
      setList(run, 'goals', words(values.command)); setOption(run, 'cmdOptions', ''); setOption(run, 'multimoduleDir', folded(values.multiModule, at)); setOption(run, 'workingDirPath', folded(values.workingDirectory, at));
      setMap(run, 'profilesMap', values.profiles.split(/\s+/u).filter(Boolean).map(item => /^[-!]/u.test(item) ? [item.slice(1), 'false'] : [item, 'true']));
      const holder = (name, inner) => element('option', { name }, inner.children.length ? [inner] : []);
      setChild(node, 'MavenSettings', element('MavenSettings', {}, [holder('myGeneralSettings', general), holder('myRunnerSettings', runner), holder('myRunnerParameters', run)]));
    }
  },
  gradle: {
    read(node, at) {
      const settings = child(node, 'ExternalSystemSettings');
      return { command: [...optionList(settings, 'taskNames'), option(settings, 'scriptParameters')].filter(Boolean).join(' '), workingDirectory: unfolded(option(settings, 'externalProjectPath'), at),
        vmArgs: option(settings, 'vmOptions') ?? '', env: Object.fromEntries(entries(named(settings, 'env'))), parentEnv: truth(option(settings, 'passParentEnvs'), true) };
    },
    write(node, values, at) {
      const settings = child(node, 'ExternalSystemSettings') ?? element('ExternalSystemSettings'), all = words(values.command), first = all.findIndex(word => word.startsWith('-'));
      if (!named(settings, 'executionName')) settings.children.push(element('option', { name: 'executionName' }));
      setOption(settings, 'externalProjectPath', folded(values.workingDirectory, at), always); setOption(settings, 'externalSystemIdString', 'GRADLE');
      setOption(settings, 'scriptParameters', Model.join(first < 0 ? [] : all.slice(first)), always); setList(settings, 'taskDescriptions', []);
      setList(settings, 'taskNames', first < 0 ? all : all.slice(0, first)); setOption(settings, 'vmOptions', values.vmArgs, always);
      setMap(settings, 'env', Object.entries(values.env)); setOption(settings, 'passParentEnvs', values.parentEnv, true); setChild(node, 'ExternalSystemSettings', settings);
    }
  },
  jar: {
    read: (node, at) => ({ ...readProgram(node, at), jar: unfolded(option(node, 'JAR_PATH'), at), module: readModule(node) }),
    write(node, values, at) { setOption(node, 'JAR_PATH', folded(values.jar, at)); writeProgram(node, values, at); writeModule(node, values.module); }
  },
  remote: {
    read: node => ({ host: option(node, 'HOST') || 'localhost', port: option(node, 'PORT') || '5005', module: readModule(node) }),
    write(node, values) {
      const rows = [['USE_SOCKET_TRANSPORT', true], ['SERVER_MODE', false], ['SHMEM_ADDRESS', option(node, 'SHMEM_ADDRESS') ?? ''], ['HOST', values.host], ['PORT', values.port], ['AUTO_RESTART', option(node, 'AUTO_RESTART') ?? false]];
      for (const [name, text] of rows) setOption(node, name, text, always);
      writeModule(node, values.module);
    }
  },
  compound: {
    // The others are named by kind and name; the storage turns them into its own ids.
    read: node => ({ configurations: node.children.filter(item => item.name === 'toRun' && item.attributes.name).map(item => `${typeOf(item.attributes.type) ?? item.attributes.type}:${item.attributes.name}`) }),
    write(node, values, { configurations = [] }) {
      const runs = values.configurations.map(id => configurations.find(row => row.id === id)).filter(Boolean).map(row => element('toRun', { name: row.name, type: KINDS[row.type]?.[0] ?? row.type }));
      node.children = [...runs, ...node.children.filter(item => item.name !== 'toRun')];
    }
  },
  shell: {
    read: (node, at) => ({ scriptKind: truth(option(node, 'EXECUTE_SCRIPT_FILE'), true) ? 'file' : 'text', scriptText: option(node, 'SCRIPT_TEXT') ?? '', script: unfolded(option(node, 'SCRIPT_PATH'), at),
      scriptOptions: option(node, 'SCRIPT_OPTIONS') ?? '', workingDirectory: unfolded(option(node, 'SCRIPT_WORKING_DIRECTORY'), at), interpreter: unfolded(option(node, 'INTERPRETER_PATH'), at),
      interpreterOptions: option(node, 'INTERPRETER_OPTIONS') ?? '', terminal: truth(option(node, 'EXECUTE_IN_TERMINAL'), true), env: readEnv(node) }),
    write(node, values, at) {
      const rows = [['SCRIPT_TEXT', values.scriptText], ['INDEPENDENT_SCRIPT_PATH', true], ['SCRIPT_PATH', folded(values.script, at)], ['SCRIPT_OPTIONS', values.scriptOptions], ['INDEPENDENT_SCRIPT_WORKING_DIRECTORY', true],
        ['SCRIPT_WORKING_DIRECTORY', folded(values.workingDirectory, at)], ['INDEPENDENT_INTERPRETER_PATH', true], ['INTERPRETER_PATH', folded(values.interpreter, at)], ['INTERPRETER_OPTIONS', values.interpreterOptions],
        ['EXECUTE_IN_TERMINAL', values.terminal], ['EXECUTE_SCRIPT_FILE', values.scriptKind === 'file']];
      for (const [name, text] of rows) setOption(node, name, text, always);
      writeEnv(node, values.env, true);
    }
  },
  npm: {
    read(node, at) {
      const text = name => child(node, name)?.attributes.value ?? '', runtime = text('node-interpreter');
      return { packageJson: unfolded(text('package-json'), at), command: text('command') || 'run', scripts: (child(node, 'scripts')?.children ?? []).map(item => item.attributes.value).filter(Boolean).join(' '),
        args: text('arguments'), node: runtime === 'project' ? '' : unfolded(runtime, at), nodeOptions: text('node-options'), manager: unfolded(text('package-manager'), at), env: readEnv(node) };
    },
    write(node, values, at) {
      const set = (name, text) => setChild(node, name, text ? element(name, { value: text }) : undefined), scripts = values.scripts.split(/\s+/u).filter(Boolean);
      set('package-json', folded(values.packageJson, at)); set('command', values.command); setChild(node, 'scripts', scripts.length ? element('scripts', {}, scripts.map(text => element('script', { value: text }))) : undefined);
      set('arguments', values.args); set('node-interpreter', values.node ? folded(values.node, at) : 'project'); set('node-options', values.nodeOptions); set('package-manager', folded(values.manager, at));
      writeEnv(node, values.env, true);
    }
  },
  http: {
    read: ({ attributes: a }, at) => ({ file: unfolded(a.path, at), runType: a.runType === ONE_REQUEST ? 'one' : 'all', request: a.requestIdentifier ?? '', index: a.index ?? '', environment: a.environment ?? '' }),
    write(node, values, at) {
      const one = values.runType === 'one';
      for (const [name, text] of [['environment', values.environment], ['path', folded(values.file, at)], ['index', one ? values.index : ''], ['requestIdentifier', one ? values.request : ''], ['runType', one ? ONE_REQUEST : ALL_REQUESTS]]) setAttribute(node, name, text, '');
    }
  },
  // DataGrip keeps the text in script-text, each file in a script-file, FILE in script-mode for files, and each target in a data-source.
  'database-script': {
    read: (node, at) => ({ scriptMode: child(node, 'script-mode')?.text.trim() === 'FILE' ? 'files' : 'text', scriptText: child(node, 'script-text')?.text ?? '',
      files: node.children.filter(item => item.name === 'script-file' && item.attributes.value).map(item => unfolded(item.attributes.value, at)),
      targets: node.children.filter(item => item.name === 'data-source' && item.attributes.id).map(item => ({ id: item.attributes.id, namespace: item.attributes.namespace })) }),
    write(node, values, at) {
      const own = ['script-text', 'script-file', 'script-mode', 'data-source'], made = (name, text) => ({ ...element(name), text });
      node.children = [...values.scriptText ? [made('script-text', values.scriptText)] : [], ...values.files.map(file => element('script-file', { value: folded(file, at) })),
        ...values.scriptMode === 'files' ? [made('script-mode', 'FILE')] : [],
        ...values.targets.map(target => element('data-source', { id: target.id, ...(target.namespace && { namespace: target.namespace }) })),
        ...node.children.filter(item => !own.includes(item.name))];
    }
  }
};

const STEP_NAMES = { build: 'Make', buildProject: 'MakeProject', buildNoCheck: 'MakeNoErrorCheck', configuration: 'RunConfigurationTask', maven: 'Maven.BeforeRunTask',
  gradle: 'Gradle.BeforeRunTask', npm: 'NpmBeforeRunTask', browser: 'LaunchBrowser.Before.Run', external: 'ToolBeforeRunTask' };
function readSteps(node, at) {
  const steps = [];
  for (const item of child(node, 'method')?.children ?? []) {
    const { attributes: a } = item, kind = back(STEP_NAMES, a.name);
    if (!kind || a.enabled === 'false') continue;
    if (kind === 'configuration') steps.push({ kind, id: `${typeOf(a.run_configuration_type) ?? a.run_configuration_type}:${a.run_configuration_name}` });
    else if (kind === 'maven') steps.push({ kind, workingDirectory: path.dirname(unfolded(a.file, at)), command: a.goal ?? '' });
    else if (kind === 'gradle') steps.push({ kind, workingDirectory: unfolded(a.externalProjectPath, at), command: [a.tasks, a.scriptParameters].filter(Boolean).join(' ') });
    else if (kind === 'npm') steps.push({ kind, packageJson: unfolded(child(item, 'package-json')?.attributes.value, at), command: child(item, 'command')?.attributes.value ?? 'run',
      script: (child(item, 'scripts')?.children ?? []).map(entry => entry.attributes.value).join(' ') });
    else steps.push(kind === 'browser' ? { kind, url: a.url ?? '' } : kind === 'external' ? { kind, tool: a.actionId ?? '' } : { kind });
  }
  return steps;
}
function writeStep(step, at) {
  const name = STEP_NAMES[step.kind], on = { name, enabled: 'true' }, folder = folded(step.workingDirectory ?? '', at);
  if (!name) return undefined;
  if (step.kind === 'configuration') {
    const row = at.configurations?.find(item => item.id === step.id);
    return row && element('option', { ...on, run_configuration_name: row.name, run_configuration_type: KINDS[row.type]?.[0] ?? row.type });
  }
  if (step.kind === 'maven') return element('option', { ...on, file: `${folder}/pom.xml`, goal: step.command ?? '' });
  if (step.kind === 'gradle') return element('option', { ...on, tasks: step.command ?? '', externalProjectPath: folder, vmOptions: '', scriptParameters: '' });
  if (step.kind === 'npm') return element('option', on, [element('package-json', { value: folded(step.packageJson ?? '', at) }), element('command', { value: step.command || 'run' }),
    element('scripts', {}, (step.script ?? '').split(/\s+/u).filter(Boolean).map(text => element('script', { value: text }))), element('node-interpreter', { value: 'project' }), element('envs')]);
  return element('option', step.kind === 'browser' ? { ...on, url: step.url ?? '' } : step.kind === 'external' ? { ...on, actionId: step.tool ?? '' } : on);
}
function writeSteps(node, steps, at) {
  const kept = child(node, 'method')?.children.filter(item => !back(STEP_NAMES, item.attributes.name)) ?? [];
  node.children = [...node.children.filter(item => item.name !== 'method'), element('method', { v: '2' }, [...steps.map(step => writeStep(step, at)).filter(Boolean), ...kept])];
}

// The configurations of a file. `unknown` names those of kinds that are not known here; they stay in the file.
function readFile(source, at) {
  const root = parse(source), nodes = root?.name === 'configuration' ? [root] : root?.children.filter(item => item.name === 'configuration') ?? [], rows = [], unknown = [];
  for (const node of nodes) {
    const { attributes: a } = node, type = typeOf(a.type), output = child(node, 'output_file')?.attributes;
    if (a.default === 'true' || !a.name) continue;
    if (!type) { unknown.push(a.name); continue; }
    const values = Model.shape(type, { ...CODECS[type].read(node, at), ...readCoverage(node), allowMultiple: a.singleton === 'false', showSettings: a.editBeforeRun === 'true',
      activate: a.activateToolWindowBeforeRun !== 'false', focus: a.focusToolWindowBeforeRun === 'true', showStdout: a.show_console_on_std_out === 'true',
      showStderr: a.show_console_on_std_err === 'true', saveOutput: output?.is_save === 'true', outputFile: unfolded(output?.path, at), ...(child(node, 'method') && { steps: readSteps(node, at) }) });
    rows.push({ type, name: a.name, folder: a.folderName ?? '', values });
  }
  return { rows, unknown };
}
function writeFile(row, at, old) {
  let root;
  try { root = old && parse(old); } catch { /* Written anew. */ }
  if (root?.name !== 'component') root = element('component', { name: 'ProjectRunConfigurationManager' });
  let node = root.children.find(item => item.name === 'configuration' && typeOf(item.attributes.type) === row.type);
  if (!node) {
    const [type, factoryName] = KINDS[row.type];
    node = element('configuration', { default: 'false', name: row.name, type, ...(factoryName && { factoryName }) });
    root.children = [node];
  }
  const { values } = row;
  node.attributes.name = row.name;
  for (const [name, text, usual] of [['folderName', row.folder || '', ''], ['singleton', values.allowMultiple ? 'false' : '', ''], ['editBeforeRun', values.showSettings, false], ['activateToolWindowBeforeRun', values.activate, true],
    ['focusToolWindowBeforeRun', values.focus, false], ['show_console_on_std_out', values.showStdout, false], ['show_console_on_std_err', values.showStderr, false]]) setAttribute(node, name, text, usual);
  setChild(node, 'output_file', values.saveOutput || values.outputFile ? element('output_file', { path: folded(values.outputFile, at), is_save: String(values.saveOutput) }) : undefined);
  CODECS[row.type].write(node, values, at); if (values.coverageInclude) writeCoverage(node, values);
  writeSteps(node, values.steps, at);
  return write(root);
}

module.exports = { KINDS, readFile, writeFile };
