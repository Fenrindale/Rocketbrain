'use strict';

// The signs that bring the one that closes them, as IntelliJ IDEA and DataGrip 2026.3 have them (docs/desktop-04860-smart-keys.md). A brace
// of Java is closed by Enter, and so is a comment (desktop/workbench/rocketbrainSmartKeys.ts); a quote in a comment stays alone.
function typedPairs({ Comment = 1, String: Text = 2 } = {}) {
  const quote = (sign, ...notIn) => ({ open: sign, close: sign, notIn }), brackets = [{ open: '(', close: ')' }, { open: '[', close: ']' }];
  return {
    java: [...brackets, quote('"', Text, Comment), quote("'", Text, Comment)],
    sql: [...brackets, { open: '{', close: '}' }, quote('"', Text, Comment), quote("'", Text, Comment), quote('`', Text, Comment)]
  };
}
const registerTypedPairs = vscode => Object.entries(typedPairs(vscode.SyntaxTokenType)).map(([language, autoClosingPairs]) => vscode.languages.setLanguageConfiguration(language, { autoClosingPairs }));

module.exports = { registerTypedPairs, typedPairs };
