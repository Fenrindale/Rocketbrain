'use strict';

const { randomUUID } = require('node:crypto');
const { NAMES, isSqlName } = require('../inspections/sql-files');
const { rowAction } = require('./row-action');

const commandId = 'rocketbrain.db.sqlGenerator';

function captureSelectedObject(vscode, database, target) {
  if (!vscode.workspace.isTrusted) throw Error('Trust the workspace to generate database SQL.');
  const live = database.liveCatalogIdentity();
  if (!live?.connection || !live.database || !Number.isSafeInteger(live.epoch)) {
    throw Error('Connect to the current MySQL or MariaDB catalog first.');
  }
  if (target?.kind !== 'table' || !['table', 'view'].includes(target.table?.kind) ||
      typeof target.table.name !== 'string' || !target.table.name) {
    throw Error('Select one current table or view in Database Explorer.');
  }
  if (target.table.schema && target.table.schema !== live.database ||
      target.table.database && target.table.database !== live.database) {
    throw Error('The selected object belongs to another database.');
  }
  const activeProfileId = database.activeConnectionProfile()?.id;
  for (let node = target, depth = 0; node && depth < 12; node = node.parent, depth++) {
    if (node.kind?.startsWith('jdbc-') || node.kind === 'profile' && node.profileId !== activeProfileId) {
      throw Error('The selected object is not in the active MySQL or MariaDB data source.');
    }
  }
  const { name, kind } = target.table;
  const current = database.schema().find(item => item.name === name && item.kind === kind);
  if (!current || JSON.stringify(current) !== JSON.stringify(target.table)) {
    throw Error('The selected object is from an outdated database catalog. Refresh and select it again.');
  }
  const selected = JSON.stringify(current);
  const assertCurrent = () => {
    if (!vscode.workspace.isTrusted) throw Error('Trust the workspace to generate database SQL.');
    const now = database.liveCatalogIdentity();
    if (!now || now.connection !== live.connection || now.epoch !== live.epoch || now.database !== live.database) {
      throw Error('The database connection changed. Open SQL Generator again.');
    }
    const table = database.schema().find(item => item.name === name && item.kind === kind);
    if (!table || JSON.stringify(table) !== selected) {
      throw Error('The selected object changed. Refresh and open SQL Generator again.');
    }
  };
  return { object: { schema: live.database, name, kind }, assertCurrent };
}

function checkedSource(value, object) {
  if (value?.object?.schema !== object.schema || value.object.name !== object.name || value.object.kind !== object.kind ||
      typeof value.source !== 'string' || !/^\s*CREATE\s/i.test(value.source) || !value.source.trim()) {
    throw Error('The server did not return the selected original CREATE definition.');
  }
  return { sql: value.source, signature: JSON.stringify([value.source, value.settings, value.dialect, value.version]) };
}

function checkedReplay(value, object) {
  if (value?.database !== object.schema || value.state !== 'account-visible-scope' || value.omitted?.length ||
      value.unavailableAreas?.length || !value.statements?.some(item => item.name === object.name && item.kind === object.kind) ||
      typeof value.sql !== 'string' || !value.sql.trim() || value.executedSql !== false || value.rowDataIncluded !== false) {
    throw Error('A complete replay script for this object is unavailable. Review its original server DDL instead.');
  }
  return { sql: value.sql, signature: JSON.stringify([value.fingerprint, value.sourceIdentity, value.sql]) };
}

function registerSqlGenerator(context, vscode, { database, objectSources, ddlExport } = {}) {
  let disposed = false, active = false;
  const reviews = new Map();
  const provider = vscode.workspace.registerTextDocumentContentProvider('rocketbrain-sql-generator-review', {
    provideTextDocumentContent(uri) {
      const review = reviews.get(uri.path.split('/')[1]);
      return review?.expiresAt > Date.now() ? review.sql : '-- This SQL generation review expired. Open SQL Generator again.';
    }
  });

  async function generate(target) {
    if (disposed || active) throw Error('Finish the active SQL generation review first.');
    active = true;
    try {
      const { object, assertCurrent } = captureSelectedObject(vscode, database, target);
      const modes = [{ label: 'Original server DDL', description: 'Exact SHOW CREATE definition for this object', mode: 'source' }];
      if (ddlExport) modes.push({ label: 'Replay script',
        description: 'Dependency-checked export; unavailable when required definitions are missing', mode: 'replay' });
      modes.push({ label: 'Cancel', mode: 'cancel' });
      const mode = await vscode.window.showQuickPick(modes, { title: 'SQL Generator · Generation options',
        placeHolder: `${object.kind} ${object.schema}.${object.name}` });
      if (!mode || mode.mode === 'cancel') return;
      assertCurrent();
      const prepare = mode.mode === 'replay'
        ? async () => checkedReplay(await ddlExport.prepare({ tables: [object.name], includeStored: false }), object)
        : async () => checkedSource(await objectSources.open(object), object);
      const first = await prepare();
      assertCurrent();
      if (mode.mode === 'replay') {
        for (const [id, review] of reviews) if (review.expiresAt <= Date.now()) reviews.delete(id);
        while (reviews.size >= 6) reviews.delete(reviews.keys().next().value);
        const reviewId = randomUUID();
        reviews.set(reviewId, { sql: first.sql, expiresAt: Date.now() + 5 * 60 * 1000 });
        const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(`rocketbrain-sql-generator-review:/${reviewId}/review.sql`));
        assertCurrent();
        await vscode.window.showTextDocument(document, { preview: false });
      }
      const action = await vscode.window.showQuickPick([
        { label: 'Copy SQL to Clipboard', description: 'Copy the reviewed SQL without running it', action: 'copy' },
        { label: 'Open SQL in Editor', description: 'Open an editable SQL draft without running it', action: 'open' },
        { label: 'Save SQL to File', description: 'Save the reviewed SQL as a local script without running it', action: 'save' },
        { label: 'Cancel', action: 'cancel' }
      ], { title: 'SQL Generator · Review', placeHolder: 'Inspect the read-only SQL preview, then choose an action' });
      if (!action || action.action === 'cancel') return;
      const destination = action.action === 'save' && await vscode.window.showSaveDialog({
        title: 'Save Generated SQL', filters: { 'SQL script': [...NAMES] }, saveLabel: 'Save' });
      if (action.action === 'save' && !destination) return;
      if (destination && (destination.scheme !== 'file' || destination.authority || !isSqlName(destination.path))) {
        throw Error('Choose a local SQL file for the generated SQL.');
      }
      assertCurrent();
      const second = await prepare();
      assertCurrent();
      if (second.signature !== first.signature) {
        throw Error('The database definition changed after review. Open SQL Generator again.');
      }
      if (action.action === 'copy') {
        await vscode.env.clipboard.writeText(first.sql);
        return { state: 'copied', object, mode: mode.mode, executedSql: false };
      }
      if (action.action === 'save') {
        assertCurrent();
        await vscode.workspace.fs.writeFile(destination, Buffer.from(first.sql, 'utf8'));
        return { state: 'saved', object, mode: mode.mode, uri: destination.toString(), executedSql: false };
      }
      const document = await vscode.workspace.openTextDocument({ language: 'sql', content: first.sql });
      assertCurrent();
      await vscode.window.showTextDocument(document, { preview: false });
      return { state: 'opened', object, mode: mode.mode, executedSql: false };
    } finally {
      active = false;
    }
  }

  const ofRow = rowAction(database, commandId, generate);
  const command = vscode.commands.registerCommand(commandId, async target => {
    try { return await ofRow(target); }
    catch (error) { if (!disposed) await vscode.window.showErrorMessage('SQL Generator: ' + error.message); }
  });
  return { generate, dispose() { disposed = true; command.dispose(); provider.dispose(); reviews.clear(); } };
}

module.exports = { commandId, captureSelectedObject, registerSqlGenerator };
