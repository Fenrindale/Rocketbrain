'use strict';

const assert = require('node:assert/strict');
const fsSync = require('node:fs');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { generatePojoSource, javaType, writePojoSource, validatePojoBatch,
  preflightPojoSources, writePojoSources } = require('../src/db/pojo-source');

test('observed table columns become one compilable POJO with fields and accessors', () => {
  const result = generatePojoSource({ name: 'actor_record', kind: 'table', columns: [
    { name: 'actor_id', type: 'BIGINT NOT NULL' },
    { name: 'first_name', type: 'VARCHAR(45)' },
    { name: 'last_update', type: 'TIMESTAMP' }
  ] });
  assert.equal(result.fileName, 'ActorRecord.java');
  assert.match(result.source, /^public class ActorRecord \{\n/u);
  assert.match(result.source, /private java\.lang\.Long actorId;/u);
  assert.match(result.source, /private java\.lang\.String firstName;/u);
  assert.match(result.source, /private java\.sql\.Timestamp lastUpdate;/u);
  assert.match(result.source, /public void setLastUpdate\(java\.sql\.Timestamp lastUpdate\)/u);
});

test('type mapping stays conservative for large unsigned, binary, spatial and unknown types', () => {
  assert.equal(javaType('BIGINT UNSIGNED'), 'java.math.BigInteger');
  assert.equal(javaType('INT UNSIGNED'), 'java.lang.Long');
  assert.equal(javaType('SMALLINT UNSIGNED'), 'java.lang.Integer');
  assert.equal(javaType('TINYINT UNSIGNED'), 'java.lang.Short');
  assert.equal(javaType('DECIMAL(20,4)'), 'java.math.BigDecimal');
  assert.equal(javaType('BLOB'), 'byte[]');
  assert.equal(javaType('GEOMETRY'), 'java.lang.Object');
  assert.equal(javaType('vendor_extension'), 'java.lang.Object');
});

test('untrusted catalog names cannot inject Java syntax or escape the selected output folder', () => {
  const result = generatePojoSource({ name: '../orders;import java.lang.Runtime;', kind: 'view', columns: [
    { name: 'class', type: 'VARCHAR(12)' },
    { name: 'payload); System.exit(1); //', type: 'JSON' }
  ] });
  assert.match(result.fileName, /^[\p{L}\p{N}_]+\.java$/u);
  assert.ok(!result.source.includes('System.exit(1)'));
  assert.ok(!result.source.includes('import java.lang.Runtime;'));
  assert.match(result.source, /private java\.lang\.String class_;/u);
  assert.match(result.source, /getClass_\(\)/u);
});

test('invalid and colliding catalog fields fail instead of silently losing columns', () => {
  assert.throws(() => generatePojoSource({ name: 't', kind: 'table', columns: [] }), /observed columns/u);
  assert.throws(() => generatePojoSource({ name: 't', kind: 'table', columns: [
    { name: 'user_id', type: 'INT' }, { name: 'userId', type: 'INT' }
  ] }), /same Java field/u);
  assert.throws(() => generatePojoSource({ name: 't', kind: 'procedure', columns: [{ name: 'id', type: 'INT' }] }), /table or view/u);
  assert.throws(() => generatePojoSource({ name: 't', kind: 'table', columns: [{ name: 'id', type: '' }] }), /SQL type/u);
});

test('Java core type names in table names cannot shadow generated field types', () => {
  const stringTable = generatePojoSource({ name: 'string', kind: 'table', columns: [
    { name: 'value', type: 'VARCHAR(20)' }, { name: 'count', type: 'INT' }, { name: 'shape', type: 'GEOMETRY' }
  ] });
  assert.equal(stringTable.fileName, 'String.java');
  assert.match(stringTable.source, /private java\.lang\.String value;/u);
  assert.match(stringTable.source, /private java\.lang\.Integer count;/u);
  assert.match(stringTable.source, /private java\.lang\.Object shape;/u);
  const integerTable = generatePojoSource({ name: 'integer', kind: 'view', columns: [
    { name: 'number', type: 'INT' }
  ] });
  assert.equal(integerTable.fileName, 'Integer.java');
  assert.match(integerTable.source, /private java\.lang\.Integer number;/u);
});

test('Windows device basenames remain writable Java class filenames', () => {
  for (const name of ['con', 'prn', 'aux', 'nul', 'com1', 'com9', 'lpt1', 'lpt9']) {
    const result = generatePojoSource({ name, kind: 'table', columns: [{ name: 'value', type: 'INT' }] });
    assert.match(result.fileName, /_\.java$/u);
    assert.doesNotMatch(result.fileName, /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])\.java$/iu);
  }
});

test('reviewed POJO save creates one Java file exclusively and leaves an existing file untouched', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-pojo-'));
  try {
    const pojo = generatePojoSource({ name: 'orders', kind: 'table', columns: [{ name: 'id', type: 'INT' }] });
    const destination = await writePojoSource(directory, pojo);
    assert.equal(destination, path.join(await fs.realpath(directory), 'Orders.java'));
    assert.equal(await fs.readFile(destination, 'utf8'), pojo.source);
    await assert.rejects(writePojoSource(directory, pojo), /already exists/u);
    assert.equal(await fs.readFile(destination, 'utf8'), pojo.source);
    await assert.rejects(writePojoSource(directory, { ...pojo, fileName: '../evil.java' }), /output folder/u);
  } finally {
    const root = path.resolve(os.tmpdir()) + path.sep;
    if (!path.resolve(directory).startsWith(root)) throw Error('Unexpected POJO test directory.');
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('a stale catalog assertion fails before creating a Java file', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-pojo-'));
  try {
    const pojo = generatePojoSource({ name: 'orders', kind: 'table', columns: [{ name: 'id', type: 'INT' }] });
    await assert.rejects(writePojoSource(directory, pojo, () => { throw Error('Catalog changed'); }), /Catalog changed/u);
    assert.deepEqual(await fs.readdir(directory), []);
  } finally {
    const root = path.resolve(os.tmpdir()) + path.sep;
    if (!path.resolve(directory).startsWith(root)) throw Error('Unexpected POJO test directory.');
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('multi-POJO preflight rejects generated and existing case-insensitive file collisions before writing', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-pojo-batch-'));
  const pojo = name => generatePojoSource({ name, kind: 'table',
    columns: [{ name: 'id', type: 'INT' }] });
  try {
    assert.throws(() => validatePojoBatch([pojo('orders'), pojo('Orders')]), /same Java file/u);
    await fs.writeFile(path.join(directory, 'customers.JAVA'), 'existing');
    await assert.rejects(preflightPojoSources(directory, [pojo('orders'), pojo('customers')]),
      /Customers\.java already exists/u);
    assert.deepEqual((await fs.readdir(directory)).sort(), ['customers.JAVA']);
    await assert.rejects(writePojoSources(directory, Array.from({ length: 33 }, (_, index) =>
      pojo('table_' + index))), /1 and 32/u);
  } finally {
    const root = path.resolve(os.tmpdir()) + path.sep;
    if (!path.resolve(directory).startsWith(root)) throw Error('Unexpected POJO test directory.');
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('multi-POJO write reports retained files when the source changes after the first write', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-pojo-batch-'));
  const first = generatePojoSource({ name: 'orders', kind: 'table',
    columns: [{ name: 'id', type: 'INT' }] });
  const second = generatePojoSource({ name: 'customers', kind: 'view',
    columns: [{ name: 'name', type: 'VARCHAR(40)' }] });
  try {
    const result = await writePojoSources(directory, [first, second], () => {
      const firstPath = path.join(directory, first.fileName);
      if (fsSync.existsSync(firstPath) && fsSync.readFileSync(firstPath, 'utf8') === first.source) {
        throw Error('Catalog changed');
      }
    });
    assert.equal(result.state, 'partial');
    assert.deepEqual(result.files, [path.join(await fs.realpath(directory), first.fileName)]);
    assert.equal(result.failedFile, second.fileName);
    assert.deepEqual(result.remainingFileNames, [second.fileName]);
    assert.match(result.message, /Catalog changed/u);
    assert.deepEqual(await fs.readdir(directory), [first.fileName]);
    assert.equal(await fs.readFile(result.files[0], 'utf8'), first.source);
  } finally {
    const root = path.resolve(os.tmpdir()) + path.sep;
    if (!path.resolve(directory).startsWith(root)) throw Error('Unexpected POJO test directory.');
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('multi-POJO write does not overwrite a file created after preflight and reports partial output', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-pojo-batch-'));
  const first = generatePojoSource({ name: 'orders', kind: 'table',
    columns: [{ name: 'id', type: 'INT' }] });
  const second = generatePojoSource({ name: 'customers', kind: 'view',
    columns: [{ name: 'id', type: 'INT' }] });
  const secondPath = path.join(directory, second.fileName);
  try {
    const result = await writePojoSources(directory, [first, second], () => {
      if (fsSync.existsSync(path.join(directory, first.fileName)) &&
          !fsSync.existsSync(secondPath)) fsSync.writeFileSync(secondPath, 'other writer');
    });
    assert.equal(result.state, 'partial');
    assert.deepEqual(result.files.map(file => path.basename(file)), [first.fileName]);
    assert.equal(result.failedFile, second.fileName);
    assert.equal(result.failedFileMayExist, false);
    assert.match(result.message, /already exists/u);
    assert.equal(await fs.readFile(secondPath, 'utf8'), 'other writer');
  } finally {
    const root = path.resolve(os.tmpdir()) + path.sep;
    if (!path.resolve(directory).startsWith(root)) throw Error('Unexpected POJO test directory.');
    await fs.rm(directory, { recursive: true, force: true });
  }
});
