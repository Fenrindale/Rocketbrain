'use strict';

// The signs that bring the one that closes them, as IntelliJ IDEA and DataGrip 2026.3 have them (docs/desktop-04860-smart-keys.md). A brace
// of Java is closed by Enter, and so is a comment (desktop/workbench/rocketbrainSmartKeys.ts); in a string and in a comment every sign
// stays alone.
function typedPairs({ Comment = 1, String: Text = 2 } = {}) {
  const pair = (open, close = open) => ({ open, close, notIn: [Text, Comment] }), brackets = [pair('(', ')'), pair('[', ']')];
  return {
    java: [...brackets, pair('"'), pair("'")],
    sql: [...brackets, pair('{', '}'), pair('"'), pair("'"), pair('`')]
  };
}
const registerTypedPairs = vscode => Object.entries(typedPairs(vscode.SyntaxTokenType)).map(([language, autoClosingPairs]) => vscode.languages.setLanguageConfiguration(language, { autoClosingPairs }));

module.exports = { registerTypedPairs, typedPairs };
