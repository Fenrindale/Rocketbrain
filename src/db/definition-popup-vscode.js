'use strict';

// The definition popup for objects of a data source (docs/desktop-04920-explorer-row-keys.md): the statement is a read-only document of this
// scheme, and F4 in the popup runs what the caller gave for opening the object itself.

const SCHEME = 'rocketbrain-db-definition', OPEN = 'rocketbrain.db.definition.open', SHOW = 'rocketbrain.desktop.definitions.show', KEPT = 20;
const ICONS = { source: 'database', schema: 'symbol-namespace', table: 'table', view: 'eye', procedure: 'symbol-method', function: 'symbol-function', column: 'symbol-field', key: 'key', foreignKey: 'references', index: 'list-ordered', check: 'check', trigger: 'zap' };

function registerDefinitionPopup(vscode) {
  const kept = new Map(); let count = 0;
  const drops = [vscode.workspace.registerTextDocumentContentProvider(SCHEME, { provideTextDocumentContent: uri => kept.get(uri.toString())?.text ?? '' }),
    vscode.commands.registerCommand(OPEN, uri => kept.get(uri)?.open?.())];
  return {
    /** Below the word at the caret, or below the chosen row of a tree. */
    async show({ source, name, kind, text, open }, isRow = false) {
      const path = '/' + [source, name].filter(part => part !== undefined && part !== '').map(part => String(part).replace(/[\\/]/gu, '_')).join('/') + '.sql', key = vscode.Uri.from({ scheme: SCHEME, path, query: String(++count) }).toString();
      kept.set(key, { text, open }); while (kept.size > KEPT) kept.delete(kept.keys().next().value);
      await vscode.commands.executeCommand(SHOW, [{ uri: key, line: 1, endLine: text.split('\n').length, at: { line: 1, column: 1 }, name: String(name), kind, icon: ICONS[kind] ?? 'file-code', where: '', opens: OPEN }], isRow);
    },
    dispose() { for (const drop of drops) drop.dispose(); kept.clear(); }
  };
}

module.exports = { ICONS, OPEN, SCHEME, registerDefinitionPopup };
