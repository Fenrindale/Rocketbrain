'use strict';

const { randomUUID } = require('node:crypto');
const { gridSource } = require('./db/grid-source');
const { conditions, gridStatements, kindOf, literal, previewText, quoteName, writable } = require('./db/grid-statements');
const { joinEdit, joinStatements } = require('./db/grid-joins');
const { relationsOf, relationWhere, same } = require('./live-relations');

const rowsOf = changes => {
  if (!changes || !['updates', 'inserts', 'deletes'].every(key => Array.isArray(changes[key])) || Buffer.byteLength(JSON.stringify(changes), 'utf8') > 1024 * 1024) throw Error('The changes of this grid cannot be read. Reload the page.');
  return changes;
};
// Load Full Cell reads this much of a value, and a cell offers so many values of a referenced table.
const MOST_WHOLE = 16 * 1024 * 1024, MOST_REFERENCED = 200;
/** What a typed beginning asks of a referenced column. Nothing where an index would not help: then the first values are offered. */
function beginsWith(name, text, column, dialect) {
  if (column.kind === 'integer') {
    if (!/^[1-9]\d{0,11}$/u.test(text)) return undefined;
    const ranges = [name + ' = ' + text];
    for (let digits = 1, step = 10n; digits <= 4 && text.length + digits <= 15; digits++, step *= 10n) ranges.push(`${name} BETWEEN ${BigInt(text) * step} AND ${BigInt(text) * step + step - 1n}`);
    return '(' + ranges.join(' OR ') + ')';
  }
  return column.kind === 'text' && text && text.length <= 200 && !/[%_\\[\0]/u.test(text) ? `${name} LIKE ${literal(text + '%', { ...column, type: '' }, dialect)}` : undefined;
}
/** Whether the statement names the place of its table itself, so that it reads the same table wherever its console works. */
const namesPlace = ({ columns = [] }, sql, dialect) => {
  const source = gridSource({ columns, fields: columns.map(name => ({ name })) }, sql, dialect);
  return Boolean(dialect === 'sqlserver' ? source?.catalog : source?.schema);
};

/**
 * Changing the rows of a console result, as DataGrip does it for every engine: the page keeps the changes until Submit, which
 * runs one statement for each row and then the query again. A console passes itself as
 * { service, sessionId, dialect, sql, current() }, where `current` throws when the console is another one by now.
 */
class LiveGrid {
  constructor({ results, withSession, ask, changed = () => {}, editsJoins = () => true }) {
    Object.assign(this, { results, withSession, ask, changed, editsJoins });
    this.grids = new Map();
    this.links = new WeakMap();
    // The grid asks it for single cells (results.js).
    results.cellGrid = this;
  }
  /** The keys that only the project knows count for Related Rows as well: linksOf(sourceId, { schema, table }) of db/virtual-objects-vscode.js. */
  attachVirtualObjects(objects) {
    this.virtualObjects = objects; this.virtualChanges?.dispose();
    this.virtualChanges = objects.onDidChange(({ sourceId } = {}) => {
      this.virtualChanged?.(sourceId);
      this.links = new WeakMap();
      for (const [id, console] of this.grids) { const record = this.results.history.find(item => item.id === id); if (record?.result?.edit) void this._related(record, console); }
    });
  }
  has(id) { return this.grids.has(id); }
  forget(id) { this.grids.delete(id); }

  /** The schema or database a console works in now. Undefined where its service does not tell. */
  _place({ service, sessionId }) { try { return service.getSessionState?.(sessionId)?.database; } catch { return undefined; /* The console is closed. */ } }
  /**
   * Whether the console went to another schema after the rows were read. The same words mean another table there, so page, reload and Submit are
   * refused then, unless the statement names the schema itself.
   */
  _moved(console, place = this._place(console)) {
    const { read } = console;
    if (console.table || !read?.place || !place || place === read.place) return false;
    if (!read.isNamed) throw Error(`These rows were read in ${read.place}, and the console works in ${place} now. Go back to ${read.place} or run the statement again.`);
    return true;
  }
  /** Throws when the statement of these rows would read another table by now. */
  samePlace(console) { if (console) this._moved(console); }
  /** Gives a result what its grid needs. Nothing of this may keep the rows from being shown, but a page of another table is none of this result. */
  async describe(console, result) {
    console.read ??= { place: result.state?.database, isNamed: namesPlace(result, console.sql, console.dialect) };
    this._moved(console, result.state?.database);
    // Statements that a copy or an export writes from these rows name them as the connection does.
    if (console.service.naming) result.naming = console.service.naming;
    if (!writable(console.dialect)) return;
    try {
      const source = console.table ? { ...console.table, columns: result.columns, checked: true } : gridSource(result, console.sql, console.dialect);
      if (!source) return;
      const base = { modelId: randomUUID(), direct: true, rowIds: result.rows.map(() => randomUUID()) };
      if (source.joined && (source.parts || source.why)) { result.edit = await this._joined(console, source, result, base); this._protect(console, result.edit); return; }
      const table = source.joined ? undefined : await console.service.gridTable(source, console.sessionId);
      // The virtual columns stand behind those of the table (live-table.js). They are looked at only, and no statement names them.
      const virtual = console.virtualColumns ?? [], firstVirtual = (source.columns?.length ?? 0) - virtual.length;
      // Of what kind their values are only the answer says. SQLite has no type for them, but tells numbers.
      const worked = (name, { type, jdbcType, numeric } = {}) => { const own = typeof type === 'string' ? type : '', kind = kindOf(own, jdbcType); return { name, type: own, kind: kind === 'text' && numeric === true ? 'decimal' : kind, nullable: true, generated: true, virtual: true }; };
      const columns = table && source.columns.map((name, at) => at >= firstVirtual ? worked(name, result.fields?.[at]) : table.columns.find(column => column.name === name) ?? table.columns.find(column => !source.checked && column.name.toLowerCase() === name.toLowerCase()));
      if (!source.joined && !columns && !source.checked) return;
      if (!columns?.every(Boolean)) {
        result.edit = { ...base, table: source.table, canEdit: false, columns: result.columns.map(name => ({ name, type: '', kind: 'text', nullable: true, editable: false, insertable: false })) };
        return;
      }
      const { naming } = console.service, named = parts => parts.filter(Boolean).map(part => quoteName(part, console.dialect, naming)).join('.');
      console.read.name = named([table.home, table.schema, table.table]);
      result.edit = { ...base, table: table.table, schema: table.schema, ...(table.catalog && { catalog: table.catalog }), relations: Boolean(console.openRelated), canEdit: !table.readOnly, keySize: table.keySize,
        // A console can take a session that is shared with a data tab to another schema before the changes of the tab are sent.
        name: table.current && !(console.table && console.service.needsSchema) ? named([table.table]) : console.read.name,
        columns: columns.map(column => ({ ...column, sqlName: quoteName(column.name, console.dialect, naming), editable: !column.generated, insertable: !column.generated, required: false })) };
      this._protect(console, result.edit);
    } catch { /* The result stays as it is. */ }
  }
  /** The result of a query with a JOIN: each of its tables with the rows that can be found again. */
  _joined({ service, sessionId, dialect }, source, result, base) {
    const { naming } = service, nameOf = ({ home, schema, table }) => [home, schema, table].filter(Boolean).map(part => quoteName(part, dialect, naming)).join('.');
    const found = this.editsJoins() ? source : { why: 'Editing of queries with JOIN is off in Settings | Database | Data Editor and Viewer.' };
    return joinEdit({ source: found, result, base, dialect, naming, nameOf, tableOf: place => service.gridTable(place, sessionId) });
  }
  /** The rows of a read-only data source cannot be changed. `canWrite` keeps what the grid could do without that. */
  _protect(console, edit) {
    const isProtected = console.isReadOnly?.() === true;
    edit.canWrite ??= edit.canEdit;
    if (edit.isProtected === isProtected) return false;
    Object.assign(edit, { isProtected, canEdit: edit.canWrite && !isProtected });
    return true;
  }
  /** Read-only was set or taken away: the open grids follow at once. */
  protectionChanged() {
    for (const [id, console] of this.grids) {
      const edit = this.results.history.find(item => item.id === id)?.result?.edit;
      if (edit?.direct && this._protect(console, edit)) this.results.editState(id, {});
    }
  }
  /** After another page of the same result is shown. */
  rebind(id) { const console = this.grids.get(id); if (console) this.bind(id, console); }
  /** Binds a shown result to the console that can run its changes. */
  bind(id, console) {
    for (const key of this.grids.keys()) if (!this.results.history.some(record => record.id === key)) this.grids.delete(key);
    const record = this.results.history.find(item => item.id === id);
    if (!record?.result?.edit?.direct) { this.grids.delete(id); return; }
    this.grids.set(id, console);
    void this._related(record, console);
    this.results.editState(id, { readOnly: false, hasDraft: false, draftCount: 0, draftRevision: 0, review: undefined, gridError: undefined });
  }

  /** The DDL of the table behind a result. A join has several. */
  canOpenDefinition(id) {
    const edit = this.results.history.find(item => item.id === id)?.result?.edit;
    return Boolean(this.grids.get(id)?.openDefinition && edit?.direct && edit.table);
  }
  openDefinition(id) {
    const { console, record } = this._open(id), { schema, table } = record.result.edit;
    return console.openDefinition({ schema, name: table });
  }

  /** Those of the server, then those of the project that say something else. What cannot be read of the project keeps nobody from a real key. */
  async _linksOf({ service, sessionId, sourceId }, place) {
    const real = await service.gridLinks(place, sessionId), added = sourceId === undefined ? [] : await this.virtualObjects?.linksOf(sourceId, place).catch(() => []) ?? [];
    const said = link => JSON.stringify([link.incoming, link.table, link.columns.map((name, at) => `${name}=${link.referenced[at]}`).sort()]).toLowerCase(), known = new Set(real.map(said));
    return added.length ? [...real, ...added.filter(link => !known.has(said(link)))] : real;
  }
  _links(console, { table, schema, catalog }) {
    const { service } = console, links = this._linksOf(console, { table, schema, catalog }), known = this.links.get(service) ?? new Map();
    this.links.set(service, known.set(JSON.stringify([catalog, schema, table]), links));
    return links;
  }
  /** Tells the grid which columns lead to other tables. A console of a JDBC source is not kept waiting for it; there a key column counts. */
  async _related(record, console) {
    const { edit } = record.result;
    if (!console.openRelated || !edit.table || !console.service.gridLinks || !console.table && !['sqlite', 'mysql', 'mariadb'].includes(console.dialect)) return;
    try {
      const links = await (this.links.get(console.service)?.get(JSON.stringify([edit.catalog, edit.schema, edit.table])) ?? this._links(console, edit));
      const relatedColumns = edit.columns.filter(column => relationsOf(links, column.name, edit.columns).length).map(column => column.name);
      if (record.result.edit === edit && JSON.stringify(record.relatedColumns) !== JSON.stringify(relatedColumns)) this.results.editState(record.id, { relatedColumns });
    } catch { /* F4 reads them again and tells what is wrong. */ }
  }
  /**
   * Related Rows: the data of the table a foreign key of the cell's column leads to, filtered by the chosen rows. One table opens
   * at once. Of several the answer is the list to choose from, and the grid asks again with `target`, the place of the chosen one.
   */
  async related(id, { modelId, column, rowIds, target }) {
    const { console, record } = this._open(id), { edit, rows } = record.result, name = edit.columns[column]?.name;
    if (edit.modelId !== modelId || !edit.table || !name || !console.openRelated) return undefined;
    const chosen = (Array.isArray(rowIds) ? rowIds.slice(0, 500) : []).map(rowId => rows[edit.rowIds.indexOf(rowId)]);
    if (!chosen.length || !chosen.every(Boolean)) throw Error('The rows changed. Choose the cell again.');
    const links = relationsOf(await this._links(console, edit), name, edit.columns);
    const link = links.length === 1 ? links[0] : links[target];
    if (!link) return links.length ? links.map(item => ({ table: item.table, columns: item.incoming ? item.referenced : item.columns })) : undefined;
    const part = (record.result.cut ?? []).find(([row, at]) => chosen.includes(rows[row]) && link.columns.some(key => same(key, edit.columns[at].name)));
    if (part) throw Error(`Only the beginning of ${edit.columns[part[1]].name} was read, so its related rows cannot be found.`);
    await console.openRelated({ name: link.table, schema: link.schema ?? undefined, catalog: link.catalog ?? undefined, kind: 'table' }, relationWhere(link, { shown: edit.columns, rows: chosen, dialect: console.dialect, naming: console.service.naming }));
    return undefined;
  }

  /** The whole value of a cell of which only the beginning was read. Its row is found by the key, as a change finds it. */
  async loadCell(id, { modelId, rowId, column: at }) {
    const { console, record } = this._open(id), { result } = record, { edit, rows, cut = [], cutSizes } = result, index = edit.rowIds.indexOf(rowId), column = edit.columns[at];
    if (edit.modelId !== modelId || index < 0 || !column) throw Error('The rows changed. Choose the cell again.');
    const isCut = place => cut.some(([row, other]) => row === index && other === place);
    if (!isCut(at)) return;
    await console.asking?.catch(() => {});
    const part = edit.parts?.[column.part], keys = edit.parts ? part?.key ?? [] : edit.columns.flatMap((item, place) => item.primaryKey ? [place] : []), isWhole = edit.parts ? keys.length > 0 : keys.length > 0 && keys.length === edit.keySize;
    if (!isWhole || column.virtual || !column.sqlName || keys.some(place => isCut(place) || rows[index][place] === null || rows[index][place] === undefined)) throw Error(`The rest of ${column.name} cannot be read here, because the result has no primary key that finds its row.`);
    console.current();
    const name = part ? part.name : this._moved(console) ? console.read.name : edit.name;
    if (part) this._moved(console);
    const where = keys.flatMap(place => conditions(edit.columns[place].sqlName, rows[index][place], edit.columns[place], console.dialect));
    const answer = await this._ask(console, `SELECT ${column.sqlName} FROM ${name} WHERE ${where.join(' AND ')}`, { maxRows: 2, reads: { valueBytes: MOST_WHOLE } });
    if (record.result !== result) throw Error('The rows changed. Choose the cell again.');
    if (answer.rows.length !== 1) throw Error('This row was changed or deleted in the database. Reload the page.');
    if (answer.cut?.length) throw Error(`This value is larger than ${MOST_WHOLE / 1024 / 1024} MiB. Export Data to File writes whole values.`);
    const kept = cut.map((_, place) => place).filter(place => cut[place][0] !== index || cut[place][1] !== at);
    this.results.editState(id, { result: { ...result, rows: rows.map((row, place) => place === index ? row.map((value, other) => other === at ? answer.rows[0][0] : value) : row),
      cut: kept.length ? kept.map(place => cut[place]) : undefined, cutSizes: kept.length && cutSizes ? kept.map(place => cutSizes[place]) : undefined } });
  }
  /** The values that a foreign key may have: those of the table it leads to, in their order. `text`: what they begin with, where that can be asked for cheaply. */
  referenced(id, asked) {
    const { console } = this._open(id), asking = (console.asking ?? Promise.resolve()).catch(() => {}).then(() => this._referenced(id, asked));
    // One after the other, and a Submit waits for them: a session runs one statement at a time.
    console.asking = asking;
    return asking;
  }
  async _referenced(id, { modelId, column: at, text = '' }) {
    const { console, record } = this._open(id), { edit } = record.result, column = edit.columns[at];
    if (edit.modelId !== modelId || edit.parts || !edit.table || !column?.foreignKey || !console.service.gridLinks || record.editBusy || record.paging) return [];
    const link = (await (this.links.get(console.service)?.get(JSON.stringify([edit.catalog, edit.schema, edit.table])) ?? this._links(console, edit))).find(item => !item.incoming && item.columns.some(name => same(name, column.name)));
    if (!link) return [];
    console.current();
    const { dialect } = console, { naming } = console.service, name = quoteName(link.referenced[link.columns.findIndex(item => same(item, column.name))], dialect, naming), begun = beginsWith(name, String(text).trim(), column, dialect);
    const { rows } = await this._ask(console, `SELECT DISTINCT ${name} FROM ${[link.schema, link.table].filter(Boolean).map(part => quoteName(part, dialect, naming)).join('.')} WHERE ${[name + ' IS NOT NULL', begun].filter(Boolean).join(' AND ')} ORDER BY ${name}`, { maxRows: MOST_REFERENCED, timeoutMs: 2000 });
    return rows.map(([value]) => String(value)).filter(value => value.length <= 200 && !/[\r\n\t]/u.test(value));
  }
  _ask(console, sql, options) { return (console.run ?? (action => this.withSession(console.sessionId, action)))((sessionId, service) => service.query(sql, { sessionId, ...options })); }

  _open(id) {
    const console = this.grids.get(id), record = this.results.history.find(item => item.id === id);
    if (!console || !record?.result?.edit?.direct || record.closing) throw Error('This result is no longer connected to its console. Run the statement again.');
    return { console, record };
  }
  _statements(record, console, changes) {
    const { edit, rows, cut } = record.result;
    if (console.isReadOnly?.()) throw Error('The data source is read-only. Clear Read-only in Data Sources and Drivers | Options to change its rows.');
    if (!edit.canEdit) throw Error('The rows of this result cannot be changed.');
    if (edit.parts) { this._moved(console); return joinStatements({ dialect: console.dialect, edit, rows, cut }, rowsOf(changes)); }
    return gridStatements({ dialect: console.dialect, name: this._moved(console) ? console.read.name : edit.name, columns: edit.columns, keySize: edit.keySize, rowIds: edit.rowIds, rows, cut }, rowsOf(changes));
  }
  /** Asks before unsubmitted changes go. Answers whether they are gone. */
  async leaveChanges(id) {
    if (!await this.ask()) return false;
    this.results.editState(id, { hasDraft: false, draftCount: 0, lastAppliedReviewId: randomUUID(), review: undefined, gridError: undefined });
    return true;
  }
  async _reload(id, record, console) {
    console.current();
    this._moved(console);
    await this.results.reloadResult(id);
  }
  async _submit(id, record, console, message) {
    const statements = this._statements(record, console, message.changes);
    if (!statements.length) return;
    console.current();
    this.results.editState(id, { review: undefined });
    let sessionState;
    try {
      await (console.run ?? (action => this.withSession(console.sessionId, action)))(async (sessionId, service) => {
        try { await service.submitRows(statements, { sessionId, report: statement => this.results.logStatement(record, statement.line) }); }
        // A refused Submit can leave a transaction open, and only one that is shown can be committed or rolled back.
        catch (error) { try { sessionState = service.getSessionState(sessionId); } catch { /* The console is closed. */ } throw error; }
      });
    } catch (error) {
      const at = error.statement;
      // After an unexpected count nothing tells which row is to blame, so every changed one is marked.
      const counted = error.code === 'ROCKETBRAIN_GRID_COUNT';
      this.results.editState(id, { ...(sessionState && { sessionState }), gridError: { message: error.message, ...(at && { details: `${error.message}\n\n${at.sql};`,
        rows: (counted ? statements : [at]).map(({ rowId, insert, kind }) => ({ rowId, insert, kind })), focus: !counted }) } });
      return;
    }
    (console.changed ? console.changed({ schema: false }) : this.changed(console));
    this.results.forgetCount(record);
    this.results.editState(id, { hasDraft: false, draftCount: 0, lastAppliedReviewId: randomUUID() });
    await this._reload(id, record, console);
  }
  async handle(id, message) {
    let locked = false;
    try {
      const { console, record } = this._open(id);
      if (message.type === 'draftChanged') {
        if (message.modelId !== record.result.edit.modelId || !Number.isInteger(message.count) || message.count < 0 || !Number.isInteger(message.draftRevision)) return;
        this.results.editState(id, { hasDraft: message.count > 0, draftCount: message.count, draftRevision: message.draftRevision, ...(!record.editBusy && { review: undefined }), ...(typeof message.told === 'string' && { gridError: { message: message.told.slice(0, 500) } }) });
        return;
      }
      if (message.type === 'invalidateReview') { if (!record.editBusy) this.results.editState(id, { review: undefined }); return; }
      if (message.type === 'dismissGridError') { this.results.editState(id, { gridError: undefined }); return; }
      if (record.editBusy || record.paging) return;
      locked = true;
      this.results.editState(id, { editBusy: true, gridError: undefined });
      await console.asking?.catch(() => {});
      if (message.type === 'reviewChanges') {
        this.results.editState(id, { review: { reviewId: randomUUID(), draftRevision: message.draftRevision, text: previewText(this._statements(record, console, message.changes)) } });
      } else if (message.type === 'submitChanges' || message.type === 'applyChanges') await this._submit(id, record, console, message);
      else if (message.type === 'reloadTable') {
        if (record.hasDraft && !await this.leaveChanges(id)) return;
        await this._reload(id, record, console);
      }
    } catch (error) {
      this.results.editState(id, { gridError: { message: error.message } });
    } finally {
      if (locked) this.results.editState(id, { editBusy: false });
      if (message.requestId) this.results.editState(id, { editResponseId: message.requestId });
    }
  }
}

module.exports = { LiveGrid };
