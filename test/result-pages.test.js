'use strict';

// The pages, the count and the export of a console's result run its statement again. Here the real workbench, results view and page
// run statements on a real SQLite file, and on a stand-in of a MariaDB server.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runsAgain } = require('../src/db/run-again');
const { consoleOn, sqliteConsole, mariaService } = require('./helpers/result-console');

const SERIES = count => `with recursive c(i) as (select 1 union all select i + 1 from c where i < ${count}) select i from c`;
const shownPage = page => [page.button('query-page-size').textContent, page.button('query-row-total').textContent];
const off = (page, ...ids) => ids.map(id => page.button(id).disabled === true);

const WIDE = { mostBytes: 4 * 1024 * 1024 };
test('a statement may be run once more when it reads, whatever words it uses for that, and never when it changes something', () => {
  for (const [dialect, sql] of [['mysql', "select replace(path, 'a', 'b') from log"], ['mysql', "select insert(path, 1, 1, 'x') from log"], ['mysql', 'select /*!40001 SQL_NO_CACHE */ * from log'], ['mysql', 'table log'],
    ['mysql', 'select * from log for update'], ['mysql', '(select 1) union (select 2)'], ['postgresql', 'select * from t for no key update'], ['postgresql', 'explain (analyze, buffers) select 1'], ['postgresql', 'explain delete from t'],
    ['sqlserver', 'select * from a inner merge join b on a.x = b.x'], ['sqlserver', 'select [commit], t.commit_id from t'], ['sqlite', 'pragma table_info(t)'], ['sqlite', 'pragma main.table_info(t)'], ['sqlite', 'explain query plan delete from t'], ['duckdb', 'from t'], ['duckdb', 'summarize t'], ['h2', 'script']]) assert.equal(runsAgain(sql, dialect), true, sql);
  for (const [dialect, sql] of [['sqlite', 'insert into t(v) select 1 returning id'], ['sqlite', 'with a as (select 1) insert into t select * from a returning id'], ['postgresql', 'with d as (delete from t returning *) select * from d'],
    ['postgresql', 'explain analyze delete from t returning id'], ['postgresql', 'explain analyze insert into t select 1'], ['postgresql', 'explain analyze create table a as select 1'], ['h2', 'select * from final table (insert into t values (1))'],
    ['sqlserver', 'select 1 exec add_row 1'], ['sqlserver', 'select * from t rollback'], ['sqlserver', 'select * from t commit'], ['sqlserver', "select 1 backup database x to disk = 'y'"], ['sqlserver', 'delete from t output deleted.id'], ['mysql', '/*!50000 insert into t */ select 1 returning id'], ['mysql', 'call p()'], ['sqlite', 'pragma user_version = 3'], ['sqlite', 'pragma optimize'],
    ['duckdb', 'insert into t from s returning id'], ['h2', "script to 'x'"], ['mysql', '']]) assert.equal(runsAgain(sql, dialect), false, sql);
});

test('Next Page, a larger page and Export Data do not run an INSERT … RETURNING again', async t => {
  const { run, page, results, service, sessionId } = await sqliteConsole(t, 'create table t(id integer primary key, v int)');
  const count = async () => Number((await service.query('select count(*) from t', { sessionId })).rows[0][0]);
  const record = await run(`insert into t(v) ${SERIES(800)} returning id, v;`);
  assert.deepEqual([record.result.rows.length, record.result.truncated, await count()], [500, true, 800]);
  // The rows that were read keep their pages. There is nothing behind them to ask for.
  assert.deepEqual([shownPage(page), off(page, 'page-next', 'query-page-last', 'query-row-total')], [['1-500 ▾', 'of 501+'], [true, true, true]]);
  assert.deepEqual((await page.choose('query-page-size', '1,000')).filter(message => message.type === 'fetchResultPage'), []);
  await assert.rejects(results.fetchResultPage(record, 500, 500), /cannot read another page/u);
  await assert.rejects(results.reloadResult(record.id), /cannot read another page/u);
  assert.equal(results.exportedGrid(record).read, undefined);
  // The service refuses it too, whoever asks, and a larger page asks from the first row on.
  for (const skipRows of [0, 500]) await assert.rejects(service.query(`insert into t(v) ${SERIES(800)} returning id, v`, { sessionId, maxRows: 1000, skipRows, page: true }), { code: 'ROCKETBRAIN_PAGE_WRITE' });
  assert.equal(await count(), 800);
  // The word that writes may stand behind what the record keeps of a long statement.
  const long = await run(`with a(i) as (values ${Array.from({ length: 1500 }, (_, at) => `(${at})`).join(', ')}) insert into t(v) select i from a returning id, v;`);
  assert.ok(long.sqlTruncated && !/insert/iu.test(long.sql));
  assert.deepEqual([results.exportedGrid(long).read, results.webviewRecord(long).canFetchPages, results.webviewRecord(long).canCountRows, await count()], [undefined, undefined, undefined, 2300]);
});

test('a query that starts with WITH turns its pages, is counted and reloaded as any other', async t => {
  const { run, page, results } = await sqliteConsole(t, 'create table t(id integer primary key)');
  const record = await run(`${SERIES(1200)};`);
  assert.deepEqual([shownPage(page), off(page, 'page-next', 'query-page-last')], [['1-500 ▾', 'of 501+'], [false, false]]);
  await page.press('page-next');
  assert.deepEqual([shownPage(page), Number(record.result.rows[0][0])], [['501-1,000 ▾', 'of 1,001+'], 501]);
  await page.press('query-page-last');
  assert.deepEqual([shownPage(page), off(page, 'page-next')], [['701-1,200 ▾', 'of 1,200'], [true]]);
  await results.reloadResult(record.id);
  assert.equal(Number(record.result.rows[0][0]), 701);
  assert.equal(typeof results.exportedGrid(record).read, 'function');
});

test('Next Page goes on behind the last row that was read, where large values end a page early, and Previous Page comes back', async t => {
  // 210 rows of 20,000 letters are what one reading takes here.
  const { run, page } = await sqliteConsole(t, `create table wide(id integer primary key, body text); insert into wide with recursive c(i) as (select 1 union all select i + 1 from c where i < 700) select i, printf('%.*c', 20000, 'x') from c`, {}, WIDE);
  const record = await run('select * from wide order by id;'), ids = () => [Number(record.result.rows[0][0]), Number(record.result.rows.at(-1)[0])], seen = new Set(), pages = [];
  for (;;) {
    pages.push(ids());
    for (const row of record.result.rows) seen.add(Number(row[0]));
    if (page.button('page-next').disabled) break;
    await page.press('page-next');
  }
  assert.ok(pages.length > 3 && pages[0][1] < 500, JSON.stringify(pages));
  assert.equal(seen.size, 700, 'every row was shown on some page');
  assert.deepEqual(pages.slice(1).map(([first]) => first), pages.slice(0, -1).map(([, last]) => last + 1));
  // The way back shows the same pages.
  const back = [ids()];
  while (!page.button('page-previous').disabled) { await page.press('page-previous'); back.unshift(ids()); }
  assert.deepEqual(back, pages);
});

test('the rows behind a page that ended early are reached when all of them were counted as fewer than a page', async t => {
  const { run, page } = await sqliteConsole(t, `create table wide(id integer primary key, body text); insert into wide with recursive c(i) as (select 1 union all select i + 1 from c where i < 400) select i, printf('%.*c', 20000, 'x') from c`, {}, WIDE);
  const record = await run('select * from wide order by id;'), read = record.result.rows.length;
  assert.ok(read < 400);
  await page.press('query-row-total');
  assert.deepEqual([shownPage(page), off(page, 'page-next', 'query-page-last')], [[`1-${read} ▾`, 'of 400'], [false, false]]);
  await page.press('page-next');
  assert.deepEqual([Number(record.result.rows[0][0]), Number(record.result.rows.at(-1)[0]), off(page, 'page-next')], [read + 1, 400, [true]]);
});

test('Last Page shows the last rows, where large values leave no room for a whole page, and Previous Page goes back from there', async t => {
  for (const [name, open, sql] of [['SQLite', () => sqliteConsole(t, `create table wide(id integer primary key, body text); insert into wide with recursive c(i) as (select 1 union all select i + 1 from c where i < 700) select i, printf('%.*c', 20000, 'x') from c`, {}, WIDE), 'select * from wide order by id;'],
    ['MariaDB', () => consoleOn(t, { service: () => mariaService([], { rows: 700, width: 320000 }) }), 'select * from log;']]) {
    const { run, page } = await open(), record = await run(sql), ids = () => [Number(record.result.rows[0][0]), Number(record.result.rows.at(-1)[0])];
    await page.press('query-page-last');
    const pages = [ids()];
    assert.deepEqual([pages[0][1], shownPage(page), off(page, 'page-next', 'query-page-last')], [700, [`${pages[0][0]}-700 ▾`, 'of 700'], [true, true]], name);
    assert.ok(pages[0][0] > 201, name);
    while (!page.button('page-previous').disabled) { await page.press('page-previous'); pages.unshift(ids()); }
    // No row between two of these pages is passed over.
    assert.ok(pages.length > 3 && pages[0][0] === 1 && pages.every(([first], at) => !at || first <= pages[at - 1][1] + 1), `${name}: ${JSON.stringify(pages)}`);
  }
});

test('the first run reads a whole page of the chosen size, and Next Page follows it', async t => {
  const { run, page, results } = await sqliteConsole(t, 'create table t(id integer primary key)', { 'dataEditor.pageSize': 1000 });
  const record = await run(`${SERIES(2500)};`);
  assert.deepEqual([record.result.rows.length, record.pageLimit, shownPage(page)], [1000, 1000, ['1-1,000 ▾', 'of 1,001+']]);
  assert.deepEqual((await page.press('page-next')).filter(message => message.type === 'fetchResultPage').map(({ skipRows, maxRows }) => [skipRows, maxRows]), [[1000, 1000]]);
  assert.equal(shownPage(page)[0], '1,001-2,000 ▾');
  // Reload Page reads as many rows as the first run did.
  await page.press('query-page-first');
  await results.reloadResult(record.id);
  assert.equal(record.result.rows.length, 1000);
});

test('smaller pages are turned within the rows on hand', async t => {
  const { run, page } = await sqliteConsole(t, 'create table t(id integer primary key)', { 'dataEditor.pageSize': 250 });
  await run(`${SERIES(1200)};`);
  assert.deepEqual(shownPage(page), ['1-250 ▾', 'of 501+']);
  assert.deepEqual((await page.press('page-next')).filter(message => message.type === 'fetchResultPage'), []);
  assert.equal(shownPage(page)[0], '251-500 ▾');
  assert.deepEqual((await page.press('page-next')).filter(message => message.type === 'fetchResultPage').map(message => message.skipRows), [500]);
  assert.equal(shownPage(page)[0], '501-750 ▾');
});

test('a local filter hides rows of a page, and Next Page still goes on behind the rows that were read', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/ui/results.js'), 'utf8'), from = source.indexOf('  function outputPageWindow('), to = source.indexOf('  function goOutputPage(');
  const windowOf = new Function('localFilterVisible', 'mostRowsRead', `'use strict';\n${source.slice(from, to)}\nreturn outputPageWindow;`)((_record, row) => row.shown, () => 5000);
  const rows = Array.from({ length: 500 }, (_, at) => ({ shown: at % 2 === 0, inserted: false })), record = { canFetchPages: true, result: { startRow: 1, truncated: true } };
  const view = (pageSize, start = 0) => { const made = windowOf(record, { pageSize, start }, [...rows, { shown: true, inserted: true }]), next = made.after(start); return [next, made.local(next), made.reachable(next)]; };
  // 250 rows are seen: pages of 100 end with one of 50, and behind it row 501 is read.
  assert.deepEqual([view(100), view(100, 100), view(100, 200), view(500)], [[100, true, true], [200, true, true], [500, false, true], [500, false, true]]);
  // A larger page than was read still has to be read, however few of its rows are seen.
  assert.equal(windowOf(record, { pageSize: 1000, start: 0 }, rows).local(0), false);
  // One reading brings 5,000 rows at most, so a larger page ends there and the next one begins behind it.
  const most = windowOf(record, { pageSize: 20000, start: 0 }, Array.from({ length: 5000 }, () => ({ shown: true, inserted: false })));
  assert.deepEqual([most.size, most.local(0), most.after(0), most.reachable(5000)], [5000, true, 5000, true]);
});

test('a MariaDB console reads another page of every query whose first page it could read', async t => {
  const sent = [], { run, page, service, sessionId } = await consoleOn(t, { service: () => mariaService(sent) });
  const wide = `select * from log where id in (${Array.from({ length: 30000 }, (_, at) => at + 100000).join(',')})`;
  for (const sql of ["select * from log where path like 'C:\\\\%'", 'select /*!40001 SQL_NO_CACHE */ * from log', 'table log', wide, "select replace(path, 'a', 'b') from log", "select insert(path, 1, 1, 'x') from log", 'select * from log for update', 'select * from log']) {
    sent.length = 0;
    const record = await run(`${sql};`), short = sql.slice(0, 50);
    assert.equal(record.error, undefined, short);
    await page.press('page-next');
    assert.deepEqual([record.result.startRow, Number(record.result.rows[0][0]), sent.length, sent[1]], [501, 501, 2, sent[0]], short);
  }
  const record = await run("select replace(path, 'a', 'b') from log;");
  await page.press('query-row-total');
  assert.equal(record.countedRows, 1200);
  // A statement that writes is refused before it is sent, also for a page that begins with the first row.
  sent.length = 0;
  for (const skipRows of [0, 500]) await assert.rejects(service.query('insert into log(v) select v from s returning id, v', { sessionId, maxRows: 1000, skipRows, page: true, direct: true }), { code: 'ROCKETBRAIN_PAGE_WRITE' });
  assert.deepEqual(sent, []);
});
