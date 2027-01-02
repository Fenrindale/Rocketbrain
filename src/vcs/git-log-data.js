'use strict';

// What the Log tab of the Git tool window reads from a repository: branches, tags and remotes, the filtered list of commits,
// and the details of the selected ones. Nothing here changes the repository.

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createGraph, connectFiltered, collapseLinear } = require('./git-log-graph');
const { gitProgram, missingGit, notStarted } = require('./git-program');
const { DEFAULTS, protectedRemotes } = require('./git-settings');

const run = promisify(execFile);
const ID = /^[0-9a-f]{40,64}$/;
const MAX_COMMITS = 50000, MAX_REFS = 5000, MAX_FILES = 5000;
const FIELDS = ['%H', '%P', '%an', '%ae', '%cn', '%aI', '%cI', '%s'];

function readEnvironment() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)));
  return { ...env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '', LC_ALL: 'C' };
}

// allow: exit codes that are an answer, not a failure.
async function git(root, args, { allow = [], timeout = 60000 } = {}) {
  try {
    const { stdout } = await run(gitProgram(), ['--no-optional-locks', '--literal-pathspecs', '-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false',
      ...(process.platform === 'win32' ? ['-c', 'core.longpaths=true'] : []), ...args],
    { cwd: root, env: readEnvironment(), windowsHide: true, encoding: 'utf8', timeout, maxBuffer: 128 * 1024 * 1024 });
    return stdout;
  } catch (error) {
    if (allow.includes(error.code)) return error.stdout ?? '';
    if (notStarted(error)) throw Error(missingGit());
    if (error.killed) throw Error('Git did not answer in time.');
    throw Error(String(error.stderr || error.message).trim().split(/\r?\n/).slice(0, 6).join('\n') || 'Git could not read this repository.');
  }
}
const lines = text => text.split(/\r?\n/).filter(Boolean);

// The branch tree: HEAD, local branches with what they track, remote branches and tags.
async function readRefs(root) {
  const format = ['%(refname)', '%(objectname)', '%(*objectname)', '%(upstream)', '%(upstream:track,nobracket)', '%(symref)'].join('%00');
  const [refText, remoteText, headRef, headId] = await Promise.all([
    git(root, ['for-each-ref', '--count=' + MAX_REFS, '--format=' + format, 'refs/heads', 'refs/remotes', 'refs/tags']),
    git(root, ['remote']), git(root, ['symbolic-ref', '-q', 'HEAD'], { allow: [1] }),
    git(root, ['rev-parse', '-q', '--verify', 'HEAD^{commit}'], { allow: [1] })]);
  const remotes = lines(remoteText), head = headId.trim() || null, current = headRef.trim();
  const local = [], remote = [], tags = [];
  for (const record of lines(refText)) {
    const [ref, object, peeled, upstream, track, symbolic] = record.split('\0');
    const commit = peeled || object;
    if (symbolic) continue; // refs/remotes/origin/HEAD
    if (ref.startsWith('refs/heads/')) {
      const ahead = /ahead (\d+)/.exec(track), behind = /behind (\d+)/.exec(track);
      local.push({ name: ref.slice(11), commit, current: ref === current, upstream: upstream.startsWith('refs/remotes/') ? upstream.slice(13) : null,
        gone: track === 'gone', ahead: ahead ? Number(ahead[1]) : 0, behind: behind ? Number(behind[1]) : 0 });
    } else if (ref.startsWith('refs/remotes/')) {
      const name = ref.slice(13), owner = remotes.filter(item => name.startsWith(item + '/')).sort((a, b) => b.length - a.length)[0];
      remote.push({ name, remote: owner ?? name.split('/')[0], commit });
    } else tags.push({ name: ref.slice(10), commit, annotated: !!peeled });
  }
  return { head, branch: current.startsWith('refs/heads/') ? current.slice(11) : null, local, remote, tags, remotes };
}

function parseCommits(text) {
  const commits = [];
  for (const record of text.split('\x1e')) {
    const values = record.replace(/^\r?\n|\r?\n$/g, '').split('\0');
    if (values.length < FIELDS.length || !ID.test(values[0])) continue;
    const [id, parents, author, email, committer, authored, committed, subject] = values;
    commits.push({ id, parents: parents ? parents.split(' ') : [], author, email, committer, authored, committed, subject });
  }
  return commits;
}

const exact = (names, kind) => names.map(name => kind + name);
// The revisions of a Branch filter: HEAD, a local branch, a remote one, a tag or a commit. "a..b" is a range.
function revisions(refs, branches) {
  if (!branches?.length) return ['--branches', '--tags', '--remotes', ...(refs.head ? ['HEAD'] : [])];
  const known = new Map([...exact(refs.tags.map(item => item.name), 'refs/tags/').map(ref => [ref.slice(10), ref]),
    ...exact(refs.remote.map(item => item.name), 'refs/remotes/').map(ref => [ref.slice(13), ref]),
    ...exact(refs.local.map(item => item.name), 'refs/heads/').map(ref => [ref.slice(11), ref])]);
  const one = name => known.get(name) ?? (name === 'HEAD' && refs.head ? 'HEAD' : /^[0-9a-f]{7,64}$/i.test(name) ? name : null);
  return branches.flatMap(name => {
    const range = /^(.+?)\.\.(.+)$/.exec(name);
    if (range) { const [from, to] = [one(range[1]), one(range[2])]; return from && to ? [`${from}..${to}`] : []; }
    const ref = one(name); return ref ? [ref] : [];
  });
}

async function matching(root, revs, args, paths = []) {
  return new Set(lines(await git(root, ['log', '--format=%H', '--max-count=' + MAX_COMMITS, ...args, ...revs, '--', ...paths])));
}

// filters: { text, regex, matchCase, branches: [name], users: [name], after, before: ISO dates, paths: [path] }
// options: { sort: 'date' | 'topo', firstParent, noMerges, limit: so many of the commits that are left }
async function readLog(root, refs, filters = {}, options = {}) {
  const revs = revisions(refs, filters.branches);
  if (!revs.length || !refs.head && !refs.local.length && !refs.remote.length && !refs.tags.length) return { commits: [], truncated: false };
  const base = ['log', options.sort === 'topo' ? '--topo-order' : '--date-order', '--max-count=' + MAX_COMMITS, '--no-show-signature',
    '--format=%x1e' + FIELDS.join('%x00'), ...(options.firstParent ? ['--first-parent'] : [])];
  const all = parseCommits(await git(root, [...base, ...revs, '--']));
  const tests = [];
  if (options.noMerges) tests.push(commit => commit.parents.length < 2);
  if (filters.users?.length) {
    const users = filters.users.map(name => name.toLowerCase());
    tests.push(commit => users.some(name => commit.author.toLowerCase() === name || commit.email.toLowerCase() === name ||
      commit.email.toLowerCase().split('@')[0] === name || commit.author.toLowerCase().includes(name)));
  }
  if (filters.after) { const after = Date.parse(filters.after); tests.push(commit => Date.parse(commit.committed) >= after); }
  if (filters.before) { const before = Date.parse(filters.before); tests.push(commit => Date.parse(commit.committed) <= before); }
  const text = filters.text?.trim();
  if (text) {
    if (filters.regex) { try { new RegExp(text); } catch { throw Error('The regular expression is not complete.'); } }
    const found = await matching(root, revs, [...(filters.matchCase ? [] : ['--regexp-ignore-case']),
      filters.regex ? '--extended-regexp' : '--fixed-strings', '--grep=' + text]);
    const hash = /^[0-9a-f]{4,64}$/i.test(text) ? text.toLowerCase() : null;
    tests.push(commit => found.has(commit.id) || !!hash && commit.id.startsWith(hash));
  }
  if (filters.paths?.length) { const found = await matching(root, revs, ['--full-history', '--no-merges'], filters.paths); tests.push(commit => found.has(commit.id)); }
  const truncated = all.length === MAX_COMMITS;
  const { limit = Infinity } = options; if (!tests.length) return { commits: all.slice(0, limit), truncated: truncated || all.length > limit };
  const left = all.filter(commit => tests.every(test => test(commit)));
  return { commits: connectFiltered(all, new Set(left.slice(0, limit).map(commit => commit.id))), truncated: truncated || left.length > limit };
}

// Heads of the list in the order in which their lines lie: main of a remote, other remote branches, the local main, local branches.
function headRank(refs) {
  const rank = new Map(), put = (id, value) => { if (!(rank.get(id) <= value)) rank.set(id, value); };
  for (const item of refs.remote) put(item.commit, /\/(?:main|master)$/.test(item.name) ? 0 : 1);
  for (const item of refs.local) put(item.commit, /^(?:main|master)$/.test(item.name) ? 2 : 3);
  if (refs.head) put(refs.head, 4);
  return id => rank.get(id) ?? 5;
}

// The commits that the current branch contains: their rows have the tint.
async function reachable(root, refs) {
  if (!refs.head) return new Set();
  return new Set(lines(await git(root, ['rev-list', '--max-count=' + MAX_COMMITS, 'HEAD', '--'])));
}

// The commits that can still be rewritten: from HEAD down to the first merge, without those that a protected branch of a remote has.
async function rewritable(root, refs, patterns = DEFAULTS.protectedBranches) {
  if (!refs.head) return new Set();
  const main = protectedRemotes(refs, patterns).map(item => '^' + item.commit);
  const open = new Set();
  for (const line of lines(await git(root, ['rev-list', '--first-parent', '--parents', '--max-count=1000', 'HEAD', ...main, '--']))) {
    const [id, ...parents] = line.split(' ');
    if (parents.length > 1) break;
    open.add(id);
  }
  return open;
}

// Show My Branches: the ones whose own commits, those that no main branch has, are all by the user.
async function mine(root, refs, email) {
  const main = [...refs.local, ...refs.remote].filter(item => /^(?:[^/]+\/)?(?:main|master)$/.test(item.name)), found = [];
  const queue = [...refs.local.map(item => ({ key: 'local:' + item.name, commit: item.commit })), ...refs.remote.map(item => ({ key: 'remote:' + item.name, commit: item.commit }))];
  const next = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const others = main.filter(branch => branch.commit !== item.commit).map(branch => '^' + branch.commit);
      const authors = lines(await git(root, ['log', '--max-count=500', '--format=%ae', item.commit, ...others, '--']));
      if (authors.length && authors.every(author => author.toLowerCase() === email.toLowerCase())) found.push(item.key);
    }
  };
  if (email) await Promise.all(Array.from({ length: 6 }, next));
  return found;
}

// The branches that were checked out last, and the ones that a worktree has open.
async function recentBranches(root, refs) {
  const [moves, trees] = await Promise.all([refs.head ? git(root, ['reflog', 'show', '--max-count=300', '--format=%gs', 'HEAD', '--'], { allow: [128] }) : '',
    git(root, ['worktree', 'list', '--porcelain'], { allow: [1, 128, 129] })]);
  const names = new Set(refs.local.map(item => item.name)), recent = refs.branch ? [refs.branch] : [];
  for (const line of lines(moves)) {
    const name = /^checkout: moving from .+ to (.+)$/.exec(line)?.[1];
    if (name && names.has(name) && !recent.includes(name)) recent.push(name);
  }
  return { recent: recent.slice(0, 5), used: lines(trees).filter(line => line.startsWith('branch refs/heads/')).map(line => line.slice(18)) };
}

// Not Cherry-Picked Commits: commits whose change the current branch does not have yet.
async function missing(root, refs, other) {
  if (!refs.head) return new Set();
  const text = await git(root, ['rev-list', '--cherry-pick', '--right-only', '--max-count=' + MAX_COMMITS, `HEAD...${other}`, '--']);
  return new Set(lines(text));
}

function parseFiles(text) {
  const fields = text.split('\0'), files = [];
  for (let index = 0; index + 1 < fields.length && files.length < MAX_FILES;) {
    const status = fields[index++].trim();
    if (!/^[ACDMRTUX]\d*$/.test(status)) continue;
    const first = fields[index++];
    if (/^[RC]/.test(status)) files.push({ status: status[0], previous: first, path: fields[index++] });
    else files.push({ status: status[0], path: first });
  }
  return files;
}

// Merges: the files that differ from every parent, and for Show changes to parents the files against each of them.
async function mergeFiles(root, commit, toParents) {
  const args = ['-r', '--name-status', '-z', '--find-renames', '--no-commit-id'];
  const lists = [];
  for (const parent of commit.parents) lists.push({ parent, files: parseFiles(await git(root, ['diff-tree', ...args, parent, commit.id])) });
  if (toParents) return { files: [], parentFiles: lists };
  const conflicts = lists[0].files.filter(file => lists.every(list => list.files.some(item => item.path === file.path)));
  return { files: conflicts.map(file => ({ ...file, merged: true })), parentFiles: null };
}

// The commits with their whole messages and files, in the order asked for. One call of Git reads them all; merges need one more per parent.
async function readDetails(root, ids, { toParents = false } = {}) {
  if (!ids.length) return [];
  if (!ids.every(id => ID.test(id))) throw Error('Select a commit in the log.');
  const text = await git(root, ['log', '--no-walk=unsorted', '--no-show-signature', '--root', '--no-ext-diff', '--find-renames', '--name-status', '-z',
    '--format=%x1e%H%x00%P%x00%an%x00%ae%x00%aI%x00%cn%x00%ce%x00%cI%x00%B%x1d', ...ids, '--']);
  const found = new Map();
  for (const record of text.split('\x1e').slice(1)) {
    const end = record.indexOf('\x1d'), values = record.slice(0, end).split('\0');
    if (end < 0 || values.length < 9) throw Error('Git returned incomplete commit details.');
    found.set(values[0], { id: values[0], parents: values[1] ? values[1].split(' ') : [], author: values[2], email: values[3], authored: values[4], committer: values[5],
      committerEmail: values[6], committed: values[7], message: values.slice(8).join('\0').replace(/\s+$/, ''), files: parseFiles(record.slice(end + 1)) });
  }
  const list = ids.map(id => found.get(id));
  if (list.includes(undefined)) throw Error('Git returned incomplete commit details.');
  for (const commit of list) if (commit.parents.length > 1) Object.assign(commit, await mergeFiles(root, commit, toParents));
  return list;
}

// The commits from one that HEAD reaches up to HEAD, oldest first, with their whole messages.
const LINE_LIMIT = 2000;
async function readLine(root, from) {
  if (!ID.test(from)) throw Error('Select a commit in the log.');
  const text = await git(root, ['log', '--topo-order', '--reverse', '--max-count=' + LINE_LIMIT, '--no-show-signature', '--format=%x1e%H%x00%an%x00%B', 'HEAD', '--not', from + '^@', '--']);
  const commits = text.split('\x1e').slice(1).map(record => { const [id, author, ...rest] = record.split('\0'); const message = rest.join('\0').replace(/\s+$/, ''); return { id, author, message, subject: message.split('\n')[0] }; });
  if (commits[0]?.id !== from) throw Error(commits.length < LINE_LIMIT ? 'The commit is not in the current branch.' : `Select one of the last ${LINE_LIMIT} commits.`);
  return commits;
}

// "In 5 branches": HEAD first, then the local and the remote branches that contain the commit.
async function branchesWith(root, id) {
  // Local branches before the ones of the remotes, main and master first in each.
  const refs = lines(await git(root, ['for-each-ref', '--count=' + MAX_REFS, '--contains=' + id, '--format=%(refname)%00%(symref)', 'refs/heads', 'refs/remotes']))
    .map(record => record.split('\0')).filter(item => !item[1]).map(([ref]) => ref);
  const rank = ref => (ref.startsWith('refs/heads/') ? 0 : 2) + (/^refs\/(?:heads|remotes\/[^/]+)\/(?:main|master)$/.test(ref) ? 0 : 1);
  const names = refs.sort((a, b) => rank(a) - rank(b)).map(ref => ref.replace(/^refs\/(?:heads|remotes)\//, ''));
  const head = await git(root, ['merge-base', '--is-ancestor', id, 'HEAD']).then(() => true, () => false);
  return { names, head };
}

module.exports = { MAX_COMMITS, FIELDS, git, readRefs, readLog, headRank, reachable, missing, rewritable, mine, recentBranches, readDetails, readLine, branchesWith, parseCommits, parseFiles, revisions, createGraph, collapseLinear };
