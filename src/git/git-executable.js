'use strict';

const path = require('node:path');
const { spawn } = require('node:child_process');

const WSL_ROOT = /^\\\\wsl(?:\$|\.localhost)\\([^\\]+)(?:\\(.*))?$/i;

function wslLocation(value) {
  const match = WSL_ROOT.exec(String(value || ''));
  if (!match || !match[1] || !match[2]) return undefined;
  const segments = match[2].split('\\');
  if (segments.some(segment => !segment || segment === '.' || segment === '..')) return undefined;
  return { distribution: match[1], linuxPath: `/${segments.join('/')}` };
}

function invalid(code, message) {
  return Object.assign(Error(message), { code });
}

function configuredGitPath(value) {
  if (value === undefined || value === null || String(value).trim() === '') return '';
  if (typeof value !== 'string' || value.includes('\0') || value.includes('\r') || value.includes('\n')) {
    throw invalid('invalid-git-path', 'Choose a Git executable file.');
  }
  const selected = value.trim();
  if (selected === 'git' || selected === 'git.exe') return selected;
  const wsl = wslLocation(selected);
  if (wsl) {
    if (path.posix.basename(wsl.linuxPath) !== 'git') {
      throw invalid('invalid-git-path', 'Choose the Git executable in WSL.');
    }
    return selected;
  }
  if (/^\\\\wsl/i.test(selected)) {
    throw invalid('invalid-git-path', 'Choose a valid WSL Git executable path.');
  }
  if (!path.isAbsolute(selected) && !path.win32.isAbsolute(selected)) {
    throw invalid('invalid-git-path', 'Choose an absolute Git executable path.');
  }
  return selected;
}

function gitInvocation(executablePath, destination, platform = process.platform) {
  const selected = configuredGitPath(executablePath);
  const destinationWsl = platform === 'win32' ? wslLocation(destination) : undefined;
  const selectedWsl = platform === 'win32' ? wslLocation(selected) : undefined;
  if (platform === 'win32' && /^\\\\wsl/i.test(selected) && !selectedWsl) {
    throw invalid('invalid-git-path', 'Choose a valid WSL Git executable path.');
  }
  if (selectedWsl || destinationWsl) {
    const distribution = destinationWsl?.distribution || selectedWsl.distribution;
    if (!destinationWsl || (selectedWsl && selectedWsl.distribution.toLowerCase() !== distribution.toLowerCase())) {
      throw invalid('wsl-destination-required', 'Choose a destination in the selected WSL distribution.');
    }
    const executable = selectedWsl?.linuxPath || '/usr/bin/git';
    const convertPath = value => {
      const location = wslLocation(value);
      if (!location || location.distribution.toLowerCase() !== distribution.toLowerCase()) {
        throw invalid('wsl-destination-required', 'Choose a destination in the selected WSL distribution.');
      }
      return location.linuxPath;
    };
    return {
      file: 'wsl.exe',
      argsBeforeGit: ['--distribution', distribution, '--cd',
        path.posix.dirname(destinationWsl.linuxPath), '--exec', executable],
      convertPath,
      cwd: undefined,
      windowsGit: false
    };
  }
  return { file: selected || 'git', argsBeforeGit: [], convertPath: value => value,
    cwd: path.dirname(destination), windowsGit: platform === 'win32' };
}

async function testGitExecutable(executablePath, options = {}) {
  let selected;
  try { selected = configuredGitPath(executablePath); }
  catch (error) { return { status: 'failed', code: error.code || 'invalid-git-path', message: error.message }; }
  const platform = options.platform || process.platform;
  const wsl = platform === 'win32' ? wslLocation(selected) : undefined;
  const file = wsl ? 'wsl.exe' : selected || 'git';
  const args = wsl ? ['--distribution', wsl.distribution, '--exec', wsl.linuxPath, '--version'] : ['--version'];
  const launch = options.spawn || spawn;
  const timeoutMs = options.timeoutMs || 8000;
  return new Promise(resolve => {
    let child;
    try { child = launch(file, args, { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); }
    catch { resolve({ status: 'failed', code: 'git-unavailable', message: 'Git could not be started.' }); return; }
    let settled = false;
    let timer;
    let stdout = '';
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    child.stdout?.on('data', chunk => { stdout = (stdout + String(chunk)).slice(0, 256); });
    child.once('error', () => finish({ status: 'failed', code: 'git-unavailable', message: 'Git could not be started.' }));
    child.once('close', code => {
      const version = /^git version [0-9][^\r\n]{0,96}/i.exec(stdout.trim())?.[0];
      finish(code === 0 && version ? { status: 'available', version } :
        { status: 'failed', code: 'git-test-failed', message: 'Git executable test failed.' });
    });
    timer = setTimeout(() => {
      child.kill?.();
      finish({ status: 'failed', code: 'git-test-timeout', message: 'Git executable test timed out.' });
    }, timeoutMs);
    timer.unref?.();
  });
}

module.exports = { configuredGitPath, gitInvocation, testGitExecutable, wslLocation };
