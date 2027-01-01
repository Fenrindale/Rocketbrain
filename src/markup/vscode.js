'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { evaluatePath } = require('../http/json-path');
const { checkMarkup, javaHome } = require('./check');
const { dtdFile, dtdLines, rncFile, rngFile, xsdFile } = require('./schema-model');
const { XPathProblem, parseXPath, selectXPath } = require('./xpath');
const { placesIn, readXml } = require('./xml-tree');
const { readSchema, sampleDocument, schemaElements } = require('./xsd-sample');

// What the windows for JSON and XML ask for: the value of a JSONPath, the places an XPath finds in the project, the check of a
// document, and the schemas and documents that are made from one another.

const SKIPPED = '**/{.git,node_modules,build,target,bin,out,.gradle}/**', XSD = 'http://www.w3.org/2001/XMLSchema';
const MOST_FILES = 20_000, MOST_PLACES = 10_000, LARGEST = 20 * 1024 * 1024;
const USUAL = ['.xml', '.xsd', '.xsl', '.xslt', '.wsdl', '.xhtml', '.svg', '.rng', '.pom', '.fxml', '.tld', '.jrxml', '.jspx', '.tagx', '.plist', '.xul', '.rss', '.atom'];
const KINDS = { rng: ['rng', rngFile], rnc: ['rnc', rncFile], xsd: ['xsd', xsdFile], dtd: ['dtd', dtdFile] };
const ENCODINGS = { 'UTF-8': text => Buffer.from(text, 'utf8'), 'UTF-16': text => Buffer.from(`﻿${text}`, 'utf16le'), 'ISO-8859-1': text => Buffer.from(text, 'latin1'), 'US-ASCII': text => Buffer.from(text, 'latin1') };
const LAST = { 'ISO-8859-1': 0xff, 'US-ASCII': 0x7f };

// JSON as the editor takes it: comments and a comma before a closing bracket are passed over.
function readJson(text) {
  const plain = text.replace(/^﻿/u, '');
  try { return JSON.parse(plain); } catch (error) {
    const kept = (pattern, change) => value => value.replace(pattern, part => part[0] === '"' ? part : change(part));
    const loose = kept(/"(?:\\.|[^"\\\n])*"|,(?=\s*[\]}])/gu, () => ' ')(kept(/"(?:\\.|[^"\\\n])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//gu, part => part.replace(/[^\n]/gu, ' '))(plain));
    try { return JSON.parse(loose); } catch { throw Error(`The text is not JSON: ${error.message}`); }
  }
}
// The text of an XML file in the encoding that its first line names.
function decoded(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer);
  if (buffer[0] === 0xfe && buffer[1] === 0xff) return new TextDecoder('utf-16be').decode(buffer);
  const named = /^<\?xml[^>]*?encoding\s*=\s*["']([\w.:-]+)["']/u.exec(buffer.subarray(0, 200).toString('latin1'))?.[1];
  try { return new TextDecoder(named && !/^utf-?16/iu.test(named) ? named : 'utf-8').decode(buffer); } catch { return buffer.toString('utf8'); }
}
function encoded(text, encoding) {
  const write = Object.hasOwn(ENCODINGS, encoding) && ENCODINGS[encoding], last = LAST[encoding]; if (!write) throw Error('This encoding is not known.');
  const odd = last && [...text].find(sign => sign.codePointAt(0) > last); if (odd) throw Error(`${encoding} has no character ${odd}. Choose UTF-8.`);
  return write(text);
}
const isSchema = document => document.root.local === 'schema' && document.root.uri === XSD;

function registerMarkupTools(context, vscode, { check = checkMarkup, home = () => javaHome(vscode) } = {}) {
  const subscriptions = [], checks = new Map(); let disposed = false, searches = 0;
  const same = (a, b) => path.relative(a, b) === '', isLocal = uri => uri?.scheme === 'file';
  const opened = file => vscode.workspace.textDocuments.find(item => isLocal(item.uri) && !item.isClosed && same(item.uri.fsPath, file));
  const written = file => file.replace(/^[a-z]:/u, drive => drive.toUpperCase()); // VS Code gives drives in lower case.
  const textOf = async file => { const document = opened(file); if (document) return document.getText(); const { size } = await fs.promises.stat(file); if (size > LARGEST) throw Error(`${path.basename(file)} is larger than 20 MB.`); return decoded(await fs.promises.readFile(file)); };
  const read = async file => { const text = await textOf(file); try { return { text, document: readXml(text) }; } catch (error) { if (error.at === undefined) throw error; const { line, column } = placesIn(text)(error.at); throw Error(`${path.basename(file)}:${line}:${column} ${error.message}`); } };
  const fileOf = value => { const uri = typeof value === 'string' && /^\w{2,}:/u.test(value) ? vscode.Uri.parse(value) : undefined; if (uri && !isLocal(uri)) throw Error('Only files on this computer can be used here.'); const file = uri ? uri.fsPath : typeof value === 'string' ? value.trim() : ''; if (!path.isAbsolute(file)) throw Error('Enter the whole path of a file.'); return file; };
  const trusted = () => { if (!vscode.workspace.isTrusted) throw Error('Trust this project before writing files into it.'); };
  const opening = file => { try { return { text: opened(file)?.getText() ?? decoded(fs.readFileSync(file)), path: file }; } catch { return undefined; } };
  const schemaOf = async file => readSchema(await textOf(file), { path: file, open: (location, from) => /^\w{2,}:/u.test(location) ? undefined : opening(path.resolve(path.dirname(from), decodeURIComponent(location))) });

  // Writes a file and shows it. A file that is there already is named first.
  async function write(file, content, replace) {
    trusted(); if (!replace && fs.existsSync(file)) return { exists: path.basename(file) };
    await fs.promises.mkdir(path.dirname(file), { recursive: true }); await fs.promises.writeFile(file, content);
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(file)), { preview: false }); return { file: written(file) };
  }
  // A name may lead to another folder; without an ending it gets the usual one.
  const beside = (file, name, ending) => { const own = String(name ?? '').trim(); if (!own || /[*?"<>|]/u.test(own)) throw Error('Enter a name for the file.'); const target = path.resolve(path.dirname(file), own); return path.extname(target) ? target : target + ending; };

  // JSONPath. What went wrong is a part of the answer.
  function jsonPath({ text = '', path: wanted = '', places = false, quiet = false, list = false, leaf = false, strict = false } = {}) {
    try { return { text: JSON.stringify(evaluatePath(readJson(String(text)), String(wanted).trim(), { places, quiet, list, leaf, strict }) ?? null, null, 2) }; } catch (error) { return { problem: String(error.message ?? error) }; }
  }

  // The endings of XML files: those of the editor and the usual ones.
  const endings = () => [...new Set([...USUAL, ...(vscode.extensions?.getExtension?.('vscode.xml')?.packageJSON?.contributes?.languages ?? []).flatMap(item => item.extensions ?? [])].map(item => item.toLowerCase()))];
  const isXml = file => endings().includes(path.extname(file).toLowerCase()) || opened(file)?.languageId === 'xml';
  const under = async (folder, deep = true) => (await vscode.workspace.findFiles(new vscode.RelativePattern(vscode.Uri.file(folder), `${deep ? '**/' : ''}*.{${endings().map(item => item.slice(1)).join(',')}}`), SKIPPED, MOST_FILES)).map(uri => uri.fsPath);
  const projectFolders = () => (vscode.workspace.workspaceFolders ?? []).filter(item => isLocal(item.uri)).map(item => item.uri.fsPath);
  async function filesOf({ kind = 'project', module, directory = '', recursive = true, scope } = {}) {
    if (kind === 'directory') {
      const folder = directory.trim() && path.resolve(projectFolders()[0] ?? path.sep, directory.trim()); if (!folder || !(await fs.promises.stat(folder).catch(() => undefined))?.isDirectory()) throw Error('Enter a folder that exists.');
      return { where: `Directory ${written(folder)}`, files: await under(folder, recursive !== false) };
    }
    const id = kind === 'module' ? `module:${module}` : kind === 'scope' ? scope?.id ?? 'project' : 'project', where = kind === 'module' ? `Module '${module}'` : kind === 'scope' ? scope?.label ?? 'Project Files' : 'Project';
    const found = id === 'project' ? {} : await vscode.commands.executeCommand('rocketbrain.project.findScope', { id }) ?? {};
    if (found.files) return { where, files: found.files.filter(isXml) };
    const files = (await Promise.all([...found.folders ?? projectFolders(), ...found.beside ?? []].map(folder => under(folder)))).flat();
    return { where, files: found.filter ? await vscode.commands.executeCommand('rocketbrain.project.findScope', { id, files }) ?? [] : files };
  }

  async function findXPath(query = {}, stop = { isCancellationRequested: false }) {
    const expression = String(query.expression ?? '').trim(), tree = parseXPath(expression), { where, files } = await filesOf(query), places = [], unread = []; let values = false, more = false;
    for (const file of [...new Set(files)].sort()) {
      if (stop.isCancellationRequested) return { where, places: [], unread, stopped: true }; if (more) break;
      let text, document; try { text = await textOf(file); document = readXml(text); } catch { unread.push(file); continue; }
      let found; try { found = selectXPath(document, tree, { each: query.each === true }); } catch (error) { if (error instanceof XPathProblem) throw error; unread.push(file); continue; }
      if (!Array.isArray(found)) { values = true; continue; }
      const uri = String(vscode.Uri.file(file)), at = placesIn(text);
      for (const node of found) { if (places.length >= MOST_PLACES) { more = true; break; } const from = at(node.from), to = at(node.type === 'document' ? node.from : node.to); places.push({ uri, type: 'Unclassified', line: from.line, column: from.column, endLine: to.line, endColumn: to.column }); }
    }
    if (values && !places.length) throw Error('The expression gives a value and names no place in a file.');
    return { where, places, unread, more };
  }
  // Searches and shows what was found in the Find window. Answers false when nothing was.
  async function xpath(query = {}) {
    const expression = String(query.expression ?? '').trim(); parseXPath(expression);
    const { where, places, unread, more, stopped } = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'Searching XML files…', cancellable: true }, (_, token) => findXPath(query, token)); if (stopped || disposed) return undefined;
    const notes = [...unread.length ? [`${unread.length === 1 ? `${path.basename(unread[0])} is` : `${unread.length} files are`} not well-formed and ${unread.length === 1 ? 'was' : 'were'} left out.`] : [], ...more ? [`The first ${MOST_PLACES} places are shown.`] : []];
    if (!places.length) { await vscode.commands.executeCommand('rocketbrain.desktop.findNothing', { heading: `Places that match '${expression}'`, where, notes, options: { command: 'rocketbrain.desktop.markup.findByXPath', args: [query] } }); return false; }
    await vscode.commands.executeCommand('rocketbrain.desktop.findUsagesWindow', { id: `xpath ${++searches}`, title: `XPath '${expression}'`, caption: 'XPath expression', name: expression, icon: 'search', where, heading: `Found Matches in ${where}`, notes, places,
      actions: [{ label: 'Edit Expression', command: 'rocketbrain.desktop.markup.findByXPath', args: [query], keep: true }] }, query.newTab === true);
    return true;
  }

  // The declarations of the document in front, written before its root element.
  async function generateDtd(value) {
    const file = fileOf(value), { text, document } = await read(file); if (document.doctype) throw Error('The document has a DOCTYPE already.'); trusted();
    const { root } = document, own = opened(file) ?? await vscode.workspace.openTextDocument(vscode.Uri.file(file)), eol = text.includes('\r\n') ? '\r\n' : '\n', pad = ' '.repeat(8);
    const lines = dtdLines(document).flatMap(({ text: line, more = [] }) => [pad + line, ...more.map(item => pad + pad + item)]);
    const change = new vscode.WorkspaceEdit(); change.insert(own.uri, own.positionAt(root.from), [`<!DOCTYPE ${root.name} [`, ...lines, `${pad}]>`, ''].join(eol)); if (!await vscode.workspace.applyEdit(change)) throw Error('The document could not be changed.');
  }

  // What the windows show at first.
  async function about(value) {
    const file = fileOf(value), name = path.basename(file), folder = path.dirname(file), answer = { path: written(file), folder: written(folder), name, base: path.basename(file, path.extname(file)) };
    try { const { document } = await read(file); answer.schema = isSchema(document); if (answer.schema) answer.elements = schemaElements(await schemaOf(file)); } catch (error) { answer.problem = String(error.message ?? error); }
    return answer;
  }
  async function generateXsd({ path: from, name, design, smart, limit, replace } = {}) {
    const file = fileOf(from), target = beside(file, name, '.xsd'), { document } = await read(file); if (isSchema(document)) throw Error('The document is a schema already.'); if (same(file, target)) throw Error('The schema needs another name than the document.');
    return write(target, xsdFile(document, { design, smart: smart === true, limit: Math.max(0, Number(limit) || 0) }), replace);
  }
  async function generateXml({ path: from, name, element, restriction = true, unique = true, replace } = {}) {
    const file = fileOf(from), target = beside(file, name, '.xml'); if (same(file, target)) throw Error('The document needs another name than the schema.');
    const schema = await schemaOf(file); if (!schemaElements(schema).includes(element)) throw Error(`The schema has no element ${element || 'to begin with'}.`);
    await opened(file)?.save();
    const passed = message => !restriction && /^(?:rcase-|derivation-ok-restriction|src-resolve-restriction)/u.test(message) || !unique && /^cos-nonambig/u.test(message);
    const wrong = (await check('schema', file, { home: home() })).find(item => item.weight === 'error' && !passed(item.message)); if (wrong) throw Error(`${path.basename(wrong.file ?? file)}:${wrong.line}:${wrong.column} ${wrong.message}`);
    return write(target, sampleDocument(schema, element), replace);
  }
  async function convert({ path: from, kind, encoding = 'UTF-8', indent = 4, width = 120, folder, replace } = {}) {
    const file = fileOf(from), [ending, make] = Object.hasOwn(KINDS, kind) ? KINDS[kind] : []; if (!make) throw Error('Choose the kind of schema to write.');
    const { document } = await read(file), target = path.join(fileOf(folder), `${path.basename(file, path.extname(file))}.${ending}`); if (same(file, target)) throw Error('The schema would take the place of the document.');
    return write(target, encoded(make(document, { indent: Math.min(16, Math.max(0, Number(indent) || 0)), width: Math.max(20, Number(width) || 120), encoding }), encoding), replace);
  }

  // The Messages window hears of the beginning and of the end. A check of the same file takes the place of the one before.
  async function validate(value) {
    const file = fileOf(value), id = `validate ${path.resolve(file).toLowerCase()}`, stop = new AbortController(), tell = more => vscode.commands.executeCommand('rocketbrain.desktop.messages.told', { id, title: `Validate ${path.basename(file)}`, ...more });
    checks.get(id)?.abort(); checks.set(id, stop); await opened(file)?.save();
    const again = { command: 'rocketbrain.markup.validate', args: [file] }, halt = { command: 'rocketbrain.markup.stopValidating', args: [id] }; await tell({ state: 'running', again, halt, messages: [] });
    try {
      const text = await textOf(file); let schema = false; try { schema = isSchema(readXml(text)); } catch { /* The check names what is wrong. */ }
      const messages = (await check(schema ? 'schema' : 'document', file, { home: home(), signal: stop.signal })).map(item => ({ ...item, file: undefined, path: written(item.file ?? file), uri: String(vscode.Uri.file(item.file ?? file)) }));
      if (checks.get(id) === stop) await tell({ state: 'done', again, halt, messages, quiet: messages.length ? undefined : schema ? 'The schema has no mistakes' : 'The document has no mistakes' });
    } catch (error) { if (checks.get(id) === stop) { await tell({ state: 'stopped', again, halt, messages: [], quiet: stop.signal.aborted ? 'The check was stopped' : String(error.message ?? error) }); } }
    finally { if (checks.get(id) === stop) checks.delete(id); }
  }

  for (const [name, action] of Object.entries({ jsonPath, xpath, generateDtd, about, generateXsd, generateXml, convert, validate, checkXPath: text => { try { parseXPath(String(text ?? '').trim()); return undefined; } catch (error) { return String(error.message ?? error); } }, stopValidating: id => checks.get(id)?.abort() })) subscriptions.push(vscode.commands.registerCommand(`rocketbrain.markup.${name}`, action));
  // The workbench draws Messages and Evaluate JSONPath itself.
  for (const view of ['rocketbrain.messages', 'rocketbrain.jsonPath']) { const item = vscode.window.registerTreeDataProvider?.(view, { getTreeItem: row => row, getChildren: () => [] }); if (item) subscriptions.push(item); }
  const tools = { findXPath, dispose() { if (disposed) return; disposed = true; for (const stop of checks.values()) stop.abort(); for (const item of subscriptions.splice(0)) item.dispose(); } };
  context.subscriptions.push(tools); return tools;
}

module.exports = { decoded, encoded, readJson, registerMarkupTools };
