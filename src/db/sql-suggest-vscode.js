'use strict';

const { statementAround, suggestFrom, suggestSql } = require('./sql-suggest');
const { analysisOf } = require('./sql-vscode');
const { targetOf } = require('./source-contents');
const { createHash } = require('node:crypto');

// The completion of every SQL editor of the desktop app: query consoles, attached files and SQL files (docs/desktop-04890-sql-completion.md).
// What was chosen lately stands first, as in DataGrip.

const CHOSEN = 'rocketbrain.db.sqlSuggestion.chosen', RECENT = 'rocketbrain.sql.recentCompletions', KEPT = 300, MOST = 4 * 1024 * 1024;
const KINDS = { column: 'Field', columns: 'Field', table: 'Struct', view: 'Interface', alias: 'Reference', keyword: 'Keyword', function: 'Function', schema: 'Module', module: 'Struct', join: 'Reference' };
const keyOf = item => `${item.kind} ${item.label.toLowerCase()}`;

/**
 * What the data sources held when they were read last, for the time before the next connection. DataGrip keeps it too. `contents` is the store
 * of all that was read (source-contents.js); it knows the sources whose saved profile `profileOf` tells, those of MySQL and MariaDB. The others
 * have a file in `folder` with only the names and types of tables and columns, and so has a source that the store has nothing of yet.
 */
function keptStructures(vscode, folder, { contents, profileOf = () => undefined } = {}) {
  const known = new Map(), fileOf = id => vscode.Uri.joinPath(folder, `${createHash('sha256').update(String(id)).digest('hex').slice(0, 32)}.json`);
  const shape = ({ dialect, database, tables = [], views = [] }) => { const plain = item => ({ name: item.name, ...item.kind ? { kind: item.kind } : {}, columns: (item.columns ?? []).map(({ name, type, primaryKey }) => ({ name, type, ...primaryKey ? { primaryKey } : {} })), ...item.foreignKeys?.length ? { foreignKeys: item.foreignKeys.map(({ columns, referencedTable, referencedColumns }) => ({ columns, referencedTable, referencedColumns })) } : {} }); return { dialect, database, tables: tables.map(plain), views: views.map(plain) }; };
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
 * all that speak its dialect, as { dialect, known } (known-names.js), or undefined where the file is not one of those.
 */
function registerSqlSuggestions(vscode, { dialectOf, sourceOf = () => '', idOf = () => undefined, catalogOf, globalState, folder, contents, profileOf, knownOf = () => undefined }) {
  const recent = () => globalState?.get(RECENT, []) ?? [], structures = folder && keptStructures(vscode, folder, { contents, profileOf });
  // The catalog of a very large data source is another one each time a statement names a table whose columns were not read, so it is not written at a key.
  const writing = new Map(), keepLater = (id, catalog) => { clearTimeout(writing.get(id)); const timer = setTimeout(() => { writing.delete(id); void structures.keep(id, catalog); }, 2000); timer.unref?.(); writing.set(id, timer); };
  async function provideCompletionItems(document, position) {
    let catalog, source = ''; try { catalog = catalogOf(document); source = sourceOf(document) ?? ''; } catch { /* Without a data source the keywords stay. */ }
    // The text as it is now, also for an answer that takes a moment: the editor fits the list to what was typed meanwhile. Without a list it would show none.
    const whole = document.getText(), text = whole.replace(/\r\n/gu, '\n'), before = whole.slice(0, document.offsetAt(position)).replace(/\r\n/gu, '\n').length; let isLate = false;
    if (structures) { const id = idOf(document); if (id && catalog) { if (catalog.coverage?.columns === 'partial') keepLater(id, catalog); else void structures.keep(id, catalog); } else if (id) catalog = await structures.read(id); }
    const others = await knownOf(document, structures); if (others) catalog = undefined;
    const dialect = others?.dialect ?? catalog?.dialect ?? dialectOf(document) ?? 'mysql';
    if (catalog?.coverage?.columns === 'partial') {
      const own = statementAround(text, before, dialect), columns = await analysisOf(vscode)?.columnsNamed(document, text.slice(own.start, own.end));
      isLate = columns?.isLate === true; if (columns?.isNew) catalog = catalogOf(document) ?? catalog;
    }
    const lately = new Set(recent().filter(key => /^(?:table|view|column) /u.test(key)).map(key => key.slice(key.indexOf(' ') + 1))), found = others ? suggestFrom(others.known, text, before, { dialect, lately }) : suggestSql(text, before, { dialect, catalog, source, lately });
    const start = position.translate(0, found.start - before), end = position.translate(0, found.end - before), order = new Map(recent().map((key, index) => [key, index]));
    const items = found.items.map((value, index) => {
      const item = new vscode.CompletionItem({ label: value.label, ...value.tail ? { detail: value.tail } : {}, ...value.type ? { description: value.type } : {} }, vscode.CompletionItemKind[KINDS[value.kind]]), swallow = value.swallow ?? 0, late = order.get(keyOf(value));
      item.insertText = value.insert.includes('$0') ? new vscode.SnippetString(value.insert.replace(/[\\}]/gu, sign => `\\${sign}`)) : value.insert;
      // The row of all columns is found by the letters of each of them. A typed comma ends a name and belongs to no row: the next name has a list of its own.
      if (value.filter ?? value.kind === 'columns') item.filterText = value.filter ?? value.label.replaceAll(', ', '\t');
      item.range = { inserting: new vscode.Range(start, end.isEqual(position) ? end.translate(0, swallow) : position), replacing: new vscode.Range(start, end.translate(0, swallow)) };
      item.sortText = `${late === undefined ? 1 : 0}${String(late ?? index).padStart(5, '0')}`; item.command = { command: CHOSEN, title: '', arguments: [keyOf(value)] }; return item;
    });
    // At an empty place the first letter asks again: keywords follow its case. Columns that are still to come are there at the next letter.
    return new vscode.CompletionList(items, !found.isWhole || isLate);
  }
  const subscriptions = [vscode.languages.registerCompletionItemProvider({ language: 'sql' }, { provideCompletionItems }, '.'),
    vscode.commands.registerCommand(CHOSEN, key => typeof key === 'string' ? globalState?.update(RECENT, [key, ...recent().filter(other => other !== key)].slice(0, KEPT)) : undefined)];
  return { provideCompletionItems, dispose() { for (const timer of writing.values()) clearTimeout(timer); for (const item of subscriptions.splice(0)) item.dispose(); } };
}

module.exports = { keptStructures, registerSqlSuggestions };
