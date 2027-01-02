'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { gitInvocation } = require('./git-executable');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');

const COUNTED_GIT_CONFIG = /^GIT_CONFIG_(?:COUNT|(?:KEY|VALUE)_\d+)$/i;

const providers = new Set(['url', 'github', 'githubEnterprise', 'gitlab']);
const validationMessages = new Set([
  'Choose a repository source.',
  'Enter a valid repository URL.',
  'Use a supported repository URL without embedded credentials.',
  'Use an HTTPS, SSH, or local repository path.',
  'Choose an absolute destination folder.',
  'Choose a project folder below a drive root.',
  'Shallow history must be 1 to 1000000 commits.',
  'Choose whether to clone submodules.',
  'Enter the GitHub Enterprise server.',
  'Use GitHub Enterprise for a custom GitHub server.',
  'Use an HTTPS or SSH repository URL on the selected account server.',
  'A token can only be used with HTTPS on its selected account server.',
  'Use an HTTPS server address without credentials or a path.'
]);

function validationFailureMessage(error) {
  return validationMessages.has(error?.message) ? error.message : 'Enter a valid repository URL and destination.';
}

function fail(code, message) { return { status: 'failed', code, message }; }

function normalizedServer(value) {
  if (!value) return undefined;
  const text = String(value).trim();
  const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      (url.pathname !== '/' && url.pathname !== '')) throw Error('Use an HTTPS server address without credentials or a path.');
  return url.origin;
}

function allowedSshUser(username, hostname) {
  const tenant = /^([a-z0-9-]+)\.ghe\.com$/i.exec(hostname)?.[1];
  return tenant ? username.toLowerCase() === tenant.toLowerCase() : username === 'git';
}

function validateCloneRequest(input) {
  if (!input || !providers.has(input.provider)) throw Error('Choose a repository source.');
  const remote = String(input.url || '').trim();
  if (!remote || /^[\s-]/.test(remote) || /[\0\r\n]/.test(remote)) throw Error('Enter a valid repository URL.');
  let remoteUrl;
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(remote)) {
    remoteUrl = new URL(remote);
    if (!['https:', 'http:', 'ssh:', 'git:', 'file:'].includes(remoteUrl.protocol) ||
        (remoteUrl.username && !(remoteUrl.protocol === 'ssh:' &&
          allowedSshUser(remoteUrl.username, remoteUrl.hostname))) ||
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
  if (input.recurseSubmodules !== undefined && typeof input.recurseSubmodules !== 'boolean') {
    throw Error('Choose whether to clone submodules.');
  }
  const recurseSubmodules = input.recurseSubmodules !== false;
  const server = normalizedServer(input.server || (input.provider === 'github' ? 'https://github.com' :
    input.provider === 'gitlab' ? 'https://gitlab.com' : undefined));
  if (input.provider === 'githubEnterprise' && !server) throw Error('Enter the GitHub Enterprise server.');
  if (input.provider === 'github' && server !== 'https://github.com') {
    throw Error('Use GitHub Enterprise for a custom GitHub server.');
  }
  if (input.provider !== 'url' && server) {
    const scp = !remoteUrl && /^([^@\s]+)@([^:\s]+):(.+)$/.exec(remote);
    const remoteHost = remoteUrl?.hostname || scp?.[2];
    const cloudTenant = input.provider === 'githubEnterprise' &&
      /^([a-z0-9-]+)\.ghe\.com$/i.test(new URL(server).hostname);
    if ((remoteUrl && !['https:', 'ssh:'].includes(remoteUrl.protocol)) ||
        cloudTenant && remoteUrl?.protocol === 'ssh:' && !remoteUrl.username ||
        !remoteHost || scp && !allowedSshUser(scp[1], scp[2]) ||
        remoteHost.toLowerCase() !== new URL(server).hostname.toLowerCase() ||
        (remoteUrl?.protocol === 'https:' && remoteUrl.origin.toLowerCase() !== server.toLowerCase())) {
      throw Error('Use an HTTPS or SSH repository URL on the selected account server.');
    }
  }
  if (input.token && (!remoteUrl || remoteUrl.protocol !== 'https:' || !server || remoteUrl.origin.toLowerCase() !== server.toLowerCase())) {
    throw Error('A token can only be used with HTTPS on its selected account server.');
  }
  return { provider: input.provider, url: remote, destination: resolvedDestination, shallow, depth,
    recurseSubmodules, server };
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

function unclassifiedGitDetail(line) {
  if (/GIT_CONFIG_(?:COUNT|KEY|VALUE)|missing config (?:key|value)/i.test(line)) return 'git-config-environment';
  if (/bad config(?:uration)? line|error parsing config|config file.*(?:invalid|error)/i.test(line)) return 'git-config-file';
  if (/key does not contain a section|invalid config key/i.test(line)) return 'git-config-key';
  if (/credential[- ]manager|credential helper|askpass/i.test(line)) return 'credential-helper';
  if (/unable to checkout working tree|cannot create directory|could not create (?:leading directories|work tree dir)|cannot mkdir|filename too long|invalid path|Permission denied|Access is denied/i.test(line)) {
    return 'checkout-path';
  }
  if (/unknown option|invalid option|usage:\s*git clone/i.test(line)) return 'git-command';
  if (/fatal:\s*remote error|upload-pack|remote:\s*(?:error|fatal)/i.test(line)) return 'remote-server';
  return undefined;
}

function summarizeGitConfigEnvironment(env) {
  const raw = env.GIT_CONFIG_COUNT;
  const count = raw === undefined ? 0 : /^\d{1,3}$/.test(String(raw)) && Number(raw) <= 100
    ? Number(raw) : -1;
  const keys = Object.keys(env).filter(key => /^GIT_CONFIG_KEY_\d+$/.test(key));
  const values = Object.keys(env).filter(key => /^GIT_CONFIG_VALUE_\d+$/.test(key));
  let complete = count >= 0 && keys.length === count && values.length === count;
  if (complete) {
    for (let index = 0; index < count; index++) {
      if (!Object.hasOwn(env, `GIT_CONFIG_KEY_${index}`) ||
          !Object.hasOwn(env, `GIT_CONFIG_VALUE_${index}`)) { complete = false; break; }
    }
  }
  return { count, complete };
}

function prepareGitConfigEnvironment(env) {
  const prepared = { ...env };
  if (summarizeGitConfigEnvironment(prepared).complete) return prepared;
  // Code OSS can pass along a partial counted Git config bundle. Git treats a
  // missing KEY/VALUE entry as a fatal error before it reaches the remote.
  // Remove only that invalid counted bundle. Global/system config paths and
  // the user's credential helper remain available to Git.
  for (const key of Object.keys(prepared)) {
    if (COUNTED_GIT_CONFIG.test(key)) delete prepared[key];
  }
  return prepared;
}

function gitFailure(flags, code) {
  const exitCode = Number.isInteger(code) && code >= 0 && code <= 255 ? code : undefined;
  const category = flags.sso ? 'sso-authorization' : flags.submodule ? 'submodule' : flags.auth ? 'authentication' :
    flags.certificate ? 'certificate' : flags.notFound ? 'repository-access' :
    flags.network ? 'transport' : 'unknown';
  const diagnostic = { phase: 'git-clone', category, ...(exitCode === undefined ? {} : { exitCode }),
    ...(category === 'unknown' && flags.unknownDetail ? { detail: flags.unknownDetail } : {}),
    ...(category === 'unknown' && flags.unknownDetail?.startsWith('git-config-') && flags.gitConfigEnvironment
      ? { gitConfigEnvironment: flags.gitConfigEnvironment } : {}) };
  const details = {
    authentication: ['authentication-failed', 'Repository authentication failed. Sign in to the selected account or check its token and repository permission.'],
    'sso-authorization': ['sso-authorization-required',
      'Authorize the selected token or SSH key for the organization in GitHub SSO, then retry the clone.'],
    certificate: ['certificate-error', 'The Git server certificate could not be verified. Check the trusted certificate configuration for this server.'],
    'repository-access': ['repository-not-found', 'The repository was not found or access was denied. Check the repository URL and account permission.'],
    transport: ['network-error', 'The Git server could not be reached. Check the network, proxy, and server address.'],
    submodule: ['submodule-failed', 'The main repository or a submodule could not be cloned. Check access to each required submodule.'],
    unknown: ['clone-failed', `Git clone exited${exitCode === undefined ? '' : ` with code ${exitCode}`}. Check the repository URL, authentication method, and destination.`]
  }[category];
  return { ...fail(details[0], details[1]), diagnostic };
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

const PUBLISH_RETRY_DELAYS = [100, 250, 500, 1000, 2000, 4000, 8000, 8000];
// Large Windows checkouts can keep directory handles briefly after git exits.
// Allow up to 87.85 seconds for those handles to clear before abandoning an
// otherwise completed clone. Other platforms retain the existing 23.85s budget.
const WINDOWS_PUBLISH_RETRY_DELAYS = [...PUBLISH_RETRY_DELAYS, ...Array(8).fill(8000)];
const TRANSIENT_PUBLISH_ERRORS = new Set(['EPERM', 'EACCES', 'EBUSY']);

async function publishClone(io, staging, destination, options) {
  const platform = options.publishPlatform || process.platform;
  const retryDelays = options.publishRetryDelays ||
    (platform === 'win32' ? WINDOWS_PUBLISH_RETRY_DELAYS : PUBLISH_RETRY_DELAYS);
  const wait = options.publishDelay || delay;
  options.onProgress?.({ phase: 'publish' });
  for (let attempt = 0; ; attempt++) {
    if (options.signal?.aborted) return { status: 'cancelled' };
    if (await exists(destination, io)) return fail('destination-exists',
      'The destination was created while cloning. Choose another folder.');
    try {
      await io.rename(staging, destination);
      return { status: 'cloned', destination, opened: false };
    } catch (error) {
      if (!TRANSIENT_PUBLISH_ERRORS.has(error.code)) throw error;
      if (attempt >= retryDelays.length) return {
        ...fail('publish-failed', 'Git finished, but the cloned folder could not be placed at its destination. Check file locks and access permissions.'),
        diagnostic: { phase: 'publish', category: 'filesystem', code: error.code }
      };
      options.onProgress?.({ phase: 'publish', retry: attempt + 1 });
      try { await wait(retryDelays[attempt], undefined, { signal: options.signal }); }
      catch (waitError) {
        if (waitError.name === 'AbortError') return { status: 'cancelled' };
        throw waitError;
      }
    }
  }
}

async function runGitClone(request, options = {}) {
  let input;
  try { input = validateCloneRequest(request); }
  catch (error) { return fail('invalid-request', validationFailureMessage(error)); }
  let git;
  try { git = gitInvocation(options.gitPath, input.destination, options.gitPlatform || process.platform); }
  catch (error) { return fail(error.code || 'invalid-git-path', error.message || 'Choose a Git executable file.'); }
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
    // The staging folder is longer than the final destination. On Windows,
    // otherwise valid repository paths can cross Git's legacy path limit
    // during checkout before the staging folder is published.
    const args = [...git.argsBeforeGit, ...(options.gitPrefixArgs || []),
      ...(git.windowsGit ? ['-c', 'core.longpaths=true'] : []),
      ...(options.windowsCertificates && git.windowsGit ? ['-c', 'http.sslBackend=schannel'] : []),
      'clone', '--progress',
      ...(input.recurseSubmodules ? ['--recurse-submodules'] : []),
      ...(input.shallow ? ['--depth', String(input.depth)] : []), '--', input.url, git.convertPath(staging)];
    const inheritedEnv = { ...process.env };
    if (Object.keys(options.env || {}).some(key => COUNTED_GIT_CONFIG.test(key))) {
      // An explicit account token supplies its own complete counted bundle.
      // Replace the inherited bundle instead of leaving stale higher indexes.
      for (const key of Object.keys(inheritedEnv)) {
        if (COUNTED_GIT_CONFIG.test(key)) delete inheritedEnv[key];
      }
    }
    const childEnv = prepareGitConfigEnvironment({ ...inheritedEnv, ...(options.env || {}) });
    const child = launch(git.file, args, {
      cwd: git.cwd, shell: false, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'],
      env: childEnv
    });
    const flags = { auth: false, sso: false, certificate: false, notFound: false, network: false,
      submodule: false, unknownDetail: undefined,
      gitConfigEnvironment: summarizeGitConfigEnvironment(childEnv) };
    let fragment = '';
    const onText = chunk => {
      fragment = (fragment + String(chunk)).slice(-2048);
      const lines = fragment.split(/[\r\n]+/);
      fragment = lines.pop() || '';
      for (const line of lines) {
        flags.auth ||= /Authentication failed|could not read (?:Username|Password)|HTTP 401|HTTP 403|requested URL returned error:\s*(?:401|403)\b|HTTP Basic: Access denied|terminal prompts disabled|permission denied \(publickey\)/i.test(line);
        flags.sso ||= /SAML\s*(?:SSO|single.sign.on)|single.sign.on.*(?:required|authorized)|(?:authorize|authorized).*SSO/i.test(line);
        flags.certificate ||= /SSL certificate problem|certificate verify failed|unable to get local issuer certificate|schannel: next InitializeSecurityContext failed/i.test(line);
        flags.notFound ||= /repository not found|not found or you do not have permission/i.test(line);
        flags.network ||= /Could not resolve host|Connection timed out|Failed to connect|network is unreachable|Connection refused|RPC failed|curl (?:\d+|error)|early EOF|unexpected disconnect|SSL_ERROR_SYSCALL|Empty reply from server/i.test(line);
        flags.submodule ||= /Failed to clone ['"]|into submodule path|submodule.*(?:clone|checkout|fetch).*failed/i.test(line);
        flags.unknownDetail ||= unclassifiedGitDetail(line);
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
    else if (outcome.code !== 0) result = gitFailure(flags, outcome.code);
    else if (!await exists(path.join(staging, '.git'), io)) result = fail('invalid-clone', 'Git finished without a repository at the destination.');
    else {
      result = await publishClone(io, staging, input.destination, options);
      if (result.status === 'cloned') staging = undefined;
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

module.exports = { normalizedServer, validateCloneRequest, validationFailureMessage, progressFromLine,
  runGitClone, safeTemporaryTarget, summarizeGitConfigEnvironment, prepareGitConfigEnvironment };
