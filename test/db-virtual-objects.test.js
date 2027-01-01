'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../src/db/virtual-objects');

// The form DataGrip 2026.3 writes, with names of our own.
const written = `<?xml version="1.0" encoding="UTF-8"?>
<data>
  <object-set>
    <table path="library.public.loan">
      <column name="weeks" expr="days / 7.0"/>
      <table path="library.public.book" from="days" to="shelf_id"/>
      <table path="library.public.book" name="loan_book" from="book_id,shelf_id" to="id,shelf_id"/>
    </table>
    <schema path="library.public">
      <view name="late" query="select id, reader from loan where days &gt; 4"/>
    </schema>
  </object-set>
</data>
`;
const table = (name, columns, more = {}) => ({ name, columns: columns.split(' ').map(column => ({ name: column })), ...more });
const library = () => ({ catalog: 'library', schema: 'public', tables: [table('shelf', 'id label'),
  table('book', 'id shelf_id title', { foreignKeys: [{ name: 'book_shelf', table: 'shelf', columns: ['shelf_id'], referenced: ['id'] }] }), table('loan', 'id book_id shelf_id reader days')] });
const loan = { catalog: 'library', schema: 'public', name: 'loan' }, plain = list => list.map(({ node, ...rest }) => rest);

test('a file is read and written as it was', () => {
  const root = V.parseExternal(written), { tables, schemas } = V.contentsOf(root);
  assert.deepEqual(tables[0].path, ['library', 'public', 'loan']);
  assert.deepEqual(plain(tables[0].columns), [{ name: 'weeks', expression: 'days / 7.0' }]);
  assert.deepEqual(plain(tables[0].keys), [{ name: undefined, target: ['library', 'public', 'book'], from: ['days'], to: ['shelf_id'] }, { name: 'loan_book', target: ['library', 'public', 'book'], from: ['book_id', 'shelf_id'], to: ['id', 'shelf_id'] }]);
  assert.deepEqual(plain(schemas[0].views), [{ name: 'late', query: 'select id, reader from loan where days > 4' }]);
  assert.equal(V.serializeExternal(root), written);
  assert.equal(V.serializeExternal(V.parseExternal('')), '<?xml version="1.0" encoding="UTF-8"?>\n<data/>\n');
});

test('what is not known here stays in the file', () => {
  const text = written.replace('<table path="library.public.loan">', '<!-- by hand -->\n    <table path="library.public.loan" color="red">').replace('to="shelf_id"/>', 'to="shelf_id" note="a &quot;b&quot;"/>').replace('</data>', '  <other a="1">\n    <deep/>\n  </other>\n</data>');
  const root = V.parseExternal(text); assert.equal(V.serializeExternal(root), text);
  const next = V.changeExternal(root, { kind: 'column', address: loan, before: { name: 'weeks' } }), out = V.serializeExternal(next);
  assert.ok(!out.includes('weeks') && out.includes('<!-- by hand -->') && out.includes('color="red"') && out.includes('<deep/>') && out.includes('note="a &quot;b&quot;"'));
  // A changed key keeps the attribute that somebody else gave it.
  const key = { target: ['library', 'public', 'book'], from: ['days'], to: ['shelf_id'] };
  assert.match(V.serializeExternal(V.changeExternal(root, { kind: 'key', address: loan, before: key, after: { ...key, name: 'named' } })), /name="named" from="days" to="shelf_id" note=/u);
});

test('files that are none are refused', () => {
  for (const text of ['<data><object-set></data>', '<!DOCTYPE data [<!ENTITY a "b">]><data>&a;</data>', '<project/>', 'text', '<data>' + '<a>'.repeat(40) + '</a>'.repeat(40) + '</data>', `<data>${' '.repeat(V.LIMITS.bytes)}</data>`]) assert.throws(() => V.parseExternal(text), /external objects/u);
  assert.throws(() => V.parseExternal('<data>&unknown;</data>'), /cannot be read/u);
});

test('paths: levels from the outside in, names with a dot in quotes', () => {
  assert.deepEqual(V.splitPath('a.b.c'), ['a', 'b', 'c']); assert.deepEqual(V.splitPath('a."b.c"."d""e"'), ['a', 'b.c', 'd"e']);
  for (const wrong of ['', '.', 'a.', 'a..b', '"a', '"a"b']) assert.equal(V.splitPath(wrong), undefined, wrong);
  for (const parts of [['a'], ['a.b', 'c"d', 'e f']]) assert.deepEqual(V.splitPath(V.joinPath(parts)), parts);
  assert.equal(V.pathOf({ schema: 'shop', name: 'crate' }), 'shop.crate');
  const address = { catalog: 'library', schema: 'public', name: 'loan' };
  for (const path of ['library.public.loan', 'public.loan', 'loan', 'LOAN']) assert.ok(V.pathMeans(path, address), path);
  for (const path of ['library.other.loan', 'public.book', 'elsewhere.public.loan', '']) assert.ok(!V.pathMeans(path, address), path);
  assert.ok(!V.pathMeans('public.LOAN', address, true));
  assert.ok(V.pathMeans('server.library.public.loan', address)); assert.ok(V.pathMeans('main.loan', { schema: 'main', name: 'loan' }));
});

test('parts are added, changed and dropped', () => {
  let root = V.parseExternal('');
  const key = { name: 'loan_book_fk', target: ['library', 'public', 'book'], from: ['book_id'], to: ['id'] };
  root = V.changeExternal(root, { kind: 'key', address: loan, after: key });
  root = V.changeExternal(root, { kind: 'column', address: loan, after: { name: 'weeks', expression: 'days / 7' } });
  root = V.changeExternal(root, { kind: 'view', address: { catalog: 'library', schema: 'public' }, after: { name: 'late', query: 'select *\nfrom loan' } });
  assert.equal(V.serializeExternal(root), `<?xml version="1.0" encoding="UTF-8"?>
<data>
  <object-set>
    <table path="library.public.loan">
      <column name="weeks" expr="days / 7"/>
      <table path="library.public.book" name="loan_book_fk" from="book_id" to="id"/>
    </table>
    <schema path="library.public">
      <view name="late" query="select *&#10;from loan"/>
    </schema>
  </object-set>
</data>
`);
  assert.equal(V.contentsOf(V.parseExternal(V.serializeExternal(root))).schemas[0].views[0].query, 'select *\nfrom loan');
  const changed = V.changeExternal(root, { kind: 'key', address: loan, before: key, after: { ...key, name: 'other', from: ['id'] } });
  assert.deepEqual(plain(V.contentsOf(changed).tables[0].keys), [{ ...key, name: 'other', from: ['id'] }]);
  assert.deepEqual(plain(V.contentsOf(root).tables[0].keys), [key], 'the tree of before is not written into');
  // The last part takes its table with it.
  let empty = V.changeExternal(root, { kind: 'key', address: loan, before: key }); empty = V.changeExternal(empty, { kind: 'column', address: loan, before: { name: 'WEEKS' } });
  empty = V.changeExternal(empty, { kind: 'view', address: { catalog: 'library', schema: 'public' }, before: { name: 'late' } });
  assert.deepEqual(V.contentsOf(empty), { tables: [], schemas: [] });
  assert.throws(() => V.changeExternal(empty, { kind: 'key', address: loan, before: key }), /loan_book_fk is no longer in the file/u);
});

test('what makes no sense is refused with a sentence', () => {
  const root = V.parseExternal(written), add = (kind, after) => () => V.changeExternal(root, { kind, address: loan, after }), key = { target: ['public', 'book'], from: ['id'], to: ['id'] };
  assert.throws(add('key', { ...key, target: undefined }), /target table/u); assert.throws(add('key', { ...key, from: [], to: [] }), /at least one column/u);
  assert.throws(add('key', { ...key, to: [''] }), /in every line/u); assert.throws(add('key', { ...key, from: ['id', 'ID'], to: ['id', 'title'] }), /only once/u);
  assert.throws(add('key', { ...key, from: ['a,b'] }), /comma/u); assert.throws(add('key', { ...key, name: 'LOAN_BOOK' }), /already a virtual foreign key named/u);
  assert.throws(add('column', { name: 'weeks', expression: '1' }), /already a virtual column/u); assert.throws(add('column', { name: 'a', expression: ' ' }), /expression/u);
  assert.throws(add('column', { name: '', expression: '1' }), /Enter a name/u); assert.throws(() => V.changeExternal(root, { kind: 'view', address: { schema: 'public' }, after: { name: 'v', query: '' } }), /query/u);
});

test('a renamed table, column or schema takes its keys along', () => {
  const root = V.parseExternal(written), text = change => V.serializeExternal(V.renameExternal(root, change));
  const book = { catalog: 'library', schema: 'public', name: 'book' };
  const table = text({ kind: 'table', address: book, name: 'volume' });
  assert.equal(table, written.replaceAll('library.public.book', 'library.public.volume'));
  assert.equal(text({ kind: 'table', address: loan, name: 'lent.out' }), written.replace('library.public.loan', 'library.public.&quot;lent.out&quot;'));
  assert.equal(text({ kind: 'column', address: { ...loan, column: 'book_id' }, name: 'volume_id' }), written.replace('from="book_id,', 'from="volume_id,'));
  assert.equal(text({ kind: 'column', address: { ...book, column: 'id' }, name: 'number' }), written.replace('to="id,', 'to="number,'));
  assert.equal(text({ kind: 'schema', address: { catalog: 'library', schema: 'public' }, name: 'main' }), written.replaceAll('library.public', 'library.main'));
  // Another schema has a table of that name too.
  const other = { kind: 'table', address: { ...book, schema: 'archive' }, name: 'x' }; assert.equal(V.renameExternal(root, other), root);
});

test('patterns of Java: (?i) in the middle counts to the end of its group', () => {
  const fits = (pattern, text) => V.javaPattern(pattern).test(text);
  assert.ok(fits('(.*)_(?i)id', 'book_ID') && fits('(.*)_(?i)id', 'BOOK_id') && !fits('(.*)_id', 'book_ID'));
  assert.ok(fits('a((?i)b)c', 'aBc') && !fits('a((?i)b)c', 'aBC') && fits('(?i:a)b', 'Ab') && !fits('(?i:a)b', 'AB') && fits('(?i)a(?-i)b', 'Ab') && !fits('(?i)a(?-i)b', 'aB'));
  assert.ok(fits('(?i)[a-c]+\\.x', 'aBC.X') && fits('\\Qa.b\\E', 'a.b') && !fits('\\Qa.b\\E', 'axb') && fits('(?i)ä', 'Ä') && fits('x_y', 'x_y'));
  for (const wrong of ['', '(', ')', 'a\\', '[a', '(?s)a', '(?>a)', 'a*+', '[a&&b]', '\\Za', 'a{2', '*']) assert.throws(() => V.javaPattern(wrong), Error, wrong);
});

test('the usual rule: book_id leads to book.id', () => {
  const [rule] = V.DEFAULT_RULES;
  assert.deepEqual(rule, { column: '(.*)_(?i)id', target: '$1\\\\.(?i)id' });
  assert.deepEqual(V.checkRule(rule, { source: 'book_id', aim: 'book.id' }), { column: undefined, target: undefined, source: undefined, generated: 'book\\.(?i)id', aim: undefined });
  const wrong = V.checkRule(rule, { source: 'table_column', aim: 'table.column' }); assert.match(wrong.source, /does not fit/u); assert.equal(wrong.generated, '');
  assert.match(V.checkRule(rule, { source: 'book_id', aim: 'shelf.id' }).aim, /does not fit/u);
  assert.match(V.checkRule({ column: '(.*)_id', target: '$2.id' }, { source: 'a_id', aim: 'a.id' }).target, /no group 2/u);
  assert.match(V.checkRule({ column: '(', target: 'x' }).column, /no end/u); assert.match(V.checkRule({ column: 'a', target: '' }).target, /Enter a target/u);
  assert.equal(V.checkRule({ column: '(?<name>.*)_id', target: '${name}\\\\.id' }, { source: 'a$_id', aim: 'a$.id' }).aim, undefined);
  assert.deepEqual(V.relationsByName(library().tables), [{ table: 'book', from: ['shelf_id'], target: 'shelf', to: ['id'] }, { table: 'loan', from: ['book_id'], target: 'book', to: ['id'] }, { table: 'loan', from: ['shelf_id'], target: 'shelf', to: ['id'] }]);
  assert.deepEqual(V.relationsByName([table('BOOK', 'ID'), table('LOAN', 'BOOK_ID')]).length, 1);
  assert.deepEqual(V.relationsByName(library().tables, [{ column: '(', target: 'x' }]), []);
  // A rule that names no table outright, and one whose own column would be its target.
  assert.deepEqual(V.relationsByName([table('t_book', 'id'), table('loan', 'book_id')], [{ column: '(.*)_id', target: '(?:t_|)$1\\\\.id' }]), [{ table: 'loan', from: ['book_id'], target: 't_book', to: ['id'] }]);
  assert.deepEqual(V.relationsByName([table('a', 'x')], [{ column: '(.*)', target: 'a\\\\.$1' }]), []);
});

test('the tables of a schema get what the file and the rules say of them', () => {
  const { tables, views } = V.virtualOf(V.parseExternal(written), library());
  assert.deepEqual(views, [{ name: 'late', query: 'select id, reader from loan where days > 4' }]);
  const found = tables.get('loan'); assert.deepEqual(found.columns, [{ name: 'weeks', expression: 'days / 7.0' }]);
  assert.deepEqual(found.keys.map(({ name, table: to, missing }) => [name, to, missing]), [[undefined, 'book', undefined], ['loan_book', 'book', undefined]]);
  // The key of two columns says something else than the rule, and book has a real key for its own.
  assert.deepEqual(found.byName, [{ table: 'book', from: ['book_id'], to: ['id'] }, { table: 'shelf', from: ['shelf_id'], to: ['id'] }]); assert.equal(tables.get('book'), undefined);
  // A key in the file that says what the rule says is there once.
  const one = V.changeExternal(V.parseExternal(''), { kind: 'key', address: loan, after: { target: ['library', 'public', 'book'], from: ['book_id'], to: ['id'] } });
  assert.deepEqual(V.virtualOf(one, library()).tables.get('loan').byName, [{ table: 'shelf', from: ['shelf_id'], to: ['id'] }]);
});

test('a key whose table or column is gone counts nowhere and says why', () => {
  const root = V.parseExternal(written), schema = library(), first = given => V.virtualOf(root, given, []).tables.get('loan')?.keys;
  schema.tables[1].name = 'volume';
  assert.deepEqual(first(schema).map(({ table: to, missing }) => [to, missing]), [[undefined, 'There is no table book.'], [undefined, 'There is no table book.']]);
  const gone = library(); gone.tables[1].columns.shift(); assert.deepEqual(first(gone).map(({ missing }) => missing), [undefined, 'book has no column id.']);
  const lost = library(); lost.tables[2].columns = lost.tables[2].columns.filter(({ name }) => name !== 'days'); assert.equal(first(lost)[0].missing, 'loan has no column days.');
  // The columns of a table that was not read yet are not missing.
  const unread = library(); unread.tables[1].columns = []; assert.ok(first(unread).every(({ missing }) => missing === undefined));
  // One of DataGrip's own empty keys, and one to another schema.
  const odd = V.parseExternal(written.replace('from="days" to="shelf_id"', 'from="" to=""').replace('path="library.public.book" name', 'path="library.archive.book" name'));
  const keys = V.virtualOf(odd, library(), []).tables.get('loan').keys; assert.equal(keys[0].missing, 'The key names no columns.'); assert.deepEqual([keys[1].outside, keys[1].missing, keys[1].table], [true, undefined, undefined]);
  const renamed = library(); renamed.tables[2].name = 'lent'; assert.equal(V.virtualOf(root, renamed, []).tables.size, 0);
});

test('a rule stays quick for a schema with many tables', () => {
  const tables = Array.from({ length: 3000 }, (_, at) => table(`t${at}`, `id t${(at + 1) % 3000}_id name other`)), started = performance.now();
  assert.equal(V.relationsByName(tables).length, 3000); assert.ok(performance.now() - started < 5000);
});

test('the usual name of the file', () => {
  assert.equal(V.externalFileName('live.pg'), 'external-data-live_pg.xml'); assert.equal(V.externalFileName('../a b'), 'external-data-_a_b.xml'); assert.equal(V.externalFileName('@'), 'external-data-_.xml');
});
