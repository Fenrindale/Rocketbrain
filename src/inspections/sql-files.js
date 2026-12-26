'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { KEY, readOverrides } = require('../file-type-overrides-vscode');
const { key, local } = require('../java/source-scope');
const { contained } = require('../project-files');

// Which files are SQL, without opening them. The rule is the one of the editor, whose marks go by the language of a text: Override File Type of the file comes first, then the longest
// pattern of files.associations that fits it (Settings | Editor | File Types writes there, too), then the end of its name.

// The ends of the names the editor opens as SQL: those of Code OSS, then those DataGrip has on its File Types page. package.json gives the editor the same ones.
const NAMES = Object.freeze(['sql', 'dsql', 'ddl', 'fnc', 'pck', 'pkb', 'pks', 'pls', 'prc', 'tpb', 'tps', 'trg', 'vw']);
// The languages of DuckDB, SQLite and the JDBC consoles take their own names, and their texts have no inspections.
const OWN_NAMES = Object.freeze({ 'duckdb-sql': '.duckdb.sql', 'rocketbrain-sqlite': '.sqlite.sql', 'rocketbrain-jdbc': '.jdbc.sql' });
const BY_NAME = new RegExp(`\\.(?:${NAMES.join('|')})$`, 'iu'), MOST_PATTERNS = 32;

/** The language a file has by its name alone, undefined when that is none of SQL. */
function languageOfName(file) {
  const name = String(file).toLowerCase();
  return Object.keys(OWN_NAMES).find(language => name.endsWith(OWN_NAMES[language])) ?? (BY_NAME.test(name) ? 'sql' : undefined);
}
/** Whether a name is one of SQL, for what has nothing but the name: a new file, a path of the settings. */
const isSqlName = file => languageOfName(file) !== undefined;

/** A pattern of files.associations as a test: it means the path where it has a slash, else the name alone. */
function patternTest(pattern) {
  pattern = pattern.trim(); let source = '', depth = 0;
  for (let at = 0; at < pattern.length; at++) {
    const sign = pattern[at], end = sign === '[' ? pattern.indexOf(']', at + 2) : -1;
    if (pattern.startsWith('**/', at)) { source += '(?:.*/)?'; at += 2; } else if (pattern.startsWith('**', at)) { source += '.*'; at++; } else if (sign === '*') source += '[^/]*'; else if (sign === '?') source += '[^/]';
    else if (end > 0) { source += `[${pattern.slice(at + 1, end).replace(/^!/u, '^').replace(/[\\[]/gu, '\\$&')}]`; at = end; }
    else if (sign === '{') { source += '(?:'; depth++; } else if (sign === '}' && depth) { source += ')'; depth--; } else if (sign === ',' && depth) source += '|'; else source += sign.replace(/[\\^$.+()|{}[\]/]/u, '\\$&');
  }
  try { const fits = new RegExp(`^${source}${')'.repeat(depth)}$`, 'iu'); return pattern.includes('/') ? file => fits.test(file) : file => fits.test(file.slice(file.lastIndexOf('/') + 1)); } catch { return () => false; }
}

// The rule is asked at each letter that is typed, so what it needs of the settings is only read again when they changed. Each change of an override saves a new list.
const typed = new WeakMap(); let fitting = { text: '{}', list: [] };
function overridesOf(saved) {
  if (!Array.isArray(saved)) return new Map(); let own = typed.get(saved);
  if (!own) typed.set(saved, own = new Map([...readOverrides(saved).values()].map(({ file, language }) => [key(file), { file, language }]))); return own;
}
/** The patterns of files.associations, the longest first; of two with one length the later one wins. */
function associationsOf(given) {
  const text = JSON.stringify(given ?? {}); if (text === fitting.text) return fitting.list;
  const list = Object.entries(JSON.parse(text)).filter(([, language]) => typeof language === 'string').reverse().sort(([a], [b]) => b.length - a.length).map(([pattern, language]) => ({ pattern, fits: patternTest(pattern), language }));
  fitting = { text, list }; return list;
}

/**
 * The rule as the settings and the open files have it now. isSql(file): its language is SQL, whose texts the inspections read. isSqlFile(file): the same or one of the languages with
 * names of their own, for what does not read the text. overridden(file): the language that Override File Type gave the file. overrides: the files that were given
 * one of these languages; patterns: where the others of the project may be found.
 */
function sqlFiles(context, vscode) {
  const own = overridesOf(context?.workspaceState?.get?.(KEY)), overridden = file => own.get(key(file))?.language;
  // The language of an open file counts also where somebody chose it by hand.
  const opened = new Map((vscode.workspace.textDocuments ?? []).filter(document => local(document.uri) && !document.isClosed).map(document => [key(document.uri.fsPath), document.languageId]));
  const associations = associationsOf(vscode.workspace.getConfiguration?.('files')?.get?.('associations'));
  const languageOfPath = file => associations.find(item => item.fits(file.replaceAll('\\', '/')))?.language ?? languageOfName(file), languageOf = file => overridden(file) ?? opened.get(key(file)) ?? languageOfPath(file);
  const isAny = language => language === 'sql' || Object.hasOwn(OWN_NAMES, language ?? '');
  return { isSql: file => languageOf(file) === 'sql', isSqlFile: file => isAny(languageOf(file)), overridden, get overrides() { return [...own.values()].filter(({ language }) => isAny(language)).map(({ file }) => file); },
    // The search takes capitals for other letters. A pattern with the path of a disk in it finds nothing in a project. An end that has another type now is not searched:
    // a folder full of such files would use up the most that a search gives, and the files of SQL would be missing.
    get patterns() {
      const ends = NAMES.filter(name => isAny(languageOfPath(`\0.${name}`))), isFound = pattern => ends.some(name => pattern.toLowerCase().endsWith(`.${name}`));
      const more = associations.map(({ pattern, language }) => ({ pattern: pattern.trim(), language })).filter(({ pattern, language }) => pattern && isAny(language) && !isFound(pattern) && (!pattern.includes('/') || pattern.startsWith('**/')))
        .slice(0, MOST_PATTERNS).flatMap(({ pattern }) => [pattern, pattern.toLowerCase(), pattern.toUpperCase()]);
      return [...ends.length ? [`**/*.{${ends.flatMap(name => [name, name.toUpperCase()])}}`] : [], ...new Set(more.map(pattern => pattern.startsWith('**/') ? pattern : `**/${pattern}`))];
    } };
}

// Where Override File Type keeps its files, for those that are not handed the context.
const contexts = new WeakMap(), keepContext = (context, vscode) => { contexts.set(vscode, context); }, sqlFilesOf = vscode => sqlFiles(contexts.get(vscode), vscode);
/** Whether a uri is a file on the disk with SQL in it. */
const isSqlUri = (vscode, uri) => uri?.scheme === 'file' && typeof uri.fsPath === 'string' && sqlFilesOf(vscode).isSqlFile(uri.fsPath);
/** The SQL files below a folder, or below all folders of the project: no more than most of each pattern. isFull: there may be more. */
async function findSqlFiles(vscode, { folder, exclude, most, token }) {
  const rule = sqlFilesOf(vscode), found = new Map(); let isFull = false;
  for (const pattern of rule.patterns) {
    const uris = await vscode.workspace.findFiles(folder && vscode.RelativePattern ? new vscode.RelativePattern(folder, pattern) : pattern, exclude, most, token) ?? []; if (uris.length >= most) isFull = true;
    for (const uri of uris) if (uri.scheme !== 'file' || rule.isSqlFile(uri.fsPath)) found.set(uri.toString(), uri);
  }
  // The search knows nothing of Override File Type, so those files are added, but none of a folder that is left out.
  const root = typeof folder === 'string' ? folder : (folder?.uri ?? folder)?.fsPath, isLeftOut = typeof exclude === 'string' ? patternTest(exclude) : () => false;
  for (const file of rule.overrides) {
    const uri = vscode.Uri.file(file), base = root ?? vscode.workspace.getWorkspaceFolder?.(uri)?.uri.fsPath;
    if (base && contained(base, file) && !isLeftOut(path.relative(base, file).replaceAll('\\', '/')) && fs.existsSync(file)) found.set(uri.toString(), uri);
  }
  return { uris: [...found.values()], isFull };
}

module.exports = { NAMES, OWN_NAMES, findSqlFiles, isSqlName, isSqlUri, keepContext, languageOfName, sqlFiles, sqlFilesOf };
