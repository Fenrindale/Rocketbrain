'use strict';

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { normalizedServer, validateCloneRequest, validationFailureMessage, runGitClone } = require('./clone-core');
const { accountId, accountScope, githubCliToken, tokenGitEnvironment } = require('./clone-auth');
const { testGitExecutable } = require('./git-executable');
const { configuredProjectParent, existingProjectDirectoryUri } = require('../java/project-directory-default');

const ACCOUNT_PROVIDERS = new Set(['github', 'githubEnterprise', 'gitlab']);
const ACCOUNT_INDEX_KEY = 'rocketbrain.clone.accounts.v1';
const ACCOUNT_INDEX_V2_KEY = 'rocketbrain.clone.accounts.v2';
const DEFAULT_ACCOUNT_KEY = 'rocketbrain.clone.defaultAccount.v1';
const VALID_ACCOUNT_ID = /^[a-f0-9]{64}$/;

function failed(code, message, diagnostic) {
  return { status: 'failed', code, message, ...(diagnostic && { diagnostic }) };
}

function safeRuntimeException(error) {
  const knownNames = new Set(['Error', 'TypeError', 'ReferenceError', 'RangeError',
    'SyntaxError', 'AggregateError', 'AbortError']);
  const knownCodes = new Set(['ENOENT', 'EACCES', 'EPERM', 'EBUSY', 'EINVAL',
    'ENOTDIR', 'EISDIR', 'ERR_INVALID_ARG_TYPE', 'ERR_INVALID_ARG_VALUE',
    'ERR_OUT_OF_RANGE', 'ERR_MISSING_ARGS']);
  const name = knownNames.has(error?.name) ? error.name : 'OtherError';
  const code = knownCodes.has(error?.code) ? error.code : 'UNKNOWN';
  return { name, code };
}

function safeCloneFailureLine(result) {
  const codes = new Set(['invalid-request', 'invalid-destination', 'destination-exists',
    'git-unavailable', 'invalid-clone', 'publish-failed', 'clone-failed', 'cleanup-failed',
    'authentication-failed', 'sso-authorization-required', 'certificate-error',
    'repository-not-found', 'network-error', 'submodule-failed']);
  const phases = new Set(['git-clone', 'publish']);
  const categories = new Set(['authentication', 'sso-authorization', 'certificate',
    'repository-access', 'transport', 'submodule', 'filesystem', 'unknown']);
  const details = new Set(['git-config-environment', 'git-config-file', 'git-config-key',
    'credential-helper', 'checkout-path',
    'git-command', 'remote-server']);
  const code = codes.has(result?.code) ? result.code : 'other';
  const phase = phases.has(result?.diagnostic?.phase) ? result.diagnostic.phase : 'none';
  const category = categories.has(result?.diagnostic?.category) ? result.diagnostic.category : 'none';
  const detail = details.has(result?.diagnostic?.detail) ? result.diagnostic.detail : 'none';
  const exitCode = result?.diagnostic?.exitCode;
  const exit = Number.isInteger(exitCode) && exitCode >= 0 && exitCode <= 255 ? exitCode : 'none';
  const rawCount = result?.diagnostic?.gitConfigEnvironment?.count;
  const configCount = Number.isInteger(rawCount) && rawCount >= -1 && rawCount <= 100 ? rawCount : 'none';
  const rawComplete = result?.diagnostic?.gitConfigEnvironment?.complete;
  const configComplete = typeof rawComplete === 'boolean' ? rawComplete : 'none';
  return `[Rocketbrain clone] failed: ${code}; ${phase}/${category}; detail=${detail}; exit=${exit}; gitConfig=${configCount}/${configComplete}`;
}

function accountFrom(input) {
  const provider = String(input?.provider || '');
  if (!ACCOUNT_PROVIDERS.has(provider)) throw Error('Choose a supported account provider.');
  const server = normalizedServer(input.server || (provider === 'github' ? 'https://github.com' :
    provider === 'gitlab' ? 'https://gitlab.com' : undefined));
  if (!server) throw Error('Enter the account server address.');
  if (provider === 'github' && server !== 'https://github.com') {
    throw Error('Use GitHub Enterprise for a custom GitHub server.');
  }
  if (input?.accountId !== undefined &&
      (typeof input.accountId !== 'string' || !VALID_ACCOUNT_ID.test(input.accountId))) {
    throw Error('Choose a valid account.');
  }
  return { provider, server, scope: accountScope(provider, server),
    ...(input?.accountId && { accountId: input.accountId }) };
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

function repositorySshUrl(item, account) {
  const url = String(item?.ssh_url || '').trim();
  const serverHost = new URL(account.server).hostname;
  const sshUser = /^([a-z0-9-]+)\.ghe\.com$/i.exec(serverHost)?.[1] || 'git';
  let host;
  let username;
  let repositoryPath;
  const scp = /^([^@\s]+)@([^:\s/]+):([^?#\s]+)$/.exec(url);
  if (scp) {
    [, username, host, repositoryPath] = scp;
  } else {
    let parsed;
    try { parsed = new URL(url); } catch { return undefined; }
    if (parsed.protocol !== 'ssh:' || parsed.password ||
        parsed.search || parsed.hash) return undefined;
    username = parsed.username;
    host = parsed.hostname;
    repositoryPath = parsed.pathname.slice(1);
  }
  if (!username || host.toLowerCase() !== serverHost.toLowerCase() ||
      username.toLowerCase() !== sshUser.toLowerCase() ||
      !/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(repositoryPath)) return undefined;
  return url;
}

function repositoryFromApi(item, account, useSsh = false) {
  const name = String(item?.full_name || item?.path_with_namespace || item?.name || '').trim();
  const url = useSsh ? repositorySshUrl(item, account) :
    String(item?.clone_url || item?.http_url_to_repo || '').trim();
  if (useSsh) return name && url ? { name, url } : undefined;
  let parsed;
  try { parsed = new URL(url); } catch { return undefined; }
  if (!name || parsed.protocol !== 'https:' || parsed.origin.toLowerCase() !== account.server.toLowerCase() ||
      parsed.username || parsed.password) return undefined;
  return { name, url };
}

function accountCancelled() {
  return Object.assign(Error('Account sign-in was cancelled.'), { code: 'account-cancelled' });
}

async function apiGet(account, token, route, fetchImpl, cancellationSignal) {
  let response;
  try {
    response = await fetchImpl(`${apiBase(account)}${route}`, {
      headers: accountHeaders(account, token), redirect: 'error',
      signal: cancellationSignal ? AbortSignal.any([AbortSignal.timeout(15000), cancellationSignal]) :
        AbortSignal.timeout(15000)
    });
  } catch {
    if (cancellationSignal?.aborted) throw accountCancelled();
    throw Object.assign(Error('The account server could not be reached.'), { code: 'account-network-error' });
  }
  if (cancellationSignal?.aborted) throw accountCancelled();
  // GitHub can return a successful but incomplete repository list when the token
  // has not been authorized for an organization's SSO. Do not present it as complete.
  const ssoHeader = account.provider !== 'gitlab' && response.headers?.get?.('x-github-sso');
  if (typeof ssoHeader === 'string' && /^(?:required|partial-results)\s*(?:;|$)/i.test(ssoHeader.trim())) {
    throw Object.assign(Error('Authorize this token for the organization in GitHub SSO, then retry.'),
      { code: 'sso-authorization-required', ...(response.ok ? {} : { httpStatus: response.status }) });
  }
  if (response.status === 401) {
    throw Object.assign(Error('Account authentication failed. Reconnect the account or check its token.'),
      { code: 'authentication-failed', httpStatus: 401 });
  }
  if (response.status === 403) {
    throw Object.assign(Error('The account server denied this request. Check repository access and API rate limits.'),
      { code: 'account-access-denied', httpStatus: 403 });
  }
  if (!response.ok) {
    throw Object.assign(Error('The account server did not complete the request.'),
      { code: 'account-api-error', httpStatus: response.status });
  }
  try {
    const data = await response.json();
    if (cancellationSignal?.aborted) throw accountCancelled();
    return data;
  } catch (error) {
    if (cancellationSignal?.aborted) throw accountCancelled();
    throw Object.assign(Error('The account server returned invalid data.'), { code: 'account-api-error' });
  }
}

async function gitHubSession(vscode, createIfNone) {
  if (typeof vscode.authentication?.getSession !== 'function') return undefined;
  try {
    return await vscode.authentication.getSession('github', ['repo'], { createIfNone });
  } catch { return undefined; }
}

function accountError(error, phase = 'account-validation') {
  if (error?.code === 'account-cancelled') return { status: 'cancelled' };
  const failures = {
    'authentication-failed': ['authentication', 'Account authentication failed. Reconnect the account or check its token.'],
    'sso-authorization-required': ['sso-authorization',
      'Authorize this token for the organization in GitHub SSO, then retry.'],
    'account-access-denied': ['authorization-or-rate-limit',
      'The account server denied this request. Check repository access and API rate limits.'],
    'account-network-error': ['transport', 'The account server could not be reached.'],
    'account-api-error': ['server', 'The account server did not complete the request.'],
    'account-selection-required': ['account-selection', 'Choose an account for this server.']
  };
  if (Object.hasOwn(failures, error?.code)) {
    const [category, message] = failures[error.code];
    const diagnostic = { phase, category,
      ...(Number.isInteger(error.httpStatus) && error.httpStatus >= 100 && error.httpStatus <= 599
        ? { httpStatus: error.httpStatus } : {}) };
    return failed(error.code, message, diagnostic);
  }
  return failed('invalid-account', 'The account details could not be used. Check the server and token.',
    { phase, category: phase === 'account-validation' ? 'invalid-input' : 'unexpected' });
}

function registerCloneRepository(context, vscode, options = {}) {
  const fetchImpl = options.fetch || globalThis.fetch;
  const cloneImpl = options.runClone || runGitClone;
  const cliTokenImpl = options.githubCliToken || githubCliToken;
  const executableTest = options.testGitExecutable || testGitExecutable;
  const gitPath = () => vscode.workspace?.getConfiguration?.('rocketbrain.git')?.get?.('executablePath') || '';
  const transientAccounts = new Map();
  const lastAuthenticated = new Map();
  const disposables = [];
  let active;
  let activeAuthentication;
  let activeAccountMutation = false;
  let disposed = false;
  let state = { phase: 'idle' };

  function savedAccounts() {
    const rows = context.globalState?.get(ACCOUNT_INDEX_KEY, []);
    return Array.isArray(rows) ? rows.filter(row => row && ACCOUNT_PROVIDERS.has(row.provider) &&
      typeof row.server === 'string' && typeof row.accountLabel === 'string').slice(0, 100) : [];
  }

  function savedAccountsV2() {
    const rows = context.globalState?.get(ACCOUNT_INDEX_V2_KEY, []);
    return Array.isArray(rows) ? rows.filter(row => row && VALID_ACCOUNT_ID.test(row.id) &&
      ACCOUNT_PROVIDERS.has(row.provider) && typeof row.server === 'string' &&
      typeof row.accountLabel === 'string').slice(0, 100) : [];
  }

  function indexedAccountRecords() {
    const rows = [];
    for (const row of savedAccounts()) {
      try {
        const account = accountFrom(row), id = accountId(account.provider, account.server, row.accountLabel);
        rows.push({ id, provider: account.provider, server: account.server,
          accountLabel: row.accountLabel, scope: account.scope, indexKey: ACCOUNT_INDEX_KEY, source: 'legacy' });
      } catch { /* Ignore a stale invalid account index row. */ }
    }
    for (const row of savedAccountsV2()) {
      try {
        const account = accountFrom(row);
        if (accountId(account.provider, account.server, row.accountLabel) !== row.id) continue;
        rows.push({ id: row.id, provider: account.provider, server: account.server,
          accountLabel: row.accountLabel, scope: accountScope(account.provider, account.server, row.id),
          indexKey: ACCOUNT_INDEX_V2_KEY, source: 'saved' });
      } catch { /* Ignore a stale invalid account index row. */ }
    }
    return rows;
  }

  function indexedAccounts() {
    const rows = new Map();
    for (const row of indexedAccountRecords()) rows.set(row.id, row);
    return [...rows.values()];
  }

  function accountForIdentity(account, accountLabel) {
    const id = accountId(account.provider, account.server, accountLabel);
    return indexedAccounts().find(row => row.id === id) || {
      id, provider: account.provider, server: account.server, accountLabel,
      scope: accountScope(account.provider, account.server, id),
      indexKey: ACCOUNT_INDEX_V2_KEY, source: 'saved'
    };
  }

  async function rememberAccount(row) {
    if (!context.globalState?.update) return;
    const current = row.indexKey === ACCOUNT_INDEX_KEY ? savedAccounts() : savedAccountsV2();
    const rows = current.filter(item => row.indexKey === ACCOUNT_INDEX_KEY ?
      item.provider !== row.provider || item.server !== row.server : item.id !== row.id);
    if (rows.length >= 100) throw Error('Too many saved accounts.');
    rows.push(row.indexKey === ACCOUNT_INDEX_KEY ?
      { provider: row.provider, server: row.server, accountLabel: row.accountLabel } :
      { id: row.id, provider: row.provider, server: row.server, accountLabel: row.accountLabel });
    await context.globalState.update(row.indexKey, rows);
  }

  async function forgetAccount(row) {
    if (!context.globalState?.update) return;
    const current = row.indexKey === ACCOUNT_INDEX_KEY ? savedAccounts() : savedAccountsV2();
    const rows = current.filter(item => row.indexKey === ACCOUNT_INDEX_KEY ?
      item.provider !== row.provider || item.server !== row.server : item.id !== row.id);
    if (rows.length !== current.length) await context.globalState.update(row.indexKey, rows);
  }

  async function availableAccounts() {
    const rows = new Map();
    for (const row of indexedAccountRecords()) {
      if (await context.secrets.get(row.scope)) rows.set(row.id, row);
    }
    for (const row of transientAccounts.values()) rows.set(row.id, { ...row, source: 'session' });
    const session = await gitHubSession(vscode, false);
    if (session?.accessToken && session.account?.label) {
      const provider = 'github', server = 'https://github.com';
      const accountLabel = String(session.account.label).slice(0, 128);
      const id = accountId(provider, server, accountLabel);
      if (!rows.has(id)) rows.set(id, { id, provider, server, accountLabel, source: 'external',
        token: session.accessToken });
    }
    return [...rows.values()];
  }

  async function accountsForServer(account) {
    const rows = new Map();
    for (const row of indexedAccountRecords()) {
      if (row.provider === account.provider && row.server === account.server &&
          await context.secrets.get(row.scope)) rows.set(row.id, row);
    }
    for (const row of transientAccounts.values()) {
      if (row.provider === account.provider && row.server === account.server) {
        rows.set(row.id, { ...row, source: 'session' });
      }
    }
    if (account.provider === 'github' && account.server === 'https://github.com') {
      const session = await gitHubSession(vscode, false);
      if (session?.accessToken && session.account?.label) {
        const accountLabel = String(session.account.label).slice(0, 128);
        const id = accountId(account.provider, account.server, accountLabel);
        if (!rows.has(id)) rows.set(id, { id, provider: account.provider, server: account.server,
          accountLabel, source: 'external', token: session.accessToken });
      }
    }
    return [...rows.values()];
  }

  async function cloneKnownAccounts() {
    return { status: 'listed', accounts: (await availableAccounts()).map(row => ({
      provider: row.provider, server: row.server, accountLabel: row.accountLabel,
      accountId: row.id
    })) };
  }

  async function cloneAccountsDetailed() {
    const selected = context.workspaceState?.get(DEFAULT_ACCOUNT_KEY);
    return { status: 'listed', accounts: (await availableAccounts()).map(row => ({
      id: row.id, provider: row.provider, server: row.server, accountLabel: row.accountLabel,
      source: row.source,
      defaultForProject: selected?.accountId === row.id && selected?.provider === row.provider &&
        selected?.server === row.server
    })) };
  }

  async function cloneSetDefaultAccount(input) {
    if (activeAuthentication || activeAccountMutation) {
      return failed('account-operation-in-progress', 'Finish the account change before setting a default.');
    }
    if (!vscode.workspace?.workspaceFolders?.length || !context.workspaceState?.update) {
      return failed('project-required', 'Open a project before setting its default GitHub account.');
    }
    let account;
    try { account = accountFrom(input); }
    catch { return failed('invalid-account', 'Choose a valid account.'); }
    if (!account.accountId) return failed('invalid-account', 'Choose a specific account.');
    activeAccountMutation = true;
    try {
      const row = (await accountsForServer(account)).find(item => item.id === account.accountId &&
        item.provider === account.provider && item.server === account.server);
      if (!row) return failed('account-not-found', 'Choose an available account.');
      if (row.source === 'session') {
        let savedCredential = false;
        for (const saved of indexedAccountRecords()) {
          if (saved.id === row.id && saved.provider === row.provider && saved.server === row.server &&
              await context.secrets.get(saved.scope)) { savedCredential = true; break; }
        }
        if (!savedCredential) {
          return failed('session-only-account', 'Save this account before making it the project default.');
        }
      }
      await context.workspaceState.update(DEFAULT_ACCOUNT_KEY,
        { accountId: row.id, provider: row.provider, server: row.server });
      return { status: 'selected', accountId: row.id };
    } catch {
      return failed('account-default-failed', 'The project default account could not be saved.');
    } finally { activeAccountMutation = false; }
  }

  async function cloneClearDefaultAccount() {
    if (activeAuthentication || activeAccountMutation) {
      return failed('account-operation-in-progress', 'Finish the account change before clearing the default.');
    }
    if (!context.workspaceState?.update) {
      return failed('project-state-unavailable', 'The project default account could not be changed.');
    }
    activeAccountMutation = true;
    try {
      await context.workspaceState.update(DEFAULT_ACCOUNT_KEY, undefined);
      return { status: 'cleared' };
    } catch {
      return failed('account-default-failed', 'The project default account could not be cleared.');
    } finally { activeAccountMutation = false; }
  }

  async function cloneRemoveAccount(input) {
    if (activeAuthentication || activeAccountMutation) {
      return failed('account-operation-in-progress', 'Finish the account change before removing an account.');
    }
    let account;
    try { account = accountFrom(input); }
    catch { return failed('invalid-account', 'Choose a valid account.'); }
    if (!account.accountId) return failed('invalid-account', 'Choose a specific account.');
    activeAccountMutation = true;
    try {
      const available = (await accountsForServer(account)).find(row => row.id === account.accountId &&
        row.provider === account.provider && row.server === account.server);
      if (!available) return failed('account-not-found', 'Choose an available account.');
      const indexed = indexedAccountRecords().filter(row => row.id === available.id &&
        row.provider === available.provider && row.server === available.server);
      if (!indexed.length && !transientAccounts.has(available.id)) {
        return failed('external-account', 'Manage this account in its sign-in provider.');
      }
      const snapshots = [];
      for (const row of indexed) {
        snapshots.push({ row, secret: await context.secrets.get(row.scope),
          index: context.globalState?.get(row.indexKey, []) });
      }
      const previousTransient = transientAccounts.get(available.id);
      const previousDefault = context.workspaceState?.get(DEFAULT_ACCOUNT_KEY);
      const sessionKey = `${available.provider}|${available.server}`;
      const previousLast = lastAuthenticated.get(sessionKey);
      let changedDefault = false;
      try {
        for (const { row } of snapshots) {
          await context.secrets.delete(row.scope);
          await forgetAccount(row);
        }
        transientAccounts.delete(available.id);
        if (previousDefault?.accountId === available.id &&
            previousDefault.provider === available.provider && previousDefault.server === available.server) {
          if (!context.workspaceState?.update) throw Error('Project state unavailable.');
          changedDefault = true;
          await context.workspaceState.update(DEFAULT_ACCOUNT_KEY, undefined);
        }
        if (previousLast === available.id) lastAuthenticated.delete(sessionKey);
        return { status: 'removed', accountId: available.id };
      } catch {
        if (previousTransient) transientAccounts.set(available.id, previousTransient);
        else transientAccounts.delete(available.id);
        if (previousLast) lastAuthenticated.set(sessionKey, previousLast);
        const restores = snapshots.flatMap(({ row, secret, index }) => [
          Promise.resolve().then(() => secret === undefined ?
            context.secrets.delete(row.scope) : context.secrets.store(row.scope, secret)),
          Promise.resolve().then(() => context.globalState?.update(row.indexKey, index))
        ]);
        if (changedDefault) restores.push(Promise.resolve().then(() =>
          context.workspaceState.update(DEFAULT_ACCOUNT_KEY, previousDefault)));
        if ((await Promise.allSettled(restores)).some(result => result.status === 'rejected')) {
          return failed('account-remove-rollback-failed', 'Account removal failed and its saved state could not be restored.');
        }
        return failed('account-remove-failed', 'The account could not be removed.');
      }
    } catch {
      return failed('account-remove-failed', 'The account could not be read or removed.');
    } finally { activeAccountMutation = false; }
  }

  function register(name, fn) { disposables.push(vscode.commands.registerCommand(name, fn)); }

  async function tokenFor(account, explicitToken) {
    if (explicitToken) return String(explicitToken);
    const candidates = await accountsForServer(account);
    let selected;
    if (account.accountId) {
      selected = candidates.find(row => row.id === account.accountId);
      if (!selected) return undefined;
    } else {
      const preferred = context.workspaceState?.get(DEFAULT_ACCOUNT_KEY);
      selected = candidates.find(row => row.id === preferred?.accountId &&
        row.provider === preferred?.provider && row.server === preferred?.server);
      if (!selected) selected = candidates.find(row => row.id ===
        lastAuthenticated.get(`${account.provider}|${account.server}`));
      if (!selected && candidates.length === 1) selected = candidates[0];
      if (!selected && candidates.length > 1) {
        throw Object.assign(Error('Choose an account for this server.'), { code: 'account-selection-required' });
      }
    }
    if (!selected && !account.accountId && candidates.length === 0) {
      // Older installs and direct clone saves may have a server-scoped secret
      // without an account-index row. Keep that credential path readable.
      return context.secrets.get(account.scope);
    }
    if (!selected) return undefined;
    if (selected.source === 'session' || selected.source === 'external') return selected.token;
    return context.secrets.get(selected.scope);
  }

  async function cloneAuthenticate(input) {
    if (disposed) return { status: 'cancelled' };
    if (activeAuthentication) return failed('authentication-in-progress', 'Account sign-in is already in progress.');
    if (activeAccountMutation) return failed('account-operation-in-progress', 'Finish the account change before signing in.');
    const controller = new AbortController();
    activeAuthentication = controller;
    const cancelled = () => controller.signal.aborted;
    const cancelledResult = () => ({ status: 'cancelled' });
    let account;
    let operationPhase = 'account-validation';
    try {
      account = accountFrom(input);
      operationPhase = 'account-credential';
      if (input?.authSource !== undefined && input.authSource !== 'cli') {
        return failed('invalid-account', 'Choose a supported account sign-in method.');
      }
      const useCli = input?.authSource === 'cli';
      if (useCli && (account.provider !== 'githubEnterprise' || input?.token)) {
        return failed('invalid-account', 'GitHub CLI sign-in requires a GitHub Enterprise server and no entered token.');
      }
      const serverAuthority = String(input?.server || '').trim().replace(/^https?:\/\//i, '').split(/[/?#]/, 1)[0];
      if (useCli && /:\d+$/.test(serverAuthority)) {
        return failed('cli-server-port-unsupported',
          'GitHub CLI sign-in does not support a server URL with an explicit port. Enter a token instead.');
      }
      let token;
      if (useCli) {
        try { token = await cliTokenImpl(account.server, { signal: controller.signal }); }
        catch { /* Treat unavailable CLI credentials like a missing sign-in. */ }
        if (cancelled()) return cancelledResult();
        if (typeof token !== 'string' || !token || token.length > 4096 || /[\r\n\0]/.test(token)) {
          return failed('cli-auth-unavailable', 'GitHub CLI is unavailable or not signed in to this server. Sign in with gh auth login or enter a token.');
        }
      } else token = await tokenFor(account, input?.token);
      if (cancelled()) return cancelledResult();
      if (!token && account.provider === 'github') {
        if (typeof vscode.authentication?.getSession !== 'function') {
          return failed('browser-auth-unavailable', 'Browser sign-in is unavailable. Use a personal access token.');
        }
        try { token = (await vscode.authentication.getSession('github', ['repo'], { createIfNone: true }))?.accessToken; }
        catch (error) {
          if (cancelled()) return cancelledResult();
          if (/authentication provider.*(?:not registered|not available)|no authentication provider|unknown authentication provider/i.test(String(error?.message || ''))) {
            return failed('browser-auth-unavailable', 'Browser sign-in is unavailable. Use a personal access token.');
          }
          return cancelledResult();
        }
        if (cancelled() || !token) return cancelledResult();
      }
      if (!token) return failed(account.provider === 'github' ? 'browser-auth-unavailable' : 'token-required',
        account.provider === 'github' ? 'Browser sign-in is unavailable. Use a personal access token.' :
          'Enter an access token for this account server.');
      operationPhase = 'account-identity';
      const identity = await apiGet(account, token, '/user', fetchImpl, controller.signal);
      if (cancelled()) return cancelledResult();
      const accountLabel = String(identity.login || identity.username || identity.name || '').trim();
      if (!accountLabel || accountLabel.length > 128 || /[\x00-\x1f\x7f]/.test(accountLabel)) {
        return failed('account-api-error', 'The account server did not return a valid account name.',
        { phase: 'account-identity', category: 'invalid-response' });
      }
      const row = { ...accountForIdentity(account, accountLabel), accountLabel };
      if (account.accountId && account.accountId !== row.id) {
        return failed('account-identity-mismatch', 'The selected account does not match the signed-in identity.');
      }
      operationPhase = 'account-persistence';
      const previousSecret = await context.secrets.get(row.scope);
      if (cancelled()) return cancelledResult();
      const previousTransient = transientAccounts.get(row.id);
      const previousAccounts = context.globalState?.get(row.indexKey, []);
      let touchedSecret = false, touchedTransient = false, touchedAccounts = false;
      try {
        if (useCli) {
          touchedTransient = true;
          transientAccounts.set(row.id, { ...row, token });
        } else if (input?.token) {
          if (input.rememberToken === true) {
            touchedSecret = true;
            await context.secrets.store(row.scope, token);
            if (cancelled()) throw accountCancelled();
            touchedTransient = true;
            transientAccounts.delete(row.id);
            touchedAccounts = true;
            await rememberAccount(row);
          } else {
            touchedSecret = true;
            await context.secrets.delete(row.scope);
            if (cancelled()) throw accountCancelled();
            touchedTransient = true;
            transientAccounts.set(row.id, { ...row, token });
            touchedAccounts = true;
            await forgetAccount(row);
          }
        } else if (input?.rememberToken === true && previousSecret) {
          touchedAccounts = true;
          await rememberAccount(row);
        }
        if (cancelled()) throw accountCancelled();
      } catch (error) {
        if (touchedTransient) {
          if (disposed || previousTransient === undefined) transientAccounts.delete(row.id);
          else transientAccounts.set(row.id, previousTransient);
        }
        const restores = [];
        if (touchedSecret) restores.push(Promise.resolve().then(() => previousSecret === undefined ?
          context.secrets.delete(row.scope) : context.secrets.store(row.scope, previousSecret)));
        if (touchedAccounts && context.globalState?.update) restores.push(Promise.resolve().then(() =>
          context.globalState.update(row.indexKey, previousAccounts)));
        if ((await Promise.allSettled(restores)).some(result => result.status === 'rejected')) {
          return cancelled() ?
            failed('cancel-rollback-failed', 'Account sign-in was cancelled, but its saved state could not be restored. Review saved accounts.') :
            failed('account-rollback-failed', 'Account details could not be restored. Review saved accounts.');
        }
        if (cancelled()) return cancelledResult();
        throw error;
      }
      lastAuthenticated.set(`${account.provider}|${account.server}`, row.id);
      return { status: 'connected', accountLabel,
        ...(account.accountId && { accountId: row.id }) };
    } catch (error) {
      if (cancelled()) return cancelledResult();
      if (error?.code === 'account-selection-required') return accountError(error, operationPhase);
      if (operationPhase === 'account-credential') {
        return failed('credential-unavailable', 'Saved account credentials could not be read.',
          { phase: operationPhase, category: 'credential-store' });
      }
      if (operationPhase === 'account-persistence') {
        return failed('account-save-failed', 'Account details could not be read or saved.',
          { phase: operationPhase, category: 'account-state' });
      }
      return accountError(error, operationPhase);
    }
    finally { if (activeAuthentication === controller) activeAuthentication = undefined; }
  }

  async function cloneListRepositories(input) {
    let account;
    try { account = accountFrom(input); }
    catch (error) { return accountError(error); }
    let token;
    try { token = await tokenFor(account, undefined); }
    catch (error) { return error?.code === 'account-selection-required' ?
      accountError(error, 'repository-credential') :
      failed('credential-unavailable', 'Saved account credentials could not be read.',
        { phase: 'repository-credential', category: 'credential-store' }); }
    if (!token) return failed('authentication-required', 'Connect this account before listing repositories.');
    const query = input?.query === undefined ? '' : String(input.query).trim();
    if (query && (query.length < 2 || query.length > 200)) {
      return failed('invalid-query', 'Enter 2 to 200 characters to search repositories.');
    }
    const page = input?.page === undefined ? 1 : input.page;
    if (!Number.isInteger(page) || page < 1 || page > 10000 || (query && page !== 1)) {
      return failed('invalid-page', 'Choose a valid repository list page.');
    }
    const repositories = [];
    const useSsh = (account.provider === 'github' || account.provider === 'githubEnterprise') &&
      vscode.workspace.getConfiguration?.('rocketbrain.github')?.get?.('cloneUsingSsh', false) === true;
    let truncated = false;
    try {
      if (query) {
        let items;
        if (account.provider === 'gitlab') {
          items = await apiGet(account, token,
            `/projects?membership=true&search=${encodeURIComponent(query)}&per_page=100&page=1`, fetchImpl);
          if (!Array.isArray(items)) return failed('account-api-error', 'The account server returned an invalid repository search.');
          truncated = items.length === 100;
        } else {
          const exact = /^([a-z0-9_.-]+)\/([a-z0-9_.-]+)$/i.exec(query);
          if (exact) {
            try {
              items = [await apiGet(account, token,
                `/repos/${encodeURIComponent(exact[1])}/${encodeURIComponent(exact[2])}`, fetchImpl)];
            } catch (error) {
              if (error?.httpStatus === 404) return failed('repository-not-found-or-inaccessible',
                'The repository was not found or this account cannot access it.',
                { phase: 'repository-search', category: 'repository-access', httpStatus: 404 });
              else throw error;
            }
          } else {
            const result = await apiGet(account, token,
              `/search/repositories?q=${encodeURIComponent(`${query} in:name`)}&per_page=100&page=1`, fetchImpl);
            if (!Array.isArray(result?.items)) return failed('account-api-error', 'The account server returned an invalid repository search.');
            items = result.items;
            truncated = result.incomplete_results === true || Number(result.total_count) > items.length;
          }
        }
        for (const item of items) {
          const repository = repositoryFromApi(item, account, useSsh);
          if (repository && repository.name.toLowerCase().includes(query.toLowerCase())) repositories.push(repository);
        }
        return { status: 'listed', repositories, truncated, searched: true };
      }
      // Fetch one page per request so the dialog can show results immediately
      // and let the user continue browsing or search the server.
      const route = account.provider === 'gitlab'
        ? `/projects?membership=true&per_page=100&page=${page}`
        : `/user/repos?affiliation=owner,collaborator,organization_member&per_page=100&page=${page}`;
      const items = await apiGet(account, token, route, fetchImpl);
      if (!Array.isArray(items)) return failed('account-api-error', 'The account server returned an invalid repository list.');
      for (const item of items) {
        const repository = repositoryFromApi(item, account, useSsh);
        if (repository) repositories.push(repository);
      }
      truncated = items.length === 100;
      return { status: 'listed', repositories, truncated, page,
        ...(truncated && page < 10000 && { nextPage: page + 1 }) };
    } catch (error) { return accountError(error, query ? 'repository-search' : 'repository-list'); }
  }

  async function cloneRepository(input) {
    if (active) return failed('clone-in-progress', 'A repository clone is already running.');
    let request;
    try { request = validateCloneRequest(input); }
    catch (error) { return failed('invalid-request', validationFailureMessage(error)); }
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
    let operationPhase = 'credential-preparation';
    try {
      const selectedGitPath = gitPath();
      let gitOptions = { signal: controller.signal, ...(selectedGitPath && { gitPath: selectedGitPath }),
        ...(vscode.workspace?.getConfiguration?.('rocketbrain.git')?.get?.('windowsCertificates') === true && { windowsCertificates: true }), onProgress: progress => {
        if (!controller.signal.aborted) state = progress;
      } };
      if (request.provider !== 'url' && request.server && /^https:\/\//i.test(request.url) &&
          input?.credentialMode !== 'git') {
        const account = accountFrom(input);
        const token = await tokenFor(account, input?.token, false);
        if (!token && input?.credentialMode === 'account') {
          state = { phase: 'failed', code: 'authentication-required' };
          return failed('authentication-required', 'Connect this account before cloning with its token.');
        }
        if (token) gitOptions = { ...gitOptions, ...tokenGitEnvironment({
          provider: request.provider, server: account.server, token
        }) };
      }
      operationPhase = 'git-clone';
      const result = await cloneImpl(request, gitOptions);
      if (result?.status === 'failed') {
        try {
          (options.onCloneFailureClassification || console.error)(safeCloneFailureLine(result));
        } catch { /* Diagnostic output must never change the clone result. */ }
      }
      state = { phase: result.status, ...(result.status === 'failed' ? {
        code: result.code, ...(result.diagnostic && { diagnostic: result.diagnostic })
      } : {}) };
      if (result.status === 'cloned' && input?.token && input?.rememberToken === true && request.provider !== 'url') {
        // The clone URL does not identify the token owner. Verify the account
        // before writing any SecretStorage key, especially a legacy key shared
        // by every user on the same server.
        try { await cloneAuthenticate({ provider: request.provider, server: request.server,
          accountId: input.accountId, token: String(input.token), rememberToken: true }); }
        catch { /* Clone remains successful even when saving sign-in fails. */ }
      }
      return result;
    } catch (error) {
      if (controller.signal.aborted) {
        state = { phase: 'cancelled' };
        return { status: 'cancelled' };
      }
      if (error?.code === 'account-selection-required') {
        state = { phase: 'failed', code: error.code };
        return accountError(error, operationPhase);
      }
      const code = operationPhase === 'credential-preparation' ? 'credential-unavailable' : 'clone-failed';
      const message = code === 'credential-unavailable'
        ? 'Account credentials could not be prepared. Reconnect the account or choose Git credentials.'
        : 'The repository could not be cloned.';
      const safeException = safeRuntimeException(error);
      try {
        (options.onUnexpectedCloneException || console.error)(
          `[Rocketbrain clone] ${operationPhase}: ${safeException.name}/${safeException.code}`);
      } catch { /* Diagnostic output must never change the clone result. */ }
      const diagnostic = { phase: operationPhase, category: 'unexpected' };
      state = { phase: 'failed', code, diagnostic };
      return failed(code, message, diagnostic);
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
    if (input?.placement !== undefined &&
        (input.productMode !== 'datagrip' || input.placement !== 'attach')) {
      return failed('invalid-placement', 'Choose a supported project placement.');
    }
    const newWindow = input?.placement === 'attach' ? false : input?.openInNewWindow !== false;
    if (input?.productMode === 'datagrip') {
      const opened = await vscode.commands.executeCommand('rocketbrain.db.project.openClonedDirectory',
        { path: target, openInNewWindow: newWindow, safeMode: input?.safeMode === true,
          ...(input?.placement === 'attach' && { placement: 'attach' }) });
      if (opened?.status === 'opening' || opened?.status === 'attached' || opened?.status === 'cancelled') return opened;
      return failed('open-failed', 'The cloned directory could not be opened as a DataGrip project.',
        { phase: 'datagrip-open', category: 'unexpected-result' });
    }
    if (input?.productMode && input.productMode !== 'intellij') {
      return failed('invalid-mode', 'Choose a supported project mode.');
    }
    if (input?.safeMode === true) {
      const preview = await vscode.commands.executeCommand('rocketbrain.java.openProject',
        { uri: vscode.Uri.file(target), openInNewWindow: newWindow, origin: 'clone', safeMode: true });
      if (preview?.status === 'opened' && preview.safeMode === true) {
        return { status: 'opening', path: target, safeMode: true, requiresContinuation: false };
      }
      if (preview?.status === 'cancelled') {
        return { status: 'cancelled', step: preview.step || 'open-folder', path: target };
      }
      if (preview?.status === 'unsupported') {
        const opened = await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(target),
          { forceNewWindow: newWindow });
        if (opened === false) return { status: 'cancelled', step: 'open-folder', path: target };
        return { status: 'opening', path: target, safeMode: true, requiresContinuation: false };
      }
      return failed('open-failed', 'The cloned project could not be previewed in Safe Mode.',
        { phase: 'java-project-preview', category: 'unexpected-result' });
    }
    const importResult = await vscode.commands.executeCommand('rocketbrain.java.openProject',
      { uri: vscode.Uri.file(target), openInNewWindow: newWindow, origin: 'clone' });
    if (importResult?.status === 'unsupported') {
      const opened = await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(target),
        { forceNewWindow: newWindow });
      if (opened === false) return { status: 'cancelled', step: 'open-folder', path: target };
      return { status: 'opening', path: target, model: 'folder', requiresContinuation: false };
    }
    if (importResult?.status === 'opened') return { status: 'opening', path: target,
      requiresContinuation: importResult.requiresContinuation === true,
      ...(importResult.model === 'folder' && { model: 'folder' }) };
    if (importResult?.status === 'imported') return { status: 'imported', path: target,
      ...(importResult.completeness === 'partial' && { completeness: 'partial' }) };
    if (importResult?.status === 'source-indexed') return { status: 'source-indexed', path: target };
    if (importResult?.status === 'existing-observation' || importResult?.status === 'review-required') {
      // The importer may have observed every module while one reviewed Java
      // source root is still missing. Forward only checked counts, never its
      // project paths or free-form diagnostic text, to the Clone window.
      const expected = importResult.expectedJavaRoots;
      const observed = importResult.observedJavaRoots;
      const missing = importResult.unobservedJavaRoots;
      const rootCoverage = importResult.reason === 'source-roots-unobserved' &&
        Number.isSafeInteger(expected) && expected > 0 && expected <= 10000 &&
        Number.isSafeInteger(observed) && observed >= 0 && observed < expected &&
        Number.isSafeInteger(missing) && missing === expected - observed
        ? { reason: 'source-roots-unobserved', expectedJavaRoots: expected,
          observedJavaRoots: observed, unobservedJavaRoots: missing } : {};
      const reviewedModules = importResult.reviewedModules;
      const observedModules = importResult.observedModules;
      const missingModules = importResult.unobservedReviewedModules;
      const moduleCoverage = rootCoverage.reason && importResult.completeness === 'partial' &&
        Number.isSafeInteger(reviewedModules) && reviewedModules > 0 && reviewedModules <= 10000 &&
        Number.isSafeInteger(observedModules) && observedModules >= 0 && observedModules <= reviewedModules &&
        Number.isSafeInteger(missingModules) && missingModules === reviewedModules - observedModules
        ? { reviewedModules, observedModules, unobservedReviewedModules: missingModules } : {};
      return { status: 'review-required', path: target, ...rootCoverage, ...moduleCoverage,
        ...(importResult.status === 'existing-observation' && { noNewJdtComponent: true }) };
    }
    if (importResult?.status === 'cancelled') return { status: 'cancelled', step: importResult.step || 'import' };
    if (importResult?.status === 'trust-needed' || importResult?.status === 'setup-needed' ||
        importResult?.status === 'engine-not-ready' || importResult?.status === 'model-ambiguous' ||
        importResult?.status === 'descriptor-ambiguous' || importResult?.status === 'observed-sources' ||
        importResult?.status === 'observed-in-parent' || importResult?.status === 'not-discovered') {
      return { status: importResult.status, path: target };
    }
    if (importResult?.status === 'error') {
      return failed('import-failed', 'The Java project import did not complete. Review Java Projects for details.',
        { phase: 'java-project-import', category: 'import-error' });
    }
    return failed('import-failed', 'The cloned project could not be opened by the Java importer.',
      { phase: 'java-project-import', category: 'unexpected-result' });
  }

  register('rocketbrain.cloneRepository', cloneRepository);
  register('rocketbrain.git.testExecutable', input => executableTest(input?.path === undefined ? gitPath() : input.path));
  register('rocketbrain.cancelClone', () => {
    if (!active) return { status: 'idle' };
    active.abort();
    state = { phase: 'cancel-requested' };
    return { status: 'cancel-requested' };
  });
  register('rocketbrain.cloneStatus', () => ({ ...state }));
  register('rocketbrain.cloneAuthenticate', cloneAuthenticate);
  register('rocketbrain.cancelCloneAuthentication', () => {
    if (!activeAuthentication) return { status: 'idle' };
    activeAuthentication.abort();
    return { status: 'cancel-requested' };
  });
  register('rocketbrain.cloneKnownAccounts', () => cloneKnownAccounts().catch(() =>
    failed('account-list-unavailable', 'Saved accounts could not be listed.',
      { phase: 'account-list', category: 'credential-store' })));
  register('rocketbrain.cloneAccountsDetailed', () => cloneAccountsDetailed().catch(() =>
    failed('account-list-unavailable', 'Saved accounts could not be listed.',
      { phase: 'account-list', category: 'credential-store' })));
  register('rocketbrain.cloneSetDefaultAccount', cloneSetDefaultAccount);
  register('rocketbrain.cloneClearDefaultAccount', cloneClearDefaultAccount);
  register('rocketbrain.cloneRemoveAccount', cloneRemoveAccount);
  register('rocketbrain.cloneListRepositories', cloneListRepositories);
  register('rocketbrain.cloneDefaultParent', input => input?.productMode === 'intellij'
    ? configuredProjectParent(vscode) || path.join(os.homedir(), 'IdeaProjects')
    : path.join(os.homedir(), 'IdeaProjects'));
  register('rocketbrain.pickCloneDestination', async input => {
    const defaultUri = input?.productMode === 'intellij'
      ? existingProjectDirectoryUri(vscode, input.currentParent) || existingProjectDirectoryUri(vscode)
      : undefined;
    const selection = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false,
      canSelectMany: false, openLabel: 'Clone into', ...(defaultUri && { defaultUri }) });
    return selection?.[0]?.fsPath;
  });
  register('rocketbrain.openClonedProject', input => openClonedProject(input).catch(() =>
    failed('open-failed', 'The cloned project could not be opened.',
      { phase: 'project-open', category: 'unexpected' })));
  return { dispose() { disposed = true; active?.abort(); activeAuthentication?.abort(); transientAccounts.clear();
    lastAuthenticated.clear();
    for (const item of disposables) item.dispose(); } };
}

module.exports = { registerCloneRepository, accountFrom, apiBase };
