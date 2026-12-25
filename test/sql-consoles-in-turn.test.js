'use strict';

// When the catalog of a data source arrives, all its open consoles have to be analyzed. One is done after the other, so that the editor is not held up for as long as all of them take.

const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../src/db/sql-analysis');
const { shop, sqlDesk, until, wait } = require('./helpers/sql-desk');

const COUNT = 8, nameOf = at => `console_${at}.sql`, textOf = at => `select c.id, i.total, ${at} from customer c join invoice i on i.customer_id = c.id where c.nix = 1;\n`;
/** Open consoles, of which the last one is on the screen, and `analyzed`: which one was read by the analysis in which turn of the event loop. */
async function open(t) {
  const catalog = shop('mysql'), consoles = Object.fromEntries(Array.from({ length: COUNT }, (_, at) => [nameOf(at), { catalog }])), log = [], desk = await sqlDesk(t, { mode: 'database', consoles, output: { appendLine: line => { log.push(line); } } });
  const documents = Array.from({ length: COUNT }, (_, at) => desk.open(`/ide/consoles/${nameOf(at)}`, textOf(at))), analyzed = [], { statementRanges } = engine; let turn = 0, isOver = false, broken, behind;
  desk.show(documents.at(-1)); for (const document of documents) assert.equal((await desk.settled(document)).length, 1);
  (function next() { turn++; if (!isOver) setImmediate(next); })(); t.after(() => { isOver = true; });
  t.mock.method(engine, 'statementRanges', (text, ...rest) => { const at = documents.findIndex(document => document.getText() === text); if (at >= 0 && analyzed.at(-1)?.at !== at) { analyzed.push({ at, turn }); if (analyzed.length === 2 && behind) queueMicrotask(behind); } if (at === broken) throw Error('It broke.'); return statementRanges(text, ...rest); });
  // Another table is there: Database Explorer was refreshed.
  const refresh = () => { analyzed.length = 0; const next = { ...catalog, tables: [...catalog.tables, { ...catalog.tables[0], name: 'more' }] }; for (const own of Object.values(consoles)) own.catalog = next; desk.changed.fire({}); };
  return { desk, documents, analyzed, log, refresh, breakAt: at => { broken = at; }, behindTheSecond: work => { behind = work; } };
}
const isAlone = analyzed => analyzed.every(({ turn }, at) => !at || turn > analyzed[at - 1].turn);

test('of many consoles one is analyzed in a turn, that on the screen first', async t => {
  const { desk, documents, analyzed, refresh } = await open(t); refresh();
  await until(() => new Set(analyzed.map(({ at }) => at)).size === COUNT, 'Not all of them were analyzed.'); await wait(50);
  assert.ok(isAlone(analyzed), JSON.stringify(analyzed)); assert.ok(analyzed.findIndex(({ at }) => at === COUNT - 1) <= 1, `the one on the screen is not kept waiting: ${JSON.stringify(analyzed)}`);
  for (const document of documents) assert.equal((await desk.settled(document)).length, 1);
});

test('a console that is closed or typed in while it waits, and one whose analysis fails, hold nobody up', async t => {
  const { desk, documents, analyzed, log, refresh, breakAt, behindTheSecond } = await open(t); let closed, typed; breakAt(2);
  behindTheSecond(() => {
    [closed, typed] = documents.filter((_, at) => at !== 2 && !analyzed.some(own => own.at === at));
    closed.isClosed = true; desk.events.close.fire(closed); desk.vscode.workspace.textDocuments.splice(desk.vscode.workspace.textDocuments.indexOf(closed), 1); typed.set('select c.id from customer c;\n');
  }); refresh();
  await until(() => log.some(line => /^SQL analysis: Error: It broke\./u.test(line))); breakAt(undefined); await until(() => new Set(analyzed.map(({ at }) => at)).size === COUNT - 1, 'Not all of them were analyzed.'); await wait(50);
  assert.equal(analyzed.some(({ at }) => documents[at] === closed), false, 'nobody looks at a closed one'); assert.deepEqual(desk.marks(closed), []); assert.deepEqual(await desk.settled(typed), []); assert.equal((await desk.settled(documents.at(-1))).length, 1);
});
