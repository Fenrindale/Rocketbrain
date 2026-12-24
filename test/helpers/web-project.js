'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { countedDisk } = require('./counted-disk');

// A React or a Vue project with small tools in place of its compilers. The tools say in a log when they are loaded, when they list the
// folders and which files are read, so a test sees what a process of src/web does.

const LOG = `const fs = require('node:fs'), path = require('node:path'), log = line => fs.appendFileSync(path.join(__dirname.split('node_modules')[0], 'tools.log'), line + '\\n');\n`;
// As a language service does, it takes a text again only when its version is another one.
const TYPESCRIPT = `${LOG}log('load');
const read = fs.readFileSync; fs.readFileSync = (file, ...rest) => { log('read ' + path.basename(file)); return read(file, ...rest); };
const ts = module.exports = { version: 'small', TypeFlags: { Any: 1, Unknown: 2 }, SymbolFlags: { Optional: 4 }, ScriptTarget: {}, ScriptSnapshot: { fromString: text => text }, getDefaultLibFilePath: () => '', createDocumentRegistry: () => ({}),
  sys: { useCaseSensitiveFileNames: true, fileExists: file => fs.existsSync(file) && fs.statSync(file).isFile(), directoryExists: file => fs.existsSync(file) && fs.statSync(file).isDirectory(), getDirectories: () => [],
    readDirectory(root) { log('list'); return fs.readdirSync(root, { recursive: true }).filter(name => name.endsWith('.tsx')).map(name => path.join(root, name)); } },
  readConfigFile(file, read) { try { return { config: JSON.parse(read(file)) }; } catch (error) { if (file.includes('\\\\')) throw error; return { error }; } }, // The real one throws as well when it should name a file with backslashes.
  parseJsonConfigFileContent: (config, host, root) => ({ options: config.compilerOptions, errors: [], fileNames: host.readDirectory(path.join(root, 'src')) }),
  isJsxOpeningElement: () => false, isJsxSelfClosingElement: node => node.kind === 'tag', isJsxAttribute: node => node.kind === 'attribute', isIdentifier: node => node.kind === 'name', isImportDeclaration: () => false, isFunctionDeclaration: () => false, isVariableStatement: node => node.kind === 'variable',
  forEachChild: (node, visit) => { for (const tag of (node.text ?? '').matchAll(/<([A-Z]\\w*)((?: \\w+="\\w*")*) ?\\/>/gu)) { const behind = tag.index + 1 + tag[1].length; visit({ kind: 'tag', pos: tag.index, end: tag.index + tag[0].length, tagName: { kind: 'name', text: tag[1], end: behind },
    attributes: { properties: [...tag[2].matchAll(/(\\w+)="\\w*"/gu)].map(({ index, 0: whole, 1: name }) => ({ kind: 'attribute', getStart: () => behind + index, end: behind + index + whole.length, name: { getStart: () => behind + index, end: behind + index + name.length, getText: () => name } })) } }); } },
  createLanguageService(host) {
    const files = new Map(), take = file => { const text = host.getScriptSnapshot(file), version = host.getScriptVersion(file); if (text === undefined) files.delete(file); else if (files.get(file)?.version !== version) files.set(file, { version, text }); };
    const propsOf = name => { for (const [fileName, { text }] of files) { const found = new RegExp('function ' + name + '\\\\(props: \\\\{([^}]*)\\\\}').exec(text); if (found) return found[1].split(',').map(item => { const [prop, type] = item.split(':').map(part => part.trim()), start = text.indexOf(prop + ':', found.index); return [prop, type, { getSourceFile: () => ({ fileName }), name: { getStart: () => start, end: start + prop.length } }]; }); } return []; };
    return { dispose() {}, getProgram() { const names = host.getScriptFileNames(); names.forEach(take); return { getSourceFile: file => files.get(names.find(name => !path.relative(name, file))), getTypeChecker: () => ({ getResolvedSignature: tag => ({ parameters: [tag] }), getTypeOfSymbolAtLocation: item => item.type ?? { flags: propsOf(item.tagName.text).length ? 0 : 1, name: item.tagName.text }, getPropertiesOfType: type => propsOf(type.name).map(([name, type, declaration]) => ({ name, type, flags: 0, declarations: [declaration] })), typeToString: type => type }) }; } };
  },
  createSourceFile: (name, text) => ({ statements: [...text.matchAll(/const (\\w+)/gu)].map(found => ({ kind: 'variable', declarationList: { declarations: [{ name: { kind: 'name', text: found[1], getStart: () => found.index + 6, end: found.index + 6 + found[1].length } }] } })) }) };
`;
const COMPILER = `${LOG}log('compiler');
module.exports.parse = source => { const at = source.indexOf('<script setup>') + 14, place = found => ({ start: { offset: found.index }, end: { offset: found.index + found[0].length } });
  return { errors: [], descriptor: { scriptSetup: { content: source.slice(at, source.indexOf('</script>')), loc: { start: { offset: at } } }, template: { ast: { children: [...source.matchAll(/(?<=\\{\\{ )\\w+(?= \\}\\})/gu)].map(found => ({ type: 5, loc: place(found), content: { content: found[0], loc: place(found) } })) } } } }; };
`;
const at = (root, name) => path.join(root, ...name.split('/')), put = (root, name, text) => { fs.mkdirSync(path.dirname(at(root, name)), { recursive: true }); fs.writeFileSync(at(root, name), text); };

/** The project in a folder: `files` by their names, react or vue as its framework. log(): what its tools did since the last time. */
function webProject(root, framework, files) {
  put(root, 'package.json', JSON.stringify({ dependencies: { [framework]: '1.0.0' } })); put(root, 'tsconfig.json', '{"compilerOptions":{"jsx":1}}');
  const tool = (name, version, main, text) => { put(root, `node_modules/${name}/package.json`, JSON.stringify({ name, version, main })); put(root, `node_modules/${name}/${main}`, text); };
  tool('typescript', '1.0.0', 'lib/typescript.js', TYPESCRIPT); if (framework === 'vue') tool('@vue/compiler-sfc', '1.0.0', 'index.js', COMPILER);
  for (const [name, text] of Object.entries(files)) put(root, name, text);
  const file = path.join(root, 'tools.log'); return { tool, log() { const lines = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trimEnd().split('\n') : []; fs.rmSync(file, { force: true }); return lines; } };
}

/** As much of the editor as the React and Vue tools use, over a real folder that tells what happens in it. */
function webEditor(root, settings) {
  const view = countedDisk(root), documents = [], providers = {}, plain = { dispose() {} }, provider = kind => (selector, made) => { providers[kind] = made; return plain; }, thing = (...names) => class { constructor(...values) { names.forEach((name, index) => { this[name] = values[index]; }); } };
  const open = (name, languageId) => { const file = view.at(name); let text = fs.readFileSync(file, 'utf8');
    const document = { uri: view.uri(file), languageId, version: 1, isDirty: false, isClosed: false, getText: () => text, offsetAt: offset => offset, positionAt: offset => offset, type(next) { text = next; document.version++; document.isDirty = true; view.fire('typed', { document, contentChanges: [{}] }); }, save() { document.isDirty = false; view.disk.write(name, text); }, close() { documents.splice(documents.indexOf(document), 1); } }; documents.push(document); return document; };
  const vscode = { Range: thing('start', 'end'), Location: thing('uri', 'range'), Diagnostic: thing('range', 'message'), DiagnosticSeverity: {}, ProgressLocation: {}, CompletionItem: thing('label', 'kind'), CompletionItemKind: {}, Uri: { file: view.uri }, window: {}, commands: { registerCommand: () => plain },
    languages: { createDiagnosticCollection: () => ({ clear() {}, set() {}, dispose() {} }), registerCompletionItemProvider: provider('completion'), registerDefinitionProvider: provider('definition'), registerReferenceProvider: provider('references') },
    workspace: { ...view.workspace, isTrusted: true, textDocuments: documents, getWorkspaceFolder: () => view.workspace.workspaceFolders[0], getConfiguration: () => ({ get: name => settings[name] }), onDidChangeTextDocument: view.on('typed') } };
  return { ...view, open, providers, vscode };
}

/** A token that can be cancelled. */
function cancelSource() { const hears = new Set(), token = { isCancellationRequested: false, onCancellationRequested: run => { hears.add(run); return { dispose: () => hears.delete(run) }; } }; return { token, cancel() { token.isCancellationRequested = true; for (const run of [...hears]) run(); } }; }

module.exports = { cancelSource, webEditor, webProject };
