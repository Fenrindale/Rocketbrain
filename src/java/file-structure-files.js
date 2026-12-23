'use strict';

// The File Structure popup (Ctrl+F12) of every file but the Java and Kotlin sources of a project and the SQL files of the
// Database mode: what a JSON, XML, HTML or HTTP request file holds, row by row in the order of the file, and for any other
// file what its language tells about it. Each row has its depth and the offset the caret goes to.

const path = require('node:path');

const MAX_TEXT = 2 * 1024 * 1024;
const MAX_DEPTH = 200;
const HTML_OUTLINE = 'HTML5 Outline (Ctrl+F12)';
const KINDS = { json: ['json', 'jsonc', 'json5'], xml: ['xml', 'xsd', 'xsl', 'xslt', 'svg', 'wsdl', 'fxml'], html: ['html', 'htm', 'xhtml'], http: ['http', 'rest'] };
const HEADING = /^h[1-6]$/u;
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
// HTML lets many end tags go unwritten. For a start tag: the open tags that end with it, and the tags it does not reach beyond.
const names = text => new Set(text.split(' ')), rule = (ends, stops) => ({ ends: names(ends), stops: names(stops + ' template') });
const TERM = rule('dt dd', 'dl'), CELL = rule('td th', 'tr table'), ROWS = rule('caption colgroup td th tr thead tbody tfoot', 'table'), RUBY = rule('rt rp', 'ruby');
const ENDED_BY = new Map(Object.entries({ li: rule('li', 'ul ol menu'), dt: TERM, dd: TERM, td: CELL, th: CELL, tr: rule('caption colgroup td th tr', 'table'), thead: ROWS, tbody: ROWS, tfoot: ROWS,
  colgroup: rule('caption colgroup', 'table'), option: rule('option', 'select datalist'), optgroup: rule('option optgroup', 'select'), hr: rule('option optgroup', 'select'), rt: RUBY, rp: RUBY, body: rule('head', 'html') }));
// These end an open paragraph too, but none that stands around the cell, the caption or the button they are in.
const BLOCK_TAGS = names('address article aside blockquote center dd details dialog dir div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr li main menu nav ol p pre search section summary table ul');
const PARAGRAPH = rule('p', 'table td th caption button object foreignobject');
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

const shortened = words => words.length > 120 ? words.slice(0, 120) + '…' : words;

// How many of the open tags stay open when a tag starts: the outermost one that ends with it takes along all it holds.
function staying(open, { ends, stops }) {
  let count = open.length;
  for (let at = count - 1, least = Math.max(0, count - MAX_DEPTH); at >= least && !stops.has(open[at].name); at--) if (ends.has(open[at].name)) count = at;
  return count;
}

// The tags of an XML or HTML text. An XML tag shows its id or name before it and its first other attribute beside it;
// an HTML tag shows the text that stands right in it. titles, a map, takes the whole text of each heading of an HTML text.
function tagRows(text, html, titles) {
  const rows = [], open = [], headings = [];
  const token = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<[?!][^>]*>?|<\/([^\s>]+)[^>]*>?|<([^\s/>!?][^\s/>]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>?/gu;
  let last = 0;
  const shut = to => {
    while (open.length > to) {
      const item = open.pop(), words = html ? shortened(said(item.text)) : '';
      if (words) item.row.detail = words;
      if (headings.at(-1) === item) titles.set(headings.pop().row, shortened(said(item.title)));
    }
  };
  const hear = words => { if (html && open.length) { open.at(-1).text += words; if (headings.length) headings.at(-1).title += words; } };
  for (let match = token.exec(text); match; match = token.exec(text)) {
    hear(text.slice(last, match.index));
    last = token.lastIndex;
    if (match[1] !== undefined) {
      const name = html ? match[1].toLowerCase() : match[1], at = open.findLastIndex(item => item.name === name);
      if (at >= 0) shut(at);
    } else if (match[2] !== undefined) {
      const tag = html ? match[2].toLowerCase() : match[2];
      if (html) {
        if (ENDED_BY.has(tag)) shut(staying(open, ENDED_BY.get(tag)));
        if (BLOCK_TAGS.has(tag)) shut(staying(open, PARAGRAPH));
        // The first tag of a body that is not written ends the head, and a heading ends a heading whose end tag is missing.
        const around = open.at(-1)?.name;
        if (around === 'head' && BLOCK_TAGS.has(tag) || HEADING.test(around) && HEADING.test(tag)) shut(open.length - 1);
        if (tag === 'br' && headings.length) headings.at(-1).title += ' ';
      }
      const attributes = [...match[3].matchAll(/([^\s=/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/gu)].map(([, key, double, single, bare]) => [key, double ?? single ?? bare ?? '']);
      const named = html ? undefined : attributes.find(([key]) => key === 'id') ?? attributes.find(([key]) => key === 'name');
      const other = html ? undefined : attributes.find(item => item !== named);
      const row = { depth: Math.min(open.length, MAX_DEPTH), label: named ? `${named[1]}:${tag}` : tag, at: match.index, icon: 'tag', ...other && { detail: `${other[0]}="${other[1]}"` } };
      rows.push(row);
      if (/\/\s*>?$/u.test(match[0]) || html && VOID_TAGS.has(tag)) continue;
      open.push({ name: tag, row, text: '', title: '' });
      if (titles && HEADING.test(tag)) headings.push(open.at(-1));
      if (html && (tag === 'script' || tag === 'style')) {
        const end = text.toLowerCase().indexOf('</' + tag, last);
        token.lastIndex = last = end < 0 ? text.length : end;
      }
    }
  }
  hear(text.slice(last));
  shut(0);
  return rows;
}

// The headings of an HTML text, each below the last one of a higher rank, with all the text they hold.
function headingRows(text) {
  const ranks = [], titles = new Map();
  return tagRows(text, true, titles).filter(row => HEADING.test(row.label)).map(row => {
    const rank = Number(row.label[1]);
    while (ranks.length && ranks.at(-1) >= rank) ranks.pop();
    ranks.push(rank);
    return { depth: ranks.length - 1, label: titles.get(row) || row.label, at: row.at, icon: 'tag' };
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
