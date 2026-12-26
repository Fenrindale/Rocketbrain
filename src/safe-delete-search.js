'use strict';

// What still uses the files and folders that a Safe Delete is about to delete, as far as the texts of the project tell it: the classes in
// them, the paths that lead to them, and their names in comments, strings and other files (docs/desktop-04970-safe-delete.md). Nothing
// here knows the editor or the Java engine; src/safe-delete-vscode.js adds the usages the engine names.
const fs = require('node:fs/promises');
const path = require('node:path');
const { javaFile } = require('./java/java-syntax');
const { packageOf } = require('./java/usage-target');
const { contained } = require('./project-files');

const MAX_FILES = 100_000, MAX_BYTES = 16 * 1024 * 1024, AT_ONCE = 24;
// Folders no source stands in, and those a build writes. A package of a source root may have a name of the second kind.
const NEVER = new Set(['.git', '.hg', '.svn', '.idea', '.gradle', '.metadata', '.vscode-test', 'node_modules']), OUTPUT = new Set(['target', 'build', 'out', 'bin', 'dist', 'test-output']);
// Scripts of the project stand in folders of these names too, with nothing below them.
const SCRIPTS = new Set(['bin', 'build']);
const NOT_TEXT = /\.(?:class|jar|zip|gz|7z|war|ear|png|jpe?g|gif|ico|bmp|webp|pdf|woff2?|ttf|otf|exe|dll|so|dylib|sqlite|db|mp[34]|iml)$/iu;
const JAVA = /\.java$/iu, CODE = /\.(?:java|kts?|groovy|gradle|scala)$/iu, SCRIPT = /\.(?:[cm]?[jt]sx?|vue|css|scss|less)$/iu;
// What a script, a page or a bundle of texts may be named without. The first ones are the scripts that stand for their folder as index.
const ENDINGS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.css', '.scss', '.less', '.html', '.htm', '.jsp', '.ftl', '.ftlh', '.hbs', '.mustache', '.properties'], INDEXES = ENDINGS.slice(0, 9).map(ending => '/index' + ending);
const BUNDLE = /\.properties$/iu, isIndex = file => SCRIPT.test(file) && /^index\./iu.test(path.basename(file));
// AROUND: how far a path is looked for on both sides of a name. MOST: after so many places in one file no more are looked for.
const WORD = /^[\p{L}\p{Nl}_$]/u, STOP = /[\s"'`<>()[\]{}|*?:;,=!#&“”‘’「」『』《》〈〉]/u, AROUND = 512, MOST = 2000;
// What Korean writes right behind a name. The name ends before it, as before a blank.
const PARTICLE = '(?:은|는|이|가|을|를|의|에|로|으로|와|과|도|만|나|이나|에서|에게|에는|에도|에만|에서는|에서도|로는|로만|으로는|부터|까지|처럼|보다|마다|하고|라는|이라는|라고|이라고|란|이란|다|이다|입니다|랑|이랑|며|이며|고|이고|인|용|등)';
const ONLY_PARTICLE = RegExp(`^${PARTICLE}[.!?]*$`, 'u'), WITH_PARTICLE = RegExp(`^(.+?)${PARTICLE}$`, 'u');
const isWindows = process.platform === 'win32';
const keyOf = file => isWindows ? path.resolve(file).toLowerCase() : path.resolve(file);
const literal = text => text.replace(/[\\^$.*+?()[\]{}|/]/gu, '\\$&');

async function inParts(list, work, check) {
  for (let at = 0; at < list.length; at += AT_ONCE) { check(); await Promise.all(list.slice(at, at + AT_ONCE).map(work)); }
  check();
}

/** Every file below the folders, one folder after the other, without going through a link. links: those that were met; unread: folders that could not be read. */
async function listFiles(starts, roots, { check = () => {}, limit = MAX_FILES } = {}) {
  const files = new Map(), folders = new Set(), links = [], unread = [];
  let isCut = false, count = 0;
  async function walk(folder, own) {
    const id = keyOf(folder); if (folders.has(id) || isCut) return;
    folders.add(id); check();
    let entries; try { entries = await fs.readdir(folder, { withFileTypes: true }); } catch (error) { if (error.code !== 'ENOENT') unread.push(folder); return; }
    const isSource = roots.some(root => contained(root, folder)), below = [];
    for (const entry of entries) {
      const file = path.join(folder, entry.name);
      if (entry.isSymbolicLink()) links.push(file);
      else if (entry.isDirectory()) { if (!NEVER.has(entry.name) && (isSource || !OUTPUT.has(entry.name) || SCRIPTS.has(entry.name) && await isHandmade(file))) below.push(walk(file, own)); }
      else if (entry.isFile()) { if (count >= limit) { isCut = true; break; } count++; own.push(file); }
    }
    await Promise.all(below);
  }
  for (const start of starts) { const own = []; await walk(start, own); for (const file of own.sort((a, b) => a < b ? -1 : 1)) files.set(keyOf(file), file); }
  return { files, folders, links, unread, isCut };
}
/** Whether a folder has scripts only: a build writes classes, or folders for them. */
const isHandmade = folder => fs.readdir(folder, { withFileTypes: true }).then(entries => entries.every(entry => entry.isFile() && !/\.(?:class|jar)$/iu.test(entry.name)), () => true);
/** Whether a path is a link, or is reached through one below the folder of the project. */
async function isLinked(file, top) {
  for (let at = file; contained(top, at) && keyOf(at) !== keyOf(top); at = path.dirname(at)) if ((await fs.lstat(at)).isSymbolicLink()) return true;
  return false;
}
/**
 * The text of a file with what stampOf needs. No text for a picture or an archive; isLarge for a text that is not read.
 * decode: gives the text in the encoding of the editor, for a file that is not in UTF-8.
 */
async function readFile(file, decode) {
  const handle = await fs.open(file);
  try {
    const { mtimeMs, size } = await handle.stat(), isLarge = size > MAX_BYTES, data = isLarge ? (await handle.read(Buffer.alloc(8000), 0, 8000, 0)).buffer : await handle.readFile(), isWide = data[0] === 0xff && data[1] === 0xfe;
    if (!isWide && data.subarray(0, 8000).includes(0)) return { mtimeMs, size };
    if (isLarge) return { mtimeMs, size, isLarge };
    const text = isWide ? data.toString('utf16le', 2) : data.toString('utf8').replace(/^\ufeff/u, '');
    return { mtimeMs, size, text: decode && !isWide && text.includes('\ufffd') ? await decode(file, data) : text };
  } finally { await handle.close(); }
}
/** What a file has to be the same in for a search to be still true. The engine may set the date of a file anew, without the parts of a millisecond. */
const stampOf = ({ mtimeMs, size }) => `${Math.round(mtimeMs)}:${size}`;

// ---- Classes ----
// The other languages of the JVM are read line by line: only what begins at the start of a line can be named from another file.
const DECLARED = /^(?:(?:public|internal|protected|open|abstract|sealed|final|data|value|inline|enum|annotation|expect|actual|suspend|operator|infix|tailrec|external|implicit|const|lateinit|case|static|@\w+)\s+)*(class|interface|object|trait|record|typealias|fun|va[lr])\s+(?:<[^>\n]*>\s*)?(?:[\w.<>?, ]+\.)?`?([\p{L}_$][\p{L}\p{N}_$]*)/gmu;
// The names a documentation comment links to.
const LINKED = /(?:\{@(?:link|linkplain|value)|@(?:see|throws|exception))\s+([\p{L}\p{Nl}_$][\p{L}\p{N}_$.]*)/gu;
const packageIn = (file, text) => (JAVA.test(file) ? packageOf(text) : /^[ \t]*package\s+([\p{L}\p{N}_$.`]+)/mu.exec(text)?.[1].replaceAll('`', '')) ?? '';
/**
 * The types a source declares for other files: { name, package, fullName, at, isJava, isMember }. isMember: a function or a value outside
 * of a class. Java finds those of a Kotlin file in a class that is named after the file.
 */
function declaredTypes(file, text) {
  const isJava = JAVA.test(file), own = packageIn(file, text); if (!isJava && !/\.(?:kt|groovy|scala)$/iu.test(file)) return [];
  const found = isJava ? javaFile(text).parts.filter(node => node.type === 'type' && !node.parent && node.name).map(node => [text.slice(...node.name), node.name[0]])
    : [...text.matchAll(DECLARED)].map(match => [match[2], match.index + match[0].length - match[2].length, /^(?:fun|va[lr])$/u.test(match[1])]);
  const member = found.find(([, , isMember]) => isMember), stem = path.parse(file).name;
  if (member && /\.kt$/iu.test(file)) found.push([/^[ \t]*@file:JvmName\(\s*"([^"]+)"/mu.exec(text)?.[1] ?? `${stem[0].toUpperCase()}${stem.slice(1).replace(/[^\p{L}\p{N}_$]/gu, '_')}Kt`, member[1]]);
  return found.map(([name, at, isMember]) => ({ name, package: own, fullName: own ? `${own}.${name}` : name, at, isJava, ...isMember && { isMember } }));
}

/**
 * Where a Java file names one of the wanted types: named: those whose name is a word of its code at all; places: [type, start, end] where
 * the package of the file and its imports make that name the type; imports: [package, start, end] of the imports of whole packages.
 */
function javaUses(text, wanted, packages) {
  const { tokens, parts } = javaFile(text), value = index => tokens[index]?.value, isWord = index => WORD.test(value(index) ?? '');
  const named = new Set(), places = [], imports = [], single = new Map(), whole = new Set([packageOf(text) ?? '']);
  for (let index = 0; index < tokens.length && !['class', 'interface', 'enum', '{'].includes(value(index)); index++) {
    if (value(index) !== 'import') continue;
    const isStatic = value(index + 1) === 'static', first = index + (isStatic ? 2 : 1), names = []; let at = first;
    while (isWord(at)) { names.push(value(at)); at++; if (value(at) !== '.') break; at++; }
    if (isStatic) continue;
    if (value(at) !== '*') { single.set(names.at(-1), names.join('.')); continue; }
    whole.add(names.join('.')); if (packages.has(names.join('.'))) imports.push([names.join('.'), tokens[first].start, tokens[at].end]);
  }
  // A module names the packages that others may see.
  if (packages.size && /^\s*(?:open\s+)?module\s/mu.test(text)) tokens.forEach((token, index) => {
    if (!['exports', 'opens'].includes(token.value)) return; const names = []; let at = index + 1;
    while (isWord(at)) { names.push(value(at)); at++; if (value(at) !== '.') break; at++; }
    if (packages.has(names.join('.'))) imports.push([names.join('.'), tokens[index + 1].start, tokens[at - 1].end]);
  });
  const declared = new Set(parts.filter(node => node.type === 'type' && node.name).map(node => text.slice(...node.name)));
  const isSeen = type => !declared.has(type.name) && (single.has(type.name) ? single.get(type.name) === type.fullName : whole.has(type.package)), typesOf = name => (wanted.get(name) ?? []).filter(type => !type.isMember);
  tokens.forEach((token, index) => {
    for (const type of typesOf(token.value)) {
      named.add(type);
      const before = []; let at = index;
      while (value(at - 1) === '.' && isWord(at - 2)) { before.unshift(value(at - 2)); at -= 2; }
      if (value(at - 1) === '.' || value(at - 1) === '::') continue;
      // A name in front of a bracket is a call, unless something is made, annotated or taken apart with it.
      const isType = before.length ? before.join('.') === type.package : !(value(index + 1) === '(' && !['new', '@', 'case', 'instanceof', ','].includes(value(index - 1))) && isSeen(type);
      if (isType) places.push([type, token.start, token.end]);
    }
  });
  const code = text.includes('{@') || text.includes('@') && /@(?:see|throws|exception)\s/u.test(text) ? new Set(tokens.map(token => token.start)) : undefined;
  for (const match of code ? text.matchAll(LINKED) : []) {
    const names = match[1].split('.'); let start = match.index + match[0].length - match[1].length; if (code.has(start)) continue;
    for (const [index, name] of names.entries()) {
      for (const type of typesOf(name)) { named.add(type); if (index ? names.slice(0, index).join('.') === type.package : isSeen(type)) places.push([type, start, start + name.length]); }
      start += name.length + 1;
    }
  }
  return { named, places, imports };
}
/** The same for a source of another language, whose code isn't told from its strings. Lines that are comments don't count. */
function otherUses(text, wanted, packages, own) {
  const places = [], imports = [], whole = new Set([own]);
  for (const match of text.matchAll(/^[ \t]*import\s+(?:static\s+)?([\p{L}\p{N}_$.`]+?)\.(?:\*|_|\{)/gmu)) {
    const name = match[1].replaceAll('`', ''), start = match.index + match[0].indexOf(match[1]);
    whole.add(name); if (packages.has(name)) imports.push([name, start, start + match[1].length]);
  }
  // A function or a value may have the name of something the file has itself.
  const isOwn = type => type.isMember && RegExp(`(?:\\b(?:va[lr]|fun|def)\\s+|[(,]\\s*)${literal(type.name)}\\s*[:=(,)]`, 'u').test(text), isNamed = type => RegExp(`\\b${literal(type.fullName)}\\b`, 'u').test(text);
  const seen = new Map(), isSeen = type => { if (!seen.has(type)) seen.set(type, isNamed(type) || whole.has(type.package) && !isOwn(type)); return seen.get(type); };
  for (const match of text.matchAll(/[\p{L}_$][\p{L}\p{N}_$]*/gu)) for (const type of wanted.get(match[0]) ?? []) {
    const { index } = match, line = text.slice(text.lastIndexOf('\n', index - 1) + 1, index); if (/^\s*(?:\/\/|\/?\*)/u.test(line)) continue;
    const isWhole = type.package && text.slice(0, index).endsWith(`${type.package}.`);
    if (isWhole || text[index - 1] !== '.' && isSeen(type)) places.push([type, index, index + match[0].length]);
  }
  return { named: new Set(places.map(([type]) => type)), places, imports };
}
/**
 * Where a configuration names a class or a package for the program that reads it: { start, end, type } or { start, end, package }. That is
 * a value of an XML file that is nothing but names, and a line of the files that name the classes of a service.
 */
const SERVICES = /(?:[\\/]META-INF[\\/]services[\\/][^\\/]+|\.factories|\.imports)$/iu, isConfiguration = file => /\.xml$/iu.test(file) || SERVICES.test(file);
function configuredUses(file, text, types, packages) {
  const isXml = /\.xml$/iu.test(file), found = [], all = new Map(types.filter(type => type.package && !type.isMember).map(type => [type.fullName, type])); if (!all.size && !packages.size) return found;
  const values = isXml ? text.matchAll(/<!--(?:[^]*?-->|[^]*)|(?<![\w:.-])([\w:.-]+)\s*=\s*(["'])([^"'<]*)\2|>([^<>]+)(?=<)/gu) : text.matchAll(/^()()([^#\r\n]+)/gmu);
  for (const match of values) {
    const value = match[3] ?? match[4]; if (!value || isXml && value.split(/[,;]/u).some(part => /\S\s+\S/u.test(part))) continue;
    const from = match.index + match[0].lastIndexOf(value);
    for (const { 0: word, index } of value.matchAll(/[\p{L}_$][\p{L}\p{N}_]*(?:[.$][\p{L}_][\p{L}\p{N}_]*)*/gu)) {
      const start = from + index, names = word.split(/[.$]/u); if (/[\p{L}\p{N}.\\/-]/u.test(text[start - 1] ?? '')) continue;
      if (packages.has(word) && (names.length > 1 || /package/iu.test(match[1] ?? ''))) { found.push({ start, end: start + word.length, package: word }); continue; }
      for (let count = names.length; count; count--) { const type = all.get(names.slice(0, count).join('.')); if (type) { found.push({ start, end: start + type.fullName.length, type }); break; } }
    }
  }
  return found;
}

// ---- Paths and names ----
/**
 * The path a text has around one of its names: from where a word begins to where it ends, and all that stands between the same quotes.
 * Nothing in an address of the web, which leads somewhere else.
 */
function pathsAround(text, start, end) {
  const front = text.slice(Math.max(0, start - AROUND), start), back = text.slice(end, end + AROUND); let from = front.length, to = 0;
  while (from > 0 && !STOP.test(front[from - 1])) from--;
  if (/(?:https?|wss?|ftp):$/iu.test(front.slice(0, from)) && front.startsWith('//', from)) return [];
  if (front[from - 1] === ':' && /[\\/]/u.test((front + text[start])[from]) && /(?:^|[^\p{L}\p{N}])[a-z]$/iu.test(front.slice(Math.max(0, from - 3), from - 1))) from -= 2;
  while (to < back.length && !STOP.test(back[to])) to++;
  if (ONLY_PARTICLE.test(back.slice(0, to))) to = 0;
  while (to > 0 && back[to - 1] === '.') to--;
  const name = text.slice(start, end), found = [front.slice(from) + name + back.slice(0, to)], open = Math.max(...['"', "'", '`', '('].map(sign => front.lastIndexOf(sign))), sign = front[open], close = open < 0 ? -1 : back.indexOf(sign === '(' ? ')' : sign);
  if (found[0].startsWith('@')) found.push(found[0].slice(1));
  if (close >= 0) { const inside = front.slice(open + 1) + name + back.slice(0, close); if (!/[\r\n]/u.test(inside)) found.push(inside); }
  return found;
}
/** A name as it stands in a path and in a link, where only its blanks may be written with signs. */
const spellings = name => [...new Set([name, encodeURI(name), name.replaceAll(' ', '%20')])];
const plainPath = text => { let clean = text; try { clean = decodeURI(text); } catch { /* A sign of percent that means itself. */ } return clean.replace(/\\+/gu, '/').replace(/^file:\/*(?=\/|[a-z]:)/iu, ''); };

/**
 * Finds in one text after the other what leads to the entries that go away. entries: { file, directory }; bases: the folders a path may
 * begin in; files, folders: what the project has, by keyOf. A path that leads to something else isn't a usage.
 */
function createPathFinder(entries, { bases, files, folders }) {
  const anchors = new Map(), stems = new Map(), gone = entries.map(entry => ({ ...entry, parts: keyOf(entry.file).split(path.sep) }));
  const isThere = file => ['', ...ENDINGS, ...INDEXES].some(ending => files.has(keyOf(file + ending)));
  const plain = name => isWindows ? name.toLowerCase() : name, add = (map, name, entry) => { map.set(plain(name), [...map.get(plain(name)) ?? [], entry]); };
  for (const entry of gone) {
    const name = path.basename(entry.file); for (const item of spellings(name)) add(anchors, item, entry);
    // A bundle in a folder is named with points, so the name of the folder does not lead to it.
    for (const file of entry.directory ? [...files.values()].filter(item => BUNDLE.test(item) && contained(entry.file, item)) : ENDINGS.includes(path.extname(name).toLowerCase()) ? [entry.file] : [])
      add(stems, isIndex(file) ? path.basename(path.dirname(file)) : path.parse(file).name, { file, parts: keyOf(file).split(path.sep), entry });
    // Paths begin below a source or resource folder, so the folder that holds it is not in them.
    for (const base of entry.directory ? bases.filter(root => contained(entry.file, root)) : []) {
      const depth = keyOf(base).length + 1;
      for (const file of files.values()) if (contained(base, file) && keyOf(file) !== keyOf(base)) add(anchors, file.slice(depth).split(path.sep)[0], entry);
    }
  }
  for (const map of [anchors, stems]) for (const [name, list] of map) map.set(name, [...new Set(list)]);
  const pattern = names => names.length ? new RegExp(`(?<![\\p{L}\\p{N}_$-])(?:${names.sort((a, b) => b.length - a.length).map(literal).join('|')})(?=${PARTICLE}?(?![\\p{L}\\p{N}_$-]))`, isWindows ? 'giu' : 'gu') : undefined;
  const words = pattern([...anchors.keys()]), short = pattern([...stems.keys()]), isInside = (entry, file) => entry.directory ? contained(entry.file, file) : keyOf(entry.file) === keyOf(file);
  /** 'here' when a path of a file in a folder leads to the entry, 'other' when it leads to something that stays. isScript: whether an alias of scripts may begin it. */
  function leads(entry, folder, given, isScript = false) {
    const clean = plainPath(given), names = clean.split('/').filter(part => part && part !== '.'); if (!names.length) return undefined;
    if (/^[a-z]:\//iu.test(clean)) return isInside(entry, clean) ? 'here' : 'other';
    const isTop = clean.startsWith('/'), below = names.join(path.sep);
    if (!isTop) { const near = path.resolve(folder, below); if (isInside(entry, near)) return 'here'; if (files.has(keyOf(near)) || folders.has(keyOf(near))) return 'other'; }
    if (isTop && isInside(entry, clean) || bases.some(base => isInside(entry, path.resolve(base, below)))) return 'here';
    // Two names in a row say enough, wherever the path begins, or one with something behind it that the folder has.
    // Only the build knows which folder an alias of scripts means: @/a and ~/a, or @web/a and $web/a, which may be the name of the folder too.
    const parts = names.filter(part => part !== '..').map(plain), alias = isScript && /^[@~$]/u.test(parts[0] ?? '') ? parts[0].slice(1) : undefined;
    for (const own of alias === undefined ? [parts] : [...alias ? [[alias, ...parts.slice(1)]] : [], parts.slice(1)]) for (let at = own.lastIndexOf(entry.parts.at(-1)); at >= 0; at = at ? own.lastIndexOf(entry.parts.at(-1), at - 1) : -1) {
      const front = own.slice(0, at + 1), behind = own.slice(at + 1); if (front.some((part, index) => part !== entry.parts.at(index - front.length)) || !entry.directory && behind.length) continue;
      if (front.length > 1 || alias === '' && !behind.length && !isAbove(entry) || behind.length && isThere(path.join(entry.file, ...behind))) return 'here';
    }
    return bases.some(base => files.has(keyOf(path.resolve(base, below))) || folders.has(keyOf(path.resolve(base, below)))) ? 'other' : undefined;
  }
  /** Whether the same name stands further up as well: one name behind an alias means that one then, unless this one is right in src. */
  function isAbove({ parts }) { return parts.at(-2) !== 'src' && parts.some((_part, index) => index > 0 && index < parts.length - 1 && [files, folders].some(all => all.has([...parts.slice(0, index), parts.at(-1)].join(path.sep)))); }
  /** Whether a path without an ending leads to a file. A bundle of texts may be named like a class, in code between quotes only, and never from the top. */
  function leadsShort(item, file, text, start, end, given) {
    const isBundle = BUNDLE.test(item.file), isDotted = isBundle && !given.includes('/'); if (isBundle && given.startsWith('/') || isDotted && (CODE.test(file) || SCRIPT.test(file)) && !/["'`]/u.test(text[end - given.length - 1] ?? '')) return false;
    const asked = isDotted ? given.replaceAll('.', '/') : given; if (!asked.includes('/') && !(isBundle && /\bgetBundle\(\s*"$/u.test(text.slice(Math.max(0, start - 40), start)))) return false;
    return leads(item, path.dirname(file), asked + (isIndex(item.file) ? '/' + path.basename(item.file) : path.extname(item.file)), SCRIPT.test(file)) === 'here';
  }
  /** Places as { start, end, entry, isPath }; without isPath only the name stands there. */
  return (file, text) => {
    const folder = path.dirname(file), isScript = SCRIPT.test(file), found = [], take = (start, end, item) => { if (item && !found.some(other => other.start < end && start < other.end)) found.push({ start, end, entry: item.entry, isPath: true }); };
    for (const match of words ? text.matchAll(words) : []) {
      if (found.length >= MOST) break;
      const start = match.index, end = start + match[0].length, given = pathsAround(text, start, end), isPathlike = given.some(item => /[\\/]/u.test(item));
      for (const entry of anchors.get(plain(match[0])) ?? []) {
        const names = spellings(path.basename(entry.file)), isName = names.some(item => plain(item) === plain(match[0])); if (!isName && !isPathlike) continue;
        const answers = given.map(item => leads(entry, folder, item, isScript));
        if (answers.includes('here')) {
          // A name that stands alone is a path between quotes, brackets or behind an @, and a word like others in a sentence.
          if (isPathlike || !entry.directory && path.extname(entry.file) && /["'`(<=@]/u.test(text[start - 1] ?? '') && /^["'`)>#?;,\s]?$/u.test(text[end] ?? '')) { found.push({ start, end, entry, isPath: true }); break; }
        } else if (answers.includes('other')) continue;
        // A name without a path is a word, and words differ in their capital letters.
        if (!names.includes(match[0])) continue;
        if (entry.directory ? standsAlone(text, start, end) : !(text[start - 1] === '.' && /[\p{L}\p{N}]/u.test(text[start - 2] ?? '')) && !/^\.[\p{L}\p{N}]/u.test(text.slice(end, end + 2))) { found.push({ start, end, entry }); break; }
      }
    }
    const hasImports = isScript || /\.(?:html?|mdx?)$/iu.test(file), indexes = hasImports ? [...stems.values()].flat().filter(item => isIndex(item.file)) : [];
    // The index of a folder that is imported by nothing but . or ..
    if (indexes.length) for (const match of text.matchAll(/\b(?:from|import|require)\s*\(?\s*(["'`])(\.{1,2}(?:\/\.\.)*)\/?\1/gu)) {
      const start = match.index + match[0].indexOf(match[1]) + 1, own = keyOf(path.resolve(folder, match[2])); take(start, start + match[2].length, indexes.find(item => keyOf(path.dirname(item.file)) === own));
    }
    for (const match of short ? text.matchAll(short) : []) {
      if (found.length >= MOST) break;
      const start = match.index, end = start + match[0].length; if (!/[\\/."]/u.test(text[start - 1] ?? '')) continue;
      const given = plainPath(pathsAround(text, start, end)[0] ?? ''), items = stems.get(plain(match[0])) ?? [];
      if (!/^\.{1,2}\//u.test(given)) { take(start, end, items.find(item => leadsShort(item, file, text, start, end, given))); continue; }
      const whole = keyOf(path.resolve(folder, given)); if (!hasImports || files.has(whole)) continue;
      // TypeScript names the script that is made of a file: ./util.js for util.ts.
      const near = whole.replace(SCRIPT, ''); take(start, end, items.find(item => { const stem = keyOf(item.file).replace(SCRIPT, ''); return stem === near || stem === path.join(near, 'index'); }));
    }
    return found;
  };
}
/** Whether the name of a folder is all there is between two quotes, two tags or two colons: a module of a build is named so. */
function standsAlone(text, start, end) {
  const [before, after] = [text[start - 1], text[end]];
  return ['"', "'", '`'].includes(before) && before === after || before === '>' && after === '<' || before === '(' && after === ')' || before === ':' && /["':)]/u.test(after ?? '');
}

/**
 * Finds words that are no code. terms: { text, in: 'java' | 'other' | 'all', isDotted?, package? }. A dotted name is found in front of
 * more names too. A package of one word counts between quotes and in front of .* only, or every text with that word would use it.
 */
function createWordFinder(terms) {
  const plain = new Map(), dotted = new Map(); for (const term of terms) { const map = term.isDotted ? dotted : plain; map.set(term.text, [...map.get(term.text) ?? [], term]); }
  const isWanted = (term, isJava) => term.in === 'all' || term.in === (isJava ? 'java' : 'other');
  return (file, text) => {
    const isJava = JAVA.test(file), found = []; if (!plain.size && !dotted.size) return found;
    let code; const isCode = start => isJava && (code ??= new Set(javaFile(text).tokens.map(token => token.start))).has(start);
    for (const match of text.matchAll(/[\p{L}_$][\p{L}\p{N}_$]*(?:\.[\p{L}_$][\p{L}\p{N}_$]*)*/gu)) {
      const names = match[0].split('.'), start = match.index, bare = WITH_PARTICLE.exec(names.at(-1))?.[1]; let at = start;
      if (bare && !plain.has(names.at(-1)) && !dotted.has(match[0])) names[names.length - 1] = bare;
      for (const name of names) {
        const term = plain.get(name)?.find(item => isWanted(item, isJava)); if (term && !isCode(at)) found.push({ start: at, end: at + name.length, term });
        at += name.length + 1;
      }
      for (let count = dotted.size ? names.length : 0; count; count--) {
        const name = names.slice(0, count).join('.'), end = start + name.length, term = dotted.get(name)?.find(item => isWanted(item, isJava)); if (!term) continue;
        const isFound = term.package === undefined || count > 1 || names.length === 1 && (text.startsWith('.*', end) || ['"', "'"].includes(text[start - 1]) && text[start - 1] === text[end]);
        if (isFound && !isCode(start)) { found.push({ start, end, term }); break; }
      }
    }
    return found;
  };
}

module.exports = { CODE, JAVA, MAX_FILES, NOT_TEXT, createPathFinder, createWordFinder, declaredTypes, inParts, configuredUses, isConfiguration, isLinked, javaUses, keyOf, listFiles, otherUses, packageIn, readFile, stampOf };
