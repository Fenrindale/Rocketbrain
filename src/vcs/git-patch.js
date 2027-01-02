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
const slashes = file => file.split(path.sep).join('/'), isOut = file => file === '..' || file.startsWith('..' + path.sep) || path.isAbsolute(file);

/**
 * How the names in a patch start for a base path: a folder of the repository gives names below it, and one above the repository names with the
 * folders between them in front. files: the paths that go in, all of which have to be below the base path.
 */
function basePath(root, base, files = []) {
  if (typeof base !== 'string' || !base.trim()) return [];
  if (!path.isAbsolute(base.trim())) throw Error('Enter the whole path of the base path.');
  const folder = path.resolve(base.trim()), inside = path.relative(root, folder), above = path.relative(folder, root); if (!inside) return [];
  if (!isOut(above)) return [`--src-prefix=a/${slashes(above)}/`, `--dst-prefix=b/${slashes(above)}/`];
  if (isOut(inside)) throw Error('The base path has to be a folder of the repository, or one that holds the repository.');
  const start = slashes(inside) + '/', lost = files.filter(file => !file.toLowerCase().startsWith(start.toLowerCase()));
  if (lost.length) throw Error(`${lost.length === 1 ? lost[0] + ' is' : `${lost.length} files are`} not below the base path ${start}`);
  return [`--relative=${start}`];
}

/**
 * Where a file of a patch goes: strip takes so many folders away from the front of its name, and base is the folder of the repository that the
 * rest is counted from.
 */
function placeOf(name, { strip = 0, base = '' } = {}) { const rest = name.split('/').slice(strip).join('/'); return base && rest ? `${base}/${rest}` : rest; }
function checkPlaces(places = []) {
  if (!Array.isArray(places)) throw Error('The places of the files are not valid.');
  return new Map(places.map(({ path: name, strip = 0, base = '' }) => {
    if (typeof name !== 'string' || !Number.isInteger(strip) || strip < 0 || strip >= name.split('/').length || typeof base !== 'string' || base && (path.isAbsolute(base) || base.split('/').some(part => !part || part === '..' || part === '.'))) throw Error('The places of the files are not valid.');
    return [name, { strip, base }];
  }));
}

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
// flags: basePath. between: two commits to compare in place of HEAD and the working tree, the second one null for the working tree.
async function localPatch(git, { files, file, reverse = false, flags = [], between }) {
  if (!Array.isArray(files) || !files.length) throw Error('Select the changes to put in the patch.');
  const sides = between ? between.filter(Boolean) : [await head(git, 'Create Patch')], to = typeof file === 'string' ? file : undefined;
  if (to !== undefined && !path.isAbsolute(to)) throw Error('Enter the file of the patch.');
  const args = ['diff', '--binary', '--find-renames', '--no-ext-diff', '--no-color', ...reverse ? ['-R'] : [], ...flags, ...to ? [`--output=${to}`] : [], ...sides, '--', ...namesOf(files)];
  const { out } = await git(args, { quiet: true });
  if (to) {
    if (!(await fs.stat(to)).size) { await fs.rm(to, { force: true }); throw Error('There is nothing to put in the patch.'); }
    return { file: to };
  }
  if (!out) throw Error('There is nothing to put in the patch.');
  return { text: out };
}

// The files that a patch is about to change, kept as they are, with what the index says of them, so that all of it can be taken back.
async function keepFiles(git, root, names) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-patch-')), files = [];
  try {
    for (const [at, name] of names.entries()) {
      const copy = path.join(folder, String(at)), from = path.join(root, ...name.split('/')), found = await fs.lstat(from).catch(() => undefined);
      if (found && !found.isFile()) throw Error(`${name} is no file.`);
      if (found) await fs.copyFile(from, copy); files.push({ name, ...found ? { copy } : {} });
    }
    return { folder, files, entries: (await git(['--literal-pathspecs', 'ls-files', '-s', '-z', '--', ...names], { quiet: true })).out };
  } catch (error) { await fs.rm(folder, { recursive: true, force: true }); throw error; }
}
const dropKept = ({ folder }) => fs.rm(folder, { recursive: true, force: true });
// A file of the patch, with the one it was renamed from, and what the index had of some files.
const partOf = (kept, name) => [name, ...kept.renamed?.[name] ? [kept.renamed[name]] : []];
const entriesOf = (kept, names) => kept.entries.split('\0').filter(entry => entry && names.includes(entry.slice(entry.indexOf('\t') + 1))).map(entry => entry + '\0').join('');
/** Puts the files of keepFiles back, and what the index had of them. only: one file of the patch, while the others stay as the patch left them. */
async function putBack(git, root, kept, only) {
  const names = only ? partOf(kept, only) : kept.files.map(({ name }) => name);
  for (const { name, copy } of kept.files.filter(({ name }) => names.includes(name))) {
    const to = path.join(root, ...name.split('/'));
    if (copy) { await fs.mkdir(path.dirname(to), { recursive: true }); await fs.copyFile(copy, to); } else await fs.rm(to, { force: true });
  }
  await writeEntries(git, names, entriesOf(kept, names)); if (!only) await dropKept(kept);
}
/** The conflicts of a file are solved: the index says of it what it said before the patch, or has it as a new one. */
async function settleFile(git, kept, name) {
  const entries = entriesOf(kept, [name]); if (entries) await writeEntries(git, [name], entries); else await git(['--literal-pathspecs', 'add', '-f', '--', name]);
}
// What the index has of these files is replaced. entries: as git ls-files -s -z writes them.
async function writeEntries(git, names, entries) {
  await git(['update-index', '-z', '--index-info'], { quiet: true, input: names.map(name => `0 ${'0'.repeat(40)}\t${name}\0`).join('') + entries });
}

/**
 * Apply Patch: the chosen files of the patch go on the working tree, and the files it adds into the index too. places: where files go whose place is
 * another one (placeOf). When a file changed since the patch was made, Git merges with the help of the file that the patch names, and what does not
 * fit stays in conflict: those files are the answer then, with kept to take everything back (putBack). A folder without Git (plain) takes the patch
 * only as it is.
 */
async function applyPatch(git, { root, file, paths, places, plain: alone = false }) {
  const { files } = await readPatch(file), known = checkPlaces(places), whole = !Array.isArray(paths) && !known.size;
  const chosen = files.filter(item => !Array.isArray(paths) || paths.includes(item.path)).map(item => { const place = known.get(item.path); return { ...item, place, path: placeOf(item.path, place), ...item.previous ? { previous: placeOf(item.previous, place) } : {} }; });
  if (!chosen.length) throw Error('Select the changes to apply.');
  if (chosen.some(item => !item.path || item.previous === '')) throw Error('Nothing is left of the name of a file.');
  if (new Set(chosen.map(item => item.path)).size < chosen.length) throw Error('Two files of the patch would go to the same place.');
  // One call of Git takes the files of the same place.
  const groups = new Map(); for (const item of chosen) { const { strip = 0, base = '' } = item.place ?? {}, key = `${strip}/${base}`; if (!groups.has(key)) groups.set(key, { how: [...strip ? [`-p${strip + 1}`] : [], ...base ? [`--directory=${base}`] : []], items: [] }); groups.get(key).items.push(item); }
  const calls = [...groups.values()].map(({ how, items }) => [...how, ...whole ? [] : include(namesOf(items)), file]), names = namesOf(chosen), added = chosen.filter(item => ['A', 'R', 'C'].includes(item.status)).map(item => item.path);
  const add = async () => { if (!alone && added.length) await git(['--literal-pathspecs', 'add', '-f', '--', ...added]); };
  let refused; for (const call of calls) { refused = await git(['apply', '--check', '--binary', '--whitespace=nowarn', ...call], { allow: [1], quiet: true }); if (refused.code) break; }
  if (!refused.code) { for (const call of calls) await git(['apply', '--binary', '--whitespace=nowarn', ...call]); await add(); return { count: chosen.length, conflicts: [] }; }
  if (alone) throw Error(`The patch does not fit the files as they are.\n${(refused.err || refused.out).trim()}`);

  // Git merges only a file that stands in the index as it is on the disk, so an index of its own has the local changes too.
  const kept = await keepFiles(git, root, names), extra = { GIT_INDEX_FILE: path.join(kept.folder, 'index') };
  try {
    await fs.copyFile(path.resolve(root, (await git(['rev-parse', '--git-path', 'index'], { quiet: true })).out.trim()), extra.GIT_INDEX_FILE).catch(error => { if (error.code !== 'ENOENT') throw error; });
    const old = unique(kept.entries.split('\0').filter(Boolean).map(entry => entry.slice(entry.indexOf('\t') + 1))).filter(name => kept.files.some(item => item.name === name && item.copy));
    if (old.length) await git(['--literal-pathspecs', 'add', '-u', '--', ...old], { extra, quiet: true });
    for (const call of calls) {
      const merged = await git(['apply', '--3way', '--whitespace=nowarn', ...call], { allow: [1], extra });
      if (merged.code && !/^U /mu.test(merged.err + merged.out)) throw Error(`The patch could not be applied.\n${(merged.err || merged.out).trim()}`);
    }
    const unmerged = (await git(['--literal-pathspecs', 'ls-files', '-u', '-z', '--', ...names], { extra, quiet: true })).out, conflicts = unique(unmerged.split('\0').filter(Boolean).map(entry => entry.slice(entry.indexOf('\t') + 1)));
    if (conflicts.length) await writeEntries(git, conflicts, unmerged);
    added.splice(0, added.length, ...added.filter(name => !conflicts.includes(name))); await add();
    if (conflicts.length) return { count: chosen.length, conflicts, kept: { ...kept, renamed: Object.fromEntries(chosen.filter(item => item.previous).map(item => [item.path, item.previous])) } };
    await dropKept(kept); return { count: chosen.length, conflicts };
  } catch (error) { await putBack(git, root, kept).catch(() => {}); throw error; }
}

// Show Difference of Apply Patch: the file as it is with the patch of that file applied, in a folder of its own outside any
// repository. Text files only. run: (folder, args, options) => Promise<{ out, err, code }>.
async function patchedText(run, { root, file, path: name, place: at }) {
  const { files } = await readPatch(file), found = files.find(item => item.path === name), [own] = at ? checkPlaces([{ ...at, path: name }]).values() : [];
  if (!found) throw Error('The file is not in the patch.');
  const place = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-patch-'));
  try {
    const source = found.previous ?? found.path, from = path.join(root, ...placeOf(source, own).split('/'));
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

module.exports = { patchFiles, patchComment, clipboardPatch, readPatch, localPatch, applyPatch, patchedText, namesOf, include, head, basePath, placeOf, putBack, settleFile, dropKept };
