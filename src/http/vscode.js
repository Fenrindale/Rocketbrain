'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { isSkipped, keepList } = require('../disk-events');
const { fromCurl, toCurl } = require('./curl');
const { PRIVATE, PUBLIC } = require('./environments');
const { insertion } = require('./json-insert');
const { NOT_SEARCHED, isEnvironment, keepEnvironments } = require('./kept-environments');
const { SHAPES, shapeText } = require('./shapes');
const { entryAt, parseRequestFile } = require('./request-file');
const { createHttpService } = require('./service');

// The HTTP client in the editor: what runs the requests of .http files, which environment each file uses, and what the buttons over
// the text do. The answers show in the Services tool window, where a run of requests is a session like a program.

const LANGUAGE = 'rocketbrain-http', CHOICES = 'rocketbrain.http.environments.v1', SELECT = '?', SKIPPED = `**/{${NOT_SEARCHED}}/**`;
const CHANGED = 'rocketbrain.desktop.debug.httpRun', TOOLBAR = 'rocketbrain.desktop.http.changed';
const same = (a, b) => path.relative(a, b) === '';
const inside = (folder, file) => { const way = path.relative(folder, file); return way !== '' && !way.startsWith('..') && !path.isAbsolute(way); };
// A request is found again by its name, and by its place when the name is gone.
const identity = entry => entry.kind === 'run' ? `run ${entry.target}` : entry.name;
const findEntry = (file, { request, index }) => file.entries.find(entry => identity(entry) === request) ?? file.requests.find(entry => entry.named && entry.name.startsWith(`${request} #`)) ?? (index ? file.requests.find(entry => String(entry.index) === String(index)) : undefined);

function registerHttpTools(context, vscode, { java = {}, getMode = () => 'intellij', service: given } = {}) {
  const scratches = path.join(context.globalStorageUri?.fsPath ?? '', 'scratches'), subscriptions = []; let disposed = false, requestEditor, globals = '';
  const trusted = () => { if (disposed || !vscode.workspace.isTrusted) throw Error('Trust this workspace before sending its requests.'); };
  const rootOf = file => { const folder = file && vscode.workspace.getWorkspaceFolder(vscode.Uri.file(file)) || (vscode.workspace.workspaceFolders ?? []).find(item => item.uri.scheme === 'file'); return folder?.uri.fsPath; };
  const isScratch = file => Boolean(context.globalStorageUri) && inside(scratches, file), isLog = file => path.basename(file) === 'http-requests-log.http' && path.basename(path.dirname(file)) === 'httpRequests';
  const opened = file => vscode.workspace.textDocuments?.find(item => item.uri.scheme === 'file' && same(item.uri.fsPath, file));
  const isRequests = document => document?.languageId === LANGUAGE && document.uri.scheme === 'file' && !document.isClosed;
  const textOf = file => opened(file)?.getText() ?? fs.readFileSync(file, 'utf8');
  const tell = (name, ...values) => { void Promise.resolve(vscode.commands.executeCommand(name, ...values)).catch(() => undefined); };

  // What is kept no longer counts once something happened to its files. A folder is told of without them; what the runs write themselves holds none.
  const isProto = file => /\.proto$/iu.test(file), forgetProtos = () => protos.forget(), typed = ({ uri }) => { if (isProto(uri.fsPath)) forgetProtos(); };
  const mayHoldProtos = file => !isSkipped((vscode.workspace.workspaceFolders ?? []).map(item => item.uri.fsPath), file, [...NOT_SEARCHED, '.idea']);
  const environments = keepEnvironments(vscode, { draftOf: file => { const document = opened(file); return document?.isDirty ? document.getText() : undefined; },
    heard: (file, what) => { if (isProto(file) || protos.isKept && what !== 'changed' && mayHoldProtos(file)) forgetProtos(); if (isEnvironment(file)) { tell(TOOLBAR); requestEditor?.refresh(); } } });
  subscriptions.push(environments, ...[vscode.workspace.onDidChangeWorkspaceFolders?.(forgetProtos), vscode.workspace.onDidChangeTextDocument?.(({ document }) => typed(document)), vscode.workspace.onDidCloseTextDocument?.(typed)].filter(Boolean));
  // The services of the project's .proto files, read again when one of them changes.
  const protos = keepList(environments.disk, async () => { const files = (await vscode.workspace.findFiles('**/*.proto', SKIPPED, 2000)).map(uri => uri.fsPath); return require('./rpc').readServices(files, file => { try { return textOf(file); } catch { return undefined; } }); }), grpcServices = protos.now;
  const proxy = address => {
    const settings = vscode.workspace.getConfiguration('http'), url = settings.get('proxy'), off = settings.get('noProxy') ?? [];
    return url && settings.get('proxySupport') !== 'off' && !['localhost', '127.0.0.1', '::1'].includes(address.hostname) && !off.some(item => address.hostname === item.replace(/^\*?\./u, '') || address.hostname.endsWith(`.${item.replace(/^\*?\./u, '')}`)) ? url : undefined;
  };
  // The marks under names without a value follow the chosen environment, its files and what a script of a request keeps for all files.
  const seen = id => { tell(CHANGED, id); const names = Object.keys(service.memory?.global ?? {}).join('\n'); if (names !== globals) { globals = names; requestEditor?.refresh(); } };
  // Maximum amount of requests in the log, of Advanced Settings.
  const logged = () => { const most = vscode.workspace.getConfiguration?.('rocketbrain.http')?.get?.('requestsLogLimit'); return Number.isInteger(most) && most > 0 ? most : undefined; };
  const service = given ?? createHttpService({ changed: seen, logged, proxy, services: grpcServices, linked: link, agent: vscode.env?.appName ? 'Rocketbrain-HTTP-Client' : undefined,
    read: async file => { const document = opened(file); if (document?.isDirty) return Buffer.from(document.getText()); try { return await fs.promises.readFile(file); } catch (error) { if (error.code === 'ENOENT') return undefined; throw error; } },
    passphrase: () => vscode.window.showInputBox({ title: 'Certificate Passphrase', password: true, ignoreFocusOut: true }) });

  // An answer of a scratch file is named under its request; files of the project are not changed.
  async function link({ file, line, name }) {
    if (!isScratch(file)) return; const document = opened(file); if (!document) return;
    const text = document.getText(), request = parseRequestFile(text).requests.find(item => item.line === line); if (!request) return;
    const before = request.responses[0], kept = text.slice(request.blockStart, request.end).trimEnd().length + request.blockStart, edit = new vscode.WorkspaceEdit();
    const at = document.positionAt(before ? text.lastIndexOf('\n', before.start) + 1 : kept); edit.insert(document.uri, at, before ? `<> ${name}\n` : `\n\n<> ${name}`); await vscode.workspace.applyEdit(edit);
  }

  const choices = () => context.workspaceState.get(CHOICES) ?? {}, chosen = file => choices()[path.normalize(file).toLowerCase()] ?? '';
  async function choose({ uri, name = '' }) { const file = fileOf(uri), { [path.normalize(file).toLowerCase()]: old, ...rest } = choices(); await context.workspaceState.update(CHOICES, Object.fromEntries([...name ? [[path.normalize(file).toLowerCase(), name]] : [], ...Object.entries(rest)].slice(0, 300))); tell(TOOLBAR); requestEditor?.refresh(); return old; }
  const written = file => file.replace(/^[a-z]:/u, drive => drive.toUpperCase()); // VS Code gives drives in lower case.
  const fileOf = uri => { const found = typeof uri === 'string' ? uri.includes('://') || uri.startsWith('file:') ? vscode.Uri.parse(uri).fsPath : uri : uri?.fsPath ?? vscode.window.activeTextEditor?.document.uri.fsPath; if (!found) throw Error('Open a file with requests first.'); return found; };
  const listed = async file => { try { return await environments.list(file, rootOf(file), await environments.folders()); } catch (error) { return { own: [], others: [], problem: error.message }; } };
  async function pickEnvironment(file, title = 'Run with Environment') {
    const { own, others } = await listed(file), none = { label: 'No Environment', name: '' }, separator = label => ({ label, kind: vscode.QuickPickItemKind?.Separator ?? -1 });
    const rows = [none, ...own.length ? [separator('For File'), ...own.map(name => ({ label: name, name }))] : [], ...others.length ? [separator('From Whole Project'), ...others.map(({ name, folder }) => ({ label: name, description: path.relative(rootOf(file) ?? '', folder), name }))] : []];
    return (await vscode.window.showQuickPick(rows, { title }))?.name;
  }

  // What a run configuration starts: `request` names one of the file, or all of them run.
  // The example collections stand in the application's own folder: what they write goes to the kept answers, or to the scratch files.
  const savedBeside = (file, root) => context.extensionPath && inside(path.join(context.extensionPath, 'media'), file) ? root ? service.folderOf(root) : scratches : undefined;
  async function open({ name, file, runType = 'all', request = '', index = '', environment = '' }) {
    trusted(); const root = rootOf(file), full = path.resolve(root ?? '', file); if (!fs.existsSync(full)) throw Error(`There is no file ${full}.`);
    const text = textOf(full), read = parseRequestFile(text), one = runType === 'one', entry = one ? findEntry(read, { request, index }) : undefined;
    if (one && !entry) throw Error(`${path.basename(full)} has no request ${request}.`); if (!read.entries.length) throw Error(`${path.basename(full)} has no requests.`);
    const started = service.open({ name, file: full, text, root, folders: await environments.folders(), environment, scratch: isScratch(full), saveFolder: savedBeside(full, root), pick: one ? now => [now.entries[read.entries.indexOf(entry)]] : undefined });
    return { id: started.id, task: started.task };
  }
  async function describe(file) {
    const full = path.resolve(rootOf() ?? '', file); if (!fs.existsSync(full)) return { requests: [], environments: [] }; const { entries } = parseRequestFile(textOf(full)), { own, others } = await listed(full);
    return { requests: entries.map(entry => ({ name: identity(entry), index: entry.index ? String(entry.index) : '', method: entry.method ?? 'run', url: entry.url?.text ?? entry.target })), environments: [...own, ...others.map(item => item.name)] };
  }

  // A run from the editor is a temporary run configuration, named by the file and the request.
  async function start(document, entry, environment) {
    trusted(); const file = document.uri.fsPath, base = path.basename(file, path.extname(file)); let use = environment ?? chosen(file);
    if (use === SELECT) { use = await pickEnvironment(file); if (use === undefined) return undefined; }
    if (document.isDirty) await document.save();
    const name = entry ? `${base} | ${identity(entry)}` : base, values = { file: written(file), runType: entry ? 'one' : 'all', request: entry ? identity(entry) : '', index: entry?.index ? String(entry.index) : '', environment: use }, runs = java.requestRuns?.();
    if (!runs) throw Error('The run configurations have not started.');
    const made = runs.temporary.record({ type: 'http', name, values }); await runs.selection?.used(made.id); return runs.run(made.id);
  }
  async function documentOf(uri) { if (uri === undefined) { const document = vscode.window.activeTextEditor?.document; if (!isRequests(document)) throw Error('Open a file with requests first.'); return document; } return vscode.workspace.openTextDocument(vscode.Uri.file(fileOf(uri))); }
  async function run({ uri, line, environment } = {}) {
    const document = await documentOf(uri), file = parseRequestFile(document.getText()), editor = vscode.window.activeTextEditor, at = line ?? (editor?.document === document ? editor.selection.active.line : 0);
    const entry = entryAt(file, document.offsetAt(new vscode.Position(at, 0)) + document.lineAt(at).text.length) ?? file.entries[0]; if (!entry) throw Error('There is no request here.');
    return start(document, entry, environment);
  }
  const runAll = async ({ uri, environment } = {}) => { const document = await documentOf(uri); if (!parseRequestFile(document.getText()).entries.length) throw Error('This file has no requests.'); return start(document, undefined, environment); };

  // What the bar over the text shows.
  async function editorState(uri) {
    const file = fileOf(uri), { own, others, problem } = await listed(file), name = chosen(file), log = isLog(file);
    return { file, environments: { own, others }, problem, chosen: name === SELECT || own.includes(name) || others.some(item => item.name === name) ? name : '', log, lines: parseRequestFile(textOf(file)).entries.map(entry => entry.line) };
  }
  const show = async (file, options = {}) => vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(file)), { preview: false, ...options });
  async function showLine(file, line) { const at = new vscode.Position(Math.max(0, line), 0); return show(file, { preview: true, selection: new vscode.Range(at, at) }); }
  async function showRequest({ file, request, index }) { const full = path.resolve(rootOf() ?? '', file), entry = findEntry(parseRequestFile(textOf(full)), { request, index }); await showLine(full, entry?.line ?? 0); return true; }

  // A new request stands at the top of the file, with fields for what has to be filled in.
  async function add({ uri, shape = 'get' } = {}) {
    if (!Object.hasOwn(SHAPES, shape)) throw Error('This kind of request is not known.');
    const editor = await show(fileOf(uri)), text = editor.document.getText(), top = new vscode.Position(0, 0); editor.selection = new vscode.Selection(top, top);
    return editor.insertSnippet(new vscode.SnippetString(`${shapeText(shape)}${text.startsWith('###') ? '\n\n' : '\n\n###\n'}`), top);
  }
  // Tools | HTTP Client | Create Request: into the file in front, or into the scratch file for made ones.
  async function create() {
    const document = vscode.window.activeTextEditor?.document; if (isRequests(document) && !isLog(document.uri.fsPath)) return add({ uri: document.uri });
    return add({ uri: await generated() });
  }
  // Puts a value with fields into a JSON file at the end of the object that `keys` lead to.
  async function intoJson(file, keys, snippet) {
    if (!fs.existsSync(file) || !textOf(file).trim()) { fs.writeFileSync(file, '{}\n'); environments.forget(); }
    const editor = await show(file), { start, end, snippet: shaped } = insertion(editor.document.getText(), keys, snippet);
    return editor.insertSnippet(new vscode.SnippetString(shaped), new vscode.Range(editor.document.positionAt(start), editor.document.positionAt(end)));
  }
  const environmentFile = (uri, hidden) => path.join(path.dirname(fileOf(uri)), hidden ? PRIVATE : PUBLIC);
  const freeName = (names, base) => { for (let count = 0; ; count++) { const name = count ? `${base}${count}` : base; if (!names.includes(name)) return name; } };
  async function addEnvironment({ uri, hidden = false } = {}) {
    const file = environmentFile(uri, hidden), { own } = await listed(fileOf(uri)); return intoJson(file, [], `"\${1:${freeName(own, 'dev')}}": {\n  "\${2:name}": "\${3:value}"\n}`);
  }
  const needsEnvironment = uri => { const name = chosen(fileOf(uri)); if (!name || name === SELECT) throw Error('Choose an environment for this file first.'); return name; };
  const addVariable = ({ uri, hidden = false } = {}) => intoJson(environmentFile(uri, hidden), [needsEnvironment(uri)], '"${1:var}": "${2:value}"');
  const addAuth = ({ uri } = {}) => intoJson(environmentFile(uri, false), [needsEnvironment(uri), 'Security', 'Auth'], '"${1:auth-id}": {\n  "Type": "OAuth2",\n  "Grant Type": "${2|Client Credentials,Password|}",\n  "Token URL": "$3",\n  "Client ID": "$4"\n}');
  async function history() { const root = rootOf(); if (!root) throw Error('Open a project to see its requests.'); return show(await service.history(root)); }
  async function examples(name) { const file = path.join(context.extensionPath, 'media', 'http-examples', `${name}.http`); if (!/^[a-z-]+$/u.test(name) || !fs.existsSync(file)) throw Error('There is no such collection.'); const { own } = await listed(file); if (own.length && !chosen(file)) await choose({ uri: file, name: own[0] });
    const editor = await show(file); await vscode.commands.executeCommand('workbench.action.files.setActiveEditorReadonlyInSession'); return editor; }

  // cURL and back.
  async function asCurl({ uri, line } = {}) {
    const document = await documentOf(uri), file = parseRequestFile(document.getText()), at = line ?? vscode.window.activeTextEditor?.selection.active.line ?? 0, entry = entryAt(file, document.offsetAt(new vscode.Position(at, 0)) + document.lineAt(at).text.length); if (entry?.kind !== 'request') throw Error('Put the caret into a request.');
    const name = chosen(document.uri.fsPath), { values } = await environments.values(name === SELECT ? '' : name, document.uri.fsPath, rootOf(document.uri.fsPath), await environments.folders()).catch(() => ({ values: {} }));
    return toCurl(entry, { file, environment: values, global: service.memory.global, places: { projectRoot: rootOf(document.uri.fsPath) } });
  }
  // Requests made elsewhere stand in one scratch file, the newest on top.
  async function generated() { const file = path.join(scratches, 'generated-requests.http'); await fs.promises.mkdir(scratches, { recursive: true }); try { await fs.promises.writeFile(file, '', { flag: 'wx' }); } catch (error) { if (error.code !== 'EEXIST') throw error; } return vscode.Uri.file(file); }
  const generate = async request => putOnTop(await generated(), request.trimEnd());
  async function importCurl(text) { const request = fromCurl(text), document = vscode.window.activeTextEditor?.document; return putOnTop(isRequests(document) && !isLog(document.uri.fsPath) ? document.uri : await generated(), request); }
  async function putOnTop(into, request) {
    const editor = await show(fileOf(into)), old = editor.document.getText(), edit = new vscode.WorkspaceEdit(); edit.insert(editor.document.uri, new vscode.Position(0, 0), `${request}${old.trim() ? old.startsWith('###') ? '\n\n' : '\n\n###\n' : '\n'}`); await vscode.workspace.applyEdit(edit); return true;
  }

  async function copyCurl(where) { const text = await asCurl(where); await vscode.env.clipboard.writeText(text); vscode.window.setStatusBarMessage('The request was copied as a cURL command', 5000); }
  // A collection of Postman as a .http file beside it, with its environment in the files of the requests.
  async function importPostman({ collection, environment, folder } = {}) {
    if (!collection) throw Error('Choose a file with a Postman collection.'); const { fromCollection, fromEnvironment } = require('./postman'), root = rootOf(collection), made = fromCollection(await fs.promises.readFile(collection, 'utf8')), read = environment ? fromEnvironment(await fs.promises.readFile(environment, 'utf8')) : undefined;
    const into = folder ?? (root && inside(root, collection) ? path.dirname(collection) : root ?? path.dirname(collection)), base = made.name.replace(/[<>:"/\\|?*\u0000-\u001f]/gu, '-').replace(/[. ]+$/u, '').slice(0, 100) || 'collection'; let file;
    for (let count = 0; !file; count++) { const name = path.join(into, `${base}${count ? `-${count}` : ''}.http`); try { await fs.promises.writeFile(name, made.text, { flag: 'wx' }); file = name; } catch (error) { if (error.code !== 'EEXIST') throw error; } }
    if (read) {
      for (const [name, values] of [[PUBLIC, read.values], [PRIVATE, read.secrets]]) { if (name === PRIVATE && !Object.keys(values).length) continue; const at = path.join(into, name); let old = {}; if (fs.existsSync(at)) old = JSON.parse(textOf(at).replace(/^\uFEFF/u, '') || '{}'); await fs.promises.writeFile(at, `${JSON.stringify({ ...old, [read.name]: { ...old[read.name], ...values } }, undefined, 2)}\n`); }
      environments.forget(); await choose({ uri: file, name: read.name });
    }
    await show(file); return { file, requests: made.requests };
  }

  // Move HTTP Requests: what can be moved, and the move itself. The file they go to is made when it is missing.
  async function movable({ uri, line } = {}) {
    const document = await documentOf(uri), file = parseRequestFile(document.getText()), at = line ?? vscode.window.activeTextEditor?.selection.active.line ?? 0, entry = entryAt(file, document.offsetAt(new vscode.Position(at, 0)) + document.lineAt(at).text.length), own = document.uri.fsPath, files = (await vscode.workspace.findFiles('**/*.{http,rest}', SKIPPED, 500)).map(item => item.fsPath).filter(name => !same(name, own) && !isLog(name)).map(written).sort();
    return { uri: document.uri.toString(), file: own, files, folder: written(isScratch(own) ? rootOf() ?? path.dirname(own) : path.dirname(own)), requests: file.requests.map(request => ({ index: request.index, name: request.name, method: request.method || 'GET', url: request.url.text, chosen: request === entry })) };
  }
  async function move({ uri, target, indexes = [] }) {
    trusted(); const document = await documentOf(uri), text = document.getText(), file = parseRequestFile(text), chosenOnes = file.requests.filter(request => indexes.includes(request.index)); if (!chosenOnes.length) throw Error('Choose the requests to move.'); if (!target) throw Error('Name the file they go to.');
    const full = path.resolve(path.dirname(document.uri.fsPath), /\.(?:http|rest)$/iu.test(target) ? target : `${target}.http`); if (same(full, document.uri.fsPath)) throw Error('The requests are in this file already.');
    const blocks = chosenOnes.map(request => { const block = text.slice(request.blockStart, request.end).trim(); return block.startsWith('###') ? block : `###\n${block}`; }), edit = new vscode.WorkspaceEdit(), goal = vscode.Uri.file(full), fresh = !fs.existsSync(full);
    for (const request of chosenOnes) edit.delete(document.uri, new vscode.Range(document.positionAt(request.blockStart), document.positionAt(request.end)));
    if (fresh) { await fs.promises.mkdir(path.dirname(full), { recursive: true }); await fs.promises.writeFile(full, '', { flag: 'wx' }); } const there = await vscode.workspace.openTextDocument(goal), old = there.getText(), gap = !old.trim() ? '' : old.endsWith('\n\n') ? '' : old.endsWith('\n') ? '\n' : '\n\n';
    edit.insert(goal, there.positionAt(old.length), `${gap}${blocks.join('\n\n')}\n`); if (!await vscode.workspace.applyEdit(edit)) throw Error('The requests could not be moved.'); await there.save(); await document.save(); await show(full); return full;
  }

  // What the window of a run asks for.
  async function act({ id, number = 0, action, value }) {
    trusted(); const run = service.run(id); if (!run) throw Error('This run of requests is no longer kept.');
    const item = () => service.item(id, number);
    if (action === 'send') return service.send(id, number, String(value ?? '')); if (action === 'close') return service.close(id, number);
    if (action === 'source') return showLine(item().file, item().line);
    if (action === 'open') { const { saved, result } = item(), file = value !== undefined ? result?.saved?.[value] : saved?.file; if (!file || !fs.existsSync(file)) throw Error('This answer is no longer kept.'); return vscode.commands.executeCommand('vscode.open', vscode.Uri.file(file), { preview: true }); }
    if (action === 'preview') { const { saved } = item(); if (!saved) throw Error('This answer is no longer kept.'); return preview(saved.file); }
    if (action === 'test') { const test = item().tests[value], place = item().places?.after; if (!test || !place) throw Error('This test has no source.'); return showLine(test.at ?? place.file, test.line ?? place.line); }
    if (action === 'keepNoCookies') return noCookies(item());
    throw Error('This action is not known.');
  }
  // The tag that keeps the cookies of a request's answer out of the cookie file.
  async function noCookies({ file, line }) {
    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file)), request = parseRequestFile(document.getText()).requests.find(entry => entry.line === line); if (!request || !request.options.cookies) return;
    const edit = new vscode.WorkspaceEdit(); edit.insert(document.uri, new vscode.Position(request.line, 0), '# @no-cookie-jar\n'); await vscode.workspace.applyEdit(edit); await showLine(file, request.line);
  }
  // A page of a server in a tab. Its scripts do not run; pictures, styles and fonts load. The looks the workbench gives to web views
  // are taken back, so the page looks as a browser shows it.
  function preview(file) {
    const name = path.basename(file), panel = vscode.window.createWebviewPanel('rocketbrain.http.preview', `preview.${name}`, { viewColumn: vscode.ViewColumn.Active, preserveFocus: false }, { enableScripts: false, localResourceRoots: [] });
    const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https: http:; style-src 'unsafe-inline' https: http:; font-src data: https: http:">`, text = fs.readFileSync(file, 'utf8'), white = '<style>@layer vscode-default, page; @layer page { html, body, img, video, a, code, kbd, blockquote, p > a { all: revert; } html { background: #fff; color: #000; } }</style>';
    panel.webview.html = /<head[^>]*>/iu.test(text) ? text.replace(/<head[^>]*>/iu, found => found + policy + white) : policy + white + text;
  }

  // Run Anything knows the requests that have a name.
  async function listNamedRequests() {
    trusted(); const rows = [];
    for (const uri of await vscode.workspace.findFiles('**/*.{http,rest}', SKIPPED, 500)) {
      let text; try { text = textOf(uri.fsPath); } catch { continue; }
      for (const request of parseRequestFile(text).requests) if (request.named && rows.length < 500) rows.push({ uri: uri.toString(), name: request.name, label: request.name, method: request.method || 'GET', offset: request.start, digest: createHash('sha256').update(text).digest('hex') });
    }
    return rows.sort((a, b) => a.label.localeCompare(b.label) || a.uri.localeCompare(b.uri) || a.offset - b.offset);
  }
  async function runNamedRequest(choice) {
    trusted(); if (choice?.approved !== true || typeof choice.uri !== 'string') throw Error('Choose a named request.');
    const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(choice.uri)), text = document.getText(), entry = parseRequestFile(text).requests.find(item => item.name === choice.name && item.start === choice.offset);
    if (!entry || createHash('sha256').update(text).digest('hex') !== choice.digest) throw Error('The request changed. Search for it again.');
    const environment = choice.chooseEnvironment ? await pickEnvironment(document.uri.fsPath) : undefined; return choice.chooseEnvironment && environment === undefined ? undefined : start(document, entry, environment);
  }

  const register = (name, work, quiet = false) => subscriptions.push(vscode.commands.registerCommand(`rocketbrain.http.${name}`, async (...values) => { if (quiet) return work(...values); try { return await work(...values); } catch (error) { if (!disposed) void vscode.window.showErrorMessage(error.message); return undefined; } }));
  register('run', run); register('runAll', runAll); register('editorState', editorState, true); register('chooseEnvironment', choose, true); register('switchEnvironment', async uri => { const file = fileOf(uri), name = await pickEnvironment(file, 'Switch Environment'); if (name !== undefined) await choose({ uri: file, name }); });
  register('runState', id => service.state(id), true); register('response', ({ id, number, format }) => service.content(id, number, format), true); register('tests', ({ id, number }) => service.tests(id, number), true); register('act', act, true);
  register('add', add); register('create', create); register('addEnvironment', addEnvironment); register('addVariable', addVariable); register('addAuth', addAuth); register('history', history); register('examples', examples); register('show', showRequest);
  register('asCurl', asCurl, true); register('importCurl', importCurl, true); register('copyCurl', copyCurl); register('generate', generate); register('importPostman', importPostman, true); register('movable', movable, true); register('moveRequests', move, true); register('move', async where => { const found = await movable(where); if (!found.requests.length) throw Error('This file has no requests.'); return vscode.commands.executeCommand('rocketbrain.desktop.http.move', found); }); register('listNamedRequests', listNamedRequests, true); register('runNamedRequest', runNamedRequest);

  requestEditor = require('./editor-vscode').registerRequestEditor(vscode, { service: { ...service, environments }, rootOf, environmentFolders: environments.folders, chosen: file => { const name = chosen(file); return name === SELECT ? '' : name; }, isScratch, show: showLine, grpcServices }); subscriptions.push(requestEditor);
  // What the run rows name at each line of a file.
  const runs = document => { if (!isRequests(document) || isLog(document.uri.fsPath)) return undefined; const base = path.basename(document.uri.fsPath, path.extname(document.uri.fsPath)), { entries } = parseRequestFile(document.getText()); return entries.map((entry, index) => ({ name: `${base} | ${identity(entry)}`, from: index ? document.positionAt(entry.blockStart).line : 0, to: document.positionAt(Math.max(entry.end - 1, entry.start)).line })); };
  java.httpRequests = { open, describe, runs };
  return { service, open, describe, run, runAll, editorState, choose, act, getMode, dispose() { disposed = true; if (java.httpRequests?.open === open) delete java.httpRequests; for (const item of subscriptions) item.dispose(); } };
}

module.exports = { LANGUAGE, SELECT, registerHttpTools };
