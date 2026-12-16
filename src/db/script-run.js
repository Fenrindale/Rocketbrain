'use strict';

// Runs SQL scripts from the first statement to the last, in a session of their own, and tells each statement in a line of the Run
// tool window. A script can be a dump of many megabytes: its statements are cut one at a time, while the ones before them run.

const { randomUUID } = require('node:crypto');
const { TRAITS } = require('./sql-lexis');
const { eachStatement } = require('./query-execution-settings');

// After this many statements only every thousandth has its line.
const TOLD = 1000, WIDTH = 200, HEAD = 4000;

const count = (number, word) => `${number.toLocaleString('en-US')} ${word}${number === 1 ? '' : 's'}`;
const two = (value, width = 2) => String(value).padStart(width, '0');
/** The time of a line, to the millisecond. */
const stamp = now => `[${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}:${two(now.getMilliseconds(), 3)}]`;
const teller = write => (text, category) => write(`${stamp(new Date())} ${text}\n`, category);
// A comment before the statement would swallow it once the lines are joined.
const withoutHead = sql => sql.replace(/^(?:\s+|(?:--|#)[^\n]*(?:\n|$)|\/\*(?!!)[\s\S]*?\*\/)+/u, '') || sql;
const inLine = sql => { const line = withoutHead(sql).slice(0, HEAD).replace(/\s+/gu, ' ').trim(); return line.length > WIDTH || sql.length > HEAD ? line.slice(0, WIDTH - 1) + '…' : line; };

/** The text of a script file: by its byte order mark, else UTF-8, else what `decode` makes of it. */
async function textOf(bytes, decode) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return decode ? decode(bytes) : new TextDecoder('windows-1252').decode(bytes); }
}

/**
 * `scripts`: [{ name, text() }] in their order. `service` is what the consoles of a data source run on, `schema` the one to work in.
 * Gives the exit code: 0 when every statement ran. The first one that fails ends the run; what ran before it stays.
 */
async function runScripts(service, scripts, { dialect, schema, write, signal, guard = () => {} }) {
  const say = teller(write), id = 'script-' + randomUUID(), mysql = ['mysql', 'mariadb'].includes(dialect), cut = Object.hasOwn(TRAITS, dialect) ? dialect : 'postgresql';
  const stop = () => { void Promise.resolve(service.cancel(id)).catch(() => {}); };
  const stopped = () => { if (signal?.aborted) throw Object.assign(Error('The script was stopped.'), { code: 'ROCKETBRAIN_CANCELLED' }); };
  const query = (sql, maxRows = 500) => service.query(sql, { ...service.consoleQueryLimits, sessionId: id, maxRows, allowUnboundedDml: true, direct: true });
  stopped(); guard();
  const { autocommit } = await service.openSession(id, { readOnly: false });
  signal?.addEventListener('abort', stop, { once: true });
  try {
    if (autocommit === false) await service.setAutocommit(true, { sessionId: id });
    if (mysql && schema) await query('use `' + schema.replaceAll('`', '``') + '`');
    for (const script of scripts) {
      const began = Date.now();
      let ran = 0;
      say(`Running ${script.name}`);
      try {
        const text = await script.text(), modes = mysql ? String((await query('select @@sql_mode')).rows[0]?.[0] ?? '') : '';
        for (const { sql, firstCode, lastCode } of eachStatement(text, { dialect: cut, noBackslashEscapes: modes.includes('NO_BACKSLASH_ESCAPES') })) {
          // A semicolon of its own, or one after a comment, is no statement.
          if (text.slice(firstCode, lastCode) === ';') continue;
          stopped(); guard();
          const told = ran < TOLD, started = Date.now();
          if (told) say(inLine(sql));
          let result;
          try { result = await query(sql); } catch (error) { if (!told) say(inLine(sql)); throw error; }
          ran++;
          const { affectedRows, rowCount, truncated, columns } = result, rows = affectedRows ? `, ${count(affectedRows, 'row')} changed` : columns?.length ? `, ${count(rowCount ?? 0, 'row')}${truncated ? ' or more' : ''}` : '';
          if (told) say(`  done in ${Date.now() - started} ms${rows}`);
          else if (ran % TOLD === 0) say(`${count(ran, 'statement')} ran`);
        }
      } catch (error) {
        say(signal?.aborted ? 'The script was stopped.' : error.message || 'The statement failed.', 'stderr');
        say(`${count(ran, 'statement')} ran in ${Date.now() - began} ms${signal?.aborted ? '' : ', 1 failed'}. The rest of the script did not run.`);
        return 1;
      }
      say(ran ? `${count(ran, 'statement')} ran in ${Date.now() - began} ms` : 'There is no statement in this script.');
    }
    return 0;
  } finally {
    signal?.removeEventListener('abort', stop);
    await Promise.resolve(service.closeSession(id)).catch(() => {});
  }
}

module.exports = { runScripts, teller, textOf };
