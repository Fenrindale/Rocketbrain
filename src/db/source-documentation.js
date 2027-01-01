'use strict';

const { KINDS } = require('./source-tree');

// The words of Quick Documentation on a data source (docs/desktop-04380-data-source-documentation.md): what the data source is,
// then how many objects of each kind it holds. The kinds come in the order DataGrip 2026.3 showed them for a SQLite file; a kind
// it did not show comes after them.
const NAMES = [['schema', 'schema', 'schemas'], ['table', 'table', 'tables'], ['view', 'view', 'views'], ['module', 'module', 'modules'],
  ['routine', 'routine', 'routines'], ['sequence', 'sequence', 'sequences'], ['object type', 'object type', 'object types'],
  ['package', 'package', 'packages'], ['synonym', 'synonym', 'synonyms'], ['constant', 'constant', 'constants'], ['virtual table', 'virtual table', 'virtual tables'], ['collation', 'collation', 'collations'],
  ...KINDS.filter(([kind]) => !['table', 'view', 'virtual table'].includes(kind)).map(([kind, plural]) => [kind, kind, plural])];

/** `outline` is what the tree shows below the data source: { schemas: [{ objects: [{ kind }] }], server: { collations, modules, routines } }. */
function sourceDocumentation({ title, dialect, product, version, caseSensitivity, driver, outline }) {
  const counts = new Map(), add = (kind, count) => { if (count > 0) counts.set(kind, (counts.get(kind) ?? 0) + count); };
  add('schema', outline?.schemas?.length ?? 0);
  for (const schema of outline?.schemas ?? []) for (const object of schema.objects ?? []) add(object.kind, 1);
  for (const [kind, , plural] of NAMES) add(kind, outline?.server?.[plural]?.length ?? 0);
  const known = NAMES.map(([kind]) => kind), kinds = [...known, ...[...counts.keys()].filter(kind => !known.includes(kind))];
  const contents = kinds.filter(kind => counts.has(kind)).map(kind => {
    const count = counts.get(kind), [, one, many] = NAMES.find(([name]) => name === kind) ?? [kind, kind, kind];
    return `${count} ${count === 1 ? one : many}`;
  });
  const rows = [['Dialect', dialect], null, ...product ? [['DBMS', version ? `${product} (ver. ${version})` : product]] : [],
    ...caseSensitivity ? [['Case sensitivity', caseSensitivity]] : [], ...driver ? [['Driver', driver]] : []];
  return { title, rows, contents };
}

module.exports = { sourceDocumentation };
