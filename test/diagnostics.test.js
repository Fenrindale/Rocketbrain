'use strict';

// Help > Diagnostic Tools and Collect Logs (src/diagnostics.js): the files they write.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const yauzl = require('yauzl');
const { createDiagnostics } = require('../src/diagnostics');
const { zipArchive } = require('../src/zip-writer');

const date = new Date(2026, 11, 17, 5, 6, 7);
async function place(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-diagnostics-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  return folder;
}
const unzip = bytes => new Promise((resolve, reject) => yauzl.fromBuffer(bytes, { lazyEntries: true }, (error, zip) => {
  if (error) { reject(error); return; }
  const found = {};
  zip.on('entry', entry => zip.openReadStream(entry, (failed, stream) => {
    if (failed) { reject(failed); return; }
    const chunks = []; stream.on('data', chunk => chunks.push(chunk)).on('end', () => { found[entry.fileName] = Buffer.concat(chunks).toString('utf8'); zip.readEntry(); });
  })).on('end', () => resolve(found)).on('error', reject);
  zip.readEntry();
}));
const vscode = { version: '1.143.1', extensions: { all: [{ id: 'a.b', packageJSON: { version: '1.2.3' } }, { id: 'built.in', packageJSON: { isBuiltin: true } }] } };

test('a ZIP archive keeps names and contents, also in Korean', async () => {
  assert.deepEqual(await unzip(zipArchive({ 'a.txt': 'one', '폴더/이름.txt': '둘', 'b.bin': Buffer.from([65, 66]) })), { 'a.txt': 'one', '폴더/이름.txt': '둘', 'b.bin': 'AB' });
});

test('Collect Logs packs the log folder with a page about the system', async t => {
  const folder = await place(t), logs = path.join(folder, 'logs');
  await fs.mkdir(path.join(logs, 'window1'), { recursive: true });
  await fs.writeFile(path.join(logs, 'main.log'), 'started\n'); await fs.writeFile(path.join(logs, 'window1', 'renderer.log'), 'shown\n');
  const { file, files } = await createDiagnostics(vscode, { now: () => date }).collectLogs({ logs, folder: path.join(folder, 'snapshots'), about: { version: '0.325.0', mode: 'Java' } });
  assert.equal(path.basename(file), 'rocketbrain-logs-20261217-050607.zip');
  assert.equal(files, 2);
  const found = await unzip(await fs.readFile(file));
  assert.deepEqual([found['logs/main.log'], found['logs/window1/renderer.log']], ['started\n', 'shown\n']);
  assert.match(found['about.txt'], /^Rocketbrain 0\.325\.0\n[\s\S]*Mode: Java\nExtensions:\n {2}a\.b 1\.2\.3\n$/u);
  assert.equal('left-out.txt' in found, false);
});

test('Dump Threads writes the own process and the Java engine, without the environment', async t => {
  const folder = await place(t), asked = [];
  const node = { platform: 'win32', env: { SECRET_KEY: 'hidden', JAVA_TOOL_OPTIONS: '-agent' }, report: { getReport: () => ({ header: { commandLine: ['secret-argument'] }, environmentVariables: { SECRET_KEY: 'hidden' },
    javascriptStack: { message: 'Error: report', stack: ['at run (a.js:1:1)'] }, libuv: [{ type: 'timer', is_active: true }, { type: 'timer', is_active: true }, { type: 'tcp', is_active: false }] }) } };
  const run = (program, args, options, done) => { asked.push([program, args, options.env]); done(null, '4242:\r\n"main" #1\r\n'); };
  const { file } = await createDiagnostics(vscode, { node, run, now: () => date, java: () => ({ engineProcess: () => ({ pid: 4242, javaHome: path.join(folder, 'jdk') }) }) }).dumpThreads({ folder });
  assert.equal(path.basename(file), 'threadDump-20261217-050607.txt');
  const text = await fs.readFile(file, 'utf8');
  assert.match(text, /at run \(a\.js:1:1\)[\s\S]*timer: 2[\s\S]*--- Java engine ---\n\n4242:\n"main" #1\n$/u);
  assert.doesNotMatch(text, /hidden|secret-argument/u);
  assert.deepEqual(asked, [[path.join(folder, 'jdk', 'bin', 'jcmd.exe'), ['-J-Dstdout.encoding=UTF-8', '4242', 'Thread.print', '-l'], { SECRET_KEY: 'hidden' }]]);
  const alone = await createDiagnostics(vscode, { node, run, now: () => date }).dumpThreads({ folder });
  assert.match(await fs.readFile(alone.file, 'utf8'), /The Java engine is not running\.\n$/u);
});

test('CPU profiling runs until it is stopped and writes a profile', async t => {
  const folder = await place(t), tools = createDiagnostics(vscode, { now: () => date });
  assert.equal(tools.profiling(), false);
  assert.equal(await tools.stopProfile({ folder }), undefined);
  await tools.startProfile(); await tools.startProfile();
  assert.equal(tools.profiling(), true);
  const { file } = await tools.stopProfile({ folder });
  assert.equal(tools.profiling(), false);
  assert.equal(path.basename(file), 'rocketbrain-cpu-20261217-050607.cpuprofile');
  assert.ok(Array.isArray(JSON.parse(await fs.readFile(file, 'utf8')).nodes));
});

test('a memory snapshot goes to the named folder', async t => {
  const folder = await place(t), written = [];
  const { file } = await createDiagnostics(vscode, { now: () => date, v8: () => ({ writeHeapSnapshot: name => { written.push(name); return name; } }) }).memorySnapshot({ folder });
  assert.deepEqual(written, [file]);
  assert.equal(path.basename(file), 'rocketbrain-memory-20261217-050607.heapsnapshot');
  await assert.rejects(createDiagnostics(vscode).memorySnapshot({ folder: 'relative' }), /absolute folder/u);
});
