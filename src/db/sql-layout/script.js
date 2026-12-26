'use strict';

// What stands between the statements of a script: semicolons, comments, GO and the slash. It is no part of a tree, so it is laid out here without blocks.

/** Line breaks that stay at most: behind a semicolon or GO, and elsewhere. */
const AFTER_END = 4, ELSEWHERE = 3;

const breaksOf = (text, from, to) => { let count = 0; for (let at = from; at < to; at++) if (text.charCodeAt(at) === 10) count++; return count; };
const isBlock = (text, part) => text.startsWith('/*', part.start);
/** The line of the client of MySQL that gives another delimiter. */
const isDelimiter = (text, part) => part.kind === 'end' && /^delimiter\s/iu.test(text.slice(part.start, part.start + 10));
/** The rows behind COPY … FROM STDIN; with the sign that ends them. */
const isData = (text, part) => part.kind === 'end' && text.endsWith('\\.', part.end) && !text.startsWith('\\.', part.start);

/** A command of psql, which begins a line: \gset, \d. */
const isCommand = (text, part) => part.kind === 'end' && text[part.start] === '\\';

/** What would become a command at the beginning of a line: the slash of SQL*Plus runs the statement before it once more. */
const isLater = (text, { start }, dialect) => dialect === 'oracle' ? /^\/(?:\s|$)/u.test(text.slice(start, start + 2)) : (dialect === 'mysql' || dialect === 'mariadb') && /^delimiter\s/iu.test(text.slice(start, start + 10));

/** The signs around a statement for a version of MySQL: they are given as comments and stand like a part of the statement. */
const isOpening = (text, part) => part?.kind === 'comment' && (text.startsWith('/*!', part.start) || text.startsWith('/*M!', part.start)), isClosing = (text, part) => part?.kind === 'comment' && text.startsWith('*/', part.start);
/** Whether another statement stands behind these comments. */
const isFollowed = (parts, index) => { while (parts[index]?.kind === 'comment') index++; return parts[index]?.kind === 'statement' || parts[index]?.kind === 'semicolon'; };
/** The breaks between a statement and the next one with SCRIPT_STMT_FOLLOWS_BLANK_LINE: a blank line where there is none, or none at all. */
const apart = ({ breaks, blanks }, choice) => choice === 1 ? { breaks: Math.max(2, breaks), blanks: 0 } : choice === 2 && breaks ? { breaks: 1, blanks } : { breaks, blanks };

/** For each part whether it is a comment of the definition behind it: no blank line stands between them. */
function ownedOf(text, parts, isComment) {
  const owned = []; for (let index = parts.length - 2; index >= 0; index--) { const next = parts[index + 1]; owned[index] = Boolean(next.isOwner || owned[index + 1]) && isComment(parts[index]) && breaksOf(text, parts[index].end, next.start) < 2; } return owned;
}

/**
 * The white space before the parts of a script that stand outside of its statements, and before the statements. parts: { start, end, kind: 'statement', 'comment', 'semicolon', 'end' or 'other' } in the
 * order of the text; a statement has isLong where its layout has more than one line, isOpen where the semicolon behind it belongs to a statement in it, isMerge where it is a part of the statement, and isView, isRoutine (with views and events) and isChange (a query, INSERT, UPDATE, DELETE) say what it is; the comments before one with isOwner belong to it. Gives { breaks, blanks } for each part but the first.
 */
function betweenStatements(text, parts, style, dialect) {
  const isComment = part => part?.kind === 'comment' && !isOpening(text, part) && !isClosing(text, part), owned = ownedOf(text, parts, isComment), isGroup = (parts, first) => isComment(parts[first]) && isComment(parts[first + 1]) && !(owned[first + 1] && !owned[first]), isEnd = part => part?.kind === 'semicolon' || part?.kind === 'end', isServer = dialect === 'sqlserver', isPostgres = dialect === 'postgresql' || dialect === 'cockroach' || dialect === 'duckdb', wrap = style.SCRIPT_STMT_SEMICOLON_WRAP, follows = style.SCRIPT_STMT_FOLLOWS_BLANK_LINE;
  const usual = parts.map((part, index) => {
    const before = parts[index - 1]; if (!before) return undefined; const breaks = breaksOf(text, before.end, part.start), blanks = part.start - before.end, kept = { breaks: Math.min(breaks, isEnd(before) && !isDelimiter(text, before) && !isDelimiter(text, part) && !isData(text, before) ? AFTER_END : ELSEWHERE), blanks: 0 }, line = { breaks: Math.max(1, kept.breaks), blanks: 0 };
    if (part.kind === 'semicolon') { if (isEnd(before)) return { breaks: wrap === 2 && !isServer ? 0 : isServer ? Math.min(1, breaks) : wrap === 1 ? Math.max(1, Math.min(ELSEWHERE, breaks)) : Math.min(1, breaks), blanks: 0 }; if (isComment(before)) return breaks ? kept : { breaks: 0, blanks: Math.min(1, blanks) }; if (before.isMerge) return breaks ? { ...kept, inset: style.step } : { breaks: 0, blanks: Math.min(1, blanks) }; if (before.isOpen) return { breaks: 0, blanks: 0 }; return { breaks: wrap === 1 ? Math.max(1, kept.breaks) : wrap === 2 ? 0 : Math.min(1, breaks), blanks: 0 }; }
    if (part.kind === 'end') return breaks ? kept : isPostgres && isCommand(text, part) ? line : { breaks: 0, blanks: Math.min(1, blanks) };
    // The end of a comment for a version of MySQL behind the query of a view: /*!50001 CREATE VIEW v AS SELECT … */
    if (before.isView && isClosing(text, part)) return { ...line, inset: style.step * 2 };
    // Between these signs a statement stands one step to the right, and so does the end sign on its own line, but not those of a query and not a routine.
    if (isClosing(text, part) || isOpening(text, before)) return breaks ? { ...kept, inset: isClosing(text, part) && !before.isChange || part.kind === 'statement' && !(part.isLong && part.isRoutine) && !part.isChange ? style.step : 0 } : { breaks: 0, blanks: Math.min(1, blanks) };
    // One comment alone belongs to what is beside it.
    if (isComment(part)) {
      // One comment behind a statement stays there. Several belong to the next statement.
      if (breaks) return !isEnd(before) || isGroup(parts, index) ? kept : { breaks: Math.min(breaks, ELSEWHERE), blanks: 0 }; if (owned[index] && !isComment(before)) return line; return isComment(before) || before.kind === 'end' || !isGroup(parts, index) || before.isDeclare && text.startsWith('--', part.start) && isFollowed(parts, index) ? { breaks: 0, blanks: Math.min(1, blanks) } : line;
    }
    if (before.kind === 'end') return line;
    if (breaks) return kept; if ((before.kind === 'semicolon' || text[before.end - 1] === ';') && isLater(text, part, dialect)) return { breaks: 0, blanks: Math.min(1, blanks) }; if (isComment(before)) return isBlock(text, before) && (isServer && index > 2 || part.isOwner || !isComment(parts[index - 2])) ? { breaks: 0, blanks: Math.min(1, blanks) } : line; if (before.kind === 'semicolon' && !(parts[index - 2]?.isOpen && !parts[index - 2].isLong)) return line;
    return part.isLong || before.isLong ? line : { breaks: 0, blanks: 1 };
  });
  // Also the comments between two statements have the blank lines of code, but for several of them behind the end of a statement, and so do GO and the statements of SQL Server without a semicolon between them.
  const { IMP_COMMON_KEEP_BLANK_LINES_IN_CODE: most } = style; if (most !== 2) for (const [index, part] of parts.entries()) if (index && usual[index].breaks && (isComment(parts[index - 1]) || isComment(part) && !owned[index] && !(isEnd(parts[index - 1]) && isGroup(parts, index)) || part.kind === 'end' || isServer && (part.kind === 'statement' && parts[index - 1].kind === 'statement'))) usual[index].breaks = Math.min(Math.max(1, breaksOf(text, parts[index - 1].end, part.start)), most + 1);
  if (follows) for (const [index, part] of parts.entries()) {
    const before = parts[index - 1]; if (!before) continue;
    if (isEnd(before) ? part.kind === 'statement' || isOpening(text, part) || isGroup(parts, index) || owned[index] : (!isServer || index === parts.findIndex(part => !isComment(part))) && part.kind === 'statement' && isComment(before) && isBlock(text, before) && isComment(parts[index - 2]) && !owned[index - 1]) usual[index] = apart(usual[index], follows);
  }
  return usual;
}

/**
 * The parts of a script that a comment with @formatter:off keeps as they are, up to one with @formatter:on: [from, to]. Both count from the beginning of their line, so what stands before the first one on its
 * line is kept, too. One with something behind it on its line is no such sign.
 */
function keptParts(text, comments) {
  const found = []; let from; if (!/@formatter:off/iu.test(text)) return found;
  for (const { start, end } of comments) { const sign = /@formatter:(off|on)/iu.exec(text.slice(start, end)); if (!sign || !/^[ \t\r]*(?:\n|$)/u.test(text.slice(end, text.indexOf('\n', end) + 1 || undefined))) continue; const place = text.lastIndexOf('\n', start - 1) + 1; if (sign[1].toLowerCase() === 'off') from ??= text.slice(end).trim() ? place : undefined; else if (from !== undefined) { found.push([from, place]); from = undefined; } }
  if (from !== undefined) found.push([from, text.length + 1]); return found;
}

module.exports = { betweenStatements, breaksOf, keptParts, rules: {} };
