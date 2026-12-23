'use strict';

const { sourceTokens } = require('./sql-analysis');
const { splitFormatScript } = require('./sql-format-script');

const objectTypes = new Map([
  ['TABLE', 'Class'], ['VIEW', 'Class'], ['PROCEDURE', 'Function'], ['FUNCTION', 'Function'],
  ['TRIGGER', 'Event'], ['EVENT', 'Event'], ['INDEX', 'Property'], ['SCHEMA', 'Namespace'], ['DATABASE', 'Namespace']
]);
const tableConstraints = new Set(['PRIMARY', 'KEY', 'UNIQUE', 'INDEX', 'FOREIGN', 'CONSTRAINT', 'CHECK', 'FULLTEXT', 'SPATIAL', 'PERIOD']);
const queryKinds = new Set(['SELECT', 'INSERT', 'REPLACE', 'UPDATE', 'DELETE', 'CALL', 'WITH']);
const word = token => token?.kind === 'word' ? token.upper : '';
const isName = token => token?.kind === 'word' || token?.kind === 'identifier';

function objectHeader(tokens) {
  const action = word(tokens[0]);
  if (!['CREATE', 'ALTER', 'DROP'].includes(action)) return;
  let index = 1;
  if (action === 'CREATE' && word(tokens[index]) === 'OR' && word(tokens[index + 1]) === 'REPLACE') index += 2;
  while (['TEMPORARY', 'UNIQUE', 'FULLTEXT', 'SPATIAL', 'ALGORITHM', 'DEFINER', 'SQL'].includes(word(tokens[index]))) {
    const modifier = word(tokens[index++]);
    if (modifier === 'ALGORITHM') {
      if (tokens[index++]?.value !== '=' || !isName(tokens[index++])) return;
    } else if (modifier === 'DEFINER') {
      if (tokens[index++]?.value !== '=' || !['word', 'identifier', 'string'].includes(tokens[index++]?.kind)) return;
      if (word(tokens[index - 1]) === 'CURRENT_USER' && tokens[index]?.value === '(' && tokens[index].close === index + 1) index += 2;
      if (tokens[index]?.kind === 'parameter' && tokens[index].value.startsWith('@')) {
        if (tokens[index++].value === '@') {
          if (!['word', 'identifier', 'string'].includes(tokens[index++]?.kind)) return;
        }
      }
    } else if (modifier === 'SQL') {
      if (word(tokens[index++]) !== 'SECURITY' || !['DEFINER', 'INVOKER'].includes(word(tokens[index++]))) return;
    }
  }
  const type = word(tokens[index++]);
  if (!objectTypes.has(type)) return;
  if (word(tokens[index]) === 'IF' && word(tokens[index + 1]) === 'EXISTS') index += 2;
  else if (word(tokens[index]) === 'IF' && word(tokens[index + 1]) === 'NOT' && word(tokens[index + 2]) === 'EXISTS') index += 3;
  if (!isName(tokens[index])) return;
  let name = tokens[index++].value;
  if (tokens[index]?.value === '.' && isName(tokens[index + 1])) {
    name += '.' + tokens[index + 1].value;
    index += 2;
  }
  return { action, type, name, identifier: tokens[index - 1], next: index };
}

function namedParts(tokens, opening, type) {
  const limit = tokens[opening]?.value === '(' && tokens[opening].close;
  if (!Number.isInteger(limit)) return [];
  const result = [];
  let first = opening + 1;
  for (let index = first; index <= limit; index++) {
    if (tokens[index]?.value === '(' && Number.isInteger(tokens[index].close)) index = tokens[index].close;
    else if (index === limit || tokens[index]?.value === ',') {
      let at = first;
      if (type === 'Parameter' && ['IN', 'OUT', 'INOUT'].includes(word(tokens[at]))) at++;
      const token = tokens[at];
      if (isName(token) && (type === 'Column' ? !tableConstraints.has(word(token)) : true) && at < index &&
          (type === 'Output' ? index === at + 1 : index > at + 1)) {
        result.push({ name: token.value, detail: type, kind: type === 'Parameter' ? 'Variable' : 'Field',
          start: tokens[first].start, end: tokens[index - 1].end, selection: token, children: [] });
      }
      first = index + 1;
    }
  }
  return result;
}

function cteDeclarations(tokens) {
  const result = [];
  let index = word(tokens[1]) === 'RECURSIVE' ? 2 : 1;
  while (isName(tokens[index])) {
    const token = tokens[index++];
    const children = namedParts(tokens, index, 'Output');
    if (tokens[index]?.value === '(' && Number.isInteger(tokens[index].close)) index = tokens[index].close + 1;
    if (word(tokens[index++]) !== 'AS' || tokens[index]?.value !== '(' || !Number.isInteger(tokens[index].close)) break;
    const close = tokens[index].close;
    result.push({ name: token.value, detail: 'CTE', kind: 'Struct', start: token.start, end: tokens[close].end, selection: token, children });
    index = close + 1;
    if (tokens[index++]?.value !== ',') break;
  }
  return result;
}

function sqlStructure(source, options = {}, singleObject = false) {
  try {
    const statements = singleObject ? [{ start: 0, end: source.length }] : splitFormatScript(source, options).statements;
    return statements.flatMap(({ start, end }) => {
      const tokens = sourceTokens(source.slice(start, end), options).map(token =>
        ({ ...token, start: start + token.start, end: start + token.end }));
      if (!tokens.length) return [];
      const first = tokens[0], verb = word(first), header = objectHeader(tokens);
      const range = { start: first.start, end: tokens.at(-1).end };
      if (header) {
        const memberKind = { TABLE: 'Column', VIEW: 'Output', PROCEDURE: 'Parameter', FUNCTION: 'Parameter' }[header.type];
        return [{ ...range, name: header.name, detail: `${header.action} ${header.type}`, kind: objectTypes.get(header.type),
          selection: header.identifier, children: header.action === 'CREATE' && memberKind ? namedParts(tokens, header.next, memberKind) : [] }];
      }
      const title = verb || 'SQL Statement';
      return [{ ...range, name: title, detail: queryKinds.has(verb) ? 'SQL statement' : 'SQL command',
        kind: 'Operator', selection: first, children: verb === 'WITH' ? cteDeclarations(tokens) : [] }];
    });
  } catch {
    // Token- or delimiter-invalid input cannot identify reliable source anchors.
    return [];
  }
}

function adjacentRoutine(entries, offset, direction) {
  const routines = entries.filter(entry => entry.kind === 'Function' && /^CREATE (?:PROCEDURE|FUNCTION)$/.test(entry.detail));
  return direction < 0 ? routines.findLast(entry => entry.selection.start < offset) :
    routines.find(entry => entry.selection.start > offset);
}

function registerSqlStructure(vscode, getOptions) {
  function outline(document) {
    return sqlStructure(document.getText(), getOptions() || {}, document.uri.scheme === 'rocketbrain-object-source');
  }

  const range = (document, span) => new vscode.Range(document.positionAt(span.start), document.positionAt(span.end));
  function documentSymbol(document, entry) {
    const symbol = new vscode.DocumentSymbol(entry.name, entry.detail, vscode.SymbolKind[entry.kind],
      range(document, entry), range(document, entry.selection));
    symbol.children = entry.children.map(child => documentSymbol(document, child));
    return symbol;
  }
  function goTo(editor, position) {
    editor.selection = new vscode.Selection(position, position);
    editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  }
  function navigateRoutine(direction) {
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    if (!document || document.isClosed || document.languageId !== 'sql') return false;
    const routine = adjacentRoutine(outline(document), document.offsetAt(editor.selection.active), direction);
    if (!routine) return false;
    goTo(editor, document.positionAt(routine.selection.start));
    return true;
  }

  async function showFileStructure() {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.languageId !== 'sql') return;
    const { document } = editor, version = document.version;
    function choices(entries, parent = '') {
      return entries.flatMap(entry => {
        const position = document.positionAt(entry.selection.start);
        return [{ label: entry.name, description: `${entry.detail} · Line ${position.line + 1}`,
          detail: parent, position }, ...choices(entry.children, entry.name)];
      });
    }
    const items = choices(outline(document));
    const picked = await vscode.window.showQuickPick(items, { title: 'SQL File Structure',
      placeHolder: items.length ? 'Filter statements or declarations' : 'No complete SQL statements or declarations',
      matchOnDescription: true, matchOnDetail: true });
    if (!picked || document.isClosed || document.version !== version || vscode.window.activeTextEditor !== editor) return;
    goTo(editor, picked.position);
  }

  return vscode.Disposable.from(vscode.languages.registerDocumentSymbolProvider({ language: 'sql' }, {
    provideDocumentSymbols(document, token) {
      if (token.isCancellationRequested) return [];
      return outline(document).map(entry => documentSymbol(document, entry));
    }
  }), vscode.commands.registerCommand('rocketbrain.sql.fileStructure', showFileStructure),
  // Ctrl+F12 in a file that is neither SQL nor Java: JSON, XML, HTML, HTTP requests and the rest.
  vscode.commands.registerCommand('rocketbrain.files.fileStructure', () => require('../java/file-structure-files').showFileStructure(vscode)),
  vscode.commands.registerCommand('rocketbrain.sql.nextRoutine', () => navigateRoutine(1)),
  vscode.commands.registerCommand('rocketbrain.sql.previousRoutine', () => navigateRoutine(-1)));
}

module.exports = { registerSqlStructure, sqlStructure, adjacentRoutine };
