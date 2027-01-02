'use strict';

// The rows of the Hierarchy window: types above and below a type, callers and callees of a member, and the types that share a method.
// The workbench draws the window (desktop/workbench/rocketbrainHierarchyWindow.ts) and asks for the rows here, a level at a time.

const fs = require('node:fs/promises');
const path = require('node:path');
const { localUri } = require('./dependency-workspace');
const { destination, requestLocations } = require('./navigation-symbols');
const { nameIn } = require('./usage-kind');
const { offsetAt, pointAt } = require('./usage-target');
const { callsIn, declares, javaSource, libraryMember, libraryType, memberAround, memberNamed, memberRow, mustDeclare, nameStart, signsOf, typeAround, typeAt, typeNear, typeRow } = require('./hierarchy');

const SHOW = 'rocketbrain.desktop.hierarchy.show';
const TREE = 'rocketbrain.java.hierarchy.tree', ROWS = 'rocketbrain.java.hierarchy.rows', OPEN = 'rocketbrain.java.hierarchy.open', BASE = 'rocketbrain.java.hierarchy.base', CLOSE = 'rocketbrain.java.hierarchy.close';
const SAVE = 'rocketbrain.java.hierarchy.save', BROWSE = 'rocketbrain.java.hierarchy.browse', COPY = 'rocketbrain.java.hierarchy.copy', VIEW = 'rocketbrain.java.hierarchy';
const INTERFACE = 11, KINDS = { 6: 'method', 8: 'field', 9: 'constructor', 22: 'constant' }, TEST = /[\\/]src[\\/](?:test|integrationTest|integration-test|it)[\\/]/iu;
const MAX_ROWS = 1000, MAX_CALLS = 400, MAX_OVERRIDING = 200, MAX_SOURCES = 60;
const EVERY_CLASS = 'Every class extends java.lang.Object', MAX_FAMILY = 1000;

function createHierarchy(vscode, java, { describe, openSource }) {
  const sessions = new Map(), sources = new Map();
  let last = 0;

  // Files and places.
  const uriOf = value => typeof value === 'string' ? vscode.Uri.parse(value) : value;
  const isLocal = uri => Boolean(localUri(uri) && vscode.workspace.getWorkspaceFolder(uri));
  async function sourceOf(uri) {
    const key = uri.toString(), open = vscode.workspace.textDocuments.find(document => !document.isClosed && document.uri.toString() === key);
    const text = open ? open.getText() : localUri(uri) ? (await fs.readFile(uri.fsPath, 'utf8')).replace(/^﻿/u, '') : (await vscode.workspace.openTextDocument(uri)).getText();
    const known = sources.get(key);
    sources.delete(key);
    const source = known?.text === text ? known : javaSource(text);
    sources.set(key, source);
    if (sources.size > MAX_SOURCES) sources.delete(sources.keys().next().value);
    return source;
  }
  const params = (uri, point) => ({ textDocument: { uri: uri.toString() }, position: { line: point.line, character: point.character } });
  const request = (session, method, value) => requestLocations(vscode, token => java.hierarchy(method, value, token), session.cancel.token);
  async function locations(session, kind, uri, point) {
    const found = await requestLocations(vscode, token => java.navigationLocations(kind, params(uri, point), token), session.cancel.token);
    return (found === null || found === undefined ? [] : Array.isArray(found) ? found : [found]).map(item => destination(vscode, item, true)).filter(Boolean);
  }
  const typeItem = async (session, uri, point) => (await request(session, 'textDocument/prepareTypeHierarchy', params(uri, point)))?.[0];
  const typesOf = async (session, item, relation) => (await request(session, `typeHierarchy/${relation}`, { item })) ?? [];

  // The elements of a tree. Each keeps where it stands and what the engine calls it.
  const startOf = item => item.selectionRange.start;
  const typeKey = item => `${uriOf(item.uri)}#${startOf(item).line}:${startOf(item).character}`;
  async function typeElement(item) {
    const uri = uriOf(item.uri), element = { key: typeKey(item), uri, point: startOf(item), item, isType: true, isLocal: isLocal(uri) };
    if (element.isLocal) {
      const source = await sourceOf(uri).catch(() => undefined), node = source && typeAt(source, offsetAt(source.text, element.point));
      if (node) return { ...element, node, source, row: typeRow(source, node), signs: signsOf(source, node) };
    }
    const row = libraryType(item);
    return { ...element, row: row.kind === 'class' && item.kind === INTERFACE ? { ...row, kind: 'interface' } : row };
  }
  /** found: what hierarchy.js says about a member. calls: the places the row counts, the first of them is opened. */
  const memberElement = (uri, source, found, calls) => ({
    key: `${uri}#${found.at}`, uri, point: pointAt(source.text, found.at), row: found.row, word: found.word, kind: found.kind, isLocal: isLocal(uri), inherits: found.inherits, parameters: found.parameters, calls, signs: signsOf(source, found.node),
  });
  const order = (a, b) => Number(b.isLocal) - Number(a.isLocal) || (a.isLocal ? a.uri.toString().localeCompare(b.uri.toString()) || a.point.line - b.point.line || a.point.character - b.point.character :
    a.row.name.localeCompare(b.row.name) || a.row.container.localeCompare(b.row.container));

  // Scopes.
  async function moduleOf(uri) {
    const root = path.resolve(vscode.workspace.getWorkspaceFolder(uri).uri.fsPath);
    for (let folder = path.dirname(uri.fsPath); ; folder = path.dirname(folder)) {
      if (path.resolve(folder).toLowerCase() === root.toLowerCase() || path.dirname(folder) === folder) return root;
      for (const name of ['pom.xml', 'build.gradle', 'build.gradle.kts']) if (await fs.access(path.join(folder, name)).then(() => true, () => false)) return folder;
    }
  }
  async function inScope(session, scope, uri, point) {
    if (!scope || scope === 'all') return true;
    if (!isLocal(uri)) return false;
    if (scope === 'tests' || scope === 'production') return TEST.test(uri.fsPath) === (scope === 'tests');
    const base = session.base;
    if (!base.isLocal) return false;
    if (scope === 'module') return (session.module ??= await moduleOf(base.uri)) === await moduleOf(uri);
    if (uri.toString() !== base.uri.toString()) return false;
    const source = await sourceOf(uri), at = offsetAt(source.text, base.point), type = base.isType ? typeAt(source, at) : typeNear(source, at), place = offsetAt(source.text, point);
    return Boolean(type) && type.start <= place && place < type.end;
  }

  // What stands below a row.
  async function subtypes(session, element, scope) {
    const items = await typesOf(session, element.item, 'subtypes'), list = [];
    for (const item of items.slice(0, MAX_ROWS)) if (await inScope(session, scope, uriOf(item.uri), startOf(item))) list.push(await typeElement(item));
    return list.sort(order);
  }
  /** Where a class and every class below it stand in the project: [{ file, first, last }], lines from 1. The scope Class Hierarchy of a search is this. */
  async function family(uri, name) {
    const session = fresh(), source = await sourceOf(uri), node = source.parts.find(part => part.type === 'type' && part.name && source.text.slice(...part.name) === name);
    if (!node) throw Error(`The class ${name} is not in this file any more.`);
    const top = await typeItem(session, uri, pointAt(source.text, nameStart(node))); if (!top) throw Error('The Java engine does not know this class. Wait until the project is loaded.');
    const found = [], seen = new Set(), queue = [await typeElement(top)];
    for (let element = queue.shift(); element; element = queue.shift()) {
      if (seen.has(element.key)) continue; seen.add(element.key);
      if (seen.size > MAX_FAMILY) throw Error(`More than ${MAX_FAMILY} classes are below this one. Choose another scope.`);
      if (element.node) found.push({ file: element.uri.fsPath, first: pointAt(element.source.text, element.node.start).line + 1, last: pointAt(element.source.text, element.node.end).line + 1 });
      queue.push(...await subtypes(session, element));
    }
    return found;
  }
  async function supertypes(session, element) {
    const items = await typesOf(session, element.item, 'supertypes'), own = item => item.kind === INTERFACE;
    return Promise.all([...items.filter(item => !own(item)), ...items.filter(own)].map(typeElement));
  }
  const libraryCaller = item => { const row = libraryMember(item), kind = row.kind === 'class' ? 'type' : KINDS[item.kind] ?? row.kind; return { row: { ...row, kind: kind === 'type' ? 'class' : kind }, kind }; };
  const callItem = async (session, uri, point) => (await request(session, 'textDocument/prepareCallHierarchy', params(uri, point)))?.[0];
  async function overriding(session, element) {
    if (!element.inherits || !element.isLocal) return [];
    return (await locations(session, 'implementation', element.uri, element.point)).filter(place => place.local).slice(0, MAX_OVERRIDING);
  }
  async function callers(session, element, scope) {
    if (element.kind === 'type') return [];
    const targets = [element.item ?? await callItem(session, element.uri, element.point)];
    // A call of an overriding method is a call of this one, too.
    for (const place of await overriding(session, element)) targets.push(await callItem(session, place.uri, place.range.start));
    const list = new Map(), seen = new Set(), single = element.kind === 'field' || element.kind === 'constant';
    const add = (caller, place) => {
      const key = single ? `${caller.key}@${place.line}:${place.character}` : caller.key, known = list.get(key);
      if (known) known.calls.push(place); else list.set(key, { ...caller, calls: [place] });
    };
    for (const target of targets.filter(Boolean)) {
      for (const { from, fromRanges } of await request(session, 'callHierarchy/incomingCalls', { item: target }) ?? []) {
        const uri = uriOf(from.uri), source = isLocal(uri) ? await sourceOf(uri).catch(() => undefined) : undefined;
        for (const range of fromRanges) {
          const place = `${uri}#${range.start.line}:${range.start.character}`;
          if (seen.has(place) || !await inScope(session, scope, uri, range.start)) continue;
          seen.add(place);
          if (!source) { add({ key: `${uri}#${from.range.start.line}:${from.range.start.character}`, uri, point: from.range.start, item: from, isLocal: false, ...libraryCaller(from) }, range.start); continue; }
          const [at] = nameIn(source.text, offsetAt(source.text, range.start), offsetAt(source.text, range.end)), found = memberAround(source, at);
          if (found) add(memberElement(uri, source, found), pointAt(source.text, at));
        }
      }
    }
    return [...list.values()].sort(order).slice(0, MAX_ROWS);
  }
  async function callees(session, element, scope) {
    if (!['method', 'constructor'].includes(element.kind)) return [];
    const source = await sourceOf(element.uri), at = offsetAt(source.text, element.point), named = memberNamed(source, at) ?? memberAround(source, at), list = new Map();
    if (!named) return [];
    const calls = callsIn(source, named.node.type === 'type' ? { start: -1, end: -1 } : named.node).slice(0, MAX_CALLS), found = new Array(calls.length);
    let next = 0;
    const work = async () => { while (next < calls.length) { const own = next++; [found[own]] = await locations(session, 'declaration', element.uri, pointAt(source.text, calls[own].ask ?? calls[own].at)); } };
    await Promise.all(Array.from({ length: 6 }, work));
    const add = async (place, count) => {
      const key = `${place.uri}#${place.range.start.line}:${place.range.start.character}`, known = list.get(key);
      if (known) { known.calls.push(place.range.start); return; }
      if (!await inScope(session, scope, place.uri, place.range.start)) return;
      const own = await sourceOf(place.uri).catch(() => undefined), member = own && memberNamed(own, offsetAt(own.text, place.range.start), count);
      if (member && member.kind !== 'field') list.set(key, { ...memberElement(place.uri, own, member), calls: [place.range.start] });
    };
    for (const [index, place] of found.entries()) if (place) await add(place, calls[index].count);
    for (const place of await overriding(session, element)) if (!list.has(`${place.uri}#${place.range.start.line}:${place.range.start.character}`)) await add(place);
    return [...list.values()];
  }
  /** How a type stands to the method of the tree: '+' holds it, '-' takes it from a class above, '!' has to write it, '' only names it. */
  async function marked(session, element, above) {
    const source = element.source ?? await sourceOf(element.uri).catch(() => undefined), node = element.node ?? (source && typeAt(source, offsetAt(source.text, element.point)));
    const own = node && declares(source, node, session.base), ready = Boolean(above?.ready);
    return { ...element, ready: own === 'body' || ready && own !== 'abstract', mark: own === 'body' ? '+' : own === 'abstract' ? '' : ready || !node || !mustDeclare(source, node) ? '-' : '!' };
  }

  // Trees.
  const isObject = element => element.row.name === 'Object' && element.row.container === 'java.lang';
  async function below(session, view, scope, element) {
    switch (view) {
      case 'class': case 'subtypes': return isObject(element) ? { note: EVERY_CLASS } : { list: await subtypes(session, element, scope) };
      case 'supertypes': return { list: await supertypes(session, element) };
      case 'callers': return { list: await callers(session, element, scope) };
      case 'callees': return { list: await callees(session, element, scope) };
      default: return { list: await Promise.all((await subtypes(session, element, scope)).map(item => marked(session, item, element))) };
    }
  }
  /** Keeps an element for later questions and makes what the window draws. */
  function keep(session, element, above, rows) {
    const key = `${session.id}:${session.elements.size}`, { name, container, kind } = element.row;
    // What stands below Throwable is an exception.
    const isException = element.isException || name === 'Throwable' && container === 'java.lang' || element.isType && session.elements.get(above)?.isException;
    session.elements.set(key, { ...element, above, isException });
    let again = false;
    // What is already among the rows above ends here.
    for (let at = above; at && !again; at = session.elements.get(at).above) again = session.elements.get(at).key === element.key;
    return { key, kind, name, container, usages: element.calls?.length, mark: element.mark, isLocal: element.isLocal, ...element.signs, ...isException && { isException }, ...element.isLocal && { uri: element.uri.toString() }, rows: again ? undefined : rows, more: !again && !rows };
  }
  const listed = (session, { list, note }, above) => note ? [{ key: `${above}:note`, note }] : list.map(element => keep(session, element, above));
  /** From the outermost type down to the one the tree is about. */
  async function chainOf(session, view, base) {
    const chain = [base];
    if (view === 'class') {
      for (let at = base; chain.length < 60;) {
        const up = (await typesOf(session, at.item, 'supertypes')).find(item => item.kind !== INTERFACE);
        if (!up) break;
        chain.unshift(at = await typeElement(up));
      }
      return chain;
    }
    // The shortest way to the type that names the method first.
    const { top } = session, ways = [[base]], seen = new Set([base.key]);
    while (top && top.key !== base.key && ways.length) {
      const way = ways.shift();
      if (way[0].key === top.key) return way;
      for (const up of await supertypes(session, way[0])) if (!seen.has(up.key)) { seen.add(up.key); ways.push([up, ...way]); }
    }
    return chain;
  }
  const sessionOf = id => { const session = sessions.get(id); if (!session) throw Error('This hierarchy is closed. Open it again.'); return session; };
  async function tree({ id, view, scope }) {
    const session = sessionOf(id);
    session.cancel.cancel(); session.cancel.dispose();
    session.cancel = new vscode.CancellationTokenSource(); session.elements = new Map();
    const { base } = session, type = session.type;
    let chain = view === 'class' || view === 'method' ? await chainOf(session, view, type ?? base) : [base];
    if (view === 'method') { const all = []; for (const element of chain) all.push(await marked(session, element, all.at(-1))); chain = all; }
    const build = async (index, above) => {
      const row = keep(session, chain[index], above, []), isBase = index === chain.length - 1;
      row.isBase = isBase;
      row.rows = !isBase ? [await build(index + 1, row.key)] : listed(session, await below(session, view, scope, session.elements.get(row.key)), row.key);
      return row;
    };
    return build(0);
  }
  async function rows({ id, view, scope, key }) {
    const session = sessionOf(id), element = session.elements.get(key);
    return element ? listed(session, await below(session, view, scope, element), key) : [];
  }

  // Where a tree starts.
  const begin = (session, name, view) => {
    last += 1;
    sessions.set(last, { id: last, elements: new Map(), cancel: new vscode.CancellationTokenSource(), ...session });
    return vscode.commands.executeCommand(SHOW, { id: last, kind: session.kind, name, view });
  };
  const fresh = () => ({ cancel: new vscode.CancellationTokenSource() });
  async function startType(uri, point) {
    const item = await typeItem(fresh(), uri, point), base = item && await typeElement(item);
    if (!base) return undefined;
    const source = base.source, outer = base.node && typeAround(base.node), isInterface = base.row.kind === 'interface' || base.row.kind === 'annotation';
    return begin({ kind: 'type', base, isInterface }, outer?.type === 'type' ? `${base.row.name} in ${source.text.slice(...outer.name)}` : base.row.name, isInterface ? 'subtypes' : 'class');
  }
  const startCall = (uri, source, found) => begin({ kind: 'call', base: memberElement(uri, source, found) }, found.word, 'callers');
  async function startMethod(uri, source, found) {
    if (found?.kind !== 'method' || !found.inherits) return undefined;
    const session = fresh(), owner = typeAround(found.node), own = pointAt(source.text, nameStart(owner));
    let type = await typeItem(session, uri, own).then(item => item && typeElement(item));
    // For an anonymous class the engine answers with the type it is made of.
    if (type && owner.type !== 'type') type = (await subtypes(session, type)).find(item => item.node === owner || item.uri.toString() === uri.toString() && item.point.line === own.line && item.point.character === own.character);
    if (!type) return undefined;
    let at = { uri, point: pointAt(source.text, found.at) };
    for (let count = 0; count < 20; count++) {
      const [up] = await locations(session, 'super', at.uri, at.point);
      if (!up || up.uri.toString() === at.uri.toString() && up.range.start.line === at.point.line) break;
      at = { uri: up.uri, point: up.range.start };
    }
    const above = await sourceOf(at.uri), topType = partOf(above, offsetAt(above.text, at.point)), item = topType && await typeItem(session, at.uri, pointAt(above.text, nameStart(topType)));
    return begin({ kind: 'method', base: { ...memberElement(uri, source, found) }, type, top: item ? await typeElement(item) : type }, found.word, 'method');
  }
  const partOf = (source, offset) => { const found = memberNamed(source, offset); return found && typeAround(found.node); };

  async function start(kind, uri, point) {
    const document = await vscode.workspace.openTextDocument(uri), text = document.getText(), here = javaSource(text), offset = offsetAt(text, point);
    const place = await describe(document, document.validatePosition(new vscode.Position(point.line, point.character))), target = place?.target;
    const isType = ['class', 'interface'].includes(target?.kind), source = place && await sourceOf(place.uri), named = source && memberNamed(source, offsetAt(source.text, place.point));
    if (kind === 'type') {
      if (isType) return startType(place.uri, place.point);
      const isMade = target?.kind === 'constructor' && named, type = isMade ? typeAround(named.node) : typeNear(here, offset);
      return type && startType(isMade ? place.uri : uri, pointAt(isMade ? source.text : text, type.name[0]));
    }
    if (kind === 'method') return startMethod(place?.uri, source, named);
    if (named) return startCall(place.uri, source, named);
    // A type with a constructor of its own stands for none of them.
    if (isType) return undefined;
    const around = methodAround(here, offset);
    return around && startCall(uri, here, around);
  }
  function methodAround(source, offset) {
    const found = source.parts.filter(node => node.type === 'method' && node.name && node.start <= offset && offset < node.end).sort((a, b) => a.end - a.start - (b.end - b.start))[0];
    return found && memberRow(source, found);
  }
  async function choose(kind) {
    const editor = vscode.window.activeTextEditor;
    if (editor?.document.languageId !== 'java') throw Error('Open a Java source file first.');
    return start(kind, editor.document.uri, editor.selection.active);
  }
  /** The place a row leads to: the call in it, else its name. */
  async function open({ id, key, focus = true, beside = false, callers: toCall = false }) {
    const element = sessionOf(id).elements.get(key);
    if (!element) return;
    const at = toCall && element.calls?.[0] || element.point;
    await openSource({ uri: element.uri.toString(), range: { start: at, end: at } }, { allowClassFile: true, preserveFocus: !focus, ...(beside && { viewColumn: vscode.ViewColumn.Beside }) });
  }
  async function base({ id, key }) {
    const session = sessionOf(id), element = session.elements.get(key);
    if (!element) return;
    if (session.kind === 'type') { await startType(element.uri, element.point); return; }
    if (session.kind === 'call') { await begin({ kind: 'call', base: { ...element, calls: undefined } }, element.word ?? element.row.name.replace(/\(.*$/u, ''), 'callers'); return; }
    const source = await sourceOf(element.uri), type = typeAt(source, offsetAt(source.text, element.point)), node = source.parts.find(part => part.type === 'method' && part.name && typeAround(part) === type && source.text.slice(...part.name) === session.base.word && part.parameters.length === session.base.parameters.length);
    if (node) await startMethod(element.uri, source, memberRow(source, node));
  }
  const close = id => { const session = sessions.get(id); session?.cancel.cancel(); sessions.delete(id); };

  // The text of the window in a file.
  async function save({ path: file, text }) {
    const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '', target = path.resolve(folder, file);
    if (await fs.access(target).then(() => true, () => false)) {
      const answer = await vscode.window.showWarningMessage(`${path.basename(target)} is already there.`, { modal: true, detail: target }, 'Overwrite', 'Append');
      if (!answer) return;
      if (answer === 'Append') { await fs.appendFile(target, `\n${text}`); return; }
    }
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, text);
  }
  async function browse(file) {
    const picked = await vscode.window.showSaveDialog({ title: 'Export to File', filters: { 'Text files': ['txt'], 'All files': ['*'] }, ...(path.isAbsolute(file) && { defaultUri: vscode.Uri.file(file) }) });
    return picked?.fsPath;
  }

  const command = (name, run) => vscode.commands.registerCommand(name, run);
  const subscriptions = [command(TREE, tree), command(ROWS, rows), command(OPEN, open), command(BASE, base), command(CLOSE, close), command(SAVE, save), command(BROWSE, browse), command(COPY, text => vscode.env.clipboard.writeText(text)),
    // The desktop draws the view itself.
    vscode.window.registerTreeDataProvider?.(VIEW, { getTreeItem: item => item, getChildren: () => [] })].filter(Boolean);
  return { choose, start, tree, rows, open, family, dispose() { for (const id of [...sessions.keys()]) close(id); for (const item of subscriptions) item.dispose(); } };
}

module.exports = { createHierarchy };
