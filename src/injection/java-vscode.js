'use strict';

const { javaLanguages, atLiteral, directiveEdit, languages } = require('./java-languages');
const { colors, completions } = require('./fragment-tokens');
const { SECTION, patternsFor, readUserParameters } = require('../db/parameter-patterns');

const command = 'rocketbrain.java.injectLanguage';
const palette = {
  keyword: ['#8b3582', '#d9976d'], name: ['#164e77', '#a7cdec'], property: ['#164e77', '#90cafa'],
  comment: ['#687457', '#92998d'], string: ['#177041', '#91bc83'], number: ['#215bb0', '#89b5ef'],
  operator: ['#854023', '#e0a86b'], escape: ['#7841a1', '#daa1fb'], parameter: ['#7841a1', '#daa1fb']
};

function registerJavaLanguages(vscode, { embeddedLanguage, catalogSnapshot }) {
  const selector = { language: 'java', scheme: 'file' }, kind = vscode.CodeActionKind.RefactorRewrite;
  const { workspace, window } = vscode, pending = new Map(), cached = new WeakMap(), painted = new WeakSet();
  const looks = new Map(Object.entries(palette).map(([key, [light, dark]]) => [key, window.createTextEditorDecorationType({
    light: { color: light }, dark: { color: dark }, rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed
  })]));
  let closed = false;
  const valid = doc => !closed && workspace.isTrusted && doc && !doc.isClosed && doc.uri.scheme === 'file' &&
    doc.languageId === 'java' && workspace.getWorkspaceFolder(doc.uri)?.uri.scheme === 'file';
  const range = (doc, span) => new vscode.Range(doc.positionAt(span.start), doc.positionAt(span.end));
  function fragments(doc) {
    if (!valid(doc)) return [];
    const prior = cached.get(doc);
    if (prior?.version === doc.version) return prior.found;
    const found = javaLanguages(doc.getText());
    cached.set(doc, { version: doc.version, found });
    return found;
  }
  function draw(editor) {
    clearTimeout(pending.get(editor));
    pending.delete(editor);
    if (closed || !window.visibleTextEditors.includes(editor)) return;
    const doc = editor.document, byKind = new Map();
    let count = 0;
    for (const fragment of fragments(doc)) {
      if (!fragment.language) continue;
      for (const span of colors(fragment, undefined, patterns)) {
        if (!byKind.has(span.kind)) byKind.set(span.kind, []);
        byKind.get(span.kind).push(range(doc, span));
        if (++count >= 5000) break;
      }
      if (count >= 5000) break;
    }
    if (!count && !painted.has(editor)) return;
    for (const [key, style] of looks) editor.setDecorations(style, byKind.get(key) ?? []);
    if (count) painted.add(editor); else painted.delete(editor);
  }
  // Settings > Database > Query Execution > User Parameters: the patterns for the literals of Java.
  let patterns;
  const readPatterns = () => { const section = workspace.getConfiguration?.(SECTION); patterns = patternsFor(readUserParameters(key => section?.get(key)), { place: 'literals', language: 'java' }); };
  readPatterns();
  const drawVisible = () => window.visibleTextEditors.forEach(draw);
  function changed({ document, contentChanges }) {
    if (!contentChanges.length || document.languageId !== 'java') return;
    for (const editor of window.visibleTextEditors) if (editor.document === document) {
      clearTimeout(pending.get(editor));
      const timer = setTimeout(() => draw(editor), 100);
      timer.unref?.();
      pending.set(editor, timer);
    }
  }
  const actions = { provideCodeActions(doc, selection, context, token) {
    if (!selection.isEmpty || token.isCancellationRequested || context.only && !context.only.contains(kind)) return [];
    const offset = doc.offsetAt(selection.start), fragment = atLiteral(fragments(doc), offset);
    if (!fragment) return [];
    const action = (title, operation) => {
      const item = new vscode.CodeAction(title, kind);
      item.command = { command, title, arguments: [{ uri: doc.uri.toString(), version: doc.version, offset, operation }] };
      return item;
    };
    if (!fragment.language) return [action('Inject language or reference', 'inject')];
    const name = languages.find(row => row.language === fragment.language).id;
    return [
      ...fragment.literals.length === 1 ? [action(`Edit ${name} Fragment`, 'edit')] : [],
      ...fragment.line?.explicit ? [action('Uninject language or reference', 'remove')] : []
    ];
  } };
  async function run(request) {
    const editor = window.activeTextEditor, doc = editor?.document;
    const current = () => valid(doc) && window.activeTextEditor === editor && request?.uri === doc.uri.toString() &&
      request.version === doc.version && editor.selection.isEmpty && doc.offsetAt(editor.selection.active) === request.offset;
    if (!current()) return;
    const fragment = atLiteral(fragments(doc), request.offset);
    if (!fragment) return;
    if (request.operation === 'edit') {
      if (fragment.language && fragment.literals.length === 1) {
        try { await embeddedLanguage.open(doc, editor.selection.active, fragment.language, { javaDraft: true }); }
        catch (error) { if (current()) void window.showErrorMessage(error.message); }
      }
      return;
    }
    let id;
    if (request.operation === 'inject' && !fragment.language) {
      id = await vscode.commands.executeCommand('rocketbrain.desktop.newListPopup', {
        title: 'Inject language or reference', width: 420, caret: true, untitled: true, speedSearch: true,
        rows: languages.map(({ id, label, icon }) => ({ id, label, icon }))
      });
      if (!current() || !id) return;
    } else if (request.operation !== 'remove') return;
    const change = directiveEdit(fragment, id, doc.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n');
    if (change) await editor.edit(builder => builder.replace(range(doc, change), change.text));
  }
  const suggestions = { provideCompletionItems(doc, point, token) {
    if (token.isCancellationRequested || !valid(doc)) return;
    const offset = doc.offsetAt(point), fragment = atLiteral(fragments(doc), offset);
    if (!fragment?.language) return;
    // This is an in-memory snapshot. Completion must not initiate a connection.
    const catalog = fragment.language === 'sql' ? catalogSnapshot?.() : undefined;
    const kinds = { table: 'Struct', column: 'Field', keyword: 'Keyword', alias: 'Reference', value: 'Value' };
    return completions(fragment, offset, catalog).map((entry, i) => {
      const item = new vscode.CompletionItem(entry.label, vscode.CompletionItemKind[kinds[entry.kind]]);
      item.range = range(doc, entry);
      item.insertText = entry.insertText;
      item.detail = entry.detail;
      item.sortText = '0' + String(i).padStart(4, '0');
      if (fragment.language === 'regex') item.filterText = entry.insertText;
      return item;
    });
  } };
  const subscriptions = [...looks.values(), vscode.commands.registerCommand(command, run),
    vscode.languages.registerCodeActionsProvider(selector, actions, { providedCodeActionKinds: [kind] }),
    vscode.languages.registerCompletionItemProvider(selector, suggestions, '.', '\\', ':'),
    window.onDidChangeVisibleTextEditors(drawVisible), workspace.onDidChangeTextDocument(changed),
    workspace.onDidGrantWorkspaceTrust(drawVisible),
    ...workspace.onDidChangeConfiguration ? [workspace.onDidChangeConfiguration(event => { if (event.affectsConfiguration(SECTION)) { readPatterns(); drawVisible(); } })] : []];
  drawVisible();
  return { dispose() {
    closed = true;
    for (const timer of pending.values()) clearTimeout(timer);
    pending.clear();
    subscriptions.forEach(item => item.dispose());
  } };
}

module.exports = { registerJavaLanguages };
