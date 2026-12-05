'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const MAX_OBJECTS = 5000;
const MAX_COLUMNS_PER_OBJECT = 1000;
const MAX_TOTAL_COLUMNS = 20000;

function field(value) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/gu, ' ').slice(0, 256);
}

function xml(value) {
  return field(value).replace(/&/gu, '&amp;').replace(/"/gu, '&quot;')
    .replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/'/gu, '&apos;');
}

function diagnosticFiles({ profile, database, dialect, schema, refresh, capturedAt = new Date() }) {
  const engine = String(profile?.provider || dialect || 'mysql').toLowerCase();
  if (!['mysql', 'mariadb'].includes(engine)) {
    throw Error('Introspector diagnostics currently require a connected MySQL or MariaDB source.');
  }
  if (!profile || !database || !Array.isArray(schema) || !Number.isFinite(capturedAt.getTime())) {
    throw Error('A current database metadata snapshot is required.');
  }
  const eligibleObjects = schema.filter(item => ['table', 'view'].includes(item?.kind));
  let remainingColumns = MAX_TOTAL_COLUMNS;
  let truncatedColumns = false;
  const objects = eligibleObjects.slice(0, MAX_OBJECTS).map(item => {
    const columns = Array.isArray(item.columns) ? item.columns : [];
    const limit = Math.min(MAX_COLUMNS_PER_OBJECT, remainingColumns);
    if (columns.length > limit) truncatedColumns = true;
    const selected = columns.slice(0, limit).map(column => ({ name: field(column.name), type: field(column.type),
      nullable: column.nullable === false ? 'false' : column.nullable === true ? 'true' : 'unknown' }));
    remainingColumns -= selected.length;
    return { kind: item.kind, name: field(item.name), columns: selected };
  });
  const tableCount = objects.filter(item => item.kind === 'table').length;
  const viewCount = objects.length - tableCount;
  const columnCount = objects.reduce((count, item) => count + item.columns.length, 0);
  const staleCount = Array.isArray(refresh?.staleObjects) ? refresh.staleObjects.length : 0;
  const truncatedObjects = eligibleObjects.length > MAX_OBJECTS;
  const timestamp = capturedAt.toISOString();
  const dataSource = [
    'Rocketbrain data source diagnostic snapshot',
    `capturedAt=${timestamp}`,
    `provider=${engine}`,
    `name=${field(profile.name)}`,
    `database=${field(database)}`,
    'connectionSecrets=excluded',
    ''
  ].join('\n');
  const introspector = [
    'Rocketbrain live metadata snapshot',
    `capturedAt=${timestamp}`,
    `provider=${engine}`,
    `tables=${tableCount}`,
    `views=${viewCount}`,
    `columns=${columnCount}`,
    `staleObjects=${staleCount}`,
    `truncatedObjects=${truncatedObjects}`,
    `truncatedColumns=${truncatedColumns}`,
    'metadataSource=active Database Explorer catalog',
    ''
  ].join('\n');
  const lines = [`<?xml version="1.0" encoding="UTF-8"?>`,
    `<model source="Rocketbrain" capturedAt="${xml(timestamp)}" provider="${xml(engine)}">`,
    `  <schema name="${xml(database)}">`];
  for (const item of objects) {
    lines.push(`    <${item.kind} name="${xml(item.name)}">`);
    for (const column of item.columns) {
      lines.push(`      <column name="${xml(column.name)}" type="${xml(column.type)}" nullable="${column.nullable}"/>`);
    }
    lines.push(`    </${item.kind}>`);
  }
  lines.push('  </schema>', '</model>', '');
  return Object.freeze({ 'dataSource.txt': dataSource, 'introspector.txt': introspector,
    'model.xml': lines.join('\n') });
}

async function writeIntrospectorFiles(storageRoot, files, assertCurrent = () => {}) {
  if (!path.isAbsolute(storageRoot)) throw Error('A local diagnostics storage directory is required.');
  assertCurrent();
  await fs.mkdir(storageRoot, { recursive: true, mode: 0o700 });
  const root = await fs.realpath(storageRoot);
  assertCurrent();
  const directory = await fs.mkdtemp(path.join(root, 'introspector-'));
  if (path.dirname(directory) !== root || !path.basename(directory).startsWith('introspector-')) {
    throw Error('Diagnostics output escaped its storage directory.');
  }
  try {
    await fs.chmod(directory, 0o700);
    for (const name of ['dataSource.txt', 'introspector.txt', 'model.xml']) {
      assertCurrent();
      const handle = await fs.open(path.join(directory, name), 'wx', 0o600);
      try { await handle.writeFile(files[name], 'utf8'); }
      finally { await handle.close(); }
    }
    assertCurrent();
    return directory;
  } catch (error) {
    if (path.dirname(directory) === root && path.basename(directory).startsWith('introspector-')) {
      await fs.rm(directory, { recursive: true, force: true });
    }
    throw error;
  }
}

module.exports = { diagnosticFiles, writeIntrospectorFiles };
