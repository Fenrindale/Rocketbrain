'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { fromCurl } = require('./curl');
const { PRIVATE, PUBLIC } = require('./environments');
const { completions, folds, nameAt, problems, structure } = require('./language');
const { entryAt, parseRequestFile } = require('./request-file');
const { isDynamic, textOf } = require('./variables');

// Completion, structure, navigation, problems and quick fixes of .http files.

const LANGUAGE = 'rocketbrain-http', SELECTOR = { language: LANGUAGE }, SOURCE = 'HTTP Request', KNOWN_HEADERS = 'rocketbrain.http.customHeaders', KNOWN_METHODS = 'rocketbrain.http.customMethods';

function registerRequestEditor(vscode, { service, rootOf, environmentFolders, chosen, show }) {
  const subscriptions = [], parsed = new WeakMap(), waiting = new Map(), folder = document => path.dirname(document.uri.fsPath);
  const read = document => { const old = parsed.get(document); if (old?.version === document.version) return old; const text = document.getText(), now = { version: document.version, text, file: parseRequestFile(text) }; parsed.set(document, now); return now; };
  const setting = name => { const at = name.lastIndexOf('.'), value = vscode.workspace.getConfiguration(name.slice(0, at)).get(name.slice(at + 1)); return Array.isArray(value) ? value.filter(item => typeof item === 'string') : typeof value === 'string' ? value.split(/[\s,]+/u).filter(Boolean) : []; };
  const range = (document, start, end) => new vscode.Range(document.positionAt(start), document.positionAt(end));
  const textIn = async file => vscode.workspace.textDocuments.find(item => item.uri.scheme === 'file' && path.relative(item.uri.fsPath, file) === '')?.getText() ?? fs.promises.readFile(file, 'utf8').catch(() => undefined);

  // The values a file sees, and which of them only the private file holds.
  async function valuesOf(document) {
    const file = document.uri.fsPath, name = chosen(file); let found = { values: {}, files: {} }; if (name) try { found = await service.environments.values(name, file, rootOf(file), await environmentFolders()); } catch { /* The problem is told when a request is sent. */ }
    let open = {}; if (found.publicText) try { open = JSON.parse(found.publicText.replace(/^﻿/u, ''))[name] ?? {}; } catch { /* Not a whole file now. */ }
    return { name, ...found, hidden: new Set(Object.keys(found.values).filter(key => !Object.hasOwn(open, key))), scopes: { environment: found.values, global: service.memory.global } };
  }
  // The requests and files that `run` can name.
  async function targetsOf(document, file) {
    const rows = file.requests.filter(request => request.named).map(request => ({ label: `#${request.name}`, detail: path.basename(document.uri.fsPath) }));
    for (const item of file.imports) { const text = await textIn(path.resolve(folder(document), item.path)); if (text !== undefined) for (const request of parseRequestFile(text).requests) if (request.named) rows.push({ label: `#${request.name}`, detail: item.path }); }
    return [...rows, ...(await filesIn(folder(document), '')).filter(name => /\.(?:http|rest)$/iu.test(name)).map(label => ({ label, detail: '' }))];
  }
  const filesIn = async (base, typed) => { const at = path.resolve(base, typed.slice(0, Math.max(typed.lastIndexOf('/'), typed.lastIndexOf('\\')) + 1) || '.'); try { return (await fs.promises.readdir(at, { withFileTypes: true })).filter(item => !item.name.startsWith('.')).slice(0, 500).map(item => item.isDirectory() ? `${item.name}/` : item.name); } catch { return []; } };

  const kinds = { keyword: 'Keyword', header: 'Field', variable: 'Variable', function: 'Function', constant: 'Constant', address: 'Reference', request: 'Event', file: 'File', value: 'Value' };
  subscriptions.push(vscode.languages.registerCompletionItemProvider(SELECTOR, { async provideCompletionItems(document, position) {
    const { text, file } = read(document), offset = document.offsetAt(position), line = text.slice(text.lastIndexOf('\n', offset - 1) + 1, offset), { values, hidden, scopes } = await valuesOf(document), place = /^(?:<|>>!?|>|import)\s+([^{}]*)$/u.exec(line);
    if (place) { const word = /[^/\\]*$/u.exec(place[1])[0], rows = [...place[1] ? [] : ['./'], ...await filesIn(folder(document), place[1])]; return rows.map(name => { const item = new vscode.CompletionItem(name, vscode.CompletionItemKind[name.endsWith('/') ? 'Folder' : 'File']); item.range = new vscode.Range(position.translate(0, -word.length), position); return item; }); }
    const rows = completions(file, text, offset, { scopes, hidden, auth: Object.keys(values.Security?.Auth ?? {}), env: /\{\{[^}]*$/u.test(line) ? Object.keys(process.env).filter(name => /^\w+$/u.test(name)).sort() : [], custom: setting(KNOWN_METHODS), targets: /^run\s/u.test(line) ? await targetsOf(document, file) : [] });
    return new vscode.CompletionList(rows.map(({ label, insert, snippet, detail, kind, length, next }, index) => {
      const item = new vscode.CompletionItem(label, vscode.CompletionItemKind[kinds[kind] ?? 'Value']), start = position.translate(0, -length); item.range = new vscode.Range(start, position); item.insertText = snippet ? new vscode.SnippetString(snippet) : insert ?? label; item.detail = detail; item.sortText = String(index).padStart(5, '0');
      // After a header name the list of its values opens.
      if (next || kind === 'keyword' && insert?.endsWith(' ')) item.command = { command: 'editor.action.triggerSuggest', title: '' }; return item;
    }), false);
  } }, '{', '.', '/', '#', '@', ':', ' ', '$'));

  subscriptions.push(vscode.languages.registerDocumentSymbolProvider(SELECTOR, { provideDocumentSymbols(document) {
    const { text, file } = read(document), icons = { request: 'Event', run: 'Event', header: 'Field', body: 'Object', script: 'Function' };
    const symbol = ({ kind, method, label, detail, start, end, pick, rows = [] }) => { const item = new vscode.DocumentSymbol(method ? `${method} ${label}` : label, detail.slice(0, 200), vscode.SymbolKind[icons[kind]], range(document, start, Math.min(text.length, Math.max(end, pick[1]))), range(document, ...pick)); item.children = rows.map(symbol); return item; };
    return structure(file).map(symbol);
  } }, { label: 'HTTP Request' }));
  subscriptions.push(vscode.languages.registerFoldingRangeProvider(SELECTOR, { provideFoldingRanges: document => { const { text, file } = read(document); return folds(file, text).map(({ start, end }) => new vscode.FoldingRange(start, end, vscode.FoldingRangeKind.Region)); } }));

  /** The file that a path in the text names. known: what the variables in it stand for, for who asks about many. */
  async function fileNamed(document, { path: name, response }, known = () => valuesOf(document)) {
    const { scopes } = name.includes('{{') ? await known() : {}, full = path.resolve(folder(document), name.replace(/\{\{\s*([^}]+?)\s*\}\}/gu, (whole, key) => textOf(scopes.environment[key] ?? scopes.global[key]) || whole)), root = rootOf(document.uri.fsPath);
    return [full, response && root && path.join(service.folderOf(root), name)].find(item => item && fs.existsSync(item));
  }
  // The place of a member in an environment file.
  async function environmentPlace(file, name, key) {
    const { readJson } = require('./json-insert'), text = file && await textIn(file); if (!text) return undefined; let node; try { node = readJson(text); } catch { return undefined; }
    const values = node.members?.findLast(member => member.key === name)?.value, member = values?.members?.findLast(item => item.key === key); if (!member) return undefined; const line = text.slice(0, member.value.start).split('\n').length - 1; return new vscode.Location(vscode.Uri.file(file), new vscode.Position(line, 0));
  }
  subscriptions.push(vscode.languages.registerDefinitionProvider(SELECTOR, { async provideDefinition(document, position) {
    const { text, file } = read(document), found = nameAt(file, text, document.offsetAt(position)); if (!found) return undefined;
    if (found.kind === 'path') { const target = await fileNamed(document, found); return target && [{ originSelectionRange: range(document, found.start, found.end), targetUri: vscode.Uri.file(target), targetRange: new vscode.Range(0, 0, 0, 0) }]; }
    if (found.kind === 'request') {
      const places = [[document.uri, text], ...await Promise.all(file.imports.map(async item => { const full = path.resolve(folder(document), item.path); return [vscode.Uri.file(full), await textIn(full) ?? '']; }))];
      for (const [uri, source] of places) { const request = parseRequestFile(source).requests.find(item => item.name === found.name); if (request) return new vscode.Location(uri, new vscode.Position(request.line, 0)); } return undefined;
    }
    const key = found.name.split(/[.[]/u)[0], { name, files } = await valuesOf(document), own = file.variables.findLast(item => item.name === found.name || item.name === key);
    return await environmentPlace(files.private, name, key) ?? await environmentPlace(files.public, name, key) ?? (own && new vscode.Location(document.uri, range(document, own.nameStart, own.nameEnd)));
  } }));
  subscriptions.push(vscode.languages.registerHoverProvider(SELECTOR, { async provideHover(document, position) {
    const { text, file } = read(document), found = nameAt(file, text, document.offsetAt(position)); if (found?.kind !== 'variable' || isDynamic(found.name)) return undefined;
    const { scopes, hidden, name } = await valuesOf(document), key = found.name.split(/[.[]/u)[0], own = Object.fromEntries(file.variables.map(item => [item.name, item.value])), all = { ...own, ...scopes.global, ...scopes.environment }; if (!Object.hasOwn(all, found.name) && !Object.hasOwn(all, key)) return undefined;
    let value; try { const { queryPath } = require('./json-path'), answer = queryPath(all, found.name); value = answer.found ? answer.value : undefined; } catch { return undefined; } if (value === undefined) return undefined;
    const secret = Object.hasOwn(scopes.environment, key) && hidden.has(key), place = Object.hasOwn(scopes.environment, key) ? `${secret ? PRIVATE : PUBLIC} · ${name}` : Object.hasOwn(scopes.global, key) ? 'Set by a script' : path.basename(document.uri.fsPath), hover = new vscode.MarkdownString(); hover.appendCodeblock(`${found.name} = ${secret ? '•••' : textOf(value).slice(0, 2000)}`, 'properties'); hover.appendText(place);
    return new vscode.Hover(hover, range(document, found.start, found.end));
  } }));
  subscriptions.push(vscode.languages.registerDocumentLinkProvider(SELECTOR, { async provideDocumentLinks(document) {
    const links = []; let values; const known = () => values ??= valuesOf(document);
    for (const request of read(document).file.requests) for (const item of request.responses.slice(0, 100)) { const target = await fileNamed(document, { ...item, response: true }, known); if (target) links.push(new vscode.DocumentLink(range(document, item.start, item.end), vscode.Uri.file(target))); } return links;
  } }));

  // Problems, a moment after the last change.
  const collection = vscode.languages.createDiagnosticCollection('rocketbrain-http'); subscriptions.push(collection);
  const levels = { error: 'Error', warning: 'Warning', weak: 'Information' }, whole = document => document.languageId === LANGUAGE && document.uri.scheme === 'file' && path.basename(document.uri.fsPath) !== 'http-requests-log.http';
  async function check(document) {
    waiting.delete(document); if (document.isClosed || !whole(document)) return; const { text, file, version } = read(document), { scopes } = await valuesOf(document); if (document.version !== version || document.isClosed) return;
    collection.set(document.uri, problems(file, text, { known: [...Object.keys(scopes.environment), ...Object.keys(scopes.global)], custom: setting(KNOWN_METHODS), headers: setting(KNOWN_HEADERS) }).slice(0, 500).map(row => { const item = new vscode.Diagnostic(range(document, row.start, row.end), row.message, vscode.DiagnosticSeverity[levels[row.level]]); item.source = SOURCE; item.code = row.header ? 'header' : row.method ? 'method' : row.name ? 'variable' : undefined; return item; }));
  }
  const later = (document, wait = 250) => { if (!whole(document)) return; clearTimeout(waiting.get(document)); waiting.set(document, setTimeout(() => { void check(document).catch(() => undefined); }, wait)); };
  const all = () => { for (const document of vscode.workspace.textDocuments) later(document, 50); };
  subscriptions.push(vscode.workspace.onDidOpenTextDocument(document => later(document, 50)), vscode.workspace.onDidChangeTextDocument(({ document }) => { if (document.languageId === LANGUAGE) later(document); else if ([PUBLIC, PRIVATE].includes(path.basename(document.uri.fsPath))) all(); }), vscode.workspace.onDidCloseTextDocument(document => { clearTimeout(waiting.get(document)); waiting.delete(document); collection.delete(document.uri); }),
    vscode.workspace.onDidChangeConfiguration(event => { if (event.affectsConfiguration('rocketbrain.http')) all(); }));
  all();

  // Alt+Enter: what the original offers at a request, and the names one wants to keep.
  async function remember(name, value) { const at = name.lastIndexOf('.'); await vscode.workspace.getConfiguration(name.slice(0, at)).update(name.slice(at + 1), [...new Set([...setting(name), value])], vscode.ConfigurationTarget.Global); }
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.http.remember', ({ header, method }) => header ? remember(KNOWN_HEADERS, header) : remember(KNOWN_METHODS, method)));
  subscriptions.push(vscode.languages.registerCodeActionsProvider(SELECTOR, { provideCodeActions(document, at, context) {
    const { text, file } = read(document), entry = entryAt(file, document.offsetAt(at.start)), rows = [], action = (title, command, value, diagnostic) => { const item = new vscode.CodeAction(title, diagnostic ? vscode.CodeActionKind.QuickFix : vscode.CodeActionKind.Empty); item.command = { title, command, arguments: [value] }; if (diagnostic) item.diagnostics = [diagnostic]; rows.push(item); };
    for (const item of context.diagnostics) if (item.source === SOURCE && ['header', 'method'].includes(item.code)) { const word = document.getText(item.range); action(item.code === 'header' ? `Add ${word} to custom headers` : `Add ${word} to custom HTTP methods`, 'rocketbrain.http.remember', { [item.code]: word }, item); }
    if (!entry || document.offsetAt(at.start) > text.length) return rows; const here = { uri: document.uri.toString(), line: at.start.line };
    action('Switch environment', 'rocketbrain.http.switchEnvironment', document.uri); if (entry.kind === 'request') { action('Convert to cURL and copy to clipboard', 'rocketbrain.http.copyCurl', here); action('Move HTTP Requests', 'rocketbrain.http.move', here); } return rows;
  } }, { providedCodeActionKinds: [vscode.CodeActionKind.Empty, vscode.CodeActionKind.QuickFix] }));

  // A pasted curl command becomes a request; the command stays above it as a comment.
  if (vscode.languages.registerDocumentPasteEditProvider) subscriptions.push(vscode.languages.registerDocumentPasteEditProvider(SELECTOR, { async provideDocumentPasteEdits(document, ranges, data) {
    const text = (await data.get('text/plain')?.asString())?.trim(); if (!text || !/^(?:[$>]\s+)?curl(?:\.exe)?\s/iu.test(text) || ranges.length !== 1) return undefined; let request; try { request = fromCurl(text); } catch { return undefined; }
    const before = document.getText(new vscode.Range(new vscode.Position(0, 0), ranges[0].start)), lead = before.trim() && !/^###[^\n]*\n\s*$/mu.test(before.slice(before.lastIndexOf('###'))) ? '###\n' : '', made = `${lead}${text.split(/\r?\n/u).map(line => `# ${line}`).join('\n')}\n${request}\n`;
    const edit = new vscode.DocumentPasteEdit(made, 'Convert cURL to HTTP Request', vscode.DocumentDropOrPasteEditKind.Text?.append('curl') ?? vscode.DocumentDropOrPasteEditKind.Empty.append('curl')); return [edit];
  } }, { providedPasteEditKinds: [vscode.DocumentDropOrPasteEditKind.Text?.append('curl') ?? vscode.DocumentDropOrPasteEditKind.Empty.append('curl')], pasteMimeTypes: ['text/plain'] }));

  return { read, refresh: all, valuesOf, show, dispose() { for (const timer of waiting.values()) clearTimeout(timer); waiting.clear(); for (const item of subscriptions) item.dispose(); } };
}

module.exports = { registerRequestEditor };
