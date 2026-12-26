'use strict';
const {randomUUID}=require('node:crypto');
const {parseDelimited,planPaste,planImport,planDuplicate}=require('./db/grid-bulk');
const {inspectXlsx,sheetToImport}=require('./db/grid-xlsx');
const continuousGrid = require('./db/grid-window');

function browsingQuery(query) {
  if (!query || typeof query !== 'object' || Array.isArray(query) ||
      Buffer.byteLength(JSON.stringify(query), 'utf8') > 70000 ||
      Object.keys(query).some(key => !['page', 'pageSize', 'sort', 'filters', 'all'].includes(key))) {
    throw new Error('Invalid table browsing options.');
  }
  return query;
}

const scalarCell = value => value === null || typeof value === 'string' || typeof value === 'boolean' ||
  typeof value === 'number' && Number.isFinite(value);

function implicitCellTarget(record, context, message, session) {
  const result = record.result, model = result?.edit, cell = message.implicitCell;
  if (record.surface !== 'table' || context.keysetId || context.relation || record.state !== 'done' ||
      !record.readOnly || !model?.canEdit || record.hasDraft || record.review || record.draftRecoveryPending ||
      record.localDraftUnavailable || record.editExpired || !session.connected || !session.readOnly ||
      !session.autocommit || session.inTransaction || session.outcomeUnknown || session.needsReconnect ||
      session.transactionState === 'unknown' || session.connectionId !== result.state?.connectionId ||
      model.table !== context.table || model.modelId !== context.modelId ||
      !cell || cell.modelId !== model.modelId || !Number.isInteger(cell.rowIndex) ||
      !Number.isInteger(cell.columnIndex) || cell.rowIndex < 0 || cell.columnIndex < 0 ||
      model.rowIds[cell.rowIndex] !== cell.rowId) {
    throw Error('The selected table cell is no longer in a current read-only snapshot. Reload it and choose the cell again.');
  }
  const column = model.columns[cell.columnIndex], row = result.rows[cell.rowIndex];
  const keys = model.columns.map((definition, index) => ({ definition, index }))
    .filter(({ definition }) => definition.primaryKey);
  if (!column?.editable || column.name !== cell.column || !row || !keys.length ||
      !scalarCell(row[cell.columnIndex]) || !Object.is(row[cell.columnIndex], cell.expectedValue) ||
      keys.some(({ index }) => !scalarCell(row[index]))) {
    throw Error('The selected row, column or value changed. Reload the table before editing.');
  }
  return { table: model.table, connectionId: session.connectionId,
    column: { name: column.name, type: column.type, kind: column.kind },
    keys: keys.map(({ definition, index }) => ({ name: definition.name, type: definition.type, value: row[index] })),
    value: row[cell.columnIndex] };
}

function rebindImplicitCell(result, target) {
  const model = result?.edit;
  if (!model?.canEdit || model.table !== target.table || result.state?.connectionId !== target.connectionId ||
      result.state?.readOnly || result.state?.autocommit !== true || result.state?.outcomeUnknown ||
      result.state?.needsReconnect || model.columns.filter(column => column.primaryKey).length !== target.keys.length) return;
  const columnIndex = model.columns.findIndex(column => column.editable &&
    column.name === target.column.name && column.type === target.column.type && column.kind === target.column.kind);
  if (columnIndex < 0 || target.keys.some(key => !model.columns.some(column =>
    column.primaryKey && column.name === key.name && column.type === key.type))) return;
  const matches = result.rows.flatMap((row, index) => target.keys.every(key => {
    const keyIndex = model.columns.findIndex(column => column.name === key.name);
    return Object.is(row[keyIndex], key.value);
  }) ? [index] : []);
  if (matches.length !== 1 || !Object.is(result.rows[matches[0]][columnIndex], target.value)) return;
  return { modelId: model.modelId, rowId: model.rowIds[matches[0]], columnIndex };
}

/** Owns the server-side association between a result tab and a table snapshot. */
class TableEditor {
  constructor({ results, connection, withSession, trusted, catalogIdentity, pageSize = () => 500, onStatus = () => {} }) {
    Object.assign(this, { results, connection, withSession, trusted, catalogIdentity, pageSize, onStatus });
    this.contexts = new Map();
  }
  _defaultPageSize() {
    const value = this.pageSize();
    // A page of this grid holds 1,000 rows at most. 0 is All, and opens with as many as that.
    return value === 0 ? 1000 : Number.isInteger(value) && value >= 1 ? Math.min(value, 1000) : 500;
  }
  _context(id) {
    const context = this.contexts.get(id), current = context?.connection ? context.connection() : this.connection();
    if (!context || !current?.mysql || current.disposed || current.epoch !== context.epoch || current.db !== context.db) throw new Error('This result belongs to an inactive connection. Open the table again.');
    if (!this.trusted()) throw new Error('Trust the workspace before editing a database.');
    return context;
  }
  _record(id) {
    const record = this.results.history.find(item => item.id === id);
    if (!record) throw new Error('This result tab is no longer available.');
    return record;
  }
  _retain(context, result) {
    if (context.keysetId) return;
    const modelId = result.edit?.modelId;
    if (!modelId || modelId === context.modelId) return;
    context.db.retainTableSnapshot({ sessionId: context.sessionId, modelId });
    if (context.modelId) context.db.releaseTableSnapshot({ sessionId: context.sessionId, modelId: context.modelId });
    context.modelId = modelId;
  }
  forget(id) {
    const context = this.contexts.get(id); this.contexts.delete(id);
    if (context?.keysetId) void context.db.closeKeysetBrowser(context.keysetId).catch(() => {});
    if (context?.modelId) { try { context.db.releaseTableSnapshot({ sessionId: context.sessionId, modelId: context.modelId }); } catch { /* Disposed connection. */ } }
  }
  async openKeyset({ table, options = {} }) {
    const current = this.connection();
    if (!current.mysql || !this.trusted()) throw new Error('Connect to MySQL or MariaDB in a trusted workspace first.');
    const id = this.results.begin('Read-only InnoDB table snapshot', current.label + ' · ' + table,
      { table, readOnly: true, catalogIdentity: this.catalogIdentity?.() });
    const query = { pageSize: this._defaultPageSize(), ...options };
    const context = { db:current.db,epoch:current.epoch,table,query };
    this.contexts.set(id, context);
    let opened;
    try {
      opened = await context.db.openKeysetBrowser(table, query);
      this._context(id);
      if (this._record(id).closing) throw new Error('The table snapshot is being closed.');
      context.keysetId = opened.id;
      context.sessionId = opened.result.state.id;
      this.results.editState(id, { sessionId: context.sessionId });
      context.query = opened.result.edit.query;
      this.results.finish(id, opened.result);
      this.results.editState(id, { sql: opened.result.browse.sql });
    } catch (error) {
      if (opened) await context.db.closeKeysetBrowser(opened.id);
      this.forget(id);
      this.results.finish(id, undefined, error.message, error.state);
      throw error;
    } finally { this.onStatus(); }
    return id;
  }
  async open({ table, sessionId, sql, filters = [], relation, surface, tableKey, onBegin, connect, connection }) {
    const current = connection ? connection() : this.connection();
    if (!current?.mysql || !this.trusted()) throw new Error('Connect to MySQL or MariaDB in a trusted workspace first.');
    // A cached Explorer object may still be opened when the server is unavailable.
    // Create its central tab before attempting a new table session, then retain
    // the error in that tab so Retry can establish the session later.
    const session = connect ? undefined : current.db.getSessionState(sessionId);
    const label = relation ? `${relation.schema}.${table}` : table;
    const id = this.results.begin(sql, `${current.label} · ${sessionId} · ${label}`, {
      sessionId, readOnly: session?.readOnly ?? true, tableLayoutConnection: relation ? undefined : current.tableLayoutConnection,
      table, surface, tableKey, relatedOrigin: relation?.origin, catalogIdentity: connection ? undefined : this.catalogIdentity?.()
    });
    const context = { db: current.db, epoch: current.epoch, sessionId, table, relation,
      connect, connection, connected: !connect, query: { page: 0, pageSize: this._defaultPageSize(), sort: [], filters } };
    this.contexts.set(id, context);
    for (const key of this.contexts.keys()) if (!this.results.history.some(record => record.id === key)) this.forget(key);
    try {
      onBegin?.(id);
      await this.withSession(sessionId, async () => {
        this._context(id);
        if (connect) { await connect(); context.connected = true; this._context(id); }
        const result = await this._preview(context, context.query);
        context.query = result.edit?.query || context.query;
        this._retain(context, result); this.results.finish(id, result);
        if ((filters.length || connection) && result.browse?.sql) this.results.editState(id, { sql: result.browse.sql });
      });
    } catch (error) { this.results.finish(id, undefined, error.message, error.state); }
    finally { this.onStatus(); }
    return id;
  }
  relatedSnapshot(id, { rowId, modelId } = {}) {
    const context = this._context(id);
    const record = this._record(id);
    const result = record.result;
    const index = result?.edit?.rowIds?.indexOf(rowId) ?? -1;
    const validate = () => {
      if (this._context(id) !== context || this._record(id) !== record || record.result !== result ||
          index < 0 || !modelId || context.modelId !== modelId || result?.edit?.modelId !== modelId ||
          record.state !== 'done' || record.closing || record.hasDraft || record.review || record.editBusy || !record.readOnly) {
        throw Error('Choose a current saved row from a read-only table preview without local drafts.');
      }
      const session = context.db.getSessionState(context.sessionId);
      if (!session.readOnly || !session.autocommit || session.inTransaction || !session.connected ||
          session.outcomeUnknown || session.needsReconnect || session.connectionId !== result.state?.connectionId) {
        throw Error('Resolve the console session state before following a relation.');
      }
    };
    validate();
    return { db:context.db, sessionId:context.sessionId, table:context.table,
      schema:context.relation?.schema ?? context.db._options?.database,
      columns:[...result.columns], definitions:result.edit.columns, values:[...result.rows[index]], validate };
  }

  _preview(context, query) {
    if (context.keysetId) return context.db.readKeysetPage(context.keysetId, query);
    const options = { sessionId: context.sessionId, ...query };
    return context.relation ? context.db.previewRelatedTable({ schema: context.relation.schema, table: context.table,
      keys: context.relation.keys, sourceServer: context.relation.sourceServer }, options)
      : context.db.previewTable(context.table, options);
  }
  async _load(id, context, message, query = context.query, logBrowse = false) {
    let result = await this._preview(context, query);
    if (context.keysetId) this._context(id);
    context.query = result.edit?.query || query;
    if (context.scroll) {
      context.scroll = continuousGrid.start(result);
      result = continuousGrid.present(context.scroll, result);
    }
    this._retain(context, result);
    this.results.finish(id, result);
    if (logBrowse) this.results.recordTableBrowse?.(id, result);
    context.bulkSource=undefined;
    context.xlsxWorkbook=undefined;
    this.results.editState(id, { readOnly: result.state.readOnly, sessionState: result.state, review: undefined,hasDraft:false,draftRevision:0,bulkSource:undefined,xlsxWorkbook:undefined,bulkDraft:undefined,resumeCellEdit:undefined, countedRows: undefined, countedRowsModelId: undefined, editMessage: message, editError: undefined, ...(result.browse?.sql ? { sql: result.browse.sql } : {}) });
  }
  async _scroll(id, context, record, message) {
    const page = record.result, window = context.scroll;
    if (message.modelId !== page.edit.modelId) throw Error('The snapshot window changed. Retry the navigation.');
    if (message.type === 'setContinuousScroll') {
      if (typeof message.enabled !== 'boolean') throw Error('Choose paged or continuous browsing.');
      if (message.enabled === Boolean(window)) return;
      if (message.enabled) {
        context.scroll = continuousGrid.start(page);
        this.results.finish(id, continuousGrid.present(context.scroll, page));
      } else {
        const single = await this._preview(context, context.query);
        this._context(id);
        context.scroll = undefined;
        this.results.finish(id, single);
      }
      return;
    }
    const { direction } = message;
    if (!window || !['previous', 'next'].includes(direction)) throw Error('Enable continuous scrolling in the current snapshot first.');
    const forward = direction === 'next', edge = forward ? window.pages.at(-1) : window.pages[0];
    if (forward ? !edge.hasNext : !edge.hasPrevious) return;
    const query = { ...context.query, page: edge.page + (forward ? 1 : -1) };
    const result = await context.db.readKeysetPage(context.keysetId, query, edge.page);
    this._context(id);
    context.scroll = continuousGrid.extend(window, result, direction);
    context.query = result.edit.query;
    this.results.finish(id, continuousGrid.present(context.scroll, result));
    this.results.editState(id, { sql: result.browse.sql });
  }
  async _countRows(id, context, record, message) {
    const session = context.db.getSessionState(context.sessionId);
    if (message.modelId !== record.result.edit.modelId || record.hasDraft || record.review ||
        session.outcomeUnknown || session.needsReconnect || session.transactionState === 'unknown') {
      throw new Error('Refresh the current table and resolve pending changes before counting rows.');
    }
    const countedRows = await context.db.countTableRows({ sessionId: context.sessionId,
      modelId: context.modelId, keysetId: context.keysetId, query: context.query });
    this.results.editState(id, { countedRows, countedRowsModelId: record.result.edit.modelId,
      editMessage: `${countedRows} rows counted by the server.` });
  }
  async _lastPage(id, context, record, message) {
    const session = context.db.getSessionState(context.sessionId);
    if (message.modelId !== record.result.edit.modelId || record.hasDraft || record.review ||
        session.inTransaction || session.outcomeUnknown || session.needsReconnect ||
        session.transactionState === 'unknown') {
      throw new Error('Resolve pending changes and the transaction before moving to the last page.');
    }
    const countedRows = await context.db.countTableRows({ sessionId: context.sessionId,
      modelId: context.modelId, query: context.query });
    const page = BigInt(countedRows) === 0n ? 0n : (BigInt(countedRows) - 1n) / BigInt(context.query.pageSize);
    if (page > 2000n) throw new Error('The last page is beyond the current 2,000-page navigation limit. Narrow the table filter.');
    await this._load(id, context, 'Last server page loaded after counting rows.',
      { ...context.query, page: Number(page) }, true);
    this.results.editState(id, { countedRows, countedRowsModelId: record.result.edit.modelId });
  }
  async _allRows(id, context, record, message) {
    const session = context.db.getSessionState(context.sessionId);
    if (message.modelId !== record.result.edit.modelId || record.hasDraft || record.review ||
        session.outcomeUnknown || session.needsReconnect || session.transactionState === 'unknown' ||
        (!context.keysetId && session.inTransaction)) {
      throw new Error('Resolve pending changes and the transaction before loading All rows.');
    }
    const countedRows = await context.db.countTableRows({ sessionId: context.sessionId,
      modelId: context.modelId, keysetId: context.keysetId, query: context.query });
    if (BigInt(countedRows) > 4999n) {
      throw new Error('All rows exceed the current 4,999-row limit. Choose a page size instead.');
    }
    await this._load(id, context, 'All rows loaded within the 4,999-row and 4 MiB limits.',
      { ...context.query, page: 0, pageSize: Math.max(1, Number(countedRows)), all: true }, true);
    this.results.editState(id, { countedRows: String(record.result.rowCount),
      countedRowsModelId: record.result.edit.modelId });
  }
  async captureReview(id, reviewId) {
    const context = this._context(id), record = this._record(id);
    const check = () => {
      if (!reviewId || context.keysetId || context.relation || this._context(id) !== context || this._record(id) !== record ||
          record.review?.reviewId !== reviewId || record.editBusy || record.closing) throw Error('Open the current edit review before saving it.');
    };
    check();
    return this.withSession(context.sessionId, async () => {
      check();
      const saved = await context.db.captureChangeSetReview({ sessionId: context.sessionId, reviewId });
      check();
      return saved;
    });
  }
  async restoreReview(id, saved, assertFresh) {
    const context = this._context(id), record = this._record(id);
    if (context.keysetId || context.relation || !record.result?.edit) throw Error('Open a current editable table grid.');
    const modelId = record.result.edit.modelId, draftRevision = record.draftRevision || 0;
    return this.stageDatasetChanges(id, { modelId, draftRevision, assertFresh,
      prepare: () => context.db.rebindChangeSetReview({ sessionId: context.sessionId, modelId, saved }),
      editMessage: 'The matching saved changes are staged. Review the current page before applying them.' });
  }
  async stageDatasetChanges(id, { changes, exactDeletes, modelId, draftRevision, requestId, assertFresh, prepare, editMessage }) {
    const context = this._context(id), record = this._record(id);
    const verify = () => {
      this._context(id);
      assertFresh();
      const session = context.db.getSessionState(context.sessionId);
      const pendingDraft = record.bulkDraft?.modelId === modelId && record.bulkDraft?.draftRevision === (record.draftRevision || 0);
      if (record.readOnly || session.readOnly || session.needsReconnect || session.outcomeUnknown || !record.result.edit?.canEdit ||
          record.hasDraft || record.review || pendingDraft || record.result.edit.modelId !== modelId ||
          !Number.isInteger(draftRevision) || draftRevision !== (record.draftRevision || 0)) {
        throw Error('Enable editing, clear pending drafts and compare the current table snapshot again.');
      }
    };
    if (record.editBusy) throw Error('Wait for the current table operation.');
    verify();
    this.results.editState(id, { editBusy: true, editError: undefined, editMessage: undefined });
    try {
      await this.withSession(context.sessionId, async () => {
        verify();
        const prepared = prepare ? await prepare() : changes;
        verify();
        const { exactDeletes: recoveredDeletes, ...staged } = prepared;
        const protectedRows = exactDeletes ?? recoveredDeletes;
        if (protectedRows?.length) context.db.markDatasetDeletes({ sessionId: context.sessionId, modelId, rowIds: protectedRows });
        this.results.editState(id, { bulkDraft: { id: randomUUID(), modelId, draftRevision, ...staged },
          editMessage: editMessage ?? 'Compared rows are staged. Review SQL, Apply, then Commit or Roll Back.' });
      });
    } finally {
      this.results.editState(id, { editBusy: false, editResponseId: requestId });
      this.onStatus();
    }
  }
  async handle(id, message) {
    let context, record, locked = false, completed;
    const scrolling = ['setContinuousScroll', 'scrollTable'].includes(message.type);
    try {
      context = this._context(id);
      record = this._record(id);
      if (record.closing) throw new Error('This result is being closed.');
      if (!record.result?.edit && !(message.type === 'reloadTable' && record.surface === 'table' &&
          record.state === 'error' && !record.result && context.sessionId)) {
        throw new Error('Only an explicit table preview can be edited.');
      }
      if (context.keysetId) {
        if (!scrolling && !['browseTable', 'reloadTable', 'countTableRows', 'allTableRows'].includes(message.type)) throw new Error('This table snapshot is read-only.');
        if (record.editBusy) throw new Error('Wait for the current table page.');
        locked = true;
        this.results.editState(id, { editBusy: true, editError: undefined, editMessage: undefined });
        if (scrolling) { await this._scroll(id, context, record, message); return; }
        if (message.type === 'countTableRows') { await this._countRows(id, context, record, message); return; }
        if (message.type === 'allTableRows') { await this._allRows(id, context, record, message); return; }
        const query = message.type === 'browseTable' ? browsingQuery(message.query) : { ...context.query, page: 0 };
        const recount = message.type === 'browseTable' && record.countedRowsModelId === record.result.edit.modelId &&
          JSON.stringify(record.result.browse.filters) === JSON.stringify(query.filters);
        await this._load(id, context, 'Page read from the current consistent snapshot.', query, message.type === 'browseTable');
        if (recount) await this._countRows(id, context, record, { modelId: record.result.edit.modelId });
        return;
      }
      if (message.type === 'draftChanged') {
        if(message.modelId!==undefined&&message.modelId!==record.result.edit.modelId)return;
        if (!Number.isInteger(message.count) || message.count < 0 || message.count > 500 || !Number.isInteger(message.draftRevision) || message.draftRevision < 0) throw new Error('Invalid local draft state.');
        const newRevision = message.draftRevision > (record.draftRevision || 0);
        this.results.editState(id, { hasDraft: message.count > 0, draftCount: message.count, draftRevision: message.draftRevision,
          ...(newRevision && !record.sessionState?.outcomeUnknown ? { editError: undefined } : {}),
          ...(!record.editBusy ? { review: undefined } : {}) }); return;
      }
      if (message.type === 'invalidateReview') { if (!record.editBusy) this.results.editState(id, { review: undefined }); return; }
      if (!['enableEdit', 'setTransactionMode', 'reviewChanges', 'submitChanges', 'applyChanges', 'submitCommitChanges', 'commitChanges', 'rollbackChanges', 'reloadTable', 'browseTable', 'countTableRows', 'lastTablePage', 'allTableRows', 'restoreBrowsing','inspectBulk','inspectXlsx','inspectXlsxSheet','prepareBulk'].includes(message.type)) return;
      if (context.relation && !['reloadTable', 'browseTable', 'countTableRows', 'lastTablePage', 'allTableRows', 'restoreBrowsing'].includes(message.type)) {
        throw new Error('Related table previews are read-only.');
      }
      if (record.editBusy) throw new Error('Wait for this table operation to finish.');
      locked = true;
      this.results.editState(id, { editBusy: true, editError: undefined, editMessage: undefined,bulkDraft:undefined });
      await this.withSession(context.sessionId, async () => {
        this._context(id);
        if (message.type === 'reloadTable' && context.connect && !context.connected) {
          await context.connect();
          context.connected = true;
          this._context(id);
        }
        if(['inspectBulk','inspectXlsx','inspectXlsxSheet','prepareBulk'].includes(message.type)){
          const session=context.db.getSessionState(context.sessionId),model=record.result.edit;
          const paste = message.type === 'prepareBulk' && message.operation === 'paste';
          if(record.readOnly||session.readOnly||!model.canEdit||session.needsReconnect||session.outcomeUnknown)throw new Error('Enable editing on a connected writable table before staging bulk changes.');
          if(record.review||record.hasDraft&&!paste)throw new Error('Apply or discard the current local draft before staging a bulk change.');
          if(message.modelId!==model.modelId||!Number.isInteger(message.draftRevision)||message.draftRevision!== (record.draftRevision||0))throw new Error('The table snapshot or local draft changed. Open the bulk review again.');
          if(message.nullToken!==undefined&&(typeof message.nullToken!=='string'||!message.nullToken||message.nullToken.length>100))throw new Error('Use an explicit nonempty NULL token of at most 100 characters.');
          if(message.type==='inspectXlsx'){
            const book=await inspectXlsx(message.buffer);this._context(id);if(record.closing||record.result.edit.modelId!==model.modelId||record.hasDraft||record.review||message.draftRevision!==(record.draftRevision||0))throw new Error('The table or local draft changed while reading the workbook. Choose it again.');
            const workbook={id:randomUUID(),modelId:model.modelId,book,label:typeof message.label==='string'?message.label.slice(0,200):'XLSX workbook'};context.xlsxWorkbook=workbook;context.bulkSource=undefined;
            this.results.editState(id,{xlsxWorkbook:{id:workbook.id,modelId:model.modelId,label:workbook.label,sheets:book.sheets.map(({id,name,state})=>({id,name,state})),dateSystem:book.date1904?'1904':'1900'},bulkSource:undefined,editMessage:'Choose a worksheet, header and blank-cell policies. Formulas are never evaluated.'});
          }else if(message.type==='inspectXlsxSheet'){
            const workbook=context.xlsxWorkbook;if(!workbook||workbook.id!==message.workbookId||workbook.modelId!==model.modelId)throw new Error('Choose the current XLSX workbook before inspecting a worksheet.');
            const parsed=sheetToImport(workbook.book,{sheetId:message.sheetId,hasHeader:message.hasHeader===true,formulaPolicy:message.formulaPolicy,blankPolicy:message.blankPolicy}),source={id:randomUUID(),modelId:model.modelId,format:'xlsx',parsed,label:workbook.label};context.bulkSource=source;
            const text=parsed.rows.slice(0,5).map(row=>row.map(value=>value.slice(0,128)).join('\t')).join('\n');
            this.results.editState(id,{bulkSource:{id:source.id,modelId:model.modelId,format:'xlsx',text,label:source.label,headers:parsed.headers,width:parsed.width,rowCount:parsed.rowCount,sheetId:parsed.sheetId,sheetName:parsed.sheetName,dateSystem:parsed.dateSystem,hasHeader:parsed.hasHeader,formulaPolicy:parsed.formulaPolicy,blankPolicy:parsed.blankPolicy,formulaCount:parsed.formulaCount,blankCells:parsed.blankCells},editMessage:'Map worksheet fields, then stage the import. No database changes have been submitted.'});
          }else if(message.type==='inspectBulk'){
            const parsed=parseDelimited(message.text,{delimiter:message.delimiter,hasHeader:message.hasHeader===true});
            const source={id:randomUUID(),modelId:model.modelId,text:message.text,delimiter:parsed.delimiter,hasHeader:parsed.hasHeader,headers:parsed.headers,width:parsed.width,rowCount:parsed.rowCount,label:typeof message.label==='string'?message.label.slice(0,200):'Pasted CSV/TSV'};
            context.bulkSource=source;context.xlsxWorkbook=undefined;this.results.editState(id,{bulkSource:source,xlsxWorkbook:undefined,editMessage:'Map source fields, then stage the import. No database changes have been submitted.'});
          }else{
            let changes, baseCount = 0;
            if(message.operation==='duplicate')changes=planDuplicate(model,record.result,message.rowId);
            else if (paste) {
              const parsed = parseDelimited(message.text, { delimiter: message.delimiter });
              const draft = message.localDraft ?? { updates: [], inserts: [], deletes: [] };
              if (!draft || !['updates', 'inserts', 'deletes'].every(key => Array.isArray(draft[key])) ||
                  message.acrossPages !== undefined && typeof message.acrossPages !== 'boolean') {
                throw new Error('The paste range or current draft is invalid. Open the paste form again.');
              }
              baseCount = draft.updates.length + draft.inserts.length + draft.deletes.length;
              if (baseCount !== (record.hasDraft ? record.draftCount : 0) || baseCount > 500 ||
                  Buffer.byteLength(JSON.stringify(draft), 'utf8') > 1024 * 1024) {
                throw new Error('The current draft changed or exceeds the staging limit. Open the paste form again.');
              }
              if (message.acrossPages || baseCount) {
                const { acrossPages, anchorRowId, anchorColumn, nullToken, modelId } = message;
                changes = await context.db.stageGridPaste({ sessionId: context.sessionId, modelId, parsed, draft,
                  acrossPages, anchorRowId, anchorColumn, nullToken });
                this._context(id);
                if (record.closing || record.result.edit.modelId !== modelId || record.review ||
                    message.draftRevision !== (record.draftRevision || 0)) {
                  throw new Error('The table or local draft changed while capturing paste rows. Existing changes were preserved.');
                }
              } else changes = planPaste(model, parsed, message);
            }
            else if(message.operation==='import'){
              const source=context.bulkSource;if(!source||source.id!==message.sourceId||source.modelId!==model.modelId)throw new Error('Inspect the current import source before staging an import.');
              if(source.format==='xlsx'&&message.nullToken!==undefined)throw new Error('XLSX blank-cell policies are separate from CSV unquoted NULL tokens.');
              changes=planImport(model,source.format==='xlsx'?source.parsed:parseDelimited(source.text,{delimiter:source.delimiter,hasHeader:source.hasHeader}),message);
            }else throw new Error('Choose paste, duplicate or import.');
            const range = changes.range;
            const editMessage = range
              ? `Rows ${range.firstRow}–${range.lastRow} across pages ${range.firstPage}–${range.lastPage} were staged in server order. Review the captured primary keys before applying.`
              : changes.requiredColumns?.length ? 'Fill required new-row values before Review: '+changes.requiredColumns.join(', ')
                : 'Bulk changes validated. Review SQL, Apply, then Commit or Roll Back.';
            this.results.editState(id,{bulkDraft:{id:randomUUID(),modelId:model.modelId,draftRevision:message.draftRevision,paste,baseCount,...changes},editMessage});
          }
        }else if (message.type === 'restoreBrowsing') {
          if (record.hasDraft || record.review) throw new Error('Apply or discard local drafts before switching to read-only browsing.');
          await context.db.rollback({ sessionId: context.sessionId });
          completed = 'Transaction rolled back.';
          await context.db.setAutocommit(true, { sessionId: context.sessionId });
          await context.db.setReadOnly(true, { sessionId: context.sessionId });
          await this._load(id, context, 'Transaction rolled back. Read-only server browsing enabled.');
        } else if (message.type === 'countTableRows') {
          await this._countRows(id, context, record, message);
        } else if (message.type === 'lastTablePage') {
          await this._lastPage(id, context, record, message);
        } else if (message.type === 'allTableRows') {
          await this._allRows(id, context, record, message);
        } else if (message.type === 'browseTable') {
          const session = context.db.getSessionState(context.sessionId);
          if (record.hasDraft || record.review || session.inTransaction || session.outcomeUnknown || session.needsReconnect || session.transactionState === 'unknown') throw new Error('Apply or discard local drafts, then commit or roll back the transaction before changing pages, sorting or filters.');
          const query = browsingQuery(message.query);
          const recount = record.countedRowsModelId === record.result.edit.modelId &&
            JSON.stringify(record.result.browse.filters) === JSON.stringify(query.filters);
          await this._load(id, context, 'Server page, sorting and filters refreshed. Concurrent database changes may move rows between pages.', query, true);
          if (recount) await this._countRows(id, context, record, { modelId: record.result.edit.modelId });
        } else if (message.type === 'enableEdit') {
          if (!record.result.edit?.canEdit) throw Error(record.result.edit?.reason || 'This table is read-only.');
          const implicit = message.implicitCell && implicitCellTarget(record, context, message,
            context.db.getSessionState(context.sessionId));
          await context.db.setReadOnly(false, { sessionId: context.sessionId });
          if (!implicit) await context.db.setAutocommit(false, { sessionId: context.sessionId });
          await this._load(id, context, implicit
            ? 'Tx: Auto. Enter stages this cell locally; Ctrl+Enter reviews and submits the change.'
            : 'Editing enabled in manual transaction mode. Submit changes, then commit or roll back.');
          if (implicit) {
            const target = rebindImplicitCell(record.result, implicit);
            this.results.editState(id, target
              ? { resumeCellEdit: { ...target, requestId: message.requestId } }
              : { editMessage: 'The selected row or value changed while opening the writable snapshot. Choose a current cell again.' });
          }
        } else if (message.type === 'setTransactionMode') {
          if (message.mode !== 'auto' && message.mode !== 'manual') throw new Error('Choose Auto or Manual transaction mode.');
          const session = context.db.getSessionState(context.sessionId);
          if (record.readOnly || session.readOnly || !record.result.edit.canEdit) throw new Error('Enable editing before changing the transaction mode.');
          if (record.hasDraft || record.review || session.outcomeUnknown || session.needsReconnect || session.transactionState === 'unknown') {
            throw new Error('Discard or submit local edits and resolve any uncertain transaction before changing mode.');
          }
          if (session.inTransaction) {
            const choice = await this.results.vscode?.window?.showWarningMessage?.(
              'Changing Tx mode will roll back this session\'s active transaction, including changes submitted outside this grid.',
              { modal: true }, 'Roll Back and Switch');
            if (choice !== 'Roll Back and Switch') throw new Error('Transaction mode unchanged. Commit or roll back the active transaction first.');
            await context.db.rollback({ sessionId: context.sessionId });
          }
          await context.db.setAutocommit(message.mode === 'auto', { sessionId: context.sessionId });
          await this._load(id, context, 'Tx: ' + (message.mode === 'auto' ? 'Auto. Submit commits each change set.' : 'Manual. Submit stages server changes until Commit or Roll Back.'));
        } else if (message.type === 'reloadTable') {
          await this._load(id, context, 'Table reloaded in the current session.');
        } else if (message.type === 'reviewChanges') {
          const changes = message.changes;
          if (!changes || Buffer.byteLength(JSON.stringify(changes), 'utf8') > 1024 * 1024 || !Array.isArray(changes.updates) || !Array.isArray(changes.inserts) || !Array.isArray(changes.deletes)) throw new Error('The change set is invalid or exceeds 1 MiB.');
          if (changes.updates.length + changes.inserts.length + changes.deletes.length > 500) throw new Error('Review at most 500 changed rows at a time.');
          // No identifiers, source values or SQL supplied by the Webview are trusted.
          const review = await context.db.reviewChangeSet({ sessionId: context.sessionId, modelId: record.result.edit.modelId, updates: changes.updates, inserts: changes.inserts, deletes: changes.deletes });
          this.results.editState(id, { review: { ...review, draftRevision: message.draftRevision }, editMessage: 'Review the parameterized statements and values. Apply runs them; Commit persists the transaction.' });
        } else if (message.type === 'submitChanges' || message.type === 'applyChanges' || message.type === 'submitCommitChanges') {
          const submitAndCommit = message.type === 'submitCommitChanges';
          const session = context.db.getSessionState(context.sessionId);
          if (submitAndCommit && session.autocommit !== false) throw new Error('Submit and Commit requires manual transaction mode.');
          if (submitAndCommit && !record.hasDraft) {
            if (record.review) throw new Error('Resolve the pending SQL preview before committing.');
            if (!session.inTransaction) throw new Error('There is no pending transaction to commit.');
            await context.db.commit({ sessionId: context.sessionId });
            completed = 'Transaction committed.';
            await this._load(id, context, 'Transaction committed. Table reloaded.');
            return;
          }
          if (record.draftRevision !== message.draftRevision || !record.hasDraft) throw new Error('The staged edits changed. Submit them again.');
          let reviewId;
          if (message.type === 'applyChanges') {
            if (!record.review || record.review.reviewId !== message.reviewId || record.review.draftRevision !== message.draftRevision) {
              throw new Error('Preview the current changes before submitting them.');
            }
            reviewId = record.review.reviewId;
          } else if (record.review && record.review.draftRevision === message.draftRevision) {
            reviewId = record.review.reviewId;
          } else {
            const changes = message.changes;
            if (!changes || Buffer.byteLength(JSON.stringify(changes), 'utf8') > 1024 * 1024 ||
                !Array.isArray(changes.updates) || !Array.isArray(changes.inserts) || !Array.isArray(changes.deletes) ||
                changes.updates.length + changes.inserts.length + changes.deletes.length > 500) {
              throw new Error('The change set is invalid or exceeds the table editing limit.');
            }
            const review = context.db.reviewChangeSet({ sessionId: context.sessionId, modelId: record.result.edit.modelId,
              updates: changes.updates, inserts: changes.inserts, deletes: changes.deletes });
            reviewId = review.reviewId;
          }
          this.results.editState(id, { review: undefined });
          const applied = await context.db.applyChangeSet({ sessionId: context.sessionId, reviewId, submitAndCommit });
          if (applied.committed) completed = 'Changes committed.';
          if (applied.result) { this._retain(context, applied.result); this.results.finish(id, applied.result); }
          else await this._load(id, context);
          context.bulkSource=undefined;
          const updatedSession = context.db.getSessionState(context.sessionId);
          this.results.editState(id, { readOnly: updatedSession.readOnly, sessionState: updatedSession, hasDraft: false,draftRevision:0,bulkSource:undefined,bulkDraft:undefined,resumeCellEdit:undefined,lastAppliedReviewId: reviewId, editMessage: applied.committed ? 'Changes submitted and committed.' : 'Changes submitted in this session. Commit or roll back the transaction.' });
        } else {
          if (message.type === 'commitChanges') await context.db.commit({ sessionId: context.sessionId });
          else await context.db.rollback({ sessionId: context.sessionId });
          completed = message.type === 'commitChanges' ? 'Transaction committed.' : 'Transaction rolled back.';
          await this._load(id, context, message.type === 'commitChanges' ? 'Transaction committed. Table reloaded.' : 'Transaction rolled back. Table reloaded.');
        }
      });
    } catch (error) {
      let session;
      try { session = error.state || (context && context.db.getSessionState(context.sessionId)); } catch { /* Closed connection. */ }
      const detail = (completed ? completed + ' Refresh failed: ' : '') + (error.message || String(error)) + (error.priorTransactionRolledBack ? ' The server rolled back the entire previous transaction, including changes outside this grid apply.' : '');
      if (message.type === 'reloadTable' && record?.surface === 'table' && record.state === 'error' && !record.result) {
        this.results.finish(id, undefined, detail, session);
      }
      const current = context?.connection ? context.connection() : this.connection();
      this.results.editState(id, { editError: detail, review: undefined, ...(session ? { sessionState: session, readOnly: session.readOnly } : {}), editExpired: !context || current?.epoch !== context.epoch || current?.db !== context.db });
    } finally {
      if (locked) this.results.editState(id, { editBusy: false, editResponseId: message.requestId });
      else if (scrolling && message.requestId) this.results.editState(id, { editResponseId: message.requestId });
      this.onStatus();
    }
  }
  dispose() { for (const id of this.contexts.keys()) this.forget(id); }
}

module.exports = { TableEditor };
