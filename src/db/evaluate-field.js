'use strict';

// The field of the Evaluate window (desktop/workbench/rocketbrainSqlField.ts) is a text of its own that stands in no file. It belongs to the console the window was opened from, whose
// address is the query of its own: so it is completed, checked and mended with the data source, the schema and the session of that console. Nothing runs from it but by the window.

const AUTHORITY = 'rocketbrain-evaluate';
const isEvaluateUri = uri => uri?.scheme === 'inmemory' && uri.authority === AUTHORITY;
const isEvaluateField = document => isEvaluateUri(document?.uri);

/** `database` for those who only read: asked about such a field it answers for its console. With the console closed the field has no data source. */
function withEvaluateFields(vscode, database) {
  const consoleOf = uri => vscode.workspace.textDocuments.find(item => !item.isClosed && String(item.uri) === uri.query);
  const documentOf = document => isEvaluateField(document) ? consoleOf(document.uri) ?? document : document, consoleUri = uri => isEvaluateUri(uri) ? consoleOf(uri)?.uri ?? uri : uri;
  const through = (own, names, turn) => Object.fromEntries(names.filter(name => typeof own?.[name] === 'function').map(name => [name, { value: (first, ...rest) => own[name](turn(first), ...rest), enumerable: true }]));
  const { profileCatalog } = database;
  return Object.create(database, { ...through(database, ['isProfileSql', 'liveConsoleDialect', 'consoleSourceId', 'sqlActionContext'], documentOf), ...through(database, ['editorSource', 'describeEditorFile'], consoleUri),
    consoleUri: { value: consoleUri }, ...profileCatalog && { profileCatalog: { value: Object.create(profileCatalog, through(profileCatalog, Object.keys(profileCatalog), documentOf)), enumerable: true } } });
}

module.exports = { AUTHORITY, isEvaluateField, withEvaluateFields };
