'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { mysqlCopy } = require('../src/db/mysql-copy');
const { MysqlService } = require('../src/db/mysql');
const { createDataTransfer } = require('../src/db/data-transfer-vscode');
const { namesOf } = require('../src/db/tree-objects');

function shelf(dialect = 'mysql') {
  const sql = "CREATE TABLE `shelf` (\n" +
    "  `id` int NOT NULL AUTO_INCREMENT,\n" +
    "  `title` varchar(40) NOT NULL DEFAULT 'untitled' COMMENT 'Book title',\n" +
    "  `price` int DEFAULT '3',\n" +
    "  PRIMARY KEY (`id`),\n" +
    "  KEY `by_title` (`title`),\n" +
    "  CONSTRAINT `valid_price` CHECK ((`price` > 0))\n" +
    ") ENGINE=InnoDB AUTO_INCREMENT=37 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Small shelf'";
  const columns = ['id', 'title', 'price'].map((name, i) => ({ name, type: i === 1 ? 'varchar(40)' : 'int', generated: false, notNull: i !== 2 }));
  const definition = { dialect, sql, columns, collation: 'utf8mb4_unicode_ci' };
  const from = { source: 'server', schema: 'inventory', name: 'shelf', kind: 'table', dataOnly: false };
  const to = { source: 'server', schema: 'inventory', table: 'shelf_2', existing: false, columns: columns.map(({ name, type }) => ({ name, type, from: name })) };
  return { definition, from, to, plan: (taken = []) => mysqlCopy(definition, from, to, taken) };
}

for (const dialect of ['mysql', 'mariadb']) {
  test(`${dialect} keeps the table and column comments, defaults, keys, index and check in one CREATE`, () => {
    const { plan } = shelf(dialect);
    const { text, generated, counter } = plan(['VALID_PRICE']);
    assert.equal(counter, 'id');
    assert.deepEqual([...generated], []);
    assert.match(text, /^create table inventory\.shelf_2\n/u);
    assert.match(text, /id +int auto_increment\n +primary key,/u);
    assert.match(text, /title +varchar\(40\) default 'untitled' not null comment 'Book title'/u);
    assert.match(text, /price +int +default '3' +null/u);
    assert.match(text, /index by_title \(title\),/u);
    assert.match(text, /constraint shelf_2_valid_price\n +check \(\(`price` > 0\)\)/u);
    assert.match(text, /engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci\n +comment = 'Small shelf';$/u);
    assert.doesNotMatch(text, /37|create index|trigger/iu);
    assert.match(plan().text, /constraint valid_price/u);
    assert.match(plan(['valid_price', 'shelf_2_valid_price']).text, /constraint shelf_2_valid_price_2/u);
  });

  test(`${dialect} maps generated columns, key prefixes, self references and foreign keys`, () => {
    const { definition, to, plan } = shelf(dialect);
    definition.sql = definition.sql.replace('PRIMARY KEY', '`twice` int GENERATED ALWAYS AS ((`price` * 2)) STORED, PRIMARY KEY')
      .replace('(`title`),', "(`title`(12) DESC) COMMENT 'prefix', UNIQUE KEY `price` (`price`,`id`), " +
        'CONSTRAINT `parent` FOREIGN KEY (`price`) REFERENCES `shelf` (`id`) ON DELETE SET NULL, ' +
        'CONSTRAINT `dept` FOREIGN KEY (`price`) REFERENCES `other` (`id`) ON UPDATE CASCADE,');
    definition.columns.push({ name: 'twice', type: 'int', generated: true, notNull: false });
    to.columns.push({ name: 'total', from: 'twice', type: 'int' });
    to.columns[0].name = 'code';
    to.columns[1].name = 't`itle';
    to.columns[2].name = 'amount';
    to.schema = 'new schema';
    const { text, generated } = plan(['parent', 'dept']);
    assert.match(text, /index by_title \(`t``itle`\(12\) desc\) comment 'prefix'/u);
    assert.match(text, /unique key price \(amount, code\)/u);
    assert.match(text, /constraint shelf_2_parent\n +foreign key \(amount\) references `new schema`\.shelf_2 \(code\)\n +on delete set null/u);
    assert.match(text, /constraint shelf_2_dept\n +foreign key \(amount\) references `new schema`\.other \(id\)\n +on update cascade/u);
    assert.match(text, /check \(\(`amount` > 0\)\)/u);
    assert.match(text, /generated always as \(\(`amount` \* 2\)\) stored/u);
    assert.deepEqual([...generated], ['total']);
  });
}

test('only column tokens change inside checks; quoted data, index names and comments stay intact', () => {
  const { definition, to, plan } = shelf();
  definition.sql = definition.sql.replace('(`price` > 0)', "(`price` > 0 AND lower(`title`) <> 'it''s `price`; /* test */')")
    .replace('Book title', 'Book `title`');
  to.columns[2].name = 'title';
  to.columns[1].name = 'price';
  const { text } = plan();
  assert.match(text, /`title` > 0 AND lower\(`price`\) <> 'it''s `price`; \/\* test \*\/'/u);
  assert.match(text, /comment 'Book `title`'/u);
  assert.match(text, /index by_title \(price\)/u);
});

test('long names stay within the server limit on subsequent collisions', () => {
  const { to, plan } = shelf();
  to.table = 'x'.repeat(64);
  assert.match(plan(['valid_price', to.table, 'x'.repeat(62) + '_2']).text, /constraint x{62}_3\n/u);
});

test('Edit Structure shows the mapped definition and accepts only names and plain comments', () => {
  const { to, plan } = shelf();
  to.columns[2].name = 'amount';
  const before = plan(['valid_price']);
  assert.equal(before.structure.table.comment, 'Small shelf');
  assert.equal(before.structure.columns[1].comment, 'Book title');
  assert.equal(before.structure.columns[2].name, 'amount');
  assert.equal(before.structure.keys[0].name, 'PRIMARY');
  assert.equal(before.structure.indexes[0].name, 'by_title');
  assert.equal(before.structure.checks[0].name, 'shelf_2_valid_price');
  assert.match(before.structure.checks[0].predicate, /`amount` > 0/u);
  to.edits = [
    { kind: 'table', original: 'shelf', comment: "Reader's edition" },
    { kind: 'columns', original: 'price', comment: "Sale; 'quoted' /* note */" },
    { kind: 'indexes', original: 'by_title', name: 'book`name' },
    { kind: 'checks', original: 'valid_price', name: 'positive amount' }
  ];
  const after = plan(['valid_price']);
  assert.match(after.text, /comment = 'Reader''s edition'/u);
  assert.match(after.text, /comment 'Sale; ''quoted'' \/\* note \*\/'/u);
  assert.match(after.text, /index `book``name` \(title\)/u);
  assert.match(after.text, /constraint `positive amount`\n +check \(\(`amount` > 0\)\)/u);
  assert.equal(after.structure.checks[0].original, 'valid_price');
  assert.equal(after.structure.checks[0].name, 'positive amount');
  assert.equal(after.structure.columns[2].comment, to.edits[1].comment);
  delete to.edits;
  assert.deepEqual(plan(['valid_price']), before);
});

test('Edit Structure rejects unknown, invalid or conflicting changes', () => {
  const { to, plan } = shelf();
  const check = { kind: 'checks', original: 'valid_price', name: 'amount_positive' };
  for (const edits of [
    {}, [null], [check, check], [{ ...check, name: '' }], [{ ...check, name: 'x'.repeat(65) }],
    [{ ...check, name: 'TAKEN' }], [{ ...check, kind: 'foreignKeys' }], [{ ...check, original: 'old' }],
    [{ ...check, predicate: 'true' }], [{ kind: 'keys', original: 'PRIMARY', name: 'new_pk' }],
    [{ kind: 'table', original: 'shelf', comment: '\0' }], [{ kind: 'columns', original: 'price', comment: 'a'.repeat(1025) }],
    [{ kind: 'indexes', original: 'by_title', name: 'primary' }]
  ]) {
    to.edits = edits;
    assert.throws(() => plan(['taken']), /Edit Structure|already in use|mapping changed/u);
  }
});

test('a server may spell out the character set but may not change the column collation', () => {
  const { definition, plan } = shelf();
  const original = plan();
  const withCharset = value => { definition.sql = shelf().definition.sql.replace('varchar(40)', `varchar(40) ${value}`); return plan(); };
  assert.deepEqual(withCharset('COLLATE utf8mb4_unicode_ci'), original);
  assert.deepEqual(withCharset('CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci'), original);
  const binary = withCharset('COLLATE utf8mb4_bin');
  assert.notEqual(binary.text, original.text);
  assert.deepEqual(withCharset('CHARACTER SET utf8mb4 COLLATE utf8mb4_bin'), binary);
  assert.throws(() => withCharset('CHARACTER SET latin1 COLLATE utf8mb4_bin'), /Data Only/);
});

for (const [reason, change] of [
  ['unmapped column', ({ to }) => to.columns.pop()],
  ['reused source', ({ to }) => { to.columns[1].from = 'price'; }],
  ['ambiguous names', ({ to }) => { to.columns[1].name = 'ID'; }],
  ['type fragment', ({ to }) => { to.columns[0].type = 'int, extra text'; }],
  ['a changed generated flag', ({ definition }) => { definition.columns[2].generated = true; }],
  ['invalid name', ({ to }) => { to.table = 'bad\0name'; }],
  ['wrong table', ({ from }) => { from.name = 'other'; }],
  ['mismatched collation', ({ definition }) => { definition.collation = 'utf8mb4_bin'; }],
  ...[
    ['MyISAM', 'InnoDB', 'MyISAM'],
    ['partition', 'ENGINE=InnoDB', 'ENGINE=InnoDB PARTITION BY HASH (`price`) PARTITIONS 2'],
    ['storage option', 'ENGINE=InnoDB', "ENGINE=InnoDB DATA DIRECTORY='/another'"],
    ['second statement', 'Small shelf\'', "Small shelf'; SELECT 1"],
    ['version comment', 'KEY `by_title`', '/*!80000 KEY `by_title` */'],
    ['unknown expression', '`price` > 0', 'some_function(`price`) > 0'],
    ['unresolved expression', '`price` > 0', '`missing` > 0'],
    ['external reference becomes local', 'KEY `by_title` (`title`)', 'FOREIGN KEY (`price`) REFERENCES `shelf_2` (`id`)'],
    ['reference to a third schema', 'KEY `by_title` (`title`)', 'FOREIGN KEY (`price`) REFERENCES `outside`.`shelf` (`id`)']
  ].map(([reason, before, after]) => [reason, ({ definition }) => { definition.sql = definition.sql.replace(before, after); }])
]) {
  test(`rejects ${reason}`, () => {
    const pair = shelf();
    change(pair);
    assert.throws(() => pair.plan(), /Data Only|mapping changed|distinct column names/u);
  });
}

test('the metadata reader requires a live pinned transaction and unchanged quoting rules', async () => {
  const { from } = shelf();
  const session = { connected: true, connectionId: 12, inTransaction: true };
  const context = { serverConnectionId: '12', sqlMode: [] };
  const options = { expectedConnectionId: 12, expectedSqlMode: [] };
  let reads = 0;
  const service = { _session: () => session, _enqueue: (_s, run) => run(), _scriptContext: () => context,
    _stream: () => { reads++; return { rows: [] }; }, _refreshState() { session.inTransaction = false; } };
  const load = () => MysqlService.prototype.mysqlCopyDefinition.call(service, from, options);
  for (const patch of [{ connected: false }, { connectionId: 13 }, { inTransaction: false }, { temporaryNames: true }, { outcomeUnknown: true }]) {
    const original = { ...session };
    Object.assign(session, patch);
    await assert.rejects(load(), /lost its transaction/);
    for (const key of Object.keys(patch)) session[key] = original[key];
  }
  for (const mode of ['NO_BACKSLASH_ESCAPES', 'ANSI_QUOTES', 'NO_FIELD_OPTIONS']) {
    options.expectedSqlMode = context.sqlMode = [mode];
    await assert.rejects(load(), /quoting/);
  }
  assert.equal(reads, 0);
  options.expectedSqlMode = context.sqlMode = [];
  await assert.rejects(load(), /lost its transaction/);
  assert.equal(reads, 1);
});

test('a late preview of the same mapping cannot replace a newer copy review', async () => {
  const { definition, from, to } = shelf();
  const old = Promise.withResolvers(), started = Promise.withResolvers();
  let calls = 0;
  const service = {
    openSession() { return { connectionId: 5 }; }, closeSession() {}, begin() {},
    observeSqlExecutionContext() { return { connectionId: 5, serverConnectionId: '5', dialect: 'mysql', sqlMode: [] }; },
    mysqlCopyDefinition() { if (++calls === 1) { started.resolve(); return old.promise; } return definition; },
    query(sql) {
      if (/information_schema\.COLUMNS/u.test(sql)) return { rows: definition.columns.map(c => [c.name, c.type, c.notNull ? 'NO' : 'YES', '', '']) };
      return { rows: [] };
    }
  };
  const source = { id: 'server', family: 'mysql', names: namesOf({ family: 'mysql', dialect: 'mysql', current: 'inventory' }), lend: work => work(service) };
  const transfer = createDataTransfer({ window: {} }, { sources: { ofId: () => source }, execute: async (_command, { id }) => {
    const preview = () => transfer.answer({ id, action: 'statement', from, to });
    const first = preview();
    await started.promise;
    assert.match((await preview()).text, /Small shelf/u);
    old.resolve({ ...definition, sql: definition.sql.replace('Small shelf', 'Old shelf') });
    assert.match((await first).error, /mapping changed/iu);
  } });
  assert.deepEqual(await transfer.importData({ from: [from] }), { state: 'cancelled' });
});
