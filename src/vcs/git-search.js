'use strict';

// What Search Everywhere finds in the repositories of the project: branches, tags, and commits by their hash or their message, as IntelliJ IDEA
// 2026.3 does it (docs/desktop-05840-search-everywhere-sources.md). It only reads.

const KINDS = ['hash', 'local', 'remote', 'tag', 'message'];
// A shorter piece of a hash is a word like any other.
const MIN_HASH = 7, MAX_NAMES = 20, MAX_COMMITS = 30, MAX_REPOSITORIES = 8, TIME = 20000;

/** git(root, args, { allow, timeout }) answers what Git wrote; repositories() the repositories of the project as [{ root }]. */
function createGitSearch({ git, repositories }) {
  const commitsOf = text => text.split('\0').map(record => record.replace(/^\r?\n/u, '')).filter(Boolean).map(record => ({ commit: record.slice(0, record.indexOf(' ')), name: record.slice(record.indexOf(' ') + 1).trim() }));
  const format = '--format=%H %s%x00';

  async function names(root, words, wanted) {
    const places = [['local', 'refs/heads'], ['remote', 'refs/remotes'], ['tag', 'refs/tags']].filter(([kind]) => wanted.has(kind)); if (!places.length) return [];
    const text = await git(root, ['for-each-ref', '--format=%(refname)%00%(objectname)%00%(*objectname)%00%(symref)', ...places.map(([, place]) => place)], { timeout: TIME }), found = places.map(() => []);
    for (const record of text.split(/\r?\n/u)) {
      const [ref, object, peeled, symbolic] = record.split('\0'), at = places.findIndex(([, place]) => ref.startsWith(`${place}/`)); if (at < 0 || symbolic) continue;
      const name = ref.slice(places[at][1].length + 1), lower = name.toLowerCase(); if (!words.every(word => lower.includes(word))) continue;
      found[at].push({ kind: places[at][0], name, commit: peeled || object });
    }
    // Those that begin with the word come first.
    return found.flatMap(list => list.sort((a, b) => Number(!a.name.toLowerCase().startsWith(words[0])) - Number(!b.name.toLowerCase().startsWith(words[0])) || (a.name < b.name ? -1 : 1)).slice(0, MAX_NAMES));
  }
  async function byHash(root, text) {
    if (!new RegExp(`^[0-9a-f]{${MIN_HASH},64}$`, 'iu').test(text)) return [];
    const id = (await git(root, ['rev-parse', '-q', '--verify', '--end-of-options', `${text}^{commit}`], { allow: [1, 128], timeout: TIME })).trim(); if (!/^[0-9a-f]{40,64}$/u.test(id)) return [];
    // A branch may have a name that looks like a hash.
    return id.startsWith(text.toLowerCase()) ? commitsOf(await git(root, ['log', '-1', '--no-show-signature', format, id, '--'], { timeout: TIME })).map(item => ({ kind: 'hash', ...item })) : [];
  }
  const byMessage = async (root, words) => commitsOf(await git(root, ['log', '--all', '--no-show-signature', `--max-count=${MAX_COMMITS}`, '--regexp-ignore-case', '--fixed-strings', '--all-match', ...words.map(word => `--grep=${word}`), format, '--'], { allow: [128], timeout: TIME })).map(item => ({ kind: 'message', ...item }));

  /** [{ kind, name, commit, repository }]: the branches and tags with every word in their name, then the commits. What a repository does not answer is left out. */
  return async function find({ text, kinds } = {}) {
    const query = typeof text === 'string' ? text.trim() : ''; if (query.length < 2 || query.length > 200 || /[\0\r\n]/u.test(query)) return [];
    const wanted = new Set(Array.isArray(kinds) ? kinds.filter(kind => KINDS.includes(kind)) : KINDS), words = [...new Set(query.toLowerCase().split(/\s+/u))].slice(0, 8), found = [];
    for (const { root } of (await repositories()).slice(0, MAX_REPOSITORIES)) {
      const [refs, hashes, messages] = await Promise.all([names(root, words, wanted), wanted.has('hash') ? byHash(root, query) : [], wanted.has('message') ? byMessage(root, words) : []].map(work => Promise.resolve(work).catch(() => [])));
      const known = new Set(hashes.map(item => item.commit)); found.push({ refs, commits: [...hashes, ...messages.filter(item => !known.has(item.commit))].map(item => ({ ...item, repository: root })), root });
    }
    return [...found.flatMap(({ refs, root }) => refs.map(item => ({ ...item, repository: root }))), ...found.flatMap(({ commits }) => commits)];
  };
}

module.exports = { createGitSearch, KINDS };
