'use strict';

// Git > Patch of IntelliJ IDEA 2026.3 and DataGrip 2026.3 (docs/desktop-03810-git-patch.md): Create Patch from Local Changes writes
// the patch of the chosen changes against HEAD, and Apply Patch puts a patch file on the working tree.
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const PATCH_BYTES = 64 * 1024 * 1024, PATCH_FILES = 5000;
const unique = list => [...new Set(list)];
const namesOf = files => unique(files.flatMap(file => file.previous ? [file.previous, file.path] : [file.path]));
const include = names => names.map(name => `--include=${name.replace(/([*?[\\])/g, '\\$1')}`);

// The files a patch changes, in the order it has them: the headers of Git (diff --git, new and deleted file mode, rename) and the
// --- and +++ lines of a plain unified diff. The lines of a hunk are counted, so a line of the text that starts like a header is
// not taken for one. hunk is told the lines of each hunk by their numbers, and the path the file had.
function patchFiles(text, hunk = () => {}) {
  const lines = String(text).split('\n'), files = [];
  const name = raw => {
    let value = raw.replace(/\r$/, ''); const tab = value.indexOf('\t'); if (tab >= 0) value = value.slice(0, tab); value = value.trim();
    if (value.startsWith('"')) { try { value = JSON.parse(value); } catch { /* the name as written */ } }
    return value === '/dev/null' ? null : value.replace(/^[^/]*\//, '');
  };
  let file = null;
  for (let index = 0; index < lines.length && files.length <= PATCH_FILES; index++) {
    const line = lines[index].replace(/\r$/, '');
    let match = /^diff --git "?a\/(.+?)"? "?b\/(.+?)"?$/.exec(line);
    if (match) { file = { status: 'M', path: match[2], previous: match[1], open: true }; files.push(file); continue; }
    if (line.startsWith('--- ') && (lines[index + 1] ?? '').startsWith('+++ ')) {
      const before = name(line.slice(4)), after = name(lines[index + 1].slice(4)); index++;
      if (!file?.open) { file = { status: 'M', path: after ?? before, previous: before ?? after, open: true }; files.push(file); }
      if (before === null) file.status = 'A'; else if (after === null) file.status = 'D';
      file.path = after ?? before ?? file.path; file.previous = before ?? file.previous; file.open = false;
      continue;
    }
    match = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(line);
    if (file && match) {
      let before = match[1] === undefined ? 1 : Number(match[1]), after = match[2] === undefined ? 1 : Number(match[2]); const first = index + 1;
      while ((before > 0 || after > 0) && index + 1 < lines.length) {
        const next = lines[++index];
        if (next.startsWith('\\')) continue;
        if (next[0] === '-') before--; else if (next[0] === '+') after--; else { before--; after--; }
      }
      hunk(first, index, file.status === 'A' ? null : file.previous); file.open = false; continue;
    }
    if (!file?.open) continue;
    if (line === 'GIT binary patch' || line.startsWith('Binary files ')) file.open = false;
    else if (line.startsWith('new file mode')) file.status = 'A';
    else if (line.startsWith('deleted file mode')) file.status = 'D';
    else if ((match = /^rename from (.+)$/.exec(line))) file.previous = match[1];
    else if ((match = /^rename to (.+)$/.exec(line))) file.path = match[1];
  }
  const seen = new Set();
  return files.filter(item => item.path && !seen.has(item.path) && seen.add(item.path)).slice(0, PATCH_FILES).map(({ status, path: file, previous }) => {
    const renamed = status === 'M' && previous && previous !== file;
    return { status: renamed ? 'R' : status, path: file, ...renamed ? { previous } : {} };
  });
}

// The subject of a patch made by git format-patch, for the Comment of Apply Patch.
const patchComment = text => (/^Subject: (?:\[[^\]]*\] *)?(.*)$/m.exec(String(text).slice(0, 64 * 1024))?.[1] ?? '').trim();

// Apply Patch from Clipboard…: a program the text went through may have turned the ends of its lines. The lines of a file get the
// ends the file has, unless it has both kinds, and the headers and a new file get plain ones. The text ends with a line end.
async function clipboardPatch(text, root) {
  const lines = String(text).replace(/\r\n/g, '\n').replace(/\n*$/, '\n').split('\n'), given = String(text).split('\n'), hunks = [], ends = new Map();
  if (!patchFiles(lines.join('\n'), (from, to, name) => hunks.push([from, to, name])).length) throw Error('The clipboard holds no patch.');
  for (const [from, to, name] of hunks) {
    if (!name) continue;
    const known = path.resolve(root, ...name.split('/'));
    if (!ends.has(known)) ends.set(known, await fs.readFile(known, 'latin1').then(own => { const all = own.split('\n').length - 1, long = own.split('\r\n').length - 1; return !all || long && long < all ? 'given' : long ? 'long' : 'short'; }, () => 'given'));
    const end = ends.get(known);
    for (let at = from; at <= to; at++) if (!lines[at].startsWith('\\') && (end === 'long' || end === 'given' && given[at]?.endsWith('\r'))) lines[at] += '\r';
  }
  return lines.join('\n');
}

async function readPatch(file) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) throw Error('Choose the patch file.');
  const stat = await fs.stat(file).catch(() => { throw Error(`The patch file ${file} is not there.`); });
  if (!stat.isFile()) throw Error('Choose a patch file.');
  if (stat.size > PATCH_BYTES) throw Error('The patch file is too large.');
  const text = await fs.readFile(file, 'utf8'), files = patchFiles(text);
  if (!files.length) throw Error('The file holds no patch.');
  return { file, files, comment: patchComment(text) };
}

// git: (args, options) => Promise<{ out, err, code }> run in the folder of the repository.
async function head(git, what) {
  const base = (await git(['rev-parse', '-q', '--verify', 'HEAD^{commit}'], { allow: [1, 128], quiet: true })).out.trim();
  if (!base) throw Error(`${what} needs a commit to start from.`);
  return base;
}

// Create Patch from Local Changes: the patch of the chosen changes against HEAD, written straight to the file (so the bytes of the
// files stay as they are) or given back as text for the clipboard. Reverse patch turns it around.
async function localPatch(git, { files, file, reverse = false }) {
  if (!Array.isArray(files) || !files.length) throw Error('Select the changes to put in the patch.');
  const base = await head(git, 'Create Patch'), to = typeof file === 'string' ? file : undefined;
  if (to !== undefined && !path.isAbsolute(to)) throw Error('Enter the file of the patch.');
  const args = ['diff', '--binary', '--find-renames', '--no-ext-diff', '--no-color', ...reverse ? ['-R'] : [], ...to ? [`--output=${to}`] : [], base, '--', ...namesOf(files)];
  const { out } = await git(args, { quiet: true });
  if (to) {
    if (!(await fs.stat(to)).size) { await fs.rm(to, { force: true }); throw Error('There is nothing to put in the patch.'); }
    return { file: to };
  }
  if (!out) throw Error('There is nothing to put in the patch.');
  return { text: out };
}

// Apply Patch: the chosen files of the patch go on the working tree. When the files changed since the patch was made, Git merges
// with the help of the files the patch names; conflicts stay marked in the files. The index stays as it was, so a file the patch
// adds is not added to Git. A folder without Git (plain) takes the patch only as it is.
async function applyPatch(git, { file, paths, plain: alone = false }) {
  const { files } = await readPatch(file);
  const chosen = files.filter(item => !Array.isArray(paths) || paths.includes(item.path));
  if (!chosen.length) throw Error('Select the changes to apply.');
  const only = Array.isArray(paths) ? include(namesOf(chosen)) : [];
  const plain = await git(['apply', '--binary', '--whitespace=nowarn', ...only, file], { allow: [1] });
  if (plain.code && alone) throw Error(`The patch does not fit the files as they are.\n${(plain.err || plain.out).trim()}`);
  if (plain.code) {
    const merged = await git(['apply', '--3way', '--whitespace=nowarn', ...only, file], { allow: [1] });
    if (merged.code) throw Error(`The patch could not be applied without conflicts.\n${(merged.err || merged.out).trim()}`);
    await git(['reset', '-q', '--', ...namesOf(chosen)], { allow: [1] });
  }
  return { count: chosen.length };
}

// Show Difference of Apply Patch: the file as it is with the patch of that file applied, in a folder of its own outside any
// repository. Text files only. run: (folder, args, options) => Promise<{ out, err, code }>.
async function patchedText(run, { root, file, path: name }) {
  const { files } = await readPatch(file), found = files.find(item => item.path === name);
  if (!found) throw Error('The file is not in the patch.');
  const place = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-patch-'));
  try {
    const source = found.previous ?? found.path, from = path.join(root, ...source.split('/'));
    if (found.status !== 'A') {
      await fs.mkdir(path.dirname(path.join(place, ...source.split('/'))), { recursive: true });
      await fs.copyFile(from, path.join(place, ...source.split('/'))).catch(() => { throw Error(`${source} is not in the working tree.`); });
    }
    const applied = await run(place, ['apply', '--binary', '--whitespace=nowarn', ...include(namesOf([found])), file], { allow: [1], extra: { GIT_CEILING_DIRECTORIES: path.dirname(place) } });
    if (applied.code) throw Error(`The patch does not fit ${found.path} as it is.\n${(applied.err || applied.out).trim()}`);
    if (found.status === 'D') return { before: from, text: null };
    const bytes = await fs.readFile(path.join(place, ...found.path.split('/')));
    if (bytes.includes(0)) throw Error('Show Difference compares text files only.');
    return { before: found.status === 'A' ? null : from, text: bytes.toString('utf8') };
  } finally { await fs.rm(place, { recursive: true, force: true }); }
}

module.exports = { patchFiles, patchComment, clipboardPatch, readPatch, localPatch, applyPatch, patchedText, namesOf, include, head };
