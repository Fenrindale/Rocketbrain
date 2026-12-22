'use strict';

// The lists and questions of the extension in the windows of the desktop app (docs/desktop-04900-lists-and-questions.md). They keep the
// API of the editor, so that every caller stays as it is; where the window cannot be opened, the box of the editor takes over.

const LIST = 'rocketbrain.desktop.askList', TEXT = 'rocketbrain.desktop.askText', CLOSE = 'rocketbrain.desktop.askClose', CHECK = 'rocketbrain.desktop.askText.check';
const ICON = /\$\(([a-z][a-z0-9-]*)(?:~[a-z]+)?\)/giu;
/** The words of a label without the icons in it, and the first of these. */
const readLabel = text => ({ text: String(text ?? '').replace(ICON, '').replace(/ {2,}/gu, ' ').trim(), icon: /^\s*\$\(([a-z][a-z0-9-]*)/iu.exec(String(text ?? ''))?.[1] });

function createAskWindows(vscode, window) {
  const checks = new Map(); let count = 0;
  const registered = vscode.commands.registerCommand(CHECK, async (id, value) => { const check = checks.get(id); if (!check || typeof value !== 'string') return undefined; const found = await check(value); if (!found) return undefined; return typeof found === 'string' ? { message: found, isWrong: true } : { message: String(found.message ?? ''), isWrong: found.severity === undefined || found.severity === vscode.InputBoxValidationSeverity?.Error }; });
  /** Runs a window until it answers or is no longer wanted: { answer }, or { given } by the box of the editor where there is no window. */
  async function asked(command, request, token, failed) {
    if (token?.isCancellationRequested) return {}; const stop = token?.onCancellationRequested?.(() => { void vscode.commands.executeCommand(CLOSE, request.id); });
    try { return { answer: await vscode.commands.executeCommand(command, request) }; } catch (error) { if (/not found/iu.test(error?.message ?? '')) return { given: await failed() }; throw error; } finally { stop?.dispose?.(); }
  }
  async function showQuickPick(given, options = {}, token) {
    const items = await given; if (!Array.isArray(items) || token?.isCancellationRequested) return undefined; const separator = vscode.QuickPickItemKind?.Separator ?? -1;
    const rows = items.map(item => { if (typeof item === 'string') return { label: item }; const { text, icon } = readLabel(item.label); if (item.kind === separator) return { label: text, isSeparator: true }; const id = item.iconPath?.id ?? icon; return { label: text, ...item.description ? { description: readLabel(item.description).text } : {}, ...item.detail ? { detail: readLabel(item.detail).text } : {}, ...id ? { icon: id } : {}, ...item.picked ? { isPicked: true } : {} }; });
    const { answer, given: other } = await asked(LIST, { id: `list${++count}`, title: options.title, hint: options.placeHolder ?? options.prompt, rows, many: options.canPickMany === true, inDescription: options.matchOnDescription === true, inDetail: options.matchOnDetail === true }, token, () => window.showQuickPick(items, options, token));
    if (other !== undefined) return other; if (!Array.isArray(answer)) return undefined; const found = answer.map(at => items[at]).filter(item => item !== undefined); return options.canPickMany ? found : found[0];
  }
  async function showInputBox(options = {}, token) {
    const id = `text${++count}`; if (options.validateInput) checks.set(id, options.validateInput);
    try { const { answer, given } = await asked(TEXT, { id, title: options.title, prompt: options.prompt, hint: options.placeHolder, value: options.value, selection: options.valueSelection, isSecret: options.password === true, isChecked: Boolean(options.validateInput) }, token, () => window.showInputBox(options, token)); return typeof answer === 'string' ? answer : given; } finally { checks.delete(id); }
  }
  return { showQuickPick, showInputBox, dispose: () => registered?.dispose?.() };
}

module.exports = { createAskWindows, readLabel };
