'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const JAVA_KEYWORDS = new Set((
  'abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for ' +
  'goto if implements import instanceof int interface long native new package private protected public return short static strictfp super ' +
  'switch synchronized this throw throws transient try void volatile while true false null record sealed permits var yield'
).split(' '));

function words(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 128) throw Error('Use a named catalog object and named columns.');
  const parts = value.normalize('NFKC').match(/[\p{L}\p{N}]+/gu);
  if (!parts?.length) throw Error('The catalog name cannot form a Java identifier.');
  return parts.map(part => part === part.toUpperCase() ? part.toLowerCase() : part);
}

function title(part) { return part[0].toUpperCase() + part.slice(1); }
function javaName(value, className) {
  const parts = words(value);
  const name = className
    ? parts.map(title).join('')
    : parts[0][0].toLowerCase() + parts[0].slice(1) + parts.slice(1).map(title).join('');
  const valid = /^[$_\p{L}][$_\p{L}\p{N}]*$/u.test(name) ? name : (className ? 'Table' : 'field') + name;
  if (className && /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/iu.test(valid)) return valid + '_';
  return JAVA_KEYWORDS.has(valid) ? valid + '_' : valid;
}

function javaType(sqlType) {
  if (typeof sqlType !== 'string' || !sqlType.trim() || sqlType.length > 128) throw Error('Every catalog column needs a SQL type.');
  const normalized = sqlType.trim().toLowerCase();
  const base = /^([a-z]+)\b/u.exec(normalized)?.[1];
  if (!base) return 'java.lang.Object';
  if (base === 'bigint') return /\bunsigned\b/u.test(normalized) ? 'java.math.BigInteger' : 'java.lang.Long';
  if (['int', 'integer'].includes(base)) return /\bunsigned\b/u.test(normalized) ? 'java.lang.Long' : 'java.lang.Integer';
  if (base === 'mediumint' || base === 'year') return 'java.lang.Integer';
  if (base === 'smallint') return /\bunsigned\b/u.test(normalized) ? 'java.lang.Integer' : 'java.lang.Short';
  if (base === 'tinyint') return /\bunsigned\b/u.test(normalized) ? 'java.lang.Short' : 'java.lang.Byte';
  if (['decimal', 'numeric', 'dec', 'fixed'].includes(base)) return 'java.math.BigDecimal';
  if (base === 'float') return 'java.lang.Float';
  if (['double', 'real'].includes(base)) return 'java.lang.Double';
  if (['bool', 'boolean'].includes(base)) return 'java.lang.Boolean';
  if (base === 'bit') return 'byte[]';
  if (base === 'date') return 'java.time.LocalDate';
  if (base === 'time') return 'java.time.LocalTime';
  if (['datetime', 'timestamp'].includes(base)) return 'java.sql.Timestamp';
  if (['binary', 'varbinary', 'blob', 'tinyblob', 'mediumblob', 'longblob'].includes(base)) return 'byte[]';
  if (['char', 'varchar', 'tinytext', 'text', 'mediumtext', 'longtext', 'enum', 'set', 'json'].includes(base)) return 'java.lang.String';
  return 'java.lang.Object';
}

function generatePojoSource(table) {
  if (!table || !['table', 'view'].includes(table.kind) || !Array.isArray(table.columns) ||
      !table.columns.length || table.columns.length > 512) {
    throw Error('Select one table or view with observed columns.');
  }
  const className = javaName(table.name, true);
  const names = new Set();
  const fields = table.columns.map(column => {
    const name = javaName(column?.name, false);
    if (names.has(name)) throw Error('Two catalog columns map to the same Java field. Rename a column before generating.');
    names.add(name);
    return { name, suffix: title(name), type: javaType(column.type) };
  });
  const lines = [`public class ${className} {`];
  for (const field of fields) lines.push(`    private ${field.type} ${field.name};`);
  for (const field of fields) {
    lines.push('', `    public ${field.type} get${field.suffix}() {`, `        return ${field.name};`, '    }',
      '', `    public void set${field.suffix}(${field.type} ${field.name}) {`, `        this.${field.name} = ${field.name};`, '    }');
  }
  lines.push('}', '');
  return { fileName: `${className}.java`, className, source: lines.join('\n') };
}

function validatePojoSource(pojo) {
  if (!pojo || typeof pojo.className !== 'string' ||
      !/^[$_\p{L}][$_\p{L}\p{N}]*$/u.test(pojo.className) ||
      pojo.fileName !== `${pojo.className}.java` ||
      typeof pojo.source !== 'string' || !pojo.source.startsWith(`public class ${pojo.className} {`)) {
    throw Error('Choose a local output folder for a reviewed Java class.');
  }
}

const outputName = name => name.normalize('NFKC').toLowerCase();
function validatePojoBatch(pojos) {
  if (!Array.isArray(pojos) || !pojos.length || pojos.length > 32) {
    throw Error('Select between 1 and 32 current tables or views.');
  }
  const names = new Set();
  for (const pojo of pojos) {
    validatePojoSource(pojo);
    const name = outputName(pojo.fileName);
    if (names.has(name)) {
      throw Error(`Selected tables or views would generate the same Java file ${pojo.fileName}.`);
    }
    names.add(name);
  }
  return pojos;
}

async function preflightPojoSources(directory, pojos, assertCurrent = () => {}) {
  validatePojoBatch(pojos);
  if (typeof directory !== 'string' || !path.isAbsolute(directory)) {
    throw Error('Choose a local output folder for reviewed Java classes.');
  }
  const targetDirectory = await fs.realpath(directory);
  if (!(await fs.stat(targetDirectory)).isDirectory()) throw Error('Choose an existing output folder.');
  assertCurrent();
  const existing = new Set((await fs.readdir(targetDirectory)).map(outputName));
  for (const pojo of pojos) {
    if (existing.has(outputName(pojo.fileName))) {
      throw Error(`The output file ${pojo.fileName} already exists. Choose another folder.`);
    }
  }
  return targetDirectory;
}

async function writePojoSource(directory, pojo, assertCurrent = () => {}) {
  if (typeof directory !== 'string' || !path.isAbsolute(directory)) {
    throw Error('Choose a local output folder for a reviewed Java class.');
  }
  validatePojoSource(pojo);
  const targetDirectory = await fs.realpath(directory);
  if (!(await fs.stat(targetDirectory)).isDirectory()) throw Error('Choose an existing output folder.');
  const destination = path.join(targetDirectory, pojo.fileName);
  assertCurrent();
  let handle;
  try { handle = await fs.open(destination, 'wx', 0o644); }
  catch (error) {
    if (error?.code === 'EEXIST') throw Error(`The output file ${pojo.fileName} already exists. Choose another folder.`);
    throw error;
  }
  try {
    assertCurrent();
    await handle.writeFile(pojo.source, 'utf8');
    await handle.close();
  }
  catch (error) {
    await handle.close().catch(() => {});
    try { await fs.unlink(destination); }
    catch {
      const failure = Error(`The output file ${pojo.fileName} may contain a partial write. Inspect it before retrying.`);
      failure.code = 'ROCKETBRAIN_POJO_PARTIAL_OUTPUT';
      failure.cause = error;
      throw failure;
    }
    throw error;
  }
  return destination;
}

async function writePojoSources(directory, pojos, assertCurrent = () => {}) {
  const targetDirectory = await preflightPojoSources(directory, pojos, assertCurrent);
  const files = [];
  for (const [index, pojo] of pojos.entries()) {
    try {
      assertCurrent();
      files.push(await writePojoSource(targetDirectory, pojo, assertCurrent));
    } catch (error) {
      const failedFileMayExist = error?.code === 'ROCKETBRAIN_POJO_PARTIAL_OUTPUT';
      if (!files.length && !failedFileMayExist) throw error;
      return { state: 'partial', files, failedFile: pojo.fileName,
        remainingFileNames: pojos.slice(index).map(item => item.fileName),
        failedFileMayExist,
        message: error?.message || String(error) };
    }
  }
  return { state: 'created', files };
}

module.exports = { generatePojoSource, javaType, writePojoSource, validatePojoBatch,
  preflightPojoSources, writePojoSources };
