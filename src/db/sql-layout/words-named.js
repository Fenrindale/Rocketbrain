'use strict';

// The names in the statements that the reader only passes over: LOCK TABLES, SHOW, GRANT, CREATE USER and the like. A table may be called Status or Data there as everywhere, and the setting for keywords must not write it anew: on some servers it would be another table.

const words = text => new Set(text.split(' '));
/** What an object is called by; its name follows. */
const THINGS = words('TABLE TABLES VIEW INDEX USER ROLE SCHEMA DATABASE SEQUENCE TRIGGER EVENT PROCEDURE FUNCTION PACKAGE SERVER TABLESPACE SYNONYM DIRECTORY EXTENSION PUBLICATION SUBSCRIPTION POLICY LOGIN PLUGIN SAVEPOINT PREPARE ENGINE CACHE CHECKTABLE STATISTICS MEMBER AUTHORIZATION OWNER COLUMN DOMAIN PROFILE COLLATION AGGREGATE CONVERSION');
/** Statements that begin with the word before the name. */
const STARTS = words('DESCRIBE DESC EXPLAIN ANALYZE VACUUM LISTEN UNLISTEN NOTIFY PREPARE EXECUTE DEALLOCATE HANDLER COPY CLUSTER LOCK SHOW');
/** The other words before a name, by the first word of the statement. */
const LEADS = Object.fromEntries(Object.entries({
  GRANT: 'ON TO', REVOKE: 'ON FROM', DENY: 'ON TO', SHOW: 'FROM IN FOR', RENAME: 'TO', ALTER: 'TO TRANSFER', SET: 'TO FOR NAMES CHARSET', CREATE: 'FOR ON', CACHE: 'IN', CLUSTER: 'USING', HANDLER: 'READ', ENABLE: 'ON', DISABLE: 'ON'
}).map(([start, text]) => [start, words(text)]));
/** What may stand between such a word and the name. */
const BESIDE = words('IF NOT EXISTS IN INTO IS AS ON TO FROM FOR USING SET WHERE LIKE WITH SELECT INSERT UPDATE DELETE REPLACE MERGE VALUES EXCEPT');
/** The same, if a name follows. By itself such a word is a name. */
const MODIFIERS = words('ONLY LOCAL NO_WRITE_TO_BINLOG CONCURRENTLY FULL FREEZE VERBOSE EXTENDED PARTITIONS FORMAT ANALYZE ANALYSE ALL ANY DEFAULT BODY');
/** What stands for somebody or for no one. */
const NOBODY = words('PUBLIC NONE ALL DEFAULT CURRENT_USER CURRENT_ROLE SESSION_USER');
/** What goes on behind a name. */
const BEHIND = words('TO FROM IN IS AS ON FOR USING WITH LIKE WHERE SET OPEN CLOSE READ WRITE');
/** Rights that are given without a table. All else that is given is a role. */
const RIGHTS = words('ALL SELECT INSERT UPDATE DELETE CREATE ALTER DROP EXECUTE CONNECT RESOURCE DBA USAGE PROXY REFERENCES INDEX TRIGGER EVENT PROCESS RELOAD SHUTDOWN SUPER FILE');
const isGiven = start => start === 'GRANT' || start === 'REVOKE' || start === 'DENY';

/** The places of the tokens that are names. leaves: those of one statement. */
function namesIn(leaves) {
  const found = new Set(), { length } = leaves, wordAt = at => leaves[at]?.token?.kind === 'word' ? leaves[at].token.upper : undefined, isName = at => leaves[at]?.token?.kind === 'word' || leaves[at]?.token?.kind === 'name', mark = at => { if (wordAt(at)) found.add(leaves[at].token.start); };
  const start = wordAt(0), leads = LEADS[start], isLock = start === 'LOCK' && wordAt(1) === 'TABLES';
  /** The names from a place on, with commas between them. Returns the place behind them. */
  const pass = from => {
    let at = from; while (isName(at)) {
      mark(at++); while (leaves[at]?.text === '.') at += 2; if (isLock) { if (wordAt(at) === 'AS') at++; if (isName(at) && wordAt(at) !== 'READ' && wordAt(at) !== 'WRITE' && wordAt(at) !== 'LOW_PRIORITY') mark(at); while (at < length && leaves[at].text !== ',') at++; }
      if (leaves[at]?.text !== ',') break; at++;
    }
    return at;
  };
  const isThing = place => THINGS.has(wordAt(place)) && isName(place + 1) && !BEHIND.has(wordAt(place + 1)), isBeside = place => BESIDE.has(wordAt(place)) || MODIFIERS.has(wordAt(place)) && isName(place + 1) && !BEHIND.has(wordAt(place + 1));
  const isNobody = place => NOBODY.has(wordAt(place)) && (isGiven(start) && wordAt(place - 1) !== 'ON' || (start === 'SET' || start === 'ALTER') && wordAt(place) !== 'PUBLIC') || start === 'HANDLER' && place > 2 && leaves[place + 1]?.text !== '=';
  let at = 1, depth = 0; if (isGiven(start)) { while (at < length && !leads.has(wordAt(at))) { const { text } = leaves[at]; if (text === '(') depth++; else if (text === ')') depth--; else if (depth) mark(at); at++; } if (wordAt(at) !== 'ON') for (let index = 1; index < at; index++) if ((index === 1 || leaves[index - 1].text === ',') && (index + 1 === at || leaves[index + 1].text === ',') && !RIGHTS.has(wordAt(index))) mark(index); }
  else if (start === 'LOAD') for (let index = 2, isBehind = false; index < length; index++) { const before = leaves[index - 1].text, behind = leaves[index + 1]?.text; if (wordAt(index) === 'SET' && wordAt(index - 1) !== 'CHARACTER') isBehind = true; else if (isBehind ? behind === '=' && (before === ',' || before.toUpperCase() === 'SET') : (before === '(' || before === ',') && (behind === ')' || behind === ',')) mark(index); }
  else if (STARTS.has(start) && !(length > 2 && start === 'SHOW')) { while (at + 1 < length && isBeside(at)) at++; if (!isThing(at)) at = pass(at); }
  while (at < length) {
    const word = wordAt(at++), isLead = !THINGS.has(word); if (isLead && !leads?.has(word) && !(word === 'SET' && wordAt(at - 2) === 'CHARACTER' && start === 'SET')) continue; const from = at;
    while (at + 1 < length && (isBeside(at) || leaves[at].text === '(' && word === 'CHECKTABLE')) at++; if (leaves[at + 1]?.text === '::') at += 2; if (BESIDE.has(wordAt(at)) && at + 1 < length || isNobody(at) || start === 'SHOW' && word === 'TABLE' && at === 2 && wordAt(at) === 'STATUS' && (at + 1 === length || BESIDE.has(wordAt(at + 1))) || (isLead || at > from) && isThing(at) || at > from && THINGS.has(wordAt(at)) && BESIDE.has(wordAt(at + 1))) continue; at = pass(at);
  }
  return found;
}

module.exports = { namesIn };
