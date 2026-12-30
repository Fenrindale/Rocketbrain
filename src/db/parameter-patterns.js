'use strict';

// The user parameters of SQL (Settings | Database | Query Execution | User Parameters): what else than `?` and `:name` a value is asked for.
// A pattern is a regular expression. What its first group holds is the name of the parameter; without a group each place is a parameter of
// its own. desktop/workbench/rocketbrainUserParameters.ts shows the same list; test/parameter-patterns.test.js holds the two against each other.
const SECTION = 'rocketbrain.database.userParameters', LIMITS = { patterns: 100, length: 500 };
/** The languages whose text literals may hold SQL. A dialect of SQL is named by itself, and `sql` is all of them. */
const HOSTS = ['java', 'kotlin', 'groovy', 'scala', 'php', 'python', 'javascript', 'typescript', 'go', 'ruby', 'xml'];
const DIALECTS = ['mysql', 'mariadb', 'postgresql', 'cockroach', 'sqlite', 'duckdb', 'h2', 'hsqldb', 'derby', 'firebird', 'sqlserver', 'oracle', 'clickhouse', 'generic'];

/** `languages`: undefined for all, otherwise those it is used in. */
const STANDARD = [
  { pattern: '#(\\w+)#', languages: ['xml'] },
  { pattern: '(?<=\\W|\\A)\\$(\\d+|[a-zA-Z_](?:\\w|\\.)*)\\$?(?=\\W|\\z)', languages: HOSTS },
  { pattern: '(?<=\\W|\\A)#(\\d+|[a-zA-Z_](?:\\w|\\.)*)#?(?=\\W|\\z)', languages: HOSTS },
  { pattern: '%\\((\\w+)\\)s', languages: ['python'] },
  { pattern: '%\\w+', languages: ['java', 'php', 'python'] },
  { pattern: ":'(\\w+)'", languages: ['postgresql'] },
  { pattern: '\\$\\{([^${}]*)\\}' },
  { pattern: '\\$\\(([^)]+)\\)' }
];

/** The regular expression as JavaScript has it: \A, \z and \Z are the ends of the text. Throws what is wrong with it. */
function expressionOf(source, flags = 'g') {
  let text = '', isInClass = false;
  for (let at = 0; at < source.length; at++) {
    const sign = source[at];
    if (sign === '\\' && at + 1 < source.length) {
      const next = source[++at];
      text += isInClass || !'AzZQ'.includes(next) ? sign + next : { A: '(?<![\\s\\S])', z: '(?![\\s\\S])', Z: '(?=(?:\\r\\n|\\n|\\r)?(?![\\s\\S]))', Q: '' }[next];
      if (next === 'Q' && !isInClass) { const end = source.indexOf('\\E', at + 1), plain = source.slice(at + 1, end < 0 ? undefined : end); text += plain.replace(/[\\^$.*+?()[\]{}|/]/gu, '\\$&'); at = end < 0 ? source.length : end + 1; }
      continue;
    }
    if (sign === '[') isInClass = true; else if (sign === ']') isInClass = false;
    text += sign;
  }
  return new RegExp(text, flags);
}

/** The patterns that a setting holds; without a list the eight that are there at first. A list may be empty. */
function readPatterns(value) {
  if (!Array.isArray(value)) return STANDARD.map(item => ({ scripts: true, literals: true, ...item }));
  return value.slice(0, LIMITS.patterns).flatMap(item => {
    if (typeof item?.pattern !== 'string' || !item.pattern || item.pattern.length > LIMITS.length || item.pattern.includes('\0')) return [];
    const languages = Array.isArray(item.languages) ? [...new Set(item.languages.filter(name => name === 'sql' || HOSTS.includes(name) || DIALECTS.includes(name)))] : undefined;
    return [{ pattern: item.pattern, scripts: item.scripts !== false, literals: item.literals !== false, ...(languages && { languages }) }];
  });
}
const readUserParameters = get => ({ inConsoles: get('inConsoles') !== false, inLiterals: get('inLiterals') !== false, inStrings: get('inStrings') === true, patterns: readPatterns(get('patterns')) });

/**
 * What a scan needs, or undefined where no pattern is used. `place`: `scripts` for a SQL file or a console of `dialect`, `literals` for a
 * text of `language` that holds SQL. A pattern that is no regular expression, or that finds nothing at all, is left out.
 */
function patternsFor(settings, { place = 'scripts', dialect = 'mysql', language } = {}) {
  if (!(place === 'scripts' ? settings.inConsoles : settings.inLiterals)) return undefined;
  const list = settings.patterns.flatMap(({ pattern, languages, [place]: isUsed }) => {
    if (!isUsed || languages && !(place === 'scripts' ? languages.includes('sql') || languages.includes(dialect) : languages.includes(language))) return [];
    try { const expression = expressionOf(pattern); return [{ expression, isNamed: new RegExp(`${expression.source}|`).exec('').length > 1 }]; } catch { return []; }
  });
  return list.length ? { list, inStrings: settings.inStrings } : undefined;
}

/** The patterns that the reader of SQL (db/syntax) has to be told of: it knows ${name} and $(name) by itself, also within a name. */
const unusualPatterns = (settings, dialect) => patternsFor({ ...settings, patterns: settings.patterns.filter(({ pattern }) => !STANDARD.some(item => !item.languages && item.pattern === pattern)) }, { dialect });

/** Whether a text can hold a parameter at all. Most statements of a dump do not, and need no closer look. */
const mentions = (text, patterns) => /[:?]/.test(text) || !!patterns?.list.some(({ expression }) => { expression.lastIndex = 0; return expression.test(text); });

/** Finds the first place of any pattern at or behind an offset. An earlier pattern of the list goes first where two begin at one place. */
function createFinder(text, patterns) {
  const heads = (patterns?.list ?? []).map(({ expression, isNamed }) => ({ expression, isNamed, start: -1, end: 0, name: undefined, isDone: false }));
  const seek = (head, from) => {
    for (head.expression.lastIndex = from; ;) {
      const match = head.expression.exec(text);
      if (!match) { head.isDone = true; return; }
      if (match[0]) { Object.assign(head, { start: match.index, end: match.index + match[0].length, name: head.isNamed && match[1] || undefined }); return; }
      if (++head.expression.lastIndex > text.length) { head.isDone = true; return; }
    }
  };
  /** The place that begins at `at`, as { start, end, name }. The offsets asked for only grow. */
  return at => {
    let found;
    for (const head of heads) {
      if (!head.isDone && head.start < at) seek(head, at);
      if (!found && !head.isDone && head.start === at) found = { start: head.start, end: head.end, name: head.name };
    }
    return found;
  };
}

module.exports = { DIALECTS, HOSTS, LIMITS, SECTION, STANDARD, createFinder, expressionOf, mentions, patternsFor, readPatterns, readUserParameters, unusualPatterns };
