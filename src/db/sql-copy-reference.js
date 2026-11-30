'use strict';

const { qualifiedSqlName } = require('./object-reference');

function observedObjectReference(target, dialect) {
  if (!target?.observed || !target.object || !['mysql', 'mariadb'].includes(dialect)) return;
  const { schema, name } = target.object;
  return qualifiedSqlName(dialect, schema, name, ...(target.member ? [target.member.name] : []));
}

function fileReference(vscode, { uri, fileName }, line) {
  const file = uri.scheme === 'file' ? vscode.workspace.asRelativePath(uri) || uri.fsPath : fileName;
  return file + ':' + (line + 1);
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

module.exports = { observedObjectReference, fileReference, copyFileTreeReferences };
