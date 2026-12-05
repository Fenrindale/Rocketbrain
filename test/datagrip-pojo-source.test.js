'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { generatePojoSource, javaType, writePojoSource } = require('../src/db/pojo-source');

test('observed table columns become one compilable POJO with fields and accessors', () => {
  const result = generatePojoSource({ name: 'actor_record', kind: 'table', columns: [
    { name: 'actor_id', type: 'BIGINT NOT NULL' },
    { name: 'first_name', type: 'VARCHAR(45)' },
    { name: 'last_update', type: 'TIMESTAMP' }
  ] });
  assert.equal(result.fileName, 'ActorRecord.java');
  assert.match(result.source, /^public class ActorRecord \{\n/u);
  assert.match(result.source, /private Long actorId;/u);
  assert.match(result.source, /private String firstName;/u);
  assert.match(result.source, /private java\.sql\.Timestamp lastUpdate;/u);
  assert.match(result.source, /public void setLastUpdate\(java\.sql\.Timestamp lastUpdate\)/u);
});

test('type mapping stays conservative for large unsigned, binary, spatial and unknown types', () => {
  assert.equal(javaType('BIGINT UNSIGNED'), 'java.math.BigInteger');
  assert.equal(javaType('INT UNSIGNED'), 'Long');
  assert.equal(javaType('SMALLINT UNSIGNED'), 'Integer');
  assert.equal(javaType('TINYINT UNSIGNED'), 'Short');
  assert.equal(javaType('DECIMAL(20,4)'), 'java.math.BigDecimal');
  assert.equal(javaType('BLOB'), 'byte[]');
  assert.equal(javaType('GEOMETRY'), 'Object');
  assert.equal(javaType('vendor_extension'), 'Object');
});

test('untrusted catalog names cannot inject Java syntax or escape the selected output folder', () => {
  const result = generatePojoSource({ name: '../orders;import java.lang.Runtime;', kind: 'view', columns: [
    { name: 'class', type: 'VARCHAR(12)' },
    { name: 'payload); System.exit(1); //', type: 'JSON' }
  ] });
  assert.match(result.fileName, /^[\p{L}\p{N}_]+\.java$/u);
  assert.ok(!result.source.includes('System.exit(1)'));
  assert.ok(!result.source.includes('import java.lang.Runtime;'));
  assert.match(result.source, /private String class_;/u);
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
