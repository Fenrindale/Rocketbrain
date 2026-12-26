'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { findSqlFiles, sqlFilesOf } = require('../inspections/sql-files');

const SQL_INSPECTION = 'rocketbrain.sql.runInspectionByName';
const fileLimit = 128;
const maskCandidateLimit = 1024;
const byteLimit = 8 * 1024 * 1024;
const documentLimit = 128 * 1024;
const exclude = '**/{.git,.idea,.gradle,build,target,out,bin,dist,node_modules}/**';
const rules = [
  { label: 'UPDATE or DELETE without WHERE', code: 'sql.dml.noWhere' },
  { label: 'Unknown column', code: 'sql.name.column' },
  { label: 'Ambiguous column', code: 'sql.name.ambiguous' },
  { label: 'Unknown table', code: 'sql.name.table' },
  { label: 'Unknown relation alias', code: 'sql.name.qualifier' },
  { label: 'Duplicate relation alias', code: 'sql.name.alias.duplicate' },
  { label: 'Duplicate common table expression', code: 'sql.name.cte.duplicate' },
  { label: 'Common table expression column count', code: 'sql.shape.cte' },
  { label: 'Duplicate derived table output name', code: 'sql.shape.derived.duplicate' },
  { label: 'Duplicate common table expression output name', code: 'sql.shape.cte.duplicate' },
  { label: 'Scalar subquery output count', code: 'sql.shape.scalar' },
  { label: 'Mismatched UNION output count', code: 'sql.shape.union' },
  { label: 'Invalid function argument count', code: 'sql.function.arity' },
  { label: 'Invalid BIT_COUNT argument count', code: 'sql.bitwise.arity' },
  { label: 'Missing OVER clause', code: 'sql.window.required' },
  { label: 'DISTINCT in a window function', code: 'sql.window.distinct' },
  { label: 'Unresolved reference', codes: ['sql.name.column', 'sql.name.table', 'sql.name.qualifier'] },
  { label: 'Function signature', codes: ['sql.function.arity', 'sql.bitwise.arity', 'sql.json.arity',
    'sql.json.mode', 'sql.json.key', 'sql.window.arity', 'sql.window.argument'] },
  { label: 'Duplicating column name in SELECT', code: 'sql.projection.alias.duplicate' },
  { label: 'Missing column aliases', code: 'sql.projection.alias.missing' },
  { label: 'Each derived table should have alias', code: 'sql.derived.alias.required' },
  { label: 'Redundant ordering direction', code: 'sql.order.asc.redundant' },
  { label: 'VALUES clause cardinality', code: 'sql.insert.values.cardinality' },
  { label: 'Insert NULL into NOT NULL column', code: 'sql.insert.null.notNull' },
  { label: 'Insertion into generated columns', code: 'sql.insert.generated' }
];

const local = uri => uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment &&
  typeof uri.fsPath === 'string' && path.isAbsolute(uri.fsPath);
const eligible = document => document?.languageId === 'sql' && !document.isClosed &&
  (document.uri.scheme === 'untitled' || document.uri.scheme === 'file' && !document.uri.authority);
const inside = (folder, file) => {
  const relative = path.relative(folder, file);
  return relative && !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep);
};
const identity = uri => process.platform === 'win32' ? uri.fsPath.toLowerCase() : uri.fsPath;

function fileMasks(input) {
  const list = input?.split(',').map(mask => mask.trim().replaceAll('\\', '/'));
  if (!list?.length || list.length > 12 || list.some(mask =>
    !/^[\p{L}\p{N}._*?/ -]{1,180}$/u.test(mask) ||
    mask.split('/').some(part => !part || part === '..' || part === '.' || part.includes('**') && part !== '**'))) {
    throw Error('Use up to 12 workspace-relative masks separated by commas, such as *.sql or queries/**/*.sql.');
  }
  return [...new Set(list.map(mask => mask.includes('/') ? mask : '**/' + mask))];
}

function registerSqlInspectionShortcut(vscode, capture) {
  let disposed = false;
  const assertReady = token => {
    if (disposed || !vscode.workspace.isTrusted) throw Error('Trust the workspace to inspect its SQL files.');
    if (token?.isCancellationRequested) throw Error('SQL inspection cancelled.');
  };

  async function workspaceDocuments(folders, masks, token) {
    const checked = new Map(), documents = [], skipped = [], fileStamps = new Map(), rule = sqlFilesOf(vscode);
    for (const folder of folders) {
      assertReady(token);
      if (!(vscode.workspace.workspaceFolders || []).some(current => current.uri.toString() === folder.uri.toString())) {
        throw Error('The inspection workspace changed. Run the inspection again.');
      }
      const limit = masks ? maskCandidateLimit : fileLimit;
      for (const pattern of masks || [undefined]) {
        const { uris: matches, isFull } = pattern === undefined ? await findSqlFiles(vscode, { folder, exclude, most: limit + 1, token })
          : { uris: await vscode.workspace.findFiles(new vscode.RelativePattern(folder, pattern), exclude, limit + 1, token) };
        assertReady(token);
        if (masks && matches.length > limit) throw Error('The file mask matches too many files. Use a narrower mask.');
        for (const uri of matches) {
          if (local(uri) && rule.isSqlFile(uri.fsPath) && inside(folder.uri.fsPath, uri.fsPath)) {
            checked.set(identity(uri), { uri, folder });
          }
        }
        if ((!masks && (isFull || matches.length > fileLimit)) || checked.size > fileLimit) {
          throw Error('Choose a SQL scope with at most 128 files.');
        }
      }
    }
    let totalBytes = 0;
    for (const { uri, folder } of [...checked.values()].sort((a, b) => a.uri.fsPath.localeCompare(b.uri.fsPath))) {
      assertReady(token);
      try {
        const stat = await fs.lstat(uri.fsPath);
        const actualFile = await fs.realpath(uri.fsPath), actualFolder = await fs.realpath(folder.uri.fsPath);
        if (!stat.isFile() || stat.isSymbolicLink() || path.relative(uri.fsPath, actualFile) || !inside(actualFolder, actualFile)) {
          throw Error('Linked or unavailable SQL source.');
        }
        if (stat.size > documentLimit) throw Error('SQL analysis is limited to 128 KiB per file.');
        const document = await vscode.workspace.openTextDocument(uri);
        if (!eligible(document) || document.uri.toString() !== uri.toString()) throw Error('Choose a local SQL document.');
        const bytes = Buffer.byteLength(document.getText());
        if (bytes > documentLimit) throw Error('SQL analysis is limited to 128 KiB per file.');
        totalBytes += bytes;
        documents.push(document);
        fileStamps.set(document, { folder, file: actualFile, size: stat.size, modified: stat.mtimeMs, updated: stat.ctimeMs });
      } catch (error) {
        skipped.push({ description: path.basename(uri.fsPath), detail: error.code ? 'Unavailable SQL source.' : error.message });
      }
      if (totalBytes > byteLimit) throw Error('This SQL scope exceeds 8 MiB. Choose a smaller scope.');
    }
    return { documents, skipped, fileStamps };
  }

  async function inspect(scope, rule, token) {
    const { documents, skipped, fileStamps } = scope.folders
      ? await workspaceDocuments(scope.folders, scope.masks, token)
      : { documents: [...new Set(scope.documents)], skipped: [] };
    if (!scope.folders && documents.length > 32) throw Error('Open up to 32 SQL documents or choose the current file or a workspace scope.');
    const findings = [], frames = [];
    for (const document of documents) {
      assertReady(token);
      const frame = eligible(document) && capture(document, rule.codes);
      const stamp = fileStamps?.get(document);
      const name = scope.masks && stamp ? path.relative(stamp.folder.uri.fsPath, document.uri.fsPath).split(path.sep).join('/') :
        document.uri.path.split('/').at(-1);
      if (!frame) {
        skipped.push({ description: name, detail: 'Current SQL analysis is unavailable for this document.' });
        continue;
      }
      frames.push(frame);
      for (const item of frame.diagnostics) {
        if (!rule.codes.includes(item.code)) continue;
        findings.push({
          label: item.message, description: name + ':' + (item.range.start.line + 1),
          document, frame, range: item.range
        });
        if (findings.length > 500) throw Error('This inspection exceeds 500 findings. Choose a smaller scope.');
      }
    }
    assertReady(token);
    if (frames.some(frame => !frame.isCurrent())) throw Error('The SQL document or catalog changed. Run the inspection again.');
    return { findings, skipped, count: frames.length, fileStamps };
  }

  const command = vscode.commands.registerCommand(SQL_INSPECTION, async () => {
    try {
      if (disposed || !vscode.workspace.isTrusted) return;
      const current = vscode.window.activeTextEditor?.document;
      const options = rules.map(({ label, code, codes = [code] }) => ({
        label, codes, description: codes.join(', ')
      }));
      const rule = await vscode.window.showQuickPick(options, { title: 'Run SQL Inspection by Name', matchOnDescription: true });
      if (!options.includes(rule) || disposed || !vscode.workspace.isTrusted) return;
      const folders = (vscode.workspace.workspaceFolders || []).filter(folder => local(folder.uri));
      const scopes = [
        ...(eligible(current) ? [{ label: 'Current SQL File', documents: [current] }] : []),
        { label: 'Open SQL Files', documents: vscode.workspace.textDocuments.filter(eligible) },
        ...folders.map(folder => ({ label: 'Workspace Folder · ' + folder.name, folders: [folder] })),
        ...(folders.length > 1 ? [{ label: 'All Workspace Folders', folders }] : []),
        ...folders.map(folder => ({ label: 'Workspace Folder with File Masks · ' + folder.name, folders: [folder], masked: true })),
        ...(folders.length > 1 ? [{ label: 'All Workspace Folders with File Masks', folders, masked: true }] : [])
      ];
      let scope = await vscode.window.showQuickPick(scopes, { title: 'SQL Inspection Scope' });
      if (!scopes.includes(scope) || disposed || !vscode.workspace.isTrusted) return;
      if (scope.masked) {
        const input = await vscode.window.showInputBox({
          title: 'SQL Inspection File Masks', placeHolder: 'queries/**/*.sql, *_audit.sql',
          validateInput(value) {
            try { fileMasks(value); } catch (error) { return error.message; }
          }
        });
        if (input === undefined || disposed || !vscode.workspace.isTrusted) return;
        scope = { ...scope, masks: fileMasks(input) };
      }
      const result = scope.folders
        ? await vscode.window.withProgress({ title: rule.label, location: vscode.ProgressLocation.Notification, cancellable: true },
          (_progress, token) => inspect(scope, rule, token))
        : await inspect(scope, rule);
      const title = rule.label + ' · ' + result.findings.length + ' findings in ' + result.count + ' SQL files' +
        (result.skipped.length ? ' · ' + result.skipped.length + ' skipped' : '');
      if (!result.findings.length && !result.skipped.length) return vscode.window.showInformationMessage(title);
      const selected = await vscode.window.showQuickPick([
        ...result.findings, ...result.skipped.map(item => ({ label: 'SQL file skipped', ...item }))
      ], { title, matchOnDescription: true, matchOnDetail: true });
      if (!result.findings.includes(selected) || disposed || !vscode.workspace.isTrusted) return;
      if (!selected.frame.isCurrent()) throw Error('The SQL document or catalog changed. Run the inspection again.');
      const stamp = result.fileStamps?.get(selected.document);
      if (stamp) {
        const uri = selected.document.uri;
        if (!vscode.workspace.getWorkspaceFolder(uri) || !(vscode.workspace.workspaceFolders || [])
          .some(folder => folder.uri.toString() === stamp.folder.uri.toString())) {
          throw Error('The inspection workspace changed. Run the inspection again.');
        }
        const stat = await fs.lstat(uri.fsPath);
        if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== stamp.size || stat.mtimeMs !== stamp.modified ||
            stat.ctimeMs !== stamp.updated || path.relative(stamp.file, await fs.realpath(uri.fsPath)) || !selected.frame.isCurrent()) {
          throw Error('The SQL document or catalog changed. Run the inspection again.');
        }
        assertReady();
      }
      await vscode.window.showTextDocument(selected.document, { preview: true, selection: selected.range });
    } catch (error) {
      if (!disposed) await vscode.window.showErrorMessage('Rocketbrain SQL: ' + error.message);
    }
  });
  return { dispose() { disposed = true; command.dispose(); } };
}

module.exports = { registerSqlInspectionShortcut };
