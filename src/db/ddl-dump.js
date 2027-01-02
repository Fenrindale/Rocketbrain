'use strict';

const fs = require('node:fs/promises'), path = require('node:path');
const { createHash } = require('node:crypto');
const { readDdl } = require('./ddl-files');
const { inOrder } = require('./table-ddl');
const { scriptOrder, viewReferences } = require('./jdbc-ddl');

// Dump to DDL Data Source (docs/desktop-04840-dump-to-ddl.md): the objects of a data source in SQL files, one for each. The ways to lay the
// files out are those New File Layout of DataGrip 2026.3 offers.
const LAYOUTS = ['database', 'type', 'schema', 'order', 'object'], QUALIFY = ['auto', 'never', 'always'], PLACES = ['column', 'table', 'after'];
const DEFAULT_LAYOUT = Object.freeze({ files: 'schema', root: '', qualify: 'auto', place: 'column' });

function normalLayout(value) {
  const one = (list, choice, other) => list.includes(choice) ? choice : other;
  return { files: one(LAYOUTS, value?.files, 'schema'), root: typeof value?.root === 'string' && value.root.length <= 4096 && path.isAbsolute(value.root) ? value.root : '',
    qualify: one(QUALIFY, value?.qualify, 'auto'), place: one(PLACES, value?.place, 'column') };
}

/** A name of an object as a name of a file on every system. */
function fileName(name) {
  const plain = String(name).replace(/[\\/:*?"<>|\u0000-\u001f]/gu, '_').replace(/[. ]+$/u, '_').slice(0, 150) || '_';
  return /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/iu.test(plain) ? `_${plain}` : plain;
}

/** What others may need first: sequences, tables, each after those it refers to, views, routines, triggers and events. An object with a `turn` says where it goes (readSchemaObjects of engine-definitions.js). */
function ordered(objects, dialect) {
  const by = (one, other) => one.name < other.name ? -1 : one.name > other.name ? 1 : 0, tables = objects.filter(object => object.kind === 'table');
  const links = new Map(tables.map(object => [object, readDdl([{ file: '', text: object.text }], { dialect }).schemas.flatMap(schema => schema.objects).flatMap(table => (table.foreignKeys ?? []).map(key => key.table))]));
  const of = (...kinds) => objects.filter(object => object.turn === undefined && kinds.includes(object.kind)).sort(by), given = turn => objects.filter(object => object.turn === turn);
  const views = of('view');
  if (views.length > 1) for (const view of views) links.set(view, viewReferences(view.text, dialect));
  const linked = list => inOrder(list, object => links.get(object) ?? []), among = given(0), named = list => list.map(object => ({ name: object.name, text: object.text, refs: links.get(object), object }));
  // A view can call a function and a function can read a view, so these stand in one order.
  const rows = among.length ? scriptOrder(named(linked(tables)), named(among), named(linked(views))).map(({ object }) => object) : [...linked(tables), ...linked(views)];
  return [...of('sequence'), ...given(-1), ...rows, ...of('procedure', 'function'), ...of('trigger'), ...of('event'), ...given(1)];
}

/** The texts of the objects { write } in a layout, and those without one. Nothing when it was cancelled. */
async function textsOf(objects, layout, { report, token } = {}) {
  const texts = [], without = [];
  for (const { write, ...object } of objects) {
    if (token?.isCancellationRequested) return undefined;
    report?.report?.({ message: object.name, increment: 100 / objects.length });
    const text = await write(layout);
    if (text === undefined && object.kind === 'view') { without.push(object); continue; }
    texts.push({ ...object, text });
  }
  if (!texts.length) throw Error('There is no definition to write.');
  return { texts, without };
}
const many = count => `${count} ${count === 1 ? 'file' : 'files'}`;
/** What is told after the files were written: how many, where, and what they lack. */
function told(made, count, root, { left = 0, removed = 0 } = {}) {
  const missing = left ? ` ${left === 1 ? 'One view has' : `${left} views have`} no text to write.` : '';
  const skipped = made.skipped?.size ? ` The files do not include definitions for: ${[...made.skipped].join(', ')}.` : '';
  const went = removed ? ` ${many(removed)} went to the recycle bin.` : '', notes = made.notes?.length ? ` ${made.notes.join(' ')}` : '';
  return `${many(count)} of ${made.name} ${count === 1 ? 'is' : 'are'} in ${root}.${went}${missing}${skipped}${notes}`;
}

/** The files of the objects { schema, kind, name, text }: [{ path, text, object }] with paths below the root, written with "/". `first` is the number the layout with order begins with. */
function filesOf(objects, layout, { dialect, first = 1 } = {}) {
  const taken = new Set();
  return ordered(objects, dialect).map((object, at) => {
    const { schema, kind, name, text } = object;
    const own = fileName(name), inside = schema ? [fileName(schema)] : [];
    // DataGrip puts the schemas of a source without databases into a directory of this name.
    const folders = { database: inside.length ? ['anonymous', ...inside] : [], type: inside.length ? [...inside, ['procedure', 'function'].includes(kind) ? 'routine' : kind] : [], schema: inside, order: [], object: [] }[layout.files];
    const base = [...folders, layout.files === 'order' ? `${String(at + first).padStart(3, '0')}-${own}` : own].join('/');
    let file = `${base}.sql`;
    for (let number = 2; taken.has(file.toLowerCase()); number++) file = `${base} (${number}).sql`;
    taken.add(file.toLowerCase());
    return { path: file, text: `${text.trimEnd()}\n`, object };
  });
}

/** What writing the files would do: those that are new, those that would replace another text, and those that are there already. */
async function compare(root, files) {
  const found = { made: [], replaced: [], same: [] };
  for (const file of files) {
    let before;
    try { before = await fs.readFile(path.join(root, file.path), 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    found[before === undefined ? 'made' : before === file.text ? 'same' : 'replaced'].push(file);
  }
  return found;
}
const signOf = text => createHash('sha256').update(text).digest('hex').slice(0, 20), lower = file => file.toLowerCase();
/** What is kept of the files of a dump: [{ path, schema, kind, name, sign }]. */
const keptOf = files => files.map(({ path: file, text, object }) => ({ path: file, schema: object.schema, kind: object.kind, name: object.name, sign: signOf(text) }));
/**
 * The files of an earlier dump that this one does not write any more, though it writes all of their schema: those of objects that are gone, and those that stand elsewhere in another layout. A file
 * that somebody changed in the meantime is left alone, and so is that of an object without a text (`left`).
 */
async function goneFiles(root, kept, files, { schemas = [], left = [] } = {}) {
  const now = new Set(files.map(file => lower(file.path))), found = [];
  for (const file of kept) {
    if (!schemas.includes(file.schema) || now.has(lower(file.path)) || left.some(object => object.schema === file.schema && object.kind === file.kind && object.name === file.name)) continue;
    const text = await fs.readFile(path.join(root, file.path), 'utf8').catch(() => undefined); if (text !== undefined && signOf(text) === file.sign) found.push(file);
  }
  return found;
}
async function write(root, files) {
  for (const file of files) {
    const target = path.join(root, file.path);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, file.text, 'utf8');
  }
}

module.exports = { DEFAULT_LAYOUT, LAYOUTS, QUALIFY, PLACES, compare, fileName, filesOf, goneFiles, keptOf, many, normalLayout, textsOf, told, write };
