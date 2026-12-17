'use strict';

// Explicit source-test lane. The integration lane may provision real servers.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const liveOnly = new Set(['db-authoring-grants.test.js']);

function offlineFiles() {
  const files = fs.readdirSync(path.join(root, 'test'))
    .filter(name => name.endsWith('.test.js') && !name.endsWith('.integration.test.js') && !liveOnly.has(name))
    .sort().map(name => 'test/' + name);
  // Project import lives alongside its implementation; keep the Enterprise
  // clone-to-Java model path in the public offline gate.
  files.push('src/java/project-import.test.js');
  // The source build runs this proof before compiling; run it here too so a patch that edits a new Code OSS file
  // without listing it in the source patch inventory fails before a build is started.
  files.push('test/verify-source-contributions.test.cjs');
  return files;
}

// Windows takes at most 32767 characters in one command line, and the names of all files no longer fit.
function inCommandLines(files, room = 20_000) {
  const lines = [[]]; let length = 0;
  for (const file of files) {
    if (lines.at(-1).length && length + file.length + 3 > room) { lines.push([]); length = 0; }
    lines.at(-1).push(file); length += file.length + 3;
  }
  return lines;
}

function main() {
  const files = offlineFiles(), lines = inCommandLines(files);
  console.log(`Running ${files.length} offline test files in ${lines.length} parts; real-server integration files are excluded.`);
  console.log('Tests requiring explicitly configured Java, browser or native extension runtimes may skip.');
  for (const line of lines) {
    const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...line], { cwd: root, env: process.env, windowsHide: true, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exitCode = result.status === null ? 1 : result.status;
  }
}

if (require.main === module) main();
module.exports = { inCommandLines, offlineFiles };
