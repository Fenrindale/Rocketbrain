'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { resolveLaunch, serverSettings } = require('./runtime');
const { NOT_STARTED, plainAnswers, quietClient } = require('./engine-client');

function contained(root, child) {
  const relative = path.relative(root, child);
  return relative === '' || relative !== '..' && !relative.startsWith('..' + path.sep) &&
    !path.isAbsolute(relative);
}

function directory(value, label) {
  if (typeof value !== 'string' || !path.isAbsolute(value)) throw Error(`${label} must be an absolute directory.`);
  const resolved = fs.realpathSync.native(value);
  if (!fs.statSync(resolved).isDirectory()) throw Error(`${label} must be a directory.`);
  return resolved;
}

function physicalDestination(value) {
  let ancestor = path.resolve(value);
  const tail = [];
  while (!fs.existsSync(ancestor)) {
    tail.unshift(path.basename(ancestor));
    const parent = path.dirname(ancestor);
    if (parent === ancestor) throw Error('Java source index storage cannot be resolved.');
    ancestor = parent;
  }
  return path.resolve(fs.realpathSync.native(ancestor), ...tail);
}

function filePath(uri) {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol !== 'file:' || parsed.search || parsed.hash) return undefined;
    return fs.realpathSync.native(fileURLToPath(parsed));
  } catch { return undefined; }
}

const JAVA_NAME = /^[$_\p{ID_Start}][$\p{ID_Continue}]*$/u;
function jdtClassUri(uri, libraryAliases) {
  if (typeof uri !== 'string' || uri.length > 8192) return false;
  let parsed, parts;
  try {
    parsed = new URL(uri);
    parts = parsed.pathname.slice(1).split('/').map(decodeURIComponent);
  } catch { return false; }
  if (parsed.protocol !== 'jdt:' || parsed.host !== 'contents' || parsed.username ||
      parsed.password || parsed.port || !parsed.search ||
      parsed.hash || parts.length !== 3) return false;
  const [library, packageName, file] = parts;
  const module = /^(?:java|jdk)\.[A-Za-z0-9_.-]+$/u.test(library);
  const typeName = /^(.*)\.java$/u.exec(file)?.[1];
  return (module || libraryAliases.has(library)) &&
    (!packageName || packageName.split('.').every(part => JAVA_NAME.test(part))) &&
    typeof typeName === 'string' && JAVA_NAME.test(typeName);
}

function createGradleSourceFallbackClient({ vscode, record, output, javaHome, serverPath,
  storagePath, projectJdks = [], protocol = () => require('vscode-languageclient/node'),
  launchFactory = resolveLaunch, readyTimeoutMs = 90000, definitionTimeoutMs = 45000,
  allowLibraryDefinitions = false, lombok, onLombokFailure = () => {}, onExit = () => {} }) {
  if (!vscode?.Uri?.file || !vscode?.workspace || !record?.root || !record?.shadowRoot ||
      !record?.projectRoot || !Array.isArray(record.sourceRoots) || !record.sourceRoots.length) {
    throw Error('A reviewed Java source index is required.');
  }
  const root = directory(record.root, 'Original project');
  const shadow = directory(record.shadowRoot, 'Java source index');
  const project = directory(record.projectRoot, 'Java source index project');
  const storage = path.isAbsolute(storagePath || '') ? physicalDestination(storagePath) : undefined;
  if (!path.isAbsolute(storagePath || '') || contained(root, shadow) || contained(shadow, root) ||
      !contained(shadow, project) || contained(root, storage) || contained(storage, root)) {
    throw Error('The Java source index and engine storage must be separate from the original project.');
  }
  const sourceRoots = record.sourceRoots.map(source => directory(source, 'Reviewed Java source root'));
  if (sourceRoots.some(source => !contained(root, source))) {
    throw Error('A reviewed Java source root left the original project.');
  }
  const shadowFolder = { uri: vscode.Uri.file(shadow), name: 'Java source index', index: 0 };
  const libraryAliases = new Set((record.libraryPaths || []).map((library, index) => {
    const local = fs.statSync(library);
    return `lib${index}${local.isFile() ? path.extname(library).toLowerCase() : ''}`;
  }));
  const shadowUri = shadowFolder.uri.toString();
  const settings = serverSettings(projectJdks);
  settings.java.import.gradle.enabled = false;
  settings.java.import.maven.enabled = false;
  settings.java.configuration.updateBuildConfiguration = 'disabled';

  let client;
  let startPromise;
  let pending = Promise.resolve();
  let listeners = [];
  const allowedClassUris = new Set();
  const opened = new Map();
  const documentUris = new Map();
  const documentVersions = new Map();
  const syncedOwners = new Map();
  const boundedDefinitionTimeout = Number.isInteger(definitionTimeoutMs) &&
    definitionTimeoutMs > 0 && definitionTimeoutMs <= 120000 ? definitionTimeoutMs : 45000;

  const eligible = document => {
    if (!vscode.workspace.isTrusted || document?.isClosed || document?.languageId !== 'java' ||
        document?.uri?.scheme !== 'file' || document.uri.authority ||
        document.uri.query || document.uri.fragment || !/\.java$/i.test(document.uri.fsPath || '')) return false;
    let physical;
    try { physical = fs.realpathSync.native(document.uri.fsPath); } catch { return false; }
    return sourceRoots.some(source => contained(source, physical));
  };
  const targetAllowed = uri => {
    if (allowLibraryDefinitions && jdtClassUri(uri, libraryAliases)) return true;
    const physical = typeof uri === 'string' && filePath(uri);
    if (!physical || !contained(root, physical)) return false;
    try { return fs.statSync(physical).isFile(); }
    catch { return false; }
  };
  const queue = task => {
    const result = pending.then(task, task);
    pending = result.catch(() => {
      output?.appendLine('Java source index request or document synchronization failed.');
    });
    return result;
  };
  const syncDocument = async document => {
    if (!client || !eligible(document)) return;
    const originalUri = document.uri.toString();
    const uri = vscode.Uri.file(fs.realpathSync.native(document.uri.fsPath)).toString();
    const version = document.version;
    // Distinct editor URIs can point to the same physical Java file. JDT sees
    // one canonical URI, so a definition request must restore that editor's
    // text after another alias last synchronized the shared server document.
    if (documentVersions.get(originalUri) >= version && syncedOwners.get(uri) === originalUri) return;
    const previous = opened.get(uri);
    const serverVersion = previous === undefined ? version : Math.max(previous + 1, version);
    if (previous === undefined) {
      await client.sendNotification('textDocument/didOpen', { textDocument: {
        uri, languageId: 'java', version: serverVersion, text: document.getText() } });
    } else {
      await client.sendNotification('textDocument/didChange', {
        textDocument: { uri, version: serverVersion }, contentChanges: [{ text: document.getText() }] });
    }
    opened.set(uri, serverVersion);
    documentUris.set(originalUri, uri);
    documentVersions.set(originalUri, version);
    syncedOwners.set(uri, originalUri);
  };
  const closeDocument = async document => {
    if (!client) return;
    const originalUri = document?.uri?.toString();
    const uri = documentUris.get(originalUri);
    documentUris.delete(originalUri);
    documentVersions.delete(originalUri);
    if (syncedOwners.get(uri) === originalUri) syncedOwners.delete(uri);
    if (!opened.has(uri) || [...documentUris.values()].includes(uri)) return;
    opened.delete(uri);
    await client.sendNotification('textDocument/didClose', { textDocument: { uri } });
  };
  const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
  const timedRequest = (active, method, params, timeout, token) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Java source index request timed out.')), timeout);
    Promise.resolve().then(() => active.sendRequest(method, params, token)).then(value => {
      clearTimeout(timer);
      resolve(value);
    }, error => {
      clearTimeout(timer);
      reject(error);
    });
  });
  const projectReady = async active => {
    const deadline = Date.now() + readyTimeoutMs;
    while (client === active && Date.now() < deadline) {
      try {
        const projects = await timedRequest(active, 'workspace/executeCommand',
          { command: 'java.project.getAll', arguments: [] },
          Math.min(15000, Math.max(1, deadline - Date.now())));
        if (Array.isArray(projects) && projects.some(uri => {
          const physical = filePath(uri);
          return physical && path.relative(project, physical) === '';
        })) return;
      } catch { /* The source-only project may still be importing. */ }
      await delay(500);
    }
    throw Error('Java source index did not become ready. Retry after checking the Java engine.');
  };
  const disposeListeners = () => {
    for (const listener of listeners.splice(0)) listener.dispose();
  };

  // Lombok finds the declaration of a getter. An engine that doesn't come up with it finds the others.
  async function startNow() {
    try { return await startEngine(); } catch (error) {
      if (!lombok || error.message !== NOT_STARTED) throw error;
      lombok = undefined; const plain = await startEngine(); onLombokFailure(error); return plain;
    }
  }
  async function startEngine() {
    if (!vscode.workspace.isTrusted) throw Error('Trust the workspace before indexing Java sources.');
    const launch = launchFactory({ javaHome, serverPath, storagePath,
      ...lombok && { lombok, trustedWorkspace: true }, cacheContext: { sourceOnly: true, sourceIndex: record.projectName } });
    const { LanguageClient, ErrorAction, CloseAction, RevealOutputChannelOn } = protocol();
    const active = new (quietClient(LanguageClient))('rocketbrain-java-source-index', 'Rocketbrain Java Source Index',
      { command: launch.command, args: launch.args, options: launch.options }, {
        workspaceFolder: shadowFolder,
        documentSelector: [],
        outputChannel: output,
        revealOutputChannelOn: RevealOutputChannelOn.Never,
        initializationFailedHandler: () => false,
        initializationOptions: { bundles: [], workspaceFolders: [shadowUri], settings,
          ...(allowLibraryDefinitions && { extendedClientCapabilities:
            { classFileContentsSupport: true } }) },
        middleware: { sendRequest: plainAnswers(output), workspace: { configuration: params => params.items.map(item => {
          if (!item.section) return settings;
          return item.section.split('.').reduce((value, key) => value?.[key], settings) ?? null;
        }) } },
        errorHandler: {
          error: () => ({ action: ErrorAction.Continue }),
          closed: () => {
            if (client === active) {
              client = undefined;
              opened.clear();
              documentUris.clear();
              documentVersions.clear();
              syncedOwners.clear();
              allowedClassUris.clear();
              disposeListeners();
              // While it starts, start() fails.
              if (!startPromise) onExit();
            }
            return { action: CloseAction.DoNotRestart };
          }
        },
        markdown: { isTrusted: false }
      });
    client = active;
    try {
      await active.start().catch(cause => { throw Object.assign(Error(NOT_STARTED), { cause }); });
      await active.sendNotification('workspace/didChangeConfiguration', { settings });
      await projectReady(active);
      listeners = [
        vscode.workspace.onDidOpenTextDocument(document => { void queue(() => syncDocument(document)).catch(() => {}); }),
        vscode.workspace.onDidChangeTextDocument(event => { void queue(() => syncDocument(event.document)).catch(() => {}); }),
        vscode.workspace.onDidCloseTextDocument(document => { void queue(() => closeDocument(document)).catch(() => {}); })
      ];
      await Promise.all((vscode.workspace.textDocuments || []).map(document => queue(() => syncDocument(document))));
      if (client !== active) throw Error(NOT_STARTED);
      return { status: 'ready', sourceRoots: sourceRoots.length };
    } catch (cause) {
      // What fails because the engine ended meanwhile has its own words for it.
      const error = client === active ? cause : Object.assign(Error(NOT_STARTED), { cause });
      disposeListeners();
      if (client === active) client = undefined;
      opened.clear();
      documentUris.clear();
      documentVersions.clear();
      syncedOwners.clear();
      allowedClassUris.clear();
      await active.stop(1000).catch(() => {});
      throw error;
    }
  }

  function start() {
    if (client && !startPromise) return Promise.resolve({ status: 'ready', sourceRoots: sourceRoots.length });
    if (!startPromise) startPromise = startNow().finally(() => { startPromise = undefined; });
    return startPromise;
  }

  async function definition(document, position, token) {
    if (startPromise) await startPromise;
    const active = client;
    if (!active || !eligible(document) || token?.isCancellationRequested) return [];
    const answer = await queue(async () => {
      await syncDocument(document);
      if (client !== active || !eligible(document) || token?.isCancellationRequested) return null;
      const uri = documentUris.get(document.uri.toString());
      if (!uri) return null;
      const version = document.version;
      const raw = await timedRequest(active, 'textDocument/definition', { textDocument: {
        uri }, position: { line: position.line, character: position.character }
      }, boundedDefinitionTimeout, token);
      return { raw, version };
    });
    if (!answer) return [];
    if (client !== active || !vscode.workspace.isTrusted || token?.isCancellationRequested || document.isClosed ||
        document.version !== answer.version) return [];
    const accepted = (Array.isArray(answer.raw) ? answer.raw : answer.raw ? [answer.raw] : []).filter(item =>
      targetAllowed(item?.targetUri || item?.uri));
    if (!accepted.length) return [];
    const converted = await active.protocol2CodeConverter.asDefinitionResult(accepted, token);
    if (client !== active || !vscode.workspace.isTrusted || token?.isCancellationRequested || document.isClosed ||
        document.version !== answer.version) return [];
    if (allowLibraryDefinitions) for (const item of accepted) {
      const uri = item?.targetUri || item?.uri;
      if (!jdtClassUri(uri, libraryAliases)) continue;
      if (allowedClassUris.size >= 4096) allowedClassUris.delete(allowedClassUris.values().next().value);
      allowedClassUris.add(uri);
    }
    return Array.isArray(converted) ? converted : converted ? [converted] : [];
  }

  async function classFileContents(uri, token) {
    if (startPromise) await startPromise;
    const active = client;
    const value = uri?.toString?.();
    if (!active || !allowLibraryDefinitions || !vscode.workspace.isTrusted ||
        token?.isCancellationRequested || !allowedClassUris.has(value) ||
        !jdtClassUri(value, libraryAliases)) return '';
    const content = await timedRequest(active, 'java/classFileContents', { uri: value },
      boundedDefinitionTimeout, token);
    return client === active && vscode.workspace.isTrusted && !token?.isCancellationRequested &&
      typeof content === 'string' && content.length <= 2 * 1024 * 1024 && !content.includes('\0')
      ? content : '';
  }

  async function stop() {
    if (startPromise) await startPromise.catch(() => {});
    disposeListeners();
    await pending;
    const active = client;
    client = undefined;
    opened.clear();
    documentUris.clear();
    documentVersions.clear();
    syncedOwners.clear();
    allowedClassUris.clear();
    if (active) await active.stop(3000).catch(() => {});
  }

  return { start, definition, classFileContents, stop };
}

module.exports = { createGradleSourceFallbackClient };
