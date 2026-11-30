'use strict';

const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { registerDesktopBackgroundTasks, stopBackgroundProcessesCommand } = require('../src/desktop-background-tasks');
const { registerStreamImports } = require('../src/db/import-stream-vscode');
const { MysqlService } = require('../src/db/mysql');
const { StreamImporter } = require('../src/db/import-stream');
const { writeOwnedImportSource } = require('./helpers/owned-import-source');

const configPath = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG || process.env.ROCKETBRAIN_MYSQL_TEST_CONFIG;

test('the background process chooser cancels an actual staged streaming import and leaves another task available',
  { skip: !configPath && 'Use the owned disposable MySQL or MariaDB fixture.', timeout: 60000 }, async t => {
    const { kind } = JSON.parse(await fs.readFile(path.join(path.dirname(configPath), 'owner.json')));
    assert.ok(['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(kind));
    const config = JSON.parse(await fs.readFile(configPath));
    assert.equal(config.host, '127.0.0.1');
    assert.equal(config.database, 'rocketbrain_fixture');
    const actor = await require('mysql2/promise').createConnection(config);
    const db = new MysqlService(config);
    const manager = new StreamImporter(db);
    const table = 'rb_background_import_' + randomBytes(5).toString('hex');
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-stream-db-'));
    const file = path.join(folder, 'source.csv');
    const commands = new Map();
    const vscode = {
      EventEmitter: class { event() { return { dispose() {} }; } fire() {} dispose() {} },
      workspace: {
        isTrusted: true, workspaceFolders: [{ uri: new URL('file:///fixture-workspace') }],
        onDidChangeWorkspaceFolders: () => ({ dispose() {} }),
        registerTextDocumentContentProvider: () => ({ dispose() {} })
      },
      commands: {
        registerCommand(id, handler) {
          commands.set(id, handler);
          return { dispose: () => commands.delete(id) };
        }
      },
      window: {
        async showQuickPick(items, options) {
          assert.equal(options.title, 'Stop Background Processes');
          assert.deepEqual(items.map(item => item.label), ['Other owned task', 'Streaming reviewed rows into an uncommitted transaction']);
          const selected = items[1];
          assert.equal(selected.description, config.database + '.' + table);
          assert.match(selected.detail, /rolls back the uncommitted import/);
          return selected;
        },
        async showErrorMessage(message) { assert.fail(message); }
      }
    };
    const backgroundTasks = registerDesktopBackgroundTasks(vscode, { getMode: () => 'datagrip' });
    const imports = registerStreamImports({}, vscode, {
      backgroundTasks, inspect: request => manager.inspect(request),
      prepare: request => manager.prepare(request), run: request => manager.run(request),
      discard: id => manager.discard(id), pending: () => manager.pendingState()
    });
    t.after(async () => {
      await imports.dispose();
      backgroundTasks.dispose();
      await manager.dispose();
      await db.dispose();
      await actor.query('DROP TABLE IF EXISTS ' + table);
      await actor.end();
      await fs.unlink(file).catch(error => { if (error.code !== 'ENOENT') throw error; });
      await fs.rmdir(folder);
    });
    await actor.query('CREATE TABLE ' + table + ' (id INT PRIMARY KEY, title VARCHAR(80) NOT NULL) ENGINE=InnoDB');
    await actor.query('INSERT INTO ' + table + ' VALUES (0, \'keep committed\')');
    const csv = ['id,title', ...Array.from({ length: 401 }, (_, index) => (index + 1) + ',pending ' + (index + 1))].join('\n') + '\n';
    await writeOwnedImportSource(file, csv, { ownedDirectory: folder });
    const plan = await imports.prepare({ file, table, hasHeader: true, mapping: [{ source: 0, target: 'id' }, { source: 1, target: 'title' }] });
    assert.equal(plan.rowCount, 401);
    assert.deepEqual(backgroundTasks.listActive('database'), []);
    const sibling = backgroundTasks.track('database', {
      label: 'Other owned task', isCurrent: () => true, cancel: () => assert.fail('The other task was cancelled.')
    });
    let stop;
    const outcome = await imports.run(plan.reviewId, { onProgress(event) {
      if (event.rows >= 100 && !stop) stop = commands.get(stopBackgroundProcessesCommand)();
    } });
    assert.ok(stop, 'The chooser opened after pending rows were inserted.');
    await stop;
    assert.equal(outcome.state, 'cancelled');
    assert.equal(outcome.rolledBack, true);
    assert.equal(outcome.outcomeUnknown, false);
    assert.ok(outcome.rows >= 100 && outcome.rows < plan.rowCount);
    assert.deepEqual((await actor.query('SELECT id, title FROM ' + table))[0], [{ id: 0, title: 'keep committed' }]);
    assert.deepEqual(backgroundTasks.listActive('database').map(task => task.label), ['Other owned task']);
    assert.deepEqual(await imports.pending(), []);
    sibling.dispose();
    const version = (await actor.query('SELECT VERSION() AS version'))[0][0].version;
    t.diagnostic('Verified real server ' + version + ' with ' + outcome.rows + ' rows rolled back.');
  });
