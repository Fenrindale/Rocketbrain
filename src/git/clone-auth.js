'use strict';

const crypto = require('node:crypto');

function accountScope(provider, server) {
  return `rocketbrain.clone.account.${crypto.createHash('sha256').update(`${provider}|${server}`).digest('hex')}`;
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
  const env = { ...base };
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

module.exports = { accountScope, tokenGitEnvironment };
