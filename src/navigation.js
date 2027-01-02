'use strict';

const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { settingsIndex, actionsIndex, gitIndex, gitSummary, rankItems, firstDatabaseMatches, MAX_RESULTS } = require('./navigation-index');
const { createDeclarationOrUsages } = require('./declaration-or-usages');
const { createTextMatcher, textSearchOptions } = require('./navigation-text-search');
const { ignoredPatterns, excludeGlob } = require('./ignored-files');
const { keepFiles } = require('./kept-project-files');
const { sqlFilesOf } = require('./inspections/sql-files');
const { nameMatcher, byRank } = require('./db/name-match');

const HISTORY_KEY = 'rocketbrain.recentFiles';
const MAX_RECENT_FILES = 50;
const MAX_FILES = 20000;
// The Preview of a row of the current live connection reads its text from here (docs/desktop-04630-search-everywhere-sources.md).
const LIVE_PREVIEW = 'rocketbrain-search-live';
const MAX_POPUP_SESSIONS = 4;
// The files a text is looked for in. What a build made of them is left out by its kind, and by the folder it stands in.
const LIBRARY = 'rocketbrain-library';
const TEXT_FILE = /\.(?:java|kt|kts|sql|dsql|ddl|fnc|pck|pk[bs]|pls|prc|tp[bs]|trg|vw|xml|json|ya?ml|properties|gradle|md|txt|js|jsx|ts|tsx|html|css|scss|py|sh)$/iu;
const NO_TEXT = ['class', 'jar', 'war', 'ear', 'zip', 'gz', 'exe', 'dll', 'so', 'png', 'jpg', 'gif', 'ico', 'pdf', 'woff', 'woff2', 'ttf'].map(kind => `**/*.${kind}`);
const OUTPUT = /\/(?:target|build|out|dist|bin(?=\/(?:main|test|default)\/))(?=\/)/gu, MODULE_FILE = /^(?:pom\.xml|build\.gradle(?:\.kts)?|package\.json|.+\.iml)$/iu;
// So long All waits for the texts. The next key goes on where this one stopped.
const ALL_TEXT_TIME = 1000;
const MAX_TEXT_FILE_BYTES = 256 * 1024;
const MAX_TEXT_BYTES = 16 * 1024 * 1024;
// The folders a search for files always skips, then Editor | File Types | Ignored Files and Folders (ignored-files.js).
const EXCLUDED = ['node_modules', '.git'], EXCLUDED_BASE = EXCLUDED.map(name => `**/${name}/**`);
const DATABASE_KINDS = new Set(['data-source', 'schema', 'table', 'view', 'procedure', 'function', 'trigger',
  'event', 'sequence', 'package', 'package-body', 'type', 'column', 'index', 'constraint']);
const DATABASE_KIND_COMMANDS = Object.freeze({ databases: 'schema', schemas: 'schema', tables: 'table',
  views: 'view', procedures: 'procedure', functions: 'function', triggers: 'trigger', events: 'event',
  sequences: 'sequence', packages: 'package', 'package-bodies': 'package-body', columns: 'column',
  indexes: 'index', constraints: 'constraint' });
// What the names that are kept of MySQL and MariaDB do not hold: the server is asked for these.
const SERVER_KINDS = ['event', 'sequence', 'package', 'package-body'];

function databaseKindCommand(value) {
  const match = /^\/([a-z][a-z-]*)(?:[ \t]+(.+))?$/i.exec(value);
  const token = match?.[1].toLowerCase();
  const kind = token && Object.hasOwn(DATABASE_KIND_COMMANDS, token) && DATABASE_KIND_COMMANDS[token];
  return kind ? { kind, ...(match[2] && { term: match[2].trim() }) } : null;
}

const searchHint = 'Search files, symbols, actions, settings and Git · # symbols · > actions · @ settings · % Git · $ database';

function registerNavigation(vscode, context, { databaseSearch, hasLiveDatabase = () => false, liveSourceName = () => undefined, keepsMysqlNames = false, isSourceSearched = () => true,
  getMode = () => undefined, desktop = false, declarationCommandRegistered = false, allTextTime = ALL_TEXT_TIME } = {}) {
  let disposed = false;
  // Maximum number of recent files, of Advanced Settings.
  const most = () => { const value = vscode.workspace.getConfiguration?.('rocketbrain.workbench')?.get?.('recentFilesLimit'); return Number.isInteger(value) && value > 0 ? value : MAX_RECENT_FILES; };
  let recentFiles = readHistory(context.workspaceState.get(HISTORY_KEY, []), most());
  let historyTask = Promise.resolve();
  const openPickers = new Set();
  const gitReports = new Map();
  const popupSessions = new Map();

  function enqueueHistory(task) {
    historyTask = historyTask.catch(() => {}).then(task);
    return historyTask;
  }

  function isWorkspaceFile(uri) {
    return uri && uri.scheme === 'file' && Boolean(vscode.workspace.getWorkspaceFolder(uri));
  }

  async function existingUri(value) {
    try {
      const uri = typeof value === 'string' ? vscode.Uri.parse(value, true) : value;
      if (!isWorkspaceFile(uri)) return undefined;
      const stat = await vscode.workspace.fs.stat(uri);
      return (stat.type & vscode.FileType.File) !== 0 ? uri : undefined;
    } catch {
      return undefined;
    }
  }

  async function pruneHistory() {
    const uris = await Promise.all(recentFiles.map(existingUri));
    recentFiles = uris.filter(Boolean).map(uri => uri.toString()).slice(0, most());
    if (!disposed) await context.workspaceState.update(HISTORY_KEY, recentFiles);
    return uris.filter(Boolean).slice(0, most());
  }

  function rememberEditor(editor) {
    const uri = editor && editor.document.uri;
    if (!isWorkspaceFile(uri)) return;
    void enqueueHistory(async () => {
      if (disposed) return;
      const existing = await existingUri(uri);
      if (disposed || !existing) return;
      const value = uri.toString();
      recentFiles = [value, ...recentFiles.filter(entry => entry !== value)].slice(0, most());
      await context.workspaceState.update(HISTORY_KEY, recentFiles);
    }).catch(() => {});
  }

  function fileItem(uri) {
    const relativePath = vscode.workspace.asRelativePath(uri, true);
    const name = relativePath.split(/[\\/]/).pop() || relativePath;
    return { type: 'file', label: name, description: relativePath, uri, alwaysShow: true };
  }

  /** The files of the project for one search window. What its first key found and read counts for the next ones until a file is another one. */
  function projectFiles(token) {
    const search = { pattern: '**/*', skipped: EXCLUDED, most: MAX_FILES, token }, leave = base => () => excludeGlob(base, ignoredPatterns(vscode));
    const names = keepFiles(vscode, { ...search, exclude: leave(EXCLUDED_BASE), isBrief: true });
    const texts = keepFiles(vscode, { ...search, exclude: leave([...EXCLUDED_BASE, ...NO_TEXT]), named: TEXT_FILE, make: text => text.includes('\0') ? undefined : text });
    const rootsNow = () => (vscode.workspace.workspaceFolders ?? []).map(folder => folder.uri.fsPath);
    let listed, items, found, searched;
    /** { uris, look, isPartial }: the files with a text, those that are open first, so that no limit leaves them out. */
    async function textFiles() {
      const { uris, look } = await texts.now();
      if (found !== uris) { found = uris; searched = textFilesOf(uris, rootsNow()); }
      const isFull = uris.length >= MAX_FILES, open = new Set((vscode.workspace.textDocuments ?? []).map(document => document.uri.toString())), first = searched.filter(uri => open.has(uri.toString()));
      // The list does not say whether a file it was too short for is one of the build.
      if (isFull) for (const { uri } of vscode.workspace.textDocuments ?? []) if (isWorkspaceFile(uri) && TEXT_FILE.test(uri.path) && !first.some(other => other.toString() === uri.toString())) first.push(uri);
      return { uris: [...first, ...searched.filter(uri => !open.has(uri.toString()))], look, isPartial: isFull };
    }
    return { texts: textFiles, dispose() { names.dispose(); texts.dispose(); },
      async items() { const { uris } = await names.now(); if (listed !== uris) { listed = uris; const isBuilt = builtFiles(uris, rootsNow()); items = uris.map(uri => isBuilt(uri) ? { ...fileItem(uri), isBuilt: true } : fileItem(uri)); } return items; } };
  }

  /** Answers { items, isPartial, isLate }: what was found, whether a limit left files out, and whether time ran out before all were read. */
  async function textResults(term, token, options, acceptedFileTypes, files, time = Infinity) {
    const none = { items: [] }, end = Date.now() + time, familyOf = fileFamilies();
    if (term.length < 2 || token.isCancellationRequested) return none;
    if (acceptedFileTypes?.size === 0) return none;
    const { uris, look, ...list } = await files.texts();
    if (token.isCancellationRequested) return none;
    // The rows of each file: four are read at a time, and the last one may be ready first.
    const found = [];
    let next = 0, count = 0, inspectedBytes = 0, { isPartial } = list, isLate = false;
    const matcher = createTextMatcher(term, options, token);
    async function scan() {
      while (!token.isCancellationRequested && next < uris.length && count < MAX_RESULTS) {
        if (Date.now() >= end) { isLate = true; return; }
        const at = next++, uri = uris[at];
        if (acceptedFileTypes && !acceptedFileTypes.has(familyOf(uri))) continue;
        let text;
        try {
          const file = await look(uri);
          if (file.size > MAX_TEXT_FILE_BYTES || file.size < 0) { isPartial = true; continue; }
          if (inspectedBytes + file.size > MAX_TEXT_BYTES) { isPartial = true; next = uris.length; return; }
          inspectedBytes += file.size;
          text = await file.value();
        } catch { /* A file may disappear or be unavailable while search is running. */ }
        if (text === undefined || token.isCancellationRequested) continue;
        const matches = await matcher.match(text), results = found[at] = [];
        for (const { index, length } of matches) {
          if (results.length >= MAX_RESULTS || token.isCancellationRequested) break;
            const lineStart = text.lastIndexOf('\n', index - 1) + 1;
            const lineEnd = text.indexOf('\n', index);
            const line = text.slice(lineStart, lineEnd < 0 ? undefined : lineEnd).replace(/\r$/, '');
            const lineNumber = text.slice(0, lineStart).split('\n').length - 1;
            const character = index - lineStart;
            const endOffset = index + length;
            const endLineStart = text.lastIndexOf('\n', endOffset - 1) + 1;
            const endLineNumber = text.slice(0, endLineStart).split('\n').length - 1;
            const range = new vscode.Range(lineNumber, character, endLineNumber, endOffset - endLineStart);
            const relativePath = vscode.workspace.asRelativePath(uri, true);
            results.push({ type: 'text', label: relativePath.split(/[\\/]/).pop() || relativePath,
              description: `${relativePath}:${lineNumber + 1}`, preview: line.trim().slice(0, 180), uri, range });
        }
        count += results.length;
      }
    }
    try {
      await Promise.all(Array.from({ length: 4 }, scan));
      return token.isCancellationRequested ? none : { items: found.flat().slice(0, MAX_RESULTS), isPartial, isLate };
    } finally { matcher.dispose(); }
  }

  /** The places in the texts of the libraries. The next search of the window, and its end, stop this one. */
  async function libraryTexts(term, options, limit, token, sessionId) {
    const id = `search-${sessionId}`, run = (name, request) => vscode.commands.executeCommand(`rocketbrain.project.${name}`, request).then(undefined, () => undefined);
    if (term.length < 2 || limit < 1 || token.isCancellationRequested) return []; const stop = token.onCancellationRequested?.(() => void run('findInLibraries.stop', id));
    try {
      const found = await run('findInLibraries', { id, text: term, regex: options?.regex === true, words: options?.wholeWords === true, matchCase: options?.matchCase === true, limit });
      return (found?.places ?? []).map(({ uri: address, line, column, endLine, endColumn, text }) => {
        const uri = vscode.Uri.parse(address), label = uri.path.split('/').at(-1);
        return { type: 'text', external: true, label, description: `${uri.path.split('!/').at(-1)}:${line}`, preview: text.trim().slice(0, 180), uri, range: new vscode.Range(line - 1, column - 1, endLine - 1, endColumn - 1) };
      });
    } finally { stop?.dispose?.(); }
  }

  function managePicker(picker, accept) {
    let closed = false;
    const listeners = [];
    const cleanup = [];
    let resolveClosed;
    const finished = new Promise(resolve => { resolveClosed = resolve; });
    const session = {
      get closed() { return closed; },
      finished,
      add: disposable => listeners.push(disposable),
      onClose: callback => cleanup.push(callback),
      close() {
        if (closed) return;
        closed = true;
        openPickers.delete(session);
        for (const callback of cleanup) callback();
        for (const listener of listeners) listener.dispose();
        picker.dispose();
        resolveClosed();
      }
    };
    openPickers.add(session);
    session.add(picker.onDidHide(() => session.close()));
    session.add(picker.onDidAccept(() => {
      const item = picker.selectedItems[0];
      if (!item) return;
      picker.hide();
      void Promise.resolve().then(() => accept(item)).catch(() => {
        void vscode.window.showErrorMessage('Rocketbrain could not open the selected item.');
      });
    }));
    return session;
  }

  async function openItem(item, side = false) {
    // A text of a library opens as the class the Java engine has for it (src/java/library-texts.js).
    if (item.uri?.scheme === LIBRARY) {
      const { start, end } = item.range; await vscode.commands.executeCommand('rocketbrain.project.openLibraryText', { uri: item.uri.toString(), line: start.line + 1, column: start.character + 1, endLine: end.line + 1, endColumn: end.character + 1, beside: side });
      return { uri: item.uri.toString() };
    }
    if (item.type === 'plugins') {
      await vscode.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'plugins' });
      return { page: 'plugins' };
    }
    if (item.type === 'action') {
      const available = actionsIndex(vscode.extensions.all, await vscode.commands.getCommands(true));
      if (!available.some(action => action.command === item.command)) throw Error('The selected action is no longer available.');
      await vscode.commands.executeCommand(item.command);
      return { command: item.command };
    }
    if (item.type === 'setting') {
      if (!/^[\w.-]{1,200}$/.test(item.key)) throw Error('Choose a known setting.');
      await vscode.commands.executeCommand('workbench.action.openSettings', '@id:' + item.key);
      return { setting: item.key };
    }
    if (item.type === 'branch' || item.type === 'commit') {
      const report = await gitSummary(vscode, item);
      const uri = vscode.Uri.from({ scheme: 'rocketbrain-git-search', path: `/${randomUUID()}/Git revision.txt` });
      if (gitReports.size >= 8) gitReports.delete(gitReports.keys().next().value);
      gitReports.set(uri.toString(), report);
      await vscode.window.showTextDocument(uri, { preview: false });
      return { uri: uri.toString(), hash: item.hash };
    }
    if (item.type === 'database' && item.open) return item.open();
    if (item.type === 'database') return databaseSearch.open(item.report, item.index);
    await vscode.window.showTextDocument(item.uri, {
      preview: false,
      ...(item.range ? { selection: item.range } : {}),
      // Open In Right Split of Search Everywhere.
      ...(side ? { viewColumn: vscode.ViewColumn?.Beside ?? -2 } : {})
    });
    return { uri: item.uri.toString() };
  }

  /** files: the projectFiles of the window. */
  function searchSession(files, fixedMode = '') {
    let settings, actions, git;
    return async (input, token, filters = {}) => {
      const value = input.trim();
      const prefix = !fixedMode && ['#', '>', '@', '%', '$'].includes(value[0]) ? value[0] : '';
      const mode = fixedMode || prefix;
      const term = prefix ? value.slice(1).trim() : value;
      if (term.length > 200 || token?.isCancellationRequested) return [];

      async function symbols() {
        if (term.length < 2) return [];
        const matches = await vscode.commands.executeCommand('vscode.executeWorkspaceSymbolProvider', term);
        const classKinds = [vscode.SymbolKind?.Class, vscode.SymbolKind?.Interface, vscode.SymbolKind?.Enum];
        return (matches ?? []).filter(symbol => symbol.location?.uri &&
          (mode !== 'class' || classKinds.includes(symbol.kind) && /\.(?:java|kt|kts)$/i.test(symbol.location.uri.path)) &&
          (filters.scope !== 'project' || isWorkspaceFile(symbol.location.uri)) &&
          (!filters.symbolKinds || filters.symbolKinds.has(symbolFamily(symbol.kind))))
          .slice(0, MAX_RESULTS).map(symbol => ({
          type: 'symbol', label: symbol.name,
          description: ['Symbol', symbol.containerName, vscode.workspace.asRelativePath(symbol.location.uri, true)].filter(Boolean).join(' · '),
          uri: symbol.location.uri, range: symbol.location.range, symbolKind: symbol.kind,
          external: !isWorkspaceFile(symbol.location.uri)
        }));
      }

      if (mode === 'text') return (await textResults(term, token, filters.textOptions, filters.fileTypes, files)).items;

      // Search Everywhere accepts a typed absolute path even when the file is
      // outside the project. Resolve only that exact path; do not enumerate
      // directories outside the active workspace.
      if ((!mode || mode === 'files') && (path.isAbsolute(term) || path.win32.isAbsolute(term))) {
        try {
          const uri = vscode.Uri.file(term);
          const stat = await vscode.workspace.fs.stat(uri);
          if (!token?.isCancellationRequested && (stat.type & vscode.FileType.File) !== 0) {
            if (filters.fileTypes && !filters.fileTypes.has(fileFamilies()(uri))) return [];
            return [{ ...fileItem(uri), description: uri.fsPath || term,
              external: !isWorkspaceFile(uri) }];
          }
        } catch { /* A mistyped or inaccessible path has no search result. */ }
        return [];
      }

      async function databaseItems() {
        // The explicit `$` route predates desktop modes and also serves VSIX callers.
        // All-tab callers are separately limited to DataGrip below.
        // One letter finds the names that begin with it.
        if (term.length < (keepsMysqlNames ? 1 : 2) || term.length > 128 || !vscode.workspace.isTrusted) return [];
        const saved = await savedDatabaseItems();
        if (token?.isCancellationRequested) return [];
        if (!databaseSearch || !hasLiveDatabase() || !asksServer()) return firstDatabaseMatches(saved, term);
        // A live search that fails says so only when the saved files found nothing.
        const live = await liveDatabaseItems().catch(error => { if (!saved.length) throw error; return []; });
        if (!keepsMysqlNames) return firstDatabaseMatches([...saved, ...live], term);
        const match = nameMatcher(term);
        return firstDatabaseMatches(byRank([...saved, ...live.filter(item => SERVER_KINDS.includes(item.objectKind)).map(item => ({ ...item, ...match(item.label, [item.objectSchema]) }))]), term);
      }
      const asksServer = () => !keepsMysqlNames || term.length > 1 && Boolean(filters.databaseKinds && SERVER_KINDS.some(kind => filters.databaseKinds.has(kind))) && isSourceSearched(filters.databaseSource, filters.databaseWithout);
      // The names of the data sources. A selected MySQL schema excludes other sources.
      async function savedDatabaseItems() {
        if (databaseKindCommand(term) || filters.databaseSchemas) return [];
        const kinds = filters.databaseKinds ? [...filters.databaseKinds] : undefined;
        // Without the database part of the extension there are no saved files to search.
        const found = await (async () => vscode.commands.executeCommand('rocketbrain.db.searchSavedObjects', { term, ...kinds ? { kinds } : {}, ...keepsMysqlNames ? { withMysql: true } : {},
          ...filters.databaseSource ? { scope: filters.databaseSource } : {}, ...filters.databaseWithout ? { without: filters.databaseWithout } : {} }))().catch(() => []);
        return (Array.isArray(found) ? found : []).filter(object => object && typeof object.name === 'string').map(object => ({ type: 'database', label: object.name,
          description: [object.kind, object.schema, object.source].filter(Boolean).join(' · '), objectKind: object.kind, objectSchema: object.schema,
          objectSource: object.source, previewUri: typeof object.preview === 'string' ? object.preview : undefined, rank: object.rank, marks: object.marks,
          // A data source or schema opens the console of the data source, a trigger its source, a column or an index the data of its table, as DataGrip did.
          open: () => object.target?.jdbc === true ? vscode.commands.executeCommand('rocketbrain.db.openJdbcSearchResult', object.target)
            : object.target?.mysql === true || object.target?.ddl === true ? vscode.commands.executeCommand('rocketbrain.db.openNamedSearchResult', object.target)
            : ['data-source', 'schema'].includes(object.kind) ? vscode.commands.executeCommand('rocketbrain.db.files.openDefaultConsole', { profileId: object.target?.profileId })
            : object.kind === 'trigger' ? vscode.commands.executeCommand('rocketbrain.sqlite.openSavedDefinition', { profileId: object.target?.profileId, revision: object.target?.revision,
              name: object.target?.trigger, kind: 'trigger', table: object.target?.object?.name })
            : vscode.commands.executeCommand('rocketbrain.sqlite.openSavedObject', object.target) }));
      }
      async function liveDatabaseItems() {
        const command = databaseKindCommand(term);
        if (command && !databaseSearch.searchKind) return [];
        const selected = filters.databaseSchemas && { schemas: filters.databaseSchemas,
          expectedScopeRevision: filters.databaseScopeRevision };
        const scoped = filters.requireAllDatabaseSchemas
          ? { requireAllSchemas: true, ...selected } : {};
        const report = command
          ? await databaseSearch.searchKind({ ...command, ...scoped }, token)
          : await databaseSearch.search({ term, roots: [], includeDdl: false, ...scoped }, token);
        return report.results.map((item, index) => ({ type: 'database', label: item.object.name,
          description: [item.object.kind, item.object.schema, item.object.owner?.name].filter(Boolean).join(' · '),
          objectKind: item.object.kind, objectSchema: item.object.schema, report: report.id, index,
          // "order rocketbrain_fixture [MariaDB 11.4 QA]", and a column or an index with its table, as the rows of SQLite files.
          objectContainer: item.object.owner?.name ? `${item.object.schema}.${item.object.owner.name}` : undefined, objectSource: liveSourceName() || undefined,
          previewUri: databaseSearch.previewText ? `${LIVE_PREVIEW}:/${encodeURIComponent(String(item.object.name).replace(/[\\/]/g, '_'))}.sql?${encodeURIComponent(JSON.stringify({ report: report.id, index }))}` : undefined }))
          .filter(item => (!filters.databaseKinds || filters.databaseKinds.has(item.objectKind)) &&
            (!filters.databaseSchemas || filters.databaseSchemas.includes(item.objectSchema)))
          .slice(0, MAX_RESULTS);
      }
      if (mode === '$') return databaseItems();

      const sources = [], isBrief = filters.isBrief === true;
      // What a build made is no file of the project. The Database mode builds nothing: there a folder with such a name is one of the user.
      if (!mode || mode === 'files') sources.push(filters.scope === 'project' && getMode() !== 'datagrip' ? files.items().then(items => items.filter(item => !item.isBuilt)) : files.items());
      // The window has the actions, the settings and Git from elsewhere.
      if (mode === '>' || !mode && !isBrief && term.length >= 2) sources.push(actions ??= vscode.commands.getCommands(true)
        .then(commands => actionsIndex(vscode.extensions.all, commands).filter(item => item.command !== 'rocketbrain.searchEverywhere')));
      if (mode === '@' || !mode && !isBrief && term.length >= 2) sources.push(settings ??= settingsIndex(vscode.extensions.all));
      if (mode === '%' || !mode && !isBrief && term.length >= 2) sources.push(git ??= gitIndex(vscode));
      if (mode === '#' || mode === 'class' || !mode && term.length >= 2) sources.push(symbols());
      if (!mode && term.length >= 2 && getMode() === 'datagrip') sources.push(databaseItems());
      const resolved = await Promise.allSettled(sources);
      if (token?.isCancellationRequested) return [];
      const familyOf = fileFamilies(), items = resolved.flatMap(result => result.status === 'fulfilled' ? result.value : [])
        .filter(item => item.type !== 'file' || !filters.fileTypes || filters.fileTypes.has(familyOf(item.uri)));
      return (mode === '#' ? items : rankItems(items, term)).slice(0, MAX_RESULTS);
    };
  }

  function closePopupSession(id) {
    const session = popupSessions.get(id);
    if (!session) return;
    popupSessions.delete(id);
    session.active?.cancel();
    session.active?.dispose();
    session.lifetime.cancel();
    session.lifetime.dispose();
    session.files.dispose();
    session.results.clear();
  }

  function popupSession(id) {
    if (typeof id !== 'string' || !/^[\w:-]{1,80}$/.test(id)) throw Error('Invalid search session.');
    let session = popupSessions.get(id);
    if (session) return session;
    if (popupSessions.size >= MAX_POPUP_SESSIONS) closePopupSession(popupSessions.keys().next().value);
    const lifetime = new vscode.CancellationTokenSource(), files = projectFiles(lifetime.token);
    session = { lifetime, files, searches: new Map([['all', searchSession(files)]]),
      active: undefined, revision: -1, results: new Map() };
    popupSessions.set(id, session);
    return session;
  }

  function symbolFamily(kind) {
    const kinds = vscode.SymbolKind || {};
    if ([kinds.Class, kinds.Interface, kinds.Enum, kinds.Struct].includes(kind)) return 'class';
    if ([kinds.Method, kinds.Function, kinds.Constructor].includes(kind)) return 'method';
    if ([kinds.Field, kinds.Property, kinds.Variable, kinds.Constant].includes(kind)) return 'field';
    return 'other';
  }

  // SQL has many names, and the settings can say it of any file. The settings are read once for all files of a search.
  function fileFamilies() {
    const { isSqlFile } = sqlFilesOf(vscode);
    return uri => {
      const path = String(uri?.path || '').toLocaleLowerCase();
      if (uri?.scheme === 'file' && uri.fsPath && isSqlFile(uri.fsPath)) return 'sql';
      if (/\.java$/.test(path)) return 'java';
      if (/\.(?:kt|kts)$/.test(path)) return 'kotlin';
      return 'other';
    };
  }

  // The endpoints of the project, for the /url command. Every word has to be in the address or the name of its method.
  async function endpointItems(term) {
    const words = term.toLowerCase().split(/\s+/u).filter(Boolean), found = await vscode.commands.executeCommand('rocketbrain.spring.endpointList');
    return (found ?? []).filter(item => words.every(word => `${item.name} ${item.container}`.toLowerCase().includes(word))).slice(0, MAX_RESULTS).map(item => {
      const uri = vscode.Uri.parse(item.uri), { start, end } = item.range;
      return { type: 'symbol', isEndpoint: true, label: item.name, description: ['Symbol', item.container, vscode.workspace.asRelativePath(uri, true)].filter(Boolean).join(' · '), uri,
        range: new vscode.Range(start.line, start.character, end.line, end.character), symbolKind: vscode.SymbolKind?.Method, external: false };
    });
  }

  /** The files opened before, without the one in the editor: the newest first. */
  async function openedBefore() {
    const front = vscode.window.activeTextEditor?.document.uri.toString();
    return (await enqueueHistory(pruneHistory)).filter(uri => uri.toString() !== front).map(uri => ({ ...fileItem(uri), isRecent: true }));
  }
  /** Those of them that fit come before all else. The class of such a file has no row of its own then. */
  function withRecentFirst(items, opened, term) {
    const words = term.toLowerCase().split(/\s+/u).filter(Boolean), first = opened.filter(item => words.length && words.every(word => item.label.toLowerCase().includes(word))); if (!first.length) return items;
    const names = new Map(first.map(item => [item.uri.toString(), path.parse(item.label).name]));
    return [...first, ...items.filter(item => !item.uri || !names.has(item.uri.toString()) || item.type !== 'file' && (item.type !== 'symbol' || item.label !== names.get(item.uri.toString())))];
  }

  async function collectPopupResults(request) {
    if (disposed) throw Error('Search is unavailable.');
    const { sessionId, query, tab, scope, revision } = request || {};
    const modes = { all: '', classes: 'class', files: 'files', symbols: '#', actions: '>', text: 'text', git: '%', database: '$', endpoints: '' };
    if (!Object.hasOwn(modes, tab) || !Number.isSafeInteger(revision) || revision < 0 ||
      typeof query !== 'string' || query.length > 200) throw Error('Invalid search request.');
    const textOptions = textSearchOptions(request?.textOptions);
    const filterFiles = Array.isArray(request?.fileTypes);
    const acceptedFileTypes = new Set(filterFiles ? request.fileTypes.filter(type =>
      ['java', 'kotlin', 'sql', 'other'].includes(type)) : []);
    const filterSymbols = Array.isArray(request?.symbolKinds);
    const acceptedSymbolKinds = new Set(filterSymbols ? request.symbolKinds.filter(type =>
      ['class', 'method', 'field', 'other'].includes(type)) : []);
    const isDatabaseTab = tab === 'database' || tab === 'all', filterDatabase = isDatabaseTab && Array.isArray(request?.databaseKinds);
    // Which data sources: 'all', 'connected', 'context' (that of the editor in front) or the id of one, and the kinds of databases that are left out.
    const databaseSource = isDatabaseTab && typeof request?.databaseSource === 'string' && request.databaseSource.length <= 200 && request.databaseSource !== 'all' ? request.databaseSource : undefined;
    const databaseWithout = isDatabaseTab && Array.isArray(request?.databaseWithout) ? request.databaseWithout.filter(engine => typeof engine === 'string').slice(0, 40) : [];
    const acceptedDatabaseKinds = new Set(filterDatabase ? request.databaseKinds.filter(type =>
      DATABASE_KINDS.has(type)) : []);
    const hasSchemaScope = tab === 'database' && request?.databaseSchemas !== undefined;
    const databaseSchemas = hasSchemaScope ? request.databaseSchemas : undefined;
    const databaseScopeRevision = request?.databaseScopeRevision;
    if (hasSchemaScope && (!Array.isArray(databaseSchemas) || !databaseSchemas.length ||
        databaseSchemas.length > 8 || new Set(databaseSchemas).size !== databaseSchemas.length ||
        databaseSchemas.some(schema => typeof schema !== 'string' || !schema.length || schema.length > 64 ||
          /[\x00-\x1f\x7f]/u.test(schema)) || !Number.isSafeInteger(databaseScopeRevision) ||
        databaseScopeRevision < 0)) throw Error('Choose one to eight current connection schemas.');
    const isWindow = tab === 'all' && request?.isBrief === true;
    const filters = { scope, textOptions, isBrief: isWindow,
      fileTypes: filterFiles ? acceptedFileTypes : undefined,
      symbolKinds: filterSymbols ? acceptedSymbolKinds : undefined,
      databaseKinds: filterDatabase ? acceptedDatabaseKinds : undefined, databaseSource, databaseWithout: databaseWithout.length ? databaseWithout : undefined,
      requireAllDatabaseSchemas: tab === 'database', databaseSchemas, databaseScopeRevision };
    const session = popupSession(sessionId);
    if (revision <= session.revision) return { revision, stale: true, items: [] };
    session.revision = revision;
    session.active?.cancel(); session.active?.dispose();
    const active = new vscode.CancellationTokenSource(); session.active = active;
    session.results.clear();
    const term = query.trim();
    try {
      let items, texts;
      // The commands that start with / are listed by the window itself (rocketbrainSearchEverywhere.ts).
      if ((tab === 'all' || tab === 'actions') && term.startsWith('/')) {
        items = [];
      } else if (tab === 'endpoints') {
        items = await endpointItems(term);
      } else if (!term && (tab === 'all' || tab === 'files')) {
        items = request?.withRecent === false ? [] : await openedBefore();
      } else {
        let search = session.searches.get(tab);
        if (!search) { search = searchSession(session.files, modes[tab]); session.searches.set(tab, search); }
        if (tab === 'text') {
          ({ items } = texts = await textResults(term, active.token, textOptions, filters.fileTypes, session.files));
          if (scope === 'all') items = [...items, ...await libraryTexts(term, textOptions, MAX_RESULTS - items.length, active.token, sessionId)];
        }
        else items = await search(term, active.token, filters);
        if (isWindow && request.withEndpoints === true && term.length > 2 && term.includes('/') && !term.startsWith('/')) items = [...items, ...await endpointItems(term).catch(() => [])];
        if (isWindow && request.recentFirst === true && !active.token.isCancellationRequested) items = withRecentFirst(items, await openedBefore(), term);
      }
      if (active.token.isCancellationRequested || session.revision !== revision || !popupSessions.has(sessionId)) {
        return { revision, stale: true, items: [] };
      }
      if (tab === 'all' && request?.withText !== false && !term.startsWith('/') && term.length >= 2 && term.length <= 128 && items.length < (isWindow ? 20 : 5)) {
        texts = await textResults(term, active.token, undefined, filters.fileTypes, session.files, allTextTime);
        items = [...items, ...texts.items].slice(0, MAX_RESULTS);
      }
      if (scope !== 'all') items = items.filter(item => item.type !== 'symbol' || !item.external);
      const familyOf = fileFamilies();
      if (filterFiles) items = items.filter(item => !['file', 'text'].includes(item.type) || acceptedFileTypes.has(familyOf(item.uri)));
      if (filterSymbols) items = items.filter(item => item.type !== 'symbol' || acceptedSymbolKinds.has(symbolFamily(item.symbolKind)));
      if (active.token.isCancellationRequested || session.revision !== revision || !popupSessions.has(sessionId)) {
        return { revision, stale: true, items: [] };
      }
      const rows = items.slice(0, MAX_RESULTS).map((item, index) => {
        const id = `${revision}:${index}`;
        session.results.set(id, item);
        return { id, type: item.type, label: item.label, description: item.description || '',
          preview: item.preview || '', external: Boolean(item.external), ...rowParts(item), ...item.type === 'file' ? { kind: familyOf(item.uri) } : {} };
      });
      const liveScope = tab === 'database' && vscode.workspace.isTrusted && hasLiveDatabase()
        ? databaseSearch?.currentScope?.() : null;
      const databaseScope = typeof liveScope?.database === 'string' && liveScope.database.length <= 128
        ? liveScope.database : undefined;
      // Classes and symbols come from the Java server: while it is still starting or indexing, the window asks again
      // (docs/desktop-04630-search-everywhere-sources.md).
      // An empty list is no answer either as long as texts are still to be read.
      const waiting = texts?.isLate && !rows.length || ['classes', 'symbols'].includes(tab) && term.length >= 2 && !term.startsWith('/') && !rows.some(row => row.type === 'symbol') &&
        await Promise.resolve().then(() => vscode.commands.executeCommand('rocketbrain.java.status'))
          .then(state => state?.indexingPending === true || state?.state === 'starting', () => false);
      return { revision, recent: !term && (tab === 'all' || tab === 'files'), items: rows, databaseScope, ...waiting ? { waiting: true } : {}, ...texts?.isPartial ? { partial: true } : {},
        ...(tab === 'database' && databaseSchemas && { databaseSchemas }) };
    } finally {
      active.dispose();
      if (session.active === active) session.active = undefined;
    }
  }

  // What one line of Search Everywhere shows besides the name: the folder of a file, the class of a member, the line of a text
  // match, the kind and schema of a database object, and the project folder the file is in.
  function rowParts(item) {
    const parts = {};
    if (item.uri && item.type !== 'database') {
      const folder = vscode.workspace.getWorkspaceFolder?.(item.uri);
      if (folder?.name) parts.module = folder.name;
      const relative = vscode.workspace.asRelativePath(item.uri, false).replace(/\\/g, '/');
      parts.folder = relative.includes('/') ? relative.split('/').slice(0, -1).join('/') : '';
      if (item.uri.scheme === LIBRARY) { const [, archive, inside] = /([^/]+)!\/(.*)$/u.exec(item.uri.path) ?? []; parts.module = archive; parts.folder = inside?.split('/').slice(0, -1).join('/') ?? ''; }
      else if (item.external) parts.module = libraryOf(item.uri);
    }
    if (item.isRecent) parts.recent = true;
    if (item.type === 'symbol') {
      parts.kind = item.isEndpoint ? 'endpoint' : symbolFamily(item.symbolKind);
      const container = /^Symbol · (.+) · [^·]+$/u.exec(item.description || '')?.[1];
      if (container) parts.container = container;
    }
    if (item.type === 'text' && item.range) parts.line = item.range.start.line + 1;
    // The preview of the window shows the place in its file; a file alone starts at its top.
    if (item.uri && ['file', 'symbol', 'text'].includes(item.type)) {
      const start = item.range?.start, end = item.range?.end ?? start;
      parts.place = { uri: item.uri.toString(), line: (start?.line ?? 0) + 1, column: (start?.character ?? 0) + 1,
        endLine: (end?.line ?? 0) + 1, endColumn: (end?.character ?? 0) + 1, mark: Boolean(start) };
    }
    // A saved object shows its definition; that of a table or view is marked whole, as DataGrip did (docs/desktop-04620-search-everywhere-definition.md).
    if (item.type === 'database' && item.previewUri) parts.place = { uri: item.previewUri, line: 1, column: 1, endLine: Number.MAX_SAFE_INTEGER, endColumn: Number.MAX_SAFE_INTEGER,
      mark: ['table', 'view'].includes(item.objectKind), whole: true };
    if (item.type === 'database') { parts.kind = item.objectKind; if (item.objectContainer ?? item.objectSchema) parts.container = item.objectContainer ?? item.objectSchema; if (item.objectSource) parts.source = item.objectSource; if (item.marks?.length) parts.marks = item.marks; }
    return parts;
  }

  async function openPopupResult(request) {
    const session = popupSessions.get(request?.sessionId);
    const item = session?.results.get(request?.id);
    if (!item || !request?.id?.startsWith(`${session.revision}:`)) throw Error('This result changed. Search again.');
    return openItem(item, request?.side === true);
  }

  function showSearch(title, hint, fixedMode) {
    if (disposed) return;
    const picker = vscode.window.createQuickPick();
    picker.title = title;
    picker.placeholder = hint;
    picker.matchOnDescription = true;
    picker.busy = true;
    const session = managePicker(picker, openItem);
    const lifetime = new vscode.CancellationTokenSource();
    const files = projectFiles(lifetime.token), search = searchSession(files, fixedMode);
    let cancellation;
    let revision = 0;
    let debounce;
    session.onClose(() => {
      revision += 1;
      clearTimeout(debounce);
      cancellation?.cancel();
      lifetime.cancel();
      lifetime.dispose();
      files.dispose();
    });

    async function refresh(value, requestedRevision) {
      picker.busy = true;
      picker.placeholder = hint;
      const request = new vscode.CancellationTokenSource();
      cancellation = request;
      try {
        const items = await search(value, request.token);
        if (session.closed || requestedRevision !== revision) return;
        picker.items = items.map(item => ({ ...item, alwaysShow: true }));
      } catch {
        if (session.closed || requestedRevision !== revision) return;
        picker.items = [];
        picker.placeholder = 'Search is unavailable. Check the active workspace or database.';
      } finally {
        request.dispose();
        if (cancellation === request) cancellation = undefined;
        if (!session.closed && requestedRevision === revision) picker.busy = false;
      }
    }

    session.add(picker.onDidChangeValue(value => {
      const requestedRevision = ++revision;
      clearTimeout(debounce);
      cancellation?.cancel();
      // Clear old selections immediately so Enter cannot open a result from an earlier query.
      picker.items = [];
      picker.busy = true;
      debounce = setTimeout(() => { void refresh(value, requestedRevision); }, value.trimStart().startsWith('$') ? 240 : 125);
    }));
    picker.show();
    void refresh('', revision);
    return session.finished;
  }

  function showRecentFiles() {
    if (disposed) return;
    const picker = vscode.window.createQuickPick();
    picker.title = 'Rocketbrain · Recent Files';
    picker.placeholder = 'Files opened in this workspace';
    picker.matchOnDescription = true;
    picker.busy = true;
    const session = managePicker(picker, openItem);
    picker.show();
    void enqueueHistory(pruneHistory).then(uris => {
      if (session.closed) return;
      picker.items = uris.map(uri => ({ ...fileItem(uri), alwaysShow: false }));
      if (uris.length === 0) picker.placeholder = 'Open a file in this workspace to add it here.';
      picker.busy = false;
    }).catch(() => {
      if (session.closed) return;
      picker.busy = false;
      picker.placeholder = 'Recent files are currently unavailable.';
    });
    return session.finished;
  }

  void enqueueHistory(pruneHistory).catch(() => {});
  rememberEditor(vscode.window.activeTextEditor);
  const registrations = [
    vscode.workspace.registerTextDocumentContentProvider('rocketbrain-git-search', {
      provideTextDocumentContent: uri => vscode.workspace.isTrusted ? gitReports.get(uri.toString()) ?? 'Search Git again to reopen this revision.'
        : 'Trust this workspace to show Git revision details.'
    }),
    ...databaseSearch?.previewText ? [vscode.workspace.registerTextDocumentContentProvider(LIVE_PREVIEW, {
      async provideTextDocumentContent(uri) {
        if (!vscode.workspace.isTrusted) return '';
        let at; try { at = JSON.parse(uri.query); } catch { return ''; }
        if (typeof at?.report !== 'string' || !Number.isSafeInteger(at.index)) return '';
        return databaseSearch.previewText(at.report, at.index).then(text => String(text ?? ''), error => `-- ${error.message}`);
      } })] : [],
    vscode.window.onDidChangeActiveTextEditor(rememberEditor),
    vscode.commands.registerCommand('rocketbrain.searchEverywhere', () => desktop
      ? vscode.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'all' })
      : showSearch('Rocketbrain · Search Everywhere', searchHint)),
    vscode.commands.registerCommand('rocketbrain.searchEverywhere.collect', collectPopupResults),
    vscode.commands.registerCommand('rocketbrain.searchEverywhere.databaseSchemas', () => {
      if (disposed || !desktop || getMode() !== 'datagrip' || !vscode.workspace.isTrusted ||
          !hasLiveDatabase() || !databaseSearch?.listVisibleSchemas) {
        throw Error('Connect a trusted MySQL/MariaDB source before choosing search schemas.');
      }
      return databaseSearch.listVisibleSchemas();
    }),
    vscode.commands.registerCommand('rocketbrain.searchEverywhere.openResult', openPopupResult),
    vscode.commands.registerCommand('rocketbrain.searchEverywhere.closeSession', closePopupSession),
    vscode.commands.registerCommand('rocketbrain.recentFiles', showRecentFiles),
    vscode.commands.registerCommand('rocketbrain.goToClass', () => desktop
      ? vscode.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'classes' })
      : vscode.commands.executeCommand('workbench.action.quickOpen', '#'))
  ];
  if (desktop) {
    registrations.push(vscode.commands.registerCommand('rocketbrain.findAction', () =>
      vscode.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'actions' })));
    if (!declarationCommandRegistered) registrations.push(vscode.commands.registerCommand(
      'rocketbrain.goToDeclarationOrUsages', createDeclarationOrUsages(vscode, () => !disposed)));
  }

  const subscription = vscode.Disposable.from(...registrations, {
    dispose() {
      disposed = true;
      gitReports.clear();
      for (const session of [...openPickers]) session.close();
      for (const id of [...popupSessions.keys()]) closePopupSession(id);
    }
  });
  async function searchOnce(query, token) {
    const files = projectFiles(token);
    try { return await searchSession(files)(query, token); } finally { files.dispose(); }
  }
  return { search: searchOnce, open: openItem, dispose: () => subscription.dispose() };
}

/**
 * Tells whether a build made a file of this list. The output of a build stands at the top of the project or beside the file of a module;
 * elsewhere a folder with such a name may be a package.
 */
function builtFiles(uris, roots) {
  const place = uri => uri.fsPath.replaceAll('\\', '/'), modules = new Set(roots.map(root => root.replaceAll('\\', '/').replace(/\/$/u, '')));
  for (const uri of uris) { const file = place(uri), at = file.lastIndexOf('/'); if (MODULE_FILE.test(file.slice(at + 1))) modules.add(file.slice(0, at)); }
  return uri => { const file = place(uri); return [...file.matchAll(OUTPUT)].some(({ index }) => modules.has(file.slice(0, index))); };
}

/** The files of a list a text is looked for in. */
function textFilesOf(uris, roots) {
  const isBuilt = builtFiles(uris, roots);
  // The editor answers in another order each time. The rows of a word stand in the same one whenever it is typed.
  return uris.filter(uri => TEXT_FILE.test(uri.fsPath) && !isBuilt(uri))
    .sort((one, other) => one.fsPath < other.fsPath ? -1 : one.fsPath > other.fsPath ? 1 : 0);
}

/** The library a class outside the project is in: the name of its archive, or the JDK. */
function libraryOf(uri) {
  if (uri.scheme === 'jdt') { const first = decodeURIComponent(uri.path.split('/').filter(Boolean)[0] ?? ''); return /\.jar$/iu.test(first) && first !== 'rt.jar' ? first.slice(0, -4) : first ? '< JDK >' : ''; }
  return /([^/\\]+)\.(?:jar|zip)(?:!|\/|$)/iu.exec(decodeURIComponent(uri.path ?? ''))?.[1] ?? '';
}

function readHistory(value, most) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(entry => typeof entry === 'string'))].slice(0, most);
}

module.exports = { registerNavigation };
