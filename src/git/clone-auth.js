'use strict';

const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { prepareGitConfigEnvironment } = require('./clone-core');

function accountId(provider, server, label) {
  return crypto.createHash('sha256').update(`${provider}|${server}|${label.toLowerCase()}`).digest('hex');
}

function accountScope(provider, server, id) {
  // The two-argument form is the original server-scoped SecretStorage key.
  // Keep reading it so an upgrade never strands an existing saved token.
  const value = id === undefined ? `${provider}|${server}` : `${provider}|${server}|${id}`;
  const prefix = id === undefined ? 'rocketbrain.clone.account.' : 'rocketbrain.clone.account.v2.';
  return `${prefix}${crypto.createHash('sha256').update(value).digest('hex')}`;
}

function githubCliToken(server, options = {}) {
  let parsed;
  try { parsed = new URL(server); } catch { return Promise.resolve(undefined); }
  if (parsed.protocol !== 'https:' || parsed.origin !== server || !parsed.hostname || parsed.port ||
      parsed.username || parsed.password || parsed.search || parsed.hash ||
      (parsed.pathname !== '/' && parsed.pathname !== '')) return Promise.resolve(undefined);
  if (options.signal?.aborted) return Promise.resolve(undefined);
  return new Promise(resolve => {
    (options.execFile || execFile)('gh', ['auth', 'token', '--hostname', parsed.hostname], {
      shell: false, windowsHide: true, timeout: 10000, maxBuffer: 8192,
      encoding: 'utf8', signal: options.signal
    }, (error, stdout) => {
      const token = typeof stdout === 'string' ? stdout.trim() : '';
      resolve(!error && !options.signal?.aborted && token && token.length <= 4096 &&
        !/[\r\n\0]/.test(token) ? token : undefined);
    });
  });
}

function tokenGitEnvironment({ provider, server, token }, base = process.env) {
  let parsed;
  try { parsed = new URL(server); } catch { /* Reject below. */ }
  if (!parsed || parsed.protocol !== 'https:' || parsed.origin !== server || parsed.username || parsed.password ||
      parsed.search || parsed.hash) throw Error('A secure account server is required for token authentication.');
  if (typeof token !== 'string' || !token || token.length > 4096 || /[\r\n\0]/.test(token)) {
    throw Error('Enter a valid account token.');
  }
  const username = provider === 'gitlab' ? 'oauth2' : 'x-access-token';
  const authorization = Buffer.from(`${username}:${token}`, 'utf8').toString('base64');
  const env = prepareGitConfigEnvironment(base);
  for (const key of Object.keys(env)) {
    if (/^GIT_TRACE(?:_|$)|^GIT_CURL_VERBOSE$/i.test(key)) delete env[key];
  }
  const prior = Number(env.GIT_CONFIG_COUNT || 0);
  if (!Number.isInteger(prior) || prior < 0 || prior > 100) throw Error('The Git configuration environment is invalid.');
  env.GIT_CONFIG_COUNT = String(prior + 1);
  env[`GIT_CONFIG_KEY_${prior}`] = `http.${server}/.extraHeader`;
  env[`GIT_CONFIG_VALUE_${prior}`] = `AUTHORIZATION: Basic ${authorization}`;
  env.GIT_TERMINAL_PROMPT = '0';
  env.GCM_INTERACTIVE = 'never';
  delete env.GIT_ASKPASS;
  return {
    env,
    // An empty helper prevents an unrelated stored account from overriding this explicitly selected token.
    gitPrefixArgs: ['-c', 'credential.helper=', '-c', 'http.followRedirects=false']
  };
}

module.exports = { accountId, accountScope, githubCliToken, tokenGitEnvironment };
