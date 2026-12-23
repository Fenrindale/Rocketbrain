'use strict';

// Finds what Quick Documentation of a Java name shows (docs/desktop-04540-java-documentation-page.md): the Java engine is asked where the
// name is declared and which methods it overrides, and documentation-page.js reads the page from the source there.

const { classesOf, source } = require('./class-members');
const { calledAt, placeOf } = require('./definition-rows');
const { annotationsOf, declarationAt, documented, noPage, openAnnotations, packageAt, packagePage, pageOf, valueKind, wordAt } = require('./documentation-page');
const { destination, requestLocations } = require('./navigation-symbols');
const { placeNames } = require('./quick-definition-vscode');

const FILES = 12, ABOVE = 8;
const KINDS = { __proto__: null, 4: 'class', 9: 'enum', 10: 'interface' };

/** readHover: what the engine says of the name at a place. request: any other question to it. */
function createJavaDocumentation(vscode, { java, readHover, request }) {
  const files = new Map(), annotations = new Map(); let from;
  async function read(uri) {
    const document = await vscode.workspace.openTextDocument(uri), id = document.uri.toString(), kept = files.get(id), text = document.getText(), item = kept?.file.text === text ? { ...kept, document } : { uri: document.uri, id, document, file: source(text), isLibrary: document.uri.scheme !== 'file' };
    files.delete(id); files.set(id, item); if (files.size > FILES) files.delete(files.keys().next().value);
    return item;
  }
  /** The first place the engine names for a relation of the name at a place, as a file and an offset. */
  async function find(relation, { id, document }, offset, cancellation) {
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
      const key = `${there.id}#${item.name}`;
      if (!annotations.has(key)) {
        const found = await find('declaration', there, item.nameAt, cancellation).catch(() => undefined), own = found && declarationAt(found.there.file, found.offset); if (!own) continue;
        if (annotations.size > 200) annotations.clear();
        annotations.set(key, own.kind === 'class' && annotationsOf(found.there.file, own).some(other => other.name === 'Documented'));
      }
      if (annotations.get(key)) shown.push(item.name);
    }
    return shown;
  }
  /** The type of a variable declared without one, and the value of a constant that is written as an expression. */
  async function computed(there, declaration, cancellation) {
    const { file, document } = there, [at] = declaration.nameAt, kind = valueKind(file, declaration); if (!kind) return {};
    const [answer, type] = await Promise.all([readHover(document, document.positionAt(at), cancellation).catch(() => undefined), kind === 'type' ? find('type', there, at, cancellation).catch(() => undefined) : undefined]), name = declaration.name.replace(/\$/gu, '\\$&');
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
    return { ...pageOf(described(there, declaration), { above, documented: shown, place, ...more }), key: `${there.id}#${declaration.nameAt[0]}` };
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

  /** The page of the name at a place of a document. Undefined where nothing has a page, such as on a keyword. */
  async function pageAt(document, position, cancellation) {
    const here = await read(document.uri), { file } = here, offset = document.offsetAt(position), name = packageAt(file.text, offset);
    if (document.uri.scheme === 'file') from = document.uri;
    if (name) return packageThere(name);
    const word = wordAt(file, offset); if (!word) return undefined;
    const own = declarationAt(file, word.at); if (own && (own.kind !== 'variable' || own.type)) return pageThere(here, word.at, cancellation);
    const found = await find('declaration', here, word.at, cancellation);
    return found ? pageThere(found.there, found.offset, cancellation) : noPage();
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
  return { pageAt, follow, packageThere };
}

module.exports = { createJavaDocumentation };
