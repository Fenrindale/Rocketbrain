'use strict';

// Quick Definition (Ctrl+Shift+I), Quick Type Definition and Show Siblings: the code of what stands at the caret in a window above the
// editor, for a method or a type also the code of what implements it. The workbench draws the window (rocketbrainDefinitionPopup.ts).

const path = require('node:path');
const { calledAt, definitionAt, methodAround, placeOf } = require('./definition-rows');
const { destination, requestLocations } = require('./navigation-symbols');
const { libraryLabel } = require('./project-structure-vscode');
const { offsetAt, pointAt } = require('./usage-target');
const { hearDisk, isSkipped, keepList } = require('../disk-events');

const COMMAND = 'rocketbrain.editor.quickDefinition', TYPE = 'rocketbrain.java.quickTypeDefinition', SIBLINGS = 'rocketbrain.java.showSiblings', SHOW = 'rocketbrain.desktop.definitions.show';
const MOST = 200;
const inside = (folder, file) => { const way = path.relative(folder, file); return way === '' || !way.startsWith('..') && !path.isAbsolute(way); };

// The names are asked for wherever the caret rests while the documentation follows it, and the list of the modules comes from a search of
// the folders. It is kept until something comes or goes where that search looks (src/find-in-files-vscode.js): the place of a build file
// names a module, not what is in it.
const moduleLists = new WeakMap(), NOT_SEARCHED = ['.git', '.gradle', '.idea', 'node_modules', 'build', 'target', 'out', 'bin'];
const askModules = vscode => Promise.resolve(vscode.commands.executeCommand('rocketbrain.project.findModules'));
function keepModules(vscode) {
  const { workspace } = vscode, folders = () => (workspace.workspaceFolders ?? []).map(folder => folder.uri.fsPath);
  const disk = hearDisk(vscode, file => { if (kept.isKept && !isSkipped(folders(), file, NOT_SEARCHED)) kept.forget(); }, { changes: false });
  // No list is no answer: the command may not be there yet.
  const kept = keepList(disk, async () => { const modules = await askModules(vscode); if (!modules) throw Error('The modules are not known yet.'); return modules; });
  const events = [disk, workspace.onDidChangeWorkspaceFolders?.(kept.forget), workspace.onDidChangeConfiguration?.(kept.forget)];
  moduleLists.set(vscode, kept.now);
  return { dispose() { moduleLists.delete(vscode); for (const event of events) event?.dispose(); } };
}

/** For each address the module of the project it belongs to, or the JDK or the library it comes from. */
async function placeNames(vscode, java) {
  const modules = await (moduleLists.get(vscode)?.() ?? askModules(vscode)).catch(() => undefined) ?? [];
  // Only a class of a library or a JDK needs these. The JDKs are looked for on the disk each time.
  let known, sdks; const projectsNow = () => known ??= java.workbench?.getSnapshot?.()?.projects ?? [], sdksNow = () => sdks ??= java.projectSdks?.list?.() ?? [];
  const closest = (list, file) => list.filter(([folder]) => inside(folder, file)).sort((a, b) => b[0].length - a[0].length)[0]?.[1], sdkOf = file => file && sdksNow().find(item => path.relative(item.path, file) === '')?.name;
  return (uri, from) => {
    if (uri.scheme === 'file') return { where: closest(modules.map(item => [item.folder, item.name]), uri.fsPath) ?? vscode.workspace.getWorkspaceFolder?.(uri)?.name ?? '', isLibrary: false };
    const projects = projectsNow(), [archive = ''] = uri.path.slice(1).split('/'), project = from?.scheme === 'file' ? closest(projects.map(item => [item.root, item]), from.fsPath) : projects[0];
    if (!/\.jar$/iu.test(archive)) return { where: `< ${sdkOf(project?.jdk) ?? sdkOf(java.projectSdks?.current?.()) ?? 'JDK'} >`, isLibrary: true };
    const known = [project, ...projects].flatMap(item => item?.libraries ?? []).find(item => item.path && path.basename(item.path).toLowerCase() === archive.toLowerCase()); return { where: known ? libraryLabel(known.path) : archive, isLibrary: true };
  };
}

function registerQuickDefinition(vscode, { java, output } = {}) {
  let disposed = false, asked = 0;
  const execute = (...args) => vscode.commands.executeCommand(...args);
  const open = uri => vscode.workspace.openTextDocument(uri);

  /** A row of the Project view: the class at an offset with what extends it, or a whole file (docs/desktop-04910-project-row-keys.md). */
  async function showRow(uri, offset) {
    const own = ++asked, isStale = () => disposed || own !== asked, document = await open(uri), text = document.getText(), names = await placeNames(vscode, java), seen = new Set();
    const rowAt = async (at, start) => {
      const file = await open(at), code = file.getText(), found = definitionAt(code, start(code)), key = `${file.uri}#${found?.at}`; if (!found || seen.has(key)) return undefined; seen.add(key); const point = pointAt(code, start(code));
      return { found, point, row: { uri: file.uri.toString(), line: found.line, endLine: found.endLine, at: { line: point.line + 1, column: point.character + 1 }, name: found.name, kind: found.kind, ...found.owner ? { owner: found.owner, ownerKind: found.ownerKind, detail: found.place } : {}, ...names(file.uri, uri) } };
    };
    const first = offset === undefined ? undefined : await rowAt(uri, () => offset), rows = [first?.row ?? { uri: uri.toString(), line: 1, endLine: Math.max(1, document.lineCount), at: { line: 1, column: 1 }, name: path.basename(uri.fsPath), kind: 'file', ...names(uri, uri) }];
    if (first?.found.canHaveMore) {
      const params = { textDocument: { uri: uri.toString() }, position: first.point }, answer = await requestLocations(vscode, token => java.navigationLocations('implementation', params, token)).catch(() => undefined);
      for (const place of [answer ?? []].flat().slice(0, MOST).map(item => destination(vscode, item, true)).filter(Boolean)) { if (isStale()) return; const next = await rowAt(place.uri, code => offsetAt(code, place.range.start)).catch(() => undefined); if (next) rows.push(next.row); }
    }
    if (!isStale()) await execute(SHOW, rows, true);
  }

  async function run(kind) {
    const editor = vscode.window.activeTextEditor, document = editor?.document, position = editor?.selection?.active;
    if (disposed || !vscode.workspace.isTrusted || !document || document.isClosed || document.languageId !== 'java' || !position) return { status: 'unavailable' };
    const own = ++asked, version = document.version, uri = document.uri, isStale = () => disposed || own !== asked || document.isClosed || document.version !== version || vscode.window.activeTextEditor !== editor || !editor.selection.active.isEqual(position);
    const params = (at, point) => ({ textDocument: { uri: at.toString() }, position: { line: point.line, character: point.character } });
    const find = async (relation, at, point) => { const found = await requestLocations(vscode, token => java.navigationLocations(relation, params(at, point), token)); return (found === null || found === undefined ? [] : [found].flat()).slice(0, MOST).map(item => destination(vscode, item, true)).filter(Boolean); };
    const seen = new Set(), names = await placeNames(vscode, java);
    // A row of the window. isWhole: the class around a method instead of the method.
    const rowOf = async (place, isWhole = false) => {
      const file = await open(place.uri), text = file.getText(), found = definitionAt(text, offsetAt(text, place.range.start)); if (!found) return undefined;
      const at = isWhole ? found.ownerRange?.at : found.at, line = isWhole ? found.ownerRange?.line : found.line, endLine = isWhole ? found.ownerRange?.endLine : found.endLine; if (at === undefined) return undefined;
      const key = `${file.uri}#${at}`; if (seen.has(key)) return undefined; seen.add(key); const point = isWhole ? pointAt(text, at) : place.range.start;
      return { found, place, row: { uri: file.uri.toString(), line, endLine, at: { line: point.line + 1, column: point.character + 1 }, name: isWhole ? found.owner : found.name, kind: isWhole ? found.ownerKind : found.kind, ...found.owner ? { owner: found.owner, ownerKind: found.ownerKind, detail: found.place } : {}, ...names(file.uri, uri) } };
    };
    const below = async (place, isWhole, rows) => { for (const other of await find('implementation', place.uri, place.range.start)) { const next = await rowOf(other, isWhole).catch(() => undefined); if (next) rows.push(next.row); if (isStale()) return; } };
    try {
      const rows = [];
      if (kind === 'siblings') {
        const text = document.getText(), around = methodAround(text, document.offsetAt(position)), at = around === undefined ? undefined : pointAt(text, around); if (!at) return { status: 'no-definition' };
        let top; for (let step = 0, next = { uri, range: { start: at } }; step < 20; step++) { [next] = await find('super', next.uri, next.range.start); if (!next || isStale()) break; top = next; }
        // The first declaration is not one of them, and a method that overrides nothing has none.
        if (top) await below(top, true, rows);
      } else {
        const [place] = await find(kind === 'type' ? 'type' : 'declaration', uri, position); if (isStale()) return { status: 'stale' };
        if (place && kind !== 'type' && !place.local && !place.range.start.line && !place.range.start.character) {
          const text = (await open(place.uri)).getText(), called = calledAt(document.getText(), document.offsetAt(position)), at = called && placeOf(text, called); if (at !== undefined) place.range = { start: pointAt(text, at), end: pointAt(text, at) };
        }
        const first = place && await rowOf(place); if (!first) return { status: 'no-definition' };
        rows.push(first.row); if (kind !== 'type' && first.found.canHaveMore) await below(place, false, rows);
      }
      if (isStale()) return { status: 'stale' }; if (!rows.length) return { status: 'no-definition' };
      // Outside Rocketbrain's own window the editor's own view does it.
      try { await execute(SHOW, rows); } catch (error) { if (!/not found/iu.test(String(error?.message)) || kind === 'siblings') throw error; await execute(kind === 'type' ? 'editor.action.peekTypeDefinition' : 'editor.action.peekDefinition'); }
      return { status: 'shown', definitionCount: rows.length };
    } catch (error) {
      output?.appendLine?.(`Quick Definition: ${error instanceof Error ? error.message : String(error)}`);
      if (!disposed) void vscode.window.showErrorMessage('Quick Definition: ' + (error instanceof Error ? error.message : String(error)));
      return { status: 'error' };
    }
  }
  const modules = keepModules(vscode), commands = [[COMMAND, 'definition'], [TYPE, 'type'], [SIBLINGS, 'siblings']].map(([id, kind]) => vscode.commands.registerCommand(id, () => run(kind)));
  return { showRow, dispose() { disposed = true; modules.dispose(); for (const command of commands) command.dispose(); } };
}

module.exports = { COMMAND, SHOW, SIBLINGS, TYPE, placeNames, registerQuickDefinition };
