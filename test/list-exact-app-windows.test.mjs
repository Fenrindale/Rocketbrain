import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../scripts/list-exact-app-windows.ps1');
test('read-only enumerator compiles and excludes same-name processes at other paths', {
  skip: process.platform !== 'win32'
}, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-window-list-'));
  try {
    const fake = path.join(folder, 'idea64.exe');
    fs.writeFileSync(fake, 'synthetic file, not executable');
    const result = spawnSync('pwsh', ['-NoProfile', '-File', script,
      '-Product', 'idea', '-ExpectedProcessPath', fake], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), []);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});
