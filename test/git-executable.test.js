'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const test = require('node:test');
const { configuredGitPath, gitInvocation, testGitExecutable, wslLocation } =
  require('../src/git/git-executable');

test('Git executable selection accepts an absolute native path and rejects commands with shell syntax', () => {
  const native = String.raw`C:\Program Files\Git\bin\git.exe`;
  assert.equal(configuredGitPath(native), native);
  assert.equal(gitInvocation(native, String.raw`C:\Projects\sample`, 'win32').file, native);
  assert.deepEqual(gitInvocation('', String.raw`C:\Projects\sample`, 'win32').argsBeforeGit, []);
  assert.throws(() => configuredGitPath('git; rm -rf something'), { code: 'invalid-git-path' });
  assert.throws(() => configuredGitPath('git\nother'), { code: 'invalid-git-path' });
});

test('WSL Git selection translates only paths inside the same WSL distribution', () => {
  const selected = String.raw`\\wsl$\Ubuntu\usr\bin\git`;
  const destination = String.raw`\\wsl$\Ubuntu\home\runner\project`;
  assert.deepEqual(wslLocation(selected), { distribution: 'Ubuntu', linuxPath: '/usr/bin/git' });
  const plan = gitInvocation(selected, destination, 'win32');
  assert.equal(plan.file, 'wsl.exe');
  assert.deepEqual(plan.argsBeforeGit,
    ['--distribution', 'Ubuntu', '--cd', '/home/runner', '--exec', '/usr/bin/git']);
  assert.equal(plan.convertPath(String.raw`\\wsl$\Ubuntu\home\runner\.project.rocketbrain-clone-123`),
    '/home/runner/.project.rocketbrain-clone-123');
  assert.throws(() => plan.convertPath(String.raw`\\wsl$\Debian\home\runner\project`),
    { code: 'wsl-destination-required' });
  assert.throws(() => gitInvocation(selected, String.raw`C:\Projects\project`, 'win32'),
    { code: 'wsl-destination-required' });
  assert.throws(() => gitInvocation(String.raw`\\wsl$\Debian\usr\bin\git`, destination, 'win32'),
    { code: 'wsl-destination-required' });
});

test('WSL project destination selects Git in its distribution when no custom executable is configured', () => {
  const destination = String.raw`\\wsl.localhost\Debian\home\runner\repo`;
  const plan = gitInvocation('', destination, 'win32');
  assert.equal(plan.file, 'wsl.exe');
  assert.deepEqual(plan.argsBeforeGit,
    ['--distribution', 'Debian', '--cd', '/home/runner', '--exec', '/usr/bin/git']);
  assert.equal(plan.windowsGit, false);
});

test('Git executable Test runs the selected native or WSL binary without shell interpretation', async () => {
  const launches = [];
  const fakeSpawn = (file, args, options) => {
    launches.push({ file, args, options });
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    setImmediate(() => {
      child.stdout.emit('data', 'git version 2.51.0.windows.1\n');
      child.emit('close', 0);
    });
    return child;
  };
  const native = await testGitExecutable(String.raw`C:\Program Files\Git\bin\git.exe`,
    { platform: 'win32', spawn: fakeSpawn });
  const wsl = await testGitExecutable(String.raw`\\wsl$\Ubuntu\usr\bin\git`,
    { platform: 'win32', spawn: fakeSpawn });
  assert.deepEqual(native, { status: 'available', version: 'git version 2.51.0.windows.1' });
  assert.equal(wsl.status, 'available');
  assert.equal(launches[0].file, String.raw`C:\Program Files\Git\bin\git.exe`);
  assert.deepEqual(launches[1].args,
    ['--distribution', 'Ubuntu', '--exec', '/usr/bin/git', '--version']);
  assert.equal(launches.every(call => call.options.shell === false), true);
});

test('Git executable Test returns a bounded failure when the selected binary cannot start', async () => {
  const failed = await testGitExecutable('git', { spawn: () => { throw Error('private process details'); } });
  assert.deepEqual(failed, { status: 'failed', code: 'git-unavailable', message: 'Git could not be started.' });
  assert.equal(JSON.stringify(failed).includes('private process details'), false);
});
