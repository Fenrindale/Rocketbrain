'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { findSqlFiles } = require('../inspections/sql-files');
const { prepareWorkspaceRoutineSignature, prepareWorkspaceRoutineSignatureFromInvocation,
  prepareWorkspaceRoutineParameter } = require('./sql-routine-refactoring');

const scheme = 'rocketbrain-routine-signature-review';
const exclude = '**/{.git,node_modules,.vscode-test,test-output,build,target,dist,out}/**';
const inside = (root, file) => {
  const relative = path.relative(root, file);
  return relative && !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep);
};

function registerWorkspaceRoutineSignature(vscode, database, sqlAnalysis) {
  let preview;
  const provider = vscode.workspace.registerTextDocumentContentProvider?.(scheme, {
    provideTextDocumentContent(uri) {
      const [id, index, version] = uri.path.split('/').filter(Boolean);
      const file = vscode.workspace.isTrusted && preview?.id === id && preview.files[Number(index)];
      if (!file) return '-- This routine signature preview has expired.';
      return version === 'before.sql' ? file.source : file.after;
    }
  });

  function folderFor(document) {
    if (!provider || document.uri.scheme !== 'file') return;
    const folder = vscode.workspace.getWorkspaceFolder(document.uri);
    if (folder?.uri.scheme === 'file') return folder;
  }

  async function capture(source, mode = 'signature') {
    const { document, options, selection } = source;
    const operation = mode === 'parameter' ? 'Parameter' : 'Signature';
    const folder = folderFor(document);
    if (!folder) throw Error('Open the routine in a local workspace folder.');
    const root = await fs.realpath(folder.uri.fsPath);
    const scope = document => {
      const context = database.sqlActionContext?.(document);
      const editable = !document.isClosed && document.languageId === 'sql' && !sqlAnalysis.virtualActive(document) &&
        context?.edit !== false && !context?.profile;
      return { editable, identity: JSON.stringify({ binding: context?.binding, profile: context?.profile,
        revision: context?.profileRevision, session: context?.session?.connection, editable }) };
    };
    const offset = document.offsetAt(selection.active);
    async function inventory() {
      source.assertSource();
      if (folderFor(document)?.uri.toString() !== folder.uri.toString()) {
        throw Error('The declaration workspace folder changed. Review the signature again.');
      }
      const { uris: listed, isFull } = await findSqlFiles(vscode, { folder, exclude, most: 201 });
      source.assertSource();
      if (isFull || listed.length > 200) throw Error('Narrow the workspace folder to at most 200 SQL source files.');
      const found = new Map([[document.uri.toString(), document.uri]]);
      for (const uri of listed) {
        if (uri.scheme === 'file' && vscode.workspace.getWorkspaceFolder(uri)?.uri.toString() === folder.uri.toString()) {
          found.set(uri.toString(), uri);
        }
      }
      if (found.size > 200) throw Error('Narrow the workspace folder to at most 200 SQL source files.');
      return [...found].sort(([a], [b]) => a.localeCompare(b));
    }
    async function read(uri) {
      const relative = path.relative(folder.uri.fsPath, uri.fsPath);
      const expected = path.resolve(root, relative);
      const stat = await fs.lstat(uri.fsPath);
      const real = await fs.realpath(uri.fsPath);
      if (!stat.isFile() || stat.isSymbolicLink() || !inside(root, real) ||
          path.relative(expected, real) || stat.size > 128 * 1024) {
        throw Error('Use regular SQL files up to 128 KiB inside the workspace folder.');
      }
      const bytes = await fs.readFile(real);
      if (bytes.length > 128 * 1024 || bytes.includes(0)) throw Error('Use plain SQL source within the file size limit.');
      return { real, bytes };
    }
    const initial = await inventory();
    let size = 0;
    const records = new Map();
    for (const [key, uri] of initial) {
      const disk = await read(uri);
      const file = key === document.uri.toString() ? document : await vscode.workspace.openTextDocument(uri);
      source.assertSource();
      const text = file.getText();
      const bytes = Buffer.byteLength(text);
      size += Math.max(bytes, disk.bytes.length);
      if (size > 8 * 1024 * 1024 || bytes > 128 * 1024) throw Error('The workspace SQL sources exceed the review limits.');
      records.set(key, { key, name: path.relative(root, disk.real), document: file, uri, disk, scope: scope(file),
        source: text, version: file.version });
    }
    const anchor = records.get(document.uri.toString());
    if (!anchor.scope.editable) throw Error('Review a SQL source file without a dedicated database profile or virtual schema.');
    const others = [...records.values()].filter(record => record !== anchor && record.scope.editable);
    const catalog = database.liveCatalogSnapshot?.();
    const observed = { ...options, catalog };
    const plan = mode === 'parameter' ? prepareWorkspaceRoutineParameter(anchor, source.range, observed, others) :
      mode === 'invocation' ? prepareWorkspaceRoutineSignatureFromInvocation(anchor, offset, observed, others) :
        prepareWorkspaceRoutineSignature(anchor, offset, observed, others);
    for (const record of records.values()) {
      if (record.scope.editable) continue;
      if (plan.callerSpecific) throw Error('Review this calculation in a workspace scope where every SQL caller can be checked.');
      plan.unresolved.push({ key: record.key, start: 0, reason: 'This file has a separate SQL editing context.' });
    }

    async function apply(files) {
      const next = await inventory();
      if (JSON.stringify(next.map(([key]) => key)) !== JSON.stringify(initial.map(([key]) => key))) {
        throw Error('The workspace SQL file list changed. Review the signature again.');
      }
      for (const record of records.values()) {
        const disk = await read(record.uri);
        if (disk.real !== record.disk.real || !disk.bytes.equals(record.disk.bytes)) {
          throw Error('A workspace SQL file changed on disk. Review the signature again.');
        }
      }
      source.assertSource();
      if ((plan.type === 'FUNCTION' || plan.callerSpecific || mode === 'invocation') && options.dialect === 'mariadb' &&
          database.liveCatalogSnapshot?.()?.loadedAt !== catalog?.loadedAt) {
        throw Error('The MariaDB routine catalog changed. Review the signature again.');
      }
      for (const record of records.values()) {
        if (record.document.version !== record.version || record.document.getText() !== record.source ||
            scope(record.document).identity !== record.scope.identity) throw Error('A SQL buffer or its database scope changed. Review the signature again.');
      }
      const edit = new vscode.WorkspaceEdit();
      for (const file of files) for (const change of file.changes) {
        const range = new vscode.Range(file.document.positionAt(change.start), file.document.positionAt(change.end));
        edit.replace(file.uri, range, change.text);
      }
      if (!await vscode.workspace.applyEdit(edit)) throw Error('The workspace could not apply the complete signature edit.');
      return true;
    }

    return { ...plan, async review(changes) {
      source.assertEditor();
      if (preview) throw Error('Finish the current routine signature review first.');
      const byFile = new Map();
      for (const change of changes) {
        if (!byFile.has(change.key)) byFile.set(change.key, []);
        byFile.get(change.key).push(change);
      }
      const files = [...byFile].map(([key, changes]) => {
        const record = records.get(key);
        const after = [...changes].sort((a, b) => b.start - a.start).reduce((text, edit) =>
          text.slice(0, edit.start) + edit.text + text.slice(edit.end), record.source);
        return { ...record, changes, after };
      });
      if (!files.length) return;
      const id = randomUUID();
      const applyChoice = { label: 'Apply Source Changes', description: files.length + ' SQL file(s)' };
      const compare = files.map((file, index) => ({ label: file.name, description: file.changes.length + ' edit(s)', index }));
      const unresolved = plan.unresolved.slice(0, 10).map(item => {
        const record = records.get(item.key);
        const line = record.source.slice(0, item.start).split('\n').length;
        return record.name + ':' + line + ' · ' + item.reason;
      });
      preview = { id, files };
      try {
        if (plan.unresolved.length) {
          const confirmed = await vscode.window.showWarningMessage(
            plan.unresolved.length + ' SQL source location(s) require separate review.',
            { modal: true, detail: unresolved.join('\n') }, 'Review Matched Calls');
          if (confirmed !== 'Review Matched Calls') return;
        }
        while (true) {
          const choice = await vscode.window.showQuickPick([...compare, applyChoice], {
            title: 'Review ' + operation + ' · ' + plan.schema + '.' + plan.name,
            placeHolder: plan.callCount + (plan.type === 'FUNCTION' ? ' function invocation(s).' : ' direct CALL(s).') +
              ' Select a file to compare its changes.'
          });
          if (choice === applyChoice) return await apply(files);
          if (!compare.includes(choice)) return;
          const uri = version => vscode.Uri.from({ scheme, path: '/' + id + '/' + choice.index + '/' + version + '.sql' });
          await vscode.commands.executeCommand('vscode.diff', uri('before'), uri('after'), choice.label + ' · ' + operation,
            { preview: true, preserveFocus: true });
        }
      } finally { if (preview?.id === id) preview = undefined; }
    } };
  }

  return { folderFor, capture, dispose() { preview = undefined; provider?.dispose(); } };
}

module.exports = { registerWorkspaceRoutineSignature };
