'use strict';

// Reformat Code for SQL as the rest of the program asks for it: which dialect a text is read by, the style of Editor > Code Style > SQL, and the changes that lay it out (src/db/sql-layout).
// The setting rocketbrain.sql.codeStyle holds only the fields that differ from the usual ones, under the names that the files of the original have. docs/desktop-05020-sql-layout.md

const { layout } = require('./sql-layout');
const { DEFAULTS, ROWS } = require('./sql-layout/options');
const { dialectOf: grammarOf, parseScript, parseSteps } = require('./syntax');

const STYLE = 'codeStyle', SECTION = 'rocketbrain.sql', OLDER = ['formatting.keywordCase', 'formatting.style'];
/** Above this size nothing is laid out: it would take many seconds, in which nothing else runs, and more memory than there is. */
const MOST = 4 * 1024 * 1024;
const OWN_LANGUAGES = Object.freeze({ 'rocketbrain-sqlite': 'sqlite', 'duckdb-sql': 'duckdb' });
const LANGUAGES = Object.freeze(['sql', ...Object.keys(OWN_LANGUAGES), 'rocketbrain-jdbc']);

/** Code Generation: the names that the windows for tables give to what they make. */
const NAMES = Object.freeze({ PRIMARY_KEY_NAME_TEMPLATE: '{table}_pk', FOREIGN_KEY_NAME_TEMPLATE: '{table}_{ref_table}_{ref_columns}_fk', INDEX_NAME_TEMPLATE: '{table}_{columns}_{unique?u:}index' });

/** The two settings of the versions before 0.502.0 as fields of a style. The other kinds of KEYWORD_CASE were not there. */
function olderStyle(keywordCase, style) {
  return { ...keywordCase === 'lower' ? { KEYWORD_CASE: 1 } : keywordCase === 'upper' ? { KEYWORD_CASE: 2 } : {}, ...style === 'compact' ? { QUERY_IN_ONE_STRING: 3 } : {} };
}
const plain = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
/** The fields of a stored style that are known and that differ from the usual ones. */
function cleanStyle(value) {
  const choices = new Map(ROWS.map(([, field, , list]) => [field, list]));
  return Object.fromEntries(Object.entries(plain(value)).filter(([field, now]) => NAMES[field] ? typeof now === 'string' && now.trim() && now.length <= 200 && now !== NAMES[field] : typeof now === typeof DEFAULTS[field] && now !== DEFAULTS[field] && (!choices.get(field) || choices.get(field).some(([, own]) => own === now)) && (typeof now !== 'number' || Number.isSafeInteger(now))));
}
/** The style of the window. What the older settings say counts until they are moved. */
function codeStyleOf(vscode) {
  const settings = vscode.workspace.getConfiguration(SECTION);
  return { ...olderStyle(settings.get(OLDER[0], 'preserve'), settings.get(OLDER[1], 'expanded')), ...cleanStyle(settings.get(STYLE, {})) };
}
/** The templates of Code Generation as the window for tables takes them. */
const nameTemplates = style => ({ keys: style.PRIMARY_KEY_NAME_TEMPLATE, foreignKeys: style.FOREIGN_KEY_NAME_TEMPLATE, indexes: style.INDEX_NAME_TEMPLATE });
/** The case of the keywords that are written into a text by something else than the formatter. */
const keywordCaseOf = style => ({ 1: 'lower', 2: 'upper' })[style.KEYWORD_CASE] ?? 'preserve';

/** Takes the older settings over into the style, each where it was written, and removes them. What the style says itself goes before them. The file of a folder that is not trusted is not written. */
async function moveOlderStyle(vscode) {
  const settings = vscode.workspace.getConfiguration(SECTION), { Global, Workspace } = vscode.ConfigurationTarget ?? {}; if (typeof settings.inspect !== 'function' || Global === undefined) return false;
  const found = OLDER.map(key => settings.inspect(key)), own = settings.inspect(STYLE); let isMoved = false, outer = plain(own?.globalValue);
  for (const [target, value] of [[Global, 'globalValue'], [Workspace, 'workspaceValue']]) {
    const [keywordCase, style] = found.map(item => item?.[value]); if (keywordCase === undefined && style === undefined || value === 'workspaceValue' && vscode.workspace.isTrusted === false) continue; const older = olderStyle(keywordCase, style);
    // A folder that says the usual thing means it: without a word of it the style of the user would count there.
    if (value === 'globalValue') outer = { ...older, ...outer }; else for (const [now, field] of [[keywordCase, 'KEYWORD_CASE'], [style, 'QUERY_IN_ONE_STRING']]) if (now !== undefined && older[field] === undefined && outer[field] !== undefined && outer[field] !== DEFAULTS[field]) older[field] = DEFAULTS[field];
    // The others are left alone when the first cannot be written, as in a file with an error.
    if (Object.keys(older).length) await settings.update(STYLE, { ...older, ...plain(own?.[value]) }, target);
    for (const [index, now] of [keywordCase, style].entries()) if (now !== undefined) await settings.update(OLDER[index], undefined, target);
    isMoved = true;
  }
  return isMoved;
}

const GUESSES = Object.freeze(['generic', 'mysql', 'postgresql', 'oracle', 'sqlserver', 'sqlite', 'h2']);
/** Lines that only the client of one server understands: DELIMITER of mysql, GO and :r of sqlcmd, \c and \copy of psql. */
const SIGNS = Object.freeze({ mysql: /^[ \t]*delimiter[ \t]+[^\s\w]+[ \t]*$/imu, sqlserver: /^[ \t]*(?:go|:(?:r|setvar|connect|on error)[ \t].*)[ \t]*$/imu, postgresql: /^\\(?:c|connect|copy|i|ir|set|echo|restrict|unrestrict|encoding|timing|pset)(?:[ \t]|$)/mu });
/** So much of a long text tells what it is. */
const JUDGED = 200_000;
/** To SQL Server every unknown word is the name of a procedure. That says nothing about a text. */
const isUnread = ({ tree }) => !tree || tree.kind === 'unknown' || tree.kind === 'execute' && !tree.token;
/** How many letters of a text stand in statements that a dialect does not read. most: more than this need no counting. */
function unreadIn(text, dialect, most) {
  const steps = parseSteps(text, { dialect }); let unread = 0; for (;;) { const { done, value } = steps.next(); if (done) return value.open ? Infinity : unread; if (isUnread(value)) unread += value.end - value.start; if (unread >= most || value.start > JUDGED) return unread; }
}
/** Without a data source, a dialect of the file and a connection: the first of the usual dialects that reads the whole text, or else the one that reads the most of it. */
function guessedDialect(text) {
  const sign = Object.keys(SIGNS).find(dialect => SIGNS[dialect].test(text)); if (sign) return sign; let found = 'generic', least = Infinity; for (const dialect of GUESSES) { const unread = unreadIn(text, dialect, least); if (unread < least) { found = dialect; least = unread; } if (!least) break; } return found;
}
/**
 * The dialect of a document: that of the data source of a console or a file, the one of SQL Dialects, or that of the connection which would run it. Undefined when nobody says it.
 * database, analysisOf: what the program has of them, asked when a dialect is wanted. fileDialect: of a file by its uri. providerOf: of the saved data source of a document.
 */
function dialectFinder({ database, analysisOf = () => undefined, fileDialect = () => undefined, providerOf = () => undefined }) {
  return document => {
    if (document.languageId !== 'sql') return OWN_LANGUAGES[document.languageId]; const live = database.liveConsoleDialect?.(document); if (live) return live;
    const { dialect } = analysisOf()?.catalogOf?.(document) ?? {}; return database.isProfileSql?.(document) || database.describeEditorFile?.(document.uri) ? dialect ?? providerOf(document) ?? 'mysql' : fileDialect(document.uri) ?? dialect ?? database.catalogSnapshot?.()?.dialect;
  };
}

/** What a list of changes makes of a text. */
function changed(text, edits) { let out = '', at = 0; for (const { start, end, text: own } of edits) { out += text.slice(at, start) + own; at = end; } return out + text.slice(at); }
/**
 * Two lists of changes as one: `later` has its places in the text that `first` makes. Changes that touch each other become one, and what a change leaves as it was at its beginning and its end is no part of it.
 */
function joined(text, first, later) {
  const parts = []; let from = 0; for (const { start, end, text: own } of first) { if (start > from) parts.push({ from, to: start }); parts.push({ from: start, to: end, own }); from = end; } if (from < text.length) parts.push({ from, to: text.length });
  const out = [], put = (start, end, own) => { const last = out.at(-1); if (last && last.end === start) { last.end = end; last.text += own; } else out.push({ start, end, text: own }); };
  let at = 0, index = 0, inside = 0;
  /** Goes on to a place of the changed text. isKept: what is passed stays. */
  const pass = (to, isKept) => {
    while (index < parts.length) {
      const part = parts[index], length = part.own === undefined ? part.to - part.from : part.own.length, step = Math.min(length - inside, to - at); if (step <= 0 && !(length === 0 && at <= to)) break;
      if (part.own === undefined) { if (!isKept) put(part.from + inside, part.from + inside + step, ''); } else { const isFirst = inside === 0; if (isFirst || isKept) put(isFirst ? part.from : part.to, part.to, isKept ? part.own.slice(inside, inside + step) : ''); }
      at += step; inside += step; if (inside === length) { index++; inside = 0; }
    }
  };
  const placeOf = () => { const part = parts[index]; return part === undefined ? text.length : part.own === undefined ? part.from + inside : inside ? part.to : part.from; };
  for (const { start, end, text: own } of later) { pass(start, true); const here = placeOf(); pass(end, false); put(out.at(-1)?.end >= here ? out.at(-1).end : here, out.at(-1)?.end >= here ? out.at(-1).end : here, own); } pass(Infinity, true);
  return out.map(({ start, end, text: own }) => { const old = text.slice(start, end); let head = 0, tail = 0; const most = Math.min(old.length, own.length); while (head < most && old[head] === own[head]) head++; while (tail < most - head && old.at(-1 - tail) === own.at(-1 - tail)) tail++; return { start: start + head, end: end - tail, text: own.slice(head, own.length - tail) }; }).filter(({ start, end, text: own }) => end > start || own);
}

/** The formatter of the window. dialectOf: of a document, undefined where nobody knows it. modesOf: the SQL modes of its server. */
function createSqlFormatter(vscode, { dialectOf = () => undefined, modesOf = () => undefined } = {}) {
  /** What an editor, or somebody who asks for a layout, says about indents. The one who asks gives the width of a step alone, and calls it tabSize. */
  function indentOf(document, options = {}) {
    const editor = vscode.window?.visibleTextEditors?.find(item => item.document === document)?.options, whole = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : undefined, size = whole(options.indentSize) ?? whole(options.tabSize) ?? 4;
    return { size: Math.min(32, size), tabSize: whole(editor?.tabSize) ?? whole(options.tabSize) ?? 4, useTabs: options.insertSpaces === false };
  }
  /** The layout of a text that stands in a document, or will: { text, edits, skipped }. More: from, to, isIndent of layout(), style: fields that go before those of the setting, and sqlMode: of the server, where the one who asks knows it. */
  function lay(document, text, options, { style, sqlMode, ...more } = {}) {
    if (text.length > MOST) return { text, edits: [], skipped: [{ start: 0, end: text.length, reason: 'long' }] };
    const told = dialectOf(document), dialect = grammarOf(told ?? guessedDialect(text)), modes = dialect === 'mysql' || dialect === 'mariadb' ? sqlMode ?? modesOf(document) ?? [] : [];
    return layout(text, { ...more, dialect, doubts: told === undefined || dialect === 'generic' ? GUESSES : undefined, options: { ...codeStyleOf(vscode), ...style }, indent: indentOf(document, options), modes: { ansiQuotes: modes.some(mode => /^ANSI(?:_QUOTES)?$/iu.test(mode)), plainBackslash: modes.includes('NO_BACKSLASH_ESCAPES') } });
  }
  /** Changes of a document and the layout of the statements that they touch: { edits: both as one list, placeOf: where a place of the changed text has gone }. */
  function withLayout(document, edits, options) {
    const text = document.getText(), list = [...edits].sort((a, b) => a.start - b.start), after = changed(text, list); let from = Infinity, to = 0, moved = 0;
    for (const { start, end, text: own } of list) { from = Math.min(from, start + moved); moved += own.length - (end - start); to = Math.max(to, end + moved); }
    const { statements } = parseScript(after, { dialect: grammarOf(dialectOf(document) ?? guessedDialect(after)) }), own = statements.filter(({ start, end }) => start <= to && end >= from); if (own.length) { from = own[0].start; to = own.at(-1).end; }
    // The editor writes its own line ends, and the places are counted with them.
    const later = lay(document, after, options, { from, to, eol: document.eol === (vscode.EndOfLine?.CRLF ?? 2) ? '\r\n' : undefined }).edits.filter(({ start, end }) => start >= from && end <= to && end > from);
    return { edits: joined(text, list, later), placeOf: at => later.reduce((sum, { start, end, text: words }) => end <= at && start < at || start === end && end === at ? sum + words.length - (end - start) : sum, at) };
  }
  return { indentOf, lay, withLayout };
}

/** What is said when statements stayed as they were, with the line of the first of them. */
function skippedMessage(text, skipped, isChanged) {
  if (!skipped.length) return undefined; const [{ start, reason }] = skipped, line = text.slice(0, start).split('\n').length;
  if (reason === 'long') return 'The text is too long to be laid out.'; if (reason === 'open') return `A quoted text or a comment has no end, so the SQL from line ${line} on stays as it is.`;
  if (skipped.every(item => item.reason === 'doubt')) return `${skipped.length === 1 ? `The statement in line ${line} means` : `${skipped.length} statements, the first one in line ${line}, mean`} something else in another dialect, so ${skipped.length === 1 ? 'it stays as it is' : 'they stay as they are'}. Choose the dialect of the file in SQL Dialects.`;
  return skipped.length === 1 ? `The statement in line ${line} could not be read, so it stays as it is.` : `${skipped.length} statements could not be read${isChanged ? ' and stay as they are' : ', so they stay as they are'}. The first one is in line ${line}.`;
}

module.exports = { LANGUAGES, NAMES, STYLE: `${SECTION}.${STYLE}`, changed, cleanStyle, codeStyleOf, createSqlFormatter, dialectFinder, joined, keywordCaseOf, moveOlderStyle, nameTemplates, olderStyle, skippedMessage };
