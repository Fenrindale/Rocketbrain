'use strict';

const assert = require('node:assert/strict');
const { fixture, verifyDuckDb, verifyFilePreviews, verifyExtensionCycle } = require('./duckdb-fixture');

async function runDuckDbChecks(api, vscode, checks) {
  const binary = process.env.ROCKETBRAIN_DUCKDB_TEST_BIN;
  assert.ok(binary);
  const commands = await vscode.commands.getCommands(true);
  for (const action of ['open', 'close', 'newQuery', 'browse', 'functions', 'run']) assert.ok(commands.includes('rocketbrain.duckdb.' + action));
  assert.ok((await vscode.languages.getLanguages()).includes('duckdb-sql'));
  const result = await fixture(binary, async file => {
    const proof = await verifyDuckDb(api.duckdb, file);
    await api.duckdb.open(binary, file.database);
    try {
      const uri = await vscode.commands.executeCommand('rocketbrain.duckdb.newQuery');
      assert.equal(vscode.window.activeTextEditor.document.languageId, 'duckdb-sql');
      assert.equal(vscode.window.activeTextEditor.document.uri.toString(), uri);
      const editor = vscode.window.activeTextEditor;
      const run = await vscode.commands.executeCommand('rocketbrain.duckdb.run');
      assert.deepEqual(run.rows, [['v' + proof.version]]);
      const replaceQuery = async content => editor.edit(edit => edit.replace(
        new vscode.Range(editor.document.positionAt(0), editor.document.positionAt(editor.document.getText().length)), content));
      assert.equal(await replaceQuery('SELECT list_su'), true);
      const suggestions = await vscode.commands.executeCommand('vscode.executeCompletionItemProvider', editor.document.uri, new vscode.Position(0, 14));
      assert.ok(suggestions.items.some(item => item.label === 'list_sum' && item.detail.includes('DuckDB')));
      assert.equal(await replaceQuery("SELECT date_diff('day', DATE '2026-11-01', DATE '2026-11-03')"), true);
      const hover = await vscode.commands.executeCommand('vscode.executeHoverProvider', editor.document.uri, new vscode.Position(0, 10));
      assert.ok(hover.some(item => item.contents.some(content => content.value?.includes('date_diff'))));
      return { ...proof, registeredEditor: true, commandResult: true, functionCompletion: true, functionHover: true };
    } finally { await vscode.commands.executeCommand('rocketbrain.duckdb.close'); }
  });
  checks.push('DuckDB independent local read-only fixture, native functions and dialect, editor and results');
  return result;
}

async function runDuckDbExternalChecks(api, vscode, checks) {
  const binary = process.env.ROCKETBRAIN_DUCKDB_TEST_BIN;
  assert.ok(binary);
  const commands = await vscode.commands.getCommands(true);
  for (const action of ['previewFile', 'extensions', 'manageExtension']) assert.ok(commands.includes('rocketbrain.duckdb.' + action));
  const evidence = await fixture(binary, async file => {
    const connection=await api.duckdb.open(binary,file.database);
    try {
      const preview=await vscode.commands.executeCommand('rocketbrain.duckdb.previewFile',vscode.Uri.file(file.parquet));
      assert.equal(preview.kind,'parquet');
      const inventory=await vscode.commands.executeCommand('rocketbrain.duckdb.extensions');
      assert.ok(inventory.some(row=>row.name==='parquet'&&row.loaded));
      return { ...await verifyFilePreviews(api.duckdb,file), ...await verifyExtensionCycle(api.duckdb,file),
        version:connection.version,nativeFilePreview:true,nativeExtensionInventory:true };
    } finally { await vscode.commands.executeCommand('rocketbrain.duckdb.close'); }
  });
  checks.push('The installed extension previewed selected CSV and Parquet data and reproduced a signed DuckDB extension lifecycle in isolated workspace storage.');
  return evidence;
}

module.exports = { runDuckDbChecks, runDuckDbExternalChecks };
