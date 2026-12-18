'use strict';

// The auto-import hint of IntelliJ IDEA 2026.3 (docs/desktop-03420-import-hint.md): the classes a name the Java engine cannot resolve
// may come from, and the import of the chosen one. The workbench draws the hint and the Class to Import list
// (desktop/workbench/rocketbrainImportHint.ts); the candidates are the engine's own Import quick fixes.

const { placeNames } = require('./quick-definition-vscode');

const UNDEFINED_TYPE = '16777218';
const candidatesId = 'rocketbrain.java.importHint.candidates', applyId = 'rocketbrain.java.importHint.apply', placesId = 'rocketbrain.java.importHint.places';
const changedId = 'rocketbrain.desktop.importHint.refresh';
// Packages of the JDK's own inside, which a project does not import.
const internal = /^(?:sun|com\.sun|jdk)\./u;
const identifier = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;
const qualified = value => typeof value === 'string' && value.length < 1024 && value.split('.').length > 1 && value.split('.').every(part => identifier.test(part));
const importTitle = /^Import ['‘]([^'’]+)['’] \(([^)]+)\)$/u;
const notResolved = /^(\S+) cannot be resolved to a type$/u;

/** The order of the candidates: the file's own package, java.lang, java.util, the other java packages, javax, then the rest; by name within. */
function rankCandidates(names, ownPackage = '') {
  const group = name => {
    const at = name.slice(0, name.lastIndexOf('.'));
    if (at === ownPackage) return 0;
    if (at === 'java.lang') return 1;
    if (at === 'java.util') return 2;
    if (at.startsWith('java.')) return 3;
    if (at.startsWith('javax.')) return 4;
    return 5;
  };
  return [...names].sort((a, b) => group(a) - group(b) || (a < b ? -1 : a > b ? 1 : 0));
}

/** The qualified names the Import quick fixes offer for the name, without the JDK's inside. */
function importCandidates(actions, name, ownPackage) {
  const found = new Set();
  for (const action of (Array.isArray(actions) ? actions : []).slice(0, 200)) {
    const match = importTitle.exec(typeof action?.title === 'string' ? action.title : '');
    if (!match || match[1] !== name || action.disabled) continue;
    const fqn = match[2] + '.' + name;
    if (qualified(fqn) && !internal.test(fqn)) found.add(fqn);
  }
  return rankCandidates(found, ownPackage);
}

function packageOf(text) {
  const match = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*package\s+([\p{L}\p{N}_$.\s]+?)\s*;/u.exec(text);
  return match ? match[1].replace(/\s+/gu, '') : '';
}

function registerImportHint(vscode, { java, most = 8 } = {}) {
  const cache = new Map();
  let disposed = false;
  const code = diagnostic => String(diagnostic.code?.value ?? diagnostic.code);
  // The engine's "cannot be resolved to a type" problems whose words still stand where it found them.
  const unresolved = (document, lines) => vscode.languages.getDiagnostics(document.uri).filter(diagnostic => {
    const { start, end } = diagnostic.range;
    if (diagnostic.source !== 'Java' || diagnostic.severity !== vscode.DiagnosticSeverity.Error || code(diagnostic) !== UNDEFINED_TYPE || start.line !== end.line) return false;
    if (lines && (start.line < lines[0] || start.line > lines[1])) return false;
    return notResolved.exec(String(diagnostic.message))?.[1] === document.getText(diagnostic.range);
  });
  const actionsAt = (uri, range, resolve) => vscode.commands.executeCommand('vscode.executeCodeActionProvider', uri, range,
    vscode.CodeActionKind.QuickFix.value, ...resolve ? [resolve] : []);
  async function document(value) {
    if (typeof value !== 'string') return undefined;
    const uri = vscode.Uri.parse(value), open = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri.toString());
    const found = open ?? (uri.scheme === 'file' ? await vscode.workspace.openTextDocument(uri) : undefined);
    return found?.languageId === 'java' && !found.isClosed ? found : undefined;
  }

  // { uri, lines: [first, last], caret } → { version, items }: the unresolved names on those lines that something can be imported for,
  // with the candidates in order. Only the ones nearest the caret line are asked about.
  async function candidates(request) {
    const opened = await document(request?.uri);
    if (!opened) return { version: -1, items: [] };
    const lines = Array.isArray(request.lines) && request.lines.length === 2 ? request.lines.map(Number) : undefined, caret = Number(request.caret) || 0;
    const version = opened.version, ownPackage = packageOf(opened.getText()), items = [];
    const near = unresolved(opened, lines).sort((a, b) => Math.abs(a.range.start.line - caret) - Math.abs(b.range.start.line - caret) ||
      a.range.start.line - b.range.start.line || a.range.start.character - b.range.start.character).slice(0, most);
    for (const diagnostic of near) {
      const { start, end } = diagnostic.range, name = opened.getText(diagnostic.range);
      if (!identifier.test(name)) continue;
      const key = `${opened.uri}@${version}:${start.line}:${start.character}:${end.character}`;
      let found = cache.get(key);
      if (!found) {
        found = importCandidates(await actionsAt(opened.uri, diagnostic.range), name, ownPackage);
        if (opened.version !== version || disposed) return { version: -1, items: [] };
        cache.set(key, found);
        if (cache.size > 200) cache.delete(cache.keys().next().value);
      }
      if (found.length) items.push({ line: start.line, character: start.character, end: end.character, name, candidates: found });
    }
    return { version, items: items.sort((a, b) => a.line - b.line || a.character - b.character) };
  }

  // { uri, names } → for each qualified name the module, the JDK or the library it comes from, as in Choose Implementation.
  async function places(request) {
    const opened = await document(request?.uri), names = Array.isArray(request?.names) ? request.names.filter(qualified).slice(0, 50) : [];
    if (!opened || !names.length) return [];
    const where = await placeNames(vscode, java ?? {}), found = new Map();
    for (const simple of new Set(names.map(name => name.slice(name.lastIndexOf('.') + 1)))) {
      const symbols = await Promise.resolve(vscode.commands.executeCommand('vscode.executeWorkspaceSymbolProvider', simple)).catch(() => undefined);
      for (const symbol of Array.isArray(symbols) ? symbols : []) {
        const fqn = `${symbol.containerName}.${symbol.name}`;
        if (symbol.name === simple && names.includes(fqn) && !found.has(fqn) && symbol.location?.uri) found.set(fqn, where(symbol.location.uri, opened.uri));
      }
    }
    return names.map(name => found.get(name) ?? { where: '', isLibrary: false });
  }

  // { uri, line, character, end, fqn } → whether the import was added.
  async function apply(request) {
    const opened = await document(request?.uri);
    if (!opened || !qualified(request.fqn) || internal.test(request.fqn)) return false;
    const range = new vscode.Range(Number(request.line), Number(request.character), Number(request.line), Number(request.end));
    const name = opened.getText(range), at = request.fqn.lastIndexOf('.');
    if (request.fqn.slice(at + 1) !== name || !unresolved(opened).some(item => item.range.isEqual(range))) return false;
    const owner = request.fqn.slice(0, at), wanted = item => {
      const match = importTitle.exec(typeof item?.title === 'string' ? item.title : '');
      return match?.[1] === name && match[2] === owner && !item.disabled;
    };
    // Only the actions up to the import are worked out, not the many "Change to" ones after it.
    const listed = await actionsAt(opened.uri, range), index = Array.isArray(listed) ? listed.findIndex(wanted) : -1;
    if (index < 0) return false;
    const actions = await actionsAt(opened.uri, range, index + 1), action = (Array.isArray(actions) ? actions : []).find(wanted);
    if (!action || !action.edit && !action.command) return false;
    if (action.edit && !await vscode.workspace.applyEdit(action.edit)) return false;
    if (action.command) await vscode.commands.executeCommand(action.command.command, ...action.command.arguments ?? []);
    return true;
  }

  // The workbench asks again once the engine has looked at a changed Java file.
  const changed = vscode.languages.onDidChangeDiagnostics(event => {
    const shown = new Set(vscode.window.visibleTextEditors.filter(editor => editor.document.languageId === 'java').map(editor => editor.document.uri.toString()));
    for (const uri of event.uris) if (shown.has(uri.toString())) void Promise.resolve(vscode.commands.executeCommand(changedId, uri.toString())).catch(() => undefined);
  });
  const subscriptions = [changed, vscode.commands.registerCommand(candidatesId, candidates), vscode.commands.registerCommand(applyId, apply),
    vscode.commands.registerCommand(placesId, places)];
  return { candidates, apply, places, dispose: () => { disposed = true; for (const item of subscriptions) item.dispose(); cache.clear(); } };
}

module.exports = { applyId, candidatesId, changedId, importCandidates, packageOf, placesId, rankCandidates, registerImportHint };
