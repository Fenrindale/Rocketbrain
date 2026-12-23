'use strict';

// The File Structure popup (Ctrl+F12) of a file that is neither Java nor SQL: what a JSON, XML, HTML or HTTP request
// file holds, row by row in the order of the file. Each row has its depth and the offset the caret goes to.

const path = require('node:path');

const MAX_TEXT = 2 * 1024 * 1024;
const MAX_DEPTH = 200;
const HTML_OUTLINE = 'HTML5 Outline (Ctrl+F12)';
const KINDS = { json: ['json', 'jsonc', 'json5'], xml: ['xml', 'xsd', 'xsl', 'xslt', 'svg', 'wsdl', 'fxml'], html: ['html', 'htm', 'xhtml'], http: ['http', 'rest'] };
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', copy: '\u00a9', reg: '\u00ae', trade: '\u2122', hellip: '\u2026', mdash: '\u2014',
  ndash: '\u2013', laquo: '\u00ab', raquo: '\u00bb', euro: '\u20ac', eacute: '\u00e9', egrave: '\u00e8', agrave: '\u00e0', auml: '\u00e4', ouml: '\u00f6', uuml: '\u00fc', szlig: '\u00df' };

function kindOf(languageId, name) {
  const ending = path.extname(name || '').slice(1).toLowerCase();
  return Object.keys(KINDS).find(kind => KINDS[kind].includes(languageId)) ?? Object.keys(KINDS).find(kind => KINDS[kind].includes(ending));
}

// The names of an object and the objects of an array are rows; a plain value stands beside its name.
function jsonRows(text) {
  const rows = [];
  let at = 0;
  const skip = () => {
    for (;;) {
      while (at < text.length && /\s/u.test(text[at])) at++;
      const close = text.startsWith('//', at) ? '\n' : text.startsWith('/*', at) ? '*/' : '';
      if (!close) return;
      const end = text.indexOf(close, at + 2);
      at = end < 0 ? text.length : end + close.length;
    }
  };
  const quoted = () => { const from = at++; while (at < text.length && text[at] !== '"' && text[at] !== '\n') at += text[at] === '\\' ? 2 : 1; at = Math.min(text.length, at + 1); return text.slice(from, at); };
  const name = written => { try { return String(JSON.parse(written)); } catch { return written.replace(/^"|"$/gu, ''); } };
  const held = (depth, label, start, read) => {
    const index = rows.length;
    rows.push(undefined);
    const value = read();
    if (value.kind === 'value' && label === undefined) rows.splice(index, 1);
    else rows[index] = { depth, label: label ?? value.kind, at: start, icon: value.kind, ...value.kind === 'value' && { detail: value.text } };
  };
  const value = depth => {
    skip();
    const sign = text[at];
    if (depth > MAX_DEPTH || at >= text.length) return { kind: 'value', text: '' };
    if (sign === '{') {
      at++;
      for (;;) {
        skip();
        if (text[at] !== '"') break;
        const start = at, label = name(quoted());
        skip();
        if (text[at] !== ':') break;
        at++;
        held(depth, label, start, () => value(depth + 1));
        skip();
        if (text[at] !== ',') break;
        at++;
      }
      skip();
      if (text[at] === '}') at++;
      return { kind: 'object' };
    }
    if (sign === '[') {
      at++;
      for (;;) {
        skip();
        if (at >= text.length || text[at] === ']') break;
        const before = at;
        held(depth, undefined, before, () => value(depth + 1));
        skip();
        if (text[at] === ',') at++; else if (at === before) at++;
      }
      if (text[at] === ']') at++;
      return { kind: 'array' };
    }
    if (sign === '"') return { kind: 'value', text: quoted() };
    const plain = /^[^\s,\]}]+/u.exec(text.slice(at, at + 400))?.[0] ?? '';
    at += plain.length || 1;
    return { kind: 'value', text: plain };
  };
  value(0);
  return rows.filter(Boolean);
}

const said = text => text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/giu, (whole, decimal, hex, word) => decimal || hex ? String.fromCodePoint(Math.min(0x10ffff, parseInt(decimal || hex, decimal ? 10 : 16))) : ENTITIES[word] ?? whole)
  .replace(/\s+/gu, ' ').trim();

// The tags of an XML or HTML text. An XML tag shows its id or name before it and its first other attribute beside it;
// an HTML tag shows the text that stands right in it.
function tagRows(text, html) {
  const rows = [], open = [];
  const token = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<[?!][^>]*>?|<\/([^\s>]+)[^>]*>?|<([^\s/>!?][^\s/>]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>?/gu;
  let last = 0;
  const shut = to => {
    while (open.length > to) {
      const item = open.pop(), words = html ? said(item.text) : '';
      if (words) item.row.detail = words.length > 120 ? words.slice(0, 120) + '…' : words;
    }
  };
  for (let match = token.exec(text); match; match = token.exec(text)) {
    if (html && open.length) open.at(-1).text += text.slice(last, match.index);
    last = token.lastIndex;
    if (match[1] !== undefined) {
      const at = open.map(item => item.name).lastIndexOf(html ? match[1].toLowerCase() : match[1]);
      if (at >= 0) shut(at);
    } else if (match[2] !== undefined) {
      const tag = html ? match[2].toLowerCase() : match[2];
      const attributes = [...match[3].matchAll(/([^\s=/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/gu)].map(([, key, double, single, bare]) => [key, double ?? single ?? bare ?? '']);
      const named = html ? undefined : attributes.find(([key]) => key === 'id') ?? attributes.find(([key]) => key === 'name');
      const other = html ? undefined : attributes.find(item => item !== named);
      const row = { depth: Math.min(open.length, MAX_DEPTH), label: named ? `${named[1]}:${tag}` : tag, at: match.index, icon: 'tag', ...other && { detail: `${other[0]}="${other[1]}"` } };
      rows.push(row);
      if (/\/\s*>?$/u.test(match[0]) || html && VOID_TAGS.has(tag)) continue;
      open.push({ name: tag, row, text: '' });
      if (html && (tag === 'script' || tag === 'style')) {
        const end = text.toLowerCase().indexOf('</' + tag, last);
        token.lastIndex = last = end < 0 ? text.length : end;
      }
    }
  }
  if (html && open.length) open.at(-1).text += text.slice(last);
  shut(0);
  return rows;
}

// The headings of an HTML text, each below the last one of a higher rank.
function headingRows(text) {
  const ranks = [];
  return tagRows(text, true).filter(row => /^h[1-6]$/u.test(row.label)).map(row => {
    const rank = Number(row.label[1]);
    while (ranks.length && ranks.at(-1) >= rank) ranks.pop();
    ranks.push(rank);
    return { depth: ranks.length - 1, label: row.detail ?? row.label, at: row.at, icon: 'tag' };
  });
}

// The requests of an HTTP request file: the method, the name or the path, and the host; below each its headers, its
// body and its response handler.
function httpRows(text) {
  const rows = [];
  let at = 0, name = '', request, inBody = false, script = false;
  for (const line of text.split('\n')) {
    const from = at, words = line.trim();
    at += line.length + 1;
    if (script) { script = !words.includes('%}'); continue; }
    if (words.startsWith('###')) { name = words.slice(3).trim(); request = undefined; inBody = false; continue; }
    if (/^[<>]\s*\{%/u.test(words)) script = !words.includes('%}');
    if (/^>\s*(?:\{%|[^>!\s])/u.test(words)) {
      if (request && !request.handler) { request.handler = true; rows.push({ depth: 1, label: 'Response handler', at: from, icon: 'handler' }); }
    } else if (!request) {
      const called = /^(?:#|\/\/)\s*@name\s+(\S.*)$/u.exec(words);
      if (called) name = called[1].trim();
      if (!words || /^(?:#|\/\/|@|<)/u.test(words)) continue;
      const [, method = 'GET', target] = /^(?:([A-Z]+)\s+)?(\S+)/u.exec(words) ?? [];
      if (!target) continue;
      const [, host = '', rest = ''] = /^(?:[a-z][a-z\d+.-]*:\/\/)?([^/?#]*)(.*)$/iu.exec(target);
      request = { headers: new Map() };
      rows.push({ depth: 0, label: name || rest || '/', at: from, chip: method, ...host && { detail: host } });
      name = '';
    } else if (!inBody) {
      const header = /^([^\s:]+)\s*:\s*(.*)$/u.exec(words);
      if (!words) inBody = true;
      else if (header && !/^\s/u.test(line)) { request.headers.set(header[1].toLowerCase(), header[2]); rows.push({ depth: 1, label: header[1], at: from, icon: 'header', ...header[2] && { detail: header[2] } }); }
    } else if (words && !/^(?:<>|>>)/u.test(words) && !request.body && !request.handler) {
      const type = (request.headers.get('content-type') ?? '').split(';')[0].trim();
      request.body = true; rows.push({ depth: 1, label: type ? `Body: ${type}` : 'Body', at: from, icon: 'body' });
    }
  }
  return rows;
}

/** The rows of a file, or undefined when its kind has none of its own. box: the check box above the tree. */
function fileStructure({ languageId, name, text, outline = false }) {
  const kind = kindOf(languageId, name), source = text.length > MAX_TEXT ? '' : text;
  if (kind === 'json') return { rows: jsonRows(source) };
  if (kind === 'xml') return { rows: tagRows(source, false) };
  if (kind === 'html') return { box: HTML_OUTLINE, rows: outline ? headingRows(source) : tagRows(source, true) };
  if (kind === 'http') return { rows: httpRows(source) };
  return undefined;
}

// A file of another kind shows what its language tells about it, and a text without such knowledge an empty tree.
async function symbolRows(vscode, document) {
  const rows = [];
  const add = (symbols, depth) => {
    for (const symbol of symbols ?? []) {
      const place = symbol.selectionRange?.start ?? symbol.location?.range?.start;
      if (!place || typeof symbol.name !== 'string') continue;
      rows.push({ depth, label: symbol.name, at: document.offsetAt(place), icon: 'symbol', ...symbol.detail && { detail: symbol.detail } });
      if (depth < MAX_DEPTH) add(symbol.children, depth + 1);
    }
  };
  try { add(await vscode.commands.executeCommand('vscode.executeDocumentSymbolProvider', document.uri), 0); } catch { /* No language knows the file. */ }
  return { rows };
}

/** Ctrl+F12 in the editor of such a file: the popup of the window, then the caret goes to the chosen row. */
async function showFileStructure(vscode) {
  const editor = vscode.window.activeTextEditor;
  if (!editor) return;
  const { document } = editor, { version } = document, title = path.posix.basename(document.uri.path) || document.fileName || '';
  for (let outline = false; ;) {
    const found = fileStructure({ languageId: document.languageId, name: title, text: document.getText(), outline }) ?? await symbolRows(vscode, document);
    const caret = document.offsetAt(editor.selection.active);
    const answer = await vscode.commands.executeCommand('rocketbrain.desktop.fileStructure', { title, ...found.box && { box: { label: found.box, checked: outline } },
      rows: found.rows.map(({ at, ...shown }) => shown), selected: Math.max(0, found.rows.findLastIndex(row => row.at <= caret)) });
    if (answer && typeof answer.box === 'boolean') { outline = answer.box; continue; }
    const row = answer && found.rows[answer.row];
    if (!row || document.isClosed || document.version !== version) return;
    const place = document.positionAt(row.at);
    await vscode.window.showTextDocument(document, { selection: new vscode.Range(place, place), preserveFocus: false });
    return;
  }
}

module.exports = { fileStructure, showFileStructure };
