'use strict';
// What a run configuration, a build or a test started ends with the window (src/java/process-end.js). A process of its own stands for the
// extension host here: it starts a program through a command file, as mvnw.cmd and npm.cmd are started, and ends.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { endAll, endSoon, endWithHost } = require('../src/java/process-end');

const source = path.join(__dirname, '..', 'src', 'java');
const beat = "const fs=require('fs');fs.writeFileSync(process.argv[2]+'.pid',String(process.pid));setInterval(()=>fs.writeFileSync(process.argv[2],String(Date.now())),50);setTimeout(()=>process.exit(),30000);";
const host = `
const [,, way, file, beat] = process.argv, fs = require('node:fs');
const { ProgramConsole } = require(${JSON.stringify(path.join(source, 'debug-console'))}), { execute } = require(${JSON.stringify(path.join(source, 'testing', 'provision'))});
const line = [process.env.ComSpec || 'cmd.exe', '/d', '/s', '/c', '""' + process.execPath + '" "' + beat + '" "' + file + '""'];
const { endSoon } = require(${JSON.stringify(path.join(source, 'process-end'))}), lives = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const own = new ProgramConsole({ send() {}, write() {}, done() {}, options: { whole: way !== 'direct' } });
if (way === 'build') void execute(process.execPath, ['-e', 'require("node:child_process").spawn(process.execPath, [' + JSON.stringify(beat) + ', ' + JSON.stringify(file) + '], { stdio: "ignore", detached: true, windowsHide: true }); setTimeout(() => {}, 30000)'], { cwd: process.cwd() });
else own.launch({ seq: 1, arguments: { args: way === 'direct' ? [process.execPath, beat, file] : line, cwd: process.cwd() } });
const wait = setInterval(() => {
  if (!fs.existsSync(file)) return;
  clearInterval(wait);
  if (way === 'window') own.fromClient({ type: 'request', seq: 2, command: 'disconnect', arguments: { terminateDebuggee: true } });
  if (way === 'left') own.fromClient({ type: 'request', seq: 2, command: 'disconnect', arguments: { terminateDebuggee: false } });
  // Killed as Code OSS kills a host whose deactivation takes too long: what it does at its end is not done.
  if (way === 'late') { endSoon(); const pid = Number(fs.readFileSync(file + '.pid', 'utf8')), until = Date.now() + 10000; setInterval(() => { if (!lives(pid) || Date.now() > until) process.kill(process.pid, 'SIGKILL'); }, 20); return; }
  if (way === 'soon') endSoon();
  process.exit(0);
}, 20);`;

const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function ran(t, way) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-end-')), file = path.join(folder, 'beat'), script = path.join(folder, 'beat.js');
  fs.writeFileSync(script, beat); fs.writeFileSync(path.join(folder, 'host.js'), host);
  let pid;
  t.after(() => { if (pid && alive(pid)) process.kill(pid); setTimeout(() => fs.rmSync(folder, { recursive: true, force: true }), 200); });
  const child = childProcess.spawn(process.execPath, [path.join(folder, 'host.js'), way, file, script], { cwd: folder, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let said = ''; child.stderr.on('data', chunk => { said += chunk; });
  const code = await new Promise(resolve => child.once('close', resolve)); if (way === 'late') assert.notEqual(code, 0); else assert.equal(code, 0, said);
  pid = Number(fs.readFileSync(`${file}.pid`, 'utf8'));
  for (let turn = 0; turn < 40 && alive(pid); turn++) await new Promise(resolve => setTimeout(resolve, 50));
  return alive(pid);
}

test('a program behind a command file ends with the window', { skip: process.platform !== 'win32' }, async t => {
  assert.equal(await ran(t, 'cut'), false, 'the host ends without a word to the program');
  assert.equal(await ran(t, 'window'), false, 'the window tells the program to end and goes at once');
});
test('what a build started ends with it, and a program without a command file as well', { skip: process.platform !== 'win32' }, async t => {
  assert.equal(await ran(t, 'build'), false);
  assert.equal(await ran(t, 'direct'), false);
});
test('a program ends in time when the end of the window is slow, and when it is quick', { skip: process.platform !== 'win32' }, async t => {
  assert.equal(await ran(t, 'late'), false);
  assert.equal(await ran(t, 'soon'), false, 'what was not ended yet is ended at the very end');
});
test('a program that was disconnected is left alone', { skip: process.platform !== 'win32' }, async t => {
  assert.equal(await ran(t, 'left'), true);
});

test('only what still runs is ended, all with one call', () => {
  const child = pid => Object.assign(new EventEmitter(), { pid }), first = child(11), ended = child(12), left = child(13), group = child(14), never = child(undefined), calls = [];
  endWithHost(first); endWithHost(ended); const leave = endWithHost(left); endWithHost(group, { isGroup: true }); endWithHost(never);
  ended.emit('exit', 0); leave(); never.emit('error', Error('no such program'));
  endSoon({ platform: 'win32', run: (...args) => { calls.push(args); return new EventEmitter(); } }); endSoon({ platform: 'linux', run: () => assert.fail('the end is quick there') });
  endAll({ platform: 'win32', run: (...args) => calls.push(args) }); assert.deepEqual(calls[0].slice(0, 2), calls[1].slice(0, 2), 'what is not gone by then is ended again'); calls.shift();
  assert.equal(path.basename(calls[0][0]), 'taskkill.exe'); assert.ok(path.isAbsolute(calls[0][0]));
  assert.deepEqual(calls[0][1], ['/PID', '11', '/PID', '14', '/T', '/F']);
  endAll({ platform: 'win32', run: (...args) => calls.push(args) }); assert.equal(calls.length, 1, 'each is ended once');
  const killed = []; endWithHost(child(21)); endWithHost(child(22), { isGroup: true });
  endAll({ platform: 'linux', kill: (...args) => { killed.push(args); throw Error('gone'); } });
  assert.deepEqual(killed, [[21, 'SIGKILL'], [-22, 'SIGKILL']]);
});
