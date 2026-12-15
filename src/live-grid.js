'use strict';

const { randomUUID } = require('node:crypto');
const { gridSource } = require('./db/grid-source');
const { gridStatements, previewText, quoteName, writable } = require('./db/grid-statements');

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
      result.edit = { ...base, table: table.table, schema: table.schema, canEdit: !table.readOnly, keySize: table.keySize,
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

  _open(id) {
    const console = this.grids.get(id), record = this.results.history.find(item => item.id === id);
    if (!console || !record?.result?.edit?.direct || record.closing) throw Error('This result is no longer connected to its console. Run the statement again.');
    return { console, record };
  }
  _statements(record, console, changes) {
    const { edit, rows } = record.result;
    if (!edit.canEdit) throw Error('The rows of this result cannot be changed.');
    return gridStatements({ dialect: console.dialect, name: edit.name, columns: edit.columns, keySize: edit.keySize, rowIds: edit.rowIds, rows }, rowsOf(changes));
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
