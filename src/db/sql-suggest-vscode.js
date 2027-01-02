'use strict';

const { STYLE, statementAround, suggestFrom, suggestSql } = require('./sql-suggest');
const { postfixTemplates } = require('./sql-postfix');
const { identifierFold } = require('./sql-names');
const { analysisOf } = require('./sql-vscode');
const { targetOf } = require('./source-contents');
const { createHash } = require('node:crypto');
const { closeSuggestions } = require('../close-suggestions');

// The completion of every SQL editor of the desktop app: query consoles, attached files and SQL files (docs/desktop-04890-sql-completion.md).
// What was chosen lately stands first, as in DataGrip.

const WIDER = 'rocketbrain.sql.widerCompletion', CHOSEN = 'rocketbrain.db.sqlSuggestion.chosen', RECENT = 'rocketbrain.sql.recentCompletions', KEPT = 300, MOST = 4 * 1024 * 1024;
const KINDS = { column: 'Field', columns: 'Field', table: 'Struct', view: 'Interface', alias: 'Reference', keyword: 'Keyword', function: 'Function', schema: 'Module', module: 'Struct', join: 'Reference', sequence: 'Value', type: 'Class' };
const keyOf = item => `${item.kind} ${item.label.toLowerCase()}`;

/**
 * What the data sources held when they were read last, for the time before the next connection. DataGrip keeps it too. `contents` is the store
 * of all that was read (source-contents.js); it knows the sources whose saved profile `profileOf` tells, those of MySQL and MariaDB. The others
 * have a file in `folder` with the names and types needed for completion, and so has a source that the store has nothing of yet.
 */
function keptStructures(vscode, folder, { contents, profileOf = () => undefined } = {}) {
  const known = new Map(), fileOf = id => vscode.Uri.joinPath(folder, `${createHash('sha256').update(String(id)).digest('hex').slice(0, 32)}.json`);
  const shape = ({ dialect, database, tables = [], views = [], routines, sequences, types, naming }) => {
    const plain = item => ({ name: item.name, ...item.kind ? { kind: item.kind } : {}, columns: (item.columns ?? []).map(({ name, type, primaryKey }) => ({ name, type, ...primaryKey ? { primaryKey } : {} })), ...item.foreignKeys?.length ? { foreignKeys: item.foreignKeys.map(({ columns, referencedTable, referencedColumns }) => ({ columns, referencedTable, referencedColumns })) } : {} });
    return { dialect, database, tables: tables.map(plain), views: views.map(plain),
      ...(dialect === 'h2' && naming && { naming: { fold: naming.fold, mark: naming.mark } }),
      ...(Array.isArray(sequences) && sequences.length && { sequences: sequences.map(({ name }) => ({ name })) }),
      ...(Array.isArray(types) && types.length && { types: types.map(({ name }) => ({ name })) }),
      ...(Array.isArray(routines) && routines.length && { routines: routines.map(({ name, type, table }) => ({ name, type, ...(table === true && { table }) })) }) };
  };
  /** What the store answers about the default schema of a source, in which its consoles begin. Nothing where it does not know the source, or fails. */
  async function stored(id, ask) { try { const profile = contents && profileOf(id); return profile?.database ? await ask({ id: profile.id, target: targetOf(profile) }, profile.database) : undefined; } catch { return undefined; } }
  return {
    async read(id) { const whole = await stored(id, (source, schema) => contents.schema(source, schema)); if (whole) return whole; if (!known.has(id)) { let catalog; try { catalog = JSON.parse(Buffer.from(await vscode.workspace.fs.readFile(fileOf(id))).toString('utf8')); } catch { /* It was never read. */ } if (!known.has(id)) known.set(id, { catalog: Array.isArray(catalog?.tables) ? catalog : undefined }); } return known.get(id).catalog; },
    // Where the columns are too much to keep, the names of the tables are kept without them. What the store has on the disk is not kept here a
    // second time: the file of before goes, or it would bring the old names back once the source has another host. The store is asked first, as it
    // writes no schema that is too large and none on a full disk; until it has answered, nothing is said to be known here.
    keep(id, catalog) {
      const was = known.get(id); if (was?.from === catalog) return undefined; let made = shape(catalog), text = JSON.stringify(made);
      if (text.length > MOST) { const plain = item => ({ ...item, columns: [] }); made = { ...made, tables: made.tables.map(plain), views: made.views.map(plain) }; text = JSON.stringify(made); }
      if (was?.text === text) { was.from = catalog; return undefined; } const own = { from: catalog, text }; known.set(id, own);
      return stored(id, (source, schema) => contents.has(source, schema)).then(async isStored => {
        if (known.get(id) !== own) return; // A newer catalog came meanwhile, and what is done with that decides.
        if (isStored) { await vscode.workspace.fs.delete(fileOf(id)); return; }
        own.catalog = made;
        if (text.length <= MOST) { await vscode.workspace.fs.createDirectory(folder); await vscode.workspace.fs.writeFile(fileOf(id), Buffer.from(text, 'utf8')); }
      }).catch(() => {});
    }
  };
}

/**
 * `dialectOf`, `sourceOf` and `idOf` tell the dialect of a document, the name and the id of its data source, `catalogOf` what that holds, and
 * `contents` with `profileOf` what it held (keptStructures). `knownOf(document, structures)` is for a file that belongs to no data source: the names of
 * all that speak its dialect, as { dialect, known } (known-names.js), or undefined where the file is not one of those. `otherSchemas` tells the
 * schemas of the data source beside its own (other-schemas.js).
 */
function registerSqlSuggestions(vscode, { dialectOf, sourceOf = () => '', idOf = () => undefined, catalogOf, globalState, folder, contents, profileOf, structures = folder && keptStructures(vscode, folder, { contents, profileOf }), knownOf = () => undefined, otherSchemas }) {
  const recent = () => globalState?.get(RECENT, []) ?? [];
  // The catalog of a very large data source is another one each time a statement names a table whose columns were not read, so it is not written at a key.
  const writing = new Map(), keepLater = (id, catalog) => { clearTimeout(writing.get(id)); const timer = setTimeout(() => { writing.delete(id); void structures.keep(id, catalog); }, 2000); timer.unref?.(); writing.set(id, timer); };
  /** What the settings page says, by the names of STYLE. Without a workspace, as in small tests, it is as at first. */
  const styleOf = () => { const read = vscode.workspace?.getConfiguration?.('rocketbrain.sql.completion'); return Object.fromEntries(Object.entries({ ...STYLE, sortAlphabetically: false, acceptCharacters: '' }).map(([key, value]) => { const said = read?.get?.(key); return [key, typeof said === typeof value && said !== null ? said : value]; })); };
  const dialects = require('./sql-dialects-vscode').dialectsOf(vscode);
  function fileMode(document) {
    const mode = dialects?.resolveMode(document);
    if (mode && !analysisOf(vscode)?.virtualActive?.(document)) return mode;
  }
  function postfix(text, at, dialect, catalog, style, local) {
    if (dialect !== 'sqlite' || !/\.[a-z]{0,5}$/u.test(text.slice(Math.max(0, at - 6), at))) return [];
    const settings = vscode.workspace?.getConfiguration?.('rocketbrain.sql');
    if (settings?.get('postfixCompletion') === false) return [];
    const disabled = settings?.get('postfixDisabled');
    if (local) catalog = require('./sql-file-resolve').filePostfixCatalog(text, at);
    return postfixTemplates(text, at, { dialect, catalog, style, disabled: Array.isArray(disabled) ? disabled : [] });
  }
  // The prefix edit targets one expression, so it cannot accompany a multi-cursor or selection edit.
  const atCaret = (editor, document, position) => editor && editor === vscode.window.activeTextEditor &&
    editor.document === document && !document.isClosed && editor.selections.length === 1 &&
    editor.selection.isEmpty && editor.selection.active.isEqual(position);
  const trigger = 'editor.action.triggerSuggest';
  // Tab with the popup closed. An unattached project file only uses its own declarations.
  async function expandPostfix() {
    const editor = vscode.window.activeTextEditor, document = editor?.document;
    if (document?.languageId !== 'sql' || editor.selections.length !== 1 || !editor.selection.isEmpty) return false;
    const { active } = editor.selection, { version } = document, id = idOf(document);
    const current = catalogOf(document), mode = fileMode(document), revision = dialects?.revision;
    if (dialects && document.uri.scheme === 'file' && !id && !mode && vscode.workspace.isTrusted !== true) return false;
    const catalog = current ?? (structures && id ? await structures.read(id) : undefined);
    if (!atCaret(editor, document, active) || document.version !== version || idOf(document) !== id ||
      mode !== fileMode(document) || revision !== dialects?.revision || !current && catalogOf(document)) return false;
    const dialect = mode ? require('./syntax').dialectOf(dialects.dialectIdFor(document.uri)) : catalog?.dialect ?? dialectOf(document);
    const found = postfix(document.getText(), document.offsetAt(active), dialect, catalog, styleOf(), mode).find(row => row.key === row.prefix);
    if (!found) return false;
    const applied = await editor.insertSnippet(new vscode.SnippetString(found.body), new vscode.Range(document.positionAt(found.start), active));
    if (applied && found.suggest && vscode.window.activeTextEditor === editor && editor.document === document) {
      try { await vscode.commands.executeCommand(trigger); } catch { /* The snippet was already applied. */ }
    }
    return applied;
  }
  // The place where Ctrl+Space was pressed in the open list. Its list has the tables of every schema until another one is asked for.
  let wide; const wordStart = (document, position) => document.offsetAt(position) - /[\p{L}\p{N}_$]*$/u.exec(document.lineAt(position.line).text.slice(0, position.character))[0].length;
  async function provideCompletionItems(document, position, _token, context) {
    // 2: the same list goes on with another letter.
    if (context?.triggerKind !== 2) { if (wide?.isFresh) wide.isFresh = false; else wide = undefined; }
    let catalog, source = ''; try { catalog = catalogOf(document); source = sourceOf(document) ?? ''; } catch { /* Without a data source the keywords stay. */ }
    // The text as it is now, also for an answer that takes a moment: the editor fits the list to what was typed meanwhile. Without a list it would show none.
    const whole = document.getText(), actual = document.offsetAt(position), version = document.version;
    const text = whole.replace(/\r\n/gu, '\n'), before = whole.slice(0, actual).replace(/\r\n/gu, '\n').length; let isLate = false;
    const editor = vscode.window?.activeTextEditor, current = catalog, id = idOf(document);
    const mode = fileMode(document), revision = dialects?.revision;
    if (structures && id) {
      if (catalog) { if (catalog.coverage?.columns === 'partial') keepLater(id, catalog); else void structures.keep(id, catalog); }
      else catalog = await structures.read(id);
    }
    const others = await knownOf(document, structures); if (others) catalog = undefined;
    if (others && (revision !== dialects?.revision || fileMode(document) !== mode || document.isClosed ||
      mode && (document.version !== version || _token?.isCancellationRequested || editor !== vscode.window.activeTextEditor))) return;
    const dialect = others?.dialect ?? catalog?.dialect ?? dialectOf(document) ?? 'mysql';
    if (catalog?.coverage?.columns === 'partial') {
      const own = statementAround(text, before, dialect), columns = await analysisOf(vscode)?.columnsNamed(document, text.slice(own.start, own.end));
      isLate = columns?.isLate === true; if (columns?.isNew) catalog = catalogOf(document) ?? catalog;
    }
    const style = styleOf(); let beside = {}; if (!others && otherSchemas && catalog) {
      const own = statementAround(text, before, dialect), isWide = style.objectsFrom === 'all' || wide?.uri === document.uri.toString() && wide.start === wordStart(document, position);
      const caseSensitive = Boolean(identifierFold(dialect, catalog.naming));
      try { beside = { ...await otherSchemas.of(document, { id: idOf(document), current: catalog.database, sql: text.slice(own.start, own.end), isWide, caseSensitive }), isWide }; } catch { /* The own schema stays. */ }
      isLate ||= beside.isLate === true; if (style.objectsFrom === 'path' && !isWide) beside.schemas = [];
    }
    const known = others && mode ? require('./sql-file-resolve').fileCatalogs(text, before, {
      dialect: dialects.dialectIdFor(document.uri) ?? dialect, known: others.known, source: require('node:path').basename(document.uri.fsPath)
    }) : others?.known;
    const lately = new Set(recent().filter(key => /^(?:table|view|column) /u.test(key)).map(key => key.slice(key.indexOf(' ') + 1))), found = others ? suggestFrom(known, text, before, { dialect, lately, style }) : suggestSql(text, before, { dialect, catalog, source, lately, schemas: beside.schemas, others: beside.others, isWide: beside.isWide, style });
    const start = position.translate(0, found.start - before), end = position.translate(0, found.end - before), order = new Map(recent().map((key, index) => [key, index]));
    // These write the chosen row and then themselves. A letter or a digit goes on with the name.
    const accepting = [...new Set(style.acceptCharacters)].filter(sign => /[^\p{L}\p{N}_\p{C}]/u.test(sign));
    const items = found.items.map((value, index) => {
      const item = new vscode.CompletionItem({ label: value.label, ...value.tail ? { detail: value.tail } : {}, ...value.type ? { description: value.type } : {} }, vscode.CompletionItemKind[KINDS[value.kind]]), swallow = value.swallow ?? 0, late = order.get(keyOf(value));
      // Only the final argument position is a tab stop. Dollar signs in a database name are literal.
      item.insertText = ['keyword', 'function', 'module'].includes(value.kind) && value.insert.endsWith('($0)')
        ? new vscode.SnippetString(value.insert.slice(0, -4).replace(/[\\}$]/gu, sign => `\\${sign}`) + '($0)') : value.insert;
      // The row of all columns is found by the letters of each of them. A typed comma ends a name and belongs to no row: the next name has a list of its own.
      if (value.filter ?? value.kind === 'columns') item.filterText = value.filter ?? value.label.replaceAll(', ', '\t');
      item.range = { inserting: new vscode.Range(start, end.isEqual(position) ? end.translate(0, swallow) : position), replacing: new vscode.Range(start, end.translate(0, swallow)) };
      item.sortText = style.sortAlphabetically ? `${value.label.toLowerCase()} ${String(index).padStart(5, '0')}` : `${late === undefined ? 1 : 0}${String(late ?? index).padStart(5, '0')}`; item.command = { command: CHOSEN, title: '', arguments: [keyOf(value)] }; if (accepting.length) item.commitCharacters = accepting; return item;
    });
    // Keep the prefix outside the filter range so columns still match and rank as before.
    if (dialect === 'sqlite' && document.version === version && !_token?.isCancellationRequested && document.positionAt && vscode.TextEdit &&
      atCaret(editor, document, position) && idOf(document) === id && catalogOf(document) === current) {
      for (const row of postfix(whole, actual, dialect, catalog, style, others && mode)) {
        const key = document.positionAt(row.behind);
        const item = new vscode.CompletionItem({ label: row.key, detail: `  ${row.example}` }, vscode.CompletionItemKind.Snippet);
        item.range = new vscode.Range(key, position);
        item.additionalTextEdits = [new vscode.TextEdit(new vscode.Range(document.positionAt(row.start), key), '')];
        item.insertText = new vscode.SnippetString(row.body);
        if (row.suggest) item.command = { command: trigger, title: '' };
        item.filterText = row.key;
        item.sortText = `~postfix:${String(items.length).padStart(5, '0')}`;
        items.push(item);
      }
    }
    // At an empty place the first letter asks again: keywords follow its case. Columns that are still to come are there at the next letter.
    return new vscode.CompletionList(items, !found.isWhole || isLate);
  }
  /** The second Ctrl+Space: the list opens again at the same place, and wider. */
  async function widen() {
    const editor = vscode.window.activeTextEditor; if (editor?.document.languageId !== 'sql') return;
    wide = { uri: editor.document.uri.toString(), start: wordStart(editor.document, editor.selection.active), isFresh: true };
    await closeSuggestions(vscode); await vscode.commands.executeCommand('editor.action.triggerSuggest');
  }
  const subscriptions = [vscode.commands.registerCommand(WIDER, widen), vscode.languages.registerCompletionItemProvider({ language: 'sql' }, { provideCompletionItems }, '.'),
    vscode.commands.registerCommand('rocketbrain.sql.postfix.expand', () => expandPostfix().catch(() => false)),
    vscode.commands.registerCommand(CHOSEN, key => typeof key === 'string' ? globalState?.update(RECENT, [key, ...recent().filter(other => other !== key)].slice(0, KEPT)) : undefined)];
  return { provideCompletionItems, dispose() { for (const timer of writing.values()) clearTimeout(timer); for (const item of subscriptions.splice(0)) item.dispose(); } };
}

module.exports = { WIDER, keptStructures, registerSqlSuggestions };
