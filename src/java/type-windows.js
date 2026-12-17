'use strict';

// Type Migration and Use Interface Where Possible: their windows, the preview of a migration, and what the Java engine knows about names
// for src/java/type-flow.js (docs/desktop-03270-types.md).

const path = require('node:path');
const M = require('./class-members');
const G = require('./type-migration');
const { createTypeFlow, declared, textOf } = require('./type-flow');
const { Hint } = require('./refactoring-flows');
const { offsetAt, pointAt } = require('./usage-target');

const MIGRATION_WINDOW = 'rocketbrain.desktop.typeMigrationWindow', OBJECT = 'java.lang.Object';
const ICONS = { field: 'symbol-field', method: 'symbol-method', parameter: 'symbol-parameter', variable: 'symbol-variable', 'record component': 'symbol-field' };
const isJava = uri => uri.scheme === 'file' && /\.java$/iu.test(uri.path);

function createTypeWindows(tools, shown, classes, methods, { usages }) {
  const { vscode, java, request, execute, place, ask, read, write, settings, keep, pointOf } = tools, { agreed, typesIn } = classes;

  /** What type-flow.js asks: names, uses and overriding methods, each once. The files are those of one run. */
  function worldOf(at) {
    const files = new Map(), named = new Map(), used = new Map(), families = new Map(), once = (map, key, make) => { if (!map.has(key)) map.set(key, make()); return map.get(key); };
    const classesOf = file => file.parts.filter(node => node.type === 'type' && node.body).map(node => M.classIn(file, node.name[0]));
    // The engine writes the drive of a file in another way than the editor does: one file must not become two.
    const nameOf = value => /^file:/iu.test(String(value)) ? String(vscode.Uri.parse(String(value))) : String(value);
    const fileOf = given => once(files, nameOf(given), async () => {
      const value = nameOf(given), uri = vscode.Uri.parse(value), isOwn = isJava(uri) && !!vscode.workspace.getWorkspaceFolder(uri), text = isOwn ? String(uri) === String(at.uri) ? at.text : await read(uri) : isJava(uri) ? await read(uri) : await request('java/classFileContents', { uri: value }); if (!text) return undefined;
      const file = Object.assign(M.source(text), { uri: value, isOwn }); for (const own of classesOf(file)) if (!named.has(own.fullName)) named.set(own.fullName, Promise.resolve(own)); return file;
    }).catch(() => undefined);
    async function define(file, offset) {
      const index = file.tokens.findIndex(token => token.start === offset), isBehind = file.tokens[index - 1]?.value === '::';
      const [found] = await request('textDocument/definition', { textDocument: { uri: file.uri }, position: pointAt(file.text, offset + (isBehind ? 1 : 0)) }) ?? []; if (!found) return undefined;
      const target = await fileOf(found.targetUri ?? found.uri); if (!target) return undefined; const range = found.targetSelectionRange ?? found.range, start = offsetAt(target.text, range.start), own = M.classIn(target, start); if (!own) return undefined;
      if (!target.isOwn && !range.start.line && !range.start.character) return { file: target, offset: 0, own, isUnsure: true };
      // The ranges of library classes may begin before the name.
      const isHead = own.start <= start && start <= own.node.name[0], member = own.members.find(item => item.nameAt?.[0] === start) ?? (isHead || target.isOwn ? undefined : own.members.find(item => item.nameAt && item.start <= start && start < item.nameAt[1])), isType = !member && (target.isOwn ? own.node.name[0] === start : isHead);
      return { file: target, offset: member ? member.nameAt[0] : isType ? own.node.name[0] : start, own, member, isType };
    }
    const classNamed = name => once(named, name, async () => {
      const dot = name.lastIndexOf('.'), simple = name.slice(dot + 1), outer = name.slice(0, Math.max(0, dot)), list = await request('workspace/symbol', { query: name }) ?? [], found = list.find(item => item.name === simple && (item.containerName ?? '') === outer && item.location?.uri); if (!found) return undefined;
      const file = await fileOf(found.location.uri); return file && classesOf(file).find(own => own.fullName === name);
    });
    const uses = (file, offset) => once(used, `${file.uri}:${offset}`, async () => methods.placesOf({ read: uri => fileOf(uri) }, { uri: vscode.Uri.parse(file.uri), text: file.text, offset }));
    /** A method with the ones beside it: the one it overrides and those that override it. */
    const family = (file, offset) => once(families, `${file.uri}:${offset}`, async () => {
      const own = M.classIn(file, offset), member = own.members.find(item => item.nameAt?.[0] === offset), list = [{ file, offset }], lambdas = []; let isOpen = false; if (member && (member.kind !== 'method' || member.isStatic || member.visibility === 'private')) return { declarations: list, lambdas, isOpen };
      const word = file.tokens.find(token => token.start === offset).value, position = { textDocument: { uri: file.uri }, position: pointAt(file.text, offset) }, add = (other, start, isAbove) => { const node = other.parts.find(item => item.type === 'method' && item.name && item.start <= start && start <= item.name[1] && other.text.slice(...item.name) === word); if (node && !list.some(item => item.file === other && item.offset === node.name[0])) list.push({ file: other, offset: node.name[0], isAbove }); return node; };
      for (const item of await java.navigationLocations('super', position) ?? []) { const other = await fileOf(item.uri); if (!other?.isOwn) isOpen = true; else add(other, offsetAt(other.text, item.range.start), true); }
      for (const item of await java.navigationLocations('implementation', position) ?? []) {
        const other = await fileOf(item.uri), start = other && offsetAt(other.text, item.range.start); if (!other?.isOwn) continue;
        if (other.parts.some(node => node.type === 'lambda' && node.start === start)) { if (!lambdas.some(one => one.file === other && one.offset === start)) lambdas.push({ file: other, offset: start }); } else if (other !== file || start !== offset) add(other, start, false);
      }
      return { declarations: list, lambdas, isOpen };
    });
    return { fileOf, define, classNamed, uses, family, isOwn: file => file.isOwn };
  }
  const siblingsOf = file => typesIn(path.dirname(vscode.Uri.parse(file.uri).fsPath));
  const planOf = files => ({ files: files.map(item => ({ uri: vscode.Uri.parse(item.file.uri), before: item.file.text, after: item.after, edits: item.edits })), resources: [] });
  const placeOf = ({ file, start, end }) => ({ uri: vscode.Uri.parse(file.uri), range: { start: pointAt(file.text, start), end: pointAt(file.text, end) } });
  /** Work that can take a while, with a way out. */
  const working = (title, run) => vscode.window.withProgress ? vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title, cancellable: true }, (_progress, token) => run(() => token.isCancellationRequested)) : run(() => false);
  function trusted() { if (!vscode.workspace.isTrusted) throw new Hint('Trust this project before changing its code.'); }

  // ----- Type Migration

  async function typeMigration(before) {
    const at = place(), world = worldOf(at), flow = createTypeFlow(world), file = await world.fileOf(at.uri), found = file && G.typeAround(file, at.caret);
    if (!found) throw new Hint('Put the caret on a field, a variable, a parameter or a method first.');
    const owner = found.owners.find(item => item.kind === 'declaration' && item.offset <= at.caret && at.caret <= item.offset + declared(file, item.offset).name.length) ?? found.owners.find(item => item.kind === 'declaration'), item = declared(file, owner.offset), now = await flow.typeIn(file, ...found.range, owner), about = G.describe(file, owner);
    if (item.kind === 'component') throw new Hint('The type of a record component can\'t be changed here.'); if (item.dims) throw new Hint('Write the brackets behind the type first.');
    const old = textOf(now, true), scopes = await usages.scopes().catch(() => undefined) ?? [{ id: 'project', label: 'Project Files' }], saved = settings().typeMigration ?? {}, types = new Map(), typed = text => { const word = text.trim(); if (!types.has(word)) types.set(word, flow.typeFrom(word, file, owner.offset)); return types.get(word); };
    const answer = await ask({ title: 'Type Migration', width: 379, height: 225, preview: true, focus: 'type', items: [{ kind: 'label', text: `Migrate ${about.isReturn ? 'return ' : ''}type ${textOf(now)} of ${about.what} ${about.name} to` }, { kind: 'field', id: 'type', value: before?.type ?? old, code: true, names: [...new Set([old, ...saved.types ?? []])] },
      { kind: 'list', id: 'scope', label: 'Choose scope where change signature may occur:', value: before?.scope ?? 'project', options: scopes.map(one => ({ id: one.id, label: one.label, off: one.off === true })), more: true }] },
    async values => { const type = await typed(values.type).catch(() => undefined), isVoid = type?.kind === 'primitive' && type.name === 'void'; return { block: !type || isVoid || textOf(type, true) === old }; });
    if (!answer) return; trusted(); const { values } = answer, type = await typed(values.type); if (!type) throw new Hint('This type can\'t be read.');
    await keep('typeMigration', { types: [values.type.trim(), ...(saved.types ?? []).filter(one => one !== values.type.trim())].slice(0, 10) });
    const isIn = values.scope && values.scope !== 'project' ? await scopeOf(values.scope, at) : () => true;
    const made = await working('Looking for types that change too', cancelled => G.migrate(flow, world, { file, range: found.range }, type, { isOff: key => !isIn(key.slice(0, key.lastIndexOf(':'))), cancelled })); if (!made) return;
    const build = async (left = []) => planOf(await G.editsOf(made.items.filter(one => !left.includes(one.key)), siblingsOf)), label = 'Type Migration', conflicts = made.items.flatMap(one => one.conflicts);
    if (answer.action !== 'preview') { if (await agreed([...new Set(conflicts.map(saying))])) await write(await build(), { label }); return; }
    const again = async () => { tools.from(await vscode.workspace.openTextDocument(at.uri), owner.offset); return typeMigration({ type: values.type.trim(), scope: values.scope }); };
    await execute(MIGRATION_WINDOW, { id: 'type-migration', title: [{ text: `Migrate Type of ${about.what} ` }, { text: about.name, isStrong: true }, { text: ` from '${short(now)}' to '${short(type)}'` }], rows: made.items.map(rowOf),
      actions: tools.offer([['Migrate', async left => write(await build(left), { label })], ['Cancel'], ['Rerun Type Migration', again]]) });
  }
  const short = type => textOf(type.kind === 'class' ? { ...type, args: undefined } : type);
  const lineOf = ({ file, start }) => pointAt(file.text, start).line + 1;
  const wordsOf = ({ file, start, end }) => file.text.slice(start, end).replace(/\s+/gu, ' ').slice(0, 60);
  const saying = item => `Line ${lineOf(item)} of ${item.file.uri.split('/').at(-1)}: '${wordsOf(item)}' ${because(item)}`;
  const because = ({ from, to }) => from && to && textOf(from) !== '?' && textOf(to) !== '?' ? `doesn't go from '${textOf(from)}' to '${textOf(to)}'.` : 'doesn\'t fit the new type.';
  function rowOf(item) {
    const owner = G.ownersAt(item.file, item.range).find(one => one.kind === 'declaration') ?? G.ownersAt(item.file, item.range)[0], about = G.describe(item.file, owner);
    const kindOf = ({ file, start, end, why }) => !/^[\p{L}\p{N}_$.\s]+$/u.test(file.text.slice(start, end)) ? 'Unclassified' : why === 'write' ? 'Value write' : 'Value read', at = owner.kind === 'declaration' ? { file: item.file, start: owner.offset, end: owner.offset + declared(item.file, owner.offset).name.length } : { file: item.file, start: item.range[0], end: item.range[1] };
    return { key: item.key, parent: item.parent, name: about.name || about.what, where: `of ${about.where}`, icon: ICONS[about.what] ?? 'symbol-misc', at: pointOf(placeOf(at)), places: item.places.map(one => pointOf(placeOf(one), kindOf(one))), conflicts: item.conflicts.map(one => ({ ...pointOf(placeOf(one), 'Unclassified'), note: `'${wordsOf(one)}' ${because(one)}` })) };
  }
  /** Whether a file belongs to a scope. The files are asked for once, all together. */
  async function scopeOf(id, at) {
    const uris = await vscode.workspace.findFiles('**/*.java', '**/{node_modules,target,build,out,bin,.git,.gradle}/**', 20000), isIn = await usages.filesOf({ id }, at.uri, uris), inside = new Set(uris.filter(uri => isIn(uri)).map(String)); return uri => inside.has(uri);
  }

  // ----- Use Interface Where Possible

  async function useInterface() {
    const session = classes.start(), { at } = session, world = worldOf(at), flow = createTypeFlow(world), file = await world.fileOf(at.uri), own = M.classIn(file, session.own.node.name[0]), above = await parentsOf(flow, own);
    const answer = await ask({ title: 'Use Interface Where Possible', width: 314, height: 166 + 24 * Math.min(6, Math.max(2, above.length)), preview: true, focus: 'type', items: [{ kind: 'label', text: `Change usages of ${own.fullName} to:` }, { kind: 'choices', id: 'type', label: 'Type', value: above[0], options: above.map(name => ({ id: name, label: name, icon: 'symbol-class' })), height: 22 * Math.min(6, Math.max(2, above.length)) + 4 },
      { kind: 'check', id: 'tested', label: 'Use interface/superclass in instanceof', on: settings().useInterface?.tested === true }] }); if (!answer) return;
    trusted(); const { values } = answer, parent = values.type; await keep('useInterface', { tested: values.tested });
    const found = await working('Looking for usages that can change', async cancelled => G.useInstead(flow, own, await world.uses(file, own.node.name[0]), parent, { withInstanceof: values.tested, cancelled })); if (!found) return;
    if (!found.items.length) throw new Hint(`No usage of '${own.name}' can become '${parent.slice(parent.lastIndexOf('.') + 1)}'.`);
    const places = found.items.map(item => { const { tokens } = item.file, name = tokens.find(token => token.start >= item.range[0] && token.value === own.name) ?? { start: item.range[0], end: item.range[1] }; return { ...placeOf({ file: item.file, start: name.start, end: name.end }), item }; });
    const build = async (left = []) => planOf(await G.editsOf(places.filter(one => !left.some(other => other.uri === String(one.uri) && other.line === one.range.start.line + 1 && other.column === one.range.start.character + 1)).map(one => one.item), siblingsOf));
    if (answer.action !== 'preview') return write(await build(), { label: 'Use Interface Where Possible' });
    return tools.preview({ caption: `Class whose usages become ${parent}`, name: own.name, detail: own.file.package ? `of ${own.file.package}` : undefined, icon: own.isInterface ? 'symbol-interface' : 'symbol-class', heading: 'Usages to be changed', places: await shown(places, 'type') }, async left => write(await build(left), { label: 'Use Interface Where Possible' }));
  }
  /** The full names of the classes and interfaces above a class, near ones first, Object last. */
  async function parentsOf(flow, own) {
    const names = [], queue = [own]; while (queue.length && names.length < 60) { const next = queue.shift(); for (const item of [...next.head.extends?.items ?? [], ...next.head.implements?.items ?? []]) { const type = await flow.typeIn(next.file, item.start, item.end); if (type?.kind !== 'class' || names.includes(type.name) || type.name === own.fullName) continue; names.push(type.name); const above = type.own ?? await flow.classNamed(type.name); if (above) queue.push(above); } }
    return [...names.filter(name => name !== OBJECT), OBJECT];
  }
  return { typeMigration: () => typeMigration(), useInterface, parentsOf, worldOf };
}

module.exports = { MIGRATION_WINDOW, createTypeWindows };
