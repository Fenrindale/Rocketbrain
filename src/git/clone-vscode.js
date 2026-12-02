'use strict';

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { normalizedServer, validateCloneRequest, runGitClone } = require('./clone-core');
const { accountScope, tokenGitEnvironment } = require('./clone-auth');

const ACCOUNT_PROVIDERS = new Set(['github', 'githubEnterprise', 'gitlab']);
const ACCOUNT_INDEX_KEY = 'rocketbrain.clone.accounts.v1';

function failed(code, message) { return { status: 'failed', code, message }; }

function accountFrom(input) {
  const provider = String(input?.provider || '');
  if (!ACCOUNT_PROVIDERS.has(provider)) throw Error('Choose a supported account provider.');
  const server = normalizedServer(input.server || (provider === 'github' ? 'https://github.com' :
    provider === 'gitlab' ? 'https://gitlab.com' : undefined));
  if (!server) throw Error('Enter the account server address.');
  if (provider === 'github' && server !== 'https://github.com') {
    throw Error('Use GitHub Enterprise for a custom GitHub server.');
  }
  return { provider, server, scope: accountScope(provider, server) };
}

function apiBase(account) {
  if (account.provider === 'github' ||
      (account.provider === 'githubEnterprise' && account.server === 'https://github.com')) {
    return 'https://api.github.com';
  }
  if (account.provider === 'githubEnterprise' &&
      /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ghe\.com$/i.test(new URL(account.server).hostname)) {
    return `https://api.${new URL(account.server).hostname}`;
  }
  return `${account.server}${account.provider === 'githubEnterprise' ? '/api/v3' : '/api/v4'}`;
}

function accountHeaders(account, token) {
  const headers = { Accept: 'application/json', 'User-Agent': 'Rocketbrain' };
  if (account.provider === 'gitlab') headers['PRIVATE-TOKEN'] = token;
  else headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function apiGet(account, token, route, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(`${apiBase(account)}${route}`, {
      headers: accountHeaders(account, token), redirect: 'error', signal: AbortSignal.timeout(15000)
    });
  } catch {
    throw Object.assign(Error('The account server could not be reached.'), { code: 'account-network-error' });
  }
  if (response.status === 401 || response.status === 403) {
    throw Object.assign(Error('Account authentication failed.'), { code: 'authentication-failed' });
  }
  if (!response.ok) {
    throw Object.assign(Error('The account server did not complete the request.'), { code: 'account-api-error' });
  }
  try { return await response.json(); }
  catch { throw Object.assign(Error('The account server returned invalid data.'), { code: 'account-api-error' }); }
}

async function gitHubSession(vscode, createIfNone) {
  if (typeof vscode.authentication?.getSession !== 'function') return undefined;
  try {
    return await vscode.authentication.getSession('github', ['repo'], { createIfNone });
  } catch { return undefined; }
}

function accountError(error) {
  if (error?.code === 'authentication-failed' || error?.code === 'account-network-error' || error?.code === 'account-api-error') {
    return failed(error.code, error.message);
  }
  return failed('invalid-account', 'The account details could not be used. Check the server and token.');
}

function registerCloneRepository(context, vscode, options = {}) {
  const fetchImpl = options.fetch || globalThis.fetch;
  const cloneImpl = options.runClone || runGitClone;
  const transientTokens = new Map();
  const disposables = [];
  let active;
  let state = { phase: 'idle' };

  function savedAccounts() {
    const rows = context.globalState?.get(ACCOUNT_INDEX_KEY, []);
    return Array.isArray(rows) ? rows.filter(row => row && ACCOUNT_PROVIDERS.has(row.provider) &&
      typeof row.server === 'string' && typeof row.accountLabel === 'string').slice(0, 100) : [];
  }

  async function rememberAccount(account, accountLabel) {
    if (!context.globalState?.update) return;
    const rows = savedAccounts().filter(row => row.provider !== account.provider || row.server !== account.server);
    rows.push({ provider: account.provider, server: account.server, accountLabel: accountLabel.slice(0, 128) });
    await context.globalState.update(ACCOUNT_INDEX_KEY, rows);
  }

  async function forgetAccount(account) {
    if (!context.globalState?.update) return;
    await context.globalState.update(ACCOUNT_INDEX_KEY,
      savedAccounts().filter(row => row.provider !== account.provider || row.server !== account.server));
  }

  async function cloneKnownAccounts() {
    const accounts = [];
    for (const row of savedAccounts()) {
      let account;
      try { account = accountFrom(row); } catch { continue; }
      if (await context.secrets.get(account.scope)) {
        accounts.push({ provider: account.provider, server: account.server, accountLabel: row.accountLabel });
      }
    }
    if (!accounts.some(account => account.provider === 'github' && account.server === 'https://github.com')) {
      const session = await gitHubSession(vscode, false);
      if (session?.accessToken && session.account?.label) {
        accounts.push({ provider: 'github', server: 'https://github.com',
          accountLabel: String(session.account.label).slice(0, 128) });
      }
    }
    return { status: 'listed', accounts };
  }

  function register(name, fn) { disposables.push(vscode.commands.registerCommand(name, fn)); }

  async function tokenFor(account, explicitToken) {
    if (explicitToken) return String(explicitToken);
    const transient = transientTokens.get(account.scope);
    if (transient) return transient;
    const stored = await context.secrets.get(account.scope);
    if (stored) return stored;
    if (account.provider === 'github') {
      return (await gitHubSession(vscode, false))?.accessToken;
    }
    return undefined;
  }

  async function cloneAuthenticate(input) {
    let account;
    try { account = accountFrom(input); }
    catch (error) { return accountError(error); }
    let token = await tokenFor(account, input?.token);
    if (!token && account.provider === 'github') {
      if (typeof vscode.authentication?.getSession !== 'function') {
        return failed('browser-auth-unavailable', 'Browser sign-in is unavailable. Use a personal access token.');
      }
      try { token = (await vscode.authentication.getSession('github', ['repo'], { createIfNone: true }))?.accessToken; }
      catch (error) {
        if (/authentication provider.*(?:not registered|not available)|no authentication provider|unknown authentication provider/i.test(String(error?.message || ''))) {
          return failed('browser-auth-unavailable', 'Browser sign-in is unavailable. Use a personal access token.');
        }
        return { status: 'cancelled' };
      }
      if (!token) return { status: 'cancelled' };
    }
    if (!token) return failed(account.provider === 'github' ? 'browser-auth-unavailable' : 'token-required',
      account.provider === 'github' ? 'Browser sign-in is unavailable. Use a personal access token.' :
        'Enter an access token for this account server.');
    try {
      const identity = await apiGet(account, token, '/user', fetchImpl);
      const accountLabel = String(identity.login || identity.username || identity.name || '').trim();
      if (!accountLabel) return failed('account-api-error', 'The account server did not return an account name.');
      if (input?.token) {
        if (input.rememberToken === true) {
          await context.secrets.store(account.scope, token);
          transientTokens.delete(account.scope);
          await rememberAccount(account, accountLabel);
        } else {
          await context.secrets.delete(account.scope);
          transientTokens.set(account.scope, token);
          await forgetAccount(account);
        }
      } else if (input?.rememberToken === true && await context.secrets.get(account.scope)) {
        await rememberAccount(account, accountLabel);
      }
      return { status: 'connected', accountLabel };
    } catch (error) { return accountError(error); }
  }

  async function cloneListRepositories(input) {
    let account;
    try { account = accountFrom(input); }
    catch (error) { return accountError(error); }
    const token = await tokenFor(account, undefined, false);
    if (!token) return failed('authentication-required', 'Connect this account before listing repositories.');
    const repositories = [];
    let truncated = false;
    try {
      for (let page = 1; page <= 20; page++) {
        const route = account.provider === 'gitlab'
          ? `/projects?membership=true&per_page=100&page=${page}`
          : `/user/repos?affiliation=owner,collaborator,organization_member&per_page=100&page=${page}`;
        const items = await apiGet(account, token, route, fetchImpl);
        if (!Array.isArray(items)) return failed('account-api-error', 'The account server returned an invalid repository list.');
        for (const item of items) {
          const name = String(item.full_name || item.path_with_namespace || item.name || '').trim();
          const url = String(item.clone_url || item.http_url_to_repo || '').trim();
          let parsed;
          try { parsed = new URL(url); } catch { continue; }
          if (name && parsed.protocol === 'https:' && parsed.origin.toLowerCase() === account.server.toLowerCase() &&
              !parsed.username && !parsed.password) repositories.push({ name, url });
        }
        if (items.length < 100) break;
        if (page === 20) truncated = true;
      }
      return { status: 'listed', repositories, truncated };
    } catch (error) { return accountError(error); }
  }

  async function cloneRepository(input) {
    if (active) return failed('clone-in-progress', 'A repository clone is already running.');
    let request;
    try { request = validateCloneRequest(input); }
    catch (error) { return failed('invalid-request', error.message); }
    if (input?.credentialMode !== undefined && !['git', 'account'].includes(input.credentialMode)) {
      return failed('invalid-request', 'Choose a supported Git credential method.');
    }
    if (input?.credentialMode === 'git' && input?.token) {
      return failed('invalid-request', 'Use either Git credentials or an account token for this clone.');
    }
    if (input?.credentialMode === 'account' && !/^https:\/\//i.test(request.url)) {
      return failed('invalid-request', 'Account tokens require an HTTPS repository URL.');
    }
    const controller = new AbortController();
    active = controller;
    state = { phase: 'starting' };
    try {
      let gitOptions = { signal: controller.signal, onProgress: progress => {
        if (!controller.signal.aborted) state = progress;
      } };
      if (request.provider !== 'url' && request.server && /^https:\/\//i.test(request.url) &&
          input?.credentialMode !== 'git') {
        const account = accountFrom(input);
        const token = await tokenFor(account, input?.token, false);
        if (token) gitOptions = { ...gitOptions, ...tokenGitEnvironment({
          provider: request.provider, server: account.server, token
        }) };
      }
      const result = await cloneImpl(request, gitOptions);
      state = { phase: result.status, ...(result.status === 'failed' ? { code: result.code } : {}) };
      if (result.status === 'cloned' && input?.token && input?.rememberToken === true && request.provider !== 'url') {
        const account = accountFrom(input);
        try { await context.secrets.store(account.scope, String(input.token)); } catch { /* Clone remains successful. */ }
      }
      return result;
    } catch {
      state = { phase: 'failed', code: 'clone-failed' };
      return failed('clone-failed', 'The repository could not be cloned.');
    } finally { active = undefined; }
  }

  async function openClonedProject(input) {
    const target = String(input?.path || '');
    if (!path.isAbsolute(target) || target === path.parse(target).root) {
      return failed('invalid-project', 'Choose a cloned project folder.');
    }
    try {
      const stat = await fs.stat(target);
      if (!stat.isDirectory()) return failed('invalid-project', 'The cloned project folder does not exist.');
      await fs.stat(path.join(target, '.git'));
    } catch { return failed('invalid-project', 'The cloned project folder does not contain a Git repository.'); }
    if (input?.trust) return failed('trust-managed-by-desktop', 'Project trust must be selected in the desktop clone dialog.');
    const newWindow = input?.openInNewWindow !== false;
    if (input?.safeMode === true) {
      await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(target),
        { forceNewWindow: newWindow });
      return { status: 'opening', path: target, safeMode: true, requiresContinuation: false };
    }
    const importResult = await vscode.commands.executeCommand('rocketbrain.java.openProject',
      { uri: vscode.Uri.file(target), openInNewWindow: newWindow });
    if (importResult?.status === 'unsupported') {
      await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(target),
        { forceNewWindow: newWindow });
      return { status: 'opening', path: target, requiresContinuation: false };
    }
    if (importResult?.status === 'opened') return { status: 'opening', path: target,
      requiresContinuation: importResult.requiresContinuation === true,
      ...(importResult.model === 'folder' && { model: 'folder' }) };
    if (importResult?.status === 'imported') return { status: 'imported', path: target };
    if (importResult?.status === 'cancelled') return { status: 'cancelled', step: importResult.step || 'import' };
    if (importResult?.status === 'trust-needed' || importResult?.status === 'setup-needed' ||
        importResult?.status === 'engine-not-ready' || importResult?.status === 'model-ambiguous' ||
        importResult?.status === 'descriptor-ambiguous' || importResult?.status === 'observed-sources' ||
        importResult?.status === 'observed-in-parent' || importResult?.status === 'not-discovered') {
      return { status: importResult.status, path: target };
    }
    if (importResult?.status === 'error') {
      return failed('import-failed', String(importResult.message || 'The Java project import failed.'));
    }
    return failed('import-failed', 'The cloned project could not be opened by the Java importer.');
  }

  register('rocketbrain.cloneRepository', cloneRepository);
  register('rocketbrain.cancelClone', () => {
    if (!active) return { status: 'idle' };
    active.abort();
    state = { phase: 'cancel-requested' };
    return { status: 'cancel-requested' };
  });
  register('rocketbrain.cloneStatus', () => ({ ...state }));
  register('rocketbrain.cloneAuthenticate', cloneAuthenticate);
  register('rocketbrain.cloneKnownAccounts', cloneKnownAccounts);
  register('rocketbrain.cloneListRepositories', cloneListRepositories);
  register('rocketbrain.cloneDefaultParent', () => path.join(os.homedir(), 'IdeaProjects'));
  register('rocketbrain.pickCloneDestination', async () => {
    const selection = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false,
      canSelectMany: false, openLabel: 'Clone into' });
    return selection?.[0]?.fsPath;
  });
  register('rocketbrain.openClonedProject', input => openClonedProject(input).catch(() =>
    failed('open-failed', 'The cloned project could not be opened.')));
  return { dispose() { active?.abort(); transientTokens.clear(); for (const item of disposables) item.dispose(); } };
}

module.exports = { registerCloneRepository, accountFrom, apiBase };
