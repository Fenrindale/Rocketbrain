'use strict';

// History for Selection of Git ▸ Current File and of the editor's Git menu (IntelliJ IDEA 2026.3, _local/qa-0351/observed.md;
// docs/desktop-03770-git-selection-history.md): the commits of a file, which of them changed some of its lines, and those lines as
// each commit left them. Git follows the lines (log -L); the lines of the editor are first put where they stand in HEAD.

const { linesBefore, split } = require('../line-diff');

const ROW_LIMIT = 1000, LINE_LIMIT = 5000;
const FORMAT = '--format=%x00%H%x1f%P%x1f%an%x1f%at%x1f%B%x1e';

// The header of a commit, what follows it, and the fields.
function records(out) {
  return out.split('\0').slice(1).flatMap(record => {
    const end = record.indexOf('\x1e'); if (end < 0) return [];
    const [id, parents = '', author = '', time = '0', ...message] = record.slice(0, end).split('\x1f');
    return [{ id, parent: parents.split(' ')[0] || null, author, time: Number(time) * 1000, message: message.join('\x1f').trim(), rest: record.slice(end + 1) }];
  });
}

/** The commits of `git log -L` with the lines of the range before and after each of them. `before` is null where the lines began. */
function parseLineLog(out) {
  return records(out).map(({ rest, ...commit }) => {
    const at = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/mu.exec(rest), left = [], right = [];
    if (at) for (const line of rest.slice(at.index).split('\n').slice(1)) {
      if (line.startsWith('diff --git ') || line.startsWith('@@ ')) break;
      const text = line.replace(/\r$/u, '');
      if (text[0] === ' ') { left.push(text.slice(1)); right.push(text.slice(1)); } else if (text[0] === '-') left.push(text.slice(1)); else if (text[0] === '+') right.push(text.slice(1));
    }
    const leftCount = at ? Number(at[2] ?? 1) : 0, rightCount = at ? Number(at[4] ?? 1) : 0;
    return { ...commit, block: rightCount ? { text: right.join('\n'), from: Number(at[3]) - 1 } : null, before: leftCount ? { text: left.join('\n'), from: Number(at[1]) - 1 } : null };
  });
}

/** The commits of the file, newest first, with the name the file had in each. */
function parseFileLog(out, file) {
  let name = file;
  return records(out).map(({ rest, ...commit }) => {
    const named = rest.split('\n').map(line => line.trim()).find(Boolean);
    if (named) name = named;
    return { ...commit, path: name };
  });
}

/** Where the lines stand in a text: the place of `block` nearest to `near`, or `near` when it is not there. */
function placeOf(text, block, near) {
  const all = split(text), wanted = split(block);
  if (!wanted.length) return near;
  let best = -1;
  for (let at = 0; at + wanted.length <= all.length; at++) {
    if (all[at] !== wanted[0]) continue;
    if (wanted.every((line, index) => all[at + index] === line) && (best < 0 || Math.abs(at - near) < Math.abs(best - near))) best = at;
  }
  return best < 0 ? near : best;
}

/**
 * The rows of the window, newest first. `start` and `end` are the editor's lines from 0, the end not included; `text` is the editor's
 * text. A row is { id, parent, author, time, message, path, changed, block, before }: `block` the lines after the commit and `before`
 * the lines before it ({ text, from } or null where there were none); `from` is left out where it is to be looked for (`place`).
 */
async function selectionHistory(git, { root, path: file, text, start, end, time }) {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start) throw Error('Select the lines to see the history of.');
  if (end - start > LINE_LIMIT) throw Error(`Select at most ${LINE_LIMIT} lines.`);
  const head = await git(root, ['show', `HEAD:${file}`]).then(value => value, () => undefined);
  const editor = split(text), local = editor.slice(start, end).join('\n');
  const [from, to] = head === undefined ? [0, 0] : linesBefore(head, text, start, end);
  const headBlock = head === undefined || to <= from ? null : { text: split(head).slice(from, to).join('\n'), from };
  const rows = [{ id: 'local', parent: null, author: '', time, message: '[Current]', path: file, changed: headBlock?.text !== local, block: { text: local, from: start }, before: headBlock }];
  if (head === undefined) return rows;
  const files = parseFileLog(await git(root, ['log', '--follow', `--max-count=${ROW_LIMIT}`, FORMAT, '--name-only', 'HEAD', '--', file]), file);
  // The editor stands beside the file as the newest of its commits left it.
  rows[0].parent = files[0]?.id ?? null;
  const changed = new Map(to > from ? parseLineLog(await git(root, ['log', '--no-color', '--no-ext-diff', `--max-count=${ROW_LIMIT}`, `-L${from + 1},${to}:${file}`, FORMAT, 'HEAD'])).map(row => [row.id, row]) : []);
  // A commit that Git found for the lines but not for the file (a merge) goes where its time puts it.
  const commits = [...files]; for (const row of changed.values()) if (!files.some(item => item.id === row.id)) { const at = commits.findIndex(item => item.time < row.time); commits.splice(at < 0 ? commits.length : at, 0, { ...row, path: file }); }
  // The lines of a commit that did not change them are those of the next older one that did.
  let lines = null;
  const older = [...commits].reverse().map(commit => {
    const found = changed.get(commit.id);
    if (found) { lines = found.block; return { ...commit, changed: true, block: found.block, before: found.before }; }
    const same = lines && { text: lines.text };
    return { ...commit, changed: false, block: same, before: same };
  });
  return [...rows, ...older.reverse()];
}

/** Where the lines of a row stand in the file of a commit. */
async function placeAt(git, { root, id, path: file, text, near = 0 }) {
  const content = await git(root, ['show', `${id}:${file}`]).then(value => value, () => undefined);
  return content === undefined ? near : placeOf(content, text, near);
}

module.exports = { ROW_LIMIT, parseLineLog, parseFileLog, placeOf, selectionHistory, placeAt };
