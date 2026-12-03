#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mirror = join(root, 'test/fixtures/gradle-offline-mirror');
const manifest = JSON.parse(await readFile(join(mirror, 'artifacts.json'), 'utf8'));
assert.equal(manifest.origin, 'https://repo.maven.apache.org/maven2/');
assert.equal(Object.keys(manifest.artifacts).length, 5);
const mode = process.argv[2];
if (!['--fetch', '--verify'].includes(mode) || process.argv.length !== 3)
  throw Error('Usage: node scripts/reviewed-gradle-fixture-artifacts.mjs --fetch|--verify');

for (const [relative, pin] of Object.entries(manifest.artifacts)) {
  assert.match(relative, /^(?:[a-z0-9.-]+\/)+[a-z0-9.-]+\.(?:jar|pom)$/u);
  assert.match(pin, /^[a-f0-9]{64}$/u);
  const target = join(mirror, relative);
  let bytes;
  try { bytes = await readFile(target); }
  catch (error) {
    if (error.code !== 'ENOENT' || mode === '--verify') throw error;
    const reply = await fetch(manifest.origin + relative,
      { redirect: 'error', signal: AbortSignal.timeout(20000) });
    assert.equal(reply.status, 200, `Official Maven Central returned ${reply.status} for ${relative}`);
    const chunks = [];
    let size = 0;
    for await (const chunk of reply.body) {
      size += chunk.length;
      assert.ok(size <= 1024 * 1024, `Fixture artifact exceeds 1 MiB: ${relative}`);
      chunks.push(chunk);
    }
    bytes = Buffer.concat(chunks);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), pin, relative);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes, { flag: 'wx' });
  }
  assert.ok(bytes.length <= 1024 * 1024, `Fixture artifact exceeds 1 MiB: ${relative}`);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), pin, relative);
}
assert.equal(Object.keys(manifest.licenses).length, 2);
for (const [name, pin] of Object.entries(manifest.licenses)) {
  assert.match(name, /^LICENSE-(?:junit-4\.13\.2|hamcrest-core-1\.3)\.txt$/u);
  assert.match(pin, /^[a-f0-9]{64}$/u);
  const bytes = await readFile(join(mirror, name));
  assert.ok(bytes.length <= 16384, `Fixture license exceeds 16 KiB: ${name}`);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), pin, name);
}
console.log(`Verified five official Maven Central Gradle fixture artifacts (${mode.slice(2)}).`);
