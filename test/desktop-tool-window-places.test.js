'use strict';

// The six places of tool windows (docs/desktop-05550-tool-window-places.md): desktop/workbench/rocketbrainToolWindowHalves.ts with a small
// model of the sides of Code OSS, each of which shows one view container at a time.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { workbenchBundle } = require('./helpers/code-oss-bundle');

const read = name => fs.readFileSync(path.join(__dirname, '../desktop', name), 'utf8');
let made; test.before(async () => { made = new Function(`${await workbenchBundle("export * from './rocketbrainToolWindowHalves';", 'made')}; return made;`)(); });

const extension = 'workbench.view.extension.', PROJECT = `${extension}rocketbrain`, COMMIT = `${extension}rocketbrain-git-commit`, BOOKMARKS = `${extension}rocketbrain-bookmarks`, RUN = `${extension}rocketbrain-java-run`, GIT = `${extension}rocketbrain-git-log`, JAVA = `${extension}rocketbrain-java-tools`, NOTES = `${extension}rocketbrain-db-notifications`, EXPLORER = 'workbench.view.explorer';
/** A window with sides, containers and views, and what the services of Code OSS do with them. */
function windowOf({ storage = new Map(), mode = 'java', saved } = {}) {
  const { createToolWindowHalves } = made; if (saved) storage.set('rocketbrain.workbench.toolWindowHalves', saved);
  const registered = { [PROJECT]: ['rocketbrain.project'], [COMMIT]: ['rocketbrain.gitCommit'], [BOOKMARKS]: ['rocketbrain.bookmarks.view'], [EXPLORER]: ['files', 'outline'], [RUN]: ['rocketbrain.java.runTool'], [GIT]: ['rocketbrain.gitLog'], terminal: ['terminal'], [JAVA]: ['analysis', 'projects'], [NOTES]: ['rocketbrain.db.notifications'] };
  const sides = { [PROJECT]: 'left', [COMMIT]: 'left', [BOOKMARKS]: 'left', [EXPLORER]: 'left', [RUN]: 'bottom', [GIT]: 'bottom', terminal: 'bottom', [JAVA]: 'left', [NOTES]: 'right' }, usual = { ...sides }, views = Object.fromEntries(Object.entries(registered).map(([id, own]) => [id, [...own]])), shown = {}, shares = {}, own = [];
  const w = { mode, storage, shown, views, sides, shares, containerOf: view => Object.keys(views).find(id => views[id].includes(view)) };
  const take = view => { const from = w.containerOf(view); views[from] = views[from].filter(one => one !== view); if (!registered[from] && !views[from].length) { delete views[from]; delete sides[from]; } if (shown[sides[from]] === from && !views[from]?.length) delete shown[sides[from]]; for (const side of Object.keys(shown)) if (!views[shown[side]]) delete shown[side]; };
  const halves = w.halves = createToolWindowHalves({
    storage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) }, mode: () => w.mode,
    tools: () => [{ id: PROJECT, kind: 'container' }, { id: 'outline', kind: 'view' }, { id: COMMIT, kind: 'container' }, { id: 'rocketbrain.bookmarks.view', kind: 'view' }, { id: RUN, kind: 'container' }, { id: GIT, kind: 'container' }, { id: 'terminal', kind: 'view' }, { id: JAVA, kind: 'container' }, { id: NOTES, kind: 'container' }],
    registered: id => registered[id] ?? [], active: id => views[id] ?? [], containerOf: w.containerOf, defaultContainerOf: view => Object.keys(registered).find(id => registered[id].includes(view)), sideOf: id => sides[id], usualSideOf: id => usual[id], shown: side => shown[side],
    join: (view, id) => { take(view); views[id].push(view); }, alone: (view, side) => { take(view); const id = `own-${own.push(view)}`; views[id] = [view]; sides[id] = side; }, moveContainer: (id, side) => { if (shown[sides[id]] === id) delete shown[sides[id]]; sides[id] = side; },
    share: id => shares[id], setShare: (id, share) => { shares[id] = share; }, open: view => w.view(view), isApart: id => w.apart === id
  });
  const show = (id, then) => { shown[sides[id]] = id; then?.(); };
  w.view = view => { const { then } = halves.opening('view', view); show(w.containerOf(view), then); };
  w.container = id => { const { view, then } = halves.opening('container', id); show(view ? w.containerOf(view) : id, then); };
  w.close = (kind, id) => { if (!halves.closing(kind, id)) { const container = kind === 'container' ? id : w.containerOf(id); if (shown[sides[container]] === container) delete shown[sides[container]]; } };
  w.hide = side => { delete shown[side]; };
  /** What a side shows: its windows from the first place to the second. */
  w.at = side => shown[side] ? [...views[shown[side]]] : [];
  return w;
}

test('a window of the second place stands beside the one of the first', () => {
  const w = windowOf(); w.container(PROJECT); assert.deepEqual(w.at('left'), ['rocketbrain.project']);
  w.view('outline'); assert.deepEqual(w.at('left'), ['rocketbrain.project', 'outline']); assert.equal(w.shares[PROJECT], 0.5); assert.deepEqual(w.halves.inside(PROJECT), { first: PROJECT, second: 'outline' }); assert.equal(w.halves.joined('outline'), PROJECT);
  // Asked again it stays as it is.
  w.view('outline'); w.container(PROJECT); assert.deepEqual(w.at('left'), ['rocketbrain.project', 'outline']);
  // Another one of the first place comes above it, and another one of the second place below.
  w.container(COMMIT); assert.deepEqual(w.at('left'), ['rocketbrain.gitCommit', 'outline']); assert.deepEqual(w.views[PROJECT], ['rocketbrain.project']);
  w.view('rocketbrain.bookmarks.view'); assert.deepEqual(w.at('left'), ['rocketbrain.gitCommit', 'rocketbrain.bookmarks.view']); assert.equal(w.sides[w.containerOf('outline')], 'left'); assert.notEqual(w.containerOf('outline'), EXPLORER);
});

test('a window that leaves the main one does not come along with the other one of its side', async () => {
  const w = windowOf(), id = 'rocketbrain.bookmarks.view'; w.container(PROJECT); w.view(id); assert.deepEqual(w.at('left'), ['rocketbrain.project', id]);
  // As it is taken: it opens alone, and then the side shows again what it did before.
  w.apart = id; w.close('view', id); await w.halves.openAlone(id, async () => w.view(id)); assert.deepEqual(w.at('left'), [id]); w.container(PROJECT); assert.deepEqual([w.at('left'), w.containerOf(id)], [['rocketbrain.project'], BOOKMARKS]);
  // Docked again it stands below the other one.
  w.apart = undefined; w.view(id); assert.deepEqual(w.at('left'), ['rocketbrain.project', id]);
});

test('closing one of the two leaves the other', () => {
  const w = windowOf(); w.container(PROJECT); w.view('outline'); w.close('view', 'outline'); assert.deepEqual(w.at('left'), ['rocketbrain.project']);
  w.view('outline'); w.close('container', PROJECT); assert.deepEqual(w.at('left'), ['outline'], 'it has the whole side'); assert.equal(w.halves.joined('outline'), undefined);
  w.container(PROJECT); assert.deepEqual(w.at('left'), ['rocketbrain.project', 'outline'], 'and gives half of it back');
  // One that closes alone hides the side, as before.
  w.close('container', PROJECT); w.close('view', 'outline'); assert.deepEqual(w.at('left'), []);
  // After the whole side was hidden a window opens without the one that was below it.
  w.container(PROJECT); w.view('outline'); w.hide('left'); w.container(PROJECT); assert.deepEqual(w.at('left'), ['rocketbrain.project']);
  w.view('outline'); w.hide('left'); w.view('outline'); assert.deepEqual(w.at('left'), ['outline']);
  w.container(PROJECT); w.hide('left'); w.container(COMMIT); assert.deepEqual(w.at('left'), ['rocketbrain.gitCommit']); w.container(PROJECT); assert.deepEqual(w.at('left'), ['rocketbrain.project'], 'the one of before is not there either');
});

test('Move to knows the six places', () => {
  const w = windowOf(); assert.deepEqual(['outline', PROJECT, RUN, NOTES, 'terminal'].map(w.halves.place), ['Left Bottom', 'Left Top', 'Bottom Left', 'Right Top', 'Bottom Left']);
  w.container(RUN); w.view('terminal'); assert.deepEqual(w.at('bottom'), ['terminal'], 'both in one place: one at a time');
  assert.equal(w.halves.move('terminal', 'Bottom Right'), false); assert.equal(w.halves.place('terminal'), 'Bottom Right'); w.container(RUN); assert.deepEqual(w.at('bottom'), ['rocketbrain.java.runTool', 'terminal']);
  w.container(GIT); assert.deepEqual(w.at('bottom'), ['rocketbrain.gitLog', 'terminal']);
  // To another side it goes with its container.
  assert.equal(w.halves.move('terminal', 'Right Top'), true); assert.deepEqual(w.at('bottom'), ['rocketbrain.gitLog']); w.view('terminal'); assert.deepEqual(w.at('right'), ['terminal']); assert.equal(w.containerOf('terminal'), 'terminal');
  w.halves.move(NOTES, 'Right Bottom'); w.container(NOTES); assert.deepEqual(w.at('right'), ['terminal', 'rocketbrain.db.notifications']); assert.equal(w.halves.viewOf(NOTES), 'rocketbrain.db.notifications');
  // A container whose view stands in another one opens there.
  assert.deepEqual(w.halves.opening('container', NOTES), { view: 'rocketbrain.db.notifications' });
  // The first one moves away: the second one is alone. The outline has no container that is its own.
  assert.equal(w.halves.move('terminal', 'Bottom Left'), true); assert.deepEqual(w.views[NOTES], ['rocketbrain.db.notifications']); assert.equal(w.halves.move('outline', 'Right Bottom'), true); assert.equal(w.halves.place('outline'), 'Right Bottom'); assert.equal(w.halves.move('nothing', 'Left Top'), false);
});

test('the usual layout brings every window back to its side, also one that stands in the container of another', () => {
  const w = windowOf(); w.halves.move('terminal', 'Left Bottom'); w.halves.move(COMMIT, 'Right Top'); w.halves.move(GIT, 'Right Bottom'); w.halves.move(JAVA, 'Bottom Right'); w.container(PROJECT); w.view('terminal'); w.container(COMMIT); w.container(GIT);
  assert.deepEqual([w.at('left'), w.at('right')], [['rocketbrain.project', 'terminal'], ['rocketbrain.gitCommit', 'rocketbrain.gitLog']]); w.halves.bringBack(); w.halves.reset();
  assert.deepEqual(['terminal', COMMIT, GIT, JAVA, 'rocketbrain.bookmarks.view'].map(w.halves.place), ['Bottom Left', 'Left Top', 'Bottom Left', 'Left Top', 'Left Bottom']); assert.deepEqual([w.views.terminal, w.views[GIT], w.at('left')], [['terminal'], ['rocketbrain.gitLog'], ['rocketbrain.project']]);
});

test('one with several views opens over the whole side, and others stand below it', () => {
  const w = windowOf(); w.container(PROJECT); w.halves.move(JAVA, 'Left Bottom'); w.container(JAVA); assert.deepEqual(w.at('left'), ['analysis', 'projects']); assert.equal(w.halves.viewOf(JAVA), undefined);
  w.halves.move(JAVA, 'Left Top'); w.view('outline'); assert.deepEqual(w.at('left'), ['analysis', 'projects', 'outline']); w.container(PROJECT); assert.deepEqual(w.at('left'), ['rocketbrain.project', 'outline']); w.container(JAVA); assert.deepEqual(w.at('left'), ['analysis', 'projects', 'outline']);
  w.close('container', JAVA); assert.deepEqual(w.at('left'), ['outline']);
});

test('what this window wrote comes back late and does not undo what came after it', () => {
  // The storage of a profile and a window as the patched service of the places has them (desktop/tool-window-places.cjs).
  let now = 0, stored = 'start'; const writes = made.createOwnWrites(() => now), service = { value: 'start', moved: [] };
  const store = value => { writes.wrote(value); stored = value; }, save = value => { service.value = value; store(value); };
  const comes = value => { stored = value; if (service.value === stored) return; if (writes.isLate(stored)) { store(service.value); return; } writes.forget(); service.value = stored; service.moved.push(stored); };
  save('Documentation below Files'); now = 900; save('Documentation alone'); now = 1900; comes('Documentation below Files'); assert.deepEqual([service.value, stored, service.moved], ['Documentation alone', 'Documentation alone', []]);
  // Back and forth: the storage must not end with the value in between.
  save('Documentation below Files'); now = 2400; comes('Documentation alone'); assert.equal(stored, 'Documentation below Files');
  // Another window counts, also with a value that this one had before it.
  comes('Files at the left'); comes('Documentation alone'); assert.deepEqual(service.moved, ['Files at the left', 'Documentation alone']);
  save('Structure below Files'); now = 3000; save('Files alone'); now = 20000; comes('Structure below Files'); assert.equal(service.value, 'Structure below Files');
  const source = fs.readFileSync(path.join(__dirname, '../desktop/tool-window-places.cjs'), 'utf8'); for (const part of ['this.ownWrites.wrote(value)', 'this.ownWrites.isLate(', 'this.ownWrites.forget()']) assert.ok(source.includes(part), part);
});

test('the places and the room of the two are kept for each product', () => {
  const w = windowOf(); w.halves.move(COMMIT, 'Left Bottom'); w.container(PROJECT); w.container(COMMIT); assert.deepEqual(w.at('left'), ['rocketbrain.project', 'rocketbrain.gitCommit']); w.shares[PROJECT] = 0.3; w.close('container', COMMIT); assert.deepEqual(w.at('left'), ['rocketbrain.project']);
  const again = windowOf({ storage: w.storage }); assert.equal(again.halves.isSecond(COMMIT), true); again.container(PROJECT); again.container(COMMIT); assert.equal(again.shares[PROJECT], 0.3);
  assert.equal(windowOf({ storage: w.storage, mode: 'database' }).halves.isSecond(COMMIT), false); assert.equal(windowOf({ mode: 'database' }).halves.isSecond(NOTES), true); assert.equal(windowOf().halves.isSecond(NOTES), false);
  const kept = again.halves.snapshot(); again.halves.reset(); assert.equal(again.halves.isSecond(COMMIT), false); again.halves.restore(kept); assert.equal(again.halves.isSecond(COMMIT), true); again.halves.restore(undefined); assert.equal(again.halves.isSecond(COMMIT), true);
  for (const saved of ['', 'x', 'null', '[]', '{"java":3}', '{"java":{"second":{"outline":"no"},"shares":{"left":7}}}']) { const other = windowOf({ saved }); assert.equal(other.halves.isSecond('outline'), true, saved); other.container(PROJECT); other.view('outline'); assert.equal(other.shares[PROJECT], 0.5); }
});
