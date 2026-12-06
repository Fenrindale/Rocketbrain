'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { constants } = require('node:fs');
const { localGlobalStorageUri } = require('./local-storage-uri');
const { validateName } = require('./managed-console-files');

const profileIdPattern = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/iu;
const providers = new Set(['jdbc', 'sqlserver', 'oracle', 'clickhouse']);
const providerRoot = (context, vscode) => path.join(localGlobalStorageUri(context, vscode).fsPath,
  'provider-query-consoles');

function sourceLocation(context, vscode, provider, profileId) {
  if (!providers.has(provider) || !profileIdPattern.test(profileId || ''))
    throw Error('Choose a saved data source for its query console.');
  const root = providerRoot(context, vscode);
  const providerDirectory = path.join(root, provider);
  const sourceDirectory = path.join(providerDirectory, profileId.toLowerCase());
  return { root, providerDirectory, sourceDirectory };
}

async function existingDirectory(directory) {
  let info;
  try { info = await fs.lstat(directory); }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
  if (!info.isDirectory() || info.isSymbolicLink())
    throw Error('The query console directory must be a regular directory.');
  return true;
}

async function regularDirectory(directory) {
  await fs.mkdir(directory, { recursive: true });
  const info = await fs.lstat(directory);
  if (!info.isDirectory() || info.isSymbolicLink())
    throw Error('The default query console directory must be a regular directory.');
}

async function ensureDefaultConsole(context, vscode, { provider, profileId, content }) {
  const { root, providerDirectory, sourceDirectory } = sourceLocation(context, vscode, provider, profileId);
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
  let root;
  try { root = providerRoot(context, vscode); }
  catch { return null; }
  const parts = path.relative(root, uri.fsPath).split(path.sep);
  if (parts.length !== 3 || !providers.has(parts[0]) || !profileIdPattern.test(parts[1])) return null;
  try { validateName(parts[2], { sql: true }); }
  catch { return null; }
  return parts[0];
}

async function assertProviderConsoleFile(context, vscode, { provider, profileId, uri }) {
  if (providerDefaultConsoleType(context, vscode, uri) !== provider)
    throw Error('Choose a query console file owned by this data source.');
  const { root, providerDirectory, sourceDirectory } = sourceLocation(context, vscode, provider, profileId);
  const file = path.resolve(uri.fsPath);
  if (path.dirname(file) !== sourceDirectory)
    throw Error('The query console belongs to another data source.');
  for (const directory of [root, providerDirectory, sourceDirectory]) {
    if (!await existingDirectory(directory)) throw Error('The query console directory is unavailable.');
  }
  const info = await fs.lstat(file);
  if (!info.isFile() || info.isSymbolicLink())
    throw Error('The query console must be a regular SQL file.');
  return { file, directory: sourceDirectory, provider, profileId: profileId.toLowerCase() };
}

async function listProviderConsoleSources(context, vscode) {
  const root = providerRoot(context, vscode);
  if (!await existingDirectory(root)) return [];
  const sources = [];
  for (const provider of providers) {
    const providerDirectory = path.join(root, provider);
    if (!await existingDirectory(providerDirectory)) continue;
    for (const entry of await fs.readdir(providerDirectory, { withFileTypes: true })) {
      if (entry.isDirectory() && !entry.isSymbolicLink() && profileIdPattern.test(entry.name))
        sources.push({ provider, profileId: entry.name });
    }
  }
  return sources;
}

async function listProviderConsoleFiles(context, vscode, { provider, profileId }) {
  const { root, providerDirectory, sourceDirectory } = sourceLocation(context, vscode, provider, profileId);
  for (const directory of [root, providerDirectory, sourceDirectory]) {
    if (!await existingDirectory(directory)) return [];
  }
  const files = [];
  for (const entry of await fs.readdir(sourceDirectory, { withFileTypes: true })) {
    if (!entry.isFile() || entry.isSymbolicLink()) continue;
    try { validateName(entry.name, { sql: true }); }
    catch { continue; }
    files.push({ name: entry.name, file: path.join(sourceDirectory, entry.name), provider,
      profileId: profileId.toLowerCase() });
  }
  return files;
}

async function renameProviderConsole(context, vscode, target, name) {
  validateName(name, { sql: true });
  const source = await assertProviderConsoleFile(context, vscode, target);
  const destination = path.join(source.directory, name);
  if (destination === source.file) return source.file;
  await fs.copyFile(source.file, destination, constants.COPYFILE_EXCL);
  try { await fs.unlink(source.file); }
  catch (error) {
    throw new Error('The query console was copied but its old file could not be removed. Review both files.',
      { cause: error });
  }
  return destination;
}

async function deleteProviderConsole(context, vscode, target) {
  const source = await assertProviderConsoleFile(context, vscode, target);
  await fs.unlink(source.file);
}

async function openProviderDefaultConsole(context, vscode, options) {
  options.assertCurrent();
  let uri;
  if (options.fileUri) {
    await assertProviderConsoleFile(context, vscode, { provider: options.provider,
      profileId: options.profileId, uri: options.fileUri });
    uri = options.fileUri;
  } else uri = await ensureDefaultConsole(context, vscode, options);
  options.assertCurrent();
  let document = await vscode.workspace.openTextDocument(uri);
  options.assertCurrent();
  if (options.language && document.languageId !== options.language) {
    if (typeof vscode.languages?.setTextDocumentLanguage !== 'function')
      throw Error('The query language service is unavailable.');
    document = await vscode.languages.setTextDocumentLanguage(document, options.language);
    options.assertCurrent();
  }
  await vscode.window.showTextDocument(document, { preview: options.preview === true,
    ...(options.right && vscode.ViewColumn?.Beside ? { viewColumn: vscode.ViewColumn.Beside } : {}) });
  options.assertCurrent();
  options.bind?.(document);
  return document.uri.toString();
}

module.exports = { ensureDefaultConsole, openProviderDefaultConsole, providerDefaultConsoleType,
  assertProviderConsoleFile, listProviderConsoleSources, listProviderConsoleFiles,
  renameProviderConsole, deleteProviderConsole };
