'use strict';

// A small Git repository in a folder of its own, without the settings of the person who runs the tests. Every commit is a minute later.
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const plain = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)));
async function repository(t) {
  const folder = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-git-log-')));
  t.after(() => fs.rm(folder, { recursive: true, force: true, maxRetries: 5 }));
  const root = path.join(folder, 'work'); await fs.mkdir(root);
  let minute = 0;
  const git = (...args) => {
    const date = new Date(Date.UTC(2026, 0, 2, 0, minute)).toISOString();
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...plain, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } }).trim();
  };
  git('init', '-q', '-b', 'main');
  for (const [key, value] of [['user.name', 'Solo'], ['user.email', 'solo@example.invalid'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']]) git('config', key, value);
  const commit = async (message, files, author) => {
    minute++;
    for (const [name, text] of Object.entries(files)) {
      await fs.mkdir(path.dirname(path.join(root, name)), { recursive: true });
      if (text === null) git('rm', '-q', name); else { await fs.writeFile(path.join(root, name), text); git('add', '--', name); }
    }
    git('commit', '-q', '-m', message, ...(author ? ['--author', author] : []));
    return git('rev-parse', 'HEAD');
  };
  return { folder, root, git, commit, tick: () => { minute++; }, read: name => fs.readFile(path.join(root, name), 'utf8') };
}
module.exports = { repository };
