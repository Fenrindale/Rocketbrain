'use strict';

const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createJdbcSource } = require('../../src/db/live/jdbc-source');
const { LiveConsoleService } = require('../../src/db/live/console-service');
const { splitVisibleStatements } = require('../../src/db/query-execution-settings');

// Empty databases of H2, HSQLDB, Derby, DuckDB, Firebird and PostgreSQL through their drivers, each with one open session. The files of the drivers come from the environment, as for the other tests with real
// engines; for Firebird the environment names a running server, with % for the name of a new file, and for PostgreSQL the programs of a server, which is started for each database.
const { env } = process, javaHome = env.ROCKETBRAIN_JDBC_JAVA_HOME;
const beside = (jar, names) => names.map(name => path.join(path.dirname(jar), path.basename(jar).replace(/^derby-/u, `${name}-`)));
const ENGINES = {
  postgresql: { jar: env.ROCKETBRAIN_POSTGRES_TEST_JAR, driverClass: 'org.postgresql.Driver', home: 'own', needs: env.ROCKETBRAIN_POSTGRES_TEST_BIN, async login(_folder, t) {
    const fixture = await require('./postgresql-fixture').startPostgreSqlFixture(env.ROCKETBRAIN_POSTGRES_TEST_BIN), { route, auth } = fixture; t.after(() => fixture.close()); await fixture.ownerQuery(`create schema own authorization ${auth.user}`);
    return { url: `jdbc:postgresql://${route.host}:${route.port}/${route.database}?currentSchema=own`, user: auth.user, password: auth.password };
  } },
  h2: { jar: env.ROCKETBRAIN_H2_TEST_JAR, driverClass: 'org.h2.Driver', home: 'PUBLIC', login: folder => ({ url: `jdbc:h2:file:${folder}/own`, user: 'sa', password: '' }) },
  hsqldb: { jar: env.ROCKETBRAIN_HSQLDB_TEST_JAR, driverClass: 'org.hsqldb.jdbc.JDBCDriver', home: 'PUBLIC', login: folder => ({ url: `jdbc:hsqldb:file:${folder}/own`, user: 'SA', password: '' }) },
  derby: { jar: env.ROCKETBRAIN_DERBY_TEST_JAR, libraries: jar => beside(jar, ['derbyshared', 'derbytools']), driverClass: 'org.apache.derby.iapi.jdbc.AutoloadedDriver', home: 'APP', login: folder => ({ url: `jdbc:derby:${folder}/own;create=true`, user: 'APP', password: '' }) },
  duckdb: { jar: env.ROCKETBRAIN_DUCKDB_TEST_JAR, driverClass: 'org.duckdb.DuckDBDriver', home: 'main', login: folder => ({ url: `jdbc:duckdb:${folder}/own.duckdb`, user: '', password: '' }) },
  firebird: { jar: env.ROCKETBRAIN_FIREBIRD_TEST_JAR, driverClass: 'org.firebirdsql.jdbc.FBDriver', home: undefined, needs: env.ROCKETBRAIN_FIREBIRD_WRITE_URL,
    login: () => ({ url: env.ROCKETBRAIN_FIREBIRD_WRITE_URL.replace('%', randomUUID().slice(0, 8)), user: env.ROCKETBRAIN_FIREBIRD_WRITE_USER, password: env.ROCKETBRAIN_FIREBIRD_WRITE_PASSWORD }) }
};
/** Why a test with an engine is left out here, or false. */
const missing = engine => { const own = ENGINES[engine]; return !javaHome || !own.jar || 'needs' in own && !own.needs ? `needs the driver of ${engine}` : false; };
const digest = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

/** A new empty database: { query(sql), run(script), value(sql), catalog(), describe(object), service, home }. It is closed and removed at the end of the test. */
async function openDatabase(t, engine) {
  const own = ENGINES[engine], folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-engine-')), credential = await own.login(folder.replaceAll('\\', '/'), t);
  const source = createJdbcSource({ engine, dialect: engine, profile: { jar: own.jar, sha256: digest(own.jar), driverClass: own.driverClass, libraries: (own.libraries?.(own.jar) ?? []).map(jar => ({ jar, sha256: digest(jar) })) }, credential, getJavaHome: () => javaHome });
  const service = new LiveConsoleService(source);
  t.after(async () => {
    await service.dispose(); await source.close();
    // The process of the driver gives its files back a moment later.
    for (let turn = 0; turn < 20; turn++) try { fs.rmSync(folder, { recursive: true, force: true }); const file = /127\.0\.0\.1:\d+\/([^?]+)\?/u.exec(credential.url)?.[1]; if (engine === 'firebird' && file) fs.rmSync(file, { force: true }); return; } catch { await new Promise(resolve => setTimeout(resolve, 300)); }
  });
  await service.openSession('a', { readOnly: false });
  const query = sql => service.query(sql, { ...service.consoleQueryLimits, sessionId: 'a', maxRows: 5000, allowUnboundedDml: true });
  /** Runs a script as a console does: cut by the same rules. */
  const run = async script => { for (const { sql } of splitVisibleStatements(script, { dialect: engine })) if (sql.trim()) try { await query(sql.trim().replace(/;$/u, '')); } catch (error) { throw Error(`${error.message}\n${sql}`); } };
  return { query, run, service, source, home: own.home, catalog: () => source.report({ operation: 'catalog' }), describe: object => source.report({ operation: 'describe', object }), value: async sql => (await query(sql)).rows[0]?.[0] };
}

module.exports = { missing, openDatabase };
