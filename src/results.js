'use strict';
const crypto = require('node:crypto');
const { VIEW: SAVED_TABLE } = require('./db/restored-tables');
const path = require('node:path');
const { spreadsheetText } = require('./sql');
const { words } = require('./db/sql-lexis');
const { createResultExport } = require('./db/result-export');
const { createResultExtract, listExtractors, resultColumns } = require('./db/result-extract');
const { SETTING: csvFormatsSetting, formatsOf } = require('./db/csv-formats');
const { runsAgain } = require('./db/run-again');
const { quoteName } = require('./db/grid-statements');
const { documentationSize } = require('./documentation-tabs');
const { createResultLayouts, resultTableKey } = require('./db/result-layouts');
const { createResultFilters, filterName } = require('./db/result-filters');
const { createResultSorts, sortPresetName } = require('./db/result-sorts');
const { analyzeResult, binaryColumns, numericColumns, integerColumns, temporalColumns } = require('./db/result-analysis');
const { cellLink } = require('./cell-link');
const { readerOf } = require('./db/data-transfer');
const { compareCells, pickCellFile } = require('./cell-files');
const { formatSample, gridFormats } = require('./db/grid-formats');
const { mapResult, mapColumns } = require('./db/result-map');
const { compareDatasets: compareCaptures, selectDatasetChanges } = require('./db/dataset-comparison');
const { createDatabaseOutput } = require('./db/database-output');
const { flameSegments, planDiagramHtml } = require('./db/explain-plan-graphics');
const { validateQuery } = require('./db/sql-policy');
// Results of so many cells and characters go to a page with every state; larger ones only once.
const WHOLE_EACH_TIME = 20000, TEXT_EACH_TIME = 1000000, largeRows = new WeakMap();
function isLarge(rows) {
  if (!largeRows.has(rows)) {
    let characters = 0;
    const isMany = rows.length * (rows[0]?.length ?? 0) > WHOLE_EACH_TIME;
    if (!isMany) for (const row of rows) for (const value of row) if (typeof value === 'string') characters += value.length;
    largeRows.set(rows, isMany || characters > TEXT_EACH_TIME);
  }
  return largeRows.get(rows);
}
const tabActions = new Set(['closeResult', 'renameResult', 'setResultPin']);
const isPageSize = size => Number.isInteger(size) && size >= 1 && size <= 2147483647;
/** The most rows one reading of a result brings, as the service that read it tells. The one of MySQL and MariaDB does not. */
const mostRowsOf = result => result?.mostRows ?? 5000;
/** What the setting may hold: 0 is All. */
// The result tabs of all consoles together.
const mostResults = 40;
const isDefaultPageSize = size => size === 0 || isPageSize(size);
const tsvField = value => spreadsheetText(value).replace(/[\t\r\n]/gu, ' ');
function sqlClientId(uri, sessionId) {
  const key = sessionId ? sessionId + '\0' + uri : uri;
  return crypto.createHash('sha256').update(String(key)).digest('hex').slice(0, 16);
}
/** The table all rows of a query come from, as main.box: the name of its result tab. */
function singleTable(result, sql) {
  const fields = result?.columns?.length ? result.fields ?? [] : [];
  // A column that is an expression belongs to no table, and then the result has none either.
  const tables = new Set((fields.every(field => field.originalTable || field.table) ? fields : [])
    .map(field => [field.schema, field.originalTable || field.table].filter(Boolean).join('.')));
  const found = tables.size === 1 ? words(sql, 'mysql') : [];
  return found.filter(item => item.word === 'FROM').length === 1 && !found.some(item => item.word === 'JOIN') ? [...tables][0].slice(0, 100) : undefined;
}
const NAME = '(?:"(?:[^"]|"")*"|`(?:[^`]|``)*`|\\[(?:[^\\]]|\\]\\])*\\]|[^\\s.;"`\\[\\]]+)', FROM = new RegExp(`\\bfrom\\s+(${NAME}(?:\\s*\\.\\s*${NAME})*)`, 'iu');
/** The place of an open table in its data source, as the path below the editor names it. */
function tablePath({ sql, sourceLabel, tableName, tableSchema, tableKind }) {
  return ['Database', sourceLabel, schemaOfTable({ sql, tableSchema }), /view/iu.test(tableKind) ? 'views' : 'tables', tableName].filter(Boolean);
}
function schemaOfTable({ sql, tableSchema }) {
  const names = [...(FROM.exec(sql)?.[1] ?? '').matchAll(new RegExp(NAME, 'gu'))].map(([name]) => /^["`[]/u.test(name) ? name.slice(1, -1).replace(/(["`\]])\1/gu, '$1') : name);
  return names.at(-2) ?? tableSchema;
}
function outputClientLabel(queryEditor, table, source) {
  if (typeof table === 'string' && table) return table.slice(0, 100);
  if (typeof queryEditor?.uri === 'string') {
    try {
      const uri = new URL(queryEditor.uri);
      return decodeURIComponent(path.posix.basename(uri.pathname) || uri.pathname || uri.href).slice(0, 100);
    } catch { /* Keep the source label for an unrecognized URI. */ }
  }
  return String(source || 'SQL console').split(' · ')[0].slice(0, 100);
}
function resultName(value) {
  if (typeof value !== 'string' || value.length > 80 || /[\x00-\x1f\x7f]/.test(value)) {
    throw Error('Enter a result name of at most 80 characters without line breaks or control characters.');
  }
  return value.trim();
}
// The aggregates of a grid's selected cells, and the grid that reported to the status bar last.
const aggregators = new Set(['AVG', 'COEFFICIENT_OF_VARIATION', 'COLS', 'COUNT', 'COUNT_NUMS', 'MAX', 'MEDIAN', 'MIN', 'ROWS', 'SUM']);
let statusGrid;

// The number of the first row on hand, as the page counts them: another page of a query begins at result.startRow.
const firstRowNumber = ({ browse, startRow }) => browse ? (browse.window?.firstPage ?? browse.page ?? 0) * (browse.pageSize || 0) + 1 : startRow > 1 ? startRow : 1;

class ResultsView {
  constructor(vscode, context, { resultPaged, leaveGridChanges, canOpenDefinition, openDefinition, tableTransaction, editAction, relatedAction, relatedReturn, datasetAction, resultClosed, tablePanelClosed, focusQueryEditor, canFocusQueryEditor, clientSessions, querySessionForEditor,
    revealObject, openObjectDefinition, streamImportAction, compareData, exportGrid, copyGrid, sourceIdOf } = {}) {
    this.vscode = vscode; this.context = context; this.history = []; this.view = null; this.panelView = null;
    this.windowView = null; this.windowToken = crypto.randomBytes(32).toString('hex');
    this.retiredWindowViews = new Map();
    this.inlineView = null; this.inlineViews = new Map(); this.inlineVisible = false; this.sequence = 0;
    this.inlineToken = crypto.randomBytes(32).toString('hex');
    Object.assign(this, { canOpenDefinition, openDefinition, tableTransaction });
    this.editAction = editAction; this.resultPaged = resultPaged; this.leaveGridChanges = leaveGridChanges; this.relatedAction = relatedAction; this.relatedReturn = relatedReturn; this.resultClosed = resultClosed;
    this.tablePanelClosed = tablePanelClosed;
    this.tablePanels = new Map();
    this.queryPanels = new Map();
    this.retiredQueryPanels = new Map();
    this.retiredTablePanels = new Map();
    this.externalTableLoads = new Map();
    this.datasetAction = datasetAction; Object.assign(this, { compareData, exportGrid, copyGrid, sourceIdOf });
    this.comparisons = new WeakMap();
    this.queryEditors = new WeakMap();
    this.queryCancellations = new WeakMap();
    this.pageFetchers = new WeakMap();
    this.idleWaiters = [];
    this.givenRows = new WeakMap();
    this.rowsGiven = 0;
    this.objectCatalogs = new WeakMap();
    this.revealObject = revealObject;
    this.openObjectDefinition = openObjectDefinition;
    this.streamImportAction = streamImportAction;
    this.focusQueryEditor = focusQueryEditor;
    this.canFocusQueryEditor = canFocusQueryEditor;
    this.querySessionForEditor = querySessionForEditor; this.clientSessions = clientSessions; this.editorSql = new WeakMap(); this.replacedTabs = new WeakMap(); this.runs = new WeakMap();
    this.selectedResultId = undefined;
    this.databaseOutput = createDatabaseOutput();
    this.queryPlans = [];
    this.queryPlanDiagrams = new Map();
    this.activeClientId = undefined;
    this.outputClient = undefined;
    this.forceOutputClient = false;
    this.viewGeneration = 0;
    this.viewReady = false;
    this.focusRequested = false;
    this.resultSequence = 0;
    const savedFileLocations = context.workspaceState?.get?.('rocketbrain.database.fileResultsLocations', []);
    this.fileResultsLocations = new Map(Array.isArray(savedFileLocations) ? savedFileLocations.filter(entry =>
      Array.isArray(entry) && typeof entry[0] === 'string' && Boolean(entry[0]) && entry[0].length <= 2048 &&
      typeof entry[1] === 'boolean').slice(-200) : []);
    this.layouts = createResultLayouts(context.workspaceState);
    this.filters = createResultFilters(context.workspaceState);
    this.sorts = createResultSorts(context.workspaceState);
    this.layoutKeys = new WeakMap();
    const activeEditorChanged = vscode.window?.onDidChangeActiveTextEditor?.(editor => this.followQueryEditor(editor));
    if (activeEditorChanged) context.subscriptions.push(activeEditorChanged);
    const sqlChanged = vscode.workspace?.onDidChangeTextDocument?.(event => {
      const uri = event.document?.uri?.toString?.();
      if (!uri || !Array.isArray(event.contentChanges)) return;
      for (const record of this.history) {
        const owner = this.queryEditors.get(record);
        if (owner?.uri !== uri || !Number.isSafeInteger(owner.afterLineNumber)) continue;
        const oldLine = owner.afterLineNumber;
        const shift = event.contentChanges.reduce((count, change) =>
          change.range.end.line + 1 <= oldLine ? count + (change.text.match(/\n/g) || []).length -
            (change.range.end.line - change.range.start.line) : count, 0);
        owner.afterLineNumber = Math.max(1, oldLine + shift);
      }
    });
    if (sqlChanged) context.subscriptions.push(sqlChanged);
    const outputSettingChanged = vscode.workspace?.onDidChangeConfiguration?.(event => {
      if (event.affectsConfiguration?.('rocketbrain.database.showTimestampForQueryOutput') ||
        event.affectsConfiguration?.('rocketbrain.editor.consoleSoftWraps')) this.sendDatabaseOutput();
      if (event.affectsConfiguration?.('rocketbrain.database.showResultsIn')) this.onResultsLocationChanged();
      if (event.affectsConfiguration?.('rocketbrain.database.dataEditor') || event.affectsConfiguration?.(csvFormatsSetting)) this.send();
      if (['database.documentationPopupFirst', 'database.documentationFontSize', 'editor.documentationOnHover'].some(name => event.affectsConfiguration?.('rocketbrain.' + name))) this.sendDocumentationOptions();
      if (event.affectsConfiguration?.('rocketbrain.database.resultToolWindowViewMode')) {
        void this.onWindowModeChanged();
      }
    });
    if (outputSettingChanged) context.subscriptions.push(outputSettingChanged);
    const trustGranted = vscode.workspace?.onDidGrantWorkspaceTrust?.(() => this.send());
    if (trustGranted) context.subscriptions.push(trustGranted);
    const inlineCommand = vscode.commands?.registerCommand?.('rocketbrain.results.inlineMessage', async envelope => {
      if (envelope?.token !== this.inlineToken) return;
      const inlineView = Number.isSafeInteger(envelope.resultId) ? this.inlineViews.get(envelope.resultId) : this.inlineView;
      if (!inlineView) return;
      const message = envelope.message;
      for (const listener of inlineView.inlineListeners || []) await listener(message);
    });
    if (inlineCommand) context.subscriptions.push(inlineCommand);
    const windowCommand = vscode.commands?.registerCommand?.('rocketbrain.results.windowMessage', async envelope => {
      const view = envelope?.token === this.windowToken ? this.windowView : this.retiredWindowViews.get(envelope?.token);
      if (!view) return;
      for (const listener of view.windowListeners) await listener(envelope.message);
    });
    if (windowCommand) context.subscriptions.push(windowCommand);
    const windowClosed = vscode.commands?.registerCommand?.('rocketbrain.results.windowClosed', token => {
      this.onWindowClosed(token);
    });
    if (windowClosed) context.subscriptions.push(windowClosed);
    // Settings shows what a pattern of numbers or dates gives, and does not save one of dates that cannot be read.
    const sampleCommand = vscode.commands?.registerCommand?.('rocketbrain.results.formatSample', request => formatSample(request));
    if (sampleCommand) context.subscriptions.push(sampleCommand);
  }
  windowMode() {
    return this.vscode.workspace?.getConfiguration?.('rocketbrain.database')
      ?.get?.('resultToolWindowViewMode', 'dock-pinned') === 'window';
  }
  // The choices of the Documentation tool window, for the popup of the grid's values (docs/desktop-04530-documentation-options.md).
  documentationOptions() {
    const config = this.vscode.workspace?.getConfiguration?.('rocketbrain.database');
    return { popupFirst: config?.get?.('documentationPopupFirst', true) !== false,
      onHover: this.vscode.workspace?.getConfiguration?.('rocketbrain.editor')?.get?.('documentationOnHover', true) !== false,
      fontSize: documentationSize(config?.get?.('documentationFontSize', 13)) };
  }
  // An open popup keeps its cells: the pages hear only the choices.
  sendDocumentationOptions(change) {
    const message = { type: 'documentationOptions', documentation: { ...this.documentationOptions(), ...change } };
    const views = new Set([this.view, this.panelView, this.windowView, ...this.inlineViews.values(), ...[...this.tablePanels.values(), ...this.queryPanels.values()].map(entry => entry.panel)]);
    for (const view of views) view?.webview?.postMessage?.(message);
  }
  dataEditorPreferences() {
    const config = this.vscode.workspace?.getConfiguration?.('rocketbrain.database');
    const requestedHistory = config?.get?.('dataEditor.filterHistorySize', 10);
    const requestedPagination = config?.get?.('dataEditor.paginationPosition', 'gridBottom');
    const requestedPageSize = config?.get?.('dataEditor.pageSize', 500);
    const requestedFamily = config?.get?.('dataEditor.fontFamily', '');
    const requestedFontSize = config?.get?.('dataEditor.fontSize', 13);
    const requestedLineHeight = config?.get?.('dataEditor.lineHeight', 1.2);
    return {
      documentation: this.documentationOptions(),
      // Appearance & Behavior > Data Editor and Viewer: the grid font, shaded rows and how true and false are shown.
      customFont: config?.get?.('dataEditor.customFont', false) === true,
      fontFamily: typeof requestedFamily === 'string' ? requestedFamily.trim().slice(0, 200) : '',
      fontSize: Number.isFinite(requestedFontSize) && requestedFontSize >= 6 && requestedFontSize <= 72 ? requestedFontSize : 13,
      lineHeight: Number.isFinite(requestedLineHeight) && requestedLineHeight >= 0.6 && requestedLineHeight <= 3 ? requestedLineHeight : 1.2,
      alternateRowColors: config?.get?.('dataEditor.alternateRowColors', false) === true,
      booleanDisplay: config?.get?.('dataEditor.booleanDisplay', 'text') === 'checkboxes' ? 'checkboxes' : 'text',
      csvFormats: formatsOf(this.vscode).map(({ id, name }) => [id, name]),
      formats: gridFormats((name, usual) => config?.get?.('dataEditor.' + name, usual) ?? usual),
      transposeTables: ['oneRow', 'always'].find(value => value === config?.get?.('dataEditor.transposeTables', 'never')) ?? 'never',
      pageSize: isDefaultPageSize(requestedPageSize) ? requestedPageSize : 500,
      filterHistorySize: Number.isInteger(requestedHistory) && requestedHistory >= 0 && requestedHistory <= 100
        ? requestedHistory : 10,
      localFilterByDefault: config?.get?.('dataEditor.localFilterByDefault', true) !== false,
      sortViaOrderBy: config?.get?.('dataEditor.sortViaOrderBy', true) !== false,
      submitChangesImmediately: config?.get?.('dataEditor.submitChangesImmediately', false) === true,
      joinDmlPreview: config?.get?.('dataEditor.joinDmlPreview', true) !== false,
      immediateCompletion: config?.get?.('dataEditor.immediateCompletion', true) !== false,
      addColumnsByClick: config?.get?.('dataEditor.addColumnsToSorting', 'altClick') === 'click',
      detectBinary: { text: config?.get?.('dataEditor.detectBinaryText', true) !== false, uuid: config?.get?.('dataEditor.detectBinaryUuid', true) !== false },
      links: { https: config?.get?.('dataEditor.openHttpsLinks', false) === true, http: config?.get?.('dataEditor.openHttpLinks', false) === true,
        file: config?.get?.('dataEditor.openFileLinks', false) === true, assumeHttp: config?.get?.('dataEditor.assumeHttp', false) === true },
      inEditorPagingByDefault: config?.get?.('dataEditor.inEditorPagingByDefault', false) === true,
      showQuickActionsPopupToolbar: config?.get?.('dataEditor.showQuickActionsPopupToolbar', true) !== false,
      customizeQuickActionsPopupToolbar: config?.get?.('dataEditor.customizeQuickActionsPopupToolbar', true) !== false,
      quickActionRelatedRows: config?.get?.('dataEditor.quickActionRelatedRows', true) !== false,
      quickActionOpenUrl: config?.get?.('dataEditor.quickActionOpenUrl', true) !== false,
      quickActionOpenFile: config?.get?.('dataEditor.quickActionOpenFile', true) !== false,
      paginationPosition: ['gridBottom', 'gridBottomLeft', 'gridBottomRight', 'toolbar'].includes(requestedPagination)
        ? requestedPagination : 'gridBottom'
    };
  }
  moveFocusToWindowAfterQuery() {
    return this.vscode.workspace?.getConfiguration?.('rocketbrain.database')
      ?.get?.('moveFocusToToolWindowInWindowMode', false) === true;
  }
  defaultResultsView() {
    return this.windowMode() && this.windowView ? this.windowView : this.panelView;
  }
  selectDefaultResultsView() {
    this.view = this.defaultResultsView();
    this.viewReady = this.view === this.windowView ? Boolean(this.windowView?.windowReady)
      : Boolean(this.panelViewReady);
  }
  canOpenResultsWindow() {
    return !this.history.some(record => record.surface !== 'table' &&
      (record.editBusy || record.hasDraft && (!record.localDraft || record.localDraftUnavailable)));
  }
  async openResultsWindow({ focus = true } = {}) {
    if (!this.windowMode() || this.resultsLocation() === 'editor' || !this.context.extensionUri ||
        !this.canOpenResultsWindow()) return false;
    const response = await this.vscode.commands?.executeCommand?.('rocketbrain.desktop.resultsWindow.open', {
      extensionRoot: this.context.extensionUri.toString(), token: this.windowToken, focus });
    if (!response || typeof response.script !== 'string' || typeof response.style !== 'string') return false;
    if (!this.windowView) {
      const windowListeners = new Set();
      const host = this;
      const webview = {
        cspSource: response.cspSource,
        options: {},
        asWebviewUri(uri) { return uri.path?.endsWith('/results.js') ? response.script : response.style; },
        set html(value) { void host.vscode.commands.executeCommand('rocketbrain.desktop.resultsWindow.setHtml',
          { token: host.windowToken, html: value }); },
        postMessage(message) { return host.vscode.commands.executeCommand('rocketbrain.desktop.resultsWindow.postMessage',
          { token: host.windowToken, message }); },
        onDidReceiveMessage(listener) { windowListeners.add(listener); return { dispose: () => windowListeners.delete(listener) }; },
      };
      this.windowView = { webview, windowListeners, visible: true,
        show() { void host.vscode.commands.executeCommand('rocketbrain.desktop.resultsWindow.focus', host.windowToken); },
        onDidDispose() { return { dispose() {} }; } };
      this.bindWebviewMessages(this.windowView);
      this.buildWebview(this.windowView);
    }
    this.view = this.windowView;
    this.viewReady = Boolean(this.windowView.windowReady);
    this.send();
    return true;
  }
  onWindowClosed(token) {
    if (token !== this.windowToken || !this.windowView) return;
    this.retiredWindowViews.set(token, this.windowView);
    while (this.retiredWindowViews.size > 4) this.retiredWindowViews.delete(this.retiredWindowViews.keys().next().value);
    this.windowToken = crypto.randomBytes(32).toString('hex');
    for (const record of this.history) {
      const draft = record.localDraft;
      if (record.surface !== 'table' && draft &&
          (draft.updates?.length || draft.deletes?.length || draft.inserts?.length)) {
        record.hasDraft = true;
        record.draftCount = (draft.updates?.length || 0) + (draft.deletes?.length || 0) + (draft.inserts?.length || 0);
        record.draftRevision = Math.max(record.draftRevision || 0, draft.revision || 0);
        record.draftRecoveryPending = true;
      }
    }
    this.windowView = null;
    if (this.view !== this.inlineView) {
      this.selectDefaultResultsView();
    }
    this.send();
  }
  async closeResultsWindow() {
    if (!this.windowView) return false;
    return this.vscode.commands.executeCommand('rocketbrain.desktop.resultsWindow.close', this.windowToken);
  }
  async onWindowModeChanged() {
    if (!this.windowMode() || this.resultsLocation() === 'editor') await this.closeResultsWindow();
  }
  globalResultsLocation() {
    // Asked at each letter of a console. Without a scope the read costs a line in the log, as the setting is one of a file.
    const location = this.vscode.workspace?.getConfiguration?.('rocketbrain.database', null)?.get?.('showResultsIn', 'databaseOutput');
    if (this.lastLocation === undefined) this.lastLocation = location;
    return location;
  }
  resultsLocation(uri = this.vscode.window?.activeTextEditor?.document?.uri?.toString?.()) {
    const global = this.globalResultsLocation();
    const override = this.fileResultsLocations.get(uri);
    return override === true ? 'editor' : override === false && global === 'editor' ? 'databaseOutput' : global;
  }
  async setInEditorForFile(uri, enabled) {
    if (typeof uri !== 'string' || !uri || uri.length > 2048 || typeof enabled !== 'boolean') {
      throw Error('Open a SQL file before changing its result location.');
    }
    if ((this.resultsLocation(uri) === 'editor') === enabled) return;
    if (this.history.some(record => record.surface !== 'table' && this.queryEditors.get(record)?.uri === uri &&
        this.protectedResult(record))) {
      throw Error('Submit or discard the pending result changes in this SQL file before changing its result location.');
    }
    if (enabled && this.panelView && this.history.some(record => {
      if (record.surface === 'table' || !this.protectedResult(record)) return false;
      const owner = this.queryEditors.get(record);
      return !owner?.uri || !this.inlineViews.has(record.id) || this.resultsLocation(owner.uri) !== 'editor';
    })) {
      throw Error('Submit or discard pending result changes in the tool window before enabling in-editor results.');
    }
    const next = new Map(this.fileResultsLocations);
    if (enabled === (this.globalResultsLocation() === 'editor')) next.delete(uri);
    else next.set(uri, enabled);
    while (next.size > 200) next.delete(next.keys().next().value);
    await this.context.workspaceState?.update?.('rocketbrain.database.fileResultsLocations', [...next]);
    this.fileResultsLocations = next;
    this.followQueryEditor(this.vscode.window?.activeTextEditor);
    this.send();
  }
  hasProtectedQueryResult() {
    return this.history.some(record => record.surface !== 'table' && this.protectedResult(record));
  }
  canChangeLocation(location) {
    return ['editor', 'services', 'databaseOutput'].includes(location) &&
      (location === this.globalResultsLocation() || !this.hasProtectedQueryResult());
  }
  onResultsLocationChanged() {
    const location = this.globalResultsLocation();
    if (location !== this.lastLocation && this.hasProtectedQueryResult()) {
      const previous = this.lastLocation;
      void this.vscode.workspace?.getConfiguration?.('rocketbrain.database')?.update?.('showResultsIn', previous);
      return;
    }
    this.lastLocation = location;
    if (location === 'editor') void this.closeResultsWindow();
    this.followQueryEditor(this.vscode.window?.activeTextEditor);
    this.send();
  }
  async openInline(queryEditor, resultId) {
    if (!queryEditor?.uri || this.resultsLocation(queryEditor.uri) !== 'editor' ||
        !Number.isSafeInteger(queryEditor.afterLineNumber) || !this.context.extensionUri) return false;
    const record = Number.isSafeInteger(resultId) ? this.history.find(item => item.id === resultId) :
      this.history.findLast(item => this.queryEditors.get(item) === queryEditor ||
        this.queryEditors.get(item)?.uri === queryEditor.uri &&
        this.queryEditors.get(item)?.afterLineNumber === queryEditor.afterLineNumber);
    if (!record || record.surface === 'table' || this.queryEditors.get(record)?.uri !== queryEditor.uri) return false;
    const activeEditor = this.vscode.window?.activeTextEditor;
    const activeUri = activeEditor?.document?.uri?.toString?.();
    const activeSession = activeEditor && this.querySessionForEditor?.(activeEditor);
    if (activeUri && activeUri !== queryEditor.uri ||
        activeSession !== undefined && record.sessionId !== activeSession) return false;
    // An unanchored query can have opened the ordinary results panel first. Its
    // private webview draft map cannot be transferred into a newly created inline webview.
    if (!this.inlineViews.size && this.panelView && this.view === this.panelView &&
        this.history.some(item => this.protectedResult(item) &&
          (item !== record || item.state !== 'running' || item.hasDraft || item.editBusy))) return false;
    let response;
    try {
      response = await this.vscode.commands.executeCommand('rocketbrain.desktop.inlineResults.open', {
        uri: queryEditor.uri, afterLineNumber: queryEditor.afterLineNumber, resultId: record.id,
        extensionRoot: this.context.extensionUri.toString(), token: this.inlineToken
      });
    } catch { return false; }
    if (!response || typeof response.script !== 'string' || typeof response.style !== 'string') return false;
    if (this.vscode.window?.activeTextEditor?.document?.uri?.toString?.() !== activeUri) {
      await this.vscode.commands.executeCommand('rocketbrain.desktop.inlineResults.hide', record.id);
      if (!this.inlineViews.has(record.id)) await this.vscode.commands.executeCommand('rocketbrain.desktop.inlineResults.dispose', record.id);
      return false;
    }
    let inlineView = this.inlineViews.get(record.id);
    if (!inlineView) {
      const inlineListeners = new Set();
      const host = this;
      const webview = {
        cspSource: response.cspSource,
        options: {},
        asWebviewUri(uri) { return uri.path?.endsWith('/results.js') ? response.script : response.style; },
        set html(value) { void host.vscode.commands.executeCommand('rocketbrain.desktop.inlineResults.setHtml', { resultId: record.id, html: value }); },
        postMessage(message) { return host.vscode.commands.executeCommand('rocketbrain.desktop.inlineResults.postMessage', { resultId: record.id, message }); },
        onDidReceiveMessage(listener) {
          inlineListeners.add(listener);
          return { dispose: () => inlineListeners.delete(listener) };
        },
      };
      inlineView = { webview, inlineResultId: record.id, inlineListeners, inlineReady: false,
        inlineVisible: true, get visible() { return this.inlineVisible; },
        show() { void host.vscode.commands.executeCommand('rocketbrain.desktop.inlineResults.focus', record.id); },
        onDidDispose() { return { dispose() {} }; } };
      this.inlineViews.set(record.id, inlineView);
      this.inlineView = inlineView;
      this.view = inlineView;
      this.viewGeneration++;
      this.viewReady = false;
      this.bindWebviewMessages(inlineView);
      this.buildWebview(inlineView, 'inline');
    }
    inlineView.inlineVisible = true;
    this.inlineVisible = true;
    this.inlineView = inlineView;
    this.view = inlineView;
    this.selectedResultId = record.id;
    this.viewReady = Boolean(inlineView.inlineReady);
    this.send();
    return true;
  }
  disposeInlineView(resultId) {
    const view = this.inlineViews.get(resultId);
    if (!view) return false;
    view.inlineVisible = false;
    view.inlineMessageSubscription?.dispose();
    const subscriptionIndex = this.context.subscriptions.indexOf(view.inlineMessageSubscription);
    if (subscriptionIndex >= 0) this.context.subscriptions.splice(subscriptionIndex, 1);
    this.inlineViews.delete(resultId);
    void this.vscode.commands?.executeCommand?.('rocketbrain.desktop.inlineResults.dispose', resultId);
    if (this.inlineView === view) {
      this.inlineView = null;
      this.inlineVisible = false;
      this.selectDefaultResultsView();
    }
    return true;
  }
  buildWebview(view, surface = 'output', toolWindowHeader = false, liveTable = false) {
    const v = this.vscode, root = v.Uri.joinPath(this.context.extensionUri, 'dist');
    view.webview.options = { enableScripts: true, localResourceRoots: [root] };
    const nonce = crypto.randomBytes(18).toString('base64');
    const script = view.webview.asWebviewUri(v.Uri.joinPath(root, 'results.js'));
    const style = view.webview.asWebviewUri(v.Uri.joinPath(root, 'results.css'));
    view.webview.html = `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${view.webview.cspSource}; script-src 'nonce-${nonce}';"><link rel="stylesheet" href="${style}"><title>${surface === 'table' || liveTable ? 'Table Data' : 'Query Results'}</title></head><body data-result-surface="${surface}"${liveTable ? ' data-live-table="true"' : ''} data-tool-window-header="${toolWindowHeader}" data-result-object-definition="${Boolean(this.openObjectDefinition)}" data-data-extractor="${this.dataExtractor()}" data-aggregator="${this.aggregator()}" data-skipped-columns="${Object.entries(this.skippedColumns()).filter(([, on]) => on).map(([name]) => name).join(' ')}" data-desktop="${Boolean(this.revealObject)}" data-side-place="${this.sidePanel().place}" data-side-off="${this.sidePanel().off.join(' ')}" data-stream-import="${Boolean(this.streamImportAction)}">
<div id="database-output-tabs" role="group" aria-label="Database Output tabs"><button id="database-output-show-output" type="button" aria-controls="database-output" aria-pressed="false" aria-keyshortcuts="Alt+8">Output</button><button id="database-output-show-results" type="button" aria-controls="result-content" aria-pressed="true">Result</button><button id="database-output-show-plan" type="button" aria-controls="database-query-plan" aria-pressed="false" disabled>Query Plan</button><span class="spacer"></span><label for="database-output-client">Session client</label><select id="database-output-client" aria-label="Session client"><option value="active">Active editor</option><option value="all">All clients</option></select></div>
<section id="database-output" aria-label="Database execution output" tabindex="-1" hidden><div id="database-output-controls"><button id="database-output-clear" type="button" disabled>Clear Output</button></div><p id="database-output-empty">Run SQL to see its execution output here.</p><ol id="database-output-log" tabindex="0" aria-label="SQL execution log"></ol></section>
<section id="database-query-plan" aria-label="Database query plan" tabindex="-1" hidden>
  <div id="database-plan-heading"><span id="database-plan-title"></span></div>
  <div id="database-plan-workspace">
    <nav id="database-plan-controls" aria-label="Query Plan toolbar"><button id="database-plan-copy" type="button" disabled>Copy Original Query Plan</button><button id="database-plan-raw-toggle" type="button" aria-pressed="false" disabled>Raw</button><button id="database-plan-diagram" type="button" aria-keyshortcuts="Control+Alt+Shift+U" disabled>Show Diagram…</button><button id="database-plan-flame-toggle" type="button" aria-haspopup="menu" aria-expanded="false" disabled>Flame Graph</button><div id="database-plan-flame-menu" role="menu" aria-label="Flame Graph options" hidden><button type="button" role="menuitem" data-plan-flame="total">Total Cost</button><button type="button" role="menuitem" data-plan-flame="startup">Startup Cost</button></div></nav>
    <div id="database-plan-main">
      <p id="database-plan-empty">Run Explain Plan or Explain Analyse to view a query plan.</p>
      <div id="database-plan-operations" hidden>
        <div id="database-plan-table" role="treegrid" aria-label="Query plan operators">
          <div class="database-plan-table-header" role="row"><span role="columnheader">Operation</span><span role="columnheader">Params</span><span role="columnheader">Rows</span><span role="columnheader">Actual Rows</span><span role="columnheader">Raw Desc</span></div>
          <ol id="database-plan-tree" role="rowgroup"></ol>
        </div>
        <aside id="database-plan-details" aria-label="Operator details"></aside>
      </div>
      <div id="database-plan-raw" aria-label="Raw query plan" hidden></div><div id="database-plan-flame" role="img" aria-label="Query plan flame graph" hidden></div>
    </div>
  </div>
  <nav id="database-plan-inner-tabs" role="tablist" aria-label="Query Plan views" hidden></nav>
</section>
<header id="result-toolbar"><div class="brand">${surface === 'table' ? 'TABLE DATA' : 'QUERY RESULTS'}</div><div id="source">Offline demo · SQLite</div><span class="spacer"></span><label for="result-view">View</label><select id="result-view" disabled><option value="grid">Grid</option><option value="record">Record</option><option value="tree">Tree</option><option value="text">Text</option><option value="transpose">Transpose</option><option value="chart">Chart</option><option value="map" disabled>Map</option></select><button id="copy" disabled>Copy TSV</button><button id="export" type="button" aria-haspopup="dialog" disabled>Export Data…</button><button id="show-result-sql" type="button" aria-expanded="false" aria-haspopup="dialog" aria-controls="result-query-sql-popup" hidden disabled>SQL</button><button id="open-result-editor" type="button" hidden disabled>Open in Editor Tab</button><button id="pin-result" aria-pressed="false" disabled>Pin Result</button><button id="rename-result" disabled>Rename Result</button><button id="close-result">Close Result</button><button id="focus-query-editor" hidden>Focus Query Editor</button></header>
<nav id="tabs" role="tablist" aria-label="Query result history" tabindex="-1"></nav><section id="result-content" role="tabpanel" tabindex="0">
<dialog id="result-query-sql-popup" aria-label="Query that produced this result"><div class="result-query-sql-heading"><strong>SQL</strong><button id="result-query-sql-close" type="button" aria-label="Close query SQL">×</button></div><pre id="result-query-sql-text" tabindex="0"></pre><p id="result-query-sql-note" hidden>The captured query exceeds 4,000 characters. Open the source editor for the complete SQL.</p><div class="result-query-sql-actions"><button id="result-query-sql-run" type="button">Run Query Again</button><button id="result-query-sql-copy" type="button">Copy Query</button><button id="result-query-sql-locate" type="button">Locate in Source</button></div></dialog>
<section id="result-sql" aria-label="Captured query SQL" hidden tabindex="0"><pre id="result-sql-text"></pre></section>
<button id="return-source-row" type="button" hidden>Back to Source Row</button>
<section id="script-result-sets" aria-label="Captured results" hidden><label><span id="script-result-label">Statement result</span> <select id="script-result-selection"></select></label><button id="open-script-statement" type="button">Open Captured Statement</button></section>
<div id="message" role="status" aria-live="polite">Run SQL from the editor with Ctrl+Enter.</div>
<div id="table-load-error-actions" hidden>${liveTable ? '<button id="retry-table-load" type="button" aria-keyshortcuts="Control+F5">Load Data</button><span aria-hidden="true">Ctrl+F5</span>' : '<button id="retry-table-load" type="button">Retry Table Load</button>'}</div>
<div id="running-result-tools" hidden><button id="cancel-result-query" type="button" title="Ctrl+F2" aria-keyshortcuts="Control+F2">Cancel Query</button></div>
<section id="result-layout" aria-label="Result view options" hidden><div id="result-row-navigation" hidden><button id="result-row-previous">Previous Row</button><span id="result-row-status" role="status"></span><button id="result-row-next">Next Row</button></div><button id="result-local-filter-toggle" type="button" aria-pressed="false">Enable Local Filter</button><span id="result-local-filter-status" role="status"></span><button id="result-columns" type="button" aria-haspopup="dialog" aria-controls="result-column-picker" aria-expanded="false" aria-keyshortcuts="Control+F12">Manage Columns</button><div id="result-cell-tools" role="group" aria-label="Selected cell actions" hidden><button id="copy-cell" type="button" disabled>Copy Cell</button><button id="copy-row" type="button" title="Copy the captured row in query order, including hidden columns" disabled>Copy Row</button><button id="view-cell-record" type="button" disabled>View Record</button><button id="edit-selected-cell" type="button" hidden>Edit Cell</button></div></section>
<div id="result-cell-menu" role="menu" aria-label="Result cell actions" hidden></div>
<div id="result-local-filter-popup" role="dialog" aria-labelledby="result-local-filter-title" hidden><strong id="result-local-filter-title"></strong><label class="result-local-filter-search"><input id="result-local-filter-search" type="search" aria-label="Search loaded values" placeholder="Search" maxlength="256" autocomplete="off" spellcheck="false"></label><div class="result-local-filter-heading"><label><input id="result-local-filter-select-all" type="checkbox" aria-label="Select all visible values">Value</label><span>Count</span></div><div id="result-local-filter-values" role="group" aria-label="Loaded values"></div><div id="result-local-filter-summary" role="status" aria-live="polite"></div></div>
<div id="result-header-menu" role="menu" aria-label="Column header actions" hidden></div>
<dialog id="result-column-picker" aria-label="Manage Columns"><div class="result-column-heading"><strong>Manage Columns</strong><button id="result-column-cancel" type="button" aria-label="Close Manage Columns">×</button></div><label for="result-column-search">Search columns</label><input id="result-column-search" type="search" autocomplete="off" spellcheck="false"><div class="result-column-bulk"><button id="result-column-show-matching" type="button">Show Matching</button><button id="result-column-hide-matching" type="button">Hide Matching</button></div><div id="result-column-list" role="listbox" aria-label="Columns"></div><div id="result-column-context-menu" role="menu" aria-label="Column actions" hidden></div><div class="result-dialog-actions"><button id="result-column-restore-order" type="button">Restore Original Column Order</button><button id="result-column-fit" type="button">Fit Columns to Window</button><button id="result-column-reset" type="button">Reset Columns Width</button></div></dialog>
<dialog id="result-row-picker" aria-label="Go to Row"><form id="result-row-form"><strong>Go to Row</strong><label for="result-row-choice">Row [:column]:</label><input id="result-row-choice" type="text" autocomplete="off"><div class="result-dialog-actions"><button type="submit">OK</button><button id="result-row-cancel" type="button">Cancel</button></div></form></dialog>

<section id="browse-tools" aria-label="Server table browsing" hidden><nav id="browse-pagination" class="browse-navigation" aria-label="Grid pagination" hidden><button id="page-previous" type="button">Previous Page</button><span id="page-label" role="status"></span><button id="page-next" type="button">Next Page</button><label id="continuous-scroll-choice" hidden><input id="continuous-scroll" type="checkbox"> Continuous scroll</label><label>Rows <select id="page-size" aria-label="Rows per page"><option>10</option><option>25</option><option>50</option><option>100</option><option>200</option><option>250</option><option selected>500</option><option>1000</option></select></label></nav><button id="browse-options" type="button" aria-expanded="false">Sort and Filter</button><form id="browse-form" hidden><div><strong>Sort columns</strong><div id="sort-rules"></div><button id="add-sort" type="button">Add Sort</button></div><div id="sort-presets" class="browse-actions" hidden><label>Saved sort <select id="saved-sort" aria-label="Saved sort"></select></label><button id="load-sort" type="button">Load Sort</button><button id="save-sort" type="button">Save Applied Sort</button><button id="remove-sort" type="button">Remove Saved Sort</button></div><div id="filter-presets" class="browse-actions" hidden><label>Saved filter <select id="saved-filter" aria-label="Saved filter"></select></label><button id="load-filter" type="button">Load Filter</button><button id="save-filter" type="button">Save Applied Filters</button><button id="remove-filter" type="button">Remove Saved Filter</button></div><div id="column-search" class="browse-rule"><label>Search column <select id="browse-search-column"></select></label><input id="browse-search-text" aria-label="Column search value" type="text" autocomplete="off" spellcheck="false"><button id="browse-search-add" type="button">Add Search Rule</button></div><div><strong>Filters (top-level conditions all match)</strong><div id="filter-rules"></div><div class="browse-actions"><button id="add-filter" type="button">Add Filter</button><button id="add-filter-group" type="button">Add Filter Group</button></div></div><div class="browse-actions"><button id="apply-browse" type="submit">Apply Sort and Filters</button><button id="clear-browse" type="button">Clear Sort and Filters</button></div></form><div id="browse-status" role="status"></div></section>
<section id="edit-tools" aria-label="Data editor toolbar" hidden><button id="enable-edit">Enable Editing</button><button id="restore-browsing" title="Roll back this session and switch to read-only browsing. Commit first to keep submitted changes." hidden>Roll Back and Browse</button><label id="transaction-mode-label" for="transaction-mode" hidden>Tx:</label><select id="transaction-mode" aria-label="Transaction mode" hidden><option value="auto">Auto</option><option value="manual">Manual</option></select><button id="submit-changes" type="button" aria-keyshortcuts="Control+Enter">Submit</button><button id="review" type="button">Preview Pending Changes</button><button id="revert-selected" type="button" aria-keyshortcuts="Control+Alt+Z">Revert Selected</button><button id="submit-commit" type="button" aria-keyshortcuts="Control+Alt+Shift+Enter">Submit and Commit</button><button id="commit" type="button">Commit</button><button id="rollback" type="button">Roll Back</button><button id="add-row">Add Row</button><button id="paste-cells">Paste Cells</button><button id="import-text">Import CSV/TSV</button><button id="import-file">Choose CSV/TSV File</button><button id="import-xlsx">Choose XLSX File</button><button id="import-stream" type="button" title="Import a large CSV, TSV or XLSX file with review and an explicit Commit">Import Large File…</button><button id="resume-draft" type="button" hidden>Resume Recovered Draft</button><button id="discard">Discard Draft</button><button id="reload">Reload</button><span id="draft-count"></span></section>
<div id="edit-status" role="status" aria-live="polite" hidden></div>
<section id="review-panel" role="dialog" aria-label="DML Preview" tabindex="-1" aria-keyshortcuts="Control+Enter Control+Alt+Shift+Enter" hidden><strong>DML Preview</strong><pre id="review-sql" tabindex="0"></pre><div class="result-dialog-actions"><button id="apply" type="button" aria-keyshortcuts="Control+Enter">Submit</button><button id="close-review" type="button">Cancel</button></div></section>
<form id="cell-editor" hidden><div class="cell-editor-heading"><label id="cell-label" for="cell-value">Value</label><button id="cell-sql-expression" type="button" aria-pressed="false" title="SQL Expression Mode">SQL Expression Mode</button></div><label id="cell-format-label">Format <select id="cell-format"></select></label><label><input id="cell-null" type="checkbox">SQL NULL</label><textarea id="cell-value" rows="5" autocomplete="off" spellcheck="false" aria-describedby="cell-hint cell-error"></textarea><div id="cell-expression-menu" role="menu" aria-label="Value Editor SQL expression actions" hidden></div><div id="cell-hint"></div><div id="cell-error" role="alert" hidden></div><button type="submit">Stage Cell</button><button id="cancel-cell" type="button">Cancel</button></form>
<dialog id="cell-value-dialog" aria-label="Value Editor"></dialog>
<section id="bulk-panel" aria-label="Bulk table changes" hidden><form id="bulk-form"><strong id="bulk-title">Paste cells</strong><label id="bulk-format-label">Format <select id="bulk-delimiter"><option value="tab">TSV (tabs)</option><option value="comma">CSV (commas)</option></select></label><label id="bulk-header-label"><input type="checkbox" id="bulk-header" checked>First row contains column headers</label><div id="bulk-anchor"><label>Start row <select id="bulk-row"></select></label><label>Start column <select id="bulk-column"></select></label><label><input type="checkbox" id="bulk-across-pages">Continue into following server pages</label></div><div id="xlsx-options" hidden><label>Worksheet <select id="xlsx-sheet" aria-label="XLSX worksheet"></select></label><label>Formulas <select id="xlsx-formulas"><option value="reject">Reject formula cells</option><option value="cached">Use stored cached results (may be stale)</option></select></label><label>Absent or blank cells <select id="xlsx-blanks"><option value="empty">Empty text</option><option value="null">SQL NULL</option></select></label><p>Formulas are never evaluated. Only stored values are imported. Explicit empty strings stay text. Numeric XML values retain their stored precision; formatting is not imported. Date styles convert with the workbook date system; fractions truncate to microseconds and hidden nonzero time is retained.</p></div><label id="bulk-text-label" for="bulk-text">Text data</label><textarea id="bulk-text" rows="6" spellcheck="false" placeholder="Paste CSV or TSV text here"></textarea><label id="bulk-null-label"><input id="bulk-null-enabled" type="checkbox">Use an unquoted token for SQL NULL</label><input id="bulk-null-token" value="\\N" aria-label="SQL NULL token" maxlength="100"><div id="bulk-mapping"></div><div id="bulk-summary" role="status"></div><button id="bulk-inspect" type="button">Inspect Input and Map Columns</button><button id="bulk-stage" type="submit">Stage Bulk Changes</button><button id="bulk-cancel" type="button">Close</button></form></section>
<section id="chart-tools" aria-label="Captured result analysis" hidden><label>Plot <select id="chart-shape"><option value="bar">Columns</option><option value="line">Line</option></select></label><label>Category <select id="chart-category"></select></label><label>Aggregate <select id="chart-operation"><option value="count">Count rows</option><option value="nonnull">Count non-NULL values</option><option value="values">Numeric values (one point per row)</option><option value="sum">Sum</option><option value="average">Average</option><option value="min">Minimum</option><option value="max">Maximum</option></select></label><label>Measure <select id="chart-measure"></select></label><button id="chart-export" disabled>Export Chart Data</button><div id="chart-status" role="status"></div></section>


<section id="result-find" aria-label="Find on Current Page" hidden><label for="result-find-input">Find on Current Page</label><input id="result-find-input" type="search" autocomplete="off" spellcheck="false" maxlength="256"><button id="result-find-previous" type="button">Previous Match</button><button id="result-find-next" type="button">Next Match</button><button id="result-find-close" type="button">Close Search</button><span id="result-find-status" role="status"></span></section>
<div id="grid" tabindex="0" aria-label="${surface === 'table' || liveTable ? 'Table data editor' : 'Database query results'}"></div>
<section id="grid-error" role="alert" hidden><span id="grid-error-text"></span><button id="grid-error-details" type="button">Details</button><button id="grid-error-focus" type="button" hidden></button><button id="grid-error-close" type="button" title="Close (Esc)" aria-label="Close">×</button></section>
<dialog id="query-error" aria-label="Query Error"><strong>Query Error</strong><textarea id="query-error-text" readonly spellcheck="false" aria-label="Query Error"></textarea><div class="result-dialog-actions"><button id="query-error-copy" type="button">Copy</button><button id="query-error-copy-close" type="button">Copy and Close</button><button id="query-error-close" type="button">Close</button></div></dialog></section><footer id="status">Ready</footer><script nonce="${nonce}" src="${script}"></script></body></html>`;
  }
  resolveWebviewView(view) {
    this.panelView = view;
    if ((this.resultsLocation() !== 'editor' || !this.inlineView) && !this.windowView) {
      this.view = view;
      this.viewGeneration++;
      this.viewReady = false;
    }
    this.panelViewReady = false;
    // The Database Output tool window draws its whole header row, as DataGrip does.
    this.buildWebview(view, 'output', true);
    this.bindWebviewMessages(view);
    view.onDidDispose(() => {
      if (this.panelView === view) { this.panelView = null; this.panelViewReady = false; }
      if (this.view === view) { this.view = null; this.viewReady = false; }
      this.focusRequested = false;
    });
    this.send();
  }
  bindWebviewMessages(view, tableId) {
    const v = this.vscode;
    const isTable = Number.isSafeInteger(tableId);
    const detachedId = view.detachedResultId;
    const isDetached = Number.isSafeInteger(detachedId);
    const tableEntry = () => this.tablePanels.get(tableId);
    const retiredTableSurface = () => isTable && this.retiredTablePanels.get(tableId)?.has(view);
    // A page that is closed while its grid has the focus says nothing more: its sum leaves the status bar with it.
    view.onDidDispose?.(() => {
      if (statusGrid !== view) return;
      statusGrid = undefined;
      void v.commands?.executeCommand?.('rocketbrain.desktop.gridStatus', undefined);
    });
    const tableStateSurface = () => isTable &&
      (tableEntry()?.panel === view || retiredTableSurface());
    const activeRecord = () => isTable ? this.history.find(item => item.id === tableId && !item.closing) :
      isDetached ? this.history.find(item => item.id === detachedId && !item.closing) : this.activeResult();
    const ownPage = () => !isTable || activeRecord()?.live === true;
    const liveSurface = () => isTable ? tableEntry()?.panel === view && tableEntry().ready && view.visible :
      isDetached ? this.queryPanels.get(detachedId)?.panel === view && this.queryPanels.get(detachedId).ready && view.visible :
      this.view === view && this.viewReady && view.visible;
    const liveOutputSurface = () => !isTable && (liveSurface() ||
      view === this.panelView && this.panelViewReady && view.visible);
    const messageSubscription = view.webview.onDidReceiveMessage(async msg => {
      try {
      if (!msg || typeof msg.type !== 'string' || Buffer.byteLength(JSON.stringify(msg), 'utf8') > (msg.type === 'copySelection' ? 4400000 : 1100000)) return;
      const inlineSurface = this.inlineViews.get(view.inlineResultId) === view;
      if (inlineSurface && Number.isSafeInteger(msg.id) && msg.id !== view.inlineResultId) return;
      if (msg.type === 'ready' || msg.type === 'rowsMissing') this.givenRows.delete(view.webview);
      if (msg.type === 'rowsMissing') {
        if (isTable) { if (tableEntry()?.panel === view) this.sendTablePanel(tableEntry()); }
        else if (isDetached) { if (this.queryPanels.get(detachedId)?.panel === view) this.sendQueryPanel(this.queryPanels.get(detachedId)); }
        else this.send();
        return;
      }
      if (msg.type === 'ready') {
        if (isTable) {
          const entry = tableEntry();
          if (entry?.panel !== view) return;
          entry.ready = true;
          this.sendTablePanel(entry);
          return;
        }
        if (isDetached) {
          const entry = this.queryPanels.get(detachedId);
          if (entry?.panel !== view) return;
          entry.ready = true;
          this.sendQueryPanel(entry);
          return;
        }
        if (inlineSurface) view.inlineReady = true;
        if (view === this.windowView) view.windowReady = true;
        if (view === this.panelView) this.panelViewReady = true;
        if (this.view !== view) {
          if (view === this.panelView) { this.sendDatabaseOutput(); this.sendQueryPlans(); this.send(); await this.postPanelFocus(); }
          if (inlineSurface) this.send();
          return;
        }
        this.viewReady = true;
        this.sendDatabaseOutput();
        this.sendQueryPlans();
        this.send();
        await this.postFocus();
        return;
      }
      if (inlineSurface) {
        if (!view.inlineVisible || !view.inlineReady) return;
        const previousView = this.view;
        this.inlineView = view;
        this.view = view;
        this.viewReady = true;
        this.selectedResultId = view.inlineResultId;
        if (previousView !== view) { this.sendDatabaseOutput(); this.sendQueryPlans(); }
      }
      if (msg.type === 'clearDatabaseOutput') {
        if (liveOutputSurface()) {
          this.databaseOutput.clear();
          this.sendDatabaseOutput();
        }
        return;
      }
      if (msg.type === 'printDatabaseOutput') {
        if (liveOutputSurface() && typeof msg.text === 'string' && msg.text) void this.vscode.commands.executeCommand('rocketbrain.desktop.print', { name: 'Output', text: msg.text });
        return;
      }
      if (msg.type === 'setOutputTransactionMode') {
        // The Output pane's Tx button switches the client console's transaction mode, as DataGrip's does.
        if (liveOutputSurface() && typeof msg.clientId === 'string' && ['auto', 'manual'].includes(msg.mode)) {
          await this.setOutputTransactionMode(msg.clientId, msg.mode);
        }
        return;
      }
      if (msg.type === 'endOutputTransaction') {
        if (liveOutputSurface() && typeof msg.clientId === 'string' && ['commit', 'rollback'].includes(msg.action)) {
          if (await this.tableTransaction?.(msg.clientId, msg.action)) return;
          const document = await this.showClientConsole(msg.clientId);
          await v.commands.executeCommand('rocketbrain.' + msg.action, document.uri);
        }
        return;
      }
      if (msg.type === 'manageDatabaseSessions') {
        if (liveOutputSurface()) await v.commands.executeCommand('rocketbrain.manageSessions');
        return;
      }
      if (msg.type === 'copyDatabasePlan') {
        if (liveOutputSurface() && typeof msg.id === 'string') {
          const plan = this.queryPlans.find(item => item.id === msg.id);
          if (plan) await v.env.clipboard.writeText(plan.raw);
        }
        return;
      }
      if (msg.type === 'openDatabasePlanDiagram') {
        if (liveOutputSurface() && typeof msg.id === 'string') {
          await this.openQueryPlanDiagram(msg.id);
        }
        return;
      }
      // The header's Options and Hide buttons act on the Database Output tool window in the workbench.
      if (msg.type === 'gridStatus') {
        // Only Desktop has the two widgets. A grid that lost the focus takes back its own report, not that of another one.
        const { status } = msg;
        if (status ? !(liveSurface() || inlineSurface) || JSON.stringify(status).length > 4096 : statusGrid !== view) return;
        if (status) statusGrid = view;
        await Promise.resolve(v.commands?.executeCommand?.('rocketbrain.desktop.gridStatus', status ?? undefined)).catch(() => {});
        return;
      }
      // The focus left the grid for another part of the window: its open cell editor keeps the value. Another program in front leaves it open.
      if (msg.type === 'cellLeft') {
        await new Promise(resolve => setTimeout(resolve, 200));
        if (v.window.state?.focused === true) await view.webview.postMessage({ type: 'keepCell', id: msg.id });
        return;
      }
      if (msg.type === 'toolWindowOptions') {
        if (view === this.panelView && Number.isFinite(msg.x) && Number.isFinite(msg.y)) {
          await v.commands.executeCommand('rocketbrain.desktop.toolWindowOptions', { x: msg.x, y: msg.y });
        }
        return;
      }
      if (msg.type === 'hideToolWindow') {
        if (view === this.panelView) await v.commands.executeCommand('rocketbrain.desktop.hideToolWindow');
        return;
      }
      if (msg.type === 'focusQueryEditor') {
        if (!isTable && this.view === view && Number.isSafeInteger(msg.id)) await this.returnToQuery(msg.id);
        return;
      }
      if (msg.type === 'openDataViewsSettings') {
        // Show Options Menu > Open Data Views Settings… opens Settings at Database > Data Editor and Viewer, as DataGrip does.
        if (ownPage() && liveSurface()) await v.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'data-editor-viewer' });
        return;
      }
      if (msg.type === 'focusNavigationBar') {
        if (this.revealObject && (liveSurface() || inlineSurface)) await v.commands.executeCommand('rocketbrain.desktop.focusNavigationBar');
        return;
      }
      if (msg.type === 'copyQueryToConsole') {
        const record = activeRecord();
        if (ownPage() && liveSurface() && Number.isSafeInteger(msg.id) && record?.id === msg.id && record.state === 'done') await this.copyQueryToConsole(record);
        return;
      }
      if (msg.type === 'countResultRows') {
        const record = activeRecord();
        if (ownPage() && liveSurface() && Number.isSafeInteger(msg.id) && record?.id === msg.id) await this.countResultRows(record);
        return;
      }
      if (msg.type === 'fetchResultPage') {
        const record = activeRecord();
        if (ownPage() && liveSurface() && Number.isSafeInteger(msg.id) && record?.id === msg.id) {
          if (record.hasDraft && record.result?.edit?.direct && !await this.leaveGridChanges?.(record.id)) return;
          await this.fetchResultPage(record, msg.skipRows, msg.maxRows);
        }
        return;
      }
      if (msg.type === 'reloadResult') {
        const record = activeRecord();
        if (ownPage() && liveSurface() && Number.isSafeInteger(msg.id) && record?.id === msg.id && this.pageFetchers.get(record)?.fetch) await this.reloadResult(record.id);
        return;
      }
      if (msg.type === 'copyResultSql' || msg.type === 'rerunResultSql') {
        const record = activeRecord();
        if (!isTable && liveSurface() && Number.isSafeInteger(msg.id) && record?.id === msg.id &&
            record.state === 'done' && typeof record.sql === 'string' && record.sql.trim()) {
          if (msg.type === 'copyResultSql') {
            if (record.sqlTruncated) throw Error('The captured SQL was shortened. Open the source editor to copy the complete query.');
            await v.env.clipboard.writeText(record.sql);
          }
          else await this.rerunResultSql(record.id);
        }
        return;
      }
      if (msg.type === 'selectResult') {
        if (!isTable && !isDetached && this.view === view && this.history.some(item => item.id === msg.id && item.surface !== 'table' && !item.closing)) {
          this.selectedResultId = msg.id;
          if (view === this.inlineView) void this.openInline(this.queryEditors.get(this.activeResult()), this.activeResult()?.id);
        }
        return;
      }
      if (msg.type === 'cancelResultQuery') {
        const record = activeRecord();
        if (!liveSurface() || !v.workspace?.isTrusted ||
          !Number.isSafeInteger(msg.id) || record?.id !== msg.id || record.state !== 'running') return;
        const cancel = this.queryCancellations.get(record);
        if (cancel) {
          this.endQueryCancellation(record.id);
          await cancel();
        }
        return;
      }
      const record = this.history.find(h => h.id === msg.id);
      const tableDraftState = isTable && msg.type === 'draftChanged' && tableStateSurface();
      const retiredWindowDraft = !isTable && msg.type === 'draftChanged' &&
        [...this.retiredWindowViews.values()].includes(view);
      const retiredQueryDraft = isDetached && msg.type === 'draftChanged' &&
        this.retiredQueryPanels.get(detachedId)?.has(view);
      if ((isTable ? !liveSurface() && !tableDraftState : isDetached ? !liveSurface() && !retiredQueryDraft : this.view !== view && !retiredWindowDraft) || !record ||
          (isTable ? record.id !== tableId : isDetached ? record.id !== detachedId : record.surface === 'table') ||
          (!record.result && !tabActions.has(msg.type) &&
            // The page waits for the answer to a query, which runs behind the first rows when these are still read.
            !(isTable && (msg.type === 'reloadTable' && record.state === 'error' || msg.type === 'queryTable' && record.live)))) return;
      if (!isDetached && this.queryPanels.has(record.id)) return;
      if (msg.type === 'openResultInEditor') {
        if (!isDetached && liveSurface() && Number.isInteger(msg.draftCount) && msg.draftCount === 0 &&
            Number.isInteger(msg.draftRevision) && msg.draftRevision >= (record.draftRevision || 0) &&
            !record.hasDraft && !record.draftRecoveryPending) {
          record.draftRevision = msg.draftRevision;
          this.openQueryPanel(record.id);
        }
        return;
      }
      if (tableDraftState) {
        if (msg.modelId !== record.result?.edit?.modelId ||
            !Number.isInteger(msg.count) || msg.count < 0 || msg.count > 500 ||
            !Number.isInteger(msg.draftRevision) || msg.draftRevision < 0) return;
        if (retiredTableSurface()) {
          if (!record.draftRecoveryPending || msg.draftRevision <= (record.draftRevision || 0)) return;
        } else {
          this.retiredTablePanels.delete(tableId);
          record.draftRecoveryPending = undefined;
        }
      }
      if (retiredWindowDraft && (msg.modelId !== record.result?.edit?.modelId ||
          !Number.isInteger(msg.count) || msg.count < 0 || msg.count > 500 ||
          !Number.isInteger(msg.draftRevision) || msg.draftRevision <= (record.draftRevision || 0) ||
          record.hasDraft && !record.draftRecoveryPending)) return;
      if (retiredQueryDraft && (msg.modelId !== record.result?.edit?.modelId ||
          !Number.isInteger(msg.count) || msg.count < 0 || msg.count > 500 ||
          !Number.isInteger(msg.draftRevision) || msg.draftRevision <= (record.draftRevision || 0) ||
          !record.draftRecoveryPending)) return;
      if (msg.type === 'resumeRecoveredDraft') {
        if (!liveSurface() || !record.draftRecoveryPending ||
            !record.localDraft || !record.hasDraft ||
            record.localDraft.revision !== msg.draftRevision ||
            record.result?.edit?.modelId !== msg.modelId) return;
        if (isTable) this.retiredTablePanels.delete(tableId);
        record.draftRecoveryPending = undefined;
        this.send();
        return;
      }
      if (msg.type === 'copyColumnInfo') {
        if (!liveSurface() || msg.id !== record.id || !Number.isInteger(msg.column) || msg.column < 0 ||
            msg.column >= record.result.columns.length || !['name', 'type'].includes(msg.field)) return;
        const value = msg.field === 'name' ? record.result.columns[msg.column] :
          record.result.edit?.columns?.[msg.column]?.type;
        if (typeof value === 'string') await v.env.clipboard.writeText(value);
        return;
      }
      if (msg.type === 'askPageSize') {
        // Custom… of the page size popup. 0 stands for "All".
        if (isTable && !record.live || !liveSurface() || activeRecord() !== record || !isDefaultPageSize(msg.size)) return;
        const size = await this.askPageSize(msg.size);
        // The result may be closed by the time the window has its answer.
        if (size !== undefined && liveSurface() && activeRecord() === record) await view.webview.postMessage({ type: 'pageSize', id: record.id, size });
        return;
      }
      if (msg.type === 'setDefaultPageSize') {
        // The page size popup's Set as Default, from a Database Output query result.
        if (isTable && !record.live || !liveSurface() || activeRecord() !== record || !isDefaultPageSize(msg.pageSize)) return;
        const configuration = v.workspace?.getConfiguration?.('rocketbrain.database');
        if (typeof configuration?.update !== 'function') throw Error('Page size settings cannot be saved.');
        await configuration.update('dataEditor.pageSize', msg.pageSize, v.ConfigurationTarget?.Global ?? true);
        this.send();
        return;
      }
      if (msg.type === 'setPaginationPosition') {
        if (!liveSurface() || activeRecord() !== record || !(isTable && !record.live ? record.result?.browse : record.result?.columns?.length) ||
            !['gridBottom', 'gridBottomLeft', 'gridBottomRight', 'toolbar'].includes(msg.position)) {
          return;
        }
        const configuration = v.workspace?.getConfiguration?.('rocketbrain.database');
        if (typeof configuration?.update !== 'function') throw Error('Page position settings cannot be saved.');
        await configuration.update('dataEditor.paginationPosition', msg.position,
          v.ConfigurationTarget?.Global ?? true);
        this.send();
        return;
      }
      if (msg.type === 'closeResult') {
        if (isTable) { view.dispose?.(); return; }
        if (record.editBusy || record.state === 'running' || record.closing) return;
        record.closing = true;
        try {
          if (this.protectedResult(record)) {
            const accepted = await v.window.showWarningMessage('Close this result and discard its local draft? Its database session and any applied transaction remain open. Use Manage Console Sessions to commit, roll back or close the connection. Interrupted writes remain unresolved.', { modal: true }, 'Close Result');
            if (accepted !== 'Close Result') return;
          } else if (record.tabPinned) {
            const choice = await v.window.showWarningMessage('Close this pinned result and remove its retained preview?', { modal: true }, 'Close Result');
            if (choice !== 'Close Result') return;
          }
          if (record.editBusy || record.state === 'running') return;
          this.history = this.history.filter(item => item !== record); this.resultClosed?.(record.id);
        } finally {
          record.closing = false;
          const wasActiveInline = view === this.inlineView;
          const closed = !this.history.includes(record);
          if (closed) {
            this.disposeInlineView(record.id);
            this.releaseAllRetiredQueryPanels(record.id);
            const detached = this.queryPanels.get(record.id);
            if (detached) {
              this.queryPanels.delete(record.id);
              detached.panel.dispose?.();
              this.releaseQueryPanelSubscription(detached.panel);
            }
          }
          if (wasActiveInline && closed) {
            const uri = this.vscode.window?.activeTextEditor?.document?.uri?.toString?.();
            const activeEditor = this.vscode.window?.activeTextEditor;
            const sessionId = activeEditor && this.querySessionForEditor?.(activeEditor);
            const next = this.history.findLast(item => !item.closing && this.queryEditors.get(item)?.uri === uri &&
              (sessionId === undefined || item.sessionId === sessionId));
            if (next) {
              this.selectedResultId = next.id;
              void this.openInline(this.queryEditors.get(next), next.id);
            } else {
              this.inlineVisible = false;
              this.selectDefaultResultsView();
            }
          }
          this.send();
        }
      } else if (msg.type === 'setResultPin') {
        if (typeof msg.pinned !== 'boolean') throw Error('Choose whether to pin the current result.');
        this.setResultTab(record.id, { pinned: msg.pinned });
      } else if (msg.type === 'renameResult') {
        const name = await v.window.showInputBox({ title: 'Rename query result', value: record.tabName || '',
          placeHolder: 'Leave blank to restore the default name', ignoreFocusOut: true, validateInput(value) {
            try { resultName(value); } catch (error) { return error.message; }
          } });
        if (name !== undefined) this.setResultTab(record.id, { name });
      } else if (msg.type === 'openScriptStatement') {
        if (!Number.isInteger(msg.index) || !record.result.scriptStatements?.some(statement => statement.index===msg.index&&statement.resultSet===msg.resultSet)) {
          throw Error('Choose a retained statement from this script run.');
        }
        const command = record.result.captureKind === 'procedure' ? 'rocketbrain.db.openProcedureResult' : 'rocketbrain.sql.openScriptResult';
        await v.commands.executeCommand(command, { resultId:record.id,index:msg.index,...(msg.resultSet!==undefined&&{resultSet:msg.resultSet}) });
      } else if (msg.type === 'saveFilterPreset') {
        if (typeof msg.modelId !== 'string' || !this.filterRecord(record.id, msg.modelId)) throw Error('Choose the current named table and its applied filters.');
        const name = await v.window.showInputBox({ title: 'Save the applied table filters', value: typeof msg.name === 'string' ? msg.name : '',
          ignoreFocusOut: true, validateInput(value) { try { filterName(value); } catch (error) { return error.message; } } });
        if (name !== undefined) await this.saveFilterPreset(record.id, msg.modelId, name);
      } else if (msg.type === 'removeFilterPreset') {
        await this.removeFilterPreset(record.id, msg.modelId, msg.name);
      } else if (msg.type === 'saveSortPreset') {
        if (typeof msg.modelId !== 'string' || !this.sortRecord(record.id, msg.modelId)) throw Error('Choose the current named table and its applied sort.');
        const name = await v.window.showInputBox({ title: 'Save the applied table sort', value: typeof msg.name === 'string' ? msg.name : '',
          ignoreFocusOut: true, validateInput(value) { try { sortPresetName(value); } catch (error) { return error.message; } } });
        if (name !== undefined) await this.saveSortPreset(record.id, msg.modelId, name);
      } else if (msg.type === 'removeSortPreset') {
        await this.removeSortPreset(record.id, msg.modelId, msg.name);
      } else if (msg.type === 'streamImport') {
        if (!liveSurface() || !v.workspace?.isTrusted ||
          activeRecord() !== record || record.state !== 'done' || record.closing || record.readOnly ||
          record.hasDraft || record.review || record.editBusy || record.sessionState?.outcomeUnknown ||
          !record.result?.edit?.canEdit || record.result.edit.modelId !== msg.modelId || !this.streamImportAction) {
          throw Error('Open the current editable table grid and finish its pending changes before importing.');
        }
        await this.streamImportAction(record);
        this.editState(record.id, { editResponseId: msg.requestId });
      } else if(msg.type==='chooseImportFile'||msg.type==='chooseXlsxFile'){
        if(v.workspace?.isTrusted===false||record.readOnly||!record.result?.edit?.canEdit||record.hasDraft||record.review||record.editBusy)throw new Error('Enable editing and apply or discard existing drafts before choosing an import file.');
        const xlsx=msg.type==='chooseXlsxFile',sourceModel=record.result.edit.modelId,selected=await v.window.showOpenDialog({canSelectMany:false,filters:xlsx?{'Excel workbook':['xlsx']}:{'CSV or TSV text':['csv','tsv']},title:xlsx?'Choose an XLSX workbook to stage':'Choose a UTF-8 CSV or TSV file to stage'});
        if(selected?.length){if(record.result?.edit?.modelId!==sourceModel||record.hasDraft||record.review||record.closing)throw new Error('The table changed while choosing a file. Choose it again.');const uri=selected[0],fs=require('node:fs'),path=require('node:path');if(uri.scheme!=='file'||uri.authority)throw new Error('Choose a local import file.');const extension=path.extname(uri.fsPath).toLowerCase(),handle=fs.openSync(uri.fsPath,'r');let data;try{const stat=fs.fstatSync(handle),limit=xlsx?8*1024*1024:1024*1024;if(!stat.isFile()||stat.size>limit||!(xlsx?['.xlsx']:['.csv','.tsv']).includes(extension))throw new Error(xlsx?'Choose an ordinary XLSX file of at most 8 MiB. XLS and XLSM are not supported.':'Choose a CSV or TSV file of at most 1 MiB.');data=Buffer.alloc(limit+1);const size=fs.readSync(handle,data,0,data.length,0);if(size>limit)throw new Error('The import file exceeds its size limit.');data=data.subarray(0,size);}finally{fs.closeSync(handle);}await this.editAction?.(record.id,{type:xlsx?'inspectXlsx':'inspectBulk',modelId:sourceModel,...(xlsx?{buffer:data}:{text:new TextDecoder('utf-8',{fatal:true}).decode(data),delimiter:extension==='.tsv'?'\t':',',hasHeader:true}),label:path.basename(uri.fsPath),draftRevision:msg.draftRevision,requestId:msg.requestId});}
        else this.editState(record.id,{editResponseId:msg.requestId});
      } else if (msg.type === 'reloadTable' && record.externalTable) {
        await this.reloadExternalTable(record.id, { requestId: msg.requestId });
      } else if (['enableEdit', 'setTransactionMode', 'reviewChanges', 'submitChanges', 'applyChanges', 'submitCommitChanges', 'commitChanges', 'rollbackChanges', 'reloadTable', 'browseTable', 'queryTable', 'countTableRows', 'lastTablePage', 'allTableRows', 'setContinuousScroll', 'scrollTable', 'restoreBrowsing','inspectBulk','inspectXlsxSheet','prepareBulk', 'invalidateReview', 'dismissGridError', 'draftChanged'].includes(msg.type)) {
        if (msg.type === 'draftChanged') {
          if (msg.modelId !== record.result?.edit?.modelId ||
              !Number.isInteger(msg.count) || msg.count < 0 || msg.count > 500 ||
              !Number.isInteger(msg.draftRevision) || msg.draftRevision < (record.draftRevision || 0)) return;
          if (msg.count === 0) { record.localDraft = undefined; record.localDraftUnavailable = undefined; }
          else if (msg.localDraft && msg.localDraft.modelId === record.result?.edit?.modelId &&
              msg.localDraft.revision === msg.draftRevision && Array.isArray(msg.localDraft.updates) &&
              Array.isArray(msg.localDraft.deletes) && Array.isArray(msg.localDraft.inserts) &&
              Buffer.byteLength(JSON.stringify(msg.localDraft), 'utf8') <= 900000) {
            record.localDraft = structuredClone(msg.localDraft);
            record.localDraftUnavailable = undefined;
          } else { record.localDraft = undefined; record.localDraftUnavailable = true; }
          if ((retiredWindowDraft || retiredQueryDraft) && record.localDraft) {
            record.hasDraft = msg.count > 0;
            record.draftCount = msg.count;
            record.draftRevision = msg.draftRevision;
            record.draftRecoveryPending = msg.count > 0;
          }
        }
        if (this.editAction) await this.editAction(record.id, msg);
      } else if (msg.type === 'saveLayout') {
        await this.saveLayout(record.id, msg.modelId, msg.columns);
      } else if (msg.type === 'openRelatedRows') {
        const direct = record.result?.edit?.direct === true, { modelId, rowId, column, rowIds, target } = msg;
        const found = await this.relatedAction?.(record.id, direct ? { modelId, column, rowIds, target } : { modelId, rowId });
        if (direct && Array.isArray(found)) await view.webview.postMessage({ type: 'relatedTargets', id: record.id, modelId, column, rowIds, targets: found });
      } else if (['loadFullCell', 'referencedValues', 'loadCellFile', 'compareCells'].includes(msg.type)) {
        if (!liveSurface() || activeRecord() !== record) throw Error('Select the current result.');
        await this.cellWork(record, msg, answer => view.webview.postMessage({ ...answer, id: record.id, modelId: msg.modelId }));
      } else if (msg.type === 'openCellQuickLink') {
        if (!liveSurface() || !v.workspace?.isTrusted || activeRecord() !== record) {
          throw Error('Select a current grid cell in a trusted workspace.');
        }
        await this.openCellQuickLink(record, msg);
      } else if (msg.type === 'openCellQuickActionsSettings') {
        if (!liveSurface() || activeRecord() !== record ||
            !this.dataEditorPreferences().customizeQuickActionsPopupToolbar) return;
        await v.commands.executeCommand('rocketbrain.desktop.settingsDialog',
          { page: 'menus-toolbars', actionGroup: 'Quick Actions Popup Toolbar' });
      } else if (msg.type === 'disableCellQuickActions') {
        if (!liveSurface() || activeRecord() !== record || !this.dataEditorPreferences().showQuickActionsPopupToolbar) return;
        await v.workspace.getConfiguration('rocketbrain.database')
          .update('dataEditor.showQuickActionsPopupToolbar', false, true);
      } else if (msg.type === 'returnToRelatedSource') {
        await this.relatedReturn?.(record.id);
      } else if (msg.type === 'documentationOption') {
        const names = { popupFirst: 'PopupFirst', onHover: 'MouseMove', fontSize: 'FontSize' };
        if (Object.hasOwn(names, msg.name)) await v.commands.executeCommand('rocketbrain.sql.documentation' + names[msg.name],
          ...Number.isFinite(msg.x) && Number.isFinite(msg.y) ? [{ x: msg.x, y: msg.y }] : []);
        // The window of the font size is gone, maybe by a key that led elsewhere, of which the page hears nothing.
        // The page itself may have been closed meanwhile, too.
        if (msg.name === 'fontSize') try { await view.webview.postMessage({ type: 'documentationSized' }); } catch {}
      } else if (msg.type === 'documentResultCell') {
        if (!liveSurface() || !v.workspace.isTrusted || activeRecord() !== record) {
          throw Error('Select a current result cell in the active grid.');
        }
        const cell = this.captureCellDocumentation(record, msg);
        await v.commands.executeCommand('rocketbrain.sql.documentationFromGrid', cell);
      } else if (msg.type === 'revealResultObject' || msg.type === 'openResultObjectDefinition') {
        if (msg.type === 'openResultObjectDefinition' && this.canOpenDefinition?.(record)) {
          if (liveSurface() && v.workspace.isTrusted && activeRecord() === record) await this.openDefinition(record);
          return;
        }
        const action = msg.type === 'revealResultObject' ? this.revealObject : this.openObjectDefinition;
        if (!action) return;
        const result = record.result, catalog = this.objectCatalogs.get(record);
        const assertCurrent = () => {
          if (!liveSurface() || !v.workspace.isTrusted ||
              activeRecord() !== record || record.closing || record.result !== result || record.state !== 'done' ||
              record.chart?.revision !== msg.revision || !catalog) {
            throw Error('Select a current result from the active database.');
          }
        };
        assertCurrent();
        if (msg.column !== undefined && (!Number.isSafeInteger(msg.column) || msg.column < 0 || msg.column >= result.columns.length)) {
          throw Error('Select a current result column.');
        }
        const model = result.edit;
        let target;
        if (model?.table) {
          target = { schema: model.schema || catalog.database, name: model.table, column: model.columns[msg.column]?.name };
        } else if (msg.column !== undefined) {
          const field = result.fields?.[msg.column];
          if (field?.schema && field.originalTable) target = { schema: field.schema, name: field.originalTable, column: field.originalName || undefined };
        } else {
          const origins = new Map((result.fields || []).filter(field => field.schema && field.originalTable).map(field => [
            JSON.stringify([field.schema, field.originalTable]), { schema: field.schema, name: field.originalTable }
          ]));
          if (origins.size === 1) target = origins.values().next().value;
        }
        if (!target) throw Error('Select a result column with a visible database object origin.');
        await action(catalog, target, assertCurrent);
      } else if (msg.type === 'analyzeResult') {
        const response = { type: 'resultAnalysis', id: record.id, revision: msg.revision, requestId: msg.requestId };
        try { response.analysis = this.analyzeSnapshot(record.id, msg.options, msg.revision); }
        catch (error) { response.error = error.message || String(error); }
        await view.webview.postMessage(response);
      } else if (msg.type === 'mapResult') {
        const response = { type: 'resultMap', id: record.id, revision: msg.revision, requestId: msg.requestId };
        try { response.map = this.mapSnapshot(record.id, msg.column, msg.revision); }
        catch (error) { response.error = error.message || String(error); }
        await view.webview.postMessage(response);
      } else if (msg.type === 'compareData') {
        await this.compareData?.(record.id);
      } else if (msg.type === 'exportAnalysis') {
        const analysis = this.analyzeSnapshot(record.id, msg.options, msg.revision);
        const target = await v.window.showSaveDialog({ defaultUri: v.Uri.file('query-analysis.json'), filters: { JSON: ['json'] },
          title: 'Export captured result chart data' });
        if (!target) return;
        if (!this.exportable(record) || record.chart.revision !== msg.revision) throw Error('The result changed while choosing a file. Choose it again.');
        await v.workspace.fs.writeFile(target, Buffer.from(JSON.stringify(analysis, null, 2) + '\n', 'utf8'));
      } else if (msg.type === 'export') {
        if (msg.format === 'extractor') {
          if (!this.exportable(record)) throw Error('Select completed result rows before running an extractor.');
          await v.commands.executeCommand('rocketbrain.db.exportWithExtractor', record.id);
          return;
        }
        const result = record.result;
        const { data, label, extension } = this.exportSnapshot(record.id, msg.format, msg.destination);
        const target = await v.window.showSaveDialog({ defaultUri: v.Uri.file('query-results.' + extension), filters: { [label]: [extension] },
          title: 'Export the captured result rows and columns' });
        if (!target) return;
        if (record.result !== result || !this.exportable(record)) throw Error('The result changed while choosing a file. Choose it again.');
        await v.workspace.fs.writeFile(target, data);
      } else if (msg.type === 'exportData') {
        if (!liveSurface() || activeRecord() !== record) throw Error('Select the current result to export.');
        await this.exportGrid?.(this.exportedGrid(record));
      } else if (msg.type === 'copyDatabase') {
        if (!liveSurface() || activeRecord() !== record) throw Error('Select the current result to copy.');
        await this.copyGrid?.(this.copiedGrid(record));
      } else if (msg.type === 'copy') {
        await this.copyResult(record, msg.extractor);
      } else if (msg.type === 'setSidePanel') {
        if (!['right', 'bottom'].includes(msg.place) || !Array.isArray(msg.off) || !msg.off.every(name => aggregators.has(name))) throw Error('Choose a place and aggregators the panel has.');
        await this.context.globalState?.update?.('rocketbrain.database.sidePanel', { place: msg.place, off: [...new Set(msg.off)] });
      } else if (msg.type === 'setDataExtractor') {
        if (!listExtractors(formatsOf(v)).has(msg.extractor)) throw Error('Choose a supported data extractor.');
        await this.context.globalState?.update?.('rocketbrain.database.dataExtractor', msg.extractor);
      } else if (msg.type === 'setSkippedColumns') {
        if (typeof msg.computed !== 'boolean' || typeof msg.generated !== 'boolean') throw Error('Choose the columns to skip.');
        await this.context.globalState?.update?.('rocketbrain.database.skippedColumns', { computed: msg.computed, generated: msg.generated });
      } else if (msg.type === 'readPaste') {
        // The formats of Settings | Database | CSV Formats are read here, where the files of an import are read as well.
        const formats = formatsOf(v), format = formats.find(({ id }) => id === msg.format);
        if (!format || typeof msg.text !== 'string' || msg.text.length > 1024 * 1024) throw Error('Choose a format and at most 1 MiB of text.');
        const reader = readerOf({ format: format.id, trim: format.trim === true, header: !!format.header, formats }), rows = [...reader.push(msg.text), ...reader.end()], skip = format.rowHeader ? 1 : 0;
        await view.webview.postMessage({ type: 'pastedRows', id: record.id, modelId: msg.modelId, serial: msg.serial, rows: (format.header ? rows.slice(1) : rows).map(row => skip ? row.slice(1) : row) });
      } else if (msg.type === 'setDisplayType') {
        await this.keepDisplayType(record, msg.column, msg.displayType);
      } else if (msg.type === 'configureCsvFormats') {
        // The window shows the first rows of this grid as the chosen format writes them.
        if (!liveSurface() || activeRecord() !== record) throw Error('Select the current result.');
        const { result } = record, text = value => value == null ? null : typeof value !== 'object' ? String(value) : typeof value.hex === 'string' ? '0x' + value.hex : JSON.stringify(value);
        await v.commands.executeCommand('rocketbrain.desktop.csvFormats', { format: this.dataExtractor(), columns: result.columns.slice(0, 50), rows: result.rows.slice(0, 50).map(row => row.slice(0, 50).map(value => text(value)?.slice(0, 1000) ?? null)) });
      } else if (msg.type === 'copyGridError') {
        if (liveSurface() && activeRecord() === record && record.gridError?.details) await v.env.clipboard.writeText(record.gridError.details);
      } else if (msg.type === 'copyAggregate') {
        if (!liveSurface() || activeRecord() !== record || !this.exportable(record) || record.chart?.revision !== msg.revision ||
            typeof msg.text !== 'string' || msg.text.length > 256) throw Error('Select current result cells to copy their aggregate.');
        await v.env.clipboard.writeText(msg.text);
      } else if (msg.type === 'searchRows') {
        if (!liveSurface() || activeRecord() !== record) return;
        await v.commands.executeCommand('rocketbrain.db.searchRows', 'editor');
      } else if (msg.type === 'copySelection' && activeRecord() === record) {
        await this.copySelection(record, msg);
      }
      } catch (error) {if(['chooseImportFile','chooseXlsxFile','streamImport'].includes(msg?.type))this.editState(msg.id,{editError:error.message||String(error),editResponseId:msg.requestId});v.window.showErrorMessage(`Rocketbrain: ${error instanceof Error ? error.message : String(error)}`); }
    });
    this.context.subscriptions.push(messageSubscription);
    if (view.inlineResultId) view.inlineMessageSubscription = messageSubscription;
    if (isDetached) view.queryMessageSubscription = messageSubscription;
  }
  releaseQueryPanelSubscription(panel) {
    const subscription = panel.queryMessageSubscription;
    if (!subscription) return;
    subscription.dispose?.();
    const index = this.context.subscriptions.indexOf(subscription);
    if (index >= 0) this.context.subscriptions.splice(index, 1);
    panel.queryMessageSubscription = undefined;
  }
  releaseRetiredQueryPanel(id, panel) {
    const retired = this.retiredQueryPanels.get(id);
    if (!retired?.delete(panel)) return;
    if (!retired.size) this.retiredQueryPanels.delete(id);
    clearTimeout(panel.queryRetireTimer);
    panel.queryRetireTimer = undefined;
    this.releaseQueryPanelSubscription(panel);
  }
  releaseAllRetiredQueryPanels(id) {
    for (const panel of [...(this.retiredQueryPanels.get(id) || [])]) this.releaseRetiredQueryPanel(id, panel);
  }
  expireRetiredQueryPanel(id, panel) {
    if (!this.retiredQueryPanels.get(id)?.has(panel)) return;
    this.releaseRetiredQueryPanel(id, panel);
    const record = this.history.find(item => item.id === id && !item.closing);
    if (record && !this.retiredQueryPanels.has(id) && !record.hasDraft && record.draftRecoveryPending) {
      record.draftRecoveryPending = undefined;
      this.send();
    }
  }
  tableRecord(key) {
    return this.history.find(record => record.surface === 'table' && record.tableKey === key && !record.closing);
  }
  hasTablePanel(id) { return this.tablePanels.has(id); }
  openQueryPanel(id) {
    const record = this.history.find(item => item.id === id && item.surface !== 'table' && !item.closing);
    if (!record || record.state !== 'done' || !record.result?.columns?.length ||
        record.editBusy || record.hasDraft || record.review || record.draftRecoveryPending) {
      throw Error('Finish the query and resolve pending result changes before opening it in an editor tab.');
    }
    const existing = this.queryPanels.get(id);
    if (existing) { existing.panel.reveal?.(undefined, false); return existing.panel; }
    if (this.queryPanels.size >= 12) throw Error('Close a result editor tab before opening another.');
    const v = this.vscode;
    if (typeof v.window?.createWebviewPanel !== 'function') throw Error('The result editor tab is unavailable.');
    const panel = v.window.createWebviewPanel('rocketbrain.queryResult', record.tabName || record.tableLabel || `Result ${id}`,
      { viewColumn: v.ViewColumn?.Active, preserveFocus: false },
      { enableScripts: true, retainContextWhenHidden: true,
        localResourceRoots: [v.Uri.joinPath(this.context.extensionUri, 'dist')] });
    panel.detachedResultId = id;
    const entry = { panel, id, ready: false };
    this.queryPanels.set(id, entry);
    this.releaseAllRetiredQueryPanels(id);
    this.buildWebview(panel, 'query-tab');
    this.bindWebviewMessages(panel);
    panel.onDidDispose?.(() => {
      if (this.queryPanels.get(id) !== entry) return;
      this.queryPanels.delete(id);
      let retired = this.retiredQueryPanels.get(id);
      if (!retired) { retired = new Set(); this.retiredQueryPanels.set(id, retired); }
      retired.add(panel);
      const current = this.history.find(item => item.id === id && !item.closing);
      if (current?.hasDraft || current?.result?.edit?.canEdit && !current.readOnly) {
        current.draftRecoveryPending = true;
      }
      panel.queryRetireTimer = setTimeout(() => this.expireRetiredQueryPanel(id, panel), 2000);
      panel.queryRetireTimer.unref?.();
      this.send();
    });
    this.disposeInlineView(id);
    if (this.selectedResultId === id) this.selectedResultId = this.history.findLast(item =>
      item.surface !== 'table' && item.id !== id && !item.closing && !this.queryPanels.has(item.id))?.id;
    this.send();
    return panel;
  }
  placeTable(id, { schema, kind }) {
    const record = this.history.find(item => item.id === id);
    if (record) Object.assign(record, { tableSchema: schema, tableKind: kind });
  }
  /** The open tables of data sources, for the names of their tabs (db/editor-tab-names.js). */
  tableObjects() {
    return [...this.tablePanels.keys()].map(id => this.history.find(item => item.id === id && item.live)).filter(Boolean)
      .map(record => ({ id: record.id, source: record.sourceLabel, schema: record.tableSchema, name: record.tableName }));
  }
  tableTitle(record) { return this.nameTableTab?.({ id: record.id, source: record.sourceLabel, schema: record.tableSchema, name: record.tableName }) ?? `${record.tableName} [${record.sourceLabel}]`; }
  /** Closes the tables of some schemas of a data source, which were hidden. A table with changes that were not submitted stays. */
  closeTablesOf(sourceId, schemas) {
    for (const [id, { panel }] of [...this.tablePanels]) {
      const record = this.history.find(item => item.id === id && item.live); if (!record || record.hasDraft || record.review || record.bulkDraft || record.editBusy || record.sessionState?.inTransaction) continue;
      if (String(this.sourceIdOf?.(record) ?? '').toLowerCase() === String(sourceId).toLowerCase() && schemas.includes(schemaOfTable(record))) panel.dispose();
    }
  }
  titleTable(id, title) { const panel = this.tablePanels.get(id)?.panel; if (panel && panel.title !== title) panel.title = title; }
  /** The table whose tab is in front: { sourceId, schema, name, kind }. */
  frontTable() {
    const id = this.locatedTable?.id, record = id === undefined ? undefined : this.history.find(item => item.id === id);
    // A virtual view is none of the server, so it is no table for those who ask.
    if (record?.tableKind === 'virtual view') return undefined;
    return record && { sourceId: this.sourceIdOf?.(record), schema: schemaOfTable(record) || undefined, name: record.tableName, kind: /view/iu.test(record.tableKind ?? '') ? 'view' : 'table' };
  }

  /** `given`: the tab a table had in the window before. */
  openTablePanel(id, given) {
    const record = this.history.find(item => item.id === id && item.surface === 'table' && !item.closing);
    if (!record) throw Error('The table data editor is no longer available. Open the table again.');
    const previous = this.tablePanels.get(id);
    if (previous) { previous.panel.reveal?.(undefined, false); return previous.panel; }
    const v = this.vscode;
    if (typeof v.window?.createWebviewPanel !== 'function') throw Error('The central table data editor is unavailable.');
    // The table alone, or with its data source behind it when the project has more than one: `crate [second.sqlite]` (db/object-tab-names.js).
    const title = record.live ? this.tableTitle(record) : record.tableName || record.clientLabel;
    // Only a table that can be found again after a restart has the type of the tabs that come back (db/restored-tables.js).
    const panel = given ?? v.window.createWebviewPanel(record.address ? SAVED_TABLE : 'rocketbrain.tableData', title,
      { viewColumn: v.ViewColumn?.Active, preserveFocus: false },
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [v.Uri.joinPath(this.context.extensionUri, 'dist')] });
    if (given) given.title = title;
    if (record.live && v.ThemeIcon) panel.iconPath = new v.ThemeIcon(/view/iu.test(record.tableKind ?? '') ? 'eye' : 'table');
    const entry = { panel, id, ready: false };
    this.tablePanels.set(id, entry);
    const locate = active => {
      if (!active && this.locatedTable !== entry) return;
      this.locatedTable = active ? entry : undefined;
      if (active && record.live) this.followTable(record);
      void v.commands?.executeCommand?.('setContext', 'rocketbrain.navigationPath', active ? JSON.stringify(tablePath(record)) : undefined);
    };
    if (!given || given.active) locate(true);
    panel.onDidChangeViewState?.(event => locate(event.webviewPanel.active));
    panel.onDidDispose?.(() => locate(false));
    // A table with a connection of its own has the toolbar, the paging and the grid of a console result.
    this.buildWebview(panel, record.live ? 'output' : 'table', false, record.live === true);
    this.bindWebviewMessages(panel, id);
    panel.onDidDispose?.(() => {
      if (this.tablePanels.get(id) !== entry) return;
      this.tablePanels.delete(id);
      let retired = this.retiredTablePanels.get(id);
      if (!retired) { retired = new Set(); this.retiredTablePanels.set(id, retired); }
      retired.add(panel);
      const current = this.history.find(item => item.id === id && !item.closing);
      if (current?.externalTable) { this.dropTableResult(id); return; }
      if (current) Promise.resolve(this.tablePanelClosed?.(current)).catch(error => {
        v.window?.showErrorMessage?.(`Rocketbrain: ${error instanceof Error ? error.message : String(error)}`);
      });
    });
    return panel;
  }
  dropTableResult(id) {
    this.externalTableLoads.delete(id);
    const entry = this.tablePanels.get(id);
    if (entry) { this.tablePanels.delete(id); entry.panel.dispose?.(); }
    this.retiredTablePanels.delete(id);
    const record = this.history.find(item => item.id === id && item.surface === 'table');
    if (!record) return;
    this.history.splice(this.history.indexOf(record), 1);
    this.resultClosed?.(id);
    this.send();
  }
  async openReadOnlyTable({ key, table, sql, source, load, schema, kind }) {
    if (typeof key !== 'string' || !key || typeof table !== 'string' || !table ||
        typeof sql !== 'string' || !sql || typeof source !== 'string' || !source ||
        typeof load !== 'function') {
      throw Error('Choose a current read-only table or view.');
    }
    const existing = this.tableRecord(key);
    if (existing) { this.openTablePanel(existing.id); return existing.id; }
    const id = this.begin(sql, source + ' · read only',
      { readOnly: true, table, tableKey: key, surface: 'table', externalTable: true });
    Object.assign(this.history.find(item => item.id === id), { tableSchema: schema, tableKind: kind });
    this.externalTableLoads.set(id, load);
    try { this.openTablePanel(id); }
    catch (error) { this.dropTableResult(id); throw error; }
    await this.reloadExternalTable(id, { initial: true });
    return id;
  }
  async reloadExternalTable(id, { initial = false, requestId } = {}) {
    const record = this.history.find(item => item.id === id && item.surface === 'table' && item.externalTable && !item.closing);
    const load = this.externalTableLoads.get(id);
    if (!record || !load) throw Error('The read-only table tab is no longer available.');
    if (!initial && record.state === 'running') return id;
    this.editState(id, { state: 'running', result: undefined, error: undefined });
    try {
      const result = await load();
      if (this.externalTableLoads.get(id) === load) this.finish(id, result);
    } catch (error) {
      if (this.externalTableLoads.get(id) === load) this.finish(id, undefined, error.message || String(error));
    }
    if (this.externalTableLoads.get(id) === load && requestId !== undefined) {
      this.editState(id, { editResponseId: requestId });
    }
    return id;
  }
  async show(queryEditor, resultId, { automatic = false } = {}) {
    const owner = queryEditor || this.queryEditors.get(this.activeResult());
    if (this.resultsLocation(owner?.uri) === 'editor' && await this.openInline(owner,
        resultId)) return;
    if (this.resultsLocation(owner?.uri) === 'editor') {
      if (this.inlineViews.size) {
        await this.vscode.window?.showWarningMessage?.('In-editor results remain in their original editor window. Move this SQL editor back to that window to view the retained grid and drafts.');
        return;
      }
      this.selectDefaultResultsView();
    }
    if (this.windowMode() && this.resultsLocation(owner?.uri) !== 'editor') {
      const opened = await this.openResultsWindow({ focus: !automatic || this.moveFocusToWindowAfterQuery() });
      if (opened) return;
    }
    if (this.onReveal && !automatic) await this.revealInServices(this.history.find(record => record.id === resultId)?.clientId);
    // What a query opens by itself leaves the focus where it is.
    await this.vscode.commands.executeCommand('rocketbrain.results.focus', ...(automatic ? [{ preserveFocus: true }] : []));
    this.panelView?.show(true);
  }
  async postFocus() {
    if (!this.focusRequested || !this.viewReady || !this.view) return;
    const type = this.focusRequested;
    this.focusRequested = false;
    await this.view.webview.postMessage({ type });
  }
  async postPanelFocus() {
    if (!this.panelFocusRequested || !this.panelViewReady || !this.panelView) return;
    this.panelFocusRequested = false;
    await this.panelView.webview.postMessage({ type: 'focusDatabaseOutput' });
  }
  // Group Tabs in the Database Output Options menu shows the tabs as one Output ▾ button with a list, as DataGrip does.
  // The choice is kept for every project, and the workbench reads it from a context key for the menu's check mark.
  outputGroupTabs() {
    return this.context?.globalState?.get?.('rocketbrain.results.groupTabs') === true;
  }
  async toggleOutputGroupTabs() {
    const value = !this.outputGroupTabs();
    await this.context?.globalState?.update?.('rocketbrain.results.groupTabs', value);
    await this.vscode.commands?.executeCommand?.('setContext', 'rocketbrain.results.groupTabs', value);
    this.send();
    return value;
  }
  // Close All in the Database Output Options menu closes the result tabs of the tool window.
  async closeAllResultTabs() {
    if (!this.panelView || !this.panelViewReady) return false;
    await this.panelView.webview.postMessage({ type: 'closeAllResultTabs' });
    return true;
  }
  async focusOutputPanel() {
    if (this.windowMode() && this.resultsLocation() !== 'editor' &&
        await this.openResultsWindow({ focus: true })) {
      this.focusRequested = 'focusDatabaseOutput';
      await this.postFocus();
      return;
    }
    this.panelFocusRequested = true;
    await this.vscode.commands.executeCommand('rocketbrain.results.focus');
    this.panelView?.show(false);
    await this.postPanelFocus();
  }
  async focus(type = 'focusResults') {
    if (type === 'focusDatabaseOutput' && this.resultsLocation() === 'editor' && this.inlineView) {
      return this.focusOutputPanel();
    }
    this.focusRequested = type;
    if (this.windowMode() && this.resultsLocation() !== 'editor' &&
        await this.openResultsWindow({ focus: true })) {
      await this.postFocus();
      return;
    }
    if (this.resultsLocation() === 'editor' && this.inlineView) {
      if (await this.openInline(this.queryEditors.get(this.activeResult()), this.activeResult()?.id)) {
        this.inlineView.show(false);
        await this.postFocus();
      } else {
        await this.vscode.window?.showWarningMessage?.('Move the SQL editor back to its original window to reopen the retained in-editor result.');
      }
      return;
    }
    if (type === 'focusDatabaseOutput' || this.resultsLocation() !== 'editor' ||
        !await this.openInline(this.queryEditors.get(this.activeResult()), this.activeResult()?.id)) {
      this.selectDefaultResultsView();
      if (this.onReveal) await this.revealInServices();
      await this.vscode.commands.executeCommand('rocketbrain.results.focus');
      this.panelView?.show(false);
    } else this.inlineView?.show(false);
    await this.postFocus();
  }
  focusDatabaseOutput(target) {
    if (target !== undefined) {
      if (target?.kind !== 'client' || typeof target.sessionId !== 'string' || !target.sessionId ||
          typeof target.label !== 'string' || !target.label) throw Error('Choose a current database client in Services.');
      let record;
      if (target.resultId !== undefined) {
        if (!Number.isSafeInteger(target.resultId)) throw Error('The table result changed. Refresh Services.');
        record = this.history.find(item => item.id === target.resultId && item.sessionId === target.sessionId && !item.closing);
        if (!record) throw Error('The table result changed. Refresh Services.');
      } else if (typeof target.uri === 'string' && target.uri) {
        record = this.history.findLast(item => !item.closing && item.sessionId === target.sessionId &&
          this.queryEditors.get(item)?.uri === target.uri);
      } else throw Error('Choose a current SQL or table client in Services.');
      const logged = target.uri && this.databaseOutput.snapshot().findLast(entry =>
        entry.sessionId === target.sessionId && entry.clientUri === target.uri);
      const clientId = record?.clientId || logged?.clientId || sqlClientId(target.uri, target.sessionId);
      this.activeClientId = clientId;
      this.outputClient = { id: clientId, label: target.label.slice(0, 100),
        sourceLabel: String(target.sourceLabel || record?.sourceLabel || logged?.sourceLabel || 'Data source').slice(0, 100) };
      this.forceOutputClient = true;
      this.sendDatabaseOutput();
      this.sendQueryPlans();
    }
    return this.focus('focusDatabaseOutput');
  }
  activateOutputOnlyForSelectedFile() {
    return this.vscode.workspace?.getConfiguration?.('rocketbrain.database', null)
      ?.get?.('activateOutputOnlyForSelectedFile', true) !== false;
  }
  /** Services has the results view beside its tree: the Output and the tabs of one client, and no others (db/services-window-vscode.js). */
  showClient({ uri, sessionId, clientId: known, label, sourceLabel }) {
    // A console that lost its connection still has the results it got over it.
    const record = this.history.findLast(item => !item.closing && item.surface !== 'table' && (known ? item.clientId === known : this.queryEditors.get(item)?.uri === uri));
    const clientId = known ?? record?.clientId ?? sqlClientId(uri, sessionId);
    this.serviceClientId = this.activeClientId = clientId;
    this.outputClient = { id: clientId, label: String(label).slice(0, 100), sourceLabel: String(sourceLabel || 'Data source').slice(0, 100) };
    this.forceOutputClient = true;
    const hasRows = Boolean(record?.result?.columns?.length);
    if (hasRows) this.selectedResultId = record.id;
    this.sendDatabaseOutput(!hasRows);
    this.sendQueryPlans();
    this.send(hasRows);
  }
  /** With the results in Services the row of the client has to be the chosen one. */
  async revealInServices(clientId = this.activeClientId) {
    if (this.onReveal && clientId && this.globalResultsLocation() === 'services') await this.onReveal(clientId);
  }
  /** Whoever shows the log of Output beside the results view: Services (db/services-window-vscode.js). */
  onOutput(listener) {
    (this.outputListeners ??= new Set()).add(listener);
    return { dispose: () => this.outputListeners.delete(listener) };
  }
  sendDatabaseOutput(selectOutput = false, followEditor = false, selectCompletedClient = false) {
    for (const listener of this.outputListeners ?? []) listener();
    if (this.viewReady || this.panelViewReady) {
      const showTimestamp = this.vscode.workspace?.getConfiguration?.('rocketbrain.database', null)
        ?.get?.('showTimestampForQueryOutput', true) !== false;
      // Editor | General | Console: Use soft wraps in console sets how the Output log starts and what Restore Default Layout returns to.
      const softWrap = this.vscode.workspace?.getConfiguration?.('rocketbrain.editor')?.get?.('consoleSoftWraps', false) === true;
      const sessions = this.clientSessionStates();
      this.sentClientSessions = JSON.stringify(sessions);
      const payload = { type: 'databaseOutput', entries: this.databaseOutput.snapshot(), sessions,
        activeClientId: this.activeClientId, selectedClient: this.outputClient, showTimestamp, softWrap,
        selectClient: this.forceOutputClient, ...(followEditor && { followEditor: true }),
        ...(selectCompletedClient && { selectCompletedClient: true }) };
      if (this.viewReady && this.view) this.view.webview.postMessage({ ...payload,
        ...(selectOutput && this.view !== this.inlineView && { selectOutput: true }) });
      if (this.panelViewReady && this.panelView && this.panelView !== this.view) {
        this.panelView.webview.postMessage({ ...payload, ...(selectOutput && { selectOutput: true }) });
      }
      this.forceOutputClient = false;
    }
  }
  /** The window "Change Page Size" of Desktop, or a field at the top elsewhere. Answers 0 for no limit, and nothing for Cancel. */
  async askPageSize(size) {
    const { commands, window } = this.vscode, standard = this.dataEditorPreferences().pageSize, ask = 'rocketbrain.desktop.pageSize';
    if ((await commands.getCommands(true)).includes(ask)) {
      const answer = await commands.executeCommand(ask, { size, standard });
      return isDefaultPageSize(answer?.size) ? answer.size : undefined;
    }
    const text = await window.showInputBox({ title: 'Change Page Size', prompt: 'Limit page size to. An empty field means no limit.', value: String(size || standard || 500),
      validateInput: value => !value.trim() || /^\d+$/u.test(value.trim()) && isPageSize(Number(value)) ? undefined : 'Enter a whole number from 1 to 2147483647.' });
    return text === undefined ? undefined : Number(text.trim());
  }
  // DataGrip's First, Previous, Next and Last Page run the statement again and read that page from the server,
  // writing it to Output as "500 rows retrieved starting from 501 in 343 ms (execution: 23 ms, fetching: 320 ms)".
  async fetchResultPage(record, skipRows, maxRows, { again = false } = {}) {
    const pager = this.pageFetchers.get(record);
    if (!pager?.fetch || record.closing || record.state !== 'done' || record.paging || !again && (record.editBusy || record.hasDraft || record.review) ||
        !record.result?.columns?.length || !isPageSize(maxRows) || !Number.isSafeInteger(skipRows) || skipRows < 0 && skipRows !== -maxRows) {
      throw Error('This result cannot read another page. Run the statement again.');
    }
    // A longer page is as long as one reading can be, and the next one goes on behind it.
    const most = Math.min(maxRows, mostRowsOf(record.result));
    if (skipRows < 0) skipRows = -most;
    maxRows = most;
    // Other rows take the place of these, and a cell that is changed meanwhile would go with them: no cell opens until they are there.
    record.awaitsRows = true;
    // Last Page: a table counts its rows and reads the last of them, a console reads its statement to the end.
    const toEnd = skipRows < 0 && Boolean(pager.statement);
    if (toEnd) {
      try { await this.countResultRows(record, true); }
      catch (error) { record.awaitsRows = false; this.send(); throw error; }
      skipRows = Math.max(0, record.countedRows - maxRows);
    }
    while (skipRows !== undefined) skipRows = await this._readPage(record, pager, skipRows, maxRows, toEnd);
  }
  /** Reads and shows one page. Answers from where the rows are read once more, because these ended before the last one. */
  async _readPage(record, pager, skipRows, maxRows, toEnd) {
    const last = skipRows < 0;
    const entryId = `${record.id}:page:${crypto.randomUUID()}`;
    record.paging = true;
    const sql = pager.statement?.(skipRows, maxRows);
    this.databaseOutput.begin({ ...record, ...(sql && { sql }), id: entryId, clientUri: pager.clientUri, outputSchema: pager.outputSchema });
    this.sendDatabaseOutput();
    this.send();
    let result, error, next;
    try { result = await pager.fetch(skipRows, maxRows); }
    catch (caught) { error = caught; }
    this.databaseOutput.finish(entryId, last && result ? { ...result, fromEnd: maxRows } : result, error && (error.message || String(error)), result?.state ?? error?.state);
    this.sendDatabaseOutput();
    const isShown = !error && !record.closing && this.history.includes(record);
    if (isShown) {
      record.result = { ...result, startRow: last ? result.startRow ?? 1 : skipRows + 1 };
      // The end of the rows tells their number; a page before it tells that there are more.
      const end = record.result.startRow - 1 + result.rowCount;
      if (last && Number.isSafeInteger(result.totalRowCount)) record.countedRows = result.totalRowCount;
      else if (!result.truncated && (result.rowCount || !skipRows)) record.countedRows = end;
      else if (!(record.countedRows > end)) record.countedRows = undefined;
      if (result.truncated) record.seenRows = Math.max(record.seenRows ?? 0, end + 1);
      if (sql) record.sql = sql;
      record.pageLimit = maxRows;
      record.sessionState = result.state;
      record.chart = result.columns?.length ? { revision: ++this.resultSequence, numeric: numericColumns(result),
        integer: integerColumns(result), temporal: temporalColumns(result), binary: binaryColumns(result) } : undefined;
      record.mapColumns = mapColumns(result);
      // Large values ended the reading of a table before its last row: as many rows as fitted are read once more, from its end.
      const from = record.countedRows - result.rowCount;
      if (toEnd && result.truncated && from > skipRows) next = from;
    }
    // Between the two readings nothing else begins, and the page is not told that they are over.
    record.paging = record.awaitsRows = next !== undefined;
    if (isShown) this.resultPaged?.(record.id);
    this.send();
    if (error) throw error;
    return next;
  }
  /** The tab of a table that has a connection of its own (live-table.js). `pager` reads its pages. */
  beginLiveTable({ key, table, schema, kind, sql, source, clientId, dialect, address, panel, pager }) {
    const id = this.begin(sql, source, { dialect, readOnly: false, table, tableKey: key, surface: 'table' }), record = this.history.find(item => item.id === id);
    Object.assign(record, { live: true, tableSchema: schema, tableKind: kind, clientLabel: `${record.clientLabel} [${record.sourceLabel}]`, ...(clientId && { clientId }), ...(address && { address }) });
    this.pageFetchers.set(record, pager);
    try { this.openTablePanel(id, panel); } catch (error) { this.dropTableResult(id); throw error; }
    return id;
  }
  /** The data source of an open table was given another name. */
  nameTableSource(id, name) {
    const record = this.history.find(item => item.id === id && item.live), label = String(name).slice(0, 100), before = ` [${record?.sourceLabel}]`;
    if (!record || record.sourceLabel === label || !record.clientLabel.endsWith(before)) return;
    Object.assign(record, { source: label, sourceLabel: label, clientLabel: `${record.clientLabel.slice(0, -before.length)} [${label}]` });
    const panel = this.tablePanels.get(id)?.panel;
    if (panel) panel.title = this.tableTitle(record);
    if (panel && this.locatedTable?.id === id) void this.vscode.commands?.executeCommand?.('setContext', 'rocketbrain.navigationPath', JSON.stringify(tablePath(record)));
    this.send();
  }
  /** Writes the first statement of a table to Output. Answers what writes its outcome. */
  logLiveTable(record, sql) {
    const id = `${record.id}:first:${crypto.randomUUID()}`;
    this.databaseOutput.begin({ ...record, id, sql, outputSchema: this.pageFetchers.get(record)?.outputSchema });
    this.sendDatabaseOutput();
    return (result, error) => {
      this.databaseOutput.finish(id, result, error && (error.message || String(error)), result?.state ?? error?.state);
      this.sendDatabaseOutput();
    };
  }
  noteLiveTable(record, text, state) {
    this.databaseOutput.note({ ...record, id: `note:${crypto.randomUUID()}` }, text, state);
    this.sendDatabaseOutput();
    this.sendClientSessions();
  }
  /** Output shows the client of the table tab in front. */
  followTable(record) {
    if (!record || record.closing || this.activeClientId === record.clientId) return;
    this.activeClientId = record.clientId;
    this.outputClient = undefined;
    // Its rows are in the editor, so the tool window has only the Output of this client to show.
    this.sendDatabaseOutput(true);
    this.sendQueryPlans();
  }
  /** Another condition or changed rows: how many there are is not known any more. */
  forgetCount(record) { record.countedRows = record.seenRows = undefined; }
  /** Runs the statement of a result again and shows the same page of it. */
  async reloadResult(id) {
    const record = this.history.find(item => item.id === id);
    if (!record) throw Error('This result tab is no longer available.');
    await this.fetchResultPage(record, (record.result?.startRow ?? 1) - 1, record.pageLimit ?? 500, { again: true });
  }
  /** Writes a statement that the grid of a result sends to the Output of its console. Answers what writes its outcome. */
  logStatement(record, sql) {
    const id = `${record.id}:grid:${crypto.randomUUID()}`, pager = this.pageFetchers.get(record);
    this.databaseOutput.begin({ ...record, id, sql, clientUri: pager?.clientUri, outputSchema: pager?.outputSchema });
    this.sendDatabaseOutput();
    return (outcome, error) => {
      this.databaseOutput.finish(id, outcome && { columns: [], rows: [], ...outcome }, error && (error.message || String(error)));
      this.sendDatabaseOutput();
    };
  }
  // DataGrip's Count Rows runs a COUNT statement on the server and writes it to Output as "completed in 3 ms".
  // `goesOn`: the last page is read right behind it.
  async countResultRows(record, goesOn = false) {
    const pager = this.pageFetchers.get(record);
    if (!pager?.count || record.closing || record.state !== 'done' || record.paging || !record.result?.columns?.length) {
      throw Error('Count Rows is not available for this result.');
    }
    const entryId = `${record.id}:count:${crypto.randomUUID()}`;
    record.paging = true;
    this.databaseOutput.begin({ ...record, id: entryId, sql: pager.count.sql, clientUri: pager.clientUri, outputSchema: pager.outputSchema });
    this.sendDatabaseOutput();
    this.send();
    let result, error;
    try { result = await pager.count.run(); }
    catch (caught) { error = caught; }
    const count = Number(result?.rows?.[0]?.[0]);
    if (!error && !(Number.isSafeInteger(count) && count >= 0)) error = Error('The server did not return a row count.');
    record.paging = goesOn && !error;
    this.databaseOutput.finish(entryId, error ? undefined : { durationMs: result.durationMs },
      error && (error.message || String(error)), result?.state ?? error?.state);
    this.sendDatabaseOutput();
    if (!error && !record.closing && this.history.includes(record)) record.countedRows = count;
    this.send();
    if (error) throw error;
  }
  recordTableBrowse(id, result) {
    const record = this.history.find(item => item.id === id);
    if (!record || typeof result?.browse?.sql !== 'string') return false;
    const entryId = `${id}:browse:${crypto.randomUUID()}`;
    this.databaseOutput.begin({ id: entryId, clientId: record.clientId, clientLabel: record.clientLabel,
      sessionId: record.sessionId,
      sourceLabel: record.sourceLabel, source: record.source + ' · Table browse', sql: result.browse.sql });
    this.databaseOutput.finish(entryId, result);
    this.sendDatabaseOutput();
    return true;
  }
  sendQueryPlans() {
    const payload = { type: 'queryPlans', entries: this.queryPlans, activeClientId: this.activeClientId };
    if (this.viewReady) this.view?.webview.postMessage(payload);
    if (this.panelViewReady && this.panelView !== this.view) this.panelView?.webview.postMessage(payload);
  }
  async openQueryPlanDiagram(id) {
    const plan = this.queryPlans.find(item => item.id === id);
    if (!plan) throw Error('The selected query plan is no longer available.');
    const previous = this.queryPlanDiagrams.get(id);
    if (previous) { previous.reveal?.(); return previous; }
    const v = this.vscode;
    if (typeof v.window?.createWebviewPanel !== 'function') throw Error('The query plan diagram editor is unavailable.');
    const panel = v.window.createWebviewPanel('rocketbrain.queryPlanDiagram', 'Query Plan Diagram · ' + plan.clientLabel,
      { viewColumn: v.ViewColumn?.Beside || 2, preserveFocus: false }, { enableScripts: false, localResourceRoots: [] });
    const nonce = crypto.randomBytes(18).toString('base64');
    panel.webview.html = planDiagramHtml(plan, nonce);
    this.queryPlanDiagrams.set(id, panel);
    panel.onDidDispose?.(() => { if (this.queryPlanDiagrams.get(id) === panel) this.queryPlanDiagrams.delete(id); });
    return panel;
  }
  async publishQueryPlan(report, { sourceUri, sessionId, sourceLabel, clientLabel, queryFingerprint } = {}) {
    if (typeof report?.raw !== 'string' || !report.raw || Buffer.byteLength(report.raw, 'utf8') > 512 * 1024) {
      throw Error('A captured query plan is required.');
    }
    const clientId = sqlClientId(sourceUri || clientLabel || 'SQL console', sessionId);
    const plan = { id: crypto.randomUUID(), clientId, clientLabel: String(clientLabel || 'SQL console').slice(0, 100),
      sessionId, clientUri: sourceUri, sourceLabel: String(sourceLabel || 'Data source').slice(0, 100),
      engine: String(report.engine || ''), measured: Boolean(report.measured), capturedAt: new Date().toISOString(),
      queryFingerprint: /^[a-f0-9]{64}$/.test(queryFingerprint || '') ? queryFingerprint : undefined,
      raw: report.raw, nodes: Array.isArray(report.nodes) ? report.nodes.slice(0, 400).map(node => ({
        id: node.id, parentId: node.parentId, depth: node.depth, name: node.name,
        costs: node.costs, rows: node.rows, actual: node.actual, tags: node.tags, expressions: node.expressions,
        // SQLite writes its own Params, Raw Desc and properties, as DataGrip shows them.
        ...typeof node.params === 'string' && { params: node.params.slice(0, 2000) }, ...typeof node.desc === 'string' && { desc: node.desc.slice(0, 2000) },
        ...Array.isArray(node.properties) && { properties: node.properties.slice(0, 40) }
      })) : [], warnings: Array.isArray(report.warnings) ? report.warnings.slice(0, 20) : [],
      ...report.rawTable && Array.isArray(report.rawTable.columns) && Array.isArray(report.rawTable.rows) && { rawTable: { columns: report.rawTable.columns.slice(0, 40), rows: report.rawTable.rows.slice(0, 5000) } } };
    plan.flames = { total: flameSegments(plan.nodes, 'total'), startup: flameSegments(plan.nodes, 'startup') };
    this.queryPlans.push(plan);
    if (this.queryPlans.length > 8) this.queryPlans.shift();
    this.activeClientId = clientId;
    this.sendQueryPlans();
    await this.focus('focusQueryPlan');
    return plan.id;
  }
  followQueryEditor(editor) {
    const uri = editor?.document?.uri?.toString?.();
    if (!uri) {
      this.inlineVisible = false;
      for (const view of this.inlineViews.values()) view.inlineVisible = false;
      this.inlineView = null;
      this.selectDefaultResultsView();
      if (this.inlineViews.size) void this.vscode.commands?.executeCommand?.('rocketbrain.desktop.inlineResults.hide');
      this.send();
      return;
    }
    const sessionId = this.querySessionForEditor?.(editor);
    const record = this.history.findLast(item => this.queryEditors.get(item)?.uri === uri &&
      (sessionId === undefined || item.sessionId === sessionId));
    const clientId = record?.clientId || sqlClientId(uri, sessionId);
    if ((record || sessionId || this.queryPlans.some(item => item.clientId === clientId) ||
      this.databaseOutput.snapshot().some(item => item.clientId === clientId)) && clientId !== this.activeClientId) {
      this.activeClientId = clientId;
      this.outputClient = undefined;
      this.sendDatabaseOutput(false, true);
      this.sendQueryPlans();
      const selected = this.activeResult();
      if (record && !selected?.hasDraft && !selected?.editBusy && selected?.state !== 'running') {
        this.selectedResultId = record.id;
        this.send();
      }
    }
    if (this.resultsLocation(uri) === 'editor') {
      const matching = this.history.filter(item => item.surface !== 'table' && !item.closing && !this.queryPanels.has(item.id) &&
        this.queryEditors.get(item)?.uri === uri && Number.isSafeInteger(this.queryEditors.get(item)?.afterLineNumber) &&
        (sessionId === undefined || item.sessionId === sessionId));
      this.inlineVisible = false;
      for (const view of this.inlineViews.values()) view.inlineVisible = false;
      this.inlineView = null;
      this.selectDefaultResultsView();
      const generation = this.inlineFollowGeneration = (this.inlineFollowGeneration || 0) + 1;
      if (matching.length) {
        this.selectedResultId = matching.at(-1).id;
        void (async () => {
          await this.vscode.commands?.executeCommand?.('rocketbrain.desktop.inlineResults.hide');
          for (const item of matching) {
            if (generation !== this.inlineFollowGeneration ||
                this.vscode.window?.activeTextEditor?.document?.uri?.toString?.() !== uri) break;
            await this.openInline(this.queryEditors.get(item), item.id);
          }
        })();
      } else void this.vscode.commands?.executeCommand?.('rocketbrain.desktop.inlineResults.hide');
    } else {
      this.inlineFollowGeneration = (this.inlineFollowGeneration || 0) + 1;
      this.inlineVisible = false;
      for (const view of this.inlineViews.values()) view.inlineVisible = false;
      this.inlineView = null;
      this.selectDefaultResultsView();
      if (this.inlineViews.size) void this.vscode.commands?.executeCommand?.('rocketbrain.desktop.inlineResults.hide');
      this.send();
    }
  }
  activeResult() {
    return this.history.find(record => record.id === this.selectedResultId && record.surface !== 'table' && !record.closing)
      ?? this.history.findLast(record => record.surface !== 'table' && !record.closing);
  }
  actionContext() {
    if (!this.viewReady || !this.view?.visible) return null;
    const selected = this.activeResult();
    const editor = selected && this.queryEditors.get(selected);
    return {
      view: this.viewGeneration,
      result: selected?.id,
      revision: selected?.chart?.revision,
      copy: this.exportable(selected),
      source: Boolean(editor && (this.canFocusQueryEditor?.(editor) ?? true))
    };
  }
  requireActionTarget(expected) {
    const live = this.actionContext();
    if (!live || !expected || live.view !== expected.view || live.result !== expected.result ||
        live.revision !== expected.revision || !Number.isSafeInteger(live.result)) {
      throw Error('The current result changed. Open Context Actions again.');
    }
    return this.activeResult();
  }
  /** Whose rows a result has, as its statements name it, and the SQL of its source. */
  statementTarget(record) {
    const { naming } = record.result, fields = record.result.fields || [], first = fields[0], { dialect = 'mysql' } = record;
    const oneTable = first?.originalTable && fields.length === record.result.columns.length && fields.every(field => field.originalTable === first.originalTable && field.schema === first.schema);
    return { dialect, naming, table: oneTable ? [first.schema, first.originalTable].filter(Boolean).map(name => quoteName(name, dialect, naming)).join('.') : 'MY_TABLE' };
  }
  /** What the Export Data window has to know of a result. A statement that only reads is run again for all of its rows (see begin); the others give those that were read. */
  exportedGrid(record) {
    if (!this.exportable(record)) throw Error('Select completed result rows and apply or discard drafts before exporting.');
    const { result } = record, target = this.statementTarget(record), table = target.table !== 'MY_TABLE' && [result.fields[0].schema, result.fields[0].originalTable].filter(Boolean), read = this.pageFetchers.get(record)?.read;
    return { name: table ? table.join('_') : 'result', shown: table ? table.join('.') : record.tabName || `Result ${record.id}`, ...target, columns: resultColumns(result), fields: result.fields, rows: result.rows, ...(record.sql && !record.sqlTruncated && { statement: record.sql }),
      ...(read ? { read } : result.cut && { cut: result.cut }) };
  }
  /** What the Import window has to know of a result for Copy to Database…: what Export Data does, with its statement, its place and whether all of its rows are here. */
  copiedGrid(record) {
    const grid = this.exportedGrid(record), { result } = record, pager = this.pageFetchers.get(record), live = record.surface === 'table', schema = pager?.outputSchema || record.tableSchema || undefined;
    // The statement of a table reads one page of it.
    const sql = pager?.statement ? pager.statement(0) : record.sqlTruncated ? undefined : record.sql, source = this.sourceIdOf?.(record);
    return { ...grid, columns: result.columns, edit: result.edit, title: live ? record.tableName : record.tabName || record.tableLabel || `Result ${record.id}`, sql, place: `${schema ? `${schema} ` : ''}[${record.sourceLabel}]`,
      all: !result.truncated && !(result.startRow > 1), ...(source !== undefined && { source }), ...(schema && { schema }) };
  }
  /** What is said where rows are taken of which some values were read only in part, undefined for whole ones. `taken`: 'copied', 'saved'. `inside(row, column)` tells which values were taken. */
  cutNote(record, taken, inside = () => true) {
    const count = (record.result.cut ?? []).filter(([row, column]) => inside(row, column)).length;
    return count ? `Only the beginning of ${count === 1 ? `one of the ${taken} values` : `${count} of the ${taken} values`} was read from the database.${this.pageFetchers.get(record)?.read ? ' Export Data to File writes whole values.' : ''}` : undefined;
  }
  /** Says that a copy has only the beginning of some values. */
  warnOfCut(record, inside) {
    const note = this.cutNote(record, 'copied', inside);
    if (note) void this.vscode.window.showWarningMessage(note);
  }
  dataExtractor() {
    const chosen = this.context?.globalState?.get?.('rocketbrain.database.dataExtractor', 'csv');
    const formats = formatsOf(this.vscode);
    return listExtractors(formats).has(chosen) ? chosen : formats[0].id;
  }
  /** The columns that the statements of an extractor leave out: those the server computes, and those it numbers. */
  skippedColumns() {
    const saved = this.context?.globalState?.get?.('rocketbrain.database.skippedColumns');
    return { computed: saved?.computed !== false, generated: saved?.generated === true };
  }
  extractChoices() { const { computed, generated } = this.skippedColumns(); return { computed: !computed, generated: !generated, formats: formatsOf(this.vscode) }; }
  /** Opens a new query console of the same data source with the statement of a result. */
  async copyQueryToConsole(record) {
    if (!record.sql?.trim() || record.sqlTruncated) throw Error('The captured SQL was shortened. Open the source editor to copy the complete query.');
    const source = this.sourceIdOf?.(record);
    if (!this.queryConsole || source === undefined) throw Error('The data source of this result has no query console.');
    await this.queryConsole(source, record.sql.trim() + '\n');
  }
  /** What is asked for one cell, or for two: the rest of its value, the values of the table it leads to, a file for it, and the two side by side. */
  async cellWork(record, msg, answer) {
    const { result } = record, grid = this.cellGrid?.has?.(record.id) ? this.cellGrid : undefined, column = result?.edit?.columns?.[msg.column];
    if (msg.type === 'compareCells') {
      const cells = Array.isArray(msg.cells) && msg.cells.length === 2 ? msg.cells : [], isThere = ([row, at]) => Number.isSafeInteger(row) && Number.isSafeInteger(at) && Array.isArray(result?.rows?.[row]) && at >= 0 && at < result.columns.length;
      const shown = value => value === null || value === undefined ? '<null>' : typeof value !== 'object' ? String(value) : typeof value.hex === 'string' ? '0x' + value.hex : JSON.stringify(value);
      if (!cells.length || !cells.every(cell => Array.isArray(cell) && isThere(cell))) throw Error('Choose two cells of the result.');
      await compareCells(this.vscode, cells.map(([row, at]) => ({ name: `${result.columns[at]}, row ${(result.startRow ?? 1) + row}`, text: shown(result.rows[row][at]) })));
      this.warnOfCut(record, (row, at) => cells.some(cell => cell[0] === row && cell[1] === at));
      return;
    }
    if (msg.type === 'referencedValues') {
      // A completion that fails is none. What is wrong shows when the value is submitted.
      const values = await Promise.resolve(grid?.referenced(record.id, msg)).catch(() => undefined) ?? [];
      await answer({ type: 'referencedValues', column: msg.column, serial: msg.serial, values });
      return;
    }
    if (!grid || result.edit?.modelId !== msg.modelId || !column) throw Error('The rows changed. Choose the cell again.');
    if (msg.type === 'loadFullCell') { await grid.loadCell(record.id, msg); return; }
    const given = await pickCellFile(this.vscode, column);
    if (given !== undefined && record.result?.edit?.modelId === msg.modelId) await answer({ type: 'cellFile', serial: msg.serial, text: given });
  }
  /** What a display type is kept under: the data source and the column with its table. */
  displayTypeKey(record, index) {
    const field = record.result?.fields?.[index], isTable = Boolean(record.tableName), name = field?.originalName || record.result?.columns?.[index];
    return JSON.stringify([this.sourceIdOf?.(record) ?? '', isTable ? record.tableSchema ?? '' : field?.schema ?? '', isTable ? record.tableName : field?.originalTable ?? '', name]);
  }
  keptDisplayTypes() { const kept = this.context?.globalState?.get?.('rocketbrain.database.displayTypes'); return Array.isArray(kept) ? kept : []; }
  async keepDisplayType(record, index, type) {
    if (!Number.isSafeInteger(index) || index < 0 || index >= (record.result?.columns.length ?? 0) || !['number', 'seconds', 'milliseconds', 'microseconds'].includes(type)) throw Error('Choose a display type of a column.');
    const key = this.displayTypeKey(record, index), others = this.keptDisplayTypes().filter(item => item?.[0] !== key);
    await this.context?.globalState?.update?.('rocketbrain.database.displayTypes', [...others, ...(type === 'number' ? [] : [[key, type]])].slice(-500));
  }
  /** The display types that were chosen for the columns of a result before, by their places. */
  displayTypesOf(record) {
    const kept = new Map(this.keptDisplayTypes());
    if (!kept.size || !record.result?.columns?.length) return undefined;
    const found = record.result.columns.flatMap((_, index) => { const type = kept.get(this.displayTypeKey(record, index)); return type ? [[index, type]] : []; });
    return found.length ? Object.fromEntries(found) : undefined;
  }
  aggregator() {
    const chosen = this.context?.globalState?.get?.('rocketbrain.database.aggregator', 'SUM');
    return aggregators.has(chosen) ? chosen : 'SUM';
  }
  /** Where the panel with Record, Value and Aggregates stands, and the aggregators that are off. */
  sidePanel() {
    const saved = this.context?.globalState?.get?.('rocketbrain.database.sidePanel');
    return { place: saved?.place === 'bottom' ? 'bottom' : 'right', off: Array.isArray(saved?.off) ? saved.off.filter(name => aggregators.has(name)) : [] };
  }
  // What a press on the status bar's Aggregator or Grid Position means for the grid that has reported last.
  async gridStatusAction(action) {
    if (aggregators.has(action)) await this.context.globalState?.update?.('rocketbrain.database.aggregator', action);
    await statusGrid?.webview.postMessage({ type: 'gridStatusAction', action });
  }
  async copyResult(record, extractor) {
    if (!this.exportable(record)) throw Error('Select completed result rows and apply or discard drafts before copying.');
    // Export Table to Clipboard writes the whole captured result with the chosen data extractor.
    if (extractor !== undefined) {
      await this.vscode.env.clipboard.writeText(createResultExtract(record.result, extractor, { ...this.statementTarget(record), ...this.extractChoices() }));
      this.warnOfCut(record);
      return { resultId: record.id };
    }
    await this.vscode.env.clipboard.writeText([record.result.columns, ...record.result.rows]
      .map(row => row.map(tsvField).join('\t')).join('\n'));
    this.warnOfCut(record);
    return { resultId: record.id };
  }
  async copySelection(record, { revision, row, rows, column, columns }) {
    if (!this.exportable(record) || !Number.isSafeInteger(revision) || record.chart?.revision !== revision) {
      throw Error('The captured result changed. Select the cell or row again after resolving any drafts.');
    }
    // A selection of several columns is written by the chosen data extractor, in the order the grid shows its rows and columns.
    if (columns !== undefined) {
      const { result } = record, chosen = (list, count) => Array.isArray(list) && list.length && list.length <= count && new Set(list).size === list.length && list.every(index => Number.isSafeInteger(index) && index >= 0 && index < count);
      if (!chosen(rows, result.rows.length) || !chosen(columns, result.columns.length)) throw Error('Choose rows and columns from the captured result.');
      await this.vscode.env.clipboard.writeText(createResultExtract({ columns: columns.map(index => result.columns[index]), rows: rows.map(index => columns.map(at => result.rows[index][at])),
        fields: result.fields && columns.map(index => result.fields[index]), edit: result.edit }, this.dataExtractor(), { ...this.statementTarget(record), ...this.extractChoices() }));
      const copied = new Set(rows);
      this.warnOfCut(record, (index, at) => copied.has(index) && columns.includes(at));
      return;
    }
    // A selected column copies its values one per line, in the order the grid shows them.
    if (rows !== undefined) {
      if (!Array.isArray(rows) || !rows.length || rows.length > record.result.rows.length || !Number.isSafeInteger(column) ||
          column < 0 || column >= record.result.columns.length ||
          rows.some(index => !Number.isSafeInteger(index) || index < 0 || index >= record.result.rows.length)) {
        throw Error('Choose a column from the captured result.');
      }
      await this.vscode.env.clipboard.writeText(rows.map(index => spreadsheetText(record.result.rows[index][column])).join('\n'));
      const copied = new Set(rows);
      this.warnOfCut(record, (index, at) => at === column && copied.has(index));
      return;
    }
    if (!Number.isSafeInteger(row) || row < 0 || row >= record.result.rows.length ||
        (column !== undefined && (!Number.isSafeInteger(column) || column < 0 || column >= record.result.columns.length))) {
      throw Error('Choose a cell or row from the captured result.');
    }
    const values = record.result.rows[row];
    await this.vscode.env.clipboard.writeText(column === undefined ? values.map(tsvField).join('\t') : spreadsheetText(values[column]));
    this.warnOfCut(record, (index, at) => index === row && (column === undefined || at === column));
  }
  captureCellDocumentation(record, { revision, rowNumber, column, modelId, rowId, windowId, view } = {}) {
    const result = record?.result;
    if (!this.history.includes(record) || record.closing || record.state !== 'done' ||
        record.hasDraft || record.review || record.editBusy ||
        !Number.isSafeInteger(revision) || revision !== record.chart?.revision ||
        !Number.isSafeInteger(rowNumber) || !Number.isSafeInteger(column) ||
        column < 0 || column >= result?.columns?.length ||
        modelId !== (result.edit || result.relatedRows)?.modelId ||
        windowId !== result.browse?.window?.id) {
      throw Error('The captured result changed. Select the cell again.');
    }
    const index = rowNumber - firstRowNumber(result);
    if (index < 0 || index >= result.rows.length ||
        rowId !== (result.edit || result.relatedRows)?.rowIds?.[index] ||
        !Array.isArray(result.rows[index]) || result.rows[index].length <= column) {
      throw Error('The selected row changed. Select the cell again.');
    }
    return { resultId: record.id, revision, rowNumber, column,
      columnName: result.columns[column],
      columnType: result.edit?.columns?.[column]?.type || result.fields?.[column]?.type,
      sourceLabel: record.sourceLabel, value: result.rows[index][column],
      // What the grid's value popup showed; the Documentation tool window checks its shape.
      ...(view && typeof view === 'object' && JSON.stringify(view).length <= 262144 && { view }) };
  }
  async openCellQuickLink(record, { revision, rowNumber, column, modelId, rowId, windowId, linkKind, trigger } = {}) {
    const result = record?.result;
    if (!this.vscode.workspace?.isTrusted || !this.history.includes(record) || record.closing || record.state !== 'done' ||
        record.hasDraft || record.review || record.editBusy ||
        !Number.isSafeInteger(revision) || revision !== record.chart?.revision ||
        !Number.isSafeInteger(rowNumber) || !Number.isSafeInteger(column) ||
        column < 0 || column >= result?.columns?.length ||
        windowId !== result.browse?.window?.id) {
      throw Error('The captured result changed. Select the cell again.');
    }
    const index = rowNumber - firstRowNumber(result);
    const model = result.edit || result.relatedRows;
    if (index < 0 || index >= result.rows.length ||
        modelId !== model?.modelId || rowId !== model?.rowIds?.[index] ||
        !Array.isArray(result.rows[index]) || result.rows[index].length <= column) {
      throw Error('The selected row changed. Select the cell again.');
    }
    const value = result.rows[index][column];
    const preferences = this.dataEditorPreferences(), url = cellLink(value, preferences.links.assumeHttp);
    if (!url) throw Error(/^\s*[a-z]+:\/\/[^/]*@/iu.test(value) ? 'Links containing credentials cannot be opened here.' : 'This cell is not a supported link.');
    const toolbarAction = trigger === undefined;
    if (!toolbarAction && !['f4', 'click'].includes(trigger)) throw Error('Unsupported cell link action.');
    // A click opens only what the settings allow.
    const isAllowed = trigger !== 'click' || preferences.links[url.kind];
    const isWeb = url.kind !== 'file' && isAllowed && (!toolbarAction || preferences.quickActionOpenUrl);
    const isLocalFile = url.kind === 'file' && isAllowed && (!toolbarAction || preferences.quickActionOpenFile);
    if (!['url', 'file'].includes(linkKind) || (toolbarAction && !preferences.showQuickActionsPopupToolbar) ||
        linkKind !== (isWeb ? 'url' : isLocalFile ? 'file' : undefined)) {
      throw Error('This link action is no longer available for the selected cell.');
    }
    if (linkKind === 'url') {
      const opened = await this.vscode.env.openExternal(this.vscode.Uri.parse(url.href));
      if (opened === false) throw Error('The system browser did not open this URL.');
    } else {
      await this.vscode.commands.executeCommand('revealFileInOS', this.vscode.Uri.parse(url.href));
    }
  }
  /** The console of an output client, shown so that its transaction commands find it. */
  async showClientConsole(clientId) {
    const v = this.vscode, uri = this.clientSessions?.().find(item => sqlClientId(item.uri, item.sessionId) === clientId)?.uri ??
      this.queryEditors.get(this.history.findLast(item => item.clientId === clientId && !item.closing && this.queryEditors.has(item)))?.uri;
    const document = uri && v.workspace?.textDocuments?.find(item => item.uri?.toString?.() === uri && !item.isClosed);
    if (!document || v.workspace?.isTrusted !== true) throw Error('Open the client console to change its transaction.');
    if (v.window?.activeTextEditor?.document !== document) {
      const visible = v.window?.visibleTextEditors?.find(editor => editor.document === document);
      await v.window.showTextDocument(document, { preserveFocus: true, preview: false, ...(visible && { viewColumn: visible.viewColumn }) });
    }
    return document;
  }
  async setOutputTransactionMode(clientId, mode) {
    if (await this.tableTransaction?.(clientId, mode)) return;
    const v = this.vscode, document = await this.showClientConsole(clientId);
    const observed = await v.commands.executeCommand('rocketbrain.consoleToolbar.transactionState', document.uri);
    const enabled = mode === 'auto';
    const state = observed?.autocommit === enabled ? observed : await v.commands.executeCommand('rocketbrain.consoleToolbar.setAutocommit',
      { resource: document.uri, observed, enabled });
    const autocommit = typeof state?.autocommit === 'boolean' ? state.autocommit : enabled;
    for (const item of this.history) {
      if (item.sessionState && item.sessionId !== undefined && item.clientId === clientId) item.sessionState = { ...item.sessionState, autocommit };
    }
    this.send();
  }
  async returnToQuery(id = this.activeResult()?.id) {
    const record = this.history.find(item => item.id === id && !item.closing);
    const editor = record && this.queryEditors.get(record);
    if (editor) return this.focusQueryEditor?.(editor);
  }
  async rerunResultSql(id) {
    const record = this.history.find(item => item.id === id && !item.closing);
    const owner = record && this.queryEditors.get(record);
    if (!record || record.surface === 'table' || record.state !== 'done' || !owner?.uri ||
        !record.sql?.trim() || record.sqlTruncated || !this.vscode.workspace?.isTrusted ||
        typeof this.focusQueryEditor !== 'function') {
      throw Error('The captured SQL cannot be rerun from this result. Open its source console and run it there.');
    }
    await this.focusQueryEditor(owner);
    const editor = this.vscode.window?.activeTextEditor;
    const document = editor?.document;
    if (document?.uri?.toString?.() !== owner.uri || document.isClosed || document.languageId !== 'sql' ||
        record.sessionId !== undefined && this.querySessionForEditor?.(editor) !== record.sessionId) {
      throw Error('The source SQL console or database session changed. Open the original console before rerunning.');
    }
    const source = document.getText(), sql = this.editorSql.get(record) ?? record.sql;
    const matches = [];
    for (let at = source.indexOf(sql); at !== -1; at = source.indexOf(sql, at + sql.length)) {
      matches.push(at);
      if (matches.length > 100) break;
    }
    let match = matches.length === 1 ? matches[0] : undefined;
    if (matches.length > 1 && Number.isSafeInteger(owner.afterLineNumber)) {
      const anchored = matches.filter(at => document.positionAt(at + sql.length).line + 1 === owner.afterLineNumber);
      if (anchored.length === 1) match = anchored[0];
    }
    if (match === undefined) throw Error('The captured SQL is missing or ambiguous in its source. Select the intended statement in the editor.');
    const version = document.version;
    editor.selection = new this.vscode.Selection(document.positionAt(match), document.positionAt(match + sql.length));
    if (document.isClosed || document.version !== version ||
        this.vscode.window?.activeTextEditor !== editor) {
      throw Error('The SQL editor changed while preparing the query. Select the statement and run it again.');
    }
    return this.vscode.commands.executeCommand('rocketbrain.runQuery', document.uri);
  }
  openResultsInNewTab() {
    const setting = this.vscode.workspace?.getConfiguration?.('rocketbrain.database', null);
    // Host-only unit fixtures without a configuration API retain their explicit
    // history behavior. Rocketbrain Desktop contributes a false default.
    return setting?.get?.('openResultsInNewTab', false) ?? true;
  }
  reusableQuery(sql) {
    try {
      const { first } = validateQuery(sql, { readOnly: true });
      return first === 'SELECT' || first === 'WITH';
    } catch {
      return false;
    }
  }
  begin(sql, source, { readOnly = true, sessionId, tableLayoutConnection, table, tableKey, surface, externalTable, scriptCapture, relatedOrigin, queryEditor, cancelQuery, catalogIdentity, outputSchema, fetchPage, countRows, readRows, pageLimit, editorSql, clientName, followsResult, newTab, run, dialect, title } = {}) {
    const active = this.activeResult();
    const editorResults = this.resultsLocation(queryEditor?.uri) === 'editor';
    const clientKey = table ? `table-result:${this.sequence + 1}` : sessionId || source;
    const clientId = queryEditor?.uri && !table ? sqlClientId(queryEditor.uri, sessionId) :
      crypto.createHash('sha256').update(String(clientKey)).digest('hex').slice(0, 16);
    // DataGrip puts a new result in the tab of the console's last one once it arrives; a statement that fails or returns
    // no rows leaves that tab as it is.
    let reusable;
    if (queryEditor?.uri && !scriptCapture && !relatedOrigin && !table && !tableLayoutConnection && !followsResult &&
        this.reusableQuery(sql) && !(newTab ?? this.openResultsInNewTab())) {
      const free = this.history.filter(record => record.clientId === clientId && !(run && this.runs.get(record) === run) &&
        record.sessionId === sessionId && record.source === source &&
        this.queryEditors.get(record)?.uri === queryEditor.uri &&
        (!editorResults ||
          this.queryEditors.get(record)?.afterLineNumber === queryEditor.afterLineNumber) &&
        !record.scriptCapture && !record.relatedOrigin &&
        this.reusableQuery(record.sql) && record.state === 'done' &&
        Boolean(record.result?.columns?.length) && (!record.result.edit || record.result.edit.direct === true) &&
        !record.tabPinned && !record.closing && !this.queryPanels.has(record.id) && !this.protectedResult(record));
      // The statements of one run keep a tab each. The next run takes them over in their order.
      const last = free.at(-1), before = last && this.runs.get(last);
      reusable = before ? free.find(record => this.runs.get(record) === before) : last;
    }
    if (surface === 'table') {
      if (this.history.filter(record => record.surface === 'table').length >= 12) {
        throw Error('Close a table data editor before opening another table. Up to twelve tables can remain open.');
      }
    } else while (this.history.filter(record => record.surface !== 'table').length >= mostResults) {
      const free = record => record.surface !== 'table' && record.id !== relatedOrigin?.id && record !== reusable &&
        !record.closing && !record.tabPinned && !this.queryPanels.has(record.id) && !this.protectedResult(record);
      // Statements without a result have no tab, so they go before any tab does.
      const hidden = this.history.findIndex(record => free(record) && this.queryEditors.has(record) && !record.result?.columns?.length);
      const removable = hidden >= 0 ? hidden : this.history.findIndex(free);
      if (removable < 0) throw new Error(`All ${mostResults} result tabs are pinned or contain active work. Unpin or close a result before opening another.`);
      const [removed] = this.history.splice(removable, 1);
      this.releaseAllRetiredQueryPanels(removed.id);
      this.disposeInlineView(removed.id);
      this.resultClosed?.(removed.id);
    }
    const sourceLabel = String(source || 'Data source').split(' · ')[0].slice(0, 100);
    const clientLabel = !table && clientName || outputClientLabel(queryEditor, table, source);
    const record = { id: ++this.sequence, sql: sql.slice(0, 4000), sqlTruncated: sql.length > 4000,
      source, state: 'running', readOnly, sessionId,
      clientId, clientLabel, sourceLabel, ...(surface === 'table' && { surface, tableKey, tableName: table,
        ...(externalTable && { externalTable: true }) }), ...(dialect && dialect !== 'mysql' && { dialect }), ...(pageLimit && { pageLimit }) };
    // The comment before a statement names its tab, as if its user had renamed it.
    if (title) record.tabName = resultName(title) || undefined;
    if (editorSql) this.editorSql.set(record, editorSql);
    if (reusable) this.replacedTabs.set(record, reusable);
    if (run) this.runs.set(record, run);
    if (scriptCapture) record.scriptCapture = scriptCapture;
    if (relatedOrigin) record.relatedOrigin = relatedOrigin;
    if (queryEditor) this.queryEditors.set(record, queryEditor);
    if (cancelQuery) this.queryCancellations.set(record, cancelQuery);
    // A page, a count and an export run the statement again, so it may only read. That is asked here once, of the whole statement:
    // what the record keeps of it is shortened.
    if ((fetchPage || countRows) && surface !== 'table') {
      this.pageFetchers.set(record, { ...(runsAgain(sql, dialect) && { fetch: fetchPage, count: countRows, read: readRows }), outputSchema, clientUri: queryEditor?.uri });
    }
    if (catalogIdentity) this.objectCatalogs.set(record, catalogIdentity);
    const key = resultTableKey(tableLayoutConnection, table);
    if (key) this.layoutKeys.set(record, { key, table });
    this.history.push(record);
    const activeEditor = this.vscode.window?.activeTextEditor;
    const selectedEditorUri = activeEditor?.document?.uri?.toString?.();
    const selectedSessionId = activeEditor && this.querySessionForEditor?.(activeEditor);
    const selectedQuery = (!queryEditor?.uri || !selectedEditorUri || selectedEditorUri === queryEditor.uri) &&
      (selectedSessionId === undefined || sessionId === selectedSessionId);
    if (surface !== 'table') {
      if (selectedQuery) {
        this.activeClientId = clientId;
        this.selectedResultId = active?.result?.edit && !active.result.edit.direct && !active.readOnly && this.history.includes(active) ? active.id : record.id;
      }
      // A CALL is one line of Output, whatever number of results it has.
      if (!followsResult) this.databaseOutput.begin({ ...record, clientUri: queryEditor?.uri, outputSchema });
      this.sendDatabaseOutput();
    }
    this.send(surface !== 'table' && selectedQuery);
    return record.id;
  }
  endQueryCancellation(id) {
    const record = this.history.find(item => item.id === id);
    if (record && this.queryCancellations.delete(record)) {
      (this.inlineViews.get(id) || this.view)?.webview.postMessage({ type: 'resultQueryNoLongerCancellable', id });
    }
  }
  protectedResult(record) { return Boolean(record.state === 'running' || record.editBusy || record.hasDraft || record.review || record.result?.edit && !record.result.edit.direct && !record.readOnly || record.sessionState?.outcomeUnknown); }
  setResultTab(id, { name, pinned } = {}) {
    const record = this.history.find(item => item.id === id);
    if (!record || record.closing || record.state === 'running' || record.editBusy) throw Error('Choose a completed result tab.');
    const normalizedName = name === undefined ? undefined : resultName(name);
    if (pinned !== undefined && typeof pinned !== 'boolean') throw Error('Choose whether to pin the current result.');
    if (normalizedName !== undefined) record.tabName = normalizedName || undefined;
    if (pinned !== undefined) record.tabPinned = pinned || undefined;
    const detached = this.queryPanels.get(id);
    if (detached) detached.panel.title = record.tabName || record.tableLabel || `Result ${id}`;
    this.send();
    return { id, name: record.tabName, pinned: record.tabPinned === true };
  }
  /** The grids Compare Data can take: the results, then the tables that are open. */
  comparableGrids() {
    const open = this.history.filter(record => !record.closing && record.state === 'done' && record.result?.columns?.length), table = record => record.surface === 'table';
    return [...open.filter(record => !table(record)), ...open.filter(table)].map(record => {
      const name = table(record) ? this.tablePanels.get(record.id)?.panel.title || record.tableName : record.tabName || record.tableLabel || `Result ${record.id}`;
      let told = false;
      // Two values that begin alike are shown as equal, so it is said once of each grid that it has only the beginning of some.
      const tell = count => {
        if (count && !told) void this.vscode.window.showWarningMessage(`Only the beginning of ${count === 1 ? 'one value' : `${count} values`} of ${name} was read from the database. What follows it is not compared.`);
        told = true;
      };
      return { id: record.id, name, read: () => { tell(record.result.cut?.length); return { columns: record.result.columns, rows: record.result.rows, numeric: record.chart?.numeric }; } };
    });
  }
  hasResult(id) { return this.history.some(record => record.id === id); }
  findStatement(resultId,index,resultSet) {
    return this.history.find(record=>!record.closing&&record.scriptCapture?.resultId===resultId&&
      record.scriptCapture.index===index&&record.scriptCapture.resultSet===resultSet)?.id;
  }
  async activateResult(id, selection) {
    const record = this.history.find(item => item.id === id && !item.closing);
    const detached = this.queryPanels.get(id);
    if (detached) {
      detached.panel.reveal?.(undefined, false);
      return detached.panel.webview.postMessage({ type: 'activateResult', id,
        ...(selection ? { modelId: selection.modelId, rowId: selection.rowId } : {}) });
    }
    if (record?.surface === 'table') {
      const panel = this.openTablePanel(id);
      return panel.webview.postMessage({ type: 'activateResult', id,
        ...(selection ? { modelId: selection.modelId, rowId: selection.rowId } : {}) });
    }
    if (record) {
      const owner = this.queryEditors.get(record);
      if (this.inlineView && this.view === this.inlineView && owner) {
        const activeEditor = this.vscode.window?.activeTextEditor;
        const activeUri = activeEditor?.document?.uri?.toString?.();
        const activeSession = activeEditor && this.querySessionForEditor?.(activeEditor);
        if (activeUri !== owner.uri || activeSession !== undefined && activeSession !== record.sessionId) {
          await this.returnToQuery(id);
          const focused = this.vscode.window?.activeTextEditor;
          if (focused?.document?.uri?.toString?.() !== owner.uri) return false;
        }
        this.selectedResultId = id;
        if (!await this.openInline(owner, id)) return false;
      }
      this.selectedResultId = id;
      return this.view?.webview.postMessage({ type: 'activateResult', id,
        ...(selection ? { modelId: selection.modelId, rowId: selection.rowId } : {}) });
    }
  }
  exportable(record) {
    return Boolean(record?.state === 'done' && record.result?.columns.length && this.history.includes(record) && !record.closing &&
      !record.editBusy && !record.hasDraft && !record.review && !record.sessionState?.outcomeUnknown);
  }
  exportSnapshot(id, format, destination) {
    const record = this.history.find(item => item.id === id);
    if (!this.exportable(record)) throw Error('Select a completed result and apply or discard drafts before exporting.');
    return createResultExport(record.result, format, destination);
  }
  analyzeSnapshot(id, options, revision) {
    const record = this.history.find(item => item.id === id);
    if (!this.exportable(record) || (revision !== undefined && record.chart?.revision !== revision)) {
      throw Error('Choose a current captured result and apply or discard drafts before analysis.');
    }
    return analyzeResult(record.result, options);
  }
  mapSnapshot(id, column, revision) {
    const record = this.history.find(item => item.id === id);
    if (!this.exportable(record) || (revision !== undefined && record.chart?.revision !== revision)) {
      throw Error('Choose the current captured result and apply or discard drafts before opening its map.');
    }
    return mapResult(record.result, column);
  }
  compareDatasets(targetId, sourceId, mapping, revisions = {}) {
    const target = this.history.find(record => record.id === targetId);
    const source = this.history.find(record => record.id === sourceId);
    if (source === target || ![target, source].every(record => this.exportable(record)) ||
        (revisions.target !== undefined && revisions.target !== target.chart.revision) ||
        (revisions.source !== undefined && revisions.source !== source.chart.revision)) {
      throw Error('Choose two current completed results and apply or discard drafts before comparing.');
    }
    const comparison = compareCaptures(target.result, source.result, mapping);
    // The beginning of a value would pass for the whole one, and be staged as the new value of the other table.
    const part = mapping.find(pair => target.result.cut?.some(([, column]) => column === pair.target) || source.result.cut?.some(([, column]) => column === pair.source));
    if (part) throw Error(`Only the beginning of ${target.result.columns[part.target]} was read, so it cannot be compared.`);
    const reviewId = crypto.randomUUID();
    this.comparisons.set(target, { reviewId, comparison, source, sourceResult: source.result, targetResult: target.result });
    return { ...comparison.report, reviewId, sourceId, sourceRevision: source.chart.revision, targetRevision: target.chart.revision };
  }
  async stageDatasetComparison(id, { reviewId, rows, modelId, draftRevision, requestId } = {}) {
    const target = this.history.find(record => record.id === id);
    const saved = this.comparisons.get(target);
    if (!saved || saved.reviewId !== reviewId || !this.exportable(target)) {
      throw Error('Compare the current destination and source before staging changes.');
    }
    const assertFresh = () => {
      if (this.comparisons.get(target) !== saved || !this.exportable(saved.source) || saved.source.result !== saved.sourceResult ||
          saved.source.sessionState?.inTransaction || !this.history.includes(target) ||
          target.result !== saved.targetResult || target.hasDraft || target.review || target.closing) {
        throw Error('The compared results or their drafts changed. Compare again using a committed source capture.');
      }
    };
    assertFresh();
    if (!this.datasetAction) throw Error('Open an editable table to stage synchronization.');
    const changes = selectDatasetChanges(saved.comparison, rows);
    await this.datasetAction(id, { changes, modelId, draftRevision, requestId, assertFresh });
    if (this.comparisons.get(target) === saved) this.comparisons.delete(target);
  }
  layoutKey(record) {
    if (this.vscode.workspace?.isTrusted === false || !this.layouts.available || !record?.result?.edit) return undefined;
    const layout = this.layoutKeys.get(record);
    return layout && layout.table === record.result.edit.table ? layout.key : undefined;
  }
  savedLayout(id) {
    const record = this.history.find(item => item.id === id), key = this.layoutKey(record);
    return key ? structuredClone(this.layouts.read(key)) : undefined;
  }
  async saveLayout(id, modelId, columns) {
    const record = this.history.find(item => item.id === id), key = this.layoutKey(record);
    if (!key || record.closing || record.result.edit.modelId !== modelId) throw Error('Open the current table preview before saving columns.');
    await this.layouts.write(key, columns, record.result.columns);
    this.send();
  }
  filterRecord(id, modelId) {
    const record = this.history.find(item => item.id === id), result = record?.result;
    const key = this.layoutKey(record);
    if (!key || !result.browse || record.closing || record.editBusy || (modelId !== undefined && result.edit.modelId !== modelId)) return undefined;
    return { key, result, columns: result.edit.columns };
  }
  savedFilters(id) {
    const entry = this.filterRecord(id);
    return entry ? this.filters.list(entry.key, entry.columns) : [];
  }
  async saveFilterPreset(id, modelId, name) {
    const entry = this.filterRecord(id, modelId);
    if (typeof modelId !== 'string' || !entry) throw Error('Choose the current table preview before saving its filters.');
    await this.filters.save(entry.key, name, entry.result.browse.filters, entry.columns);
    this.send();
  }
  async removeFilterPreset(id, modelId, name) {
    const entry = this.filterRecord(id, modelId);
    if (typeof modelId !== 'string' || !entry) throw Error('Choose the current table preview before removing saved filters.');
    await this.filters.remove(entry.key, name);
    this.send();
  }
  sortRecord(id, modelId) {
    const entry = this.filterRecord(id, modelId);
    return entry?.result.browse.sortOptions ? entry : undefined;
  }
  savedSorts(id) {
    const entry = this.sortRecord(id);
    return entry ? this.sorts.list(entry.key, entry.columns, entry.result.browse.sortOptions) : [];
  }
  async saveSortPreset(id, modelId, name) {
    const entry = this.sortRecord(id, modelId);
    if (typeof modelId !== 'string' || !entry) throw Error('Choose the current table preview before saving its sort.');
    const { sort, sortOptions } = entry.result.browse;
    await this.sorts.save(entry.key, name, sort, entry.columns, sortOptions);
    this.send();
  }
  async removeSortPreset(id, modelId, name) {
    const entry = this.sortRecord(id, modelId);
    if (typeof modelId !== 'string' || !entry) throw Error('Choose the current table preview before removing a saved sort.');
    await this.sorts.remove(entry.key, name);
    this.send();
  }
  /** Writes a line of its own to the Output of a console. */
  noteClient({ uri, sessionId, source, clientName }, text, state) {
    this.databaseOutput.note({ id: `note:${crypto.randomUUID()}`, clientId: sqlClientId(uri, sessionId), clientLabel: clientName || outputClientLabel({ uri }, undefined, source), sessionId, source, clientUri: uri }, text, state);
    this.sendDatabaseOutput();
  }
  /** Writes a statement to the Output of a console that opens no result tab, and shows that console there. Answers what writes its outcome. */
  logClient({ uri, sessionId, source, clientName, outputSchema }, sql) {
    const id = `evaluate:${crypto.randomUUID()}`, clientId = this.activeClientId = sqlClientId(uri, sessionId);
    this.outputClient = undefined;
    this.databaseOutput.begin({ id, clientId, clientLabel: clientName || outputClientLabel({ uri }, undefined, source), sessionId, source, clientUri: uri, outputSchema, sql });
    this.sendDatabaseOutput();
    return (result, error) => {
      this.databaseOutput.finish(id, result, error && (error.message || String(error)), result?.state ?? error?.state);
      this.sendDatabaseOutput();
    };
  }
  /** The transaction state of the open consoles by output client, for the Tx, Commit and Roll back buttons of Output. */
  clientSessionStates() {
    return Object.fromEntries((this.clientSessions?.() ?? []).map(({ uri, sessionId, clientId, ...state }) => [clientId ?? sqlClientId(uri, sessionId), state]));
  }
  sendClientSessions() {
    const sessions = this.clientSessionStates(), key = JSON.stringify(sessions);
    if (key === this.sentClientSessions) return;
    this.sentClientSessions = key;
    for (const view of new Set([this.viewReady && this.view, this.panelViewReady && this.panelView])) view && view.webview.postMessage({ type: 'clientSessions', sessions });
  }
  finish(id, result, error, sessionState, elapsedMs) {
    const record = this.history.find(h => h.id === id);
    if (record) {
      this.queryCancellations.delete(record);
      record.state = error ? 'error' : 'done';
      record.result = result;
      record.error = error;
      record.sessionState = sessionState || result?.state;
      record.elapsedMs = elapsedMs ?? result?.durationMs;
      // H2 sends the whole plan in one cell. A column named PLAN in an
      // ordinary query still follows the usual grid settings.
      if (record.dialect === 'h2' && result?.columns?.length === 1 && result.columns[0] === 'PLAN' &&
          result.rows?.length === 1 && words(record.sql, 'h2')[0]?.word === 'EXPLAIN') record.multilinePlan = true;
      record.tableLabel = singleTable(result, record.sql) ?? (result?.edit?.direct && result.edit.table && result.edit.canEdit ? [result.edit.schema, result.edit.table].filter(Boolean).join('.').slice(0, 100) : undefined);
      const replaced = this.replacedTabs.get(record);
      this.replacedTabs.delete(record);
      if (replaced && result?.columns?.length && this.history.includes(replaced) && !replaced.tabPinned && !replaced.closing &&
          !this.queryPanels.has(replaced.id) && !this.protectedResult(replaced)) {
        this.history.splice(this.history.indexOf(replaced), 1);
        record.takesPlaceOf = replaced.id;
        this.releaseAllRetiredQueryPanels(replaced.id);
        this.disposeInlineView(replaced.id);
        this.resultClosed?.(replaced.id);
      }
      record.chart = result?.columns?.length ? { revision: ++this.resultSequence, numeric: numericColumns(result),
        integer: integerColumns(result), temporal: temporalColumns(result), binary: binaryColumns(result) } : undefined;
      record.mapColumns = mapColumns(result);
      if (record.surface !== 'table' && this.databaseOutput.finish(id, result, error, record.sessionState)) {
        const selectCompletedClient = !this.activateOutputOnlyForSelectedFile();
        if (selectCompletedClient) {
          this.activeClientId = record.clientId;
          this.outputClient = undefined;
          this.forceOutputClient = false;
        }
        this.sendDatabaseOutput(this.queryEditors.has(record) && record.clientId === this.activeClientId &&
          !result?.columns?.length, false, selectCompletedClient);
        if (selectCompletedClient) this.sendQueryPlans();
      }
      this.send();
    }
  }
  /** Settles when a result is neither read nor changed any more, or when it is gone. */
  async whenIdle(record) {
    while (this.history.includes(record) && this.isBusy(record)) await new Promise(resolve => { this.idleWaiters.push(resolve); });
  }
  isBusy(record) { return Boolean(record.paging || record.editBusy || record.state === 'running'); }
  editState(id, patch) {
    const record = this.history.find(item => item.id === id);
    if (record) {
      Object.assign(record, patch);
      if (patch.hasDraft === false) { record.localDraft = undefined; record.localDraftUnavailable = undefined; }
      this.send();
    }
  }
  webviewRecord(record) {
    const { spatial, ...result } = record.result || {};
    const hasQueryEditor = this.queryEditors.has(record);
    const canCancelQuery = record.state === 'running' && this.queryCancellations.has(record) && this.vscode.workspace?.isTrusted === true;
    const canOpenTableDdl = Boolean(this.canOpenDefinition?.(record)) || record.surface === 'table' && Boolean(this.openObjectDefinition &&
      this.objectCatalogs.has(record) && record.result?.edit?.table);
    const pager = (record.live || record.surface !== 'table') && record.state === 'done' && Boolean(record.result?.columns?.length) &&
      this.vscode.workspace?.isTrusted === true ? this.pageFetchers.get(record) : undefined;
    const canFetchPages = Boolean(pager?.fetch), canCountRows = Boolean(pager?.count), displayTypes = this.displayTypesOf(record);
    const canCopyToConsole = Boolean(this.queryConsole && record.state === 'done' && record.sql?.trim() && !record.sqlTruncated && this.sourceIdOf?.(record) !== undefined);
    if (displayTypes || canCopyToConsole) record = { ...record, ...(spatial && { result }), ...(displayTypes && { displayTypes }), ...(canCopyToConsole && { canCopyToConsole }) };
    if (spatial || hasQueryEditor || canCancelQuery || canOpenTableDdl || canFetchPages || canCountRows) record = { ...record, ...(spatial && { result }),
      ...(hasQueryEditor && { hasQueryEditor }), ...(canCancelQuery && { canCancelQuery }),
      ...(canOpenTableDdl && { canOpenTableDdl }), ...(canFetchPages && { canFetchPages, canReload: true }), ...(canCountRows && { canCountRows }) };
    const key = this.layoutKey(record);
    return key ? { ...record, tableLayout: { key, columns: this.layouts.read(key) || [] },
      ...(record.result.browse && { filterPresets: this.filters.list(key, record.result.edit.columns) }),
      ...(record.result.browse?.sortOptions && { sortPresets: this.sorts.list(key, record.result.edit.columns, record.result.browse.sortOptions) }) } : record;
  }
  /**
   * Posts the state of results. Of a large one a page gets the rows once, with a number: later states name the number, and the page goes on with what
   * it has. A page that does not show a result, as the one in the editor of another statement, gets none of its rows.
   */
  postHistory(webview, message) {
    const given = this.givenRows.get(webview), sent = new Map(), shown = message.visibleResultIds;
    const history = message.history.map(record => {
      const { result } = record;
      if (!Array.isArray(result?.rows) || !isLarge(result.rows)) return record;
      if (shown && !shown.includes(record.id)) return { ...record, result: { ...result, rows: [], cut: undefined, cutSizes: undefined } };
      const model = result.edit?.rowIds ? 'edit' : 'relatedRows', { rows, cut, cutSizes } = result, rowIds = result[model]?.rowIds, had = given?.get(record.id);
      const isSame = had?.rows === rows && had.rowIds === rowIds && had.cut === cut && had.cutSizes === cutSizes, number = isSame ? had.number : ++this.rowsGiven;
      sent.set(record.id, { rows, cut, cutSizes, rowIds, number });
      if (!isSame) return { ...record, result: { ...result, rowsNumber: number } };
      return { ...record, result: { ...result, rows: undefined, cut: undefined, cutSizes: undefined, sameRows: number, ...(rowIds && { [model]: { ...result[model], rowIds: undefined } }) } };
    });
    this.givenRows.set(webview, sent);
    return webview.postMessage({ ...message, history });
  }
  sendTablePanel(entry) {
    if (!entry.ready) return;
    const record = this.history.find(item => item.id === entry.id && item.surface === 'table' && !item.closing);
    if (record) this.postHistory(entry.panel.webview, { type: 'results', history: [this.webviewRecord(record)],
      selectedResultId: record.id, activeClientId: record.clientId, showResults: true,
      workspaceTrusted: this.vscode.workspace?.isTrusted === true,
      dataEditorPreferences: this.dataEditorPreferences() });
  }
  sendQueryPanel(entry) {
    if (!entry.ready) return;
    const record = this.history.find(item => item.id === entry.id && item.surface !== 'table' && !item.closing);
    if (record) this.postHistory(entry.panel.webview, { type: 'results',
      history: this.history.filter(item => item.surface !== 'table' && !item.closing).map(item => this.webviewRecord(item)),
      visibleResultIds: [record.id], selectedResultId: record.id, activeClientId: record.clientId,
      showResults: true, workspaceTrusted: this.vscode.workspace?.isTrusted === true,
      dataEditorPreferences: this.dataEditorPreferences() });
  }
  send(showResults = false) {
    const history = this.history.filter(record => record.surface !== 'table').map(record => this.webviewRecord(record));
    const dataEditorPreferences = this.dataEditorPreferences();
    const workspaceTrusted = this.vscode.workspace?.isTrusted === true;
    // In Services only the tabs of the chosen client stand beside the tree.
    const ofClient = this.globalResultsLocation() === 'services' ? this.serviceClientId : undefined;
    const panelVisibleResultIds = this.inlineViews.size || this.queryPanels.size || ofClient ? this.history.filter(record => {
      if (record.surface === 'table' || record.closing || ofClient && record.clientId !== ofClient) return false;
      if (this.queryPanels.has(record.id)) return false;
      const owner = this.queryEditors.get(record);
      return !(owner?.uri && this.resultsLocation(owner.uri) === 'editor' && this.inlineViews.has(record.id));
    }).map(record => record.id) : undefined;
    for (const inlineView of this.inlineViews.values()) {
      if (!inlineView.inlineReady) continue;
      this.postHistory(inlineView.webview, { type: 'results', history, visibleResultIds: [inlineView.inlineResultId],
        selectedResultId: inlineView.inlineResultId, activeClientId: this.activeClientId,
        dataEditorPreferences, workspaceTrusted,
        ...(showResults && inlineView === this.view && { showResults: true }) });
    }
    const groupTabs = this.outputGroupTabs();
    if (this.panelView) this.postHistory(this.panelView.webview, { type: 'results', history,
      selectedResultId: this.activeResult()?.id, activeClientId: this.activeClientId,
      dataEditorPreferences, workspaceTrusted, groupTabs,
      ...(panelVisibleResultIds && { visibleResultIds: panelVisibleResultIds }), ...(ofClient && { besideServices: true }),
      outputOnly: this.resultsLocation() === 'editor' && this.inlineViews.size > 0 ||
        this.view === this.windowView,
      ...(showResults && this.panelView === this.view && { showResults: true }) });
    if (this.windowView) this.postHistory(this.windowView.webview, { type: 'results', history,
      selectedResultId: this.activeResult()?.id, activeClientId: this.activeClientId,
      dataEditorPreferences, workspaceTrusted, groupTabs,
      ...(panelVisibleResultIds && { visibleResultIds: panelVisibleResultIds }),
      ...(showResults && this.windowView === this.view && { showResults: true }) });
    for (const entry of this.tablePanels.values()) this.sendTablePanel(entry);
    for (const entry of this.queryPanels.values()) this.sendQueryPanel(entry);
    for (const look of this.idleWaiters.splice(0)) look();
  }
}
module.exports = { ResultsView, sqlClientId };
