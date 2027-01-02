'use strict';
(() => {
  const vscode = acquireVsCodeApi();
  const canOpenObjectDefinition = document.body.dataset.resultObjectDefinition === 'true';
  const centralTable = document.body.dataset.resultSurface === 'table';
  const inEditorResult = document.body.dataset.resultSurface === 'inline';
  const detachedResult = document.body.dataset.resultSurface === 'query-tab';
  const outputSurface = document.body.dataset.resultSurface === 'output';
  // The editor tab of a table: the toolbar, the paging and the grid of a console result, with WHERE and ORDER BY above the rows.
  const liveTable = document.body.dataset.liveTable === 'true';
  // The table of this tab, by which it is found again after a restart.
  let tableAddress = vscode.getState?.()?.table;
  let history = [], visibleResultIds = null, outputOnly = false, currentId = null, editingCell = null, pendingImplicitCell = null, requestSequence = 0;
  let workspaceTrusted = false;
  let databaseOutputEntries = [], queryPlans = [], activeClientId, clientFilter = 'active', selectedOutputClient, outputClients = new Map(), clientSessions = {};
  let showOutputTimestamp = true, consoleSoftWrap = false;
  const planViewState = new Map();
  let renderedWindow, scrollTop = 0;
  let gridTabCell;
  // Whether the rows on screen take changes now; renderTools decides it.
  let gridWritable = false;
  let quickCell;
  const paintedRows = new Set();
  let menuCell, cellSubmenuParent, extractorCell;
  // BEGIN toolbar icons. What the toolbar buttons show: a few strokes on a square of 16, and for some a filled part, in the colour of
  // the button. The signs are the names the buttons were made with. Nothing of the page is used up to END, so that a test can run it.
  const toolShapes = {
    '▦': ['M2.5 3.5h11v9h-11zM2.5 6.5h11M6.5 6.5v6'], '⌁': ['M2.5 12 6 7.5l3 2.5 4.5-6'], '↻': ['M13 8a5 5 0 1 1-1.6-3.7M13.2 2.4v2.4h-2.4'], '↺': ['M3 8a5 5 0 1 0 1.6-3.7M2.8 2.4v2.4h2.4'],
    '◷': ['M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM8 5v3.2l2 1.3'], '■': ['', 'M4 4h8v8H4z'], '+': ['M8 3v10M3 8h10'], '−': ['M3 8h10'], '—': ['M3 8h10'],
    '↶': ['M4 6.5h5.5a3 3 0 0 1 0 6H7M6.3 4 3.8 6.5 6.3 9'], '◉': ['M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z', 'M8 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'],
    '↑': ['M8 13V3M4 7l4-4 4 4'], '✓': ['M3 8.5 6.5 12 13 5'], '⊤': ['M5.5 2.5h5M6.5 2.5v4l-2 3h7l-2-3v-4M8 9.5v4'], '⌕': ['M7 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM10 10l3.5 3.5'],
    '▽': ['M2.5 3.5h11L9.3 8.5v4l-2.6 1v-5z'], '▣': ['M3 3.5h10v9H3zM5.5 6.5h5M5.5 9.5h5'], '◐': ['M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z', 'M8 2.5a5.5 5.5 0 0 0 0 11z'],
    '◑': ['M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z', 'M8 2.5a5.5 5.5 0 0 1 0 11z'], '◎': ['M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM8 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'],
    '⧉': ['M3 6h7v7H3zM6 6V3h7v7h-3'], '⤓': ['M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10'], '⇉': ['M2.5 5.5h9M9 3l2.5 2.5L9 8M2.5 10.5h9M9 8l2.5 2.5L9 13'],
    '⇆': ['M2.5 5.5h10M10 3l2.5 2.5L10 8M13.5 10.5h-10M6 8l-2.5 2.5L6 13'], '☷': ['M3 3h2.5v10H3zM6.75 3h2.5v10h-2.5zM10.5 3H13v10h-2.5z'],
    '⚙': ['M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM8 1.8v1.7M8 12.5v1.7M1.8 8h1.7M12.5 8h1.7M3.6 3.6l1.2 1.2M11.2 11.2l1.2 1.2M3.6 12.4l1.2-1.2M11.2 4.8l1.2-1.2'],
    '⋮': ['', 'M8 2.3a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zM8 6.8a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zM8 11.3a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z'],
    '◫': ['M2.5 3.5h11v9h-11zM8 3.5v9'], '↩': ['M2.5 4h9a2.5 2.5 0 0 1 0 5H6M8 6.5 5.5 9 8 11.5M2.5 12.5h2'], '⎙': ['M4.5 6V2.5h7V6M4.5 11.5h-2V6h11v5.5h-2M4.5 9.5h7v4h-7z'],
    '≡': ['M3 4.5h10M3 8h7M3 11.5h4'], '×': ['M4 4l8 8M12 4l-8 8'], '↗': ['M5 11l6-6M6.5 5H11v4.5'], '⌫': ['M6 3.5h7.5v9H6L2 8zM8.5 6.5l3 3M11.5 6.5l-3 3'],
    // The marks of the choices of a field: a column, and the key of a table.
    pencil: ['M3 13l.6-2.8 7.2-7.2 2.2 2.2-7.2 7.2L3 13zM9.4 4.4l2.2 2.2'], sum: ['M11.5 4.5v-2h-7L8 8l-3.5 5.5h7v-2'],
    column: ['M4.5 2.5h7v11h-7zM4.5 6h7M4.5 9.5h7'], key: ['M5.5 6a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8 8.5h6M12 8.5v2.2M14 8.5v1.6']
  };
  /** The drawing of a sign as an element of `page`, or nothing for a sign that has none. */
  function drawnSign(page, sign) {
    if (!Object.hasOwn(toolShapes, sign)) return undefined;
    const [strokes, filled] = toolShapes[sign], make = (name, attributes) => { const element = page.createElementNS('http://www.w3.org/2000/svg', name); for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value); return element; };
    const svg = make('svg', { viewBox: '0 0 16 16', width: '16', height: '16', 'aria-hidden': 'true', focusable: 'false' });
    if (strokes) svg.append(make('path', { d: strokes, fill: 'none', stroke: 'currentColor', 'stroke-width': '1.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    if (filled) svg.append(make('path', { d: filled, fill: 'currentColor' }));
    return svg;
  }
  // END toolbar icons
  /** Gives a toolbar button its drawing. A sign that has none stays the character it is. */
  function toolIcon(button, sign) {
    const svg = drawnSign(document, sign);
    if (!svg) { button.dataset.icon = sign; return; }
    svg.style.verticalAlign = 'middle';
    button.removeAttribute('data-icon');
    button.prepend(svg);
    // A button that was made elsewhere gets a new text now and then: the drawing stays.
    new MutationObserver(() => { if (svg.parentNode !== button) button.prepend(svg); }).observe(button, { childList: true });
  }
  // The rows of a menu that have the sign of a toolbar button, and the tabs of results. A sign is no part of the text.
  const menuSigns = { Edit: 'pencil', 'Show Record View': '▣', 'Show Aggregate View': 'sum', 'Revert Selected': '↶', Copy: '⧉', 'Add Row': '+', 'Delete Row': '−', 'Delete Rows': '−',
    'Full-Text Search…': '⌕', 'Export Table to Clipboard': '⤓', 'Set Local Filter': '▽', 'Load Full Cell': '↻', 'Open URL': '↗', 'Open File URI': '↗' };
  function signBefore(element, sign) {
    const svg = sign && drawnSign(document, sign);
    if (!svg) return;
    svg.classList.add('result-text-sign');
    element.prepend(svg);
  }
  // BEGIN table query field. The colours, the brackets and the choices of the WHERE and ORDER BY fields of a table. Nothing of the
  // page is used up to END, so that a test can run it.
  const queryField = (() => {
    const WORDS = new Set(('ALL AND ANY AS ASC BETWEEN BINARY BY CASE CAST COLLATE CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP DESC DISTINCT DIV ELSE END ESCAPE EXISTS FALSE FIRST GLOB GROUP HAVING ILIKE IN INTERVAL IS ' +
      'ISNULL LAST LIKE LIMIT MATCH MOD NOT NOTNULL NULL NULLS OFFSET OR ORDER REGEXP RLIKE SELECT SIMILAR SOME THEN TO TRUE UNKNOWN WHEN XOR').split(' '));
    const PIECE = /(\s+)|(--[^\n]*|\/\*[^]*?(?:\*\/|$))|('(?:[^']|'')*'?)|("(?:[^"]|"")*"?|`(?:[^`]|``)*`?)|(0x[0-9a-f]+|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)|([A-Za-z_\u0080-\uffff][\w$\u0080-\uffff]*)|([()[\]{}])|([^])/giy;
    const KINDS = [undefined, 'space', 'comment', 'string', 'name', 'number', 'word', 'bracket', 'sign'];
    /** The pieces of a line of SQL, one behind the other: [{ start, end, kind }], kind as in KINDS or 'keyword'. */
    function pieces(text) {
      const found = [];
      PIECE.lastIndex = 0;
      for (let match; (match = PIECE.exec(text));) {
        const kind = KINDS[match.findIndex((part, at) => at && part !== undefined)];
        found.push({ start: match.index, end: PIECE.lastIndex, kind: kind === 'word' && WORDS.has(match[0].toUpperCase()) ? 'keyword' : kind });
      }
      return found;
    }
    const PAIRS = { '(': ')', '[': ']', '{': '}' }, OPENS = { ')': '(', ']': '[', '}': '{' };
    /** The places of the bracket at the caret and of the one that closes or opens it: [first, second], or nothing. The one before the caret counts first. */
    function pairAt(text, caret, list = pieces(text)) {
      const brackets = list.filter(piece => piece.kind === 'bracket'), at = brackets.findIndex(piece => piece.end === caret) >= 0 ? brackets.findIndex(piece => piece.end === caret) : brackets.findIndex(piece => piece.start === caret);
      if (at < 0) return undefined;
      const sign = text[brackets[at].start], forward = Object.hasOwn(PAIRS, sign), other = forward ? PAIRS[sign] : OPENS[sign];
      for (let next = at + (forward ? 1 : -1), depth = 0; next >= 0 && next < brackets.length; next += forward ? 1 : -1) {
        const seen = text[brackets[next].start];
        if (seen === sign) depth++;
        else if (seen === other && !depth--) return forward ? [brackets[at].start, brackets[next].start] : [brackets[next].start, brackets[at].start];
      }
      return undefined;
    }
    /** The word the caret stands in or behind: { from, to, typed }, or nothing in a text, a comment, a number and between words. */
    function wordAt(text, caret, list = pieces(text)) {
      const piece = list.find(item => item.start < caret && caret <= item.end);
      return piece && ['word', 'keyword'].includes(piece.kind) ? { from: piece.start, to: piece.end, typed: text.slice(piece.start, caret) } : undefined;
    }
    /** The choices for what was typed: those that begin with it, then those that have it inside, each group in the order of `list`. */
    function choose(list, typed, most = 50) {
      const wanted = typed.toLowerCase(), begins = [], holds = [];
      for (const item of list) { const at = item.label.toLowerCase().indexOf(wanted); if (!at) begins.push(item); else if (at > 0) holds.push(item); }
      return [...begins, ...holds].slice(0, most);
    }
    /** The text with a choice written over `from`..`to`, and where the caret stands then: between the brackets of a function. */
    function accept(text, from, to, item) {
      const insert = item.insert ?? item.label, stop = insert.indexOf('$0'), written = insert.replace('$0', '');
      return { text: text.slice(0, from) + written + text.slice(to), caret: from + (stop < 0 ? written.length : stop) };
    }
    return { pieces, pairAt, wordAt, choose, accept };
  })();
  // END table query field
  // The bar is built while this file is read, before the lines below it: what its fields need stands here.
  // The icon colour of a keyword is that of plain text in the standard themes; this is the one the SQL Generator writes keywords in.
  const fieldColours = { keyword: 'var(--vscode-debugTokenExpression-name, #cf8e6d)', string: 'var(--vscode-debugTokenExpression-string, #6aab73)', number: 'var(--vscode-debugTokenExpression-number, #2aacb8)',
    comment: 'var(--vscode-descriptionForeground)', column: 'var(--vscode-symbolIcon-fieldForeground, #c77dbb)' };
  const tableFields = {};
  // DataGrip's extractors in the order of its Export Data window, each with the extension of its file and its choices (db/result-extract.js).
  // HTML (js) stays disabled: the original showed nothing for it either, without the engine its script needs.
  const usualExtractors = [['insert', 'SQL Inserts', 'sql'], ['sql-updates', 'SQL Updates', 'sql'], ['where-clause', 'Where Clause', 'sql'],
    ['xlsx', 'Excel (xlsx)', 'xlsx'], ['csv', 'CSV', 'csv'], ['tsv', 'TSV', 'tsv'],
    ['pipe', 'Pipe-separated', 'txt'], ['semicolon', 'Semicolon-separated', 'txt'],
    ['csv-groovy', 'CSV', 'csv'], ['html-groovy', 'HTML (groovy)', 'html'], ['html-js', 'HTML (js)'], ['json', 'JSON', 'json'],
    ['markdown', 'Markdown', 'md'], ['one-row', 'One-row', 'sql'], ['pretty', 'Pretty', 'txt'], ['python-dataframe', 'Python-DataFrame', 'py'],
    ['sql-insert-multirow', 'SQL-Insert-Multirow', 'sql'], ['sql-insert-statements', 'SQL-Insert-Statements', 'sql'], ['xml', 'XML', 'xml']];
  const usualCsvFormats = usualExtractors.filter(([id]) => ['csv', 'tsv', 'pipe', 'semicolon'].includes(id)).map(([id, label]) => [id, label]);
  // The formats of Settings | Database | CSV Formats, in their order.
  let csvFormats = usualCsvFormats;
  const exportDataChoices = () => usualExtractors.flatMap(choice => choice[0] === 'csv' ? csvFormats.map(([id, label]) => [id, label, 'csv']) : usualCsvFormats.some(([id]) => id === choice[0]) ? [] : [choice]);
  const extractorName = id => exportDataChoices().find(([known, , extension]) => known === id && extension && id !== 'xlsx')?.[1];
  let dataExtractor = document.body.dataset.dataExtractor || 'csv';
  const skippedColumns = { computed: (document.body.dataset.skippedColumns ?? 'computed').split(' ').includes('computed'), generated: (document.body.dataset.skippedColumns ?? '').split(' ').includes('generated') };
  const isDesktop = document.body.dataset.desktop === 'true';
  function takeCsvFormats(formats) {
    const next = (Array.isArray(formats) ? formats : []).filter(item => Array.isArray(item) && typeof item[0] === 'string' && typeof item[1] === 'string' && item[0] && item[1]).map(([id, label]) => [id, label.slice(0, 100)]);
    csvFormats = next.length ? next : usualCsvFormats;
    if (!extractorName(dataExtractor)) dataExtractor = csvFormats[0][0];
  }
  let sqlPreviewResultId;
  let querySqlPopupResultId;
  let rowCountButton, rowCountMenu;
  let columnPicker, rowPicker, resultFind, headerColumn;
  const cellPositions = new WeakMap(), selectedCells = new Map(), chosenColumns = new Map();
  // What is selected in a grid is a set of rows times a set of columns, as in DataGrip. A grid without an entry has only the cell of the keyboard selected.
  const gridSelections = new Map();
  let gridSelectionHeld = false, gridDrag;
  // The cell that had the focus when a request for new rows (ORDER BY, a page) left the grid without it.
  // `drawnLoading` is the result that was drawn last while its rows were on their way.
  let pendingCellFocus, drawnLoading;
  document.addEventListener('focusin', event => { if (!document.getElementById('grid')?.contains(event.target)) pendingCellFocus = undefined; });
  const drafts = new Map(), browseForms = new Map(),bulkForms=new Map(), layouts = new Map();
  const queryPages = new Map();
  const recoverableDrafts = new Map();
  const localFilters = new Map();
  let dataEditorPreferences = { pageSize: 500, filterHistorySize: 10, localFilterByDefault: true, sortViaOrderBy: true,
    paginationPosition: 'gridBottom', inEditorPagingByDefault: false, submitChangesImmediately: false,
    showQuickActionsPopupToolbar: true, customizeQuickActionsPopupToolbar: true,
    quickActionRelatedRows: true, quickActionOpenUrl: true, quickActionOpenFile: true,
    customFont: false, fontFamily: '', fontSize: 13, lineHeight: 1.2, alternateRowColors: false, booleanDisplay: 'text',
    formats: undefined, transposeTables: 'never', joinDmlPreview: true, immediateCompletion: true, addColumnsByClick: false, detectBinary: { text: true, uuid: true }, links: {} };
  // Appearance & Behavior > Data Editor and Viewer: the grid takes its own font when one is chosen, and may shade every second row.
  function applyGridAppearance() {
    const body = document.body, preferences = dataEditorPreferences;
    body.dataset.gridAlternateRows = String(preferences.alternateRowColors === true);
    body.dataset.gridFont = preferences.customFont ? 'custom' : 'editor';
    const family = String(preferences.fontFamily || '').replace(/["\\;{}<>]/g, '');
    body.style.setProperty('--rb-grid-font-family', family ? `"${family}", var(--vscode-editor-font-family, monospace)` : 'var(--vscode-editor-font-family, monospace)');
    body.style.setProperty('--rb-grid-font-size', `${preferences.fontSize}px`);
    body.style.setProperty('--rb-grid-line-height', String(preferences.lineHeight));
  }
  const filterBarHistory = new Map(Array.isArray(vscode.getState?.()?.filterBarHistory)
    ? vscode.getState().filterBarHistory.slice(0, 50).filter(item => Array.isArray(item) &&
      typeof item[0] === 'string' && item[1] && Array.isArray(item[1].where) && Array.isArray(item[1].order)) : []);
  let localFilterPopup;
  const charts = new Map();
  const dockedCharts = new Map(), dockedPanels = new Map(), wrongValues = new Map();
  let recordPanel, chartPanel, chartPanelBody, gridWorkspace;
  const maps = new Map();
  const statementChoices = new Map();
  const statementKey = entry => entry.resultSet===undefined?String(entry.index):entry.index+'|'+entry.resultSet;
  const isPageSize = size => Number.isInteger(size) && size >= 1 && size <= 2147483647;
  /** The most rows one reading brings, as the host tells with the rows it read. */
  const mostRowsRead = record => record.result.mostRows ?? 5000;
  /** What the page size may be when a result opens: 0 is All. */
  const isDefaultPageSize = size => size === 0 || isPageSize(size);
  const viewModes = ['grid', 'record', 'tree', 'text', 'transpose', 'chart', 'map'];
  const editableModes = new Set(['grid', 'record']);
  let chartObserver;
  let mapObserver;
  const savedLayouts = new Map(vscode.getState?.()?.layouts || []);
  for (const [id, item] of vscode.getState?.()?.drafts || []) drafts.set(id, { ...item, updates: new Map(item.updates), deletes: new Set(item.deletes) });
  const $ = id => document.getElementById(id);
  const quickToolbar = document.createElement('div');
  quickToolbar.id = 'result-cell-quick-toolbar';
  quickToolbar.setAttribute('role', 'toolbar');
  quickToolbar.setAttribute('aria-label', 'Quick Actions Popup Toolbar');
  quickToolbar.hidden = true;
  $('result-cell-menu').before(quickToolbar);
  const queryPageToggle = document.createElement('button');
  queryPageToggle.id = 'query-page-toggle';
  queryPageToggle.type = 'button';
  queryPageToggle.textContent = 'Enable Paging';
  queryPageToggle.hidden = true;
  queryPageToggle.setAttribute('aria-pressed', 'false');
  $('result-local-filter-toggle').before(queryPageToggle);
  const browseQueryBar = document.createElement('section');
  browseQueryBar.id = 'browse-query-bar';
  browseQueryBar.setAttribute('aria-label', 'Table filter and sort');
  browseQueryBar.hidden = true;
  browseQueryBar.innerHTML = '<label for="browse-where">WHERE</label><input id="browse-where" type="text" autocomplete="off" spellcheck="false" maxlength="4096" aria-label="WHERE condition"><select id="browse-where-history" aria-label="WHERE history"><option value="">History</option></select><label for="browse-order">ORDER BY</label><input id="browse-order" type="text" autocomplete="off" spellcheck="false" maxlength="1024" aria-label="ORDER BY columns"><select id="browse-order-history" aria-label="ORDER BY history"><option value="">History</option></select><button id="browse-query-apply" type="button">Apply WHERE and ORDER BY</button><label class="browse-sort-mode"><input id="browse-sort-via-order" type="checkbox" checked>Sort via ORDER BY</label><span id="browse-query-error" role="alert"></span>';
  $('browse-tools').before(browseQueryBar);
  if (centralTable) {
    const grid = $('grid');
    gridWorkspace = document.createElement('div');
    gridWorkspace.id = 'result-grid-workspace';
    recordPanel = document.createElement('aside');
    recordPanel.id = 'result-record-panel';
    recordPanel.setAttribute('aria-label', 'Record View panel');
    recordPanel.hidden = true;
    recordPanel.innerHTML = '<div class="docked-panel-header"><nav role="tablist" aria-label="Record panel tabs"><button type="button" role="tab" data-record-tab="record">Record</button><button type="button" role="tab" data-record-tab="value">Value</button><button type="button" role="tab" data-record-tab="aggregates">Aggregates</button></nav><button id="record-panel-settings" type="button" aria-label="Record panel settings" aria-expanded="false">⚙</button><button id="record-panel-close" type="button" aria-label="Close Record View">×</button></div><label id="record-panel-options" hidden><input id="record-panel-types" type="checkbox"> Show column types</label><div id="record-panel-content"></div>';
    chartPanel = document.createElement('section');
    chartPanel.id = 'result-chart-panel';
    chartPanel.setAttribute('aria-label', 'Chart panel');
    chartPanel.hidden = true;
    chartPanel.innerHTML = '<div class="docked-chart-actions"><button id="chart-panel-close" type="button" aria-label="Close Chart">×</button><button id="chart-panel-export" type="button" aria-label="Export Chart Data" title="Export Chart Data">⇩</button><button id="chart-panel-settings" type="button" aria-label="Chart settings" aria-expanded="false" title="Chart settings">⚙</button></div><div id="chart-panel-options"></div><div id="chart-panel-body"></div>';
    chartPanelBody = chartPanel.querySelector('#chart-panel-body');
    grid.before(gridWorkspace);
    gridWorkspace.append(grid, recordPanel);
    gridWorkspace.after(chartPanel);
    for (const tab of recordPanel.querySelectorAll('[data-record-tab]')) tab.onclick = () => {
      const record = current();
      if (!record) return;
      dockedFor(record).recordTab = tab.dataset.recordTab;
      renderDockedRecord(record);
    };
    $('record-panel-close').onclick = () => closeDockedPanel('record', true);
    $('record-panel-settings').onclick = () => {
      const record = current();
      if (!record) return;
      const state = dockedFor(record);
      state.recordSettings = !state.recordSettings;
      renderDockedRecord(record);
    };
    $('record-panel-types').onchange = () => {
      const record = current();
      if (!record) return;
      dockedFor(record).showTypes = $('record-panel-types').checked;
      renderDockedRecord(record);
    };
    recordPanel.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing ||
          event.ctrlKey || event.altKey || event.metaKey) return;
      event.preventDefault(); event.stopPropagation();
      closeDockedPanel('record', true);
    });
    $('chart-panel-close').onclick = () => closeDockedPanel('chart', true);
    $('chart-panel-export').onclick = () => { if (!$('chart-export').disabled) $('chart-export').click(); };
    $('chart-panel-settings').onclick = () => {
      const record = current();
      if (!record) return;
      const state = dockedFor(record);
      state.chartSettings = !state.chartSettings;
      $('chart-panel-settings').setAttribute('aria-expanded', String(state.chartSettings));
      $('chart-tools').hidden = !state.chartSettings;
    };
    chartPanel.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing ||
          event.ctrlKey || event.altKey || event.metaKey) return;
      event.preventDefault(); event.stopPropagation();
      closeDockedPanel('chart', true);
    });
  }
  if (centralTable) {
    const header = $('result-toolbar');
    $('show-result-sql').setAttribute('aria-controls', 'result-sql');
    $('show-result-sql').removeAttribute('aria-haspopup');
    const sourceControls = document.createElement('section');
    sourceControls.id = 'table-source-controls';
    while (header.firstChild) sourceControls.append(header.firstChild);

    const actions = document.createElement('nav');
    actions.id = 'table-compact-actions';
    actions.setAttribute('aria-label', 'Table data actions');
    const leadingActions = document.createElement('div');
    leadingActions.className = 'table-compact-group table-compact-leading';
    const transactionActions = document.createElement('div');
    transactionActions.className = 'table-compact-group table-compact-transaction';
    const viewActions = document.createElement('div');
    viewActions.className = 'table-compact-group table-compact-views';
    const trailingActions = document.createElement('div');
    trailingActions.className = 'table-compact-group table-compact-trailing';
    const transactionLabel = $('transaction-mode-label'), transactionMode = $('transaction-mode');
    transactionLabel.textContent = 'Tx';
    transactionActions.append(transactionLabel, transactionMode);
    const ddl = document.createElement('button');
    ddl.id = 'table-toolbar-ddl';
    ddl.type = 'button';
    ddl.className = 'table-compact-word-command';
    ddl.textContent = 'DDL';
    ddl.title = 'Open table DDL';
    ddl.setAttribute('aria-label', 'Open table DDL');
    ddl.onclick = () => {
      const record = current();
      if (!record?.canOpenTableDdl || record.state !== 'done' || record.editBusy || record.closing) return;
      vscode.postMessage({ type: 'openResultObjectDefinition', id: record.id,
        revision: record.chart?.revision });
    };
    transactionActions.append(ddl);
    const commands = [
      ['reload', 'Refresh table', '↻', undefined, leadingActions],
      ['add-row', 'Add row', '+', 'edit-tools', leadingActions],
      ['revert-selected', 'Revert selected', '↶', 'edit-tools', leadingActions],
      ['submit-changes', 'Submit changes', '↑', 'edit-tools', leadingActions],
      ['commit', 'Commit', '✓', 'edit-tools', leadingActions],
      ['rollback', 'Roll back', '↩', 'edit-tools', leadingActions],
      ['result-columns', 'Manage Columns', '☷', undefined, leadingActions],
      ['browse-options', 'Sort and filter', '▽', 'browse-tools', leadingActions],
      ['show-result-sql', 'Show table SQL', 'SQL', undefined, trailingActions],
      ['copy', 'Copy TSV', '⧉', undefined, trailingActions],
      ['export', 'Export', '⇧', undefined, trailingActions]
    ];
    const proxies = [];
    for (const [id, label, icon, groupId, placement] of commands) {
      const target = $(id) || sourceControls.querySelector('#' + id), group = groupId && $(groupId);
      if (!target) throw Error('Missing table toolbar action: ' + id);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'table-compact-command';
      if (id === 'show-result-sql') button.classList.add('table-compact-word-command');
      button.dataset.command = id;
      button.setAttribute('aria-label', label);
      button.title = label;
      button.textContent = icon;
      button.onclick = () => { if (!button.disabled && !button.hidden) target.click(); };
      placement.append(button);
      proxies.push({ button, target, group });
    }
    const middleControls = [
      ['table-toolbar-find', 'Find on Current Page', '⌕'],
      ['table-toolbar-local-filter', 'Enable Local Filter', '▽'],
      ['table-toolbar-record', 'Record View', '▣'],
      ['table-toolbar-geo', 'Show Geo Viewer', '◎'],
      ['table-toolbar-chart', 'Show Chart', '⌁']
    ];
    for (const [id, label, icon] of middleControls) {
      const button = document.createElement('button');
      button.id = id;
      button.type = 'button';
      button.className = 'table-compact-command';
      button.textContent = icon;
      button.title = label;
      button.setAttribute('aria-label', label);
      if (id !== 'table-toolbar-find') button.setAttribute('aria-pressed', 'false');
      viewActions.append(button);
    }
    const middleButton = id => viewActions.querySelector('#' + id);
    middleButton('table-toolbar-find').onclick = () => {
      const record = current();
      if (record?.result && !$('table-toolbar-find').disabled)
        openGridFind(record, gridTabCell || gridLines[0]?.cells[1]);
    };
    middleButton('table-toolbar-local-filter').onclick = () => {
      if (!$('table-toolbar-local-filter').disabled) $('result-local-filter-toggle').click();
    };
    for (const [id, mode] of [['table-toolbar-record', 'record'],
      ['table-toolbar-geo', 'map'], ['table-toolbar-chart', 'chart']]) {
      middleButton(id).onclick = () => {
        if ($(id).disabled) return;
        if (mode === 'record' || mode === 'chart') { toggleDockedPanel(mode); return; }
        updateResultLayout(layout => {
          layout.mode = layout.mode === mode ? 'grid' : mode;
        });
      };
    }
    actions.append(leadingActions, transactionActions, viewActions, trailingActions);
    const more = document.createElement('button');
    more.id = 'table-toolbar-more-toggle';
    more.type = 'button';
    more.textContent = '⋯';
    more.title = 'More table actions';
    more.setAttribute('aria-label', 'More table actions');
    more.setAttribute('aria-haspopup', 'dialog');
    more.setAttribute('aria-expanded', 'false');
    const notice = document.createElement('button');
    notice.id = 'table-toolbar-status';
    notice.type = 'button';
    notice.textContent = '●';
    notice.hidden = true;
    const menu = document.createElement('div');
    menu.id = 'table-toolbar-more';
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-label', 'More table actions');
    menu.hidden = true;
    const overflowViews = document.createElement('nav');
    overflowViews.id = 'table-more-view-actions';
    overflowViews.setAttribute('aria-label', 'View actions');
    for (const [id, label] of middleControls) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.overflowAction = id;
      button.textContent = label;
      button.onclick = () => middleButton(id).click();
      overflowViews.append(button);
    }
    const filterOptions = document.createElement('section');
    filterOptions.id = 'table-filter-options';
    filterOptions.append(document.createTextNode('Filter options'), $('browse-sort-via-order').closest('label'));
    menu.append(sourceControls, overflowViews, $('result-layout'), $('browse-tools'), $('edit-tools'), filterOptions, $('edit-status'));
    header.append(actions, notice, more, menu);

    const closeMore = () => {
      menu.hidden = true;
      more.setAttribute('aria-expanded', 'false');
    };
    more.onclick = () => {
      menu.hidden = !menu.hidden;
      more.setAttribute('aria-expanded', String(!menu.hidden));
      if (!menu.hidden) [...menu.querySelectorAll('button:not([disabled]), select:not([disabled])')]
        .find(control => control.getClientRects().length)?.focus();
    };
    menu.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (button && button.id !== 'browse-options' && !button.closest('#browse-form')) queueMicrotask(closeMore);
    });
    notice.onclick = () => { if (menu.hidden) more.click(); };
    const editStatus = $('edit-status');
    const syncNotice = () => {
      const value = editStatus.textContent.trim();
      notice.hidden = editStatus.hidden || !value || value === 'Enable Editing to stage changes.' ||
        value.startsWith('Use Enter to edit a cell and Ctrl+Enter to submit pending changes.');
      notice.classList.toggle('error', editStatus.classList.contains('error'));
      notice.title = value;
      notice.setAttribute('aria-label', 'Table status: ' + value.slice(0, 240));
    };
    new MutationObserver(syncNotice).observe(editStatus,
      { attributes: true, attributeFilter: ['class', 'hidden'], childList: true, characterData: true, subtree: true });
    syncNotice();
    document.addEventListener('pointerdown', event => {
      if (!menu.hidden && !header.contains(event.target)) closeMore();
    });
    window.addEventListener('blur', () => { if (!menu.hidden) closeMore(); });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || menu.hidden) return;
      closeMore();
      more.focus();
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    const syncCommands = () => {
      for (const { button, target, group } of proxies) {
        button.hidden = target.hidden || Boolean(group?.hidden);
        button.disabled = target.disabled;
        if (button.dataset.command === 'show-result-sql') {
          button.setAttribute('aria-expanded', target.getAttribute('aria-expanded') || 'false');
        }
      }
      const record = current(), selector = $('result-view');
      const ready = Boolean(record?.state === 'done' && record.result?.columns.length && !selector.disabled);
      $('table-toolbar-find').disabled = !ready || selector.value !== 'grid' || !gridLines.length;
      const localFilter = $('result-local-filter-toggle'), localButton = $('table-toolbar-local-filter');
      localButton.disabled = !ready || selector.value !== 'grid' || localFilter.hidden || localFilter.disabled;
      localButton.setAttribute('aria-pressed', localFilter.getAttribute('aria-pressed') || 'false');
      for (const [id, mode] of [['table-toolbar-record', 'record'],
        ['table-toolbar-geo', 'map'], ['table-toolbar-chart', 'chart']]) {
        const button = $(id), option = selector.querySelector(`option[value="${mode}"]`);
        button.disabled = !ready || option?.disabled || mode === 'record' && !record.result.rows.length;
        const docked = mode !== 'map' && record && selector.value === 'grid' && dockedFor(record)[mode + 'Open'];
        button.setAttribute('aria-pressed', String(Boolean(docked || selector.value === mode)));
      }
      for (const [id] of middleControls) {
        const source = middleButton(id), overflow = overflowViews.querySelector(`[data-overflow-action="${id}"]`);
        overflow.disabled = source.disabled;
        if (source.hasAttribute('aria-pressed'))
          overflow.setAttribute('aria-pressed', source.getAttribute('aria-pressed'));
      }
    };
    const stateObserver = new MutationObserver(syncCommands);
    for (const { target, group } of proxies) {
      stateObserver.observe(target, { attributes: true, attributeFilter: ['disabled', 'hidden', 'aria-expanded'] });
      if (group) stateObserver.observe(group, { attributes: true, attributeFilter: ['hidden'] });
    }
    stateObserver.observe($('grid'), { childList: true });
    stateObserver.observe($('result-view'), { attributes: true, attributeFilter: ['disabled'] });
    stateObserver.observe($('result-local-filter-toggle'),
      { attributes: true, attributeFilter: ['disabled', 'hidden', 'aria-pressed'] });
    queueMicrotask(syncCommands);
  }
  // The result toolbar of DataGrip's Database Output: one row of actions in the original order. Controls Rocketbrain already
  // had move into the row and keep their ids; actions it does not have yet stay in their places, disabled.
  let outputToolbar, toolbarMenu, toolbarMenuAnchor, toolbarMenuRecordId, autoRefresh = { seconds: 0, timer: undefined }, lastTableMode = 'grid';
  if (outputSurface) {
    outputToolbar = document.createElement('nav');
    outputToolbar.id = 'output-toolbar';
    outputToolbar.setAttribute('aria-label', 'Result toolbar');
    const group = name => {
      const element = document.createElement('div');
      element.className = 'output-toolbar-group';
      element.dataset.group = name;
      outputToolbar.append(element);
      return element;
    };
    const tool = (place, id, label, icon, onclick, { pressed = false, popup = false, word = false } = {}) => {
      const button = document.createElement('button');
      button.id = id;
      button.type = 'button';
      button.className = word ? 'output-tool output-word-tool' : 'output-tool';
      // IntelliJ toolbar buttons are not in the Tab order: Tab goes from the result tab to the grid.
      button.tabIndex = -1;
      button.textContent = word ? icon : '';
      if (word) button.dataset.icon = icon; else toolIcon(button, icon);
      button.title = label;
      button.setAttribute('aria-label', label);
      if (pressed) button.setAttribute('aria-pressed', 'false');
      if (popup) { button.setAttribute('aria-haspopup', 'menu'); button.setAttribute('aria-expanded', 'false'); }
      button.onclick = event => { if (!button.disabled) onclick(event, button); };
      button.runToolbarAction = anchor => { if (!button.disabled) onclick(undefined, anchor); };
      place.append(button);
      return button;
    };
    const move = (place, id, label, icon) => {
      const element = $(id);
      element.classList.add('output-tool');
      element.dataset.moved = 'true';
      element.tabIndex = -1;
      if (icon) toolIcon(element, icon);
      if (label) { element.setAttribute('aria-label', label); element.title = label; }
      place.append(element);
      return element;
    };
    const mode = () => current()?.result ? resultLayout(current()).mode : 'grid';
    const setMode = next => updateResultLayout(layout => {
      if (layout.mode !== 'chart') lastTableMode = layout.mode;
      layout.mode = next;
    });
    const toggleMode = next => setMode(mode() === next ? 'grid' : next);
    const views = group('views'), refresh = group('refresh'), edits = group('edits'), transaction = group('transaction'),
      definition = group('definition'), grid = group('grid'), spacer = document.createElement('span');
    spacer.className = 'output-toolbar-spacer';
    // When the row is too narrow, IntelliJ moves the actions that do not fit behind a » button at the end of the toolbar.
    const overflow = document.createElement('button');
    overflow.id = 'output-toolbar-overflow';
    overflow.type = 'button';
    overflow.className = 'output-tool output-word-tool';
    overflow.textContent = '»';
    overflow.title = 'Show more actions';
    overflow.setAttribute('aria-label', 'Show more actions');
    overflow.setAttribute('aria-haspopup', 'menu');
    overflow.setAttribute('aria-expanded', 'false');
    overflow.tabIndex = -1;
    overflow.hidden = true;
    overflow.onclick = () => openToolbarOverflow(overflow);
    outputToolbar.append(overflow, spacer);
    const query = group('query'), extractor = group('extractor'), data = group('data'), settings = group('settings');
    tool(views, 'output-switch-table', 'Switch to Table', '▦', () => { if (mode() === 'chart') setMode(lastTableMode || 'grid'); }, { pressed: true });
    tool(views, 'output-switch-chart', 'Switch to Chart', '⌁', () => { if (mode() !== 'chart') setMode('chart'); }, { pressed: true });
    tool(refresh, 'output-reload', 'Reload Page', '↻', () => $('reload').click());
    tool(refresh, 'output-auto-refresh', 'Table Result Auto Refresh', '◷', (event, button) => openAutoRefreshMenu(button), { popup: true });
    tool(refresh, 'output-cancel', 'Cancel Running Statements', '■', () => cancelRunningResult());
    tool(edits, 'output-add-row', 'Add Row', '+', () => $('add-row').click());
    tool(edits, 'output-delete-row', 'Delete Row', '−', () => directEditing(current()) ? deleteGridRows(current()) : selectedRowDelete()?.click());
    tool(edits, 'output-revert', 'Revert Selected', '↶', () => $('revert-selected').click());
    tool(edits, 'output-preview', 'Preview Pending Changes', '◉', () => $('review').click());
    tool(edits, 'output-submit', 'Submit', '↑', () => $('submit-changes').click());
    const transactionPlaceholder = tool(transaction, 'output-transaction', 'Tx: Auto', 'Tx: Auto', (event, button) => openTableTransactionMenu(button), { word: true, popup: liveTable });
    transactionPlaceholder.disabled = true;
    if (liveTable) {
      tool(transaction, 'table-commit', 'Commit', '✓', () => send('submitCommitChanges', { changes: changes(draft(current())) }));
      tool(transaction, 'table-rollback', 'Roll Back', '↺', () => send('rollbackChanges'));
    }
    const transactionMode = $('transaction-mode');
    transaction.append($('transaction-mode-label'), transactionMode);
    transactionMode.tabIndex = -1;
    tool(definition, 'output-ddl', 'DDL', 'DDL', () => {
      const record = current();
      if (record?.canOpenTableDdl) vscode.postMessage({ type: 'openResultObjectDefinition', id: record.id, revision: record.chart?.revision });
    }, { word: true });
    move(grid, 'pin-result', 'Pin Tab', '⊤');
    tool(grid, 'output-find', 'Find on Current Page', '⌕', () => {
      const record = current();
      if (record?.result) openGridFind(record, gridTabCell || gridLines[0]?.cells[1]);
    });
    move(grid, 'result-local-filter-toggle', 'Table Result Local Filter', '▽');
    tool(grid, 'output-record', 'Record View', '▣', () => {
      toggleSidePanel();
    }, { pressed: true });
    tool(grid, 'output-coloring', 'Table Coloring Options', '◐', (event, button) => openColoringMenu(button), { popup: true });
    tool(grid, 'output-geo', 'Show Geo Viewer', '◎', () => toggleMode('map'), { pressed: true });
    if (liveTable) {
      const chart = $('output-switch-chart') ?? views.querySelector('#output-switch-chart');
      chart.title = 'Show Chart';
      chart.setAttribute('aria-label', 'Show Chart');
      chart.onclick = () => { if (!chart.disabled) toggleMode('chart'); };
      grid.append(chart);
      views.hidden = true;
    }
    move(query, 'show-result-sql').classList.add('output-word-tool');
    move(query, 'open-result-editor', 'Open in Editor Tab', '⧉');
    tool(extractor, 'output-extractor', 'Data Extractor', 'CSV ▾', (event, button) => {
      const rect = button.getBoundingClientRect();
      button.setAttribute('aria-expanded', 'true');
      openDataExtractors(button, rect.left, rect.bottom + 2);
    }, { popup: true, word: true });
    move(data, 'export', 'Export Data…', '⤓');
    tool(data, 'output-copy-database', 'Copy to Database…', '⇉', () => send('copyDatabase'));
    tool(data, 'output-compare', 'Compare Data', '⇆', () => { const record = current(); if (record) vscode.postMessage({ type: 'compareData', id: record.id }); });
    move(settings, 'result-columns', 'Manage Columns…', '☷');
    tool(settings, 'output-view-as', 'View as', '◑', (event, button) => openViewAsMenu(button), { popup: true });
    tool(settings, 'output-options', 'Show Options Menu', '⚙', (event, button) => openOptionsMenu(button), { popup: true });
    $('tabs').after(outputToolbar);
    if (liveTable) buildTableQueryBar();
    // DataGrip keeps the result tabs in the Database Output title row after Output, and ends that row with the output
    // client button (the client's name and its last run time) and Open Client in Editor.
    $('database-output-show-output').after($('tabs'));
    const outputTab = $('database-output-show-output');
    outputTab.addEventListener('contextmenu', event => {
      event.preventDefault();
      openOutputTabMenu(outputTab, event.clientX, event.clientY);
    });
    outputTab.addEventListener('keydown', event => {
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
      event.preventDefault();
      event.stopPropagation();
      openOutputTabMenu(outputTab);
    });
    const tabCombo = document.createElement('button');
    tabCombo.id = 'database-output-tab-combo';
    tabCombo.type = 'button';
    tabCombo.tabIndex = -1;
    tabCombo.setAttribute('aria-haspopup', 'menu');
    tabCombo.onclick = () => openResultTabList(tabCombo);
    outputTab.before(tabCombo);
    new MutationObserver(updateTabCombo).observe(document.body, { attributes: true, attributeFilter: ['data-result-pane'] });
    new MutationObserver(updateTabCombo).observe($('tabs'), { childList: true, subtree: true, attributes: true,
      attributeFilter: ['class', 'aria-selected'] });
    $('database-output-show-results').hidden = true;
    document.querySelector('label[for="database-output-client"]').hidden = true;
    $('database-output-client').hidden = true;
    const clientButton = document.createElement('button');
    clientButton.id = 'database-output-client-button';
    clientButton.type = 'button';
    clientButton.title = 'Choose Output Client';
    clientButton.setAttribute('aria-haspopup', 'menu');
    clientButton.setAttribute('aria-expanded', 'false');
    clientButton.onclick = () => openOutputClientMenu(clientButton);
    $('database-output-client').after(clientButton);
    // Like the rest of the tool window header, these are not in the Tab order: Tab from a result tab goes to the result.
    clientButton.tabIndex = -1;
    $('focus-query-editor').tabIndex = -1;
    new ResizeObserver(() => layoutOutputToolbar()).observe(outputToolbar);
    const openClient = $('focus-query-editor');
    openClient.textContent = '';
    openClient.className = 'output-tool';
    toolIcon(openClient, '↗');
    openClient.title = 'Open Client in Editor';
    openClient.setAttribute('aria-label', 'Open Client in Editor');
    // DataGrip puts Open Client in Editor right after the output client button.
    clientButton.after(openClient);
    // In the Database Output tool window this row is DataGrip's whole header: the title comes first, and Options and Hide
    // end the row. The workbench hides its own title row for this tool window and opens the Options menu at the button.
    if (document.body.dataset.toolWindowHeader === 'true') {
      const header = $('database-output-tabs'), title = document.createElement('span');
      title.id = 'database-output-title';
      title.textContent = 'Database Output';
      header.prepend(title);
      const options = tool(header, 'database-output-options', 'Options', '⋮', (event, button) => {
        const rect = button.getBoundingClientRect();
        vscode.postMessage({ type: 'toolWindowOptions', x: Math.round(rect.left), y: Math.round(rect.bottom) });
      });
      options.setAttribute('aria-haspopup', 'menu');
      tool(header, 'database-output-hide', 'Hide', '—', () => vscode.postMessage({ type: 'hideToolWindow' }))
        .setAttribute('aria-keyshortcuts', 'Shift+Escape');
    }
    // DataGrip's Output pane: Tx, Cancel Running Statements and Restore Default Layout above the log,
    // and Soft-Wrap, Scroll to End, Print… and Clear All down its right edge.
    const outputControls = $('database-output-controls'), outputLog = $('database-output-log');
    outputControls.setAttribute('role', 'toolbar');
    outputControls.setAttribute('aria-label', 'Output actions');
    tool(outputControls, 'database-output-transaction', 'Tx: Auto', 'Tx', (event, button) => openOutputTransactionMenu(button), { popup: true, word: true });
    tool(outputControls, 'database-output-commit', 'Commit', '✓', () => endOutputTransaction('commit'));
    tool(outputControls, 'database-output-rollback', 'Roll back', '↺', () => endOutputTransaction('rollback'));
    tool(outputControls, 'database-output-cancel', 'Cancel Running Statements', '■', () => cancelOutputClient());
    tool(outputControls, 'database-output-restore-layout', 'Restore Default Layout', '◫', () => restoreOutputLayout());
    const outputBody = document.createElement('div'), outputSide = document.createElement('div');
    outputBody.id = 'database-output-body';
    outputSide.id = 'database-output-side';
    outputSide.setAttribute('role', 'toolbar');
    outputSide.setAttribute('aria-label', 'Output log actions');
    outputSide.setAttribute('aria-orientation', 'vertical');
    outputLog.before(outputBody);
    outputBody.append(outputLog, outputSide);
    tool(outputSide, 'database-output-soft-wrap', 'Soft-Wrap', '↩', (event, button) => setOutputSoftWrap(button.getAttribute('aria-pressed') !== 'true'), { pressed: true });
    tool(outputSide, 'database-output-scroll-end', 'Scroll to End', '⤓', () => toggleOutputScrollToEnd(), { pressed: true });
    const print = tool(outputSide, 'database-output-print', 'Print…', '⎙', () => vscode.postMessage({ type: 'printDatabaseOutput', text: [...outputLog.querySelectorAll('li > div')].map(line => line.textContent).join('\n') }));
    print.disabled = true;
    const clear = $('database-output-clear');
    clear.textContent = '';
    clear.className = 'output-tool';
    toolIcon(clear, '⌫');
    clear.title = 'Clear All';
    clear.setAttribute('aria-label', 'Clear All');
    clear.tabIndex = -1;
    outputSide.append(clear);
    // The title row and the toolbars have no menu, as in DataGrip. The window would open its own there, with Cut, Copy and Paste.
    for (const bar of [$('database-output-tabs'), outputToolbar, outputControls, outputSide]) bar.addEventListener('contextmenu', event => { if (!event.target.closest('input, textarea')) event.preventDefault(); });
    outputLog.addEventListener('scroll', () => syncOutputPaneTools());
    for (const id of ['add-row', 'revert-selected', 'review', 'submit-changes', 'reload', 'cancel-result-query', 'transaction-mode'])
      new MutationObserver(() => syncOutputToolbar()).observe($(id), { attributes: true, attributeFilter: ['disabled', 'hidden'] });
    for (const id of ['edit-tools', 'running-result-tools'])
      new MutationObserver(() => syncOutputToolbar()).observe($(id), { attributes: true, attributeFilter: ['hidden'] });
  }
  // A console result takes changes at once; a table tab of MySQL first asks for its read/write mode.
  const directEditing = record => record?.result?.edit?.direct === true;
  // No cell changes while a change is under way, and none while other rows are on their way, because it would go with the old ones.
  const holdsCells = record => Boolean(record.editBusy || record.awaitsRows);
  /** The rows of the selection, or the one of the focused cell. */
  function selectedGridRows(record) {
    const { lines, columns } = gridChoice();
    if (!record?.result || lines[0]?.record.id !== record.id) return [];
    return lines.filter(({ row }) => row.id !== undefined).map(line => line.place(columns.at(-1)));
  }
  function deletableRows(record) {
    if (!directEditing(record) || !gridWritable || record.result.edit.parts) return [];
    const { deletes } = draft(record);
    return selectedGridRows(record).filter(row => !deletes.has(row.rowId));
  }
  function deleteGridRows(record) {
    const rows = deletableRows(record), item = record && draft(record);
    if (!rows.length) return;
    const added = new Set(rows.filter(row => row.inserted).map(row => row.rowId));
    item.inserts = item.inserts.filter(row => !added.has(row.id));
    for (const row of rows) if (!row.inserted) item.deletes.add(row.rowId);
    for (const row of rows) dropWrongValues(record, row.rowId, row.inserted);
    changed(record, selectedCells.get(record.id));
  }
  function selectedRowDelete() {
    const row = (gridTabCell?.isConnected ? gridTabCell : document.activeElement)?.closest?.('#grid tbody tr');
    return row?.querySelector('button[aria-label^="Delete "]');
  }
  // DML Preview stands in the middle of the page. Its Submit has the focus when it opens.
  let shownReview, wrongPreview;
  function placeReviewPanel(review) {
    if (shownReview === review.reviewId || $('apply').disabled) return;
    shownReview = review.reviewId;
    queueMicrotask(() => { if (!$('review-panel').hidden && !$('apply').disabled) $('apply').focus({ preventScroll: true }); });
  }
  function outputClientRecord() {
    const clientId = selectedClientId();
    return history.findLast(record => !record.closing && record.surface !== 'table' && (!clientId || record.clientId === clientId));
  }
  function syncOutputPaneTools() {
    const transaction = $('database-output-transaction'), log = $('database-output-log');
    if (!transaction) return;
    const record = outputClientRecord(), session = outputClientSession(), manual = session?.autocommit === false;
    const label = 'Tx: ' + (manual ? 'Manual' : 'Auto');
    transaction.title = label;
    transaction.setAttribute('aria-label', label);
    const idle = Boolean(session && !session.running && record?.state !== 'running' && workspaceTrusted);
    // DataGrip lets the mode change only between transactions, and shows Commit and Roll back in Manual mode.
    transaction.disabled = !idle || session.inTransaction === true;
    for (const id of ['database-output-commit', 'database-output-rollback']) {
      $(id).hidden = !manual;
      $(id).disabled = !idle || session.inTransaction !== true;
    }
    $('database-output-cancel').disabled = !(record?.state === 'running' && record.canCancelQuery);
    // Like IntelliJ's Scroll to End toggle, it is on while the log shows its last line.
    const atEnd = log.scrollHeight > log.clientHeight && log.scrollHeight - log.clientHeight - log.scrollTop < 4;
    $('database-output-scroll-end').setAttribute('aria-pressed', String(atEnd));
  }
  /** The transaction state of the client Output shows, also before its first statement. */
  function outputClientSession() {
    const id = selectedClientId(), record = outputClientRecord();
    return (id && clientSessions[id]) ?? (record?.hasQueryEditor ? record.sessionState : undefined);
  }
  function endOutputTransaction(action) {
    const clientId = selectedClientId() ?? outputClientRecord()?.clientId;
    if (clientId) vscode.postMessage({ type: 'endOutputTransaction', clientId, action });
  }
  function toggleOutputScrollToEnd() {
    const log = $('database-output-log');
    if ($('database-output-scroll-end').getAttribute('aria-pressed') === 'true') log.scrollTop = Math.max(0, log.scrollTop - 20);
    else log.scrollTop = log.scrollHeight;
    syncOutputPaneTools();
  }
  function setOutputSoftWrap(on) {
    $('database-output-log').classList.toggle('database-output-soft-wrap', on);
    $('database-output-soft-wrap').setAttribute('aria-pressed', String(on));
    syncOutputPaneTools();
  }
  function restoreOutputLayout() {
    setOutputSoftWrap(consoleSoftWrap);
    $('database-output-log').scrollTop = $('database-output-log').scrollHeight;
    syncOutputPaneTools();
  }
  function cancelOutputClient() {
    const record = outputClientRecord();
    if (record?.state === 'running' && record.canCancelQuery) vscode.postMessage({ type: 'cancelResultQuery', id: record.id });
  }
  function openOutputTransactionMenu(anchor) {
    const session = outputClientSession(), clientId = selectedClientId() ?? outputClientRecord()?.clientId;
    if (!session || !clientId) return;
    const manual = session.autocommit === false;
    const choose = mode => vscode.postMessage({ type: 'setOutputTransactionMode', clientId, mode });
    openToolbarMenu(anchor, 'Transaction Mode', [['#', 'Transaction Mode'],
      ['Auto', { checked: !manual, action: () => { if (manual) choose('auto'); } }],
      ['Manual', { checked: manual, action: () => { if (!manual) choose('manual'); } }],
      ['%', manual ? 'Changes remain pending until you commit or roll back' : 'Changes submitted to the database are auto-committed']]);
  }
  // WHERE and ORDER BY of a table stand above its rows, half of the width each, with the earlier ones behind the icon.
  // `keptTexts` is what stood in each field when it was last written or asked with: what was typed since then stays. `askedTableQuery` is
  // the query on its way to the host, whose record still has the one before, and `nextTableQuery` what was asked for behind it.
  let shownTableQuery, askedTableQuery, nextTableQuery, givenTableQuery;
  const keptTexts = { where: '', order: '' };
  /**
   * Makes a field of the bar a line of SQL: its words have the colours of a console, the bracket at the caret shows its partner, and
   * the columns of the table, functions and keywords are offered as soon as a word begins. The field itself keeps the caret and the
   * selection; its letters are drawn above it, where they can have colours. `drawn` is called after every drawing.
   * Gives { box, paint, key }.
   */
  function sqlField(kind, input, drawn) {
    const box = document.createElement('span'), shown = document.createElement('span'), line = document.createElement('span');
    Object.assign(box.style, { position: 'relative', display: 'flex', flex: '1 1 auto', minWidth: '0', height: '24px' });
    Object.assign(shown.style, { position: 'absolute', inset: '0', overflow: 'hidden', pointerEvents: 'none', whiteSpace: 'pre', lineHeight: '24px', color: 'var(--vscode-editor-foreground)' });
    Object.assign(input.style, { color: 'transparent', caretColor: 'var(--vscode-editorCursor-foreground, var(--vscode-editor-foreground))' });
    line.style.display = 'inline-block';
    shown.setAttribute('aria-hidden', 'true');
    shown.append(line);
    box.append(input, shown);
    let parts = [], list, items = [], chosen = 0, word;
    const paint = () => {
      const text = input.value, caret = input.selectionStart, names = new Set((current()?.result?.columns ?? []).map(name => name.toLowerCase()));
      parts = queryField.pieces(text);
      const pair = document.activeElement === input && input.selectionEnd === caret ? queryField.pairAt(text, caret, parts) : undefined;
      line.replaceChildren(...parts.map(({ start, end, kind: piece }) => {
        const span = document.createElement('span'), written = text.slice(start, end), colour = fieldColours[piece === 'name' || piece === 'word' && names.has(written.toLowerCase()) ? 'column' : piece];
        span.textContent = written;
        if (colour) span.style.color = colour;
        if (pair?.includes(start)) Object.assign(span.style, { background: 'var(--vscode-editorBracketMatch-background, rgba(128, 128, 128, .3))', outline: '1px solid var(--vscode-editorBracketMatch-border, transparent)' });
        return span;
      }));
      // A long text moves under the caret, and the drawn letters with it.
      line.style.transform = `translateX(${-input.scrollLeft}px)`;
      drawn();
    };
    const close = () => { list?.remove(); list = undefined; items = []; };
    const mark = () => {
      [...list.children].forEach((row, at) => { row.setAttribute('aria-selected', String(at === chosen)); row.style.background = at === chosen ? 'var(--vscode-editorSuggestWidget-selectedBackground, var(--vscode-list-activeSelectionBackground))' : ''; });
      list.children[chosen]?.scrollIntoView({ block: 'nearest' });
    };
    const take = whole => {
      const done = queryField.accept(input.value, word.from, whole ? word.to : input.selectionStart, items[chosen]);
      input.value = done.text;
      input.setSelectionRange(done.caret, done.caret);
      close(); paint();
    };
    const grey = 'var(--vscode-descriptionForeground)';
    const rowOf = (item, at) => {
      const row = document.createElement('div'), sign = drawnSign(document, item.key ? 'key' : 'column'), name = document.createElement('span'), tail = document.createElement('span'), type = document.createElement('span');
      row.setAttribute('role', 'option');
      Object.assign(row.style, { display: 'flex', alignItems: 'center', gap: '4px', height: '22px', padding: '0 8px 0 4px', whiteSpace: 'pre', cursor: 'default' });
      Object.assign(sign.style, { flex: 'none', visibility: item.kind === 'column' ? 'visible' : 'hidden' });
      name.textContent = item.label;
      if (item.kind === 'keyword') name.style.fontWeight = 'bold';
      tail.textContent = item.tail ?? '';
      type.textContent = item.type ?? '';
      tail.style.color = type.style.color = grey;
      Object.assign(type.style, { marginLeft: 'auto', paddingLeft: '24px' });
      row.append(sign, name, tail, type);
      // The field keeps the focus when a row is pressed.
      row.onmousedown = event => { event.preventDefault(); chosen = at; take(false); };
      return row;
    };
    /**
     * Shows the choices for the word at the caret. A keyword, or one of the choices, that is written out already needs none: Enter has
     * to run the condition then. `asked` (Ctrl+Space) shows them for every word, and without one too.
     */
    const open = (asked = false) => {
      const choices = current()?.tableChoices?.[kind], caret = input.selectionStart;
      word = caret !== input.selectionEnd ? undefined : queryField.wordAt(input.value, caret, parts) ?? (asked ? { from: caret, to: caret, typed: '' } : undefined);
      const found = word && choices ? queryField.choose(choices, word.typed) : [];
      const written = word && (parts.some(piece => piece.kind === 'keyword' && piece.start === word.from) || choices?.some(item => item.label.toLowerCase() === word.typed.toLowerCase()));
      if (!found.length || !asked && written) { close(); return; }
      items = found; chosen = 0;
      if (!list) {
        list = document.createElement('div');
        list.id = `table-${kind}-choices`;
        list.setAttribute('role', 'listbox');
        list.setAttribute('aria-label', 'Completion');
        Object.assign(list.style, { position: 'fixed', zIndex: '60', maxHeight: '268px', minWidth: '280px', maxWidth: '560px', overflowY: 'auto', padding: '2px 0', font: '12px var(--vscode-editor-font-family, monospace)',
          color: 'var(--vscode-editorSuggestWidget-foreground, var(--vscode-foreground))', background: 'var(--vscode-editorSuggestWidget-background, var(--vscode-editorWidget-background))',
          border: '1px solid var(--vscode-editorSuggestWidget-border, var(--vscode-panel-border))', boxShadow: '0 2px 8px var(--vscode-widget-shadow)' });
        document.body.append(list);
      }
      list.replaceChildren(...items.map(rowOf));
      // Under the first letter of the word.
      const letter = line.children[parts.findIndex(piece => piece.start === word.from)]?.getBoundingClientRect(), place = box.getBoundingClientRect();
      list.style.left = Math.max(0, Math.min(letter?.left ?? place.left, innerWidth - 290)) + 'px';
      list.style.top = place.bottom + 2 + 'px';
      mark();
    };
    /** The keys of the list, while it is open. Answers whether the key was one of them. */
    const key = event => {
      // Behind Ctrl+A the caret is at no word any more, and a taken row would go into the whole text.
      if (list && input.selectionStart !== input.selectionEnd) close();
      const plain = !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey, step = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[event.key];
      if (event.key === ' ' && event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) open(true);
      else if (!list || !plain) return false;
      else if (step) { chosen = Math.abs(step) > 1 ? Math.max(0, Math.min(items.length - 1, chosen + step)) : (chosen + step + items.length) % items.length; mark(); }
      else if (event.key === 'Enter' || event.key === 'Tab') take(event.key === 'Tab');
      else if (event.key === 'Escape') close();
      else return false;
      event.preventDefault(); event.stopPropagation();
      return true;
    };
    input.addEventListener('input', () => { paint(); open(); });
    input.addEventListener('scroll', () => { line.style.transform = `translateX(${-input.scrollLeft}px)`; });
    input.addEventListener('keyup', event => { paint(); if (list && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) open(); });
    input.addEventListener('mouseup', () => { close(); paint(); });
    input.addEventListener('focus', paint);
    input.addEventListener('select', () => { if (input.selectionStart !== input.selectionEnd) close(); paint(); });
    input.addEventListener('blur', () => { close(); paint(); });
    return { box, paint, key };
  }
  function buildTableQueryBar() {
    const bar = document.createElement('section');
    bar.id = 'table-query-bar';
    bar.setAttribute('aria-label', 'WHERE and ORDER BY');
    for (const [kind, label, icon] of [['where', 'WHERE', '▽'], ['order', 'ORDER BY', '≡']]) {
      const half = document.createElement('div'), history = document.createElement('button'), caption = document.createElement('label'), input = document.createElement('input'), clear = document.createElement('button');
      half.className = 'table-query-half';
      history.type = clear.type = 'button';
      history.className = clear.className = 'output-tool';
      history.id = `table-${kind}-history`;
      toolIcon(history, icon);
      history.title = 'Show History';
      history.setAttribute('aria-label', `${label} history`);
      history.setAttribute('aria-haspopup', 'menu');
      history.setAttribute('aria-expanded', 'false');
      history.onclick = () => {
        const record = current(), entries = record && filterBarHistory.get(filterBarKey(record))?.[kind] || [];
        if (entries.length) openToolbarMenu(history, 'Show History', entries.map(text => [text, { action: () => queryTable(record, { [kind]: text }) }]));
      };
      caption.htmlFor = input.id = `table-${kind}`;
      caption.textContent = label;
      Object.assign(input, { type: 'text', autocomplete: 'off', spellcheck: false, maxLength: 8192 });
      // The name of an empty field is grey; the × stands at the end of a field that has a text.
      const field = tableFields[kind] = sqlField(kind, input, () => { clear.hidden = !input.value; caption.style.color = input.value ? '' : 'var(--vscode-descriptionForeground)'; });
      input.onkeydown = event => {
        if (event.isComposing || field.key(event) || event.ctrlKey || event.metaKey) return;
        if (event.key === 'Enter' && !event.altKey && !event.shiftKey) { event.preventDefault(); event.stopPropagation(); queryTable(current(), { [kind]: input.value }, true); }
        else if (event.key === 'ArrowDown' && event.altKey) { event.preventDefault(); event.stopPropagation(); history.click(); }
        else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); focusChosenCell(); }
      };
      input.oninput = () => { clear.hidden = !input.value; };
      clear.id = `table-${kind}-clear`;
      toolIcon(clear, '×');
      clear.title = 'Clear';
      clear.setAttribute('aria-label', `Clear ${label}`);
      clear.onclick = () => { input.value = ''; clear.hidden = true; field.paint(); if ([current()?.tableQuery, askedTableQuery, nextTableQuery].some(query => query?.[kind])) queryTable(current(), { [kind]: '' }); input.focus(); };
      half.append(history, caption, field.box, clear);
      bar.append(half);
    }
    outputToolbar.after(bar);
  }
  /** The row with WHERE and ORDER BY can be put away. What it asks for goes on, and whatever writes into it brings it back. */
  function showTableFilter(isShown) {
    $('table-query-bar').hidden = !isShown;
    if (isShown) for (const kind of ['where', 'order']) tableFields[kind].paint();
  }
  const tableQueryBlocked = record => Boolean(record.state === 'running' || record.paging || record.editBusy || draft(record).pendingRequestId || editingCell?.id === record.id);
  const readsTableRows = record => record.state === 'running' || Boolean(record.paging);
  function queryTable(record, change, fromField = false) {
    if (!record?.tableQuery) return;
    const waits = Boolean(askedTableQuery) || tableQueryBlocked(record), { where, order } = { ...record.tableQuery, ...change };
    if (!fromField && !waits && where === record.tableQuery.where && order === record.tableQuery.order) return;
    if (change.where) showTableFilter(true);
    for (const kind of Object.keys(change)) keptTexts[kind] = $('table-' + kind).value;
    // One query is asked for at a time. The next one waits for its answer, for the rows that are read, and for a Submit or an open cell editor.
    if (waits) nextTableQuery = { ...nextTableQuery, ...change }; else askTableQuery(record, change);
  }
  /** `waited`: it was asked for while something else ran. The host does not connect a data source for it again. */
  function askTableQuery(record, change, waited) {
    const { where, order } = { ...record.tableQuery, ...change };
    askedTableQuery = { where, order, requestId: `${record.id}:query:${++requestSequence}`, before: JSON.stringify([record.tableQuery.where, record.tableQuery.order]) };
    vscode.postMessage({ type: 'queryTable', id: record.id, where, order, requestId: askedTableQuery.requestId, ...waited && { waited } });
  }
  function renderTableQueryBar(record) {
    const query = record.tableQuery ?? { where: '', order: '' }, shown = JSON.stringify([query.where, query.order]);
    if (record.tableQuery && record.state === 'done' && !record.gridError) for (const kind of ['where', 'order']) {
      const known = filterBarHistory.get(filterBarKey(record))?.[kind] || [];
      if (query[kind] && known[0] !== query[kind]) rememberFilterBar(record, kind, query[kind]);
    }
    // A condition from outside this page, as that of F4 on a foreign key, takes the place of a text that was not sent, and of one that waits.
    if (query.given !== givenTableQuery) {
      givenTableQuery = query.given; $('table-where').value = keptTexts.where = query.where;
      if (nextTableQuery) nextTableQuery = nextTableQuery.order === undefined ? undefined : { order: nextTableQuery.order };
    }
    // The names of the columns come with the first rows: the fields are drawn again whenever the rows are.
    // A record that was already on its way when Enter was pressed says nothing about the query: the fields wait for its answer.
    let isRefused = false;
    if (askedTableQuery && !readsTableRows(record) && (shown !== askedTableQuery.before || record.editResponseId === askedTableQuery.requestId)) {
      isRefused = Boolean(record.hasDraft) && shown === askedTableQuery.before;
      askedTableQuery = shownTableQuery = undefined;
    }
    if (!askedTableQuery && nextTableQuery && !tableQueryBlocked(record)) {
      const next = nextTableQuery;
      nextTableQuery = undefined;
      // Changes of the grid that were not given up a moment ago are not asked about again.
      if (!isRefused && Object.entries(next).some(([kind, text]) => text.trim() !== query[kind])) askTableQuery(record, next, true);
    }
    if (!askedTableQuery && !nextTableQuery && shown !== shownTableQuery) {
      for (const kind of ['where', 'order']) {
        const input = $('table-' + kind);
        // The query without its outer spaces is the same one, and the next word may be typed behind such a space.
        if (input.value.trim() === query[kind]) keptTexts[kind] = input.value;
        else if (input.value === keptTexts[kind]) input.value = keptTexts[kind] = query[kind];
      }
      shownTableQuery = shown;
    }
    for (const kind of ['where', 'order']) tableFields[kind]?.paint();
  }
  const columnSql = (record, name) => record.result?.edit?.columns?.find(column => column.name === name)?.sqlName ?? (/^[A-Za-z_]\w*$/u.test(name) ? name : '"' + name.replaceAll('"', '""') + '"');
  function tableFilterItems(record, cell, parent, add, separator) {
    const position = cellPositions.get(cell), name = record.result.columns[position.column], column = record.result.edit?.columns?.[position.column];
    const value = record.result.rows[sourceRowIndex(cell)]?.[position.column], sql = columnSql(record, name);
    const numeric = ['integer', 'decimal', 'float'].includes(column?.kind), literal = value === null || value === undefined || isCut(record, sourceRowIndex(cell), position.column) ? undefined
      : numeric && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/iu.test(String(value)) ? String(value) : barLiteral(value);
    const joined = clause => { const before = record.tableQuery.where; return before ? before + ' AND ' + clause : clause; };
    const row = clause => add(clause, true, () => { closeCellMenu(true); queryTable(record, { where: joined(clause) }); }, '', parent);
    row(sql + ' IS NULL');
    row(sql + ' IS NOT NULL');
    separator(parent);
    for (const operator of ['=', '<>', '>', '<', ...(numeric ? [] : ['LIKE', 'NOT LIKE'])]) {
      if (literal !== undefined) row(`${sql} ${operator} ${operator.endsWith('LIKE') ? barLiteral('%' + value + '%') : literal}`);
      add(`${sql} ${operator} ...`, true, () => {
        closeCellMenu();
        const input = $('table-where'), text = joined(`${sql} ${operator} ` + (numeric ? '' : "''")), caret = numeric ? text.length : text.length - 1;
        input.value = text;
        $('table-where-clear').hidden = false;
        showTableFilter(true);
        input.focus();
        input.setSelectionRange(caret, caret);
      }, '', parent);
    }
  }
  function openTableTransactionMenu(anchor) {
    const record = current();
    if (!record?.result?.edit) return;
    const manual = record.sessionState?.autocommit === false;
    const choose = mode => () => { if (manual !== (mode === 'manual')) send('setTransactionMode', { mode }); };
    openToolbarMenu(anchor, 'Transaction Mode', [['#', 'Transaction Mode'], ['Auto', { checked: !manual, action: choose('auto') }], ['Manual', { checked: manual, action: choose('manual') }],
      ['%', manual ? 'Changes remain pending until you commit or roll back' : 'Changes submitted to the database are auto-committed']]);
  }
  function syncTableTransaction(record) {
    const session = record?.sessionState, manual = session?.autocommit === false, idle = Boolean(record?.result?.edit && !tableQueryBlocked(record)), button = $('output-transaction');
    const label = 'Tx: ' + (manual ? 'Manual' : 'Auto');
    button.textContent = label + ' ▾';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.disabled = !idle || session?.inTransaction === true || record.result.edit.isProtected === true;
    for (const id of ['table-commit', 'table-rollback']) $(id).hidden = !manual;
    $('table-commit').disabled = !idle || !(session?.inTransaction || record.result.edit && count(draft(record)) > 0);
    $('table-rollback').disabled = !idle || session?.inTransaction !== true;
  }
  /** A turning sign over the middle of the rows while they are read. The rows that are there stay below it. */
  const loadingSign = document.createElement('div');
  loadingSign.id = 'grid-loading'; loadingSign.hidden = true; loadingSign.setAttribute('role', 'status'); loadingSign.setAttribute('aria-label', 'Loading');
  document.body.append(loadingSign);
  function showLoading(record) {
    loadingSign.hidden = !record || record.state !== 'running' && !(record.result && loadsRows(record));
    if (loadingSign.hidden) return;
    const grid = $('grid').getBoundingClientRect(), place = grid.width && grid.height ? grid : $('result-content').getBoundingClientRect();
    loadingSign.hidden = !place.width || !place.height;
    loadingSign.style.left = place.left + place.width / 2 + 'px';
    loadingSign.style.top = place.top + place.height / 2 + 'px';
  }
  new ResizeObserver(() => showLoading(current())).observe($('grid'));
  function syncOutputToolbar() {
    if (!outputToolbar) return;
    syncOutputPaneTools();
    const record = current(), result = record?.result, selector = $('result-view');
    outputToolbar.hidden = !record;
    const ready = Boolean(record?.state === 'done' && result?.columns.length && !selector.disabled);
    const available = value => ready && !selector.querySelector(`option[value="${value}"]`)?.disabled;
    const mode = ready ? resultLayout(record).mode : 'grid';
    const set = (id, enabled, pressed) => {
      const button = $(id);
      button.disabled = !enabled;
      if (pressed !== undefined) button.setAttribute('aria-pressed', String(pressed));
    };
    set('output-switch-table', ready, mode !== 'chart');
    set('output-switch-chart', available('chart'), mode === 'chart');
    const editing = !$('edit-tools').hidden;
    const usable = id => editing && !$(id).hidden && !$(id).disabled;
    // DataGrip leaves Add Row … Submit, Tx and DDL out of the toolbar for a result it cannot edit.
    for (const name of ['edits', 'transaction']) outputToolbar.querySelector(`[data-group="${name}"]`).hidden = !editing;
    outputToolbar.querySelector('[data-group="definition"]').hidden = !editing && !record?.canOpenTableDdl;
    const reloadable = Boolean(record && !$('reload').disabled && (editing || record.canReload));
    set('output-reload', reloadable);
    set('output-auto-refresh', reloadable || autoRefresh.seconds > 0);
    set('output-cancel', record?.state === 'running' && !$('running-result-tools').hidden && !$('cancel-result-query').disabled);
    set('output-add-row', usable('add-row'));
    if (directEditing(record)) {
      const rows = deletableRows(record), label = selectedGridRows(record).length === 1 ? 'Delete Row' : 'Delete Rows';
      set('output-delete-row', rows.length > 0);
      $('output-delete-row').title = label;
      $('output-delete-row').setAttribute('aria-label', label);
    } else {
      const remove = selectedRowDelete();
      set('output-delete-row', editing && Boolean(remove && !remove.disabled));
    }
    set('output-revert', usable('revert-selected'));
    set('output-preview', usable('review') && !record?.paging);
    set('output-submit', usable('submit-changes'));
    // The Tx selector moved out of the edit row; it shows only while that row is active, otherwise the disabled Tx button.
    const transactionShown = editing && !liveTable && !$('transaction-mode').hidden;
    $('output-transaction').hidden = transactionShown;
    $('output-transaction').parentElement.dataset.editing = String(transactionShown);
    $('output-transaction').textContent = 'Tx: ' + ($('transaction-mode').value === 'manual' ? 'Manual' : 'Auto');
    if (liveTable) syncTableTransaction(record);
    set('output-ddl', Boolean(record?.canOpenTableDdl && record.state === 'done' && !record.editBusy));
    set('output-find', ready && mode === 'grid' && gridLines.length > 0);
    set('output-record', ready, sideOpen(record));
    set('output-coloring', ready);
    set('output-geo', available('map'), mode === 'map');
    set('output-copy-database', ready && !$('export').disabled);
    set('output-compare', ready);
    set('output-view-as', ready);
    set('output-options', Boolean(record));
    const extractorButton = $('output-extractor'), label = extractorName(dataExtractor) || 'CSV';
    extractorButton.textContent = label + ' ▾';
    extractorButton.title = 'Data Extractor: ' + label;
    extractorButton.setAttribute('aria-label', label);
    extractorButton.disabled = !ready;
    if (!document.getElementById('result-extractor-popup')) extractorButton.setAttribute('aria-expanded', 'false');
    // DataGrip shows its toolbar actions disabled rather than removing them.
    for (const element of outputToolbar.querySelectorAll('[data-moved]')) if (element.hidden) { element.hidden = false; element.disabled = true; }
    // While its rows are read a result cannot be reloaded. That is no end of the refresh; a result that failed or is gone is.
    const refreshed = autoRefresh.seconds && history.find(item => item.id === autoRefresh.id);
    if (autoRefresh.seconds && (!refreshed || refreshed.state === 'error' || refreshed.closing)) stopAutoRefresh();
    $('output-auto-refresh').setAttribute('aria-pressed', String(autoRefresh.seconds > 0 && autoRefresh.id === currentId));
    applyTableColoring(record);
    layoutOutputToolbar();
  }
  // Hides the left part's last actions until the row fits and lists them under ».
  function layoutOutputToolbar() {
    if (!outputToolbar || outputToolbar.hidden) return;
    const overflow = $('output-toolbar-overflow'), spacer = outputToolbar.querySelector('.output-toolbar-spacer');
    const groups = [...outputToolbar.querySelectorAll('.output-toolbar-group')].filter(group => !group.hidden &&
      group.compareDocumentPosition(spacer) & Node.DOCUMENT_POSITION_FOLLOWING), left = groups.flatMap(group => [...group.children]);
    // Measuring hides » for a moment; give it back the focus it had, or a popup chosen from it would leave none.
    const focused = document.activeElement === overflow;
    for (const item of [...groups, ...left]) item.classList.remove('output-overflowed');
    overflow.hidden = true;
    if (outputToolbar.scrollWidth <= outputToolbar.clientWidth + 1) {
      if (focused) ($('result-content').hidden ? outputToolbar : $('result-content')).focus({ preventScroll: true });
      return;
    }
    overflow.hidden = false;
    if (focused) overflow.focus({ preventScroll: true });
    for (const item of [...left].reverse()) {
      if (outputToolbar.scrollWidth <= outputToolbar.clientWidth + 1) break;
      item.classList.add('output-overflowed');
      // A group whose actions all moved behind » takes no room, its separator included.
      const group = item.parentElement;
      if ([...group.children].every(child => child.classList.contains('output-overflowed') || child.hidden)) group.classList.add('output-overflowed');
    }
  }
  function openToolbarOverflow(anchor) {
    const items = [...outputToolbar.querySelectorAll('.output-overflowed')].filter(item => item.tagName === 'BUTTON' && !item.hidden);
    openToolbarMenu(anchor, 'More actions', items.map(item => [item.getAttribute('aria-label') || item.textContent.trim(), {
      enabled: !item.disabled, ...(item.hasAttribute('aria-pressed') && { role: 'menuitemcheckbox', checked: item.getAttribute('aria-pressed') === 'true' }),
      action: () => item.runToolbarAction ? item.runToolbarAction(anchor) : item.click()
    }]));
  }
  function closeToolbarMenu(restoreFocus = false) {
    if (!toolbarMenu) return;
    toolbarMenu.remove();
    toolbarMenu = undefined;
    const anchor = toolbarMenuAnchor;
    toolbarMenuAnchor = undefined;
    anchor?.setAttribute('aria-expanded', 'false');
    if (restoreFocus && anchor?.isConnected) anchor.focus({ preventScroll: true });
  }
  // A popup under a toolbar button. rows: [label, { enabled, checked, role, shortcut, action }] or '-' for a separator
  // or ['#', label] for a group heading.
  function openToolbarMenu(anchor, name, rows, at, opensOnChosen = false) {
    if (toolbarMenu && toolbarMenuAnchor === anchor && !at) { closeToolbarMenu(true); return; }
    closeToolbarMenu();
    const menu = document.createElement('div');
    menu.id = 'result-toolbar-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', name);
    for (const row of rows) {
      if (row === '-') {
        const line = document.createElement('div');
        line.setAttribute('role', 'separator');
        line.className = 'result-header-menu-separator';
        menu.append(line);
        continue;
      }
      if (row[0] === '%') {
        // A note under the rows, like the description at the bottom of DataGrip's Transaction Mode popup.
        const note = document.createElement('div');
        note.setAttribute('role', 'separator');
        note.className = 'result-toolbar-menu-note';
        note.textContent = row[1];
        menu.append(note);
        continue;
      }
      if (row[0] === '#' && row[2]) {
        // The head of some rows that fold under it: a press, Enter or the arrow keys.
        const head = document.createElement('button'), arrow = document.createElement('span'), text = document.createElement('span');
        head.type = 'button'; head.tabIndex = -1; head.className = 'result-toolbar-menu-fold'; head.setAttribute('role', 'menuitem'); head.setAttribute('aria-expanded', 'true');
        arrow.className = 'result-header-menu-check'; arrow.setAttribute('aria-hidden', 'true'); arrow.textContent = '▾'; text.className = 'result-toolbar-menu-label'; text.textContent = row[1];
        head.append(arrow, text);
        head.onclick = () => fold(head, head.getAttribute('aria-expanded') !== 'true');
        menu.append(head);
        continue;
      }
      if (row[0] === '#') {
        const heading = document.createElement('div');
        heading.setAttribute('role', 'separator');
        heading.className = 'result-toolbar-menu-heading';
        heading.textContent = row[1];
        menu.append(heading);
        continue;
      }
      const [label, { enabled = true, checked, role = checked === undefined ? 'menuitem' : 'menuitemradio', shortcut = '', submenu = false,
        note = '', action = () => {} } = {}] = row;
      const button = document.createElement('button'), check = document.createElement('span'), text = document.createElement('span');
      button.type = 'button';
      button.tabIndex = -1;
      button.setAttribute('role', role);
      if (checked !== undefined) button.setAttribute('aria-checked', String(checked));
      if (submenu) button.setAttribute('aria-haspopup', 'menu');
      button.disabled = !enabled;
      check.className = 'result-header-menu-check';
      check.setAttribute('aria-hidden', 'true');
      check.textContent = checked ? '✓' : '';
      text.className = 'result-toolbar-menu-label';
      text.textContent = label;
      if (note) {
        const grey = document.createElement('span');
        grey.style.color = 'var(--vscode-descriptionForeground)';
        grey.textContent = ' ' + note;
        text.append(grey);
      }
      button.append(check, text);
      if (shortcut || submenu) {
        const key = document.createElement('span');
        key.className = submenu ? 'result-header-menu-arrow' : 'result-header-menu-shortcut';
        key.textContent = submenu ? '›' : shortcut;
        button.append(key);
      }
      if (shortcut) button.setAttribute('aria-keyshortcuts', shortcut.replace(/Ctrl/g, 'Control'));
      button.onclick = () => {
        if (button.disabled) return;
        closeToolbarMenu();
        action();
        const active = document.activeElement;
        if (!active || active === document.body || !active.isConnected) anchor.focus({ preventScroll: true });
      };
      menu.append(button);
    }
    const headOf = button => { let head = button; while (head && !head.matches('.result-toolbar-menu-fold')) head = head.matches('[role="separator"]') ? null : head.previousElementSibling; return head; };
    const fold = (head, isOpen) => {
      head.setAttribute('aria-expanded', String(isOpen)); head.firstElementChild.textContent = isOpen ? '▾' : '▸';
      for (let row = head.nextElementSibling; row && !row.matches('.result-toolbar-menu-fold, [role="separator"]'); row = row.nextElementSibling) row.hidden = !isOpen;
    };
    let typed = '', typedAt = 0;
    menu.addEventListener('keydown', event => {
      const items = [...menu.querySelectorAll('button:not(:disabled):not([hidden])')], at = items.indexOf(document.activeElement);
      const head = ['ArrowLeft', 'ArrowRight'].includes(event.key) && at >= 0 ? headOf(items[at]) : null;
      if (event.key === 'Escape') closeToolbarMenu(true);
      else if (event.key === 'Tab') closeToolbarMenu(false);
      else if (head) { if (items[at] === head) fold(head, event.key === 'ArrowRight'); else if (event.key === 'ArrowLeft') head.focus(); }
      else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        items[(at + step + items.length) % items.length]?.focus();
      } else if (event.key === 'Home') items[0]?.focus();
      else if (event.key === 'End') items.at(-1)?.focus();
      else if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.altKey && !event.metaKey) {
        // Letters typed one behind the other go to the row that begins with all of them, as T and E to Text. One alone, or one that leads no
        // further, goes to the next row that begins with it.
        const letter = event.key.toLowerCase(), rowFrom = (start, text) => [...items.slice(start), ...items.slice(0, start)]
          .find(item => item.querySelector('.result-toolbar-menu-label').textContent.toLowerCase().startsWith(text));
        typed = event.timeStamp - typedAt < 1000 ? typed + letter : letter;
        typedAt = event.timeStamp;
        const found = typed.length > 1 && rowFrom(Math.max(at, 0), typed);
        if (!found) typed = letter;
        (found || rowFrom(at + 1, letter))?.focus();
      } else return;
      if (event.key !== 'Tab') event.preventDefault();
      event.stopPropagation();
    });
    document.body.append(menu);
    toolbarMenu = menu;
    toolbarMenuAnchor = anchor;
    toolbarMenuRecordId = current()?.id;
    anchor.setAttribute('aria-expanded', 'true');
    const rect = at ? { left: at.x, top: at.y, bottom: at.y } : anchor.getBoundingClientRect();
    menu.style.left = Math.max(4, Math.min(rect.left, innerWidth - menu.offsetWidth - 4)) + 'px';
    const below = rect.bottom + 2, above = rect.top - menu.offsetHeight - 2;
    menu.style.top = (below + menu.offsetHeight <= innerHeight - 4 || above < 4 ? Math.max(4, Math.min(below, innerHeight - menu.offsetHeight - 4)) : above) + 'px';
    (opensOnChosen && menu.querySelector('button[role="menuitemradio"][aria-checked="true"]:not(:disabled)') || menu.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true });
  }
  function openViewAsMenu(anchor) {
    const record = current();
    if (!record?.result) return;
    const mode = resultLayout(record).mode, selector = $('result-view');
    const enabled = value => !selector.disabled && !selector.querySelector(`option[value="${value}"]`)?.disabled;
    const show = value => () => updateResultLayout(layout => { layout.mode = value; });
    openToolbarMenu(anchor, 'View as', [
      ['Transpose', { role: 'menuitemcheckbox', checked: mode === 'transpose', enabled: enabled('transpose'),
        action: show(mode === 'transpose' ? 'grid' : 'transpose') }],
      '-',
      ['Table', { checked: !['tree', 'text'].includes(mode), enabled: enabled('grid'), action: show('grid') }],
      ['Tree', { checked: mode === 'tree', enabled: enabled('tree'), action: show('tree') }],
      ['Text', { checked: mode === 'text', enabled: enabled('text'), action: show('text') }]
    ]);
  }
  function openOptionsMenu(anchor) {
    const record = current();
    if (!record) return;
    const cell = gridTabCell?.isConnected ? gridTabCell : undefined;
    const sql = Boolean(record.state === 'done' && record.sql?.trim()), isOrderBy = sortThroughOrderBy(record);
    openToolbarMenu(anchor, 'Options', [
      ...sideOpen(record) ? [['Hide Value Editor', { shortcut: 'Shift+Escape', action: () => closeSidePanel() }]] : [
        ['Show Value Editor', { shortcut: 'Shift+Enter', enabled: Boolean(cell && (sideTakes(record) || gridExpressionTarget(cell))), action: () => openCellValueEditor(cell) }],
        ['Show Aggregate View', { enabled: Boolean(cell), action: () => showAggregateView(record) }]],
      '-',
      // The tab of a table has two choices more. Without ORDER BY a head sorts the rows on hand.
      ...record.tableQuery ? [['Sort via ORDER BY', { role: 'menuitemcheckbox', checked: isOrderBy, enabled: Boolean(record.result) && !sortBlocked(record), action: () => { localFilterState(record).sortViaOrderBy = !isOrderBy; render(); } }],
        ['Show Filter', { role: 'menuitemcheckbox', checked: !$('table-query-bar').hidden, action: () => showTableFilter($('table-query-bar').hidden) }]] : [],
      ['Paste Format', { enabled: directEditing(record), submenu: true, action: () => openPasteFormats(anchor) }],
      '-',
      ['Reset View', { enabled: canResetView(record), action: () => resetView(record) }],
      '-',
      ['View Query', { enabled: sql && !$('show-result-sql').disabled, action: () => $('show-result-sql').click() }],
      ['Copy Query to Console', { enabled: record.canCopyToConsole === true, action: () => vscode.postMessage({ type: 'copyQueryToConsole', id: record.id }) }],
      ['Copy Query to Clipboard', { enabled: sql && !record.sqlTruncated, action: () => vscode.postMessage({ type: 'copyResultSql', id: record.id }) }],
      ['Open Data Views Settings…', { action: () => vscode.postMessage({ type: 'openDataViewsSettings' }) }]
    ]);
  }
  // What a text from the clipboard is taken for: cells with tabs between them, as grids and spreadsheets copy them, or a format of the settings.
  let pasteFormat;
  function openPasteFormats(anchor) {
    if (!csvFormats.some(([id]) => id === pasteFormat)) pasteFormat = undefined;
    const row = (id, label) => [label, { checked: pasteFormat === id, action: () => { pasteFormat = id; } }];
    openToolbarMenu(anchor, 'Paste Format', [row(undefined, 'As Copied'), '-', ...csvFormats.map(([id, label]) => row(id, label))]);
  }
  const autoRefreshChoices = [[0, 'Disabled'], [5, '5 s'], [10, '10 s'], [30, '30 s'], [60, '1 m'], [300, '5 m']];
  function stopAutoRefresh() {
    clearInterval(autoRefresh.timer);
    autoRefresh = { seconds: 0, timer: undefined };
    $('output-auto-refresh')?.setAttribute('aria-pressed', 'false');
  }
  function startAutoRefresh(seconds) {
    stopAutoRefresh();
    if (!seconds) return;
    const id = currentId;
    autoRefresh = { seconds, id, timer: setInterval(() => {
      // Reload only the same result while nothing is being edited or sent, as DataGrip skips a refresh with pending changes. The rows of a query
      // that cannot be edited are read again as well.
      if (currentId !== id || editingCell || $('output-reload').disabled || !$('edit-tools').hidden && !$('review').disabled || document.querySelector('dialog[open]')) return;
      $('reload').click();
    }, seconds * 1000) };
    $('output-auto-refresh').setAttribute('aria-pressed', 'true');
  }
  /** Custom Update Interval: whole seconds, and 0 turns the refresh off. */
  function askRefreshInterval(anchor) {
    const dialog = document.createElement('dialog'), form = document.createElement('form'), title = document.createElement('h2'), label = document.createElement('label'), input = document.createElement('input'), actions = document.createElement('div'), ok = document.createElement('button'), cancel = document.createElement('button');
    dialog.id = 'refresh-interval'; dialog.setAttribute('aria-labelledby', 'refresh-interval-title');
    title.id = 'refresh-interval-title'; title.textContent = 'Custom Update Interval';
    Object.assign(input, { type: 'number', min: '0', max: '86400', step: '1', required: true, value: String(autoRefresh.id === currentId ? autoRefresh.seconds : 0) });
    label.append('Update interval in seconds', input);
    actions.className = 'refresh-interval-actions'; ok.type = 'submit'; ok.textContent = 'OK'; cancel.type = 'button'; cancel.textContent = 'Cancel';
    actions.append(ok, cancel); form.append(title, label, actions); dialog.append(form); document.body.append(dialog);
    const asked = currentId, close = () => { dialog.close(); dialog.remove(); if (anchor.isConnected) anchor.focus({ preventScroll: true }); };
    form.onsubmit = event => { event.preventDefault(); const seconds = Number(input.value); close(); if (currentId === asked && Number.isInteger(seconds)) startAutoRefresh(seconds); };
    cancel.onclick = close;
    dialog.oncancel = event => { event.preventDefault(); close(); };
    dialog.showModal(); input.select();
  }
  function openAutoRefreshMenu(anchor) {
    const now = autoRefresh.id === currentId ? autoRefresh.seconds : 0, isCustom = !autoRefreshChoices.some(([seconds]) => seconds === now);
    openToolbarMenu(anchor, 'Table Result Auto Refresh', [
      ...autoRefreshChoices.map(([seconds, label]) => [label, { checked: now === seconds,
        action: () => startAutoRefresh(seconds) }]),
      '-',
      ['Custom…', { role: 'menuitemradio', checked: isCustom, ...(isCustom && { note: now + ' s' }), action: () => askRefreshInterval(anchor) }]
    ]);
  }
  // Table Coloring Options: Sequential shades numeric cells by value, Diverging shades below and above the middle of
  // the range in two colors. The range is each column's or the whole table's, as chosen under Options.
  const tableColoring = record => {
    const value = resultLayout(record).coloring;
    return { mode: ['sequential', 'diverging'].includes(value?.mode) ? value.mode : 'off', scope: value?.scope === 'table' ? 'table' : 'column', booleans: value?.booleans !== false };
  };
  /** Whether the values of a column are true and false, also where the database writes them as 1 and 0. */
  const holdsBooleans = (record, index) => { const column = record.result.edit?.columns?.[index], field = record.result.fields?.[index]; return column?.kind === 'boolean' || booleanColumnType.test(String(column?.type || (typeof field?.type === 'string' ? field.type : ''))) || field?.length === 1 && [1, 16].includes(field.type); };
  const truthNumber = value => value === true || /^(?:1|t|true)$/iu.test(String(value)) ? 1 : value === false || /^(?:0|f|false)$/iu.test(String(value)) ? 0 : NaN;
  function openColoringMenu(anchor) {
    const record = current();
    if (!record?.result) return;
    const { mode, scope, booleans } = tableColoring(record), on = mode !== 'off';
    const set = change => () => updateResultLayout(layout => { layout.coloring = { ...tableColoring(record), ...change }; });
    openToolbarMenu(anchor, 'Table Coloring Options', [
      ['#', 'Table Color Mapping'],
      ['Off', { checked: mode === 'off', action: set({ mode: 'off' }) }],
      ['Sequential', { checked: mode === 'sequential', action: set({ mode: 'sequential' }) }],
      ['Diverging', { checked: mode === 'diverging', action: set({ mode: 'diverging' }) }],
      ['#', 'Options'],
      ['Each Column Independently', { checked: on && scope === 'column', enabled: on, action: set({ scope: 'column' }) }],
      ['Whole Table', { checked: on && scope === 'table', enabled: on, action: set({ scope: 'table' }) }],
      '-',
      ['Color Boolean Columns', { role: 'menuitemcheckbox', checked: on && booleans, enabled: on, action: set({ booleans: !booleans }) }]
    ]);
  }
  let coloring;
  const numbersRead = new WeakMap(), colorValue = value => { const shown = value === null || value === undefined ? '' : text(value).trim(); return shown === '' ? NaN : Number(shown); };
  /** The numbers of a column by its rows. Those of the rows as they were read are kept, because every change asks for the range of all of them again. */
  function colorNumbers(record, index) {
    const { rows } = record.result, kept = numbersRead.get(rows) ?? new Map();
    numbersRead.set(rows, kept);
    if (!kept.has(index)) kept.set(index, Float64Array.from(rows, values => colorValue(values[index])));
    const read = kept.get(index);
    return row => row.inserted || row.pending || row.wrong ? colorValue(localRowValue(record, row, index)) : read[row.index];
  }
  function applyTableColoring(record) {
    const { mode, scope, booleans } = record?.result ? tableColoring(record) : { mode: 'off' }, before = coloring;
    $('output-coloring')?.setAttribute('aria-pressed', String(mode !== 'off'));
    coloring = undefined;
    if (mode !== 'off' && resultLayout(record).mode === 'grid' && gridSheet) {
      // NULL and empty cells, and values shown in another form (a timestamp display type), are left uncolored.
      const numbers = new Map(gridColumns.filter(index => record.chart?.numeric?.includes(index) && columnDisplayType(record, index) === 'number').map(index => [index, colorNumbers(record, index)])), ranges = new Map();
      for (const [index, numberOf] of numbers) {
        const place = scope === 'table' ? 'table' : index;
        let { min, max } = ranges.get(place) ?? { min: Infinity, max: -Infinity };
        for (const { row } of gridSheet.every) {
          const value = numberOf(row);
          if (!Number.isFinite(value)) continue;
          if (value < min) min = value;
          if (value > max) max = value;
        }
        ranges.set(place, { min, max });
      }
      const truths = new Set(booleans ? gridColumns.filter(index => holdsBooleans(record, index)) : []);
      for (const index of gridColumns) if (holdsBooleans(record, index)) numbers.delete(index);
      for (const index of truths) numbers.set(index, row => truthNumber(localRowValue(record, row, index)));
      coloring = { numbers, ranges, mode, scope, truths };
    }
    if (before || coloring) for (const line of gridSheet?.isWhole ? gridSheet.every : gridSheet?.drawn ?? []) colorLine(line);
  }
  function colorLine({ row, tr }) {
    for (let at = 1; at < tr.cells.length; at++) {
      const cell = tr.cells[at], index = gridColumnOf(cell);
      if (cell.dataset.coloring) { cell.style.removeProperty('background-color'); delete cell.dataset.coloring; }
      const numberOf = coloring?.numbers.get(index);
      if (!numberOf) continue;
      // False and true are the two ends, whatever the numbers beside them are.
      const value = numberOf(row), { min, max } = coloring.truths.has(index) ? { min: 0, max: 1 } : coloring.ranges.get(coloring.scope === 'table' ? 'table' : index);
      if (!Number.isFinite(value) || max === min) continue;
      let color, share;
      if (coloring.mode === 'sequential') { color = 'var(--vscode-charts-blue)'; share = (value - min) / (max - min); }
      else {
        const middle = (min + max) / 2, offset = (value - middle) / ((max - min) / 2);
        color = offset < 0 ? 'var(--vscode-charts-blue)' : 'var(--vscode-charts-red)';
        share = Math.abs(offset);
      }
      cell.style.backgroundColor = `color-mix(in srgb, ${color} ${Math.round(share * 45)}%, transparent)`;
      cell.dataset.coloring = coloring.mode;
    }
  }
  // The result tabs of Database Output: a close button on each tab and DataGrip's tab menu.
  function closeResultTab(id) {
    const record = history.find(item => item.id === id);
    if (!record || record.closing || record.state === 'running' || record.editBusy || editingCell || draft(record).pendingRequestId) return;
    vscode.postMessage({ type: 'closeResult', id });
  }
  // Close All Tabs and Close Other Tabs leave pinned tabs open, as in the original.
  function closeResultTabs(records) {
    for (const record of records) if (!record.tabPinned) closeResultTab(record.id);
  }
  // In DataGrip, Output and a query plan are content tabs of Database Output like the result tabs, so Select Next Tab,
  // Select Previous Tab and Show List of Tabs go through them too.
  function contentTabs() {
    const pane = document.body.dataset.resultPane || 'result', tabs = [];
    if (outputSurface) tabs.push({ element: $('database-output-show-output'), label: 'Output', selected: pane === 'output', show: () => showDatabaseOutput(true, true) });
    for (const record of visibleHistory()) {
      const element = $('query-result-' + record.id);
      if (element && !element.disabled) tabs.push({ element, label: record.tabName || record.tableLabel || 'Result ' + record.id, selected: pane === 'result' && record.id === currentId,
        show: focusGrid => { element.click(); if (focusGrid) ($('grid').querySelector('[data-result-cell][tabindex="0"]') || $('result-content')).focus({ preventScroll: true }); } });
    }
    if (outputSurface && !$('database-output-show-plan').disabled) tabs.push({ element: $('database-output-show-plan'), label: 'Query Plan', selected: pane === 'plan',
      show: () => showDatabaseOutput('plan', true) });
    return tabs;
  }
  function selectResultTab(step) {
    const tabs = contentTabs();
    if (tabs.length < 2) return;
    const fromGrid = $('result-content').contains(document.activeElement);
    const at = Math.max(0, tabs.findIndex(tab => tab.selected));
    tabs[(at + step + tabs.length) % tabs.length].show(fromGrid);
  }
  function openResultTabList(anchor) {
    openToolbarMenu(anchor, 'Tabs', contentTabs().map(tab => [tab.label, { checked: tab.selected, action: () => tab.show(true) }]), undefined, true);
  }
  // Group Tabs (the tool window's Options menu) shows the tabs as one button with the selected tab's title. The button
  // lists Output and the result tabs, as DataGrip's grouped content tabs do.
  let groupTabs = false;
  function updateTabCombo() {
    const combo = $('database-output-tab-combo');
    if (!combo) return;
    const grouped = groupTabs && !outputOnly;
    document.body.dataset.groupTabs = String(grouped);
    if (!grouped) return;
    const selected = contentTabs().find(tab => tab.selected), label = (selected?.label ?? 'Output') + ' ▾';
    if (combo.textContent !== label) combo.textContent = label;
    // As on the tab it stands for, the tooltip is the result's query.
    const tip = selected?.element?.title || '';
    if (combo.title !== tip) combo.title = tip;
  }
  // Output's tab menu in DataGrip has no Rename, Close Tab or Pin; Close Other Tabs closes the result tabs.
  function openOutputTabMenu(button, x, y) {
    const results = visibleHistory(), several = contentTabs().length > 1;
    openToolbarMenu(button, 'Output tab actions', [
      ['Close All Tabs', { action: () => closeResultTabs(results) }],
      ['Close Other Tabs', { enabled: results.length > 0, action: () => closeResultTabs(results) }],
      '-',
      ['Select Next Tab', { shortcut: 'Alt+Right', enabled: several, action: () => selectResultTab(1) }],
      ['Select Previous Tab', { shortcut: 'Alt+Left', enabled: several, action: () => selectResultTab(-1) }],
      ['Show List of Tabs', { shortcut: 'Alt+Down', enabled: several, action: () => openResultTabList(button) }]
    ], x === undefined ? undefined : { x, y });
  }
  function openResultTabMenu(record, button, x, y) {
    const others = visibleHistory().filter(item => item.id !== record.id), several = contentTabs().length > 1;
    openToolbarMenu(button, 'Result tab actions', [
      ['Rename Tab', { action: () => vscode.postMessage({ type: 'renameResult', id: record.id }) }],
      '-',
      ['Close Tab', { shortcut: 'Ctrl+Shift+F4', action: () => closeResultTab(record.id) }],
      ['Close All Tabs', { action: () => closeResultTabs(visibleHistory()) }],
      ['Close Other Tabs', { enabled: others.length > 0, action: () => closeResultTabs(others) }],
      '-',
      [record.tabPinned ? 'Unpin Tab' : 'Pin Tab', { action: () => vscode.postMessage({ type: 'setResultPin', id: record.id, pinned: !record.tabPinned }) }],
      '-',
      ['Select Next Tab', { shortcut: 'Alt+Right', enabled: several, action: () => selectResultTab(1) }],
      ['Select Previous Tab', { shortcut: 'Alt+Left', enabled: several, action: () => selectResultTab(-1) }],
      ['Show List of Tabs', { shortcut: 'Alt+Down', enabled: several, action: () => openResultTabList(button) }]
    ], x === undefined ? undefined : { x, y });
  }
  if (outputSurface) {
    document.addEventListener('pointerdown', event => {
      if (toolbarMenu && !toolbarMenu.contains(event.target) && !toolbarMenuAnchor?.contains(event.target)) closeToolbarMenu();
    }, true);
    document.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.isComposing || editingCell || toolbarMenu) return;
      if (cellOf(event.target)?.closest?.('input, textarea, select, [contenteditable="true"], dialog, [role="dialog"], [role="menu"]')) return;
      const key = event.key, plainAlt = event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey;
      const showingResult = !$('result-content').hidden, selected = contentTabs().find(tab => tab.selected);
      // Output cannot be closed, as in DataGrip.
      if (event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey && key === 'F4' && showingResult) closeResultTab(currentId);
      else if (plainAlt && (key === 'ArrowRight' || key === 'ArrowLeft')) selectResultTab(key === 'ArrowRight' ? 1 : -1);
      else if (plainAlt && key === 'ArrowDown' && selected) openResultTabList(document.body.dataset.groupTabs === 'true' ? $('database-output-tab-combo') : selected.element);
      else return;
      event.preventDefault();
      event.stopPropagation();
    });
  }
  function positionPagination() {
    const control = $('browse-pagination');
    if (dataEditorPreferences.paginationPosition === 'toolbar') {
      if (centralTable) $('table-compact-actions').prepend(control);
      else (outputToolbar || $('result-toolbar')).append(control);
    } else $('status').before(control);
    document.body.dataset.paginationPosition = dataEditorPreferences.paginationPosition;
  }
  positionPagination();
  if (centralTable) {
    $('page-size').tabIndex = -1;
    const pagination = $('browse-pagination');
    const first = document.createElement('button');
    first.id = 'page-first';
    first.type = 'button';
    first.textContent = 'First Page';
    pagination.prepend(first);
    rowCountButton = document.createElement('button');
    rowCountButton.id = 'row-count-button';
    rowCountButton.type = 'button';
    rowCountButton.setAttribute('aria-haspopup', 'menu');
    rowCountButton.setAttribute('aria-expanded', 'false');
    rowCountButton.textContent = '0 rows';
    const total = document.createElement('button');
    total.id = 'row-count-total';
    total.type = 'button';
    total.title = 'Count Rows';
    const last = document.createElement('button');
    last.id = 'page-last';
    last.type = 'button';
    last.textContent = 'Last Page';
    const more = document.createElement('button');
    more.id = 'row-count-more';
    more.type = 'button';
    more.textContent = '⋮';
    more.setAttribute('aria-label', 'More row-count actions');
    more.setAttribute('aria-haspopup', 'menu');
    more.setAttribute('aria-expanded', 'false');
    rowCountMenu = document.createElement('div');
    rowCountMenu.id = 'row-count-menu';
    rowCountMenu.setAttribute('role', 'menu');
    rowCountMenu.setAttribute('aria-label', 'Rows and page size');
    rowCountMenu.hidden = true;
    const positionMenu = document.createElement('div');
    positionMenu.id = 'row-count-position-menu';
    positionMenu.setAttribute('role', 'menu');
    positionMenu.setAttribute('aria-label', 'Paging position');
    positionMenu.hidden = true;
    for (const [position, label] of [
      ['gridBottom', 'Move This Paging To Center'],
      ['gridBottomLeft', 'Move This Paging To Left'],
      ['gridBottomRight', 'Move This Paging To Right'],
      ['toolbar', 'Move This Paging To Editor Toolbar']
    ]) {
      const choice = document.createElement('button');
      choice.type = 'button';
      choice.dataset.paginationPosition = position;
      choice.setAttribute('role', 'menuitem');
      choice.textContent = label;
      positionMenu.append(choice);
    }
    const countButton = document.createElement('button');
    countButton.id = 'row-count-exact';
    countButton.type = 'button';
    countButton.setAttribute('role', 'menuitem');
    countButton.textContent = 'Count Rows';
    const pageSizeHeading = document.createElement('div');
    pageSizeHeading.className = 'row-count-menu-heading';
    pageSizeHeading.textContent = 'Page Size';
    rowCountMenu.append(countButton, pageSizeHeading);
    for (const size of [10, 100, 250, 500, 1000]) {
      const choice = document.createElement('button');
      choice.type = 'button';
      choice.dataset.pageSize = String(size);
      choice.setAttribute('role', 'menuitemradio');
      choice.setAttribute('aria-checked', 'false');
      choice.textContent = size.toLocaleString('en-US') + (size === 500 ? ' Default' : '');
      rowCountMenu.append(choice);
    }
    const all = document.createElement('button');
    all.id = 'row-count-all';
    all.type = 'button';
    all.setAttribute('role', 'menuitemradio');
    all.setAttribute('aria-checked', 'false');
    all.textContent = 'All';
    const custom = document.createElement('button');
    custom.id = 'row-count-custom';
    custom.type = 'button';
    custom.setAttribute('role', 'menuitem');
    custom.textContent = 'Custom...';
    const customDialog = document.createElement('div');
    customDialog.id = 'row-count-custom-dialog';
    customDialog.setAttribute('role', 'dialog');
    customDialog.setAttribute('aria-modal', 'true');
    customDialog.setAttribute('aria-label', 'Change Page Size');
    customDialog.hidden = true;
    const customForm = document.createElement('form');
    customForm.id = 'row-count-custom-form';
    customForm.innerHTML = '<h2>Change Page Size</h2><label><input id="row-count-custom-limited" type="checkbox"> Limit page size to</label><input id="row-count-custom-size" type="number" min="1" max="1000" step="1" value="500" disabled><div class="row-count-dialog-actions"><button type="submit">OK</button><button id="row-count-custom-cancel" type="button">Cancel</button></div>';
    customDialog.append(customForm);
    document.body.append(customDialog);
    rowCountMenu.append(all, custom);
    $('page-next').before(rowCountButton, total);
    $('page-next').after(last, more);
    pagination.append(rowCountMenu, positionMenu);
    const closeRowCountMenu = () => {
      rowCountMenu.hidden = true;
      rowCountButton.setAttribute('aria-expanded', 'false');
    };
    const closePositionMenu = () => {
      positionMenu.hidden = true;
      more.setAttribute('aria-expanded', 'false');
    };
    const closeCustomDialog = () => { customDialog.hidden = true; rowCountButton.focus(); };
    const choosePageSize = size => {
      const select = $('page-size');
      if (![...select.options].some(option => option.value === String(size))) {
        const option = document.createElement('option');
        option.value = option.textContent = String(size);
        select.append(option);
      }
      select.value = String(size);
      select.dispatchEvent(new Event('change', { bubbles: true }));
      closeRowCountMenu();
      rowCountButton.focus();
    };
    rowCountButton.onclick = () => {
      closePositionMenu();
      rowCountMenu.hidden = !rowCountMenu.hidden;
      rowCountButton.setAttribute('aria-expanded', String(!rowCountMenu.hidden));
      if (!rowCountMenu.hidden) {
        if (document.body.dataset.paginationPosition === 'gridBottom') {
          rowCountMenu.style.left = `${rowCountButton.offsetLeft + 7}px`;
        } else rowCountMenu.style.left = '';
        countButton.focus();
      }
    };
    first.onclick = () => { if (!first.disabled) browse(0); };
    last.onclick = () => {
      const record = current();
      if (record?.result?.edit && !last.disabled) send('lastTablePage', { modelId: record.result.edit.modelId });
    };
    more.onclick = () => {
      closeRowCountMenu();
      positionMenu.hidden = !positionMenu.hidden;
      more.setAttribute('aria-expanded', String(!positionMenu.hidden));
      if (!positionMenu.hidden) {
        const currentPosition = dataEditorPreferences.paginationPosition;
        const order = currentPosition === 'gridBottomLeft'
          ? ['gridBottomRight', 'gridBottom', 'toolbar']
          : currentPosition === 'gridBottomRight'
            ? ['gridBottomLeft', 'gridBottom', 'toolbar']
            : currentPosition === 'toolbar'
              ? ['gridBottomLeft', 'gridBottomRight', 'gridBottom']
              : ['gridBottomLeft', 'gridBottomRight', 'toolbar'];
        const choices = [...positionMenu.querySelectorAll('[data-pagination-position]')];
        for (const position of order) positionMenu.append(choices.find(choice => choice.dataset.paginationPosition === position));
        for (const choice of choices) {
          choice.hidden = choice.dataset.paginationPosition === dataEditorPreferences.paginationPosition;
        }
        positionMenu.querySelector('button:not([hidden])')?.focus();
      }
    };
    for (const choice of positionMenu.querySelectorAll('[data-pagination-position]')) {
      choice.onclick = () => {
        const record = current();
        if (!record?.result?.browse) return;
        dataEditorPreferences.paginationPosition = choice.dataset.paginationPosition;
        positionPagination();
        closePositionMenu();
        vscode.postMessage({ type: 'setPaginationPosition', id: record.id,
          position: dataEditorPreferences.paginationPosition });
        more.focus();
      };
    }
    countButton.onclick = () => {
      total.click();
      closeRowCountMenu();
      rowCountButton.focus();
    };
    total.onclick = () => {
      const record = current();
      if (record?.result?.edit && !total.disabled) send('countTableRows', { modelId: record.result.edit.modelId });
    };
    for (const choice of rowCountMenu.querySelectorAll('[data-page-size]')) {
      choice.onclick = () => choosePageSize(Number(choice.dataset.pageSize));
    }
    custom.onclick = () => {
      closeRowCountMenu();
      customDialog.hidden = false;
      const limited = $('row-count-custom-limited'), browse = current()?.result?.browse;
      limited.checked = !browse?.all;
      const input = $('row-count-custom-size');
      input.value = browse?.all ? '500' : String(normalPageSize(browse) || 500);
      input.disabled = !limited.checked;
      limited.focus();
    };
    $('row-count-custom-limited').onchange = () => {
      const limited = $('row-count-custom-limited'), input = $('row-count-custom-size');
      input.disabled = !limited.checked;
      if (limited.checked) { input.focus(); input.select(); }
    };
    customForm.onsubmit = event => {
      event.preventDefault();
      if (!$('row-count-custom-limited').checked) {
        closeCustomDialog();
        all.click();
        return;
      }
      const size = Number($('row-count-custom-size').value);
      if (!Number.isInteger(size) || size < 1 || size > 1000) return;
      closeCustomDialog();
      choosePageSize(size);
    };
    $('row-count-custom-cancel').onclick = closeCustomDialog;
    all.onclick = () => {
      const record = current();
      if (record?.result?.edit && !all.disabled) send('allTableRows', { modelId: record.result.edit.modelId });
      closeRowCountMenu();
      rowCountButton.focus();
    };
    document.addEventListener('pointerdown', event => {
      if (!pagination.contains(event.target)) {
        if (!rowCountMenu.hidden) closeRowCountMenu();
        if (!positionMenu.hidden) closePositionMenu();
      }
    });
    window.addEventListener('blur', () => { if (!rowCountMenu.hidden) closeRowCountMenu(); if (!positionMenu.hidden) closePositionMenu(); });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !customDialog.hidden) {
        closeCustomDialog();
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (event.key === 'Escape' && !positionMenu.hidden) {
        closePositionMenu();
        more.focus();
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (!rowCountMenu.hidden && rowCountMenu.contains(document.activeElement) &&
          !event.ctrlKey && !event.altKey && !event.metaKey) {
        const choices = [...rowCountMenu.querySelectorAll('button:not([disabled])')];
        const currentIndex = choices.indexOf(document.activeElement);
        let next;
        if (event.key === 'ArrowDown') next = choices[(currentIndex + 1) % choices.length];
        else if (event.key === 'ArrowUp') next = choices[(currentIndex - 1 + choices.length) % choices.length];
        else if (event.key === 'Home') next = choices[0];
        else if (event.key === 'End') next = choices.at(-1);
        else if (event.key.length === 1 && /^[a-z0-9]$/i.test(event.key)) {
          const letter = event.key.toLocaleLowerCase();
          next = choices.find(choice => choice.textContent.trim().toLocaleLowerCase().startsWith(letter));
        }
        if (next) {
          next.focus();
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
      }
      if (event.key !== 'Escape' || rowCountMenu.hidden) return;
      closeRowCountMenu();
      rowCountButton.focus();
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
  }
  const plainKey = event => !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey;
  const submitShortcut = event => event.key === 'Enter' && event.ctrlKey && !event.metaKey && event.altKey === event.shiftKey;
  function showDatabaseOutput(show, focus = false) {
    const tab = show === 'plan' ? 'plan' : show ? 'output' : 'result';
    const showingPane = tab !== 'result';
    if (showingPane && editingCell) {
      if (focus) focusCellEditor();
      return;
    }
    document.body.dataset.resultPane = tab;
    if (showingPane && columnPicker) closeColumnPicker();
    if (showingPane && rowPicker) closeRowPicker();
    if (showingPane && querySqlPopupResultId !== undefined) closeQuerySqlPopup();
    const opening = tab === 'output' && $('database-output').hidden;
    for (const id of ['result-toolbar', ...(outputSurface ? [] : ['tabs']), 'result-content', 'status']) $(id).hidden = showingPane;
    $('database-output').hidden = tab !== 'output';
    $('database-query-plan').hidden = tab !== 'plan';
    $('database-output-show-results').setAttribute('aria-pressed', String(tab === 'result'));
    $('database-output-show-output').setAttribute('aria-pressed', String(tab === 'output'));
    $('database-output-show-plan').setAttribute('aria-pressed', String(tab === 'plan'));
    if (opening) $('database-output-log').scrollTop = $('database-output-log').scrollHeight;
    if (focus) (tab === 'output' ? $('database-output') : tab === 'plan' ? $('database-query-plan') : $('result-content')).focus();
  }
  function renderClientSelector() {
    const clients = new Map();
    for (const record of [...queryPlans, ...databaseOutputEntries, ...history]) {
      if (record.clientId) clients.set(record.clientId, {
        label: record.clientLabel || record.source || 'SQL console',
        sourceLabel: record.sourceLabel || record.source?.split(' · ')[0] || 'Data source'
      });
    }
    if (selectedOutputClient?.id) clients.set(selectedOutputClient.id,
      { label: selectedOutputClient.label, sourceLabel: selectedOutputClient.sourceLabel });
    const selector = $('database-output-client');
    const selected = clientFilter === 'active' || clientFilter === 'all' || clients.has(clientFilter) ? clientFilter : 'active';
    clientFilter = selected;
    const option = (value, label) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      return option;
    };
    const groups = new Map();
    for (const [id, client] of clients) {
      const name = String(client.sourceLabel || 'Data source').slice(0, 100);
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(option(id, client.label));
    }
    selector.replaceChildren(option('active', 'Active editor'), option('all', 'All clients'),
      ...[...groups].map(([name, options]) => {
        const group = document.createElement('optgroup');
        group.label = name;
        group.append(...options);
        return group;
      }), option('__manage_sessions__', 'Manage Sessions…'));
    selector.value = selected;
    selector.disabled = Boolean(editingCell || clients.size === 0);
    outputClients = clients;
    const button = $('database-output-client-button');
    if (!button) return;
    const id = selectedClientId(), client = id && clients.get(id);
    const last = id && history.findLast(record => record.clientId === id && Number.isFinite(record.elapsedMs ?? Number(record.result?.durationMs)));
    const name = document.createElement('span'), time = document.createElement('span'), arrow = document.createElement('span');
    name.textContent = client?.label || (clientFilter === 'all' ? 'All clients' : 'No client');
    time.className = 'output-client-time';
    time.textContent = last ? duration(last.elapsedMs ?? Number(last.result.durationMs)) : '';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '▾';
    button.replaceChildren(name, time, arrow);
    button.setAttribute('aria-label', name.textContent);
    button.disabled = selector.disabled;
  }
  // The output client popup lists the clients under their data sources, which fold, then Manage sessions…. It always opens unfolded.
  function openOutputClientMenu(anchor) {
    if (editingCell) return;
    const selected = selectedClientId(), groups = new Map(), rows = [];
    for (const [id, client] of outputClients) {
      const source = String(client.sourceLabel || 'Data source').slice(0, 100);
      if (!groups.has(source)) groups.set(source, []);
      groups.get(source).push([id, client]);
    }
    for (const [source, clients] of groups) {
      rows.push(['#', source, true]);
      for (const [id, client] of clients) rows.push([client.label, { checked: id === selected, action: () => chooseOutputClient(id) }]);
    }
    if (!rows.length) rows.push(['No clients', { enabled: false }]);
    rows.push('-', ['Manage sessions…', { action: () => vscode.postMessage({ type: 'manageDatabaseSessions' }) }]);
    openToolbarMenu(anchor, 'Choose Output Client', rows, undefined, true);
  }
  function chooseOutputClient(id) {
    const selector = $('database-output-client');
    selector.value = id;
    selector.dispatchEvent(new Event('change'));
  }
  function selectedClientId() {
    return clientFilter === 'all' ? undefined : clientFilter === 'active' ? activeClientId : clientFilter;
  }
  function renderDatabaseOutput() {
    const list = $('database-output-log');
    const pinnedToEnd = list.scrollHeight - list.clientHeight - list.scrollTop < 24;
    const items = document.createDocumentFragment();
    const clientId = selectedClientId();
    const entries = clientId ? databaseOutputEntries.filter(entry => entry.clientId === clientId) : databaseOutputEntries;
    // DataGrip writes "[2026-12-11 10:27:09:042] main> SELECT …" when a statement starts and
    // "[2026-12-11 10:27:09:392] 500 rows retrieved starting from 1 in 350 ms" when it ends.
    // The further lines of a statement begin two columns behind the time.
    const hanging = '\n' + ' '.repeat(showOutputTimestamp ? '[2026-12-11 10:27:09:042] '.length + 2 : 2);
    const line = (className, time) => {
      const element = document.createElement('div');
      element.className = className;
      if (showOutputTimestamp && time) {
        const stamp = document.createElement('span');
        stamp.className = 'database-output-time';
        stamp.textContent = outputTimestamp(time);
        element.append(stamp);
      }
      return element;
    };
    for (const entry of entries) {
      const item = document.createElement('li');
      item.dataset.status = entry.status;
      // "[2026-12-11 07:48:05:225] Connected" when the console's server connection opens.
      if (entry.connected) {
        const connected = line('database-output-connected', entry.timestamp);
        connected.append('Connected');
        item.append(connected);
      }
      if (entry.status === 'note') {
        const note = line('database-output-message', entry.timestamp);
        note.append(entry.message);
        item.append(note); items.append(item);
        continue;
      }
      const statement = line('database-output-statement', entry.timestamp);
      const prompt = document.createElement('span'), sql = document.createElement('span');
      prompt.className = 'database-output-prompt';
      prompt.textContent = (entry.schema || entry.sourceLabel || '') + '> ';
      sql.className = 'database-output-sql';
      sql.append(...sqlParts(entry.sql?.replaceAll(/\r?\n/gu, hanging)));
      statement.append(prompt, sql);
      item.append(statement);
      if (entry.status !== 'running') {
        const message = line('database-output-message', entry.finishedAt || entry.timestamp);
        message.append(entry.message);
        item.append(message);
      }
      items.append(item);
    }
    list.replaceChildren(items);
    if (pinnedToEnd) list.scrollTop = list.scrollHeight;
    $('database-output-empty').hidden = entries.length > 0;
    $('database-output-clear').disabled = entries.length === 0;
    const print = $('database-output-print'); if (print) { print.disabled = !isDesktop || entries.length === 0; print.title = isDesktop ? 'Print…' : 'Print… belongs to the desktop app'; }
    syncOutputPaneTools();
  }
  const SQL_WORDS = new Set(('add all alter analyze and any as asc attach begin between bigint binary blob boolean by call cascade case cast char character check collate column commit conflict ' +
    'constraint create cross current_date current_time current_timestamp cursor database date datetime decimal declare default delete desc describe detach distinct do double drop each else end ' +
    'escape except exec execute exists explain false fetch float for foreign from full function generated grant group having identity if ignore in index inner insert int integer intersect into is ' +
    'join json key language left like limit materialized merge natural no not null nulls numeric offset on or order outer over partition pragma precision primary procedure real recursive references ' +
    'rename replace restrict returning returns revoke right rollback row rows schema select sequence set show smallint start table temp temporary text then time timestamp tinyint to transaction ' +
    'trigger true truncate type union unique unsigned update use using vacuum values varchar view when where while window with without').split(' '));
  /** A statement in the colors of the editor: key words, strings, numbers and comments. */
  function sqlParts(text) {
    const parts = [], found = /(--[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:[^']|'')*'?)|("(?:[^"]|"")*"?|`[^`]*`?|\[[^\]\n]*\])|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][\w$]*)/gu;
    const put = (className, value) => { const span = document.createElement('span'); span.className = className; span.textContent = value; parts.push(span); };
    let from = 0;
    for (const match of String(text).matchAll(found)) {
      const kind = match[1] ? 'sql-comment' : match[2] ? 'sql-string' : match[4] ? 'sql-number' : match[5] && SQL_WORDS.has(match[5].toLowerCase()) ? 'sql-word' : '';
      if (!kind) continue;
      if (match.index > from) parts.push(text.slice(from, match.index));
      put(kind, match[0]);
      from = match.index + match[0].length;
    }
    if (from < text.length) parts.push(text.slice(from));
    return parts;
  }
  /** 329 ms, 1 s 38 ms, 2 m 43 s 593 ms. */
  function duration(ms) {
    const all = Math.max(0, Math.round(ms)), minutes = Math.floor(all / 60000), seconds = Math.floor(all % 60000 / 1000);
    return [minutes && minutes + ' m', (minutes || seconds) && seconds + ' s', all % 1000 + ' ms'].filter(Boolean).join(' ');
  }
  function outputTimestamp(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const pad = (number, size = 2) => String(number).padStart(size, '0');
    return `[${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
      `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}:${pad(date.getMilliseconds(), 3)}] `;
  }
  const planLabels = { tree: 'Operations Tree', raw: 'Raw', total: 'Total Cost', startup: 'Startup Cost' };
  function currentPlan() {
    const clientId = selectedClientId();
    return (clientId ? queryPlans.filter(item => item.clientId === clientId) : queryPlans).at(-1);
  }
  function currentPlanState(plan) {
    if (!plan) return undefined;
    let state = planViewState.get(plan.id);
    if (!state) { state = { active: 'tree', open: new Set(['tree']), collapsed: new Set(), selectedNodeId: plan.nodes?.[0]?.id }; planViewState.set(plan.id, state); }
    return state;
  }
  function planMetrics(value) {
    return Array.isArray(value) ? value.filter(metric =>
      typeof metric?.label === 'string' && typeof metric?.value === 'string') : [];
  }
  function planMetric(value, keys) {
    const metrics = planMetrics(value);
    return keys.map(key => metrics.find(metric => metric.key === key)).find(Boolean);
  }
  function planCell(value, title) {
    const cell = document.createElement('span');
    cell.setAttribute('role', 'gridcell');
    cell.textContent = value || '';
    if (title) cell.title = title;
    return cell;
  }
  function renderPlanDetails(plan, state) {
    const details = $('database-plan-details');
    const node = plan?.nodes?.find(item => item.id === state?.selectedNodeId);
    details.replaceChildren();
    if (!node) return;
    const own = Array.isArray(node.properties), title = document.createElement('strong');
    title.textContent = node.name || 'Operator';
    title.hidden = own;
    const table = document.createElement('table');
    const head = document.createElement('thead');
    const header = document.createElement('tr');
    for (const label of ['Property', 'Value']) {
      const cell = document.createElement('th');
      cell.scope = 'col';
      cell.textContent = label;
      header.append(cell);
    }
    head.append(header);
    const body = document.createElement('tbody');
    for (const metric of own ? planMetrics(node.properties) : [
      ...planMetrics(node.costs), ...planMetrics(node.rows), ...planMetrics(node.actual),
      ...planMetrics(node.tags), ...planMetrics(node.expressions)
    ]) {
      const row = document.createElement('tr');
      for (const value of [metric.label, metric.value]) {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      }
      body.append(row);
    }
    table.append(head, body);
    details.append(title, table);
  }
  function renderPlanTree(plan, state) {
    const tree = $('database-plan-tree');
    const mysqlTree = plan?.engine === 'mysql' && plan.rawTable?.columns?.[0] === 'EXPLAIN';
    const costs = plan?.engine === 'postgresql' || mysqlTree;
    const table = $('database-plan-table');
    const estimate = [['rows', 'estimated_rows', 'Rows'], ['costs', 'estimated_total_cost', 'Total Cost'], ['costs', 'estimated_first_row_cost', 'Startup Cost']];
    const measured = [['actual', 'actual_rows', 'Actual Rows'], ['actual', 'actual_total_time', 'Actual Total Time'], ['actual', 'actual_startup_time', 'Actual Startup Time']];
    if (mysqlTree) {
      estimate[1][1] = 'cost';
      measured[1][1] = 'last_ms';
      measured[2][1] = 'first_ms';
    }
    const metrics = costs ? estimate.flatMap((column, index) => plan.measured ? [column, measured[index]] : [column]) : [estimate[0], measured[0]];
    table.classList.toggle('database-plan-postgres', costs);
    table.classList.toggle('database-plan-measured', costs && plan.measured);
    table.querySelector('.database-plan-table-header').replaceChildren(...['Operation', 'Params', ...metrics.map(([, , label]) => label), 'Raw Desc'].map(label => {
      const cell = document.createElement('span');
      cell.setAttribute('role', 'columnheader');
      cell.textContent = label;
      return cell;
    }));
    const fragment = document.createDocumentFragment();
    const nodes = plan?.nodes || [];
    const byId = new Map(nodes.map(node => [node.id, node]));
    const parents = new Set(nodes.map(node => node.parentId).filter(Boolean));
    const ancestor = (node, targetId) => {
      let parentId = node?.parentId;
      const visited = new Set();
      while (parentId && !visited.has(parentId)) {
        if (parentId === targetId) return true;
        visited.add(parentId);
        parentId = byId.get(parentId)?.parentId;
      }
      return false;
    };
    const select = node => {
      state.selectedNodeId = node.id;
      for (const row of tree.children) row.setAttribute('aria-selected', String(row.dataset.nodeId === node.id));
      renderPlanDetails(plan, state);
    };
    for (const node of nodes) {
      if ([...state.collapsed].some(id => ancestor(node, id))) continue;
      const item = document.createElement('li');
      item.dataset.nodeId = node.id;
      item.setAttribute('role', 'row');
      item.setAttribute('aria-level', String(Math.min(25, Math.max(1, Number(node.depth || 0) + 1))));
      item.setAttribute('aria-selected', String(node.id === state.selectedNodeId));
      item.tabIndex = 0;
      const operation = planCell('', node.name || 'Operator');
      operation.className = 'database-plan-operation';
      operation.style.paddingInlineStart = `${Math.min(24, Math.max(0, Number(node.depth) || 0)) * 14}px`;
      if (parents.has(node.id)) {
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'database-plan-tree-toggle';
        toggle.setAttribute('aria-label', `${state.collapsed.has(node.id) ? 'Expand' : 'Collapse'} ${node.name || 'Operator'}`);
        toggle.setAttribute('aria-expanded', String(!state.collapsed.has(node.id)));
        toggle.textContent = state.collapsed.has(node.id) ? '▸' : '▾';
        toggle.onclick = event => {
          event.stopPropagation();
          if (state.collapsed.has(node.id)) state.collapsed.delete(node.id);
          else {
            state.collapsed.add(node.id);
            if (ancestor(byId.get(state.selectedNodeId), node.id)) state.selectedNodeId = node.id;
          }
          renderQueryPlan();
          [...tree.children].find(row => row.dataset.nodeId === node.id)?.focus();
        };
        operation.append(toggle);
      } else {
        const spacer = document.createElement('span');
        spacer.className = 'database-plan-tree-spacer';
        operation.append(spacer);
      }
      const name = document.createElement('span');
      name.textContent = node.name || 'Operator';
      const icon = planIcon(node.name); if (icon) operation.append(icon);
      operation.append(name);
      const params = typeof node.params === 'string' ? node.params : planMetrics(node.tags).filter(metric => !['Message', 'Select ID'].includes(metric.label))
        .map(metric => `${metric.label}: ${metric.value}`).join(' · ');
      const rows = planMetric(node.rows, ['estimated_rows', 'rows_produced_per_join', 'rows_examined_per_scan', 'rows']);
      const actual = planMetric(node.actual, ['actual_rows', 'r_output_rows', 'r_rows']);
      const description = typeof node.desc === 'string' ? node.desc : [...planMetrics(node.tags).filter(metric => ['Message', 'Select ID'].includes(metric.label)),
        ...planMetrics(node.expressions)].map(metric => `${metric.label}: ${metric.value}`).join(' · ');
      // A SQLite plan has no row counts: its table has Operation, Params and Raw Desc only.
      if (plan.engine === 'sqlite') item.append(operation, planCell(params, params), planCell(description, description));
      else if (costs) item.append(operation, planCell(params, params),
        ...metrics.map(([group, key, title]) => planCell(planMetric(node[group], [key])?.value, title)), planCell(description, description));
      else item.append(operation, planCell(params, params), planCell(rows?.value, rows?.label),
        planCell(actual?.value, actual?.label), planCell(description, description));
      item.onclick = () => select(node);
      item.onkeydown = event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(node); }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const rows = [...tree.children];
          const next = rows[rows.indexOf(item) + (event.key === 'ArrowDown' ? 1 : -1)];
          if (next) { next.focus(); next.click(); }
        }
        if (event.key === 'ArrowLeft' && parents.has(node.id) && !state.collapsed.has(node.id) ||
          event.key === 'ArrowRight' && parents.has(node.id) && state.collapsed.has(node.id)) {
          event.preventDefault();
          operation.querySelector('button')?.click();
        }
      };
      fragment.append(item);
    }
    tree.replaceChildren(fragment);
  }
  function renderPlanFlame(plan, mode) {
    const target = $('database-plan-flame');
    target.replaceChildren();
    target.setAttribute('aria-label', `${planLabels[mode]} flame graph`);
    const data = plan?.flames?.[mode];
    if (!data?.segments?.length) {
      const empty = document.createElement('p');
      empty.className = 'database-plan-flame-empty';
      empty.textContent = data?.hasMetric ? `No positive ${planLabels[mode].toLowerCase()} values were reported.` :
        `This server plan did not report ${planLabels[mode].toLowerCase()} values. Open the Raw plan for the original response.`;
      target.append(empty);
      return;
    }
    const lanes = new Map();
    for (const segment of data.segments) {
      let lane = lanes.get(segment.depth);
      if (!lane) {
        lane = document.createElement('div');
        lane.className = 'database-plan-flame-lane';
        lane.setAttribute('aria-label', `Depth ${segment.depth}`);
        lanes.set(segment.depth, lane);
      }
      const block = document.createElement('div');
      block.className = 'database-plan-flame-segment';
      block.style.left = `${Math.max(0, Math.min(100, segment.x * 100))}%`;
      block.style.width = `${Math.max(0, Math.min(100, segment.width * 100))}%`;
      block.textContent = segment.name;
      block.title = `${segment.name}${segment.value === null ? ' · cost unavailable' : ` · ${segment.label}: ${segment.value}`}`;
      lane.append(block);
    }
    const note = document.createElement('p');
    note.className = 'database-plan-flame-note';
    note.textContent = 'Relative widths use reported costs. Costs are not additive across operators.';
    target.append(note, ...[...lanes].sort((a,b) => a[0]-b[0]).map(([,lane]) => lane));
  }
  // What the server said of a plan, in a grid: its own columns, a row for each of its rows, <null> where a cell is empty.
  function renderPlanRaw(target, plan) {
    if (target.dataset.planId === (plan?.id ?? '') && target.firstChild) return;
    target.dataset.planId = plan?.id ?? ''; if (!plan) { target.replaceChildren(); return; }
    const { columns, rows } = plan.rawTable ?? { columns: ['EXPLAIN'], rows: [[plan.raw || '']] }, table = document.createElement('table'), head = document.createElement('thead'), body = document.createElement('tbody'), line = document.createElement('tr');
    const cellOf = (tag, text, role) => { const cell = document.createElement(tag); cell.textContent = text; if (role) cell.setAttribute('role', role); return cell; };
    table.setAttribute('role', 'grid'); table.setAttribute('aria-label', 'Raw query plan'); line.append(cellOf('th', '', 'columnheader'), ...columns.map(name => cellOf('th', name, 'columnheader'))); head.append(line);
    for (const row of rows) {
      const made = document.createElement('tr'), number = cellOf('th', '', 'rowheader'); number.className = 'database-plan-raw-number';
      made.append(number, ...columns.map((_name, at) => { const isEmpty = row[at] === null || row[at] === undefined, cell = cellOf('td', isEmpty ? '<null>' : String(row[at]), 'gridcell'); cell.tabIndex = -1; if (isEmpty) cell.className = 'database-plan-raw-null'; return cell; })); body.append(made);
    }
    table.append(head, body); const first = body.querySelector('td'); if (first) first.tabIndex = 0;
    const go = cell => { if (!cell) return; for (const other of body.querySelectorAll('td[tabindex="0"]')) other.tabIndex = -1; cell.tabIndex = 0; cell.focus(); cell.scrollIntoView({ block:'nearest', inline:'nearest' }); };
    body.onclick = event => { const cell = event.target.closest('td'); if (cell && getSelection().isCollapsed) go(cell); };
    body.onkeydown = event => {
      const cell = event.target.closest('td'), line = cell?.parentElement; if (!cell || event.ctrlKey && !['Home', 'End'].includes(event.key) || event.altKey) return; const at = cell.cellIndex, { rows: all } = body;
      const next = { ArrowDown: line.nextElementSibling?.cells[at], ArrowUp: line.previousElementSibling?.cells[at], ArrowRight: line.cells[at + 1], ArrowLeft: at > 1 && line.cells[at - 1], Home: event.ctrlKey ? all[0].cells[1] : line.cells[1], End: event.ctrlKey ? all[all.length - 1].cells[columns.length] : line.cells[columns.length] };
      if (!(event.key in next)) return; event.preventDefault(); go(next[event.key]);
    };
    // Copy of a cell that is chosen takes its text; a marked part of the text goes as anywhere.
    target.oncopy = event => { const cell = document.activeElement?.closest?.('#database-plan-raw td'); if (!cell || !getSelection().isCollapsed) return; event.preventDefault(); event.clipboardData.setData('text/plain', cell.textContent); };
    target.replaceChildren(table);
  }
  // The steps that DataGrip marks with a picture: what is answered, and what reads or joins tables.
  const planShapes = { select:'M3 8h9M8.5 4.5 12 8l-3.5 3.5', table:'M2.5 3.5h11v9h-11zM2.5 6.5h11M6.5 6.5v6' };
  const planShape = name => /\bselect\b/iu.test(name) ? 'select' : /\b(?:scan|join|nested loops?|lookup|seek)\b/iu.test(name) ? 'table' : undefined;
  function planIcon(name) {
    const kind = planShape(name ?? ''); if (!kind) return undefined; const ns = 'http://www.w3.org/2000/svg', icon = document.createElementNS(ns, 'svg'), line = document.createElementNS(ns, 'path');
    for (const [key, value] of Object.entries({ viewBox:'0 0 16 16', class:'database-plan-icon', 'data-shape':kind, 'aria-hidden':'true' })) icon.setAttribute(key, value);
    line.setAttribute('d', planShapes[kind]); icon.append(line); return icon;
  }
  function renderQueryPlan() {
    const plan = currentPlan(), state = currentPlanState(plan);
    $('database-output-show-plan').disabled = !queryPlans.length;
    $('database-plan-empty').hidden = Boolean(plan);
    for (const id of ['database-plan-copy','database-plan-raw-toggle','database-plan-diagram','database-plan-flame-toggle']) $(id).disabled = !plan;
    // DataGrip keeps Copy Original Query Plan and Flame Graph off for SQLite: its plan has no original text of its own and no costs.
    const sqlite = plan?.engine === 'sqlite';
    $('database-plan-table').classList.toggle('database-plan-sqlite', sqlite);
    if (sqlite) { $('database-plan-copy').disabled = true; $('database-plan-flame-toggle').disabled = true; }
    $('database-plan-flame-toggle').title = sqlite ? 'Flame Graph (No suitable columns)' : '';
    $('database-plan-title').textContent = plan ? `${plan.measured ? 'Explain Analyse' : 'Explain Plan'} · ${plan.clientLabel}`+
      `${plan.queryFingerprint ? ` · query ${plan.queryFingerprint.slice(0,12)}` : ''}` : '';
    $('database-plan-copy').dataset.planId = plan?.id || '';
    $('database-plan-diagram').dataset.planId = plan?.id || '';
    // DataGrip's Raw stays Raw and shows itself pressed while the raw plan is in front.
    $('database-plan-raw-toggle').textContent = 'Raw';
    $('database-plan-raw-toggle').setAttribute('aria-pressed', String(state?.active === 'raw'));
    $('database-plan-operations').hidden = !plan || state.active !== 'tree';
    $('database-plan-raw').hidden = !plan || state.active !== 'raw';
    $('database-plan-flame').hidden = !plan || !['total','startup'].includes(state.active);
    renderPlanRaw($('database-plan-raw'), plan);
    renderPlanTree(plan, state);
    renderPlanDetails(plan, state);
    if (plan && ['total','startup'].includes(state.active)) renderPlanFlame(plan,state.active);
    const tabs = $('database-plan-inner-tabs');
    tabs.replaceChildren();
    if (state) for (const name of ['tree','raw','total','startup']) {
      if (!state.open.has(name)) continue;
      const button = document.createElement('button');
      button.type = 'button'; button.setAttribute('role','tab');
      button.setAttribute('aria-selected', String(state.active === name));
      button.textContent = planLabels[name];
      button.onclick = () => { state.active = name; renderQueryPlan(); };
      tabs.append(button);
    }
    tabs.hidden = !state || state.open.size < 2;
  }
  $('database-output-show-results').onclick = () => showDatabaseOutput(false);
  $('database-output-show-output').onclick = () => showDatabaseOutput(true);
  $('database-output-show-plan').onclick = () => showDatabaseOutput('plan');
  // Clear All turns disabled once the log is empty, so keep focus in the Output pane rather than the page body.
  $('database-output-clear').onclick = () => { $('database-output').focus({ preventScroll: true }); vscode.postMessage({ type: 'clearDatabaseOutput' }); };
  $('database-plan-copy').onclick = () => vscode.postMessage({ type: 'copyDatabasePlan', id: $('database-plan-copy').dataset.planId });
  $('database-plan-raw-toggle').onclick = () => {
    const state = currentPlanState(currentPlan());
    if (!state) return;
    state.active = state.active === 'raw' ? 'tree' : 'raw';
    state.open.add(state.active);
    renderQueryPlan();
  };
  $('database-plan-diagram').onclick = () => {
    const plan = currentPlan();
    if (plan) vscode.postMessage({ type: 'openDatabasePlanDiagram', id: plan.id });
  };
  $('database-plan-flame-toggle').onclick = () => {
    const menu = $('database-plan-flame-menu');
    menu.hidden = !menu.hidden;
    $('database-plan-flame-toggle').setAttribute('aria-expanded', String(!menu.hidden));
  };
  for (const button of $('database-plan-flame-menu').querySelectorAll('[data-plan-flame]')) button.onclick = () => {
    const plan = currentPlan(), state = currentPlanState(plan);
    if (!state) return;
    const name = button.dataset.planFlame;
    state.active = name; state.open.add(name);
    $('database-plan-flame-menu').hidden = true;
    $('database-plan-flame-toggle').setAttribute('aria-expanded','false');
    renderQueryPlan();
  };
  $('database-output-client').onchange = event => {
    if (editingCell) return;
    if (event.target.value === '__manage_sessions__') {
      event.target.value = clientFilter;
      vscode.postMessage({ type: 'manageDatabaseSessions' });
      return;
    }
    clientFilter = event.target.value;
    const clientId = selectedClientId();
    const last = clientId && history.findLast(record => record.clientId === clientId);
    if (last && currentId !== last.id) {
      currentId = last.id;
      vscode.postMessage({ type: 'selectResult', id: currentId });
      render();
    }
    renderDatabaseOutput();
    renderQueryPlan();
  };
  function options(control, values, selected) {
    control.replaceChildren(...values.map(({ value, label }) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      return option;
    }));
    control.value = selected ?? '';
  }
  const text = value => value === null ? 'NULL' : typeof value === 'object' ? JSON.stringify(value) : Object.is(value, -0) ? '-0' : String(value);
  // In the tool window only a statement with rows gets a tab; what the others did is in Output.
  const withoutTab = row => outputSurface && row.hasQueryEditor && !row.result?.columns?.length;
  const visibleHistory = () => outputOnly ? [] : history.filter(row => !withoutTab(row) && (!visibleResultIds || visibleResultIds.has(row.id)));
  const current = () => visibleHistory().find(row => row.id === currentId) || visibleHistory().at(-1);
  function draft(record) {
    const key = record.result?.edit?.modelId;
    let item = drafts.get(record.id);
    const saved = record.localDraft;
    if (!item || item.modelId !== key || item.lastApplied !== record.lastAppliedReviewId) {
      item = saved && saved.modelId === key && saved.lastApplied === record.lastAppliedReviewId &&
        Array.isArray(saved.updates) && Array.isArray(saved.deletes) && Array.isArray(saved.inserts)
        ? { ...saved, updates: new Map(saved.updates), deletes: new Set(saved.deletes), inserts: saved.inserts.slice() }
        : { modelId: key, lastApplied: record.lastAppliedReviewId, updates: new Map(), deletes: new Set(), inserts: [], next: 0,
          revision: Number.isInteger(record.draftRevision) ? record.draftRevision : 0 };
      drafts.set(record.id, item);
    } else if (saved && saved.modelId === key && saved.lastApplied === item.lastApplied &&
        saved.revision > item.revision && !item.pendingRequestId &&
        (record.draftRecoveryPending || !item.updates.size && !item.deletes.size && !item.inserts.length)) {
      item = { ...saved, updates: new Map(saved.updates), deletes: new Set(saved.deletes), inserts: saved.inserts.slice() };
      drafts.set(record.id, item);
    }
    if (item.pendingRequestId && record.editResponseId === item.pendingRequestId) {
      item.pendingRequestId = undefined;
      item.pendingScrollMode = undefined;
    }
    if ((!recoverableDrafts.has(record.id) || recoverableDrafts.get(record.id).modelId !== key) &&
        recoverableDraft(item)) recoverableDrafts.set(record.id, structuredClone(localDraftSnapshot(item)));
    return item;
  }
  function persist() {
    const layoutState = [...layouts].map(([id, layout]) => [id, { ...layout, hidden: [...layout.hidden], pinned: [...layout.pinned] }]);
    vscode.setState?.({ drafts: [...drafts].map(([id, item]) => [id, { ...item, updates: [...item.updates], deletes: [...item.deletes] }]),
      layouts: layoutState, filterBarHistory: [...filterBarHistory].slice(-50), ...(tableAddress && { table: tableAddress }) });
  }
  const count = item => [...item.updates.keys()].filter(id => !item.deletes.has(id)).length + item.deletes.size + item.inserts.length;
  const localDraftSnapshot = item => ({ ...item, updates: [...item.updates], deletes: [...item.deletes] });
  const recoverableDraft = item => new TextEncoder().encode(JSON.stringify(localDraftSnapshot(item))).length <= 900000;
  function changes(item) {
    return { updates: [...item.updates].filter(([rowId]) => !item.deletes.has(rowId)).map(([rowId, values]) => ({ rowId, values })), deletes: [...item.deletes], inserts: item.inserts.map(row => ({ values: row.values })) };
  }
  function send(type, payload = {}) {
    const record = current(); if (!record) return;
    if (['copy', 'export', 'closeResult', 'openResultInEditor', 'openRelatedRows', 'returnToRelatedSource', 'documentResultCell', 'setResultPin', 'renameResult',
      'openScriptStatement', 'saveFilterPreset', 'removeFilterPreset', 'saveSortPreset', 'removeSortPreset',
      'setDataExtractor', 'setSkippedColumns', 'configureCsvFormats', 'copyAggregate', 'searchRows', 'exportData', 'copyDatabase'].includes(type)) {
      vscode.postMessage({ type, id: record.id, ...payload }); return;
    }
    const item = draft(record);
    if (item.pendingRequestId || holdsCells(record)) return;
    const requestId=`${record.id}:${Date.now()}:${++requestSequence}`,message={type,id:record.id,requestId,draftRevision:item.revision,...payload};
    if(new TextEncoder().encode(JSON.stringify(message)).length>1100000){record.editError='This request exceeds the table input limit. Use a smaller batch; no data was staged.';render();return;}
    item.pendingRequestId = requestId;
    if (type === 'setContinuousScroll') item.pendingScrollMode = payload.enabled;
    persist(); render();
    vscode.postMessage(message);
    return requestId;
  }
  function cancelRunningResult() {
    const record = current();
    if (record?.state === 'running' && record.canCancelQuery) {
      vscode.postMessage({ type: 'cancelResultQuery', id: record.id });
    }
  }
  function changed(record, returnFocus, draw = render, told) {
    const item = draft(record); item.revision++; record.review = undefined;
    if (!record.sessionState?.outcomeUnknown) record.editError = undefined;
    const snapshot = localDraftSnapshot(item);
    const retained = snapshot && recoverableDraft(item);
    if (!retained) {
      const previous = recoverableDrafts.get(record.id);
      if (previous?.modelId === item.modelId) {
        const restored = structuredClone(previous);
        drafts.set(record.id, { ...restored, updates: new Map(restored.updates),
          deletes: new Set(restored.deletes) });
      }
      record.editError = 'This draft exceeds the recovery limit. Split the changes into smaller batches.';
      persist(); render(returnFocus);
      return;
    }
    recoverableDrafts.set(record.id, structuredClone(snapshot));
    vscode.postMessage({ type: 'draftChanged', id: record.id,modelId:record.result.edit.modelId,count: count(item),
      draftRevision: item.revision, localDraft: retained ? snapshot : null, ...(told && { told }) });
    persist(); draw(returnFocus);
  }
  function submitCompletedCellImmediately(record, previousCount, previousRevision) {
    if (!dataEditorPreferences.submitChangesImmediately || previousCount !== 0 ||
        current()?.id !== record.id || record.readOnly || record.editBusy || record.review ||
        record.editError || record.sessionState?.outcomeUnknown || record.sessionState?.needsReconnect) return;
    const item = draft(record);
    if (item.revision !== previousRevision + 1 || item.pendingRequestId ||
        item.inserts.length || item.deletes.size || !item.updates.size || wrongCells(record)) return;
    const [[rowId, values]] = item.updates, names = Object.keys(values);
    if (names.length !== 1 || item.updates.size !== sameTableRows(record, rowId, record.result.edit.columns.findIndex(column => column.name === names[0])).length) return;
    submitChanges(record);
  }
  /** The result of a JOIN shows its statements first, unless the settings say otherwise. They run from there. */
  function submitChanges(record) {
    const isShown = record.result.edit.parts && dataEditorPreferences.joinDmlPreview !== false;
    send(isShown ? 'reviewChanges' : 'submitChanges', { changes: changes(draft(record)) });
  }
  /** The rows of a joined result that come from the same row of the column's table. In another result every row stands for itself. */
  function sameTableRows(record, rowId, index) {
    const { edit } = record.result, keys = edit.parts?.[edit.columns[index]?.part]?.rowKeys, own = keys?.[edit.rowIds.indexOf(rowId)];
    return own === undefined || own < 0 ? [rowId] : edit.rowIds.filter((_id, at) => keys[at] === own);
  }
  /** The open side of an outer join has no row of the table that could be changed. */
  const hasTableRow = (record, rowIndex, index) => {
    const { edit } = record.result, part = edit?.parts?.[edit.columns[index]?.part];
    return !part || part.rowKeys?.[rowIndex] >= 0;
  };
  const cellLimit = 128 * 1024;
  const lineEndings = { lf: '\n', crlf: '\r\n', cr: '\r' };
  const cellModes = {
    raw: { label: 'Value', hint: 'The value is staged as entered and validated by the SQL review.' },
    lf: { label: 'Text · LF', hint: 'Stage line breaks as LF.' },
    crlf: { label: 'Text · CRLF', hint: 'Stage line breaks as CRLF.' },
    cr: { label: 'Text · CR', hint: 'Stage line breaks as CR.' },
    escaped: { label: 'Escaped text', hint: 'Edit a JSON string literal. Escapes preserve mixed line endings and control characters.' },
    hex: { label: 'Hex bytes', hint: 'Use pairs of hexadecimal digits, with an optional 0x prefix. Spaces and line breaks between digits are ignored.' },
    base64: { label: 'Base64 bytes', hint: 'Use standard Base64 including any padding. An empty byte sequence is valid.' }
  };
  function cellError(error) {
    $('cell-error').textContent = error || '';
    $('cell-error').hidden = !error;
    $('cell-value').setAttribute('aria-invalid', String(Boolean(error)));
  }
  function preferredTextMode(value) {
    const breaks = new Set(value.match(/\r\n|\r|\n/g));
    if (breaks.size > 1 || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value)) return 'escaped';
    if (breaks.has('\r\n')) return 'crlf';
    if (breaks.has('\r')) return 'cr';
    return 'lf';
  }
  function decodeCell(value, mode) {
    if (value.length > 6 * cellLimit + 2) throw Error('This cell exceeds its input size limit. Use a smaller value.');
    if (mode === 'escaped') {
      let decoded;
      try { decoded = JSON.parse(value); } catch { /* Use the actionable error below. */ }
      if (typeof decoded !== 'string') throw Error('Enter a valid JSON string literal, with double quotes and escaped control characters.');
      return decoded;
    }
    if (mode === 'hex') {
      const hex = value.replace(/[ \t\r\n]/g, '').replace(/^0x/i, '');
      if (!/^(?:[\da-f]{2})*$/i.test(hex)) throw Error('Hex bytes require an even number of hexadecimal digits.');
      return '0x' + hex.toLowerCase();
    }
    if (mode === 'base64') {
      const source = value.replace(/[ \t\r\n]/g, '');
      let bytes;
      try { bytes = atob(source); } catch { /* Use the actionable error below. */ }
      if (bytes === undefined || btoa(bytes) !== source) throw Error('Enter standard Base64 with its exact padding.');
      const pairs = [];
      for (let i = 0; i < bytes.length; i++) pairs.push(bytes.charCodeAt(i).toString(16).padStart(2, '0'));
      return '0x' + pairs.join('');
    }
    return lineEndings[mode] ? value.replace(/\n/g, lineEndings[mode]) : value;
  }
  function encodeCell(value, mode) {
    if (mode === 'escaped') return JSON.stringify(value);
    if (mode === 'base64') {
      const hex = decodeCell(value, 'hex').slice(2), bytes = [];
      for (let i = 0; i < hex.length; i += 2) bytes.push(String.fromCharCode(Number.parseInt(hex.slice(i, i + 2), 16)));
      return btoa(bytes.join(''));
    }
    return value;
  }
  function showCellMode(mode) {
    const editor = $('cell-value'), selection = $('cell-format');
    selection.value = mode;
    const expression = Boolean(editingCell?.expression);
    editor.disabled = $('cell-null').checked && !expression;
    selection.disabled = expression || $('cell-null').checked;
    $('cell-null').disabled = expression || !editingCell?.column.nullable;
    $('cell-format-label').hidden = expression || editingCell?.modes?.length === 1;
    $('cell-sql-expression').setAttribute('aria-pressed', String(expression));
    $('cell-hint').textContent = expression
      ? 'This SQL expression is sent inside the reviewed UPDATE or INSERT and evaluated by the database. Submit only after checking the preview.'
      : cellModes[mode].hint + (editingCell?.column.kind === 'json' ?
      ' JSON syntax is checked without rewriting the supplied text. JSON null is a value separate from SQL NULL.' : '');
  }
  function focusCellEditor(selectValue = false) {
    if (editingCell?.inline) {
      editingCell.inline.focus();
      if (selectValue) editingCell.inline.select();
      return;
    }
    const value = $('cell-value'), sqlNull = $('cell-null');
    const focus = !value.disabled ? value : !sqlNull.disabled ? sqlNull : $('cancel-cell');
    focus.focus();
    if (selectValue && focus === value) value.select();
  }
  // BEGIN cell help. What the editor of a cell offers beside its field. Nothing of the page is used up to END, so that a test can run it.
  /** The values of an ENUM or SET type in the order of the type, and nothing for another type. MySQL writes a backslash before some signs; DuckDB does not. */
  function listedValues(type) {
    const [, name, list] = /^\s*(enum|set)\s*\(([\s\S]*)\)/iu.exec(type ?? '') ?? [];
    if (list === undefined) return undefined;
    const signs = { n: '\n', r: '\r', 0: '\0' }, isMysql = name === name.toLowerCase();
    return Array.from(list.matchAll(/'((?:[^']|'')*)'/gu), ([, text]) => {
      const plain = text.replaceAll("''", "'");
      return isMysql ? plain.replace(/\\([\s\S])/gu, (_all, sign) => signs[sign] ?? sign) : plain;
    });
  }
  /** Which of the values fit what is written: those that begin with it, then those that have it elsewhere. */
  function fittingValues(values, text) {
    const wanted = text.toLowerCase(), places = values.map(value => value.toLowerCase().indexOf(wanted));
    return [...values.filter((_value, index) => places[index] === 0), ...values.filter((_value, index) => places[index] > 0)];
  }
  /** date, time or datetime by the name of a type. A year is a number, and an interval a text. */
  function momentKind(type) {
    const name = String(type ?? '').toLowerCase().trim();
    return name === 'date' ? 'date' : /^time(?!stamp)/u.test(name) ? 'time' : /^(?:datetime|timestamp|smalldatetime)/u.test(name) ? 'datetime' : undefined;
  }
  // The calendar repeats itself after 400 years, and Date takes the years below 100 for others.
  const calendarYear = year => 2000 + year % 400, monthDays = (year, month) => new Date(Date.UTC(calendarYear(year), month, 0)).getUTCDate();
  /** The parts of a written moment, and nothing for one that no calendar shows, as infinity or 0000-00-00. `rest` is the fraction and the time zone behind the seconds. */
  function readMoment(kind, text) {
    const date = /^(\d{4})-(\d\d)-(\d\d)/u.exec(text), clock = /(?:^|[ T])(\d\d?):(\d\d)(?::(\d\d))?((?:\.\d+)?(?: ?(?:Z|[+-]\d\d(?::?\d\d){0,2}))?)$/u.exec(text);
    if (kind === 'time' ? date || clock?.index !== 0 : !date || (clock ? clock.index !== 10 : text.length !== 10)) return undefined;
    const [year, month, day] = (date ?? []).slice(1).map(Number), [hour, minute, second] = [1, 2, 3].map(part => Number(clock?.[part] ?? 0));
    if (date && !(year && month >= 1 && month <= 12 && day >= 1 && day <= monthDays(year, month)) || hour > 23 || minute > 59 || second > 59) return undefined;
    return { year, month, day, hour, minute, second, mark: date && clock ? text[10] : ' ', rest: clock?.[4] ?? '' };
  }
  function writeMoment(kind, { year, month, day, hour, minute, second, mark, rest }) {
    const two = number => String(number).padStart(2, '0'), date = `${String(year).padStart(4, '0')}-${two(month)}-${two(day)}`, clock = [hour, minute, second].map(two).join(':') + rest;
    return kind === 'date' ? date : kind === 'time' ? clock : date + mark + clock;
  }
  /** The weeks of a month from Sunday on: [number of the week, its seven days]. The week with the first of January is the first one. */
  function monthWeeks(year, month) {
    const own = calendarYear(year), first = new Date(Date.UTC(own, month - 1, 1)).getUTCDay(), last = monthDays(year, month), weeks = [];
    for (let day = 1 - first; day <= last; day += 7) {
      const saturday = new Date(Date.UTC(own, month - 1, day + 6)), dayOfYear = (saturday - Date.UTC(saturday.getUTCFullYear(), 0, 1)) / 864e5 + 1;
      weeks.push([Math.ceil(dayOfYear / 7), Array.from({ length: 7 }, (_, offset) => day + offset >= 1 && day + offset <= last ? day + offset : undefined)]);
    }
    return weeks;
  }
  // END cell help
  // What stands beside the open cell: the values that fit, a calendar, or the choice of a bit. It lies over the page and not in the grid, which is
  // drawn anew under it.
  const MOST_CHOICES = 500, MOST_DISTINCT = 5000;
  let cellHelp;
  const make = (name, properties = {}, ...children) => { const element = Object.assign(document.createElement(name), properties); element.append(...children); return element; };
  function closeCellHelp() {
    if (!cellHelp) return;
    const { box, field } = cellHelp;
    cellHelp = undefined;
    box.remove();
    for (const name of ['role', 'aria-autocomplete', 'aria-expanded', 'aria-controls', 'aria-activedescendant']) field?.removeAttribute(name);
  }
  function showCellHelp(help) {
    closeCellHelp();
    cellHelp = help;
    help.box.classList.add('cell-help');
    document.body.append(help.box);
    placeCellHelp();
  }
  /** Under its cell, or above it where there is no room. It goes with a cell that is scrolled out of sight. */
  function placeCellHelp() {
    const rect = cellHelp && findDataCell(cellHelp.position)?.getBoundingClientRect(), grid = $('grid').getBoundingClientRect();
    if (!rect) return;
    const { box, field } = cellHelp;
    if (rect.bottom <= grid.top || rect.top >= grid.bottom) {
      const isInside = box.contains(document.activeElement);
      closeCellHelp();
      if (isInside) field?.focus({ preventScroll: true });
      return;
    }
    const below = rect.bottom + 2, above = rect.top - box.offsetHeight - 2, isLow = below + box.offsetHeight > innerHeight - 4;
    box.style.left = Math.max(4, Math.min(rect.left, innerWidth - box.offsetWidth - 4)) + 'px';
    box.style.top = (!isLow ? below : above >= 4 ? above : Math.max(4, innerHeight - box.offsetHeight - 4)) + 'px';
  }
  /** What the editor of a cell suggests: the values of its type, else those the column has in the rows that were read. */
  function cellChoices(record, column, index) {
    const listed = column.choices ?? listedValues(column.type) ?? (column.kind === 'boolean' ? ['true', 'false'] : undefined);
    if (listed) return listed;
    const found = new Set();
    for (const row of resultRows(record)) {
      const pending = row.pending?.[column.name];
      if (row.deleted || row.inserted && !pending || pending && !['value', 'null'].includes(pending.kind)) continue;
      const value = localRowValue(record, row, index);
      // In a column of texts the word null would be a text.
      if (value === null) { if (column.nullable && column.kind !== 'text') found.add('null'); }
      else if (value !== undefined && String(value).length <= 200 && !/[\r\n\t]/u.test(value)) found.add(String(value));
      if (found.size >= MOST_DISTINCT) break;
    }
    const collator = new Intl.Collator(undefined, { numeric: true }), isNumber = ['integer', 'decimal', 'float'].includes(column.kind), hasNull = found.has('null') && column.kind !== 'text';
    if (hasNull) found.delete('null');
    const values = [...found].sort((a, b) => isNumber ? byNumber(a, b, collator) : collator.compare(a, b));
    return hasNull ? ['null', ...values] : values;
  }
  function optionList(label, texts, wanted = '') {
    const list = make('div', { id: 'cell-choices' });
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', label);
    for (const [index, text] of texts.entries()) {
      const option = make('div', { id: 'cell-choice-' + index }), from = wanted ? text.toLowerCase().indexOf(wanted.toLowerCase()) : -1;
      option.setAttribute('role', 'option');
      if (from < 0) option.textContent = text || ' ';
      else option.append(text.slice(0, from), make('b', { textContent: text.slice(from, from + wanted.length) }), text.slice(from + wanted.length));
      list.append(option);
    }
    return list;
  }
  function chooseOption(index, owner = cellHelp.field) {
    const { list } = cellHelp;
    list.children[cellHelp.chosen]?.setAttribute('aria-selected', 'false');
    cellHelp.chosen = index;
    list.children[index].setAttribute('aria-selected', 'true');
    list.children[index].scrollIntoView({ block: 'nearest' });
    owner.setAttribute('aria-activedescendant', 'cell-choice-' + index);
  }
  /** An arrow goes round the ends of a list, a page does not. Undefined for another key. */
  function listStep(key, chosen, length) {
    if (key === 'ArrowDown' || key === 'ArrowUp') return (chosen + (key === 'ArrowDown' ? 1 : -1) + length) % length;
    return key === 'PageDown' ? Math.min(length - 1, chosen + 8) : key === 'PageUp' ? Math.max(0, chosen - 8) : undefined;
  }
  /** Ctrl+Space, or a letter that was typed: the values that have what stands before the caret. */
  function offerChoices(editing, isAsked) {
    const { inline: field } = editing, wanted = field.value.slice(0, field.selectionEnd);
    editing.choices ??= cellChoices(current(), editing.column, editing.position.column);
    askReferenced(editing, wanted, isAsked);
    const values = fittingValues(editing.choices, wanted).slice(0, MOST_CHOICES);
    if (!values.length || !isAsked && values.length === 1 && values[0] === field.value) { if (cellHelp?.values) closeCellHelp(); return; }
    const list = optionList('Values', values, wanted), hint = make('div', { className: 'cell-help-hint', textContent: 'Enter inserts the value, Tab replaces the text' });
    list.onmousedown = event => event.preventDefault();
    list.onclick = event => { const option = event.target.closest('[role="option"]'); if (option) chooseOption([...list.children].indexOf(option)); };
    list.ondblclick = event => { if (event.target.closest('[role="option"]')) insertChoice(editing, false); };
    hint.onmousedown = event => event.preventDefault();
    showCellHelp({ box: make('div', {}, list, hint), list, values, field, position: editing.position });
    for (const [name, value] of [['role', 'combobox'], ['aria-autocomplete', 'list'], ['aria-expanded', 'true'], ['aria-controls', 'cell-choices']]) field.setAttribute(name, value);
    chooseOption(0);
  }
  /** A foreign key offers the values of the table it leads to as well. They come a moment later and stand in the list then. */
  let referencedSerial = 0;
  function askReferenced(editing, wanted, isAsked) {
    const record = current();
    if (!editing.column.foreignKey || !directEditing(record) || record.result.edit.parts) return;
    editing.referenced ??= { asked: new Set(), values: new Set() };
    editing.referenced.isAsked = isAsked;
    if (editing.referenced.asked.has(wanted)) return;
    editing.referenced.asked.add(wanted);
    editing.referenced.serial = ++referencedSerial;
    vscode.postMessage({ type: 'referencedValues', id: record.id, modelId: record.result.edit.modelId, column: editing.position.column, text: wanted, serial: referencedSerial });
  }
  function takeReferenced({ id, modelId, serial, values }) {
    const editing = editingCell, asked = editing?.referenced, record = current();
    if (!asked || editing.id !== id || editing.modelId !== modelId || serial > asked.serial || !Array.isArray(values)) return;
    const before = asked.values.size;
    for (const value of values) asked.values.add(value);
    if (asked.values.size === before) return;
    const own = cellChoices(record, editing.column, editing.position.column), hasNull = own[0] === 'null', collator = new Intl.Collator(undefined, { numeric: true }), isNumber = ['integer', 'decimal', 'float'].includes(editing.column.kind);
    const all = [...new Set([...own.slice(hasNull ? 1 : 0), ...asked.values])].sort((a, b) => isNumber ? byNumber(a, b, collator) : collator.compare(a, b));
    editing.choices = hasNull ? ['null', ...all] : all;
    if (serial === asked.serial && !editing.composing && document.activeElement === editing.inline && (!cellHelp || cellHelp.values && cellHelp.field === editing.inline)) offerChoices(editing, asked.isAsked);
  }
  // Load File… waits for the file of this cell, whatever is chosen meanwhile.
  let awaitedFile;
  function loadCellFile(record, position) {
    awaitedFile = { serial: ++referencedSerial, position };
    vscode.postMessage({ type: 'loadCellFile', id: record.id, modelId: record.result.edit.modelId, column: position.column, serial: referencedSerial });
  }
  function takeCellFile({ id, modelId, serial, text: given }) {
    const record = current(), asked = awaitedFile;
    if (!asked || asked.serial !== serial || typeof given !== 'string') return;
    awaitedFile = undefined;
    const { position } = asked, column = record?.result?.edit?.columns[position.column];
    if (record?.id !== id || record.result.edit.modelId !== modelId || !column || holdsCells(record) || record.readOnly || draft(record).pendingRequestId) return;
    const prior = draft(record), previousCount = count(prior), previousRevision = prior.revision;
    try {
      stageCell(record, { ...position, column }, { kind: 'value', text: given });
      changed(record, position);
      submitCompletedCellImmediately(record, previousCount, previousRevision);
    } catch (error) { record.editError = error.message; render(position); }
  }
  /** The two cells that are chosen, as [row, column] of the rows that were read. */
  function comparedCells(record) {
    const { lines, columns, size } = gridChoice();
    return size === 2 && lines.every(({ row }) => !row.inserted) ? lines.flatMap(({ row }) => columns.map(index => [row.index, index])) : undefined;
  }
  function insertChoice(editing, isWhole) {
    const { inline: field } = editing, value = cellHelp.values[cellHelp.chosen], behind = isWhole ? '' : field.value.slice(field.selectionEnd);
    closeCellHelp();
    field.focus({ preventScroll: true });
    writeInline(editing, value + behind);
    field.setSelectionRange(value.length, value.length);
  }
  /** Puts a text into the open field as if it had been typed. */
  function writeInline(editing, text) {
    editing.inline.value = text;
    editing.inline.removeAttribute('aria-invalid');
    editing.inline.title = '';
    editing.touched = true;
    paintInlineOthers();
  }
  /** The keys of the list while its field has the focus. */
  function takesChoiceKey(event, editing) {
    if (event.isComposing) return false;
    if (event.code === 'Space' && event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) { clearTimeout(editing.offer); offerChoices(editing, true); }
    else if (!cellHelp?.values || cellHelp.field !== editing.inline || !plainKey(event)) return false;
    else {
      const to = listStep(event.key, cellHelp.chosen, cellHelp.values.length);
      if (to !== undefined) chooseOption(to);
      else if (event.key === 'Escape') closeCellHelp();
      else if (event.key === 'Enter' || event.key === 'Tab') { if (!event.repeat) insertChoice(editing, event.key === 'Tab'); }
      else return false;
    }
    event.preventDefault(); event.stopPropagation();
    return true;
  }
  /** After something was typed. A letter brings the list a moment later, so that Enter right behind a word keeps that word. */
  function followTyping(editing, data) {
    clearTimeout(editing.offer);
    if (cellHelp?.follow) { cellHelp.follow(); return; }
    if (cellHelp?.values) { offerChoices(editing, false); return; }
    if (dataEditorPreferences.immediateCompletion !== false && /\p{L}$/u.test(data ?? '')) editing.offer = setTimeout(() => { if (editingCell === editing && !editing.composing && !cellHelp && document.activeElement === editing.inline) offerChoices(editing, false); }, 100);
  }

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  /** The calendar of a date, the clock of a time, or both. What is chosen stands in the field at once; Escape takes it back. */
  function offerMoment(editing, isAsked) {
    const { inline: field } = editing, before = { text: field.value, touched: editing.touched }, kind = editing.moment === 'date' && readMoment('datetime', field.value) && field.value.length > 10 ? 'datetime' : editing.moment;
    const now = new Date(), today = { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate(), hour: now.getHours(), minute: now.getMinutes(), second: now.getSeconds(), mark: ' ', rest: '' };
    const read = readMoment(kind, field.value);
    if (field.value && !read && !isAsked) return;
    const shown = read ?? { ...today }, box = make('div'), draws = [];
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', kind === 'date' ? 'Date' : kind === 'time' ? 'Time' : 'Date and time');
    const draw = () => { for (const run of draws) run(); };
    const change = part => {
      Object.assign(shown, part);
      if (kind !== 'time') shown.day = Math.min(shown.day, monthDays(shown.year, shown.month));
      writeInline(editing, writeMoment(kind, shown));
      draw();
    };
    const leave = given => editing.leave({ key: 'Enter', altKey: false }, { given });
    const choice = (label, part, options) => {
      const select = make('select'), fill = () => { const texts = options(); if (select.length !== texts.length) select.replaceChildren(...texts.map((text, index) => make('option', { value: String(index + 1), textContent: text }))); select.value = String(shown[part]); };
      select.setAttribute('aria-label', label);
      select.onchange = () => change({ [part]: Number(select.value) });
      draws.push(fill);
      return select;
    };
    const number = (label, part, least, most) => {
      const input = make('input', { type: 'number', min: String(least), max: String(most) }), isMine = () => input.value !== '' && Number(input.value) === shown[part];
      input.setAttribute('aria-label', label);
      input.oninput = () => { const value = Number(input.value); if (input.value !== '' && Number.isInteger(value) && value >= least && value <= most) change({ [part]: value }); };
      const show = () => { input.value = String(shown[part]); };
      input.onblur = show;
      draws.push(() => { if (!isMine()) show(); });
      return input;
    };
    const line = (...parts) => box.append(make('div', { className: 'cell-help-line' }, ...parts));
    const months = () => MONTHS, year = () => number('Year', 'year', 1, 9999);
    if (kind === 'date') {
      line(choice('Month', 'month', months), year());
      const body = make('tbody'), table = make('table', {}, make('thead', {}, make('tr', {}, make('th'), ...['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(textContent => make('th', { textContent, scope: 'col' })))), body);
      table.setAttribute('aria-label', 'Days');
      draws.push(() => {
        const isInside = body.contains(document.activeElement);
        body.replaceChildren(...monthWeeks(shown.year, shown.month).map(([week, days]) => make('tr', {}, make('th', { textContent: String(week), scope: 'row' }), ...days.map(day => {
          if (!day) return make('td');
          const isChosen = day === shown.day, button = make('button', { type: 'button', textContent: String(day), tabIndex: isChosen ? 0 : -1, onclick: () => { change({ day }); leave(); } });
          button.setAttribute('aria-label', `${MONTHS[shown.month - 1]} ${day}, ${shown.year}`);
          if (isChosen) button.setAttribute('aria-current', 'date');
          return make('td', {}, button);
        }))));
        if (isInside) body.querySelector('[aria-current]').focus({ preventScroll: true });
      });
      body.onkeydown = event => {
        const step = plainKey(event) && { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
        if (!step) return;
        event.preventDefault(); event.stopPropagation();
        const own = calendarYear(shown.year), next = new Date(Date.UTC(own, shown.month - 1, shown.day + step)), to = shown.year + next.getUTCFullYear() - own;
        if (to >= 1 && to <= 9999) change({ year: to, month: next.getUTCMonth() + 1, day: next.getUTCDate() });
      };
      box.append(table);
      const none = make('button', { type: 'button', textContent: 'none', disabled: !editing.column.nullable, onclick: () => leave({ kind: 'null' }) });
      line(make('button', { type: 'button', textContent: 'today: ' + writeMoment('date', today), onclick: () => { change({ year: today.year, month: today.month, day: today.day }); leave(); } }), none);
    } else if (kind === 'datetime') line(choice('Day', 'day', () => Array.from({ length: monthDays(shown.year, shown.month) }, (_, index) => String(index + 1))), choice('Month', 'month', months), year());
    if (kind !== 'date') line(number('Hour', 'hour', 0, 23), ':', number('Minute', 'minute', 0, 59), ':', number('Second', 'second', 0, 59));
    box.onkeydown = event => {
      if (event.isComposing || event.defaultPrevented) return;
      const submit = submitShortcut(event), parts = [...box.querySelectorAll('select, input, button:enabled')].filter(part => part.tabIndex >= 0);
      if (event.key === 'Escape' && plainKey(event)) {
        const isChanged = field.value !== before.text;
        closeCellHelp();
        field.value = before.text; editing.touched = before.touched;
        field.focus({ preventScroll: true });
        if (isChanged && editing.others.length) render();
      } else if (submit || event.key === 'Enter' && plainKey(event) && event.target.localName !== 'button') { if (!event.repeat) editing.leave(event, { submit }); }
      else if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) parts[(parts.indexOf(event.target) + (event.shiftKey ? -1 : 1) + parts.length) % parts.length].focus();
      else return;
      event.preventDefault(); event.stopPropagation();
    };
    draw();
    showCellHelp({ box, field, position: editing.position, follow: () => { const typed = readMoment(kind, field.value); if (typed) { Object.assign(shown, typed); draw(); } } });
    if (isAsked || kind !== 'time') box.querySelector('select, input').focus({ preventScroll: true });
  }
  /** The button behind the field of a date or a time. */
  function dressCellField(cell, editing) {
    const { inline: field } = editing;
    if (!editing.moment || field.nextElementSibling) return;
    // The whole value stays in sight beside the button, also over the next cell of a narrow column.
    Object.assign(field.style, { display: 'inline-block', width: 'calc(100% - 24px)', minWidth: `calc(${Math.max(editing.moment === 'time' ? 8 : 10, field.value.length)}ch + 12px)`, verticalAlign: 'top', position: 'relative', zIndex: '0' });
    const more = make('button', { type: 'button', className: 'inline-cell-more', textContent: '…', title: 'Choose…', tabIndex: -1 });
    Object.assign(more.style, { position: 'relative', zIndex: '0' });
    more.setAttribute('aria-label', 'Choose');
    more.onmousedown = event => { event.preventDefault(); event.stopPropagation(); };
    more.onclick = event => { event.stopPropagation(); if (cellHelp?.follow) { closeCellHelp(); field.focus({ preventScroll: true }); } else offerMoment(editing, true); };
    more.ondblclick = event => event.stopPropagation();
    cell.style.whiteSpace = 'nowrap';
    field.after(more);
  }

  /** The two values of a column that is on or off, in the way its rows are written, and nothing for another column. */
  function switchValues(record, column, index) {
    if (column.kind === 'binary' && /^bit(?:\(1\))?$/iu.test(column.type ?? '')) return ['0x01', '0x00'];
    if (column.kind !== 'boolean') return undefined;
    return record.result.rows.some(row => /^[01]$/u.test(String(row[index]))) ? ['1', '0'] : ['true', 'false'];
  }
  /** Such a cell opens no field but the choice between true, false and null. */
  function openSwitch(record, rowId, column, values, value, inserted, position) {
    const cell = findDataCell(position), columns = record.result.edit.columns;
    if (!cell) return;
    closeCellQuickToolbar();
    const items = [['true', { kind: 'value', text: values[0] }], ['false', { kind: 'value', text: values[1] }], ...column.nullable ? [['null', { kind: 'null' }]] : []];
    const places = selectedExpressionPlaces(cell).map(place => ({ inserted: place.inserted, rowId: place.rowId, column: columns[place.column] }));
    const list = optionList(column.name, items.map(([text]) => text));
    const pick = index => {
      const prior = draft(record), previousCount = count(prior), previousRevision = prior.revision;
      closeCellHelp();
      if (current()?.id !== record.id || record.readOnly || holdsCells(record) || prior.pendingRequestId || record.result?.edit?.modelId !== position.model) { render(position); return; }
      try {
        stageCells(record, places.map(place => [place, items[index][1]]));
        changed(record, position);
        submitCompletedCellImmediately(record, previousCount, previousRevision);
      } catch (error) { record.editError = error.message; render(position); }
    };
    list.tabIndex = 0;
    list.onclick = event => { const option = event.target.closest('[role="option"]'); if (option) pick([...list.children].indexOf(option)); };
    list.onkeydown = event => {
      if (event.isComposing || !plainKey(event)) return;
      const to = listStep(event.key, cellHelp.chosen, items.length) ?? items.map(([text]) => text[0]).indexOf(event.key.toLowerCase());
      if (to >= 0) chooseOption(to, list);
      else if (event.key === 'Enter' || event.key === ' ') { if (!event.repeat) pick(cellHelp.chosen); }
      else if (event.key === 'Escape' || event.key === 'Tab') { closeCellHelp(); findDataCell(position)?.focus({ preventScroll: true }); }
      else return;
      event.preventDefault(); event.stopPropagation();
    };
    showCellHelp({ box: make('div', { className: 'cell-help-switch' }, list), list, position, isSwitch: true });
    const text = String(value).toLowerCase();
    chooseOption(value === null && column.nullable ? 2 : /^(?:0|0x00|f|false)$/u.test(text) ? 1 : 0, list);
    list.focus({ preventScroll: true });
  }
  function closeCellEditor() {
    const returnFocus = editingCell?.position;
    clearTimeout(editingCell?.offer);
    closeCellHelp();
    closeValueEditorExpressionMenu();
    editingCell = null;
    const editor = $('cell-editor'), dialog = $('cell-value-dialog');
    editor.hidden = true;
    if (dialog.open) {
      dialog.close();
      dialog.before(editor);
    }
    return returnFocus;
  }
  function validateCellText(value, column) {
    if (/[\ud800-\udfff]/u.test(value)) throw Error('A cell requires valid Unicode text.');
    if (new TextEncoder().encode(value).length > cellLimit) throw Error('A staged cell must be at most 128 KiB in its database representation.');
    if (column.kind === 'json') {
      try { JSON.parse(value); } catch { throw Error('Enter valid JSON, or select SQL NULL to clear a nullable cell.'); }
    }
    return { kind: 'value', text: value };
  }
  // What is typed into a number column has to be a number, and nothing there means null, as in DataGrip.
  function typedCellValue(record, value, column) {
    // The word that stands for null in the list of values.
    if (directEditing(record) && column.nullable && ['integer', 'decimal', 'float', 'datetime', 'boolean'].includes(column.kind) && /^\s*null\s*$/iu.test(value)) return { kind: 'null' };
    const checked = directEditing(record) && ['integer', 'decimal', 'float'].includes(column.kind) && !/range|vector|money|\[|^_/iu.test(column.type ?? '');
    if (!checked) return validateCellText(value, column);
    const text = value.trim();
    if (!text && column.nullable) return { kind: 'null' };
    if (column.kind === 'integer' && !/^[+-]?\d+$/u.test(text)) throw Error('Enter a whole number.');
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/iu.test(text) && !(column.kind === 'float' && /^(?:nan|[+-]?inf(?:inity)?)$/iu.test(text))) throw Error('Enter a number.');
    return validateCellText(text, column);
  }
  // The other selected cells show what is typed into the open editor.
  function paintInlineOthers() {
    if (!editingCell?.touched) return;
    for (const other of editingCell.others) {
      const line = lineAt(other.position), cell = line?.tr && line.cell(other.position.column);
      if (cell) cell.textContent = editingCell.inline.value;
    }
  }
  // Keeps what the open cell editor holds, or `given` in its place, and closes it. Nothing comes back when the value does not fit: the editor stays, marked.
  function finishInlineCell(focus = true, given) {
    const active = current(), editing = editingCell, input = editing.inline;
    if (!active || active.id !== editing.id || active.readOnly || holdsCells(active) ||
        active.result?.edit?.modelId !== editing.modelId ||
        active.sessionState?.outcomeUnknown || active.sessionState?.needsReconnect ||
        draft(active).pendingRequestId) return;
    const prior = draft(active), previousCount = count(prior), previousRevision = prior.revision, { updates, inserts } = prior;
    // Enter on an unchanged value leaves the cell alone and goes on to the row below.
    const unchanged = !given && directEditing(active) && input.value === editing.source && !(editing.others.length && editing.touched);
    try {
      const value = editing.breaks ? input.value.replaceAll('\n', editing.breaks) : input.value;
      if (!unchanged) stageCells(active, [...editing.others, editing].map(cell => [cell, given ?? typedCellValue(active, value, cell.column)]));
    } catch (error) {
      Object.assign(prior, { updates, inserts });
      input.setAttribute('aria-invalid', 'true');
      if (directEditing(active)) input.title = error.message;
      else { input.setCustomValidity(error.message); input.reportValidity(); }
      return;
    }
    const several = gridSelections.has(active.id) && gridChoice().size > 1, edited = closeCellEditor();
    if (unchanged) render(focus ? edited : undefined); else changed(active, focus ? edited : undefined);
    return { active, edited, several, previousCount, previousRevision };
  }
  // Tab goes from cell to cell over the ends of the rows, and from the last cell to the first.
  function gridCellBeside(cell, back) {
    const from = lineOf(cell)?.at ?? -1, wide = gridColumns.length;
    const column = cell.cellIndex + (back ? -1 : 1), over = column < 1 || column > wide;
    const row = gridLines[(from + (over ? back ? -1 : 1 : 0) + gridLines.length) % gridLines.length];
    return row?.cells[over ? back ? wide : 1 : column];
  }
  // The field fills its cell, however narrow that is, with a line two pixels wide around it.
  const fillsCell = field => Object.assign(field.style, { minWidth: '0', borderWidth: '2px', padding: '2px 3px' });
  // A value of several lines or a long one stands in a field that wraps it and is as high as its lines, up to 12. The row grows with it. It lies
  // over the cells beside it, and below the heads and the pinned columns when the grid scrolls.
  function makeCellField(text) {
    const isLong = text.length > 2048 || /[\r\n\t]/u.test(text), field = document.createElement(isLong ? 'textarea' : 'input');
    if (!isLong) field.type = 'text';
    else Object.assign(field.style, { position: 'relative', zIndex: '0', resize: 'none', overflowX: 'hidden', overflowY: 'auto', overflowWrap: 'anywhere' });
    field.className = 'inline-cell-input';
    fillsCell(field);
    field.spellcheck = false;
    field.value = text;
    return field;
  }
  const isLongField = field => field.tagName === 'TEXTAREA';
  /** Rows are one line high, whatever letters stand in them. Beside an open field of several lines the other cells of the row stay at its top. */
  const LINE = '0';
  function raiseRow(row, isHigh) {
    row.style.verticalAlign = isHigh ? 'top' : '';
    if (row.style.height) for (let at = 1; at < row.cells.length; at++) row.cells[at].style.lineHeight = isHigh ? '' : LINE;
  }
  function putCellField(cell, field, top = 0) {
    cell.classList.add('inline-editing');
    if (cell.firstChild !== field) cell.replaceChildren(field);
    if (!isLongField(field)) return;
    // With a line that is wider than the column the field reaches to the end of the table.
    Object.assign(field.style, { width: '100%', whiteSpace: 'pre' });
    const end = cell.closest('table').getBoundingClientRect().right - cell.getBoundingClientRect().left;
    if (field.scrollWidth > field.clientWidth && end > field.offsetWidth) field.style.width = Math.floor(end) + 'px';
    field.style.whiteSpace = 'pre-wrap';
    raiseRow(cell.parentElement, true);
    sizeCellField(field);
    field.scrollTop = top;
  }
  function sizeCellField(field) {
    if (!isLongField(field)) return;
    const top = field.scrollTop, heightOf = rows => { field.rows = rows; return field.clientHeight; }, line = heightOf(2) - heightOf(1);
    field.rows = Math.min(12, 1 + Math.max(0, Math.round((field.scrollHeight - field.clientHeight) / (line || 19))));
    field.scrollTop = top;
  }
  function attachInlineCell(focus = false) {
    if (!editingCell?.inline || current()?.id !== editingCell.id) return;
    const cell = findDataCell(editingCell.position);
    if (!cell || !cell.classList.contains('editable')) return;
    putCellField(cell, editingCell.inline, editingCell.top);
    dressCellField(cell, editingCell);
    paintInlineOthers();
    if (focus) editingCell.inline.focus({ preventScroll: true });
    placeCellHelp();
  }
  // A cell that cannot be changed opens as well: its value can be read and copied from the field. What is typed there changes nothing, and a hint
  // above the cell says why.
  let shownCell;
  function openShownCell(cell, value, why) {
    closeShownCell();
    closeCellQuickToolbar();
    const position = cellPositions.get(cell), field = makeCellField(value === null || value === undefined ? '' : String(value)), text = field.value;
    const shown = shownCell = { position, field, why, top: 0 };
    field.setAttribute('aria-label', `Row ${position.number} column ${current().result.columns[position.column]}, read-only`);
    field.setAttribute('aria-readonly', 'true');
    const refuse = () => {
      if (shownCell !== shown) return;
      if (field.value !== text) { const at = Math.min(shown.at ?? 0, text.length); field.value = text; field.setSelectionRange(at, at); }
      showCellHint(shown);
    };
    field.addEventListener('beforeinput', event => { shown.at = field.selectionStart; if (event.cancelable) event.preventDefault(); refuse(); });
    // An input method writes all the same.
    field.addEventListener('compositionstart', () => { shown.at = field.selectionStart; });
    field.addEventListener('compositionend', refuse);
    field.addEventListener('input', event => { if (!event.isComposing) refuse(); });
    field.onscroll = () => { if (field.isConnected) shown.top = field.scrollTop; };
    field.onkeydown = event => {
      shown.hint?.remove();
      if (event.isComposing || event.defaultPrevented) return;
      const back = event.key === 'Tab' && event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
      if (!back && !(plainKey(event) && ['Escape', 'Enter', 'Tab', ...isLongField(field) ? [] : ['ArrowUp', 'ArrowDown']].includes(event.key))) return;
      event.preventDefault(); event.stopPropagation();
      if (event.repeat) return;
      closeShownCell(true);
      const cell = findDataCell(position);
      if (event.key !== 'Escape' && cell) goFromCell(cell, event.key, back);
    };
    // The keyboard going elsewhere in the page closes it, and the cell shows its value again.
    field.addEventListener('blur', () => { if (shownCell === shown && field.isConnected && document.hasFocus()) queueMicrotask(() => { if (shownCell === shown && document.activeElement !== field) closeShownCell(); }); });
    putCellField(cell, field);
    field.focus({ preventScroll: true });
    // Nothing is chosen in it, other than in a field that takes a new value.
    field.setSelectionRange(0, 0); field.scrollTop = 0;
    cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function closeShownCell(focus = false) {
    const shown = shownCell;
    if (!shown) return;
    shownCell = undefined;
    shown.hint?.remove();
    const cell = shown.field.isConnected && shown.field.parentElement, record = current();
    if (cell && record?.id === shown.position.result) {
      const row = localSortedRows(record, resultRows(record))[Number(cell.parentElement.dataset.resultRowIndex)];
      cell.replaceChildren();
      if (row) fillGridCell(cell, record, row, shown.position.column, gridWritable);
      cell.classList.remove('inline-editing');
      raiseRow(cell.parentElement, false);
    }
    if (focus) findDataCell(shown.position)?.focus({ preventScroll: true });
  }
  /** The grid was drawn anew: the field goes on in the cell that is there now. */
  function attachShownCell(focus) {
    const cell = current()?.id === shownCell?.position.result && findDataCell(shownCell.position);
    if (!cell || cellPositions.get(cell).column !== shownCell.position.column) { closeShownCell(); return; }
    putCellField(cell, shownCell.field, shownCell.top);
    if (focus) shownCell.field.focus({ preventScroll: true });
  }
  function showCellHint(shown) {
    shown.hint?.remove();
    const hint = shown.hint = document.createElement('div');
    hint.setAttribute('role', 'alert');
    Object.assign(hint.style, { position: 'fixed', zIndex: '30', padding: '8px 12px', textAlign: 'center', borderRadius: '6px', pointerEvents: 'none', maxWidth: 'calc(100vw - 8px)',
      color: 'var(--vscode-editorHoverWidget-foreground, var(--vscode-foreground))', background: 'var(--vscode-editorHoverWidget-background, var(--vscode-editorWidget-background))',
      border: '1px solid var(--vscode-editorHoverWidget-border, var(--vscode-panel-border))' });
    for (const line of shown.why) { const text = document.createElement('div'); text.textContent = line; hint.append(text); }
    document.body.append(hint);
    const cell = shown.field.parentElement.getBoundingClientRect(), above = cell.top - hint.offsetHeight - 6;
    hint.style.left = Math.max(4, Math.min(cell.left - 16, innerWidth - hint.offsetWidth - 4)) + 'px';
    hint.style.top = (above >= 4 ? above : cell.bottom + 6) + 'px';
  }
  /** Why the cells of a result cannot be changed, in the lines of the hint. */
  function refusalOf(record, index, rowIndex) {
    const { edit } = record.result, part = edit?.parts?.[edit.columns[index]?.part];
    if (edit?.isProtected) return ['The data source is read-only.'];
    if (edit?.joined && (edit.why || edit.columns[index]?.why)) return [edit.canEdit ? 'This value is read-only.' : 'Result set is read-only.', edit.columns[index]?.why ?? edit.why];
    if (edit?.canEdit && part && !record.readOnly && !hasTableRow(record, rowIndex, index)) return ['This value is read-only.', `This row has no row of ${part.table}.`];
    if (edit?.canEdit && edit.columns[index]?.virtual) return ['This is a virtual column. Only its expression can be changed, with Modify Virtual Column….'];
    if (edit?.canEdit && edit.columns[index] && !record.readOnly) return [`The database calculates ${edit.columns[index].name} itself.`];
    // Without a type the grid does not know the table of a column.
    return ['Result set is read-only.', ...!edit || edit.columns.every(column => !column.type) ? ['One or more columns are not associated with any table'] : []];
  }
  /** Enter goes to the row below, Tab to the next cell, and an arrow where it points. */
  function goFromCell(cell, key, back) {
    const next = key === 'Tab' ? gridCellBeside(cell, back) : gridLines[(lineOf(cell)?.at ?? -1) + (key === 'ArrowUp' ? -1 : 1)]?.cells[cell.cellIndex];
    if (next) { clearGridRange(); focusGridCell(next); }
  }
  /** `field` is the typing field of the chosen cell with what was written into it: it becomes the editor where it stands. */
  function openInlineCell(record, rowId, column, source, inserted, position, typed, field) {
    const own = findDataCell(position), columns = record.result.edit.columns;
    // Several selected cells of one type take the value together.
    const others = !directEditing(record) || !own ? [] : selectedExpressionPlaces(own).filter(place => !(place.column === position.column && place.rowId === rowId && place.inserted === position.inserted))
      .map(place => ({ position: place, inserted: place.inserted, rowId: place.rowId, column: columns[place.column] }));
    const input = field ?? makeCellField(typed ?? source), isLong = isLongField(input);
    input.className = 'inline-cell-input';
    input.setAttribute('aria-label', `Edit row ${rowId} column ${column.name}`);
    const editing = editingCell = { id: record.id, rowId, column, inserted, modelId: record.result.edit.modelId,
      mode: 'raw', position, inline: input, source: isLong ? input.value : source, breaks: isLong ? /\r\n|\r/u.exec(source)?.[0] : undefined, others, touched: typed !== undefined, composing: Boolean(field?.composes),
      moment: directEditing(record) && column.kind === 'datetime' && !isLong ? momentKind(column.type) : undefined };
    const helps = directEditing(record) && !isLong;
    input.addEventListener('compositionstart', () => { editing.composing = true; });
    // Hangul ends one syllable and begins the next with the same key, so the grid is drawn a moment later.
    input.addEventListener('compositionend', ({ data }) => {
      editing.composing = false;
      setTimeout(() => {
        if (editingCell !== editing || editing.composing) return;
        if (editing.drawsLater) render();
        if (helps) followTyping(editing, data);
      }, 200);
    });
    input.oninput = event => {
      input.setCustomValidity(''); input.removeAttribute('aria-invalid'); input.title = '';
      sizeCellField(input);
      if (editingCell?.inline !== input) return;
      editingCell.touched = true; paintInlineOthers();
      if (helps && !editing.composing) followTyping(editing, event?.inputType === 'insertText' ? event.data : undefined);
    };
    if (isLong) input.onscroll = () => { if (input.isConnected) editing.top = input.scrollTop; };
    input.onkeydown = event => {
      if (helps && !event.defaultPrevented && takesChoiceKey(event, editing)) return;
      const submit = submitShortcut(event), back = event.key === 'Tab' && event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
      // In a field of several lines the arrows go through them, and Shift+Enter begins another one.
      const leaves = directEditing(current()) && (back || plainKey(event) && ['Tab', ...isLong ? [] : ['ArrowUp', 'ArrowDown']].includes(event.key));
      if (event.isComposing || event.defaultPrevented ||
          !(event.key === 'Escape' && plainKey(event) || leaves ||
            event.key === 'Enter' && (plainKey(event) || submit))) return;
      event.preventDefault(); event.stopPropagation();
      if (event.repeat) return;
      if (event.key === 'Escape') {
        // The first one takes the calendar away.
        if (cellHelp) closeCellHelp(); else render(closeCellEditor());
        return;
      }
      editing.leave(event, { back, submit });
    };
    /** Keeps the value and goes on as the key says. */
    editing.leave = (event, { back = false, submit = false, given } = {}) => {
      const done = finishInlineCell(true, given);
      if (!done) { closeCellHelp(); input.focus({ preventScroll: true }); return; }
      const { active, edited, several, previousCount, previousRevision } = done;
      if (directEditing(active) && !submit) {
        const cell = findDataCell(edited), moves = event.key.startsWith('Arrow');
        // Several selected cells stay selected, unless an arrow leads on.
        if (!cell || several && !moves) return;
        goFromCell(cell, event.key, back);
        return;
      }
      if (submit) {
        const button = $(event.altKey ? 'submit-commit' : 'submit-changes');
        if (!button.hidden && !button.disabled) button.click();
      } else submitCompletedCellImmediately(active, previousCount, previousRevision);
    };
    if (field) {
      openWhereItStands(record, field);
      dressCellField(field.parentElement, editing);
      if (helps && !editing.composing) followTyping(editing, typed);
      return;
    }
    render();
    attachInlineCell(true);
    if (typed !== undefined) { input.setSelectionRange(typed.length, typed.length); if (helps) followTyping(editing, typed); }
    else if (isLong) { input.setSelectionRange(0, 0); input.scrollTop = 0; } else input.select();
    if (typed === undefined && editing.moment) offerMoment(editing, false);
  }
  function canBeginImplicitCell(record) {
    const session = record.sessionState || record.result?.state;
    return centralTable && record.surface === 'table' && record.state === 'done' && record.readOnly &&
      record.result?.edit?.canEdit && !record.editBusy && !draft(record).pendingRequestId &&
      !record.review && !record.hasDraft && !record.draftRecoveryPending && !record.localDraftUnavailable &&
      !record.editExpired && session?.connected && session.readOnly && session.autocommit === true &&
      !session.inTransaction && !session.outcomeUnknown && !session.needsReconnect &&
      session.transactionState !== 'unknown' && session.connectionId === record.result.state?.connectionId;
  }
  function openCell(record, rowId, column, value, inserted, position, separate = false, expressionText, autoStage = false, typed, field) {
    if (editingCell) { focusCellEditor(); return; }
    if (centralTable && record.readOnly && !inserted && position?.mode === 'grid') {
      const model = record.result?.edit, rowIndex = model?.rowIds.indexOf(rowId);
      const columnIndex = position.column;
      if (!canBeginImplicitCell(record) || rowIndex < 0 || model.columns[columnIndex]?.name !== column.name) return;
      const requestId = send('enableEdit', { implicitCell: {
        modelId: model.modelId, rowId, rowIndex, columnIndex, column: column.name,
        expectedValue: record.result.rows[rowIndex]?.[columnIndex]
      } });
      if (requestId) pendingImplicitCell = { id: record.id, requestId, separate, expressionText, autoStage };
      return;
    }
    const item = draft(record);
    const pending = inserted ? item.inserts.find(row => row.id === rowId)?.values?.[column.name]
      : item.updates.get(rowId)?.[column.name];
    const expression = typed === undefined && expressionText !== false && (expressionText !== undefined || pending?.kind === 'expression');
    const source = expression ? typeof expressionText === 'string' ? expressionText : pending?.kind === 'expression' ? pending.text : ''
      : expressionText === false && pending?.kind === 'expression' ? pending.text
        : pending?.kind === 'default' ? '' : value === null || value === undefined ? '' : String(value);
    const switched = directEditing(record) && position?.mode === 'grid' && !separate && !expression && typed === undefined && switchValues(record, column, position.column);
    if (switched) { openSwitch(record, rowId, column, switched, value, inserted, position); return; }
    if ((centralTable && value !== null && value !== undefined || directEditing(record)) && position?.mode === 'grid' && !separate && !expression &&
        !['binary', 'json', 'unsupported'].includes(column.kind) &&
        (typed !== undefined || (directEditing(record) ? preferredTextMode(source) !== 'escaped' : source.length <= 2048 && !/[\r\n\x00-\x1f]/.test(source)))) {
      openInlineCell(record, rowId, column, source, inserted, position, typed, field);
      return;
    }
    const modes = column.kind === 'binary' ? ['hex', 'base64'] :
      !column.kind || ['text', 'json'].includes(column.kind) ? ['lf', 'crlf', 'cr', 'escaped'] : ['raw'];
    const mode = modes[0] === 'lf' ? preferredTextMode(source) : modes[0];
    editingCell = { id: record.id, rowId, column, inserted, modelId: record.result.edit.modelId, mode, modes,
      position, expression };
    $('cell-label').textContent = `${column.name} · ${column.type}`;
    $('cell-value').value = encodeCell(typed ?? source, mode);
    $('cell-null').checked = !expression && typed === undefined && value === null;
    options($('cell-format'), modes.map(value => ({ value, label: cellModes[value].label })), mode);
    showCellMode(mode);
    cellError();
    const editor = $('cell-editor'), dialog = $('cell-value-dialog');
    editor.hidden = false;
    if (separate) {
      dialog.append(editor);
      dialog.showModal();
    }
    render(); focusCellEditor(typed === undefined);
  }
  // A key that goes on to the main window may begin a shortcut of two strokes, such as Ctrl+Alt+X, F; Code OSS waits 5 seconds for the
  // second. The letter behind it goes there too, and is written into the cell only when the focus is still on it a moment later. Every key
  // that comes as far as the window goes on, also one that the frame of Code OSS has prevented by then: Ctrl with C, V, X, Z, Y, P, F or S,
  // and the same with Alt.
  let strokeAt = -Infinity, heldLetter;
  window.addEventListener('keydown', event => {
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
    strokeAt = event.ctrlKey || event.altKey || event.metaKey ? event.timeStamp : -Infinity;
    if (firstStrokes.has(strokeOf(event)) && cellPositions.get(focusedElement())?.mode === 'grid') awaitSecondStroke(5000); else if (secondStroke) awaitSecondStroke(300);
  });
  // An input method would keep the letter of the second stroke for itself, and Code OSS passes over a key that belongs to one. It turns the input
  // method off for its own editors as long as it waits. Here the field for the letters is away instead, behind the keys that begin such a shortcut
  // in package.json and desktop/keyboard-defaults.cjs. Behind every other key the first letter must not get lost.
  const firstStrokes = new Set(['ctrl+k', 'ctrl+alt+x', 'ctrl+shift+f8', 'ctrl+shift+f9', 'ctrl+shift+f10', 'ctrl+shift+f11']);
  const strokeOf = event => [event.ctrlKey && 'ctrl', event.altKey && 'alt', event.shiftKey && 'shift', event.metaKey && 'meta', (event.code ?? '').replace(/^Key/u, '').toLowerCase()].filter(Boolean).join('+');
  let secondStroke;
  function awaitSecondStroke(time) {
    clearTimeout(secondStroke);
    secondStroke = time ? setTimeout(awaitSecondStroke, time) : undefined;
    if (!secondStroke) { awaitLetters(document.activeElement); return; }
    const cell = focusedElement();
    if (cell === document.activeElement) return;
    typingField.remove();
    cell.focus({ preventScroll: true });
  }
  // The command of the shortcut has taken the focus: the next letter is one for a cell again.
  window.addEventListener('blur', () => { clearTimeout(secondStroke); secondStroke = undefined; });
  function holdLetter(event, cell, write) {
    if (!(event.timeStamp - strokeAt < 5000)) return false;
    strokeAt = -Infinity; event.preventDefault();
    const held = heldLetter = { cell, write };
    setTimeout(() => { if (heldLetter === held) writeHeldLetter(); }, 200);
    return true;
  }
  function writeHeldLetter() {
    const held = heldLetter; heldLetter = undefined;
    if (!held || !document.hasFocus() || focusedElement() !== held.cell) return false;
    held.write(); return true;
  }
  // An input method writes only into a field that has the focus when its first key comes, and what it has begun goes on in that field alone.
  // So the chosen cell of a grid that takes letters holds an empty field which nobody sees and which has the focus for it. What is written into
  // it, by an input method or the panel of signs, makes it the editor of the cell. Nothing is drawn anew then, as that would end the composition.
  let typingField;
  const typeStarts = new WeakMap();
  const cellOf = element => element && element === typingField ? element.parentElement ?? element : element;
  const focusedElement = () => cellOf(document.activeElement);
  function takesLetters(cell) {
    const record = current(), position = cellPositions.get(cell);
    return Boolean(gridWritable && !editingCell && position?.mode === 'grid' && position.result === record?.id && directEditing(record) && cell.classList.contains('editable') && typeStarts.has(cell) &&
      !['binary', 'json', 'unsupported'].includes(record.result.edit.columns[position.column]?.kind));
  }
  function makeTypingField() {
    const field = document.createElement('input');
    Object.assign(field, { type: 'text', className: 'cell-typing-field', tabIndex: -1, autocomplete: 'off', spellcheck: false });
    // It takes no place from the value. The cell stays unpositioned: a positioned one would lie over the row numbers that stand still at the left.
    Object.assign(field.style, { float: 'left', width: '1px', height: '1px', margin: '0 -1px -1px 0', padding: '0', border: '0', outline: 'none', opacity: '0', pointerEvents: 'none' });
    const begin = composes => { if (field === typingField) { field.composes = composes; beginTyping(field); } };
    field.addEventListener('compositionstart', () => begin(true));
    field.addEventListener('input', () => begin(false));
    // What is pasted is for the cells, and a cell that takes none gets none. The open editor takes it itself.
    field.addEventListener('paste', event => { if (field === typingField) event.preventDefault(); });
    return field;
  }
  function placeTypingField(cell) {
    const field = typingField ??= makeTypingField();
    if (field.parentElement !== cell) cell.prepend(field);
    field.value = '';
    const record = current(), { result } = record, { column } = cellPositions.get(cell), row = lineOf(cell)?.row;
    // The number of a changed row is not written in it.
    field.setAttribute('aria-label', `Row ${row ? shownRowNumber(record, row) : rowNumber(result, Number(cell.parentElement.dataset.resultRowIndex))}, column ${result.columns[column]}: ${cell.textContent.slice(0, 1000)}`);
    field.focus({ preventScroll: true });
  }
  function beginTyping(field) {
    const cell = field.parentElement;
    if (cell && takesLetters(cell)) typeStarts.get(cell)(field);
    // A cell that did not open keeps nothing of it.
    if (field === typingField) field.value = '';
  }
  /** What drawing the grid would do for a cell that opens, without touching the field that has the focus. */
  function openWhereItStands(record, field) {
    const cell = field.parentElement;
    typingField = undefined;
    field.removeAttribute('style');
    fillsCell(field);
    field.removeAttribute('tabindex');
    closeCellQuickToolbar();
    for (const part of [...cell.childNodes]) if (part !== field) part.remove();
    cell.classList.add('inline-editing');
    paintInlineOthers();
    renderTools(record, record.result);
    if (outputToolbar) queueMicrotask(syncOutputToolbar);
    updateCellTools(cell);
  }
  // Enter, F2 and Alt+Enter edit the cell; Shift+Enter opens its value.
  const isEditKey = event => event.key === 'Enter' ? !(event.altKey && event.shiftKey) : event.key === 'F2' && !event.altKey && !event.shiftKey;
  function editableCell(td, record, rowId, column, value, inserted) {
    if (td.tagName !== 'TD') td.tabIndex = 0;
    td.classList.add('editable'); td.setAttribute('role', 'button');
    td.setAttribute('aria-label', `Edit ${inserted ? 'new row' : 'row'} ${rowId} column ${column.name}`);
    const edit = (separate = false, typed, field) => openCell(record, rowId, column, value, inserted, cellPositions.get(td), separate, undefined, false, typed, field);
    typeStarts.set(td, field => edit(false, field.value, field));
    td.ondblclick = () => edit();
    td.onkeydown = event => {
      // The editor that a letter opened late takes the key.
      const own = cellOf(event.target) === td;
      if (own && writeHeldLetter()) { editingCell?.inline?.onkeydown(event); return; }
      if (!own || event.isComposing || event.defaultPrevented || event.ctrlKey || event.altKey && !isEditKey(event) || event.metaKey) return;
      // A character opens the editor with itself in place of the old value.
      if (event.key.length === 1 && !(event.key === ' ' && event.shiftKey) && directEditing(record) && column.kind !== 'binary' && cellPositions.get(td)?.mode === 'grid') {
        if (holdLetter(event, td, () => edit(false, event.key))) return;
        event.preventDefault(); event.stopPropagation();
        edit(false, event.key);
        return;
      }
      if (!isEditKey(event)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (event.shiftKey && sideTakes(record) && cellPositions.get(td)?.mode === 'grid') openCellValueEditor(td); else edit(event.shiftKey);
    };
    if (!inserted) {
      td.onfocus = () => { const form = bulkForm(record); form.anchorRowId = rowId; form.anchorColumn = column.name; };
      td.onpaste = event => {
        if (focusedElement() !== td || record.readOnly || holdsCells(record) || draft(record).pendingRequestId || record.review) return;
        const value = event.clipboardData?.getData('text/plain');
        if (typeof value !== 'string') return;
        event.preventDefault();
        if (directEditing(record)) {
          if (pasteFormat === undefined || !csvFormats.some(([id]) => id === pasteFormat)) pasteIntoGrid(record, cellPositions.get(td), value);
          else {
            awaitedPaste = { serial: ++referencedSerial, position: cellPositions.get(td) };
            vscode.postMessage({ type: 'readPaste', id: record.id, modelId: record.result.edit.modelId, format: pasteFormat, text: value, serial: referencedSerial });
          }
          return;
        }
        send('prepareBulk', { operation: 'paste', modelId: record.result.edit.modelId, text: value, delimiter: '\t',
          anchorRowId: rowId, anchorColumn: column.name, ...pasteDraft(record) });
      };
    }
  }
  let awaitedPaste;
  function takePastedRows({ id, modelId, serial, rows }) {
    const record = current(), asked = awaitedPaste;
    if (!asked || asked.serial !== serial || !Array.isArray(rows)) return;
    awaitedPaste = undefined;
    if (record?.id === id && record.result?.edit?.modelId === modelId && !record.readOnly && !holdsCells(record) && !draft(record).pendingRequestId && rows.length) pasteIntoGrid(record, asked.position, '', rows);
  }
  // Cells from the clipboard fill the grid from the focused cell on, as far as it has rows and columns. `rows`: those that a format gave, with null for an empty one.
  function pasteIntoGrid(record, position, value, rows) {
    const lines = rows ?? value.replace(/\r?\n$/, '').split(/\r?\n/).map(line => line.split('\t'));
    const from = lineAt(position)?.at ?? -1;
    const columns = columnOrder(resultLayout(record)).filter(index => !resultLayout(record).hidden.has(index)), first = columns.indexOf(position.column);
    const item = draft(record), { updates, inserts } = item, values = [];
    let left = 0;
    try {
      for (const [down, cells] of lines.entries()) {
        const row = gridLines[from + down]?.place(columns[0]);
        if (!row || draft(record).deletes.has(row.rowId)) { left++; continue; }
        for (const [right, text] of cells.entries()) {
          const column = record.result.edit.columns[columns[first + right]];
          const place = row.inserted ? -1 : record.result.edit.rowIds.indexOf(row.rowId);
          if (column?.editable && !row.inserted && !hasTableRow(record, place, columns[first + right])) continue;
          if (column?.editable && !row.inserted && isCut(record, place, columns[first + right])) throw Error(cutMessage(column.name));
          if (column?.editable) values.push([{ ...row, column }, text === null && column.nullable ? { kind: 'null' } : validateCellText(text ?? '', column)]);
        }
      }
      stageCells(record, values);
      const across = Math.max(...lines.map(cells => cells.length)), beside = Math.max(0, first + across - columns.length);
      const told = (count, all, what, place) => count ? [`${count} of the ${all} pasted ${what} ${count === 1 ? 'has' : 'have'} no ${place} here and ${count === 1 ? 'was' : 'were'} left out.`] : [];
      changed(record, position, render, [...told(left, lines.length, 'lines', 'row'), ...told(beside, across, 'columns', 'column')].join(' '));
    } catch (error) {
      // All of it goes in or nothing.
      Object.assign(item, { updates, inserts });
      record.gridError = { message: error.message };
      render(position);
    }
  }
  function pasteDraft(record) {
    const item = draft(record);
    return count(item) ? { localDraft: changes(item) } : {};
  }
  function bulkForm(record){
    const model=record.result?.edit;let form=bulkForms.get(record.id);
    if(!form||form.modelId!==model?.modelId){form={modelId:model?.modelId,open:false,mode:'paste',format:'text',text:'',delimiter:'\t',hasHeader:true,formulaPolicy:'reject',blankPolicy:'empty',anchorRowId:model?.rowIds[0],anchorColumn:model?.columns.find(c=>c.editable)?.name,mapping:[],nullToken:'\\N',nullEnabled:false,acrossPages:false};bulkForms.set(record.id,form);}return form;
  }
  function renderBulk(record){
    const model=record.result?.edit,form=bulkForm(record),item=draft(record),blocked=Boolean(record.editBusy||item.pendingRequestId||record.editExpired||record.readOnly||record.review||form.mode!=='paste'&&count(item)||editingCell?.id===record.id);
    $('bulk-panel').hidden=!form.open||!model||record.readOnly;if($('bulk-panel').hidden)return;
    const xlsx=form.format==='xlsx';$('bulk-title').textContent=form.mode==='import'?(xlsx?'Import XLSX rows as staged inserts':'Import rows as staged inserts'):'Paste into loaded cells';$('bulk-header-label').hidden=form.mode!=='import';$('bulk-anchor').hidden=form.mode!=='paste';$('bulk-inspect').hidden=form.mode!=='import';$('xlsx-options').hidden=!xlsx;$('bulk-format-label').hidden=xlsx;$('bulk-null-label').hidden=$('bulk-null-token').hidden=xlsx;$('bulk-text').readOnly=xlsx;$('bulk-text-label').textContent=xlsx?'Preview of the first five data rows (values only)':'Text data';$('bulk-inspect').textContent=xlsx?'Inspect Worksheet and Map Columns':'Inspect Input and Map Columns';
    $('bulk-delimiter').value=form.delimiter===','?'comma':'tab';$('bulk-text').value=form.text;$('bulk-header').checked=form.hasHeader;$('bulk-null-enabled').checked=form.nullEnabled;$('bulk-null-token').value=form.nullToken;
    $('bulk-across-pages').checked = form.acrossPages;
    $('bulk-across-pages').disabled = blocked || record.result.browse?.hasNext !== true;
    if(xlsx){options($('xlsx-sheet'),(form.sheets||[]).map(sheet=>({value:sheet.id,label:sheet.name+(sheet.state!=='visible'?' ('+sheet.state+')':'')})),form.sheetId);$('xlsx-formulas').value=form.formulaPolicy;$('xlsx-blanks').value=form.blankPolicy;}
    options($('bulk-row'),(model.rowIds||[]).map((id,index)=>({value:id,label:String(index+1+(record.result.browse?.page||0)*(record.result.browse?.pageSize||0))})),form.anchorRowId);
    options($('bulk-column'),model.columns.filter(c=>c.editable).map(c=>({value:c.name,label:c.name})),form.anchorColumn);
    $('bulk-mapping').replaceChildren();
    if(form.mode==='import'&&form.sourceId)for(const entry of form.mapping){const row=document.createElement('label');row.className='bulk-map';row.append(document.createTextNode((form.headers?.[entry.source]||'Field '+(entry.source+1))+' → '));const select=document.createElement('select');select.setAttribute('aria-label','Map source field '+(entry.source+1));options(select,[{value:'',label:'Ignore this source field'},...model.columns.filter(c=>c.insertable&&!c.generated&&!c.autoIncrement).map(c=>({value:c.name,label:c.name+' · '+c.type}))],entry.target);select.disabled=blocked;select.onchange=()=>{entry.target=select.value||null;};row.append(select);$('bulk-mapping').append(row);}
    $('bulk-summary').textContent=form.mode==='import'?(form.sourceId?(xlsx?`${form.rowCount} source rows from ${form.sheetName}; ${form.dateSystem} date system, ${form.formulaCount} formula cells. Stored cached results can be stale and are never recalculated. Explicit empty strings remain text; absent blanks use the selected policy. Missing mapped columns use server defaults.`:`${form.rowCount} source rows. Empty text stays empty; only the chosen unquoted token becomes SQL NULL. Missing mapped columns use server defaults.`):'Inspect the input, then explicitly map or ignore each source field.'): (form.acrossPages ? 'Following rows are captured in the current server sort and filter order. Check their primary keys in Review SQL before applying.' : 'The rectangle must fit this page.') + ' Protected columns and cells with draft changes cannot be overwritten.';
    for(const id of ['bulk-delimiter','bulk-header','bulk-text','bulk-null-enabled','bulk-row','bulk-column','bulk-inspect','xlsx-sheet','xlsx-formulas','xlsx-blanks'])$(id).disabled=blocked;
    $('bulk-null-token').disabled=blocked||!form.nullEnabled;$('bulk-stage').disabled=blocked||!xlsx&&!form.text||(form.mode==='import'&&!form.sourceId)||form.mode==='paste'&&(!form.anchorRowId||!form.anchorColumn);
  }
  function filterBarKey(record) {
    if (record.tableQuery) return record.tableKey;
    return record.tableLayout?.key || JSON.stringify([record.clientId || '', record.result.edit.table]);
  }
  function rememberFilterBar(record, kind, value) {
    if (!value.trim() || dataEditorPreferences.filterHistorySize === 0) return;
    const key = filterBarKey(record), current = filterBarHistory.get(key) || { where: [], order: [] };
    current[kind] = [value, ...current[kind].filter(item => item !== value)].slice(0, dataEditorPreferences.filterHistorySize);
    filterBarHistory.delete(key);
    filterBarHistory.set(key, current);
    if (filterBarHistory.size > 50) filterBarHistory.delete(filterBarHistory.keys().next().value);
    persist();
  }
  function barIdentifier(name) {
    return /^[A-Za-z_][\w$]*$/.test(name) ? name : '`' + name.replaceAll('`', '``') + '`';
  }
  function barLiteral(value) { return "'" + String(value).replaceAll("'", "''") + "'"; }
  function whereBarText(filters) {
    if (!Array.isArray(filters) || filters.some(rule => rule.logic)) return null;
    const operators = { eq: '=', ne: '<>', lt: '<', lte: '<=', gt: '>', gte: '>=' };
    const clauses = [];
    for (const rule of filters) {
      const column = barIdentifier(rule.column);
      if (rule.operator === 'isNull' || rule.operator === 'isNotNull') {
        clauses.push(column + (rule.operator === 'isNull' ? ' IS NULL' : ' IS NOT NULL'));
      } else if (operators[rule.operator] && rule.value?.kind === 'value') {
        clauses.push(column + ' ' + operators[rule.operator] + ' ' + barLiteral(rule.value.text));
      } else if (['contains', 'notContains', 'startsWith', 'endsWith'].includes(rule.operator) && rule.value?.kind === 'value') {
        const literal = String(rule.value.text).replace(/[=%_]/g, character => '=' + character);
        const pattern = (rule.operator === 'startsWith' ? '' : '%') + literal +
          (rule.operator === 'endsWith' ? '' : '%');
        // Like DataGrip, the clause names an escape character only when the value needed one.
        clauses.push(column + (rule.operator === 'notContains' ? ' NOT' : '') + ' LIKE ' + barLiteral(pattern) +
          (literal === String(rule.value.text) ? '' : " ESCAPE '='"));
      } else return null;
    }
    return clauses.join(' AND ');
  }
  function orderBarText(sort) {
    if (!Array.isArray(sort) || sort.some(rule => !rule.column ||
      Object.keys(rule).some(key => !['column', 'direction'].includes(key)))) return null;
    return sort.map(rule => barIdentifier(rule.column) + ' ' + String(rule.direction).toUpperCase()).join(', ');
  }
  function splitBarClauses(expression, separator) {
    const parts = []; let start = 0, quote = '';
    for (let index = 0; index < expression.length; index++) {
      const character = expression[index];
      if (quote) {
        if (character === quote && expression[index + 1] === quote) { index++; continue; }
        if (character === quote) quote = '';
      } else if (character === "'" || character === '`') quote = character;
      else if (separator === ',' && character === ',') {
        parts.push(expression.slice(start, index).trim()); start = index + 1;
      } else if (separator === 'AND' && /^\s+AND\s+/i.test(expression.slice(index))) {
        const match = /^\s+AND\s+/i.exec(expression.slice(index));
        parts.push(expression.slice(start, index).trim()); index += match[0].length - 1; start = index + 1;
      }
    }
    if (quote) throw Error('Close the quoted WHERE or ORDER BY value.');
    parts.push(expression.slice(start).trim());
    if (parts.some(part => !part)) throw Error('Enter a condition between separators.');
    return parts;
  }
  function parseBarIdentifier(raw, columns) {
    const name = raw.startsWith('`') ? raw.slice(1, -1).replaceAll('``', '`') : raw;
    if (!columns.some(column => column.name === name)) throw Error('Choose a column from this table: ' + name);
    return name;
  }
  function parseWhereBar(expression, columns) {
    if (!expression.trim()) return [];
    if (new TextEncoder().encode(expression).length > 4096) throw Error('WHERE must be at most 4 KiB.');
    const conditions = splitBarClauses(expression, 'AND');
    if (conditions.length > 20) throw Error('Use at most 20 WHERE conditions.');
    const identifier = '(`(?:``|[^`])+`|[A-Za-z_][\\w$]*)';
    const scalar = "(?:'((?:''|[^'])*)'|([+-]?\\d+(?:\\.\\d+)?))";
    const nullPattern = new RegExp('^' + identifier + '\\s+IS\\s+(NOT\\s+)?NULL$', 'i');
    const likePattern = new RegExp('^' + identifier + "\\s+(NOT\\s+)?LIKE\\s+'((?:''|[^'])*)'(?:\\s+ESCAPE\\s+'(=)')?$", 'i');
    const comparePattern = new RegExp('^' + identifier + '\\s*(=|<>|!=|<=|>=|<|>)\\s*' + scalar + '$', 'i');
    const operators = { '=': 'eq', '<>': 'ne', '!=': 'ne', '<': 'lt', '<=': 'lte', '>': 'gt', '>=': 'gte' };
    return conditions.map(clause => {
      let match = nullPattern.exec(clause);
      if (match) return { column: parseBarIdentifier(match[1], columns), operator: match[2] ? 'isNotNull' : 'isNull' };
      match = likePattern.exec(clause);
      if (match) {
        const column = parseBarIdentifier(match[1], columns);
        if (columns.find(item => item.name === column)?.kind !== 'text') throw Error('LIKE requires a text column.');
        const negated = Boolean(match[2]), escaped = Boolean(match[4]);
        const pattern = match[3].replaceAll("''", "'");
        const parts = [];
        for (let index = 0; index < pattern.length; index++) {
          if (escaped && pattern[index] === '=') {
            if (!/[=%_]/.test(pattern[index + 1] || '')) throw Error('Invalid LIKE escape.');
            parts.push({ value: pattern[++index], wildcard: false });
          } else parts.push({ value: pattern[index], wildcard: pattern[index] === '%' });
          if (parts.at(-1).value === '_' && pattern[index] !== '=' &&
              !(escaped && pattern[index - 1] === '=')) throw Error('Use the advanced filter editor for LIKE underscore patterns.');
        }
        const leading = parts[0]?.wildcard, trailing = parts.at(-1)?.wildcard;
        if (!leading && !trailing || parts.some((part, index) => part.wildcard && index !== 0 && index !== parts.length - 1)) {
          throw Error('WHERE supports LIKE patterns with a leading or trailing % only.');
        }
        if (negated && !(leading && trailing)) throw Error("WHERE supports NOT LIKE '%text%' only.");
        const value = parts.slice(leading ? 1 : 0, trailing ? -1 : undefined).map(part => part.value).join('');
        return { column, operator: negated ? 'notContains' : leading && trailing ? 'contains' : leading ? 'endsWith' : 'startsWith',
          value: { kind: 'value', text: value } };
      }
      match = comparePattern.exec(clause);
      if (match) return { column: parseBarIdentifier(match[1], columns), operator: operators[match[2]],
        value: { kind: 'value', text: (match[3] ?? match[4]).replaceAll("''", "'") } };
      throw Error('Use column comparisons, IS NULL, or simple LIKE patterns in WHERE. Use Sort and Filter for grouped rules.');
    });
  }
  function parseOrderBar(expression, columns) {
    if (!expression.trim()) return [];
    if (new TextEncoder().encode(expression).length > 1024) throw Error('ORDER BY must be at most 1 KiB.');
    const parts = splitBarClauses(expression, ',');
    if (parts.length > 8) throw Error('Use at most eight ORDER BY columns.');
    const seen = new Set();
    return parts.map(part => {
      const match = /^(`(?:``|[^`])+`|[A-Za-z_][\w$]*)(?:\s+(ASC|DESC))?$/i.exec(part);
      if (!match) throw Error('ORDER BY accepts table columns followed by ASC or DESC.');
      const column = parseBarIdentifier(match[1], columns);
      if (seen.has(column)) throw Error('Each ORDER BY column can appear once.');
      seen.add(column);
      return { column, direction: (match[2] || 'ASC').toLowerCase() };
    });
  }
  function renderBrowseQueryBar(record, form, blocked) {
    browseQueryBar.hidden = false;
    const where = $('browse-where'), order = $('browse-order');
    where.disabled = order.disabled = $('browse-query-apply').disabled = blocked;
    where.value = form.whereText;
    order.value = form.orderText;
    where.placeholder = form.advancedWhere ? 'Grouped rules active · use Sort and Filter' : 'column = value';
    order.placeholder = form.advancedOrder ? 'Advanced sort active · use Sort and Filter' : 'column ASC';
    $('browse-query-error').textContent = form.barError || '';
    const history = filterBarHistory.get(filterBarKey(record)) || { where: [], order: [] };
    options($('browse-where-history'), [{ value: '', label: 'History' }, ...history.where.map(value => ({ value, label: value }))], '');
    options($('browse-order-history'), [{ value: '', label: 'History' }, ...history.order.map(value => ({ value, label: value }))], '');
    $('browse-where-history').disabled = $('browse-order-history').disabled = blocked;
    const state = localFilterState(record);
    $('browse-sort-via-order').checked = state.sortViaOrderBy;
    $('browse-sort-via-order').disabled = Boolean(record.editBusy || draft(record).pendingRequestId ||
      editingCell?.id === record.id);
  }
  function renderBrowse(record, result) {
    const browse = result.browse, model = result.edit;
    $('browse-tools').hidden = !browse || !model;
    $('browse-pagination').hidden = !browse || !model;
    document.body.dataset.paginationVisible = String(Boolean(browse && model));
    if (!browse || !model) {
      if (rowCountMenu) rowCountMenu.hidden = true;
      if (rowCountButton) rowCountButton.setAttribute('aria-expanded', 'false');
      return;
    }
    let form = browseForms.get(record.id);
    if (form?.pendingBar && record.editResponseId === form.pendingBar.requestId) {
      if (!record.editError) {
        rememberFilterBar(record, 'where', form.pendingBar.where);
        rememberFilterBar(record, 'order', form.pendingBar.order);
      }
      form.pendingBar = undefined;
    }
    if (!form || form.modelId !== model.modelId) {
      form = { modelId: model.modelId, expanded: form?.expanded || false, sort: structuredClone(browse.sort || []),
        filters: structuredClone(browse.filters || []), selectedSort: form?.selectedSort, selectedFilter: form?.selectedFilter, search: '',
        whereText: whereBarText(browse.filters || []) ?? '', orderText: orderBarText(browse.sort || []) ?? '',
        advancedWhere: whereBarText(browse.filters || []) === null, advancedOrder: orderBarText(browse.sort || []) === null,
        pendingBar: form?.pendingBar };
      browseForms.set(record.id, form);
    }
    const session = record.sessionState || result.state, item = draft(record);
    const pending = record.editBusy || item.pendingRequestId || record.editExpired || session?.needsReconnect || session?.outcomeUnknown;
    const localChanges = count(item) > 0 || record.review || editingCell?.id === record.id;
    const blocked = Boolean(pending || localChanges || (!browse.keyset && session?.inTransaction) || session?.transactionState === 'unknown');
    renderBrowseQueryBar(record, form, blocked);
    $('page-previous').disabled = blocked || !browse.pageable || !browse.hasPrevious;
    $('page-next').disabled = blocked || !browse.pageable || browse.hasNext !== true || (!browse.keyset && browse.page >= 2000);
    $('continuous-scroll-choice').hidden = !browse.keyset || Boolean(browse.all);
    $('continuous-scroll').checked = item.pendingScrollMode ?? Boolean(browse.window);
    $('continuous-scroll').disabled = blocked;
    $('page-size').disabled = blocked;
    $('page-size').value = String(browse.pageSize);
    if (!$('page-size').value) {
      const option = document.createElement('option'); option.value = option.textContent = String(browse.pageSize); $('page-size').append(option); $('page-size').value = option.value;
    }
    if (rowCountButton) {
      const exact = record.countedRowsModelId === model.modelId && /^\d+$/.test(record.countedRows || '')
        ? record.countedRows : null;
      const pageStart = browse.page * browse.pageSize + 1;
      const pageEnd = browse.page * browse.pageSize + result.rowCount;
      const paged = !browse.all && (browse.hasNext === true || browse.hasPrevious ||
        exact !== null && BigInt(exact) > BigInt(browse.pageSize));
      $('row-count-all').setAttribute('aria-checked', String(Boolean(browse.all)));
      document.body.dataset.pagedTable = String(paged);
      rowCountButton.textContent = paged ? `${pageStart}-${pageEnd} ∨`
        : `${result.rowCount.toLocaleString('en-US')} rows ∨`;
      rowCountButton.title = paged ? 'Page size' : 'Rows and page size';
      $('row-count-total').textContent = paged ? 'of ' + (exact !== null
        ? BigInt(exact).toLocaleString('en-US')
        : browse.hasNext === true ? `${(pageEnd + 1).toLocaleString('en-US')}+`
          : pageEnd.toLocaleString('en-US')) : '';
      $('row-count-total').disabled = blocked;
      $('page-first').disabled = blocked || !browse.pageable || !browse.hasPrevious;
      $('page-last').disabled = blocked || !browse.pageable || browse.keyset || browse.hasNext !== true;
      $('row-count-more').disabled = Boolean(pending);
      rowCountButton.disabled = Boolean(pending);
      $('row-count-exact').disabled = blocked;
      $('row-count-all').disabled = blocked;
      $('row-count-custom').disabled = blocked;
      for (const choice of rowCountMenu.querySelectorAll('[data-page-size]')) {
        choice.disabled = blocked;
        choice.setAttribute('aria-checked', String(choice.dataset.pageSize === String(browse.pageSize)));
      }
    }
    const range = browse.window;
    $('page-label').textContent = (range && range.firstPage !== range.lastPage ? `Pages ${range.firstPage + 1}–${range.lastPage + 1}` : `Page ${(range?.firstPage ?? browse.page) + 1}`) +
      ` · ${result.rowCount} rows` + (browse.keyset ? ' · Read snapshot' : '');
    $('browse-options').disabled = Boolean(pending); $('browse-options').setAttribute('aria-expanded', String(form.expanded));
    $('browse-form').hidden = !form.expanded;
    const scalar = model.columns.filter(column => !['binary', 'json', 'unsupported'].includes(column.kind));
    const select = (label, choices, value, change) => {
      const control = document.createElement('select'); control.setAttribute('aria-label', label); control.disabled = blocked;
      for (const choice of choices) { const option = document.createElement('option'); option.value = choice.value; option.textContent = choice.label; control.append(option); }
      control.value = value; control.onchange = () => change(control.value); return control;
    };
    const remove = (label, action) => { const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Remove'; button.setAttribute('aria-label', label); button.disabled = blocked; button.onclick = action; return button; };
    renderSortRules(browse.sortOptions, scalar, form, blocked, select, remove);
    renderFilterRules(record, form, scalar, blocked, select, remove);
    renderSortPresets(record, form, blocked);
    renderFilterPresets(record, form, blocked);
    $('apply-browse').disabled = $('clear-browse').disabled = blocked;
    $('browse-status').textContent = localChanges ? 'Apply or discard staged changes before changing pages, sorting or filters.'
      : range ? 'Scroll to load the next or previous rows in this snapshot. Copy and export use the retained rows.'
      : browse.keyset ? 'Pages share a single read-only table snapshot.'
      : session?.inTransaction ? 'Commit or roll back the current transaction before changing pages, sorting or filters.'
      : !browse.pageable ? 'First page only: this table has no primary key.' : 'Server-side results. Concurrent data changes may move rows between pages.';
  }
  function queryPageState(record) {
    let state = queryPages.get(record.id);
    if (!state) {
      state = { enabled: inEditorResult ? dataEditorPreferences.inEditorPagingByDefault : true,
        page: 0, start: 0, pageSize: outputSurface ? dataEditorPreferences.pageSize : 200 };
      queryPages.set(record.id, state);
    }
    return state;
  }
  function renderQueryPaging(record, result, layout, rows) {
    const eligible = !centralTable && !result.browse && result.columns.length > 0 && layout.mode === 'grid';
    queryPageToggle.hidden = !eligible || outputSurface;
    if (!eligible) return null;
    const state = queryPageState(record);
    if (outputSurface) return renderOutputPaging(record, result, rows, state);
    queryPageToggle.setAttribute('aria-pressed', String(state.enabled));
    queryPageToggle.textContent = state.enabled ? 'Disable Paging' : 'Enable Paging';
    if (!state.enabled) return null;
    const loaded = rows.filter(row => localFilterVisible(record, row));
    const pages = Math.max(1, Math.ceil(loaded.length / state.pageSize));
    state.page = Math.max(0, Math.min(state.page, pages - 1));
    $('browse-pagination').hidden = false;
    document.body.dataset.paginationVisible = 'true';
    $('page-previous').disabled = state.page === 0;
    $('page-next').disabled = state.page >= pages - 1;
    $('continuous-scroll-choice').hidden = true;
    $('page-size').disabled = false;
    $('page-size').value = String(state.pageSize);
    $('page-label').textContent = `Page ${state.page + 1} of ${pages} · ${loaded.length} captured rows`;
    return new Set(loaded.slice(state.page * state.pageSize, (state.page + 1) * state.pageSize));
  }
  // Database Output query results get DataGrip's floating paging bar: |‹ ‹ 1-500 ▾ of 501+ › ›| ⋮, or "N rows ▾ ⋮"
  // when the rows fit one page. The query keeps at most 500 captured rows, so a full capture reads "of 501+".
  const outputPaging = {};
  if (outputSurface && !centralTable) {
    const pagination = $('browse-pagination');
    const make = (id, label, text, popup) => {
      const button = document.createElement('button');
      button.id = id;
      button.type = 'button';
      button.tabIndex = -1;
      button.title = label;
      button.setAttribute('aria-label', label);
      button.textContent = text;
      if (popup) { button.setAttribute('aria-haspopup', 'menu'); button.setAttribute('aria-expanded', 'false'); }
      return button;
    };
    outputPaging.first = make('query-page-first', 'First Page', '|‹');
    outputPaging.last = make('query-page-last', 'Last Page', '›|');
    outputPaging.size = make('query-page-size', 'Page Size', '', true);
    outputPaging.total = make('query-row-total', 'Count Rows', '');
    outputPaging.more = make('query-paging-more', 'More', '⋮', true);
    pagination.prepend(outputPaging.first);
    $('page-next').before(outputPaging.size, outputPaging.total);
    $('page-next').after(outputPaging.last, outputPaging.more);
    for (const id of ['page-previous', 'page-next']) $(id).tabIndex = -1;
    $('page-previous').setAttribute('aria-label', 'Previous Page');
    $('page-next').setAttribute('aria-label', 'Next Page');
    // DataGrip's Count Rows turns "of 501+" into the whole count with a COUNT statement on the server. Without one,
    // the client may know the count from the rows it read past the page.
    outputPaging.total.onclick = () => {
      const record = current(), state = record && queryPages.get(record.id);
      if (!state || record.paging) return;
      if (record.canCountRows) { vscode.postMessage({ type: 'countResultRows', id: record.id }); return; }
      if (!Number.isSafeInteger(record.result?.totalRowCount)) return;
      state.counted = true;
      render();
    };
    outputPaging.first.onclick = () => goOutputPage('first');
    outputPaging.last.onclick = () => goOutputPage('last');
    outputPaging.size.onclick = () => {
      const record = current(), state = record && queryPages.get(record.id);
      if (!state) return;
      const standard = dataEditorPreferences.pageSize, choose = size => () => choosePageSize(record, size);
      openToolbarMenu(outputPaging.size, 'Page Size', [
        // Beside a page of several stands the button that counts. Without one the list has its row.
        ...document.body.dataset.pagedQuery === 'false' ? [['Count Rows', { enabled: !record.paging && record.canCountRows === true, action: () => outputPaging.total.onclick() }], '-'] : [],
        ['#', 'Page Size'],
        ...pageSizes(state.pageSize, standard).map(size => [size.toLocaleString('en-US'), { note: size === standard ? 'Default' : '', checked: state.pageSize === size, action: choose(size) }]),
        ['All', { note: standard === 0 ? 'Default' : '', checked: state.pageSize === 0, action: choose(0) }],
        // The window of the workbench asks for another size and answers with pageSize.
        ['Custom…', { action: () => vscode.postMessage({ type: 'askPageSize', id: record.id, size: state.pageSize }) }],
        '-',
        // The setting comes back with the next state, and stays as it was when it cannot be saved.
        ['Set as Default', { action: () => vscode.postMessage({ type: 'setDefaultPageSize', id: record.id, pageSize: state.pageSize }) }]
      ]);
    };
    outputPaging.more.onclick = () => {
      const record = current();
      if (!record) return;
      const labels = { gridBottom: 'Move This Paging To Center', gridBottomLeft: 'Move This Paging To Left',
        gridBottomRight: 'Move This Paging To Right', toolbar: 'Move This Paging To Editor Toolbar' };
      const order = ['gridBottomLeft', 'gridBottomRight', 'gridBottom', 'toolbar'].filter(position => position !== dataEditorPreferences.paginationPosition);
      openToolbarMenu(outputPaging.more, 'Paging position', order.map(position => [labels[position], { action: () => {
        dataEditorPreferences.paginationPosition = position;
        positionPagination();
        vscode.postMessage({ type: 'setPaginationPosition', id: record.id, position });
      } }]));
    };
  }
  // Beside the sizes that are always there stand the default and the present one with its half and its double. All has neither.
  function pageSizes(present, standard) {
    return [...new Set([10, 100, 500, 1000, standard, Math.floor(present / 2), present, present * 2])].filter(isPageSize).sort((a, b) => a - b);
  }
  // A new page size starts again from the first row, read from the server when the rows on hand do not hold it.
  function choosePageSize(record, size) {
    const state = queryPages.get(record.id);
    if (!state) return;
    state.pageSize = size; state.start = 0;
    if (current() !== record || record.paging) return;
    const view = outputPageWindow(record, state, resultRows(record));
    if (!view.local(0) && view.reachable(0)) {
      vscode.postMessage({ type: 'fetchResultPage', id: record.id, skipRows: 0, maxRows: Math.min(size || Infinity, mostRowsRead(record)) });
      return;
    }
    render();
  }
  // A paging button that turns disabled under the pointer (Last Page on the last page) hands focus back to the grid, not the page body.
  function keepPagingFocus() {
    const active = document.activeElement;
    if (active && active !== document.body && !active.disabled) return;
    focusChosenCell();
  }
  function focusChosenCell() {
    const cell = gridTabCell?.isConnected && gridTabCell.matches('#grid td') ? gridTabCell : $('grid').querySelector('tbody td[tabindex="0"]') || (gridLines[0]?.cells[1] ?? $('grid').querySelector('tbody td:not(.row-number)'));
    if (cell) focusGridCell(cell);
    // The cells of transposed rows take no focus.
    if (!$('grid').contains(document.activeElement)) $('result-content').focus({ preventScroll: true });
  }
  // The rows on hand are one window of the result from result.startRow. A page outside it is read from the server
  // when the host can run the statement again (DataGrip's page buttons do); otherwise only the window's pages are reachable.
  function outputPageWindow(record, state, rows) {
    const read = rows.filter(row => !row.inserted), loaded = read.filter(row => localFilterVisible(record, row)), result = record.result;
    const offset = Number.isSafeInteger(result.startRow) && result.startRow > 1 ? result.startRow - 1 : 0;
    // The rows end where the reading stopped, which large values may do before the page is full. A local filter hides rows of them.
    const more = result.truncated === true, windowEnd = offset + loaded.length, readEnd = offset + read.length;
    // A server Count Rows gives the whole count; otherwise the client may know it from the rows it read past the page.
    const counted = Number.isSafeInteger(record.countedRows) ? record.countedRows : undefined;
    const known = more ? counted ?? (Number.isSafeInteger(result.totalRowCount) ? result.totalRowCount : undefined) : windowEnd;
    const canFetch = record.canFetchPages === true && !record.paging;
    // A larger page is as long as one reading can be, and the next one goes on behind it. All is one page as long as one reading holds it.
    const all = !(state.pageSize > 0) && !more && !offset, size = all ? Math.max(1, loaded.length) : Math.min(state.pageSize || Infinity, mostRowsRead(record));
    // Pages are named by the row they begin with. The last one holds the last rows, wherever the pages before it ended.
    const last = all ? 0 : Math.max(0, (canFetch ? known ?? Infinity : windowEnd) - size);
    // Where a local filter hides rows, the pages divide what is seen of the rows on hand, and only the first of them asks whether enough was read.
    const whole = start => loaded.length < read.length ? start > offset || Math.min(start + size, known ?? Infinity) <= readEnd : Math.min(start + size, known ?? Infinity) <= windowEnd;
    const local = start => start >= offset && start < Math.max(windowEnd, offset + 1) && (!canFetch || all || whole(start));
    const reachable = start => start >= 0 && (start === 0 || start < (canFetch ? known ?? Infinity : windowEnd)) && (local(start) || canFetch);
    // The page after one goes on behind the last row that was read, so that none is passed over.
    const after = start => start + size < windowEnd ? start + size : readEnd;
    // The page before one is as long as a page, unless it was a shorter one that led here. Behind Last Page nothing led here, and
    // large values may have left that page short: the one before it is as long then.
    const before = start => state.before?.get(start) ?? Math.max(0, start - (state.fromEnd ? Math.min(size, read.length || size) : size));
    return { loaded, offset, more, windowEnd, known, all, size, last, canFetch, local, reachable, after, before };
  }
  function goOutputPage(where) {
    const record = current(), state = record && queryPages.get(record.id);
    if (!state?.enabled || !record.result || record.result.browse || record.paging) return;
    const view = outputPageWindow(record, state, resultRows(record));
    const start = { first: 0, previous: view.before(state.start), next: view.after(state.start), last: view.last }[where];
    if (where !== 'last' && !view.reachable(start)) return;
    if (where === 'next') (state.before ??= new Map()).set(start, state.start);
    if (where === 'last') state.fromEnd = true;
    // With more rows than are on hand the last of them have to be read.
    if (!view.local(start) || where === 'last' && view.canFetch && view.more) {
      if (view.canFetch) vscode.postMessage({ type: 'fetchResultPage', id: record.id, skipRows: where === 'last' ? -view.size : start, maxRows: view.size });
      return;
    }
    state.start = start;
    render();
    keepPagingFocus();
  }
  function renderOutputPaging(record, result, rows, state) {
    const view = outputPageWindow(record, state, rows), { loaded, offset, more, windowEnd, known, size } = view;
    // Rows read from the server begin with the page that was asked for.
    if (state.offset !== offset || state.start < offset || state.start > offset && state.start >= windowEnd) state.start = offset;
    state.offset = offset;
    // While another page is read the rows of the first one are still there.
    if (!state.start && !record.paging) state.before = state.fromEnd = undefined;
    const start = view.all ? 0 : state.start, end = Math.min(windowEnd, view.all ? windowEnd : start + size);
    const paged = more || offset > 0 || !view.all && windowEnd > size;
    $('browse-pagination').hidden = false;
    document.body.dataset.paginationVisible = 'true';
    document.body.dataset.pagedQuery = String(paged);
    $('continuous-scroll-choice').hidden = true;
    outputPaging.size.textContent = (paged ? `${(start + 1).toLocaleString('en-US')}-${end.toLocaleString('en-US')}`
      : `${loaded.length.toLocaleString('en-US')} ${loaded.length === 1 ? 'row' : 'rows'}`) + ' ▾';
    outputPaging.total.textContent = paged ? 'of ' + (more ? ((state.counted || Number.isSafeInteger(record.countedRows)) && known !== undefined ? known.toLocaleString('en-US')
      : `${Math.max(offset + result.rowCount + 1, record.seenRows ?? 0).toLocaleString('en-US')}+`) : windowEnd.toLocaleString('en-US')) : '';
    // A result whose connection closed past the page has no count; a complete capture already shows all of it.
    outputPaging.total.disabled = !more || record.paging === true || known === undefined && record.canCountRows !== true;
    outputPaging.total.title = more && known === undefined && record.canCountRows !== true ? 'Count Rows is not available for this result' : 'Count Rows';
    outputPaging.size.disabled = record.paging === true;
    outputPaging.first.disabled = start === 0 || !view.reachable(0);
    $('page-previous').disabled = start === 0 || !view.reachable(view.before(start));
    $('page-next').disabled = view.all || !view.reachable(view.after(start));
    outputPaging.last.disabled = $('page-next').disabled;
    // While a page is read from the server the bar waits for it.
    if (record.paging) for (const button of [outputPaging.first, $('page-previous'), $('page-next'), outputPaging.last]) button.disabled = true;
    return new Set([...loaded.slice(Math.max(0, start - offset), Math.max(0, end - offset)), ...rows.filter(row => row.inserted)]);
  }
  function renderSortRules(sortOptions, scalar, form, blocked, select, remove) {
    const columns = sortOptions?.columns || scalar;
    const used = new Set(form.sort.map(rule => rule.column));
    const chooseColumn = (rule, column) => {
      rule.column = column.name;
      delete rule.collation;
      delete rule.jsonPath;
      delete rule.jsonType;
      delete rule.expression;
      if (column.expression) rule.expression = column.expression;
      if (column.jsonScalar && sortOptions.snapshot) {
        rule.jsonType = 'text';
        rule.jsonPath = '$';
      }
    };
    const move = (index, delta) => {
      const button = document.createElement('button'), destination = index + delta;
      button.type = 'button';
      button.textContent = delta < 0 ? '↑' : '↓';
      button.setAttribute('aria-label', 'Move sort ' + (index + 1) + (delta < 0 ? ' up' : ' down'));
      button.disabled = blocked || destination < 0 || destination >= form.sort.length;
      button.onclick = () => { form.sort.splice(destination, 0, form.sort.splice(index, 1)[0]); render(); };
      return button;
    };
    const rowFor = (rule, index) => {
      const row = document.createElement('div'), position = index + 1;
      row.className = 'browse-rule';
      const choices = columns.filter(column => column.name === rule.column || !used.has(column.name));
      const column = columns.find(item => item.name === rule.column);
      row.append(select('Sort column ' + position, choices.map(item => ({ value: item.name, label: item.name })), rule.column, value => {
        chooseColumn(rule, columns.find(item => item.name === value));
        render();
      }), select('Sort direction ' + position, [{ value: 'asc', label: 'Ascending' }, { value: 'desc', label: 'Descending' }], rule.direction, value => { rule.direction = value; }));
      if (sortOptions) {
        row.append(select('Sort NULLs ' + position, [{ value: '', label: 'Server NULL order' }, { value: 'first', label: 'NULLs first' },
          { value: 'last', label: 'NULLs last' }], rule.nulls || '', value => { if (value) rule.nulls = value; else delete rule.nulls; }));
        const collations = Object.hasOwn(sortOptions.collations, column?.charset) ? sortOptions.collations[column.charset] : [];
        if (collations.length) row.append(select('Sort collation ' + position,
          [{ value: '', label: 'Column collation' }, ...collations.map(name => ({ value: name, label: name }))], rule.collation || '',
          value => { if (value) rule.collation = value; else delete rule.collation; }));
        if (column?.jsonScalar) {
          const types = [
            ...(!sortOptions.snapshot ? [{ value: '', label: 'Document expression' }] : []),
            { value: 'integer', label: 'JSON integer' }, { value: 'boolean', label: 'JSON boolean' },
            { value: 'text', label: 'JSON UTF-8 text (binary)' }
          ];
          row.append(select('JSON sort type ' + position, types, rule.jsonType || '', value => {
            if (value) {
              rule.jsonType = value;
              rule.jsonPath ??= '$';
              delete rule.expression;
            } else chooseColumn(rule, column);
            render();
          }));
        }
        if (rule.jsonType) {
          const path = document.createElement('input');
          path.type = 'text';
          path.maxLength = 128;
          path.disabled = blocked;
          path.spellcheck = false;
          path.setAttribute('aria-label', 'JSON sort path ' + position);
          path.placeholder = '$.items[0].name';
          path.title = 'Use a single path with member names and array indexes. Missing, NULL and mismatched values sort as NULL.';
          path.value = rule.jsonPath || '';
          path.oninput = () => { rule.jsonPath = path.value; };
          row.append(path);
        } else if (!sortOptions.snapshot) {
          const expression = document.createElement('input');
          expression.type = 'text';
          expression.maxLength = 256;
          expression.disabled = blocked;
          expression.spellcheck = false;
          expression.setAttribute('aria-label', 'Sort expression ' + position);
          expression.placeholder = 'Optional sort expression';
          expression.title = 'Exact column names, arithmetic, ABS, LOWER, UPPER, TRIM, CHAR_LENGTH, JSON_TEXT or BYTE_PREFIX';
          expression.value = rule.expression || '';
          expression.oninput = () => { if (expression.value.trim()) rule.expression = expression.value; else delete rule.expression; };
          row.append(expression);
        }
      }
      row.append(move(index, -1), move(index, 1), remove('Remove sort ' + position, () => { form.sort.splice(index, 1); render(); }));
      return row;
    };
    $('sort-rules').replaceChildren(...form.sort.map(rowFor));
    $('add-sort').disabled = blocked || form.sort.length >= Math.min(columns.length, 8);
    $('add-sort').onclick = () => {
      const column = columns.find(item => !used.has(item.name));
      if (!column) return;
      const rule = { direction: 'asc' };
      chooseColumn(rule, column);
      form.sort.push(rule);
      render();
    };
  }
  const filterLabels = { eq: 'Equals', ne: 'Does not equal', lt: 'Less than', lte: 'At most', gt: 'Greater than', gte: 'At least',
    contains: 'Contains text', notContains: 'Does not contain text', startsWith: 'Starts with', endsWith: 'Ends with', isNull: 'Is NULL', isNotNull: 'Is not NULL' };
  function filterOperators(column) {
    return ['json', 'binary', 'unsupported'].includes(column?.kind) ? ['isNull', 'isNotNull'] :
      ['eq', 'ne', 'lt', 'lte', 'gt', 'gte', ...(column?.kind === 'text' ? ['contains', 'notContains', 'startsWith', 'endsWith'] : []), 'isNull', 'isNotNull'];
  }
  function filterInput(filters) {
    return filters.map(rule => rule.logic ? { logic: rule.logic, filters: filterInput(rule.filters) } : {
      column: rule.column, operator: rule.operator,
      ...(['isNull', 'isNotNull'].includes(rule.operator) ? {} : { value: rule.value || { kind: 'value', text: '' } })
    });
  }
  function renderFilterRules(record, form, scalar, blocked, select, remove) {
    const columns = record.result.edit.columns;
    const columnChoices = columns.map(column => ({ value: column.name, label: column.name }));
    const first = scalar[0] || columns[0];
    let leaves = 0, groups = 0;
    const count = rules => rules.forEach(rule => {
      if (rule.logic) { groups++; count(rule.filters); }
      else leaves++;
    });
    count(form.filters);
    const disabledAdd = blocked || !first || leaves >= 20;
    const canAdd = rules => !disabledAdd && rules.length < 20;
    const blank = () => ({ column: first.name, operator: filterOperators(first)[0], value: { kind: 'value', text: '' } });
    const add = (rules, isGroup) => {
      rules.push(isGroup ? { logic: 'or', filters: [blank()] } : blank());
      render();
    };
    const addButton = (text, label, rules, isGroup, depth) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = text;
      button.setAttribute('aria-label', label);
      button.disabled = !canAdd(rules) || (isGroup && (depth >= 3 || groups >= 20));
      button.onclick = () => add(rules, isGroup);
      return button;
    };
    function renderRules(rules, depth, prefix = '') {
      return rules.map((rule, index) => {
        const position = prefix + (index + 1);
        const discard = remove(rule.logic ? 'Remove filter group ' + position : 'Remove filter ' + position,
          () => { rules.splice(index, 1); render(); });
        discard.disabled = blocked || (depth > 0 && rules.length === 1);
        if (rule.logic) {
          const section = document.createElement('fieldset'), title = document.createElement('legend');
          section.className = 'browse-group';
          title.textContent = 'Group ' + position;
          const header = document.createElement('div');
          header.className = 'browse-actions';
          header.append(select('Filter group ' + position + ' mode', [
            { value: 'and', label: 'All match (AND)' }, { value: 'or', label: 'Any match (OR)' }
          ], rule.logic, value => { rule.logic = value; }), discard);
          section.append(title, header, ...renderRules(rule.filters, depth + 1, position + '.'),
            addButton('Add Filter', 'Add filter in group ' + position, rule.filters, false, depth + 1),
            addButton('Add Group', 'Add group in group ' + position, rule.filters, true, depth + 1));
          return section;
        }
        const row = document.createElement('div');
        row.className = 'browse-rule';
        const column = columns.find(column => column.name === rule.column);
        row.append(select('Filter column ' + position, columnChoices, rule.column, value => {
          rule.column = value;
          const operators = filterOperators(columns.find(column => column.name === value));
          if (!operators.includes(rule.operator)) rule.operator = operators[0];
          render();
        }), select('Filter operator ' + position, filterOperators(column).map(value => ({ value, label: filterLabels[value] })),
          rule.operator, value => { rule.operator = value; render(); }));
        const input = document.createElement('input');
        input.type = 'text';
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.setAttribute('aria-label', 'Filter value ' + position);
        input.placeholder = column?.type || 'Value';
        input.value = rule.value?.text || '';
        input.disabled = blocked || ['isNull', 'isNotNull'].includes(rule.operator);
        input.oninput = () => { rule.value = { kind: 'value', text: input.value }; };
        row.append(input, discard);
        return row;
      });
    }
    $('filter-rules').replaceChildren(...renderRules(form.filters, 0));
    $('add-filter').disabled = !canAdd(form.filters);
    $('add-filter-group').disabled = !canAdd(form.filters) || groups >= 20;
    $('add-filter').onclick = () => add(form.filters, false);
    $('add-filter-group').onclick = () => add(form.filters, true);
    const search = $('browse-search-column'), input = $('browse-search-text'), button = $('browse-search-add');
    $('column-search').hidden = !scalar.length;
    if (!scalar.length) return;
    const column = scalar.find(item => item.name === form.searchColumn) || scalar[0];
    options(search, scalar.map(item => ({ value: item.name, label: item.name })), column.name);
    search.disabled = input.disabled = !canAdd(form.filters);
    const operator = column.kind === 'text' ? 'contains' : 'eq';
    input.placeholder = filterLabels[operator] + ' · ' + column.type;
    input.value = form.search;
    button.disabled = !canAdd(form.filters) || !form.search;
    search.onchange = () => { form.searchColumn = search.value; render(); };
    input.oninput = () => { form.search = input.value; button.disabled = !canAdd(form.filters) || !form.search; };
    button.onclick = () => {
      form.filters.push({ column: column.name, operator, value: { kind: 'value', text: form.search } });
      form.search = '';
      render();
    };
  }
  function renderFilterPresets(record, form, blocked) {
    const presets = record.filterPresets;
    $('filter-presets').hidden = !presets;
    if (!presets) return;
    const select = $('saved-filter'), current = presets.find(item => item.name === form.selectedFilter);
    options(select, [{ value: '', label: 'Choose a saved filter' }, ...presets.map(item => ({
      value: item.name, label: item.name + (item.applicable ? '' : ' (columns changed)')
    }))], current?.name || '');
    select.disabled = blocked;
    select.onchange = () => { form.selectedFilter = select.value; render(); };
    $('load-filter').disabled = blocked || !current?.applicable;
    $('load-filter').onclick = () => { form.filters = structuredClone(current.filters); render(); };
    $('remove-filter').disabled = blocked || !current;
    $('remove-filter').onclick = () => send('removeFilterPreset', { name: current.name, modelId: form.modelId });
    const saved = record.result.browse.filters || [];
    $('save-filter').disabled = blocked || !saved.length;
    $('save-filter').onclick = () => send('saveFilterPreset', { name: current?.name, modelId: form.modelId });
  }
  function renderSortPresets(record, form, blocked) {
    const presets = record.sortPresets;
    $('sort-presets').hidden = !presets;
    if (!presets) return;
    const select = $('saved-sort'), preset = presets.find(item => item.name === form.selectedSort);
    options(select, [{ value: '', label: 'Choose a saved sort' }, ...presets.map(item => ({
      value: item.name, label: item.name + (item.applicable ? '' : ' (metadata changed)')
    }))], preset?.name || '');
    select.disabled = blocked;
    select.onchange = () => { form.selectedSort = select.value; render(); };
    $('load-sort').disabled = blocked || !preset?.applicable;
    $('load-sort').onclick = () => { form.sort = structuredClone(preset.sort); render(); };
    $('remove-sort').disabled = blocked || !preset;
    $('remove-sort').onclick = () => send('removeSortPreset', { name: preset.name, modelId: form.modelId });
    $('save-sort').disabled = blocked || !record.result.browse.sort?.length;
    $('save-sort').onclick = () => send('saveSortPreset', { name: preset?.name, modelId: form.modelId });
  }
  function renderTools(record, result) {
    const model = result.edit, item = draft(record), session = record.sessionState || result.state;
    const direct = directEditing(record);
    gridWritable = false;
    const wrong = Boolean(model && wrongCells(record)), review = wrong ? wrongPreview === record.id && { reviewId: 'wrong values', text: wrongValueList(record) } : record.review;
    if (!wrong) wrongPreview = undefined;
    $('edit-tools').hidden = !model; $('edit-status').hidden = !model; $('review-panel').hidden = !model || !review;
    for (const id of ['edit-tools', 'edit-status']) $(id).classList.toggle('direct-editing', direct);
    renderGridError(record);
    if (!model) { $('reload').disabled = !record.externalTable && !(record.canReload && !record.paging); return; }
    const cellOpen = editingCell?.id === record.id;
    const unavailableDraft = record.localDraftUnavailable && record.hasDraft && count(item) === 0;
    const blocked = Boolean(holdsCells(record) || item.pendingRequestId || record.editExpired || session?.needsReconnect || session?.outcomeUnknown || unavailableDraft || record.draftRecoveryPending);
    const enabled = model.canEdit && !record.readOnly && !blocked;
    const dirty = count(item) > 0 || wrong;
    $('enable-edit').hidden = !record.readOnly;
    $('enable-edit').disabled = blocked || !model.canEdit;
    $('restore-browsing').hidden = record.readOnly;
    $('restore-browsing').disabled = blocked || dirty || cellOpen;
    $('transaction-mode-label').hidden = $('transaction-mode').hidden = direct || !centralTable && record.readOnly;
    gridWritable = Boolean(enabled && !cellOpen);
    $('transaction-mode').value = session?.autocommit === false ? 'manual' : 'auto';
    $('transaction-mode').disabled = !enabled || dirty || Boolean(record.review) || cellOpen;
    $('transaction-mode').title = session?.inTransaction
      ? 'Changing mode asks to roll back this session\'s active transaction.'
      : 'Choose automatic commit on Submit or manual Commit and Roll Back.';
    // The connection counts the rows first, and a Submit would do nothing meanwhile.
    $('submit-changes').disabled = !enabled || !dirty || wrong || cellOpen || Boolean(record.paging);
    $('submit-commit').hidden = session?.autocommit !== false;
    $('submit-commit').disabled = !enabled || cellOpen || wrong || Boolean(record.paging) || (!dirty && !session?.inTransaction);
    $('commit').hidden = $('rollback').hidden = session?.autocommit !== false;
    $('revert-selected').disabled = !enabled || !dirty || cellOpen;
    $('revert-selected').title = 'Revert selected cells or row; use Discard Draft to revert all local edits.';
    $('add-row').disabled = !enabled || cellOpen || model.insertable === false || count(item) >= 500;
    $('add-row').title = model.insertable === false ? 'A required column cannot be inserted safely.' : 'Stage a new row';
    $('paste-cells').disabled = !enabled || cellOpen || Boolean(record.review);
    for (const id of ['import-text','import-file','import-xlsx']) $(id).disabled = !enabled || dirty || cellOpen || model.insertable === false;
    $('import-stream').hidden = document.body.dataset.streamImport !== 'true';
    $('import-stream').disabled = !enabled || dirty || cellOpen || model.insertable === false;
    $('discard').disabled = (!dirty && !unavailableDraft && !record.draftRecoveryPending) || cellOpen || record.editBusy || Boolean(item.pendingRequestId);
    $('resume-draft').hidden = !record.draftRecoveryPending || !dirty;
    $('resume-draft').disabled = cellOpen || record.editBusy || Boolean(item.pendingRequestId);
    $('review').disabled = !enabled || !dirty || cellOpen;
    $('apply').disabled = !enabled || !record.review || wrong || cellOpen || Boolean(record.paging);
    $('commit').disabled = !enabled || dirty || !session?.inTransaction || cellOpen;
    $('rollback').disabled = !enabled || dirty || !session?.inTransaction || cellOpen;
    $('reload').disabled = blocked || dirty && !direct || cellOpen || direct && Boolean(record.paging || !record.canReload);
    if ((dirty || cellOpen) && !direct) {
      $('copy').disabled = $('export').disabled = true;
      $('copy').title = $('export').title = 'Apply or discard local drafts before copying the server result.';
    } else $('copy').title = $('export').title = 'Use all captured rows and columns, including hidden columns.';
    $('draft-count').textContent = record.draftRecoveryPending ? 'Previous tab draft pending · Resume or discard to continue' :
      unavailableDraft ? 'Draft could not be restored · Discard Draft to continue' : `${count(item)} staged row changes`;
    $('edit-status').className = record.editError || session?.outcomeUnknown ? 'error' : '';
    $('edit-status').textContent = record.draftRecoveryPending ? 'A final edit from the closed tab may still be arriving. Wait for the draft, then resume it, or explicitly discard it.' :
      unavailableDraft ? 'The last local draft exceeded the recovery limit. Discard it explicitly before editing this table again.' :
      record.editError || record.editMessage || model.reason || (record.readOnly ? 'Enable Editing to stage changes.' : 'Use Enter to edit a cell and Ctrl+Enter to submit pending changes. Preview Pending Changes shows the SQL first.');
    // A grid that is changed in place says nothing while all is well.
    if (direct && !(record.draftRecoveryPending || unavailableDraft || record.editError || record.editMessage || model.reason || session?.outcomeUnknown || session?.needsReconnect)) $('edit-status').hidden = true;
    if (session?.outcomeUnknown) $('edit-status').textContent += ' Write outcome unknown. Inspect the server before retrying.';
    if (session?.needsReconnect) $('edit-status').textContent += ' Reconnect this console explicitly; then discard drafts and reload.';
    if (review) {
      $('review-sql').textContent = review.text ?? review.statements.map((statement, index) => `${index + 1}. ${statement.sql}\nBound values: ${JSON.stringify(statement.parameters)}\n`).join('\n');
      placeReviewPanel(review);
    }
    return enabled;
  }
  /** The number a row shows: new rows count on from the last row of the page. */
  const shownRowNumber = (record, row) => row.inserted ? rowNumber(record.result, record.result.rows.length - 1 + row.number) : row.number;
  // A refused Submit stands in a red bar under the rows until it is closed or the changes go out again.
  function renderGridError(record) {
    const error = record.gridError, bar = $('grid-error');
    bar.hidden = !error;
    if (!error) return;
    $('grid-error-text').textContent = error.message;
    $('grid-error-details').hidden = !error.details;
    const first = error.focus && error.rows?.length === 1 ? failedGridRow(record, error.rows[0]) : undefined, focus = $('grid-error-focus');
    focus.hidden = !first;
    if (first) focus.textContent = 'Focus row:' + shownRowNumber(record, first);
  }
  function failedGridRow(record, { rowId, insert }) {
    return resultRows(record).find(row => insert === undefined ? !row.inserted && row.id === rowId : row.inserted && row.number === insert + 1);
  }
  function failedGridRows(record) {
    return new Map((record.gridError?.rows || []).map(item => [failedGridRow(record, item)?.id, item]));
  }
  function focusFailedGridRow() {
    const record = current(), error = record?.gridError?.rows?.[0], row = error && failedGridRow(record, error);
    if (!row) return;
    focusGridCell(gridLines.find(line => line.row.id === row.id)?.cells[1]);
  }
  function closeGridError() {
    const record = current();
    if (!record?.gridError) return;
    record.gridError = undefined;
    vscode.postMessage({ type: 'dismissGridError', id: record.id });
    render(selectedCells.get(record.id));
    if (!document.activeElement || document.activeElement === document.body) keepPagingFocus();
  }
  // A column opens as wide as its name with the marks beside it or as its longest value, up to 360 pixels, as in DataGrip. It is measured
  // once, with the first rows that arrive, so that another page does not move the columns.
  const letterWidths = new Map();
  function gridLetterWidth() {
    const style = getComputedStyle(document.body), own = document.body.dataset.gridFont === 'custom';
    const font = `${own && style.getPropertyValue('--rb-grid-font-size').trim() || '12px'} ${own && style.getPropertyValue('--rb-grid-font-family').trim() || style.getPropertyValue('--vscode-editor-font-family').trim() || 'monospace'}`;
    if (!letterWidths.has(font)) {
      const pen = document.createElement('canvas').getContext('2d');
      if (pen) pen.font = font;
      letterWidths.set(font, pen?.measureText('0').width || 7.2);
    }
    return letterWidths.get(font);
  }
  function openColumnWidths(record, layout) {
    const rows = record.result.rows ?? [];
    if (layout.defaultWidths && (layout.measured || !rows.length)) return;
    const letter = gridLetterWidth(), letters = value => { let count = 0; for (const sign of String(value).slice(0, 80)) count += sign.codePointAt(0) > 0x10ff ? 2 : 1; return count; };
    layout.defaultWidths = record.result.columns.map((name, index) => {
      const longest = record.multilinePlan ? String(rows[0]?.[index] ?? '').slice(0, 65536).split(/\r\n?|\n/u).reduce((most, line) => Math.max(most, letters(line)), 0)
        : rows.slice(0, 100).reduce((most, row) => Math.max(most, letters(formattedText(record, index, row[index]) ?? row[index] ?? '<null>')), 0);
      return Math.min(record.multilinePlan ? 600 : 360, Math.round(Math.max(letters(name) * letter + 88, longest * letter + 14)));
    });
    layout.measured = rows.length > 0;
  }
  function resultLayout(record) {
    const columns = record.result.columns;
    const signature = JSON.stringify(columns);
    let layout = layouts.get(record.id);
    const saved = savedLayouts.get(record.id);
    if (record.tableLayout) {
      const preference = JSON.stringify(record.tableLayout.columns);
      if (layout?.pendingPreference === preference) {
        layout.preference = preference;
        delete layout.pendingPreference;
      }
      if (layout?.signature !== signature || (!layout.pendingPreference && layout.preference !== preference)) {
        const previous = layout || saved;
        const indices = new Map(columns.map((column, index) => [column, index]));
        const matched = record.tableLayout.columns.filter(column => indices.has(column.name));
        const order = matched.map(column => indices.get(column.name));
        const existing = new Set(order);
        for (const index of indices.values()) if (!existing.has(index)) order.push(index);
        const hidden = new Set(matched.filter(column => column.hidden).map(column => indices.get(column.name)));
        if (hidden.size === order.length) hidden.delete(order[0]);
        layout = { signature, preference, order, hidden,
          pinned: new Set(matched.filter(column => column.pinned).map(column => indices.get(column.name))),
          widths: Object.fromEntries(matched.filter(column => column.width !== undefined).map(column => [indices.get(column.name), column.width])),
          mode: viewModes.includes(previous?.mode) ? previous.mode : 'grid', isNew: !previous,
          row: previous?.row || 0, open: previous?.open === true,
          displayTypes: validDisplayTypes(previous?.signature === signature ? previous.displayTypes : record.displayTypes, columns.length) };
        layouts.set(record.id, layout);
      }
      savedLayouts.delete(record.id);
      openColumnWidths(record, layout);
      return layout;
    }
    if (layout?.signature === signature) {
      openColumnWidths(record, layout);
      return layout;
    }
    const validIndex = index => Number.isInteger(index) && index >= 0 && index < columns.length;
    if (saved?.signature === signature && Array.isArray(saved.order) && saved.order.length === columns.length &&
        new Set(saved.order).size === columns.length && saved.order.every(validIndex)) {
      const hidden = new Set(Array.isArray(saved.hidden) ? saved.hidden.filter(validIndex) : []);
      layout = { signature, order: saved.order, hidden: hidden.size < columns.length ? hidden : new Set(),
        pinned: new Set(Array.isArray(saved.pinned) ? saved.pinned.filter(validIndex) : []),
        widths: Object.fromEntries(Object.entries(saved.widths || {}).filter(([index, width]) =>
          validIndex(Number(index)) && Number.isInteger(width) && width >= 96 && width <= 600)),
        mode: viewModes.includes(saved.mode) ? saved.mode : 'grid', row: 0, open: false,
        displayTypes: validDisplayTypes(saved.displayTypes, columns.length) };
    } else {
      layout = { signature, order: columns.map((_, index) => index), hidden: new Set(), pinned: new Set(),
        widths: {}, mode: 'grid', row: 0, open: false, isNew: true, displayTypes: validDisplayTypes(record.displayTypes, columns.length) };
    }
    savedLayouts.delete(record.id);
    openColumnWidths(record, layout);
    layouts.set(record.id, layout);
    return layout;
  }

  /** Automatically transpose tables: asked once, when the rows of a table stand there for the first time. A query result stays as it is. */
  function openTransposed(record) {
    const layout = resultLayout(record), { result } = record;
    if (!layout.isNew || record.state !== 'done' || !result.columns.length) return;
    delete layout.isNew;
    const asked = dataEditorPreferences.transposeTables;
    if (!liveTable && !centralTable || layout.mode !== 'grid') return;
    if (asked === 'always' || asked === 'oneRow' && result.rows.length === 1 && !result.truncated && !result.browse?.hasNext) layout.mode = 'transpose';
  }

  function dockedFor(record) {
    let state = dockedPanels.get(record.id);
    if (!state) {
      state = { recordOpen: false, chartOpen: false, recordTab: 'record',
        recordSettings: false, chartSettings: false, showTypes: false };
      dockedPanels.set(record.id, state);
    }
    return state;
  }

  function toggleDockedPanel(mode) {
    const record = current();
    if (!centralTable || !record?.result) return;
    const state = dockedFor(record), key = mode + 'Open';
    state[key] = resultLayout(record).mode === 'grid' ? !state[key] : true;
    resultLayout(record).mode = 'grid';
    render();
  }

  function closeDockedPanel(mode, restoreFocus = false) {
    const record = current();
    if (!centralTable || !record) return;
    dockedFor(record)[mode + 'Open'] = false;
    render();
    if (restoreFocus) {
      const button = $('table-toolbar-' + mode);
      (button?.getClientRects().length ? button : $('table-toolbar-more-toggle')).focus({ preventScroll: true });
    }
  }

  function dockedGridCell(record, row, index) {
    const model = record.result.edit || record.result.relatedRows;
    return findDataCell({ result: record.id, model: model?.modelId,
      window: record.result.browse?.window?.id, mode: 'grid', rowId: row.id,
      number: row.number, inserted: row.inserted, column: index });
  }

  function editDockedCell(record, row, index) {
    const cell = dockedGridCell(record, row, index), column = record.result.edit?.columns[index];
    if (!cell?.classList.contains('editable') || !column) return;
    openCell(record, row.id, column, localRowValue(record, row, index), row.inserted,
      cellPositions.get(cell), true);
  }

  // The numbers of cells are added up exactly, as in the original: whole digits and how many of them are decimal places.
  function decimalOf(value) {
    const match = /^([+-]?)(?=\.?\d)(\d*)\.?(\d*)(?:e([+-]?\d{1,3}))?$/i.exec(typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '');
    if (!match) return undefined;
    // Up to 15 digits an ordinary number is exact as well, and much faster.
    const digits = match[2] + match[3], places = match[3].length - Number(match[4] ?? 0);
    if (digits.length < 16 && match[4] === undefined) return { digits: match[1] === '-' ? -Number(digits) : Number(digits), places };
    const whole = BigInt(digits) * 10n ** BigInt(Math.max(0, -places));
    return { digits: match[1] === '-' ? -whole : whole, places: Math.max(0, places) };
  }
  function decimalText({ digits, places }) {
    const text = (digits < 0n ? -digits : digits).toString().padStart(places + 1, '0'), cut = text.length - places;
    const decimals = text.slice(cut).replace(/0+$/, '');
    return (digits < 0n ? '-' : '') + text.slice(0, cut) + (decimals && '.' + decimals);
  }
  // A quotient has up to 34 digits.
  function decimalShare({ digits, places }, count) {
    const more = Math.max(0, 34 - ((digits < 0n ? -digits : digits) / BigInt(count)).toString().length);
    const scaled = digits * 10n ** BigInt(more), half = BigInt(count) / 2n;
    return { digits: (scaled + (scaled < 0n ? -half : half)) / BigInt(count), places: places + more };
  }

  // The aggregates of the selected cells, as the Aggregates tab, the status bar and Copy Aggregation Result use them. Those of very many cells are
  // counted in parts, so that the page goes on: then nothing comes back yet, and `whenDone` is called when they are there.
  const AT_ONCE = 50000, COUNTING = '…';
  let counted;
  function gridAggregates(record, whenDone) {
    const choice = gridChoice(), { size } = choice;
    if (size <= AT_ONCE) { const counter = countCells(record, choice); counter.next(Infinity); return aggregatesOf(counter.found, choice); }
    if (counted?.choice !== choice) {
      const own = counted = { choice, values: undefined, waiting: new Set() }, counter = countCells(record, choice);
      const step = () => {
        if (counted !== own || gridChoice() !== choice) return;
        if (!counter.next(AT_ONCE)) { setTimeout(step); return; }
        own.values = aggregatesOf(counter.found, choice);
        for (const tell of own.waiting) tell();
      };
      setTimeout(step);
    }
    if (!counted.values && whenDone) counted.waiting.add(whenDone);
    return counted.values;
  }
  function countCells(record, { lines, columns }) {
    const found = { digits: [], places: [], values: 0, rows: 0 };
    let at = 0;
    /** Counts so many cells more; true at the end. */
    const next = cells => {
      for (let end = Math.min(lines.length, at + Math.ceil(cells / columns.length)); at < end; at++) {
        const { row } = lines[at];
        found.rows++;
        for (const index of columns) {
          const value = localRowValue(record, row, index), number = decimalOf(value);
          if (value !== null && value !== undefined) found.values++;
          if (number) { found.digits.push(number.digits); found.places.push(number.places); }
        }
      }
      return at >= lines.length;
    };
    return { found, next };
  }
  function aggregatesOf(found, { columns }) {
    const count = found.digits.length, places = found.places.reduce((most, value) => Math.max(most, value), 0), middle = Math.floor(count / 2);
    // Whole numbers of the last decimal place. As long as all of them are exact as ordinary numbers those are used.
    let digits = Float64Array.from(found.digits, (value, at) => typeof value === 'bigint' ? NaN : value * 10 ** (places - found.places[at]));
    if (digits.every(value => Math.abs(value) <= Number.MAX_SAFE_INTEGER)) digits.sort();
    else digits = found.digits.map((value, at) => BigInt(value) * 10n ** BigInt(places - found.places[at])).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
    let sum = 0n, part = 0;
    for (const value of digits) {
      if (typeof value === 'bigint') { sum += value; continue; }
      if (!Number.isSafeInteger(part + value)) { sum += BigInt(part); part = 0; }
      part += value;
    }
    sum += BigInt(part);
    const at = place => BigInt(digits[place] ?? 0);
    const one = (value, parts = 1) => count ? decimalText(parts === 1 ? { digits: value, places } : decimalShare({ digits: value, places }, parts)) : null;
    const plain = typeof digits[0] === 'number' && places < 23 ? Array.from(digits, value => value / 10 ** places) : Array.from(digits, value => Number(decimalText({ digits: BigInt(value), places })));
    const average = plain.reduce((total, value) => total + value, 0) / count;
    const spread = average ? 100 * Math.sqrt(plain.reduce((total, value) => total + (value - average) ** 2, 0) / count) / Math.abs(average) : NaN;
    return [
      ['AVG', one(sum, count)], ['COEFFICIENT_OF_VARIATION', Number.isFinite(spread) ? spread.toFixed(2) + '%' : null],
      ['COLS', String(found.rows ? columns.length : 0)], ['COUNT', String(found.values)], ['COUNT_NUMS', String(count)],
      ['MAX', one(at(count - 1))], ['MEDIAN', count % 2 ? one(at(middle)) : one(at(middle - 1) + at(middle), 2)],
      ['MIN', one(at(0))], ['ROWS', String(found.rows)], ['SUM', found.rows ? decimalText({ digits: sum, places }) : null]
    ];
  }
  const missingAggregate = 'Not enough values', aggregatorNames = ['AVG', 'COEFFICIENT_OF_VARIATION', 'COLS', 'COUNT', 'COUNT_NUMS', 'MAX', 'MEDIAN', 'MIN', 'ROWS', 'SUM'];
  let aggregator = aggregatorNames.includes(document.body.dataset.aggregator) ? document.body.dataset.aggregator : 'SUM', gridStatusTimer, gridStatusSent = 'null';

  // The status bar shows the chosen aggregate and the place of the cell while the grid has the focus.
  function reportGridStatus() {
    clearTimeout(gridStatusTimer);
    gridStatusTimer = setTimeout(() => {
      const record = current(), shown = document.hasFocus() && record?.result && resultLayout(record).mode === 'grid' && gridTabCell?.isConnected;
      // The place is the one of the first selected cell. With nothing selected there is none.
      const { lines, columns, size } = shown ? gridChoice() : NOTHING, position = shown && cellPositions.get(gridTabCell);
      let status = null;
      if (position && position.result === record?.id && position.mode === 'grid') {
        const visible = columnOrder(resultLayout(record)).filter(index => !resultLayout(record).hidden.has(index)), values = gridAggregates(record, reportGridStatus);
        status = { row: size ? shownRowNumber(record, lines[0].row) : 0, column: size ? visible.indexOf(columns[0]) + 1 : 0,
          cells: size, rows: size ? lines.length : 0, aggregator, value: values ? values.find(([name]) => name === aggregator)[1] ?? missingAggregate : COUNTING,
          all: centralTable || sideMode, copy: record.chart?.revision !== undefined && !record.hasDraft };
      }
      const text = JSON.stringify(status);
      if (text === gridStatusSent) return;
      gridStatusSent = text;
      vscode.postMessage({ type: 'gridStatus', id: record?.id, status });
    }, 40);
  }
  // A press on one of the two widgets comes back here.
  function gridStatusAction(message) {
    const record = current();
    if (!record?.result || !gridTabCell?.isConnected) return;
    if (message.action === 'goToRow') openRowPicker(record, cellPositions.get(gridTabCell));
    else if (message.action === 'copy') copyAggregationResult(record);
    else if (message.action === 'all') showAggregateView(record, cellPositions.get(gridTabCell));
    else if (aggregatorNames.includes(message.action)) { aggregator = message.action; reportGridStatus(); }
  }

  // Record, Value and Aggregates of what is selected, beside a table or a query result or under it. The panel is not
  // drawn anew when the grid is, so what is typed into it keeps the focus and the caret.
  const sideMode = !centralTable && !inEditorResult, sidePanels = new Map(), sideLeft = new Map(), sideHead = {};
  const sideSettings = { place: document.body.dataset.sidePlace === 'bottom' ? 'bottom' : 'right', off: new Set((document.body.dataset.sideOff || '').split(' ').filter(name => aggregatorNames.includes(name))) };
  let sidePanel, sideBody, sideShare = 30, sideHeight = 0, sideWrap = false, sideDrawn, sideAsked = false, sideTyped;
  if (sideMode) buildSidePanel();

  function buildSidePanel() {
    const make = (tag, attributes = {}, ...parts) => {
      const element = document.createElement(tag);
      for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
      element.append(...parts);
      return element;
    };
    const tabs = make('nav', { role: 'tablist', 'aria-label': 'Selected cells' });
    for (const [tab, label] of [['record', 'Record'], ['value', 'Value'], ['aggregates', 'Aggregates']]) {
      const button = make('button', { type: 'button', role: 'tab', id: 'side-tab-' + tab, 'aria-controls': 'side-panel-body' }, label);
      button.onclick = () => showSideTab(tab);
      tabs.append(button);
      sideHead[tab] = button;
    }
    tabs.onkeydown = event => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!step || !plainKey(event)) return;
      event.preventDefault(); event.stopPropagation();
      const names = ['record', 'value', 'aggregates'], next = names[(names.indexOf(sideFor(current()).tab) + step + 3) % 3];
      showSideTab(next);
      sideHead[next].focus();
    };
    const tool = (name, label, icon, onclick) => {
      const button = make('button', { type: 'button', id: 'side-panel-' + name, class: 'side-panel-tool', 'aria-label': label });
      toolIcon(button, icon);
      button.onclick = () => onclick(button);
      return sideHead[name] = button;
    };
    const expression = tool('expression', 'SQL Expression Mode', 'ƒx', () => toggleSideExpression()), wrap = tool('wrap', 'Toggle Soft-Wrap', '↩', () => {
      sideWrap = !sideWrap;
      renderSidePanel(current());
    });
    const options = tool('options', 'Options of the side panel', '⚙', openSideOptions), hide = tool('hide', 'Hide', '×', () => closeSidePanel());
    for (const button of [expression, wrap, hide]) button.title = button.getAttribute('aria-label');
    options.setAttribute('aria-haspopup', 'menu');
    sideHead.line = make('span', { class: 'side-panel-line' });
    const sash = make('div', { id: 'side-panel-sash' });
    sideBody = make('div', { id: 'side-panel-body', role: 'tabpanel' });
    sidePanel = make('aside', { id: 'result-side-panel', 'aria-label': 'Selected cells' }, sash,
      make('div', { id: 'side-panel-head' }, tabs, expression, wrap, sideHead.line, options, hide), sideBody);
    sidePanel.hidden = true;
    const grid = $('grid');
    gridWorkspace = make('div', { id: 'result-side-workspace' });
    grid.before(gridWorkspace);
    gridWorkspace.append(grid, sidePanel);
    sash.onpointerdown = event => {
      if (event.button) return;
      event.preventDefault();
      sash.setPointerCapture(event.pointerId);
      sash.onpointermove = move => {
        const box = gridWorkspace.getBoundingClientRect();
        if (sideSettings.place === 'bottom') sideHeight = Math.max(60, Math.min(box.height - 90, box.bottom - move.clientY));
        else sideShare = Math.max(12, Math.min(80, 100 * (box.right - move.clientX) / box.width));
        placeSidePanel();
      };
      sash.onpointerup = sash.onpointercancel = () => { sash.onpointermove = null; };
    };
    sidePanel.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.key === 'Escape' && plainKey(event)) {
        // What was typed stays; the keyboard goes back to the grid.
        event.preventDefault(); event.stopPropagation();
        focusGridAgain();
      } else if (submitShortcut(event)) {
        const button = $(event.altKey ? 'submit-commit' : 'submit-changes');
        if (button.hidden || button.disabled) return;
        event.preventDefault(); event.stopPropagation();
        if (!event.repeat) button.click();
      }
    });
  }

  // From the grid as from the panel.
  if (sideMode) gridWorkspace.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || event.defaultPrevented || event.isComposing || editingCell || !sideOpen(current())) return;
    event.preventDefault(); event.stopPropagation();
    closeSidePanel();
  });
  function focusGridAgain() {
    if (gridTabCell?.isConnected) focusGridCell(gridTabCell); else $('grid').focus({ preventScroll: true });
  }
  function sideFor(record) {
    let state = sidePanels.get(record.id);
    if (!state) {
      // A statement that is run again keeps the panel of the result it takes the place of.
      // Which one that is, is known once the rows have arrived.
      state = { open: false, tab: 'record', two: false, ...sideLeft.get(record.takesPlaceOf) };
      if (record.result || record.error) sidePanels.set(record.id, state);
    }
    return state;
  }
  function forgetSidePanels(ids) {
    for (const [id, state] of sidePanels) if (!ids.has(id)) { sideLeft.set(id, state); sidePanels.delete(id); }
    for (const id of wrongValues.keys()) if (!ids.has(id)) wrongValues.delete(id);
    while (sideLeft.size > 20) sideLeft.delete(sideLeft.keys().next().value);
  }
  // Results whose changes are reviewed first have an editor of their own; the panel only shows their values.
  const sideTakes = record => sideMode && Boolean(record?.result) && (!record.result.edit || directEditing(record) || !record.result.edit.canEdit);
  const sideOpen = record => Boolean(sideMode && record?.result && sideFor(record).open && resultLayout(record).mode === 'grid');
  function openSidePanel(record, tab, focus = true) {
    if (!sideMode || !record?.result || current()?.id !== record.id) return;
    Object.assign(sideFor(record), { open: true, tab });
    if (resultLayout(record).mode === 'grid') { renderSidePanel(record); syncOutputToolbar(); }
    else updateResultLayout(layout => { layout.mode = 'grid'; });
    if (focus) focusSidePanel(record);
  }
  function closeSidePanel() {
    const record = current();
    if (!record) return;
    Object.assign(sideFor(record), { open: false, two: false });
    renderSidePanel(record);
    syncOutputToolbar();
    focusGridAgain();
  }
  function toggleSidePanel() {
    if (sideOpen(current())) closeSidePanel(); else openSidePanel(current(), 'record');
  }
  function showSideTab(tab) {
    const record = current();
    if (record) { sideFor(record).tab = tab; renderSidePanel(record); }
  }
  function focusSidePanel(record) {
    const { tab } = sideFor(record), column = cellPositions.get(gridTabCell)?.column;
    const field = tab === 'value' ? sideBody.querySelector('textarea')
      : tab === 'record' ? sideBody.querySelector(`[data-column="${column}"] input`) : undefined;
    if (!field) return;
    field.focus({ preventScroll: true });
    if (tab === 'value') { field.select(); field.scrollTop = 0; } else field.setSelectionRange(0, 0);
    field.scrollIntoView({ block: 'nearest' });
  }
  function keepSideSettings() {
    const record = current();
    if (record) vscode.postMessage({ type: 'setSidePanel', id: record.id, place: sideSettings.place, off: [...sideSettings.off] });
    renderSidePanel(record);
  }
  function openSideOptions(anchor) {
    const record = current();
    if (!record) return;
    const state = sideFor(record), { place, off } = sideSettings;
    const rows = [['Move to ' + (place === 'bottom' ? 'Right' : 'Bottom'), { action: () => {
      sideSettings.place = place === 'bottom' ? 'right' : 'bottom';
      sideHeight = 0;
      keepSideSettings();
    } }]];
    if (state.tab === 'record') rows.push([state.two ? 'Change to One Column Layout' : 'Change to Two Column Layout', { action: () => { state.two = !state.two; renderSidePanel(record); } }]);
    if (state.tab === 'aggregates') rows.push(
      ['Enable All Aggregators', { action: () => { off.clear(); keepSideSettings(); } }],
      ['Disable All Aggregators', { action: () => { for (const name of aggregatorNames) off.add(name); keepSideSettings(); } }],
      ['#', 'Scripts'],
      ...aggregatorNames.map(name => [name, { role: 'menuitemcheckbox', checked: !off.has(name), action: () => { if (!off.delete(name)) off.add(name); keepSideSettings(); } }]),
      ['Go to Scripts Directory', { enabled: false }]);
    openToolbarMenu(anchor, 'Options of the side panel', rows);
  }

  // The panel follows the selection, drawn once for everything that happens in one turn.
  function askForSidePanel() {
    if (sideAsked || !sideOpen(current())) return;
    sideAsked = true;
    queueMicrotask(() => { if (sideAsked) renderSidePanel(current()); });
  }
  function renderSidePanel(record) {
    sideAsked = false;
    if (!sideMode) return;
    const shown = sideOpen(record) && record.result.columns.length > 0;
    sidePanel.hidden = !shown;
    document.body.dataset.sidePanelOpen = shown ? sideSettings.place : 'none';
    if (!shown) { sideDrawn = undefined; sideBody.replaceChildren(); return; }
    const state = sideFor(record), { lines, columns, size } = gridChoice();
    // The first selected row is the one of Record; Value is about the cell that was pressed last.
    const cell = !size ? undefined : state.tab === 'value' && lines.includes(lineOf(gridTabCell)) && columns.includes(gridColumnOf(gridTabCell)) ? gridTabCell : lines[0].cell(columns[0]);
    for (const tab of ['record', 'value', 'aggregates']) {
      sideHead[tab].setAttribute('aria-selected', String(tab === state.tab));
      sideHead[tab].tabIndex = tab === state.tab ? 0 : -1;
    }
    sideBody.setAttribute('aria-labelledby', 'side-tab-' + state.tab);
    sideHead.expression.hidden = sideHead.wrap.hidden = sideHead.line.hidden = state.tab !== 'value' || !cell;
    if (state.tab === 'aggregates') drawSideAggregates(record, size);
    else if (!cell) {
      if (sideDrawn !== state.tab) sideBody.replaceChildren(Object.assign(document.createElement('p'), { textContent: state.tab === 'record' ? 'Nothing to show' : 'No cell selected' }));
      sideDrawn = state.tab;
    } else if (state.tab === 'record') drawSideRecord(record, state, cell);
    else drawSideValue(record, cell);
    placeSidePanel();
  }
  function placeSidePanel() {
    const bottom = sideSettings.place === 'bottom';
    gridWorkspace.dataset.place = sideSettings.place;
    document.body.style.setProperty('--side-share', sideShare + 'vw');
    // Under the grid the panel grows to what its tab needs and keeps that height; some rows stay in sight.
    if (bottom) {
      const needed = sidePanel.querySelector('#side-panel-head').offsetHeight + (sideBody.firstElementChild?.scrollHeight ?? 0) + 14;
      sideHeight = Math.max(60, Math.min(gridWorkspace.clientHeight - 90, Math.max(sideHeight, needed)));
      document.body.style.setProperty('--side-height', sideHeight + 'px');
    }
  }

  // Every line break is one character of a field. Typing changes only what was typed over, so the other breaks stay as they were.
  const valueUnits = source => source.match(/\r\n|[^]/g) ?? [];
  const shownValue = (source, line) => valueUnits(source).map(unit => /[\r\n]/.test(unit) ? line : unit).join('');
  function typedOver(source, typed, line) {
    if (!/[\r\n]/.test(source)) return typed;
    const units = valueUnits(source), shown = shownValue(source, line), breaks = [...new Set(source.match(/\r\n|\r|\n/g))];
    let start = 0, end = 0;
    while (start < shown.length && start < typed.length && shown[start] === typed[start]) start++;
    while (end < shown.length - start && end < typed.length - start && shown.at(-1 - end) === typed.at(-1 - end)) end++;
    return units.slice(0, start).join('') + typed.slice(start, typed.length - end).replace(/\n/g, breaks.length === 1 ? breaks[0] : '\n') + units.slice(units.length - end).join('');
  }
  function sideValueOf(record, row, index) {
    const column = record.result.edit?.columns[index], wrong = row.wrong?.get(index);
    const pending = column && row.pending && Object.hasOwn(row.pending, column.name) ? row.pending[column.name] : undefined;
    if (wrong) return { text: wrong.text, wrong: wrong.message, changed: true };
    if (pending?.kind === 'default' || row.inserted && !pending) return { text: null, left: untouchedValue(column, pending), changed: Boolean(pending) };
    const value = pending ? pending.kind === 'null' ? null : pending.text : row.values[index];
    return { text: value === null || value === undefined ? null : text(value), changed: Boolean(pending), expression: pending?.kind === 'expression' };
  }
  function writeSideValue(field, record, row, cell, line) {
    const index = gridColumnOf(cell), value = sideValueOf(record, row, index), key = [record.id, wrongKey(cellPositions.get(cell))].join(), mark = JSON.stringify(value);
    // What was just typed stays as it was typed, also where the column keeps it without its spaces.
    const typed = sideTyped?.field === field && sideTyped.key === key && sideTyped.text === field.value && (sideTyped.mark ??= mark) === mark;
    const shown = value.text === null ? '' : shownValue(value.text, line);
    if (!typed && field.value !== shown) field.value = shown;
    field.readOnly = !cell.classList.contains('editable') || !directEditing(record);
    field.classList.toggle('modified', value.changed && !value.wrong);
    field.classList.toggle('wrong-value', Boolean(value.wrong));
    field.title = value.wrong ?? (isCut(record, row.index, index) ? 'Only the beginning of this value was read.' : '');
    field.sidePlace = { cell, key, value, line };
    return value;
  }
  function sideRowOf(record, cell) {
    return localSortedRows(record, resultRows(record))[Number(cell.closest('[data-result-row-index]')?.dataset.resultRowIndex)];
  }
  function typeSideValue(field) {
    const record = current(), { cell, key, value, line } = field.sidePlace;
    if (!record || !cell.isConnected || field.readOnly) return;
    sideTyped = { field, key, text: field.value };
    stageSideValue(record, cell, typedOver(value.text ?? '', field.value, line), value.expression);
  }
  /** Puts one value into a cell. One that does not fit its column stays in the cell, marked, and holds Submit back. */
  function stageSideValue(record, cell, text, expression) {
    const position = cellPositions.get(cell), column = record.result.edit?.columns[position.column];
    if (!column || !cell.classList.contains('editable') || holdsCells(record) || draft(record).pendingRequestId) { renderSidePanel(record); return; }
    const item = draft(record), { updates, inserts } = item;
    let value, message;
    if (expression) value = { kind: 'expression', text };
    else try { value = column.kind === 'binary' ? validateCellText(decodeCell(text, 'hex'), column) : typedCellValue(record, text, column); } catch (error) { message = error.message; }
    try {
      if (message) stageWrongValue(record, position, text, message); else stageCell(record, { ...position, column }, value);
    } catch (error) {
      Object.assign(item, { updates, inserts });
      record.editError = error.message;
      render();
      return;
    }
    changed(record, undefined, () => drawChangedCell(record, position));
  }
  function toggleSideExpression() {
    const record = current(), { cell, value } = sideBody.querySelector('textarea')?.sidePlace ?? {};
    if (!cell?.isConnected) return;
    stageSideValue(record, cell, value.expression ? value.text : value.text === null ? 'NULL' : value.text || "''", !value.expression);
  }
  /** A character in the panel draws the one cell and its row again, not the whole grid. */
  function drawChangedCell(record, position) {
    const cell = findDataCell(position), state = localFilterState(record);
    if (!cell || !directEditing(record) || resultLayout(record).mode !== 'grid' || state.sort.length && !sortThroughOrderBy(record) || sameTableRows(record, position.rowId, position.column).length > 1) { render(); return; }
    const enabled = renderTools(record, record.result), row = sideRowOf(record, cell), line = lineOf(cell);
    if (line) line.row = row;
    // The selection is the same one, but what it adds up to is not.
    counted = undefined;
    if (gridSheet) gridSheet.isEnabled = enabled;
    if (resultFind) resultFind.lines = undefined;
    fillGridCell(cell, record, row, position.column, enabled);
    markGridRow(cell.parentElement, record, row, failedGridRows(record));
    syncOutputToolbar();
    reportGridStatus();
    renderSidePanel(record);
  }
  // Submit Changes Immediately sends a value when its field is left, not with every character.
  function sideValueDone() {
    const record = current();
    if (record && directEditing(record)) submitCompletedCellImmediately(record, 0, draft(record).revision - 1);
  }

  function drawSideRecord(record, state, cell) {
    const layout = resultLayout(record), columns = columnOrder(layout).filter(index => !layout.hidden.has(index));
    const drawn = JSON.stringify(['record', record.id, columns.map(index => [index, record.result.columns[index]])]);
    if (sideDrawn !== drawn) {
      const list = document.createElement('div');
      list.id = 'side-panel-record';
      list.append(...columns.map(index => sideField(record, index)));
      sideBody.replaceChildren(list);
      sideDrawn = drawn;
    }
    const list = sideBody.firstElementChild, row = sideRowOf(record, cell), lead = cellPositions.get(gridTabCell)?.column;
    list.dataset.columns = state.two ? '2' : '1';
    for (const field of list.children) {
      const index = Number(field.dataset.column), own = [...cell.parentElement.cells].find(item => cellPositions.get(item)?.column === index);
      if (own && row) writeSideValue(field.querySelector('input'), record, row, own, ' ');
      field.classList.toggle('side-field-current', index === lead);
    }
  }
  function sideField(record, index) {
    const field = document.createElement('div'), label = document.createElement('label'), place = document.createElement('span'), input = document.createElement('input'), expand = document.createElement('button');
    const info = record.result.edit?.columns[index], name = record.result.columns[index];
    field.className = 'side-field';
    field.dataset.column = String(index);
    label.htmlFor = input.id = 'side-field-' + index;
    label.dataset.columnMark = info?.primaryKey ? 'primary' : info?.foreignKey ? 'foreign' : 'plain';
    label.textContent = name;
    label.title = info?.type ? `${name}: ${info.type}` : name;
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.oninput = () => typeSideValue(input);
    input.onchange = sideValueDone;
    // The grid selects the cell of the field that has the keyboard.
    input.onfocus = () => {
      const cell = input.sidePlace?.cell;
      if (!cell?.isConnected || cell === gridTabCell) return;
      clearGridRange();
      setGridTabCell(cell);
      cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    input.onkeydown = event => {
      const back = event.key === 'Tab' && event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
      if (event.isComposing || !back && !(plainKey(event) && ['Enter', 'Tab'].includes(event.key))) return;
      event.preventDefault(); event.stopPropagation();
      const fields = [...sideBody.querySelectorAll('.side-field input')], next = fields[(fields.indexOf(input) + (back ? -1 : 1) + fields.length) % fields.length];
      next.focus({ preventScroll: true });
      next.setSelectionRange(0, 0);
      next.scrollIntoView({ block: 'nearest' });
    };
    expand.type = 'button';
    expand.tabIndex = -1;
    expand.className = 'side-field-expand';
    expand.setAttribute('aria-label', `Show ${name} in Value`);
    expand.onmousedown = event => event.preventDefault();
    expand.onclick = () => { input.focus({ preventScroll: true }); openSidePanel(current(), 'value'); };
    place.append(input, expand);
    field.append(label, place);
    return field;
  }

  function drawSideValue(record, cell) {
    if (sideDrawn !== 'value of ' + record.id) {
      const editor = document.createElement('textarea');
      editor.id = 'side-panel-value';
      editor.spellcheck = false;
      editor.setAttribute('aria-label', 'Value of the selected cell');
      editor.oninput = () => typeSideValue(editor);
      editor.onchange = sideValueDone;
      sideBody.replaceChildren(editor);
      sideDrawn = 'value of ' + record.id;
    }
    const editor = sideBody.firstElementChild, value = writeSideValue(editor, record, sideRowOf(record, cell), cell, '\n');
    editor.placeholder = value.text === null ? value.left ?? '<null>' : '';
    editor.wrap = sideWrap ? 'soft' : 'off';
    sideHead.wrap.setAttribute('aria-pressed', String(sideWrap));
    sideHead.expression.setAttribute('aria-pressed', String(Boolean(value.expression)));
    sideHead.expression.disabled = editor.readOnly;
  }

  function drawSideAggregates(record, size) {
    const table = document.createElement('table');
    table.id = 'side-panel-aggregates';
    if (size) for (const [name, value] of gridAggregates(record, askForSidePanel) ?? aggregatorNames.map(name => [name, COUNTING])) {
      if (sideSettings.off.has(name)) continue;
      const row = table.insertRow(), label = row.insertCell(), result = row.insertCell();
      label.textContent = label.title = name;
      result.textContent = result.title = value ?? missingAggregate;
    }
    table.onmousedown = event => {
      table.querySelector('.side-aggregate-chosen')?.classList.remove('side-aggregate-chosen');
      event.target.closest('td')?.classList.add('side-aggregate-chosen');
    };
    table.oncontextmenu = event => {
      const cell = event.target.closest('td');
      if (!cell) return;
      event.preventDefault(); event.stopPropagation();
      openToolbarMenu(sideHead.aggregates, 'Aggregates', [['Copy', { shortcut: 'Ctrl+C', enabled: record.chart?.revision !== undefined && !record.hasDraft,
        action: () => send('copyAggregate', { revision: record.chart.revision, text: cell.textContent }) }]], { x: event.clientX, y: event.clientY });
    };
    sideBody.replaceChildren(table);
    sideDrawn = 'aggregates';
  }

  // Values that do not fit their column. They stand in their cells until they are changed or reverted and never reach a statement.
  const wrongKey = position => (position.inserted ? '+' : '') + position.rowId + '|' + position.column;
  function wrongCells(record) {
    const held = wrongValues.get(record?.id);
    if (held && held.modelId !== record.result?.edit?.modelId) { wrongValues.delete(record.id); return undefined; }
    return held?.cells.size ? held.cells : undefined;
  }
  function wrongRow(record, rowId, inserted) {
    const found = [...wrongCells(record)?.values() ?? []].filter(item => item.rowId === rowId && item.inserted === inserted);
    return found.length ? new Map(found.map(item => [item.column, item])) : undefined;
  }
  function dropWrongValues(record, rowId, inserted, column) {
    const cells = wrongCells(record);
    let dropped = false;
    for (const [key, item] of cells ?? []) {
      if (item.rowId === rowId && item.inserted === Boolean(inserted) && (column === undefined || item.column === column)) dropped = cells.delete(key) || dropped;
    }
    return dropped;
  }
  function stageWrongValue(record, position, text, message) {
    const { modelId } = record.result.edit, inserted = Boolean(position.inserted), { rowId, column } = position;
    removeGridDraftChange(draft(record), record, position, false);
    if (!wrongCells(record)) wrongValues.set(record.id, { modelId, cells: new Map() });
    wrongValues.get(record.id).cells.set(wrongKey(position), { rowId, inserted, column, text, message });
  }
  const wrongValueList = record => ['-- These values do not fit their columns:', ...[...wrongCells(record).values()].map(item => {
    const column = record.result.edit.columns[item.column];
    return `--   ${column.name} (${column.type}): ${shownValue(item.text, ' ').slice(0, 200)}`;
  })].join('\n');

  function renderDockedRecord(record, rows, columns, enabled) {
    if (!centralTable) return;
    const state = dockedFor(record), layout = resultLayout(record);
    if (enabled === undefined) enabled = state.editEnabled === true;
    else state.editEnabled = enabled;
    recordPanel.hidden = !state.recordOpen || layout.mode !== 'grid';
    document.body.dataset.recordPanelOpen = String(!recordPanel.hidden);
    if (recordPanel.hidden) return;
    rows ||= localSortedRows(record, resultRows(record));
    columns ||= columnOrder(layout).filter(index => !layout.hidden.has(index));
    const selected = gridTabCell?.isConnected ? cellPositions.get(gridTabCell) : undefined;
    const rowIndex = selected && selected.result === record.id
      ? Number(gridTabCell.closest('[data-result-row-index]')?.dataset.resultRowIndex)
      : gridLines[0]?.index ?? -1;
    const row = rows[rowIndex];
    const columnIndex = selected?.column ?? columns[0];
    for (const tab of recordPanel.querySelectorAll('[data-record-tab]')) {
      const active = tab.dataset.recordTab === state.recordTab;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    }
    $('record-panel-settings').setAttribute('aria-expanded', String(state.recordSettings));
    $('record-panel-options').hidden = !state.recordSettings;
    $('record-panel-types').checked = state.showTypes;
    const content = $('record-panel-content');
    content.replaceChildren();
    if (!row || !columns.length) {
      content.textContent = 'Select a visible row.';
      return;
    }
    if (state.recordTab === 'record') {
      const fields = document.createElement('dl');
      fields.className = 'docked-record-fields';
      for (const index of columns) {
        const name = document.createElement('dt'), value = document.createElement('dd');
        name.textContent = record.result.columns[index];
        const type = record.result.edit?.columns[index]?.type;
        if (state.showTypes && type) name.textContent += ' · ' + type;
        registerDataCell(value, record, row, index, 'record');
        presentDataCell(value, record, row, index, enabled);
        if (value.classList.contains('editable')) {
          value.ondblclick = () => editDockedCell(record, row, index);
          value.onkeydown = event => {
            if (event.target !== value || event.defaultPrevented || event.isComposing ||
                event.ctrlKey || event.altKey || event.metaKey ||
                !['Enter', 'F2'].includes(event.key)) return;
            event.preventDefault(); event.stopPropagation();
            if (!event.repeat) editDockedCell(record, row, index);
          };
          value.onpaste = null;
        }
        fields.append(name, value);
      }
      content.append(fields);
    } else if (state.recordTab === 'value') {
      const value = document.createElement('textarea');
      value.className = 'docked-record-value';
      value.setAttribute('aria-label', 'Selected cell value');
      value.readOnly = true;
      value.value = text(localRowValue(record, row, columnIndex));
      content.append(value);
      if (dockedGridCell(record, row, columnIndex)?.classList.contains('editable')) {
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.textContent = 'Edit Value';
        edit.onclick = () => editDockedCell(record, row, columnIndex);
        content.append(edit);
      }
    } else {
      const stats = gridAggregates(record, () => { if (current() === record) renderDockedRecord(record); }) ?? [];
      const list = document.createElement('dl');
      list.className = 'docked-record-aggregates';
      for (const [name, value] of stats) {
        const label = document.createElement('dt'), result = document.createElement('dd');
        label.textContent = name;
        result.textContent = value ?? missingAggregate;
        list.append(label, result);
      }
      content.append(list);
    }
  }

  function renderDockedChart(record, busy) {
    if (!centralTable) return;
    const state = dockedFor(record);
    chartPanel.hidden = !state.chartOpen || resultLayout(record).mode !== 'grid';
    document.body.dataset.chartPanelOpen = String(!chartPanel.hidden);
    if (chartPanel.hidden) return;
    chartPanelBody.replaceChildren();
    renderChart(record, busy, true);
    $('chart-tools').hidden = !state.chartSettings;
    $('chart-panel-settings').setAttribute('aria-expanded', String(state.chartSettings));
    $('chart-panel-export').disabled = $('chart-export').disabled;
  }

  // A query page read from the server keeps the result's row numbers (Next Page starts at 501).
  const rowNumber = (result, index) => (result.browse ? (result.browse.window?.firstPage ?? result.browse.page ?? 0) * (result.browse.pageSize || 0)
    : Number.isSafeInteger(result.startRow) && result.startRow > 1 ? result.startRow - 1 : 0) + index + 1;
  const columnWidth = (layout, index) => layout.widths[index] || layout.defaultWidths?.[index] || 180;
  const columnOrder = layout => [true, false].flatMap(pinned => layout.order.filter(index => layout.pinned.has(index) === pinned));

  function saveColumnLayout(record, layout, reset = false) {
    if (!record.tableLayout) return;
    const columns = reset ? [] : layout.order.map(index => ({ name: record.result.columns[index],
      hidden: layout.hidden.has(index), pinned: layout.pinned.has(index), width: layout.widths[index] }));
    layout.pendingPreference = JSON.stringify(columns);
    vscode.postMessage({ type: 'saveLayout', id: record.id, modelId: record.result.edit.modelId, columns });
  }

  function canPinColumn(layout, index) {
    if (layout.pinned.has(index)) return true;
    const visible = layout.order.filter(column => !layout.hidden.has(column));
    if (!visible.includes(index)) return true;
    const pinned = visible.filter(column => layout.pinned.has(column));
    const available = $('grid').clientWidth || document.body.clientWidth || 800;
    const numberWidth = $('grid').querySelector('th.row-number')?.getBoundingClientRect().width || 56;
    if (!pinned.length) return visible.length > 1 &&
      numberWidth + columnWidth(layout, index) <= available;
    return pinned.length + 1 < visible.length &&
      numberWidth + pinned.reduce((width, column) => width + columnWidth(layout, column), 0) +
      columnWidth(layout, index) <= available - 96;
  }

  function closeColumnMenu() {
    const menu = $('result-column-context-menu');
    menu.hidden = true;
    menu.replaceChildren();
  }

  function renderColumns(record, layout, order, visible) {
    const result = record.result, picker = columnPicker;
    const open = picker?.id === record.id && $('result-column-picker').open;
    $('result-columns').setAttribute('aria-expanded', String(Boolean(open)));
    $('result-columns').classList.toggle('has-hidden-columns', layout.hidden.size > 0);
    $('result-columns').title = layout.hidden.size ? `${layout.hidden.size} hidden columns` : 'Manage Columns';
    const list = $('result-column-list');
    list.replaceChildren();
    if (!open) return;
    const search = $('result-column-search').value.trim().toLocaleLowerCase();
    const matches = order.filter(index => result.columns[index].toLocaleLowerCase().includes(search));
    $('result-column-show-matching').disabled = !matches.length;
    $('result-column-hide-matching').disabled = !matches.length || visible.length <= 1;
    function update(action) {
      const focus = document.activeElement?.getAttribute('aria-label'), scrollTop = list.scrollTop;
      action();
      saveColumnLayout(record, layout);
      persist();
      render();
      list.scrollTop = scrollTop;
      if (focus) [...list.querySelectorAll('[aria-label]')].find(control => control.getAttribute('aria-label') === focus)?.focus({ preventScroll: true });
    }
    for (const [position, index] of order.entries()) {
      if (!matches.includes(index)) continue;
      const line = document.createElement('div'), name = result.columns[index];
      line.className = 'result-column-settings';
      line.dataset.resultColumn = String(index);
      line.setAttribute('role', 'option');
      line.setAttribute('aria-label', name);
      line.setAttribute('aria-selected', String(picker.selected === index));
      line.tabIndex = picker.selected === index ? 0 : -1;
      line.draggable = true;
      line.onfocus = () => { picker.selected = index; for (const row of list.children) row.setAttribute('aria-selected', String(row === line)); };
      line.onclick = event => { if (event.target === line || event.target === heading) line.focus(); };
      line.ondblclick = event => { if (event.target === line || event.target === heading) closeColumnPicker(true, index); };
      line.ondragstart = event => { picker.dragIndex = index; event.dataTransfer.effectAllowed = 'move'; };
      line.ondragend = () => { picker.dragIndex = undefined; };
      line.ondragover = event => {
        if (picker.dragIndex === undefined || layout.pinned.has(picker.dragIndex) !== layout.pinned.has(index)) return;
        event.preventDefault(); event.dataTransfer.dropEffect = 'move';
      };
      line.ondrop = event => {
        const from = picker.dragIndex;
        if (from === undefined || from === index || layout.pinned.has(from) !== layout.pinned.has(index)) return;
        event.preventDefault();
        update(() => {
          const source = layout.order.indexOf(from), destination = layout.order.indexOf(index);
          layout.order.splice(source, 1);
          layout.order.splice(destination, 0, from);
          picker.selected = from;
        });
      };
      line.oncontextmenu = event => {
        event.preventDefault();
        picker.selected = index;
        line.focus();
        const menu = $('result-column-context-menu');
        closeColumnMenu();
        const add = (label, enabled, action) => {
          const button = document.createElement('button');
          button.type = 'button'; button.setAttribute('role', 'menuitem');
          button.textContent = label; button.disabled = !enabled;
          button.onclick = () => { closeColumnMenu(); action(); };
          menu.append(button);
        };
        add(layout.pinned.has(index) ? 'Unpin Column' : 'Pin Column',
          layout.pinned.has(index) || canPinColumn(layout, index),
          () => update(() => { if (layout.pinned.has(index)) layout.pinned.delete(index); else layout.pinned.add(index); }));
        add('Copy Column Name', true, () => vscode.postMessage({ type: 'copyColumnInfo', id: record.id, column: index, field: 'name' }));
        add('Copy Data Type', Boolean(result.edit?.columns?.[index]?.type),
          () => vscode.postMessage({ type: 'copyColumnInfo', id: record.id, column: index, field: 'type' }));
        add('Restore Original Column Order', true, () => update(() => { layout.order = result.columns.map((_, column) => column); }));
        menu.hidden = false;
        menu.style.left = Math.max(4, Math.min(event.clientX, innerWidth - menu.offsetWidth - 4)) + 'px';
        menu.style.top = Math.max(4, Math.min(event.clientY, innerHeight - menu.offsetHeight - 4)) + 'px';
        menu.querySelector('button:not(:disabled)')?.focus();
      };
      const heading = document.createElement('strong');
      heading.textContent = name;
      heading.title = name;
      line.append(heading);
      const type = result.edit?.columns?.[index]?.type;
      if (type) { const detail = document.createElement('small'); detail.textContent = type; detail.title = type; line.append(detail); }
      for (const [label, selected] of [['Show', !layout.hidden.has(index)], ['Pin', layout.pinned.has(index)]]) {
        const container = document.createElement('label'), control = document.createElement('input');
        control.type = 'checkbox';
        control.checked = selected;
        control.disabled = label === 'Show' && selected && visible.length === 1;
        if (label === 'Pin' && !selected && !canPinColumn(layout, index)) control.disabled = true;
        control.setAttribute('aria-label', label + ' column ' + (index + 1) + ' ' + name);
        control.onchange = () => update(() => {
          const members = label === 'Show' ? layout.hidden : layout.pinned;
          const include = label === 'Show' ? !control.checked : control.checked;
          if (label === 'Pin' && include && !canPinColumn(layout, index)) return;
          if (include) members.add(index); else members.delete(index);
          picker.selected = index;
        });
        container.append(control, label);
        line.append(container);
      }
      const sizeLabel = document.createElement('label'), size = document.createElement('input');
      size.type = 'number';
      size.min = '96';
      size.max = '600';
      size.value = String(columnWidth(layout, index));
      size.setAttribute('aria-label', 'Column ' + (index + 1) + ' width in pixels');
      size.onchange = () => {
        if (!size.value || !size.checkValidity()) size.value = String(columnWidth(layout, index));
        else update(() => { layout.widths[index] = Number(size.value); });
      };
      sizeLabel.append('Width', size);
      line.append(sizeLabel);
      for (const [distance, label] of [[-1, 'Earlier'], [1, 'Later']]) {
        const button = document.createElement('button'), other = order[position + distance];
        button.textContent = label;
        button.setAttribute('aria-label', 'Move column ' + (index + 1) + ' ' + label.toLowerCase());
        button.disabled = other === undefined || layout.pinned.has(other) !== layout.pinned.has(index);
        button.onclick = () => update(() => {
          const from = layout.order.indexOf(index), to = layout.order.indexOf(other);
          [layout.order[from], layout.order[to]] = [layout.order[to], layout.order[from]];
        });
        line.append(button);
      }
      list.append(line);
    }
    if (!list.querySelector('[aria-selected="true"]')) {
      const first = list.firstElementChild;
      if (first) { picker.selected = Number(first.dataset.resultColumn); first.tabIndex = 0; first.setAttribute('aria-selected', 'true'); }
    }
  }

  // Show boolean values as Checkboxes: a true or false value, or 1 and 0 in a column typed as a boolean, is drawn as a box; the
  // words stay in the cell for find and screen readers.
  const booleanColumnType = /^(?:bool|boolean|bit(?:\(1\))?|tinyint\(1\))$/i;
  function presentBoolean(cell, record, index, value) {
    if (dataEditorPreferences.booleanDisplay !== 'checkboxes') return;
    // A query result knows its columns only by the MySQL protocol: TINYINT(1) and BIT(1) come as type 1 or 16 with length 1.
    const type = String(record.result.edit?.columns[index]?.type || ''), field = record.result.fields?.[index];
    const typed = booleanColumnType.test(type) || Boolean(field && field.length === 1 && (field.type === 1 || field.type === 16));
    const checked = typeof value === 'boolean' ? value
      : typed && [0, 1, '0', '1'].includes(value) ? Number(value) === 1 : undefined;
    if (checked === undefined) return;
    const words = document.createElement('span'), box = document.createElement('span');
    words.className = 'result-boolean-text'; words.textContent = cell.textContent;
    box.className = 'result-boolean-box'; box.dataset.checked = String(checked); box.setAttribute('aria-hidden', 'true');
    cell.replaceChildren(box, words);
    cell.classList.remove('numeric'); cell.classList.add('result-boolean');
  }
  function presentValue(cell, value) {
    const shown = value === null ? '<null>' : text(value), most = cellPositions.get(cell)?.mode === 'grid' ? gridSheet.characters : Infinity;
    cell.textContent = shown.length > most ? shown.slice(0, most) + '…' : shown;
    cell.title = cell.textContent;
    if (value === null) cell.classList.add('null');
    else if (typeof value === 'number') cell.classList.add('numeric');
  }

  function presentFormatted(cell, record, index, value) {
    const shown = formattedText(record, index, value);
    if (shown !== undefined) cell.textContent = cell.title = shown;
  }

  /** Puts the rows back into the results that came without them, because this page has them. False when it doesn't. */
  function rowsBack(records) {
    for (const { id, result } of records) {
      if (!result?.sameRows) continue;
      const had = history.find(record => record.id === id)?.result;
      if (had?.rowsNumber !== result.sameRows) return false;
      for (const name of ['rowsNumber', 'rows', 'cut', 'cutSizes']) if (had[name]) result[name] = had[name];
      const model = result.edit || result.relatedRows, ids = (had.edit || had.relatedRows)?.rowIds;
      if (model && !model.rowIds && ids) model.rowIds = ids;
    }
    return true;
  }
  const readRows = new WeakMap();
  /** The rows as they were read, and the places of their names. */
  function rowsAsRead(result) {
    let read = readRows.get(result);
    if (read) return read;
    const ids = (result.edit || result.relatedRows)?.rowIds;
    read = { rows: result.rows.map((values, index) => ({ id: ids?.[index], values, index, number: rowNumber(result, index), deleted: false, pending: undefined, inserted: false, wrong: undefined })),
      get places() { return this.found ??= new Map(this.rows.map((row, at) => [row.id, at])); } };
    readRows.set(result, read);
    return read;
  }
  function resultRows(record) {
    const model = record.result.edit, draftItem = draft(record), read = rowsAsRead(record.result), wrong = model && wrongCells(record);
    // Most results have no changes, and then every caller gets the same rows.
    if (!wrong && !draftItem.updates.size && !draftItem.deletes.size && !(model && draftItem.inserts.length)) return read.rows;
    const rows = read.rows.slice();
    for (const id of new Set([...draftItem.updates.keys(), ...draftItem.deletes, ...[...wrong?.values() ?? []].map(item => item.rowId)])) {
      const at = read.places.get(id);
      if (at !== undefined) rows[at] = { ...rows[at], deleted: draftItem.deletes.has(id), pending: draftItem.updates.get(id), wrong: model && wrongRow(record, id, false) };
    }
    if (model) for (const [index, row] of draftItem.inserts.entries()) {
      rows.push({ id: row.id, values: [], number: index + 1, pending: row.values, inserted: true, deleted: false, wrong: wrongRow(record, row.id, true) });
    }
    return rows;
  }

  const signatures = new WeakMap();
  function localFilterState(record) {
    if (!signatures.has(record.result.columns)) signatures.set(record.result.columns, JSON.stringify(record.result.columns));
    const signature = signatures.get(record.result.columns);
    let state = localFilters.get(record.id);
    if (!state || state.signature !== signature) {
      state = { signature, enabled: dataEditorPreferences.localFilterByDefault, rules: new Map(),
        sortViaOrderBy: dataEditorPreferences.sortViaOrderBy, sort: [] };
      localFilters.set(record.id, state);
    }
    return state;
  }

  function localRowValue(record, row, index) {
    const column = record.result.edit?.columns[index];
    if (row.wrong?.has(index)) return row.wrong.get(index).text;
    const pending = column && row.pending && Object.hasOwn(row.pending, column.name)
      ? row.pending[column.name] : undefined;
    if (pending?.kind === 'default' || row.inserted && !pending) return 'DEFAULT';
    return pending ? pending.kind === 'null' ? null : pending.text : row.values[index];
  }
  /** Two values of a column of numbers: by what they are worth, and what is no number behind them. */
  function byNumber(a, b, collator) {
    const left = decimalOf(a), right = decimalOf(b);
    if (!left || !right) return left ? -1 : right ? 1 : collator.compare(String(a), String(b));
    const difference = Number(a) - Number(b);
    if (difference) return difference;
    // More digits than an ordinary number holds.
    const places = Math.max(left.places, right.places), whole = ({ digits, places: own }) => BigInt(digits) * 10n ** BigInt(places - own), one = whole(left), other = whole(right);
    return one < other ? -1 : one > other ? 1 : 0;
  }
  const sortedRows = new WeakMap();
  function localSortedRows(record, rows) {
    const state = localFilterState(record);
    if (sortThroughOrderBy(record) || !state.sort.length) return rows;
    const rules = JSON.stringify(state.sort), kept = sortedRows.get(rows);
    if (kept?.rules === rules) return kept.sorted;
    const collator = new Intl.Collator(undefined, { numeric: true });
    const numbers = new Set(record.chart?.numeric);
    const sorted = rows.map((row, index) => ({ row, index })).sort((left, right) => {
      if (left.row.inserted !== right.row.inserted) return left.row.inserted ? 1 : -1;
      for (const rule of state.sort) {
        const index = sortRuleIndex(record, rule);
        if (index < 0) continue;
        const a = localRowValue(record, left.row, index), b = localRowValue(record, right.row, index);
        const difference = a === null || a === undefined ? b === null || b === undefined ? 0 : 1
          : b === null || b === undefined ? -1 : numbers.has(index) ? byNumber(a, b, collator) : collator.compare(String(a), String(b));
        if (difference) return rule.direction === 'desc' ? -difference : difference;
      }
      return left.index - right.index;
    }).map(item => item.row);
    sortedRows.set(rows, { rules, sorted });
    return sorted;
  }

  const localValueKey = value => JSON.stringify([value === null ? 'null' : typeof value, text(value)]);
  function localFilterVisible(record, row) {
    const state = localFilterState(record);
    if (!state.enabled || !state.rules.size || row.inserted || row.deleted || row.pending) return true;
    for (const [index, rule] of state.rules) {
      const value = localRowValue(record, row, index);
      const key = localValueKey(value);
      if ((rule.selected && !rule.selected.has(key)) || rule.excluded?.has(key) ||
          (rule.search && !text(value).toLocaleLowerCase().includes(rule.search.toLocaleLowerCase()))) return false;
    }
    return true;
  }

  function localFilterBlocked(record) {
    const item = draft(record), session = record.sessionState || record.result.state;
    return Boolean(editingCell || record.editBusy || item.pendingRequestId || session?.outcomeUnknown);
  }

  function closeLocalFilterPopup(restoreFocus = false) {
    const previous = localFilterPopup;
    localFilterPopup = undefined;
    $('result-local-filter-popup').hidden = true;
    $('result-local-filter-values').replaceChildren();
    if (previous?.anchor?.isConnected) previous.anchor.setAttribute('aria-expanded', 'false');
    if (restoreFocus && previous?.anchor?.isConnected) previous.anchor.focus({ preventScroll: true });
  }

  // The search and the box for all of them reach the others as well.
  const LISTED = 1000;
  function openLocalFilterPopup(record, index, anchor) {
    if (localFilterBlocked(record)) return;
    closeLocalFilterPopup();
    const state = localFilterState(record), rule = state.rules.get(index);
    const selected = new Set(rule?.selected || []), values = new Map();
    for (const row of resultRows(record)) {
      if (row.inserted) continue;
      const value = localRowValue(record, row, index), key = localValueKey(value);
      const entry = values.get(key);
      if (entry) entry.count++;
      else values.set(key, { label: text(value), count: 1 });
    }
    if (rule?.excluded) for (const key of values.keys()) if (!rule.excluded.has(key)) selected.add(key);
    const list = $('result-local-filter-values'), search = $('result-local-filter-search');
    const selectAll = $('result-local-filter-select-all');
    const visibleValues = () => [...values].filter(([, entry]) =>
      entry.label.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase()));
    const updateSelectAll = () => {
      const keys = visibleValues().map(([key]) => key);
      const count = keys.filter(key => selected.has(key)).length;
      selectAll.disabled = !keys.length;
      selectAll.checked = Boolean(keys.length && count === keys.length);
      selectAll.indeterminate = count > 0 && count < keys.length;
    };
    const applySelection = () => {
      state.enabled = true;
      if (selected.size) state.rules.set(index, { selected: new Set(selected) });
      else state.rules.delete(index);
      anchor.setAttribute('aria-pressed', String(selected.size > 0));
      const rows = localSortedRows(record, resultRows(record));
      if (current()?.id === record.id) {
        refilterGrid(record, rows);
        renderLocalFilterToolbar(record, rows, resultLayout(record));
      }
      const matches = rows.filter(row => localFilterVisible(record, row)).length;
      $('result-local-filter-summary').textContent = selected.size
        ? `Number of matches ${matches}` : 'Select a checkbox to filter rows';
      updateSelectAll();
    };
    const renderValues = () => {
      const fragment = document.createDocumentFragment(), found = visibleValues();
      for (const [key, entry] of found.slice(0, LISTED)) {
        const item = document.createElement('label'), checkbox = document.createElement('input');
        checkbox.type = 'checkbox'; checkbox.checked = selected.has(key);
        checkbox.setAttribute('aria-label', 'Include ' + entry.label);
        checkbox.onchange = () => {
          if (checkbox.checked) selected.add(key);
          else selected.delete(key);
          applySelection();
        };
        const value = document.createElement('span');
        value.className = 'result-local-filter-value';
        value.textContent = entry.label;
        const count = document.createElement('span');
        count.className = 'result-local-filter-count';
        count.textContent = String(entry.count);
        item.append(checkbox, value, count); fragment.append(item);
      }
      if (found.length > LISTED) {
        const rest = document.createElement('p');
        rest.className = 'result-local-filter-rest';
        rest.textContent = `${(found.length - LISTED).toLocaleString('en-US')} more values. Type a part of one to find it.`;
        Object.assign(rest.style, { margin: '4px 6px', color: 'var(--vscode-descriptionForeground)' });
        fragment.append(rest);
      }
      list.replaceChildren(fragment);
      updateSelectAll();
    };
    $('result-local-filter-title').textContent = `Local Filter For '${record.result.columns[index]}'`;
    search.value = '';
    search.oninput = renderValues;
    selectAll.onchange = () => {
      for (const [key] of visibleValues()) {
        if (selectAll.checked) selected.add(key);
        else selected.delete(key);
      }
      applySelection(); renderValues();
    };
    renderValues();
    $('result-local-filter-summary').textContent = selected.size
      ? `Number of matches ${resultRows(record).filter(row => localFilterVisible(record, row)).length}`
      : 'Select a checkbox to filter rows';
    const popup = $('result-local-filter-popup'), rect = anchor.getBoundingClientRect();
    localFilterPopup = { id: record.id, index, anchor };
    popup.hidden = false;
    anchor.setAttribute('aria-expanded', 'true');
    popup.style.left = Math.max(4, Math.min(rect.left, window.innerWidth - popup.offsetWidth - 4)) + 'px';
    popup.style.top = Math.max(4, Math.min(rect.top - 2, window.innerHeight - popup.offsetHeight - 4)) + 'px';
    search.focus();
  }

  function renderLocalFilterToolbar(record, rows, layout) {
    const toggle = $('result-local-filter-toggle'), status = $('result-local-filter-status');
    const grid = layout.mode === 'grid' && record.result.columns.length > 0;
    toggle.hidden = status.hidden = !grid;
    if (!grid) return;
    const state = localFilterState(record);
    toggle.disabled = !state.enabled && localFilterBlocked(record);
    toggle.setAttribute('aria-pressed', String(state.enabled));
    toggle.title = 'Filter only rows loaded in this grid; no database query is sent.';
    const visible = rows.filter(row => localFilterVisible(record, row)).length;
    status.textContent = state.enabled ? `${visible} of ${rows.length} loaded rows shown locally${count(draft(record)) ? ' · staged rows remain visible' : ''}`
      : state.rules.size ? 'Local filters paused' : '';
  }

  /** What a cell the database fills shows before Submit. */
  function untouchedValue(column, pending) {
    if (column?.autoIncrement || column?.generated) return '<generated>';
    return pending || column?.defaultValue !== null && column?.defaultValue !== undefined ? '<default>' : '<null>';
  }
  /** Whether only the beginning of a value was read: it is not written back, copied into another row or compared with in SQL. */
  const cutOf = new WeakMap(), noSizes = new Map();
  /** The values of a result that are cut, by their places, with their whole sizes where those are known. */
  function cutSizes({ cut, cutSizes: sizes }) {
    if (!cut?.length) return noSizes;
    if (!cutOf.has(cut)) cutOf.set(cut, new Map(cut.map((place, at) => [place.join(), sizes?.[at]])));
    return cutOf.get(cut);
  }
  const isCut = (record, row, column) => cutSizes(record.result).has(row + ',' + column);
  const cutMessage = name => `Only the beginning of ${name} was read, so it cannot be changed here.`;
  /** The words that a cell of the grid shows, whether it is drawn or not. */
  function shownText(record, row, index) {
    const column = record.result.edit?.columns[index], pending = column && row.pending && Object.hasOwn(row.pending, column.name) ? row.pending[column.name] : undefined;
    if (!row.wrong?.has(index) && (pending?.kind === 'default' || row.inserted && !pending)) return untouchedValue(column, pending);
    const value = localRowValue(record, row, index);
    if (value === null) return '<null>';
    const type = !pending && !row.wrong?.has(index) && !row.inserted ? columnDisplayType(record, index) : 'number';
    const shown = type !== 'number' && timestampText(value, type) || !row.wrong?.has(index) && pending?.kind !== 'expression' && formattedText(record, index, value) || text(value);
    return centralTable || record.multilinePlan ? shown : shown.replace(/\r\n|\r|\n/gu, '⏎');
  }
  function presentDataCell(cell, record, row, index, enabled) {
    const column = record.result.edit?.columns[index];
    const pending = column && row.pending && Object.hasOwn(row.pending, column.name) ? row.pending[column.name] : undefined;
    const wrong = row.wrong?.get(index);
    const value = wrong ? wrong.text : pending ? pending.kind === 'null' ? null : pending.text : row.values[index];
    const left = !wrong && (pending?.kind === 'default' || row.inserted && !pending) ? untouchedValue(column, pending) : undefined;
    presentValue(cell, left ?? value);
    if (wrong) { cell.classList.add('wrong-value'); cell.title = wrong.message; }
    if (left) cell.classList.add('null');
    // The values of a column of numbers stand at its right end, an empty one too.
    cell.classList.toggle('numeric', Boolean(record.chart?.numeric?.includes(index) || typeof value === 'number') && !(typeof value === 'string' && !Number.isFinite(Number(value))));
    if (!pending && !wrong && !row.inserted) presentBoolean(cell, record, index, value);
    const display = !pending && !wrong && !row.inserted && value !== null ? columnDisplayType(record, index) : 'number';
    const shown = display !== 'number' && timestampText(value, display);
    if (shown) {
      cell.textContent = cell.title = shown;
      cell.classList.remove('numeric');
    } else if (!wrong && left === undefined && pending?.kind !== 'expression' && !cell.classList.contains('result-boolean')) presentFormatted(cell, record, index, value);
    if (pending?.kind === 'expression') {
      cell.classList.add('sql-expression');
      cell.title = 'SQL Expression: ' + pending.text;
    }
    const storageClass = record.result.sqliteStorageClasses?.[row.number - 1]?.[index];
    if (storageClass) cell.title = 'SQLite ' + storageClass;
    if (pending) cell.classList.add('modified');
    else if (!wrong && cellPositions.get(cell)?.mode === 'grid' && clickOpens(value)) cell.classList.add('opens-link');
    // A row of the grid is one line high, so a line break is a character of its own there.
    if (!centralTable && !record.multilinePlan && cellPositions.get(cell)?.mode === 'grid' && /[\r\n]/u.test(cell.textContent)) cell.textContent = cell.textContent.replace(/\r\n|\r|\n/gu, '⏎');
    if (isCut(record, row.index, index)) {
      if (cellPositions.get(cell)?.mode === 'grid') cell.prepend(cutLabel(value, cutSizes(record.result).get(row.index + ',' + index)));
      cell.title = 'Only the beginning of this value was read.';
      if (!row.deleted) shownCellOf(cell, value, () => enabled && column?.editable ? [cutMessage(column.name)] : refusalOf(record, index, row.index));
      return;
    }
    const takes = hasTableRow(record, row.index, index);
    if ((enabled || canBeginImplicitCell(record)) &&
        column && !row.deleted && takes && (row.inserted ? column.insertable ?? column.editable : column.editable)) {
      editableCell(cell, record, row.id, column, value, row.inserted);
      if (cellPositions.get(cell)?.mode === 'grid') {
        const edits = [column.nullable && 'Control+Alt+N', !column.required && !column.autoIncrement && 'Control+Alt+D'].filter(Boolean);
        if (edits.length) cell.setAttribute('aria-keyshortcuts', [cell.getAttribute('aria-keyshortcuts'), ...edits].join(' '));
      }
    } else if (!row.deleted && !(column?.editable && record.result.edit.canEdit && takes)) shownCellOf(cell, value, () => refusalOf(record, index, row.index));
  }

  const inBytes = size => { const step = size < 1000 ? 0 : size < 1e6 ? 1 : size < 1e9 ? 2 : 3; return Math.round(size / 1000 ** step * 100) / 100 + ['B', 'kB', 'MB', 'GB'][step]; };
  /** How much of a value was read, in front of it. */
  function cutLabel(value, size) {
    const label = document.createElement('span'), shown = String(value), part = inBytes(/^0x(?:[\da-f]{2})*$/iu.test(shown) ? (shown.length - 2) / 2 : shown.length);
    label.className = 'cut-size';
    label.textContent = size ? `${part} of ${inBytes(size)}` : 'first ' + part;
    Object.assign(label.style, { padding: '0 4px', marginInlineEnd: '3px', borderRadius: '4px', color: 'var(--vscode-descriptionForeground)', background: 'color-mix(in srgb, var(--vscode-foreground) 12%, transparent)' });
    return label;
  }

  /** The keys that open a cell open this one to be read. */
  function shownCellOf(cell, value, why) {
    if (centralTable || cellPositions.get(cell)?.mode !== 'grid') return;
    const open = () => { if (!editingCell) openShownCell(cell, value, why()); };
    cell.ondblclick = event => { if (!event?.target.closest('.inline-cell-input')) open(); };
    cell.onkeydown = event => {
      if (event.target !== cell || event.isComposing || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || !isEditKey(event)) return;
      event.preventDefault(); event.stopPropagation();
      if (!event.repeat) open();
    };
  }

  const gridCellKeys = 'Shift+F10 Control+Enter Control+Alt+Shift+Enter Control+Alt+Shift+M Control+F12 Control+F Control+G Control+C Control+Q Alt+Shift+B Shift+Space' + (canOpenObjectDefinition ? ' Control+Alt+B' : '');
  /** Draws a cell of the grid, also one that stands there already; what is selected or pinned stays so. */
  function fillGridCell(cell, record, row, index, enabled) {
    cell.className = ['result-pinned', 'result-pinned-end', 'result-cell-selected', 'result-cell-range-selected'].filter(name => cell.classList.contains(name)).join(' ');
    cell.setAttribute('aria-keyshortcuts', gridCellKeys);
    const focused = focusedElement() === cell;
    presentDataCell(cell, record, row, index, enabled);
    // The value took the place of the field that had the focus.
    if (focused && focusedElement() !== cell) cell.focus({ preventScroll: true });
  }
  /** The number and the color of a row with changes. */
  function markGridRow(line, record, row, failed) {
    const direct = directEditing(record), touched = direct && Boolean(row.pending) && !row.inserted && !row.deleted && !row.wrong, number = line.cells[0];
    const label = direct ? touched ? '' : String(shownRowNumber(record, row)) : row.inserted ? '+' : String(row.number);
    if (number.firstChild?.nodeType === 3) number.firstChild.data = label; else number.prepend(label);
    line.classList.toggle('updated', touched);
    line.classList.toggle('wrong', Boolean(row.wrong));
    line.classList.toggle('failed', failed.has(row.id));
  }

  function cellPlace(record, row, column, mode) {
    const { edit, relatedRows, browse } = record.result;
    return { result: record.id, model: (edit || relatedRows)?.modelId, window: browse?.window?.id, mode, rowId: row.id, number: row.number, inserted: row.inserted, column };
  }
  const registerDataCell = (cell, record, row, column, mode) => { cellPositions.set(cell, cellPlace(record, row, column, mode)); };

  function sameCellRow(candidate, position) {
    if (!candidate || !position || candidate.result !== position.result || candidate.mode !== position.mode ||
        candidate.inserted !== position.inserted) return false;
    if (position.window && candidate.window === position.window) return candidate.number === position.number;
    if (candidate.model !== position.model || candidate.window !== position.window) return false;
    return position.rowId === undefined ? candidate.number === position.number : candidate.rowId === position.rowId;
  }

  function closeCellQuickToolbar() {
    quickCell = undefined;
    quickToolbar.hidden = true;
    quickToolbar.replaceChildren();
  }
  function positionCellQuickToolbar() {
    if (!quickCell?.isConnected || quickToolbar.hidden) return;
    const rect = quickCell.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight) { closeCellQuickToolbar(); return; }
    quickToolbar.style.left = Math.max(4, Math.min(rect.left, window.innerWidth - quickToolbar.offsetWidth - 4)) + 'px';
    quickToolbar.style.top = Math.max(4,
      Math.min(rect.bottom + 3, window.innerHeight - quickToolbar.offsetHeight - 4)) + 'px';
    const menu = quickToolbar.querySelector('.result-cell-quick-menu');
    if (menu && !menu.hidden) positionCellQuickMenu(menu);
  }
  function positionCellQuickMenu(menu) {
    menu.classList.remove('opens-up');
    menu.style.maxHeight = '';
    const toolbarRect = quickToolbar.getBoundingClientRect();
    const below = Math.max(0, window.innerHeight - toolbarRect.bottom - 8);
    const above = Math.max(0, toolbarRect.top - 8);
    const openAbove = menu.scrollHeight > below && above > below;
    menu.classList.toggle('opens-up', openAbove);
    menu.style.maxHeight = Math.max(0, openAbove ? above : below) + 'px';
  }
  /** The link in a cell, as { kind, href }. The function is that of src/cell-link.js, which the host asks again. */
  function cellLink(value, assumeHttp) {
    if (typeof value !== 'string' || value.length > 2048) return undefined;
    const text = value.trim(), isBare = assumeHttp && /^(?:www\.(?:[\p{L}\d-]+\.)+\p{L}{2,}(?=[:/?#]|$)|(?:[\p{L}\d-]+\.)+\p{L}{2,}(?=:\d+(?:[/?#]|$)|[/?]))[^\s@]*$/iu.test(text);
    try {
      const url = new URL(isBare ? 'http://' + text : text);
      if (url.username || url.password) return undefined;
      if ((url.protocol === 'https:' || url.protocol === 'http:') && url.hostname) return { kind: url.protocol.slice(0, -1), href: url.href };
      if (url.protocol === 'file:' && !url.hostname && /^\/[A-Za-z]:\//u.test(url.pathname) && !url.search && !url.hash && !/%00/iu.test(url.pathname)) return { kind: 'file', href: url.href };
    } catch { /* A plain value. */ }
    return undefined;
  }
  function selectedCellLinkKind(record, position, forToolbar = true) {
    if (!workspaceTrusted || record.hasDraft || record.review || record.editBusy || position.inserted) return;
    const result = record.result, link = cellLink(result.rows[position.number - rowNumber(result, 0)]?.[position.column], dataEditorPreferences.links.assumeHttp);
    if (link?.kind === 'file') return !forToolbar || dataEditorPreferences.quickActionOpenFile ? 'file' : undefined;
    return link && (!forToolbar || dataEditorPreferences.quickActionOpenUrl) ? 'url' : undefined;
  }
  /** Whether a click on a value opens it: the settings name the kinds of links for which it does. */
  const clickOpens = value => { const { links } = dataEditorPreferences; return typeof value === 'string' && (links.https || links.http || links.file) && Boolean(links[cellLink(value, links.assumeHttp)?.kind]); };
  $('grid').addEventListener('click', event => {
    const cell = event.target.closest?.('td.opens-link'), record = current(), position = cell && cellPositions.get(cell);
    if (!position || editingCell || event.detail > 1 || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || position.result !== record?.id || gridSelections.has(record.id) && gridChoice().size > 1) return;
    const linkKind = selectedCellLinkKind(record, position, false);
    if (linkKind) openCellQuickLink(record, position, linkKind, 'click');
  });
  function openCellQuickLink(record, position, linkKind, trigger) {
    closeCellQuickToolbar();
    vscode.postMessage({ type: 'openCellQuickLink', id: record.id, revision: record.chart.revision,
      rowNumber: position.number, column: position.column, modelId: position.model,
      rowId: position.rowId, windowId: position.window, linkKind, ...(trigger && { trigger }) });
  }
  function renderCellQuickToolbar(cell) {
    closeCellQuickToolbar();
    const record = current(), position = cellPositions.get(cell);
    if (!dataEditorPreferences.showQuickActionsPopupToolbar || !cell?.isConnected || !record?.result ||
        record.state !== 'done' || record.id !== position?.result || position.mode !== 'grid' ||
        !Number.isSafeInteger(record.chart?.revision) || editingCell) return;
    const add = (label, action) => {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = label; button.setAttribute('aria-label', label);
      button.onclick = () => { closeCellQuickToolbar(); action(); };
      quickToolbar.append(button);
    };
    const model = record.result.edit || record.result.relatedRows;
    const session = record.sessionState;
    if (dataEditorPreferences.quickActionRelatedRows && model?.modelId && position.rowId &&
        !position.inserted && record.readOnly && !record.hasDraft && !record.review && !record.editBusy &&
        !record.closing && !session?.inTransaction && !session?.needsReconnect && !session?.outcomeUnknown &&
        !draft(record).pendingRequestId) {
      add('Related Rows', () => send('openRelatedRows', { modelId: model.modelId, rowId: position.rowId }));
    }
    const linkKind = selectedCellLinkKind(record, position);
    if (linkKind) add(linkKind === 'url' ? 'Open URL' : 'Open File URI', () =>
      openCellQuickLink(record, position, linkKind));
    if (!quickToolbar.childElementCount) return;
    const more = document.createElement('button');
    more.type = 'button'; more.textContent = 'More'; more.setAttribute('aria-label', 'Quick actions options');
    more.setAttribute('aria-haspopup', 'menu'); more.setAttribute('aria-expanded', 'false');
    const menu = document.createElement('div');
    menu.className = 'result-cell-quick-menu'; menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Quick actions options'); menu.hidden = true;
    const choice = (label, action) => {
      const button = document.createElement('button'); button.type = 'button';
      button.textContent = label; button.setAttribute('role', 'menuitem');
      button.onclick = () => { closeCellQuickToolbar(); action(); };
      menu.append(button);
    };
    if (dataEditorPreferences.customizeQuickActionsPopupToolbar) choice('Customize This Toolbar', () =>
      vscode.postMessage({ type: 'openCellQuickActionsSettings', id: record.id }));
    choice('Disable This Toolbar', () => vscode.postMessage({ type: 'disableCellQuickActions', id: record.id }));
    more.onclick = () => {
      menu.hidden = !menu.hidden;
      more.setAttribute('aria-expanded', String(!menu.hidden));
      if (!menu.hidden) positionCellQuickMenu(menu);
    };
    quickToolbar.append(more, menu);
    quickCell = cell;
    quickToolbar.hidden = false;
    positionCellQuickToolbar();
  }
  function setGridTabCell(cell, showQuick = false) {
    if (gridTabCell && gridTabCell !== cell) {
      gridTabCell.tabIndex = -1;
      gridTabCell.classList.remove('result-cell-selected');
    }
    gridTabCell = cell;
    reportGridStatus();
    if (!cell) return;
    cell.tabIndex = 0;
    cell.classList.add('result-cell-selected');
    const position = cellPositions.get(cell);
    position.place = lineOf(cell)?.index;
    selectedCells.set(position.result, position);
    // The keyboard going to a cell outside of what is selected selects that cell alone.
    if (!gridSelectionHeld && position.result === current()?.id && gridSelections.has(position.result) && !cell.classList.contains('result-cell-range-selected')) clearGridRange();
    updateCellTools(cell);
    if (showQuick) renderCellQuickToolbar(cell);
    else if (quickCell && quickCell !== cell) closeCellQuickToolbar();
    const active = current();
    if (centralTable && active?.id === position.result && dockedFor(active).recordOpen)
      renderDockedRecord(active);
    askForSidePanel();
  }

  function focusGridCell(cell) {
    if (!cell?.isConnected) return;
    cell.focus({ preventScroll: true });
    showGridCell(cell);
  }
  /** Brings a cell into sight, from under the head and the pinned columns too, which stand over the others. */
  function showGridCell(cell) {
    cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const line = lineOf(cell), grid = $('grid'), head = grid.querySelector('thead th');
    if (!line || !head) return;
    const own = cell.getBoundingClientRect(), under = head.getBoundingClientRect().bottom - own.top;
    if (under > 0) grid.scrollTop -= under;
    if (cell.classList.contains('result-pinned')) return;
    const beside = ([...line.cells].findLast(item => item.classList.contains('result-pinned')) ?? line.cells[0]).getBoundingClientRect().right - own.left;
    if (beside > 0) grid.scrollLeft -= beside;
  }

  function selectGridRow(cell, lead = cell.parentElement.cells[1]) {
    selectGridCells(new Set([lineOf(cell)]), 'all', cell.parentElement.cells[cell.parentElement.cells.length - 1], lead);
  }

  function removeGridDraftChange(item, record, position, wholeRow) {
    const name = record.result.edit.columns[position.column]?.name;
    if (!name) return false;
    const wrong = dropWrongValues(record, position.rowId, position.inserted, wholeRow ? undefined : position.column);
    if (wrong && !wholeRow) return true;
    if (position.inserted) {
      const row = item.inserts.find(row => row.id === position.rowId);
      if (!row) return false;
      if (wholeRow) item.inserts = item.inserts.filter(value => value !== row);
      else {
        if (!Object.hasOwn(row.values, name)) return false;
        delete row.values[name];
      }
    } else {
      const pending = item.updates.get(position.rowId);
      if (wholeRow) {
        const deleted = item.deletes.delete(position.rowId);
        if (record.result.edit.parts) {
          for (const own of Object.keys(pending ?? {})) removeGridDraftChange(item, record, { ...position, column: record.result.edit.columns.findIndex(column => column.name === own) }, false);
          return Boolean(pending) || wrong;
        }
        if (!item.updates.delete(position.rowId) && !deleted) return wrong;
      } else {
        if (item.deletes.has(position.rowId) || !pending || !Object.hasOwn(pending, name)) return false;
        // The other rows of a join that show the same value go back with it.
        for (const rowId of sameTableRows(record, position.rowId, position.column)) {
          const values = item.updates.get(rowId);
          if (!values) continue;
          delete values[name];
          if (!Object.keys(values).length) item.updates.delete(rowId);
        }
      }
    }
    return true;
  }
  function revertGridChange(record, position) {
    if (!position || $('edit-tools').hidden || $('review').disabled) return;
    const item = draft(record), modelId = record.result.edit.modelId;
    if (position.result !== record.id || position.model !== modelId) return;
    let reverted = false;
    for (const [candidate, wholeRow] of gridRevertTargets(record, position, modelId)) {
      reverted = removeGridDraftChange(item, record, candidate, wholeRow) || reverted;
    }
    if (!reverted) return;
    if (!wholeGridRows(gridSelections.get(record.id))) clearGridRange();
    // A reverted new row disappears; the focus moves to the same column of the row now in its place, as in DataGrip.
    const rowIndex = lineAt(position)?.at ?? 0;
    changed(record, position);
    const focused = focusedElement();
    if (focused?.isConnected && focused.hasAttribute?.('data-result-cell')) return;
    focusLineCell(gridLines[Math.min(rowIndex, gridLines.length - 1)], position.column);
  }

  const stageCell = (record, place, cell) => stageCells(record, [[place, cell]]);
  /** Puts values into cells, all of them or none. */
  function stageCells(record, given) {
    const item = draft(record), columnAt = name => record.result.edit.columns.findIndex(column => column.name === name);
    let values = given;
    if (record.result.edit.parts) {
      const same = new Map();
      values = given.flatMap(([place, cell]) => sameTableRows(record, place.rowId, columnAt(place.column.name)).map(rowId => [{ ...place, rowId }, cell])).filter(([{ rowId, column }, cell]) => {
        const key = JSON.stringify([rowId, column.name]), text = JSON.stringify(cell), before = same.get(key);
        if (before !== undefined && before !== text) throw Error(`Two of these cells are the same value of ${record.result.edit.parts[column.part].table}, and they cannot be different.`);
        same.set(key, text);
        return before === undefined;
      });
    }
    const candidate = { ...item, updates: new Map(item.updates), inserts: item.inserts.map(row => ({ ...row, values: { ...row.values } })) };
    for (const [{ inserted, rowId, column }, cell] of values) {
      if (inserted) {
        const row = candidate.inserts.find(row => row.id === rowId);
        if (!row) throw Error('This draft row is no longer available. Select a row again.');
        row.values = { ...row.values, [column.name]: cell };
      } else candidate.updates.set(rowId, { ...candidate.updates.get(rowId), [column.name]: cell });
    }
    if (new TextEncoder().encode(JSON.stringify(changes(candidate))).length > 1024 * 1024) {
      throw Error('The local change set must be at most 1 MiB. Apply the current batch first.');
    }
    if (centralTable && !recoverableDraft({ ...candidate, revision: item.revision + 1 })) {
      throw Error('This change would exceed the table tab recovery limit. Submit a smaller batch first.');
    }
    item.updates = candidate.updates; item.inserts = candidate.inserts;
    if (wrongCells(record)) for (const [{ inserted, rowId, column }] of values) dropWrongValues(record, rowId, inserted, columnAt(column.name));
  }

  function stageGridValue(record, cell, position, kind) {
    if (!position || !cell.classList.contains('editable') || holdsCells(record) || record.readOnly || draft(record).pendingRequestId) return;
    const column = record.result.edit?.columns[position.column];
    if (!column || (kind === 'null' ? !column.nullable : column.required || column.autoIncrement)) return;
    const prior = draft(record), previousCount = count(prior), previousRevision = prior.revision;
    try {
      stageCell(record, { ...position, column }, { kind });
      changed(record, position);
      submitCompletedCellImmediately(record, previousCount, previousRevision);
    } catch (error) {
      record.editError = error.message;
      render(position);
    }
  }

  function openColumnPicker(record, position) {
    if (!record?.result?.columns?.length || record.state !== 'done') return;
    if (columnPicker) closeColumnPicker();
    const layout = resultLayout(record);
    const columns = columnOrder(layout);
    columnPicker = { id: record.id, position: position || cellPositions.get(gridTabCell),
      selected: position?.column ?? columns[0] };
    $('result-column-search').value = '';
    $('result-column-picker').showModal();
    renderColumns(record, layout, columns, columns.filter(index => !layout.hidden.has(index)));
    $('result-column-list').querySelector('[aria-selected="true"]')?.focus();
  }

  function closeColumnPicker(jump = false, destination) {
    const picker = columnPicker;
    if (!picker) return;
    columnPicker = undefined;
    closeColumnMenu();
    $('result-column-picker').close();
    $('result-columns').setAttribute('aria-expanded', 'false');
    const record = current();
    if (record?.id !== picker.id) return;
    const index = destination ?? picker.selected;
    if (jump && Number.isInteger(index) && index >= 0 && index < record.result.columns.length) {
      const layout = resultLayout(record);
      if (layout.hidden.delete(index)) { saveColumnLayout(record, layout); persist(); render(); }
    }
    const position = picker.position && jump ? { ...picker.position, column: index } : picker.position;
    const target = position && findDataCell(position) || gridTabCell;
    if (target) focusGridCell(target);
    else $('result-columns').focus();
  }

  function fitColumnWidths(record, layout) {
    const visible = columnOrder(layout).filter(index => !layout.hidden.has(index));
    if (!visible.length) return;
    const numberWidth = $('grid').querySelector('th.row-number')?.getBoundingClientRect().width || 56;
    const width = Math.max(96, Math.min(600,
      Math.floor((($('grid').clientWidth || document.body.clientWidth || 800) - numberWidth) / visible.length)));
    for (const index of visible) layout.widths[index] = width;
  }

  // The header's right border resizes its column by dragging and fits it to its values on a double-click, as in the
  // original grid. Widths stay within what a saved table layout accepts.
  function columnResizer(record, index, th, table) {
    const handle = document.createElement('span');
    handle.className = 'result-column-resizer';
    handle.setAttribute('aria-hidden', 'true');
    const clamp = width => Math.max(96, Math.min(600, Math.round(width)));
    const commit = width => updateResultLayout((layout, currentRecord) => {
      if (currentRecord.id !== record.id) return;
      layout.widths[index] = clamp(width);
      saveColumnLayout(currentRecord, layout);
    });
    handle.onclick = event => event.stopPropagation();
    handle.onmousedown = event => event.preventDefault();
    handle.oncontextmenu = event => event.stopPropagation();
    handle.onpointerdown = event => {
      if (event.button !== 0 || current()?.id !== record.id) return;
      event.preventDefault(); event.stopPropagation();
      handle.setPointerCapture?.(event.pointerId);
      const startX = event.clientX, startWidth = th.getBoundingClientRect().width;
      const tableWidth = table.getBoundingClientRect().width;
      let width = startWidth;
      handle.onpointermove = move => {
        width = clamp(startWidth + move.clientX - startX);
        th.style.width = width + 'px';
        table.style.width = tableWidth + width - startWidth + 'px';
      };
      handle.onpointerup = handle.onpointercancel = () => {
        handle.onpointermove = handle.onpointerup = handle.onpointercancel = null;
        if (width !== startWidth) commit(width);
      };
    };
    handle.ondblclick = event => {
      event.preventDefault(); event.stopPropagation();
      // Of many rows those are measured that stand there and the one with the most characters.
      if (gridSheet?.isWhole === false && gridLines.length) {
        let longest = gridLines[0], most = 0;
        for (const line of gridLines) { const length = shownText(record, line.row, index).length; if (length > most) { most = length; longest = line; } }
        drawLines([longest]);
      }
      const cells = [th, ...gridLines.filter(line => line.tr).map(line => line.cell(index)).filter(Boolean)];
      // A fixed-layout cell is never narrower than its column, so measure what it holds instead of the cell.
      const content = cell => {
        const style = getComputedStyle(cell);
        let width = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) +
          parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth) + 2;
        for (const node of cell.childNodes) {
          if (node === handle) continue;
          if (node.nodeType === Node.TEXT_NODE) {
            const range = document.createRange();
            range.selectNodeContents(node);
            width += range.getBoundingClientRect().width;
          } else if (node.nodeType === Node.ELEMENT_NODE && getComputedStyle(node).position !== 'absolute') {
            const nodeStyle = getComputedStyle(node);
            width += node.getBoundingClientRect().width + parseFloat(nodeStyle.marginLeft) + parseFloat(nodeStyle.marginRight);
          }
        }
        return Math.ceil(width);
      };
      commit(Math.max(...cells.map(content)));
    };
    return handle;
  }

  function closeHeaderMenu() {
    headerColumn = undefined;
    closeHeaderSubmenu();
    $('result-header-menu').hidden = true;
    $('result-header-menu').replaceChildren();
  }

  function closeHeaderSubmenu() {
    document.getElementById('result-header-submenu')?.remove();
    $('result-header-menu').querySelector('[aria-haspopup="menu"]')?.setAttribute('aria-expanded', 'false');
  }

  // Change Display Type: an integer column can show its values as UTC timestamps counted in seconds, milliseconds or
  // microseconds since 1970, as DataGrip's column header menu offers. The values themselves do not change.
  const displayTypes = [['number', 'Number'], ['seconds', 'Timestamp (Seconds)'],
    ['milliseconds', 'Timestamp (Milliseconds)'], ['microseconds', 'Timestamp (Microseconds)']];
  const timestampTypes = new Set(['seconds', 'milliseconds', 'microseconds']);
  const validDisplayTypes = (value, count) => Object.fromEntries(Object.entries(value && typeof value === 'object' ? value : {})
    .filter(([index, type]) => /^\d+$/.test(index) && Number(index) < count && timestampTypes.has(type)));
  const columnDisplayType = (record, index) =>
    record.chart?.integer?.includes(index) && resultLayout(record).displayTypes?.[index] || 'number';

  function timestampText(value, type) {
    let units;
    try { units = BigInt(value); } catch { return undefined; }
    const milliseconds = type === 'seconds' ? units * 1000n : type === 'milliseconds' ? units
      : units >= 0n ? units / 1000n : -((-units + 999n) / 1000n);
    if (milliseconds > 8640000000000000n || milliseconds < -8640000000000000n) return undefined;
    const date = new Date(Number(milliseconds)), pad = (number, width = 2) => String(number).padStart(width, '0');
    const year = date.getUTCFullYear();
    return `${year < 0 ? '-' + pad(-year, 4) : pad(year, 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
      `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}.${pad(date.getUTCMilliseconds(), 3)}`;
  }

  // Custom Number Formats and Custom Date/Time Formats. The two functions are those of src/db/grid-formats.js, which reads the patterns.
  function formattedNumber(format, value) {
    const text = Object.is(value, -0) ? '-0' : String(value);
    if (/^[+-]?inf(?:inity)?$/iu.test(text)) return (text[0] === '-' ? '-' : '') + format.infinity;
    if (/^nan$/iu.test(text)) return format.nan;
    const parts = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d{1,3}))?$/iu.exec(text);
    if (!parts || !parts[2] && !parts[3]) return undefined;
    let whole = parts[2], rest = parts[3] ?? '';
    const shift = Number(parts[4] ?? 0) + format.shift;
    if (shift > 0) { rest = rest.padEnd(shift, '0'); whole += rest.slice(0, shift); rest = rest.slice(shift); }
    if (shift < 0) { whole = whole.padStart(-shift, '0'); rest = whole.slice(shift) + rest; whole = whole.slice(0, shift); }
    whole = whole.replace(/^0+/u, '').padStart(format.least, '0');
    if (!whole && !rest) whole = '0';
    if (format.group) whole = whole.replace(new RegExp('\\B(?=(?:\\d{' + format.size + '})+$)', 'gu'), () => format.group);
    const [before, after] = parts[1] === '-' ? format.negative : format.positive;
    return before + whole + (rest ? format.decimal + rest : '') + after;
  }
  function formattedTime(format, value) {
    const parts = /^(?:(\d{4})-(\d\d)-(\d\d)(?:[ T]|$))?(?:(\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,9}))?)?)?(?: ?(Z|UTC|[+-]\d\d(?::?\d\d)?))?$/u.exec(value);
    if (!parts || !parts[1] && !parts[4]) return undefined;
    const [year, month, day, hour, minute, second] = parts.slice(1, 7).map(part => part === undefined ? undefined : Number(part));
    const date = parts[1] && new Date(Date.UTC(2000, 0, 1));
    if (date) {
      date.setUTCFullYear(year, month - 1, day);
      if (year === 0 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
    }
    if (hour > 23 || minute > 59 || second > 59) return undefined;
    const zone = parts[8] === undefined ? undefined : /^[+-]/u.test(parts[8]) ? parts[8].replace(':', '').padEnd(5, '0') : '+0000';
    const pad = (number, count) => number === undefined ? undefined : String(number).padStart(count, '0');
    const named = (names, at, count) => count > 3 ? names[at] : names[at].slice(0, 3);
    const offset = (count, zero) => zone === undefined ? undefined : zero && zone.slice(1) === '0000' ? 'Z'
      : count === 1 && zone.endsWith('00') ? zone.slice(0, 3) : count === 3 ? zone.slice(0, 3) + ':' + zone.slice(3) : zone;
    const field = {
      y: count => year === undefined ? undefined : count === 2 ? pad(year % 100, 2) : pad(year, count),
      M: count => month === undefined ? undefined : count < 3 ? pad(month, count) : named(format.months, month - 1, count),
      d: count => pad(day, count), D: count => date && pad(Math.round((date - new Date(date).setUTCMonth(0, 1)) / 86400000) + 1, count),
      E: count => date && named(format.days, date.getUTCDay(), count), G: () => date && 'AD',
      H: count => pad(hour, count), k: count => pad(hour === 0 ? 24 : hour, count), K: count => hour === undefined ? undefined : pad(hour % 12, count),
      h: count => hour === undefined ? undefined : pad(hour % 12 || 12, count), a: () => hour === undefined ? undefined : hour < 12 ? 'AM' : 'PM',
      m: count => pad(minute, count), s: count => hour === undefined ? undefined : pad(second ?? 0, count),
      S: count => hour === undefined ? undefined : (parts[7] ?? '').padEnd(9, '0').slice(0, count),
      Z: () => offset(2, false), X: count => offset(count, true), x: count => offset(count, false),
      z: () => zone === undefined ? undefined : zone.slice(1) === '0000' ? 'UTC' : 'GMT' + offset(3, false)
    };
    let result = '';
    for (const part of format.parts) {
      const shown = typeof part === 'string' ? part : field[part[0]](part[1]);
      if (shown === undefined) return undefined;
      result += shown;
    }
    return result;
  }
  const clocks = new Map();
  /** A moment that has an offset, as the clocks of a time zone show it. Everything else stays as it is. The function is that of src/db/grid-formats.js. */
  function zonedTime(value, zone) {
    const parts = /^(\d{4})-(\d\d)-(\d\d)([ T])(\d\d):(\d\d)(?::(\d\d)(\.\d{1,9})?)?( ?)(Z|UTC|([+-])(\d\d)(?::?(\d\d))?)$/u.exec(value);
    if (!parts) return value;
    const [, year, month, day, mark, hour, minute, second, rest = '', space, , sign, hours = 0, minutes = 0] = parts;
    const at = new Date(Date.UTC(2000, 0, 1)); at.setUTCFullYear(Number(year), month - 1, Number(day)); at.setUTCHours(Number(hour), minute - (sign === '-' ? -1 : 1) * (hours * 60 + Number(minutes)), Number(second ?? 0));
    if (!clocks.has(zone)) clocks.set(zone, new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', era: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'longOffset' }));
    const field = Object.fromEntries(clocks.get(zone).formatToParts(at).map(part => [part.type, part.value])), offset = /[+-]\d\d:\d\d/u.exec(field.timeZoneName)?.[0] ?? '+00:00';
    if (field.era !== 'AD') return value;
    return field.year.padStart(4, '0') + '-' + field.month + '-' + field.day + mark + field.hour + ':' + field.minute + (second === undefined ? '' : ':' + field.second) + rest + space + offset;
  }
  /** Whether the bytes of a column are shown as texts or UUIDs, because all of them are. */
  const detectedBinary = (record, index) => { const kind = record.chart?.binary?.[index]; return kind && dataEditorPreferences.detectBinary[kind] ? kind : undefined; };
  function bytesAsWords(kind, value) {
    if (typeof value !== 'string' || !/^0x(?:[\da-f]{2})*$/iu.test(value)) return undefined;
    const hex = value.slice(2).toLowerCase();
    if (kind === 'uuid') return hex.length === 32 ? hex.replace(/^(.{8})(.{4})(.{4})(.{4})/u, '$1-$2-$3-$4-') : undefined;
    try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Uint8Array.from(hex.match(/../gu) ?? [], pair => parseInt(pair, 16))); } catch { return undefined; }
  }
  /** A value as Data Editor and Viewer asks for it; undefined where it stays as it comes. What is edited, copied and exported is always the value itself. */
  function formattedText(record, index, value) {
    const { formats } = dataEditorPreferences, chart = record.chart, bytes = detectedBinary(record, index);
    if (bytes) return bytesAsWords(bytes, value);
    if (!formats || !chart || typeof value !== 'number' && typeof value !== 'string') return undefined;
    if (chart.numeric?.includes(index) || typeof value === 'number') return formats.number && formattedNumber(formats.number, value);
    const kind = chart.temporal?.[index];
    if (kind === 'datetimeZone' && formats.timeZoneName && typeof value === 'string') {
      const local = zonedTime(value, formats.timeZoneName);
      return formats.datetimeZone && formattedTime(formats.datetimeZone, local) || local;
    }
    // A DATE of Oracle has a time.
    const format = kind === 'date' && value.length > 11 ? formats.datetime : formats[kind];
    return kind && format && typeof value === 'string' ? formattedTime(format, value) : undefined;
  }

  // The column header menu of DataGrip's result grid: the same rows in the same order, shown or enabled by the same
  // conditions (a pinned column offers Unpin, hidden columns add Show All Columns, sorting enables Clear Sorting).
  function openHeaderMenu(record, index, x, y) {
    closeHeaderMenu();
    const menu = $('result-header-menu'), layout = resultLayout(record), name = record.result.columns[index];
    headerColumn = { id: record.id, index };
    // After a row runs, the focus goes back to the grid, as in the original, unless the row opened a popup or dialog.
    const back = () => {
      const active = document.activeElement;
      if (active && active !== document.body && active.isConnected && !menu.contains(active)) return;
      (gridTabCell?.isConnected ? gridTabCell : $('grid').querySelector('[data-result-cell]'))?.focus({ preventScroll: true });
    };
    const change = action => {
      if (current()?.id !== record.id) return;
      closeHeaderMenu();
      updateResultLayout((currentLayout, currentRecord) => {
        action(currentLayout, currentRecord);
        saveColumnLayout(currentRecord, currentLayout);
      });
      back();
    };
    const run = action => () => { if (current()?.id !== record.id) return; closeHeaderMenu(); action(); back(); };
    const add = (label, enabled, action, shortcut = '') => {
      const button = document.createElement('button');
      button.type = 'button'; button.setAttribute('role', 'menuitem');
      button.disabled = !enabled;
      const text = document.createElement('span');
      text.textContent = label;
      button.append(text);
      if (shortcut) {
        const keys = document.createElement('span');
        keys.className = 'result-header-menu-shortcut';
        keys.textContent = shortcut;
        button.append(keys);
      }
      button.onclick = action;
      menu.append(button);
      return button;
    };
    const separator = label => {
      const line = document.createElement('div');
      line.setAttribute('role', 'separator');
      line.className = label ? 'result-header-menu-group' : 'result-header-menu-separator';
      if (label) line.textContent = label;
      menu.append(line);
    };
    add('Copy Column Name', true, run(() => vscode.postMessage({ type: 'copyColumnInfo', id: record.id, column: index, field: 'name' })));
    add('Select Column', true, run(() => selectGridColumn(record, index)), 'Ctrl+W');
    separator();
    const visible = columnOrder(layout).filter(column => !layout.hidden.has(column));
    if (layout.pinned.has(index)) add('Unpin Column', true, () => change(layout => { layout.pinned.delete(index); }));
    else {
      add('Pin Column', canPinColumn(layout, index), () => change(layout => { layout.pinned.add(index); }));
      const until = visible.indexOf(index);
      const candidates = until < 0 ? [] : visible.slice(0, until + 1);
      const numberWidth = $('grid').querySelector('th.row-number')?.getBoundingClientRect().width || 56;
      const pinnedWidth = candidates.reduce((width, column) => width + columnWidth(layout, column), numberWidth);
      const available = $('grid').clientWidth || document.body.clientWidth || 800;
      add('Pin Columns Up to Here', candidates.length > 0 && candidates.length < visible.length &&
        pinnedWidth <= available - 96,
      () => change(layout => { for (const column of candidates) layout.pinned.add(column); }));
    }
    if (layout.pinned.size) add('Unpin All Columns', true, () => change(layout => { layout.pinned.clear(); }));
    separator();
    add('Hide Column', visible.length > 1 && visible.includes(index), () => change(layout => { layout.hidden.add(index); }));
    add('Hide Other Columns', visible.some(column => column !== index), () => change(layout => {
      for (const column of record.result.columns.keys()) if (column !== index) layout.hidden.add(column);
      layout.hidden.delete(index);
    }));
    if (layout.hidden.size) add('Show All Columns', true, () => change(layout => { layout.hidden.clear(); }));
    add('Manage Columns…', true, run(() => openColumnPicker(record, cellPositions.get(gridTabCell))), 'Ctrl+F12');
    separator();
    add('Fit Columns to Window', true, () => change((layout, currentRecord) => fitColumnWidths(currentRecord, layout)));
    add('Reset Columns Width', true, () => change(layout => { layout.widths = {}; }), 'Ctrl+Alt+Shift+Up');
    const sortable = columnSortable(record, index) && !sortBlocked(record);
    const applied = appliedSort(record), own = columnSortRule(record, index);
    separator('ORDER BY');
    add('Ascending', sortable && own?.direction !== 'asc', run(() => setColumnSort(record, index, 'asc', false)), 'Alt+Shift+Up');
    add('Descending', sortable && own?.direction !== 'desc', run(() => setColumnSort(record, index, 'desc', false)), 'Alt+Shift+Down');
    separator('Add to ORDER BY');
    const stack = sortable && !own && applied.length > 0;
    add('Ascending', stack, run(() => setColumnSort(record, index, 'asc', true)), own ? '' : 'Alt+Click');
    add('Descending', stack, run(() => setColumnSort(record, index, 'desc', true)), own ? '' : 'Alt+Double Click');
    separator();
    const filterButton = $('grid').querySelector(`th[data-result-column="${index}"] .result-local-filter-icon`);
    add('Set Local Filter', Boolean(filterButton) && !localFilterBlocked(record),
      run(() => openLocalFilterPopup(record, index, filterButton)));
    separator();
    add('Clear Sorting', sortable && Boolean(own), run(() => setColumnSort(record, index, undefined, true)), 'Ctrl+Alt+Shift+Backspace');
    separator();
    add('Set Highlighting Language…', false, () => {});
    if (record.chart?.integer?.includes(index)) {
      const parent = add('Change Display Type', true, () => openDisplayTypes(true), '›');
      parent.setAttribute('aria-haspopup', 'menu');
      parent.setAttribute('aria-expanded', 'false');
      parent.querySelector('.result-header-menu-shortcut').classList.add('result-header-menu-arrow');
      parent.addEventListener('mouseenter', () => { if (!document.getElementById('result-header-submenu')) openDisplayTypes(false); });
      for (const button of menu.querySelectorAll('button')) if (button !== parent) button.addEventListener('mouseenter', closeHeaderSubmenu);
      const openDisplayTypes = focus => {
        closeHeaderSubmenu();
        if (current()?.id !== record.id) return;
        const submenu = document.createElement('div'), chosen = columnDisplayType(record, index);
        submenu.id = 'result-header-submenu';
        submenu.setAttribute('role', 'menu');
        submenu.setAttribute('aria-label', 'Change Display Type');
        for (const [type, label] of displayTypes) {
          const item = document.createElement('button'), check = document.createElement('span'), text = document.createElement('span');
          item.type = 'button';
          item.setAttribute('role', 'menuitemradio');
          item.setAttribute('aria-checked', String(type === chosen));
          check.className = 'result-header-menu-check';
          check.textContent = type === chosen ? '✓' : '';
          text.textContent = label;
          item.append(check, text);
          // The original keeps both menus open with the check on the chosen row.
          item.onclick = () => {
            if (current()?.id !== record.id) return;
            const at = [x, y], scrolled = $('result-header-menu').scrollTop;
            updateResultLayout(layout => {
              layout.displayTypes = { ...layout.displayTypes, [index]: type };
              if (type === 'number') delete layout.displayTypes[index];
            });
            vscode.postMessage({ type: 'setDisplayType', id: record.id, column: index, displayType: type });
            openHeaderMenu(record, index, ...at);
            $('result-header-menu').scrollTop = scrolled;
            $('result-header-menu').querySelector('[aria-haspopup="menu"]')?.click();
          };
          submenu.append(item);
        }
        document.body.append(submenu);
        parent.setAttribute('aria-expanded', 'true');
        parent.scrollIntoView({ block: 'nearest' });
        const row = parent.getBoundingClientRect(), width = submenu.offsetWidth;
        let left = row.right - 2;
        if (left + width > innerWidth - 4) {
          const before = row.left - width + 2;
          left = before >= 4 ? before : Math.max(4, innerWidth - width - 4);
        }
        submenu.style.left = left + 'px';
        submenu.style.top = Math.max(4, Math.min(row.top - 4, innerHeight - submenu.offsetHeight - 4)) + 'px';
        if (focus) (submenu.querySelector('[aria-checked="true"]') || submenu.firstElementChild).focus();
      };
    }
    menu.hidden = false;
    menu.style.left = Math.max(4, Math.min(x, innerWidth - menu.offsetWidth - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(y, innerHeight - menu.offsetHeight - 4)) + 'px';
    menu.querySelector('button:not(:disabled)')?.focus();
  }

  function openRowPicker(record, position) {
    const result = record.result;
    if (!result.rows.length) return;
    rowPicker = { id: record.id, revision: record.chart?.revision, position };
    const input = $('result-row-choice');
    input.value = '';
    $('result-row-picker').showModal();
    input.focus();
  }

  function closeRowPicker(target) {
    const picker = rowPicker;
    if (!picker) return;
    rowPicker = undefined;
    $('result-row-picker').close();
    if (target) clearGridRange();
    if (current()?.id === picker.id) focusGridCell(target || findDataCell(picker.position || {}) || gridTabCell || $('grid'));
  }

  function jumpToRow(event) {
    event.preventDefault();
    const record = current(), input = $('result-row-choice');
    if (!rowPicker || record?.id !== rowPicker.id || record.chart?.revision !== rowPicker.revision) return closeRowPicker();
    const layout = resultLayout(record), visible = columnOrder(layout).filter(index => !layout.hidden.has(index));
    // "3:2" is row 3 and column 2. Either of them can be left out, and a number past the end means the last one.
    const match = /^\s*(\d+)?\s*(?::\s*(\d+)\s*)?$/.exec(input.value), first = rowNumber(record.result, 0), last = rowNumber(record.result, record.result.rows.length - 1);
    if (!match || !match[1] && !match[2] || !visible.length) return closeRowPicker();
    const column = match[2] ? visible[Math.min(Math.max(Number(match[2]), 1), visible.length) - 1] : rowPicker.position?.column ?? visible[0];
    const number = Math.min(Math.max(match[1] ? Number(match[1]) : rowPicker.position?.number ?? first, first), last), isAsked = row => !row.inserted && row.number === number, lineThere = () => gridLines.find(line => isAsked(line.row));
    const line = lineThere(), state = queryPages.get(record.id), loaded = localSortedRows(record, resultRows(record)).filter(item => localFilterVisible(record, item)).findIndex(isAsked);
    if (line || record.result.browse || !state?.enabled || loaded < 0) return closeRowPicker(line?.cell(column));
    state.page = Math.floor(loaded / state.pageSize);
    state.start = (state.offset ?? 0) + state.page * state.pageSize;
    rowPicker = undefined;
    $('result-row-picker').close();
    clearGridRange();
    render();
    focusGridCell(lineThere()?.cell(column));
  }

  function openGridFind(record, cell) {
    const input = $('result-find-input');
    if (resultFind?.id !== record.id) {
      const browse = record.result.browse;
      resultFind = { id: record.id, window: browse?.window?.id, model: record.result.edit?.modelId,
        position: cellPositions.get(cell), pageStart: browse?.window && browse.pageSize
          ? Math.floor((lineOf(cell)?.index || 0) / browse.pageSize) * browse.pageSize : 0 };
      input.value = '';
    }
    $('result-find').hidden = false;
    renderGridFind();
    input.focus();
    input.select();
  }

  function closeGridFind(restore = false) {
    const previous = resultFind;
    resultFind = undefined;
    $('result-find').hidden = true;
    $('grid').querySelector('.result-find-match')?.classList.remove('result-find-match');
    if (restore && previous) focusGridCell(findDataCell(previous.match || previous.position || {}) || gridTabCell || $('grid'));
  }

  function renderGridFind(step = 0, scroll = false) {
    if (!resultFind) return;
    const record = current(), result = record?.result;
    if (!result || record.id !== resultFind.id || resultLayout(record).mode !== 'grid' ||
        result.browse?.window?.id !== resultFind.window || result.edit?.modelId !== resultFind.model) {
      closeGridFind();
      return;
    }
    const grid = $('grid');
    grid.querySelector('.result-find-match')?.classList.remove('result-find-match');
    const needle = $('result-find-input').value.toLowerCase(), wide = gridColumns.length;
    const lines = !resultFind.window ? gridLines : gridLines.filter(line => line.index >= resultFind.pageStart && line.index < resultFind.pageStart + result.browse.pageSize);
    // The cells by their numbers, row after row. Going from one to the next asks for the same ones again.
    const isSame = resultFind.lines === gridLines && resultFind.needle === needle, matches = isSame ? resultFind.matches : [];
    if (!isSame) Object.assign(resultFind, { lines: gridLines, needle, matches });
    if (needle && !isSame) for (const line of lines) for (let at = 0; at < wide; at++) if (shownText(record, line.row, gridColumns[at]).toLowerCase().includes(needle)) matches.push(line.at * wide + at);
    const status = $('result-find-status');
    $('result-find-previous').disabled = $('result-find-next').disabled = matches.length < 2;
    if (!matches.length) {
      resultFind.match = undefined;
      status.textContent = needle ? 'No matches on this page' : '';
      return;
    }
    const found = resultFind.match && lineAt(resultFind.match), previous = found ? matches.indexOf(found.at * wide + gridColumns.indexOf(resultFind.match.column)) : -1;
    const index = previous < 0 ? (step < 0 ? matches.length - 1 : 0) : (previous + step + matches.length) % matches.length;
    const line = gridLines[Math.floor(matches[index] / wide)], column = gridColumns[matches[index] % wide], cell = line.cell(column);
    resultFind.match = { ...cellPositions.get(cell), line };
    cell.classList.add('result-find-match');
    status.textContent = `${index + 1} of ${matches.length} matches`;
    if (scroll) showGridCell(cell);
  }

  function updateCellTools(cell) {
    const busy = $('result-view').disabled;
    $('copy-cell').disabled = $('copy-row').disabled = !cell || cellPositions.get(cell).inserted || $('copy').disabled || busy;
    $('view-cell-record').disabled = !cell || busy;
    $('edit-selected-cell').hidden = !cell?.ondblclick;
    $('edit-selected-cell').disabled = busy;
    // Delete Row and Revert Selected follow the selected cell.
    if (outputToolbar && directEditing(current())) queueMicrotask(syncOutputToolbar);
  }

  // The row of the captured result that a grid cell shows. Local sorting changes the order on screen, not the result.
  function sourceRowIndex(cell) {
    const value = cell?.parentElement?.dataset.sourceRow;
    return value === undefined ? Number(cell.parentElement.dataset.resultRowIndex) : Number(value);
  }

  // Quick Documentation of the selected cells, as DataGrip 2026.3 shows it below them: one value as a block, more as a table under the
  // names of their columns, and a link to the transposed form, which lists every column of the chosen rows. Ctrl+Q again with the same
  // cells opens the Documentation tool window (docs/desktop-04460-grid-value-documentation.md). Its More button opens the rows DataGrip
  // 2026.3 lists there; only Open in Documentation Tool Window runs (docs/desktop-04470-grid-value-documentation-more.md).
  let valueDoc, valueDocKey, valueDocAt, valueDocMenu, valueDocTransposed = false, documentationOptions = { popupFirst: true, onHover: true };
  // The choices of the Documentation tool window (docs/desktop-04530-documentation-options.md); the extension tells them.
  function takeDocumentationOptions(value) {
    if (!value || typeof value !== 'object') return;
    documentationOptions = { popupFirst: value.popupFirst !== false, onHover: value.onHover !== false };
    if (Number.isFinite(value.fontSize) && value.fontSize >= 10 && value.fontSize <= 24) document.body.style.setProperty('--documentation-font-size', value.fontSize + 'px');
    for (const [name, on] of Object.entries(documentationOptions)) {
      const item = valueDocMenu?.querySelector('[data-option="' + name + '"]');
      if (item) { item.setAttribute('aria-checked', String(on)); item.firstElementChild.textContent = on ? '✓' : ''; }
    }
  }
  function closeValueDocMenu() { valueDocMenu?.remove(); valueDocMenu = undefined; }
  function closeValueDoc() { closeValueDocMenu(); valueDoc?.remove(); valueDoc = valueDocKey = valueDocAt = undefined; }
  function openValueDocMenu(button) {
    const at = valueDocAt;
    if (!at) return;
    // Where the mouse chose a row: the window of the font size opens there. The keys choose at the menu.
    const menu = document.createElement('div'), box = button.getBoundingClientRect(), place = { x: Math.round(box.left), y: Math.round(box.bottom) };
    menu.className = 'result-value-doc-menu'; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'More');
    // A mark turns at the press; the answer of the extension comes later and has the last word.
    const choose = name => {
      if (name in documentationOptions) takeDocumentationOptions({ ...documentationOptions, [name]: !documentationOptions[name] });
      at.isSized = name === 'fontSize';
      vscode.postMessage({ type: 'documentationOption', id: at.record.id, name, ...place });
    };
    const rows = [['Open in Documentation Tool Window', 'Ctrl+Q', () => { at.cell.focus({ preventScroll: true }); showValueDoc(at.record, at.cell, at.position); }],
      ['Show Documentation Popup First', '', () => choose('popupFirst'), 'popupFirst'], ['Show on Mouse Move', '', () => choose('onHover'), 'onHover'], ['Adjust Font Size…', '', () => choose('fontSize')], '-',
      ['Back', 'Ctrl+Alt+Left'], ['Forward', 'Ctrl+Alt+Right']];
    for (const row of rows) {
      if (row === '-') { menu.appendChild(document.createElement('hr')); continue; }
      const [title, key = '', run, option] = row, checked = Boolean(option) && documentationOptions[option], item = document.createElement('button');
      item.type = 'button'; item.disabled = !run; item.setAttribute('role', option ? 'menuitemcheckbox' : 'menuitem');
      if (option) { item.setAttribute('aria-checked', String(checked)); item.dataset.option = option; }
      for (const [name, text] of [['mark', checked ? '✓' : ''], ['title', title], ['key', key]]) item.appendChild(Object.assign(document.createElement('span'), { className: name, textContent: text }));
      // A press on a check mark keeps the menu open.
      if (run) item.addEventListener('click', event => { if (event.detail) Object.assign(place, { x: event.clientX, y: event.clientY }); if (!option) closeValueDocMenu(); run(); });
      menu.appendChild(item);
    }
    menu.addEventListener('pointerdown', event => event.stopPropagation());
    document.body.appendChild(menu);
    menu.style.left = Math.max(0, Math.min(box.left, window.innerWidth - menu.offsetWidth)) + 'px';
    menu.style.top = (box.bottom + menu.offsetHeight > window.innerHeight && box.top - menu.offsetHeight >= 0 ? box.top - menu.offsetHeight : box.bottom) + 'px';
    valueDocMenu = menu;
    menu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  }
  const DOCUMENTED = 500;
  function showValueDoc(record, cell, position) {
    if (!cell?.isConnected || !position || position.inserted) return;
    const own = lineOf(cell), choice = gridChoice(), isChosen = choice.lines.includes(own) && choice.columns.includes(position.column);
    const lines = isChosen ? choice.lines.filter(({ row }) => !row.inserted) : [own], columns = isChosen ? choice.columns : [position.column], isOne = lines.length * columns.length === 1;
    // It shows so many rows and says how many more there are.
    const rows = lines.slice(0, DOCUMENTED), more = lines.length - rows.length, rest = more ? `${more.toLocaleString('en-US')} more rows` : '';
    const key = JSON.stringify([record.id, lines.length, columns, rows.map(line => line.key), lines.at(-1).key]), valueOf = (line, column) => shownText(record, line.row, column);
    const regular = { head: columns.map(column => record.result.columns[column]), rows: rows.map(line => columns.map(column => valueOf(line, column))) };
    const transposed = { head: ['Column', ...rows.map((line, at) => `Value (${at + 1})`)],
      rows: gridColumns.map(column => [record.result.columns[column], ...rows.map(line => valueOf(line, column))]) };
    if (rest) { regular.rows.push(columns.map((column, at) => at ? '' : rest)); transposed.head.push(rest); for (const row of transposed.rows) row.push(''); }
    if (valueDoc && valueDocKey === key || !documentationOptions.popupFirst) {
      // The Documentation tool window shows the same cells under the range of their rows and columns, as DataGrip 2026.3 names its tab.
      let [low, high] = [Infinity, 0];
      for (const { row } of lines) { low = Math.min(low, row.number); high = Math.max(high, row.number); }
      const from = `${low}x${Math.min(...columns) + 1}`, to = `${high}x${Math.max(...columns) + 1}`;
      closeValueDoc();
      send('documentResultCell', { revision: record.chart?.revision, rowNumber: position.number, column: position.column,
        modelId: position.model, rowId: position.rowId, windowId: position.window,
        view: { range: from === to ? `[${from}]` : `[${from}..${to}]`, ...(isOne && { single: valueOf(own, position.column) }), regular, transposed,
          mode: valueDocTransposed ? 'transposed' : 'regular' } });
      return;
    }
    closeValueDoc();
    const popup = document.createElement('div'), link = document.createElement('a'), body = document.createElement('div');
    popup.className = 'result-value-doc'; popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', 'Quick Documentation');
    link.href = '#'; body.className = 'result-value-doc-body';
    const table = (head, lines) => {
      const element = document.createElement('table'), top = element.createTHead().insertRow();
      for (const text of head) top.appendChild(document.createElement('th')).textContent = text;
      const part = element.createTBody();
      for (const line of lines) { const out = part.insertRow(); for (const text of line) out.insertCell().textContent = text; }
      return element;
    };
    const fill = () => {
      link.textContent = valueDocTransposed ? 'Regular mode' : 'Transposed mode';
      if (valueDocTransposed) body.replaceChildren(table(transposed.head, transposed.rows));
      else if (isOne) body.replaceChildren(Object.assign(document.createElement('pre'), { textContent: valueOf(own, position.column) }));
      else body.replaceChildren(table(regular.head, regular.rows));
    };
    link.addEventListener('click', event => { event.preventDefault(); valueDocTransposed = !valueDocTransposed; fill(); });
    popup.addEventListener('pointerdown', event => event.stopPropagation());
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'result-value-doc-more', title: 'More', textContent: '⋮' });
    button.setAttribute('aria-label', 'More'); button.setAttribute('aria-haspopup', 'menu');
    button.addEventListener('click', () => { if (valueDocMenu) closeValueDocMenu(); else openValueDocMenu(button); });
    fill(); popup.append(link, body, button); document.body.appendChild(popup);
    const boxes = lines.filter(line => line.tr).flatMap(line => columns.map(column => line.cell(column).getBoundingClientRect())), left = Math.min(...boxes.map(box => box.left));
    const top = Math.min(...boxes.map(box => box.top)), bottom = Math.max(...boxes.map(box => box.bottom)), height = popup.offsetHeight;
    popup.style.left = Math.max(0, Math.min(left, window.innerWidth - popup.offsetWidth)) + 'px';
    popup.style.top = (bottom + height > window.innerHeight && top - height >= 0 ? top - height : bottom) + 'px';
    valueDoc = popup; valueDocKey = key; valueDocAt = { record, cell, position };
  }
  document.addEventListener('pointerdown', event => {
    if (valueDocMenu && !valueDocMenu.contains(event.target)) closeValueDocMenu();
    if (valueDoc && !valueDoc.contains(event.target) && !valueDocMenu?.contains(event.target)) closeValueDoc();
  }, true);
  // Any other key closes it; Enter and Space still follow its link, and Ctrl+Q or Escape with the focus in it act on the cells below.
  document.addEventListener('keydown', event => {
    if (!valueDoc || ['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return;
    if (valueDocMenu?.contains(document.activeElement)) {
      // A shortcut of the window, as Alt+1, goes on to it.
      if (event.altKey || event.metaKey || event.ctrlKey && event.key.toLowerCase() !== 'q') return;
      const items = [...valueDocMenu.querySelectorAll('button:not(:disabled)')], index = items.indexOf(document.activeElement);
      if (event.key === 'Escape') { closeValueDocMenu(); valueDoc.querySelector('.result-value-doc-more')?.focus({ preventScroll: true }); }
      else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') items[(index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus({ preventScroll: true });
      else if (['Enter', ' '].includes(event.key)) return;
      event.preventDefault(); event.stopImmediatePropagation();
      return;
    }
    const inside = valueDoc.contains(document.activeElement), at = valueDocAt;
    if (inside && !event.ctrlKey && !event.altKey && ['Enter', ' '].includes(event.key)) return;
    if (event.ctrlKey && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'q') {
      if (!inside) return;
      event.preventDefault(); event.stopImmediatePropagation();
      at.cell.focus({ preventScroll: true }); showValueDoc(at.record, at.cell, at.position);
      return;
    }
    closeValueDoc();
    if (inside) at.cell.isConnected && at.cell.focus({ preventScroll: true });
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);

  function copyCell(cell, single) {
    if (!cell?.isConnected || $('copy-cell').disabled) return;
    const position = cellPositions.get(cell), record = current();
    if (record?.id !== position.result) return;
    // Ctrl+C with several cells selected: the values of one column one per line, more columns with the chosen data extractor.
    const { lines, columns } = single ? gridChoice() : NOTHING, rows = lines.filter(({ row }) => !row.inserted).map(({ row }) => row.index);
    if (rows.length * columns.length > 1) {
      vscode.postMessage({ type: 'copySelection', id: record.id, revision: record.chart?.revision,
        row: rows[0], rows, ...(columns.length === 1 ? { column: columns[0] } : { columns }) });
      return;
    }
    vscode.postMessage({ type: 'copySelection', id: record.id, revision: record.chart?.revision,
      row: sourceRowIndex(cell), ...(single && { column: position.column }) });
  }

  function viewCellRecord(cell) {
    if (!cell?.isConnected || $('view-cell-record').disabled) return;
    // In a table tab Show Record View opens the side panel's Record tab and focuses the cell's field, as in DataGrip.
    const record = current(), position = cellPositions.get(cell);
    if (sideTakes(record)) { openSidePanel(record, 'record'); return; }
    if (centralTable && record?.result && position?.result === record.id) {
      const state = dockedFor(record);
      state.recordOpen = true;
      state.recordTab = 'record';
      resultLayout(record).mode = 'grid';
      render(position);
      const field = [...$('record-panel-content').querySelectorAll('dd')]
        .find(candidate => cellPositions.get(candidate)?.column === position.column);
      if (field) { field.tabIndex = field.tabIndex < 0 ? 0 : field.tabIndex; field.focus({ preventScroll: false }); }
      return;
    }
    updateResultLayout(layout => {
      layout.row = Number(cell.parentElement.dataset.resultRowIndex);
      layout.mode = 'record';
    });
    $('result-view').focus({ preventScroll: true });
  }

  function closeCellMenu(restoreFocus = false) {
    if (!menuCell) return;
    const cell = menuCell;
    menuCell = undefined;
    closeCellSubmenu();
    $('result-cell-menu').hidden = true;
    $('result-cell-menu').replaceChildren();
    if (restoreFocus && cell.isConnected) cell.focus({ preventScroll: true });
  }

  // The rows that the grid shows, in their order: `gridLines`, without those that a filter or a page hides. A grid with more cells than WHOLE is
  // drawn only around the place that is seen, with empty space of the same height for the rows between. What works with the rows goes through the
  // lines; the elements of a row that is not drawn are made when somebody asks for its `cells`.
  const WHOLE = 20000, SPARE = 24;
  let gridLines = [], gridColumns = [], gridSheet, lineByKey, seenHeight = 26, sheetObserver, gridChosen;
  const lineOfRow = new WeakMap(), lineOf = cell => lineOfRow.get(cell?.parentElement), gridRowKey = ({ inserted, window, rowId, number }) => (inserted ? '+' : '') + (window || rowId === undefined ? number : 'id ' + rowId);
  const gridColumnOf = cell => Number(cell.dataset.resultColumn);
  const wholeGridRows = selection => selection?.columns === 'all';
  class GridLine {
    constructor(record, row, index) { this.record = record; this.row = row; this.index = index; this.at = index; this.isHidden = false; this.tr = undefined; this.name = undefined; }
    get key() { return this.name ??= gridRowKey({ inserted: this.row.inserted, window: this.record.result.browse?.window?.id, rowId: this.row.id, number: this.row.number }); }
    get cells() { if (!this.tr) drawLines([this]); return this.tr.cells; }
    cell(index) { const at = gridColumns.indexOf(index); return at < 0 ? undefined : this.cells[at + 1]; }
    place(index) { return cellPlace(this.record, this.row, index, 'grid'); }
  }
  const lineWith = index => gridLines[0]?.index === 0 && gridLines[index]?.index === index ? gridLines[index] : gridLines.find(line => line.index === index);
  /** The line of a cell's place, drawn or not. */
  function lineAt(position) {
    if (!gridLines.length || position?.mode !== 'grid' || position.result !== gridLines[0].record.id) return undefined;
    const { model, window } = gridLines[0].place();
    if (window !== position.window || !window && model !== position.model) return undefined;
    // Nearly always it is where it was, and then the names of the other rows are not needed.
    const key = gridRowKey(position), same = lineWith(position.place ?? position.number - rowNumber(gridLines[0].record.result, 0));
    if (same?.key === key) return same;
    lineByKey ??= new Map(gridLines.map(line => [line.key, line]));
    return lineByKey.get(key);
  }
  /** Takes the lines that are shown now. */
  function useLines(lines) {
    gridLines = lines;
    lineByKey = undefined;
    for (const [at, line] of lines.entries()) line.at = at;
  }
  function forgetLines() { gridLines = []; gridColumns = []; gridSheet = lineByKey = gridChosen = undefined; }

  /** The rows a hidden part of a sheet stands for keep their place as empty space. */
  function gapRow(from, to) {
    const row = document.createElement('tr'), cell = row.insertCell();
    row.className = 'result-rows-gap';
    row.setAttribute('aria-hidden', 'true');
    cell.colSpan = gridColumns.length + 1;
    Object.assign(cell.style, { height: (to - from) * seenHeight + 'px', padding: '0', border: '0', background: 'none' });
    gridSheet.gaps.set(row, from);
    return row;
  }
  /** Leaves these lines drawn and no others. An element that stays is not moved, because it would lose the focus. */
  function putLines(drawn) {
    const { body, make, gaps } = gridSheet, next = [], fresh = [];
    let at = 0;
    for (const line of [...drawn].sort((a, b) => a.at - b.at)) {
      if (line.at > at) next.push(gapRow(at, line.at));
      if (!line.tr) { make(line); fresh.push(line); }
      next.push(line.tr);
      at = line.at + 1;
    }
    if (at < gridLines.length) next.push(gapRow(at, gridLines.length));
    const stays = new Set(next);
    for (const row of [...body.children]) {
      if (stays.has(row)) continue;
      const line = lineOfRow.get(row);
      if (line?.tr === row) line.tr = undefined;
      gaps.delete(row);
      row.remove();
    }
    let child = body.firstElementChild;
    for (const row of next) if (child === row) child = child.nextElementSibling; else body.insertBefore(row, child);
    gridSheet.drawn = drawn;
    const selection = gridSelections.get(current()?.id);
    for (const line of fresh) {
      if (selection) paintLine(line, selection);
      colorLine(line);
      if (resultFind?.match && resultFind.match.line === line) line.cell(resultFind.match.column)?.classList.add('result-find-match');
    }
    if (fresh.length) paintInlineOthers();
  }
  const drawLines = lines => { if (gridSheet && !gridSheet.isWhole) putLines(new Set([...gridSheet.drawn, ...lines])); };
  /** Draws what is seen now and some rows around it. The rows with the focus, an open editor or a menu stay as well. */
  function drawSheet(isMeasured = false) {
    const sheet = gridSheet, grid = $('grid');
    if (!sheet || sheet.isWhole || !sheet.body.isConnected) return;
    const box = grid.getBoundingClientRect(), seen = Math.ceil(box.height / seenHeight) || 0, spare = Math.max(SPARE, seen);
    let first = 0;
    for (const row of sheet.body.children) {
      const { top, bottom } = row.getBoundingClientRect();
      if (bottom <= box.top) continue;
      first = lineOfRow.get(row)?.at ?? sheet.gaps.get(row) + Math.max(0, Math.floor((box.top - top) / seenHeight));
      break;
    }
    if (sheet.from <= Math.max(0, first - spare / 2) && sheet.to >= Math.min(gridLines.length, first + seen + spare / 2)) return;
    sheet.from = Math.max(0, first - spare);
    sheet.to = Math.min(gridLines.length, first + seen + spare);
    const drawn = new Set(gridLines.slice(sheet.from, sheet.to));
    for (const node of [gridTabCell, editingCell?.inline, shownCell?.field, menuCell, quickCell, valueDocAt?.cell, gridDrag?.cell, gridDrag?.row, document.activeElement]) {
      const line = lineOfRow.get(node?.closest?.('#grid tbody > tr'));
      if (line && gridLines[line.at] === line) drawn.add(line);
    }
    putLines(drawn);
    // The height that the empty places are counted with stays as long as some row has it: with another one all rows below would move.
    const heights = isMeasured ? [] : [...drawn].filter(line => line.tr.isConnected && !line.tr.querySelector('.inline-editing')).map(line => line.tr.getBoundingClientRect().height), [height] = heights;
    if (height > 0 && !heights.some(one => Math.abs(one - seenHeight) <= 0.01)) { seenHeight = height; putLines(drawn); sheet.from = sheet.to; drawSheet(true); }
  }
  /** Shows the rows that a changed filter lets through, without drawing the others anew. */
  function refilterGrid(record, rows) {
    if (!gridSheet) return;
    const { every, isWhole } = gridSheet;
    // The pages divide the rows that the filter leaves.
    const pageRows = gridSheet.pageRows &&= renderQueryPaging(record, record.result, resultLayout(record), rows);
    for (const line of every) {
      const row = rows[line.index];
      if (!row) continue;
      line.isHidden = !localFilterVisible(record, row) || Boolean(pageRows && !pageRows.has(row));
      if (isWhole) line.tr.hidden = line.isHidden;
    }
    const drawn = gridSheet.drawn;
    useLines(every.filter(line => !line.isHidden));
    for (const line of isWhole ? gridLines : drawn) {
      line.tr.classList.toggle('result-row-alternate', !line.isHidden && line.at % 2 === 1);
      if (!isWhole) line.tr.setAttribute('aria-rowindex', line.at + 2);
    }
    if (!isWhole) {
      gridSheet.body.parentElement.setAttribute('aria-rowcount', gridLines.length + 1);
      gridSheet.from = gridSheet.to = 0;
      putLines(new Set([...drawn].filter(line => !line.isHidden)));
      drawSheet();
    }
    // Of a selection other rows are there now, and other sums.
    paintGridSelection();
    // The chosen cell comes back with its row. While it is away Tab goes to the first one.
    const place = selectedCells.get(record.id), chosen = place && lineAt(place)?.cell(place.column);
    if (chosen) {
      if (gridTabCell === chosen) return;
      gridSelectionHeld = true;
      try { setGridTabCell(chosen); } finally { gridSelectionHeld = false; }
    } else if (gridLines.length) {
      for (const cell of gridSheet.body.querySelectorAll('td[tabindex="0"]')) if (cell !== gridTabCell) cell.tabIndex = -1;
      gridLines[0].cells[1].tabIndex = 0;
    }
  }
  /** Brings a cell to the place that is seen and gives it the focus. */
  const focusLineCell = (line, index) => focusGridCell(line?.cell(index) ?? line?.cells[1]);

  function clearGridRange() {
    const id = current()?.id;
    if (!gridSelections.delete(id) && !paintedRows.size) return;
    paintGridSelection();
  }

  // Selects lines of the table times columns of the result; 'all' stays everything when the grid is drawn again.
  // The anchor is the corner from which Shift goes on; the lead is the cell that gets the keyboard.
  function selectGridCells(rows, columns, anchor, lead = gridTabCell, show = true) {
    const record = current();
    if (!record?.result || !gridLines.length) return;
    const everyColumn = columns === 'all' || columns.size === gridColumns.length && rows.size !== 0;
    gridSelections.set(record.id, { rows: rows === 'all' ? rows : new Set([...rows].map(line => line.key)), columns: everyColumn ? 'all' : columns,
      scope: gridScope(), anchor: anchor && cellPositions.get(anchor) });
    paintGridSelection();
    if (!lead) return;
    gridSelectionHeld = true;
    try {
      lead.focus({ preventScroll: true });
      if (show) lead.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (gridTabCell !== lead) setGridTabCell(lead);
    } finally { gridSelectionHeld = false; }
  }

  const gridScope = () => { const { window, model } = gridLines[0].place(); return window ?? model; };
  const isChosenLine = (line, selection) => Boolean(selection) && !line.isHidden && (selection.rows === 'all' || selection.rows.has(line.key));
  function paintLine(line, selection) {
    const { tr } = line, isChosen = isChosenLine(line, selection), isWhole = isChosen && wholeGridRows(selection);
    for (let at = 1; at < tr.cells.length; at++) tr.cells[at].classList.toggle('result-cell-range-selected', isChosen && (selection.columns === 'all' || selection.columns.has(gridColumnOf(tr.cells[at]))));
    tr.classList.toggle('result-row-selected', isWhole);
    if (isWhole) tr.setAttribute('aria-selected', 'true'); else tr.removeAttribute('aria-selected');
    if (isChosen) paintedRows.add(line); else paintedRows.delete(line);
  }
  function paintGridSelection() {
    const record = current(), selection = gridSelections.get(record?.id);
    $('grid').querySelector('table.result-grid-sized')?.classList.toggle('result-grid-ranged', Boolean(selection));
    for (const line of [...paintedRows]) if (!line.tr) paintedRows.delete(line); else if (!isChosenLine(line, selection)) paintLine(line, selection);
    if (selection) for (const line of gridSheet?.isWhole === false ? gridSheet.drawn : gridLines) if (isChosenLine(line, selection)) paintLine(line, selection);
    reportGridStatus();
    if (centralTable && record?.result && dockedFor(record).recordOpen &&
        dockedFor(record).recordTab === 'aggregates') renderDockedRecord(record);
    askForSidePanel();
  }

  // Other rows than before (another page, the table read again) keep a selection only of all rows.
  function restoreGridSelection(record) {
    const selection = gridSelections.get(record.id);
    if (selection && selection.rows !== 'all' && gridLines.length && selection.scope !== gridScope()) gridSelections.delete(record.id);
    paintedRows.clear();
    paintGridSelection();
  }

  // Where Shift starts from: the anchor of the selection, else the cell with the keyboard.
  function gridAnchor() {
    const { anchor } = gridSelections.get(current()?.id) ?? {}, cell = anchor && findDataCell(anchor);
    return cell ? cell : gridTabCell?.isConnected && !lineOf(gridTabCell)?.isHidden ? gridTabCell : undefined;
  }
  const gridSpan = (list, one, other) => list.slice(Math.min(one, other), Math.max(one, other) + 1);
  const rowsBetween = (one, other) => new Set(gridSpan(gridLines, lineOf(one).at, lineOf(other).at));
  const columnsBetween = (one, other) => new Set(gridSpan(gridColumns, one.cellIndex - 1, other.cellIndex - 1));

  // What is selected: rows times columns. Without a selection it is the cell with the keyboard alone.
  const NOTHING = { lines: [], columns: [], size: 0 };
  function gridChoice() {
    const selection = gridSelections.get(current()?.id), line = lineOf(gridTabCell);
    if (!selection) return line && !line.isHidden && gridTabCell.isConnected ? { lines: [line], columns: [gridColumnOf(gridTabCell)], size: 1 } : NOTHING;
    if (gridChosen?.selection !== selection || gridChosen.from !== gridLines) {
      const lines = selection.rows === 'all' ? gridLines : gridLines.filter(line => selection.rows.has(line.key)), columns = selection.columns === 'all' ? gridColumns : gridColumns.filter(index => selection.columns.has(index));
      gridChosen = { selection, from: gridLines, lines, columns, size: lines.length * columns.length };
    }
    return gridChosen;
  }

  // The selection as sets, which Ctrl+click adds to and takes away from.
  function chosenGridCells() {
    const { lines, columns } = gridChoice(), selection = gridSelections.get(current()?.id);
    return { rows: new Set(lines), columns: new Set(selection && selection.columns !== 'all' ? selection.columns : columns) };
  }

  function pressGridCell(cell, { shift, ctrl }) {
    const anchor = gridAnchor();
    if (shift && anchor) { selectGridCells(rowsBetween(anchor, cell), columnsBetween(anchor, cell), anchor, cell); return; }
    const { rows, columns } = chosenGridCells(), row = lineOf(cell), column = gridColumnOf(cell);
    if (!ctrl || !rows.size) { clearGridRange(); focusGridCell(cell); return; }
    if (rows.has(row) && columns.has(column)) { rows.delete(row); columns.delete(column); } else { rows.add(row); columns.add(column); }
    selectGridCells(rows.size && columns.size ? rows : new Set(), rows.size && columns.size ? columns : new Set(), cell, cell);
  }
  function pressGridRow(row, { shift, ctrl }) {
    const anchor = gridAnchor(), first = row.cells[1], last = cells => cells[cells.length - 1];
    if (shift && anchor) { selectGridCells(rowsBetween(anchor, first), 'all', last(anchor.parentElement.cells), first); return; }
    const line = lineOf(first);
    let rows = new Set([line]);
    if (ctrl && gridTabCell?.isConnected) {
      const chosen = chosenGridCells(), whole = chosen.columns.size === row.cells.length - 1;
      rows = chosen.rows;
      if (whole && rows.has(line)) rows.delete(line); else rows.add(line);
    }
    selectGridCells(rows, rows.size ? 'all' : new Set(), last(row.cells), first);
  }
  function pressGridColumn(index, { shift, ctrl }) {
    const at = gridColumns.indexOf(index) + 1;
    if (!at || !gridLines.length) return;
    const anchor = gridAnchor(), first = gridLines[0].cells[at], end = gridLines[gridLines.length - 1];
    if (shift && anchor) { selectGridCells('all', columnsBetween(anchor, first), end.cells[anchor.cellIndex], first, false); return; }
    let columns = new Set([index]);
    if (ctrl && gridTabCell?.isConnected) {
      columns = chosenGridCells().columns;
      if (columns.has(index)) columns.delete(index); else columns.add(index);
    }
    selectGridCells(columns.size ? 'all' : new Set(), columns, end.cells[at], first, false);
  }
  const everyGridCell = () => { const { lines, columns } = gridChoice(); return lines.length > 0 && lines.length === gridLines.length && columns.length === gridColumns.length; };
  // The corner selects everything, or nothing when everything is selected.
  function pressGridCorner() {
    const end = gridLines[gridLines.length - 1];
    if (!end) return;
    const nothing = everyGridCell();
    selectGridCells(nothing ? new Set() : 'all', nothing ? new Set() : 'all', gridLines[0].cells[1], end.cells[gridColumns.length], false);
  }

  // Ctrl+W goes from the cell to its column, its row and everything; Ctrl+Shift+W goes back.
  function growGridSelection(cell, shrink) {
    const { lines, columns } = gridChoice(), wide = gridColumns.length;
    const step = lines.length === gridLines.length && columns.length === wide ? 3 : columns.length === wide ? 2 : lines.length === gridLines.length ? 1 : 0;
    const next = step + (shrink ? -1 : 1);
    if (next < 1) clearGridRange();
    else if (next === 1) selectGridCells('all', new Set([gridColumnOf(cell)]), gridLines[gridLines.length - 1].cells[cell.cellIndex], cell);
    else if (next === 2) selectGridRow(cell, cell);
    else if (next === 3) selectGridCells('all', 'all', cell, cell);
  }

  // Shift with an arrow, Home, End or a page key: from the anchor to the cell the key leads to. Whole rows stay whole going up and down, whole columns sideways.
  function extendGridSelection(cell, target) {
    const anchor = gridAnchor(), selection = gridSelections.get(current()?.id);
    if (!anchor) return;
    selectGridCells(selection?.rows === 'all' && target.parentElement === cell.parentElement ? 'all' : rowsBetween(anchor, target),
      selection?.columns === 'all' && target.cellIndex === cell.cellIndex ? 'all' : columnsBetween(anchor, target), anchor, target);
  }

  // What Revert takes back: the changes of the selected cells, or everything of rows that are selected whole.
  function gridRevertTargets(record, position, modelId) {
    const selection = gridSelections.get(record.id);
    if (!selection) return [[position, false]];
    const { lines, columns } = gridChoice(), changed = lines[0]?.place().model === modelId ? lines.filter(({ row }) => row.inserted || row.deleted || row.pending || row.wrong) : [];
    return wholeGridRows(selection) ? changed.map(line => [line.place(columns[0]), true])
      : changed.flatMap(line => columns.map(index => [line.place(index), false]));
  }

  /** The places of the selected cells that take a value together with this one: those that can be changed, when all of them have its type. */
  function selectedExpressionPlaces(cell) {
    const record = current(), own = cellPositions.get(cell), types = record?.result?.edit?.columns, { lines, columns } = gridSelections.has(record?.id) ? gridChoice() : NOTHING;
    const type = types?.[own?.column]?.type;
    if (!type || !columns.includes(own.column) || !lines.includes(lineOf(cell)) || !isEditablePlace(record, lineOf(cell).row, own.column)) return [own];
    const places = [];
    for (const line of lines) for (const index of columns) {
      if (!isEditablePlace(record, line.row, index)) continue;
      if (types[index].type !== type) return [own];
      places.push(line.place(index));
    }
    return places;
  }
  const isEditablePlace = (record, row, index) => {
    const column = record.result.edit?.columns[index];
    return Boolean(column && !row.deleted && gridSheet?.isEnabled && (row.inserted ? column.insertable ?? column.editable : column.editable) && hasTableRow(record, row.index, index) && !isCut(record, row.index, index));
  };

  function gridExpressionTarget(cell, position = cellPositions.get(cell)) {
    const record = current();
    const column = record?.result?.edit?.columns?.[position?.column];
    if (!record || !position || !column || cell && !cell.classList.contains('editable')) return;
    const row = draft(record).inserts.find(item => item.id === position.rowId);
    const pending = position.inserted ? row?.values?.[column.name]
      : draft(record).updates.get(position.rowId)?.[column.name];
    const rowIndex = record.result.edit.rowIds.indexOf(position.rowId);
    return { record, position, column, pending,
      value: position.inserted ? pending?.text : record.result.rows[rowIndex]?.[position.column] };
  }

  function stageSqlExpressionCells(places, expression) {
    const targets = places.map(place => gridExpressionTarget(undefined, place));
    if (targets.some(target => !target) || !targets.length ||
        targets.some(target => target.record !== targets[0].record || target.column.type !== targets[0].column.type)) return;
    const { record } = targets[0];
    if (record.readOnly) {
      if (targets.length !== 1) {
        record.editError = 'Enable Editing before setting one expression in multiple selected cells.';
        render();
        return;
      }
      const { position, column, value } = targets[0];
      openCell(record, position.rowId, column, value, position.inserted, position, true, expression, true);
      return;
    }
    const item = draft(record), before = { updates: item.updates, inserts: item.inserts };
    const previousCount = count(item), previousRevision = item.revision;
    try {
      stageCells(record, targets.map(({ position, column }) => [{ ...position, column }, { kind: 'expression', text: expression }]));
      clearGridRange();
      changed(record, targets[0].position);
      if (targets.length === 1) submitCompletedCellImmediately(record, previousCount, previousRevision);
    } catch (error) {
      item.updates = before.updates;
      item.inserts = before.inserts;
      record.editError = error.message;
      render();
    }
  }

  function convertSqlExpressionToLiteral(cell) {
    const target = gridExpressionTarget(cell);
    if (!target || target.pending?.kind !== 'expression' || target.record.readOnly) return;
    try {
      stageCell(target.record, { ...target.position, column: target.column },
        validateCellText(target.pending.text, target.column));
      clearGridRange();
      changed(target.record, target.position);
    } catch (error) {
      openCell(target.record, target.position.rowId, target.column, target.value,
        target.position.inserted, target.position, true, false);
      cellError(error.message);
    }
  }

  function expressionChoices(column) {
    const choices = [];
    if (column.nullable) choices.push(['NULL', 'NULL']);
    if (!column.required && !column.autoIncrement) choices.push(['DEFAULT', 'DEFAULT']);
    if (column.kind === 'datetime') choices.push(['Current timestamp', 'CURRENT_TIMESTAMP'], ['Now', 'NOW()']);
    if (column.kind === 'text') choices.push(['Generate UUID', 'UUID()']);
    return choices;
  }

  function closeValueEditorExpressionMenu(restoreFocus = false) {
    const menu = $('cell-expression-menu');
    menu.hidden = true;
    menu.replaceChildren();
    if (restoreFocus && $('cell-value-dialog').open) $('cell-value').focus();
  }

  function setValueEditorExpression(expression) {
    if (!editingCell || !$('cell-value-dialog').open) return;
    const alreadyExpression = editingCell.expression;
    editingCell.expression = expression !== false;
    if (typeof expression === 'string') $('cell-value').value = expression;
    else if (!alreadyExpression && editingCell.expression) $('cell-value').value = '';
    $('cell-null').checked = false;
    showCellMode(editingCell.mode);
    cellError();
    closeValueEditorExpressionMenu(true);
  }

  function renderValueEditorExpressionMenu(presets = false) {
    const menu = $('cell-expression-menu');
    menu.replaceChildren();
    const add = (label, action, submenu = false) => {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = label;
      button.setAttribute('role', 'menuitem'); button.tabIndex = -1;
      if (submenu) button.setAttribute('aria-haspopup', 'menu');
      button.onclick = action;
      menu.append(button);
    };
    if (presets) {
      add('‹ Back', () => renderValueEditorExpressionMenu());
      for (const [label, expression] of expressionChoices(editingCell.column))
        add(label, () => setValueEditorExpression(expression));
    } else {
      add('Edit as SQL Expression', () => setValueEditorExpression(true));
      if (expressionChoices(editingCell.column).length)
        add('Set SQL Expression ▸', () => renderValueEditorExpressionMenu(true), true);
      if (editingCell.expression) add('Convert to Literal', () => setValueEditorExpression(false));
    }
    menu.hidden = false;
    menu.firstElementChild?.focus({ preventScroll: true });
  }

  function openValueEditorExpressionMenu(event) {
    const dialog = $('cell-value-dialog'), menu = $('cell-expression-menu');
    if (!dialog.open || !editingCell || editingCell.id !== current()?.id ||
        editingCell.modelId !== current()?.result?.edit?.modelId) return;
    event.preventDefault(); event.stopPropagation();
    renderValueEditorExpressionMenu();
    const rect = dialog.getBoundingClientRect();
    menu.style.left = Math.max(4, Math.min(event.clientX - rect.left, dialog.clientWidth - menu.offsetWidth - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(event.clientY - rect.top, dialog.clientHeight - menu.offsetHeight - 4)) + 'px';
  }

  // The cell context menu of DataGrip's result grid: the same rows in the same order and groups, the same shortcuts,
  // the Set SQL Expression, Go To and Filter by submenus, and rows disabled where the original's condition is not met.
  function openCellMenu(cell, left, top) {
    const record = current(), position = cellPositions.get(cell);
    if (position?.mode !== 'grid' || editingCell || $('result-cell-tools').hidden || !record?.result ||
        position.result !== record.id) return;
    setGridTabCell(cell);
    closeDataExtractors();
    const menu = $('result-cell-menu');
    closeCellSubmenu();
    menu.replaceChildren();
    const row = cell.parentElement, expressionTarget = gridExpressionTarget(cell);
    const run = action => () => { if (current()?.id !== record.id) return; closeCellMenu(true); action(); };
    const add = (label, enabled, action, shortcut = '', parent = menu) => {
      const button = document.createElement('button');
      button.type = 'button'; button.setAttribute('role', 'menuitem'); button.tabIndex = -1;
      button.disabled = !enabled;
      const text = document.createElement('span');
      text.textContent = label;
      signBefore(text, menuSigns[label]);
      button.append(text);
      if (shortcut) {
        const keys = document.createElement('span');
        keys.className = 'result-header-menu-shortcut';
        keys.textContent = shortcut;
        button.append(keys);
      }
      button.onclick = action;
      if (parent === menu) button.addEventListener('mouseenter', () => {
        if (button.getAttribute('aria-haspopup') !== 'menu') closeCellSubmenu();
      });
      parent.append(button);
      return button;
    };
    const separator = (parent = menu) => {
      const line = document.createElement('div');
      line.setAttribute('role', 'separator');
      line.className = 'result-header-menu-separator';
      parent.append(line);
    };
    const submenu = (label, enabled, build) => {
      const parent = add(label, enabled, () => openCellSubmenu(parent, label, build, true), '›');
      parent.setAttribute('aria-haspopup', 'menu');
      parent.setAttribute('aria-expanded', 'false');
      parent.addEventListener('mouseenter', () => {
        if (!parent.disabled && cellSubmenuParent !== parent) openCellSubmenu(parent, label, build, false);
      });
      return parent;
    };
    const documentCell = () => showValueDoc(record, cell, position);
    const editTools = !$('edit-tools').hidden;
    const deleteButton = row?.querySelector('button[aria-label^="Delete "]');

    add('Edit', cell.classList.contains('editable') && typeof cell.ondblclick === 'function',
      run(() => cell.ondblclick?.()), 'Enter');
    add('Show Record View', !$('view-cell-record').disabled && !$('view-cell-record').hidden,
      run(() => viewCellRecord(cell)), 'Ctrl+Shift+Enter');
    add('Open in Value Editor', sideTakes(record) || Boolean(expressionTarget), run(() => openCellValueEditor(cell)), 'Shift+Enter');
    add('Show Aggregate View', centralTable || sideMode, run(() => showAggregateView(record, position)));
    separator();
    add('Revert Selected', gridChangeRevertable(record, position), run(() => revertGridChange(record, position)), 'Ctrl+Alt+Z');
    add('Set Highlighting Language…', false, () => {});
    separator();
    add('Edit as SQL Expression', Boolean(expressionTarget), run(() => {
      const { position: target, column, value } = expressionTarget;
      openCell(record, target.rowId, column, value, target.inserted, target, true, null);
    }));
    const choices = expressionTarget ? expressionChoices(expressionTarget.column) : [];
    submenu('Set SQL Expression', choices.length > 0, parent => {
      for (const [, expression] of choices) {
        const keys = expression === 'NULL' ? 'Ctrl+Alt+N' : expression === 'DEFAULT' ? 'Ctrl+Alt+D' : '';
        add(expression, true, () => {
          const selected = selectedExpressionPlaces(cell);
          closeCellMenu(true);
          stageSqlExpressionCells(selected, expression);
        }, keys, parent);
      }
    });
    if (expressionTarget?.pending?.kind === 'expression') {
      add('Convert to Literal', true, run(() => convertSqlExpressionToLiteral(cell)));
    }
    if (!position.inserted && isCut(record, sourceRowIndex(cell), position.column)) add('Load Full Cell', directEditing(record), run(() => vscode.postMessage({ type: 'loadFullCell', id: record.id, modelId: record.result.edit.modelId, rowId: position.rowId, column: position.column })));
    add('Load File…', directEditing(record) && ['binary', 'text', 'json'].includes(expressionTarget?.column.kind), run(() => loadCellFile(record, position)));
    separator();
    add('Copy', !$('copy-cell').disabled, run(() => copyCell(cell, true)), 'Ctrl+C');
    add(`Change Data Extractor (${extractorName(dataExtractor) || 'CSV'})`, true, () => {
      const at = menu.getBoundingClientRect();
      closeCellMenu();
      openDataExtractors(cell, at.left, at.top);
    });
    add(`Copy Aggregation Result (${aggregator})`, record.chart?.revision !== undefined && !record.hasDraft,
      run(() => copyAggregationResult(record)), 'Ctrl+Shift+C');
    separator();
    add('Add Row', editTools && !$('add-row').disabled, run(() => addGridRow()), 'Alt+Insert');
    if (directEditing(record)) add(selectedGridRows(record).length > 1 ? 'Delete Rows' : 'Delete Row', deletableRows(record).length > 0, run(() => deleteGridRows(record)), 'Ctrl+Y');
    else add('Delete Row', Boolean(deleteButton && !deleteButton.disabled), run(() => deleteButton.click()), 'Ctrl+Y');
    add('Clone Row', editTools && !$('add-row').disabled && Boolean(record.result.edit), run(() => cloneGridRow(record, cell)), 'Ctrl+D');
    separator();
    submenu('Go To', true, parent => {
      const linkKind = selectedCellLinkKind(record, position, false);
      const related = row?.querySelector('button[aria-label^="Open related rows "]');
      add('Navigation Bar', isDesktop, run(() => vscode.postMessage({ type: 'focusNavigationBar' })), 'Alt+Home', parent);
      add('Database Explorer', true, run(() => vscode.postMessage({ type: 'revealResultObject', id: record.id,
        revision: record.chart?.revision, column: position.column })), 'Alt+Shift+B', parent);
      add('DDL', canOpenObjectDefinition, run(() => vscode.postMessage({ type: 'openResultObjectDefinition', id: record.id,
        revision: record.chart?.revision, column: position.column })), 'Ctrl+Alt+B', parent);
      add('Row…', record.result.rows.length > 0, run(() => openRowPicker(record, position)), 'Ctrl+G', parent);
      separator(parent);
      if (directEditing(record)) add('Related Rows', leadsToRows(record, position), run(() => openRelatedRows(record, position)), 'F4', parent);
      else add('Related Rows', Boolean(related && !related.disabled), run(() => related.click()), 'F4', parent);
      add('Open URL', linkKind === 'url', run(() => openCellQuickLink(record, position, 'url', 'f4')), 'F4', parent);
      add('Open File URI', linkKind === 'file', run(() => openCellQuickLink(record, position, 'file', 'f4')), 'F4', parent);
    });
    if (record.tableQuery || !$('browse-tools').hidden) {
      submenu('Filter by', record.tableQuery ? !position.inserted && !tableQueryBlocked(record) : Boolean(tableCellFilter(cell, 'isNull')), parent => filterByItems(record, cell, parent, add, separator));
    }
    const compared = comparedCells(record);
    if (compared) add('Compare Cells', true, run(() => vscode.postMessage({ type: 'compareCells', id: record.id, cells: compared })));
    add('Full-Text Search…', true, run(() => send('searchRows')), 'Ctrl+Alt+Shift+F');
    add('Export Table to Clipboard', record.chart?.revision !== undefined && !record.hasDraft,
      run(() => send('copy', { extractor: dataExtractor })));
    separator();
    const filterButton = $('grid').querySelector(`th[data-result-column="${position.column}"] .result-local-filter-icon`);
    add('Set Local Filter', Boolean(filterButton) && !localFilterBlocked(record),
      () => { closeCellMenu(); openLocalFilterPopup(record, position.column, filterButton); });
    add('Local Filter By Cell Value', !position.inserted && !localFilterBlocked(record),
      run(() => localFilterByCellValue(record, cell, position)));
    separator();
    add('Quick Documentation', !position.inserted && Number.isSafeInteger(record.chart?.revision), run(documentCell), 'Ctrl+Q');

    menuCell = cell;
    menu.hidden = false;
    menu.style.left = Math.max(4, Math.min(left, innerWidth - menu.offsetWidth - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(top, innerHeight - menu.offsetHeight - 4)) + 'px';
    menu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
    return true;
  }

  // Filter by: IS NULL and IS NOT NULL, then each comparison with the cell's value and with "...", which puts the
  // condition in the WHERE field for the value to be typed. LIKE rows are offered for text columns.
  function filterByItems(record, cell, parent, add, separator) {
    if (record.tableQuery) { tableFilterItems(record, cell, parent, add, separator); return; }
    const position = cellPositions.get(cell), column = record.result.edit.columns[position.column];
    const value = record.result.rows[sourceRowIndex(cell)]?.[position.column];
    const name = barIdentifier(column.name), numeric = ['integer', 'decimal', 'float'].includes(column.kind);
    const literal = value === null || value === undefined ? undefined
      : numeric && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(String(value)) ? String(value) : barLiteral(value);
    const apply = operator => () => {
      const query = tableCellFilter(cell, operator);
      closeCellMenu(true);
      if (query) send('browseTable', { query });
    };
    add(name + ' IS NULL', Boolean(tableCellFilter(cell, 'isNull')), apply('isNull'), '', parent);
    add(name + ' IS NOT NULL', Boolean(tableCellFilter(cell, 'isNotNull')), apply('isNotNull'), '', parent);
    separator(parent);
    const form = browseForms.get(record.id);
    const typing = Boolean(form && !form.advancedWhere && !browseQueryBar.hidden && !$('browse-where').disabled);
    const rows = [['=', 'eq'], ['<>', 'ne'], ['>', 'gt'], ['<', 'lt'],
      ...(column.kind === 'text' ? [['LIKE', 'contains'], ['NOT LIKE', 'notContains']] : [])];
    for (const [operator, kind] of rows) {
      if (literal !== undefined) {
        const shown = kind === 'contains' || kind === 'notContains' ? barLiteral('%' + value + '%') : literal;
        add(`${name} ${operator} ${shown}`, Boolean(tableCellFilter(cell, kind)), apply(kind), '', parent);
      }
      add(`${name} ${operator} ...`, typing, () => {
        closeCellMenu();
        const clause = `${name} ${operator} ` + (numeric ? '' : "''");
        prefillWhereClause(record, clause, numeric ? clause.length : clause.length - 1);
      }, '', parent);
    }
  }

  // Puts a condition in the table's WHERE field, after any condition already there, with the caret where the value goes.
  function prefillWhereClause(record, clause, caret) {
    const form = browseForms.get(record.id), input = $('browse-where');
    if (!form || browseQueryBar.hidden || input.disabled) return;
    const existing = input.value.trim(), prefix = existing ? existing + ' AND ' : '';
    input.value = form.whereText = prefix + clause;
    form.whereTouched = true;
    form.barError = '';
    $('browse-query-error').textContent = '';
    input.focus();
    input.setSelectionRange(prefix.length + caret, prefix.length + caret);
  }

  function closeCellSubmenu() {
    document.getElementById('result-cell-submenu')?.remove();
    cellSubmenuParent?.setAttribute('aria-expanded', 'false');
    cellSubmenuParent = undefined;
  }

  // A submenu opens beside its row, on the right when it fits and otherwise on the left, as the original's do.
  function openCellSubmenu(parent, label, build, focus) {
    closeCellSubmenu();
    if (!menuCell || parent.disabled) return;
    const submenu = document.createElement('div');
    submenu.id = 'result-cell-submenu';
    submenu.setAttribute('role', 'menu');
    submenu.setAttribute('aria-label', label);
    document.body.append(submenu);
    build(submenu);
    cellSubmenuParent = parent;
    parent.setAttribute('aria-expanded', 'true');
    parent.scrollIntoView({ block: 'nearest' });
    const row = parent.getBoundingClientRect(), width = submenu.offsetWidth;
    let left = row.right - 2;
    if (left + width > innerWidth - 4) {
      const before = row.left - width + 2;
      left = before >= 4 ? before : Math.max(4, innerWidth - width - 4);
    }
    submenu.style.left = left + 'px';
    submenu.style.top = Math.max(4, Math.min(row.top - 4, innerHeight - submenu.offsetHeight - 4)) + 'px';
    if (focus) submenu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  }

  function openCellValueEditor(cell) {
    if (sideTakes(current())) { openSidePanel(current(), 'value'); return; }
    const target = gridExpressionTarget(cell);
    if (target) openCell(target.record, target.position.rowId, target.column, target.value, target.position.inserted,
      target.position, true);
  }

  function showAggregateView(record, position) {
    if (sideMode) { openSidePanel(record, 'aggregates', false); return; }
    if (!centralTable || current()?.id !== record.id) return;
    const state = dockedFor(record);
    state.recordOpen = true;
    state.recordTab = 'aggregates';
    resultLayout(record).mode = 'grid';
    render(position);
  }

  // Whether Revert Selected has a staged change to remove at this cell, its selected row or its selected range.
  function gridChangeRevertable(record, position) {
    const model = record.result.edit;
    if (!position || !model || $('edit-tools').hidden || $('review').disabled || position.model !== model.modelId) return false;
    const item = draft(record), changedAt = (candidate, wholeRow) => {
      const name = model.columns[candidate.column]?.name;
      if (!name) return false;
      const wrong = wrongRow(record, candidate.rowId, Boolean(candidate.inserted));
      if (wrong && (wholeRow || wrong.has(candidate.column))) return true;
      if (candidate.inserted) {
        const inserted = item.inserts.find(value => value.id === candidate.rowId);
        return Boolean(inserted && (wholeRow || Object.hasOwn(inserted.values, name)));
      }
      const pending = item.updates.get(candidate.rowId);
      return wholeRow ? item.deletes.has(candidate.rowId) || Boolean(pending)
        : !item.deletes.has(candidate.rowId) && Boolean(pending) && Object.hasOwn(pending, name);
    };
    return gridRevertTargets(record, position, model.modelId).some(([candidate, wholeRow]) => changedAt(candidate, wholeRow));
  }

  function addGridRow() {
    if ($('edit-tools').hidden || $('add-row').disabled) return;
    $('add-row').click();
    const cells = gridLines.at(-1)?.row.inserted ? [...gridLines.at(-1).cells].slice(1) : [];
    focusGridCell(cells.find(cell => cell.classList.contains('editable')) || cells[0]);
  }

  // Clone Row adds a new row at the end with the row's values. As in the original, a generated key is left for the
  // database to fill, and the focus moves to the same column in the new row.
  function cloneGridRow(record, cell) {
    const position = cellPositions.get(cell), model = record.result.edit;
    if (!position || !model || $('edit-tools').hidden || $('add-row').disabled || position.result !== record.id) return;
    const item = draft(record), source = position.inserted ? item.inserts.find(row => row.id === position.rowId) : undefined;
    const rowIndex = position.inserted ? -1 : model.rowIds.indexOf(position.rowId);
    if (position.inserted ? !source : rowIndex < 0) return;
    const part = model.columns.find((column, index) => column.insertable && isCut(record, rowIndex, index));
    if (part) { record.gridError = { message: `Only the beginning of ${part.name} was read, so this row cannot be cloned.` }; render(position); return; }
    const values = {};
    for (const [index, column] of model.columns.entries()) {
      if (!column.insertable || column.kind === 'binary') continue;
      if (source) {
        if (Object.hasOwn(source.values, column.name)) values[column.name] = structuredClone(source.values[column.name]);
        continue;
      }
      const pending = item.updates.get(position.rowId)?.[column.name];
      const value = record.result.rows[rowIndex]?.[index];
      if (pending) values[column.name] = structuredClone(pending);
      else if (value === null) values[column.name] = { kind: 'null' };
      else if (value !== undefined) values[column.name] = { kind: 'value', text: typeof value === 'object' ? JSON.stringify(value) : String(value) };
    }
    item.inserts.push({ id: `new-${++item.next}`, values });
    changed(record);
    if (gridLines.at(-1)?.row.inserted) focusLineCell(gridLines.at(-1), position.column);
  }

  function copyAggregationResult(record) {
    if (current()?.id !== record.id || record.hasDraft || record.chart?.revision === undefined) return;
    const values = gridAggregates(record, () => { if (current() === record) copyAggregationResult(record); });
    if (values) send('copyAggregate', { revision: record.chart.revision, text: values.find(([name]) => name === aggregator)[1] ?? missingAggregate });
  }

  // Local Filter By Cell Value keeps only the loaded rows whose value in this column equals the cell's value.
  function localFilterByCellValue(record, cell, position) {
    if (localFilterBlocked(record) || position.inserted) return;
    const rows = localSortedRows(record, resultRows(record));
    const row = rows[Number(cell.closest('[data-result-row-index]')?.dataset.resultRowIndex)];
    if (!row) return;
    const state = localFilterState(record);
    state.enabled = true;
    state.rules.set(position.column, { selected: new Set([localValueKey(localRowValue(record, row, position.column))]) });
    refilterGrid(record, rows);
    $('grid').querySelector(`th[data-result-column="${position.column}"] .result-local-filter-icon`)?.setAttribute('aria-pressed', 'true');
    renderLocalFilterToolbar(record, rows, resultLayout(record));
  }

  // DataGrip's Data Extractors popup. The chosen extractor is what Export Table to Clipboard writes.
  // Whether the column of a cell is part of a foreign key, or of a key that another table points at.
  function leadsToRows(record, position) {
    const { edit } = record.result, column = edit.columns[position?.column];
    if (!edit.relations || !column || position.inserted) return false;
    return record.relatedColumns ? record.relatedColumns.includes(column.name) : Boolean(column.foreignKey || column.primaryKey);
  }
  function openRelatedRows(record, position, target) {
    if (!position || position.inserted || !record.result.edit.relations) return;
    const rows = target?.rowIds ?? selectedGridRows(record).filter(row => !row.inserted).map(row => row.rowId);
    send('openRelatedRows', { modelId: record.result.edit.modelId, column: position.column, rowIds: rows.length ? rows : [position.rowId], ...(target && { target: target.index }) });
  }
  // Choose Target: the tables the column of the cell leads to, below the cell.
  function chooseRelatedTarget({ id, modelId, column, rowIds, targets }) {
    const record = current();
    if (record?.id !== id || record.result?.edit?.modelId !== modelId || !Array.isArray(targets)) return;
    const position = { column, rowId: rowIds[0] }, cell = gridTabCell?.isConnected && cellPositions.get(gridTabCell)?.column === column ? gridTabCell : $('grid');
    closeDataExtractors();
    const popup = document.createElement('div'), title = document.createElement('div'), note = document.createElement('div');
    popup.id = 'result-extractor-popup';
    popup.className = 'result-related-popup';
    popup.setAttribute('role', 'menu');
    popup.setAttribute('aria-label', 'Choose Target');
    title.className = 'result-extractor-title';
    title.textContent = 'Choose Target';
    note.className = 'result-extractor-note';
    note.textContent = 'Ctrl+Q shows what is known about the cell';
    popup.append(title, ...targets.map(({ table, columns }, index) => {
      const button = document.createElement('button'), mark = document.createElement('span'), name = document.createElement('span'), part = document.createElement('span');
      button.type = 'button'; button.tabIndex = -1;
      button.setAttribute('role', 'menuitem');
      mark.className = 'result-related-table';
      name.textContent = table + ':';
      part.className = 'result-related-columns';
      part.textContent = '(' + columns.join(', ') + ')';
      button.append(mark, name, part);
      button.onclick = () => { closeDataExtractors(true); openRelatedRows(record, position, { rowIds, index }); };
      return button;
    }), note);
    document.body.append(popup);
    extractorCell = cell;
    const at = cell.getBoundingClientRect();
    popup.style.left = Math.max(4, Math.min(at.left, innerWidth - popup.offsetWidth - 4)) + 'px';
    popup.style.top = Math.max(4, Math.min(cell === $('grid') ? at.top : at.bottom, innerHeight - popup.offsetHeight - 4)) + 'px';
    popup.querySelector('button').focus({ preventScroll: true });
  }
  function closeDataExtractors(restoreFocus = false) {
    const popup = document.getElementById('result-extractor-popup');
    if (!popup) return;
    popup.remove();
    const cell = extractorCell;
    extractorCell = undefined;
    syncOutputToolbar();
    if (restoreFocus && cell?.isConnected) cell.focus({ preventScroll: true });
  }
  function openDataExtractors(cell, left, top) {
    closeDataExtractors();
    const popup = document.createElement('div');
    popup.id = 'result-extractor-popup';
    popup.setAttribute('role', 'menu');
    popup.setAttribute('aria-label', 'Data Extractors');
    const title = document.createElement('div');
    title.className = 'result-extractor-title';
    title.textContent = 'Data Extractors';
    popup.append(title);
    const rule = () => {
      const line = document.createElement('div');
      line.setAttribute('role', 'separator');
      line.className = 'result-header-menu-separator';
      popup.append(line);
    };
    const group = label => {
      const line = document.createElement('div');
      line.setAttribute('role', 'separator');
      line.className = 'result-header-menu-group';
      line.textContent = label;
      popup.append(line);
    };
    const item = (label, id, { checked = id === dataExtractor, role = 'menuitemradio', enabled = Boolean(id), run } = {}) => {
      const button = document.createElement('button'), check = document.createElement('span'), text = document.createElement('span');
      button.type = 'button'; button.tabIndex = -1;
      button.setAttribute('role', role);
      button.setAttribute('aria-checked', String(checked));
      button.disabled = !enabled;
      check.className = 'result-header-menu-check';
      check.textContent = checked ? '✓' : '';
      text.textContent = label;
      button.append(check, text);
      button.onclick = () => {
        if (run) { closeDataExtractors(true); run(); return; }
        dataExtractor = id;
        send('setDataExtractor', { extractor: id });
        closeDataExtractors(true);
      };
      popup.append(button);
    };
    group('Built-in');
    item('SQL Inserts', 'insert'); item('SQL Updates', 'sql-updates'); item('Where Clause', 'where-clause');
    rule();
    const skip = name => ({ checked: skippedColumns[name], role: 'menuitemcheckbox', enabled: true, run: () => { skippedColumns[name] = !skippedColumns[name]; send('setSkippedColumns', { ...skippedColumns }); } });
    item('Skip Computed Columns', undefined, skip('computed'));
    item('Skip Generated Columns', undefined, skip('generated'));
    group('CSV');
    for (const [id, label] of csvFormats) item(label, id);
    item('Configure CSV Formats…', 'configure', { role: 'menuitem', checked: false, run: () => send('configureCsvFormats') });
    group('Scripted');
    for (const [id, label, extension] of usualExtractors.slice(usualExtractors.findIndex(([id]) => id === 'csv-groovy'))) item(label, extension && id);
    rule();
    item('Go to Scripts Directory', undefined, { role: 'menuitem' });
    const note = document.createElement('div');
    note.className = 'result-extractor-note';
    note.textContent = 'Binary extractors (like Excel XLSX) are available in "Export Data" action';
    popup.append(note);
    document.body.append(popup);
    extractorCell = cell;
    popup.style.left = Math.max(4, Math.min(left, innerWidth - popup.offsetWidth - 4)) + 'px';
    popup.style.top = Math.max(4, Math.min(top, innerHeight - popup.offsetHeight - 4)) + 'px';
    (popup.querySelector('button[role="menuitemradio"][aria-checked="true"]:not(:disabled)') || popup.querySelector('button:not(:disabled)'))
      ?.focus({ preventScroll: true });
  }

  function tableCellFilter(cell, operator = 'eq') {
    const record = current(), position = cellPositions.get(cell);
    const browse = record?.result?.browse, model = record?.result?.edit;
    if (!browse || !model || position?.result !== record.id || position.inserted ||
        $('browse-tools').hidden || $('apply-browse').disabled) return;
    const column = model.columns[position.column];
    const value = record.result.rows[sourceRowIndex(cell)]?.[position.column];
    if (!column || value === undefined) return;
    const existing = browse.filters || [];
    const leaves = rules => rules.reduce((total, rule) =>
      total + (rule.logic ? leaves(rule.filters) : 1), 0);
    if (existing.length >= 20 || leaves(existing) >= 20) return;
    const literal = value === null ? null : String(value);
    if (literal !== null && new TextEncoder().encode(literal).length > 8192) return;
    let rule;
    if (operator === 'isNull' || operator === 'isNotNull' || literal === null && ['eq', 'ne'].includes(operator)) {
      rule = { column: column.name, operator: operator === 'ne' || operator === 'isNotNull' ? 'isNotNull' : 'isNull' };
    } else if (literal !== null && !['binary', 'json', 'unsupported'].includes(column.kind) &&
        (['eq', 'ne', 'lt', 'gt'].includes(operator) || column.kind === 'text' && ['contains', 'notContains'].includes(operator))) {
      rule = { column: column.name, operator, value: { kind: 'value', text: literal } };
    } else return;
    return { page: 0, pageSize: normalPageSize(browse), sort: browse.sort || [],
      filters: [...existing, rule] };
  }

  // Whether a column can be sorted. Query results sort their loaded rows; tables sort the columns their engine can order.
  function columnSortable(record, index) {
    const result = record?.result, info = result?.edit?.columns[index];
    if (!result || index < 0 || index >= result.columns.length) return false;
    if (!result.browse) return true;
    return Boolean(info && !['binary', 'json', 'unsupported'].includes(info.kind) &&
      (!result.browse.sortOptions?.columns || result.browse.sortOptions.columns.some(option => option.name === info.name)));
  }

  const sortThroughOrderBy = record => Boolean((record.tableQuery || record.result?.browse) && record.result && localFilterState(record).sortViaOrderBy);
  const appliedSort = record => !sortThroughOrderBy(record) ? localFilterState(record).sort : record.tableQuery ? record.tableQuery.sort : record.result.browse.sort || [];
  // ORDER BY names a table's columns. Sorting the loaded rows keeps the column's index too, because a query result can
  // have two columns of the same name.
  const sortRuleIndex = (record, rule) => Number.isInteger(rule.index) ? rule.index : record.result.columns.indexOf(rule.column);
  const columnSortRuleAt = (record, index) => appliedSort(record).findIndex(rule => sortThroughOrderBy(record)
    ? rule.column === record.result.columns[index] : sortRuleIndex(record, rule) === index);
  const columnSortRule = (record, index) => appliedSort(record)[columnSortRuleAt(record, index)];

  function sortBlocked(record) {
    if (record.tableQuery && sortThroughOrderBy(record)) return tableQueryBlocked(record);
    if (record.result.browse && $('browse-tools').hidden) return true;
    if (sortThroughOrderBy(record)) return $('apply-browse').disabled;
    return Boolean(record.editBusy || draft(record).pendingRequestId || editingCell?.id === record.id);
  }

  // Sorts one column. direction is 'asc', 'desc' or undefined to clear it. stacked keeps the other sorted columns,
  // as Add to ORDER BY and Clear Sorting do; otherwise the column becomes the only sort.
  function setColumnSort(record, index, direction, stacked) {
    if (!record?.result || sortBlocked(record)) return;
    const applied = appliedSort(record), previous = columnSortRule(record, index), column = record.result.columns[index];
    const other = stacked ? applied.filter(rule => rule !== previous) : [];
    if (direction && other.length >= 8) {
      $(record.result.browse ? 'browse-status' : 'message').textContent = 'Use at most eight sort columns.';
      return;
    }
    if (!direction && !previous) return;
    if (record.tableQuery && sortThroughOrderBy(record)) {
      queryTable(record, { order: [...other, ...(direction ? [{ column, direction }] : [])].map(rule => columnSql(record, rule.column) + (rule.direction === 'desc' ? ' DESC' : '')).join(', ') });
      return;
    }
    if (sortThroughOrderBy(record)) {
      const browse = record.result.browse;
      const sort = [...other, ...(direction ? [{ ...(previous || { column }), direction }] : [])];
      send('browseTable', { query: { page: 0, pageSize: normalPageSize(browse), sort, filters: browse.filters || [] } });
      return;
    }
    localFilterState(record).sort = [...other, ...(direction ? [{ column, index, direction }] : [])];
    render();
  }

  // A text of ORDER BY counts when a column has its mark from it. One that names expressions alone is left as it is.
  const isSorted = record => appliedSort(record).length > 0;
  const isMoved = layout => layout.order.some((index, place) => index !== place);
  /** Whether Reset View has something to put back: a hidden, sorted, moved or resized column. A pinned one keeps it on as well, though it stays pinned. */
  function canResetView(record) {
    if (record.state !== 'done' || !record.result?.columns.length) return false;
    const layout = resultLayout(record);
    if (layout.mode === 'tree') return false;
    // A sorting that is still being read would come back behind the reset.
    if (record.tableQuery && [askedTableQuery, nextTableQuery].some(query => query?.order) || isSorted(record) && sortBlocked(record)) return false;
    return isSorted(record) || layout.hidden.size > 0 || layout.pinned.size > 0 || isMoved(layout) || Object.keys(layout.widths).length > 0;
  }
  // Reset View: every column is there again at its place with its first width, and no column is sorted. Pinned columns, the local filter, the
  // chosen cell and the way the rows are shown stay.
  function resetView(record) {
    if (current() !== record || !canResetView(record)) return;
    if (isSorted(record)) {
      if (!sortThroughOrderBy(record)) localFilterState(record).sort = [];
      else if (record.tableQuery) queryTable(record, { order: '' });
      else send('browseTable', { query: { page: 0, pageSize: normalPageSize(record.result.browse), sort: [], filters: record.result.browse.filters || [] } });
    }
    updateResultLayout((layout, shown) => {
      layout.hidden.clear(); layout.widths = {}; layout.order = shown.result.columns.map((_, index) => index);
      saveColumnLayout(shown, layout);
    });
  }
  // Clicking a header's sort mark cycles ascending, descending and unsorted. Alt+click keeps the other sorted columns.
  function sortTableColumn(record, index, stacked) {
    const previous = columnSortRule(record, index);
    setColumnSort(record, index, previous?.direction === 'asc' ? 'desc' : previous?.direction === 'desc' ? undefined : 'asc', stacked);
  }

  // Select Column: every loaded cell of the column, as the original's header menu row and Ctrl+W do.
  function selectGridColumn(record, index) {
    if (gridLines.length && gridColumns.includes(index)) selectGridCells('all', new Set([index]), gridLines.at(-1).cell(index), gridLines[0].cell(index), false);
  }

  function findDataCell(position) {
    const grid = $('grid');
    if (position.mode === 'record') {
      return [...grid.querySelectorAll('dd.editable')].find(cell => {
        const candidate = cellPositions.get(cell);
        return sameCellRow(candidate, position) && candidate.column === position.column;
      });
    }
    const line = lineAt(position);
    return line && (line.cell(position.column) || line.cells[1]);
  }

  /** The cell that stands where the selected one stood. Rows that were read again, sorted or paged keep the selection at its place. */
  function cellAtPlace(position) {
    return position.mode === 'grid' && !position.window && Number.isInteger(position.place) ? lineWith(position.place)?.cell(position.column) : undefined;
  }

  const loadsRows = record => Boolean(draft(record).pendingRequestId || record.paging);
  /** A button that is drawn anew, hidden or disabled since it was pressed hands the focus to the grid, where the arrows go on. The grid keeps its own. */
  function keepPressedFocus(pressed) {
    const active = document.activeElement, grid = $('grid');
    if (!document.hasFocus() || active && active !== document.body && active !== pressed || editingCell || document.querySelector('dialog[open]')) return;
    if (active === pressed && !pressed.disabled && pressed.getClientRects().length || !grid.querySelector('table') || !grid.getClientRects().length) return;
    (gridTabCell?.isConnected ? gridTabCell : grid).focus({ preventScroll: true });
  }

  function restoreCellFocus(position) {
    if (!position) return;
    const cell = findDataCell(position), record = current();
    // While new rows load (ORDER BY, another page) the grid keeps the focus for them, as the original's grid does,
    // even when the focused row is not among the new rows.
    const loading = record?.id === position.result && loadsRows(record);
    const waited = [pendingCellFocus?.result, drawnLoading].includes(position.result);
    pendingCellFocus = loading ? position : undefined;
    if (cell) cell.focus({ preventScroll: true });
    else if (loading) return;
    else if (waited && gridTabCell?.isConnected) {
      const sameColumn = cellAtPlace(position) || Number.isInteger(position.column) && gridLines[0]?.cell(position.column);
      (sameColumn || gridTabCell).focus({ preventScroll: true });
    }
    else if (renderedWindow && current()?.id === position.result) $('grid').focus({ preventScroll: true });
    else focusResultTab(resultTabs().find(button => button.getAttribute('aria-selected') === 'true'));
  }

  function addRowEditActions(target, record, row) {
    const item = draft(record), model = record.result.edit, cellOpen = editingCell?.id === record.id;
    const remove = document.createElement('button');
    remove.textContent = row.deleted ? 'Undo' : '−';
    remove.title = row.deleted ? 'Undo row deletion' : 'Stage row deletion';
    remove.setAttribute('aria-label', `${row.deleted ? 'Restore' : 'Delete'} ${row.inserted ? 'new row' : 'row'} ${row.id}`);
    remove.disabled = cellOpen;
    remove.onclick = () => {
      if (row.inserted) item.inserts = item.inserts.filter(value => value.id !== row.id);
      else if (row.deleted) item.deletes.delete(row.id); else item.deletes.add(row.id);
      changed(record);
    };
    target.append(remove);
    if (row.inserted) return;
    const duplicate = document.createElement('button');
    duplicate.textContent = '⧉';
    duplicate.title = 'Stage a duplicate row without primary/generated keys';
    duplicate.setAttribute('aria-label', 'Duplicate row ' + row.id);
    duplicate.disabled = count(item) > 0 || model.insertable === false || cellOpen;
    duplicate.onclick = () => send('prepareBulk', { operation: 'duplicate', modelId: model.modelId, rowId: row.id });
    target.append(duplicate);
  }

  function addRelatedRowAction(target, record, row, compact = false) {
    const model = record.result.edit || record.result.relatedRows;
    const session = record.sessionState;
    if (!model || !row.id || row.inserted || !record.readOnly || session?.inTransaction || session?.needsReconnect ||
        session?.outcomeUnknown || record.closing || record.editBusy || record.hasDraft || record.review ||
        draft(record).pendingRequestId) return;
    const open = document.createElement('button');
    open.textContent = compact ? '↗' : 'Related Rows';
    open.title = 'Follow a foreign key or saved logical relationship from this row';
    open.setAttribute('aria-label', 'Open related rows for row ' + row.number);
    open.onclick = () => send('openRelatedRows', { modelId:model.modelId, rowId:row.id });
    target.append(open);
  }

  function renderRecord(record, row, columns, enabled) {
    if (!row) return;
    const card = document.createElement('section'), fields = document.createElement('dl');
    card.className = 'result-record';
    if (row.deleted) card.classList.add('result-record-deleted');
    fields.className = 'result-fields';
    const actions = document.createElement('div');
    actions.className = 'result-record-actions';
    if (enabled) addRowEditActions(actions, record, row);
    addRelatedRowAction(actions, record, row);
    if (actions.childElementCount) card.append(actions);
    for (const index of columns) {
      const name = document.createElement('dt'), value = document.createElement('dd');
      name.textContent = record.result.columns[index];
      registerDataCell(value, record, row, index, 'record');
      presentDataCell(value, record, row, index, enabled);
      fields.append(name, value);
    }
    card.append(fields);
    $('grid').append(card);
  }

  function columnPairs(result, values, columns) {
    const fields = document.createElement('dl');
    fields.className = 'result-fields';
    for (const index of columns) {
      const name = document.createElement('dt'), value = document.createElement('dd');
      name.textContent = result.columns[index];
      value.textContent = text(values[index]);
      if (values[index] === null) value.className = 'null';
      fields.append(name, value);
    }
    return fields;
  }

  // So many cells each of them shows within about a second. A row is a column of Transpose, and many columns take far longer than many rows.
  const SEEN_CELLS = { transpose: 20000, tree: 100000, text: 200000 }, SEEN_ACROSS = 1000, SEEN_TEXT = 4000000;
  function rowsSeen({ rows }, { mode }, columns) {
    const most = Math.min(rows.length, mode === 'transpose' ? SEEN_ACROSS : Infinity, Math.max(1, Math.floor(SEEN_CELLS[mode] / Math.max(1, columns.length))));
    // The tree makes the values of a row when it is opened.
    for (let at = 0, characters = 0; mode !== 'tree' && at < most; at++) {
      for (const index of columns) characters += typeof rows[at][index] === 'string' ? rows[at][index].length : 0;
      if (characters > SEEN_TEXT) return at + 1;
    }
    return most;
  }
  function renderSnapshot(record, result, layout) {
    // A pinned column goes to the front of the table only.
    const grid = $('grid'), columns = layout.order.filter(index => !layout.hidden.has(index));
    // These views have an element for everything they show, so they take only so many rows, and say so.
    const taken = rowsSeen(result, layout, columns), rows = result.rows.slice(0, taken);
    if (result.rows.length > taken) {
      const note = document.createElement('p');
      note.className = 'result-rows-note';
      note.setAttribute('role', 'note');
      note.textContent = `Only the first ${taken.toLocaleString('en-US')} of ${result.rows.length.toLocaleString('en-US')} rows are shown here. The table shows all of them.`;
      Object.assign(note.style, { margin: '0', padding: '4px 8px', position: 'sticky', left: '0', color: 'var(--vscode-descriptionForeground)' });
      grid.append(note);
    }
    if (layout.mode === 'tree') {
      const fragment = document.createDocumentFragment();
      for (const [index, row] of rows.entries()) {
        const item = document.createElement('details'), label = document.createElement('summary');
        label.textContent = 'Row ' + rowNumber(result, index);
        item.className = 'result-tree-row';
        item.append(label);
        item.ontoggle = () => {
          if (item.open && item.childElementCount === 1) item.append(columnPairs(result, row, columns));
        };
        fragment.append(item);
      }
      grid.append(fragment);
    } else if (layout.mode === 'text') {
      const output = document.createElement('pre');
      output.className = 'result-plain-text';
      const line = row => columns.map(index => typeof row[index] === 'number' ? text(row[index]) : JSON.stringify(row[index])).join('\t');
      output.textContent = [line(result.columns), ...rows.map(line)].join('\n');
      grid.append(output);
    } else {
      const table = document.createElement('table'), head = table.createTHead().insertRow(), body = table.createTBody();
      table.className = 'result-transpose';
      const label = document.createElement('th');
      label.textContent = 'Column';
      head.append(label);
      for (const [index] of rows.entries()) {
        const number = document.createElement('th');
        number.scope = 'col';
        number.textContent = 'Row ' + rowNumber(result, index);
        head.append(number);
      }
      for (const index of columns) {
        const row = body.insertRow(), name = document.createElement('th');
        name.scope = 'row';
        name.textContent = result.columns[index];
        row.append(name);
        for (const values of rows) {
          const cell = row.insertCell();
          presentValue(cell, values[index]);
          presentFormatted(cell, record, index, values[index]);
        }
      }
      grid.append(table);
    }
  }

  const chartPageSize = 24;
  const chartCountOps = new Set(['count', 'nonnull']);
  function chartFor(record, docked = false) {
    const revision = record.chart.revision;
    const store = docked ? dockedCharts : charts;
    let chart = store.get(record.id);
    if (chart?.revision !== revision) {
      const signature = JSON.stringify(record.result.columns);
      const numeric = record.chart.numeric || [];
      const defaults = docked && numeric.length
        ? { category: numeric[0], operation: 'values', measure: numeric.at(-1) }
        : { category: null, operation: 'count', measure: null };
      const previous = chart?.signature === signature ? chartOptions(chart) : defaults;
      chart = { revision, signature, shape: chart?.shape || (docked && numeric.length ? 'line' : 'bar'), ...previous, page: 0 };
      store.set(record.id, chart);
    }
    return chart;
  }
  const chartOptions = ({ category, operation, measure }) => ({ category, operation, measure });
  function useChart(record, chart, type) {
    const requestId = ++requestSequence;
    if (type === 'analyzeResult') {
      chart.pending = requestId;
      chart.analysis = chart.error = undefined;
      chart.page = 0;
    }
    vscode.postMessage({ type, id: record.id, revision: chart.revision, requestId, options: chartOptions(chart) });
  }
  const categoryText = group => group.category === null ? 'NULL' : group.category === '' ? '(empty text)' :
    group.negativeZero ? '-0' : typeof group.category === 'string' && /^(?:NULL|\(empty text\)|true|false|-?\d)/.test(group.category) ?
      JSON.stringify(group.category) : text(group.category);

  function drawResultChart(canvas, groups, axis, shape, docked = false) {
    const width = canvas.clientWidth, height = canvas.clientHeight, ratio = window.devicePixelRatio || 1;
    if (width < 25 || height < 25) return;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    const colors = getComputedStyle(document.body);
    const color = (name, fallback) => colors.getPropertyValue('--vscode-' + name).trim() || fallback;
    const left = Math.min(83, width / 5), right = width - 14, top = 16, bottom = height - 35;
    const step = (right - left) / Math.max(groups.length, 1);
    const x = index => left + (index + 0.5) * step;
    const y = position => bottom - position * (bottom - top);
    const origin = y(axis.zero);
    ctx.strokeStyle = color('panel-border', '#777');
    for (const position of [0, 0.25, 0.5, 0.75, 1]) {
      ctx.beginPath();
      ctx.moveTo(left, y(position));
      ctx.lineTo(right, y(position));
      ctx.stroke();
    }
    ctx.strokeStyle = color('foreground', '#bbb');
    ctx.beginPath();
    ctx.moveTo(left, origin);
    ctx.lineTo(right, origin);
    ctx.stroke();
    const positive = docked ? color('charts-red', '#e25e65') : color('charts-blue', '#3794ff');
    const negative = color('charts-orange', '#d18616');
    if (shape === 'line') {
      ctx.strokeStyle = positive;
      ctx.lineWidth = 2;
      ctx.beginPath();
      let connected = false;
      groups.forEach((group, index) => {
        if (group.position === null) { connected = false; return; }
        if (connected) ctx.lineTo(x(index), y(group.position));
        else ctx.moveTo(x(index), y(group.position));
        connected = true;
      });
      ctx.stroke();
    }
    groups.forEach((group, index) => {
      if (group.position === null) return;
      const pointX = x(index), pointY = y(group.position);
      ctx.fillStyle = pointY > origin ? negative : positive;
      if (shape === 'line') {
        ctx.beginPath();
        ctx.arc(pointX, pointY, 3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const barWidth = Math.min(40, step * 0.72);
        ctx.fillRect(pointX - barWidth / 2, Math.min(origin, pointY), barWidth, Math.max(2, Math.abs(origin - pointY)));
      }
    });
    ctx.fillStyle = color('foreground', '#bbb');
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    if (axis.minimum === axis.maximum) ctx.fillText(axis.minimum, left - 5, origin, left - 10);
    else {
      ctx.fillText(axis.maximum, left - 5, top, left - 10);
      ctx.fillText(axis.minimum, left - 5, bottom, left - 10);
      if (axis.zero > 0 && axis.zero < 1) ctx.fillText('0', left - 5, origin, left - 10);
    }
    ctx.textAlign = 'center';
    const cadence = Math.max(1, Math.ceil(groups.length / Math.max(1, Math.floor(width / 95))));
    for (let index = 0; index < groups.length; index += cadence) {
      const label = categoryText(groups[index]).replace(/\s+/g, ' ');
      ctx.fillText(label.length > 14 ? label.slice(0, 13) + '…' : label, x(index), bottom + 20, Math.min(88, step * cadence));
    }
  }
  function renderChart(record, busy, docked = false) {
    const chart = chartFor(record, docked), all = record.result.columns;
    if (docked) $('chart-panel-options').append($('chart-tools'));
    else if (centralTable) gridWorkspace.before($('chart-tools'));
    $('chart-tools').hidden = false;
    $('chart-shape').value = chart.shape;
    $('chart-operation').value = chart.operation;
    for (const option of $('chart-operation').options) option.disabled = !chartCountOps.has(option.value) && !record.chart.numeric.length;
    const choice = (name, index) => ({ value: String(index), label: (index + 1) + '. ' + name });
    options($('chart-category'), [{ value: '', label: chart.operation === 'values' ? 'Row numbers' : 'All rows' }, ...all.map(choice)],
      chart.category === null ? '' : String(chart.category));
    const measureIndexes = chart.operation === 'nonnull' ? all.map((_, index) => index) : record.chart.numeric;
    options($('chart-measure'), measureIndexes.map(index => choice(all[index], index)), String(chart.measure));
    $('chart-shape').disabled = $('chart-operation').disabled = $('chart-category').disabled = busy;
    $('chart-measure').disabled = busy || chart.operation === 'count';
    $('chart-export').disabled = busy || !chart.analysis;
    if (busy) {
      $('chart-status').textContent = 'Waiting for the current table action…';
      if (docked) chartPanelBody.textContent = $('chart-status').textContent;
      return;
    }
    if (!chart.analysis && !chart.error && !chart.pending) useChart(record, chart, 'analyzeResult');
    if (!chart.analysis) {
      $('chart-status').textContent = chart.error || 'Calculating captured results…';
      if (docked) chartPanelBody.textContent = $('chart-status').textContent;
      return;
    }
    const analysis = chart.analysis, target = docked ? chartPanelBody : $('grid');
    const coverage = analysis.page === undefined ? 'captured rows' : analysis.lastPage > analysis.page
      ? `captured rows on table pages ${analysis.page}–${analysis.lastPage}` : 'captured rows on table page ' + analysis.page;
    const partial = analysis.truncated || analysis.hasPrevious || (analysis.page !== undefined && analysis.hasNext !== false);
    $('chart-status').textContent = analysis.rows + ' ' + coverage + ' · ' + analysis.groups.length + ' plotted categories' +
      (partial ? ' · preview can omit other rows' : '') +
      (analysis.uncommitted ? ' · includes this session’s uncommitted values' : '');
    const groupStart = docked ? 0 : chart.page * chartPageSize;
    const groups = docked ? analysis.groups : analysis.groups.slice(groupStart, groupStart + chartPageSize);
    if (!groups.length) return;
    const panel = document.createElement('section'), extent = document.createElement('div'), canvas = document.createElement('canvas');
    panel.className = 'chart-panel';
    extent.className = 'chart-extent';
    extent.textContent = 'Vertical scale · minimum ' + analysis.axis.minimum + ' · maximum ' + analysis.axis.maximum;
    canvas.className = 'result-chart-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    panel.append(extent, canvas);
    if (!docked && analysis.groups.length > chartPageSize) {
      const controls = document.createElement('div'), range = document.createElement('span');
      controls.className = 'chart-navigation';
      range.textContent = `${groupStart + 1}–${groupStart + groups.length} of ${analysis.groups.length} categories`;
      for (const [delta, name] of [[-1, 'Previous Categories'], [1, 'Next Categories']]) {
        const button = document.createElement('button');
        button.textContent = name;
        button.disabled = delta < 0 ? chart.page === 0 : groupStart + groups.length >= analysis.groups.length;
        button.onclick = () => { chart.page += delta; render(); };
        controls.append(button);
      }
      controls.append(range);
      panel.append(controls);
    }
    const table = document.createElement('table');
    table.className = 'chart-data';
    const heading = table.createTHead().insertRow(), body = table.createTBody();
    for (const label of [analysis.category, 'Rows', ...(chart.operation !== 'count' ? ['Non-NULL'] : []), 'Exact value']) {
      const cell = document.createElement('th');
      cell.scope = 'col';
      cell.textContent = label;
      heading.append(cell);
    }
    for (const group of groups) {
      const row = body.insertRow();
      for (const value of [categoryText(group), group.rows, ...(chart.operation !== 'count' ? [group.nonNull] : []), group.value]) {
        presentValue(row.insertCell(), value);
      }
    }
    panel.append(table);
    target.append(panel);
    const draw = () => drawResultChart(canvas, groups, analysis.axis, chart.shape, docked);
    draw();
    chartObserver = new ResizeObserver(draw);
    chartObserver.observe(canvas);
  }

  function mapView(record) {
    const revision = record.chart.revision;
    let view = maps.get(record.id);
    if (view?.revision !== revision) {
      const prior = view?.column;
      view = { revision, column: record.mapColumns.includes(prior) ? prior : record.mapColumns[0] };
      maps.set(record.id, view);
    }
    return view;
  }

  function requestMap(record, column) {
    const view = { revision: record.chart.revision, column, pending: ++requestSequence };
    maps.set(record.id, view);
    vscode.postMessage({ type: 'mapResult', id: record.id, revision: view.revision, column, requestId: view.pending });
  }

  function mapButton(label, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = action;
    return button;
  }

  function mapSelect(parent, name, values, selected, change) {
    const label = document.createElement('label'), select = document.createElement('select');
    label.append(name, select);
    options(select, values, selected);
    select.onchange = () => change(select.value);
    parent.append(label);
    return select;
  }

  function mapFit(extent, canvas, geographic) {
    const [west, south, east, north] = extent;
    const minimum = geographic ? 0.06 : 0.0001;
    const scale = Math.min((canvas.clientWidth - 52) / Math.max(east - west, minimum),
      (canvas.clientHeight - 46) / Math.max(north - south, minimum));
    return { x: (west + east) / 2, y: (south + north) / 2, scale: Math.max(1e-12, scale) };
  }

  function mapStep(span) {
    const power = 10 ** Math.floor(Math.log10(span));
    return power * ([1, 2, 5, 10].find(factor => factor * power >= span) || 10);
  }

  const mapLongitude = x => x - 360 * Math.floor((x + 180) / 360);

  function renderMapCanvas(canvas, features, land, frame, selected, geographic) {
    const width = canvas.clientWidth, height = canvas.clientHeight, ratio = window.devicePixelRatio || 1;
    if (width < 60 || height < 60) return [];
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return [];
    ctx.scale(ratio, ratio);
    const colors = getComputedStyle(document.body);
    const color = (name, fallback) => colors.getPropertyValue('--vscode-' + name).trim() || fallback;
    const x = value => width / 2 + (value - frame.x) * frame.scale;
    const y = value => height / 2 - (value - frame.y) * frame.scale;
    const centerOffset = center => 360 * Math.round((frame.x - center) / 360);
    const offsets = center => {
      const offset = centerOffset(center);
      return geographic ? [offset - 360, offset, offset + 360] : [0];
    };
    const left = geographic ? Math.max(0, x(frame.x - 180)) : 0;
    const right = geographic ? Math.min(width, x(frame.x + 180)) : width;
    const top = geographic ? Math.max(0, y(90)) : 0;
    const bottom = geographic ? Math.min(height, y(-90)) : height;
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, right - left, bottom - top);
    ctx.clip();
    function path(rings, offset, closed) {
      const result = new Path2D();
      for (const points of rings) {
        for (const [index, [longitude, latitude]] of points.entries()) {
          const drawX = x(longitude + offset), drawY = y(latitude);
          if (index === 0) result.moveTo(drawX, drawY);
          else result.lineTo(drawX, drawY);
        }
        if (closed) result.closePath();
      }
      return result;
    }
    if (geographic) {
      ctx.fillStyle = color('editorWidget-background', '#eaf2f8');
      ctx.fillRect(left, top, right - left, bottom - top);
      ctx.fillStyle = color('descriptionForeground', '#708e9f');
      ctx.strokeStyle = color('descriptionForeground', '#84909b');
      ctx.lineWidth = 0.75;
      for (const offset of offsets(0)) for (const polygon of land) {
        const coastline = path(polygon, offset, true);
        ctx.globalAlpha = 0.43;
        ctx.fill(coastline, 'evenodd');
        ctx.globalAlpha = 0.78;
        ctx.stroke(coastline);
      }
      ctx.globalAlpha = 1;
    }
    const gridStep = mapStep(Math.max(width, height) / (frame.scale * 8));
    const dx = width / frame.scale / 2, dy = height / frame.scale / 2;
    ctx.strokeStyle = color('panel-border', '#57616a');
    ctx.fillStyle = color('descriptionForeground', '#aeb8c0');
    ctx.font = '10px sans-serif';
    function tick(value, horizontal) {
      if (!geographic) return Number(value.toPrecision(5)).toString();
      const coord = horizontal ? mapLongitude(value) : value;
      const number = Number(Math.abs(coord).toFixed(5));
      return number === 0 ? '0°' : number + '°' + (horizontal ? coord < 0 ? 'W' : 'E' : coord < 0 ? 'S' : 'N');
    }
    const grid = (center, halfSpan, horizontal) => {
      const first = Math.ceil((center - halfSpan) / gridStep) * gridStep;
      for (let index = 0; index < 16; index++) {
        const value = first + index * gridStep;
        if (value > center + halfSpan) break;
        if (geographic && !horizontal && Math.abs(value) > 90) continue;
        const pixel = horizontal ? x(value) : y(value);
        ctx.beginPath();
        ctx.moveTo(horizontal ? pixel : 0, horizontal ? 0 : pixel);
        ctx.lineTo(horizontal ? pixel : width, horizontal ? height : pixel);
        ctx.stroke();
        ctx.fillText(tick(value, horizontal), horizontal ? pixel + 5 : left + 6,
          horizontal ? top + 14 : Math.max(top + 10, pixel - 4));
      }
    };
    grid(frame.x, dx, true);
    grid(frame.y, dy, false);
    const hit = [];
    for (const feature of features) for (const part of feature.parts) {
      const first = part.rings?.[0][0] ?? part.points[0];
      const isSelected = feature.row === selected;
      ctx.strokeStyle = ctx.fillStyle = isSelected ? color('charts-orange', '#f59c42') : color('charts-blue', '#3794ff');
      ctx.lineWidth = isSelected ? 3 : 1.65;
      for (const offset of offsets(first[0])) {
        let shape;
        if (part.type === 'point') {
          shape = new Path2D();
          shape.arc(x(first[0] + offset), y(first[1]), isSelected ? 6 : 4, 0, Math.PI * 2);
          ctx.fill(shape);
        } else {
          shape = path(part.rings ?? [part.points], offset, part.type === 'polygon');
          if (part.type === 'polygon') {
            ctx.globalAlpha = 0.27;
            ctx.fill(shape, 'evenodd');
            ctx.globalAlpha = 1;
          }
          ctx.stroke(shape);
        }
        hit.push({ shape, row: feature.row, filled: part.type !== 'line' });
      }
    }
    const ratioAtCenter = geographic ? 111.32 * Math.cos(frame.y * Math.PI / 180) : 1;
    if (ratioAtCenter > 0.01) {
      const distance = mapStep(Math.min(95, (right - left) * 0.16) * ratioAtCenter / frame.scale / 2);
      const bar = distance * frame.scale / ratioAtCenter;
      ctx.strokeStyle = ctx.fillStyle = color('foreground', '#eee');
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(right - 14 - bar, bottom - 14);
      ctx.lineTo(right - 14, bottom - 14);
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText((geographic ? '≈ ' : '') + Number(distance.toPrecision(5)) + (geographic ? ' km' : ' units'),
        right - 14, bottom - 20);
    }
    ctx.restore();
    ctx.lineWidth = 10;
    return hit.map(item => ({ row: item.row, contains(px, py) {
      return px >= left && px <= right && py >= top && py <= bottom &&
        (item.filled && ctx.isPointInPath(item.shape, px * ratio, py * ratio, 'evenodd') ||
          ctx.isPointInStroke(item.shape, px * ratio, py * ratio));
    } }));
  }

  function renderMap(record, layout, busy) {
    const view = mapView(record);
    const panel = document.createElement('section'), controls = document.createElement('div'), status = document.createElement('div');
    panel.className = 'result-map-panel';
    panel.setAttribute('aria-label', 'Captured result map');
    controls.className = 'map-controls';
    status.className = 'map-status';
    status.setAttribute('role', 'status');
    panel.append(controls, status);
    $('grid').append(panel);
    mapSelect(controls, 'Geometry column', record.mapColumns.map(index => ({
      value: String(index), label: record.result.columns[index] + ' · column ' + (index + 1)
    })), String(view.column), value => { requestMap(record, Number(value)); render(); }).disabled = busy;
    if (busy) { status.textContent = 'Finish the current result action before viewing its map.'; return; }
    if (!view.map) {
      if (!view.pending && !view.error) requestMap(record, view.column);
      status.textContent = view.error || 'Reading captured geometries…';
      return;
    }
    const { groups, land, mappedRows, rows, outsideLimit, omitted, partial } = view.map;
    status.textContent = [mappedRows + ' of ' + rows + ' captured rows mapped', ...(partial ? ['partial result'] : []),
      ...omitted.map(({ reason, count }) => count + ' ' + reason), ...(outsideLimit ? [outsideLimit + ' beyond map row limit'] : [])].join(' · ');
    if (!groups.length) return;
    const group = groups.find(item => item.kind === view.kind) || groups[0], geographic = group.kind === 'geographic';
    view.kind = group.kind;
    if (groups.length > 1) mapSelect(controls, 'Coordinates', groups.map(({ kind }) => ({
      value: kind, label: kind === 'geographic' ? 'Geographic' : 'Cartesian SRID 0'
    })), view.kind, value => { view.kind = value; view.frame = undefined; view.selected = undefined; render(); });
    const featureLabel = feature => 'Row ' + rowNumber(record.result, feature.row) + ' · ' + feature.family + ' · SRID ' + feature.srid;
    const selected = () => group.features.find(item => item.row === view.selected);
    if (!selected()) view.selected = group.features[0].row;
    const rowPicker = mapSelect(controls, 'Feature', group.features.map(item => ({ value: String(item.row), label: featureLabel(item) })),
      String(view.selected), value => { view.selected = Number(value); draw(); });
    const canvas = document.createElement('canvas'), note = document.createElement('div');
    canvas.className = 'result-map-canvas';
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Geometry map. Use arrow keys to pan, plus and minus to zoom, or Home to fit captured rows.');
    note.className = 'map-status';
    note.textContent = geographic ? 'Longitude/latitude · EPSG:4326 and reprojected 3857 · Made with Natural Earth' : 'Cartesian XY · SRID 0';
    panel.append(canvas, note);
    let hits = [], drag;
    function draw() {
      if (canvas.clientWidth < 60 || canvas.clientHeight < 60) return;
      view.frame ||= mapFit(group.extent, canvas, geographic);
      hits = renderMapCanvas(canvas, group.features, land, view.frame, view.selected, geographic);
    }
    function fit(extent = group.extent) { view.frame = mapFit(extent, canvas, geographic); draw(); }
    function zoom(multiplier) {
      if (!view.frame) return;
      const minimum = geographic ? Math.min(0.5, mapFit([-180, -90, 180, 90], canvas, true).scale) : 1e-12;
      view.frame.scale = Math.max(minimum, Math.min(1e7, view.frame.scale * multiplier));
      draw();
    }
    function pan(dx, dy) {
      if (!view.frame) return;
      const limit = geographic ? 90 : 2e12;
      view.frame.x += dx / view.frame.scale;
      view.frame.y = Math.max(-limit, Math.min(limit, view.frame.y + dy / view.frame.scale));
      if (geographic) view.frame.x = mapLongitude(view.frame.x);
      else view.frame.x = Math.max(-limit, Math.min(limit, view.frame.x));
      draw();
    }
    controls.append(mapButton('Fit Rows', () => fit()), mapButton('Zoom In', () => zoom(1.5)),
      mapButton('Zoom Out', () => zoom(1 / 1.5)), mapButton('Open Record', () => {
        layout.row = view.selected;
        layout.mode = 'record';
        persist();
        render();
      }));
    if (geographic) controls.append(mapButton('World', () => fit([-180, -90, 180, 90])));
    canvas.addEventListener('keydown', event => {
      const actions = { ArrowLeft: () => pan(-42, 0), ArrowRight: () => pan(42, 0), ArrowUp: () => pan(0, 42),
        ArrowDown: () => pan(0, -42), Home: () => fit(), '+': () => zoom(1.5), '=': () => zoom(1.5),
        '-': () => zoom(1 / 1.5) };
      if (actions[event.key]) { event.preventDefault(); actions[event.key](); }
    });
    canvas.addEventListener('wheel', event => {
      event.preventDefault();
      zoom(event.deltaY < 0 ? 1.25 : 0.8);
    }, { passive: false });
    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      drag = { x: event.clientX, y: event.clientY, moved: false };
    });
    canvas.addEventListener('pointermove', event => {
      if (!drag) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 3) return;
      drag = { x: event.clientX, y: event.clientY, moved: true };
      pan(-dx, dy);
    });
    canvas.addEventListener('pointercancel', () => { drag = undefined; });
    canvas.addEventListener('pointerup', event => {
      if (drag && !drag.moved) {
        const { left, top } = canvas.getBoundingClientRect();
        const feature = hits.findLast(item => item.contains(event.clientX - left, event.clientY - top));
        if (feature) { view.selected = feature.row; rowPicker.value = String(feature.row); draw(); }
      }
      drag = undefined;
    });
    draw();
    mapObserver = new ResizeObserver(draw);
    mapObserver.observe(canvas);
  }

  function renderResultLayout(record, layout, rows, { busy, needsDraftView }) {
    const result = record.result, order = columnOrder(layout);
    const visible = order.filter(index => !layout.hidden.has(index));
    if ((needsDraftView && !editableModes.has(layout.mode)) || !result.columns.length ||
        layout.mode === 'map' && !record.mapColumns?.length) layout.mode = 'grid';
    const selector = $('result-view');
    selector.value = layout.mode;
    selector.disabled = busy || !result.columns.length;
    for (const option of selector.options) option.disabled = needsDraftView && !editableModes.has(option.value) ||
      option.value === 'map' && !record.mapColumns?.length;
    selector.title = needsDraftView ? 'Apply or discard drafts before using snapshot views.' : '';
    $('result-layout').hidden = !result.columns.length;
    $('result-row-navigation').hidden = layout.mode !== 'record' || !rows.length;
    layout.row = Math.max(0, Math.min(layout.row, rows.length - 1));
    const row = rows[layout.row];
    $('result-row-status').textContent = row ?
      `${row.inserted ? 'New row' : 'Row'} ${row.number} · ${layout.row + 1} of ${rows.length}${row.inserted ? ' · local draft' : ' captured'}${row.deleted ? ' · deletion staged' : ''}` : '';
    $('result-row-previous').disabled = busy || layout.row <= 0;
    $('result-row-next').disabled = busy || layout.row >= rows.length - 1;
    renderColumns(record, layout, order, visible);
    return visible;
  }

  function renderGrid(active, result, rows, enabled, layout, columns, pageRows, scrolled) {
    const table = document.createElement('table'), head = table.createTHead().insertRow();
    const multiline = active.multilinePlan;
    if (multiline) table.classList.add('result-grid-plan');
    const corner = document.createElement('th');
    corner.className = 'row-number';
    head.append(corner);
    const pins = new Map();
    const lastPinned = columns.filter(index => layout.pinned.has(index)).at(-1);
    const lastRowNumber = rows.reduce((max, row) => Math.max(max, row.number || 0), 1);
    const direct = directEditing(active), failed = failedGridRows(active);
    const numberWidth = enabled && !direct ? 104 : 22 + String(lastRowNumber).length * 4;
    let width = numberWidth;
    corner.style.width = numberWidth + 'px';
    for (const index of columns) {
      if (layout.pinned.has(index)) pins.set(index, width);
      width += columnWidth(layout, index);
    }
    table.classList.add('result-grid-sized');
    table.style.width = width + 'px';
    const pin = (cell, index) => {
      if (pins.has(index)) {
        cell.classList.add('result-pinned');
        if (index === lastPinned) {
          cell.classList.add('result-pinned-end');
          // One gray line, with the keyboard in the grid or not.
          cell.style.boxShadow = 'inset -1px 0 color-mix(in srgb, var(--vscode-foreground) 45%, var(--vscode-editor-background))';
        }
        cell.style.left = pins.get(index) + 'px';
      }
    };
    for (const index of columns) {
      const th = document.createElement('th');
      th.textContent = result.columns[index];
      const words = detectedBinary(active, index);
      if (words) { const mark = document.createElement('span'); mark.className = 'result-column-detected'; mark.textContent = words === 'uuid' ? ' (UUID)' : ' (Text)'; th.append(mark); }
      th.scope = 'col';
      th.dataset.resultColumn = String(index);
      const info = result.edit?.columns[index];
      th.dataset.columnMark = info?.primaryKey ? 'primary' : info?.foreignKey ? 'foreign' : 'plain';
      if (info) th.title = `${info.type}${info.primaryKey ? ' · primary key (updates disabled)' : ''}${info.generated ? ' · generated (read only)' : ''}`;
      if (columnSortable(active, index)) {
        const name = result.columns[index];
        const applied = appliedSort(active);
        const position = columnSortRuleAt(active, index);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'result-sort-indicator';
        button.dataset.direction = position < 0 ? 'none' : applied[position].direction;
        // The order of the columns matters only when several are sorted.
        button.dataset.level = position < 0 || applied.length < 2 ? '' : String(position + 1);
        button.setAttribute('aria-label', `Sort ${name}`);
        const adds = dataEditorPreferences.addColumnsByClick;
        button.setAttribute('aria-description', adds ? 'Click to cycle sorting and keep the other sort columns. Alt+click sorts by this column alone.' : 'Click to cycle sorting. Alt+click keeps other sort columns.');
        button.title = position < 0 ? adds ? 'Click to add to sorting · Alt+click to sort by this column alone' : 'Sort ascending · Alt+click to add to sorting'
          : `${applied[position].direction === 'asc' ? 'Ascending' : 'Descending'} · sort level ${position + 1}`;
        button.disabled = sortBlocked(active);
        button.onclick = event => sortTableColumn(active, index, event.altKey !== dataEditorPreferences.addColumnsByClick);
        th.append(button);
      }
      const localFilter = localFilterState(active);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'result-local-filter-icon';
      button.setAttribute('aria-label', `Local Filter ${result.columns[index]}`);
      button.setAttribute('aria-pressed', String(localFilter.rules.has(index)));
      button.setAttribute('aria-expanded', 'false');
      button.setAttribute('aria-controls', 'result-local-filter-popup');
      button.setAttribute('aria-haspopup', 'dialog');
      button.title = 'Filter loaded values in this column';
      button.disabled = localFilterBlocked(active);
      button.onclick = () => openLocalFilterPopup(active, index, button);
      th.append(button, columnResizer(active, index, th, table));
      th.style.width = columnWidth(layout, index) + 'px';
      pin(th, index);
      head.append(th);
    }
    const body = table.createTBody(), isWhole = rows.length * columns.length <= WHOLE || Boolean(result.browse);
    const make = (line, tr = document.createElement('tr')) => {
      const { row, index: rowIndex } = line;
      line.tr = tr;
      lineOfRow.set(tr, line);
      tr.dataset.resultRowIndex = rowIndex;
      if (!row.inserted) tr.dataset.sourceRow = String(row.index);
      tr.hidden = line.isHidden;
      if (!isWhole) tr.setAttribute('aria-rowindex', line.at + 2);
      // Every second shown row is marked for Alternate row colors; rows a filter or page hides do not count.
      if (!line.isHidden && line.at % 2 === 1) tr.classList.add('result-row-alternate');
      if (result.browse?.window) tr.dataset.snapshotRow = row.number;
      tr.onpointerdown = () => { layout.row = rowIndex; };
      if (row.deleted) tr.classList.add('deleted');
      if (row.inserted) tr.classList.add('inserted');
      const number = tr.insertCell();
      number.className = 'row-number';
      // Letters of another font, as Korean ones or the ⏎, and a check box do not make a row higher than its neighbours. It is as high as a line
      // with the space and the border of a cell, also without a number.
      if (!result.browse && !multiline) tr.style.height = 'calc(1lh + 7px)';
      markGridRow(tr, active, row, failed);
      if (enabled && !direct) addRowEditActions(number, active, row);
      addRelatedRowAction(number, active, row, true);
      for (const index of columns) {
        const td = tr.insertCell();
        td.tabIndex = -1;
        td.dataset.resultCell = '';
        td.dataset.resultColumn = String(index);
        if (!result.browse && !multiline) td.style.lineHeight = LINE;
        registerDataCell(td, active, row, index, 'grid');
        fillGridCell(td, active, row, index, gridSheet.isEnabled);
        pin(td, index);
      }
    };
    const every = rows.map((row, index) => new GridLine(active, row, index));
    for (const line of every) line.isHidden = !localFilterVisible(active, line.row) || Boolean(pageRows && !pageRows.has(line.row));
    gridColumns = columns;
    gridSheet = { body, make, every, pageRows, isWhole, isEnabled: enabled, gaps: new WeakMap(),
      // A column is never so wide that 2,048 characters could be seen, and many cells with all of a long value would fill the memory.
      characters: Math.max(2048, Math.floor(4000000 / Math.max(1, rows.length * columns.length))), drawn: new Set(), from: 0, to: 0 };
    useLines(every.filter(line => !line.isHidden));
    // The empty space changes with the drawn rows, and the browser is not to scroll for that.
    $('grid').style.overflowAnchor = isWhole ? '' : 'none';
    if (isWhole) for (const line of every) make(line, body.insertRow()); else putLines(gridSheet.drawn);
    $('grid').append(table);
    if (!isWhole) {
      table.setAttribute('aria-rowcount', gridLines.length + 1);
      $('grid').scrollTop = scrolled;
      drawSheet();
      sheetObserver ??= new ResizeObserver(() => drawSheet());
      sheetObserver.observe($('grid'));
    }
    restoreGridSelection(active);
    const selected = selectedCells.get(active.id);
    const preferred = selected && (findDataCell(selected) || cellAtPlace(selected));
    const first = gridLines[0]?.cells[1];
    // Rows open without a selected cell. Tab still reaches the first one.
    if (!selected && first) first.tabIndex = 0;
    else setGridTabCell(preferred || first);
    if (!gridTabCell) $('grid').tabIndex = 0;
    chooseAskedColumn(active, result, first);
  }
  // A column row of Search Everywhere opens its table with the first cell of that column chosen, as DataGrip 2026.3 did. Once for each request.
  function chooseAskedColumn(active, result, first) {
    const asked = active.chosenColumn, index = asked ? result.columns.indexOf(asked.name) : -1;
    if (!asked || chosenColumns.get(active.id) === asked.at || index < 0 || !first) return;
    const cell = lineOf(first)?.cell(index);
    if (!cell) return;
    chosenColumns.set(active.id, asked.at);
    setGridTabCell(cell);
    // The drawing gives the focus back to the cell that had it; the asked one takes it after that.
    const position = cellPositions.get(cell);
    queueMicrotask(() => { const again = findDataCell(position); if (again) { setGridTabCell(again); again.focus({ preventScroll: false }); } });
  }

  function resultTabs() {
    return [...$('tabs').querySelectorAll('button[role="tab"]:not(:disabled)')];
  }
  function focusResultTab(button) {
    for (const tab of resultTabs()) tab.tabIndex = tab === button ? 0 : -1;
    (button || $('tabs')).focus();
  }
  function renderResultTabs(active) {
    const list = $('tabs'), panel = $('result-content'), previous = document.activeElement;
    const restore = list.contains(previous) && previous !== list;
    const focused = restore ? previous.id : undefined;
    list.replaceChildren(...visibleHistory().map(record => {
      const button = document.createElement('button'), label = record.tabName || record.tableLabel || 'Result ' + record.id;
      const selected = record.id === currentId;
      button.id = 'query-result-' + record.id;
      button.textContent = label + (record.state === 'running' ? ' …' : record.state === 'error' ? ' !' : '');
      if (outputSurface) signBefore(button, '▦');
      button.className = selected ? 'active' : '';
      button.title = record.sql;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', String(selected));
      button.setAttribute('aria-controls', panel.id);
      button.tabIndex = selected ? 0 : -1;
      if (record.tabPinned) { button.classList.add('retained'); button.setAttribute('aria-label', label + ' (pinned)'); }
      button.disabled = Boolean(editingCell && record.id !== editingCell.id);
      button.onclick = () => {
        currentId = record.id;
        vscode.postMessage({ type: 'selectResult', id: currentId });
        if (outputSurface && document.body.dataset.resultPane !== 'result') showDatabaseOutput(false);
        render();
        focusResultTab($(button.id));
      };
      if (outputSurface) {
        const close = document.createElement('span');
        close.className = 'result-tab-close';
        close.setAttribute('aria-hidden', 'true');
        close.textContent = '×';
        close.title = 'Close. Alt+Click to Close Others';
        close.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          if (event.altKey) closeResultTabs(visibleHistory().filter(item => item.id !== record.id));
          else closeResultTab(record.id);
        });
        button.append(close);
        button.addEventListener('contextmenu', event => {
          event.preventDefault();
          openResultTabMenu(record, button, event.clientX, event.clientY);
        });
        button.addEventListener('keydown', event => {
          if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
          event.preventDefault();
          event.stopPropagation();
          openResultTabMenu(record, button);
        });
      }
      return button;
    }));
    if (active) {
      panel.setAttribute('aria-labelledby', 'query-result-' + active.id);
      panel.removeAttribute('aria-label');
    } else {
      panel.removeAttribute('aria-labelledby');
      panel.setAttribute('aria-label', 'Query result');
    }
    $('focus-query-editor').hidden = !active?.hasQueryEditor;
    if (restore) {
      const tabs = resultTabs();
      focusResultTab(tabs.find(button => button.id === focused) || tabs.find(button => button.tabIndex === 0));
    }
  }
  function returnToQuery() {
    const record = current();
    if (record?.hasQueryEditor) vscode.postMessage({ type: 'focusQueryEditor', id: record.id });
  }

  function closeQuerySqlPopup(restoreFocus = false) {
    const popup = $('result-query-sql-popup');
    querySqlPopupResultId = undefined;
    if (popup.open) popup.close();
    $('show-result-sql').setAttribute('aria-expanded', 'false');
    if (restoreFocus && !$('show-result-sql').hidden) $('show-result-sql').focus();
  }

  function renderResultSql(active) {
    const available = Boolean(active?.sql?.trim() && (centralTable || active.state === 'done'));
    if (!available || sqlPreviewResultId !== active.id) sqlPreviewResultId = undefined;
    const button = $('show-result-sql');
    if (centralTable) {
      const expanded = available && sqlPreviewResultId === active.id;
      button.hidden = !available;
      button.disabled = !available;
      button.textContent = expanded ? 'Hide Result SQL' : 'Show Result SQL';
      button.setAttribute('aria-expanded', String(expanded));
      $('result-sql').hidden = !expanded;
      $('result-sql-text').textContent = expanded ? active.sql : '';
      return;
    }
    if (!available || querySqlPopupResultId !== active.id) closeQuerySqlPopup();
    button.hidden = !available;
    button.disabled = !available;
    button.textContent = 'SQL';
    button.setAttribute('aria-expanded', String(available && querySqlPopupResultId === active.id));
    $('result-query-sql-text').textContent = active && querySqlPopupResultId === active.id ? active.sql : '';
    $('result-query-sql-note').hidden = !active?.sqlTruncated;
    const canReturn = Boolean(active?.hasQueryEditor);
    $('result-query-sql-locate').disabled = !canReturn;
    $('result-query-sql-run').disabled = !canReturn || !workspaceTrusted || Boolean(active.sqlTruncated);
    $('result-query-sql-copy').disabled = Boolean(active?.sqlTruncated);
    $('result-sql').hidden = true;
    $('result-sql-text').textContent = '';
  }

  // A message about any result draws the grid anew. A menu or popup that stands over it stays, as in the original: it is opened again over the cell or the head that is there now.
  let drawnColumns = [];
  function popupsOverGrid(record) {
    const focused = document.activeElement, columns = drawnColumns, found = [];
    const placeOf = menu => {
      const buttons = [...menu.querySelectorAll('button')], row = buttons.indexOf(focused);
      return { left: parseFloat(menu.style.left), top: parseFloat(menu.style.top), scroll: menu.scrollTop, row, label: buttons[row]?.textContent };
    };
    const takePlace = (menu, { scroll, row, label }) => {
      menu.scrollTop = scroll;
      const button = menu.querySelectorAll('button')[row];
      if (button && !button.disabled && button.textContent === label) button.focus({ preventScroll: true });
    };
    const cell = menuCell && cellPositions.get(menuCell), dataCell = position => {
      const found = findDataCell(position);
      return found && cellPositions.get(found)?.column === position.column ? found : undefined;
    };
    if (cell?.mode === 'grid' && cell.result === record?.id) {
      const menu = $('result-cell-menu'), at = placeOf(menu), name = columns[cell.column], under = document.getElementById('result-cell-submenu');
      const parent = under && { row: [...menu.querySelectorAll('button')].indexOf(cellSubmenuParent), label: cellSubmenuParent.textContent, at: placeOf(under) };
      found.push(now => {
        const next = now.result.columns[cell.column] === name && dataCell(cell);
        if (!next || !openCellMenu(next, at.left, at.top)) return;
        takePlace(menu, at);
        const button = parent && menu.querySelectorAll('button')[parent.row];
        if (!button || button.disabled || button.textContent !== parent.label) return;
        button.click();
        const submenu = document.getElementById('result-cell-submenu');
        if (submenu && parent.at.row >= 0) takePlace(submenu, parent.at);
        else button.focus({ preventScroll: true });
      });
    }
    if (headerColumn && headerColumn.id === record?.id) {
      const { index } = headerColumn, menu = $('result-header-menu'), at = placeOf(menu), name = columns[index], under = document.getElementById('result-header-submenu'), inside = under && placeOf(under);
      found.push(now => {
        if (now.result.columns[index] !== name) return;
        openHeaderMenu(now, index, at.left, at.top);
        takePlace(menu, at);
        const parent = inside && menu.querySelector('[aria-haspopup="menu"]');
        if (!parent) return;
        parent.click();
        if (inside.row >= 0) takePlace(document.getElementById('result-header-submenu'), inside);
        else parent.focus({ preventScroll: true });
      });
    }
    if (localFilterPopup && localFilterPopup.id === record?.id) {
      const { index } = localFilterPopup, popup = $('result-local-filter-popup'), search = $('result-local-filter-search'), list = $('result-local-filter-values'), name = columns[index];
      const { value, selectionStart, selectionEnd } = search, { left, top } = popup.style, scroll = list.scrollTop, box = focused?.type === 'checkbox' && list.contains(focused) ? focused.getAttribute('aria-label') : undefined;
      found.push(now => {
        const anchor = now.result.columns[index] === name && $('grid').querySelector(`th[data-result-column="${index}"] .result-local-filter-icon`);
        if (!anchor) return;
        openLocalFilterPopup(now, index, anchor);
        if (!localFilterPopup) return;
        Object.assign(popup.style, { left, top });
        search.value = value;
        search.oninput();
        search.setSelectionRange(selectionStart, selectionEnd);
        list.scrollTop = scroll;
        if (focused === $('result-local-filter-select-all')) focused.focus();
        else if (box !== undefined) [...list.querySelectorAll('input')].find(item => item.getAttribute('aria-label') === box)?.focus({ preventScroll: true });
      });
    }
    // The list of the targets and that of the extractors do not go, but lead back to their cell.
    const from = extractorCell && cellPositions.get(extractorCell);
    if (from?.mode === 'grid' && from.result === record?.id) found.push(() => { if (extractorCell && !extractorCell.isConnected) extractorCell = dataCell(from) ?? extractorCell; });
    return () => {
      const now = current();
      if (now?.id !== record?.id || now?.state !== 'done' || !now.result || resultLayout(now).mode !== 'grid') return;
      for (const open of found) open(now);
    };
  }

  function render(requestedFocus) {
    const active = current();
    // Taking the field out of the page would end what an input method is writing into it. The drawing comes when the word is there.
    if (editingCell?.composing && active?.id === editingCell.id && active.state === 'done' && active.result?.edit?.modelId === editingCell.modelId && document.activeElement === editingCell.inline) { editingCell.drawsLater = true; return; }
    const reopenPopups = popupsOverGrid(active);
    // An update for the same result keeps a popup from a toolbar, paging or Output pane button open, as IntelliJ does.
    if (!(toolbarMenu && toolbarMenuRecordId === active?.id && toolbarMenuAnchor?.closest?.('#output-toolbar, #browse-pagination, #database-output, #result-side-panel, #table-query-bar'))) closeToolbarMenu();
    if (outputToolbar) queueMicrotask(syncOutputToolbar);
    queueMicrotask(() => showLoading(current()));
    const grid = $('grid'), windowId = active?.result?.browse?.window?.id;
    if (shownCell && (requestedFocus || active?.id !== shownCell.position.result || !active.result || resultLayout(active).mode !== 'grid')) closeShownCell();
    const inlineFocused = editingCell?.inline && document.activeElement === editingCell.inline, shownFocused = shownCell && document.activeElement === shownCell.field;
    const returnFocus = requestedFocus || cellPositions.get(menuCell || focusedElement()) ||
      (pendingCellFocus && (!document.activeElement || document.activeElement === document.body) ? pendingCellFocus : undefined);
    const pressed = outputSurface && document.activeElement?.matches('button, #grid') ? document.activeElement : undefined;
    if (resultFind && (!active?.result || active.id !== resultFind.id)) closeGridFind();
    if (columnPicker && (active?.id !== columnPicker.id || active?.state !== 'done')) closeColumnPicker();
    closeColumnMenu();
    closeHeaderMenu();
    if (rowPicker && (active?.id !== rowPicker.id || active?.chart?.revision !== rowPicker.revision)) closeRowPicker();
    closeCellMenu();
    closeCellQuickToolbar();
    closeLocalFilterPopup();
    const anchor = renderedWindow === windowId && windowId ? visibleScrollAnchor(grid) : null;
    renderedWindow = undefined;
    grid.removeAttribute('tabindex');
    if (active) currentId = active.id;
    const origin = active?.relatedOrigin;
    const source = origin && history.find(record => {
      const model = record.result?.edit || record.result?.relatedRows;
      return record.id === origin.id && model?.modelId === origin.modelId && model.rowIds.includes(origin.rowId);
    });
    $('return-source-row').hidden = !source;
    $('return-source-row').disabled = Boolean(editingCell || active?.editBusy || source?.editBusy);
    renderResultTabs(active);
    renderResultSql(active);
    chartObserver?.disconnect();
    chartObserver = undefined;
    mapObserver?.disconnect();
    mapObserver = undefined;
    // The place that is seen of many rows. Asked for before they are taken away.
    const scrolled = gridSheet?.isWhole === false && gridLines[0]?.record.id === active?.id ? grid.scrollTop : 0;
    gridTabCell = undefined;
    forgetLines();
    reportGridStatus();
    grid.replaceChildren();
    $('chart-tools').hidden = true;
    if (centralTable) {
      recordPanel.hidden = chartPanel.hidden = true;
      document.body.dataset.recordPanelOpen = document.body.dataset.chartPanelOpen = 'false';
    }
    const exportable = Boolean(active?.state === 'done' && active.result?.columns.length && !active.editBusy &&
      !active.hasDraft && !active.review && !active.sessionState?.outcomeUnknown && !draft(active).pendingRequestId);
    $('copy').disabled = $('export').disabled = !exportable;
    $('copy').title = $('export').title = 'Use all captured rows and columns, including hidden columns.';
    if (windowId) $('copy').title = $('export').title = 'Use all rows and columns in the retained scroll window.';
    $('result-view').disabled = true;
    $('result-layout').hidden = true;
    $('result-cell-tools').hidden = true;
    $('running-result-tools').hidden = !(active?.state === 'running' && active.canCancelQuery);
    $('close-result').disabled = !active || active.state === 'running' || active.editBusy || Boolean(editingCell || active && draft(active).pendingRequestId);
    const openEditor = $('open-result-editor');
    openEditor.hidden = centralTable || detachedResult;
    openEditor.disabled = !active || active.state !== 'done' || !active.result?.columns?.length ||
      active.editBusy || active.hasDraft || active.review || active.draftRecoveryPending ||
      Boolean(active.result?.edit && count(draft(active))) ||
      Boolean(editingCell || draft(active).pendingRequestId);
    const pin = $('pin-result'), statement = $('script-result-selection'), captured = active?.result?.scriptStatements;
    pin.disabled = $('rename-result').disabled = $('close-result').disabled;
    pin.textContent = active?.tabPinned ? 'Unpin Result' : 'Pin Result';
    pin.setAttribute('aria-pressed', String(active?.tabPinned === true));
    $('script-result-sets').hidden = !captured?.length;
    if (captured?.length) {
      const procedure = active.result.captureKind === 'procedure';
      const outputs = procedure && active.result.procedureOutputAvailable;
      $('script-result-label').textContent = outputs ? 'Procedure results' : procedure ? 'Procedure result set' : 'Statement result';
      $('open-script-statement').textContent = outputs ? 'Open Result' : procedure ? 'Open Result Set' : 'Open Captured Statement';
      const prior = statementChoices.get(active.id);
      const selected = captured.some(item=>statementKey(item)===prior)?prior:statementKey(captured[0]);
      options(statement,captured.map(item=>({value:statementKey(item),label:item.label})),selected);
    }
    $('edit-tools').hidden = $('edit-status').hidden = $('review-panel').hidden = $('browse-tools').hidden =
      $('browse-pagination').hidden = $('bulk-panel').hidden = true;
    document.body.dataset.paginationVisible = 'false';
    if (centralTable) {
      const ddl = $('table-toolbar-ddl');
      ddl.hidden = !active;
      ddl.disabled = !active?.canOpenTableDdl || active.state !== 'done' || active.editBusy || active.closing;
      $('transaction-mode-label').hidden = $('transaction-mode').hidden = !active;
      $('transaction-mode').value = active?.sessionState?.autocommit === false ? 'manual' : 'auto';
      $('transaction-mode').disabled = true;
    }
    $('table-load-error-actions').hidden = true;
    browseQueryBar.hidden = true;
    if (!active?.result) renderSidePanel(active);
    if (!active) { closeCellEditor(); $('source').textContent = 'No result selected'; $('message').textContent = 'Run SQL from the editor with Ctrl+Enter.'; $('status').textContent = 'Ready'; restoreCellFocus(returnFocus); return; }
    $('source').textContent = active.source;
    if (liveTable) renderTableQueryBar(active);
    if (active.address && JSON.stringify(active.address) !== JSON.stringify(tableAddress)) { tableAddress = active.address; persist(); }
    $('message').textContent = active.state === 'running' ? 'Running query…' : active.error || '';
    $('message').className = active.state === 'error' ? 'error' : '';
    delete $('status').dataset.finished;
    if (!active.result) {
      $('table-load-error-actions').hidden = !((centralTable || liveTable) && active.state === 'error');
      $('retry-table-load').disabled = Boolean(active.editBusy || active.sessionState?.outcomeUnknown);
      if (active.state === 'running' && active.canCancelQuery) grid.tabIndex = 0;
      $('status').textContent = active.state === 'running' ?
        active.externalTable ? 'Read-only table data · loading' : `${active.readOnly ? 'Read-only' : 'Read/write'} query · 5 second limit` :
        active.sessionState?.outcomeUnknown ? 'Write outcome unknown · inspect the database before retrying' : active.waits ? '' : 'Query failed';
      if (active.sessionState?.needsReconnect) $('message').textContent += active.sessionState.outcomeUnknown ? ' The write may have completed. Inspect the database before retrying, then reconnect explicitly.' : ' Session lost. Reconnect explicitly before running another statement.';
      restoreCellFocus(returnFocus);
      return;
    }
    // Output has the count and the time of a finished statement, so only trouble is said below the grid.
    $('status').dataset.finished = String(!active.result.state?.needsReconnect && !active.sessionState?.needsReconnect && !active.sessionState?.outcomeUnknown);
    openTransposed(active);
    const result = active.result, enabled = renderTools(active, result), layout = resultLayout(active);
    const item = draft(active), cellOpen = editingCell?.id === active.id;
    const busy = Boolean(cellOpen || item.pendingRequestId || active.editBusy || active.sessionState?.outcomeUnknown || bulkForms.get(active.id)?.open);
    const needsDraftView = Boolean(count(item) || active.hasDraft || active.review || active.sessionState?.outcomeUnknown);
    const rows = localSortedRows(active, resultRows(active));
    const columns = renderResultLayout(active, layout, rows, { busy, needsDraftView });
    renderLocalFilterToolbar(active, rows, layout);
    renderBrowse(active, result);
    const queryPageRows = renderQueryPaging(active, result, layout, rows);
    renderBulk(active);
    if (layout.mode === 'grid') {
      renderGrid(active, result, rows, enabled, layout, columns, queryPageRows, scrolled);
      renderGridFind();
      if (centralTable) {
        renderDockedRecord(active, rows, columns, enabled);
        renderDockedChart(active, busy);
      }
      $('result-cell-tools').hidden = !$('grid').querySelector('tbody tr:not([hidden]) [data-result-cell]');
      if (!gridTabCell) updateCellTools();
      if (windowId) {
        grid.tabIndex = 0;
        renderedWindow = windowId;
        restoreScrollAnchor(grid, anchor);
        scrollTop = grid.scrollTop;
      }
    } else {
      closeGridFind();
      if (layout.mode === 'record') renderRecord(active, rows[layout.row], columns, enabled);
      else {
        $('edit-tools').hidden = $('edit-status').hidden = $('review-panel').hidden = $('bulk-panel').hidden = true;
        if (layout.mode === 'chart') renderChart(active, busy);
        else if (layout.mode === 'map') renderMap(active, layout, busy);
        else renderSnapshot(active, result, layout);
      }
    }
    const mode = active.readOnly ? 'read only' : result.state?.autocommit ? 'writes · auto commit' : 'writes · manual commit';
    const transaction = result.state?.inTransaction ? ' · transaction active when completed' : '';
    $('status').textContent = `${result.columns.length ? `${result.rowCount} ${result.rowCount === 1 ? 'row' : 'rows'}` : `${result.affectedRows || 0} ${result.affectedRows === 1 ? 'row' : 'rows'} affected`}${result.truncated ? ' · limit reached, more rows available' : ''}   ·   ${Number(result.durationMs).toFixed(1)} ms   ·   ${mode}${transaction}${result.warningCount ? ` · ${result.warningCount} warnings` : ''}`;
    // An empty table shows its heads alone, as DataGrip leaves it.
    if (!rows.length && !active.live) $('message').textContent = result.columns.length ? 'Query completed. No rows returned.' : `Statement completed. ${result.affectedRows || 0} rows affected.`;
    if (result.state?.needsReconnect) $('message').textContent += ' Session closed; reconnect explicitly before running another statement.';
    renderSidePanel(active);
    if (editingCell?.inline) attachInlineCell(inlineFocused);
    else if (cellHelp && current()?.id !== cellHelp.position.result) closeCellHelp();
    else if (shownCell) attachShownCell(shownFocused);
    else if (!editingCell) restoreCellFocus(returnFocus);
    drawnLoading = loadsRows(active) ? active.id : undefined;
    drawnColumns = result.columns;
    reopenPopups();
    // The toolbar is brought up to date before that.
    if (pressed) queueMicrotask(() => keepPressedFocus(pressed));
  }

  function visibleScrollAnchor(grid) {
    const top = grid.getBoundingClientRect().top;
    const edge = top + (grid.querySelector('thead')?.getBoundingClientRect().height || 0);
    const row = [...grid.querySelectorAll('[data-snapshot-row]')].find(item => item.getBoundingClientRect().bottom > edge);
    return row ? { row: row.dataset.snapshotRow, offset: row.getBoundingClientRect().top - top, left: grid.scrollLeft } : null;
  }

  function restoreScrollAnchor(grid, anchor) {
    if (!anchor) return;
    const row = grid.querySelector('[data-snapshot-row="' + anchor.row + '"]');
    if (row) grid.scrollTop += row.getBoundingClientRect().top - grid.getBoundingClientRect().top - anchor.offset;
    grid.scrollLeft = anchor.left;
  }

  function moveScroll(direction, nearEdge = false) {
    const record = current();
    if (!record?.result?.browse?.window || renderedWindow !== record.result.browse.window.id || (nearEdge && resultFind)) return;
    const forward = direction === 'next', grid = $('grid');
    const edge = forward ? grid.scrollHeight - grid.clientHeight - grid.scrollTop : grid.scrollTop;
    if ($('page-' + direction).disabled || (nearEdge && edge > 112)) return;
    send('scrollTable', { direction, modelId: record.result.edit.modelId });
  }
  window.addEventListener('message', event => {
    if (event.data?.type === 'relatedTargets') { chooseRelatedTarget(event.data); return; }
    if (event.data?.type === 'referencedValues') { takeReferenced(event.data); return; }
    if (event.data?.type === 'cellFile') { takeCellFile(event.data); return; }
    if (event.data?.type === 'pastedRows') { takePastedRows(event.data); return; }
    if (event.data?.type === 'pageSize') {
      const record = current(), { id, size } = event.data;
      if (outputPaging && record?.id === id && isDefaultPageSize(size)) choosePageSize(record, size);
      return;
    }
    if (event.data?.type === 'gridStatusAction') { gridStatusAction(event.data); return; }
    if (event.data?.type === 'keepCell') { if (editingCell?.inline && editingCell.id === event.data.id && !document.hasFocus()) finishInlineCell(false); return; }
    if (event.data?.type === 'clientSessions') {
      clientSessions = event.data.sessions ?? {};
      syncOutputPaneTools();
      return;
    }
    if (event.data?.type === 'documentationOptions') { takeDocumentationOptions(event.data.documentation); return; }
    // The focus comes back to the page a moment after that window has gone, or it is somewhere else.
    if (event.data?.type === 'documentationSized') { const at = valueDocAt; setTimeout(() => { if (at && valueDocAt === at && !document.hasFocus()) closeValueDoc(); }, 300); return; }
    if (event.data?.type === 'databaseOutput') {
      if (event.data.sessions) clientSessions = event.data.sessions;
      if (Array.isArray(event.data.entries)) databaseOutputEntries = event.data.entries;
      showOutputTimestamp = event.data.showTimestamp === true;
      // A changed Use soft wraps in console setting rewraps the log; a Soft-Wrap press stays until the setting changes again.
      if (typeof event.data.softWrap === 'boolean' && event.data.softWrap !== consoleSoftWrap) {
        consoleSoftWrap = event.data.softWrap;
        setOutputSoftWrap(consoleSoftWrap);
      }
      const changed = activeClientId !== event.data.activeClientId;
      if (event.data.selectedClient?.id) selectedOutputClient = event.data.selectedClient;
      if (event.data.selectCompletedClient) {
        selectedOutputClient = undefined;
        clientFilter = 'active';
      } else if (event.data.selectClient && selectedOutputClient) clientFilter = selectedOutputClient.id;
      else if (changed) {
        selectedOutputClient = undefined;
        if (clientFilter !== 'all') clientFilter = 'active';
      }
      activeClientId = event.data.activeClientId;
      renderClientSelector();
      renderDatabaseOutput();
      renderQueryPlan();
      if (event.data.selectOutput && (clientFilter === 'active' || clientFilter === activeClientId)) {
        showDatabaseOutput(true);
      }
      if (changed && event.data.followEditor && clientFilter === 'active' && activeClientId &&
          !event.data.selectClient && !editingCell) {
        const latest = history.findLast(record => record.clientId === activeClientId && !record.closing);
        showDatabaseOutput(!latest?.result?.columns?.length);
      }
      return;
    }
    if (event.data?.type === 'queryPlans') {
      if (Array.isArray(event.data.entries)) queryPlans = event.data.entries;
      const retained = new Set(queryPlans.map(plan => plan.id));
      for (const id of planViewState.keys()) if (!retained.has(id)) planViewState.delete(id);
      activeClientId = event.data.activeClientId;
      renderClientSelector();
      renderQueryPlan();
      return;
    }
    if (event.data?.type === 'focusDatabaseOutput') {
      showDatabaseOutput(true, true);
      return;
    }
    // Close All in the tool window's Options menu closes the result tabs; pinned tabs and Output stay.
    if (event.data?.type === 'closeAllResultTabs') {
      closeResultTabs(visibleHistory());
      return;
    }
    if (event.data?.type === 'focusQueryPlan') {
      renderQueryPlan();
      showDatabaseOutput('plan', true);
      return;
    }
    if (event.data?.type === 'resultQueryNoLongerCancellable') {
      const record = history.find(item => item.id === event.data.id);
      if (record) record.canCancelQuery = false;
      if (record && current() === record) {
        const tools = $('running-result-tools');
        if (tools.contains(document.activeElement)) $('result-content').focus();
        tools.hidden = true;
        if (!record.result) $('grid').removeAttribute('tabindex');
      }
      return;
    }
    if (event.data?.type === 'focusResults') {
      showDatabaseOutput(false);
      if (editingCell && !$('cell-editor').hidden) focusCellEditor();
      else focusResultTab(resultTabs().find(button => button.getAttribute('aria-selected') === 'true'));
      return;
    }
    if (event.data?.type === 'activateResult') {
      const { id, rowId, modelId } = event.data;
      const record = history.find(item => item.id === id);
      if ((!editingCell || editingCell.id === id) && record) {
        showDatabaseOutput(false);
        let row;
        const model = record.result?.edit || record.result?.relatedRows;
        if (rowId && model?.modelId === modelId) {
          row = model.rowIds.indexOf(rowId);
          if (row >= 0) resultLayout(record).row = row;
        }
        currentId = id;
        render();
        if (row >= 0) lineWith(row)?.cells[1].scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      } else if (editingCell && editingCell.id !== id) {
        vscode.postMessage({ type: 'selectResult', id: editingCell.id });
      }
      return;
    }
    if (event.data?.type === 'resultAnalysis') {
      const { id, revision, requestId, analysis, error } = event.data;
      for (const store of [charts, dockedCharts]) {
        const chart = store.get(id);
        if (chart?.revision !== revision || chart.pending !== requestId) continue;
        chart.pending = undefined;
        chart.analysis = analysis;
        chart.error = error;
        if (current()?.id === id) render();
        break;
      }
      return;
    }
    if (event.data?.type === 'resultMap') {
      const { id, revision, requestId, map, error } = event.data, view = maps.get(id);
      if (view?.revision === revision && view.pending === requestId) {
        view.pending = undefined;
        view.map = map;
        view.error = error;
        if (current()?.id === id) render();
      }
      return;
    }
    if (event.data?.type !== 'results' || !Array.isArray(event.data.history)) return;
    if (!rowsBack(event.data.history)) { vscode.postMessage({ type: 'rowsMissing' }); return; }
    workspaceTrusted = event.data.workspaceTrusted === true;
    groupTabs = event.data.groupTabs === true;
    const requestedPreferences = event.data.dataEditorPreferences;
    takeDocumentationOptions(requestedPreferences?.documentation);
    takeCsvFormats(requestedPreferences?.csvFormats);
    if (requestedPreferences && typeof requestedPreferences === 'object') {
      const requestedSize = requestedPreferences.filterHistorySize;
      const nextPreferences = {
        filterHistorySize: Number.isInteger(requestedSize) && requestedSize >= 0 && requestedSize <= 100
          ? requestedSize : 10,
        localFilterByDefault: requestedPreferences.localFilterByDefault !== false,
        sortViaOrderBy: requestedPreferences.sortViaOrderBy !== false,
        pageSize: isDefaultPageSize(requestedPreferences.pageSize) ? requestedPreferences.pageSize : 500,
        submitChangesImmediately: requestedPreferences.submitChangesImmediately === true,
        joinDmlPreview: requestedPreferences.joinDmlPreview !== false,
        immediateCompletion: requestedPreferences.immediateCompletion !== false,
        addColumnsByClick: requestedPreferences.addColumnsByClick === true,
        detectBinary: { text: requestedPreferences.detectBinary?.text !== false, uuid: requestedPreferences.detectBinary?.uuid !== false },
        links: Object.fromEntries(['https', 'http', 'file', 'assumeHttp'].map(name => [name, requestedPreferences.links?.[name] === true])),
        inEditorPagingByDefault: requestedPreferences.inEditorPagingByDefault === true,
        showQuickActionsPopupToolbar: requestedPreferences.showQuickActionsPopupToolbar !== false,
        customizeQuickActionsPopupToolbar: requestedPreferences.customizeQuickActionsPopupToolbar !== false,
        quickActionRelatedRows: requestedPreferences.quickActionRelatedRows !== false,
        quickActionOpenUrl: requestedPreferences.quickActionOpenUrl !== false,
        quickActionOpenFile: requestedPreferences.quickActionOpenFile !== false,
        customFont: requestedPreferences.customFont === true,
        fontFamily: typeof requestedPreferences.fontFamily === 'string' ? requestedPreferences.fontFamily.slice(0, 200) : '',
        fontSize: Number.isFinite(requestedPreferences.fontSize) && requestedPreferences.fontSize >= 6 && requestedPreferences.fontSize <= 72
          ? requestedPreferences.fontSize : 13,
        lineHeight: Number.isFinite(requestedPreferences.lineHeight) && requestedPreferences.lineHeight >= 0.6 &&
          requestedPreferences.lineHeight <= 3 ? requestedPreferences.lineHeight : 1.2,
        alternateRowColors: requestedPreferences.alternateRowColors === true,
        booleanDisplay: requestedPreferences.booleanDisplay === 'checkboxes' ? 'checkboxes' : 'text',
        formats: requestedPreferences.formats && typeof requestedPreferences.formats === 'object' ? requestedPreferences.formats : undefined,
        transposeTables: ['oneRow', 'always'].includes(requestedPreferences.transposeTables) ? requestedPreferences.transposeTables : 'never',
        paginationPosition: ['gridBottom', 'gridBottomLeft', 'gridBottomRight', 'toolbar']
          .includes(requestedPreferences.paginationPosition) ? requestedPreferences.paginationPosition : 'gridBottom'
      };
      if (nextPreferences.filterHistorySize !== dataEditorPreferences.filterHistorySize ||
          [...filterBarHistory.values()].some(value => value.where.length > nextPreferences.filterHistorySize ||
            value.order.length > nextPreferences.filterHistorySize)) {
        for (const [key, value] of filterBarHistory) {
          value.where = value.where.slice(0, nextPreferences.filterHistorySize);
          value.order = value.order.slice(0, nextPreferences.filterHistorySize);
          if (!value.where.length && !value.order.length) filterBarHistory.delete(key);
        }
        persist();
      }
      const positionChanged = nextPreferences.paginationPosition !== dataEditorPreferences.paginationPosition;
      dataEditorPreferences = nextPreferences;
      applyGridAppearance();
      if (positionChanged) positionPagination();
    }
    if (event.data.showResults) clientFilter = 'active';
    const wasWaiting = withoutTab(history.find(record => record.id === event.data.selectedResultId) ?? {});
    const previous = visibleHistory().at(-1)?.id, keepEditor = editingCell || current()?.result?.edit && !current().readOnly && !directEditing(current());
    history = event.data.history;
    outputOnly = event.data.outputOnly === true;
    document.body.dataset.resultOutputOnly = String(outputOnly);
    document.body.dataset.besideServices = String(event.data.besideServices === true);
    updateTabCombo();
    visibleResultIds = Array.isArray(event.data.visibleResultIds) ? new Set(event.data.visibleResultIds) : null;
    const visible = visibleHistory();
    if (outputOnly) showDatabaseOutput(true);
    else {
      const asked = history.find(record => record.id === event.data.selectedResultId);
      // A running statement leaves the pane as it is, or shows Output where no tab is open. Its rows show their tab.
      if (asked && withoutTab(asked)) { if (!visible.length) showDatabaseOutput(true); }
      else if (event.data.showResults || asked && wasWaiting && asked.clientId === event.data.activeClientId && !editingCell) showDatabaseOutput(false);
    }
    activeClientId = event.data.activeClientId;
    renderClientSelector();
    renderDatabaseOutput();
    renderQueryPlan();
    let returnFocus;
    if (editingCell && history.find(record => record.id === editingCell.id)?.result?.edit?.modelId !== editingCell.modelId) {
      const hadEditorFocus = $('cell-editor').contains(document.activeElement);
      const position = closeCellEditor();
      if (hadEditorFocus) returnFocus = position;
    }
    if (!keepEditor) {
      if (visible.some(record => record.id === event.data.selectedResultId)) currentId = event.data.selectedResultId;
      else if (visible.at(-1)?.id !== previous) currentId = visible.at(-1)?.id;
    }
    for (const id of drafts.keys()) if (!history.some(record => record.id === id)) drafts.delete(id);
    for (const id of recoverableDrafts.keys()) if (!history.some(record => record.id === id)) recoverableDrafts.delete(id);
    for (const id of browseForms.keys()) if (!history.some(record => record.id === id)) browseForms.delete(id);
    for (const id of queryPages.keys()) if (!history.some(record => record.id === id)) queryPages.delete(id);
    for(const id of bulkForms.keys())if(!history.some(record=>record.id===id))bulkForms.delete(id);
    for (const id of layouts.keys()) if (!history.some(record => record.id === id)) layouts.delete(id);
    for (const id of localFilters.keys()) if (!history.some(record => record.id === id)) localFilters.delete(id);
    for (const id of selectedCells.keys()) if (!history.some(record => record.id === id)) selectedCells.delete(id);
    for (const id of gridSelections.keys()) if (!history.some(record => record.id === id)) gridSelections.delete(id);
    for (const id of charts.keys()) if (!history.some(record => record.id === id)) charts.delete(id);
    for (const id of dockedCharts.keys()) if (!history.some(record => record.id === id)) dockedCharts.delete(id);
    for (const id of dockedPanels.keys()) if (!history.some(record => record.id === id)) dockedPanels.delete(id);
    if (sideMode) forgetSidePanels(new Set(history.map(record => record.id)));
    for (const id of maps.keys()) if (!history.some(record => record.id === id)) maps.delete(id);
    for (const id of statementChoices.keys()) if (!history.some(record => record.id === id)) statementChoices.delete(id);
    for(const record of history){
      if(!record.result?.edit)continue;const model=record.result.edit,form=bulkForm(record),item=draft(record),source=record.bulkSource,bulk=record.bulkDraft;
      const workbook=record.xlsxWorkbook;if(workbook&&workbook.modelId===model.modelId&&workbook.id!==form.workbookId){form.workbookId=workbook.id;form.sheets=workbook.sheets;form.sheetId=workbook.sheets.find(s=>s.state==='visible')?.id||workbook.sheets[0]?.id;form.mode='import';form.format='xlsx';form.open=true;form.text='';form.sourceId=undefined;form.mapping=[];form.formulaPolicy='reject';form.blankPolicy='empty';form.hasHeader=true;}
      if(source&&source.modelId===model.modelId&&source.id!==form.lastSourceId){form.lastSourceId=source.id;form.sourceId=source.id;form.mode='import';form.format=source.format||'text';form.open=true;form.text=source.text;form.delimiter=source.delimiter;form.hasHeader=source.hasHeader;form.headers=source.headers;form.rowCount=source.rowCount;if(source.format==='xlsx')Object.assign(form,{sheetId:source.sheetId,sheetName:source.sheetName,dateSystem:source.dateSystem,formulaCount:source.formulaCount,formulaPolicy:source.formulaPolicy,blankPolicy:source.blankPolicy});form.mapping=Array.from({length:source.width},(_,index)=>({source:index,target:model.columns.find(c=>c.name===source.headers?.[index]&&c.insertable)?.name||null}));}
      if (bulk && bulk.id !== item.lastBulk) {
        item.lastBulk = bulk.id;
        if (bulk.modelId !== model.modelId || bulk.draftRevision !== item.revision || (bulk.baseCount ?? 0) !== count(item)) {
          record.editError = 'The bulk draft no longer matches this page. Existing local changes were preserved.';
          continue;
        }
        const updates = new Map(bulk.updates.map(update => [update.rowId, update.values]));
        const deletes = bulk.paste ? item.deletes : new Set(bulk.deletes);
        let next = item.next;
        const inserts = bulk.paste ? item.inserts : bulk.inserts.map(insert => ({ id: `new-${++next}`, values: insert.values }));
        if (!recoverableDraft({ ...item, updates, deletes, inserts, next, revision: item.revision + 1 })) {
          record.editError = 'This bulk change exceeds the result recovery limit. Split it into smaller batches.';
          continue;
        }
        item.updates = updates;
        item.deletes = deletes;
        item.inserts = inserts;
        item.next = next;
        item.revision++;
        recoverableDrafts.set(record.id, structuredClone(localDraftSnapshot(item)));
        form.open = false;
        record.review = undefined;
        if (bulk.requiredColumns?.length) record.editMessage = 'Fill required new-row values before Review: ' + bulk.requiredColumns.join(', ');
        const snapshot = localDraftSnapshot(item);
        const retained = snapshot && recoverableDraft(item);
        vscode.postMessage({ type: 'draftChanged', id: record.id, modelId: model.modelId, count: count(item),
          draftRevision: item.revision, localDraft: retained ? snapshot : null });
        if (!retained && count(item)) record.editError = 'This draft exceeds the result recovery limit. Submit smaller batches before changing the result view.';
      }
    }
    let resume;
    if (pendingImplicitCell) {
      const response = history.find(record => record.id === pendingImplicitCell.id);
      if (response?.editResponseId === pendingImplicitCell.requestId) {
        const target = response.resumeCellEdit;
        if (!response.editError && !response.readOnly && target?.requestId === pendingImplicitCell.requestId &&
            target.modelId === response.result?.edit?.modelId) {
          resume = { record: response, target, separate: pendingImplicitCell.separate,
            expressionText: pendingImplicitCell.expressionText, autoStage: pendingImplicitCell.autoStage };
        }
        pendingImplicitCell = null;
      }
    }
    render(returnFocus); persist();
    if (resume && current()?.id === resume.record.id && resultLayout(resume.record).mode === 'grid') {
      const { record, target } = resume, model = record.result.edit;
      const rowIndex = model.rowIds.indexOf(target.rowId);
      const column = model.columns[target.columnIndex];
      const position = { result: record.id, model: model.modelId, window: record.result.browse?.window?.id,
        mode: 'grid', rowId: target.rowId, inserted: false, column: target.columnIndex };
      if (rowIndex >= 0 && column?.editable && findDataCell(position)?.classList.contains('editable')) {
        if (resume.autoStage && typeof resume.expressionText === 'string') {
          try {
            const prior = draft(record), previousCount = count(prior), previousRevision = prior.revision;
            stageCell(record, { ...position, column }, { kind: 'expression', text: resume.expressionText });
            changed(record, position);
            submitCompletedCellImmediately(record, previousCount, previousRevision);
          } catch (error) { record.editError = error.message; render(position); }
        } else openCell(record, target.rowId, column, record.result.rows[rowIndex][target.columnIndex], false,
          position, resume.separate, resume.expressionText);
      }
    }
  });
  $('cell-null').onchange = () => { if (editingCell) showCellMode(editingCell.mode); cellError(); };
  $('cell-sql-expression').onclick = () => {
    if (!editingCell) return;
    closeValueEditorExpressionMenu();
    editingCell.expression = !editingCell.expression;
    $('cell-null').checked = false;
    if (editingCell.expression) $('cell-value').value = '';
    showCellMode(editingCell.mode);
    cellError();
    focusCellEditor();
  };
  $('cell-value').oninput = () => cellError();
  $('cell-format').onchange = () => {
    if (!editingCell) return;
    const mode = $('cell-format').value;
    try {
      const value = decodeCell($('cell-value').value, editingCell.mode);
      $('cell-value').value = encodeCell(value, mode);
      editingCell.mode = mode;
      cellError();
    } catch (error) {
      cellError(error.message);
    }
    showCellMode(editingCell.mode);
  };
  $('cancel-cell').onclick = () => render(closeCellEditor());
  $('cell-editor').onsubmit = event => {
    event.preventDefault();
    const record = current();
    if (!record || !editingCell || editingCell.id !== record.id || editingCell.modelId !== record.result?.edit?.modelId ||
        record.editBusy || record.readOnly || record.sessionState?.outcomeUnknown) return;
    const item = draft(record);
    if (item.pendingRequestId) return;
    const previousCount = count(item), previousRevision = item.revision;
    let cell = { kind: 'null' };
    if (editingCell.expression) {
      const expression = $('cell-value').value.trim();
      if (!expression || new TextEncoder().encode(expression).length > 8192) {
        cellError('Enter one SQL expression of at most 8 KiB.');
        return;
      }
      cell = { kind: 'expression', text: expression };
    } else if (!$('cell-null').checked) {
      try {
        const value = decodeCell($('cell-value').value, editingCell.mode);
        cell = validateCellText(value, editingCell.column);
      } catch (error) {
        cellError(error.message);
        return;
      }
    }
    try { stageCell(record, editingCell, cell); }
    catch (error) { cellError(error.message); return; }
    changed(record, closeCellEditor());
    submitCompletedCellImmediately(record, previousCount, previousRevision);
  };
  $('cell-editor').onkeydown = event => {
    if (event.isComposing || event.defaultPrevented) return;
    if (event.key === 'Escape' && !$('cell-expression-menu').hidden && plainKey(event)) {
      event.preventDefault(); event.stopPropagation(); closeValueEditorExpressionMenu(true); return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (plainKey(event)) $('cancel-cell').click();
    } else if ($('cell-value-dialog').open && event.key === 'Enter' && event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
      event.preventDefault(); event.stopPropagation();
      if (!event.repeat) $('cell-editor').requestSubmit();
    }
  };
  $('cell-value-dialog').oncontextmenu = event => {
    if (event.target === $('cell-value') || event.target === $('cell-sql-expression'))
      openValueEditorExpressionMenu(event);
  };
  $('cell-value-dialog').onpointerdown = event => {
    if (!$('cell-expression-menu').contains(event.target)) closeValueEditorExpressionMenu();
  };
  $('cell-value-dialog').oncancel = event => {
    event.preventDefault();
    if (!$('cell-expression-menu').hidden) closeValueEditorExpressionMenu(true);
    else $('cancel-cell').click();
  };
  $('add-row').onclick = () => {
    const record = current(), item = draft(record), layout = resultLayout(record);
    item.inserts.push({ id: `new-${++item.next}`, values: {} });
    if (layout.mode === 'record') layout.row = record.result.rows.length + item.inserts.length - 1;
    changed(record);
  };
  $('paste-cells').onclick=()=>{const form=bulkForm(current());form.mode='paste';form.format='text';form.open=true;form.sourceId=undefined;form.acrossPages=false;render();};
  $('import-text').onclick=()=>{const form=bulkForm(current());form.mode='import';form.format='text';form.open=true;form.sourceId=undefined;form.delimiter=',';render();};
  $('import-file').onclick=()=>send('chooseImportFile');
  $('import-xlsx').onclick=()=>send('chooseXlsxFile');
  $('import-stream').onclick=()=>{const record=current();if(record?.result?.edit)send('streamImport',{modelId:record.result.edit.modelId});};
  const bulkInput=()=>{const form=bulkForm(current());if(form.format!=='xlsx'){form.text=$('bulk-text').value;form.delimiter=$('bulk-delimiter').value==='comma'?',':'\t';}form.hasHeader=$('bulk-header').checked;form.sourceId=undefined;$('bulk-stage').disabled=form.mode==='import'||!form.text;};
  $('bulk-text').oninput=bulkInput;$('bulk-delimiter').onchange=()=>{bulkInput();render();};$('bulk-header').onchange=()=>{bulkInput();render();};
  $('bulk-row').onchange=()=>{bulkForm(current()).anchorRowId=$('bulk-row').value;};$('bulk-column').onchange=()=>{bulkForm(current()).anchorColumn=$('bulk-column').value;};
  $('bulk-across-pages').onchange = () => { bulkForm(current()).acrossPages = $('bulk-across-pages').checked; render(); };
  for(const [id,key]of [['xlsx-sheet','sheetId'],['xlsx-formulas','formulaPolicy'],['xlsx-blanks','blankPolicy']])$(id).onchange=()=>{const form=bulkForm(current());form[key]=$(id).value;form.sourceId=undefined;form.mapping=[];form.text='';render();};
  $('bulk-null-enabled').onchange=()=>{bulkForm(current()).nullEnabled=$('bulk-null-enabled').checked;render();};$('bulk-null-token').oninput=()=>{bulkForm(current()).nullToken=$('bulk-null-token').value;};
  $('bulk-inspect').onclick=()=>{const record=current(),form=bulkForm(record);send(form.format==='xlsx'?'inspectXlsxSheet':'inspectBulk',{modelId:record.result.edit.modelId,...(form.format==='xlsx'?{workbookId:form.workbookId,sheetId:form.sheetId,formulaPolicy:form.formulaPolicy,blankPolicy:form.blankPolicy}:{text:form.text,delimiter:form.delimiter}),hasHeader:form.hasHeader});};
  $('bulk-form').onsubmit = event => {
    event.preventDefault();
    const record = current(), form = bulkForm(record);
    send('prepareBulk', { operation: form.mode, modelId: record.result.edit.modelId, text: form.text, delimiter: form.delimiter,
      sourceId: form.sourceId, mapping: form.mapping, anchorRowId: form.anchorRowId, anchorColumn: form.anchorColumn,
      ...(form.mode === 'paste' && { acrossPages: form.acrossPages, ...pasteDraft(record) }),
      ...(form.format !== 'xlsx' && form.nullEnabled && { nullToken: form.nullToken }) });
  };
  $('bulk-cancel').onclick=()=>{bulkForm(current()).open=false;render();};
  $('discard').onclick = () => { const record = current(), item = draft(record); wrongValues.delete(record.id); item.updates.clear(); item.deletes.clear(); item.inserts = []; changed(record); };
  $('resume-draft').onclick = () => { const record = current(), item = draft(record); if (record?.draftRecoveryPending && count(item)) {
    vscode.postMessage({ type: 'resumeRecoveredDraft', id: record.id, modelId: item.modelId, draftRevision: item.revision });
  } };
  $('revert-selected').onclick = () => {
    const record = current(), position = selectedCells.get(record?.id);
    if (!record || $('revert-selected').disabled) return;
    if (position) revertGridChange(record, position);
    else $('discard').click();
  };
  $('transaction-mode').onchange = () => send('setTransactionMode', { mode: $('transaction-mode').value });
  $('review').onclick = () => {
    const record = current();
    if (!wrongCells(record)) { send('reviewChanges', { changes: changes(draft(record)) }); return; }
    wrongPreview = record.id;
    render();
    $('close-review').focus({ preventScroll: true });
  };
  $('submit-changes').onclick = () => submitChanges(current());
  $('apply').onclick = () => { const record = current(); send('applyChanges', { reviewId: record?.review?.reviewId, ...(directEditing(record) && { changes: changes(draft(record)) }) }); };
  $('grid-error-close').onclick = () => closeGridError();
  $('grid-error-focus').onclick = () => focusFailedGridRow();
  $('grid-error-details').onclick = () => {
    $('query-error-text').value = current()?.gridError?.details || '';
    $('query-error').showModal();
    $('query-error-close').focus();
  };
  $('query-error-copy').onclick = () => vscode.postMessage({ type: 'copyGridError', id: current()?.id });
  $('query-error-copy-close').onclick = () => { vscode.postMessage({ type: 'copyGridError', id: current()?.id }); $('query-error').close(); };
  $('query-error-close').onclick = () => $('query-error').close();
  $('query-error').onclose = () => keepPagingFocus();
  $('submit-commit').onclick = () => send('submitCommitChanges', { changes: changes(draft(current())) });
  $('close-review').onclick = () => {
    const record = current(); if (!record) return;
    record.review = wrongPreview = undefined;
    vscode.postMessage({ type: 'invalidateReview', id: record.id });
    render();
  };
  $('review-panel').onkeydown = event => {
    if (event.key === 'Escape' && plainKey(event) && !event.isComposing) { event.preventDefault(); event.stopPropagation(); $('close-review').click(); return; }
    if (event.isComposing || event.defaultPrevented || !submitShortcut(event)) return;
    const button = $(event.altKey ? 'submit-commit' : 'apply');
    if (button.hidden || button.disabled || $('review-panel').hidden) return;
    event.preventDefault(); event.stopPropagation();
    if (!event.repeat) button.click();
  };
  $('edit-tools').onkeydown = event => {
    if (event.isComposing || event.defaultPrevented || !submitShortcut(event)) return;
    const button = $(event.altKey ? 'submit-commit' : 'submit-changes');
    if (button.hidden || button.disabled) return;
    event.preventDefault(); event.stopPropagation();
    if (!event.repeat) button.click();
  };
  for (const [id, type] of [['enable-edit', 'enableEdit'], ['restore-browsing', 'restoreBrowsing'], ['commit', 'commitChanges'], ['rollback', 'rollbackChanges'], ['retry-table-load', 'reloadTable']]) $(id).onclick = () => send(type);
  // Without rows there is no grid that could take the keys.
  document.addEventListener('keydown', event => {
    if (!liveTable || event.key !== 'F5' || !event.ctrlKey || event.altKey || event.shiftKey || event.metaKey || event.defaultPrevented || $('table-load-error-actions').hidden) return;
    event.preventDefault(); event.stopPropagation();
    if (!event.repeat) $('retry-table-load').click();
  });
  $('reload').onclick = () => {
    const record = current();
    if (record?.canReload && !record.result?.edit) vscode.postMessage({ type: 'reloadResult', id: record.id });
    else send('reloadTable');
  };
  $('copy').onclick = () => send('copy');
  $('export').onclick = () => send('exportData');
  function updateResultLayout(action) {
    const record = current();
    if (!record?.result) return;
    action(resultLayout(record), record);
    persist();
    render();
  }
  $('result-view').onchange = () => updateResultLayout(layout => { layout.mode = $('result-view').value; });
  $('result-local-filter-toggle').onclick = () => {
    const record = current();
    if (!record?.result || resultLayout(record).mode !== 'grid') return;
    const state = localFilterState(record);
    if (!state.enabled && localFilterBlocked(record)) return;
    state.enabled = !state.enabled;
    render();
  };
  $('copy-cell').onclick = () => copyCell(gridTabCell, true);
  $('copy-row').onclick = () => copyCell(gridTabCell, false);
  $('view-cell-record').onclick = () => viewCellRecord(gridTabCell);
  $('edit-selected-cell').onclick = () => gridTabCell?.ondblclick?.();
  $('chart-shape').onchange = () => {
    const record = current();
    if (!record?.chart) return;
    chartFor(record, centralTable && resultLayout(record).mode === 'grid' && dockedFor(record).chartOpen).shape = $('chart-shape').value;
    render();
  };
  function changeChartOptions() {
    const record = current();
    if (!record?.chart) return;
    const chart = chartFor(record, centralTable && resultLayout(record).mode === 'grid' && dockedFor(record).chartOpen);
    const category = $('chart-category').value;
    chart.category = category === '' ? null : Number(category);
    chart.operation = $('chart-operation').value;
    const selected = $('chart-measure').value;
    const choices = chart.operation === 'nonnull' ? record.result.columns.map((_, index) => index) : record.chart.numeric;
    chart.measure = chart.operation === 'count' ? null :
      selected !== '' && choices.includes(Number(selected)) ? Number(selected) : choices[0] ?? null;
    useChart(record, chart, 'analyzeResult');
    render();
  }
  for (const id of ['chart-category', 'chart-operation', 'chart-measure']) $(id).onchange = changeChartOptions;
  $('chart-export').onclick = () => {
    const record = current();
    if (!record?.chart) return;
    const chart = chartFor(record, centralTable && resultLayout(record).mode === 'grid' && dockedFor(record).chartOpen);
    if (chart.analysis) useChart(record, chart, 'exportAnalysis');
  };
  $('result-columns').onclick = () => {
    if (columnPicker) closeColumnPicker();
    else openColumnPicker(current());
  };
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.getModifierState?.('AltGraph') ||
        event.key !== 'F12' || !event.ctrlKey || event.altKey || event.shiftKey || event.metaKey ||
        editingCell || columnPicker) return;
    const record = current();
    if (!record?.result?.columns?.length || record.state !== 'done') return;
    event.preventDefault(); event.stopPropagation();
    if (!event.repeat) openColumnPicker(record, cellPositions.get(gridTabCell));
  });
  $('result-column-search').oninput = () => {
    const record = current();
    if (!record || columnPicker?.id !== record.id) return;
    const layout = resultLayout(record), order = columnOrder(layout);
    renderColumns(record, layout, order, order.filter(index => !layout.hidden.has(index)));
  };
  for (const [id, hidden] of [['result-column-show-matching', false], ['result-column-hide-matching', true]]) {
    $(id).onclick = () => updateResultLayout((layout, record) => {
      const search = $('result-column-search').value.trim().toLocaleLowerCase();
      const matching = columnOrder(layout).filter(index => record.result.columns[index].toLocaleLowerCase().includes(search));
      for (const index of matching) {
        if (hidden && layout.hidden.size < record.result.columns.length - 1) layout.hidden.add(index);
        else if (!hidden) layout.hidden.delete(index);
      }
      saveColumnLayout(record, layout);
    });
  }
  $('result-column-picker').onkeydown = event => {
    if (event.isComposing || event.defaultPrevented) return;
    const row = event.target.closest?.('[role="option"][data-result-column]');
    const record = current();
    if (!record || columnPicker?.id !== record.id) return;
    if (event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey && row &&
        ['ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault(); event.stopPropagation();
      const layout = resultLayout(record), index = Number(row.dataset.resultColumn);
      const order = columnOrder(layout), position = order.indexOf(index);
      const other = order[position + (event.key === 'ArrowUp' ? -1 : 1)];
      if (other === undefined || layout.pinned.has(other) !== layout.pinned.has(index)) return;
      updateResultLayout(layout => {
        const from = layout.order.indexOf(index), to = layout.order.indexOf(other);
        [layout.order[from], layout.order[to]] = [layout.order[to], layout.order[from]];
        columnPicker.selected = index;
        saveColumnLayout(record, layout);
      });
      $('result-column-list').querySelector(`[data-result-column="${index}"]`)?.focus();
      return;
    }
    if (!plainKey(event)) return;
    if (row && ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
      event.preventDefault(); event.stopPropagation();
      const rows = [...$('result-column-list').children], position = rows.indexOf(row);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 :
        Math.max(0, Math.min(rows.length - 1, position + (event.key === 'ArrowUp' ? -1 : 1)));
      rows[next]?.focus();
      return;
    }
    if (row && event.target === row && event.key === ' ') {
      event.preventDefault(); event.stopPropagation();
      row.querySelector('input[aria-label^="Show column "]')?.click();
      return;
    }
    if (event.key !== 'Enter' || event.target.closest?.('button, input[type="checkbox"], input[type="number"]')) return;
    event.preventDefault(); event.stopPropagation();
    const first = $('result-column-list').firstElementChild;
    closeColumnPicker(true, row ? Number(row.dataset.resultColumn) : Number(first?.dataset.resultColumn));
  };
  $('result-column-picker').oncancel = event => { event.preventDefault(); closeColumnPicker(); };
  $('result-column-cancel').onclick = () => closeColumnPicker();
  $('result-column-restore-order').onclick = () => updateResultLayout((layout, record) => {
    layout.order = record.result.columns.map((_, index) => index);
    saveColumnLayout(record, layout);
  });
  $('result-column-fit').onclick = () => updateResultLayout((layout, record) => {
    fitColumnWidths(record, layout);
    saveColumnLayout(record, layout);
  });
  $('result-row-form').onsubmit = jumpToRow;
  $('result-row-choice').oninput = event => event.target.setCustomValidity('');
  $('result-row-cancel').onclick = () => closeRowPicker();
  $('result-row-picker').oncancel = event => { event.preventDefault(); closeRowPicker(); };
  $('result-row-picker').onkeydown = event => {
    if (event.key === 'Enter' && !plainKey(event)) { event.preventDefault(); event.stopPropagation(); }
  };
  $('result-find-input').oninput = () => {
    if (!resultFind) return;
    resultFind.match = undefined;
    renderGridFind(0, true);
  };
  $('result-find').onkeydown = event => {
    if (event.isComposing || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey ||
        (event.key !== 'Escape' && (event.key !== 'Enter' || event.target !== $('result-find-input'))) ||
        (event.key === 'Escape' && event.shiftKey)) return;
    event.preventDefault(); event.stopPropagation();
    if (event.key === 'Escape') closeGridFind(true);
    else renderGridFind(event.shiftKey ? -1 : 1, true);
  };
  $('result-find-previous').onclick = () => renderGridFind(-1, true);
  $('result-find-next').onclick = () => renderGridFind(1, true);
  $('result-find-close').onclick = () => closeGridFind(true);
  $('result-row-previous').onclick = () => updateResultLayout(layout => { layout.row--; });
  $('result-row-next').onclick = () => updateResultLayout(layout => { layout.row++; });
  $('result-column-reset').onclick = () => updateResultLayout((layout, record) => {
    layout.widths = {};
    saveColumnLayout(record, layout);
  });
  $('close-result').onclick = () => send('closeResult');
  $('open-result-editor').onclick = () => {
    const record = current();
    if (!record) return;
    const item = draft(record);
    send('openResultInEditor', { draftCount: count(item), draftRevision: item.revision });
  };
  $('cancel-result-query').onclick = cancelRunningResult;
  function cancelShortcut(event) {
    const record = current();
    if (event.defaultPrevented || event.isComposing || event.key !== 'F2' || !event.ctrlKey || event.shiftKey ||
        event.altKey || event.metaKey || record?.state !== 'running' || !record.canCancelQuery) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) cancelRunningResult();
  }
  $('result-content').addEventListener('keydown', cancelShortcut);
  $('tabs').addEventListener('keydown', cancelShortcut);
  $('focus-query-editor').onclick = returnToQuery;
  $('show-result-sql').onclick = () => {
    const active = current();
    if (centralTable) {
      sqlPreviewResultId = sqlPreviewResultId === active?.id ? undefined : active?.id;
      renderResultSql(active);
      return;
    }
    if (!active?.sql?.trim() || active.state !== 'done') return;
    if (querySqlPopupResultId === active.id) { closeQuerySqlPopup(true); return; }
    querySqlPopupResultId = active.id;
    renderResultSql(active);
    const popup = $('result-query-sql-popup'), anchor = $('show-result-sql').getBoundingClientRect();
    popup.style.left = Math.max(8, Math.min(anchor.left, window.innerWidth - 628)) + 'px';
    popup.style.top = Math.max(8, Math.min(anchor.bottom + 4, window.innerHeight - 468)) + 'px';
    popup.show();
    $('result-query-sql-text').focus();
  };
  $('result-query-sql-close').onclick = () => closeQuerySqlPopup(true);
  $('result-query-sql-popup').addEventListener('cancel', event => {
    event.preventDefault();
    closeQuerySqlPopup(true);
  });
  $('result-query-sql-popup').addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) {
      event.preventDefault(); event.stopPropagation();
      closeQuerySqlPopup(true);
    }
  });
  document.addEventListener('pointerdown', event => {
    if (querySqlPopupResultId !== undefined && !$('result-query-sql-popup').contains(event.target) &&
        event.target !== $('show-result-sql')) closeQuerySqlPopup();
  });
  $('result-query-sql-run').onclick = () => {
    const id = querySqlPopupResultId;
    if (id === undefined || $('result-query-sql-run').disabled) return;
    closeQuerySqlPopup();
    vscode.postMessage({ type: 'rerunResultSql', id });
  };
  $('result-query-sql-copy').onclick = () => {
    const id = querySqlPopupResultId;
    if (id === undefined) return;
    closeQuerySqlPopup();
    vscode.postMessage({ type: 'copyResultSql', id });
  };
  $('result-query-sql-locate').onclick = () => {
    const id = querySqlPopupResultId;
    if (id === undefined || $('result-query-sql-locate').disabled) return;
    closeQuerySqlPopup();
    vscode.postMessage({ type: 'focusQueryEditor', id });
  };
  $('tabs').addEventListener('keydown', event => {
    if (!plainKey(event) || event.isComposing || event.defaultPrevented) return;
    const tabs = resultTabs(), index = tabs.indexOf(event.target);
    if (index < 0) return;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 :
      event.key === 'ArrowRight' ? (index + 1) % tabs.length :
      event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : undefined;
    if (next === undefined) return;
    event.preventDefault(); event.stopPropagation();
    focusResultTab(tabs[next]);
  });
  $('tabs').addEventListener('focusout', event => {
    if ($('tabs').contains(event.relatedTarget)) return;
    for (const button of resultTabs()) {
      button.tabIndex = button.getAttribute('aria-selected') === 'true' ? 0 : -1;
    }
  });
  $('return-source-row').onclick = () => send('returnToRelatedSource');
  $('pin-result').onclick = () => send('setResultPin', { pinned: !current()?.tabPinned });
  $('rename-result').onclick = () => send('renameResult');
  $('script-result-selection').onchange = () => {
    if (current()) statementChoices.set(current().id,$('script-result-selection').value);
  };
  $('open-script-statement').onclick = () => {
    const [index,resultSet]=$('script-result-selection').value.split('|').map(Number);
    send('openScriptStatement',{index,...(resultSet!==undefined&&{resultSet})});
  };
  function normalPageSize(browse) { return browse?.all ? 500 : browse?.pageSize; }
  function browse(page, size) {
    const record = current(), query = record?.result?.edit?.query;
    if (query) {
      const { all: _all, ...paged } = query;
      send('browseTable', { query: { ...paged, page, pageSize: size ?? normalPageSize(query) } });
    }
  }
  const movePage = direction => {
    const record = current(), view = record?.result?.browse;
    if (!view) {
      const state = record && queryPages.get(record.id);
      if (!state?.enabled) return;
      if (outputSurface) { goOutputPage(direction); return; }
      state.page += direction === 'next' ? 1 : -1;
      render();
      return;
    }
    if (view.window) {
      if (renderedWindow === view.window.id) moveScroll(direction);
      else send('scrollTable', { direction, modelId: current().result.edit.modelId });
    } else browse(view.page + (direction === 'next' ? 1 : -1));
  };
  $('page-previous').onclick = () => { movePage('previous'); if (outputSurface) keepPagingFocus(); };
  $('page-next').onclick = () => { movePage('next'); if (outputSurface) keepPagingFocus(); };
  $('continuous-scroll').onchange = () => send('setContinuousScroll', {
    enabled: $('continuous-scroll').checked, modelId: current().result.edit.modelId
  });
  $('grid').addEventListener('scroll', () => {
    if (!quickToolbar.hidden) closeCellQuickToolbar();
    drawSheet();
    placeCellHelp();
    const top = $('grid').scrollTop, direction = top > scrollTop ? 'next' : 'previous';
    const moved = top !== scrollTop;
    scrollTop = top;
    if (moved) moveScroll(direction, true);
  }, { passive: true });
  window.addEventListener('resize', positionCellQuickToolbar);
  window.addEventListener('resize', placeCellHelp);
  window.addEventListener('focus', reportGridStatus);
  window.addEventListener('blur', reportGridStatus);
  // The focus going elsewhere keeps the value of an open cell editor. Another window of Windows does not count, which only the host can tell.
  document.addEventListener('pointerdown', event => {
    if (cellHelp?.box.contains(event.target) || event.target.closest?.('.inline-cell-more')) return;
    closeCellHelp();
    if (editingCell?.inline && directEditing(current()) && !$('grid').contains(event.target)) finishInlineCell();
  }, true);
  // The menu that the window opens over a text of this page, the one with Paste, has the focus while it is open. It belongs to the popup or the
  // cell editor under it, which gets the focus back. Code OSS marks the page as long as the menu is there.
  let asksWindowMenu = false;
  const leavings = [], hasWindowMenu = () => document.body.classList.contains('vscode-context-menu-visible');
  /** Calls `run` when the focus has gone to another place, also when it went there by way of that menu. */
  const whenLeft = run => { leavings.push(run); };
  const left = () => { for (const run of leavings) run(); };
  // The focus comes back a moment after the menu has gone, or it is somewhere else. The same when no menu came.
  const awaitFocus = () => setTimeout(() => { if (hasWindowMenu()) return; asksWindowMenu = false; if (!document.hasFocus()) left(); }, 300);
  // A press on a grey row or a heading of a menu takes the focus from the row that has it and gives it to nothing: the row gets it back.
  document.addEventListener('focusout', ({ target, relatedTarget }) => {
    const menu = target.closest?.('[role="menu"]'), isNowhere = element => !element || element.contains(menu);
    if (menu && isNowhere(relatedTarget)) setTimeout(() => {
      if (document.hasFocus() && isNowhere(document.activeElement) && target.getClientRects().length) target.focus({ preventScroll: true });
    });
  });
  document.addEventListener('contextmenu', event => {
    // A row of a menu of this page has none of its own. That of the window would take the keys from the menu.
    if (event.target.closest?.('[role="menu"]')) event.preventDefault();
    asksWindowMenu = !event.defaultPrevented;
  });
  for (const name of ['pointerdown', 'keydown']) document.addEventListener(name, () => { asksWindowMenu = false; }, true);
  window.addEventListener('blur', () => { if (asksWindowMenu) awaitFocus(); else left(); });
  new MutationObserver(changes => { if (asksWindowMenu && !hasWindowMenu() && changes.some(({ oldValue }) => oldValue?.includes('vscode-context-menu-visible'))) awaitFocus(); })
    .observe(document.body, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  whenLeft(() => { if (cellHelp?.isSwitch) closeCellHelp(); });
  whenLeft(() => { if (editingCell?.inline && directEditing(current())) vscode.postMessage({ type: 'cellLeft', id: editingCell.id }); });
  $('grid').addEventListener('wheel', event => {
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && !event.ctrlKey && !event.shiftKey) {
      moveScroll(event.deltaY > 0 ? 'next' : 'previous', true);
    }
  }, { passive: true });
  $('grid').addEventListener('focusin', event => {
    const row = event.target.closest('[data-result-row-index]'), record = current();
    if (row && record) resultLayout(record).row = Number(row.dataset.resultRowIndex);
    if (cellPositions.get(event.target)?.mode === 'grid') setGridTabCell(event.target, true);
    awaitLetters(event.target);
  });
  function awaitLetters(cell) {
    // The focus in a field would take away what is chosen in a text of the page, as in the documentation of a value, before Ctrl+C copies it.
    if (!secondStroke && document.getSelection()?.isCollapsed !== false && takesLetters(cell)) placeTypingField(cell);
  }
  document.addEventListener('selectionchange', () => awaitLetters(document.activeElement));
  // The caret would stay in a field that has lost the focus to a cell without one, and what is written or pasted there would go to the cell before.
  document.addEventListener('focusin', ({ target }) => { if (typingField?.isConnected && target !== typingField && target !== typingField.parentElement) typingField.remove(); });
  // Pressing a cell, a row number, a column head or the corner selects, as in DataGrip; what stands on them (sort mark, filter, buttons, an open editor) keeps its own press.
  // An open cell editor keeps its value first; one whose value does not fit keeps the keyboard.
  $('grid').addEventListener('mousedown', event => {
    const record = current(), edits = Boolean(editingCell?.inline) && directEditing(record);
    let target = event.target;
    gridDrag = undefined;
    dropHead();
    if (event.button || !record?.result || resultLayout(record).mode !== 'grid' || edits && (editingCell.inline.contains(target) || target.closest('.inline-cell-more'))) return;
    if (edits) {
      event.preventDefault();
      if (!finishInlineCell()) { editingCell.inline.focus({ preventScroll: true }); return; }
      target = document.elementFromPoint(event.clientX, event.clientY);
      const button = target?.closest('#grid button');
      if (button) { button.click(); return; }
      if (!target?.closest('#grid')) return;
    }
    if (!target.closest('table.result-grid-sized')) {
      // The empty place below the rows stands for the last row.
      const last = gridLines.at(-1)?.tr, box = $('grid').getBoundingClientRect(), inside = event.clientX < box.left + $('grid').clientWidth && event.clientY < box.top + $('grid').clientHeight;
      const under = target === $('grid') && inside && last && event.clientY > last.getBoundingClientRect().bottom && [...last.cells].slice(1).find(item => {
        const { left, right } = item.getBoundingClientRect();
        return event.clientX >= left && event.clientX < right;
      });
      if (under) { event.preventDefault(); pressGridCell(under, { shift: event.shiftKey, ctrl: false }); }
      return;
    }
    const cell = target.closest('[data-result-cell]');
    if (target.closest('button, input, select, textarea, a, [contenteditable], .result-column-resizer')) {
      if (cell) clearGridRange();
      return;
    }
    const keys = { shift: event.shiftKey, ctrl: event.ctrlKey || event.metaKey }, plain = !keys.shift && !keys.ctrl;
    const head = target.closest('th'), row = target.closest('tbody > tr');
    if (cell) {
      if (plain && !edits) clearGridRange(); else pressGridCell(cell, keys);
    } else if (head?.classList.contains('row-number')) pressGridCorner();
    else if (head) {
      pressGridColumn(Number(head.dataset.resultColumn), keys);
      if (plain) headDrag = { index: Number(head.dataset.resultColumn), from: event.clientX };
    } else if (row && target.closest('td.row-number')) pressGridRow(row, keys);
    else return;
    if (!cell || !plain) event.preventDefault();
    if (!head) gridDrag = { cell, row };
  });
  // A head that is dragged over another one takes its column there. Pinned columns stay among each other. A line shows the place until the button is let go.
  let headDrag;
  const dropHead = () => { if (headDrag?.over) headDrag.over.style.boxShadow = headDrag.shadow; headDrag = undefined; };
  function dragHead({ clientX, buttons }) {
    const record = current(), layout = record?.result && resultLayout(record), own = $('grid').querySelector(`thead th[data-result-column="${headDrag.index}"]`);
    if (!(buttons & 1) || editingCell || layout?.mode !== 'grid' || !own) { dropHead(); return; }
    if (headDrag.over) { headDrag.over.style.boxShadow = headDrag.shadow; headDrag.over = undefined; }
    if (Math.abs(clientX - headDrag.from) < 5) return;
    const over = [...$('grid').querySelectorAll('thead th[data-result-column]')].filter(head => layout.pinned.has(Number(head.dataset.resultColumn)) === layout.pinned.has(headDrag.index))
      .find(head => { const { left, right } = head.getBoundingClientRect(); return clientX >= left && clientX < right; });
    if (!over || over === own) return;
    Object.assign(headDrag, { over, shadow: over.style.boxShadow });
    over.style.boxShadow = `inset ${over.cellIndex > own.cellIndex ? -2 : 2}px 0 var(--vscode-focusBorder)`;
    over.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  document.addEventListener('mouseup', () => {
    const { index, over } = headDrag ?? {}, record = current();
    dropHead();
    if (!over?.isConnected || !record) return;
    updateResultLayout(layout => {
      const place = layout.order.indexOf(Number(over.dataset.resultColumn));
      layout.order.splice(layout.order.indexOf(index), 1);
      layout.order.splice(place, 0, index);
      saveColumnLayout(record, layout);
    });
  });
  // Dragging goes on from where the button was pressed, over cells or over row numbers.
  document.addEventListener('mousemove', event => {
    if (headDrag) dragHead(event);
    if (!gridDrag) return;
    if (!(event.buttons & 1) || editingCell) { gridDrag = undefined; return; }
    const box = $('grid').getBoundingClientRect(), within = (value, low, high) => Math.min(Math.max(value, low), high);
    const under = document.elementFromPoint(within(event.clientX, box.left + 2, box.right - 18), within(event.clientY, box.top + 2, box.bottom - 18));
    const row = under?.closest('#grid table.result-grid-sized > tbody > tr[data-result-row-index]'), cell = under?.closest('[data-result-cell]');
    if (gridDrag.cell ? !cell || cell === gridTabCell : !row || row === gridTabCell?.parentElement) return;
    if (gridDrag.cell) pressGridCell(cell, { shift: true }); else pressGridRow(row, { shift: true });
  });
  document.addEventListener('mouseup', () => { gridDrag = undefined; });
  $('grid').addEventListener('keydown', event => {
    if (event.target !== $('grid') || gridTabCell || !event.key.startsWith('Arrow') || event.ctrlKey || event.altKey || event.metaKey) return;
    const first = gridLines[0]?.cells[1];
    if (first) { event.preventDefault(); event.stopPropagation(); focusGridCell(first); }
  });
  $('grid').addEventListener('click', event => {
    const cell = event.target.closest('[data-result-cell]');
    // The field of a value that does not fit stays open, and its cell the chosen one.
    if (cell && cellPositions.get(cell)?.mode === 'grid' && !event.shiftKey && !event.ctrlKey && !event.metaKey && !(editingCell?.inline && directEditing(current()))) setGridTabCell(cell, true);
  });
  // The browser hands what is pasted to the place of the caret. A chosen cell without a field, as one of JSON, has none: it stands in another cell then, or nowhere.
  document.addEventListener('paste', event => {
    const cell = focusedElement();
    if (cellPositions.get(cell)?.mode !== 'grid' || cell.contains(event.target)) return;
    event.preventDefault(); event.stopImmediatePropagation();
    cell.onpaste?.(event);
  }, true);
  $('grid').addEventListener('contextmenu', event => {
    closeCellQuickToolbar();
    const header = event.target.closest('th[data-result-column]'), record = current();
    if (header && record?.result && resultLayout(record).mode === 'grid') {
      event.preventDefault();
      openHeaderMenu(record, Number(header.dataset.resultColumn), event.clientX, event.clientY);
      return;
    }
    const cell = event.target.closest('[data-result-cell]');
    if (cell && openCellMenu(cell, event.clientX, event.clientY)) event.preventDefault();
  });
  let lastFocused;
  document.addEventListener('focusin', event => { lastFocused = event.target; });
  window.addEventListener('focus', () => setTimeout(() => {
    const active = document.activeElement;
    // It may have gone again by now, and would be taken back.
    if (!document.hasFocus() || active && active !== document.body) return;
    // The page forgets which element had the focus when the window, another process, takes it. A field gets it again: what is typed next would
    // change a cell otherwise.
    if (lastFocused?.isConnected && lastFocused.matches('input:enabled, textarea:enabled') && lastFocused.getClientRects().length) { lastFocused.focus({ preventScroll: true }); return; }
    if (document.querySelector('dialog[open]')) return;
    if (!gridTabCell && $('grid').querySelector('table') && $('grid').getClientRects().length) { $('grid').focus({ preventScroll: true }); return; }
    if (!gridTabCell?.isConnected || !gridTabCell.getClientRects().length) return;
    gridTabCell.focus({ preventScroll: true });
  }));
  document.addEventListener('pointerdown', event => {
    if (!quickToolbar.hidden && !quickToolbar.contains(event.target) && event.target !== quickCell) {
      closeCellQuickToolbar();
    }
    if (headerColumn && !$('result-header-menu').contains(event.target) &&
        !document.getElementById('result-header-submenu')?.contains(event.target)) closeHeaderMenu();
    if (!$('result-column-context-menu').hidden && !$('result-column-context-menu').contains(event.target)) closeColumnMenu();
    if (menuCell && !$('result-cell-menu').contains(event.target) &&
        !document.getElementById('result-cell-submenu')?.contains(event.target)) closeCellMenu();
    if (localFilterPopup && !$('result-local-filter-popup').contains(event.target)) closeLocalFilterPopup();
  });
  // The Data Extractors popup closes on any press outside it, even one a grid handler stops from bubbling.
  document.addEventListener('pointerdown', event => {
    const popup = document.getElementById('result-extractor-popup');
    if (popup && !popup.contains(event.target)) closeDataExtractors();
  }, true);
  // A press or a key beside this page is not told to it: the menus go with the focus, which stays where it went.
  whenLeft(() => {
    closeHeaderMenu(); closeColumnMenu(); closeCellMenu(); closeLocalFilterPopup(); closeDataExtractors(); closeToolbarMenu();
    // The window of its font size takes the focus, and the documentation shows every step of it.
    if (valueDocAt?.isSized) { valueDocAt.isSized = false; closeValueDocMenu(); } else closeValueDoc();
    if (querySqlPopupResultId !== undefined) closeQuerySqlPopup();
  });
  $('result-header-menu').addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation(); closeHeaderMenu();
      gridTabCell?.focus();
      return;
    }
    if (event.key === 'ArrowRight' && document.activeElement?.getAttribute('aria-haspopup') === 'menu') {
      event.preventDefault(); event.stopPropagation();
      document.activeElement.click();
      return;
    }
    const items = [...$('result-header-menu').querySelectorAll('button:not(:disabled)')];
    const index = items.indexOf(document.activeElement);
    const destination = { Home: 0, End: items.length - 1,
      ArrowDown: (index + 1) % items.length, ArrowUp: (index + items.length - 1) % items.length }[event.key];
    if (destination === undefined || !items.length) return;
    event.preventDefault(); event.stopPropagation();
    closeHeaderSubmenu();
    items[destination].focus();
  });
  document.addEventListener('keydown', event => {
    const submenu = document.getElementById('result-header-submenu');
    if (!submenu?.contains(event.target) || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === 'Escape' || event.key === 'ArrowLeft') {
      event.preventDefault(); event.stopPropagation();
      closeHeaderSubmenu();
      $('result-header-menu').querySelector('[aria-haspopup="menu"]')?.focus();
      return;
    }
    const items = [...submenu.querySelectorAll('button')];
    const index = items.indexOf(document.activeElement);
    const destination = { Home: 0, End: items.length - 1,
      ArrowDown: (index + 1) % items.length, ArrowUp: (index + items.length - 1) % items.length }[event.key];
    if (destination === undefined) return;
    event.preventDefault(); event.stopPropagation();
    items[destination].focus();
  }, true);
  $('result-column-context-menu').addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault(); event.stopPropagation();
    closeColumnMenu();
    $('result-column-list').querySelector(`[data-result-column="${columnPicker?.selected}"]`)?.focus();
  });
  $('result-local-filter-popup').addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
    event.preventDefault(); event.stopPropagation(); closeLocalFilterPopup(true);
  });
  $('result-cell-menu').addEventListener('keydown', event => {
    if (event.isComposing || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const escape = event.key === 'Escape' && !event.shiftKey;
    if (escape || event.key === 'Tab') {
      if (escape) { event.preventDefault(); event.stopPropagation(); }
      closeCellMenu(true);
      return;
    }
    if (event.shiftKey) return;
    if (event.key === 'ArrowRight' && document.activeElement?.getAttribute('aria-haspopup') === 'menu') {
      event.preventDefault(); event.stopPropagation();
      document.activeElement.click();
      return;
    }
    const items = [...$('result-cell-menu').querySelectorAll('button:not(:disabled)')];
    const index = items.indexOf(document.activeElement);
    const destination = { Home: 0, End: items.length - 1,
      ArrowDown: (index + 1) % items.length, ArrowUp: (index + items.length - 1) % items.length }[event.key];
    if (destination === undefined || !items.length) return;
    event.preventDefault(); event.stopPropagation();
    closeCellSubmenu();
    items[destination].focus({ preventScroll: true });
  });
  // Submenu and Data Extractors keys: Escape or Left goes back to the menu row, arrows move over enabled rows.
  document.addEventListener('keydown', event => {
    const submenu = document.getElementById('result-cell-submenu'), extractors = document.getElementById('result-extractor-popup');
    const owner = submenu?.contains(event.target) ? submenu : extractors?.contains(event.target) ? extractors : undefined;
    if (!owner || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === 'Escape' || event.key === 'Tab' || owner === submenu && event.key === 'ArrowLeft') {
      event.preventDefault(); event.stopPropagation();
      if (owner === extractors) { closeDataExtractors(true); return; }
      const parent = cellSubmenuParent;
      closeCellSubmenu();
      if (event.key === 'Tab') closeCellMenu(true);
      else parent?.focus({ preventScroll: true });
      return;
    }
    const items = [...owner.querySelectorAll('button:not(:disabled)')];
    const index = items.indexOf(document.activeElement);
    const destination = { Home: 0, End: items.length - 1,
      ArrowDown: (index + 1) % items.length, ArrowUp: (index + items.length - 1) % items.length }[event.key];
    if (destination === undefined || !items.length) return;
    event.preventDefault(); event.stopPropagation();
    items[destination].focus({ preventScroll: true });
  }, true);
  quickToolbar.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented ||
        event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault(); event.stopPropagation();
    const cell = quickCell;
    closeCellQuickToolbar();
    cell?.isConnected && cell.focus({ preventScroll: true });
  });
  function routeGridShortcut(event, cell, position) {
    const record = current();
    if (editingCell || event.defaultPrevented || event.isComposing || event.metaKey ||
        !record?.result?.columns.length || resultLayout(record).mode !== 'grid') return false;
    if (event.getModifierState?.('AltGraph')) return false;
    const key = event.key.toLowerCase(), row = position ? cell.parentElement : undefined;
    let action;
    if (event.ctrlKey && event.altKey && event.shiftKey && key === 'enter') {
      const session = record.sessionState || record.result.state;
      if (session?.autocommit === false && !$('edit-tools').hidden && !$('submit-commit').disabled) action = () => $('submit-commit').click();
    } else if (event.ctrlKey && event.altKey && event.shiftKey && key === 'backspace') {
      // Clear Sorting for the selected column.
      const chosen = gridSelections.get(record.id)?.columns, column = position?.column ?? (chosen?.size === 1 ? [...chosen][0] : undefined);
      if (column !== undefined && columnSortRule(record, column)) {
        action = () => setColumnSort(record, column, undefined, true);
      }
    } else if (event.ctrlKey && event.altKey && event.shiftKey && key === 'm') {
      // Open in Value Editor, as the cell menu row does.
      const target = gridExpressionTarget(cell);
      if (sideTakes(record)) { if (position) action = () => openCellValueEditor(cell); }
      else if (target) action = () => openCell(target.record, target.position.rowId, target.column, target.value,
        target.position.inserted, target.position, true);
    } else if (event.ctrlKey && event.shiftKey && !event.altKey && ['enter', 'c', 'w'].includes(key)) {
      // Show Record View and Copy Aggregation Result.
      if (key === 'enter' && position && !$('view-cell-record').disabled) action = () => viewCellRecord(cell);
      else if (key === 'c' && position && !record.hasDraft) action = () => copyAggregationResult(record);
      else if (key === 'w' && position) action = () => growGridSelection(cell, true);
    } else if (event.shiftKey && !event.ctrlKey && key === 'enter') {
      // Open in Value Editor, with Alt too.
      if (position && sideTakes(record) || gridExpressionTarget(cell)) action = () => openCellValueEditor(cell);
    } else if (event.ctrlKey && !event.shiftKey) {
      if (event.altKey) {
        if (key === 'z') action = () => revertGridChange(record, position);
        else if (key === 'b' && canOpenObjectDefinition) action = () => vscode.postMessage({ type: 'openResultObjectDefinition', id: record.id,
          revision: record.chart?.revision, column: position?.column });
        else if (key === 'n' || key === 'd') action = () => stageGridValue(record, cell, position, key === 'n' ? 'null' : 'default');
        else if (key === 'arrowup') action = () => { if (!$('browse-pagination').hidden) $('page-previous').click(); };
        else if (key === 'arrowdown') action = () => { if (!$('browse-pagination').hidden) $('page-next').click(); };
      } else {
        if (key === 'q' && position && !position.inserted) action = () => showValueDoc(record, cell, position);
        if (key === ' ' && position) action = () => selectGridColumn(record, position.column);
        else if (key === 'w' && position) action = () => growGridSelection(cell, false);
        else if (key === 'a' && position) action = () => selectGridCells('all', 'all', cell, cell);
        if (key === 'c' && position && window.getSelection()?.isCollapsed !== false && !$('copy-cell').disabled) {
          action = () => copyCell(cell, true);
        } else if (key === 'f') action = () => openGridFind(record, cell);
        else if (key === 'g') action = () => openRowPicker(record, position);
        else if (key === 'f12') action = () => openColumnPicker(record, position);
        else if (key === 'f5') action = () => { if (!$('reload').disabled) $('reload').click(); };
        else if (key === 'y') action = () => directEditing(record) ? deleteGridRows(record) : row?.querySelector('button[aria-label^="Delete "]')?.click();
        else if (key === 'd' && position && !$('edit-tools').hidden && !$('add-row').disabled) action = () => cloneGridRow(record, cell);
        else if (key === 'enter') action = () => {
          if (!$('edit-tools').hidden && !$('submit-changes').disabled) $('submit-changes').click();
        };
      }
    } else if (event.altKey && event.shiftKey && !event.ctrlKey && (key === 'arrowup' || key === 'arrowdown')) {
      // ORDER BY Ascending and Descending for the selected column.
      if (position && columnSortable(record, position.column)) {
        action = () => setColumnSort(record, position.column, key === 'arrowup' ? 'asc' : 'desc', false);
      }
    } else if (event.altKey && event.shiftKey && !event.ctrlKey && key === 'b') {
      action = () => vscode.postMessage({ type: 'revealResultObject', id: record.id,
        revision: record.chart?.revision, column: position?.column });
    } else if (event.altKey && !event.ctrlKey && !event.shiftKey) {
      if (key === 'delete') action = () => directEditing(record) ? deleteGridRows(record) : row?.querySelector('button[aria-label^="Delete "]')?.click();
      else if (key === 'insert') action = addGridRow;
    } else if (!event.ctrlKey && !event.altKey) {
      if (key === ' ' && event.shiftKey && position) action = () => selectGridRow(cell);
      else if (key === 'delete' && !event.shiftKey && directEditing(record)) action = () => deleteGridRows(record);
      else if (key === 'f4' && !event.shiftKey) action = () => {
        const linkKind = position && selectedCellLinkKind(record, position, false);
        if (linkKind) openCellQuickLink(record, position, linkKind, 'f4');
        else if (directEditing(record)) openRelatedRows(record, position);
        else row?.querySelector('button[aria-label^="Open related rows "]')?.click();
      };
    }
    if (!action) return false;
    event.preventDefault(); event.stopPropagation();
    if (!event.repeat) action();
    return true;
  }
  $('grid').addEventListener('keydown', event => {
    const cell = cellOf(event.target);
    const position = cellPositions.get(cell);
    // The browser would take back what was written into some field before.
    if (cell !== event.target && event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'z') event.preventDefault();
    if (event.key === 'Escape' && plainKey(event) && !event.isComposing && !quickToolbar.hidden) {
      event.preventDefault(); event.stopPropagation();
      closeCellQuickToolbar();
      return;
    }
    if (event.key === 'Escape' && plainKey(event) && !event.isComposing && !editingCell && current()?.gridError) {
      event.preventDefault(); event.stopPropagation();
      closeGridError();
      return;
    }
    if ((position?.mode === 'grid' || cell === $('grid')) && routeGridShortcut(event, cell, position)) return;
    if (editingCell || event.defaultPrevented || event.isComposing) return;
    if (cell === $('grid')) {
      if (!plainKey(event)) return;
      if (['PageDown', 'ArrowDown', 'End'].includes(event.key)) moveScroll('next', true);
      else if (['PageUp', 'ArrowUp', 'Home'].includes(event.key)) moveScroll('previous', true);
      return;
    }
    if (position?.mode !== 'grid') return;
    const menuKey = event.key === 'ContextMenu' && plainKey(event) || event.key === 'F10' && event.shiftKey &&
      !event.altKey && !event.ctrlKey && !event.metaKey;
    if (menuKey) {
      const rect = cell.getBoundingClientRect();
      if (openCellMenu(cell, rect.left, rect.bottom)) { event.preventDefault(); event.stopPropagation(); }
      return;
    }
    if (event.altKey || event.metaKey || event.ctrlKey && !['Home', 'End', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const row = cell.parentElement, rows = gridLines, from = lineOf(cell)?.at ?? -1, end = rows.length - 1;
    let rowIndex = from, column = cell.cellIndex;
    const page = Math.max(1, Math.floor(($('grid').clientHeight - row.offsetHeight) / Math.max(1, row.offsetHeight)) - 1);
    switch (event.key) {
      case 'Tab': {
        event.preventDefault(); event.stopPropagation();
        clearGridRange(); focusGridCell(gridCellBeside(cell, event.shiftKey));
        return;
      }
      // With Ctrl an arrow goes as far as the rows and columns go.
      case 'ArrowLeft': column = event.ctrlKey ? 1 : column - 1; break;
      case 'ArrowRight': column = event.ctrlKey ? row.cells.length - 1 : column + 1; break;
      case 'ArrowUp': rowIndex = event.ctrlKey ? 0 : rowIndex - 1; break;
      case 'ArrowDown': rowIndex = event.ctrlKey ? end : rowIndex + 1; break;
      case 'PageUp': rowIndex = from === 0 ? -1 : Math.max(0, from - page); break;
      case 'PageDown': rowIndex = from === end ? end + 1 : Math.min(end, from + page); break;
      case 'Home': if (event.ctrlKey) rowIndex = 0; else column = 1; break;
      case 'End': if (event.ctrlKey) rowIndex = end; else column = row.cells.length - 1; break;
      default: return;
    }
    event.preventDefault(); event.stopPropagation();
    const destination = column > 0 && column <= gridColumns.length && rows[rowIndex]?.cells[column];
    if (event.shiftKey) { if (destination) extendGridSelection(cell, destination); return; }
    clearGridRange();
    if (destination && destination !== cell) focusGridCell(destination);
    else if (rowIndex < 0 || rowIndex > end) {
      moveScroll(rowIndex < 0 ? 'previous' : 'next', true);
    }
  });
  // Edit Filter Criteria, however the rows are shown. The result of a query has no such field, and the key does nothing there. From a field,
  // as that of Find, it goes on to the window as every other key does.
  $('result-content').addEventListener('keydown', event => {
    const record = current();
    if (!(event.ctrlKey && event.altKey && event.shiftKey) || event.metaKey || event.key.toLowerCase() !== 'f' || editingCell || event.defaultPrevented || event.isComposing || event.getModifierState('AltGraph') ||
        event.target !== typingField && event.target.closest('input, textarea, select') || !record?.result?.columns.length) return;
    event.preventDefault(); event.stopPropagation();
    if (event.repeat) return;
    if (record.tableQuery) { showTableFilter(true); $('table-where').focus(); } else if (!browseQueryBar.hidden) $('browse-where').focus();
  });
  document.addEventListener('keydown', event => {
    // The focused result owns submit chords even when the current control cannot submit.
    // Keep them out of Code OSS's window-level forwarding listener.
    if (event.isComposing) return;
    if (!$('database-query-plan').hidden && $('database-query-plan').contains(document.activeElement) &&
        event.ctrlKey && event.altKey && event.shiftKey && !event.metaKey && event.key.toLowerCase() === 'u') {
      event.preventDefault();
      event.stopPropagation();
      $('database-plan-diagram').click();
      return;
    }
    const changingToolsWhileEditing = editingCell && event.altKey && !event.shiftKey &&
      !event.ctrlKey && !event.metaKey && event.key === '8';
    if (changingToolsWhileEditing || submitShortcut(event)) {
      event.preventDefault();
      event.stopPropagation();
    }
  });
  $('page-size').onchange = () => {
    const record = current(), state = record && queryPages.get(record.id);
    if (record?.result?.browse) browse(0, Number($('page-size').value));
    else if (state?.enabled) { state.pageSize = Number($('page-size').value); state.page = 0; render(); }
  };
  queryPageToggle.onclick = () => {
    const record = current();
    if (!record || centralTable || record.result?.browse) return;
    const state = queryPageState(record);
    state.enabled = !state.enabled;
    state.page = 0;
    render();
  };
  const applyBrowseQueryBar = () => {
    const record = current(), form = browseForms.get(record?.id), browse = record?.result?.browse;
    if (!record || !form || !browse || $('browse-query-apply').disabled) return;
    try {
      if (form.advancedWhere && !form.whereTouched || form.advancedOrder && !form.orderTouched) {
        throw Error('Grouped or advanced rules are active. Edit them in Sort and Filter, or enter replacement conditions here.');
      }
      const filters = parseWhereBar(form.whereText, record.result.edit.columns);
      const sort = parseOrderBar(form.orderText,
        browse.sortOptions?.columns || record.result.edit.columns.filter(column => !['binary', 'json', 'unsupported'].includes(column.kind)));
      form.barError = '';
      const requestId = send('browseTable', { query: { page: 0, pageSize: normalPageSize(browse), sort, filters } });
      if (requestId) form.pendingBar = { requestId, where: form.whereText, order: form.orderText };
    } catch (error) {
      form.barError = error.message;
      $('browse-query-error').textContent = form.barError;
    }
  };
  for (const [kind, id] of [['where', 'browse-where'], ['order', 'browse-order']]) {
    const input = $(id), history = $('browse-' + kind + '-history');
    input.oninput = () => {
      const form = browseForms.get(current()?.id);
      if (!form) return;
      form[kind + 'Text'] = input.value;
      form[kind + 'Touched'] = true;
      form.barError = '';
      $('browse-query-error').textContent = '';
    };
    input.onkeydown = event => {
      if (event.isComposing || event.defaultPrevented) return;
      if (event.key === 'Enter' && !event.ctrlKey && !event.altKey && !event.metaKey) {
        event.preventDefault(); event.stopPropagation(); applyBrowseQueryBar();
      } else if (event.altKey && event.key === 'ArrowDown') {
        event.preventDefault(); event.stopPropagation(); history.focus();
      } else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); focusChosenCell(); }
    };
    history.onchange = () => {
      const form = browseForms.get(current()?.id);
      if (!form || !history.value) return;
      form[kind + 'Text'] = history.value;
      form[kind + 'Touched'] = true;
      $(id).value = history.value;
      applyBrowseQueryBar();
    };
  }
  $('browse-query-apply').onclick = applyBrowseQueryBar;
  $('browse-sort-via-order').onchange = () => {
    const record = current();
    if (!record?.result?.browse) return;
    localFilterState(record).sortViaOrderBy = $('browse-sort-via-order').checked;
    render();
  };
  $('browse-options').onclick = () => { const form = browseForms.get(current()?.id); if (form) { form.expanded = !form.expanded; render(); } };
  $('browse-form').onsubmit = event => { event.preventDefault(); const record = current(), form = browseForms.get(record?.id); if (form) send('browseTable', { query: { page: 0, pageSize: normalPageSize(record.result.browse), sort: form.sort, filters: filterInput(form.filters) } }); };
  $('clear-browse').onclick = () => send('browseTable', { query: { page: 0, pageSize: normalPageSize(current().result.browse), sort: [], filters: [] } });
  vscode.postMessage({ type: 'ready' });
})();
