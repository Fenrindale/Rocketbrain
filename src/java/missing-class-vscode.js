'use strict';

// The quick fixes of a class that the Java engine doesn't know (docs/desktop-05770-build-files.md): Add dependency on module, Add to classpath and
// Add Maven dependency. The build file or the module file is written, the import is added, and the module is read again.

const { codeStyleOf } = require('./code-style-vscode');
const { BUILD_FILE, gradleDependencyEdit, pomDependencyEdit } = require('./build-file-edits');
const { kindOf } = require('./import-hint-vscode');
const { importEdits } = require('./import-layout');
const { createMissingClass, importedAs } = require('./missing-class');
const { reloadModule } = require('./module-reload');
const { writeAll } = require('./project-structure-modules');
const path = require('node:path');

const ADD = 'rocketbrain.java.addDependencyForClass', CHOOSE = 'rocketbrain.desktop.refactoring.choose';
const UNDEFINED_TYPE = '16777218', NOT_FOUND = '268435846';
const NAME = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;
const KEPT = 40;

/** patience: how long Alt+Enter waits for the JAR files, and how long the bulb does, in ms. */
function registerMissingClass(vscode, { java, build, output, patience = [2500, 200], keeps = 15_000, clock = Date.now }) {
  const { workspace, languages, commands, window } = vscode, known = new Map(), subscriptions = []; let disposed = false, isBusy = false;
  const missing = createMissingClass({ java, roots: build.roots, read: build.read, filesNamed: build.filesNamed, classes: build.classes, model: file => build.effective(file) });

  /** The class that a problem of the engine is about: { name, wanted }, with the whole name behind an import. */
  function classAt(document, diagnostic) {
    if (diagnostic.source !== 'Java' || diagnostic.severity !== vscode.DiagnosticSeverity.Error || diagnostic.range.start.line !== diagnostic.range.end.line) return undefined;
    const code = String(diagnostic.code?.value ?? diagnostic.code), { start, end } = diagnostic.range, line = document.lineAt(start.line).text;
    if (code === NOT_FOUND) {
      const [, isStatic, whole, star] = /^\s*import\s+(static\s+)?([\p{L}\p{N}_$.]+?)(\.\*)?\s*;/u.exec(line) ?? []; if (!whole || star && !isStatic) return undefined;
      const wanted = isStatic && !star ? whole.slice(0, whole.lastIndexOf('.')) : whole, name = wanted.slice(wanted.lastIndexOf('.') + 1); return NAME.test(name) && wanted !== name ? { name, wanted } : undefined;
    }
    const name = document.getText(diagnostic.range), isType = code === UNDEFINED_TYPE;
    return NAME.test(name) && kindOf(code, String(diagnostic.message), name, isType ? '' : line.slice(0, start.character), isType ? '' : line.slice(end.character)) === 'class' ? { name, wanted: importedAs(document.getText(), name) } : undefined;
  }
  /** The fixes of a class, kept for a moment: the bulb asks again with every step of the caret. */
  function fixesFor(document, { name, wanted }) {
    const file = document.uri.fsPath, key = `${file}\n${wanted ?? name}`, old = known.get(key); if (old && clock() - old.at < keeps) return old;
    const own = { at: clock(), found: undefined }; own.work = missing.fixes({ file, text: document.getText(), name, wanted }).then(found => { own.found = found; }, error => { own.found = []; output?.appendLine(`Quick fixes for ${name}: ${error.message}`); });
    known.delete(key); known.set(key, own); if (known.size > KEPT) known.delete(known.keys().next().value); return own;
  }
  const provider = { async provideCodeActions(document, range, context, token) {
    if (disposed || !workspace.isTrusted) return [];
    const actions = [], seen = new Set(), wait = patience[context.triggerKind === (vscode.CodeActionTriggerKind?.Invoke ?? 1) ? 0 : 1];
    for (const diagnostic of context.diagnostics.slice(0, 20)) {
      const asked = classAt(document, diagnostic); if (!asked || seen.has(asked.name)) continue; seen.add(asked.name);
      const kept = fixesFor(document, asked); let timer; if (!kept.found) await Promise.race([kept.work, new Promise(resolve => { timer = setTimeout(resolve, wait); })]); clearTimeout(timer); if (token?.isCancellationRequested) return [];
      let search; try { search = missing.searchFix(document.uri.fsPath); } catch { /* A project that goes away meanwhile has none. */ }
      for (const fix of [...kept.found ?? [], ...search ? [search] : []]) {
        const action = new vscode.CodeAction(fix.label, vscode.CodeActionKind.QuickFix); action.diagnostics = [diagnostic];
        action.command = { title: fix.label, command: ADD, arguments: [{ uri: document.uri.toString(), ...asked, id: fix.id }] }; actions.push(action);
      }
    }
    return actions;
  } };

  /** The build file as the editor has it; what is written there is one step of undo, and the file is saved. */
  async function writeBuildFile({ file, dependency, configuration }) {
    const uri = vscode.Uri.file(file), name = path.basename(file); if (!BUILD_FILE.test(name)) throw Error('This file is no build file.');
    const document = await workspace.openTextDocument(uri), text = document.getText(), change = configuration ? gradleDependencyEdit(text, dependency, configuration, /\.kts$/iu.test(name)) : pomDependencyEdit(text, dependency);
    if (!change) throw Error(`${name} names this dependency already, or it can't be read. Nothing was changed.`);
    const edit = new vscode.WorkspaceEdit(); edit.replace(uri, new vscode.Range(document.positionAt(change.start), document.positionAt(change.end)), change.text);
    if (!await workspace.applyEdit(edit)) throw Error(`${name} could not be written.`);
    if (!await document.save()) throw Error(`${name} was changed, but it could not be saved.`);
  }
  async function addImport(document, name) {
    const text = document.getText(), edits = name.includes('.') ? importEdits(text, [{ name, isStatic: false }], codeStyleOf(vscode, document)) : []; if (!edits.length) return;
    const edit = new vscode.WorkspaceEdit(); for (const { start, end, text: words } of edits) edit.replace(document.uri, new vscode.Range(document.positionAt(start), document.positionAt(end)), words); await workspace.applyEdit(edit);
  }
  async function add({ uri, name, wanted, id }) {
    if (!workspace.isTrusted) throw Error('Trust this project before changing its files.');
    const document = workspace.textDocuments.find(item => item.uri.toString() === uri && !item.isClosed) ?? await workspace.openTextDocument(vscode.Uri.parse(uri)), file = document.uri.fsPath;
    const search = missing.searchFix(file), fix = id === 'search' ? search : (await missing.fixes({ file, text: document.getText(), name, wanted })).find(item => item.id === id); if (!fix) throw Error('The project changed in the meantime. Press Alt+Enter again.');
    let chosen, names = fix.names;
    if (id === 'search') {
      chosen = await build.window.choose({ title: fix.own.kind === 'maven' ? 'Maven Artifact Search' : 'Gradle Artifact Search', kind: 'class', text: wanted ?? name, from: fix.own.kind }); if (!chosen) return false;
      names = chosen.name && chosen.name.slice(chosen.name.lastIndexOf('.') + 1) === name ? [chosen.name] : [];
      const { group, artifact, version } = chosen; chosen = { group, artifact, version };
    }
    if (names.length > 1) { const row = await commands.executeCommand(CHOOSE, { title: 'Class to Import', plain: true, rows: names.map(label => ({ label })) }); if (names[row] === undefined) return false; names = [names[row]]; }
    const change = await missing.changeOf(fix, chosen), { own } = fix;
    if (change.writes) { if (!change.writes.length) throw Error('The module has this dependency already.'); writeAll(change.writes); for (const written of change.writes) output?.appendLine(`Quick fix: wrote ${written.file}.`); } else await writeBuildFile(change);
    known.clear(); if (names.length) await addImport(document, names[0]);
    // The file is written. When the engine can't read it now, it does so with the next reload.
    try { if (change.writes) { await java.moduleClasspaths?.sync(); await java.workbench?.refresh?.(); } else await reloadModule(vscode, java, own.project, `Reload ${own.name}`); }
    catch (error) { void window.showWarningMessage(`The dependency is written, but ${own.name} was not loaded again: ${error.message}`); }
    build.forget(); return true;
  }
  subscriptions.push(languages.registerCodeActionsProvider({ scheme: 'file', language: 'java' }, provider, { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }),
    commands.registerCommand(ADD, async request => {
      if (isBusy) return false; isBusy = true;
      try { return await add(request); } catch (error) { if (!disposed) void window.showErrorMessage(error.message); return false; } finally { isBusy = false; }
    }), java.workbench?.onDidChange?.(() => known.clear()));
  return { provider, dispose() { if (disposed) return; disposed = true; known.clear(); for (const item of subscriptions.splice(0)) item?.dispose?.(); } };
}

module.exports = { ADD, registerMissingClass };
