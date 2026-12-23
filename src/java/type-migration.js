'use strict';

// Type Migration and Use Interface Where Possible (docs/desktop-03270-types.md): which written types change together, what doesn't fit
// afterwards, and the edits. What types flow where is read by type-flow.js.

const M = require('./class-members');
const { partsAround } = require('./java-syntax');
const { classType, declared, keyOf, same, seen, textOf, typedPlaces } = require('./type-flow');

const isWithin = (inner, outer) => outer[0] <= inner[0] && inner[1] <= outer[1];
/** What a written type belongs to; a type inside another one belongs to the same. */
const ownersAt = (file, range) => typedPlaces(file).filter(item => isWithin(range, item.range)).flatMap(item => item.owners);
/** The whole written type around a place of a file, or around the name it declares. */
function typeAround(file, offset) {
  const list = typedPlaces(file); return list.find(item => item.owners.some(owner => owner.kind === 'declaration' && owner.offset <= offset && offset <= owner.offset + declared(file, owner.offset).name.length)) ?? list.filter(item => item.range[0] <= offset && offset <= item.range[1] && item.owners.some(owner => owner.kind === 'declaration')).sort((a, b) => (a.range[1] - a.range[0]) - (b.range[1] - b.range[0]))[0];
}
const methodLabel = (file, node) => `${file.text.slice(...node.name)}(${node.parameters.map(item => /\.\.\.$/u.test(item.type ?? '') ? item.type : M.simpleName(item.type ?? '')).join(', ')})`;
/** What a declaration is called in the windows: {what: 'field', name, isReturn, where: 'demo.Cart.add()'}. */
function describe(file, owner) {
  const own = M.classIn(file, owner.offset ?? owner.node.start), path = own?.fullName ?? ''; if (owner.kind === 'expression') return { what: { cast: 'cast', creation: 'new', 'new-array': 'new', instanceof: 'instanceof' }[owner.node.type] ?? 'expression', name: '', where: path };
  const item = declared(file, owner.offset), method = partsAround(file.parts, owner.offset).find(node => node.type === 'method' && node.name), where = method && item.kind !== 'field' ? `${path}.${file.text.slice(...method.name)}()` : path;
  if (item.kind === 'method') return { what: 'method', name: methodLabel(file, item.node), isReturn: true, where: path }; if (item.kind === 'field') return { what: 'field', name: item.name, where: path };
  return { what: ['parameter', 'lambda'].includes(item.kind) ? 'parameter' : item.kind === 'component' ? 'record component' : 'variable', name: item.name, where };
}

/** The effects of all that a written type belongs to. */
async function effectsOf(flow, { file, range }, view) {
  const all = []; for (const owner of ownersAt(file, range)) all.push(...await flow.effects(owner, view));
  return all.filter((item, index) => all.findIndex(other => other.kind === item.kind && other.file === item.file && other.start === item.start && other.end === item.end && (item.kind === 'conflict' || other.to.key === item.to.key && same(other.type, item.type))) === index);
}

/**
 * The types that have to change with one. root: {file, range}; type: its new type; isOff(key): types that stay as they are. Answers
 * {items: [{key, file, range, from, to, parent, places: [{file, start, end, why}], conflicts: [{file, start, end, from, to}]}]}, the root first.
 */
async function migrate(flow, world, { file, range }, type, { isOff = () => false, cancelled = () => false } = {}) {
  const items = new Map(), view = new Map(), add = (item, to) => { items.set(item.key, { places: [], conflicts: [], ...item, to }); view.set(item.key, to); };
  add({ key: keyOf(file, range), file, range, from: await flow.typeIn(file, ...range, { kind: 'root' }) }, type);
  for (let isNew = true, round = 0; isNew && round < 12; round++) {
    isNew = false;
    for (const item of items.values()) {
      if (cancelled()) return undefined; item.conflicts = [];
      for (const effect of await effectsOf(flow, item, view)) {
        const { file: at, start, end } = effect, place = { file: at, start, end }; if (effect.kind === 'conflict') { item.conflicts.push({ ...place, from: effect.from, to: effect.to }); continue; }
        const { to, type: next, why } = effect, known = items.get(to.key), conflict = { ...place, from: why === 'read' ? next : to, to: why === 'read' ? to : next };
        if (known) { if (same(known.to, next)) { if (!known.places.some(one => one.file === at && one.start === start)) known.places.push({ ...place, why }); } else item.conflicts.push(conflict); continue; }
        // Types that would stand inside one that changes anyway go with it.
        if (!world.isOwn(to.file) || isOff(to.key) || [...items.values()].some(one => one.file === to.file && isWithin(to.range, one.range))) { item.conflicts.push(conflict); continue; }
        add({ key: to.key, file: to.file, range: to.range, from: to, parent: item.key, places: [{ ...place, why }] }, next); isNew = true;
      }
    }
  }
  const list = [...items.values()]; return { items: list.filter(item => !list.some(other => other !== item && other.file === item.file && isWithin(item.range, other.range))) };
}

/**
 * Where a class can be written as one of those above it. places: the uses of the class; parent: the full name of the other type.
 * Answers {items: [{key, file, range, from, to, owners}]}.
 */
async function useInstead(flow, own, places, parent, { withInstanceof = false, cancelled = () => false } = {}) {
  const candidates = new Map();
  for (const { file, offset } of places) {
    const around = typedPlaces(file).filter(item => item.range[0] <= offset && offset < item.range[1]).sort((a, b) => (a.range[1] - a.range[0]) - (b.range[1] - b.range[0]))[0]; if (!around) continue;
    let found; const look = type => { if (!type) return; if (type.key && type.kind === 'class' && type.name === own.fullName && type.range[0] <= offset && offset < type.range[1]) found = type; for (const inner of [...type.args ?? [], type.of, type.extends, type.super]) look(inner); }; look(await flow.typeIn(file, ...around.range, around.owners[0])); if (!found) continue;
    const isMade = around.owners.some(owner => owner.kind === 'expression' && owner.node.type === 'creation') && found.range[0] === around.range[0] && found.range[1] === around.range[1], isTested = around.owners.some(owner => owner.kind === 'expression' && owner.node.type === 'instanceof'); if (isMade || isTested && !withInstanceof) continue;
    const to = parent === 'java.lang.Object' ? classType(parent) : await flow.asSuper(found, parent); if (to) candidates.set(found.key, { key: found.key, file, range: found.range, from: found, to: { kind: 'class', name: to.name, own: to.own, ...to.args && (found.args || !M.classIn(own.file, own.node.name[0]).head.generics) ? { args: to.args } : {} }, owners: around.owners, needs: new Set(), isFixed: false });
  }
  for (const item of candidates.values()) {
    if (cancelled()) return undefined;
    for (const effect of await effectsOf(flow, item, new Map([[item.key, item.to]]))) { const other = effect.kind === 'need' && candidates.get(effect.to.key); if (other && same(other.to, effect.type)) item.needs.add(other.key); else { item.isFixed = true; item.because = effect; break; } }
  }
  for (let isNew = true; isNew;) { isNew = false; for (const item of candidates.values()) if (!item.isFixed && [...item.needs].some(key => candidates.get(key).isFixed)) item.isFixed = isNew = true; }
  return { items: [...candidates.values()].filter(item => !item.isFixed), kept: [...candidates.values()].filter(item => item.isFixed) };
}

/** Whether the code of a file says a name by itself: outside of its imports, and not behind a dot, where it is a member of something. */
function saysName(file, name) { const imports = M.importsOf(file); return file.tokens.some((token, index) => token.value === name && file.tokens[index - 1]?.value !== '.' && !imports.some(item => item.start <= token.start && token.start < item.end)); }
/** A type as it is written in a file. needed: gets the imports for it. siblings: the types of the file's package. */
function writtenType(file, type, { offset = 0, siblings = new Set(), needed = new Map() } = {}) {
  const write = one => writtenType(file, one, { offset, siblings, needed }); if (type.kind === 'array') return `${write(type.of)}[]`; if (type.kind === 'wild') return type.extends ? `? extends ${write(type.extends)}` : type.super ? `? super ${write(type.super)}` : '?'; if (type.kind !== 'class') return type.name;
  const args = type.args?.length ? `<${type.args.map(write).join(', ')}>` : '', segments = type.name.split('.'), inPackage = type.own ? type.own.file.package ?? '' : segments.filter(item => !/^\p{Lu}/u.test(item)).join('.'), path = inPackage ? type.name.slice(inPackage.length + 1) : type.name, [head] = path.split('.'), top = inPackage ? `${inPackage}.${head}` : head;
  const imports = M.importsOf(file).filter(item => !item.isStatic), simple = path.slice(path.lastIndexOf('.') + 1); if (imports.some(item => item.name === type.name)) return simple + args;
  // Inside the class that holds it, the short name is enough.
  const around = partsAround(file.parts, offset).filter(node => node.type === 'type').map(node => M.classIn(file, node.name[0]).fullName), outer = type.name.slice(0, Math.max(0, type.name.lastIndexOf('.'))); if (path.includes('.') && around.includes(outer)) return simple + args;
  const ours = new Set(file.parts.filter(node => node.type === 'type').map(node => file.text.slice(...node.name))), direct = imports.find(item => item.simple === head); if (direct) return (direct.name === top ? path : type.name) + args;
  if (inPackage === (file.package ?? '')) return path + args; if (ours.has(head)) return type.name + args; if (inPackage === 'java.lang') return (siblings.has(head) ? type.name : path) + args;
  if (imports.some(item => item.simple === '*' && item.name.slice(0, -2) === inPackage) && !siblings.has(head)) return path + args; const other = [...needed.values()].find(item => item.file === file && item.simple === head);
  if (other && other.name !== top || siblings.has(head) && file.tokens.some(token => token.value === head)) return type.name + args;
  // An import would take the name over from wherever the code has it now: a "*", the package in another folder, a class above. The full name does not.
  if (saysName(file, head)) return type.name + args; needed.set(`${file.uri} ${top}`, { file, name: top, simple: head, isStatic: false }); return path + args;
}

/** The edits for changed types: [{file, edits, after}]. siblingsOf(file): the types of its package. */
async function editsOf(items, siblingsOf = async () => new Set()) {
  const files = new Map(); for (const item of items) { if (!files.has(item.file)) files.set(item.file, []); files.get(item.file).push(item); } const all = [];
  for (const [file, list] of files) {
    const needed = new Map(), siblings = await siblingsOf(file), edits = list.map(item => {
      const text = file.text.slice(...item.range), isOpen = /\.\.\.\s*$/u.test(text) && item.to.kind === 'array', next = isOpen ? `${writtenType(file, item.to.of, { offset: item.range[0], siblings, needed })}...` : writtenType(file, item.to, { offset: item.range[0], siblings, needed }); return { start: item.range[0], end: item.range[1], text: next };
    }).filter(edit => file.text.slice(edit.start, edit.end) !== edit.text);
    if (!edits.length) continue; const draft = M.changed(file.text, edits), gone = M.unusedImports(file.text, draft); let extra = [...M.importEdits(file, [...needed.values()])];
    // Imports that nothing uses any more go; their places are those of the old text, before every edit.
    for (const item of M.importsOf(file)) if (gone.some(edit => draft.slice(edit.start, edit.end).trim() === item.text) && !item.isStatic) extra.push(lineOf(file.text, item));
    const inserts = extra.filter(edit => edit.start === edit.end), removals = extra.filter(edit => edit.start !== edit.end); extra = [...inserts.filter(edit => !removals.some(other => other.start < edit.start && edit.start < other.end)), ...removals]; all.push({ file, edits: [...extra, ...edits].sort((a, b) => a.start - b.start || a.end - b.end) });
  }
  return all.map(item => ({ ...item, after: M.changed(item.file.text, item.edits) }));
}
const lineOf = (text, { start, end }) => { const next = /^[ \t]*\r?\n/u.exec(text.slice(end))?.[0].length ?? 0; return { start, end: end + next, text: '' }; };

module.exports = { describe, editsOf, migrate, ownersAt, seen, textOf, typeAround, useInstead, writtenType };
