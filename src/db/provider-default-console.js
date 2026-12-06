'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { localGlobalStorageUri } = require('./local-storage-uri');

const profileIdPattern = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/iu;
const providers = new Set(['jdbc', 'sqlserver', 'oracle', 'clickhouse']);

async function regularDirectory(directory) {
  await fs.mkdir(directory, { recursive: true });
  const info = await fs.lstat(directory);
  if (!info.isDirectory() || info.isSymbolicLink())
    throw Error('The default query console directory must be a regular directory.');
}

async function ensureDefaultConsole(context, vscode, { provider, profileId, content }) {
  if (!providers.has(provider) || !profileIdPattern.test(profileId || ''))
    throw Error('Choose a saved data source for its default query console.');
  const storage = localGlobalStorageUri(context, vscode);
  const root = path.join(storage.fsPath, 'provider-query-consoles');
  const providerDirectory = path.join(root, provider);
  const sourceDirectory = path.join(providerDirectory, profileId.toLowerCase());
  for (const directory of [root, providerDirectory, sourceDirectory]) await regularDirectory(directory);
  const file = path.join(sourceDirectory, 'console.sql');
  try {
    const handle = await fs.open(file, 'wx');
    try { await handle.writeFile(content, 'utf8'); }
    finally { await handle.close(); }
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const info = await fs.lstat(file);
  if (!info.isFile() || info.isSymbolicLink())
    throw Error('The default query console must be a regular SQL file.');
  return vscode.Uri.file(file);
}

function providerDefaultConsoleType(context, vscode, uri) {
  if (uri?.scheme !== 'file' || typeof uri.fsPath !== 'string') return null;
  let storage;
  try { storage = localGlobalStorageUri(context, vscode); }
  catch { return null; }
  const root = path.join(storage.fsPath, 'provider-query-consoles');
  const parts = path.relative(root, uri.fsPath).split(path.sep);
  if (parts.length !== 3 || !providers.has(parts[0]) ||
      !profileIdPattern.test(parts[1]) || parts[2] !== 'console.sql') return null;
  return parts[0];
}

async function openProviderDefaultConsole(context, vscode, options) {
  options.assertCurrent();
  const uri = await ensureDefaultConsole(context, vscode, options);
  options.assertCurrent();
  let document = await vscode.workspace.openTextDocument(uri);
  options.assertCurrent();
  if (options.language && document.languageId !== options.language) {
    if (typeof vscode.languages?.setTextDocumentLanguage !== 'function')
      throw Error('The query language service is unavailable.');
    document = await vscode.languages.setTextDocumentLanguage(document, options.language);
    options.assertCurrent();
  }
  await vscode.window.showTextDocument(document, { preview: false });
  options.assertCurrent();
  options.bind?.(document);
  return document.uri.toString();
}

module.exports = { ensureDefaultConsole, openProviderDefaultConsole, providerDefaultConsoleType };
