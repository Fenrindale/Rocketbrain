'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { projectJavaHome } = require('./bundled-engine');
const { createSourceScopes, key, unique, written } = require('./source-scope');
const { splitArguments } = require('./workbench-model');

// Tools > Generate Javadoc… (docs/desktop-03360-java-rows.md): asks for the scope and the options, then lets the javadoc program of the
// project's JDK write the pages. It shows in the Run tool window like any other program.

const COMMAND = 'rocketbrain.java.generateJavadoc', ASK = 'rocketbrain.desktop.codeTools.javadoc', KEPT = 'rocketbrain.java.javadocReference';
const LEVELS = ['public', 'protected', 'package', 'private'], program = process.platform === 'win32' ? 'javadoc.exe' : 'javadoc';
const USUAL = Object.freeze({ tests: true, libraries: false, output: '', level: 'protected', tree: true, bar: true, index: true, split: true, use: false, author: false, version: false, deprecated: true, deprecatedList: true, locale: '', args: '', heap: '', open: true });
const CHARSETS = { utf8: 'UTF-8', utf8bom: 'UTF-8', euckr: 'x-windows-949', cp949: 'x-windows-949', shiftjis: 'Shift_JIS', eucjp: 'EUC-JP', gbk: 'GBK', gb18030: 'GB18030', big5hkscs: 'Big5-HKSCS', cp950: 'x-windows-950', iso88591: 'ISO-8859-1', iso885915: 'ISO-8859-15' };

// One argument as a file of arguments writes it.
const quoted = value => `"${value.replace(/[\\"]/gu, '\\$&')}"`;

/** The answer of the window with every value in its place; what is kept from before may be older or wrong. */
function javadocOptions(value) {
  const given = value && typeof value === 'object' ? value : {};
  return Object.fromEntries(Object.entries(USUAL).map(([name, usual]) => [name, typeof given[name] === typeof usual && (name !== 'level' || LEVELS.includes(given[name])) ? given[name] : usual]));
}

/** The arguments of javadoc: `direct` stand on the command line, `listed` in a file of arguments. files: the sources to document. */
function javadocArguments(options, { files, sources, classpath, charset = 'UTF-8' }) {
  const heap = String(options.heap).trim(), own = splitArguments(options.args ?? ''), listed = [], direct = ['-J-Dfile.encoding=UTF-8', '-J-Dstdout.encoding=UTF-8', '-J-Dstderr.encoding=UTF-8'];
  if (heap) { if (!/^\d{1,6}$/u.test(heap) || !Number(heap)) throw Error('The maximum heap size is a number of megabytes.'); direct.push(`-J-Xmx${Number(heap)}m`); }
  direct.push(...own.filter(item => item.startsWith('-J')));
  // javadoc wants the locale before everything else.
  if (options.locale.trim()) listed.push('-locale', options.locale.trim());
  listed.push(`-${options.level}`, '-encoding', charset, '-charset', 'UTF-8', '-docencoding', 'UTF-8', '-d', options.output);
  for (const [isOn, name] of [[!options.tree, '-notree'], [!options.bar, '-nonavbar'], [!options.index, '-noindex'], [options.index && options.split, '-splitindex'], [options.use, '-use'], [options.author, '-author'], [options.version, '-version'],
    [!options.deprecated, '-nodeprecated'], [options.deprecated && !options.deprecatedList, '-nodeprecatedlist']]) if (isOn) listed.push(name);
  if (sources.length) listed.push('-sourcepath', sources.join(path.delimiter));
  if (classpath.length) listed.push('-classpath', classpath.join(path.delimiter));
  listed.push(...own.filter(item => !item.startsWith('-J')), ...files);
  return { direct, listed };
}

/** The folders of sources, libraries and classes that the documented files need. modules: those with one of the files. */
function javadocPlaces(modules, { tests, libraries }, has = file => fs.existsSync(file)) {
  const near = new Set(modules); for (const item of near) for (const { module } of item.uses) near.add(module);
  const roots = [...near].flatMap(item => item.sources.filter(root => tests || !root.test).map(root => root.path));
  // javadoc takes all code for a part of the module whose description it finds among the sources. Such sources are known by their classes.
  const sources = unique(roots.filter(root => !has(path.join(root, 'module-info.java')))), described = roots.length > sources.length;
  const jars = unique([...near].flatMap(item => item.classpath)), kept = libraries ? jars.filter(jar => /\.jar$/iu.test(jar)).map(jar => jar.replace(/\.jar$/iu, '-sources.jar')).filter(has) : [];
  return { sources: [...sources, ...kept], classpath: unique([...jars, ...described ? [...near].flatMap(item => item.outputs) : []]) };
}

function registerJavadocReference(vscode, { context, java }) {
  const scopes = createSourceScopes(vscode, { java, note: () => undefined }), { describe, fileAt, filesOf, folders, moduleOf, readModules } = scopes, execute = (...args) => vscode.commands.executeCommand(...args);
  let busy = false, disposed = false;

  // The JDK of the first module that has one with javadoc, then that of the project.
  const homeOf = modules => [...modules.map(item => item.system), projectJavaHome(vscode)].find(home => home && fs.existsSync(path.join(home, 'bin', program)));
  async function plan(answer) {
    const options = javadocOptions(answer), target = options.output.trim(); if (!target || !path.isAbsolute(target)) throw Error('Choose an output directory with its whole path.');
    const modules = await readModules(), files = (await filesOf(answer.scope, options.tests, modules)).filter(file => /\.java$/iu.test(file) && !/(?:^|[\\/])module-info\.java$/iu.test(file)).map(written);
    if (!files.length) throw Error('There are no Java sources in this scope.');
    const own = unique(files.map(file => moduleOf(modules, file)?.folder).filter(Boolean)).map(folder => modules.find(item => key(item.folder) === key(folder))), used = own.length ? own : modules;
    const home = homeOf(used); if (!home) throw Error('The JDK of the project has no javadoc. Choose a JDK in Project Structure.');
    const charset = CHARSETS[vscode.workspace.getConfiguration('files', vscode.Uri.file(files[0])).get('encoding', 'utf8')] ?? 'UTF-8';
    return { home, target, options: { ...options, output: target }, ...javadocArguments({ ...options, output: target }, { files, ...javadocPlaces(used, options), charset }) };
  }
  // A folder that isn't there yet is made when the user agrees.
  async function folderReady(target) {
    if (fs.existsSync(target)) { if (!fs.statSync(target).isDirectory()) throw Error(`${target} is a file.`); return true; }
    if (await vscode.window.showWarningMessage('The output directory does not exist.', { modal: true, detail: `${target}\n\nIt is made before the documentation is written.` }, 'Create') !== 'Create') return false;
    await fs.promises.mkdir(target, { recursive: true }); return true;
  }
  async function write(made) {
    const { home, target, options, direct, listed } = made;
    const work = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'rb-javadoc-')), list = path.join(work, 'arguments'); await fs.promises.writeFile(list, listed.map(quoted).join('\n'));
    const root = folders()[0]?.folder ?? target, drop = () => fs.promises.rm(work, { recursive: true, force: true }).catch(() => undefined);
    let run; try { run = await java.runTask({ name: 'Javadoc', args: [path.join(home, 'bin', program), ...direct, `@${list}`], cwd: root, encoding: 'UTF-8', folder: vscode.workspace.workspaceFolders?.[0], window: { icon: 'run' },
      again: () => write(made) }); } catch (error) { await drop(); throw error; }
    const code = await run.finished; await drop(); const first = path.join(target, 'index.html');
    if (code === 0 && options.open && !disposed && fs.existsSync(first)) await vscode.commands.executeCommand('rocketbrain.editor.openInApplication', vscode.Uri.file(first));
    return code;
  }
  async function generate(item, items) {
    if (!vscode.workspace.isTrusted) throw Error('Trust this project before generating its documentation.');
    if (!folders().length) throw Error('Open a project to generate its documentation.');
    if (busy) throw Error('Javadoc is running already.');
    const about = await describe(fileAt(item, items), { changes: false }); let asked = { ...about, ...javadocOptions(context.workspaceState.get(KEPT)) };
    for (;;) {
      const answer = await execute(ASK, asked); if (!answer?.scope || disposed) return undefined; asked = { ...about, ...answer };
      busy = true;
      try {
        const made = await plan(answer); await context.workspaceState.update(KEPT, made.options);
        if (await folderReady(made.target)) return await write(made);
      } catch (error) { await vscode.window.showErrorMessage(`The documentation was not generated. ${error.message}`, { modal: true }); } finally { busy = false; }
      if (disposed) return undefined;
    }
  }
  const command = vscode.commands.registerCommand(COMMAND, (...args) => generate(...args).catch(error => { void vscode.window.showErrorMessage(error.message); }));
  return { dispose() { disposed = true; command.dispose(); } };
}

module.exports = { ASK, COMMAND, javadocArguments, javadocOptions, javadocPlaces, registerJavadocReference };
