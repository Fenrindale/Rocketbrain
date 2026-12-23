'use strict';

const { randomUUID } = require('node:crypto');
const { gridSource } = require('./db/grid-source');
const { gridStatements, previewText, quoteName, writable } = require('./db/grid-statements');
const { relationsOf, relationWhere, same } = require('./live-relations');

const rowsOf = changes => {
  if (!changes || !['updates', 'inserts', 'deletes'].every(key => Array.isArray(changes[key])) || Buffer.byteLength(JSON.stringify(changes), 'utf8') > 1024 * 1024) throw Error('The changes of this grid cannot be read. Reload the page.');
  return changes;
};

/**
 * Changing the rows of a console result, as DataGrip does it for every engine: the page keeps the changes until Submit, which
 * runs one statement for each row and then the query again. A console passes itself as
 * { service, sessionId, dialect, sql, current() }, where `current` throws when the console is another one by now.
 */
class LiveGrid {
  constructor({ results, withSession, ask, changed = () => {} }) {
    Object.assign(this, { results, withSession, ask, changed });
    this.grids = new Map();
    this.links = new WeakMap();
  }
  has(id) { return this.grids.has(id); }
  forget(id) { this.grids.delete(id); }

  /** Gives a result what its grid needs. Nothing of this may keep the rows from being shown. */
  async describe(console, result) {
    if (!writable(console.dialect)) return;
    try {
      const source = console.table ? { ...console.table, columns: result.columns, checked: true } : gridSource(result, console.sql, console.dialect);
      if (!source) return;
      const base = { modelId: randomUUID(), direct: true, rowIds: result.rows.map(() => randomUUID()) };
      const table = source.joined ? undefined : await console.service.gridTable(source, console.sessionId);
      const columns = table && source.columns.map(name => table.columns.find(column => column.name === name) ?? table.columns.find(column => !source.checked && column.name.toLowerCase() === name.toLowerCase()));
      if (!source.joined && !columns && !source.checked) return;
      if (!columns?.every(Boolean)) {
        result.edit = { ...base, table: source.table, canEdit: false, columns: result.columns.map(name => ({ name, type: '', kind: 'text', nullable: true, editable: false, insertable: false })) };
        return;
      }
      result.edit = { ...base, table: table.table, schema: table.schema, ...(table.catalog && { catalog: table.catalog }), relations: Boolean(console.openRelated), canEdit: !table.readOnly, keySize: table.keySize,
        name: (table.current || !table.schema ? '' : quoteName(table.schema, console.dialect) + '.') + quoteName(table.table, console.dialect),
        columns: columns.map(column => ({ ...column, sqlName: quoteName(column.name, console.dialect), editable: !column.generated, insertable: !column.generated, required: false })) };
    } catch { /* The result stays as it is. */ }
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

  _links({ service, sessionId }, { table, schema, catalog }) {
    const links = Promise.resolve(service.gridLinks({ table, schema, catalog }, sessionId)), known = this.links.get(service) ?? new Map();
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
    await console.openRelated({ name: link.table, schema: link.schema ?? undefined, catalog: link.catalog ?? undefined, kind: 'table' }, relationWhere(link, { shown: edit.columns, rows: chosen, dialect: console.dialect }));
    return undefined;
  }

  _open(id) {
    const console = this.grids.get(id), record = this.results.history.find(item => item.id === id);
    if (!console || !record?.result?.edit?.direct || record.closing) throw Error('This result is no longer connected to its console. Run the statement again.');
    return { console, record };
  }
  _statements(record, console, changes) {
    const { edit, rows, cut } = record.result;
    if (!edit.canEdit) throw Error('The rows of this result cannot be changed.');
    return gridStatements({ dialect: console.dialect, name: edit.name, columns: edit.columns, keySize: edit.keySize, rowIds: edit.rowIds, rows, cut }, rowsOf(changes));
  }
  /** Asks before unsubmitted changes go. Answers whether they are gone. */
  async leaveChanges(id) {
    if (!await this.ask()) return false;
    this.results.editState(id, { hasDraft: false, draftCount: 0, lastAppliedReviewId: randomUUID(), review: undefined, gridError: undefined });
    return true;
  }
  async _reload(id, record, console) {
    console.current();
    await this.results.reloadResult(id);
  }
  async _submit(id, record, console, message) {
    const statements = this._statements(record, console, message.changes);
    if (!statements.length) return;
    console.current();
    this.results.editState(id, { review: undefined });
    try {
      await (console.run ?? (action => this.withSession(console.sessionId, action)))((sessionId, service) => service.submitRows(statements, { sessionId, report: statement => this.results.logStatement(record, statement.line) }));
    } catch (error) {
      const at = error.statement;
      // After an unexpected count nothing tells which row is to blame, so every changed one is marked.
      const counted = error.code === 'ROCKETBRAIN_GRID_COUNT';
      this.results.editState(id, { gridError: { message: error.message, ...(at && { details: `${error.message}\n\n${at.sql};`,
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
        this.results.editState(id, { hasDraft: message.count > 0, draftCount: message.count, draftRevision: message.draftRevision, ...(!record.editBusy && { review: undefined }) });
        return;
      }
      if (message.type === 'invalidateReview') { if (!record.editBusy) this.results.editState(id, { review: undefined }); return; }
      if (message.type === 'dismissGridError') { this.results.editState(id, { gridError: undefined }); return; }
      if (record.editBusy || record.paging) return;
      locked = true;
      this.results.editState(id, { editBusy: true, gridError: undefined });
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
