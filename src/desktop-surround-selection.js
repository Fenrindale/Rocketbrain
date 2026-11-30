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
  return javaStatementForms(text, indent, unit, source);
}

function javaStatementForms(text, indent, unit, source, { runnable = false, hoisted = '' } = {}) {
  const body = indented(relativeBody(text, indent), unit);
  function unusedName(name) {
    while (new RegExp('\\b' + name + '\\b', 'u').test(source)) name += '_';
    return name;
  }
  const forms = [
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
    { id: 'tryCatchFinally', label: 'try / catch / finally', parts: ['try {' + body + '} catch (', placeholder('Exception'), ' ',
      placeholder(unusedName('exception'), 2), ') {\n' + unit + 'throw new RuntimeException(', repeat(2),
      ');\n} finally {\n' + unit, placeholder('// Clean up', 3), '\n}'] },
    { id: 'braces', label: 'Braces', parts: ['{' + body + '}'] }
  ];
  if (runnable) forms.push({ id: 'runnable', label: 'Runnable', checked: true,
    parts: ['java.lang.Runnable ', placeholder(unusedName('task')), ' = () -> {' + body + '};'] });
  return hoisted ? forms.map(choice => ({ ...choice, parts: [hoisted + '\n', ...choice.parts] })) : forms;
}

function surroundJavaChoices(source, plan, unit) {
  const valid = span => Number.isSafeInteger(span?.start) && Number.isSafeInteger(span?.end) &&
    span.start >= 0 && span.end > span.start && span.end <= source.length && span.end - span.start <= 32768;
  const attach = (choice, { start, end }) => ({ ...choice, start, end });
  const choices = [];
  const statement = plan?.statement;
  if (valid(statement)) {
    const { start, end, hoist } = statement;
    const row = source.slice(source.lastIndexOf('\n', start - 1) + 1, start);
    const indent = /^[ \t]*$/u.test(row) ? row : '';
    let text = source.slice(start, end), declaration = '';
    if (hoist) {
      const { name, typeEnd, valueStart, initial } = hoist;
      if (!Number.isSafeInteger(typeEnd) || !Number.isSafeInteger(valueStart) ||
          typeEnd <= start || valueStart <= typeEnd || valueStart >= end ||
          !['false', "'\\0'", '0', 'null'].includes(initial)) return [];
      const tokens = lexJava(source.slice(typeEnd, valueStart)).tokens;
      const nameToken = tokens.find(token => token.kind === 'id' && token.text === name);
      if (!nameToken) return [];
      const nameEnd = typeEnd + nameToken.end;
      declaration = source.slice(start, nameEnd) + ' = ' + initial + ';';
      text = name + source.slice(nameEnd, end);
    }
    if (!lexJava(text).tokens.some(token => token.kind === 'text-block')) {
      choices.push(...javaStatementForms(text, indent, unit, source, { runnable: !hoist, hoisted: declaration })
        .map(choice => attach(choice, statement)));
    }
    const eol = source.indexOf('\n', end);
    if (/^[ \t]*$/u.test(row) && !source.slice(end, eol < 0 ? source.length : eol).trim()) {
      choices.push(attach({ id: 'javaRegion', label: 'Folding region comments',
        parts: ['//region ', placeholder('Code'), '\n' + relativeBody(source.slice(start, end), indent).join('\n') + '\n//endregion'] }, statement));
    }
  }
  const expression = plan?.expression;
  if (valid(expression)) {
    const text = source.slice(expression.start, expression.end);
    const operand = expression.compound === true ? '(' + text + ')' : text;
    choices.push(attach({ id: 'javaParentheses', label: '(expr)', parts: ['(' + text + ')'] }, expression));
    if (typeof expression.type === 'string' && expression.type.length <= 1000) {
      choices.push(attach({ id: 'javaCast', label: '((Type) expr)', checked: true,
        parts: ['((', placeholder(expression.type), ') ' + operand + ')'] }, expression));
    }
    if (expression.reference === true) {
      choices.push(attach({ id: 'javaNegatedInstanceof', label: '!(expr instanceof Type)', checked: true,
        parts: ['!(', operand, ' instanceof ', placeholder('java.lang.Object'), ')'] }, expression));
    }
  }
  return choices;
}

function renderSurroundChoice(parts) {
  const placeholders = new Map();
  return parts.map(part => {
    if (typeof part === 'string') return part;
    if (part.text !== undefined) placeholders.set(part.index, part.text);
    return placeholders.get(part.index) || '';
  }).join('');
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

function registerDesktopSurround(vscode, subscriptions, getSqlOptions = () => undefined, inspectJava) {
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
    const choices = !matchesCodeBoundaries(source, from, to, document.languageId, options) ? [] :
      document.languageId === 'java' ? javaChoices(text, indent, unit, source) :
        sqlChoices(text, indent, unit, source, from, options);
    return { editor, document, source, unit, choices, range: new vscode.Range(start, end), isEmpty: original.isEmpty,
      identity: { uri: document.uri.toString(), version: document.version,
        anchor: document.offsetAt(original.anchor), active: document.offsetAt(original.active), from, to } };
  }

  function insert(target, choice) {
    const snippet = new vscode.SnippetString();
    for (const part of choice.parts) {
      if (typeof part === 'string') snippet.appendText(part);
      else if (part.text === undefined) snippet.appendTabstop(part.index);
      else snippet.appendPlaceholder(part.text, part.index);
    }
    const range = choice.start === undefined ? target.range : new vscode.Range(
      target.document.positionAt(choice.start), target.document.positionAt(choice.end));
    return target.editor.insertSnippet(snippet, range);
  }

  async function apply(identity, id) {
    const target = prepare();
    if (!target || !identity || Object.keys(target.identity).some(key => target.identity[key] !== identity[key])) return false;
    const choice = target.choices.find(item => item.id === id);
    return choice ? insert(target, choice) : false;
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
    if (!target) return;
    function current() {
      const { editor, document, identity } = target;
      return vscode.window.activeTextEditor === editor && !document.isClosed && document.version === identity.version &&
        editor.selections.length === 1 && document.offsetAt(editor.selection.anchor) === identity.anchor &&
        document.offsetAt(editor.selection.active) === identity.active;
    }
    let choices = target.choices, analysis;
    if (target.document.languageId === 'java' && inspectJava) {
      const { from, to, active } = target.identity;
      analysis = await inspectJava({ document: target.document, start: target.isEmpty ? active : from,
        end: target.isEmpty ? active : to }).catch(() => undefined);
      if (!current()) return;
      if (analysis) {
        const forms = surroundJavaChoices(target.source, analysis.plan, target.unit);
        const verified = await Promise.all(forms.map(choice => choice.checked
          ? analysis.check({ start: choice.start, end: choice.end, content: renderSurroundChoice(choice.parts) })
          : true));
        if (!current()) return;
        if (forms.length) choices = forms.filter((_choice, index) => verified[index]);
      }
    }
    if (!choices.length) return;
    const choice = await vscode.window.showQuickPick(choices, { title: 'Surround With' });
    if (choice && current() && (!analysis || analysis.current())) return insert(target, choice);
  };
}

module.exports = { javaChoices, sqlChoices, surroundJavaChoices, renderSurroundChoice, registerDesktopSurround };
