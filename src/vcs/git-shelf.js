'use strict';

// The shelf of IntelliJ IDEA 2026.3 for a Git repository (docs/desktop-03800-git-shelf.md): changes taken out of the working tree
// and kept apart as a patch with a message, to be brought back later. A shelf lives in the repository's Git folder, in
// rocketbrain-shelf/<id>: shelf.json, the patch against the commit it was made on, and the files as they were, for the diffs.
const fs = require('node:fs/promises');
const path = require('node:path');

const FOLDER = 'rocketbrain-shelf', WAITING = 'waiting.json', SHELF_LIMIT = 500;
const unique = list => [...new Set(list)];
const namesOf = files => unique(files.flatMap(file => file.previous ? [file.previous, file.path] : [file.path]));
const newId = now => `${now.toString(36)}-${Math.floor(Math.random() * 36 ** 6).toString(36)}`;
const safeId = id => typeof id === 'string' && /^[0-9a-z]+-[0-9a-z]+$/.test(id);

// git: (args, options) => Promise<{ out }> for what changes the repository; root: the folder of the repository.
async function folderOf(git, root) {
  const { out } = await git(['rev-parse', '--git-path', FOLDER], { quiet: true });
  return path.resolve(root, out.trim());
}
async function readShelf(folder, id) {
  if (!safeId(id)) throw Error('Select a shelf.');
  const meta = JSON.parse(await fs.readFile(path.join(folder, id, 'shelf.json'), 'utf8').catch(() => { throw Error('The shelf is not there any more.'); }));
  if (meta?.id !== id || !Array.isArray(meta.files)) throw Error('The shelf could not be read.');
  return meta;
}
const writeShelf = (folder, meta) => fs.writeFile(path.join(folder, meta.id, 'shelf.json'), JSON.stringify(meta, null, 1));

// Some files of a shelf in a shelf of their own with the same message, because they went back or were deleted. The first one keeps the others and its time.
async function splitShelf(folder, meta, chosen, state) {
  const { date } = state, id = newId(date), place = path.join(folder, id), from = path.join(folder, meta.id);
  await fs.mkdir(path.join(place, 'after'), { recursive: true });
  try {
    await fs.copyFile(path.join(from, 'changes.patch'), path.join(place, 'changes.patch'));
    for (const { after } of chosen) if (after !== null && after !== undefined) await fs.copyFile(path.join(from, 'after', after), path.join(place, 'after', after));
    await writeShelf(folder, { ...meta, id, files: chosen, part: true, ...state });
    await writeShelf(folder, { ...meta, files: meta.files.filter(file => !chosen.includes(file)), part: true });
  } catch (error) { await fs.rm(place, { recursive: true, force: true }); throw error; }
  return id;
}

// The shelves, newest first. recycled: all of its files went back and left the shelf (Already Unshelved). deleted: it waits in Recently Deleted.
async function list(git, root) {
  const folder = await folderOf(git, root), shelves = [];
  for (const name of (await fs.readdir(folder).catch(() => [])).filter(safeId).slice(0, SHELF_LIMIT)) {
    const meta = await readShelf(folder, name).catch(() => null);
    if (meta) shelves.push({ id: meta.id, message: meta.message, date: meta.date, files: meta.files.map(({ status, path: file, previous }) => ({ status, path: file, ...previous ? { previous } : {} })), recycled: !!meta.recycled, deleted: !!meta.deleted });
  }
  return shelves.sort((a, b) => b.date - a.date);
}

// Shelve Changes: the patch of the chosen changes against HEAD and copies of the files, then the files as HEAD has them.
async function shelve(git, root, { files, message, now = Date.now() }) {
  if (!Array.isArray(files) || !files.length) throw Error('Select the changes to shelve.');
  const text = String(message ?? '').trim(); if (!text) throw Error('Specify the name of the shelf.');
  const base = (await git(['rev-parse', '-q', '--verify', 'HEAD^{commit}'], { allow: [1, 128], quiet: true })).out.trim();
  if (!base) throw Error('Shelve needs a commit to start from.');
  const folder = await folderOf(git, root), id = newId(now), place = path.join(folder, id), names = namesOf(files);
  await fs.mkdir(path.join(place, 'after'), { recursive: true });
  try {
    // The patch goes straight to its file, so the bytes of the files stay as they are.
    await git(['diff', '--binary', '--find-renames', '--no-ext-diff', '--no-color', `--output=${path.join(place, 'changes.patch')}`, base, '--', ...names], { quiet: true });
    if (!(await fs.stat(path.join(place, 'changes.patch'))).size) throw Error('There is nothing to shelve.');
    const kept = [];
    for (const [index, file] of files.entries()) {
      const copy = file.status === 'D' ? null : String(index);
      if (copy) await fs.copyFile(path.join(root, ...file.path.split('/')), path.join(place, 'after', copy));
      kept.push({ status: file.status, path: file.path, ...file.previous ? { previous: file.previous } : {}, after: copy });
    }
    await writeShelf(folder, { id, message: text, date: now, base, files: kept, recycled: false });
  } catch (error) { await fs.rm(place, { recursive: true, force: true }); throw error; }
  // Then the working tree loses the changes: what HEAD has comes back and a file HEAD does not have goes away.
  await git(['reset', '-q', base, '--', ...names]);
  const known = unique(files.filter(file => file.status !== 'A').map(file => file.previous ?? file.path));
  if (known.length) await git(['checkout', base, '--', ...known]);
  for (const file of files.filter(item => item.status === 'A' || item.previous)) await fs.rm(path.join(root, ...file.path.split('/')), { force: true });
  return { id, count: files.length };
}

// Unshelve: the patch of the chosen files goes on the working tree; a file the shelf added is added to Git again. With remove, the
// files brought back leave the shelf for one that is recycled; when all of them do, the shelf itself is. A deleted shelf stays where it is.
async function unshelve(git, root, { id, paths, remove = false, now = Date.now() }) {
  const folder = await folderOf(git, root), meta = await readShelf(folder, id);
  const chosen = meta.files.filter(file => !Array.isArray(paths) || paths.includes(file.path));
  if (!chosen.length) throw Error('Select the changes to unshelve.');
  const include = namesOf(chosen).map(name => `--include=${name.replace(/([*?[\\])/g, '\\$1')}`), patch = path.join(folder, id, 'changes.patch');
  const plain = await git(['apply', '--binary', '--whitespace=nowarn', ...include, patch], { allow: [1] });
  if (plain.code) {
    // What changed since the shelf was made: Git merges it with the help of the files the patch was made from. Conflicts stay
    // marked in the files, and the shelf keeps all of its files.
    const merged = await git(['apply', '--3way', '--whitespace=nowarn', ...include, patch], { allow: [1] });
    if (merged.code) throw Error(`The shelf could not be brought back without conflicts.\n${(merged.err || merged.out).trim()}`);
    const back = namesOf(chosen.filter(file => file.status !== 'A'));
    if (back.length) await git(['reset', '-q', '--', ...back], { allow: [1] });
  }
  const added = namesOf(chosen.filter(file => file.status === 'A' || file.previous));
  if (added.length) await git(['add', '--', ...added]);
  if (remove && !meta.recycled && !meta.deleted) {
    if (chosen.length < meta.files.length) await splitShelf(folder, meta, chosen, { recycled: true, date: now }); else await writeShelf(folder, { ...meta, recycled: true, date: now });
  }
  return { count: chosen.length };
}

// Delete… of the Shelf tab: items are shelves, with paths only some of their files. They go to Recently Deleted, and what is there already goes for good. back is
// what Undo needs.
async function remove(git, root, { items, now = Date.now() }) {
  const folder = await folderOf(git, root), found = [], back = [];
  if (!Array.isArray(items) || !items.length) throw Error('Select a shelf.');
  for (const { id, paths } of items) {
    const meta = await readShelf(folder, id), chosen = meta.files.filter(file => !Array.isArray(paths) || paths.includes(file.path));
    if (!chosen.length) throw Error('Select the files to delete.');
    found.push({ meta, chosen, isWhole: chosen.length === meta.files.length });
  }
  for (const { meta, chosen, isWhole } of found) {
    if (meta.deleted) {
      if (isWhole) { await fs.rm(path.join(folder, meta.id), { recursive: true, force: true }); continue; }
      await writeShelf(folder, { ...meta, files: meta.files.filter(file => !chosen.includes(file)), part: true });
      for (const { after } of chosen) if (after !== null && after !== undefined) await fs.rm(path.join(folder, meta.id, 'after', after), { force: true });
    } else if (isWhole) { await writeShelf(folder, { ...meta, deleted: true, date: now }); back.push({ id: meta.id, date: meta.date }); }
    else back.push({ id: await splitShelf(folder, meta, chosen, { deleted: true, date: now }), date: meta.date, from: meta.id, order: meta.files.map(file => file.path) });
  }
  return { back };
}
// Undo of it: the shelves with the time they had. Files go back into the shelf they came from, while that is there.
async function takeBack(git, root, { back }) {
  const folder = await folderOf(git, root);
  for (const { id, date, from, order = [] } of Array.isArray(back) ? back : []) {
    const meta = await readShelf(folder, id).catch(() => undefined); if (!meta?.deleted) continue;
    const home = from === undefined ? undefined : await readShelf(folder, from).catch(() => undefined);
    if (home && !home.deleted && !home.recycled === !meta.recycled) {
      const files = [...home.files, ...meta.files].sort((a, b) => order.indexOf(a.path) - order.indexOf(b.path));
      await writeShelf(folder, { ...home, files }); await fs.rm(path.join(folder, id), { recursive: true, force: true });
    } else await writeShelf(folder, { ...meta, deleted: false, date: Number.isFinite(date) ? date : meta.date });
  }
}
// Restore: out of Recently Deleted, as the newest of the shelves.
async function restore(git, root, { ids, now = Date.now() }) {
  const folder = await folderOf(git, root), found = [];
  for (const id of Array.isArray(ids) ? ids : []) found.push(await readShelf(folder, id));
  if (!found.length || found.some(meta => !meta.deleted)) throw Error('Select a deleted shelf.');
  for (const meta of found) await writeShelf(folder, { ...meta, deleted: false, date: now });
}
async function rename(git, root, { id, message }) {
  const folder = await folderOf(git, root), meta = await readShelf(folder, id), text = String(message ?? '').trim();
  if (!text) throw Error('Specify the name of the shelf.');
  await writeShelf(folder, { ...meta, message: text });
}

// The shelves with the changes that were put aside for something Git does, with the changelist and the files of each: they come back when it has ended,
// also when that is after another start of the IDE.
async function waiting(git, root) {
  const found = await fs.readFile(path.join(await folderOf(git, root), WAITING), 'utf8').then(JSON.parse).catch(() => []);
  return (Array.isArray(found) ? found : []).filter(item => safeId(item?.id) && typeof item.list === 'string' && Array.isArray(item.paths));
}
async function setWaiting(git, root, items) {
  const folder = await folderOf(git, root), file = path.join(folder, WAITING);
  if (!items.length) { await fs.rm(file, { force: true }); return; }
  await fs.mkdir(folder, { recursive: true }); await fs.writeFile(file, JSON.stringify(items));
}

// A patch put on a commit in an index of its own, so that the working tree and the index of the repository stay as they are.
async function withIndex(git, folder, { base, patch, only = [], what }, work) {
  const index = path.join(folder, `index-${process.pid}-${Date.now().toString(36)}`), extra = { GIT_INDEX_FILE: index };
  await fs.mkdir(folder, { recursive: true });
  try {
    await git(['read-tree', base], { extra, quiet: true });
    const applied = await git(['apply', '--cached', '--binary', '--whitespace=nowarn', ...only, patch], { extra, allow: [1], quiet: true });
    if (applied.code) throw Error(`${what}\n${(applied.err || applied.out).trim()}`);
    return await work(extra);
  } finally { await fs.rm(index, { force: true }); }
}
const statusOf = out => {
  const parts = out.split('\0'), files = [];
  for (let at = 0; at < parts.length - 1;) {
    const code = parts[at++]; if (!code) continue;
    if (code[0] === 'R' || code[0] === 'C') { const previous = parts[at++], file = parts[at++]; files.push(code[0] === 'R' ? { status: 'R', path: file, previous } : { status: 'A', path: file }); }
    else files.push({ status: code[0] === 'T' ? 'M' : code[0], path: parts[at++] });
  }
  return files;
};

// Import to Shelf of Apply Patch and Import Patches… of the Shelf tab: a shelf made from a patch file without touching the working
// tree. The patch has to fit HEAD; the shelf keeps the files as the patch makes them, for its diffs.
async function importPatch(git, root, { file, paths, message, now = Date.now() }) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) throw Error('Choose the patch file.');
  const text = String(message ?? '').trim() || path.basename(file).replace(/\.[^.]*$/, '') || 'Patch';
  const base = (await git(['rev-parse', '-q', '--verify', 'HEAD^{commit}'], { allow: [1, 128], quiet: true })).out.trim();
  if (!base) throw Error('Import to Shelf needs a commit to start from.');
  const folder = await folderOf(git, root), id = newId(now), place = path.join(folder, id);
  const only = Array.isArray(paths) ? paths.map(name => `--include=${name.replace(/([*?[\\])/g, '\\$1')}`) : [];
  await fs.mkdir(path.join(place, 'after'), { recursive: true });
  try {
    const files = await withIndex(git, folder, { base, patch: file, only, what: 'The patch does not fit HEAD, so it cannot go to a shelf.' }, async extra => {
      const found = statusOf((await git(['diff', '--cached', '--name-status', '-z', '--find-renames', '--no-ext-diff', base], { extra, quiet: true })).out);
      if (!found.length) throw Error('There is nothing in the patch to shelve.');
      await git(['diff', '--cached', '--binary', '--find-renames', '--no-ext-diff', '--no-color', `--output=${path.join(place, 'changes.patch')}`, base], { extra, quiet: true });
      const out = path.join(place, 'out'), kept = [];
      for (const [index, item] of found.entries()) {
        const copy = item.status === 'D' ? null : String(index);
        if (copy) {
          await git(['checkout-index', `--prefix=${out.replace(/\\/g, '/')}/`, '--', item.path], { extra, quiet: true });
          await fs.rename(path.join(out, ...item.path.split('/')), path.join(place, 'after', copy));
        }
        kept.push({ ...item, after: copy });
      }
      await fs.rm(out, { recursive: true, force: true });
      return kept;
    });
    await writeShelf(folder, { id, message: text, date: now, base, files, recycled: false });
    return { id, count: files.length };
  } catch (error) { await fs.rm(place, { recursive: true, force: true }); throw error; }
}

// Create Patch… of the Shelf tab: the patch of the shelf, or of some of its files, written to a file, turned around for Reverse
// patch. Without a file, the text for the clipboard.
async function shelfPatch(git, root, { id, paths, file, reverse = false, flags = () => [] }) {
  const folder = await folderOf(git, root), meta = await readShelf(folder, id), to = typeof file === 'string' ? file : undefined;
  if (to !== undefined && !path.isAbsolute(to)) throw Error('Enter the file of the patch.');
  const chosen = meta.files.filter(item => !Array.isArray(paths) || paths.includes(item.path));
  if (!chosen.length) throw Error('Select the changes to put in the patch.');
  const names = flags(chosen.map(item => item.path)), only = Array.isArray(paths) || meta.part ? namesOf(chosen).map(name => `--include=${name.replace(/([*?[\\])/g, '\\$1')}`) : [];
  return withIndex(git, folder, { base: meta.base, patch: path.join(folder, id, 'changes.patch'), only, what: 'The patch of the shelf could not be read.' }, async extra => {
    const { out } = await git(['diff', '--cached', '--binary', '--find-renames', '--no-ext-diff', '--no-color', ...reverse ? ['-R'] : [], ...names, ...to ? [`--output=${to}`] : [], meta.base], { extra, quiet: true });
    return to ? { file: to } : { text: out };
  });
}

// What a file of a shelf showed: the commit the shelf was made on and the copy of the file; Compare with Local puts the file beside it.
async function fileOf(git, root, { id, path: file }) {
  const folder = await folderOf(git, root), meta = await readShelf(folder, id), found = meta.files.find(item => item.path === file);
  if (!found) throw Error('The file is not on the shelf any more.');
  return { base: meta.base, status: found.status, path: found.path, previous: found.previous ?? null, after: found.after === null || found.after === undefined ? null : path.join(folder, id, 'after', found.after) };
}

// The patch of a shelf, or of some of its files: the parts of the stored patch for those files.
async function patchOf(git, root, { id, paths }) {
  const folder = await folderOf(git, root), meta = await readShelf(folder, id), text = await fs.readFile(path.join(folder, id, 'changes.patch'), 'utf8');
  // Files left this shelf, but its patch still has them.
  if (!Array.isArray(paths)) return meta.part ? (await shelfPatch(git, root, { id })).text : text;
  const wanted = new Set(namesOf(meta.files.filter(file => paths.includes(file.path))));
  return text.split(/(?=^diff --git )/m).filter(part => { const head = /^diff --git a\/(.+?) b\/(.+?)$/m.exec(part); return head && (wanted.has(head[1]) || wanted.has(head[2])); }).join('');
}

// Only the files kept for a shelf are read through the scheme of its diffs.
async function readKept(file) {
  const parts = path.resolve(file).split(path.sep);
  if (!parts.includes(FOLDER) || parts.at(-2) !== 'after') throw Error('This is not a file of a shelf.');
  return fs.readFile(file, 'utf8');
}

module.exports = { FOLDER, list, shelve, unshelve, remove, takeBack, restore, rename, importPatch, shelfPatch, fileOf, patchOf, readKept, namesOf, waiting, setWaiting };
