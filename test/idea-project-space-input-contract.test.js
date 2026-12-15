'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
// PowerShell 7 runs the script; a computer without it skips these.
const powershell = process.platform === 'win32' && !spawnSync('pwsh', ['-NoProfile', '-Command', 'exit 0']).error;
const script = path.join(root, 'scripts', 'idea-view-census-window.ps1');

test('Project Space observation script parses before GUI use', {skip: !powershell}, () => {
  const pathLiteral = script.replace(/'/g, "''");
  const command = `$tokens=$null; $errors=$null; [void][System.Management.Automation.Language.Parser]::ParseFile('${pathLiteral}',[ref]$tokens,[ref]$errors); if($errors.Count){$errors | ForEach-Object { Write-Error $_.Message }; exit 1}`;
  const result = spawnSync('pwsh', ['-NoProfile', '-Command', command], {encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
});

test('Project Space rejects incomplete window ownership before process or evidence access', {skip: !powershell}, () => {
  const evidenceRoot = path.join(root, 'research', 'captures', 'idea-project-space-077', 'contract');
  for (const [targetClass, windowHandle] of [['SunAwtWindow', '123'], ['SunAwtFrame', '0']]) {
    const evidenceDirectory = path.join(evidenceRoot, crypto.randomBytes(8).toString('hex'));
    const result = spawnSync('pwsh', ['-NoProfile', '-File', script,
      '-TargetPid', '0', '-NotBeforeUtc', new Date().toISOString(),
      '-Action', 'ProjectSpace', '-ExpectedClass', targetClass,
      '-ExpectedTitle', 'Wrong target', '-WindowHandle', windowHandle,
      '-ClientX', '1', '-ClientY', '1',
      '-EvidenceRoot', evidenceRoot, '-EvidenceDirectory', evidenceDirectory], {encoding: 'utf8'});
    assert.notEqual(result.status, 0);
    assert.match(result.stderr + result.stdout, /Project Space input requires the exact IntelliJ main frame/);
    assert.equal(fs.existsSync(evidenceDirectory), false);
  }
});
