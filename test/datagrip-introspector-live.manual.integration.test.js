'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { MysqlService } = require('../src/db/mysql');
const { diagnosticFiles, writeIntrospectorFiles } = require('../src/db/introspector-diagnostics');

const configPath = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG;
test('owned MySQL or MariaDB metadata creates redacted introspector diagnostic files',
  { skip: !configPath && 'Use an owned MySQL/MariaDB fixture run command.', timeout: 180000 }, async () => {
    const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-live-introspector-'));
    const service = new MysqlService(config);
    try {
      const catalog = await service.metadata();
      assert.ok(['mysql', 'mariadb'].includes(catalog.dialect));
      assert.ok(catalog.tables.some(item => item.name === 'people'));
      const files = diagnosticFiles({ profile: { name: 'owned fixture', provider: catalog.dialect,
        host: config.host, user: config.user, password: config.password },
      database: catalog.database, schema: catalog.tables, refresh: { staleObjects: [] } });
      const output = await writeIntrospectorFiles(directory, files);
      const model = await fs.readFile(path.join(output, 'model.xml'), 'utf8');
      assert.match(model, /<table name="people">/u);
      for (const name of Object.keys(files)) {
        const content = await fs.readFile(path.join(output, name), 'utf8');
        assert.equal(content, files[name]);
        for (const secret of [config.password, config.user, config.host]) {
          assert.ok(!content.includes(secret), `Unexpected connection field in ${name}`);
        }
      }
    } finally {
      await service.dispose();
      if (path.dirname(directory) !== path.resolve(os.tmpdir()) ||
          !path.basename(directory).startsWith('rocketbrain-live-introspector-')) {
        throw Error('Unexpected live diagnostic test directory.');
      }
      await fs.rm(directory, { recursive: true, force: true });
    }
  });
