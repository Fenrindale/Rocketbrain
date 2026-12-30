'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { SQL_DIALECTS, dialectName, editableMappings, mappingPath } = require('./sql-dialect-mappings');

const SETTINGS = 'rocketbrain.db.sqlDialects.settings', GLOBAL = 'rocketbrain.sql.globalDialect';
const none = '<None>', choices = new Map(SQL_DIALECTS.map(item => [item.name, item.id]));
const globalValue = vscode => vscode.workspace.getConfiguration?.()?.inspect?.(GLOBAL)?.globalValue;
const globalDialect = vscode => { const id = globalValue(vscode); return dialectName(id) ? id : undefined; };
const key = name => process.platform === 'win32' ? name.toLowerCase() : name;
const changed = () => { throw Error('The SQL dialects or project changed. Reopen SQL Dialects.'); };
const invalid = () => { throw Error('Choose a local file or folder inside this project.'); };
function dialect(value, optional = false) {
  if (optional && value === none) return undefined;
  if (!choices.has(value)) throw Error('Choose a SQL dialect from the list.');
  return choices.get(value);
}
function checkName(name) {
  if (typeof name !== 'string' || !name || name.length > 4096 || /[\\:\0-\x1f"<>|?*]/.test(name) ||
      name.split('/').length > 64 || name.split('/').some(part => !part || /[. ]$/.test(part) ||
        /^(?:\.idea|\.git|\.vscode)$/i.test(part) || /^(?:aux|nul|prn|con|com\d|lpt\d)(?:\.|$)/i.test(part))) invalid();
  return name;
}
const identity = info => [info.dev, info.ino, info.birthtimeNs, info.isDirectory()].join(':');
function stat(file, optional = false) {
  let info;
  try { info = fs.lstatSync(file, { bigint: true }); }
  catch (error) { if (optional && error.code === 'ENOENT') return; invalid(); }
  if (info.isSymbolicLink() || !(info.isDirectory() || info.isFile())) invalid();
  return info;
}

// Pin selected targets to their file identities. The asynchronous scan shares parent lookups and
// only visits paths explicitly present in the settings or chosen in Select Path.
function targets(root) {
  const seen = new Map();
  const lookup = async name => {
    if (seen.has(name)) return seen.get(name);
    if (seen.size >= 8192) invalid();
    const task = fs.promises.lstat(path.join(root, name), { bigint: true }).catch(error => {
      if (error.code !== 'ENOENT') invalid();
    });
    seen.set(name, task);
    return task;
  };
  return async name => {
    checkName(name);
    let relative = '';
    for (const part of name.split('/')) {
      relative = relative ? `${relative}/${part}` : part;
      const info = await lookup(relative);
      if (!info) return undefined;
      if (info.isSymbolicLink() || (!info.isDirectory() && (relative !== name || !info.isFile()))) invalid();
      if (relative === name) return identity(info);
    }
  };
}

/** The project itself may be opened over a junction or a short name. Its identity is compared before each write, so nothing else can take its place. */
function projectStat(root) { try { return fs.statSync(root, { bigint: true }); } catch { return invalid(); } }
function snapshot(vscode, root) {
  const directory = path.join(root, '.idea'), file = path.join(directory, 'sqldialects.xml');
  const base = projectStat(root), folder = stat(directory, true);
  if (!base.isDirectory() || (folder && !folder.isDirectory())) invalid();
  if (vscode.workspace.textDocuments?.some(doc => doc.isDirty && doc.uri.scheme === 'file' && key(doc.uri.fsPath) === key(file))) changed();
  const info = folder && stat(file, true);
  if (info && (!info.isFile() || info.nlink !== 1n || info.size > 1048576n)) invalid();
  return { directory, file, rootId: identity(base), folderId: folder && identity(folder), fileId: info && identity(info),
    text: info && fs.readFileSync(file, 'utf8') };
}
function verify(vscode, root, original) {
  const now = snapshot(vscode, root);
  if (now.rootId !== original.rootId || now.folderId !== original.folderId || now.fileId !== original.fileId || now.text !== original.text) changed();
}
async function replace(vscode, root, original, text, revalidate) {
  verify(vscode, root, original);
  if (text === original.text) return;
  if (text === undefined) { fs.unlinkSync(original.file); return; }
  if (!original.folderId) {
    fs.mkdirSync(original.directory);
    original = { ...original, folderId: identity(stat(original.directory)) };
  }
  const temp = path.join(original.directory, `.sqldialects-${randomUUID()}.tmp`);
  let created;
  try {
    const fd = fs.openSync(temp, 'wx', 0o600);
    try {
      created = identity(fs.fstatSync(fd, { bigint: true }));
      fs.writeFileSync(fd, text, 'utf8');
    } finally { fs.closeSync(fd); }
    // Windows can hold the new file briefly. Verify the original and the selection on each retry.
    for (let attempt = 0; ; attempt++) {
      if (attempt) await revalidate(original);
      verify(vscode, root, original);
      if (identity(stat(temp)) !== created || fs.readFileSync(temp, 'utf8') !== text) changed();
      try {
        if (!original.fileId) fs.linkSync(temp, original.file);
        else { fs.renameSync(temp, original.file); created = undefined; }
        break;
      } catch (error) {
        if (process.platform !== 'win32' || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code) || attempt >= 4) throw error;
        await delay(25 * 2 ** attempt);
      }
    }
  } finally {
    if (created && identity(stat(original.directory)) === original.folderId && identity(stat(temp)) === created) fs.rmSync(temp, { force: true });
  }
}

function dialectSettings(vscode, active, reload) {
  const sessions = new Map();
  let saving = false, revision = 0;
  function project() {
    const { workspaceFolders: folders, isTrusted } = vscode.workspace;
    const uri = folders?.length === 1 && folders[0].uri;
    if (!active() || !isTrusted || !uri || uri.scheme !== 'file' || uri.authority || uri.query || uri.fragment ||
        !path.isAbsolute(uri.fsPath) || /^[\\/]{2}/.test(uri.fsPath)) throw Error('Open a trusted local project in Database mode.');
    return uri.fsPath;
  }
  function guard(session, expected = session) {
    if (project() !== session.root || sessions.get(session.token) !== session || globalValue(vscode) !== expected.global) changed();
    verify(vscode, session.root, expected.original);
  }
  async function read() {
    const turn = revision, root = project(), original = snapshot(vscode, root), model = editableMappings(original.text);
    const global = globalValue(vscode), token = randomUUID(), allowed = new Map(), lookup = targets(root);
    if (global !== undefined && global !== '' && !dialectName(global)) throw Error('Check the global SQL dialect setting.');
    const names = [...model.files.keys()].sort(), unique = new Set(names.map(key));
    if (unique.size !== names.length) invalid();
    for (let i = 0; i < names.length; i += 32) {
      if (project() !== root) changed();
      await Promise.all(names.slice(i, i + 32).map(async name => allowed.set(name, await lookup(name))));
    }
    if (turn !== revision || root !== project() || globalValue(vscode) !== global) changed();
    verify(vscode, root, original);
    while (sessions.size >= 4) sessions.delete(sessions.keys().next().value);
    sessions.set(token, { token, root, global, original, model, allowed });
    return { token, global: dialectName(global) ?? none, project: dialectName(model.project) ?? none,
      dialects: [...choices.keys()], rows: names.map(name => ({ name, dialect: dialectName(model.files.get(name)) })) };
  }
  async function choose(session, request) {
    let name = request.name;
    if (request.browse === 'file' || request.browse === 'folder') {
      const [uri] = await vscode.window.showOpenDialog({ title: 'Select Path', defaultUri: vscode.Uri.file(session.root), canSelectMany: false,
        canSelectFolders: request.browse === 'folder', canSelectFiles: request.browse === 'file' }) ?? [];
      if (!uri) return;
      if (uri.scheme !== 'file' || uri.authority) invalid();
      name = mappingPath(session.root, uri.fsPath);
    } else if (typeof name === 'string') name = name.replaceAll('\\', '/');
    guard(session);
    const id = await targets(session.root)(name);
    guard(session);
    if (!id || session.allowed.size >= 4000) invalid();
    if (session.allowed.has(name) && session.allowed.get(name) !== id) changed();
    session.allowed.set(name, id);
    return { name };
  }
  async function apply(session, request) {
    const { model, allowed, original, root } = session;
    const global = dialect(request.global, true), whole = dialect(request.project, true);
    if (!Array.isArray(request.rows) || request.rows.length > 2000) invalid();
    const files = new Map(), unique = new Set();
    for (const row of request.rows) {
      if (!row || !allowed.has(row.name) || unique.has(key(row.name))) invalid();
      unique.add(key(row.name));
      files.set(row.name, dialect(row.dialect));
    }
    const modified = [...new Set([...files.keys(), ...model.files.keys()])].filter(name => model.files.get(name) !== files.get(name));
    const xml = modified.length || model.project !== whole ? model.write(files, whole) : original.text;
    const check = async () => {
      const lookup = targets(root);
      for (let i = 0; i < modified.length; i += 32) {
        if (project() !== root) changed();
        await Promise.all(modified.slice(i, i + 32).map(async name => {
          if (files.has(name) && !allowed.get(name) && name !== session.newFile) changed();
          if (await lookup(name) !== allowed.get(name)) changed();
        }));
      }
    };
    await check();
    guard(session);
    const update = value => vscode.workspace.getConfiguration().update(GLOBAL, value, vscode.ConfigurationTarget.Global);
    const writeGlobal = global !== (session.global || undefined);
    try {
      if (writeGlobal) { await update(global); await check(); }
      const expected = writeGlobal ? global : session.global;
      guard(session, { global: expected, original });
      await replace(vscode, root, original, xml, async current => {
        await check();
        guard(session, { global: expected, original: current });
      });
    } catch (error) {
      if (writeGlobal && globalValue(vscode) === global) {
        try { await update(session.global); }
        catch { throw Error('The project was not saved. Check the global SQL dialect before trying again.'); }
      }
      throw error;
    }
    sessions.delete(session.token);
    await reload();
    return read();
  }
  const run = async request => {
    if (request?.action === 'close') { sessions.delete(request.token); return; }
    if (saving) changed();
    if (request?.action === 'read') return read();
    const session = sessions.get(request?.token);
    if (!session) changed();
    guard(session);
    if (request.action === 'path') return choose(session, request);
    if (request.action !== 'apply') invalid();
    saving = true;
    try { return await apply(session, request); } finally { saving = false; }
  };
  run.invalidate = () => { revision++; sessions.clear(); };
  // The toolbar can also act on a new editor file before it reaches disk. Pin absence, too,
  // so a file created by another window while the list is up is never targeted by surprise.
  run.pickFile = async (root, relative, pick) => {
    if (project() !== root) changed();
    const draft = await run({ action: 'read' }), { token } = draft;
    try {
      const session = sessions.get(token);
      if (!session || session.root !== root) changed();
      const row = draft.rows.find(entry => key(entry.name) === key(relative));
      if (!row) session.allowed.set(relative, await targets(root)(relative));
      const name = row?.name ?? relative;
      if (!session.allowed.get(name)) session.newFile = name;
      guard(session);
      const id = await pick();
      guard(session);
      const dialect = dialectName(id);
      if (!dialect) return id;
      if (row) row.dialect = dialect;
      else draft.rows.push({ name, dialect });
      const next = await run({ action: 'apply', ...draft });
      sessions.delete(next.token);
      return id;
    } finally { sessions.delete(token); }
  };
  return run;
}
module.exports = { dialectSettings, globalDialect, GLOBAL, SETTINGS };
