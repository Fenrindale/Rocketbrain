'use strict';

// The collations and the users that a real server tells (src/db/server-objects.js), and that it takes the statement written for a user.
// Runs with ROCKETBRAIN_DDL_DISPLAY_LIVE=1.

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { MysqlService } = require('../src/db/mysql');
const { accountName, createUser, readServerObjects } = require('../src/db/server-objects');

for (const dialect of ['mariadb', 'mysql']) {
  test(`${dialect}: collations and users of the server, by the rights of the account`, { skip: process.env.ROCKETBRAIN_DDL_DISPLAY_LIVE !== '1', timeout: 360000 }, async () => {
    const fixture = await (dialect === 'mysql' ? require('../scripts/integration-mysql').startMysqlFixture() : require('../scripts/integration-db').startFixture());
    const own = { name: fixture.config.user, host: '127.0.0.1' }, made = [`so_${process.pid}`, 'so-web`app', 'select', 'so@work'].map(name => ({ name, host: '127.0.0.1' })), password = randomUUID(); let db, wide;
    const read = service => readServerObjects(async sql => (await service._metadataQuery(sql, [])).rows, error => { if (!/DENIED/u.test(error.code ?? '') && !/denied/iu.test(error.message)) throw error; });
    const names = users => users.map(({ name, host }) => `${name}@${host}`);
    try {
      db = new MysqlService({ ...fixture.config, sessionControl: 'dedicated' });
      const narrow = await read(db); assert.equal(narrow.isOwnOnly, true); assert.deepEqual(narrow.users, [own]);
      assert.ok(narrow.collations.length > 200, String(narrow.collations.length)); assert.ok(narrow.collations.includes('utf8mb4_bin')); assert.equal(new Set(narrow.collations).size, narrow.collations.length);

      // The server takes each statement as it is written, and has the user of that name then.
      await fixture.withAdmin(async admin => {
        for (const user of made) await admin.query(createUser(user, dialect));
        if (dialect === 'mariadb') await admin.query('create role so_role');
        await admin.query(`alter user ${accountName(made[0], dialect)} identified by ?`, [password]); await admin.query(`grant select on mysql.* to ${accountName(made[0], dialect)}`);
      });
      assert.deepEqual((await read(db)).users, [own], 'the others are not told to this account');
      wide = new MysqlService({ ...fixture.config, user: made[0].name, password, database: 'mysql', sessionControl: 'dedicated' });
      const all = await read(wide); assert.equal(all.isOwnOnly, false); assert.deepEqual(all.collations, narrow.collations);
      for (const user of [own, ...made]) assert.ok(names(all.users).includes(`${user.name}@${user.host}`), user.name);
      assert.ok(all.users.every(user => user.host !== ''), 'a role is no user'); assert.ok(!all.users.some(user => user.name === 'so_role' && dialect === 'mariadb'));
    } finally { await wide?.dispose(); await db?.dispose(); await fixture.stop(); }
  });
}
