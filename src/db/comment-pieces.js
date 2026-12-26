'use strict';

const { NAMES } = require('../inspections/sql-files');

// Where the comments of a text stand, line by line, without knowing more of the language than its strings and its comment signs.
// What the original counts as a comment was asked of it with texts of our own (docs/desktop-04980-stack-traces-and-todo.md).

const escapes = text => text.replace(/[\\^$.*+?()[\]{}|/]/gu, '\\$&');
/** before: what the letter in front of a comment is; isFirst: only spaces stand there. lines: the string may go on in the next line. holes: a sign that puts code into it, up to the closing brace. isTwice: two closing signs are one letter. */
const quoted = (open, more = {}) => ({ open, close: open, escape: '\\', ...more });
const both = [quoted('"'), quoted('\'')], block = { open: '/*', close: '*/' };
const tripled = [quoted('"""', { lines: true }), quoted('\'\'\'', { lines: true })];
const code = { line: ['//'], blocks: [block], strings: both };
// raw: the original does not know the signs of these comments. The sign at the end counts as text, a star at the beginning of a line too,
// and a comment to the end of a line has no further lines.
const markup = { blocks: [{ open: '<!--', close: '-->' }], strings: [{ open: '<![CDATA[', close: ']]>', lines: true }] };
const hash = { line: ['#'], isAlone: true };
const KINDS = {
  java: { ...code, strings: [quoted('"""', { lines: true }), ...both] },
  kotlin: { ...code, isNested: true, isDocRaw: true, strings: [quoted('"""', { lines: true, escape: '', holes: '${' }), quoted('"', { holes: '${' }), quoted('\'')] },
  groovy: { ...code, hasPatterns: true, strings: [quoted('"""', { lines: true, holes: '${' }), quoted('\'\'\'', { lines: true }), { open: '$/', close: '/$', escape: '$', lines: true, holes: '${' },
    quoted('"', { holes: '${' }), quoted('\'')] },
  script: { ...code, hasPatterns: true, strings: [quoted('`', { lines: true, holes: '${' }), ...both] },
  // Between the tags of a JSX file each word is a text of its own, which no sign of a comment opens or ends.
  tagged: { ...code, hasPatterns: true, hasTags: true, strings: [quoted('`', { lines: true, holes: '${' }), ...both] },
  code,
  css: { blocks: [block], strings: both },
  scss: { ...code, isRaw: true },
  json: { ...code, isRaw: true },
  // A backslash hides the next sign, as in MySQL. Oracle has strings with signs of their own at both ends: q'[it's]'.
  sql: { line: ['--', '#'], blocks: [block], strings: [{ sign: '(?<![\\w$#])[nN]?[qQ]\'\\S', open: 'q\'', lines: true }, ...['\'', '"', '`'].map(sign => quoted(sign, { lines: true }))] },
  toml: { line: ['#'], strings: [quoted('"""', { lines: true }), quoted('\'\'\'', { lines: true, escape: '' }), quoted('"'), quoted('\'', { escape: '' })] },
  python: { line: ['#'], strings: [...tripled, ...both] },
  hash: { ...hash, strings: both },
  shell: { ...hash, before: /(?:^|[\s;&|()])$/u, strings: [quoted('"', { lines: true }), quoted('\'', { lines: true, escape: '' })] },
  yaml: { ...hash, before: /(?:^|\s)$/u, strings: [quoted('"', { lines: true }), quoted('\'', { lines: true, escape: '', isTwice: true })] },
  // The name of a request stands behind three signs and is none.
  http: { line: ['//', '#'], isAlone: true, before: /(?:^|\s)$/u },
  first: { ...hash, isFirst: true },
  ini: { line: [';', '#'], isAlone: true, before: /(?:^|\s)$/u },
  properties: { line: ['#', '!'], isAlone: true, isFirst: true },
  xml: markup,
  markdown: markup,
  html: { ...markup, blocks: [...markup.blocks, { open: '<%--', close: '--%>' }], isPage: true },
  plain: {}
};
const byEnd = new Map(Object.entries({
  sql: NAMES.join(' '), java: 'java', kotlin: 'kt kts', groovy: 'groovy gradle gvy', script: 'ts mts cts', tagged: 'js jsx mjs cjs tsx', code: 'scala sbt c h cc cpp cxx hpp cs go rs swift dart proto php',
  css: 'css', scss: 'scss less', json: 'json jsonc json5', toml: 'toml', python: 'py', hash: 'rb tf graphql gql', shell: 'sh bash zsh', yaml: 'yaml yml', http: 'http rest', ini: 'ini editorconfig', properties: 'properties',
  xml: 'xml xsd xsl xslt wsdl svg fxml dtd jnlp', markdown: 'md markdown', html: 'html htm xhtml vue jsp', first: 'gitignore dockerignore dockerfile env'
}).flatMap(([kind, ends]) => ends.split(' ').map(end => [end, kind])));
// Every other file is a text, and a TODO may stand anywhere in it. These hold no text, or keys.
const noText = new Set(('class jar war ear aar zip gz tgz bz2 xz zst 7z rar cab png jpg jpeg gif bmp ico icns webp tif tiff avif psd pdf doc docx xls xlsx ppt pptx odt ods odp ttf otf woff woff2 eot ' +
  'mp3 mp4 wav ogg flac avi mov mkv webm exe msi dll so dylib lib a o obj pdb bin dat db sqlite sqlite3 mdb accdb parquet hprof jfr jks keystore p12 pfx pem key crt cer der').split(' '));
const byLanguage = { 'duckdb-sql': 'sql', 'rocketbrain-sqlite': 'sql', 'rocketbrain-jdbc': 'sql', 'rocketbrain-jpql': 'sql', 'rocketbrain-http': 'http', javascript: 'tagged', javascriptreact: 'tagged', typescript: 'script', typescriptreact: 'tagged',
  jsonc: 'json', less: 'scss', shellscript: 'shell', dockerfile: 'first', ignore: 'first', dotenv: 'first', xsl: 'xml', vue: 'html', ruby: 'hash', plaintext: 'plain', log: 'plain',
  ...Object.fromEntries(['scala', 'c', 'cpp', 'csharp', 'go', 'rust', 'swift', 'dart', 'php'].map(id => [id, 'code'])),
  ...Object.fromEntries(['sql', 'java', 'kotlin', 'groovy', 'css', 'scss', 'json', 'toml', 'python', 'yaml', 'ini', 'properties', 'xml', 'markdown', 'html'].map(id => [id, id])) };

/** How the comments of a file are read by its name alone, undefined for a file without text. */
function kindOfFile(name) {
  const file = String(name).toLowerCase(), end = /(?:^|[\\/])(?:[^\\/]*\.)?([^.\\/]+)$/u.exec(file)?.[1];
  return byEnd.get(end) ?? (end && !noText.has(end) ? 'plain' : undefined);
}
/** The same for a text of the editor, whose language may be chosen by hand. */
const kindOfLanguage = id => Object.hasOwn(byLanguage, id) ? byLanguage[id] : undefined;

// The signs that mean something in a kind of code, the longer one first; inside of a hole of a string the braces, too.
for (const kind of Object.values(KINDS)) {
  const { line = [], blocks = [], strings = [] } = kind;
  const signs = [...blocks.map(item => escapes(item.open)), ...strings.map(item => item.sign ?? escapes(item.open)), ...line.map(escapes), ...kind.hasPatterns ? ['/'] : [], ...kind.hasTags ? ['<'] : []].sort((one, other) => other.length - one.length);
  kind.signs = signs.length ? new RegExp(signs.join('|'), 'gu') : undefined;
  kind.inHole = new RegExp([...signs, '[{}]'].join('|'), 'gu');
  for (const string of strings) string.stops = string.sign ? undefined : new RegExp([...string.escape ? [`${escapes(string.escape)}[^]`] : [], ...string.isTwice ? [escapes(string.close + string.close)] : [], ...string.holes ? [escapes(string.holes)] : [], escapes(string.close)].join('|'), 'gu');
}
// How far back a sign looks: a whole line may stand in front of it, and a file may be one line.
const NEAR = 60;
// Behind these a slash begins a pattern and is no division.
const PATTERN_BEFORE = /(?:^|[(,=:[!&|?{};+\-*%~^>]|(?:^|[^\w$.])(?:return|typeof|case|in|of|do|else|void|throw))\s*$/u;
// Behind them "<" begins a tag, but not the names of types: "<T,", "<T extends", and "<T>(" where no tag ends in the line.
const TAG = /<(?:>|[\p{ID_Start}_$][\p{ID_Continue}$.:-]*(?![\p{ID_Continue}$.:-])(?!\s*[,=]|\s+extends\b))/yu, TYPE_NAME = /<\p{Lu}[\p{ID_Continue}$]*>\(/yu;
const inTag = /\/\/|\/\*|\/>|[<>{"']/gu;
const brackets = { '[': ']', '(': ')', '{': '}', '<': '>' };

/** Reads one text from its first line to its last. */
class Comments {
  constructor(name) { Object.assign(this, { name, kind: KINDS[name], holes: [], count: 0, lost: new Set() }); }

  /**
   * The comments of the next line. start and end are the words, end with the closing sign where the original counts it. id: the comment, which may have begun in an earlier line;
   * opening: where the words of its first line begin. hasStar: a star at the beginning is a sign. isAlone: a comment below it is no further line of this one.
   */
  read(line) {
    this.pieces = []; this.lost.clear(); this.lastEnd = undefined;
    const { name } = this;
    if (name === 'plain') return [{ start: 0, end: line.length, id: 1, opening: 0, isAlone: true }];
    if (name === 'markdown' && this.fenced(line)) return this.pieces;
    if (name === 'yaml' && this.scalar(line)) return this.pieces;
    if (name === 'shell' && this.here !== undefined) { if (line.trim() === this.here) this.here = undefined; return this.pieces; }
    if (name === 'http' && !this.request(line)) return this.pieces;
    if (name === 'properties') { const isValue = this.goesOn; this.goesOn = /(?:^|[^\\])(?:\\\\)*\\$/u.test(line) && (isValue || !/^\s*[#!]/u.test(line)); if (isValue) return this.pieces; }
    if (this.kind.isPage) this.page(line); else this.scan(line, 0, line.length, this.kind);
    if (name === 'yaml' && !this.string && !this.block) { const written = line.slice(0, this.pieces[0]?.at ?? line.length); if (/(?:[:-]|^|\s[!&]\S+)\s*[|>][-+\d]*\s*$/u.test(written)) this.deeper = /^\s*/u.exec(line)[0].length; }
    if (name === 'shell' && !this.string) this.here = /(?:^|[^<])<<-?\s*(["']?)([A-Za-z_][\w.-]*)\1/u.exec(line.slice(0, this.pieces[0]?.at ?? line.length))?.[2];
    return this.pieces;
  }

  // Whether a line of a request may have a comment: those before it, the headers, and what stands between them and the body. The line of the address
  // has none, nor have those that stand further in and go on with it, the body and the scripts.
  request(line) {
    const words = line.trim(), isComment = /^(?:#|\/\/)/u.test(words), isIn = this.part;
    if (line.startsWith('###')) { this.part = undefined; return false; }
    if (isIn === 'script') { if (words.includes('%}')) this.part = undefined; return false; }
    if (isIn === 'headers') { if (!words) this.part = 'end'; return Boolean(words) && !/^\s/u.test(line); }
    if (!words || isIn === 'body') return false;
    if (isComment) return true;
    if (isIn === 'end') this.part = 'body'; else if (/^<\s*\{%/u.test(words)) { if (!words.includes('%}')) this.part = 'script'; } else if (!/^[@<]/u.test(words)) this.part = 'headers';
    return false;
  }

  // Code between fences is a language of its own, and [//]: # (…) is a comment that no reader sees.
  fenced(line) {
    const fence = /^\s{0,3}(`{3,}|~{3,})/u.exec(line)?.[1];
    if (this.fence) { if (fence?.startsWith(this.fence)) this.fence = undefined; return true; }
    if (this.block) return false;
    if (fence) { this.fence = fence; return true; }
    const note = /^\[\/\/\]:\s*#\s*\((.*)\)\s*$/u.exec(line), start = note && line.indexOf('(') + 1;
    if (note) this.pieces.push({ start, end: start + note[1].length, at: 0, id: ++this.count, opening: start, isAlone: true });
    return Boolean(note);
  }
  // The text of "key: |" is deeper than its key.
  scalar(line) {
    if (this.deeper === undefined) return false;
    if (!line.trim() || /^\s*/u.exec(line)[0].length > this.deeper) return true;
    this.deeper = undefined; return false;
  }

  // Scripts and styles inside of a page have their own comments, whose signs the original does not know there.
  page(line) {
    let at = 0;
    while (at < line.length) {
      const { inner } = this;
      if (inner) {
        const end = inner.end.exec(line.slice(at)), to = end ? at + end.index : line.length;
        if (inner.reader) { inner.reader.pieces = this.pieces; inner.reader.count = this.count; inner.reader.lost = this.lost; inner.reader.scan(line, at, to, inner.reader.kind, true); this.count = inner.reader.count; }
        if (!end) return;
        this.inner = undefined; at = to; continue;
      }
      if (this.block || this.string) { at = this.scan(line, at, line.length, this.kind, false, true); continue; }
      if (this.tag !== undefined) {
        const rest = /"|'|>/u.exec(line.slice(at));
        if (this.value) { const to = line.indexOf(this.value, at); if (to < 0) return; this.value = undefined; at = to + 1; continue; }
        this.tag += line.slice(at, rest ? at + rest.index : line.length);
        if (!rest) { this.tag += ' '; return; }
        at += rest.index + 1;
        if (rest[0] !== '>') { this.value = rest[0]; const to = line.indexOf(rest[0], at); if (to > 0) this.tag += line.slice(at, to); continue; }
        const own = /^<(script|style|textarea|title)\b/iu.exec(this.tag)?.[1].toLowerCase(), said = own && /\b(?:type|lang)\s*=\s*([\w./+-]+)/iu.exec(this.tag)?.[1];
        const isPart = own && !/\/\s*$/u.test(this.tag); this.tag = undefined;
        if (isPart) {
          const kind = own === 'script' ? !said || /script|module|babel|^[jt]sx?$/iu.test(said) ? 'script' : /json/iu.test(said) ? 'json' : undefined : own === 'style' ? /scss|less|sass/iu.test(said ?? '') ? 'scss' : 'css' : undefined;
          this.inner = { end: new RegExp(`</${own}\\b`, 'iu'), reader: kind && new Comments(kind) };
        }
        continue;
      }
      const next = /<!--|<%--|<!\[CDATA\[|<\/?[a-z]/iu.exec(line.slice(at));
      if (!next) return;
      at += next.index;
      if (/^<\/?[a-z]/iu.test(next[0])) { this.tag = next[0]; at += next[0].length; } else at = this.scan(line, at, line.length, this.kind, false, true);
    }
  }

  /** isRaw: see KINDS. isOne: ends behind the first comment or string. Gives back where it ended. */
  scan(line, at, to, kind, isRaw = kind.isRaw === true, isOne = false) {
    const alone = kind.isAlone === true;
    while (at < to) {
      const { block: open, string, markup } = this;
      if (open) { at = this.closed(line, at, to, kind); if (this.block) return to; if (isOne) return at; continue; }
      if (string) {
        const { stops } = string; let end = -1;
        if (!stops) { const from = line.indexOf(string.close, at); end = from < 0 || from >= to ? -1 : from + string.close.length; }
        else for (stops.lastIndex = at; ;) {
          const stop = stops.exec(line); if (!stop || stop.index >= to) break;
          if (stop[0] === string.close) { end = stops.lastIndex; break; }
          if (stop[0] === string.holes) { this.holes.push({ string, depth: 0 }); this.string = undefined; at = stops.lastIndex; break; }
        }
        if (string && !this.string) continue;
        if (end < 0) break;
        this.string = undefined; at = end; if (isOne) return at; continue;
      }
      if (markup && !markup.isTag) { at = this.words(line, at, to); continue; }
      const signs = markup ? inTag : this.holes.length ? kind.inHole : kind.signs; if (!signs) return to;
      signs.lastIndex = at; const found = signs.exec(line); if (!found || found.index >= to) break;
      const sign = found[0], { index } = found; at = index + sign.length;
      if (markup && !sign.startsWith('/') || sign === '/>') { this.tag(sign); continue; }
      if (sign === '{') { this.holes.at(-1).depth++; continue; }
      if (sign === '}') { const hole = this.holes.at(-1); if (hole.depth) hole.depth--; else { this.holes.pop(); this.string = hole.string; this.markup = hole.markup; } continue; }
      if (sign === '/') { if (PATTERN_BEFORE.test(line.slice(Math.max(0, index - NEAR), index))) at = this.patternEnd(line, index) ?? at; continue; }
      if (sign === '<') { TAG.lastIndex = TYPE_NAME.lastIndex = index; if (PATTERN_BEFORE.test(line.slice(Math.max(0, index - NEAR), index)) && TAG.test(line) && !(TYPE_NAME.test(line) && (this.lastEnd ??= line.lastIndexOf('</')) < index)) this.markup = { isTag: true, open: 0, types: 0 }; continue; }
      if (kind.line?.includes(sign)) {
        if (kind.isFirst && line.slice(0, index).trim()) break;
        if (kind.before && !kind.before.test(line.slice(Math.max(0, index - 1), index))) continue;
        let start = at; while (line[start] === sign.at(-1)) start++;
        this.pieces.push({ start: Math.min(start, to), end: to, at: index, id: ++this.count, opening: start, isAlone: alone || isRaw }); at = to; break;
      }
      const block = kind.blocks?.find(item => item.open === sign);
      if (block) {
        let start = at; if (block.close[0] === '*') while (line[start] === '*' && line[start + 1] !== '/') start++;
        this.block = { ...block, at: index, id: ++this.count, start, opening: start, depth: 0, isRaw: isRaw || kind.isDocRaw === true && start > at, hasStar: !isRaw && block.close[0] === '*', isAlone: isRaw }; at = start; continue;
      }
      // An apostrophe inside of a word is none that opens a string.
      if (this.name === 'shell' && line[index - 1] === '\\' || this.name === 'yaml' && !/(?:^|[:,[{?-])\s*$/u.test(line.slice(Math.max(0, index - NEAR), index))) continue;
      const own = kind.strings.find(item => item.open === sign) ?? kind.strings.find(item => item.sign);
      this.string = own.sign ? { lines: true, close: (brackets[sign.at(-1)] ?? sign.at(-1)) + '\'' } : own;
    }
    // Most strings end with their line, also one whose end is not written yet.
    if (this.string && !this.string.lines) this.string = undefined;
    const lost = this.holes.findIndex(hole => hole.string && !hole.string.lines); if (lost >= 0) this.holes.length = lost;
    return to;
  }
  /** Where the pattern ends that begins with this slash. A bracket behind which none ended is not read again: a line may be a whole file. */
  patternEnd(line, index) {
    const seen = [];
    for (let at = index + 1, isIn = false; at < line.length; at++) {
      const sign = line[at];
      if (sign === '\\') at++;
      else if (sign === '[' || sign === ']') { if (this.lost.has(at)) break; seen.push(at); isIn = sign === '['; }
      else if (sign === '/' && !isIn) return at > index + 1 ? at + 1 : undefined;
    }
    for (const at of seen) this.lost.add(at);
    return undefined;
  }
  // A sign inside of a tag. markup: isTag, isEnd: it is "</…>"; open: how many elements are; types: the brackets of "<Box<string>".
  tag(sign) {
    const { markup } = this;
    if (sign === '{') { this.holes.push({ markup, depth: 0 }); this.markup = undefined; }
    else if (sign === '<') markup.types++;
    else if (sign === '>' && markup.types) markup.types--;
    else if (sign === '>' || sign === '/>') { markup.isTag = false; markup.open += sign === '/>' ? 0 : markup.isEnd ? -1 : 1; if (markup.open < 1) this.markup = undefined; }
    else this.string = { lines: true, close: sign };
  }
  // The text between two tags, word by word.
  words(line, at, to) {
    const { markup } = this, next = line.slice(at, to).search(/[{<]/u), end = next < 0 ? to : at + next;
    for (const { 0: word, index } of line.slice(at, end).matchAll(/&#?\w+;|(?:(?!&#?\w+;)\S)+/gu)) this.pieces.push({ start: at + index, end: at + index + word.length, at: at + index, id: ++this.count, opening: at + index, isAlone: true });
    if (next < 0) return to;
    if (line[end] === '{') this.tag('{'); else Object.assign(markup, { isTag: true, isEnd: line[end + 1] === '/', types: 0 });
    return end + (markup.isEnd && line[end] === '<' ? 2 : 1);
  }
  // The rest of a comment that is open, up to its end or that of the line.
  closed(line, at, to, kind) {
    const open = this.block, { close } = open; let end = -1;
    if (kind.isNested) { const signs = /\/\*|\*\//gu; signs.lastIndex = at; for (let sign; (sign = signs.exec(line)) && sign.index < to;) { if (sign[0] === '/*') open.depth++; else if (open.depth) open.depth--; else { end = sign.index; break; } } }
    else { end = line.indexOf(close, at); if (end >= to) end = -1; }
    const stop = end < 0 ? to : end;
    this.pieces.push({ start: at, end: end >= 0 && open.isRaw ? end + close.length : stop, at: open.at ?? at, id: open.id, opening: open.opening, hasStar: open.hasStar, isAlone: open.isAlone });
    open.at = undefined; if (end >= 0) this.block = undefined;
    return end < 0 ? to : end + close.length;
  }
}

module.exports = { Comments, kindOfFile, kindOfLanguage };
