'use strict';

const { KEY, readOverrides } = require('../file-type-overrides-vscode');
const { key, local } = require('../java/source-scope');

// Which files are SQL, without opening them. The rule is the one of the editor, whose marks go by the language of a text: Override File Type of the file comes first, then the longest
// pattern of files.associations that fits it (Settings | Editor | File Types writes there, too), then the end of its name.

// The languages of DuckDB, SQLite and the JDBC consoles (package.json) take their own names, and their texts have no inspections.
const BY_NAME = /(?<!\.(?:duckdb|sqlite|jdbc))\.d?sql$/iu;

/** A pattern of files.associations as a test: it means the path where it has a slash, else the name alone. */
function patternTest(pattern) {
  let source = '', depth = 0;
  for (let at = 0; at < pattern.length; at++) {
    const sign = pattern[at], end = sign === '[' ? pattern.indexOf(']', at + 2) : -1;
    if (pattern.startsWith('**/', at)) { source += '(?:.*/)?'; at += 2; } else if (pattern.startsWith('**', at)) { source += '.*'; at++; } else if (sign === '*') source += '[^/]*'; else if (sign === '?') source += '[^/]';
    else if (end > 0) { source += `[${pattern.slice(at + 1, end).replace(/^!/u, '^').replace(/[\\[]/gu, '\\$&')}]`; at = end; }
    else if (sign === '{') { source += '(?:'; depth++; } else if (sign === '}' && depth) { source += ')'; depth--; } else if (sign === ',' && depth) source += '|'; else source += sign.replace(/[\\^$.+()|{}[\]/]/u, '\\$&');
  }
  try { const fits = new RegExp(`^${source}${')'.repeat(depth)}$`, 'iu'); return pattern.includes('/') ? file => fits.test(file) : file => fits.test(file.slice(file.lastIndexOf('/') + 1)); } catch { return () => false; }
}

/** The rule as the settings and the open files have it now: { isSql(file), overridden(file) }, the second one the language that Override File Type gave the file. */
function sqlFiles(context, vscode) {
  const own = new Map([...readOverrides(context.workspaceState?.get?.(KEY, [])).values()].map(({ file, language }) => [key(file), language])), overridden = file => own.get(key(file));
  // The language of an open file counts also where somebody chose it by hand.
  const opened = new Map((vscode.workspace.textDocuments ?? []).filter(document => local(document.uri) && !document.isClosed).map(document => [key(document.uri.fsPath), document.languageId]));
  const associations = Object.entries(vscode.workspace.getConfiguration?.('files')?.get?.('associations', {}) ?? {}).filter(([, language]) => typeof language === 'string').reverse().sort(([a], [b]) => b.length - a.length).map(([pattern, language]) => ({ fits: patternTest(pattern), language }));
  const isSql = file => { const given = overridden(file) ?? opened.get(key(file)) ?? associations.find(item => item.fits(file.replaceAll('\\', '/')))?.language; return given === undefined ? BY_NAME.test(file) : given === 'sql'; };
  return { isSql, overridden };
}

module.exports = { sqlFiles };
