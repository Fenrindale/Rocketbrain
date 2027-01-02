'use strict';

// The Export Data and Import windows of Database Explorer: what they ask about sources, tables and files, and the work behind their
// blue buttons. The windows are in desktop/workbench/rocketbrainDataTransfer.ts.

const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { kindOf, literal, quoteName } = require('./grid-statements');
const { createExtractor, fieldKind, isNumber, keptColumns, listExtractors, resultColumns } = require('./result-extract');
const { formatsOf, isUsual } = require('./csv-formats');
const { workbookWriter } = require('./result-xlsx');
const { readSheet } = require('./import-stream-source');
const { createStatement, detectFormat, familyOf, fileColumns, mysqlFieldType, newType, readerOf, seenType, transferRows } = require('./data-transfer');
const { runsAgain } = require('./run-again');
const jdbc = require('./jdbc-transfer');
const { advanceCounters, detailOf, isOverriding, openCounters, plainCopy, readDefinition, takenNames, tableCopy } = require('./jdbc-copy');
const { sqliteCopy } = require('./sqlite-copy');
const { mysqlCopy, changed: mysqlCopyChanged } = require('./mysql-copy');
const { sqliteFileId } = require('./live/sqlite-source');
const { selectList } = require('../live-table');
const { renameOver } = require('../replace-file');

const XLSX = { label: 'Excel (xlsx)', extension: 'xlsx', options: ['transpose', 'separateSheet'], on: { separateSheet: true } };
const PREVIEW = 100, SAMPLE = 256 * 1024;
// What the preview shows for a statement that was not run yet.
const MADE_UP = { columns: [['id', 'integer', 'integer'], ['name', 'varchar(40)', 'text'], ['city', 'varchar(40)', 'text'], ['score', 'decimal(4, 1)', 'decimal']].map(([name, type, kind]) => ({ name, type, kind })),
  rows: ['Mina,Busan,7.5', 'Jonas,Lyon,6.0', 'Amara,Accra,9.1', 'Ren,Osaka,4.8', 'Lucia,Porto,8.2', 'Omar,Cairo,5.5', 'Freya,Bergen,7.9', 'Diego,Quito,6.7', 'Sora,Daegu,8.8', 'Ivan,Sofia,5.1'].map((row, at) => { const [name, city, score] = row.split(','); return [at + 1, name, city, score]; }) };
const CHARSETS = ['UTF-8', 'UTF-16LE', 'UTF-16BE', 'EUC-KR', 'Shift_JIS', 'EUC-JP', 'GBK', 'GB18030', 'Big5', 'windows-1250', 'windows-1251', 'windows-1252', 'ISO-8859-2', 'ISO-8859-15', 'KOI8-R'];
const HIDDEN = new Set(['information_schema', 'performance_schema', 'mysql', 'sys']);
const fold = name => String(name).toLowerCase(), count = number => number.toLocaleString('en-US'), rowsWere = number => `${count(number)} ${number === 1 ? 'row was' : 'rows were'}`;
const shown = value => value == null ? null : typeof value.hex === 'string' ? '0x' + value.hex : typeof value === 'object' ? JSON.stringify(value) : String(value);
/** A value as a cell of a worksheet: numbers and booleans are written as such. Excel keeps 15 digits of a number, so one with more of them, one that it has no room for and '007' stay texts. */
function sheetValue(value, { kind, type, jdbcType }) {
  if (value == null || typeof value === 'boolean') return value ?? null;
  const text = shown(value);
  if (kind === 'boolean' && /^(?:true|false)$/iu.test(text)) return text.toLowerCase() === 'true';
  // SQLite writes a boolean as 0 or 1.
  if (!isNumber(typeof value === 'number' ? value : text, { type, jdbcType, kind: kind === 'boolean' ? 'integer' : kind })) return text;
  const digits = text.replace(/^-|e.*$|\./giu, '').replace(/^0+|0+$/gu, ''), number = Number(text);
  return digits.length > 15 || (digits ? Math.abs(number) > 9.99999999999999e307 || Math.abs(number) < 2.2251e-308 : text.startsWith('-')) ? text : number;
}
const stemOf = file => path.basename(file).replace(/\.[^.]+$/u, '') || 'data';

/** Work with a session of its own on a service a data source lends. `run(sql, rows)` gives the result of one statement, `known(table)` what a JDBC driver tells of the columns of a table. */
async function inSession(service, { readOnly, pin = false }, work) {
  const id = 'transfer-' + randomUUID();
  let opened;
  try { opened = await service.openSession(id, { readOnly }); }
  catch (error) {
    // A failed login can leave the newly allocated session in the service's session list.
    try { await service.closeSession(id); } catch { /* Keep the login failure. */ }
    throw error;
  }
  const session = { sessionId: id, ...(pin && { expectedConnectionId: opened.connectionId }) };
  const run = (sql, rows = 1000) => service.query(sql, { ...service.consoleQueryLimits, ...session, maxRows: rows, allowUnboundedDml: !readOnly, direct: true });
  const known = async ({ schema, name }) => (await Promise.resolve(service.gridTable?.({ table: name, schema }, id)).catch(() => undefined))?.columns ?? [];
  try { return await work({ id, run, known, session, opened }); } finally { await Promise.resolve(service.closeSession(id)).catch(() => {}); }
}

// What the drivers of these do not tell of a column: DuckDB computes it, Firebird always numbers it.
const COLUMN_FACTS = {
  duckdb: (schema, name) => [`select column_name from information_schema.columns where table_schema = ${schema ?? 'current_schema()'} and table_name = ${name} and is_generated = 'ALWAYS'`, { generated: true }],
  firebird: (_schema, name) => [`select trim(trailing from RDB$FIELD_NAME) from RDB$RELATION_FIELDS where RDB$RELATION_NAME = ${name} and RDB$IDENTITY_TYPE = 0`, { identity: 'always' }]
};
/** The columns of a table or view: [{ name, type, kind, notNull, key, generated, identity }], in their order. `run` and `known` are those of inSession. */
async function columnsOf(source, { run, known }, { schema, name }) {
  const { dialect } = source.names, text = value => literal(value, { kind: 'text' }, dialect);
  let found;
  if (source.family === 'mysql') {
    const result = await run(`select COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_KEY, EXTRA from information_schema.COLUMNS where TABLE_SCHEMA = ${text(schema)} and TABLE_NAME = ${text(name)} order by ORDINAL_POSITION`, 5000);
    if (result.truncated) throw Error('The server returned an incomplete column list.');
    found = result.rows
      // The width of a number says nothing about its values.
      .map(([column, type, nullable, key, extra]) => ({ name: column, type: String(type).replace(/^((?:tiny|small|medium|big)?int)\((?!1\)(?! unsigned))\d+\)/iu, '$1').replace(/^((?:small|medium|big)?int)\(1\)/iu, '$1').replace(/^year\(4\)/iu, 'year'),
        notNull: nullable === 'NO', key: key === 'PRI', ...(/auto_increment/iu.test(extra) && { counts: true }), generated: /GENERATED|VIRTUAL|PERSISTENT/iu.test(extra) && !/DEFAULT_GENERATED/iu.test(extra) }));
  } else if (source.family === 'sqlite') {
    found = (await run(`select name, type, "notnull", pk, hidden from pragma_table_xinfo(${text(name)})`, 5000)).rows
      .filter(([, , , , hidden]) => Number(hidden) !== 1).map(([column, type, notNull, key, hidden]) => ({ name: column, type: type ?? '', notNull: Number(notNull) === 1, key: Number(key) > 0, generated: Number(hidden) > 1 }));
  } else {
    // The rows tell the columns; the driver knows more of those of a table: its key, the ones the server computes or numbers, and which are XML.
    const told = await known({ schema, name }), { columns, fields } = await run(`select ${selectList(dialect, told, source.names.naming)} from ${source.names.prefix({ schema })}${source.names.label(name)} t`, 1);
    found = resultColumns({ columns, fields: columns.map((_column, at) => ({ ...fields?.[at], type: fields?.[at]?.type ?? '' })), edit: { columns: told } })
      .map(column => ({ ...column, notNull: false, generated: column.generated === true }));
    const [sql, facts] = COLUMN_FACTS[dialect]?.(schema && text(schema), text(name)) ?? [];
    // An older server may not know the question.
    const meant = sql ? (await run(sql, 5000).catch(() => ({ rows: [] }))).rows.map(([column]) => column) : [];
    if (meant.length) found = found.map(column => meant.includes(column.name) ? { ...column, ...facts } : column);
  }
  if (!found.length) throw Error(`${name} was not found. Refresh Database Explorer.`);
  return found.map(column => ({ ...column, kind: kindOf(column.type, column.jdbcType) }));
}

/** Rows as they are read: bytes are { hex } for every engine. */
function whole({ fields, rows }) {
  const bytes = (fields ?? []).map((field, at) => typeof field?.type === 'number' && fieldKind(field) === 'binary' ? at : -1).filter(at => at >= 0);
  return !bytes.length ? rows : rows.map(row => row.map((value, at) => bytes.includes(at) && typeof value === 'string' && value.startsWith('0x') ? { hex: value.slice(2) } : value));
}

/** The columns of a table with what its first rows tell of the ones without a type, such as those of SQLite's `create table … as`. */
const toldOf = (columns, { fields }) => columns.map((column, at) => column.type || !fields?.[at]?.numeric ? column : { ...column, kind: fieldKind(fields[at]), ...(fields[at].jdbcType !== undefined && { jdbcType: fields[at].jdbcType }) });

/** The columns of the result of a statement for the window: each name once, and with a type that a new table can have. */
function queryColumns(result) {
  const taken = new Set(), rows = whole(result);
  return resultColumns(result).map((column, at) => {
    const field = result.fields?.[at], wanted = column.name.trim() || `column_${at + 1}`; let name = wanted;
    for (let next = 2; taken.has(fold(name)); next++) name = `${wanted}_${next}`;
    taken.add(fold(name));
    const type = typeof field?.type === 'number' ? mysqlFieldType(field) : field?.type ? column.type : field?.jdbcType === undefined ? seenType(rows.map(row => row[at])) : '';
    return { name, type, kind: kindOf(type, column.jdbcType), ...(column.jdbcType !== undefined && { jdbcType: column.jdbcType }) };
  });
}
/** The names of the columns of a new table. MySQL takes 64 characters, the others at least as many bytes. */
function newNames(columns, dialect) {
  const most = familyOf(dialect) === 'mysql' ? 64 : dialect === 'sqlite' ? Infinity : 63, taken = new Set(), size = text => most === 63 ? Buffer.byteLength(text) : text.length;
  const cut = (text, room) => { while (size(text) > room) text = [...text].slice(0, -1).join(''); return text.trimEnd(); };
  return columns.map(({ name: wanted }) => {
    let name = cut(wanted, most);
    for (let next = 2; taken.has(fold(name)); next++) name = `${cut(wanted, most - String(next).length - 1)}_${next}`;
    taken.add(fold(name)); return name;
  });
}
const aboutQuery = sql => { const text = sql.replace(/\s+/gu, ' ').trim(); return `query: ${text.length > 30 ? `${text.slice(0, 17)}...${text.slice(-10)}` : text}`; };

const isWorkbook = file => /\.xlsx$/iu.test(file ?? '');
/** Reads a sheet of a workbook in parts of rows, each as wide as its columns. */
async function readSheetRows(file, { sheet, header, rowHeader, width }, each, signal) {
  let first = header;
  const read = await readSheet(file, { sheet, signal }, async rows => {
    if (first) { rows = rows.slice(1); first = false; }
    if (rows.length) await each(rows.map(row => Array.from({ length: width }, (_none, at) => row[at + (rowHeader ? 1 : 0)] ?? null)));
  });
  if (sheet !== undefined && read.sheet !== sheet) throw Error('The sheet is not in the workbook any more. Open Import again.');
}
/** Reads a text file in parts of rows, each as wide as its columns. */
async function readFileRows(file, { charset, format, trim, header, rowHeader, width, formats }, each, signal) {
  const decoder = new TextDecoder(charset), reader = readerOf({ format, trim, header, formats });
  let first = header, waiting = [];
  const take = async (rows, last) => {
    if (first && rows.length) { rows = rows.slice(1); first = false; }
    for (const row of rows) waiting.push(Array.from({ length: width }, (_none, at) => row[at + (rowHeader ? 1 : 0)] ?? null));
    while (waiting.length >= 500 || last && waiting.length) { const part = waiting.slice(0, 500); waiting = waiting.slice(500); await each(part); }
  };
  for await (const bytes of fs.createReadStream(file, { signal, highWaterMark: 128 * 1024 })) await take(reader.push(decoder.decode(bytes, { stream: true })), false);
  await take([...reader.push(decoder.decode()), ...reader.end()], true);
}
/** The beginning of a file, without the line that the sample cuts. */
async function sampleOf(file, charset) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) throw Error('Enter the path of a file.');
  const handle = await fs.promises.open(file, 'r').catch(error => { throw Error(error.code === 'ENOENT' ? 'There is no such file.' : error.message); });
  try {
    if (!(await handle.stat()).isFile()) throw Error('Choose a file.');
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(SAMPLE), 0, SAMPLE, 0), text = new TextDecoder(charset).decode(buffer.subarray(0, bytesRead));
    return bytesRead < SAMPLE ? text : text.slice(0, text.lastIndexOf('\n') + 1) || text;
  } finally { await handle.close(); }
}

/**
 * `sources` gives data sources: ofId(id), list() → [{ id, name, schemas() }]. A source is what tree-objects-vscode.js makes of a row:
 * { family, id, name, names, tableModel, script, lend(work, { writes }), assertCurrent }.
 */
function createDataTransfer(vscode, { execute, sources, withProgress, memory }) {
  const windows = new Map();
  let number = 0;
  const say = (text, ...buttons) => vscode.window.showInformationMessage(text, ...buttons), warn = (text, ...buttons) => vscode.window.showWarningMessage(text, ...buttons);
  const label = (source, { schema, name }, qualify) => source.names.prefix({ schema }, qualify ?? (jdbc.supported(source.item) ? 'always' : 'auto')) + source.names.label(name);
  const destinationName = (target, to) => label(target, { schema: to.schema, name: to.table }, target.family === 'mysql' ? 'always' : undefined);
  async function show(command, entry, request) {
    const id = `transfer-${++number}`;
    windows.set(id, entry);
    try { return await execute(command, { id, ...request }); } finally { windows.delete(id); }
  }
  /**
   * A data source for the window `entry`, which stays the one the user saw: what the window asks for later is refused when the settings of that source
   * were changed meanwhile, so rows never go to another server than the one they were meant for.
   */
  function sourceIn(entry, id) {
    if (!entry.sources.has(id)) entry.sources.set(id, sources.ofId(id));
    const source = entry.sources.get(id);
    source.assertCurrent?.();
    source.destination?.current?.();
    return source;
  }
  /** What the window says of a source or a destination, without the word that stands for the only place of an engine that has no schemas. */
  const placed = (entry, item) => item?.schema === jdbc.NAMELESS && item.source !== undefined && sourceIn(entry, item.source).destination?.isNameless ? { ...item, schema: '' } : item;
  const shownPlace = (entry, item) => item.schema === '' && item.source !== undefined && sourceIn(entry, item.source).destination?.isNameless ? { ...item, schema: jdbc.NAMELESS } : item;
  const found = id => windows.get(String(id)) ?? (() => { throw Error('The window was closed.'); })();

  // Export Data to File.
  const choices = () => { const list = [...listExtractors(formatsOf(vscode))]; list.splice(3, 0, ['xlsx', XLSX]); list.splice(list.findIndex(([id]) => id === 'json'), 0, ['html-js', { label: 'HTML (js)', off: true }]);
    return list.map(([id, { label: name, extension, options, off, on }]) => ({ id, label: name, extension, options, ...(off && { off }), ...(on && Object.keys(on).length && { on }) })); };
  const extractorOf = id => id === 'xlsx' ? XLSX : listExtractors(formatsOf(vscode)).get(id) ?? (() => { throw Error('Choose a supported extractor.'); })();
  // What can be exported, an item: { name (of its file), shown, dialect, table (its written name), ddl(), first(), rows(service, kept, signal, each) }.
  // `first` gives { columns, rows } for the preview; `each({ columns, rows })` is awaited for every part and is called at least once.
  function selectOf(source, target, columns, qualify) {
    const { dialect, naming } = source.names, list = selectList(dialect, columns, naming);
    const table = label(source, target, qualify);
    return list === 't.*' ? `select ${columns.map(column => quoteName(column.name, dialect, naming)).join(', ')}\nfrom ${table}` : `select ${list}\nfrom ${table} t`;
  }
  function tableItem(source, target) {
    const { names } = source, { schema, name } = target;
    return { name, shown: [schema, name].filter(Boolean).join('.'), dialect: names.dialect, statementOf: columns => selectOf(source, target, columns), naming: names.naming, table: names.label(schema ?? '') && schema ? `${names.label(schema)}.${names.label(name)}` : names.label(name), ddl: () => source.script(target),
      first: () => source.lend(service => inSession(service, { readOnly: true }, async on => { const columns = await columnsOf(source, on, target), read = await on.run(selectOf(source, target, columns), PREVIEW); return { columns: toldOf(columns, read), rows: whole(read) }; })),
      rows: (service, kept, signal, each) => inSession(service, { readOnly: true }, async on => {
        const columns = kept(await columnsOf(source, on, target));
        await service.readRows(selectOf(source, target, columns), { sessionId: on.id, signal }, read => each({ columns: toldOf(columns, read), rows: whole(read) }));
      }) };
  }
  /** A result grid, or without `rows` a statement. `read(signal, each)` runs the statement; without it the rows that were read are all there is, and of the values in `cut` only the beginning. */
  function gridItem({ name, shown, dialect, table, columns, fields, rows, read, cut, statement }) {
    const loaded = rows ? { columns, rows: whole({ fields, rows }) } : MADE_UP;
    // The statement gives all of them, and not every extractor writes them all.
    const only = (kept, { columns: all, rows: read_ }) => { const some = kept(all), places = some.map(column => all.indexOf(column)); return some.length === all.length ? { columns: all, rows: read_ } : { columns: some, rows: read_.map(row => places.map(at => row[at])) }; };
    return { name, shown, dialect, table, cut: cut?.length, statementOf: () => statement, first: async () => loaded, rows: async (_service, kept, signal, each) => read
      ? read(signal, part => each(only(kept, { columns: columns ?? resultColumns(part), rows: whole(part) }))) : each(only(kept, loaded)) };
  }
  /** What is to be said of rows that cannot be read again, where some of their values are not whole. */
  const partsOf = items => { const cut = items.reduce((sum, item) => sum + (item.cut ?? 0), 0); return cut ? `Only the beginning of ${cut === 1 ? 'one value' : `${count(cut)} values`} was read from the database.` : undefined; };
  // Computed columns stay out of the statements unless they are asked for.
  const keptOf = (extractor, options) => columns => keptColumns(extractor, columns, options);
  const writerOf = async ({ dialect, naming, table, ddl }, columns, extractor, options) => createExtractor(extractor, { columns: columns.map(({ name, type, kind, key, jdbcType, identity }) => ({ name, type, kind, key, ...(jdbcType !== undefined && { jdbcType }), ...(identity && { identity }) })), table, dialect, naming,
    ...(options.ddl && extractor === 'insert' && ddl && { ddl: await ddl() }) }, { ...options, formats: formatsOf(vscode) });

  async function showExport(entry, files) {
    const remembered = memory?.get('rocketbrain.database.dataExtractor', 'csv'), list = choices(), { items } = entry;
    const answer = await show('rocketbrain.desktop.exportData', entry, { sources: items.map(({ shown }) => shown).filter(Boolean), names: files ?? items.map(({ name }) => name), directory: os.homedir(), ...(items.some(({ ddl }) => !ddl) && { ddl: false }),
      extractors: list, extractor: list.some(({ id, off }) => id === remembered && !off) ? remembered : formatsOf(vscode)[0].id });
    return answer ?? { state: 'cancelled' };
  }
  async function exportData(source, targets) {
    if (!targets.length) throw Error('There is nothing to export here.');
    return showExport({ items: targets.map(target => tableItem(source, target)), lend: work => source.lend(work) });
  }
  /** The same window for a result grid, or for a statement that was not run yet: that one has no `shown` and no `rows`. */
  const exportGrid = grid => showExport({ items: [gridItem(grid)], lend: work => work() });

  async function exportPreview(entry, { extractor, options = {} }) {
    const [item] = entry.items;
    if (extractor === 'xlsx') return { text: '', note: 'The file is binary, so there is nothing to show here.' };
    entry.first ??= item.first().catch(error => { entry.first = undefined; throw error; });
    const { columns, rows } = await entry.first, kept = keptOf(extractor, options)(columns), places = kept.map(column => columns.indexOf(column)), writer = await writerOf(item, kept, extractor, options);
    return { text: writer.push(rows.slice(0, PREVIEW).map(row => places.map(at => row[at]))) + writer.end() };
  }
  /** Writes one item into a file. An earlier file of that name stays until the new one is complete. */
  async function exportItem(service, item, { file, extractor, options, signal, progress }) {
    const part = `${file}.${randomUUID().slice(0, 8)}.part`, handle = await fs.promises.open(part, 'wx');
    let done = 0, writer, book;
    try {
      await item.rows(service, keptOf(extractor, options), signal, async ({ columns, rows }) => {
        if (extractor === 'xlsx') book ??= workbookWriter(bytes => handle.writeFile(bytes), { transpose: options.transpose === true, query: options.separateSheet === false ? undefined : item.statementOf?.(columns)?.trim() });
        if (book) await book.push(columns.map(({ name }) => name), rows.map(row => row.map((value, at) => sheetValue(value, columns[at] ?? {}))));
        else { writer ??= await writerOf(item, columns, extractor, options); await handle.writeFile(writer.push(rows)); }
        done += rows.length; progress?.(done);
      });
      if (book) await book.end();
      else if (writer) await handle.writeFile(writer.end());
      await handle.close();
      await renameOver(part, file);
    } catch (error) { book?.stop(); await handle.close().catch(() => {}); await fs.promises.unlink(part).catch(() => {}); throw error; }
    return done;
  }
  /** Export to File, Export to Files: the window stays open with the message when it answers one. */
  async function exportRun(entry, { extractor, options = {}, place }) {
    const { items } = entry, { extension } = extractorOf(extractor), several = items.length > 1, where = String(place ?? '').trim();
    if (!where || !path.isAbsolute(where) || where.includes('\0')) throw Error(several ? 'Enter the full path of a folder.' : 'Enter the full path of a file.');
    const stat = await fs.promises.stat(where).catch(() => undefined);
    if (several ? !stat?.isDirectory() : stat?.isDirectory() || /[\\/]$/u.test(where)) throw Error(several ? 'There is no such folder.' : 'This is a folder. Enter the name of a file.');
    if (!several && !(await fs.promises.stat(path.dirname(where)).catch(() => undefined))?.isDirectory()) throw Error('The folder of this file does not exist.');
    const files = items.map(({ name }) => several ? path.join(where, `${name.replace(/[<>:"/\\|?*\x00-\x1f]/gu, '_')}.${extension}`) : where), there = files.filter(file => fs.existsSync(file));
    if (new Set(files.map(fold)).size < files.length) throw Error('Two of these tables would have the same file.');
    if (there.length && await warn(there.length === 1 ? `${path.basename(there[0])} already exists. Do you want to replace it?` : `${there.length} of these files already exist. Do you want to replace them?`, { modal: true }, 'Replace') !== 'Replace') return { state: 'asked' };
    let finished = 0;
    void withProgress(several ? 'Export Data to Files' : 'Export Data to File', (signal, progress) => entry.lend(async service => {
      let rows = 0;
      for (const [at, item] of items.entries()) { rows += await exportItem(service, item, { file: files[at], extractor, options, signal, progress: done => progress(`${item.name}: ${count(done)} rows`) }); finished++; }
      return rows;
    })).then(async rows => {
      const part = partsOf(items);
      if (await (part ? warn : say)([`${rowsWere(rows)} exported to ${several ? `${files.length} files` : path.basename(files[0])}.`, part].filter(Boolean).join(' '), 'Show in Explorer')) await execute('revealFileInOS', vscode.Uri.file(files[0]));
    // They are written in the order of the rows, one after the other.
    }, error => vscode.window.showErrorMessage([`Export failed: ${error.message}`, several && (finished ? `The files up to ${path.basename(files[finished - 1])} are complete: ${count(finished)} of ${count(files.length)}.` : 'No file was written.')].filter(Boolean).join(' ')));
    return { state: 'started' };
  }
  async function exportText(entry, { extractor, options = {} }) {
    const [item] = entry.items;
    if (extractor === 'xlsx') throw Error('A workbook cannot be copied as text.');
    const text = await withProgress('Copy to Clipboard', signal => entry.lend(async service => {
      const parts = []; let writer;
      await item.rows(service, keptOf(extractor, options), signal, async ({ columns, rows }) => { writer ??= await writerOf(item, columns, extractor, options); parts.push(writer.push(rows)); });
      return parts.join('') + (writer?.end() ?? '');
    }));
    await vscode.env.clipboard.writeText(text.replace(/\n$/u, ''));
    if (item.cut) void warn(partsOf([item]));
    return { state: 'copied' };
  }
  async function browse({ what, at, name, extension, title }) {
    const there = typeof at === 'string' && path.isAbsolute(at) ? vscode.Uri.file(at) : undefined, one = uri => uri && { path: uri.fsPath };
    if (what === 'folder') return one((await vscode.window.showOpenDialog({ title, canSelectFolders: true, canSelectFiles: false, canSelectMany: false, defaultUri: there }))?.[0]) ?? {};
    if (what === 'save') return one(await vscode.window.showSaveDialog({ title, defaultUri: there, ...(extension && { filters: { [name ?? extension]: [extension] } }) })) ?? {};
    return one((await vscode.window.showOpenDialog({ title, canSelectMany: false, defaultUri: there }))?.[0]) ?? {};
  }

  // Import Data from File(s)… and Copy Table to….
  const targetKey = to => JSON.stringify([to.source, to.schema, to.table]);
  const changedColumns = () => Error('The destination columns changed. Open Import again.');
  function destination(source, schema) {
    if (source.isReadOnly) throw Error('The destination is read-only.');
    if (source.family !== 'jdbc') return;
    if (!source.destination) throw Error('Choose a connected PostgreSQL, H2, HSQLDB, Derby, Firebird or DuckDB destination.');
    return source.destination(schema);
  }
  /**
   * `from`: [{ kind: 'table', source, schema, name } | { kind: 'file', path } | { kind: 'query', source, schema, name, sql }], `to`: { source, schema, table } they go to at first.
   * `grid`: the result behind a query with `grid`, whose rows need not be read again. The window drops that mark as soon as the statement or its place is changed.
   */
  async function importData({ from, to, grid }) {
    const entry = { read: new Map(), sources: new Map(), targets: new Map(), copies: new Map(), grid };
    for (const id of [to?.source, ...from.filter(item => !item.grid).map(({ source }) => source)]) if (id !== undefined) sourceIn(entry, id);
    const answer = await show('rocketbrain.desktop.importData', entry, { from: from.map(item => shownPlace(entry, item)), to: to && shownPlace(entry, to), temporary: os.tmpdir(), charsets: CHARSETS, formats: formatsOf(vscode).map(({ id, name }) => [id, name]) });
    if (!answer?.list?.length) return { state: 'cancelled' };
    return carry(answer.list, entry.sources, entry);
  }
  /** Copy to Database… of a result grid, as exportGrid gets one, with `title`, `sql`, `place`, and `source` and `schema` where they are known. `all`: there are no rows but these. */
  const gridRequest = grid => ({ from: [{ kind: 'query', grid: true, name: grid.title, place: grid.place, sql: grid.sql ?? '', ...(grid.source !== undefined && grid.sql && { source: grid.source, schema: grid.schema }) }], grid });
  // The rows of a grid are copied as they stand there when they are all of them and whole, or when its statement must not be run again.
  const isWhole = grid => grid.all === true && !grid.cut?.length;
  const fromGrid = (from, grid) => !grid.read || from.cached !== false && isWhole(grid);
  /** Work with a session that is where a statement was written for. */
  const inQuery = (service, source, { schema }, work) => inSession(service, { readOnly: true }, async on => {
    if (source.family !== 'sqlite' && schema && on.opened.database !== schema) await service.setConsoleSchema(schema, { sessionId: on.id, expectedConnectionId: on.opened.connectionId, expectedDatabase: on.opened.database });
    return work(on);
  });
  const querySource = (entry, from) => {
    const source = sourceIn(entry, from.source);
    if (!String(from.sql ?? '').trim()) throw Error('Enter a statement.');
    if (!runsAgain(from.sql, source.names.dialect)) throw Error('Enter one statement that only reads rows.');
    return source;
  };
  async function readQuery(entry, from) {
    if (from.grid) {
      const { grid } = entry, rows = whole(grid), known = queryColumns(grid);
      return { columns: known, dialect: grid.dialect, rows: rows.slice(0, PREVIEW).map(row => row.map(shown)), ...(grid.read && isWhole(grid) && { cached: true }),
        note: `${aboutQuery(from.sql)}${grid.read || isWhole(grid) ? '' : `  Only ${rows.length === 1 ? 'the row that was' : `the ${count(rows.length)} rows that were`} read can be copied.`}` };
    }
    const source = querySource(entry, from);
    return source.lend(service => inQuery(service, source, from, async on => {
      const result = await on.run(from.sql, PREVIEW);
      if (!result.columns?.length) throw Error('This statement gives no rows.');
      return { columns: queryColumns(result), dialect: source.names.dialect, rows: whole(result).map(row => row.map(shown)), note: aboutQuery(from.sql) };
    }));
  }
  /** Every row of a query, in parts. */
  async function eachOfQuery(entry, from, columns, signal, each) {
    const take = part => {
      const now = queryColumns({ ...part, rows: [] });
      if (now.length !== columns.length || now.some(({ name }, at) => name !== columns[at].name)) throw Error('The source columns changed. Open Import again.');
      return each(whole(part));
    };
    if (from.grid) return fromGrid(from, entry.grid) ? each(whole(entry.grid)) : entry.grid.read(signal, take);
    const source = querySource(entry, from);
    return source.lend(service => inQuery(service, source, from, on => service.readRows(from.sql, { ...on.session, signal }, take)));
  }
  /** The columns and the first rows of a source: { columns, rows, note, dialect, format, header, trim }. */
  async function readSource(entry, from) {
    if (from.kind === 'query') return readQuery(entry, from);
    if (from.kind === 'file' && isWorkbook(from.path)) {
      if (!path.isAbsolute(from.path)) throw Error('Enter the path of a file.');
      const rows = [], { sheets, sheet } = await readSheet(from.path, { sheet: from.sheet, most: 2000 }, part => { rows.push(...part); }).catch(error => { throw error.code === 'ENOENT' ? Error('There is no such file.') : error; });
      const names = rows[0] ?? [], isHead = rows.length > 1 && names.length > 0 && names.every(name => name !== null && !/^-?\d/u.test(name)) && new Set(names.map(name => name.toLowerCase())).size === names.length;
      const header = from.header ?? isHead, rowHeader = from.rowHeader ?? false, columns = fileColumns(rows, { header, rowHeader }), skip = rowHeader ? 1 : 0;
      if (!rows.length) throw Error(`The sheet ${sheets.find(({ id }) => id === sheet).name} is empty.`);
      return { columns, format: 'xlsx', header, rowHeader, trim: false, sheets, sheet, rows: rows.slice(header ? 1 : 0, (header ? 1 : 0) + PREVIEW).map(row => columns.map((_column, at) => row[at + skip] ?? null)), note: `file: ${path.basename(from.path)}  sheet: ${sheets.find(({ id }) => id === sheet).name}` };
    }
    if (from.kind === 'file') {
      const text = await sampleOf(from.path, from.charset), guess = detectFormat(text), formats = formatsOf(vscode), chosen = formats.find(({ id }) => id === from.format), format = chosen?.id ?? guess.format;
      // A format that was changed or added tells of its header and its blanks itself. The four as they are at first are looked up in the text.
      const own = chosen && !isUsual(chosen) ? { header: !!chosen.header, trim: chosen.trim, rowHeader: chosen.rowHeader === true } : { ...guess, rowHeader: false };
      const header = from.header ?? own.header, trim = from.trim ?? own.trim, rowHeader = from.rowHeader ?? own.rowHeader, reader = readerOf({ format, trim, header, formats: chosen ? formats : undefined }), rows = [...reader.push(text), ...reader.end()].slice(0, 2000);
      const columns = fileColumns(rows, { header, rowHeader }), skip = rowHeader ? 1 : 0;
      return { columns, format, header, trim, rowHeader, detected: guess.format, rows: rows.slice(header ? 1 : 0, (header ? 1 : 0) + PREVIEW).map(row => columns.map((_column, at) => row[at + skip] ?? null)), note: `file: ${path.basename(from.path)}  format: ${chosen?.name ?? { csv: 'CSV', tsv: 'TSV', pipe: 'Pipe-separated', semicolon: 'Semicolon-separated' }[format]}` };
    }
    const source = sourceIn(entry, from.source), target = { schema: from.schema, name: from.name };
    const place = source.destination?.(from.schema);
    return source.lend(service => inSession(service, { readOnly: true, pin: !!place }, async on => {
      const info = place && await jdbc.describe(service, on.id, place, from.name);
      const columns = info?.columns ?? await columnsOf(source, on, target), result = await on.run(selectOf(source, target, columns), PREVIEW);
      if (place) source.destination(from.schema);
      return { columns, dialect: source.names.dialect, rows: result.rows.map(row => row.map(shown)), note: `table: ${from.name}`, keys: !!info || source.family !== 'jdbc', ...(info && { key: info.key }) };
    }));
  }
  const keyOf = from => JSON.stringify([from.kind, from.source, from.schema, from.name, from.path, from.charset, from.format, from.header, from.rowHeader, from.trim, from.sql, from.grid === true, from.sheet]);
  /** A source is read once for the window, until it is asked to read it again. */
  function described(entry, from, again) {
    const key = keyOf(from);
    if (again) entry.read.delete(key);
    if (!entry.read.has(key)) entry.read.set(key, readSource(entry, from).catch(error => { entry.read.delete(key); throw error; }));
    return entry.read.get(key);
  }
  /** The tables of a schema, and what the rows of a source would go into there. */
  async function targetOf(entry, { from, to, name }) {
    const source = sourceIn(entry, to.source), place = destination(source, to.schema);
    const wanted = place ? to.table ?? '' : String(to.table ?? '').trim();
    const model = place ? await source.lend(service => inSession(service, { readOnly: true, pin: true }, ({ session }) => jdbc.inspect(service, session, place, to)))
      : await source.tableModel({ schema: to.schema });
    if (place) {
      destination(source, to.schema);
      if (to.table !== undefined) {
        // A second mapping or an older request can finish after the user
        // reviewed this table. Never replace the shape behind that review.
        const key = targetKey(to);
        if (entry.targets.has(key) && entry.targets.get(key) !== model.shape) throw jdbc.changed();
        if (model.shape) entry.targets.set(key, model.shape);
      }
    }
    const same = place ? name => name : fold, all = model.tables.map(table => table.name), taken = new Set([...all, ...model.names ?? []].map(same));
    if (to.table !== undefined) {
      const there = all.find(table => same(table) === same(wanted));
      if (there !== undefined) {
        if (model.columns) return { tables: all, table: there, existing: true, columns: model.columns };
        const columns = await source.lend(service => inSession(service, { readOnly: true }, on => columnsOf(source, on, { schema: to.schema, name: there })));
        if (source.family === 'mysql') {
          const key = targetKey({ ...to, table: there }), shape = JSON.stringify(columns);
          if (entry.targets.has(key) && entry.targets.get(key) !== shape) throw changedColumns();
          entry.targets.set(key, shape);
        }
        return { tables: all, table: there, existing: true, columns: columns.map(({ name: column, type, generated, counts }) => ({ name: column, type, ...(generated && { generated }), ...(counts && { counts }) })) };
      }
      if (wanted && taken.has(same(wanted))) throw Error(`The schema has another object called ${wanted}.`);
    }
    // A result is called 'Result 1', which no table should be.
    const own = from?.kind === 'query' ? name.replace(/[^\p{L}\p{N}_$]+/gu, '_') : name;
    let table = wanted || own;
    if (to.table === undefined) for (let next = 2; taken.has(same(table)); next++) table = `${own}_${next}`;
    const read = from && await described(entry, from).catch(() => undefined), names = newNames(read?.columns ?? [], source.names.dialect);
    return { tables: all, table, existing: false, columns: (read?.columns ?? []).map((column, at) => ({ name: names[at], type: newType(column, read.dialect, source.names.dialect), ...(names[at] !== column.name && { from: column.name }) })) };
  }
  const copyKey = (from, to) => JSON.stringify([keyOf(from), targetKey(to), to.columns.map(c => [c.from, c.name, c.type]), to.edits]);
  const copyChanged = () => Error('The SQLite definition or mapping changed. Review DDL Preview again.');
  const copyStructure = (from, source, target) => from.kind === 'table' && from.dataOnly === false && source.family === 'sqlite' && target.family === 'sqlite';
  /** Whether a new column still has the type of its source, which needs no check: a driver told it, and not the user. */
  const keptIn = (columns, own, dialect) => ({ from, type }) => { const known = columns.find(({ name }) => name === from); return known !== undefined && newType(known, own, dialect) === type; };
  /** Within one engine that a driver speaks to. */
  const driverStructure = (from, source, target) => from.kind === 'table' && from.dataOnly === false && source.family === 'jdbc' && target.family === 'jdbc' && source.names.dialect === target.names.dialect;
  const serverStructure = (from, source, target) => from.kind === 'table' && from.dataOnly === false && source.family === 'mysql' && target.family === 'mysql';
  async function mysqlContext(service, { id, session }, schema) {
    const context = await service.observeSqlExecutionContext(id);
    if (!schema || !Number.isSafeInteger(session.expectedConnectionId) || context.connectionId !== session.expectedConnectionId ||
        context.serverConnectionId !== String(session.expectedConnectionId) || !Array.isArray(context.sqlMode) ||
        context.sqlMode.includes('NO_BACKSLASH_ESCAPES')) throw Error('Import requires a stable MySQL or MariaDB connection with standard backslash escapes.');
    session.expectedSqlMode = context.sqlMode;
    return context;
  }
  async function mysqlNames(on, context, to) {
    const schema = literal(to.schema, { kind: 'text' }, context.dialect);
    // With lower_case_table_names=1 (including Windows), SHOW CREATE and
    // information_schema use the lower-case name even for a quoted CREATE.
    let table = to.table;
    if (table !== fold(table)) {
      const mode = await on.run('select @@lower_case_table_names', 1);
      const rule = String(mode.rows[0]?.[0]);
      if (mode.truncated || mode.rows.length !== 1 || !['0', '1', '2'].includes(rule)) throw mysqlCopyChanged();
      if (rule === '1') {
        if (table.replace(/[A-Z]/gu, c => c.toLowerCase()) !== fold(table)) {
          throw Error('Use a lowercase table name on this server.');
        }
        table = fold(table);
      }
    }
    const result = await on.run('select distinct CONSTRAINT_NAME from information_schema.TABLE_CONSTRAINTS ' +
      `where CONSTRAINT_SCHEMA = ${schema} and CONSTRAINT_TYPE in ('FOREIGN KEY','CHECK') limit 5001`, 5000);
    if (result.truncated || result.rows.length > 5000) throw Error('Too many constraints in the target schema. Use Data Only.');
    return { table, taken: result.rows.map(([name]) => name) };
  }
  async function serverPlan(reader, on, source, from, to, target, context, { table, taken }) {
    const original = await mysqlContext(reader, on, from.schema);
    if (original.dialect !== context.dialect || source.names.dialect !== original.dialect || target.names.dialect !== context.dialect ||
        JSON.stringify(original.sqlMode) !== JSON.stringify(context.sqlMode)) throw Error('Choose the same engine and SQL mode, or use Data Only.');
    await reader.begin(on.session);
    const definition = await reader.mysqlCopyDefinition(from, on.session);
    const columns = await columnsOf(source, on, from);
    const input = { ...definition, columns };
    const plan = mysqlCopy(input, from, { ...to, table }, taken);
    // A changed source comment could otherwise disappear behind a draft.
    if (to.edits?.length) plan.before = mysqlCopy(input, from, { ...to, table, edits: undefined }, taken).text;
    source.assertCurrent?.(); target.assertCurrent?.();
    return plan;
  }
  const changedDefinition = () => Error('The definition of the source or the names of the destination changed. Review DDL Preview again.');
  /** What the names of a destination say that a new table has to know: { tables, taken }. `on` is what inSession gives. */
  async function namesThere(service, on, target, to) {
    const place = destination(target, to.schema), { dialect } = target.names, { run, session } = on, many = sql => run(sql, 100000);
    if (place) return { tables: (await service.transferTables(place, session)).filter(({ kind }) => /^(?:BASE )?TABLE$/iu.test(kind)).map(({ name }) => name), taken: await takenNames(many, dialect, place.schema) };
    // The names of indexes and references belong to a schema of MySQL and to a file of SQLite.
    if (target.family === 'sqlite') { const { tables, names } = await target.tableModel({ schema: to.schema }); return { tables: tables.map(({ name }) => name), taken: names ?? [] }; }
    return { tables: [], taken: (await mysqlNames(on, await mysqlContext(service, on, to.schema), to)).taken };
  }
  /** The statements of a copy that brings more than the rows, where a driver is on one side at least or the engines differ. `on` is the session that reads the source. */
  async function driverPlan(reader, on, source, from, to, target, there) {
    const { dialect, naming } = target.names, own = source.names.dialect, place = source.destination?.(from.schema), many = sql => on.run(sql, 100000);
    if (source.family === 'jdbc' && !place) throw Error('Use Data Only for this source.');
    const isSame = driverStructure(from, source, target), at = { ...there, isSameSource: source.id === target.id };
    if (source.family === 'jdbc') {
      const { columns } = await jdbc.describe(reader, on.id, place, from.name), definition = await readDefinition(reader, many, { dialect: own, schema: place.schema, catalog: place.catalog, name: from.name }, { isPlain: !isSame });
      // PostgreSQL has a name of its own for a type that is still the one of its column.
      const isKept = keptIn(columns, own, dialect), kept = to.columns.map(column => ({ ...column, isKept: isKept(column) }));
      if (isSame) { for (const { type, isKept } of kept) if (!isKept) jdbc.columnType(type); return tableCopy(definition, from, { ...to, columns: kept }, at, { dialect, naming }); }
      if (target.family === 'jdbc') for (const { type } of to.columns) jdbc.columnType(type);
      return plainCopy(definition.detail, from, to, at, { source: own, dialect, naming, table: destinationName(target, to) });
    }
    if (target.family === 'jdbc') for (const { type } of to.columns) jdbc.columnType(type);
    const { model } = await source.tableModel({ schema: from.schema, name: from.name });
    return plainCopy(detailOf(model), from, to, at, { source: own, dialect, naming, table: destinationName(target, to) });
  }
  async function copyFiles(source, target, expected) {
    source.assertCurrent?.(); target.assertCurrent?.();
    const files = [source, target].map(item => item.item.route().file);
    const actual = JSON.stringify(await Promise.all(files.map(sqliteFileId)));
    if (expected !== undefined && expected !== actual) throw copyChanged();
    return actual;
  }
  async function copySource(reader, on, from, to) {
    if (from.schema !== 'main' || to.schema !== 'main') throw Error('Choose the main SQLite schema.');
    await on.run('begin');
    return reader.sqliteCopySchema(from.name, on.session);
  }
  /** The statements for a new table: { text, statements, structure, left }. A copy with more than the data brings the other parts of its source along, and `left` names those that stay behind. */
  async function statementOf(entry, { from, to }) {
    const plain = text => ({ text, statements: [text] });
    const target = sourceIn(entry, to.source), { dialect, naming } = target.names, about = { table: destinationName(target, to), dialect, naming, columns: to.columns.map(({ name, type }) => ({ name, type: String(type).trim() })) };
    const place = destination(target, to.schema);
    if (!about.columns.length) throw Error('The table has no columns.');
    const rowsOnly = from.kind !== 'table' || from.dataOnly !== false, isKept = place && rowsOnly && from.kind === 'table' ? keptIn((await described(entry, from)).columns, sourceIn(entry, from.source).names.dialect, dialect) : () => false;
    for (const [at, { name, type }] of about.columns.entries()) {
      if (!name || /;|--|\/\*/u.test(type)) throw Error('Enter a name and a type for every column.');
      if (place) { jdbc.identifier(name, dialect); if (rowsOnly && !isKept(to.columns[at])) jdbc.columnType(type); }
    }
    if (place) {
      jdbc.identifier(to.table, dialect);
      if (new Set(about.columns.map(column => column.name)).size !== about.columns.length) throw Error('Choose distinct column names.');
    }
    if (to.edits !== undefined && (to.existing || from.kind !== 'table' || from.dataOnly !== false || target.family !== 'mysql')) throw mysqlCopyChanged();
    if (rowsOnly) return plain(createStatement(about));
    const source = sourceIn(entry, from.source);
    if (serverStructure(from, source, target)) {
      const key = copyKey(from, to), review = {};
      entry.copies.set(key, review);
      const options = { readOnly: true, pin: true };
      const { context, names } = await target.lend(service => inSession(service, options, async on => {
        const context = await mysqlContext(service, on, to.schema);
        return { context, names: await mysqlNames(on, context, to) };
      }));
      const { text, before, structure } = await source.lend(reader => inSession(reader, options, on => serverPlan(reader, on, source, from, to, target, context, names)));
      if (entry.copies.get(key) !== review) throw mysqlCopyChanged();
      Object.assign(review, { text, before, sqlMode: context.sqlMode });
      return { text, structure };
    }
    if (to.edits !== undefined) throw mysqlCopyChanged();
    if (copyStructure(from, source, target)) {
      const key = copyKey(from, to);
      const review = {};
      entry.copies.set(key, review);
      const files = await copyFiles(source, target);
      const table = await source.lend(reader => inSession(reader, { readOnly: true, pin: true }, on => copySource(reader, on, from, to)));
      const { names } = await target.tableModel({ schema: to.schema });
      const { text } = sqliteCopy(table, names, to);
      await copyFiles(source, target, files);
      if (entry.copies.get(key) !== review) throw copyChanged();
      Object.assign(review, { text, files });
      return { text };
    }
    const key = copyKey(from, to), review = {}, options = { readOnly: true, pin: true };
    entry.copies?.set(key, review);
    const there = await target.lend(service => inSession(service, options, on => namesThere(service, on, target, to)));
    const made = await source.lend(reader => inSession(reader, options, on => driverPlan(reader, on, source, from, to, target, there)));
    if (entry.copies && entry.copies.get(key) !== review) throw changedDefinition();
    review.text = made.text;
    return made;
  }

  /** Copies the rows of every pair one after another, each in a transaction of its own. */
  async function carry(asked, known = new Map(), previews) {
    const entry = { read: new Map(), sources: known, targets: previews?.targets, copies: previews?.copies, grid: previews?.grid }, done = [];
    let at = 0, list = asked;
    try {
      list = asked.map(({ from, to }) => ({ from: placed(entry, from), to: placed(entry, to) }));
      const review = [];
      for (const { to } of list) {
        const target = sourceIn(entry, to.source);
        const place = destination(target, to.schema);
        if (place) {
          jdbc.identifier(to.table, target.names.dialect);
          if (typeof to.existing !== 'boolean' || to.existing && !entry.targets?.has(targetKey(to))) throw jdbc.changed();
          const name = label(target, { schema: to.schema, name: to.table });
          const { catalog } = place;
          review.push(`${target.name}${catalog ? ` [${catalog}]` : ''}: ${to.existing ? 'Insert into' : 'Create and insert into'} ${name}`);
        }
      }
      // The PostgreSQL preference for reviewed grid edits grants no permission
      // to import a file or create a table. Ask for this operation separately.
      if (review.length && await warn('Import data into these JDBC destinations?', { modal: true, detail: review.join('\n') }, 'Import') !== 'Import') return { state: 'cancelled' };
      await withProgress(list.some(({ from }) => from.kind !== 'table') ? 'Import Data' : list.length > 1 ? 'Copy Tables' : 'Copy Table', async (signal, progress) => {
        for (const pair of list) {
          const preview = await previews?.read.get(keyOf(pair.from));
          done.push({ ...pair, ...await carryOne(entry, pair, signal, rows => progress(`${pair.to.table}: ${count(rows)} rows`), preview) });
          at++;
        }
      });
    } catch (error) {
      const { to } = list[at] ?? list.at(-1);
      const message = error.importUnconfirmed ? `Could not confirm the import into ${to.table}` : `The rows for ${to.table} were not copied`;
      void vscode.window.showErrorMessage(`${message}: ${error.message}${done.length ? ` ${count(done.length)} of ${count(list.length)} tables are complete.` : ''}`);
      return { state: 'failed' };
    }
    const rows = done.reduce((sum, item) => sum + item.rows, 0), refused = done.filter(item => item.failed);
    // The values of a grid whose statement must not run again can be shorter than those of the database.
    const part = done.some(({ from }) => from.grid && fromGrid(from, entry.grid)) && partsOf([{ cut: entry.grid.cut?.length }]);
    const text = [`${rowsWere(rows)} copied to ${done.length === 1 ? done[0].to.table : `${done.length} tables`}.`, part].filter(Boolean).join(' ');
    if (!refused.length) void (part ? warn : say)(text);
    else void warn(`${text} ${rowsWere(refused.reduce((sum, item) => sum + item.failed, 0))} refused, see ${refused.map(item => path.basename(item.to.errors)).join(', ')}.`, 'Open File').then(async pressed => {
      if (pressed) await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(refused[0].to.errors)));
    });
    return { state: 'applied', rows, failed: refused.length };
  }
  async function carryOne(entry, { from, to }, signal, progress, preview) {
    const target = sourceIn(entry, to.source), source = from.kind === 'table' ? sourceIn(entry, from.source) : undefined, { dialect, naming } = target.names;
    const query = from.kind === 'query', asked = query && !from.grid ? sourceIn(entry, from.source) : undefined;
    const place = destination(target, to.schema), table = destinationName(target, to), mysql = target.family === 'mysql';
    const guard = () => {
      if (signal?.aborted) throw Error('Import cancelled.');
      target.assertCurrent?.(); source?.assertCurrent?.(); asked?.assertCurrent?.();
      if (mysql && target.isReadOnly) throw Error('The destination is read-only.');
      target.destination?.current?.(); source?.destination?.current?.();
    };
    guard();
    if (place && source?.id === target.id && from.schema === to.schema && from.name === to.table) throw Error('Choose a different destination table.');
    const read = await described(entry, from, !!(place || source?.destination));
    const shape = value => JSON.stringify([value.columns, value.key]);
    if (preview && (place || source?.destination || mysql) && shape(preview) !== shape(read)) throw Error('The source columns changed. Open Import again.');
    const used = to.columns.filter(column => column.from != null).map(column => ({ ...column, at: -1, from: read.columns.find(item => item.name === column.from) ?? (() => { throw Error(`The source has no column ${column.from}.`); })() }));
    if (!used.length) throw Error('No column of the table has a source.');
    const structure = !to.existing && copyStructure(from, source, target);
    const server = !to.existing && serverStructure(from, source, target);
    if (!server && to.edits !== undefined) throw mysqlCopyChanged();
    const driver = !to.existing && !structure && !server && from.kind === 'table' && from.dataOnly === false;
    const reviewed = (structure || server || driver) && { ...entry.copies?.get(copyKey(from, to)) };
    if (server && !reviewed?.text) throw mysqlCopyChanged();
    if (structure && entry.copies && !reviewed?.text) throw copyChanged();
    const files = structure && await copyFiles(source, target, reviewed?.files);
    const { statements: creates = [], later = [], generated: computed, counters = [], isOneByOne, text: planned } = server ? { statements: [reviewed.text] } : to.existing || structure ? {} : await statementOf(entry, { from, to });
    if (driver && reviewed.text && planned !== reviewed.text) throw changedDefinition();
    if (to.errors && !path.isAbsolute(to.errors)) throw Error('Enter the full path of the file for errors.');
    let errors;
    const write = async text => { errors ??= await fs.promises.open(to.errors, 'wx'); await errors.writeFile(text); };
    try {
      guard();
      if (place) destination(target, to.schema);
      const pin = !!place || structure || mysql;
      return await target.lend(writer => inSession(writer, { readOnly: false, pin }, async receiver => {
        const { id, run, session } = receiver;
        guard();
        const context = mysql && await mysqlContext(writer, receiver, to.schema);
        if (server && JSON.stringify(context.sqlMode) !== JSON.stringify(reviewed.sqlMode)) throw mysqlCopyChanged();
        guard();
        // Writing a part of the rows early would have to wait for whoever reads the same file.
        if (dialect === 'sqlite' && (source || query)) await run('pragma cache_spill = off');
        await writer.setAutocommit(false, session);
        const stop = () => { void Promise.resolve(writer.cancel?.(id)).catch(() => {}); };
        if (pin) signal?.addEventListener('abort', stop, { once: true });
        let made = false, creating = false, committing = false;
        try {
          guard();
          if (place) {
            destination(target, to.schema);
            // The text and bytea literals used for Import require standard
            // PostgreSQL string handling, including when a role overrides it.
            if (dialect === 'postgresql') await run('set local standard_conforming_strings = on');
            if (dialect === 'postgresql' && to.existing) await run(`lock table ${table} in row exclusive mode`);
            const model = await jdbc.inspect(writer, session, place, to);
            if (to.existing && entry.targets.get(targetKey(to)) !== model.shape) throw jdbc.changed();
            destination(target, to.schema);
            guard();
          }
          // Derby locks its catalog while CREATE is uncommitted. Open the
          // reader and check its columns before taking that lock. A failed
          // read should also leave no new table on engines that commit DDL.
          const createOnce = async () => {
            if (!creates.length || made) return;
            guard();
            creating = true;
            for (const statement of creates) { guard(); await run(statement); made = true; }
            for (const statement of openCounters(table, counters, target.names)) await run(statement);
            // A row can come before the one of the same table that it refers to.
            if (driver && dialect === 'sqlite') await run('pragma defer_foreign_keys = on');
            // Firebird knows a new table only in the next transaction.
            if (dialect === 'firebird') await writer.commit(session);
          };
          if (!server && (!place || !source && !query)) await createOnce();
          if (mysql && !server) {
            // CREATE commits on its own. Acquire a metadata lock on the receiving table before checking its engine.
            guard();
            await run(`select 1 from ${table} limit 0`, 1);
            guard();
            const text = value => literal(value, { kind: 'text' }, dialect);
            const info = await run(`select ENGINE, TABLE_TYPE from information_schema.TABLES where TABLE_SCHEMA = ${text(to.schema)} and TABLE_NAME = ${text(to.table)}`, 2);
            if (info.truncated || info.rows.length !== 1 || info.rows[0][0] !== 'InnoDB' || info.rows[0][1] !== 'BASE TABLE') {
              throw Error('Import needs a transactional InnoDB table.');
            }
            if (to.existing && entry.targets) {
              const columns = await columnsOf(target, { run }, { schema: to.schema, name: to.table });
              if (entry.targets.get(targetKey(to)) !== JSON.stringify(columns)) throw changedColumns();
            }
          }
          const about = { target: { service: writer, session: id, dialect, naming, table, guard, isOverriding: isOverriding(counters, dialect), isOneByOne, expectedConnectionId: session.expectedConnectionId, expectedSqlMode: session.expectedSqlMode }, asNull: to.asNull === true, signal, progress, ...(to.errors && { errors: { write } }) };
          let moved;
          if (source) {
            moved = await source.lend(reader => inSession(reader, { readOnly: true, pin: !!source.destination || structure || server }, async on => {
              let generated = computed, counter;
              if (server) {
                const names = await mysqlNames(receiver, context, to);
                const plan = await serverPlan(reader, on, source, from, to, target, context, names);
                if (plan.text !== reviewed.text || plan.before !== reviewed.before) throw mysqlCopyChanged();
                await createOnce();
                guard();
                // CREATE implicitly committed. Lock the new table and re-read
                // its full definition before sending even the first INSERT.
                await writer.begin(session);
                const created = { schema: to.schema, name: names.table };
                const definition = await writer.mysqlCopyDefinition(created, session);
                const columns = await columnsOf(target, receiver, created);
                const identity = columns.map(({ name, type }) => ({ name, type, from: name }));
                const actual = mysqlCopy({ ...definition, columns }, created, { schema: to.schema, table: names.table, columns: identity });
                if (actual.text !== plan.text) throw mysqlCopyChanged();
                generated = plan.generated;
                counter = plan.counter;
                guard();
              }
              if (structure) {
                guard();
                await run('begin immediate');
                const table = await copySource(reader, on, from, to);
                const names = await writer.sqliteCopySchema(undefined, session);
                const plan = sqliteCopy(table, names, to);
                if (reviewed && reviewed.text !== plan.text) throw copyChanged();
                await copyFiles(source, target, files);
                generated = plan.generated;
                for (const statement of plan.statements) { guard(); await run(statement); }
                await run('pragma defer_foreign_keys = on');
              }
              const own = used.filter(column => !generated?.has(column.name)).map((column, at) => ({ ...column, at }));
              if (!own.length) throw Error('Map at least one writable column.');
              const sql = selectOf(source, { schema: from.schema, name: from.name }, own.map(column => column.from), server ? 'always' : undefined);
              if (source.destination) {
                const current = await jdbc.describe(reader, on.id, source.destination(from.schema), from.name);
                if (shape(current) !== shape(read)) throw jdbc.changed();
              }
              return transferRows({ ...about, columns: own, read: each => reader.readRows(sql, { ...on.session, signal }, async part => {
                await createOnce();
                if (counter && !context.sqlMode.includes('NO_AUTO_VALUE_ON_ZERO')) {
                  const at = own.findIndex(c => c.name === counter);
                  if (part.rows.some(row => Number(row[at]) === 0)) throw Error('Use NO_AUTO_VALUE_ON_ZERO to preserve a zero auto-increment value.');
                }
                await each(whole(part));
              }) });
            }));
            await createOnce();
          } else if (query) {
            moved = await transferRows({ ...about, columns: used.map(column => ({ ...column, at: read.columns.indexOf(column.from) })),
              read: each => eachOfQuery(entry, from, read.columns, signal, async rows => { await createOnce(); await each(rows); }) });
            await createOnce();
          } else moved = await transferRows({ ...about, columns: used.map(column => ({ ...column, at: read.columns.indexOf(column.from) })),
            read: each => read.format === 'xlsx' ? readSheetRows(from.path, { sheet: read.sheet, header: read.header, rowHeader: read.rowHeader, width: read.columns.length }, each, signal) : readFileRows(from.path, { charset: from.charset, format: read.format, trim: read.trim, header: read.header, rowHeader: read.rowHeader, width: read.columns.length, formats: from.format && from.format === read.format ? formatsOf(vscode) : undefined }, each, signal) });
          guard();
          for (const statement of later) { guard(); await run(statement); }
          if (counters.length) await advanceCounters(run, table, counters, target.names);
          if (place) destination(target, to.schema);
          source?.destination?.(from.schema);
          if (structure) await copyFiles(source, target, files);
          await writer.commit(pin ? { ...session, beforeCommit: () => { guard(); committing = true; } } : session);
          return moved;
        } catch (error) {
          let rolledBack = false;
          try { await writer.rollback(session); rolledBack = true; } catch { /* The connection may already be gone. */ }
          if (made && ['h2', 'hsqldb', 'firebird'].includes(dialect)) throw Error(`${error.message} The database commits CREATE TABLE separately. Check ${table} before retrying.`);
          // Another session can write to or replace a newly created table. A lost COMMIT reply can also mean success.
          // There is no safe compensating DROP by name, even when ROLLBACK was acknowledged.
          if (mysql) {
            const importUnconfirmed = committing || !rolledBack || error.state?.outcomeUnknown === true;
            if (creating || importUnconfirmed) {
              const ddl = creating ? ' The database commits CREATE TABLE separately.' : '';
              throw Object.assign(Error(`${error.message}${ddl} Check ${table} before retrying.`), { importUnconfirmed });
            }
          }
          throw error;
        } finally { if (pin) signal?.removeEventListener('abort', stop); }
      }), { writes: true, ...(place && { afterTransfer: () => { void warn('Refresh Database Explorer to see the latest tables.'); } }) });
    } finally { await errors?.close().catch(() => {}); }
  }
  async function places(entry) {
    const list = [], items = sources.list();
    // Where one was changed since the window opened, only choosing it is refused.
    for (const { id } of items) try { sourceIn(entry, id); } catch { /* The choice tells. */ }
    for (const item of items) list.push({ id: item.id, name: item.name, ...(item.catalog && { catalog: item.catalog }), schemas: (await item.schemas().catch(() => [])).filter(name => !HIDDEN.has(fold(name))) });
    return { sources: list };
  }

  const actions = {
    exportPreview, exportRun, exportText, browse: (_entry, request) => browse(request), places: entry => places(entry), target: (entry, request) => targetOf(entry, { ...request, from: placed(entry, request.from), to: placed(entry, request.to) }),
    read: async (entry, { from, again }) => { const { columns, ...read } = await described(entry, placed(entry, from), again); return { ...read, columns: columns.map(({ name, type, kind }) => ({ name, type, kind })) }; },
    statement: async (entry, { from, to }) => {
      const { text, structure, left } = await statementOf(entry, { from: placed(entry, from), to: placed(entry, to) });
      return { text, structure, ...(left?.length && { left }) };
    },
    remember: async (_entry, { extractor }) => { extractorOf(extractor); if (extractor !== 'xlsx') await memory?.update('rocketbrain.database.dataExtractor', extractor); return {}; }
  };
  /** What an open window asks. A refusal is an answer too. */
  async function answer({ id, action, ...request } = {}) {
    try { return await (Object.hasOwn(actions, action) ? actions[action] : () => { throw Error('Unknown request.'); })(found(id), request); } catch (error) { return { error: error.message }; }
  }
  return { answer, exportData, exportGrid, gridRequest, importData, carry };
}

module.exports = { columnsOf, createDataTransfer };
