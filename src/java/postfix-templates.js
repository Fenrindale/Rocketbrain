'use strict';

const { lexJava } = require('../spring/java');

const MAX_SOURCE_BYTES = 512 * 1024;
const POSTFIX = [
  { prefix: 'if', description: 'If statement', emit: value => 'if (' + value + ') {\n\t$0\n}' },
  { prefix: 'nn', description: 'Non-null guard', emit: value => 'if (' + value + ' != null) {\n\t$0\n}' },
  { prefix: 'null', description: 'Null guard', emit: value => 'if (' + value + ' == null) {\n\t$0\n}' },
  { prefix: 'for', description: 'Enhanced for loop', emit: value => 'for (${1:Object} ${2:item} : ' + value + ') {\n\t$0\n}' },
  { prefix: 'var', description: 'Local variable (Java 10+)', emit: value => 'var ${1:value} = ' + value + ';$0' },
  { prefix: 'not', description: 'Negate expression', expression: true, emit: value => '!(' + value + ')' }
];
const STRUCTURAL = new Set(('abstract assert break case catch class continue default do else enum extends final finally for if implements '
  + 'import instanceof interface native new package private protected public record return sealed static super switch synchronized throw '
  + 'throws try void while yield').split(' '));

function matchingOpen(tokens, at, left, right) {
  for (let depth = 0; at >= 0; at--) {
    if (tokens[at].text === right) depth++;
    if (tokens[at].text === left && --depth === 0) return at;
  }
  return -1;
}

function atomStart(tokens, at, depth = 0) {
  if (at < 0 || depth > 20) return -1;
  const token = tokens[at];
  let start = at;
  if (token.text === ')' || token.text === ']') {
    const paren = token.text === ')';
    const open = matchingOpen(tokens, at, paren ? '(' : '[', token.text);
    if (open < 0 || !paren && open === 0) return -1;
    const previous = tokens[open - 1];
    const called = previous && (previous.kind === 'id' && !STRUCTURAL.has(previous.text) || [')', ']'].includes(previous.text));
    start = called ? atomStart(tokens, open - 1, depth + 1) : paren ? open : -1;
  } else if (token.kind !== 'id' || STRUCTURAL.has(token.text)) {
    return -1;
  }
  if (start > 1 && tokens[start - 1].text === '.') start = atomStart(tokens, start - 2, depth + 1);
  return start;
}

function escapeSnippetText(value) {
  return value.replace(/[\\$}]/g, character => '\\' + character);
}

// postfix is true, false for none, or the Java postfix templates turned off in Editor | General | Postfix Completion.
function postfixCandidates(source, cursor, postfix = true) {
  const off = Array.isArray(postfix) ? new Set(postfix) : new Set();
  if (postfix === false || !Number.isSafeInteger(cursor) || cursor < 0 || cursor > source.length ||
      Buffer.byteLength(source) > MAX_SOURCE_BYTES) return [];
  const { tokens, issues } = lexJava(source);
  if (issues.some(issue => /Unicode|Unterminated/.test(issue))) return [];
  const prefix = /[A-Za-z][A-Za-z0-9_]*$/.exec(source.slice(0, cursor))?.[0] || '';
  const start = cursor - prefix.length;
  const at = tokens.findIndex(token => token.start === start && token.end === cursor && token.kind === 'id');
  if (prefix && at < 0) return [];
  const dot = prefix ? tokens[at - 1] : tokens.find(token => token.end === cursor);
  if (dot?.text === '.' && dot.end === start) {
    const dotIndex = tokens.indexOf(dot), last = tokens[dotIndex - 1];
    const firstIndex = atomStart(tokens, dotIndex - 1);
    if (firstIndex < 0 || !last || last.end !== dot.start || tokens[firstIndex - 1]?.text === 'new') return [];
    const first = tokens[firstIndex];
    const receiver = source.slice(first.start, last.end);
    if (receiver.length > 240 || /[\r\n]|\/\*|\/\//.test(receiver) || receiver === 'null') return [];
    const lineStart = source.lastIndexOf('\n', first.start - 1) + 1;
    const newline = source.indexOf('\n', cursor);
    const tail = source.slice(cursor, newline === -1 ? source.length : newline);
    const before = source.slice(lineStart, first.start);
    const reviewedStatement = /^\s*$/.test(before) && /^([ \t]*;)?[ \t\r]*(?:\/\/.*)?$/.test(tail);
    const semicolon = /^\s*;/.exec(tail)?.[0].length || 0;
    return POSTFIX.filter(template => !off.has(template.prefix) && template.prefix.startsWith(prefix) &&
      (template.expression ? !/^[\w$]/.test(source[cursor] || '') : reviewedStatement))
      .map(template => ({
        ...template, form: 'postfix', filter: receiver + '.' + template.prefix,
        body: template.emit(escapeSnippetText(receiver)),
        start: first.start, end: cursor + (template.expression ? 0 : semicolon)
      }));
  }
  return [];
}

function registerJavaPostfixTemplates(vscode) {
  function provide(document, position) {
    const settings = vscode.workspace.getConfiguration('rocketbrain.java', document.uri);
    if (!settings.get('postfixCompletion', true)) return [];
    return postfixCandidates(document.getText(), document.offsetAt(position), settings.get('postfixDisabled', []) || []).map(value => {
      const item = new vscode.CompletionItem('.' + value.prefix, vscode.CompletionItemKind.Snippet);
      item.detail = value.description;
      item.insertText = new vscode.SnippetString(value.body);
      item.range = new vscode.Range(document.positionAt(value.start), document.positionAt(value.end));
      item.filterText = value.filter;
      return item;
    });
  }
  const provider = vscode.languages.registerCompletionItemProvider({ language: 'java', scheme: 'file' }, {
    provideCompletionItems(document, position) {
      try { return provide(document, position); } catch { return []; }
    }
  }, '.');
  return { provide, dispose() { provider.dispose(); } };
}

module.exports = { postfixCandidates, registerJavaPostfixTemplates };
