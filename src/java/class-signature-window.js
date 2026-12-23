'use strict';

// Change Class Signature of the desktop build: the type parameters of a class in a window, and the change in the class and in all code
// that uses it. The Java engine has no such refactoring; it is asked where the class is used and what names mean. The edits are made by
// class-signature.js.

const path = require('node:path');
const M = require('./class-members');
const C = require('./class-signature');
const { isName } = require('./introduce');
const { Hint } = require('./refactoring-flows');
const { createTypeFlow } = require('./type-flow');
const { writtenType } = require('./type-migration');
const { pointAt } = require('./usage-target');

const TITLE = 'Change Class Signature', WITHOUT = { enum: 'An enum can\'t have type parameters.', '@interface': 'An annotation can\'t have type parameters.' };
/** Whether the code of a file names something by a simple name: not behind a dot, and not in an import. */
const isNamedIn = (file, simple) => { const imports = M.importsOf(file); return file.tokens.some((token, index) => token.value === simple && file.tokens[index - 1]?.value !== '.' && !imports.some(item => item.start <= token.start && token.start < item.end)); };

function createClassSignatureWindow(tools, shown, { agreed, joined, typesIn }, { isLeft }, { worldOf }) {
  const { vscode, ask, preview, write } = tools, siblingsOf = file => typesIn(path.dirname(vscode.Uri.parse(file.uri).fsPath));

  /** The types behind "extends" with their full names. A name that the engine doesn't know is looked for in the imports and the package. */
  async function fullText(flow, file, [start, end], siblings) {
    const { tokens } = file, words = [], inFile = name => { const [head] = name.split('.'), found = M.importsOf(file).find(item => !item.isStatic && item.simple === head); return found ? found.name + name.slice(head.length) : siblings.has(head) && file.package ? `${file.package}.${name}` : name; };
    for (let at = tokens.findIndex(token => token.start === start); tokens[at]?.end <= end; at++) {
      if (!isName(tokens[at].value) || ['@', '.'].includes(words.at(-1))) { words.push(tokens[at].value); continue; }
      let last = at; while (tokens[last + 1]?.value === '.' && isName(tokens[last + 2]?.value ?? '') && tokens[last + 2].end <= end) last += 2;
      const name = tokens.slice(at, last + 1).map(token => token.value).join(''), type = await flow.typeIn(file, tokens[at].start, tokens[last].end); words.push(type?.kind === 'class' ? type.name : type?.kind === 'variable' ? name : inFile(name)); at = last;
    }
    return C.joined(words);
  }

  /** The files that name the class or make an object of it, each with its places: Map of {file, usages}. The file of the class is always among them. */
  async function placesOf(world, file, own, count) {
    const files = new Map([[file.uri, { file, usages: [] }]]), seen = new Set();
    for (const offset of [own.node.name[0], ...own.members.filter(item => item.kind === 'constructor').map(item => item.nameAt[0])]) for (const place of await world.uses(file, offset)) {
      const one = place.file, usage = one === file && place.offset === offset ? undefined : C.usageAt(one, place.offset, own.name, count); if (!usage) continue;
      const { start, end } = one.tokens[usage.index], key = `${one.uri}:${start}`; if (seen.has(key)) continue; seen.add(key);
      if (!files.has(one.uri)) files.set(one.uri, { file: one, usages: [] }); files.get(one.uri).usages.push({ ...usage, uri: one.uri, range: { start: pointAt(one.text, start), end: pointAt(one.text, end) } });
    }
    for (const item of files.values()) item.siblings = await siblingsOf(item.file); return files;
  }

  /** at: where the refactoring began. found: the class whose name is there, which may stand in another file. */
  async function changeClass(at, found) {
    const { target } = found; if (target.isLibrary || found.uri.scheme !== 'file') throw new Hint('This class belongs to a library and can\'t be changed.');
    const world = worldOf(at), flow = createTypeFlow(world), file = await world.fileOf(found.uri), own = file && M.classIn(file, found.offset); if (own?.node.name[0] !== found.offset) throw new Hint('The signature of this class can\'t be changed.');
    if (WITHOUT[own.kind]) throw new Hint(WITHOUT[own.kind]);
    const list = C.parametersOf(file, own.node), siblings = await siblingsOf(file), bounds = []; for (const item of list) bounds.push(item.bound ? await fullText(flow, file, item.bound, siblings) : '');
    const isKept = row => row.from >= 0 && C.plain(row.bound) === bounds[row.from];
    const answer = await ask({ title: TITLE, width: 466, preview: true, help: false, focus: 'parameters', items: [{ kind: 'label', text: 'Change signature of ', code: target.title, tail: '.' },
      { kind: 'typeParameters', id: 'parameters', label: 'Parameters:', rows: list.map(({ name }, from) => ({ from, name, bound: bounds[from] })), height: 142 }] }, values => C.rowsProblem(values.parameters, isKept));
    if (!answer) return; const rows = answer.values.parameters; if (C.rowsProblem(rows, isKept).block) return;
    if (rows.length === list.length && rows.every((row, index) => row.from === index && row.name === list[index].name && isKept(row))) return;

    // What the typed names mean: a parameter with the number it had, or a class. The names in the window count before those that were there.
    const meanings = new Map(), problems = new Set();
    async function read(text, isBound) {
      const type = C.readType(text, isBound);
      for (const name of type.names.map(index => type.words[index])) {
        if (!meanings.has(name)) {
          const old = list.findIndex(item => item.name === name), row = rows.find(item => item.name === name) ?? rows.find(item => old >= 0 && item.from === old), from = row ? row.from : old;
          meanings.set(name, { row, from, type: row || from >= 0 ? undefined : await flow.typeFrom(name, file, own.node.name[0]).catch(() => undefined) });
        }
        // The code that uses the class still knows a parameter that goes away, the head of the class doesn't.
        const found = meanings.get(name); if (!found.type && !(isBound ? found.row : found.from >= 0)) problems.add(`There is no class '${name}' here. The name would be written as it is.`);
      }
      return type;
    }
    const heads = [], values = new Map(); for (const row of rows) { heads.push({ ...row, bound: isKept(row) ? undefined : row.bound && await read(row.bound, true) }); if (row.from < 0) values.set(row, await read(row.value)); }
    const files = await placesOf(world, file, own, list.length), fileName = path.basename(vscode.Uri.parse(file.uri).fsPath);
    for (const { name, line, isUsed } of C.conflictsOf(file, own, heads, files.get(file.uri).usages)) problems.add(isUsed ? `'${name}' is still used in line ${line} of ${fileName}.` : `'${name}' in line ${line} of ${fileName} would mean something else.`);
    if (!await agreed([...problems])) return;

    /** The whole change without the places that were excluded. */
    const build = (left = []) => {
      const changes = [], touched = [];
      for (const { file: one, usages, siblings: around } of files.values()) {
        const needed = new Map(), short = (name, offset) => {
          const { type } = meanings.get(name); if (type?.kind !== 'class') return undefined;
          const wanted = new Map(needed), text = writtenType(one, { kind: 'class', name: type.name, own: type.own }, { offset, siblings: around, needed: wanted }), fresh = [...wanted].filter(([key]) => !needed.has(key));
          // A new import would take over a name that the file has from elsewhere, a "*" or its package in another folder: the full name does not.
          if (fresh.some(([, item]) => isNamedIn(one, item.simple))) return type.name; for (const [key, item] of fresh) needed.set(key, item); return text;
        };
        const items = usages.filter(usage => !isLeft(left, usage)).flatMap(usage => C.usageItems(one, [usage], rows, list.length, (row, argument) => C.writtenWith(values.get(row), (name, isOpen) => { const { from } = meanings.get(name); return from >= 0 ? argument(from, isOpen) : short(name, one.tokens[usage.index].start); }))); touched.push(...items.map(item => item.usage));
        // The head of a class doesn't know the names of its members.
        if (one === file) items.push(...C.classItems(one, own, heads.map(row => ({ ...row, bound: row.bound && C.writtenWith(row.bound, name => meanings.get(name).row?.name ?? short(name, own.node.start - 1), true) }))));
        const edits = C.nested(one, items); if (edits.length) changes.push({ uri: vscode.Uri.parse(one.uri), text: one.text, edits: [...edits, ...M.importEdits(one, [...needed.values()])] });
      }
      return { plan: { files: joined(changes), resources: [] }, touched };
    };
    const { plan, touched } = build(); if (answer.action !== 'preview') { await write(plan, { label: TITLE }); return; }
    await preview({ caption: `${target.heading} to change signature`, name: own.name, detail: target.detail, icon: own.isInterface ? 'symbol-interface' : 'symbol-class', heading: 'References to be changed', places: await shown(touched.map(({ uri, range }) => ({ uri: vscode.Uri.parse(uri), range })), 'type') },
      left => write(build(left).plan, { label: TITLE }));
  }
  return { changeClass };
}

module.exports = { createClassSignatureWindow };
