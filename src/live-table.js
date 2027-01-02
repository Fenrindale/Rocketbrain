'use strict';

const { quoteName, writable } = require('./db/grid-statements');
const { suggestSql } = require('./db/sql-suggest');
const { runsAgain } = require('./db/run-again');
const { lexemeAt } = require('./db/sql-lexis');

// How an engine takes the page into the statement. The driver skips the rows of the others.
const limited = (rows, skip) => [`LIMIT ${rows}`, skip > 0 && `OFFSET ${skip}`];
const PAGED = new Map([...['sqlite', 'mysql', 'mariadb', 'postgresql', 'cockroach', 'h2', 'hsqldb', 'clickhouse', 'duckdb'].map(dialect => [dialect, limited]),
  ['derby', (rows, skip) => [skip > 0 && `OFFSET ${skip} ROWS`, `FETCH NEXT ${rows} ROWS ONLY`]], ['firebird', (rows, skip) => [`ROWS ${skip + 1} TO ${skip + rows}`]]]);
const SESSION = 'table';

// Derby gives no XML value as it is, and the driver of DuckDB fails at an endless TIMESTAMP_S. The engines write them.
const WRITTEN = { derby: [/^XML\b/iu, name => `XMLSERIALIZE(${name} AS CLOB)`], duckdb: [/^TIMESTAMP_S$/iu, name => `CAST(${name} AS VARCHAR)`] };
/** What a table is asked for: every column. A table with a column that the engine has to write names all of them. */
function selectList(dialect, columns = [], naming) {
  const [type, written] = WRITTEN[dialect] ?? [], isWritten = column => type?.test(column.type ?? '');
  if (!columns.some(isWritten)) return 't.*';
  return columns.map(column => { const name = quoteName(column.name, dialect, naming); return isWritten(column) ? `${written('t.' + name)} AS ${name}` : `t.${name}`; }).join(', ');
}

/** An expression or a query in brackets. A comment at its end must not take the bracket with it. */
const inBrackets = text => `(${text}${/--|#/u.test(text) ? '\n' : ''})`;
/** The virtual columns of a table behind its own (docs/desktop-05920-virtual-objects.md). The server only works their expressions out. */
const withVirtual = (list, virtual, dialect, naming) => [list, ...virtual.map(({ name, expression }) => `${inBrackets(expression)} AS ${quoteName(name, dialect, naming)}`)].join(', ');
/** Whether a condition may name one of these columns. A WHERE does not know the names that its own SELECT gives. */
const names = (text, columns) => columns.some(({ name }) => text.toLowerCase().includes(name.toLowerCase()));
/** Whether a text is one piece: every quote and bracket in it is closed, and nothing ends it to go on with something else. */
function isOnePiece(text, dialect) {
  let depth = 0;
  for (let at = 0; at < text.length;) {
    // What stands in such a comment runs in MySQL and MariaDB.
    if (/^\/\*M?!/u.test(text.slice(at, at + 4))) { at += 3; continue; }
    const lexeme = lexemeAt(text, at, dialect); if (lexeme) { if (!lexeme.closed) return false; at = lexeme.end; continue; }
    const sign = text[at++]; if (sign === ';' || sign === ')' && --depth < 0) return false; if (sign === '(') depth++;
  }
  return depth === 0;
}
/** Whether an expression is one, and only read. */
function isExpression(expression, dialect) {
  return isOnePiece(expression, dialect) && runsAgain(`SELECT ${inBrackets(expression)}`, dialect);
}
/** The query of a virtual view as one statement that only reads. What stands in the file of a project is run by opening it, so nothing else is taken. */
function viewQuery(query, dialect) {
  const text = String(query ?? '').trim().replace(/;\s*$/u, '');
  if (!text || !isOnePiece(text, dialect) || !runsAgain(text, dialect)) throw Error('The query of a virtual view has to be one statement that only reads rows. Change it with Modify Virtual View….');
  return text;
}

/**
 * The statement that reads one page of a table, in the lines DataGrip writes it. One row more tells whether another page follows. `virtual` are the virtual columns of the table.
 * A `query` stands for itself as long as nothing is asked of its rows, as not every engine takes every query into brackets.
 */
function tableStatement({ name, dialect, list = 't.*', virtual = [], naming, query }, { where, order, limit, skip = 0 }) {
  if (query !== undefined && !where && !order) return query;
  if (virtual.length) {
    list = withVirtual(list, virtual, dialect, naming);
    if (where && names(where, virtual)) { name = `(SELECT ${list} FROM ${name} t)`; list = 't.*'; }
  }
  return [`SELECT ${list}`, `FROM ${name} t`, where && `WHERE ${where}`, order && `ORDER BY ${order}`,
    ...(limit && PAGED.get(dialect)?.(limit + 1, skip) || [])].filter(Boolean).join('\n');
}

const PART = /^\s*("(?:[^"]|"")+"|`(?:[^`]|``)+`|\[[^\]]+\]|[^\s"`[\],()]+)(?:\s+(asc|desc))?\s*$/iu;
/** The columns an ORDER BY text sorts by, as far as it names columns. The heads of the grid show them. */
function sortColumns(order, columns) {
  const found = [];
  for (const part of order.match(/(?:"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|\([^)]*\)|[^,])+/gu) ?? []) {
    const match = PART.exec(part);
    if (!match) continue;
    const quoted = /^["`[]/u.test(match[1]), name = quoted ? match[1].slice(1, -1).replace(/(["`])\1/gu, '$1') : match[1];
    const column = columns.find(item => item === name) ?? (quoted ? undefined : columns.find(item => item.toLowerCase() === name.toLowerCase()));
    if (column !== undefined) found.push({ column, direction: /^desc$/iu.test(match[2] ?? '') ? 'desc' : 'asc' });
  }
  return found;
}

/**
 * What the WHERE and ORDER BY fields offer while something is typed: the choices a console has at those places of the statement
 * of the table, its columns first. The page looks for the typed letters in them. `columns`: [{ name, type, primaryKey }].
 */
function fieldChoices(dialect, columns) {
  // The table has a plain name here, so that one which needs quotes is found as well.
  const catalog = { database: '', tables: [{ name: 'rows', columns: columns.map(({ name, type = '' }) => ({ name, type })) }], views: [] }, keys = new Set(columns.filter(column => column.primaryKey).map(column => column.name));
  const rank = { column: 0, function: 1, keyword: 2 };
  const read = text => { try { return suggestSql(text, text.length, { dialect, catalog }).items; } catch { return []; /* Without choices the field is a plain one. */ } };
  const at = clause => {
    // Where a value begins, and behind one: there the words that join two conditions or turn the order are offered.
    const seen = new Set(), items = [...read(`SELECT t.*\nFROM rows t\n${clause} `), ...read(`SELECT t.*\nFROM rows t\n${clause} 1 `)].filter(item => Object.hasOwn(rank, item.kind) && !seen.has(item.kind + item.label) && seen.add(item.kind + item.label));
    return items.sort((a, b) => rank[a.kind] - rank[b.kind])
      .map(({ label, tail, type, kind, insert }) => ({ label, kind, ...(tail && { tail }), ...(type && { type }), ...(insert && insert !== label && { insert }), ...(kind === 'column' && keys.has(label) && { key: true }) }));
  };
  return { where: at('WHERE'), order: at('ORDER BY') };
}

/**
 * The data of a table in an editor tab, the same for every engine: each tab has a connection of its own, WHERE and ORDER BY are
 * written into the statement, and LiveGrid sends the changes.
 *
 * `memory` keeps the WHERE and ORDER BY of a table: { read(key), write(key, value) }.
 */
/** The ORDER BY of a table that opens, where the settings ask for its key and that is made of numbers. */
function keyOrder(columns = [], direction, dialect, naming) {
  const keys = columns.filter(column => column.primaryKey);
  if (!direction || !keys.length || !keys.every(column => ['integer', 'decimal', 'float'].includes(column.kind))) return '';
  return keys.map(column => quoteName(column.name, dialect, naming) + (direction === 'desc' ? ' DESC' : '')).join(', ');
}
/** Whether the tab of a table has changes that were not submitted, or are on their way. */
const hasChanges = record => Boolean(record?.hasDraft || record?.review || record?.bulkDraft || record?.editBusy);

class LiveTables {
  /** The data source of an open table. */
  sourceIdOf(id) { return this.tables.get(id)?.source.id; }
  constructor({ results, grid, trusted = () => true, pageSize = () => 500, memory = { read: () => undefined, write: () => {} }, sessionsChanged = () => {}, isReadOnly = () => false, sortByKey = () => undefined, reads = () => undefined }) {
    Object.assign(this, { results, grid, trusted, pageSize, memory, sessionsChanged, isReadOnly, sortByKey, reads });
    this.tables = new Map(); this.kept = new Map(); this.disposed = false; this.chosen = 0;
    if (grid) grid.virtualChanged = sourceId => { void this.virtualChanged(sourceId).catch(() => {}); };
  }
  has(id) { return this.tables.has(id); }

  /**
   * Opens the tab of a table, or shows the one it has. `source`: { id, name }, `server` tells the server of its rows from another one the data source
   * had before, `createService` makes the connection and calls `reportSession` after something of it changed,
   * `openDefinition` opens its DDL, `openRelated(object, where)` another table, `changed` is called after rows were written.
   * `where` replaces the WHERE the tab has. `column` chooses the first cell of that column, once.
   * `checkOpening` verifies the DDL and its originating console until the first page is ready. The tab then owns its rows.
   * `query`: the rows are those of a virtual view, which only this statement knows.
   */
  async open(request) {
    if (this.disposed || !this.trusted()) throw Error('Trust this workspace to open table data.');
    request.checkOpening?.();
    const { key, server } = request, record = this.results.tableRecord(key), held = record ? this.tables.get(record.id) : this.kept.get(key)?.item;
    if (held && held.server !== server) {
      const { inTransaction, outcomeUnknown } = this._state(held) ?? {};
      if (inTransaction || outcomeUnknown || hasChanges(record)) {
        // The tab says itself what is left to do there.
        await this._open({ key });
        throw Error('This table is still open with the rows of the server its data source had before, and has changes that are not committed. Commit them or roll them back, then open the table again.');
      }
      this._drop(held); void held.service.dispose().catch(() => {}); this.sessionsChanged();
    }
    return this._open(request);
  }
  /** Shows the tab of a table, opens the one again that was closed with an open transaction, or makes a new one. */
  async _open({ key, server, source, table, schema, kind, dialect, createService, openDefinition, openRelated, changed = () => {}, where, column, address, panel, waits = false, checkOpening, query }) {
    if (query !== undefined) query = viewQuery(query, dialect);
    const existing = this.results.tableRecord(key);
    if (existing) {
      // The table was opened anew before its tab of the last window was shown.
      panel?.dispose();
      if (source) this.results.nameTableSource(existing.id, source.name);
      this.results.openTablePanel(existing.id);
      checkOpening?.();
      const item = this.tables.get(existing.id);
      if (item && query !== undefined && query !== item.query) { this._ask(item, query); this.results.forgetCount(existing); await this._apply(item, {}); }
      else if (item && where !== undefined) await this._apply(item, { where }, true);
      // One without rows, as its server did not answer or it waits, is asked for once more.
      else if (item && existing.state === 'error') {
        if (!checkOpening) await this._apply(item, {});
        else if (!item.applying && !this.results.isBusy(existing) && !hasChanges(existing)) {
          const { error, waits } = existing;
          this.results.editState(existing.id, { state: 'running', error: undefined, waits: undefined });
          try { await this._first(item, checkOpening); }
          catch (failure) {
            // A failed or restored tab was there before the DDL request.
            this.results.endQueryCancellation(existing.id);
            this.results.editState(existing.id, { state: 'error', error, waits });
            throw failure;
          }
        }
      }
      this._choose(existing.id, column);
      return existing.id;
    }
    const kept = this.kept.get(key), before = this.memory.read(key) ?? {};
    const item = kept?.item ?? { key, server, source, table, schema, kind, dialect, openDefinition, openRelated, changed, where: before.where ?? '', order: before.order ?? '', isNew: true, connected: false };
    item.service ??= createService({ reportSession: () => this._observed(item) });
    this.kept.delete(key);
    if (where !== undefined) item.where = where;
    if (source) item.source = source;
    Object.assign(item, { total: undefined, limit: this.pageSize(), name: item.name ?? quoteName(item.table, item.dialect) });
    if (query !== undefined) this._ask(item, query);
    item.counter = () => {
      const { virtual = [] } = item, from = item.where && names(item.where, virtual) ? `(SELECT ${withVirtual('t.*', virtual, item.dialect, item.naming)} FROM ${item.name} t)` : item.name;
      const sql = ['SELECT COUNT(*)', `FROM ${from} t`, item.where && `WHERE ${item.where}`].filter(Boolean).join('\n') + '\n';
      return { sql, run: () => this._reading(item, async () => { const result = await item.service.query(sql, { sessionId: SESSION, maxRows: 1 }); item.total = Number(result.rows[0]?.[0]); return result; }) };
    };
    const sql = this._statement(item, 0, item.limit);
    const id = item.id = this.results.beginLiveTable({ key, table: item.table, schema: item.schema, kind: item.kind, sql, source: item.source.name, dialect: item.dialect, clientId: item.clientId, address, panel, pager: {
      statement: (skip, limit) => this._statement(item, skip, limit),
      fetch: (skip, limit) => this._read(item, skip, limit),
      read: (signal, each) => this._reading(item, () => item.service.readRows(this._statement(item, 0), { sessionId: SESSION, signal }, each)),
      get count() { return item.counter(); },
      get outputSchema() { return item.database; }
    } });
    item.clientId = this._record(id).clientId;
    this.tables.set(id, item);
    this._show(item);
    this._choose(id, column);
    if (waits) this.results.editState(id, { state: 'error', waits: true });
    else {
      try { await this._first(item, checkOpening); }
      catch (error) {
        // Only retire the panel opened by this request. Normal close handling
        // preserves a transaction that was already attached to the table.
        if (this.tables.get(id) === item) this.results.dropTableResult(id);
        throw error;
      }
    }
    return id;
  }
  // The page chooses the cell when it draws the rows; `at` tells one request from the next.
  _choose(id, column) { if (typeof column === 'string' && column) this.results.editState(id, { chosenColumn: { name: column, at: ++this.chosen } }); }
  _record(id) { return this.results.history.find(record => record.id === id); }
  _ask(item, query) { Object.assign(item, { query, name: inBrackets(query), total: undefined }); }
  /** The virtual columns that the project has for a table now. Those that are no expressions stay out, and what cannot be read of the project keeps nobody from the table. */
  async _virtualOf(item) {
    if (item.query !== undefined || !item.source?.id) return [];
    const found = await Promise.resolve(this.grid.virtualObjects?.columnsOf?.(item.source.id, { schema: item.schema, table: item.table })).catch(() => undefined) ?? [];
    return found.filter(({ name, expression }) => name && expression?.trim() && isExpression(expression, item.dialect));
  }
  /** The file of the project was changed: an open table shows its virtual columns as they are now. One with changes, or at work, does so when it is read again. */
  async virtualChanged(sourceId) {
    for (const item of [...this.tables.values()]) if (item.connected && item.query === undefined && (sourceId === undefined || item.source.id === sourceId)) {
      const virtual = await this._virtualOf(item), record = this._record(item.id);
      if (this.tables.get(item.id) !== item || JSON.stringify(virtual) === JSON.stringify(item.known ?? [])) continue;
      if (hasChanges(record) || record.state !== 'done' || item.applying || this.results.isBusy(record) || this._state(item)?.inTransaction) { item.isStale = true; continue; }
      Object.assign(item, { virtual, known: virtual, isStale: false }); await this._apply(item, {});
      if (virtual.length && record.gridError) { item.virtual = []; this.results.editState(item.id, { gridError: { ...record.gridError, message: `The virtual columns of this table are not shown: ${record.gridError.message}` } }); }
    }
  }
  _statement(item, skip, limit) { return tableStatement(item, { where: item.where, order: item.order, limit, skip }); }
  _show(item) {
    const result = this._record(item.id)?.result, columns = result?.edit?.columns ?? result?.columns?.map(name => ({ name })) ?? [], names = JSON.stringify(columns.map(({ name, type, primaryKey }) => [name, type, primaryKey]));
    // The choices are found once for the columns a table has.
    if (columns.length && item.choices?.names !== names) item.choices = { names, lists: fieldChoices(item.dialect, columns) };
    this.results.editState(item.id, { tableQuery: this._query(item, item, result?.columns), ...(item.choices && { tableChoices: item.choices.lists }) });
  }
  /**
   * What the fields show. A query that waits stands in them already. `given` tells one condition from outside the page from the next: such a one
   * takes the place of a text that was not sent.
   */
  _query({ order, given, next }, texts, columns = []) { return { where: texts.where, order: texts.order, ...next, sort: sortColumns(order, columns), ...(given && { given }) }; }

  async _connect(item) {
    if (item.connected) return;
    let { database, connectionId } = await item.service.openSession(SESSION, { readOnly: false });
    // The query of a virtual view means the tables of the schema it stands in. SQL Server has no current schema to choose.
    if (item.query !== undefined && item.schema && item.schema !== database && item.dialect !== 'sqlserver' && item.service.setConsoleSchema && !item.service.isShared) {
      await item.service.setConsoleSchema(item.schema, { sessionId: SESSION, expectedConnectionId: connectionId, expectedDatabase: database }); database = item.schema;
    }
    Object.assign(item, { connected: true, database, naming: item.service.naming }); this.sessionsChanged();
    if (item.query !== undefined) return;
    // A table of another schema than the connection's own needs its schema in the statements, and so does one whose session a console can take to another
    // schema at any time. How names are written is known now as well.
    item.name = [item.schema && (item.service.needsSchema || database && item.schema !== database) && item.schema, item.table].filter(Boolean).map(name => quoteName(name, item.dialect, item.service.naming)).join('.');
  }
  /** Reading alone begins no transaction: the one a driver opens for it in Manual mode ends with it. */
  async _reading(item, action) {
    const before = this._state(item)?.inTransaction === true, end = () => !before && this._state(item)?.inTransaction ? item.service.rollback({ sessionId: SESSION }) : undefined;
    let result;
    try { result = await action(); } catch (error) { await Promise.resolve(end()).catch(() => {}); this._observed(item); throw error; }
    const state = await end();
    if (state) result.state = state;
    return result;
  }
  _read(item, skip, limit) { return this._reading(item, () => this._page(item, skip, limit)); }
  async _page(item, skip, limit) {
    const paged = PAGED.has(item.dialect) && (item.query === undefined || Boolean(item.where || item.order)), sql = this._statement(item, skip, limit);
    const result = await item.service.query(sql, { sessionId: SESSION, maxRows: limit, skipRows: paged ? 0 : skip, reads: this.reads() });
    // A statement that holds the page is a result of its own, and Output counts its rows from 1.
    if (paged) delete result.startRow;
    delete result.totalRowCount;
    if (!result.truncated) item.total = skip + result.rows.length;
    if (item.total !== undefined) result.totalRowCount = item.total;
    await this.grid.describe(this._console(item), result);
    if (result.edit && (/view/iu.test(item.kind ?? '') || !writable(item.dialect))) result.edit.canEdit = result.edit.canWrite = false;
    return result;
  }
  _console(item) {
    return { service: item.service, sessionId: SESSION, sourceId: item.source?.id, dialect: item.dialect, sql: '', ...(item.query === undefined && { table: { table: item.table, schema: item.schema } }), ...(item.virtual?.length && { virtualColumns: item.virtual.map(column => column.name) }), openRelated: item.openRelated, run: action => action(SESSION, item.service), isReadOnly: () => this.isReadOnly(item.source?.id),
      changed: change => { item.total = undefined; return item.changed(change); },
      current: () => { if (this.tables.get(item.id) !== item) throw Error('This table is closed. Open it again.'); } };
  }
  async _first(item, checkOpening) {
    const { id } = item;
    checkOpening?.();
    try {
      // Cancel ends the connection of the data source as well, while the tab waits for it.
      if (!item.connected && item.service.isLate) { this.results.queryCancellations.set(this._record(id), () => item.service.cancel(SESSION)); this.results.send(); }
      await this._connect(item);
      if (this.tables.get(id) !== item) return;
      checkOpening?.();
      const byKey = item.isNew && !item.order && item.query === undefined ? this.sortByKey() : undefined; item.isNew = false;
      if (WRITTEN[item.dialect] || byKey) {
        const columns = (await Promise.resolve(item.service.gridTable({ table: item.table, schema: item.schema }, SESSION)).catch(() => undefined))?.columns;
        if (WRITTEN[item.dialect]) item.list = selectList(item.dialect, columns, item.service.naming);
        if (byKey) item.order = item.keyOrder = keyOrder(columns, byKey, item.dialect, item.service.naming);
      }
      item.virtual = item.known = await this._virtualOf(item);
      if (this.tables.get(id) !== item) return;
      const record = this._record(id); let sql = this._statement(item, 0, item.limit), left;
      this.results.queryCancellations.set(record, () => item.service.cancel(SESSION));
      let log = this.results.logLiveTable(record, sql);
      let result;
      try {
        result = await this._read(item, 0, item.limit);
        checkOpening?.();
      } catch (error) {
        log(undefined, error);
        // A virtual column that the server cannot work out keeps nobody from the rows of the table.
        if (!item.virtual.length || error?.code === 'ROCKETBRAIN_CANCELLED' || this.tables.get(id) !== item) throw error;
        item.virtual = []; sql = this._statement(item, 0, item.limit); log = this.results.logLiveTable(record, sql);
        try { result = await this._read(item, 0, item.limit); checkOpening?.(); } catch (again) { log(undefined, again); throw again; }
        left = error;
      }
      log(result);
      if (this.tables.get(id) !== item) return;
      record.sql = sql;
      record.pageLimit = item.limit;
      this.results.finish(id, result);
      this.grid.bind(id, this._console(item));
      this._show(item);
      if (left) this.results.editState(id, { gridError: { message: `The virtual columns of this table are not shown: ${left.message}` } });
      this._remember(item);
    } catch (error) {
      if (this.tables.get(id) !== item) return;
      checkOpening?.();
      // The fields keep the condition that failed, so that it can be corrected.
      this._show(item);
      this.results.finish(id, undefined, error.message || String(error), this._state(item));
    }
  }
  _state(item) { try { return item.service.getSessionState(SESSION); } catch { return undefined; } }
  /** A tab whose connection was closed shows it at once, not only when its user presses Commit. */
  _observed(item) {
    this.sessionsChanged();
    const record = this.tables.get(item.id) === item ? this._record(item.id) : undefined, state = this._state(item);
    // What was under way at that moment tells it itself, and what was only read looks here again when it has failed.
    if (!record?.sessionState?.connected || !state || state.connected || state.busy) return;
    const told = item.service.takeLoss?.(SESSION);
    // The next statement of a table makes a new connection by itself, also at MySQL, whose consoles ask for it.
    this.results.editState(item.id, { sessionState: { ...state, needsReconnect: false }, ...(told && { gridError: { message: told } }) });
  }
  /** After a page was read: the grid can be changed again, and the heads show the sort. */
  paged(id) {
    const item = this.tables.get(id); if (!item) return;
    this.grid.bind(id, this._console(item)); this._show(item);
    if (item.isStale) void this.results.whenIdle(this._record(id)).then(() => this.tables.get(id) === item && this.virtualChanged(item.source.id)).catch(() => {});
  }

  /** Reads the table with another condition or order. The connection runs one statement at a time: what is asked for meanwhile runs behind it, the last of several. */
  async _apply(item, change, isGiven = false) {
    const record = this._record(item.id);
    if (isGiven) item.given = (item.given ?? 0) + 1;
    if (item.applying || this.results.isBusy(record)) {
      item.next = { ...item.next, ...change };
      if (isGiven) this._show(item);
      await (item.turn ??= this._applyNext(item, record));
      return;
    }
    item.applying = this._readWith(item, record, change, isGiven);
    try { await item.applying; } finally { item.applying = undefined; }
  }
  async _applyNext(item, record) {
    // A query that fails puts the one before it back, which has to be over as well.
    await item.applying?.catch(() => {});
    await this.results.whenIdle(record);
    const { next } = item;
    item.next = item.turn = undefined;
    if (this.tables.get(item.id) !== item) return;
    if (this._isUnconnected(item, record)) this._keep(item, next); else await this._apply(item, next);
  }
  /** Whether the attempt to connect the source of a tab has ended without a connection. What waited for that attempt is no reason for another one: the user cancelled it, or closed the question for the password, or the server refused it. */
  _isUnconnected(item, record) { return !item.connected && record.state === 'error'; }
  /** Puts a query into the fields of a tab without rows, where Load Data takes it from. */
  /** The order that only the settings gave is not kept: without them the table opens as it comes. */
  _remember(item) { this.memory.write(item.key, { where: item.where, order: item.order === item.keyOrder ? '' : item.order }); }
  _keep(item, { where = item.where, order = item.order }) { Object.assign(item, { where: where.trim(), order: order.trim() }); this._show(item); }
  async _readWith(item, record, { where = item.where, order = item.order }, isGiven) {
    const previous = { where: item.where, order: item.order, total: item.total };
    if (record.hasDraft && !await this.grid.leaveChanges(item.id)) { this._show(item); return; }
    Object.assign(item, { where: where.trim(), order: order.trim() });
    // Shown at once, so that what is typed while the rows are read stays.
    if (isGiven) this._show(item);
    if (item.where !== previous.where) { item.total = undefined; this.results.forgetCount(record); }
    if (record.state !== 'done') { this.results.editState(item.id, { state: 'running', error: undefined, waits: undefined }); await this._first(item); return; }
    try { await this.results.fetchResultPage(record, 0, record.pageLimit ?? item.limit, { again: true }); }
    catch (error) {
      // The rows stay. The fields keep what was typed, so that it can be corrected.
      this.results.editState(item.id, { gridError: { message: error.message, details: `${error.message}\n\n${this._statement(item, 0, item.limit)};` } });
      const typed = { where: item.where, order: item.order };
      Object.assign(item, previous);
      this.results.editState(item.id, { tableQuery: this._query(item, typed, record.result.columns) });
      return;
    }
    this._remember(item);
  }
  async _transaction(item, action) {
    const { id, service } = item, record = this._record(id);
    const session = action === 'auto' || action === 'manual' ? await service.setAutocommit(action === 'auto', { sessionId: SESSION }) : await service[action]({ sessionId: SESSION });
    this.results.noteLiveTable(record, action === 'auto' ? 'Auto transaction mode ON' : action === 'manual' ? 'Manual transaction mode ON'
      : `transaction ${action === 'commit' ? 'committed' : 'rolled back'}: @${record.clientLabel}`, session);
    this.results.editState(id, { sessionState: session });
    if (action === 'commit') item.changed({ schema: false });
  }
  async handle(id, message) {
    const item = this.tables.get(id), record = this._record(id);
    if (!item || !record || record.closing) return;
    try {
      if (message.type === 'queryTable') {
        if (![message.where, message.order].every(value => typeof value === 'string' && value.length <= 8192)) return;
        const query = { where: message.where.trim(), order: message.order.trim() };
        if (message.waited && this._isUnconnected(item, record)) this._keep(item, query); else await this._apply(item, query);
      } else if (message.type === 'reloadTable' && record.state === 'error') await this._apply(item, {});
      else if (message.type === 'setTransactionMode') await this._transaction(item, message.mode === 'manual' ? 'manual' : 'auto');
      else if (message.type === 'commitChanges' || message.type === 'submitCommitChanges') {
        if (message.changes && record.hasDraft) {
          await this.grid.handle(id, { ...message, type: 'submitChanges' });
          if (record.gridError) return;
        }
        if (this._state(item)?.inTransaction) await this._transaction(item, 'commit');
        else { const told = item.service.takeLoss?.(SESSION); if (told) throw Error(told); }
      } else if (message.type === 'rollbackChanges') {
        if (record.hasDraft && !await this.grid.leaveChanges(id)) return;
        await this._transaction(item, 'rollback');
        item.total = undefined;
        this.results.forgetCount(record);
        await this.results.reloadResult(id);
      } else await this.grid.handle(id, message);
    } catch (error) { this.results.editState(id, { gridError: { message: error.message } }); }
    finally { if (message.requestId && this.tables.has(id)) this.results.editState(id, { editResponseId: message.requestId }); }
  }
  /** Commit, Roll back and the transaction mode, pressed in Output. Answers whether the client is a table. */
  async transaction(clientId, action) {
    const item = [...this.tables.values()].find(entry => entry.clientId === clientId);
    if (item) await this.handle(item.id, action === 'commit' || action === 'rollback' ? { type: action + 'Changes' } : { type: 'setTransactionMode', mode: action });
    return Boolean(item);
  }
  /** The sessions of the open tables, as Output and Deactivate need them. */
  sessions() {
    return [...this.tables.values(), ...[...this.kept.values()].map(entry => entry.item)].filter(item => item.connected).map(item => ({ key: item.key, clientId: item.clientId, sourceId: item.source.id, state: this._state(item), hasDraft: hasChanges(this.results.tableRecord(item.key)) }));
  }
  canOpenDefinition(id) { return Boolean(this.tables.get(id)?.openDefinition); }
  openDefinition(id) { return this.tables.get(id)?.openDefinition?.(); }

  /** A closed tab ends its connection. One with an open transaction keeps it, and the table opened again goes on with it. */
  closed(id) {
    const item = this.tables.get(id);
    if (!item) return;
    this.tables.delete(id);
    this.grid.forget(id);
    if (!this.disposed && this._state(item)?.inTransaction) this.kept.set(item.key, { item });
    else void item.service.dispose().catch(() => {});
    this.sessionsChanged();
  }
  _drop(item) { this.tables.delete(item.id); this.kept.delete(item.key); this.grid.forget(item.id); this.results.dropTableResult(item.id); }
  /** Closes the tables of one data source with their transactions, or all of them. */
  async closeSource(sourceId) {
    const closing = [...this.tables.values(), ...[...this.kept.values()].map(entry => entry.item)].filter(item => sourceId === undefined || item.source.id === sourceId);
    for (const item of closing) this._drop(item);
    await Promise.allSettled(closing.map(item => item.service.dispose()));
    if (closing.length) this.sessionsChanged();
  }
  /** Close Session of a data tab in Services: its tab goes, and an open transaction is rolled back with the connection. */
  async closeTable(key) {
    const item = [...this.tables.values(), ...[...this.kept.values()].map(entry => entry.item)].find(entry => entry.key === key);
    if (!item) return { state: 'closed' };
    this._drop(item);
    try { await item.service.dispose(); } finally { this.sessionsChanged(); }
    return { state: 'closed' };
  }
  async dispose() { this.disposed = true; await this.closeSource(); }
}

module.exports = { LiveTables, selectList, tableStatement, sortColumns, fieldChoices, viewQuery };
