'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

const providers = new Set(['url', 'github', 'githubEnterprise', 'gitlab']);

function fail(code, message) { return { status: 'failed', code, message }; }

function normalizedServer(value) {
  if (!value) return undefined;
  const text = String(value).trim();
  const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      (url.pathname !== '/' && url.pathname !== '')) throw Error('Use an HTTPS server address without credentials or a path.');
  return url.origin;
}

function validateCloneRequest(input) {
  if (!input || !providers.has(input.provider)) throw Error('Choose a repository source.');
  const remote = String(input.url || '').trim();
  if (!remote || /^[\s-]/.test(remote) || /[\0\r\n]/.test(remote)) throw Error('Enter a valid repository URL.');
  let remoteUrl;
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(remote)) {
    remoteUrl = new URL(remote);
    if (!['https:', 'http:', 'ssh:', 'git:', 'file:'].includes(remoteUrl.protocol) ||
        (remoteUrl.username && !(remoteUrl.protocol === 'ssh:' && remoteUrl.username === 'git')) ||
        remoteUrl.password || remoteUrl.hash || remoteUrl.search) {
      throw Error('Use a supported repository URL without embedded credentials.');
    }
  } else if (!/^[^@\s]+@[^:\s]+:.+/.test(remote) && !path.isAbsolute(remote)) {
    throw Error('Use an HTTPS, SSH, or local repository path.');
  }
  const destination = String(input.destination || '').trim();
  if (!path.isAbsolute(destination) || /[\0\r\n]/.test(destination)) throw Error('Choose an absolute destination folder.');
  const resolvedDestination = path.resolve(destination);
  if (resolvedDestination === path.parse(resolvedDestination).root) throw Error('Choose a project folder below a drive root.');
  const shallow = input.shallow === true;
  const depth = shallow ? Number(input.depth ?? 1) : undefined;
  if (shallow && (!Number.isInteger(depth) || depth < 1 || depth > 1000000)) throw Error('Shallow history must be 1 to 1000000 commits.');
  const server = normalizedServer(input.server || (input.provider === 'github' ? 'https://github.com' :
    input.provider === 'gitlab' ? 'https://gitlab.com' : undefined));
  if (input.provider === 'githubEnterprise' && !server) throw Error('Enter the GitHub Enterprise server.');
  if (input.provider === 'github' && server !== 'https://github.com') {
    throw Error('Use GitHub Enterprise for a custom GitHub server.');
  }
  if (input.provider !== 'url' && server) {
    const scpHost = !remoteUrl && /^([^@\s]+)@([^:\s]+):(.+)$/.exec(remote)?.[2];
    const remoteHost = remoteUrl?.hostname || scpHost;
    if ((remoteUrl && !['https:', 'ssh:'].includes(remoteUrl.protocol)) ||
        !remoteHost || remoteHost.toLowerCase() !== new URL(server).hostname.toLowerCase() ||
        (remoteUrl?.protocol === 'https:' && remoteUrl.origin.toLowerCase() !== server.toLowerCase())) {
      throw Error('Use an HTTPS or SSH repository URL on the selected account server.');
    }
  }
  if (input.token && (!remoteUrl || remoteUrl.protocol !== 'https:' || !server || remoteUrl.origin.toLowerCase() !== server.toLowerCase())) {
    throw Error('A token can only be used with HTTPS on its selected account server.');
  }
  return { provider: input.provider, url: remote, destination: resolvedDestination, shallow, depth, server };
}

function progressFromLine(line) {
  const match = /(?:Receiving objects|Resolving deltas|Updating files|Checking out files|Fetching submodule|Cloning into)[^\r\n]*?(\d{1,3})%/i.exec(line);
  if (!match) return undefined;
  const percent = Number(match[1]);
  if (percent < 0 || percent > 100) return undefined;
  const phase = /Resolving deltas/i.test(line) ? 'resolving' :
    /Updating files|Checking out files/i.test(line) ? 'checkout' :
    /submodule/i.test(line) ? 'submodules' : 'receiving';
  return { phase, percent };
}

function gitFailure(flags) {
  if (flags.auth) return fail('authentication-failed', 'Repository authentication failed. Review the selected account or token.');
  if (flags.certificate) return fail('certificate-error', 'The Git server certificate could not be verified.');
  if (flags.notFound) return fail('repository-not-found', 'The repository was not found or access was denied.');
  if (flags.network) return fail('network-error', 'The Git server could not be reached.');
  return fail('clone-failed', 'The repository could not be cloned. Check Git output in a private session.');
}

async function exists(file, io = fs) {
  try { await io.lstat(file); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

function safeTemporaryTarget(parent, staging, prefix) {
  const resolvedParent = path.resolve(parent);
  const resolvedStaging = path.resolve(staging);
  const relative = path.relative(resolvedParent, resolvedStaging);
  return relative && !relative.startsWith('..' + path.sep) && relative !== '..' &&
    !path.isAbsolute(relative) && path.basename(staging).startsWith(prefix);
}

async function runGitClone(request, options = {}) {
  let input;
  try { input = validateCloneRequest(request); }
  catch (error) { return fail('invalid-request', error.message); }
  const io = options.fs || fs;
  const launch = options.spawn || spawn;
  const parent = path.dirname(input.destination);
  const prefix = `.${path.basename(input.destination)}.rocketbrain-clone-`;
  let staging;
  let result;
  try {
    await io.mkdir(parent, { recursive: true });
    const parentStat = await io.stat(parent);
    if (!parentStat.isDirectory()) return fail('invalid-destination', 'The destination parent is not a folder.');
    if (await exists(input.destination, io)) return fail('destination-exists', 'The destination already exists. Choose another folder.');
    staging = await io.mkdtemp(path.join(parent, prefix));
    const args = [...(options.gitPrefixArgs || []), 'clone', '--progress', '--recurse-submodules',
      ...(input.shallow ? ['--depth', String(input.depth)] : []), '--', input.url, staging];
    const child = launch(options.gitPath || 'git', args, {
      cwd: parent, shell: false, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'],
      env: { ...process.env, ...(options.env || {}) }
    });
    const flags = { auth: false, certificate: false, notFound: false, network: false };
    let fragment = '';
    const onText = chunk => {
      fragment = (fragment + String(chunk)).slice(-2048);
      const lines = fragment.split(/[\r\n]+/);
      fragment = lines.pop() || '';
      for (const line of lines) {
        flags.auth ||= /Authentication failed|could not read Username|HTTP 401|HTTP 403|access denied/i.test(line);
        flags.certificate ||= /SSL certificate problem|certificate verify failed/i.test(line);
        flags.notFound ||= /repository not found|not found or you do not have permission/i.test(line);
        flags.network ||= /Could not resolve host|Connection timed out|Failed to connect|network is unreachable/i.test(line);
        const progress = progressFromLine(line);
        if (progress) options.onProgress?.(progress);
      }
    };
    child.stderr?.on('data', onText);
    let cancelled = options.signal?.aborted === true;
    let stopPromise;
    const stop = () => {
      cancelled = true;
      if (stopPromise) return;
      if (process.platform === 'win32' && child.pid) {
        stopPromise = new Promise(resolve => {
          const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'],
            { stdio: 'ignore', windowsHide: true });
          killer.once('error', () => { child.kill(); resolve(); });
          killer.once('close', () => resolve());
        });
      } else {
        child.kill();
        stopPromise = Promise.resolve();
      }
    };
    if (cancelled) stop();
    else options.signal?.addEventListener('abort', stop, { once: true });
    let outcome;
    try {
      outcome = await new Promise(resolve => {
        let settled = false;
        const done = value => { if (!settled) { settled = true; resolve(value); } };
        child.once('error', error => done({ error }));
        child.once('close', code => done({ code }));
      });
    } finally {
      options.signal?.removeEventListener('abort', stop);
    }
    if (stopPromise) await stopPromise;
    onText('\n');
    if (cancelled) result = { status: 'cancelled' };
    else if (outcome.error) result = fail('git-unavailable', 'Git could not be started. Configure an installed Git executable.');
    else if (outcome.code !== 0) result = gitFailure(flags);
    else if (!await exists(path.join(staging, '.git'), io)) result = fail('invalid-clone', 'Git finished without a repository at the destination.');
    else if (await exists(input.destination, io)) result = fail('destination-exists', 'The destination was created while cloning. Choose another folder.');
    else {
      await io.rename(staging, input.destination);
      staging = undefined;
      result = { status: 'cloned', destination: input.destination, opened: false };
    }
  } catch (error) {
    result = fail(error.code === 'ENOENT' ? 'invalid-destination' : 'clone-failed',
      error.code === 'ENOENT' ? 'The destination parent folder does not exist.' : 'The repository could not be cloned.');
  } finally {
    if (staging && safeTemporaryTarget(parent, staging, prefix)) {
      try { await io.rm(staging, { recursive: true, force: true }); }
      catch { result = fail('cleanup-failed', 'A temporary clone folder could not be removed. Review the destination privately.'); }
    }
  }
  return result;
}

module.exports = { normalizedServer, validateCloneRequest, progressFromLine, runGitClone, safeTemporaryTarget };
