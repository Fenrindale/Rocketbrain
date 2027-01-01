'use strict';

// Database | Query Files and Consoles: the names that query consoles and SQL files attached to a data source show in editor tabs,
// made from a template of $NAME$, $DATASOURCE$, $SEARCH_PATH$, $DATABASE$ and $SCHEMA$ (console [MySQL 8.4 QA] by default). A
// console's $NAME$ is its file name without .sql; a query file keeps its extension. The desktop workbench shows the names; elsewhere
// the files keep their own. The tabs of tables and definitions get theirs here too (object-tab-names.js).

const { SOURCE, definitionObject, objectTabNames, objectTabSettings, shortened } = require('./object-tab-names');
const SHORTEN = 'rocketbrain.db.files.shortenTabTitles';
const defaultTemplate = '$NAME$ [$DATASOURCE$]';
const variable = /\$(NAME|DATASOURCE|SEARCH_PATH|DATABASE|SCHEMA)\$/g;

function formatTabName(template, values) {
  return String(template).replace(variable, (_, name) => String(values[name] ?? ''));
}

// file: { kind: 'console' | 'query', fileName, dataSource, database }; MySQL has one level, so the search path, the database and
// the schema are all the current database.
function tabName(file, template, queryFiles, short = false) {
  if (!file || file.kind === 'query' && !queryFiles) return undefined;
  const name = file.kind === 'console' ? file.fileName.replace(/\.sql$/i, '') : file.fileName;
  // A console stays open when its data source is removed. The template has nothing left to say then.
  if (!file.dataSource) return name;
  const database = file.database || '';
  const text = formatTabName(typeof template === 'string' ? template : defaultTemplate,
    { NAME: name, DATASOURCE: short ? shortened(file.dataSource, SOURCE) : file.dataSource, SEARCH_PATH: database, DATABASE: database, SCHEMA: database }).trim();
  return text && !/[\r\n]/.test(text) ? text.slice(0, 512) : undefined;
}

/** `tables`: the open tables, { list() -> { id, source, schema, name }[], title(id, text) }. `sourceCount` counts the data sources of the project, `onDidChangeSources` tells when they change. */
function registerEditorTabNames(vscode, { describe, desktop, tables, sourceCount, onDidChangeSources }) {
  const settings = () => vscode.workspace.getConfiguration?.('rocketbrain.database.console') ?? { get: (_key, fallback) => fallback };
  let sent = '[]', sentTips = '[]', timer, disposed = false;
  const openTabs = () => (vscode.window.tabGroups?.all ?? []).flatMap(group => group.tabs).map(tab => tab.input?.uri).filter(Boolean);
  const definitions = () => openTabs().map(uri => ({ uri, ...definitionObject(uri) })).filter(item => item.name);
  const options = () => { let sources; try { sources = sourceCount?.(); } catch { /* Not known yet: the source is told. */ } return { ...objectTabSettings(vscode), sources: sources === 1 ? 1 : 2 }; };
  /** The text of the tab of one table, beside the objects that are open. */
  const titleOf = object => objectTabNames([...definitions(), ...(tables?.list() ?? []).filter(item => item.id !== object.id), object], options()).at(-1);
  /** The whole names of the tables whose tabs show a shortened one, by what those show. The tab of a file has its path. */
  const tips = () => {
    const known = [...definitions(), ...tables?.list() ?? []], shown = objectTabNames(known, options()), whole = objectTabNames(known, { ...options(), short: false }), made = new Map();
    known.forEach((item, at) => { if (!item.uri && shown[at] !== whole[at]) made.set(shown[at], made.has(shown[at]) && made.get(shown[at]) !== whole[at] ? undefined : whole[at]); });
    return [...made].filter(([, text]) => text).slice(0, 512);
  };
  const names = () => {
    const template = settings().get('tabTemplate', defaultTemplate), queryFiles = settings().get('tabTemplateForQueryFiles', true) !== false;
    const result = [], seen = new Set(), { short } = objectTabSettings(vscode), objects = definitions(), known = [...objects, ...tables?.list() ?? []];
    objectTabNames(known, options()).forEach((text, at) => {
      if (at >= objects.length) return void tables.title(known[at].id, text);
      if (!seen.has(known[at].uri.toString())) result.push([known[at].uri.toString(), text]);
      seen.add(known[at].uri.toString());
    });
    for (const uri of openTabs()) {
      if (uri.scheme !== 'file' || seen.has(uri.toString())) continue;
      seen.add(uri.toString());
      let file;
      try { file = describe(uri); } catch { file = undefined; }
      const name = tabName(file, template, queryFiles, short);
      if (name) result.push([uri.toString(), name]);
    }
    return result.slice(0, 512);
  };
  const send = () => {
    timer = undefined;
    if (disposed) return;
    const next = JSON.stringify(names());
    if (!desktop) return;
    const nextTips = JSON.stringify(tips());
    if (nextTips !== sentTips) {
      sentTips = nextTips;
      Promise.resolve(vscode.commands.executeCommand('rocketbrain.desktop.tableTabTips', JSON.parse(nextTips))).catch(() => { sentTips = '[]'; });
    }
    if (next === sent) return;
    sent = next;
    Promise.resolve(vscode.commands.executeCommand('rocketbrain.desktop.editorTabNames', JSON.parse(next)))
      .then(accepted => { if (accepted === false) sent = '[]'; }, () => { sent = '[]'; });
  };
  /** The name of one console or query file, also while its tab is closed. */
  const nameOf = uri => {
    let file;
    try { file = describe(uri); } catch { file = undefined; }
    return tabName(file, settings().get('tabTemplate', defaultTemplate), true, objectTabSettings(vscode).short);
  };
  const refresh = () => { if (!disposed && !timer) timer = setTimeout(send, 50); };
  const subscriptions = [
    // The row of the tab menu, with a check mark (docs/desktop-05790-files-menus.md).
    desktop && vscode.commands.registerCommand?.(SHORTEN, () => vscode.workspace.getConfiguration('rocketbrain.database').update('editorTabs.shortenNames', !objectTabSettings(vscode).short, true)),
    vscode.window.tabGroups?.onDidChangeTabs?.(refresh),
    onDidChangeSources?.(() => refresh()),
    vscode.workspace.onDidChangeConfiguration?.(event => {
      if (event.affectsConfiguration('rocketbrain.database.console') || event.affectsConfiguration('rocketbrain.database.editorTabs')) refresh();
    }),
  ].filter(Boolean);
  refresh();
  return {
    refresh, names, nameOf, tips, titleOf,
    dispose() {
      disposed = true;
      if (timer) clearTimeout(timer);
      for (const subscription of subscriptions) subscription.dispose();
    },
  };
}

module.exports = { SHORTEN, defaultTemplate, formatTabName, tabName, registerEditorTabNames };
