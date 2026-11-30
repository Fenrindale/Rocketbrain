'use strict';

const { lexJava } = require('./spring/java');
const { sourceLayout } = require('./db/sql-analysis');
const { sqlBlockDestination } = require('./db/sql-format-script');

const applySurround = 'rocketbrain.editor.applySurroundIntention';
const placeholder = (text, index = 1) => ({ text, index });
const repeat = index => ({ index });
const javaOpen = new Map([['(', ')'], ['[', ']'], ['{', '}']]);
const javaClose = new Set(javaOpen.values());
const javaNonExpressions = new Set(['assert', 'break', 'catch', 'class', 'continue', 'do', 'else', 'enum',
  'for', 'if', 'import', 'interface', 'package', 'record', 'return', 'super', 'switch', 'synchronized', 'throw', 'try', 'while', 'yield']);
const unfinishedSql = new Set(['AS', 'BY', 'FROM', 'GROUP', 'HAVING', 'INTO', 'JOIN', 'LIMIT', 'ON', 'ORDER', 'SELECT', 'UNION', 'WHERE', 'WITH']);
const statementSql = new Set(['ALTER', 'BEGIN', 'CALL', 'CREATE', 'DELETE', 'DROP', 'INSERT', 'REPLACE', 'SELECT', 'SET', 'UPDATE', 'WITH']);

function relativeBody(text, indent) {
  return text.split(/\r?\n/).map((line, index) => index && line.startsWith(indent) ? line.slice(indent.length) : line);
}

function indented(lines, unit) {
  return '\n' + lines.map(line => line.trim() ? unit + line : '').join('\n') + '\n';
}

function javaExpressionStatement(statement) {
  const first = statement[0], second = statement[1];
  if (!first || javaNonExpressions.has(first.text) || (first.text === 'this' && second?.text === '(')) return false;
  const argument = statement.findIndex(token => token.text === '(');
  const assignment = statement.findIndex(token => token.text === '=');
  if (first.text === 'new') return argument > 0;
  const name = parts => parts.length % 2 === 1 && parts.every((token, index) => index % 2 ? token.text === '.' : token.kind === 'id');
  if (assignment > 0 && (argument === -1 || assignment < argument)) {
    const previous = statement[assignment - 1].text;
    const compound = ['+', '-', '*', '/', '%', '&', '|', '^', '<', '>'].includes(previous);
    return assignment + 1 < statement.length && name(statement.slice(0, assignment - Number(compound))) &&
      statement[assignment + 1].text !== '=';
  }
  const updates = (operator, tail) => operator.length === 2 && ['++', '--'].includes(operator.map(token => token.text).join('')) && name(tail);
  return argument > 0 && name(statement.slice(0, argument)) && statement.at(-1).text === ')' ||
    updates(statement.slice(0, 2), statement.slice(2)) || updates(statement.slice(-2), statement.slice(0, -2));
}

function javaStatements(tokens) {
  const stack = [];
  let start = 0;
  for (const [index, token] of tokens.entries()) {
    if (token.kind !== 'symbol') continue;
    if (javaOpen.has(token.text)) stack.push(javaOpen.get(token.text));
    else if (javaClose.has(token.text) && stack.pop() !== token.text) return false;
    else if (token.text === ';' && !stack.length) {
      // A local declaration changes the scope of its variable. A statement starting as a qualified
      // call, assignment, increment or object creation can be wrapped without moving a declaration.
      if (!javaExpressionStatement(tokens.slice(start, index))) return false;
      start = index + 1;
    }
  }
  return !stack.length && start > 0 && start === tokens.length;
}

function javaChoices(text, indent, unit, source) {
  const { tokens, issues } = lexJava(text);
  if (issues.length || tokens.some(token => token.kind === 'text-block') || !javaStatements(tokens)) return [];
  const body = indented(relativeBody(text, indent), unit);
  function unusedName(name) {
    while (new RegExp('\\b' + name + '\\b', 'u').test(source)) name += '_';
    return name;
  }
  return [
    { id: 'if', label: 'if', parts: ['if (', placeholder('true'), ') {' + body + '}'] },
    { id: 'ifElse', label: 'if / else', parts: ['if (', placeholder('true'), ') {' + body + '} else {\n' + unit,
      placeholder('// Handle the alternative', 2), '\n}'] },
    { id: 'while', label: 'while', parts: ['while (', placeholder('condition'), ') {' + body + '}'] },
    { id: 'for', label: 'for', parts: ['for (int ', placeholder(unusedName('index')), ' = 0; ', repeat(1), ' < ',
      placeholder('1', 2), '; ', repeat(1), '++) {' + body + '}'] },
    { id: 'doWhile', label: 'do / while', parts: ['do {' + body + '} while (', placeholder('false'), ');'] },
    { id: 'synchronized', label: 'synchronized', parts: ['synchronized (', placeholder('lock'), ') {' + body + '}'] },
    { id: 'tryCatch', label: 'try / catch', parts: ['try {' + body + '} catch (', placeholder('Exception'), ' ',
      placeholder(unusedName('exception'), 2), ') {\n' + unit + 'throw new RuntimeException(', repeat(2), ');\n}'] },
    { id: 'tryFinally', label: 'try / finally', parts: ['try {' + body + '} finally {\n' + unit,
      placeholder('// Clean up', 1), '\n}'] },
    { id: 'braces', label: 'Braces', parts: ['{' + body + '}'] }
  ];
}

function sqlChoices(text, indent, unit, source, offset, options) {
  let tokens;
  try { ({ tokens } = sourceLayout(text, options)); }
  catch { return []; }
  const first = tokens[0], last = tokens.at(-1);
  if (!first) return [];
  let separators = 0, hasQuery = false;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token.kind === 'word' && token.upper === 'SELECT') hasQuery = true;
    if (token.kind !== 'symbol') continue;
    if (token.value === '(') index = token.close;
    else if (token.value === ';') separators++;
  }
  const terminated = last.kind === 'symbol' && last.value === ';';
  const final = tokens.at(terminated ? -2 : -1);
  if (!final || unfinishedSql.has(final.upper) || final.kind === 'symbol' && ![')', '*'].includes(final.value)) return [];
  const query = ['SELECT', 'WITH'].includes(first.upper) && hasQuery && separators === Number(terminated) && first !== final;
  const suffix = terminated ? ';' : '';
  const choices = [];
  if (query && (!terminated || !text.slice(last.end).trim())) {
    const queryText = terminated ? text.slice(0, last.start).trimEnd() : text;
    const body = indented(relativeBody(queryText, indent), unit);
    choices.push({ id: 'subquery', label: 'SELECT from subquery', parts: ['SELECT * FROM (' + body + ') AS ', placeholder('subquery'), suffix] },
      { id: 'cte', label: 'Common table expression (CTE)', parts: ['WITH ', placeholder('cte'), ' AS (' + body + ')\nSELECT * FROM ', repeat(1), suffix] });
  } else if (!separators && !statementSql.has(first.upper)) {
    choices.push({ id: 'parentheses', label: 'Parentheses', parts: ['(' + text + ')'] });
  }
  if (terminated) {
    const inProgram = sqlBlockDestination(source, offset, 'end', options) !== undefined;
    if (inProgram || options.dialect === 'mariadb') {
      const open = inProgram ? 'BEGIN' : 'BEGIN NOT ATOMIC';
      choices.push({ id: 'begin', label: open + ' … END', parts: [open + indented(relativeBody(text, indent), unit) + 'END;'] });
    }
  }
  return choices;
}

function matchesCodeBoundaries(source, from, to, language, options) {
  try {
    const { tokens, issues } = language === 'java' ? lexJava(source) : sourceLayout(source, options);
    return !issues?.length && tokens.some(token => token.start === from) && tokens.some(token => token.end === to);
  } catch { return false; }
}

function registerDesktopSurround(vscode, subscriptions, getSqlOptions = () => undefined) {
  function prepare() {
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    if (!editor || editor.selections.length !== 1 || document.isClosed ||
        !['java', 'sql'].includes(document.languageId) || vscode.workspace.fs.isWritableFileSystem(document.uri.scheme) === false) return;
    const original = editor.selection;
    const originalRange = original.isEmpty ? document.lineAt(original.active.line).range : original;
    const source = document.getText();
    const selected = document.getText(originalRange);
    if (!selected.trim() || selected.length > 32 * 1024 || source.length > 128 * 1024) return;
    const from = document.offsetAt(originalRange.start) + selected.length - selected.trimStart().length;
    const to = document.offsetAt(originalRange.end) - (selected.length - selected.trimEnd().length);
    const start = document.positionAt(from), end = document.positionAt(to);
    const prefix = document.lineAt(start.line).text.slice(0, start.character);
    const indent = /^\s*$/.test(prefix) ? prefix : '';
    const tabSize = Number(editor.options.tabSize) || 4;
    const unit = editor.options.insertSpaces ? ' '.repeat(Math.max(1, Math.min(8, tabSize))) : '\t';
    const text = source.slice(from, to);
    const options = document.languageId === 'sql' ? getSqlOptions(document) ?? {} : {};
    if (!matchesCodeBoundaries(source, from, to, document.languageId, options)) return;
    const choices = document.languageId === 'java' ? javaChoices(text, indent, unit, source) :
      sqlChoices(text, indent, unit, source, from, options);
    return { editor, choices, range: new vscode.Range(start, end),
      identity: { uri: document.uri.toString(), version: document.version,
        anchor: document.offsetAt(original.anchor), active: document.offsetAt(original.active), from, to } };
  }

  async function apply(identity, id) {
    const target = prepare();
    if (!target || !identity || Object.keys(target.identity).some(key => target.identity[key] !== identity[key])) return false;
    const choice = target.choices.find(item => item.id === id);
    if (!choice) return false;
    const snippet = new vscode.SnippetString();
    for (const part of choice.parts) {
      if (typeof part === 'string') snippet.appendText(part);
      else if (part.text === undefined) snippet.appendTabstop(part.index);
      else snippet.appendPlaceholder(part.text, part.index);
    }
    return target.editor.insertSnippet(snippet, target.range);
  }

  const kind = vscode.CodeActionKind.RefactorRewrite;
  subscriptions.push(vscode.commands.registerCommand(applySurround, apply),
    vscode.languages.registerCodeActionsProvider([{ language: 'java' }, { language: 'sql' }], {
      provideCodeActions(document, range, context, token) {
        if (token.isCancellationRequested || context.only && !context.only.contains(kind) ||
            vscode.window.activeTextEditor?.document !== document || !vscode.window.activeTextEditor.selection.isEqual(range)) return [];
        const target = prepare();
        return target?.choices.map(choice => {
          const title = 'Surround with ' + choice.label;
          const action = new vscode.CodeAction(title, kind);
          action.command = { command: applySurround, title, arguments: [target.identity, choice.id] };
          return action;
        }) ?? [];
      }
    }, { providedCodeActionKinds: [kind] }));

  return async function choose() {
    const target = prepare();
    if (!target?.choices.length) return;
    const choice = await vscode.window.showQuickPick(target.choices, { title: 'Surround With' });
    if (choice && vscode.window.activeTextEditor === target.editor) return apply(target.identity, choice.id);
  };
}

module.exports = { javaChoices, sqlChoices, registerDesktopSurround };
