'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { openDuckDb } = require('./duckdb-cli');

const keywords = ['ASOF JOIN', 'EXCLUDE', 'FROM', 'GROUP BY ALL', 'LIMIT', 'ORDER BY ALL', 'PIVOT', 'QUALIFY',
  'REPLACE', 'SAMPLE', 'SELECT', 'SUMMARIZE', 'UNION BY NAME', 'UNPIVOT', 'WINDOW', 'WITH'];
const coreFunctions = ['approx_count_distinct', 'array_agg', 'date_diff', 'date_part', 'date_trunc', 'generate_series',
  'histogram', 'json_extract', 'list_extract', 'quantile_cont', 'range', 'regexp_extract', 'struct_pack', 'time_bucket'];
const language = 'duckdb-sql';
const text = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;',
  '"': '&quot;', "'": '&#39;' }[character]));

function table(headings, rows) {
  return `<table><thead><tr>${headings.map(heading => `<th scope="col">${text(heading.name ?? heading)}${heading.type ?
    `<small>${text(heading.type)}</small>` : ''}</th>`).join('')}</tr></thead><tbody>${rows.map(row =>
    `<tr>${row.map(cell => cell === null ? '<td class="null">NULL</td>' : `<td>${text(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

function render(title, status, headings, rows) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${text(title)}</title>
<style>body{margin:0;padding:16px;color:var(--vscode-foreground);background:var(--vscode-editor-background);font-family:var(--vscode-font-family)}
h1{font-size:1.2rem;margin:0 0 8px}p{color:var(--vscode-descriptionForeground);margin:0 0 14px}
.rows{overflow:auto}table{border-collapse:collapse;min-width:70%;font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size)}
th,td{text-align:left;padding:7px 12px;border:1px solid var(--vscode-panel-border);vertical-align:top;white-space:pre-wrap;min-width:5ch;max-width:75ch;overflow-wrap:anywhere}
th{background:var(--vscode-editorWidget-background)}tr:nth-child(even) td{background:var(--vscode-list-hoverBackground)}
small{display:block;color:var(--vscode-descriptionForeground);font-weight:normal}.null{color:var(--vscode-descriptionForeground);font-style:italic}</style>
</head><body><h1>${text(title)}</h1><p role="status">${text(status)}</p><div class="rows">${table(headings, rows)}</div></body></html>`;
}

function registerDuckDb(context, vscode, { openDatabase = openDuckDb, publishResult } = {}) {
  let selected, generation = 0, panel, savedBinding;
  let extensionChange = false;
  const operations = new Set();
  const queryBindings = new Map();
  let functionReads = [];
  context.subscriptions.push(vscode.workspace.onDidCloseTextDocument(document =>
    queryBindings.delete(document.uri.toString())));
  const boundToCurrentSource = document => Boolean(document && selected && vscode.workspace.isTrusted &&
    queryBindings.get(document.uri.toString()) === generation);
  const command = (id, action) => context.subscriptions.push(vscode.commands.registerCommand('rocketbrain.duckdb.' + id, async (...args) => {
    try { return await action(...args); }
    catch (error) {
      if (error.code !== 'ROCKETBRAIN_DUCKDB_CANCELLED') await vscode.window.showErrorMessage('Rocketbrain DuckDB: ' + error.message);
    }
  }));
  const trusted = () => {
    if (!vscode.workspace.isTrusted) throw Error('Trust the workspace before opening local DuckDB data.');
  };

  function abortable(signal) {
    const controller = new AbortController();
    const stop = () => controller.abort();
    if (signal?.aborted) stop();
    signal?.addEventListener('abort', stop, { once: true });
    operations.add(controller);
    return { controller, release() { operations.delete(controller); signal?.removeEventListener('abort', stop); } };
  }

  function close() {
    generation++;
    for (const controller of operations) controller.abort();
    selected = undefined;
    savedBinding = undefined;
    functionReads = [];
    panel?.dispose();
    void vscode.commands.executeCommand('setContext', 'rocketbrain.duckdbConnected', false);
  }

  async function open(client, database, options = {}) {
    trusted();
    close();
    const expected = generation;
    const op = abortable(options.signal);
    try {
      const extensionDirectory = context.storageUri?.scheme === 'file' ?
        path.join(context.storageUri.fsPath, 'duckdb') : undefined;
      const result = await openDatabase(client, database, { signal: op.controller.signal, extensionDirectory });
      trusted();
      if (generation !== expected || op.controller.signal.aborted) throw Error('The selected DuckDB file changed. Choose it again.');
      selected = result;
      void vscode.commands.executeCommand('setContext', 'rocketbrain.duckdbConnected', true);
      return { ...selected.source, sessionToken: generation };
    } finally { op.release(); }
  }

  async function use(method, args, options = {}) {
    trusted();
    const database = selected;
    if (!database) throw Error('Open a DuckDB database file first.');
    if (extensionChange || method === 'manageExtension' && operations.size) {
      throw Error('Wait for the active DuckDB operation to finish.');
    }
    if (operations.size >= 2) throw Error('Wait for the active DuckDB operations to finish.');
    const op = abortable(options.signal);
    if (method === 'manageExtension') extensionChange = true;
    try {
      const result = await database[method](...args, { ...options, signal: op.controller.signal });
      if (database !== selected || !vscode.workspace.isTrusted) throw Error('The selected DuckDB file changed. Run the operation again.');
      return result;
    } finally {
      if (method === 'manageExtension') { extensionChange = false; functionReads = []; }
      op.release();
    }
  }

  const api = { open, close,
    closeIfSession(token) { if (selected && token === generation) { close(); return true; } return false; },
    source: () => selected && vscode.workspace.isTrusted ? { ...selected.source } : null,
    bindSavedProfile(binding, opened) {
      trusted();
      if (!selected || typeof binding?.profileId !== 'string' || typeof binding.revision !== 'string' ||
          typeof binding.name !== 'string' || !binding.name || opened?.sessionToken !== generation ||
          opened.client !== selected.source.client || opened.path !== selected.source.path) {
        throw Error('The DuckDB data source changed while opening. Reopen it from Database Explorer.');
      }
      savedBinding = { ...binding, sessionToken: generation, client: opened.client, path: opened.path };
      return { ...savedBinding };
    },
    savedSession: () => selected && vscode.workspace.isTrusted && savedBinding?.sessionToken === generation
      ? { ...savedBinding } : null,
    catalog: opts => use('catalog', [], opts), describe: (object, opts) => use('describe', [object], opts),
    functions: (search, opts) => use('functions', [search], opts), query: (sql, opts) => use('query', [sql], opts),
    previewFile: (file, opts) => use('previewFile', [file], opts), extensions: opts => use('extensions', [], opts),
    manageExtension: (name, action, opts) => use('manageExtension', [name, action], opts) };

  function progress(title, action) {
    return vscode.window.withProgress({ title, location: vscode.ProgressLocation.Notification, cancellable: true },
      async (value, token) => {
        const controller = new AbortController();
        const cancellation = token.onCancellationRequested(() => controller.abort());
        if (token.isCancellationRequested) controller.abort();
        try { return await action({ signal: controller.signal }); }
        finally { cancellation.dispose(); }
      });
  }

  function show(title, status, headings, rows) {
    if (!panel) {
      panel = vscode.window.createWebviewPanel('rocketbrain.duckdbPreview', title, vscode.ViewColumn.Beside,
        { enableScripts: false, localResourceRoots: [] });
      panel.onDidDispose(() => { panel = undefined; });
    } else panel.reveal(vscode.ViewColumn.Beside);
    panel.title = title;
    panel.webview.html = render(title, status, headings, rows);
  }

  command('open', async () => {
    trusted();
    const [database] = await vscode.window.showOpenDialog({ title: 'Open a Local DuckDB File', filters: { DuckDB: ['duckdb', 'db'] } }) || [];
    if (database?.scheme !== 'file') return;
    const [client] = await vscode.window.showOpenDialog({ title: 'Choose the Installed DuckDB CLI Executable',
      openLabel: 'Use DuckDB CLI', ...(process.platform === 'win32' ? { filters: { Executable: ['exe'] } } : {}) }) || [];
    if (client?.scheme !== 'file') return;
    const result = await progress('Opening DuckDB Read-Only', options => api.open(client.fsPath, database.fsPath, options));
    await vscode.window.showInformationMessage('Opened ' + result.name + ' read-only with DuckDB ' + result.version + '.');
    return result;
  });
  command('close', close);
  command('newQuery', async () => {
    if (!api.source()) throw Error('Open a DuckDB database file first.');
    const sourceGeneration = generation;
    const document = await vscode.workspace.openTextDocument({ language, content: 'SELECT version();\n' });
    if (sourceGeneration !== generation || !api.source()) {
      throw Error('The DuckDB data source changed while opening this query. Open a new query from the selected source.');
    }
    const uri = document.uri.toString();
    queryBindings.set(uri, sourceGeneration);
    try { await vscode.window.showTextDocument(document); }
    catch (error) { queryBindings.delete(uri); throw error; }
    return document.uri.toString();
  });
  command('run', async () => {
    const editor = vscode.window.activeTextEditor;
    if (editor?.document.languageId !== language) throw Error('Open a DuckDB SQL editor first.');
    if (!boundToCurrentSource(editor.document)) {
      throw Error('This DuckDB query editor belongs to a closed or different data source. Open a new query from the selected source.');
    }
    const sql = editor.selection.isEmpty ? editor.document.getText() : editor.document.getText(editor.selection);
    const saved = api.savedSession();
    const started = performance.now();
    const result = await progress('Running Read-Only DuckDB Query', options => api.query(sql, options));
    if (saved && (api.savedSession()?.sessionToken !== saved.sessionToken ||
        api.savedSession()?.profileId !== saved.profileId || api.savedSession()?.revision !== saved.revision)) {
      throw Error('The saved DuckDB data source changed. Run the query again from a current editor.');
    }
    if (saved && publishResult) {
      await publishResult({ sql, source: saved.name, report: { ...result, durationMs: performance.now() - started }, editor });
    } else {
      show('DuckDB Query Results', result.rows.length + ' rows' + (result.truncated ? ' · row limit reached' : '') +
        (result.clippedCells ? ' · ' + result.clippedCells + ' values shortened' : ''), result.columns, result.rows);
    }
    return result;
  });
  command('previewFile', async (chosen) => {
    trusted();
    if (!api.source()) throw Error('Open a DuckDB database file first.');
    const [file] = chosen ? [chosen] : await vscode.window.showOpenDialog({ title: 'Preview One Local DuckDB Data File',
      openLabel: 'Preview read-only', filters: { 'CSV and Parquet': ['csv', 'parquet'] } }) || [];
    if (file?.scheme !== 'file') return;
    const result = await progress('Reading DuckDB Data File', options => api.previewFile(file.fsPath, options));
    const status = result.rows.length + ' rows' + (result.truncated ? ' · sample limit reached' : '') +
      (result.clippedCells ? ' · ' + result.clippedCells + ' values shortened' : '');
    show(result.name, status, result.columns, result.rows);
    return result;
  });
  command('extensions', async () => {
    const observed = await progress('Reading DuckDB Extension Inventory', api.extensions);
    show('DuckDB Extensions', observed.length + ' extension entries', ['Name', 'Installed', 'Loaded', 'Version', 'Mode', 'Description'],
      observed.map(row => [row.name, row.installed, row.loaded, row.version, row.mode, row.description]));
    return observed;
  });
  command('manageExtension', async () => {
    const observed = await progress('Reading DuckDB Extension Inventory', api.extensions);
    const choice = await vscode.window.showQuickPick(observed.filter(item => item.managed).map(item => ({
      label: item.name, description: item.loaded ? 'Enabled' : item.installed ? 'Installed' : 'Available', item
    })), { title: 'Manage Workspace DuckDB Extension' });
    if (!choice) return;
    const { item } = choice;
    const actions = item.loaded ? ['disable', 'update'] : item.installed ? ['enable', 'update', 'remove'] : ['install'];
    const selectedAction = await vscode.window.showQuickPick(actions.map(action => ({ label: action[0].toUpperCase() + action.slice(1), action })),
      { title: 'Manage DuckDB ' + item.name });
    if (!selectedAction) return;
    const { action, label } = selectedAction;
    if (['install', 'update', 'remove'].includes(action)) {
      const detail = action === 'remove' ? 'Remove the verified extension file from this workspace.' :
        'Download an official signed extension for the selected DuckDB version and platform. It stays in this workspace.';
      if (await vscode.window.showInformationMessage(label + ' DuckDB ' + item.name + '?', { modal: true, detail }, label) !== label) return;
    }
    const changed = await progress('Applying DuckDB Extension Action', options => api.manageExtension(item.name, action, options));
    await vscode.window.showInformationMessage('DuckDB ' + item.name + ' · ' +
      (changed.loaded ? 'enabled' : changed.installed ? 'installed' : 'removed'));
    return changed;
  });
  command('browse', async () => {
    const { objects, truncated } = await progress('Reading DuckDB Catalog', api.catalog);
    if (!objects.length) return vscode.window.showInformationMessage('This DuckDB database has no user tables or views.');
    const picked = await vscode.window.showQuickPick(objects.map(object => ({ label: object.schema + '.' + object.name,
      description: object.kind + (object.estimated_rows === null ? '' : ' · ~' + object.estimated_rows + ' rows'), object })),
    { title: 'Browse DuckDB Tables and Views', placeHolder: truncated ? 'Showing the first 500 objects' : undefined });
    if (!picked) return;
    const result = await progress('Reading DuckDB Columns', options => api.describe(picked.object, options));
    show(picked.label, picked.description + (result.truncated ? ' · first 200 columns' : ''),
      ['Column', 'Type', 'Nullable', 'Default', 'Comment'], result.columns.map(column =>
        [column.name, column.type, column.nullable ? 'Yes' : 'No', column.default_value, column.comment]));
    return result;
  });
  command('functions', async () => {
    const search = await vscode.window.showInputBox({ title: 'Find DuckDB Functions', prompt: 'Search native names and overloads' });
    if (search === undefined) return;
    const result = await progress('Reading DuckDB Functions', options => api.functions(search, options));
    show('DuckDB Functions', result.matches.length + ' overloads' + (result.truncated ? ' · result limit reached' : ''),
      ['Function', 'Kind', 'Parameters', 'Return type', 'Description', 'Examples'], result.matches.map(item =>
        [item.name, item.kind, item.parameters, item.return_type, item.description, item.examples]));
    return result;
  });

  // The state of the client, the database file and its log. Without it nothing is kept.
  async function sourceStamp({ client, path: file }) {
    const stamp = async name => { const info = await fs.stat(name, { bigint: true }); return [info.dev, info.ino, info.size, info.mtimeNs].join(':'); };
    try {
      return (await Promise.all([stamp(client), ...(file === ':memory:' ? [] :
        [stamp(file), stamp(file + '.wal').catch(error => { if (error.code !== 'ENOENT') throw error; return ''; })])])).join('|');
    } catch { return undefined; }
  }
  // The functions are read by a process of the DuckDB client. The answer to the first letters of a name holds those of a longer one,
  // so it is kept while the source is open and its files are the same, and the letters typed on only choose from it.
  async function functionsOf(name, exact, token) {
    const reads = functionReads, stamp = await sourceStamp(selected.source);
    for (const item of reads.filter(item => stamp && item.stamp === stamp)) {
      const own = item.name === name && item.exact === exact;
      if (!own && (item.exact || !name.startsWith(item.name))) continue;
      const { matches, truncated } = await item.answer.catch(() => ({ truncated: true }));
      if (own && matches) return matches;
      if (truncated) continue;
      const nameOf = match => match.name.toLowerCase(), same = matches.filter(match => nameOf(match) === name);
      return exact ? same : [...same, ...matches.filter(match => nameOf(match) !== name && nameOf(match).startsWith(name))];
    }
    // Another name is read now. Its process ends first, and what it brought is looked at as well.
    const running = reads.find(item => item.running);
    if (running && !token?.isCancellationRequested) {
      await running.answer.catch(() => {});
      return reads === functionReads ? functionsOf(name, exact, token) : [];
    }
    if (operations.size || token?.isCancellationRequested) return [];
    const item = { name, exact, stamp, running: true };
    item.answer = api.functions(name, { prefix: !exact, exact }).finally(() => { item.running = false; });
    if (stamp) reads.push(item);
    if (reads.length > 20) reads.shift();
    try { return (await item.answer).matches; }
    catch (error) { const at = reads.indexOf(item); if (at >= 0) reads.splice(at, 1); throw error; }
  }
  async function functionsAt(document, prefix, token, exact = false) {
    if (!boundToCurrentSource(document) || prefix.length < 3 || token?.isCancellationRequested) return [];
    try {
      const matches = await functionsOf(prefix.toLowerCase(), exact, token);
      return boundToCurrentSource(document) ? matches : [];
    } catch { return []; }
  }

  context.subscriptions.push(vscode.languages.registerCompletionItemProvider({ language }, {
    async provideCompletionItems(document, position, token) {
      if (!boundToCurrentSource(document)) return [];
      const positionText = document.lineAt(position.line).text.slice(0, position.character);
      const prefix = /[a-zA-Z_][a-zA-Z_0-9]*$/.exec(positionText)?.[0]?.toLowerCase() || '';
      if (!prefix || /^\s*(?:--|\/\*)/.test(positionText)) return [];
      const items = new Map();
      for (const label of keywords.filter(name => name.toLowerCase().startsWith(prefix))) {
        items.set(label, new vscode.CompletionItem(label, vscode.CompletionItemKind.Keyword));
      }
      for (const label of coreFunctions.filter(name => name.startsWith(prefix))) {
        items.set(label, new vscode.CompletionItem(label, vscode.CompletionItemKind.Function));
      }
      for (const item of await functionsAt(document, prefix, token)) {
        if (items.get(item.name)?.detail) continue;
        const completion = new vscode.CompletionItem(item.name, vscode.CompletionItemKind.Function);
        completion.detail = item.kind + ' · DuckDB' + (item.return_type ? ' · ' + item.return_type : '');
        items.set(item.name, completion);
      }
      return token?.isCancellationRequested || !boundToCurrentSource(document) ? [] : [...items.values()];
    }
  }));
  context.subscriptions.push(vscode.languages.registerHoverProvider({ language }, {
    async provideHover(document, position, token) {
      if (!boundToCurrentSource(document)) return;
      const range = document.getWordRangeAtPosition(position, /[a-zA-Z_][a-zA-Z_0-9]*/);
      if (!range || !/^\s*\(/.test(document.lineAt(position.line).text.slice(range.end.character))) return;
      const name = document.getText(range);
      const matches = await functionsAt(document, name, token, true);
      if (!matches.length || token?.isCancellationRequested) return;
      const details = new vscode.MarkdownString();
      for (const item of matches.slice(0, 8)) {
        details.appendCodeblock(item.name + ' ' + (item.parameters || '[]') + (item.return_type ? ' → ' + item.return_type : ''), language);
      }
      if (matches[0].description) details.appendText(matches[0].description);
      return new vscode.Hover(details, range);
    }
  }));
  context.subscriptions.push({ dispose() { close(); queryBindings.clear(); } });
  return api;
}

module.exports = { registerDuckDb, render };
