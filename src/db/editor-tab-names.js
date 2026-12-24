'use strict';

// Database | Query Files and Consoles: the names that query consoles and SQL files attached to a data source show in editor tabs,
// made from a template of $NAME$, $DATASOURCE$, $SEARCH_PATH$, $DATABASE$ and $SCHEMA$ (console [MySQL 8.4 QA] by default). A
// console's $NAME$ is its file name without .sql; a query file keeps its extension. The desktop workbench shows the names; elsewhere
// the files keep their own.

const defaultTemplate = '$NAME$ [$DATASOURCE$]';
const variable = /\$(NAME|DATASOURCE|SEARCH_PATH|DATABASE|SCHEMA)\$/g;

function formatTabName(template, values) {
  return String(template).replace(variable, (_, name) => String(values[name] ?? ''));
}

// file: { kind: 'console' | 'query', fileName, dataSource, database }; MySQL has one level, so the search path, the database and
// the schema are all the current database.
function tabName(file, template, queryFiles) {
  if (!file || file.kind === 'query' && !queryFiles) return undefined;
  const name = file.kind === 'console' ? file.fileName.replace(/\.sql$/i, '') : file.fileName;
  // A console stays open when its data source is removed. The template has nothing left to say then.
  if (!file.dataSource) return name;
  const database = file.database || '';
  const text = formatTabName(typeof template === 'string' ? template : defaultTemplate,
    { NAME: name, DATASOURCE: file.dataSource, SEARCH_PATH: database, DATABASE: database, SCHEMA: database }).trim();
  return text && !/[\r\n]/.test(text) ? text.slice(0, 512) : undefined;
}

function registerEditorTabNames(vscode, { describe, desktop }) {
  const settings = () => vscode.workspace.getConfiguration?.('rocketbrain.database.console') ?? { get: (_key, fallback) => fallback };
  let sent = '[]', timer, disposed = false;
  const names = () => {
    const template = settings().get('tabTemplate', defaultTemplate), queryFiles = settings().get('tabTemplateForQueryFiles', true) !== false;
    const result = [], seen = new Set();
    for (const group of vscode.window.tabGroups?.all ?? []) for (const tab of group.tabs) {
      const uri = tab.input?.uri;
      if (!uri || uri.scheme !== 'file' || seen.has(uri.toString())) continue;
      seen.add(uri.toString());
      let file;
      try { file = describe(uri); } catch { file = undefined; }
      const name = tabName(file, template, queryFiles);
      if (name) result.push([uri.toString(), name]);
    }
    return result.slice(0, 512);
  };
  const send = () => {
    timer = undefined;
    if (disposed || !desktop) return;
    const next = JSON.stringify(names());
    if (next === sent) return;
    sent = next;
    Promise.resolve(vscode.commands.executeCommand('rocketbrain.desktop.editorTabNames', JSON.parse(next)))
      .then(accepted => { if (accepted === false) sent = '[]'; }, () => { sent = '[]'; });
  };
  /** The name of one console or query file, also while its tab is closed. */
  const nameOf = uri => {
    let file;
    try { file = describe(uri); } catch { file = undefined; }
    return tabName(file, settings().get('tabTemplate', defaultTemplate), true);
  };
  const refresh = () => { if (!disposed && !timer) timer = setTimeout(send, 50); };
  const subscriptions = [
    vscode.window.tabGroups?.onDidChangeTabs?.(refresh),
    vscode.workspace.onDidChangeConfiguration?.(event => {
      if (event.affectsConfiguration('rocketbrain.database.console')) refresh();
    }),
  ].filter(Boolean);
  refresh();
  return {
    refresh, names, nameOf,
    dispose() {
      disposed = true;
      if (timer) clearTimeout(timer);
      for (const subscription of subscriptions) subscription.dispose();
    },
  };
}

module.exports = { defaultTemplate, formatTabName, tabName, registerEditorTabNames };
