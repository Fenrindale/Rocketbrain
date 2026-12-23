'use strict';

// Finds what Quick Documentation of a Java name shows (docs/desktop-04540-java-documentation-page.md): the Java engine is asked where the
// name is declared and which methods it overrides, and documentation-page.js reads the page from the source there.

const { classesOf, source } = require('./class-members');
const { calledAt, placeOf } = require('./definition-rows');
const { annotationsOf, declarationAt, documented, noPage, openAnnotations, packageAt, packagePage, pageOf, valueKind, wordAt } = require('./documentation-page');
const { destination, requestLocations } = require('./navigation-symbols');
const { placeNames } = require('./quick-definition-vscode');
const { hearDisk, isWithin } = require('../disk-events');
const { engineOf, onDidChangeModel } = require('../project-model-changes');

const FILES = 12, ABOVE = 8;
// What the engine reads classes and their comments from.
const READ_BY_ENGINE = /\.(?:java|class|jar|xml|gradle|kts|properties|toml|iml|classpath)$/iu;
const KINDS = { __proto__: null, 4: 'class', 9: 'enum', 10: 'interface' };

/**
 * readHover: what the engine says of the name at a place. request: any other question to it. settles: how long after a change on the disk
 * the engine may still answer as before it, in ms. keeps: how long the last page is used at most; a library can come without a word.
 */
function createJavaDocumentation(vscode, { java, readHover, request, settles = 3000, keeps = 30_000, clock = Date.now }) {
  const files = new Map(), annotations = new Map(), declaredIn = new WeakMap(), subscriptions = []; let from;
  // The last page with what it was asked for. changes and troubles tell whether something moved or failed while a page was made.
  let last, changes = 0, troubles = 0, movedAt = -Infinity;
  const forget = () => { last = undefined; changes++; }, renew = () => { movedAt = clock(); annotations.clear(); forget(); };
  const disk = hearDisk(vscode, (file, what) => { if (!isWithin(vscode.workspace, file, ['.git']) && (what !== 'changed' || READ_BY_ENGINE.test(file))) renew(); }); subscriptions.push(disk);
  // The text in the editor is what the engine goes by, and it is told of an edit at once. A closed file is again the one on the disk.
  const edited = document => { if (document?.languageId !== 'java') return; const id = document.uri.toString(); for (const [key, item] of annotations) if (item.usedIn === id || item.declaredIn === id) annotations.delete(key); forget(); };
  for (const item of [vscode.workspace.onDidChangeTextDocument?.(({ document, contentChanges }) => { if (contentChanges.length) edited(document); }),
    vscode.workspace.onDidCloseTextDocument?.(document => { if (document.uri.scheme === 'file') edited(document); }), vscode.workspace.onDidChangeWorkspaceFolders?.(renew),
    java.workbench?.onDidChange && onDidChangeModel(java.workbench, projects => [engineOf(java), projects], renew)]) if (item) subscriptions.push(item);
  /** The state of an engine that has read the whole project, undefined for any other: nothing it says is kept then. */
  function engineNow() {
    const state = java.getState?.(); if (!disk.isWatching || state?.ready !== true || state.projectAnalysis?.active) return undefined;
    return [state.state, state.runtimeIdentity, state.indexGeneration, java.engineProcess?.()?.pid].join();
  }
  async function read(uri) {
    const document = await vscode.workspace.openTextDocument(uri), id = document.uri.toString(), kept = files.get(id), text = document.getText(), item = kept?.file.text === text ? { ...kept, document } : { uri: document.uri, id, document, file: source(text), isLibrary: document.uri.scheme !== 'file' };
    files.delete(id); files.set(id, item); if (files.size > FILES) files.delete(files.keys().next().value);
    return item;
  }
  /** The first place the engine names for a relation of the name at a place, as a file and an offset. */
  async function find(...question) { try { return await findOnce(...question); } catch (error) { troubles++; throw error; } }
  async function findOnce(relation, { id, document }, offset, cancellation) {
    const { line, character } = document.positionAt(offset), found = await requestLocations(vscode, token => java.navigationLocations(relation, { textDocument: { uri: id }, position: { line, character } }, token), cancellation);
    const [place] = [found ?? []].flat().map(item => destination(vscode, item, true)).filter(Boolean); if (!place) return undefined;
    const there = await read(place.uri), { start } = place.range, called = !place.local && !start.line && !start.character ? calledAt(document.getText(), offset) : undefined;
    return { there, offset: called && placeOf(there.file.text, called) || there.document.offsetAt(new vscode.Position(start.line, start.character)) };
  }
  const described = ({ file, id, isLibrary }, declaration) => documented(file, declaration, id, isLibrary);

  /** The methods that a method overrides, the closest first. */
  async function methodsAbove(there, declaration, cancellation) {
    const list = [], seen = new Set();
    if (declaration.kind !== 'method' || declaration.member.isStatic || declaration.member.visibility === 'private') return list;
    for (let now = { there, offset: declaration.nameAt[0] }; list.length < ABOVE;) {
      now = await find('super', now.there, now.offset, cancellation).catch(() => undefined);
      const next = now && declarationAt(now.there.file, now.offset), key = next && `${now.there.id}#${next.nameAt[0]}`; if (next?.kind !== 'method' || seen.has(key)) break;
      seen.add(key); list.push(described(now.there, next)); now.offset = next.nameAt[0];
    }
    return list;
  }
  /** The annotations of a declaration that have @Documented. */
  async function shownAnnotations(there, declaration, cancellation) {
    const shown = [];
    for (const item of openAnnotations(there.file, declaration)) {
      const key = `${there.id}#${item.name}`, before = changes; let isShown = annotations.get(key)?.isShown;
      if (isShown === undefined) {
        const found = await find('declaration', there, item.nameAt, cancellation).catch(() => undefined), own = found && declarationAt(found.there.file, found.offset); if (!own) continue;
        isShown = own.kind === 'class' && annotationsOf(found.there.file, own).some(other => other.name === 'Documented');
        if (annotations.size > 200) annotations.clear();
        if (before === changes && clock() - movedAt >= settles) annotations.set(key, { usedIn: there.id, declaredIn: found.there.id, isShown });
      }
      if (isShown) shown.push(item.name);
    }
    return shown;
  }
  /** The type of a variable declared without one, and the value of a constant that is written as an expression. */
  async function computed(there, declaration, cancellation) {
    const { file, document } = there, [at] = declaration.nameAt, kind = valueKind(file, declaration); if (!kind) return {};
    const [answer, type] = await Promise.all([readHover(document, document.positionAt(at), cancellation).catch(() => { troubles++; return undefined; }), kind === 'type' ? find('type', there, at, cancellation).catch(() => undefined) : undefined]), name = declaration.name.replace(/\$/gu, '\\$&');
    for (const item of [answer?.contents ?? []].flat()) {
      const text = typeof item === 'string' ? /```java\n([\s\S]*?)\n```/u.exec(item)?.[1] : item?.language === 'java' ? item.value : /```java\n([\s\S]*?)\n```/u.exec(item?.value ?? '')?.[1]; if (!text) continue;
      const found = kind === 'type' ? new RegExp(`^(.+?)\\s+${name}(?:\\s+-\\s|\\s*$)`, 'u').exec(text) : new RegExp(`\\s${name}\\s*=\\s*([\\s\\S]+)$`, 'u').exec(text); if (!found) continue;
      if (kind === 'constant') return { constantText: found[1].trim() };
      const own = type && declarationAt(type.there.file, type.offset);
      return { typeText: found[1], ...own?.kind === 'class' ? { typeKnown: { name: own.name, full: own.own.fullName, to: { uri: type.there.id, at: own.nameAt[0], name: own.name } } } : {} };
    }
    return {};
  }

  /** The line below a page: the module of a file, or the library or JDK of a class, as the project of the file the question came from names it. */
  const placeOfFile = async uri => { const { where, isLibrary } = (await placeNames(vscode, java))(uri, uri.scheme === 'file' ? uri : from); return where ? { icon: isLibrary ? 'library' : 'module', text: where } : undefined; };
  /** The page of what is declared at a place. */
  async function pageThere(there, offset, cancellation) {
    const declaration = declarationAt(there.file, offset); if (!declaration) return noPage();
    const [above, shown, more, place] = await Promise.all([methodsAbove(there, declaration, cancellation), shownAnnotations(there, declaration, cancellation), computed(there, declaration, cancellation), placeOfFile(there.document.uri)]);
    const page = { ...pageOf(described(there, declaration), { above, documented: shown, place, ...more }), key: `${there.id}#${declaration.nameAt[0]}` }; declaredIn.set(page, there.document.uri);
    return page;
  }
  const typesNamed = async query => await request('workspace/symbol', { query }) ?? [];
  async function packageThere(name) {
    const classes = (await typesNamed(`${name}.*`)).filter(item => item.containerName === name && item.location?.uri).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    return packagePage(name, classes.map(item => ({ name: item.name, kind: KINDS[item.kind] ?? 'class', uri: item.location.uri })));
  }
  /** The page of the class of that name in a file of its own. */
  async function classIn(uri, name, cancellation) {
    const there = await read(vscode.Uri.parse(uri)), own = classesOf(there.file).find(item => item.name === name);
    return own ? pageThere(there, own.node.name[0], cancellation) : noPage();
  }

  /** What a place of a file is about: a package, or the name that starts at an offset. Undefined for a keyword and the like. */
  function subjectAt(file, offset) { const name = packageAt(file.text, offset); return name ? { package: name } : wordAt(file, offset); }
  const isSame = (one, other) => Boolean(one && other) && one.package === other.package && one.at === other.at;
  /** Whether two places of a document are in one name, as far as that is known without a question. */
  function isSameName(document, first, second) {
    const kept = files.get(document.uri.toString()); if (kept?.file.text !== document.getText()) return false;
    return isSame(...[first, second].map(position => subjectAt(kept.file, document.offsetAt(position))));
  }
  async function pageOfSubject(here, subject, cancellation) {
    if (subject.package) return packageThere(subject.package);
    const { at } = subject, own = declarationAt(here.file, at); if (own && (own.kind !== 'variable' || own.type)) return pageThere(here, at, cancellation);
    const found = await find('declaration', here, at, cancellation);
    return found ? pageThere(found.there, found.offset, cancellation) : noPage();
  }
  /** The last page with the line below it as it is now: a module or a JDK can get another name without a word. */
  async function lastPage() {
    const kept = last, uri = declaredIn.get(kept.page); if (!uri) return kept.page;
    const place = await placeOfFile(uri), { place: before, ...page } = kept.page; if (place?.text === before?.text && place?.icon === before?.icon) return kept.page;
    kept.page = place ? { ...page, place } : page; declaredIn.set(kept.page, uri);
    return kept.page;
  }
  /**
   * The page of the name at a place of a document. Undefined where nothing has a page, such as on a keyword. canBeKept: the last page is
   * good enough while it is about the same name and nothing it was made from changed. A key asks for a page of now.
   */
  async function pageAt(document, position, cancellation, { canBeKept = false } = {}) {
    const here = await read(document.uri), { version } = document, subject = subjectAt(here.file, document.offsetAt(position));
    if (document.uri.scheme === 'file') from = document.uri;
    if (!subject) return undefined;
    const engine = engineNow(), asked = clock(), isLast = last?.id === here.id && last.version === version && last.engine === engine && isSame(last.subject, subject);
    if (canBeKept && isLast && asked - last.asked < keeps) return lastPage();
    const before = [changes, troubles].join(), page = await pageOfSubject(here, subject, cancellation);
    if (engine !== undefined && engine === engineNow() && before === [changes, troubles].join() && asked - movedAt >= settles && page.kind !== 'none' && document.version === version && !cancellation?.isCancellationRequested) last = { id: here.id, version, subject, engine, asked, page };
    return page;
  }
  /** The page a link of a page leads to. */
  async function follow(link, cancellation) {
    if (!link) return undefined;
    const uri = link.uri && vscode.Uri.parse(link.uri);
    if (link.package) return packageThere(link.package);
    if (link.type) { const dot = link.type.lastIndexOf('.'), simple = link.type.slice(dot + 1), found = (await typesNamed(link.type)).find(item => item.name === simple && item.containerName === link.type.slice(0, dot)); return found ? classIn(found.location.uri, simple, cancellation) : noPage(); }
    if (link.at === undefined) return classIn(link.uri, link.name, cancellation);
    // The file may have changed since the page was made.
    const there = await read(uri); if (!there.file.text.startsWith(link.name, link.at)) return undefined;
    const own = declarationAt(there.file, link.at); if (own && own.kind !== 'variable') return pageThere(there, link.at, cancellation);
    const found = await find('declaration', there, link.at, cancellation).catch(() => undefined); if (found) return pageThere(found.there, found.offset, cancellation);
    const member = placeOf(there.file.text, link); return member === undefined ? noPage() : pageThere(there, member, cancellation);
  }
  return { pageAt, isSameName, changes: () => changes, follow, packageThere, dispose() { last = undefined; for (const item of subscriptions.splice(0)) item.dispose(); } };
}

module.exports = { createJavaDocumentation };
