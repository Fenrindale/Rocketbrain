'use strict';

// The changelists of a Git repository as IntelliJ IDEA and DataGrip 2026.3 keep them (docs/desktop-04570-commit-changelists.md):
// every change Git knows belongs to one list, and one list is the active one, which takes the new changes. Git has no such lists, so
// they live in a file of the repository's Git folder. A repository that only ever had the list "Changes" has no file.
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const FILE = 'rocketbrain-changelists.json', FIRST = 'default', LIST_LIMIT = 200, NAME_LIMIT = 200, COMMENT_LIMIT = 10000;
const plain = () => ({ version: 1, active: FIRST, lists: [{ id: FIRST, name: 'Changes', comment: '', paths: [] }] });
const queues = new Map(), clocks = new Map();
const keyOf = root => path.resolve(root).toLowerCase();
// The changes are read from Git before they are settled into the lists, and files may be moved meanwhile. began gives the time a reading
// starts at; one that started before the last move or before a reading that is settled already changes nothing.
const clock = root => { const key = keyOf(root); if (!clocks.has(key)) clocks.set(key, { now: 0, settled: 0 }); return clocks.get(key); };
const began = root => ++clock(root).now;

// git: (args, options) => Promise<{ out }>; root: the folder of the repository.
async function fileOf(git, root) {
  const { out } = await git(['rev-parse', '--git-path', FILE], { quiet: true });
  return path.resolve(root, out.trim());
}
function checked(raw) {
  const lists = Array.isArray(raw?.lists) ? raw.lists.filter(list => typeof list?.id === 'string' && typeof list.name === 'string' && list.name.trim()).slice(0, LIST_LIMIT) : [];
  if (!lists.length) return plain();
  const seen = new Set(), ids = new Set(), kept = [];
  for (const list of lists) {
    if (ids.has(list.id)) continue; ids.add(list.id);
    const paths = (Array.isArray(list.paths) ? list.paths : []).filter(item => typeof item === 'string' && item && !seen.has(item));
    for (const item of paths) seen.add(item);
    kept.push({ id: list.id, name: list.name, comment: typeof list.comment === 'string' ? list.comment : '', paths });
  }
  return { version: 1, active: ids.has(raw.active) ? raw.active : kept[0].id, ...ids.has(raw.rest) ? { rest: raw.rest } : {}, lists: kept };
}
async function load(file) {
  const text = await fs.readFile(file, 'utf8').catch(error => { if (error.code === 'ENOENT') return undefined; throw error; });
  if (text === undefined) return plain();
  // A file that cannot be read stays beside the new one.
  try { return checked(JSON.parse(text)); } catch { await fs.copyFile(file, `${file}.damaged`); return plain(); }
}
// A list that stands alone has every change, so its files are not written down. When a second one is made, rest names the first until the
// changes are read again: they are its own, also when the new list is the active one.
const stored = state => state.lists.length > 1 ? state : { ...state, lists: state.lists.map(list => ({ ...list, paths: [] })) };
async function save(file, state) {
  const [first] = state.lists;
  if (state.lists.length === 1 && first.id === FIRST && first.name === 'Changes' && !first.comment) { await fs.rm(file, { force: true }); return; }
  const next = `${file}.${process.pid}.tmp`;
  await fs.writeFile(next, JSON.stringify(stored(state), null, 1)); await fs.rename(next, file);
}
// One change at a time for a repository: the window reads and writes the lists while the working tree changes.
function change(git, root, work) {
  const key = keyOf(root), run = (queues.get(key) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const file = await fileOf(git, root), state = await load(file), before = JSON.stringify(stored(state)), value = await work(state);
    if (JSON.stringify(stored(state)) !== before) await save(file, state);
    return value;
  });
  queues.set(key, run.catch(() => {}));
  return run;
}
const activeOf = state => state.lists.find(list => list.id === state.active) ?? state.lists[0];
const listOf = (state, id) => { const found = state.lists.find(list => list.id === id); if (!found) throw Error('The changelist is not there any more.'); return found; };
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
function named(state, name, own) {
  const text = String(name ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, NAME_LIMIT);
  if (!text) throw Error('Enter the name of the changelist.');
  if (state.lists.some(list => list !== own && same(list.name, text))) throw Error('A changelist with this name is already there.');
  return text;
}
const commented = text => String(text ?? '').slice(0, COMMENT_LIMIT);
// made: the id the window gave a new list it already shows (rocketbrainGitBranches.ts showMoved).
const madeId = (state, made) => typeof made === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(made) && !state.lists.some(list => list.id === made) ? made : randomUUID();
function add(state, { name, comment, active, made }) {
  if (state.lists.length >= LIST_LIMIT) throw Error('The project has too many changelists.');
  if (state.lists.length === 1) state.rest = state.lists[0].id;
  const list = { id: madeId(state, made), name: named(state, name), comment: commented(comment), paths: [] };
  state.lists.push(list); if (active === true) state.active = list.id;
  return list;
}
// Files that are gone leave their list; a file that changed since goes to the active one, and a renamed file stays in its list.
function settle(state, files) {
  const names = new Map(files.map(file => [file.path, file])), placed = new Set();
  const before = new Map(state.lists.flatMap(list => list.paths.map(item => [item, list])));
  for (const list of state.lists) list.paths = list.paths.filter(item => { if (!names.has(item) || placed.has(item)) return false; placed.add(item); return true; });
  place(state, files, placed, before); delete state.rest;
}
function place(state, files, placed = new Set(state.lists.flatMap(list => list.paths)), before = new Map()) {
  const rest = state.lists.find(list => list.id === state.rest) ?? activeOf(state);
  for (const file of files) if (!placed.has(file.path)) { (file.previous && before.get(file.previous) || rest).paths.push(file.path); placed.add(file.path); }
}
const shown = state => state.lists.map(({ id, name, comment, paths }) => ({ id, name, comment, active: id === activeOf(state).id, paths: [...paths] }))
  // The active list stands first and the others follow by name.
  .sort((a, b) => b.active - a.active || a.name.localeCompare(b.name));

// The lists with the changed files of each. files: every change Git knows, as { path, previous? }; at: when the reading of them began.
const read = (git, root, files, at = began(root)) => change(git, root, state => {
  const time = clock(root);
  if (at < time.settled) { const now = structuredClone(state); place(now, files); return shown(now); }
  settle(state, files); time.settled = at; return shown(state);
});
const create = (git, root, request) => change(git, root, state => ({ id: add(state, request).id }));
const edit = (git, root, { id, name, comment, active }) => change(git, root, state => {
  const list = listOf(state, id); if (name !== undefined) list.name = named(state, name, list); if (comment !== undefined) list.comment = commented(comment);
  if (active === true) state.active = list.id;
  return { id };
});
const activate = (git, root, { id }) => change(git, root, state => { state.active = listOf(state, id).id; return { id }; });
// A list goes away and its changes go to another one, the active one if none is given. The last list stays.
const remove = (git, root, { id, to }) => change(git, root, state => {
  const list = listOf(state, id); if (state.lists.length < 2) throw Error('The last changelist cannot be deleted.');
  const target = to === undefined ? activeOf(state) : listOf(state, to);
  if (target === list) throw Error('Select the changelist for its changes.');
  target.paths.push(...list.paths); state.lists = state.lists.filter(item => item !== list); if (state.active === id) state.active = target.id; if (state.rest === id) state.rest = target.id;
  return { id: target.id };
});
// The changes go to a list, or to a new one when the name is new; with active it becomes the active one.
const move = (git, root, { paths, id, name, comment, active, made }) => change(git, root, state => {
  if (!Array.isArray(paths)) throw Error('Select the changes to move.');
  const given = id !== undefined ? listOf(state, id) : state.lists.find(list => same(list.name, String(name ?? ''))), target = given ?? add(state, { name, comment, made });
  if (given && comment !== undefined) given.comment = commented(comment);
  const wanted = new Set(paths.filter(item => typeof item === 'string' && item));
  for (const list of state.lists) if (list !== target) list.paths = list.paths.filter(item => !wanted.has(item));
  for (const item of wanted) if (!target.paths.includes(item)) target.paths.push(item);
  if (active === true) state.active = target.id;
  clock(root).settled = began(root);
  return { id: target.id };
});

module.exports = { FILE, FIRST, began, read, create, edit, activate, remove, move };
