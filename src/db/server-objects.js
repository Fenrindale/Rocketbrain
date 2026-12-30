'use strict';

// What stands below Server Objects of a MySQL or MariaDB data source: the collations and the users of its server (docs/desktop-05490-server-objects.md).
// The names of the collations are kept with what was read of the source. The users are accounts of a server: they stay in memory and never reach the disk.

const { mysqlName } = require('./mysql-ddl');
const { HEADER } = require('./table-ddl');

const LIMIT = 4000;

/** An account as CURRENT_USER() gives it: a name may have an @ in it, and a host has none. */
function accountOf(text) {
  const at = String(text ?? '').lastIndexOf('@');
  return at < 0 ? undefined : { name: text.slice(0, at), host: text.slice(at + 1) };
}

/**
 * Asks a server for both: { collations, users, isOwnOnly }. ask(sql) answers its rows. assertGoesOn(error) throws where an error says more than that this question was refused.
 * Who may not read the accounts gets the one he works with, as MySQL tells that to everybody. A list the server refuses is undefined. A role of MariaDB has no host and is no user.
 */
async function readServerObjects(ask, assertGoesOn) {
  const list = async sql => { try { return await ask(sql); } catch (error) { assertGoesOn(error); return undefined; } };
  const collations = (await list(`SELECT DISTINCT COLLATION_NAME FROM information_schema.COLLATIONS ORDER BY COLLATION_NAME LIMIT ${LIMIT}`))?.map(([name]) => String(name));
  const all = await list(`SELECT User, Host FROM mysql.user WHERE Host <> '' ORDER BY User, Host LIMIT ${LIMIT}`);
  const users = all ? all.map(([name, host]) => ({ name: String(name), host: String(host) })) : (await list('SELECT CURRENT_USER()'))?.map(([own]) => accountOf(own)).filter(Boolean);
  return { collations, users, isOwnOnly: !all };
}

const hostText = host => /['\\]/u.test(host) ? `\`${host.replaceAll('`', '``')}\`` : `'${host}'`;
/** An account as a statement names it: rb_fixture@'127.0.0.1'. */
const accountName = ({ name, host }, dialect) => `${name === '' ? "''" : mysqlName(name, dialect)}@${hostText(host)}`;
const createUser = (user, dialect) => `create user ${accountName(user, dialect)};\n`;
/** The definition as its tab shows it, with the place of the name. The server knows more of a user, also what his password is made to; that is not asked for. */
const userDefinition = (user, dialect) => ({ text: HEADER + createUser(user, dialect), at: HEADER.length + 'create user '.length });

module.exports = { accountName, accountOf, createUser, readServerObjects, userDefinition };
