'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { normalizeTerm, limits, matches, textHash, pushLimited, qualified } = require('./unified-search');

const excluded = '**/{node_modules,.git,.vscode-test,test-output,build,target,bin,out,.gradle,dist}/**';
const excludedNames = new Set(['node_modules', '.git', '.vscode-test', 'test-output', 'build', 'target', 'bin', 'out', '.gradle', 'dist']);
const excludedSchemaNames = new Set(['information_schema', 'performance_schema', 'mysql', 'sys']);
const groups = {
  'file-name': 'SQL Files',
  'file-content': 'SQL File Content',
  'database-name': 'Database Object Names',
  'database-ddl': 'Live DDL Content'
};
const normalizeText = text => text.replace(/\r\n?/g, '\n');

function scopedPath(root, candidate) {
  const relative = path.relative(root, candidate);
  return !path.isAbsolute(relative) && !relative.split(path.sep).some(part => part === '..' || excludedNames.has(part));
}

async function localFile(file, boundaries) {
  const root = boundaries.find(item => scopedPath(item.input, file));
  if (!root || !/\.sql$/i.test(file)) throw Error('The SQL file is outside the selected workspace roots.');
  const real = await fs.realpath(file);
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || !scopedPath(root.real, real)) {
    throw Error('The SQL file or one of its parent paths leaves the selected workspace.');
  }
  return { real, stat };
}

function decode(bytes) {
  const marker = bytes.subarray(0, 2).toString('hex');
  const encoding = marker === 'fffe' ? 'utf-16le' : marker === 'feff' ? 'utf-16be' : 'utf-8';
  const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  if (text.includes('\0')) throw Error('The SQL file is not supported text.');
  return normalizeText(text);
}

async function readSource(vscode, uri, item) {
  if (item.stat.size > limits.fileBytes) throw Error('The SQL file exceeds 256 KiB.');
  const open = vscode.workspace.textDocuments.find(document => document.uri.toString() === uri.toString());
  if (open) {
    const text = open.getText();
    const bytes = Buffer.byteLength(text);
    if (bytes > limits.fileBytes || text.includes('\0')) throw Error('The SQL editor buffer exceeds the search limits.');
    return { text: normalizeText(text), bytes };
  }
  const handle = await fs.open(item.real, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.ino !== item.stat.ino || stat.dev !== item.stat.dev || stat.size > limits.fileBytes) {
      throw Error('The SQL file changed before it could be searched.');
    }
    const buffer = Buffer.alloc(stat.size + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead !== stat.size) throw Error('The SQL file changed while it was being searched.');
    return { text: decode(buffer.subarray(0, bytesRead)), bytes: bytesRead };
  } finally { await handle.close(); }
}

async function searchWorkspaceFiles(vscode, roots, term, guard, token) {
  const inventory = new Map();
  const coverage = { roots: roots.map(root => root.input), filesSearched: 0, totalBytes: 0,
    fileCountLimited: false, bytesLimited: false, extraMatches: false, extraResults: 0, unreadFiles: 0, inventoryFailures: 0 };
  for (const root of roots) {
    guard();
    if (inventory.size > limits.files) { coverage.fileCountLimited = true; break; }
    try {
      const pattern = new vscode.RelativePattern(vscode.Uri.file(root.input), '**/*.{sql,SQL}');
      const files = await vscode.workspace.findFiles(pattern, excluded, limits.files + 1, token);
      for (const uri of files) if (uri.scheme === 'file' && scopedPath(root.input, uri.fsPath)) inventory.set(uri.toString(), uri);
      if (files.length > limits.files || inventory.size > limits.files) coverage.fileCountLimited = true;
    } catch { guard(); coverage.inventoryFailures++; }
  }
  const names = [], content = [], extra = { count: 0 };
  const files = [...inventory.values()].sort((left, right) => left.toString().localeCompare(right.toString()));
  for (const uri of files.slice(0, limits.files)) {
    guard();
    try {
      const file = await localFile(uri.fsPath, roots);
      const relative = vscode.workspace.asRelativePath(uri, true);
      const identity = { uri: uri.toString(), label: path.basename(uri.fsPath), relative, real: file.real };
      if (matches(relative, term, 1).found.length) pushLimited(names, extra, { type: 'file-name', ...identity });
      if (coverage.totalBytes >= limits.totalFileBytes) { coverage.bytesLimited = true; continue; }
      const { text, bytes } = await readSource(vscode, uri, file);
      if (coverage.totalBytes + bytes > limits.totalFileBytes) { coverage.bytesLimited = true; continue; }
      coverage.totalBytes += bytes;
      coverage.filesSearched++;
      const { found, extra: more } = matches(text, term);
      if (more) coverage.extraMatches = true;
      if (found.length) {
        const hash = textHash(text);
        for (const span of found) pushLimited(content, extra, { type: 'file-content', ...identity, ...span, hash });
      }
    } catch { guard(); coverage.unreadFiles++; }
  }
  coverage.extraResults = extra.count;
  return { names, content, coverage };
}

function rangeFor(vscode, text, start, end) {
  function position(offset) {
    const before = text.slice(0, offset);
    const lines = before.split('\n');
    return new vscode.Position(lines.length - 1, lines.at(-1).length);
  }
  return new vscode.Range(position(start), position(end));
}

function coverageNarrative(report) {
  const { files, database } = report.coverage;
  const lines = ['Unified Search · Coverage', '',
    `Local SQL files searched · ${files.filesSearched} · ${files.totalBytes} bytes`,
    `Skipped or unavailable local files · ${files.unreadFiles}`,
    ...files.roots.map(root => 'Workspace root · ' + root)];
  if (files.inventoryFailures) lines.push('Unable to list files for ' + files.inventoryFailures + ' roots.');
  if (files.fileCountLimited || files.bytesLimited || files.extraMatches || files.extraResults) lines.push('The local file or result budget was reached.');
  if (database) {
    lines.push('', `Database · ${database.dialect} · ${database.scopes.join(', ') || 'no visible selected schemas'}`,
      'The search can see only objects visible to the connected account.',
      `Readable DDL definitions searched · ${database.inspectedDefinitions} · ${database.totalDefinitionBytes} bytes`);
    if (database.unavailableSchemas.length) lines.push('Unavailable schemas · ' + database.unavailableSchemas.join(', '));
    if (database.sourceSkipped) lines.push('DDL content was disabled for this search.');
    if (database.inventoryLimited || database.namesLimited || database.timeLimited || database.sizeLimited || database.sourceLimited ||
        database.extraResults || database.unsupportedNames) lines.push('A database inventory, DDL or result limit affected coverage.');
    for (const item of database.unreadDefinitions) lines.push('Unread definition · ' + qualified(item.object) +
      ' · ' + item.object.kind + ' · ' + item.reason);
  } else lines.push('', report.coverage.databaseNote);
  lines.push('', 'Limits · 250 local SQL files, 256 KiB per file, 8 MiB total file content · 8 schemas, up to 120 DDL definitions, 4 MiB total DDL · 3 matches per source and 150 per result group.');
  return lines.join('\n');
}

function registerUnifiedSearch(context, vscode, { database, objectSources, schemaCatalog, desktop = false }) {
  const reports = new Map();
  let generation = 0, disposed = false, searching = false;

  function guard(token, frame) {
    if (disposed || !vscode.workspace.isTrusted) throw Error('Trust this workspace before searching SQL sources.');
    if (token?.isCancellationRequested) throw Error('Unified search was cancelled.');
    if (frame !== undefined && generation !== frame) throw Error('The active database changed. Search again.');
  }

  async function rootsFor(values) {
    const workspace = (vscode.workspace.workspaceFolders ?? []).filter(folder => folder.uri.scheme === 'file');
    const folders = await Promise.all(workspace.map(async item => ({ input: item.uri.fsPath, real: await fs.realpath(item.uri.fsPath).catch(() => null) })));
    const requested = values ?? folders.map(item => item.input);
    if (!Array.isArray(requested) || requested.length > 20) throw Error('Choose at most 20 local SQL search roots.');
    const roots = [];
    for (const candidate of new Set(requested)) {
      const boundary = typeof candidate === 'string' && path.isAbsolute(candidate) &&
        folders.find(item => item.real && scopedPath(item.input, candidate));
      const real = boundary && await fs.realpath(candidate).catch(() => null);
      if (!real || !scopedPath(boundary.real, real) || !(await fs.stat(real).catch(() => null))?.isDirectory()) {
        if (values) throw Error('The SQL search roots must stay inside the open local workspace.');
        continue;
      }
      roots.push({ input: candidate, real });
    }
    return roots;
  }

  function selectedSchemas(request, live, frame) {
    if (request.expectedScopeRevision !== undefined && request.expectedScopeRevision !== frame) {
      throw Error('The database connection changed. Choose the search schemas again.');
    }
    const schemas = request.schemas ?? [live.database];
    if (!Array.isArray(schemas) || !schemas.length || schemas.length > limits.schemas ||
        new Set(schemas).size !== schemas.length || schemas.some(schema =>
          typeof schema !== 'string' || !schema.length || schema.length > 64 || /[\x00-\x1f\x7f]/u.test(schema))) {
      throw Error('Choose one to eight schemas from the current MySQL/MariaDB connection.');
    }
    return schemas;
  }

  function assertCompleteScope(coverage, live, schemas) {
    if (coverage?.activeSchema !== live.database || !Array.isArray(coverage.scopes) ||
        coverage.scopes.length !== schemas.length ||
        schemas.some(schema => !coverage.scopes.includes(schema)) ||
        coverage.unavailableSchemas?.length) {
      throw Error('The selected schemas changed or are no longer visible. Choose the search scope again.');
    }
  }

  async function listVisibleSchemas(token) {
    const live = database.liveCatalogSnapshot();
    if (!live) throw Error('Connect to MySQL or MariaDB before choosing search schemas.');
    const frame = generation;
    guard(token, frame);
    const names = new Set();
    let after = '', limited = false;
    for (let page = 0; page < 5; page++) {
      const listed = await objectSources.listSchemas({ after });
      guard(token, frame);
      for (const item of listed.items) if (item.kind === 'schema' && item.name === item.schema) names.add(item.name);
      if (!listed.next) break;
      after = listed.next;
      if (page === 4) limited = true;
    }
    const current = database.liveCatalogSnapshot();
    if (current?.database !== live.database) throw Error('The database connection changed. Choose the search schemas again.');
    names.add(live.database);
    return { revision: frame, dialect: live.dialect, current: live.database, schemas: [...names], limited };
  }

  async function search(request = {}, token) {
    const term = normalizeTerm(request.term);
    const live = request.database !== false && database.liveCatalogSnapshot();
    const frame = live ? generation : undefined;
    guard(token, frame);
    const schemas = live && request.requireAllSchemas ? selectedSchemas(request, live, frame) : request.schemas;
    const roots = await rootsFor(request.roots);
    const assertCurrent = () => guard(token, frame);
    const pendingDb = live ? Promise.resolve().then(() => objectSources.search({ term, schemas,
      includeDdl: request.includeDdl }, assertCurrent)) : Promise.resolve(null);
    const [files, dbResult] = await Promise.all([searchWorkspaceFiles(vscode, roots, term, assertCurrent, token),
      pendingDb.then(value => ({ value }), () => ({ error: 'Live database search did not finish. The local results remain available.' }))]);
    assertCurrent();
    const db = dbResult.value;
    if (request.requireAllSchemas) {
      if (!live || !db) throw Error('The selected database schemas could not be searched. Choose the scope again.');
      assertCompleteScope(db.coverage, live, schemas);
    }
    const id = randomUUID();
    const report = { id, term, results: [...files.names, ...files.content, ...(db?.names ?? []), ...(db?.ddl ?? [])],
      coverage: { files: files.coverage, database: db?.coverage ?? null,
        databaseNote: dbResult.error ?? (request.database === false ? 'Workspace-only search selected.' : 'No live MySQL or MariaDB catalog is available.') } };
    while (reports.size >= 4) reports.delete(reports.keys().next().value);
    reports.set(id, { report, frame, roots });
    return structuredClone(report);
  }

  async function searchKind(request = {}, token) {
    const { kind } = request;
    if (typeof kind !== 'string' || !/^[a-z]+(?:-[a-z]+)?$/.test(kind)) {
      throw Error('Choose a supported database object type.');
    }
    const term = request.term === undefined ? undefined : normalizeTerm(request.term);
    const live = database.liveCatalogSnapshot();
    if (!live) throw Error('Connect to MySQL or MariaDB before searching database objects.');
    const frame = generation;
    guard(token, frame);
    const schemas = selectedSchemas(request, live, frame);
    const assertCurrent = () => guard(token, frame);
    const db = await objectSources.search({ term, schemas, kinds: [kind],
      includeDdl: false }, assertCurrent);
    assertCurrent();
    assertCompleteScope(db.coverage, live, schemas);
    const id = randomUUID();
    // The kind and schema are checked again at the UI boundary. SearchInventory
    // already applies them before the server-side limit.
    const report = { id, term: term ?? `/${kind}s`,
      results: db.names.filter(item => item.type === 'database-name' && item.object?.kind === kind &&
        schemas.includes(item.object.schema)),
      coverage: { files: { roots: [], filesSearched: 0, totalBytes: 0, unreadFiles: 0 },
        database: db.coverage, databaseNote: null } };
    while (reports.size >= 4) reports.delete(reports.keys().next().value);
    reports.set(id, { report, frame, roots: [] });
    return structuredClone(report);
  }

  async function open(id, index) {
    const observed = reports.get(id);
    const result = observed?.report.results[index];
    if (!result) throw Error('Choose a result from the current search.');
    if (result.type === 'database-name' || result.type === 'database-ddl') {
      guard(undefined, observed.frame);
      // A table, a view or one of their columns opens the data, as the rows of every other engine do; a column chooses its first cell.
      const { object } = result, table = object?.owner ?? object;
      if (desktop && result.type === 'database-name' && database.openMysqlObjectData && ['table', 'view'].includes(table?.kind) && (!object.owner || object.kind === 'column')) {
        return database.openMysqlObjectData({ name: table.name, schema: table.schema, kind: table.kind }, undefined, object.owner ? { column: object.name } : {});
      }
      return objectSources.openSearchResult(result);
    }
    guard();
    const uri = vscode.Uri.parse(result.uri, true);
    const file = await localFile(uri.fsPath, await rootsFor(observed.roots.map(root => root.input)));
    if (file.real !== result.real) throw Error('The SQL file path changed. Search again.');
    const document = await vscode.workspace.openTextDocument(uri);
    const text = normalizeText(document.getText());
    const selection = result.type === 'file-content' && rangeFor(vscode, text, result.start, result.end);
    if (selection && textHash(text) !== result.hash) throw Error('The SQL file changed. Search again.');
    guard();
    await vscode.window.showTextDocument(document, { preview: false, ...(selection && { selection }) });
    return { uri: uri.toString(), selection };
  }

  async function pickSchemas(frame) {
    const schemas = [];
    let after = '';
    for (let page = 0; page < 5; page++) {
      guard(undefined, frame);
      const visible = await objectSources.listSchemas({ after });
      schemas.push(...visible.items.filter(item => !excludedSchemaNames.has(item.name.toLowerCase())).map(item => item.name));
      if (!visible.next) break;
      after = visible.next;
    }
    guard(undefined, frame);
    const catalogSchemas = new Set(schemaCatalog?.selection()?.schemas.slice(0, limits.schemas) ?? []);
    const choices = schemas.map(label => ({ label, picked: catalogSchemas.has(label) }));
    const selection = await vscode.window.showQuickPick(choices, {
      title: 'Choose Up to Eight Account-Visible Schemas', placeHolder: 'Narrow the search to selected schemas', canPickMany: true });
    guard(undefined, frame);
    if (selection?.length > limits.schemas) throw Error('Choose up to eight visible schemas.');
    return selection?.map(item => item.label);
  }

  async function interactive() {
    if (searching) return;
    searching = true;
    try {
      guard();
      const term = await vscode.window.showInputBox({ title: 'Search SQL Files, Database Objects and DDL',
        prompt: 'Enter a literal name or text fragment', validateInput: value => {
          try { normalizeTerm(value); } catch (error) { return error.message; }
        } });
      if (term === undefined) return;
      guard();
      const frame = generation;
      const live = database.liveCatalogSnapshot();
      const active = { label: 'Workspace SQL and ' + live?.database, mode: 'active' };
      const choices = live ? [active, { label: 'Workspace SQL and selected schemas…', mode: 'schemas' },
        { label: 'Workspace SQL and database names only', mode: 'names' }, { label: 'Workspace SQL only', mode: 'files' }] : null;
      const scope = choices && await vscode.window.showQuickPick(choices, { title: 'Search Scope' });
      if (choices && !scope) return;
      guard(undefined, live ? frame : undefined);
      const schemas = scope?.mode === 'schemas' ? await pickSchemas(frame) : undefined;
      if (scope?.mode === 'schemas' && !schemas?.length) return;
      const report = await vscode.window.withProgress({ title: 'Searching SQL sources', location: vscode.ProgressLocation.Notification,
        cancellable: true }, (_progress, token) => search({ term, schemas, database: scope?.mode === 'files' ? false : undefined,
        includeDdl: scope?.mode !== 'names' }, token));
      for (;;) {
        const items = [];
        for (const [type, label] of Object.entries(groups)) {
          const found = report.results.map((result, index) => ({ result, index })).filter(item => item.result.type === type);
          if (!found.length) continue;
          items.push({ label, kind: vscode.QuickPickItemKind.Separator });
          for (const { result, index } of found) items.push({ label: result.label, description: result.object?.kind ?? result.relative,
            detail: result.snippet, index });
        }
        items.push({ label: 'Show Search Coverage', detail: report.results.length + ' matches displayed', coverage: true });
        const choice = await vscode.window.showQuickPick(items, { title: 'Unified SQL Search · ' + report.term, matchOnDescription: true });
        if (!choice) return report;
        if (!choice.coverage) { await open(report.id, choice.index); return report; }
        const document = await vscode.workspace.openTextDocument({ language: 'plaintext', content: coverageNarrative(report) });
        await vscode.window.showTextDocument(document, { preview: true });
      }
    } finally { searching = false; }
  }

  async function goToSqlSymbol() {
    guard();
    const live = database.liveCatalogSnapshot();
    // Without a connected source there is nothing of a database to look through: Search Everywhere opens on its tab, as outside a SQL editor.
    if (!live) return vscode.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'symbols' });
    const frame = generation;
    const term = await vscode.window.showInputBox({ title: 'Go to SQL Symbol',
      placeHolder: 'Table, column, routine, or other database symbol',
      validateInput(value) { try { normalizeTerm(value); } catch (error) { return error.message; } }
    });
    if (term === undefined) return;
    guard(undefined, frame);
    const schemas = [...new Set([live.database, ...(schemaCatalog?.selection()?.schemas ?? [])])].slice(0, limits.schemas);
    const result = await vscode.window.withProgress({
      title: 'Find SQL Symbols', location: vscode.ProgressLocation.Notification, cancellable: true
    }, (_, token) => objectSources.search({ term, schemas, includeDdl: false }, () => guard(token, frame)));
    guard(undefined, frame);
    if (!result.names.length) return vscode.window.showInformationMessage('No matching SQL symbol in the selected schemas.');
    const choices = result.names.map(item => ({ label: item.label, description: item.object.kind, item }));
    const picked = await vscode.window.showQuickPick(choices, { title: 'SQL Symbols', matchOnDescription: true });
    if (!choices.includes(picked)) return;
    guard(undefined, frame);
    return objectSources.openSearchResult(picked.item);
  }

  context.subscriptions.push(database.onDidChangeDatabase(() => { generation++; }),
    vscode.commands.registerCommand('rocketbrain.db.searchSources', async () => {
      try { return await interactive(); }
      catch (error) { if (!disposed && !/was cancelled\./.test(error.message)) void vscode.window.showErrorMessage('Rocketbrain Search: ' + error.message); }
    }), { dispose() { disposed = true; reports.clear(); } });
  if (desktop) context.subscriptions.push(vscode.commands.registerCommand('rocketbrain.sql.goToSymbol', async () => {
    try { return await goToSqlSymbol(); }
    catch (error) { if (!disposed && !/was cancelled\./.test(error.message)) void vscode.window.showErrorMessage('Rocketbrain Search: ' + error.message); }
  }));
  // The Preview of a row of a current search: the text of its object, or of the table a column or an index belongs to.
  async function previewText(id, index) {
    const observed = reports.get(id);
    const result = observed?.report.results[index];
    if (!result || !['database-name', 'database-ddl'].includes(result.type) || !objectSources.sourceText) return '-- Search again to see the definition.';
    guard(undefined, observed.frame);
    return objectSources.sourceText(result.object.owner ?? result.object);
  }

  return { search, searchKind, listVisibleSchemas, open, previewText, currentScope: () => {
    const live = database.liveCatalogSnapshot();
    return live ? { dialect: live.dialect, database: live.database } : null;
  } };
}

module.exports = { registerUnifiedSearch, searchWorkspaceFiles, coverageNarrative };
