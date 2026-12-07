'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { registerCloneRepository, apiBase } = require('../src/git/clone-vscode');
const { accountId, accountScope, githubCliToken } = require('../src/git/clone-auth');

function harness(options = {}) {
  const commands = new Map();
  const secrets = options.secrets || new Map();
  const globalValues = options.globalValues || new Map();
  const workspaceValues = options.workspaceValues || new Map();
  const calls = [];
  const context = { secrets: {
    get: async key => { await options.beforeSecretGet?.(key); return secrets.get(key); },
    store: async (key, value) => { secrets.set(key, value); await options.afterSecretStore?.(key, value); },
    delete: async key => { secrets.delete(key); await options.afterSecretDelete?.(key); }
  }, globalState: {
    get: (key, fallback) => globalValues.get(key) ?? fallback,
    update: async (key, value) => { globalValues.set(key, value); await options.afterGlobalUpdate?.(key, value); }
  }, workspaceState: {
    get: (key, fallback) => workspaceValues.get(key) ?? fallback,
    update: async (key, value) => {
      if (value === undefined) workspaceValues.delete(key);
      else workspaceValues.set(key, value);
      await options.afterWorkspaceUpdate?.(key, value);
    }
  } };
  const vscode = {
    Uri: { file: fsPath => ({ fsPath }) },
    commands: {
      registerCommand: (name, fn) => { commands.set(name, fn); return { dispose() { commands.delete(name); } }; },
      executeCommand: async (...args) => { calls.push(args); return options.commandResult?.(...args); }
    },
    window: { showOpenDialog: async dialogOptions => {
      options.onShowOpenDialog?.(dialogOptions);
      return [{ fsPath: path.join(os.tmpdir(), 'projects') }];
    } },
    workspace: { workspaceFolders: options.workspaceFolders === undefined ? [{ uri: 'fixture-project' }] :
      options.workspaceFolders,
      getConfiguration: section => section === 'rocketbrain.github' ? {
        get: key => key === 'cloneUsingSsh' ? options.cloneUsingSsh === true : undefined
      } : section === 'rocketbrain.git' ? {
        get: key => key === 'executablePath' ? options.gitExecutablePath : undefined
      } : section === 'rocketbrain.java.newProject' ? {
        get: key => key === 'defaultParent' ? options.javaDefaultProjectParent : undefined
      } : undefined },
    authentication: { getSession: options.getSession || (async () => undefined) }
  };
  const registration = registerCloneRepository(context, vscode, options);
  return { commands, secrets, globalValues, workspaceValues, calls, registration,
    execute: (name, ...args) => commands.get(name)(...args) };
}

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test('Java Clone uses the configured project parent while DataGrip and legacy calls keep their default', async () => {
  const parent = path.join(os.tmpdir(), 'rocketbrain-custom-projects');
  const host = harness({ javaDefaultProjectParent: parent });
  try {
    assert.equal(await host.execute('rocketbrain.cloneDefaultParent', { productMode: 'intellij' }), parent);
    assert.equal(await host.execute('rocketbrain.cloneDefaultParent', { productMode: 'datagrip' }),
      path.join(os.homedir(), 'IdeaProjects'));
    assert.equal(await host.execute('rocketbrain.cloneDefaultParent'),
      path.join(os.homedir(), 'IdeaProjects'));
  } finally { host.registration.dispose(); }
  const invalid = harness({ javaDefaultProjectParent: 'relative/projects' });
  try {
    assert.equal(await invalid.execute('rocketbrain.cloneDefaultParent', { productMode: 'intellij' }),
      path.join(os.homedir(), 'IdeaProjects'));
  } finally { invalid.registration.dispose(); }
});

test('Java Clone Browse opens in its existing parent without changing the DataGrip folder picker', async () => {
  const dialogs = [];
  const host = harness({ javaDefaultProjectParent: os.tmpdir(),
    onShowOpenDialog: options => dialogs.push(options) });
  try {
    await host.execute('rocketbrain.pickCloneDestination', { productMode: 'intellij',
      currentParent: os.tmpdir() });
    assert.equal(dialogs.at(-1).defaultUri.fsPath, path.resolve(os.tmpdir()));
    await host.execute('rocketbrain.pickCloneDestination', { productMode: 'intellij',
      currentParent: path.join(os.tmpdir(), 'not-created-rocketbrain-clone-parent') });
    assert.equal(dialogs.at(-1).defaultUri.fsPath, path.resolve(os.tmpdir()),
      'a missing current parent falls back to the saved Java setting');
    await host.execute('rocketbrain.pickCloneDestination', { productMode: 'datagrip',
      currentParent: os.tmpdir() });
    assert.equal('defaultUri' in dialogs.at(-1), false);
  } finally { host.registration.dispose(); }
});

test('account authentication and repository listing use token only in headers and SecretStorage', async () => {
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url, init });
    const value = String(url).endsWith('/user') ? { login: 'tester' } :
      [{ full_name: 'team/project', clone_url: 'https://ghe.example.invalid/team/project.git' }];
    return { ok: true, status: 200, json: async () => value };
  };
  const app = harness({ fetch });
  try {
    const auth = await app.execute('rocketbrain.cloneAuthenticate', {
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid', token: 'test-secret', rememberToken: true
    });
    assert.deepEqual(auth, { status: 'connected', accountLabel: 'tester' });
    assert.equal([...app.secrets.values()][0], 'test-secret');
    const listed = await app.execute('rocketbrain.cloneListRepositories',
      { provider: 'githubEnterprise', server: 'https://ghe.example.invalid' });
    assert.equal(listed.status, 'listed');
    assert.equal(listed.truncated, false);
    assert.equal(listed.page, 1);
    assert.equal(listed.nextPage, undefined);
    assert.deepEqual(listed.repositories, [{ name: 'team/project', url: 'https://ghe.example.invalid/team/project.git' }]);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].init.headers.Authorization, 'Bearer test-secret');
    assert.equal(requests[0].init.redirect, 'error');
    assert.equal(requests[1].init.headers.Authorization, 'Bearer test-secret');
    assert.equal(JSON.stringify(auth).includes('test-secret'), false);
    assert.equal(JSON.stringify(listed).includes('test-secret'), false);
  } finally { app.registration.dispose(); }
});

test('GitHub Enterprise SSH preference lists only server-matched SSH remotes and clones with Git credentials', async () => {
  const requests = [], clones = [];
  const app = harness({ cloneUsingSsh: true,
    fetch: async (url, init) => {
      requests.push({ url, init });
      const value = String(url).endsWith('/user') ? { login: 'tester' } : [{
        full_name: 'team/project', clone_url: 'https://ghe.example.invalid/team/project.git',
        ssh_url: 'git@ghe.example.invalid:team/project.git'
      }, {
        full_name: 'team/unsafe', clone_url: 'https://ghe.example.invalid/team/unsafe.git',
        ssh_url: 'git@other.example.invalid:team/unsafe.git'
      }];
      return { ok: true, status: 200, json: async () => value };
    },
    runClone: async (request, options) => { clones.push({ request, options });
      return { status: 'cloned', destination: request.destination }; }
  });
  try {
    const account = { provider: 'githubEnterprise', server: 'https://ghe.example.invalid' };
    assert.equal((await app.execute('rocketbrain.cloneAuthenticate', {
      ...account, token: 'fixture-secret', rememberToken: false })).status, 'connected');
    const listed = await app.execute('rocketbrain.cloneListRepositories', account);
    assert.deepEqual(listed.repositories, [{ name: 'team/project',
      url: 'git@ghe.example.invalid:team/project.git' }]);
    assert.equal(requests[1].init.headers.Authorization, 'Bearer fixture-secret');
    const destination = path.join(os.tmpdir(), 'rocketbrain-ssh-clone-fixture');
    assert.equal((await app.execute('rocketbrain.cloneRepository', { ...account,
      url: listed.repositories[0].url, destination, credentialMode: 'git' })).status, 'cloned');
    assert.equal(clones[0].request.url, 'git@ghe.example.invalid:team/project.git');
    assert.equal(clones[0].options.env, undefined, 'SSH clone must not receive the account token');
    assert.equal(JSON.stringify(listed).includes('fixture-secret'), false);
  } finally { app.registration.dispose(); }
});

test('Enterprise Cloud SSH preference accepts its tenant user and rejects other SSH users', async () => {
  const app = harness({ cloneUsingSsh: true,
    fetch: async url => ({ ok: true, status: 200, json: async () =>
      String(url).endsWith('/user') ? { login: 'tester' } : [
        { full_name: 'team/project', clone_url: 'https://octocorp.ghe.com/team/project.git',
          ssh_url: 'octocorp@octocorp.ghe.com:team/project.git' },
        { full_name: 'team/url', clone_url: 'https://octocorp.ghe.com/team/url.git',
          ssh_url: 'ssh://octocorp@octocorp.ghe.com/team/url.git' },
        { full_name: 'team/other', clone_url: 'https://octocorp.ghe.com/team/other.git',
          ssh_url: 'git@octocorp.ghe.com:team/other.git' },
        { full_name: 'team/outside', clone_url: 'https://octocorp.ghe.com/team/outside.git',
          ssh_url: 'octocorp@outside.ghe.com:team/outside.git' }
      ] }) });
  try {
    const account = { provider: 'githubEnterprise', server: 'https://octocorp.ghe.com' };
    assert.equal((await app.execute('rocketbrain.cloneAuthenticate', {
      ...account, token: 'fixture-secret', rememberToken: false })).status, 'connected');
    const listed = await app.execute('rocketbrain.cloneListRepositories', account);
    assert.deepEqual(listed.repositories, [
      { name: 'team/project', url: 'octocorp@octocorp.ghe.com:team/project.git' },
      { name: 'team/url', url: 'ssh://octocorp@octocorp.ghe.com/team/url.git' }
    ]);
  } finally { app.registration.dispose(); }
});

test('Clone uses the application Git executable and Test checks the unsaved selected path', async () => {
  const clones = [], tests = [];
  const configured = String.raw`C:\Program Files\Git\bin\git.exe`;
  const unsaved = String.raw`C:\Tools\Git\git.exe`;
  const app = harness({ gitExecutablePath: configured,
    runClone: async (_request, options) => { clones.push(options); return { status: 'cloned' }; },
    testGitExecutable: async value => { tests.push(value); return { status: 'available', version: 'git version 2.51.0' }; }
  });
  try {
    const result = await app.execute('rocketbrain.cloneRepository', {
      provider: 'url', url: 'https://example.invalid/team/project.git',
      destination: path.join(os.tmpdir(), 'rocketbrain-git-path-clone') });
    assert.equal(result.status, 'cloned');
    assert.equal(clones[0].gitPath, configured);
    assert.deepEqual(await app.execute('rocketbrain.git.testExecutable', { path: unsaved }),
      { status: 'available', version: 'git version 2.51.0' });
    assert.deepEqual(tests, [unsaved]);
  } finally { app.registration.dispose(); }
});

test('Enterprise Cloud account uses its cloud API while Enterprise Server keeps its own API', () => {
  assert.equal(apiBase({ provider: 'githubEnterprise', server: 'https://github.com' }), 'https://api.github.com');
  assert.equal(apiBase({ provider: 'githubEnterprise', server: 'https://octocorp.ghe.com' }),
    'https://api.octocorp.ghe.com');
  assert.equal(apiBase({ provider: 'githubEnterprise', server: 'https://ghe.example.invalid' }),
    'https://ghe.example.invalid/api/v3');
});

test('Enterprise server search finds a repository beyond the first account page without leaking credentials', async () => {
  const requests = [];
  const accountRepository = { full_name: 'team/loaded', clone_url: 'https://ghe.example.invalid/team/loaded.git' };
  const targetRepository = { full_name: 'team/late-project', clone_url: 'https://ghe.example.invalid/team/late-project.git' };
  const fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    const data = String(url).endsWith('/user') ? { login: 'tester' } :
      String(url).includes('/search/repositories?') ? { total_count: 1, incomplete_results: false,
        items: [targetRepository, { full_name: 'other/late-project',
          clone_url: 'https://other.example.invalid/other/late-project.git' }] } :
        Array(100).fill(accountRepository);
    return { ok: true, status: 200, json: async () => data };
  };
  const app = harness({ fetch });
  try {
    assert.equal((await app.execute('rocketbrain.cloneAuthenticate', {
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid', token: 'test-secret'
    })).status, 'connected');
    const account = { provider: 'githubEnterprise', server: 'https://ghe.example.invalid' };
    const listed = await app.execute('rocketbrain.cloneListRepositories', account);
    assert.equal(listed.truncated, true);
    assert.equal(listed.repositories.length, 100);
    assert.equal(listed.nextPage, 2);
    assert.equal(requests.filter(request => request.url.includes('/user/repos?')).length, 1);
    const second = await app.execute('rocketbrain.cloneListRepositories', { ...account, page: listed.nextPage });
    assert.equal(second.page, 2);
    assert.equal(second.nextPage, 3);
    assert.equal(requests.filter(request => request.url.includes('/user/repos?')).length, 2);
    const found = await app.execute('rocketbrain.cloneListRepositories', { ...account, query: 'late-project' });
    assert.deepEqual(found, { status: 'listed', searched: true, truncated: false,
      repositories: [{ name: 'team/late-project', url: targetRepository.clone_url }] });
    assert.ok(requests.at(-1).url.includes('/search/repositories?q=late-project%20in%3Aname&per_page=100&page=1'));
    assert.ok(requests.every(request => !request.url.includes('test-secret')));
    assert.ok(requests.every(request => request.init.headers.Authorization === 'Bearer test-secret'));
    assert.equal(JSON.stringify(found).includes('test-secret'), false);
    const count = requests.length;
    assert.equal((await app.execute('rocketbrain.cloneListRepositories', { ...account, query: 'x' })).code, 'invalid-query');
    assert.equal((await app.execute('rocketbrain.cloneListRepositories', { ...account, page: 0 })).code, 'invalid-page');
    assert.equal((await app.execute('rocketbrain.cloneListRepositories', { ...account, page: '2' })).code, 'invalid-page');
    assert.equal((await app.execute('rocketbrain.cloneListRepositories',
      { ...account, query: 'late-project', page: 2 })).code, 'invalid-page');
    assert.equal(requests.length, count);
  } finally { app.registration.dispose(); }
});

test('a full first account page returns before a slow later page and leaves server search available', async () => {
  const routes = [];
  const repository = { full_name: 'team/first', clone_url: 'https://ghe.example.invalid/team/first.git' };
  const app = harness({ fetch: async url => {
    routes.push(String(url));
    if (String(url).endsWith('/user')) return { ok: true, status: 200,
      json: async () => ({ login: 'tester' }) };
    if (String(url).includes('/search/repositories?')) return { ok: true, status: 200,
      json: async () => ({ total_count: 1, incomplete_results: false,
        items: [{ full_name: 'team/later', clone_url: 'https://ghe.example.invalid/team/later.git' }] }) };
    if (String(url).includes('page=2')) throw Error('A later page must only load on request.');
    return { ok: true, status: 200, json: async () => Array(100).fill(repository) };
  } });
  try {
    const account = { provider: 'githubEnterprise', server: 'https://ghe.example.invalid' };
    assert.equal((await app.execute('rocketbrain.cloneAuthenticate', { ...account, token: 'test-secret' })).status,
      'connected');
    const listed = await app.execute('rocketbrain.cloneListRepositories', account);
    assert.equal(listed.status, 'listed');
    assert.equal(listed.truncated, true);
    assert.equal(listed.nextPage, 2);
    assert.equal(listed.repositories.length, 100);
    const found = await app.execute('rocketbrain.cloneListRepositories', { ...account, query: 'later' });
    assert.deepEqual(found.repositories, [{ name: 'team/later', url: 'https://ghe.example.invalid/team/later.git' }]);
    assert.equal(routes.some(route => route.includes('page=2')), false);
  } finally { app.registration.dispose(); }
});

test('GitLab account list also returns one page and leaves later projects to server search', async () => {
  const routes = [];
  const account = { provider: 'gitlab', server: 'https://gitlab.example.invalid' };
  const project = { path_with_namespace: 'team/first',
    http_url_to_repo: 'https://gitlab.example.invalid/team/first.git' };
  const app = harness({ fetch: async (url, init) => {
    routes.push(String(url));
    assert.equal(init.headers['PRIVATE-TOKEN'], 'test-secret');
    if (String(url).endsWith('/user')) return { ok: true, status: 200,
      json: async () => ({ username: 'tester' }) };
    if (String(url).includes('search=')) return { ok: true, status: 200,
      json: async () => [{ path_with_namespace: 'team/later',
        http_url_to_repo: 'https://gitlab.example.invalid/team/later.git' }] };
    if (String(url).includes('page=2')) return { ok: true, status: 200,
      json: async () => [{ path_with_namespace: 'team/second',
        http_url_to_repo: 'https://gitlab.example.invalid/team/second.git' }] };
    return { ok: true, status: 200, json: async () => Array(100).fill(project) };
  } });
  try {
    assert.equal((await app.execute('rocketbrain.cloneAuthenticate', { ...account, token: 'test-secret' })).status,
      'connected');
    const listed = await app.execute('rocketbrain.cloneListRepositories', account);
    assert.equal(listed.truncated, true);
    assert.equal(listed.repositories.length, 100);
    assert.equal(listed.nextPage, 2);
    const second = await app.execute('rocketbrain.cloneListRepositories', { ...account, page: listed.nextPage });
    assert.equal(second.page, 2);
    assert.equal(second.truncated, false);
    assert.equal(second.nextPage, undefined);
    assert.deepEqual(second.repositories, [{ name: 'team/second',
      url: 'https://gitlab.example.invalid/team/second.git' }]);
    const found = await app.execute('rocketbrain.cloneListRepositories', { ...account, query: 'later' });
    assert.deepEqual(found.repositories, [{ name: 'team/later', url: 'https://gitlab.example.invalid/team/later.git' }]);
    assert.equal(routes.filter(route => route.includes('page=2')).length, 1);
  } finally { app.registration.dispose(); }
});

test('Enterprise account search, clone, and Java open hand off one selected repository', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-enterprise-handoff-'));
  const destination = path.join(root, 'project');
  const account = { provider: 'githubEnterprise', server: 'https://ghe.example.invalid' };
  const repository = { full_name: 'team/project', clone_url: 'https://ghe.example.invalid/team/project.git' };
  const cloneCalls = [];
  const app = harness({
    fetch: async url => String(url).endsWith('/user') ?
      { ok: true, status: 200, json: async () => ({ login: 'tester' }) } :
      String(url).includes('/search/repositories?') ?
        { ok: true, status: 200, json: async () => ({ total_count: 1, items: [repository] }) } :
        { ok: true, status: 200, json: async () => [repository] },
    runClone: async (request, options) => {
      cloneCalls.push({ request, options });
      await fs.mkdir(path.join(request.destination, '.git'), { recursive: true });
      return { status: 'cloned', destination: request.destination, opened: false };
    },
    commandResult: name => name === 'rocketbrain.java.openProject'
      ? { status: 'opened', requiresContinuation: true } : undefined
  });
  try {
    assert.equal((await app.execute('rocketbrain.cloneAuthenticate',
      { ...account, token: 'test-secret', rememberToken: true })).status, 'connected');
    const found = await app.execute('rocketbrain.cloneListRepositories', { ...account, query: 'project' });
    assert.equal(found.status, 'listed');
    assert.equal(found.repositories.length, 1);
    const cloned = await app.execute('rocketbrain.cloneRepository', {
      ...account, url: found.repositories[0].url, destination, credentialMode: 'account'
    });
    assert.equal(cloned.status, 'cloned');
    assert.equal(cloneCalls.length, 1);
    assert.equal(cloneCalls[0].request.url, repository.clone_url);
    assert.equal(cloneCalls[0].options.env.GIT_TERMINAL_PROMPT, '0');
    assert.equal(cloneCalls[0].options.signal.aborted, false);
    const opened = await app.execute('rocketbrain.openClonedProject', {
      path: cloned.destination, productMode: 'intellij', openInNewWindow: true
    });
    assert.equal(opened.status, 'opening');
    assert.equal(opened.requiresContinuation, true);
    assert.equal(app.calls.at(-1)[0], 'rocketbrain.java.openProject');
    assert.ok(!JSON.stringify({ found, cloned, opened }).includes('test-secret'));
  } finally {
    app.registration.dispose();
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('Enterprise full-name lookup distinguishes inaccessible repositories from an empty search', async () => {
  const paths = [];
  const app = harness({ fetch: async url => {
    const value = String(url);
    paths.push(value);
    if (value.endsWith('/user')) return { ok: true, status: 200, json: async () => ({ login: 'tester' }) };
    if (value.endsWith('/repos/team/exact-project')) return { ok: true, status: 200,
      json: async () => ({ full_name: 'team/exact-project', clone_url: 'https://ghe.example.invalid/team/exact-project.git' }) };
    return { ok: false, status: 404 };
  } });
  try {
    const account = { provider: 'githubEnterprise', server: 'https://ghe.example.invalid' };
    assert.equal((await app.execute('rocketbrain.cloneAuthenticate', { ...account, token: 'test-secret' })).status, 'connected');
    assert.deepEqual((await app.execute('rocketbrain.cloneListRepositories', { ...account, query: 'team/exact-project' })).repositories,
      [{ name: 'team/exact-project', url: 'https://ghe.example.invalid/team/exact-project.git' }]);
    assert.deepEqual(await app.execute('rocketbrain.cloneListRepositories', { ...account, query: 'team/missing' }), {
      status: 'failed', code: 'repository-not-found-or-inaccessible',
      message: 'The repository was not found or this account cannot access it.',
      diagnostic: { phase: 'repository-search', category: 'repository-access', httpStatus: 404 }
    });
    assert.ok(paths.some(value => value.endsWith('/api/v3/repos/team/exact-project')));
    assert.ok(paths.some(value => value.endsWith('/api/v3/repos/team/missing')));
  } finally { app.registration.dispose(); }
});

test('Enterprise identity and repository API failures retain safe, distinct stages', async () => {
  const account = { provider: 'githubEnterprise', server: 'https://ghe.example.invalid' };
  for (const [httpStatus, code, category] of [
    [401, 'authentication-failed', 'authentication'],
    [403, 'account-access-denied', 'authorization-or-rate-limit']
  ]) {
    const app = harness({ fetch: async () => ({ ok: false, status: httpStatus }) });
    try {
      const result = await app.execute('rocketbrain.cloneAuthenticate', {
        ...account, token: 'private-test-token'
      });
      assert.equal(result.code, code);
      assert.deepEqual(result.diagnostic, { phase: 'account-identity', category, httpStatus });
      assert.ok(!JSON.stringify(result).includes('private-test-token'));
      assert.ok(!JSON.stringify(result).includes(account.server));
      assert.equal(app.secrets.size, 0);
    } finally { app.registration.dispose(); }
  }
  const app = harness({ fetch: async url => String(url).endsWith('/user') ?
    { ok: true, status: 200, json: async () => ({ login: 'tester' }) } :
    { ok: false, status: 403 } });
  try {
    assert.equal((await app.execute('rocketbrain.cloneAuthenticate', {
      ...account, token: 'private-test-token'
    })).status, 'connected');
    const listed = await app.execute('rocketbrain.cloneListRepositories', account);
    assert.equal(listed.code, 'account-access-denied');
    assert.deepEqual(listed.diagnostic, {
      phase: 'repository-list', category: 'authorization-or-rate-limit', httpStatus: 403
    });
    assert.ok(!JSON.stringify(listed).includes('private-test-token'));
    assert.ok(!JSON.stringify(listed).includes(account.server));
  } finally { app.registration.dispose(); }
});

test('Enterprise SSO response never presents an incomplete repository list as complete', async () => {
  const account = { provider: 'githubEnterprise', server: 'https://ghe.example.invalid' };
  for (const [status, marker, diagnostic] of [
    [403, 'required; url=https://hidden.example.invalid/secret?token=fake-secret',
      { phase: 'repository-list', category: 'sso-authorization', httpStatus: 403 }],
    [200, 'partial-results; organizations=12345',
      { phase: 'repository-list', category: 'sso-authorization' }]
  ]) {
    const app = harness({ fetch: async url => String(url).endsWith('/user') ?
      { ok: true, status: 200, json: async () => ({ login: 'tester' }) } :
      { ok: status === 200, status,
        headers: { get: name => name === 'x-github-sso' ? marker : null },
        json: async () => [{ full_name: 'team/partial', clone_url: `${account.server}/team/partial.git` }] } });
    try {
      assert.equal((await app.execute('rocketbrain.cloneAuthenticate', {
        ...account, token: 'private-test-token'
      })).status, 'connected');
      const result = await app.execute('rocketbrain.cloneListRepositories', account);
      assert.deepEqual(result, { status: 'failed', code: 'sso-authorization-required',
        message: 'Authorize this token for the organization in GitHub SSO, then retry.', diagnostic });
      assert.equal(JSON.stringify(result).includes('fake-secret'), false);
      assert.equal(JSON.stringify(result).includes('hidden.example.invalid'), false);
      assert.equal(JSON.stringify(result).includes('team/partial'), false);
    } finally { app.registration.dispose(); }
  }
});

test('saved credential failures identify their stage without returning secret values', async () => {
  const account = { provider: 'githubEnterprise', server: 'https://ghe.example.invalid' };
  const privateError = Error('private-test-token https://ghe.example.invalid/team/private.git');
  const secrets = { get() { throw privateError; } };
  const app = harness({ secrets, globalValues: new Map([['rocketbrain.clone.accounts.v1', [
    { ...account, accountLabel: 'tester' }
  ]]]) });
  try {
    const signIn = await app.execute('rocketbrain.cloneAuthenticate', account);
    assert.equal(signIn.code, 'credential-unavailable');
    assert.deepEqual(signIn.diagnostic, { phase: 'account-credential', category: 'credential-store' });
    const listed = await app.execute('rocketbrain.cloneListRepositories', account);
    assert.equal(listed.code, 'credential-unavailable');
    assert.deepEqual(listed.diagnostic, { phase: 'repository-credential', category: 'credential-store' });
    const known = await app.execute('rocketbrain.cloneKnownAccounts');
    assert.equal(known.code, 'account-list-unavailable');
    assert.deepEqual(known.diagnostic, { phase: 'account-list', category: 'credential-store' });
    for (const result of [signIn, listed, known]) {
      assert.ok(!JSON.stringify(result).includes('private-test-token'));
      assert.ok(!JSON.stringify(result).includes(account.server));
    }
  } finally { app.registration.dispose(); }
});

test('account failure mapping discards arbitrary server error text even with a recognized code', async () => {
  const privateText = 'private-test-token https://ghe.example.invalid/team/private.git';
  const app = harness({ fetch: async () => ({ get status() {
    throw Object.assign(Error(privateText), { code: 'authentication-failed', httpStatus: 401 });
  } }) });
  try {
    const result = await app.execute('rocketbrain.cloneAuthenticate', {
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid', token: 'private-test-token'
    });
    assert.deepEqual(result, { status: 'failed', code: 'authentication-failed',
      message: 'Account authentication failed. Reconnect the account or check its token.',
      diagnostic: { phase: 'account-identity', category: 'authentication', httpStatus: 401 } });
    assert.ok(!JSON.stringify(result).includes(privateText));
    assert.ok(!JSON.stringify(result).includes('private-test-token'));
  } finally { app.registration.dispose(); }
});

test('GitHub CLI token command is bounded, hidden and tied to the selected Enterprise host', async () => {
  const invocations = [];
  const execFile = (file, args, options, callback) => {
    invocations.push({ file, args, options });
    callback(null, 'fixture-cli-token\n', '');
  };
  assert.equal(await githubCliToken('https://team.ghe.com', { execFile }), 'fixture-cli-token');
  assert.deepEqual(invocations[0].args, ['auth', 'token', '--hostname', 'team.ghe.com']);
  assert.equal(invocations[0].file, 'gh');
  assert.equal(invocations[0].options.shell, false);
  assert.equal(invocations[0].options.windowsHide, true);
  assert.equal(invocations[0].options.timeout, 10000);
  assert.equal(invocations[0].options.maxBuffer, 8192);
  assert.equal(await githubCliToken('https://team.ghe.com/other', { execFile }), undefined);
  assert.equal(await githubCliToken('https://team.ghe.com:8443', { execFile }), undefined);
  assert.equal(invocations.length, 1);
  assert.equal(await githubCliToken('https://team.ghe.com', {
    execFile: (_file, _args, _options, callback) => callback(null, 'bad\nvalue', '')
  }), undefined);
  const controller = new AbortController();
  const pending = githubCliToken('https://team.ghe.com', { signal: controller.signal,
    execFile: (_file, _args, options, callback) => {
      assert.equal(options.signal, controller.signal);
      options.signal.addEventListener('abort', () => callback(null, 'fixture-cli-token', ''), { once: true });
    }
  });
  controller.abort();
  assert.equal(await pending, undefined);
});

test('Enterprise CLI sign-in rejects explicit ports before resolving a host token; PAT still works', async () => {
  let cliCalls = 0;
  const requests = [];
  const app = harness({
    githubCliToken: async () => { cliCalls++; return 'fixture-cli-token'; },
    fetch: async (url, init) => {
      requests.push({ url, init });
      return { ok: true, status: 200, json: async () => ({ login: 'pat-user' }) };
    }
  });
  try {
    for (const server of ['https://ghe.example.invalid:443', 'https://ghe.example.invalid:8443']) {
      const result = await app.execute('rocketbrain.cloneAuthenticate', {
        provider: 'githubEnterprise', server, authSource: 'cli'
      });
      assert.equal(result.code, 'cli-server-port-unsupported');
    }
    assert.equal(cliCalls, 0);
    assert.equal(requests.length, 0);
    assert.equal((await app.execute('rocketbrain.cloneAuthenticate', {
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid:8443',
      token: 'fixture-pat', rememberToken: false
    })).status, 'connected');
    assert.equal(requests[0].url, 'https://ghe.example.invalid:8443/api/v3/user');
    assert.equal(app.secrets.size, 0);
  } finally { app.registration.dispose(); }
});

test('Enterprise GitHub CLI sign-in lists and clones without persisting its token', async () => {
  const requests = [], clones = [];
  const app = harness({
    githubCliToken: async () => 'fixture-cli-token',
    fetch: async (url, init) => {
      requests.push({ url, init });
      return { ok: true, status: 200, json: async () => String(url).endsWith('/user') ?
        { login: 'cli-user' } : [{ full_name: 'team/project',
          clone_url: 'https://team.ghe.com/team/project.git' }] };
    },
    runClone: async (request, options) => {
      clones.push({ request, options });
      return { status: 'cloned', destination: request.destination, opened: false };
    }
  });
  try {
    const account = { provider: 'githubEnterprise', server: 'https://team.ghe.com' };
    assert.deepEqual(await app.execute('rocketbrain.cloneAuthenticate', {
      ...account, authSource: 'cli', rememberToken: true
    }), { status: 'connected', accountLabel: 'cli-user' });
    assert.equal(app.secrets.size, 0);
    assert.deepEqual((await app.execute('rocketbrain.cloneKnownAccounts')).accounts,
      [{ provider: 'githubEnterprise', server: 'https://team.ghe.com', accountLabel: 'cli-user',
        accountId: accountId('githubEnterprise', 'https://team.ghe.com', 'cli-user') }]);
    assert.equal((await app.execute('rocketbrain.cloneListRepositories', account)).repositories.length, 1);
    const destination = path.join(os.tmpdir(), 'rocketbrain-cli-clone-fixture');
    const result = await app.execute('rocketbrain.cloneRepository', {
      ...account, url: 'https://team.ghe.com/team/project.git', destination
    });
    assert.equal(result.status, 'cloned');
    assert.equal(clones.length, 1);
    assert.ok(Object.entries(clones[0].options.env).some(([key, value]) =>
      /^GIT_CONFIG_VALUE_\d+$/.test(key) && value.startsWith('AUTHORIZATION: Basic ')));
    assert.equal(JSON.stringify(clones[0].request).includes('fixture-cli-token'), false);
    assert.equal(JSON.stringify(result).includes('fixture-cli-token'), false);
    assert.equal(requests.length, 2);
    assert.ok(requests.every(request => request.init.headers.Authorization === 'Bearer fixture-cli-token'));
    assert.equal(app.secrets.size, 0);
  } finally { app.registration.dispose(); }
});

test('unavailable or cancelled GitHub CLI sign-in does not change saved credentials', async () => {
  const requests = [];
  const unavailable = harness({ githubCliToken: async () => undefined,
    fetch: async (url, init) => {
      requests.push(init);
      return { ok: true, status: 200, json: async () => String(url).endsWith('/user') ?
        { login: 'pat-user' } : [{ full_name: 'team/project',
          clone_url: 'https://team.ghe.com/team/project.git' }] };
    } });
  try {
    assert.equal((await unavailable.execute('rocketbrain.cloneAuthenticate', {
      provider: 'githubEnterprise', server: 'https://team.ghe.com',
      token: 'fixture-pat', rememberToken: true
    })).status, 'connected');
    const priorSecret = [...unavailable.secrets.values()][0];
    const result = await unavailable.execute('rocketbrain.cloneAuthenticate', {
      provider: 'githubEnterprise', server: 'https://team.ghe.com', authSource: 'cli'
    });
    assert.equal(result.code, 'cli-auth-unavailable');
    assert.equal([...unavailable.secrets.values()][0], priorSecret);
    assert.equal((await unavailable.execute('rocketbrain.cloneListRepositories', {
      provider: 'githubEnterprise', server: 'https://team.ghe.com'
    })).status, 'listed');
    assert.equal(requests.at(-1).headers.Authorization, 'Bearer fixture-pat');
  } finally { unavailable.registration.dispose(); }
  const cancelled = harness({ githubCliToken: async (_server, { signal }) => {
    await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
    return undefined;
  } });
  try {
    const pending = cancelled.execute('rocketbrain.cloneAuthenticate', {
      provider: 'githubEnterprise', server: 'https://team.ghe.com', authSource: 'cli'
    });
    assert.equal((await cancelled.execute('rocketbrain.cancelCloneAuthentication')).status, 'cancel-requested');
    assert.deepEqual(await pending, { status: 'cancelled' });
    assert.equal(cancelled.secrets.size, 0);
  } finally { cancelled.registration.dispose(); }
});

test('direct Enterprise clone can use Git Credential Manager even when an older account token is stored', async () => {
  const calls = [];
  const app = harness({
    fetch: async () => ({ ok: true, status: 200, json: async () => ({ login: 'tester' }) }),
    runClone: async (request, options) => {
      calls.push({ request, options });
      return { status: 'cloned', destination: request.destination, opened: false };
    }
  });
  try {
    assert.equal((await app.execute('rocketbrain.cloneAuthenticate', {
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid',
      token: 'old-test-token', rememberToken: true
    })).status, 'connected');
    const destination = path.join(os.tmpdir(), 'rocketbrain-enterprise-direct-clone');
    const input = { provider: 'githubEnterprise', server: 'https://ghe.example.invalid',
      url: 'https://ghe.example.invalid/team/project.git', destination, credentialMode: 'git' };
    assert.equal((await app.execute('rocketbrain.cloneRepository', input)).status, 'cloned');
    assert.equal(calls[0].request.server, input.server);
    assert.equal(calls[0].options.gitPrefixArgs, undefined);
    assert.equal(calls[0].options.env, undefined);
    assert.equal(JSON.stringify(calls[0].request).includes('old-test-token'), false);
    assert.equal((await app.execute('rocketbrain.cloneRepository', { ...input,
      url: 'https://other.example.invalid/team/project.git' })).code, 'invalid-request');
    const embedded = await app.execute('rocketbrain.cloneRepository', { ...input,
      url: 'https://fixture-user:fixture-secret@ghe.example.invalid/team/project.git' });
    assert.equal(embedded.code, 'invalid-request');
    assert.equal(JSON.stringify(embedded).includes('fixture-secret'), false);
    assert.equal(JSON.stringify(embedded).includes('fixture-user'), false);
    assert.equal((await app.execute('rocketbrain.cloneRepository', { ...input,
      credentialMode: 'git', token: 'test-token' })).code, 'invalid-request');
    assert.equal(calls.length, 1);
    assert.equal((await app.execute('rocketbrain.cloneRepository', { ...input,
      credentialMode: 'account' })).status, 'cloned');
    assert.deepEqual(calls[1].options.gitPrefixArgs,
      ['-c', 'credential.helper=', '-c', 'http.followRedirects=false']);
    assert.equal(JSON.stringify(calls[1].options.gitPrefixArgs).includes('old-test-token'), false);
    const ssh = { ...input, url: 'git@ghe.example.invalid:team/project.git', credentialMode: 'git' };
    assert.equal((await app.execute('rocketbrain.cloneRepository', ssh)).status, 'cloned');
    assert.equal(calls[2].options.env, undefined);
    assert.equal((await app.execute('rocketbrain.cloneRepository', { ...ssh,
      credentialMode: 'account' })).code, 'invalid-request');
  } finally { app.registration.dispose(); }
});

test('account credential mode never falls back to Git credentials without an account token', async () => {
  let clones = 0;
  const app = harness({ runClone: async () => { clones++; return { status: 'cloned' }; } });
  try {
    const request = { provider: 'githubEnterprise', server: 'https://ghe.example.invalid',
      url: 'https://ghe.example.invalid/team/project.git',
      destination: path.join(os.tmpdir(), 'rocketbrain-account-token-required'),
      credentialMode: 'account' };
    assert.deepEqual(await app.execute('rocketbrain.cloneRepository', request), {
      status: 'failed', code: 'authentication-required',
      message: 'Connect this account before cloning with its token.'
    });
    assert.deepEqual(await app.execute('rocketbrain.cloneStatus'), {
      phase: 'failed', code: 'authentication-required'
    });
    assert.equal(clones, 0);
  } finally { app.registration.dispose(); }
});

test('saved Enterprise accounts restore after a new window without exposing tokens', async () => {
  const secrets = new Map(), globalValues = new Map();
  const fetch = async () => ({ ok: true, status: 200, json: async () => ({ login: 'tester' }) });
  const first = harness({ fetch, secrets, globalValues });
  try {
    assert.equal((await first.execute('rocketbrain.cloneAuthenticate', {
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid',
      token: 'saved-test-secret', rememberToken: true
    })).status, 'connected');
  } finally { first.registration.dispose(); }
  const next = harness({ secrets, globalValues });
  try {
    const result = await next.execute('rocketbrain.cloneKnownAccounts');
    assert.deepEqual(result, { status: 'listed', accounts: [{ provider: 'githubEnterprise',
      server: 'https://ghe.example.invalid', accountLabel: 'tester',
      accountId: accountId('githubEnterprise', 'https://ghe.example.invalid', 'tester') }] });
    assert.equal(JSON.stringify(result).includes('saved-test-secret'), false);
    secrets.clear();
    assert.deepEqual((await next.execute('rocketbrain.cloneKnownAccounts')).accounts, []);
  } finally { next.registration.dispose(); }
});

test('legacy Enterprise credentials and a second user on the same server stay separate across restart', async () => {
  const server = 'https://ghe.example.invalid';
  const provider = 'githubEnterprise';
  const legacyKey = accountScope(provider, server);
  const secrets = new Map([[legacyKey, 'legacy-fixture-token']]);
  const globalValues = new Map([['rocketbrain.clone.accounts.v1',
    [{ provider, server, accountLabel: 'legacy-user' }]]]);
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url: String(url), authorization: init.headers.Authorization });
    const token = init.headers.Authorization?.slice('Bearer '.length);
    return { ok: true, status: 200, json: async () => String(url).endsWith('/user') ?
      { login: token === 'second-fixture-token' ? 'second-user' : 'legacy-user' } :
      [{ full_name: 'team/project', clone_url: `${server}/team/project.git` }] };
  };
  const first = harness({ secrets, globalValues, fetch });
  let legacy, second;
  try {
    assert.deepEqual(await first.execute('rocketbrain.cloneAuthenticate',
      { provider, server, token: 'second-fixture-token', rememberToken: true }),
    { status: 'connected', accountLabel: 'second-user' });
    const rows = (await first.execute('rocketbrain.cloneAccountsDetailed')).accounts;
    assert.equal(rows.length, 2);
    legacy = rows.find(row => row.accountLabel === 'legacy-user');
    second = rows.find(row => row.accountLabel === 'second-user');
    assert.equal(legacy.source, 'legacy');
    assert.equal(second.source, 'saved');
    assert.notEqual(legacy.id, second.id);
    assert.equal(secrets.get(legacyKey), 'legacy-fixture-token');
    assert.equal(secrets.get(accountScope(provider, server, second.id)), 'second-fixture-token');
    assert.equal((await first.execute('rocketbrain.cloneListRepositories',
      { provider, server, accountId: legacy.id })).status, 'listed');
    assert.equal(requests.at(-1).authorization, 'Bearer legacy-fixture-token');
    assert.equal((await first.execute('rocketbrain.cloneListRepositories',
      { provider, server, accountId: second.id })).status, 'listed');
    assert.equal(requests.at(-1).authorization, 'Bearer second-fixture-token');
    assert.equal(JSON.stringify([...globalValues.values()]).includes('fixture-token'), false);
  } finally { first.registration.dispose(); }
  const restarted = harness({ secrets, globalValues, fetch });
  try {
    assert.equal((await restarted.execute('rocketbrain.cloneAccountsDetailed')).accounts.length, 2);
    assert.equal((await restarted.execute('rocketbrain.cloneListRepositories',
      { provider, server })).code, 'account-selection-required');
    assert.equal((await restarted.execute('rocketbrain.cloneListRepositories',
      { provider, server, accountId: second.id })).status, 'listed');
    assert.equal(requests.at(-1).authorization, 'Bearer second-fixture-token');
  } finally { restarted.registration.dispose(); }
});

test('project default chooses one saved Enterprise identity after restart without changing another project', async () => {
  const provider = 'githubEnterprise', server = 'https://ghe.example.invalid';
  const secrets = new Map(), globalValues = new Map();
  const projectOne = new Map(), projectTwo = new Map();
  const requests = [];
  const fetch = async (url, init) => {
    const token = init.headers.Authorization.slice('Bearer '.length);
    requests.push(token);
    return { ok: true, status: 200, json: async () => String(url).endsWith('/user') ?
      { login: token === 'alpha-fixture-token' ? 'alpha' : 'beta' } :
      [{ full_name: 'team/project', clone_url: `${server}/team/project.git` }] };
  };
  const initial = harness({ secrets, globalValues, workspaceValues: projectOne, fetch });
  let alpha, beta;
  try {
    for (const token of ['alpha-fixture-token', 'beta-fixture-token']) {
      assert.equal((await initial.execute('rocketbrain.cloneAuthenticate',
        { provider, server, token, rememberToken: true })).status, 'connected');
    }
    const rows = (await initial.execute('rocketbrain.cloneAccountsDetailed')).accounts;
    alpha = rows.find(row => row.accountLabel === 'alpha');
    beta = rows.find(row => row.accountLabel === 'beta');
    assert.deepEqual(await initial.execute('rocketbrain.cloneSetDefaultAccount',
      { provider, server, accountId: alpha.id }), { status: 'selected', accountId: alpha.id });
  } finally { initial.registration.dispose(); }
  const reopened = harness({ secrets, globalValues, workspaceValues: projectOne, fetch });
  try {
    assert.equal((await reopened.execute('rocketbrain.cloneAccountsDetailed')).accounts.find(row =>
      row.id === alpha.id).defaultForProject, true);
    assert.equal((await reopened.execute('rocketbrain.cloneListRepositories', { provider, server })).status, 'listed');
    assert.equal(requests.at(-1), 'alpha-fixture-token');
    assert.deepEqual(await reopened.execute('rocketbrain.cloneClearDefaultAccount'), { status: 'cleared' });
    assert.equal((await reopened.execute('rocketbrain.cloneListRepositories',
      { provider, server })).code, 'account-selection-required');
  } finally { reopened.registration.dispose(); }
  const other = harness({ secrets, globalValues, workspaceValues: projectTwo, fetch });
  try {
    assert.equal((await other.execute('rocketbrain.cloneSetDefaultAccount',
      { provider, server, accountId: beta.id })).status, 'selected');
    assert.equal((await other.execute('rocketbrain.cloneListRepositories', { provider, server })).status, 'listed');
    assert.equal(requests.at(-1), 'beta-fixture-token');
    assert.equal(projectOne.size, 0);
  } finally { other.registration.dispose(); }
  const emptyWindow = harness({ secrets, globalValues, workspaceFolders: [], fetch });
  try {
    assert.equal((await emptyWindow.execute('rocketbrain.cloneSetDefaultAccount',
      { provider, server, accountId: alpha.id })).code, 'project-required');
  } finally { emptyWindow.registration.dispose(); }
});

test('removing one saved Enterprise account clears only its credential and project default', async () => {
  const provider = 'githubEnterprise', server = 'https://ghe.example.invalid';
  const secrets = new Map(), globalValues = new Map(), workspaceValues = new Map();
  const fetch = async (url, init) => ({ ok: true, status: 200, json: async () =>
    String(url).endsWith('/user') ?
      { login: init.headers.Authorization === 'Bearer alpha-fixture-token' ? 'alpha' : 'beta' } :
      [{ full_name: 'team/project', clone_url: `${server}/team/project.git` }] });
  const app = harness({ secrets, globalValues, workspaceValues, fetch });
  let alpha, beta;
  try {
    for (const token of ['alpha-fixture-token', 'beta-fixture-token']) {
      assert.equal((await app.execute('rocketbrain.cloneAuthenticate',
        { provider, server, token, rememberToken: true })).status, 'connected');
    }
    const rows = (await app.execute('rocketbrain.cloneAccountsDetailed')).accounts;
    alpha = rows.find(row => row.accountLabel === 'alpha');
    beta = rows.find(row => row.accountLabel === 'beta');
    await app.execute('rocketbrain.cloneSetDefaultAccount', { provider, server, accountId: alpha.id });
    assert.deepEqual(await app.execute('rocketbrain.cloneRemoveAccount',
      { provider, server, accountId: alpha.id }), { status: 'removed', accountId: alpha.id });
    assert.equal(secrets.has(accountScope(provider, server, alpha.id)), false);
    assert.equal(secrets.get(accountScope(provider, server, beta.id)), 'beta-fixture-token');
    assert.equal(workspaceValues.size, 0);
    assert.deepEqual((await app.execute('rocketbrain.cloneAccountsDetailed')).accounts.map(row => row.id), [beta.id]);
  } finally { app.registration.dispose(); }
  const reopened = harness({ secrets, globalValues, workspaceValues, fetch });
  try {
    assert.equal((await reopened.execute('rocketbrain.cloneListRepositories', { provider, server })).status, 'listed');
    assert.equal((await reopened.execute('rocketbrain.cloneRemoveAccount',
      { provider, server, accountId: alpha.id })).code, 'account-not-found');
  } finally { reopened.registration.dispose(); }
});

test('CLI Enterprise account is visible only in its session and never enters SecretStorage', async () => {
  const provider = 'githubEnterprise', server = 'https://team.ghe.com';
  const secrets = new Map(), globalValues = new Map();
  const fetch = async () => ({ ok: true, status: 200, json: async () => ({ login: 'cli-user' }) });
  const app = harness({ secrets, globalValues, fetch, githubCliToken: async () => 'cli-fixture-token' });
  try {
    assert.equal((await app.execute('rocketbrain.cloneAuthenticate',
      { provider, server, authSource: 'cli' })).status, 'connected');
    const row = (await app.execute('rocketbrain.cloneAccountsDetailed')).accounts[0];
    assert.equal(row.accountLabel, 'cli-user');
    assert.equal(row.source, 'session');
    assert.equal((await app.execute('rocketbrain.cloneSetDefaultAccount',
      { provider, server, accountId: row.id })).code, 'session-only-account');
    assert.equal(secrets.size, 0);
    assert.equal(globalValues.size, 0);
    assert.deepEqual(await app.execute('rocketbrain.cloneRemoveAccount',
      { provider, server, accountId: row.id }), { status: 'removed', accountId: row.id });
    assert.deepEqual((await app.execute('rocketbrain.cloneKnownAccounts')).accounts, []);
  } finally { app.registration.dispose(); }
  const restarted = harness({ secrets, globalValues, fetch });
  try { assert.deepEqual((await restarted.execute('rocketbrain.cloneKnownAccounts')).accounts, []); }
  finally { restarted.registration.dispose(); }
});

test('selected Enterprise identity supplies the clone token and a direct clone never overwrites a legacy account', async () => {
  const provider = 'githubEnterprise', server = 'https://ghe.example.invalid';
  const legacyKey = accountScope(provider, server);
  const secrets = new Map([[legacyKey, 'legacy-fixture-token']]);
  const globalValues = new Map([['rocketbrain.clone.accounts.v1',
    [{ provider, server, accountLabel: 'legacy-user' }]]]);
  const clones = [];
  const app = harness({ secrets, globalValues,
    fetch: async (url, init) => ({ ok: true, status: 200, json: async () =>
      String(url).endsWith('/user') ?
        { login: init.headers.Authorization === 'Bearer second-fixture-token' ? 'second-user' : 'legacy-user' } :
        [] }),
    runClone: async (request, options) => {
      clones.push({ request, options });
      return { status: 'cloned', destination: request.destination, opened: false };
    }
  });
  try {
    const destination = path.join(os.tmpdir(), 'rocketbrain-selected-account-clone-fixture');
    const base = { provider, server, url: `${server}/team/project.git`, destination, credentialMode: 'account' };
    const legacyId = accountId(provider, server, 'legacy-user');
    assert.equal((await app.execute('rocketbrain.cloneRepository', {
      ...base, accountId: legacyId })).status, 'cloned');
    const firstHeader = Object.entries(clones[0].options.env).find(([key, value]) =>
      /^GIT_CONFIG_VALUE_\d+$/.test(key) && value.startsWith('AUTHORIZATION: Basic '))[1];
    assert.ok(Buffer.from(firstHeader.slice('AUTHORIZATION: Basic '.length), 'base64')
      .toString('utf8').endsWith(':legacy-fixture-token'));
    assert.equal((await app.execute('rocketbrain.cloneRepository', {
      ...base, token: 'second-fixture-token', rememberToken: true })).status, 'cloned');
    const secondId = accountId(provider, server, 'second-user');
    assert.equal(secrets.get(legacyKey), 'legacy-fixture-token');
    assert.equal(secrets.get(accountScope(provider, server, secondId)), 'second-fixture-token');
    assert.equal((await app.execute('rocketbrain.cloneAccountsDetailed')).accounts.length, 2);
    assert.equal((await app.execute('rocketbrain.cloneRepository', {
      ...base, accountId: secondId })).status, 'cloned');
    const selectedHeader = Object.entries(clones[2].options.env).find(([key, value]) =>
      /^GIT_CONFIG_VALUE_\d+$/.test(key) && value.startsWith('AUTHORIZATION: Basic '))[1];
    assert.ok(Buffer.from(selectedHeader.slice('AUTHORIZATION: Basic '.length), 'base64')
      .toString('utf8').endsWith(':second-fixture-token'));
  } finally { app.registration.dispose(); }
});

test('replacing an Enterprise token requires the same selected identity and preserves other account secrets', async () => {
  const provider = 'githubEnterprise', server = 'https://ghe.example.invalid';
  const firstId = accountId(provider, server, 'first-user');
  const secondId = accountId(provider, server, 'second-user');
  const firstScope = accountScope(provider, server, firstId);
  const secondScope = accountScope(provider, server, secondId);
  const secrets = new Map([[firstScope, 'old-fixture-token'], [secondScope, 'other-fixture-token']]);
  const globalValues = new Map([['rocketbrain.clone.accounts.v2', [
    { id: firstId, provider, server, accountLabel: 'first-user' },
    { id: secondId, provider, server, accountLabel: 'second-user' }
  ]]]);
  const clones = [];
  const app = harness({ secrets, globalValues,
    fetch: async (_url, init) => ({ ok: true, status: 200, json: async () => ({
      login: init.headers.Authorization === 'Bearer replacement-fixture-token' ? 'first-user' : 'second-user'
    }) }),
    runClone: async (request, options) => { clones.push({ request, options });
      return { status: 'cloned', destination: request.destination, opened: false }; }
  });
  try {
    const mismatch = await app.execute('rocketbrain.cloneAuthenticate', { provider, server,
      accountId: firstId, token: 'other-fixture-token', rememberToken: true });
    assert.equal(mismatch.code, 'account-identity-mismatch');
    assert.equal(secrets.get(firstScope), 'old-fixture-token');
    assert.equal(secrets.get(secondScope), 'other-fixture-token');
    const replaced = await app.execute('rocketbrain.cloneAuthenticate', { provider, server,
      accountId: firstId, token: 'replacement-fixture-token', rememberToken: true });
    assert.deepEqual(replaced, { status: 'connected', accountLabel: 'first-user', accountId: firstId });
    assert.equal(secrets.get(firstScope), 'replacement-fixture-token');
    assert.equal(secrets.get(secondScope), 'other-fixture-token');
    const result = await app.execute('rocketbrain.cloneRepository', { provider, server,
      accountId: firstId, credentialMode: 'account', url: `${server}/team/project.git`,
      destination: path.join(os.tmpdir(), 'rocketbrain-replaced-token-fixture') });
    assert.equal(result.status, 'cloned');
    const header = Object.entries(clones[0].options.env).find(([key, value]) =>
      /^GIT_CONFIG_VALUE_\d+$/.test(key) && value.startsWith('AUTHORIZATION: Basic '))[1];
    assert.ok(Buffer.from(header.slice('AUTHORIZATION: Basic '.length), 'base64')
      .toString('utf8').endsWith(':replacement-fixture-token'));
    assert.doesNotMatch(JSON.stringify(await app.execute('rocketbrain.cloneStatus')),
      /replacement-fixture-token|other-fixture-token/);
  } finally { app.registration.dispose(); }
});

test('failed Enterprise account removal restores the selected credential without touching another user', async () => {
  const provider = 'githubEnterprise', server = 'https://ghe.example.invalid';
  const alphaId = accountId(provider, server, 'alpha'), betaId = accountId(provider, server, 'beta');
  const alphaKey = accountScope(provider, server, alphaId), betaKey = accountScope(provider, server, betaId);
  const secrets = new Map([[alphaKey, 'alpha-fixture-token'], [betaKey, 'beta-fixture-token']]);
  const globalValues = new Map([['rocketbrain.clone.accounts.v2', [
    { id: alphaId, provider, server, accountLabel: 'alpha' },
    { id: betaId, provider, server, accountLabel: 'beta' }
  ]]]);
  const workspaceValues = new Map([['rocketbrain.clone.defaultAccount.v1',
    { provider, server, accountId: alphaId }]]);
  let failOnce = true;
  const app = harness({ secrets, globalValues, workspaceValues,
    afterSecretDelete: async key => { if (key === alphaKey && failOnce) {
      failOnce = false; throw Error('fixture removal failure');
    } }
  });
  try {
    assert.equal((await app.execute('rocketbrain.cloneRemoveAccount',
      { provider, server, accountId: alphaId })).code, 'account-remove-failed');
    assert.equal(secrets.get(alphaKey), 'alpha-fixture-token');
    assert.equal(secrets.get(betaKey), 'beta-fixture-token');
    assert.equal((await app.execute('rocketbrain.cloneAccountsDetailed')).accounts.length, 2);
    assert.equal(workspaceValues.get('rocketbrain.clone.defaultAccount.v1').accountId, alphaId);
  } finally { app.registration.dispose(); }
});

test('cancelled second Enterprise account save rolls back its index and keeps the legacy account', async () => {
  const provider = 'githubEnterprise', server = 'https://ghe.example.invalid';
  const legacyKey = accountScope(provider, server);
  const secrets = new Map([[legacyKey, 'legacy-fixture-token']]);
  const globalValues = new Map([['rocketbrain.clone.accounts.v1',
    [{ provider, server, accountLabel: 'legacy-user' }]]]);
  const reachedIndex = deferred(), release = deferred();
  let pauseOnce = true;
  const app = harness({ secrets, globalValues,
    fetch: async () => ({ ok: true, status: 200, json: async () => ({ login: 'second-user' }) }),
    afterGlobalUpdate: async key => {
      if (key === 'rocketbrain.clone.accounts.v2' && pauseOnce) {
        pauseOnce = false; reachedIndex.resolve(); await release.promise;
      }
    }
  });
  try {
    const pending = app.execute('rocketbrain.cloneAuthenticate',
      { provider, server, token: 'second-fixture-token', rememberToken: true });
    await reachedIndex.promise;
    assert.equal((await app.execute('rocketbrain.cancelCloneAuthentication')).status, 'cancel-requested');
    release.resolve();
    assert.deepEqual(await pending, { status: 'cancelled' });
    assert.equal(secrets.get(legacyKey), 'legacy-fixture-token');
    assert.equal(secrets.has(accountScope(provider, server, accountId(provider, server, 'second-user'))), false);
    assert.deepEqual((await app.execute('rocketbrain.cloneAccountsDetailed')).accounts.map(row => row.accountLabel),
      ['legacy-user']);
  } finally { release.resolve(); app.registration.dispose(); }
});

test('one Enterprise server can use its saved account while another credential store read fails', async () => {
  const provider = 'githubEnterprise', server = 'https://ghe.example.invalid', other = 'https://other.example.invalid';
  const id = accountId(provider, server, 'tester');
  const secrets = new Map([[accountScope(provider, server, id), 'test-fixture-token']]);
  const globalValues = new Map([['rocketbrain.clone.accounts.v2', [
    { id, provider, server, accountLabel: 'tester' },
    { id: accountId(provider, other, 'elsewhere'), provider, server: other, accountLabel: 'elsewhere' }
  ]]]);
  const app = harness({ secrets, globalValues,
    beforeSecretGet: async key => {
      if (key === accountScope(provider, other, accountId(provider, other, 'elsewhere'))) {
        throw Error('fixture unavailable credential store');
      }
    },
    fetch: async () => ({ ok: true, status: 200, json: async () => [] })
  });
  try {
    assert.equal((await app.execute('rocketbrain.cloneListRepositories',
      { provider, server, accountId: id })).status, 'listed');
  } finally { app.registration.dispose(); }
});

test('cancelled browser sign-in is not reported as connected', async () => {
  const app = harness({ getSession: async (_provider, _scopes, options) => {
    if (options.createIfNone) throw Error('cancelled');
    return undefined;
  } });
  try {
    const result = await app.execute('rocketbrain.cloneAuthenticate', { provider: 'github' });
    assert.deepEqual(result, { status: 'cancelled' });
  } finally { app.registration.dispose(); }
});

test('cancel account sign-in aborts a pending Enterprise identity request without saving credentials', async () => {
  const started = deferred();
  const app = harness({ fetch: async (_url, init) => {
    started.resolve(init.signal);
    return new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(Error('aborted')), { once: true }));
  } });
  try {
    const pending = app.execute('rocketbrain.cloneAuthenticate', {
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid',
      token: 'test-token-to-discard', rememberToken: true
    });
    const signal = await started.promise;
    assert.equal(signal.aborted, false);
    assert.deepEqual(await app.execute('rocketbrain.cancelCloneAuthentication'), { status: 'cancel-requested' });
    assert.equal(signal.aborted, true);
    assert.deepEqual(await pending, { status: 'cancelled' });
    assert.equal(app.secrets.size, 0);
    assert.equal(app.globalValues.size, 0);
    assert.deepEqual(await app.execute('rocketbrain.cloneKnownAccounts'), { status: 'listed', accounts: [] });
    assert.deepEqual(await app.execute('rocketbrain.cancelCloneAuthentication'), { status: 'idle' });
  } finally { app.registration.dispose(); }
});

test('cancel during delayed SecretStorage write restores the previous Enterprise account', async () => {
  const secrets = new Map(), globalValues = new Map();
  let accountLabel = 'previous';
  const fetch = async () => ({ ok: true, status: 200, json: async () => ({ login: accountLabel }) });
  const initial = harness({ fetch, secrets, globalValues });
  try {
    assert.equal((await initial.execute('rocketbrain.cloneAuthenticate', {
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid',
      token: 'previous-test-token', rememberToken: true
    })).status, 'connected');
  } finally { initial.registration.dispose(); }
  accountLabel = 'replacement';
  const previousSecrets = [...secrets.entries()], previousIndex = structuredClone([...globalValues.entries()]);
  const entered = deferred(), release = deferred();
  const app = harness({ fetch, secrets, globalValues, afterSecretStore: async (_key, value) => {
    if (value === 'replacement-test-token') { entered.resolve(); await release.promise; }
  } });
  try {
    const pending = app.execute('rocketbrain.cloneAuthenticate', {
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid',
      token: 'replacement-test-token', rememberToken: true
    });
    await entered.promise;
    assert.deepEqual(await app.execute('rocketbrain.cancelCloneAuthentication'), { status: 'cancel-requested' });
    release.resolve();
    assert.deepEqual(await pending, { status: 'cancelled' });
    assert.deepEqual([...secrets.entries()], previousSecrets);
    assert.deepEqual([...globalValues.entries()], previousIndex);
    assert.deepEqual((await app.execute('rocketbrain.cloneKnownAccounts')).accounts,
      [{ provider: 'githubEnterprise', server: 'https://ghe.example.invalid', accountLabel: 'previous',
        accountId: accountId('githubEnterprise', 'https://ghe.example.invalid', 'previous') }]);
  } finally { release.resolve(); app.registration.dispose(); }
});

test('cancel after the account index changes rolls back both the new token and account row', async () => {
  const entered = deferred(), release = deferred();
  const app = harness({ fetch: async () => ({ ok: true, status: 200,
    json: async () => ({ login: 'new-account' }) }),
  afterGlobalUpdate: async (_key, rows) => {
    if (rows.some(row => row.accountLabel === 'new-account')) { entered.resolve(); await release.promise; }
  } });
  try {
    const pending = app.execute('rocketbrain.cloneAuthenticate', {
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid',
      token: 'new-test-token', rememberToken: true
    });
    await entered.promise;
    assert.equal(app.secrets.size, 1);
    assert.deepEqual(await app.execute('rocketbrain.cancelCloneAuthentication'), { status: 'cancel-requested' });
    release.resolve();
    assert.deepEqual(await pending, { status: 'cancelled' });
    assert.equal(app.secrets.size, 0);
    assert.deepEqual([...app.globalValues.values()], [[]]);
  } finally { release.resolve(); app.registration.dispose(); }
});

test('cancel a one-time login during credential deletion restores the earlier saved token', async () => {
  const secrets = new Map(), globalValues = new Map();
  const fetch = async () => ({ ok: true, status: 200, json: async () => ({ login: 'same-account' }) });
  const initial = harness({ fetch, secrets, globalValues });
  try {
    assert.equal((await initial.execute('rocketbrain.cloneAuthenticate', {
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid',
      token: 'earlier-test-token', rememberToken: true
    })).status, 'connected');
  } finally { initial.registration.dispose(); }
  const entered = deferred(), release = deferred();
  const app = harness({ fetch, secrets, globalValues, afterSecretDelete: async () => {
    entered.resolve(); await release.promise;
  } });
  try {
    const pending = app.execute('rocketbrain.cloneAuthenticate', {
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid',
      token: 'one-time-test-token', rememberToken: false
    });
    await entered.promise;
    assert.deepEqual(await app.execute('rocketbrain.cancelCloneAuthentication'), { status: 'cancel-requested' });
    release.resolve();
    assert.deepEqual(await pending, { status: 'cancelled' });
    assert.deepEqual([...secrets.values()], ['earlier-test-token']);
    assert.deepEqual((await app.execute('rocketbrain.cloneKnownAccounts')).accounts,
      [{ provider: 'githubEnterprise', server: 'https://ghe.example.invalid', accountLabel: 'same-account',
        accountId: accountId('githubEnterprise', 'https://ghe.example.invalid', 'same-account') }]);
  } finally { release.resolve(); app.registration.dispose(); }
});

test('cancel pending GitHub browser sign-in ignores the eventual session token', async () => {
  const started = deferred(), release = deferred();
  let fetches = 0;
  const app = harness({ fetch: async () => { fetches++; throw Error('should not fetch'); },
    getSession: async (_provider, _scopes, options) => {
      if (!options.createIfNone) return undefined;
      started.resolve(); await release.promise;
      return { accessToken: 'late-browser-test-token' };
    } });
  try {
    const pending = app.execute('rocketbrain.cloneAuthenticate', { provider: 'github' });
    await started.promise;
    assert.deepEqual(await app.execute('rocketbrain.cancelCloneAuthentication'), { status: 'cancel-requested' });
    release.resolve();
    assert.deepEqual(await pending, { status: 'cancelled' });
    assert.equal(fetches, 0);
    assert.equal(app.secrets.size, 0);
  } finally { release.resolve(); app.registration.dispose(); }
});

test('missing GitHub browser authentication provider offers token fallback', async () => {
  const app = harness({ getSession: async () => {
    throw Error('No authentication provider github is currently registered.');
  } });
  try {
    const result = await app.execute('rocketbrain.cloneAuthenticate', { provider: 'github' });
    assert.equal(result.code, 'browser-auth-unavailable');
  } finally { app.registration.dispose(); }
});

test('clone cancellation and status stay distinct from successful clone', async () => {
  const destination = path.join(os.tmpdir(), 'rocketbrain-test-clone-destination');
  const app = harness({ runClone: async (request, options) => new Promise(resolve => {
    options.signal.addEventListener('abort', () => resolve({ status: 'cancelled' }), { once: true });
  }) });
  try {
    const pending = app.execute('rocketbrain.cloneRepository', {
      provider: 'url', url: 'https://example.invalid/repo.git', destination
    });
    assert.equal((await app.execute('rocketbrain.cloneStatus')).phase, 'starting');
    assert.deepEqual(await app.execute('rocketbrain.cancelClone'), { status: 'cancel-requested' });
    assert.deepEqual(await pending, { status: 'cancelled' });
    assert.equal((await app.execute('rocketbrain.cloneStatus')).phase, 'cancelled');
  } finally { app.registration.dispose(); }
});

test('clone failure exposes only classified diagnostic fields to the status command', async () => {
  const diagnosticLines = [];
  const diagnostic = { phase: 'git-clone', category: 'submodule', exitCode: 128 };
  const app = harness({ onCloneFailureClassification: line => diagnosticLines.push(line),
    runClone: async () => ({ status: 'failed', code: 'submodule-failed',
    message: 'A required submodule could not be cloned. Check access to each required submodule.',
    diagnostic }) });
  try {
    const result = await app.execute('rocketbrain.cloneRepository', {
      provider: 'url', url: 'https://example.invalid/team/project.git',
      destination: path.join(os.tmpdir(), 'rocketbrain-diagnostic-probe')
    });
    assert.deepEqual(result.diagnostic, diagnostic);
    assert.deepEqual(await app.execute('rocketbrain.cloneStatus'), {
      phase: 'failed', code: 'submodule-failed', diagnostic
    });
    assert.deepEqual(diagnosticLines, [
      '[Rocketbrain clone] failed: submodule-failed; git-clone/submodule; detail=none; exit=128; gitConfig=none/none'
    ]);
  } finally { app.registration.dispose(); }
});

test('clone failure log drops arbitrary diagnostic fields', async () => {
  const lines = [];
  const app = harness({ onCloneFailureClassification: line => lines.push(line),
    runClone: async () => ({ status: 'failed', code: 'PRIVATE_TEST_TOKEN',
      diagnostic: { phase: 'private-url', category: 'PRIVATE_TEST_TOKEN', exitCode: 999 } }) });
  try {
    await app.execute('rocketbrain.cloneRepository', { provider: 'url',
      url: 'https://example.invalid/team/project.git',
      destination: path.join(os.tmpdir(), 'rocketbrain-classification-probe') });
    assert.deepEqual(lines, ['[Rocketbrain clone] failed: other; none/none; detail=none; exit=none; gitConfig=none/none']);
  } finally { app.registration.dispose(); }
});

test('unexpected credential and Git clone exceptions preserve safe failure stages', async () => {
  const diagnosticLines = [];
  const request = { provider: 'githubEnterprise', server: 'https://ghe.example.invalid',
    url: 'https://ghe.example.invalid/team/private.git',
    destination: path.join(os.tmpdir(), 'rocketbrain-stage-diagnostic-probe'), credentialMode: 'account' };
  const credentialFailure = harness({ onUnexpectedCloneException: line => diagnosticLines.push(line),
    secrets: { get() {
    throw Error('private-test-token https://ghe.example.invalid/team/private.git');
  } } });
  try {
    const result = await credentialFailure.execute('rocketbrain.cloneRepository', request);
    assert.equal(result.code, 'credential-unavailable');
    assert.deepEqual(result.diagnostic, { phase: 'credential-preparation', category: 'unexpected' });
    assert.deepEqual(await credentialFailure.execute('rocketbrain.cloneStatus'), {
      phase: 'failed', code: 'credential-unavailable', diagnostic: result.diagnostic
    });
    assert.ok(!JSON.stringify(result).includes('private-test-token'));
    assert.ok(!JSON.stringify(result).includes(request.url));
  } finally { credentialFailure.registration.dispose(); }

  const cloneFailure = harness({ onUnexpectedCloneException: line => diagnosticLines.push(line),
    runClone: async () => {
    throw Error('private-test-token https://ghe.example.invalid/team/private.git');
  } });
  try {
    const result = await cloneFailure.execute('rocketbrain.cloneRepository', {
      ...request, credentialMode: 'git'
    });
    assert.equal(result.code, 'clone-failed');
    assert.deepEqual(result.diagnostic, { phase: 'git-clone', category: 'unexpected' });
    assert.ok(!JSON.stringify(result).includes('private-test-token'));
    assert.ok(!JSON.stringify(result).includes(request.url));
  } finally { cloneFailure.registration.dispose(); }
  const hostileError = harness({ onUnexpectedCloneException: line => diagnosticLines.push(line),
    runClone: async () => {
      const error = Error('private-test-token');
      error.name = 'private-test-token';
      error.code = 'PRIVATE_TEST_TOKEN';
      throw error;
    } });
  try {
    await hostileError.execute('rocketbrain.cloneRepository', { ...request, credentialMode: 'git' });
  } finally { hostileError.registration.dispose(); }
  assert.deepEqual(diagnosticLines, [
    '[Rocketbrain clone] credential-preparation: Error/UNKNOWN',
    '[Rocketbrain clone] git-clone: Error/UNKNOWN',
    '[Rocketbrain clone] git-clone: OtherError/UNKNOWN'
  ]);
  assert.ok(!diagnosticLines.join('\n').includes('private-test-token'));
  assert.ok(!diagnosticLines.join('\n').includes(request.url));
});

test('cancelled clone remains cancelled when its Git operation rejects', async () => {
  const app = harness({ runClone: async (_request, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(Error('late private error')), { once: true });
  }) });
  try {
    const pending = app.execute('rocketbrain.cloneRepository', {
      provider: 'url', url: 'https://example.invalid/team/project.git',
      destination: path.join(os.tmpdir(), 'rocketbrain-cancel-reject-probe')
    });
    assert.deepEqual(await app.execute('rocketbrain.cancelClone'), { status: 'cancel-requested' });
    assert.deepEqual(await pending, { status: 'cancelled' });
    assert.deepEqual(await app.execute('rocketbrain.cloneStatus'), { phase: 'cancelled' });
  } finally { app.registration.dispose(); }
});

test('open handoff uses Java Open for trusted and Safe Mode projects and plain folder for unsupported Java', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-clone-open-test-'));
  try {
    await fs.mkdir(path.join(root, '.git'));
    let response = { status: 'opened', requiresContinuation: true };
    let folderResult;
    const app = harness({ commandResult: name => name === 'rocketbrain.java.openProject' ? response :
      name === 'vscode.openFolder' ? folderResult : undefined });
    try {
      const imported = await app.execute('rocketbrain.openClonedProject', { path: root, openInNewWindow: true });
      assert.equal(imported.status, 'opening');
      assert.equal(imported.requiresContinuation, true);
      assert.deepEqual(app.calls[0], ['rocketbrain.java.openProject',
        { uri: { fsPath: root }, openInNewWindow: true, origin: 'clone' }]);
      app.calls.length = 0;
      response = { status: 'opened', safeMode: true, requiresContinuation: false };
      const safe = await app.execute('rocketbrain.openClonedProject', { path: root, safeMode: true });
      assert.equal(safe.status, 'opening');
      assert.equal(safe.safeMode, true);
      assert.deepEqual(app.calls[0], ['rocketbrain.java.openProject',
        { uri: { fsPath: root }, openInNewWindow: true, origin: 'clone', safeMode: true }]);
      app.calls.length = 0;
      response = { status: 'cancelled', step: 'open-folder' };
      assert.deepEqual(await app.execute('rocketbrain.openClonedProject', { path: root, safeMode: true }),
        { status: 'cancelled', step: 'open-folder', path: root });
      assert.equal(app.calls.length, 1);
      app.calls.length = 0;
      response = { status: 'unsupported' };
      folderResult = false;
      assert.deepEqual(await app.execute('rocketbrain.openClonedProject', { path: root }),
        { status: 'cancelled', step: 'open-folder', path: root });
      assert.equal(app.calls.length, 2);
      app.calls.length = 0;
      folderResult = undefined;
      response = { status: 'unsupported' };
      const unsupported = await app.execute('rocketbrain.openClonedProject', { path: root });
      assert.deepEqual(unsupported, { status: 'opening', path: root,
        model: 'folder', requiresContinuation: false });
      assert.equal(app.calls[0][0], 'rocketbrain.java.openProject');
      assert.equal(app.calls[1][0], 'vscode.openFolder');
      app.calls.length = 0;
      response = { status: 'opened', model: 'folder' };
      const repositoryRoot = await app.execute('rocketbrain.openClonedProject', { path: root });
      assert.deepEqual(repositoryRoot, { status: 'opening', path: root,
        requiresContinuation: false, model: 'folder' });
      assert.equal(app.calls.length, 1);
      assert.equal(app.calls[0][0], 'rocketbrain.java.openProject');
      app.calls.length = 0;
      response = { status: 'setup-needed' };
      const setup = await app.execute('rocketbrain.openClonedProject', { path: root });
      assert.equal(setup.status, 'setup-needed');
      assert.equal(app.calls.length, 1);
      app.calls.length = 0;
      response = { status: 'source-indexed', root,
        sourceRoots: 2, message: `private-test-token ${root}` };
      assert.deepEqual(await app.execute('rocketbrain.openClonedProject', { path: root }),
        { status: 'source-indexed', path: root });
      assert.equal(app.calls.length, 1);
      assert.equal(app.calls[0][0], 'rocketbrain.java.openProject');
      app.calls.length = 0;
      for (const status of ['observed-sources', 'observed-in-parent']) {
        response = { status, root, sourceRoot: path.join(root, 'private-source'),
          message: 'private-test-token' };
        assert.deepEqual(await app.execute('rocketbrain.openClonedProject', { path: root }),
          { status, path: root });
        assert.equal(app.calls.at(-1)[0], 'rocketbrain.java.openProject');
      }
      app.calls.length = 0;
      response = { status: 'not-discovered' };
      assert.equal((await app.execute('rocketbrain.openClonedProject', { path: root })).status,
        'not-discovered');
      for (const status of ['existing-observation', 'review-required']) {
        app.calls.length = 0;
        response = { status, priorObservedRoots: [path.join(root, 'private-module')] };
        assert.deepEqual(await app.execute('rocketbrain.openClonedProject', { path: root }),
          { status: 'review-required', path: root,
            ...(status === 'existing-observation' && { noNewJdtComponent: true }) });
        assert.equal(app.calls.length, 1);
        assert.equal(app.calls[0][0], 'rocketbrain.java.openProject');
      }
      response = {
        status: 'existing-observation', reason: 'source-roots-unobserved',
        expectedJavaRoots: 16, observedJavaRoots: 15, unobservedJavaRoots: 1,
        completeness: 'partial', reviewedModules: 15, observedModules: 15,
        unobservedReviewedModules: 0,
        priorObservedRoots: [path.join(root, 'private-module')],
        message: `private-test-token ${root}`
      };
      const incompleteRoots = await app.execute('rocketbrain.openClonedProject', { path: root });
      assert.deepEqual(incompleteRoots, {
        status: 'review-required', path: root, reason: 'source-roots-unobserved',
        expectedJavaRoots: 16, observedJavaRoots: 15, unobservedJavaRoots: 1,
        reviewedModules: 15, observedModules: 15, unobservedReviewedModules: 0,
        noNewJdtComponent: true
      });
      assert.ok(!JSON.stringify(incompleteRoots).includes('private-test-token'));
      response = { ...response, expectedJavaRoots: 32, observedJavaRoots: 31,
        reviewedModules: 31, observedModules: 31 };
      assert.deepEqual(await app.execute('rocketbrain.openClonedProject', { path: root }), {
        status: 'review-required', path: root, reason: 'source-roots-unobserved',
        expectedJavaRoots: 32, observedJavaRoots: 31, unobservedJavaRoots: 1,
        reviewedModules: 31, observedModules: 31, unobservedReviewedModules: 0,
        noNewJdtComponent: true
      });
      response = { ...response, expectedJavaRoots: 16, observedJavaRoots: 15,
        reviewedModules: 15, observedModules: 15 };
      response = { ...response, unobservedJavaRoots: 2 };
      assert.deepEqual(await app.execute('rocketbrain.openClonedProject', { path: root }),
        { status: 'review-required', path: root, noNewJdtComponent: true });
      response = { ...response, unobservedJavaRoots: 1, observedModules: 14 };
      assert.deepEqual(await app.execute('rocketbrain.openClonedProject', { path: root }),
        { status: 'review-required', path: root, reason: 'source-roots-unobserved',
          expectedJavaRoots: 16, observedJavaRoots: 15, unobservedJavaRoots: 1,
          noNewJdtComponent: true });
      response = { status: 'imported', completeness: 'partial',
        components: [path.join(root, 'private-module')],
        message: `private-test-token ${root}` };
      const partialImport = await app.execute('rocketbrain.openClonedProject', { path: root });
      assert.deepEqual(partialImport, { status: 'imported', path: root, completeness: 'partial' });
      assert.ok(!JSON.stringify(partialImport).includes('private-test-token'));
      response = { ...response, completeness: 'complete' };
      assert.deepEqual(await app.execute('rocketbrain.openClonedProject', { path: root }),
        { status: 'imported', path: root });
      response = { status: 'error', message: `private-test-token ${root}` };
      const importFailure = await app.execute('rocketbrain.openClonedProject', { path: root });
      assert.deepEqual(importFailure, {
        status: 'failed', code: 'import-failed',
        message: 'The Java project import did not complete. Review Java Projects for details.',
        diagnostic: { phase: 'java-project-import', category: 'import-error' }
      });
      assert.ok(!JSON.stringify(importFailure).includes('private-test-token'));
      assert.ok(!JSON.stringify(importFailure).includes(root));
      app.calls.length = 0;
      const rejected = await app.execute('rocketbrain.openClonedProject', { path: root, trust: 'trust' });
      assert.equal(rejected.code, 'trust-managed-by-desktop');
      assert.equal(app.calls.length, 0);
    } finally { app.registration.dispose(); }
  } finally {
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    assert.match(path.basename(root), /^rocketbrain-clone-open-test-/);
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('unexpected project handoff failure reports a safe stage', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-clone-open-test-'));
  try {
    await fs.mkdir(path.join(root, '.git'));
    const app = harness({ commandResult: () => { throw Error(`private-test-token ${root}`); } });
    try {
      const result = await app.execute('rocketbrain.openClonedProject', { path: root });
      assert.deepEqual(result, { status: 'failed', code: 'open-failed',
        message: 'The cloned project could not be opened.',
        diagnostic: { phase: 'project-open', category: 'unexpected' } });
      assert.ok(!JSON.stringify(result).includes('private-test-token'));
      assert.ok(!JSON.stringify(result).includes(root));
    } finally { app.registration.dispose(); }
  } finally {
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    assert.match(path.basename(root), /^rocketbrain-clone-open-test-/);
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('DataGrip clone open handoff invokes its project route and never the Java importer', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-datagrip-clone-open-test-'));
  try {
    await fs.mkdir(path.join(root, '.git'));
    let response = { status: 'opening', path: root, model: 'datagrip', safeMode: true,
      requiresContinuation: false };
    const app = harness({ commandResult: name => name === 'rocketbrain.db.project.openClonedDirectory' ? response :
      assert.fail(`Unexpected clone handoff: ${name}`) });
    try {
      assert.deepEqual(await app.execute('rocketbrain.openClonedProject', {
        path: root, productMode: 'datagrip', openInNewWindow: false, safeMode: true
      }), response);
      assert.deepEqual(app.calls[0], ['rocketbrain.db.project.openClonedDirectory',
        { path: root, openInNewWindow: false, safeMode: true }]);
      app.calls.length = 0;
      response = { status: 'attached', path: root, model: 'datagrip' };
      assert.deepEqual(await app.execute('rocketbrain.openClonedProject', {
        path: root, productMode: 'datagrip', placement: 'attach'
      }), response);
      assert.deepEqual(app.calls[0], ['rocketbrain.db.project.openClonedDirectory',
        { path: root, openInNewWindow: false, safeMode: false, placement: 'attach' }]);
      app.calls.length = 0;
      assert.equal((await app.execute('rocketbrain.openClonedProject', {
        path: root, productMode: 'intellij', placement: 'attach'
      })).code, 'invalid-placement');
      assert.deepEqual(app.calls, []);
      response = { status: 'cancelled', step: 'open-folder' };
      assert.deepEqual(await app.execute('rocketbrain.openClonedProject', {
        path: root, productMode: 'datagrip'
      }), response);
      assert.equal(app.calls.length, 1);
      app.calls.length = 0;
      response = { status: 'failed', message: `private-test-token ${root}` };
      const failedOpen = await app.execute('rocketbrain.openClonedProject', {
        path: root, productMode: 'datagrip'
      });
      assert.deepEqual(failedOpen, { status: 'failed', code: 'open-failed',
        message: 'The cloned directory could not be opened as a DataGrip project.',
        diagnostic: { phase: 'datagrip-open', category: 'unexpected-result' } });
      assert.ok(!JSON.stringify(failedOpen).includes('private-test-token'));
      assert.ok(!JSON.stringify(failedOpen).includes(root));
      app.calls.length = 0;
      assert.equal((await app.execute('rocketbrain.openClonedProject', {
        path: root, productMode: 'unrecognized'
      })).code, 'invalid-mode');
      assert.deepEqual(app.calls, []);
    } finally { app.registration.dispose(); }
  } finally {
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    assert.match(path.basename(root), /^rocketbrain-datagrip-clone-open-test-/);
    await fs.rm(root, { recursive: true, force: true });
  }
});
