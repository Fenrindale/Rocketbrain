'use strict';

// New (Alt+Insert, File | New and the project trees' New): the list, the popup that asks for a name and the file, package or
// directory it makes. Recorded from IntelliJ IDEA and DataGrip 2026.3 (orig-idea and orig-dg/new-0292).
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { contained, physicalDirectory, validIdentifier } = require('./java/file-templates');
const { javaIdentifier, javaPackageName, javaPackages } = require('./java/copy-class');
const { codeStyleOf } = require('./java/code-style-vscode');
const { validResourceName, withSqlEnding } = require('./desktop-new-resource');
const { tellCreated } = require('./made-files');
const { BUILTIN, listTemplates, predefinedVariables, renderTemplate, unknownVariables } = require('./file-code-templates');

const COMMANDS = Object.freeze({
  newElement: 'rocketbrain.project.newElement',
  answer: 'rocketbrain.project.newElement.answer',
  destination: 'rocketbrain.project.javaDestination',
  list: 'rocketbrain.project.newItem',
  // The built-in templates, for Settings | Editor | File and Code Templates.
  templates: 'rocketbrain.project.builtinTemplates'
});
const SCRATCH_KEY = 'Ctrl+Alt+Shift+Insert';

// A kind makes its file from a template: template and extension name it on the File and Code Templates page.
const kind = (label, icon, template, extension, options = {}) => Object.freeze({ label, icon, template, extension, ...options });
const javaKinds = [
  kind('Class', 'symbol-class/blue', 'Class', 'java'), kind('Interface', 'symbol-interface/green', 'Interface', 'java'),
  kind('Record', 'symbol-structure/blue', 'Record', 'java'), kind('Enum', 'symbol-enum/violet', 'Enum', 'java'),
  kind('Annotation', 'mention/green', 'AnnotationType', 'java'), kind('Exception', 'zap/amber', 'Exception', 'java')
];
const kotlinKinds = [
  kind('Class', 'symbol-class/blue', 'Kotlin Class', 'kt'), kind('File', 'file-code/violet', 'Kotlin File', 'kt', { anyName: true }),
  kind('Interface', 'symbol-interface/green', 'Kotlin Interface', 'kt'), kind('Data class', 'symbol-structure/blue', 'Kotlin Data Class', 'kt'),
  kind('Enum class', 'symbol-enum/violet', 'Kotlin Enum', 'kt'), kind('Annotation', 'mention/green', 'Kotlin Annotation', 'kt'),
  kind('Kotlin script', 'file-code/violet', 'Kotlin Script', 'kts', { anyName: true }), kind('Object', 'symbol-object/amber', 'Kotlin Object', 'kt')
];
const markdownKinds = [
  kind('Markdown file', 'markdown/blue', 'Markdown File', 'md'), kind('README.md', 'markdown/blue', 'README', 'md', { value: 'README.md' }),
  kind('AGENTS.md', 'markdown/blue', 'AGENTS', 'md', { value: 'AGENTS.md' }), kind('SKILL.md', 'markdown/blue', 'SKILL', 'md', { value: 'SKILL.md' })
];
const apiKinds = [
  kind('OpenAPI 3 (.yaml)', 'symbol-interface/green', 'OpenAPI', 'yaml'), kind('OpenAPI 3 (.json)', 'symbol-interface/green', 'OpenAPI', 'yaml', { json: true }),
  kind('Swagger 2 (.yaml)', 'json/green', 'Swagger', 'yaml'), kind('Swagger 2 (.json)', 'json/green', 'Swagger', 'yaml', { json: true }),
  kind('AsyncAPI 2 (.yaml)', 'git-compare/green', 'AsyncAPI', 'yaml')
];
const single = (label, icon, title, template, extension, options = {}) => ({ label, icon, title, kinds: [kind(label, icon, template, extension)], ...options });
// source: only where Java or Kotlin sources are; directory: only elsewhere. once: the file has one name and is made without asking.
const ELEMENTS = Object.freeze({
  module: { label: 'Module…', icon: 'folder-library', root: true },
  'java-class': { label: 'Java Class', icon: 'symbol-class/blue', title: 'New Java Class', kinds: javaKinds, source: true, types: true, refusal: 'Cannot Create Class' },
  'kotlin-class': { label: 'Kotlin Class/File', icon: 'symbol-class/violet', title: 'New Kotlin Class/File', kinds: kotlinKinds, source: true, types: true, refusal: 'Cannot Create Class' },
  file: { label: 'File', icon: 'file', title: 'New File', plain: true },
  scratch: { label: 'New Scratch File', icon: 'note', shortcut: SCRATCH_KEY },
  package: { label: 'Package', icon: 'package', title: 'New Package', source: true },
  'package-info': { label: 'package-info.java', icon: 'coffee/amber', source: true, once: 'package-info.java', template: 'package-info', extension: 'java' },
  'module-info': { label: 'module-info.java', icon: 'coffee/amber', source: true, once: 'module-info.java', template: 'module-info', extension: 'java' },
  directory: { label: 'Directory', icon: 'folder', title: 'New Directory', directory: true },
  'kotlin-script': { label: 'Kotlin Script', icon: 'file-code/violet', title: 'New Kotlin Script File', directory: true, width: 411,
    kinds: [kind('.main.kts', 'file-code/violet', 'Kotlin Script MainKts', 'main.kts'), kind('.kts', 'file-code/violet', 'Kotlin Script', 'kts')],
    note: 'Runs on its own; libraries are named with @file:DependsOn.' },
  javascript: { label: 'JavaScript File', icon: 'file-code/amber', title: 'New JavaScript File',
    kinds: [kind('JavaScript file', 'file-code/amber', 'JavaScript File', 'js'), kind('JSX file', 'symbol-misc/amber', 'JSX File', 'jsx')] },
  typescript: { label: 'TypeScript File', icon: 'file-code/blue', title: 'New TypeScript File',
    kinds: [kind('TypeScript file', 'file-code/blue', 'TypeScript File', 'ts'), kind('TypeScript JSX file', 'symbol-misc/blue', 'TypeScript JSX File', 'tsx')] },
  html: single('HTML File', 'code/green', 'New HTML File', 'HTML File', 'html'),
  stylesheet: single('Stylesheet', 'symbol-color/blue', 'New Stylesheet', 'CSS File', 'css'),
  dockerfile: { label: 'Dockerfile', icon: 'server-process/blue', once: 'Dockerfile', template: 'Dockerfile', extension: '' },
  'docker-compose': single('Docker Compose File', 'server-process/blue', 'New Docker Compose File', 'Docker Compose', 'yaml', { value: 'docker-compose.yaml' }),
  'http-request': single('HTTP Request', 'globe/blue', 'HTTP Request', 'HTTP Request', 'http'),
  openapi: { label: 'OpenAPI Specification', icon: 'symbol-interface/green', title: 'New API Specification', kinds: apiKinds },
  editorconfig: { label: 'EditorConfig File', icon: 'gear' },
  'resource-bundle': { label: 'Resource Bundle', icon: 'gear' },
  markdown: { label: 'Markdown File', icon: 'markdown/blue', title: 'New Markdown File', kinds: markdownKinds },
  sql: { label: 'SQL File', icon: 'database/blue', title: 'New File', sql: true },
  // The New Data Source window of the workbench, for a database file in the folder (docs/desktop-04100-files-source-in-path.md).
  'data-source-in-path': { label: 'Data Source in Path', icon: 'database' }
});
const JAVA_LIST = ['module', 'java-class', 'kotlin-class', 'file', 'scratch', 'directory', 'kotlin-script', 'package', 'package-info', 'module-info', 'javascript',
  'typescript', 'html', 'stylesheet', 'dockerfile', 'docker-compose', 'http-request', 'openapi', 'editorconfig', 'resource-bundle', 'markdown'];
const DATABASE_LIST = [['sql'], ['file', 'scratch', 'directory', 'markdown'], ['data-source-in-path']];

const localUri = uri => uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment && path.isAbsolute(uri.fsPath);
const same = (a, b) => !path.relative(a, b);
// Windows and the originals write the drive in upper case; Code OSS gives paths a lower-case one.
const shownPath = file => file.replace(/^[a-z]:/u, drive => drive.toUpperCase());
const unused = name => new RegExp(`${name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}$`, 'iu');
class Refused extends Error {}

/** The rows of the New list for a place: in a source root, in another directory, or at the folder of the project. */
function listRows(mode, place) {
  if (mode !== 'java') return DATABASE_LIST.flatMap(group => group.map((id, index) => ({ id, label: ELEMENTS[id].label, icon: ELEMENTS[id].icon,
    ...(ELEMENTS[id].shortcut && { shortcut: ELEMENTS[id].shortcut }), ...(ELEMENTS[id].unavailable && { disabled: true }), ...(!index && { separator: true }) })));
  return JAVA_LIST.filter(id => {
    const item = ELEMENTS[id];
    return (!item.source || place.sourceRoot) && (!item.directory || !place.sourceRoot) && (!item.root || place.projectRoot);
  }).map(id => ({ id, label: ELEMENTS[id].label, icon: ELEMENTS[id].icon, ...(ELEMENTS[id].shortcut && { shortcut: ELEMENTS[id].shortcut }) }));
}

// "sub/inner.txt" and "sub\inner.txt" go into directories that are made on the way.
function pathParts(name) {
  const parts = name.split(/[\\/]+/u).filter(Boolean);
  return parts.length && parts.length <= 32 && parts.every(validResourceName) ? parts : undefined;
}
const yamlAsJson = text => JSON.stringify(require('yaml').parse(text), null, 2) + '\n';
/** A module name from a directory name: letters, digits and dots. */
const moduleName = name => name.split(/[^\p{L}\p{N}_]+/u).filter(Boolean).map(part => /^\d/u.test(part) ? '_' + part : part).join('.') || 'module';

function registerNewElements(context, vscode, { project, projectView, getMode, filesSelection, newModule, copyrightHeader, refreshFiles, otherPlaces = () => ({}), now = () => new Date() }) {
  const execute = (id, ...args) => vscode.commands.executeCommand(id, ...args);
  const subscriptions = [];
  let disposed = false, sequence = 0, pending;
  const database = () => getMode() === 'database';
  const trusted = () => { if (disposed || !vscode.workspace.isTrusted) throw Error('Trust the workspace before creating files.'); };
  // Files has directories attached to a project without a folder, and Scratch Files (src/db/datagrip-files-vscode.js).
  const beside = () => { const { attached = [], scratches } = database() ? otherPlaces() : {}; return [...attached, ...scratches ? [scratches] : []].map(file => ({ uri: vscode.Uri.file(file) })); };
  const folderOf = file => [...vscode.workspace.workspaceFolders || [], ...beside()].filter(folder => localUri(folder.uri) && contained(folder.uri.fsPath, file))
    .sort((a, b) => b.uri.fsPath.length - a.uri.fsPath.length)[0];

  async function sourceRootOf(directory) {
    if (database()) return undefined;
    const roots = await project.availableSourceRoots({ includeFallback: false });
    return roots.map(uri => uri.fsPath).filter(root => path.basename(root).toLowerCase() !== 'resources' && contained(root, directory))
      .sort((a, b) => b.length - a.length)[0];
  }
  const treeItem = () => {
    if (database()) return filesSelection?.();
    const rows = projectView?.selection;
    return Array.isArray(rows) && rows.length === 1 ? rows[0] : projectView?.activeItem;
  };
  const directoryOf = async item => {
    const uri = item?.resourceUri ?? item?.folder;
    if (!localUri(uri) || !folderOf(uri.fsPath)) return undefined;
    // Scratch Files stands in the tree before the first of them is made.
    const stat = await fs.stat(uri.fsPath).catch(() => undefined);
    return stat ? stat.isDirectory() ? uri.fsPath : path.dirname(uri.fsPath) : item.folder?.fsPath;
  };
  const editorDirectory = () => {
    const uri = vscode.window.activeTextEditor?.document.uri;
    return localUri(uri) && folderOf(uri.fsPath) ? path.dirname(uri.fsPath) : undefined;
  };
  /** Where New makes things: the row it was opened on, else the tree or the editor, whichever had the focus last. */
  async function placeOf(item) {
    let directory = item && await directoryOf(item);
    if (!directory) {
      const last = await Promise.resolve().then(() => execute('rocketbrain.desktop.lastPlace')).catch(() => undefined);
      const tree = () => directoryOf(treeItem()), editor = async () => editorDirectory();
      for (const read of last === 'project' || last === 'files' ? [tree, editor] : [editor, tree]) directory ??= await read();
      directory ??= (vscode.workspace.workspaceFolders || []).find(folder => localUri(folder.uri))?.uri.fsPath;
    }
    const folder = directory && folderOf(directory);
    if (!folder) throw Error('Select a directory of the project.');
    if (beside().some(({ uri }) => same(uri.fsPath, folder.uri.fsPath))) await fs.mkdir(folder.uri.fsPath, { recursive: true });
    const sourceRoot = await sourceRootOf(directory);
    const packageName = sourceRoot ? path.relative(sourceRoot, directory).split(path.sep).filter(Boolean).join('.') : '';
    return { directory, folder: folder.uri.fsPath, sourceRoot, packageName, projectRoot: same(directory, folder.uri.fsPath), fromTree: Boolean(item) };
  }

  const templates = () => {
    const settings = vscode.workspace.getConfiguration('rocketbrain'), stored = settings.inspect?.('fileTemplates');
    // Scheme: the IDE's templates or the project's own.
    const scheme = settings.get('fileTemplateScheme', 'Default');
    return listTemplates(scheme === 'Project' ? stored?.workspaceValue : stored?.globalValue, database() ? 'database' : 'java');
  };
  async function contentOf(rows, wanted, names) {
    const template = rows.find(row => row.group === 'files' && row.name === wanted.template && row.extension === wanted.extension);
    if (!template) return { text: '' };
    const includes = rows.filter(row => row.group === 'includes');
    const values = { ...predefinedVariables({ ...names, user: os.userInfo().username, now: now() }), ...names.more };
    const asked = await askVariables(template.name, [template], Object.keys(values), includes);
    if (!asked) return undefined;
    Object.assign(values, asked);
    const made = renderTemplate(template, values, includes);
    // A built-in text already has the usual form; one the user changed is put into the code style of its file type.
    return wanted.json ? { text: yamlAsJson(made.text) } : { ...made, reformat: template.changed === true && template.reformat, isStyled: template.reformat };
  }
  async function ensureDirectories(from, parts) {
    let current = await physicalDirectory(from);
    for (const part of parts) {
      trusted();
      const next = path.join(current, part);
      try { await fs.mkdir(next); } catch (error) { if (error.code !== 'EEXIST') throw error; }
      current = await physicalDirectory(next);
    }
    return current;
  }
  /** Writes one file that was not there before and opens it, with the caret at the template's place. */
  async function make(place, base, parts, content, { open = true, caret, reformat = false } = {}) {
    trusted();
    const root = await physicalDirectory(place.folder);
    if (!contained(root, base)) throw Error('The directory is outside the project.');
    const file = path.join(await ensureDirectories(base, parts.slice(0, -1)), parts.at(-1));
    const eol = vscode.workspace.getConfiguration('files', vscode.Uri.file(file)).get('eol', 'auto');
    const newline = eol === '\r\n' || eol === 'auto' && process.platform === 'win32' ? '\r\n' : '\n';
    try { await fs.writeFile(file, content.text.replace(/\r?\n/gu, newline), { encoding: 'utf8', flag: 'wx' }); }
    catch (error) {
      if (error.code === 'EEXIST') throw new Refused(`'${parts.at(-1)}' is already there.`);
      throw error;
    }
    refresh();
    const uri = vscode.Uri.file(file);
    tellCreated(vscode, [uri]);
    reformat ||= content.isStyled === true && path.extname(file).toLowerCase() === '.java' && Object.keys(codeStyleOf(vscode, { uri, languageId: 'java' })).length > 0;
    if (!open && !reformat) return uri;
    const document = await vscode.workspace.openTextDocument(uri);
    if (!open) { await formatted(document); return uri; }
    const editor = await vscode.window.showTextDocument(document, { preview: false });
    if (content.snippet) {
      await editor.insertSnippet(new vscode.SnippetString(content.snippet), new vscode.Range(new vscode.Position(0, 0), document.positionAt(document.getText().length)));
    } else {
      const found = content.caret ?? (caret ? Math.max(0, content.text.search(caret)) : 0);
      const at = found + (newline === '\r\n' ? content.text.slice(0, found).split('\n').length - 1 : 0);
      const position = document.positionAt(at);
      editor.selection = new vscode.Selection(position, position);
      editor.revealRange?.(new vscode.Range(position, position));
      if (reformat) await formatted(document);
    }
    return uri;
  }
  /** Reformat according to style: the file type's formatter, when one answers in time. */
  async function formatted(document) {
    // The document as the scope, so that the values of its language count; an indent of its own comes before the tab size.
    const settings = vscode.workspace.getConfiguration('editor', document), indent = settings.get('indentSize');
    const options = { tabSize: typeof indent === 'number' ? indent : settings.get('tabSize', 4), insertSpaces: settings.get('insertSpaces', true) };
    let timer;
    const edits = await Promise.race([
      Promise.resolve(execute('vscode.executeFormatDocumentProvider', document.uri, options)).catch(() => undefined),
      new Promise(resolve => { timer = setTimeout(resolve, 3000); })]).finally(() => clearTimeout(timer));
    if (!Array.isArray(edits) || !edits.length || document.isClosed) return;
    const change = new vscode.WorkspaceEdit();
    change.set(document.uri, edits);
    if (await vscode.workspace.applyEdit(change)) await document.save();
  }
  const refresh = () => { project.refresh(); refreshFiles?.(); };
  // The message stands in front of the name popup, or alone once the popup is closed.
  const refuse = (title, detail) => execute('rocketbrain.desktop.refusalDialog', title, detail);
  const exists = file => fs.lstat(file).then(() => true, error => { if (error.code === 'ENOENT') return false; throw error; });

  // ---- What a name typed into the popup comes to. ----
  async function answerPlain(state, name, { sql = false } = {}) {
    const parts = pathParts(name);
    if (!parts) { await refuse('Cannot Create File', `'${name}' cannot be a file name.`); return {}; }
    if (sql) parts.push(withSqlEnding(parts.pop()));
    const file = path.join(state.place.directory, ...parts);
    if (await exists(file)) return { error: `'${parts.at(-1)}' is already there` };
    await make(state.place, state.place.directory, parts, { text: '' });
    return { done: true };
  }
  async function answerDirectory(state, name) {
    const parts = pathParts(name);
    if (!parts) { await refuse('Cannot Create Directory', `'${name}' cannot be a directory name.`); return {}; }
    const directory = path.join(state.place.directory, ...parts);
    if (await exists(directory)) return { error: `'${parts.join(path.sep)}' is already there` };
    trusted();
    await ensureDirectories(state.place.directory, parts);
    await reveal(state, directory);
    return { done: true };
  }
  async function answerPackage(state, name, typing) {
    const parts = name.split('.'), wellFormed = parts.every(validIdentifier);
    const directory = path.join(state.place.sourceRoot, ...parts.map(part => part || '_'));
    const there = parts.every(validResourceName) && await exists(directory);
    if (typing) return there ? { note: `The package '${name}' is already there` } : wellFormed || name.endsWith('.') && parts.slice(0, -1).every(validIdentifier) ? {}
      : { note: 'Java cannot use this as a package name' };
    if (there) return { error: `The package '${name}' is already there` };
    if (!parts.every(validResourceName)) return { error: 'Java cannot use this as a package name' };
    trusted();
    await ensureDirectories(state.place.sourceRoot, parts);
    await reveal(state, directory);
    return { done: true };
  }
  // The destination dialog can outlive a change of module, source root or
  // workspace trust. Resolve the root again for each request, including OK
  // in New Package. The parent must still exist and be a physical directory.
  async function destination({ action, root, parent, name } = {}) {
    trusted();
    if (database()) throw Error('Choose a Java project.');
    const sources = await project.availableSourceRoots({ includeFallback: false });
    const roots = sources.filter(uri => localUri(uri) && folderOf(uri.fsPath) &&
      path.basename(uri.fsPath).toLowerCase() !== 'resources' && !project.folderRole?.(uri.fsPath)?.generated)
      .map(uri => uri.fsPath).sort((a, b) => b.length - a.length);
    if (action === 'classes') {
      const files = await vscode.workspace.findFiles('**/*.java', '**/{node_modules,target,build,out,bin,.git}/**', 5000);
      const names = new Set();
      for (const uri of files) {
        const base = localUri(uri) && roots.find(folder => contained(folder, uri.fsPath));
        if (!base || !uri.fsPath.endsWith('.java')) continue;
        const parts = path.relative(base, uri.fsPath).slice(0, -5).split(path.sep);
        if (parts.every(javaIdentifier)) names.add(parts.join('.'));
      }
      trusted();
      return { names: [...names] };
    }
    const base = typeof root === 'string' && path.isAbsolute(root) && roots.find(folder => same(folder, root));
    if (!base) throw Error('Choose a Java source folder in this project.');
    await physicalDirectory(base);
    if (action === 'packages') {
      const names = await javaPackages(base, '', { limit: 2000 });
      trusted();
      return { names };
    }
    const full = parent ? `${parent}.${name}` : name;
    if (action !== 'create' || !javaPackageName(parent) || typeof name !== 'string' || !name ||
        !javaPackageName(full) || !full.split('.').every(validResourceName)) throw Error('Enter a valid Java package name.');
    const from = await physicalDirectory(path.join(base, ...parent ? parent.split('.') : []));
    trusted();
    return answerPackage({ place: { sourceRoot: from } }, name);
  }
  async function reveal(state, directory) {
    refresh();
    if (state.place.fromTree && !database()) await Promise.resolve(execute('rocketbrain.project.revealUri', vscode.Uri.file(directory), { focus: false })).catch(() => {});
  }
  async function answerTyped(state, wanted, typed) {
    const { item, place } = state, ending = wanted.json ? 'json' : wanted.extension;
    let name = typed, directory = place.directory, parts;
    // README.md and the like are typed with their ending already.
    if (unused(`.${ending}`).test(name) && name.length > ending.length + 1) name = name.slice(0, -ending.length - 1);
    else if (ending === 'yaml' && /\.yml$/iu.test(name)) return answerMade(state, wanted, pathParts(name), name.replace(/\.yml$/iu, ''));
    if (item.types) {
      const segments = name.split(/[./\\]/u);
      if (!segments.slice(0, -1).every(validIdentifier) || !(wanted.anyName ? validResourceName(segments.at(-1)) : validIdentifier(segments.at(-1)))) {
        return { error: 'Java cannot use this as a name' };
      }
      parts = [...segments.slice(0, -1), `${segments.at(-1)}.${ending}`]; name = segments.at(-1);
      directory = place.directory;
    } else {
      parts = pathParts(`${name}.${ending}`);
      if (!parts) { await refuse('Cannot Create File', `'${typed}' cannot be a file name.`); return {}; }
      name = parts.at(-1).slice(0, -ending.length - 1);
    }
    return answerMade(state, wanted, parts, name, directory);
  }
  async function answerMade(state, wanted, parts, name, directory = state.place.directory) {
    if (!parts) { await refuse('Cannot Create File', 'This cannot be a file name.'); return {}; }
    const { item, place } = state, packageName = item.types ? [place.packageName, ...parts.slice(0, -1)].filter(Boolean).join('.') : place.packageName;
    const title = item.refusal ?? 'Cannot Create File';
    if (await exists(path.join(directory, ...parts))) {
      state.refused = () => refuse(title, `'${shownPath(path.join(directory, ...parts))}' is already there.`);
      return { done: true };
    }
    const content = await contentOf(templates(), wanted, { name, fileName: parts.at(-1), packageName, projectName: path.basename(place.folder),
      directory: path.relative(place.folder, path.join(directory, ...parts.slice(0, -1))).split(path.sep).join('/') });
    if (!content) return {};
    await withHeader(content, wanted, { directory: place.sourceRoot ?? directory, name, packageName });
    await make(place, directory, parts, content, { reformat: content.reformat, ...(item.types && !wanted.anyName && { caret: /\{/u }) });
    return { done: true };
  }

  // ---- The user's own templates: the file and the files of its child templates, each of which can name its file and path. ----
  const projectValues = place => ({ projectName: path.basename(place.folder), user: os.userInfo().username, now: now() });
  /** Asks for the variables nothing gives a value to, in one form for all the files. */
  async function askVariables(title, sources, known, includes) {
    const asked = [...new Set(sources.flatMap(source => unknownVariables(source, known, includes)))].slice(0, 20);
    if (!asked.length) return {};
    const form = await execute('rocketbrain.desktop.promptForm', { title, singleColumn: true,
      fields: asked.map((name, index) => ({ name: `value${index}`, label: name, type: 'text', value: '', maxLength: 512 })) });
    return form && Object.fromEntries(asked.map((name, index) => [name, String(form[`value${index}`] ?? '')]));
  }
  // A name is asked for when a file has none of its own, or when a text or a file name uses the name typed there.
  function needsName(files, includes) {
    const known = Object.keys(predefinedVariables()).filter(name => name !== 'NAME' && name !== 'FILE_NAME');
    return files.some(file => !file.fileName || unknownVariables({ text: file.fileName }, known).some(name => name === 'NAME' || name === 'FILE_NAME') ||
      unknownVariables(file, known, includes).includes('NAME'));
  }
  async function makeOwn(place, files, typed) {
    const template = files[0], includes = templates().filter(row => row.group === 'includes'), title = 'Cannot Create File';
    let base = place.directory, name = '';
    if (typed !== undefined) {
      const ending = !template.fileName && template.extension;
      const parts = pathParts(ending && typed.length > ending.length + 1 && unused(`.${ending}`).test(typed) ? typed.slice(0, -ending.length - 1) : typed);
      if (!parts) { await refuse(title, `'${typed}' cannot be a file name.`); return {}; }
      name = parts.at(-1); base = path.join(base, ...parts.slice(0, -1));
    }
    const asked = await askVariables(template.name, files.flatMap(file => [{ text: file.fileName }, file]), Object.keys(predefinedVariables()), includes);
    if (!asked) return {};
    const plan = [];
    for (const file of files) {
      const pattern = file.fileName ? renderTemplate({ text: file.fileName }, { ...predefinedVariables({ ...projectValues(place), name, fileName: name, packageName: place.packageName }), ...asked }).text.trim() : name;
      const segments = (file.extension ? `${pattern}.${file.extension}` : pattern).split(/[\\/]+/u).filter(part => part && part !== '.');
      // "../Name" goes one directory up, as far as the project goes.
      let directory = base;
      while (segments[0] === '..') { segments.shift(); directory = path.dirname(directory); }
      const parts = segments.length <= 32 && pathParts(segments.join('/')), target = parts && path.join(directory, ...parts);
      if (!pattern || !target || !contained(place.folder, target)) { await refuse(title, `'${segments.join('/')}' cannot be a file name here.`); return {}; }
      if (plan.some(item => same(item.target, target)) || await exists(target)) return { refused: () => refuse(title, `'${target}' is already there.`) };
      plan.push({ file, directory, parts, target });
    }
    for (const { file, directory, parts, target } of [...plan.slice(1), plan[0]]) {
      const own = path.dirname(target), packageName = place.sourceRoot && contained(place.sourceRoot, own) ? path.relative(place.sourceRoot, own).split(path.sep).filter(Boolean).join('.') : place.packageName;
      const content = renderTemplate(file, { ...predefinedVariables({ ...projectValues(place), name: name || path.parse(parts.at(-1)).name, fileName: parts.at(-1), packageName,
        directory: path.relative(place.folder, own).split(path.sep).join('/') }), ...asked }, includes);
      await withHeader(content, file, { directory: place.sourceRoot ?? own, name: path.parse(parts.at(-1)).name, packageName });
      await make(place, directory, parts, content, { open: file === template, reformat: file.reformat });
    }
    return { done: true };
  }
  async function withHeader(content, template, owner) {
    const header = template.extension === 'java' ? await copyrightHeader?.(owner) : '';
    if (!header) return;
    content.text = header + content.text;
    if (content.snippet) content.snippet = header.replace(/[\\$}]/gu, '\\$&') + content.snippet;
    if (content.caret !== undefined) content.caret += header.length;
  }
  async function answer(request) {
    const state = pending;
    if (!state || request?.token !== state.token || typeof request.name !== 'string' || request.name.length > 1024) return { error: 'Open New again.' };
    trusted();
    const { item } = state, name = request.name.trim();
    if (!name) return {};
    if (item === ELEMENTS.package) return answerPackage(state, name, request.typing === true);
    if (request.typing) return {};
    if (item === ELEMENTS.directory) return answerDirectory(state, name);
    if (item.plain || item.sql) return answerPlain(state, name, { sql: item.sql === true });
    const wanted = (item.kinds ?? [])[Number.isSafeInteger(request.kind) ? request.kind : 0];
    if (!wanted) return { error: 'Open New again.' };
    if (wanted.files) {
      const made = await makeOwn(state.place, wanted.files, name);
      if (made.refused) { state.refused = made.refused; return { done: true }; }
      return made;
    }
    return answerTyped(state, wanted, name);
  }

  // ---- Files with one name, and the two dialogs. ----
  async function makeOnce(place, item) {
    const name = item.once, atRoot = name === 'module-info.java', directory = atRoot ? place.sourceRoot : place.directory;
    if (await exists(path.join(directory, name))) return refuse('Cannot Create File', `'${path.join(directory, name)}' is already there.`);
    if (name === 'package-info.java' && !place.packageName) return refuse('Cannot Create File', 'package-info.java belongs to a package. Select one first.');
    const more = atRoot ? { MODULE_NAME: moduleName(path.basename(moduleDirectory(place))) } : {};
    const content = await contentOf(templates(), item, { name: path.parse(name).name, fileName: name, packageName: place.packageName,
      projectName: path.basename(place.folder), directory: path.relative(place.folder, directory).split(path.sep).join('/'), more });
    return content && make(place, directory, [name], content);
  }
  // src/main/java belongs to the directory above src.
  const moduleDirectory = place => {
    const found = /^(.*)[\\/]src[\\/][^\\/]+[\\/][^\\/]+$/u.exec(place.sourceRoot ?? '');
    return found && contained(place.folder, found[1]) ? found[1] : place.folder;
  };
  async function makeEditorConfig(place) {
    const file = path.join(place.directory, '.editorconfig');
    const chosen = await execute('rocketbrain.desktop.newEditorConfigDialog');
    if (!chosen) return undefined;
    if (await exists(file)) return refuse('Cannot Create File', `'${file}' is already there.`);
    const settings = vscode.workspace.getConfiguration(undefined, vscode.Uri.file(file)), eol = settings.get('files.eol', 'auto');
    const tab = settings.get('editor.tabSize', 4), indent = settings.get('editor.indentSize', 'tabSize');
    const lines = [...chosen.root ? ['root = true', ''] : [], ...chosen.standard ? ['[*]', `charset = ${settings.get('files.encoding', 'utf8') === 'utf8bom' ? 'utf-8-bom' : 'utf-8'}`,
      `end_of_line = ${eol === '\n' || eol === 'auto' && process.platform !== 'win32' ? 'lf' : 'crlf'}`, `indent_size = ${indent === 'tabSize' ? tab : indent}`,
      `indent_style = ${settings.get('editor.insertSpaces', true) ? 'space' : 'tab'}`, `insert_final_newline = ${settings.get('files.insertFinalNewline', false)}`,
      `tab_width = ${tab}`, `trim_trailing_whitespace = ${settings.get('files.trimTrailingWhitespace', false) && settings.get('rocketbrain.editor.trailingSpacesLines') === 'all'}`, ''] : []];
    return make(place, place.directory, ['.editorconfig'], { text: lines.join('\n') });
  }
  async function projectLocales() {
    const files = await vscode.workspace.findFiles('**/*_*.{properties,xml}', '**/{node_modules,target,build,out,dist,.git,.idea}/**', 2000);
    const languages = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });
    const found = files.map(uri => /_(([a-z]{2,3})(?:_[A-Z][a-z]{3})?(?:_(?:[A-Z]{2}|\d{3}))?)\.(?:properties|xml)$/u.exec(uri.path)).filter(match => match && languages.of(match[2]));
    return [...new Set(found.map(match => match[1]))].sort();
  }
  async function makeResourceBundle(place) {
    const bundle = await execute('rocketbrain.desktop.newResourceBundleDialog', { locales: await projectLocales() });
    if (!bundle) return undefined;
    const extension = bundle.xml ? 'xml' : 'properties', rows = templates();
    if (!validResourceName(`${bundle.name}.${extension}`)) return refuse('Cannot Create File', `'${bundle.name}' cannot be a file name.`);
    const names = bundle.locales.slice(0, 200).map(locale => `${bundle.name}${locale ? '_' + locale : ''}.${extension}`).filter(validResourceName);
    for (const name of names) if (await exists(path.join(place.directory, name))) return refuse('Cannot Create File', `'${path.join(place.directory, name)}' is already there.`);
    for (const [index, name] of names.entries()) {
      const content = bundle.xml ? await contentOf(rows, { template: 'XML Properties File', extension: 'xml' }, { name: bundle.name, fileName: name }) : { text: '' };
      await make(place, place.directory, [name], content ?? { text: '' }, { open: !index });
    }
    return undefined;
  }

  // New Directory offers the source directories a Maven or Gradle module does not have yet.
  async function missingSources(place) {
    if (database()) return undefined;
    let module = place.directory;
    const build = async directory => (await Promise.all(['pom.xml', 'build.gradle', 'build.gradle.kts'].map(name => exists(path.join(directory, name)))));
    let found = await build(module);
    while (!found.some(Boolean) && !same(module, place.folder) && contained(place.folder, path.dirname(module))) { module = path.dirname(module); found = await build(module); }
    if (!found.some(Boolean)) return undefined;
    const names = [];
    for (const name of ['src/main/java', 'src/main/resources', 'src/test/java', 'src/test/resources']) {
      const directory = path.join(module, ...name.split('/'));
      if (contained(place.directory, directory) && !same(place.directory, directory) && !await exists(directory)) names.push(path.relative(place.directory, directory));
    }
    return names.length ? { heading: `${found[0] ? 'Maven' : 'Gradle'} source directories`, kinds: names.map(name => ({ label: name, value: name, icon: 'folder/green' })) } : undefined;
  }

  async function create(id, treeRow) {
    const item = Object.hasOwn(ELEMENTS, id) ? ELEMENTS[id] : undefined, own = /^template:(.+)$/u.exec(id ?? '')?.[1];
    if (id === 'scratch') return execute('rocketbrain.editor.scratchFile');
    if (id === 'data-source-in-path') return execute('rocketbrain.desktop.newSourceInPath');
    trusted();
    const place = await placeOf(treeRow);
    if (own) {
      const rows = templates(), template = rows.find(row => row.group === 'files' && !row.builtin && !row.parent && `${row.name}.${row.extension}` === own);
      if (!template) throw Error('The file template was removed.');
      const files = [template, ...rows.filter(row => row.parent === own)];
      if (!needsName(files, rows.filter(row => row.group === 'includes'))) return (await makeOwn(place, files)).refused?.();
      return ask(place, { title: `New ${template.name}`, icon: 'file', kinds: [{ label: template.name, icon: 'file', files }] });
    }
    if (!item || item.unavailable) return undefined;
    if (id === 'module') return newModule(place.directory);
    if (item.source && !place.sourceRoot) throw Error('Select a directory of Java or Kotlin sources.');
    if (item.once) return makeOnce(place, item);
    if (id === 'editorconfig') return makeEditorConfig(place);
    if (id === 'resource-bundle') return makeResourceBundle(place);
    return ask(place, item, id === 'package' ? { value: place.packageName ? place.packageName + '.' : '', live: true } : id === 'directory' ? await missingSources(place) : undefined);
  }
  async function ask(place, item, more = {}) {
    const state = pending = { token: ++sequence, place, item };
    try {
      const shown = item.kinds?.length > 1 ? item.kinds.map(({ label, icon, value }) => ({ label, icon, ...(value && { value }) })) : undefined;
      await execute('rocketbrain.desktop.newNamePopup', { token: state.token, title: item.title, ...(item.kinds && { icon: item.kinds[0].icon }),
        ...(item.value && { value: item.value }), ...(shown && { kinds: shown }), ...(item.width && { width: item.width }), ...(item.note && { note: item.note }), ...more });
    } finally { if (pending === state) pending = undefined; }
    return state.refused?.();
  }
  /** Alt+Insert: the New list at the tree row or the caret, then the chosen item. */
  async function showList(treeRow) {
    trusted();
    const place = await placeOf(treeRow);
    const last = await Promise.resolve().then(() => execute('rocketbrain.desktop.lastPlace')).catch(() => undefined);
    const rows = listRows(getMode(), place);
    // The user's own file templates follow the built-in ones.
    const added = templates().filter(row => row.group === 'files' && !row.builtin && !row.parent)
      .map((row, index) => ({ id: `template:${row.name}.${row.extension}`, label: row.name, icon: 'file', ...(!index && { separator: true }) }));
    const id = await execute('rocketbrain.desktop.newListPopup', { title: 'New', rows: [...rows, ...added], ...(!database() && last === 'project' && { search: 'Search file type' }) });
    return id ? create(id, treeRow ?? (last === 'project' || last === 'files' ? treeItem() : undefined)) : undefined;
  }

  // File | New shows the rows for the place that had the focus last; see rocketbrain.lastPlace in the workbench.
  let announced = '';
  async function announce() {
    const kindOf = async directory => !directory ? '' : await sourceRootOf(directory) ? 'source' : 'directory';
    const [editor, tree] = await Promise.all([kindOf(editorDirectory()), directoryOf(treeItem()).then(kindOf)]).catch(() => ['', '']);
    if (disposed || announced === `${editor}/${tree}`) return;
    announced = `${editor}/${tree}`;
    void execute('setContext', 'rocketbrain.newPlace.editor', editor);
    void execute('setContext', 'rocketbrain.newPlace.tree', tree);
  }
  const guarded = action => async (...args) => {
    try { return await action(...args); }
    catch (error) { if (!disposed) await vscode.window.showErrorMessage(error.message); return undefined; }
  };
  subscriptions.push(
    vscode.commands.registerCommand(COMMANDS.newElement, guarded((id, row) => create(typeof id === 'string' ? id : undefined, row))),
    vscode.commands.registerCommand(COMMANDS.list, guarded(showList)),
    // The folder the small windows of File > New start with.
    vscode.commands.registerCommand('rocketbrain.db.files.placeFolder', () => placeOf().then(place => place.directory.replace(/^[a-z]:/u, drive => drive.toUpperCase()), () => undefined)),
    ...require('./db/database-files').registerDatabaseFiles(vscode),
    vscode.commands.registerCommand(COMMANDS.templates, () => BUILTIN.map(template => ({ ...template }))),
    vscode.commands.registerCommand(COMMANDS.destination, async request => {
      try { return await destination(request); } catch (error) { return { error: error.message }; }
    }),
    vscode.commands.registerCommand(COMMANDS.answer, async request => {
      try { return await answer(request); } catch (error) { return { error: error.message }; }
    }));
  for (const event of [vscode.window.onDidChangeActiveTextEditor, projectView?.onDidChangeSelection, projectView?.onDidChangeActiveItem, vscode.workspace.onDidChangeWorkspaceFolders]) {
    const listener = event?.(() => { void announce(); });
    if (listener) subscriptions.push(listener);
  }
  void announce();
  return { create, showList, placeOf, announce, dispose() { disposed = true; for (const item of subscriptions.splice(0)) item.dispose?.(); } };
}

module.exports = { COMMANDS, ELEMENTS, listRows, moduleName, registerNewElements };
