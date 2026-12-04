'use strict';

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { normalizedServer, validateCloneRequest, validationFailureMessage, runGitClone } = require('./clone-core');
const { accountScope, githubCliToken, tokenGitEnvironment } = require('./clone-auth');

const ACCOUNT_PROVIDERS = new Set(['github', 'githubEnterprise', 'gitlab']);
const ACCOUNT_INDEX_KEY = 'rocketbrain.clone.accounts.v1';

function failed(code, message, diagnostic) {
  return { status: 'failed', code, message, ...(diagnostic && { diagnostic }) };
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

function repositoryFromApi(item, account) {
  const name = String(item?.full_name || item?.path_with_namespace || item?.name || '').trim();
  const url = String(item?.clone_url || item?.http_url_to_repo || '').trim();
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
    'account-api-error': ['server', 'The account server did not complete the request.']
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
  const transientTokens = new Map();
  const disposables = [];
  let active;
  let activeAuthentication;
  let disposed = false;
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
    if (disposed) return { status: 'cancelled' };
    if (activeAuthentication) return failed('authentication-in-progress', 'Account sign-in is already in progress.');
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
      if (!accountLabel) return failed('account-api-error', 'The account server did not return an account name.',
        { phase: 'account-identity', category: 'invalid-response' });
      operationPhase = 'account-persistence';
      const previousSecret = await context.secrets.get(account.scope);
      if (cancelled()) return cancelledResult();
      const previousTransient = transientTokens.get(account.scope);
      const previousAccounts = context.globalState?.get(ACCOUNT_INDEX_KEY, []);
      let touchedSecret = false, touchedTransient = false, touchedAccounts = false;
      try {
        if (useCli) {
          touchedTransient = true;
          transientTokens.set(account.scope, token);
        } else if (input?.token) {
          if (input.rememberToken === true) {
            touchedSecret = true;
            await context.secrets.store(account.scope, token);
            if (cancelled()) throw accountCancelled();
            touchedTransient = true;
            transientTokens.delete(account.scope);
            touchedAccounts = true;
            await rememberAccount(account, accountLabel);
          } else {
            touchedSecret = true;
            await context.secrets.delete(account.scope);
            if (cancelled()) throw accountCancelled();
            touchedTransient = true;
            transientTokens.set(account.scope, token);
            touchedAccounts = true;
            await forgetAccount(account);
          }
        } else if (input?.rememberToken === true && previousSecret) {
          touchedAccounts = true;
          await rememberAccount(account, accountLabel);
        }
        if (cancelled()) throw accountCancelled();
      } catch (error) {
        if (cancelled()) {
          if (touchedTransient) {
            if (disposed || previousTransient === undefined) transientTokens.delete(account.scope);
            else transientTokens.set(account.scope, previousTransient);
          }
          const restores = [];
          if (touchedSecret) {
            restores.push(Promise.resolve().then(() => previousSecret === undefined ?
              context.secrets.delete(account.scope) : context.secrets.store(account.scope, previousSecret)));
          }
          if (touchedAccounts && context.globalState?.update) {
            restores.push(Promise.resolve().then(() => context.globalState.update(ACCOUNT_INDEX_KEY, previousAccounts)));
          }
          if ((await Promise.allSettled(restores)).some(result => result.status === 'rejected')) {
            return failed('cancel-rollback-failed', 'Account sign-in was cancelled, but its saved state could not be restored. Review saved accounts.');
          }
          return cancelledResult();
        }
        throw error;
      }
      return { status: 'connected', accountLabel };
    } catch (error) {
      if (cancelled()) return cancelledResult();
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
    catch { return failed('credential-unavailable', 'Saved account credentials could not be read.',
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
          const repository = repositoryFromApi(item, account);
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
        const repository = repositoryFromApi(item, account);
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
      let gitOptions = { signal: controller.signal, onProgress: progress => {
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
      state = { phase: result.status, ...(result.status === 'failed' ? {
        code: result.code, ...(result.diagnostic && { diagnostic: result.diagnostic })
      } : {}) };
      if (result.status === 'cloned' && input?.token && input?.rememberToken === true && request.provider !== 'url') {
        const account = accountFrom(input);
        try { await context.secrets.store(account.scope, String(input.token)); } catch { /* Clone remains successful. */ }
      }
      return result;
    } catch {
      if (controller.signal.aborted) {
        state = { phase: 'cancelled' };
        return { status: 'cancelled' };
      }
      const code = operationPhase === 'credential-preparation' ? 'credential-unavailable' : 'clone-failed';
      const message = code === 'credential-unavailable'
        ? 'Account credentials could not be prepared. Reconnect the account or choose Git credentials.'
        : 'The repository could not be cloned.';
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
    const newWindow = input?.openInNewWindow !== false;
    if (input?.productMode === 'datagrip') {
      const opened = await vscode.commands.executeCommand('rocketbrain.db.project.openClonedDirectory',
        { path: target, openInNewWindow: newWindow, safeMode: input?.safeMode === true });
      if (opened?.status === 'opening' || opened?.status === 'cancelled') return opened;
      return failed('open-failed', 'The cloned directory could not be opened as a DataGrip project.',
        { phase: 'datagrip-open', category: 'unexpected-result' });
    }
    if (input?.productMode && input.productMode !== 'intellij') {
      return failed('invalid-mode', 'Choose a supported project mode.');
    }
    if (input?.safeMode === true) {
      const opened = await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(target),
        { forceNewWindow: newWindow });
      if (opened === false) return { status: 'cancelled', step: 'open-folder', path: target };
      return { status: 'opening', path: target, safeMode: true, requiresContinuation: false };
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
    if (importResult?.status === 'imported') return { status: 'imported', path: target };
    if (importResult?.status === 'existing-observation' || importResult?.status === 'review-required') {
      return { status: 'review-required', path: target };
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
  register('rocketbrain.cloneListRepositories', cloneListRepositories);
  register('rocketbrain.cloneDefaultParent', () => path.join(os.homedir(), 'IdeaProjects'));
  register('rocketbrain.pickCloneDestination', async () => {
    const selection = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false,
      canSelectMany: false, openLabel: 'Clone into' });
    return selection?.[0]?.fsPath;
  });
  register('rocketbrain.openClonedProject', input => openClonedProject(input).catch(() =>
    failed('open-failed', 'The cloned project could not be opened.',
      { phase: 'project-open', category: 'unexpected' })));
  return { dispose() { disposed = true; active?.abort(); activeAuthentication?.abort(); transientTokens.clear();
    for (const item of disposables) item.dispose(); } };
}

module.exports = { registerCloneRepository, accountFrom, apiBase };
