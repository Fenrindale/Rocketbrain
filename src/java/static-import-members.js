'use strict';

// The engine finds a declaration only where a name means one thing. The last name of a static import can mean several: methods that differ in
// their parameters, or a method and a field. There the engine answers nothing, so the type in the import is asked for its members instead.

const { classesOf, importsOf, simpleName, source } = require('./class-members');
const { offsetAt, pointAt } = require('./usage-target');

// So many types are looked at, that in the import and those above it, and no longer text.
const MOST = 50, MAX_TEXT = 1024 * 1024;

/** The static import whose member is named at an offset: { name, type, typeAt }, the member, the type it is of and where that is named. */
function importedAt(text, offset) {
  const file = source(text), found = importsOf(file).find(item => item.isStatic && item.start <= offset && offset <= item.end); if (!found) return undefined;
  const [type, , member] = file.tokens.filter(token => found.start <= token.start && token.end <= found.end).slice(-4);
  return member.start <= offset && offset <= member.end && /^[\p{L}\p{Nl}_$]/u.test(member.value) ? { name: member.value, type: type.value, typeAt: type.start } : undefined;
}

/** Where the members are named that an import of this name brings along from a type. isAbove: the import names a type below it, which gets no static methods of interfaces. */
function staticMembers({ file: { text, parts }, node, members, isInterface }, name, isAbove) {
  const constants = parts.filter(part => part.type === 'constant' && part.parent === node.body).map(part => part.name).filter(range => text.slice(...range) === name);
  return [...constants, ...members.filter(({ kind, name: other, isStatic }) => other === name && kind !== 'constructor' && isStatic && !(isAbove && isInterface && kind === 'method')).map(({ nameAt }) => nameAt)];
}

/**
 * Where the members stand that a static import names at a position; nothing for any other place. definition(point) asks the engine for a
 * declaration in the document, request(method, params) for anything else; addressOf and uriOf turn an address into that of the engine and back.
 */
async function importedMembers(vscode, document, position, { definition, request, addressOf = String, uriOf = text => vscode.Uri.parse(text), token }) {
  const code = document.getText(), found = importedAt(code, offsetAt(code, position)); if (!found) return undefined;
  const [type] = [await definition(pointAt(code, found.typeAt)) ?? []].flat(); if (!type) return undefined;
  const queue = [{ uri: type.targetUri ?? type.uri, range: type.targetSelectionRange ?? type.targetRange ?? type.range, name: found.type }], seen = new Set();
  for (const { uri, range: { start }, name, item } of queue) {
    if (token?.isCancellationRequested || seen.size >= MOST) return undefined;
    const key = `${uri} ${name}`, isAbove = seen.size > 0; if (seen.has(key)) continue;
    seen.add(key);
    const text = await vscode.workspace.openTextDocument(uri).then(opened => opened.getText(), () => ''), at = offsetAt(text, start); if (!text || text.length > MAX_TEXT) continue;
    // For some classes of libraries the engine names only the file.
    const classes = classesOf(source(text)), own = classes.find(({ node }) => node.name[0] <= at && at <= node.name[1]) ?? classes.find(other => other.name === name); if (!own) continue;
    const places = staticMembers(own, found.name, isAbove), positionAt = offset => { const { line, character } = pointAt(text, offset); return new vscode.Position(line, character); };
    if (places.length) return places.map(range => new vscode.Location(uri, new vscode.Range(...range.map(positionAt))));
    const [asked] = item ? [item] : await request('textDocument/prepareTypeHierarchy', { textDocument: { uri: addressOf(uri) }, position: pointAt(text, own.node.name[0]) }) ?? [];
    for (const above of asked ? await request('typeHierarchy/supertypes', { item: asked }) ?? [] : []) queue.push({ uri: uriOf(above.uri), range: above.selectionRange, name: simpleName(above.name).split('$').at(-1), item: above });
  }
  return undefined;
}

module.exports = { importedAt, importedMembers };
