'use strict';

const fs = require('node:fs/promises'), path = require('node:path');
const { readDdl } = require('./ddl-files');
const { inOrder } = require('./table-ddl');
const { viewReferences } = require('./jdbc-ddl');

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

/** What others may need first: sequences, tables, each after those it refers to, views, routines, triggers and events. */
function ordered(objects, dialect) {
  const by = (one, other) => one.name < other.name ? -1 : one.name > other.name ? 1 : 0, tables = objects.filter(object => object.kind === 'table');
  const links = new Map(tables.map(object => [object, readDdl([{ file: '', text: object.text }], { dialect }).schemas.flatMap(schema => schema.objects).flatMap(table => (table.foreignKeys ?? []).map(key => key.table))]));
  const of = (...kinds) => objects.filter(object => kinds.includes(object.kind)).sort(by);
  const views = of('view');
  if (views.length > 1) for (const view of views) links.set(view, viewReferences(view.text, dialect));
  return [...of('sequence'), ...inOrder(tables, object => links.get(object)), ...inOrder(views, object => links.get(object) ?? []), ...of('procedure', 'function'), ...of('trigger'), ...of('event')];
}

/** The files of the objects { schema, kind, name, text }: [{ path, text }] with paths below the root, written with "/". */
function filesOf(objects, layout, { dialect } = {}) {
  const taken = new Set();
  return ordered(objects, dialect).map(({ schema, kind, name, text }, at) => {
    const own = fileName(name), inside = schema ? [fileName(schema)] : [];
    // DataGrip puts the schemas of a source without databases into a directory of this name.
    const folders = { database: inside.length ? ['anonymous', ...inside] : [], type: inside.length ? [...inside, ['procedure', 'function'].includes(kind) ? 'routine' : kind] : [], schema: inside, order: [], object: [] }[layout.files];
    const base = [...folders, layout.files === 'order' ? `${String(at + 1).padStart(3, '0')}-${own}` : own].join('/');
    let file = `${base}.sql`;
    for (let number = 2; taken.has(file.toLowerCase()); number++) file = `${base} (${number}).sql`;
    taken.add(file.toLowerCase());
    return { path: file, text: `${text.trimEnd()}\n` };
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
async function write(root, files) {
  for (const file of files) {
    const target = path.join(root, file.path);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, file.text, 'utf8');
  }
}

module.exports = { DEFAULT_LAYOUT, LAYOUTS, QUALIFY, PLACES, compare, fileName, filesOf, normalLayout, write };
