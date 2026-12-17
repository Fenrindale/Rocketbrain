'use strict';

const { classAt } = require('./class-members');

// What goes to the Java engine when it is asked for the actions of Alt+Enter, and which of its answers are used.

const ENGINE_JAVADOC = /^Add Javadoc (?:for '|comment$)/u;
/** What the live inspector offers by the same name or in its own way (runtime/java-inspections/DeclarationIntentions.java). Of two actions with one name the editor keeps the first, which would be the engine's. */
const OWN = /^(?:Assign parameter to field '|Change type of ')/u;

/** The indentation of Java in a file: what its editor found, else what the settings say. */
function indentationOf(vscode, uri) {
  const address = uri && String(vscode.Uri.parse(uri)), shown = address && (vscode.window.visibleTextEditors ?? []).find(editor => editor.document.uri.toString() === address)?.options;
  const stored = vscode.workspace.getConfiguration('editor', { languageId: 'java', ...address ? { uri: vscode.Uri.parse(uri) } : {} }), number = name => Number(shown?.[name]) || Number(stored.get(name)) || undefined;
  const tabSize = number('tabSize') ?? 4, insertSpaces = (shown?.insertSpaces ?? stored.get('insertSpaces')) !== false;
  return { insertSpaces, tabSize: insertSpaces ? number('indentSize') ?? tabSize : tabSize };
}

/** Before it writes code the engine asks for the two settings that VS Code's Java extension keeps; without an answer it indents with tabs. */
async function answerConfiguration(vscode, params, token, next) {
  const answer = await next(params, token); if (!Array.isArray(answer)) return answer;
  return answer.map((value, index) => {
    const { section, scopeUri } = params.items[index] ?? {}, name = /^java\.format\.(insertSpaces|tabSize)$/u.exec(section ?? '')?.[1];
    return name && (value === undefined || value === null) ? indentationOf(vscode, scopeUri)[name] : value;
  });
}

/** The problems the engine should find fixes for: what the live inspections found has its fixes there (src/inspections/java-live.js). */
function askedContext(inspections, document, context) {
  if (!inspections?.stands || !context.diagnostics.some(item => inspections.stands(document, item))) return context;
  return { diagnostics: context.diagnostics.filter(item => !inspections.stands(document, item)), only: context.only, triggerKind: context.triggerKind };
}

/** Rocketbrain offers a Javadoc comment itself where a type or a method is declared (javadoc-vscode.js); the engine offers one everywhere below it as well. Fields have only the engine's. */
function offeredActions(document, range, answer) {
  const actions = answer?.filter(action => !OWN.test(action.title) || /^quickfix\b/u.test(action.kind?.value ?? ''));
  if (!actions?.some(action => ENGINE_JAVADOC.test(action.title))) return actions;
  const offset = document.offsetAt(range.start), isField = classAt(document.getText(), offset)?.members.some(item => item.kind === 'field' && item.start <= offset && offset <= item.stop);
  return isField ? actions : actions.filter(action => !ENGINE_JAVADOC.test(action.title));
}

module.exports = { answerConfiguration, askedContext, indentationOf, offeredActions };
