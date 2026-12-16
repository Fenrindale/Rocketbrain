'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { createHash } = require('node:crypto');

const COMMANDS = Object.freeze({
  implement: 'rocketbrain.java.implementMethods',
  override: 'rocketbrain.java.overrideMethods'
});
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function sameSourceUri(left, right) {
  try {
    const a = new URL(left), b = new URL(right);
    if (a.protocol !== 'file:' || b.protocol !== 'file:' || a.search || b.search ||
        a.hash || b.hash || a.host || b.host) return false;
    const first = path.normalize(fileURLToPath(a)), second = path.normalize(fileURLToPath(b));
    return process.platform === 'win32' ? first.toLowerCase() === second.toLowerCase() : first === second;
  } catch { return false; }
}

function methodList(response, kind) {
  if (!response || typeof response.type !== 'string' || !response.type.trim() ||
      response.type.length > 512 || !Array.isArray(response.methods) ||
      response.methods.length > 250) throw Error('The Java engine returned an invalid method list.');
  const seen = new Set();
  const methods = [];
  for (const method of response.methods) {
    if (!method || typeof method.bindingKey !== 'string' || method.bindingKey.length > 2048 ||
        !method.bindingKey || typeof method.name !== 'string' || !/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(method.name) ||
        !Array.isArray(method.parameters) || method.parameters.length > 32 ||
        method.parameters.some(value => typeof value !== 'string' || value.length > 256) ||
        typeof method.unimplemented !== 'boolean' ||
        typeof method.declaringClass !== 'string' || method.declaringClass.length > 512 ||
        !['interface', 'class'].includes(method.declaringClassType) || seen.has(method.bindingKey)) {
      throw Error('The Java engine returned an invalid method candidate.');
    }
    seen.add(method.bindingKey);
    if (method.unimplemented === (kind === 'implement')) methods.push(method);
  }
  return { type: response.type, methods };
}

function singleSourceEdit(edit, sourceUri) {
  if (!edit || typeof edit !== 'object' || Object.keys(edit.changeAnnotations || {}).length ||
      edit.changes && edit.documentChanges) {
    throw Error('The Java engine did not return a plain source edit.');
  }
  const changes = [];
  if (edit.changes && typeof edit.changes === 'object') {
    for (const [uri, entries] of Object.entries(edit.changes)) {
      if (!sameSourceUri(uri, sourceUri)) throw Error('Generated methods may only change the current Java file.');
      changes.push(...(Array.isArray(entries) ? entries : []));
    }
  }
  if (edit.documentChanges !== undefined) {
    if (!Array.isArray(edit.documentChanges)) throw Error('Invalid Java method edit.');
    for (const entry of edit.documentChanges) {
      if (!sameSourceUri(entry?.textDocument?.uri, sourceUri) || !Array.isArray(entry.edits)) {
        throw Error('Generated methods may only change the current Java file.');
      }
      changes.push(...entry.edits);
    }
  }
  if (!changes.length || changes.length > 64 ||
      changes.reduce((bytes, entry) => bytes +
        (typeof entry?.newText === 'string' ? Buffer.byteLength(entry.newText) : 0), 0) > 512 * 1024 ||
      changes.some(entry => !entry?.range || typeof entry.newText !== 'string' ||
        Buffer.byteLength(entry.newText) > 512 * 1024 || entry.annotationId)) {
    throw Error('The Java engine returned no usable bounded method edit.');
  }
  return edit;
}

function registerJavaImplementOverride(context, vscode, { java }) {
  let disposed = false;
  function trusted(token) {
    if (disposed || !vscode.workspace.isTrusted) throw Error('Trust the workspace before generating Java methods.');
    if (token?.isCancellationRequested) throw Error('Java method generation cancelled.');
  }
  function snapshot(document) {
    const uri = document?.uri;
    if (document?.languageId !== 'java' || uri?.scheme !== 'file' || uri.authority || uri.query || uri.fragment ||
        !vscode.workspace.getWorkspaceFolder(uri)) {
      throw Error('Open a local Java source file in the workspace.');
    }
    const file = uri.fsPath;
    const stat = fs.lstatSync(file);
    if (stat.isSymbolicLink() || !stat.isFile() || stat.size > 512 * 1024 ||
        path.relative(file, fs.realpathSync(file))) throw Error('Select a bounded physical Java source path.');
    const text = document.getText(), version = document.version, dirty = document.isDirty,
      diskHash = hash(fs.readFileSync(file));
    if (Buffer.byteLength(text) > 512 * 1024) throw Error('Java source must be below 512 KiB.');
    return {
      verify(token) {
        trusted(token);
        if (document.isClosed || document.isDirty !== dirty || document.version !== version || document.getText() !== text ||
            !vscode.workspace.getWorkspaceFolder(uri) || path.relative(file, fs.realpathSync(file)) ||
            hash(fs.readFileSync(file)) !== diskHash) {
          throw Error('The Java source changed during method generation. Start again.');
        }
      }
    };
  }
  async function request(method, params, token) {
    trusted(token);
    return java.requestOverrideMethods(method, params, token);
  }
  async function run(kind) {
    // The desktop build has a window for it.
    if (java.refactoringWindows) return java.refactoringWindows.run(kind);
    trusted();
    const editor = vscode.window.activeTextEditor;
    if (!editor || !editor.selection || !editor.document) throw Error('Open a Java class or interface.');
    const { document } = editor, before = snapshot(document);
    const position = editor.selection.active;
    const context = { textDocument: { uri: document.uri.toString() },
      range: { start: position, end: position }, context: { diagnostics: [] } };
    const listed = methodList(await vscode.window.withProgress({
      location: vscode.ProgressLocation.Notification, title: 'Find Java methods', cancellable: true
    }, (_progress, token) => request('java/listOverridableMethods', context, token)), kind);
    before.verify();
    if (!listed.methods.length) {
      await vscode.window.showInformationMessage(kind === 'implement' ?
        'No inherited abstract or interface methods are available here.' :
        'No inherited concrete methods are available here.');
      return { state: 'empty' };
    }
    const chosen = await vscode.window.showQuickPick(listed.methods.map(method => ({
      label: `${method.name}(${method.parameters.join(', ')})`,
      description: method.declaringClass,
      detail: method.declaringClassType === 'interface' ? 'Interface' : 'Superclass',
      method,
      picked: kind === 'implement'
    })), { title: `${kind === 'implement' ? 'Implement' : 'Override'} Methods · ${listed.type}`,
      canPickMany: true, placeHolder: 'Select methods to generate' });
    if (!chosen?.length) return { state: 'cancelled' };
    before.verify();
    const selected = chosen.map(item => item.method);
    const keys = new Set(selected.map(item => item?.bindingKey));
    if (keys.size !== selected.length || selected.some(item => !listed.methods.includes(item))) {
      throw Error('The selected Java methods do not match the current class.');
    }
    async function validate(token) {
      before.verify(token);
      const fresh = methodList(await request('java/listOverridableMethods', context, token), kind);
      if (fresh.type !== listed.type || selected.some(item => !fresh.methods.some(value => value.bindingKey === item.bindingKey))) {
        throw Error('Inherited Java methods changed during review. Start again.');
      }
      before.verify(token);
    }
    await validate();
    const edit = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification,
      title: kind === 'implement' ? 'Implement Java methods' : 'Override Java methods', cancellable: true
    }, (_progress, token) => request('java/addOverridableMethods', {
      context, overridableMethods: selected
    }, token));
    before.verify();
    const plan = await java.refactoring.previewWorkspaceEdit(singleSourceEdit(edit, document.uri.toString()), {
      title: `${kind === 'implement' ? 'Implement' : 'Override'} Methods · ${listed.type}`,
      kind: `refactor.generate.java.${kind}`, anchorDocument: document,
      validate, preApply: token => before.verify(token)
    });
    return java.refactoring.review(plan);
  }
  const registrations = Object.entries(COMMANDS).map(([kind, command]) =>
    vscode.commands.registerCommand(command, async () => {
      try { return await run(kind); }
      catch (error) {
        if (!disposed) await vscode.window.showErrorMessage('Rocketbrain Java: ' + error.message);
        return null;
      }
    }));
  return { run, dispose() { disposed = true; for (const item of registrations) item.dispose(); } };
}

module.exports = { registerJavaImplementOverride, COMMANDS, methodList, singleSourceEdit };
