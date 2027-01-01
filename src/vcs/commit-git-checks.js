'use strict';

// What Git itself is asked before a commit (Settings > Version Control > Git, the group Commit; docs/desktop-05810-git-settings.md): line
// separators that would go into the repository as CRLF, a commit that no branch would have, large files, and names other systems refuse.

const fs = require('node:fs/promises');
const path = require('node:path');

const MB = 1024 * 1024, LOOKED_AT = MB, AT_ONCE = 32, MOST_NAMED = 5;
const parts = text => text.split('\0').filter(Boolean);
const named = files => `${files.slice(0, MOST_NAMED).join(', ')}${files.length > MOST_NAMED ? ` and ${files.length - MOST_NAMED} more` : ''}`;
// Names that Windows does not take. Git refuses to check such a file out there.
const RESERVED = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/iu, SIGNS = /[<>:"|?*\\\u0000-\u001f]/u;
const isOddName = file => file.split('/').some(part => RESERVED.test(part) || SIGNS.test(part) || /[ .]$/u.test(part));

async function each(list, work) {
  const found = [], left = [...list.entries()];
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, list.length) }, async () => { for (let next = left.shift(); next; next = left.shift()) found[next[0]] = await work(next[1]); }));
  return found;
}
/** Whether the text of a file has CRLF. What has a NUL near its beginning is no text for Git. */
async function hasCrlf(file) {
  const handle = await fs.open(file, 'r').catch(() => undefined); if (!handle) return false;
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(LOOKED_AT), 0, LOOKED_AT, 0), text = buffer.subarray(0, bytesRead);
    return !text.subarray(0, 8000).includes(0) && text.includes('\r\n');
  } catch { return false; } finally { await handle.close(); }
}

/** actions: those of the Git window; settings: () => gitSettings. */
function createGitChecks({ actions, settings }) {
  const read = (root, args, options) => actions.git(root, args, { quiet: true, ...options }).then(({ out }) => out);
  /** The attributes of the files, by file: { text, crlf, eol, filter }. */
  async function attributes(root, files) {
    const out = await read(root, ['check-attr', '-z', '--stdin', 'text', 'crlf', 'eol', 'filter'], { input: files.join('\0') + '\0' }), values = out.split('\0'), found = new Map();
    for (let at = 0; at + 2 < values.length; at += 3) found.set(values[at], { ...found.get(values[at]), [values[at + 1]]: values[at + 2] });
    return found;
  }
  const isSaid = value => value !== undefined && value !== 'unspecified';
  /** The files whose CRLF would go into the repository as they are: Git changes nothing, and no attribute says that it is meant so. */
  async function crlf(root, files) {
    const kept = (await read(root, ['config', '--get', 'core.autocrlf'], { allow: [1] })).trim().toLowerCase();
    if (['true', 'yes', 'on', '1', 'input'].includes(kept) || !files.length) return [];
    const flags = await each(files, file => hasCrlf(path.join(root, file))), found = files.filter((_, at) => flags[at]); if (!found.length) return [];
    const known = await attributes(root, found);
    return found.filter(file => { const { text, crlf: old, eol } = known.get(file) ?? {}; return !isSaid(text) && !isSaid(old) && !isSaid(eol); });
  }
  /** The files over the limit. Git LFS keeps the ones it has outside of the repository. */
  async function large(root, files, limit) {
    const sizes = await each(files, file => fs.stat(path.join(root, file)).then(about => about.isFile() ? about.size : 0, () => 0)), found = files.map((file, at) => ({ file, size: sizes[at] })).filter(({ size }) => size > limit * MB);
    if (!found.length) return []; const known = await attributes(root, found.map(({ file }) => file)); return found.filter(({ file }) => known.get(file)?.filter !== 'lfs');
  }
  /** Names the last commit does not have yet and Windows would refuse. */
  async function odd(root, files) {
    const found = files.filter(isOddName); if (!found.length) return [];
    const known = new Set(parts(await read(root, ['--literal-pathspecs', 'ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', ...found.slice(0, 200)], { allow: [128] }))); return found.filter(file => !known.has(file));
  }

  /**
   * paths: the files of the commit from the root. Answers { question: 'crlf', files } before anything else while nothing was said to it (crlf), then
   * { text } with what was found, or nothing.
   */
  async function before(root, { paths, crlf: said }) {
    const own = settings(), files = [...new Set(paths)];
    if (own.warnCrlf && said === undefined) { const found = await crlf(root, files); if (found.length) return { question: 'crlf', files: found.slice(0, MOST_NAMED), count: found.length }; }
    const texts = [];
    if (own.warnDetachedHead) {
      if (await actions.state(root) === 'rebase') texts.push(`A rebase is running in ${path.resolve(root)}. Continue or abort it before you commit something else.`);
      else if (!await actions.currentBranch(root)) texts.push(`HEAD is detached in ${path.resolve(root)}: no branch will have this commit. Check out a branch, or make a new one, to keep it.`);
    }
    if (own.warnLargeFiles) {
      const found = await large(root, files, own.largeFileSize), total = Math.round(found.reduce((sum, { size }) => sum + size, 0) / MB);
      if (found.length) texts.push(`${found.length === 1 ? '1 large file' : `${found.length} large files`} (${total} MB): ${named(found.map(({ file }) => file))}. The repository keeps every version of ${found.length === 1 ? 'it' : 'them'}; Git LFS is made for such files.`);
    }
    if (own.warnFileNames) { const found = await odd(root, files); if (found.length) texts.push(`${found.length === 1 ? 'This name does' : 'These names do'} not work on every system: ${named(found)}.`); }
    return texts.length ? { text: texts.join('\n') } : {};
  }
  /** Git changes CRLF to LF in what it takes from now on, in every repository of the user. */
  const convertLineSeparators = root => actions.git(root, ['config', '--global', 'core.autocrlf', 'true']);
  return { before, convertLineSeparators };
}

module.exports = { isOddName, createGitChecks };
