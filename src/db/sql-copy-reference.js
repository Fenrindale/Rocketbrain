'use strict';

const { qualifiedSqlName } = require('./object-reference');
const { analyzeSql, definitionsAt, sourceTokens, statementRanges } = require('./sql-analysis');
const { liveNavigation } = require('./sql-live-navigation');
const contextMutations = new Set(['CREATE','ALTER','DROP','RENAME','TRUNCATE','USE','SET','DELIMITER']);

function observedObjectReference(target, dialect) {
  if (!target?.observed || !target.object || !['mysql', 'mariadb'].includes(dialect)) return;
  const { schema, name } = target.object;
  return qualifiedSqlName(dialect, schema, name, ...(target.member ? [target.member.name] : []));
}

function fileReference(vscode, { uri, fileName }, line) {
  const file = uri.scheme === 'file' ? vscode.workspace.asRelativePath(uri) || uri.fsPath : fileName;
  return file + ':' + (line + 1);
}

function scopedSqlReference(text, offset, catalog) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > text.length || !catalog?.semanticContextObserved ||
      !Array.isArray(catalog.sqlMode) || !['mysql','mariadb'].includes(catalog.dialect)) return;
  const options = { database:catalog.database, dialect:catalog.dialect, sqlMode:catalog.sqlMode,
    tableNameCaseSensitive:catalog.tableNameCaseSensitive, serverVersion:catalog.serverVersion, catalogComplete:true };
  const { statements, unknown } = statementRanges(text,options);
  if (unknown.length || statements.length > 100) return;
  for (const { start, end } of statements) {
    if (offset < start) return;
    const sql = text.slice(start,end);
    if (offset <= end && !(offset === end && text[end - 1] === ';' && offset < text.length)) {
      const point = offset-start;
      const local = definitionsAt(analyzeSql(sql,catalog,options),point,{skipImplicit:true});
      if (local.length === 1) return { offset:start+local[0].start };
      const target = liveNavigation(sql,point,catalog,options);
      if (Number.isSafeInteger(target?.local?.start)) return { offset:start+target.local.start };
      const qualified = observedObjectReference(target,catalog.dialect);
      return qualified ? { text:qualified } : undefined;
    }
    const first = sourceTokens(sql,options)[0];
    if (first?.kind === 'word' && contextMutations.has(first.upper)) return;
  }
}

async function copyFileTreeReferences(vscode, selected) {
  if (!Array.isArray(selected) || !selected.length) return false;
  const editors = [vscode.window.activeTextEditor, ...(vscode.window.visibleTextEditors || [])].filter(Boolean);
  const items = selected.filter(item => item?.resource?.scheme === 'file' && typeof item.resource.fsPath === 'string');
  if (!items.length) return false;
  const references = items.map(({ resource, isDirectory, line }) => {
    if (isDirectory === true) return vscode.workspace.asRelativePath(resource) || resource.fsPath;
    if (Number.isSafeInteger(line) && line >= 0) return fileReference(vscode, { uri: resource }, line);
    const editor = editors.find(editor => !editor.document.isClosed && editor.document.uri.toString() === resource.toString());
    return fileReference(vscode, { uri: resource }, editor?.selection.active.line ?? 0);
  });
  await vscode.env.clipboard.writeText([...new Set(references)].join('\n'));
  return true;
}

module.exports = { observedObjectReference, fileReference, copyFileTreeReferences, scopedSqlReference };
