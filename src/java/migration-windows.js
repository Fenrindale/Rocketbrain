'use strict';

// Refactor > Migrate Packages and Classes: its windows, the files it reads and the maps of one's own
// (docs/desktop-03270-types.md). The names themselves are changed by package-migration.js.

const path = require('node:path');
const { changed } = require('./class-members');
const { BUILTIN, isQualified, mayConcern, migrated, ownMaps } = require('./package-migration');
const { Hint } = require('./refactoring-flows');
const { pointAt } = require('./usage-target');

const MIGRATE = 'rocketbrain.java.migratePackages', NEW_MAP = 'rocketbrain.java.newMigrationMap', SETTING = 'java.migrationMaps', WINDOW = 'rocketbrain.desktop.migration.';
const OUTSIDE = '**/{node_modules,target,build,out,bin,.git,.gradle}/**', MOST_FILES = 20000;

function createMigrationWindows(tools, shown, classes, { usages }) {
  const { vscode, execute, preview, read, write } = tools, { typesIn } = classes;
  const stored = () => ownMaps(vscode.workspace.getConfiguration('rocketbrain').get(SETTING)), maps = () => [...BUILTIN, ...stored()];
  const save = list => vscode.workspace.getConfiguration('rocketbrain').update(SETTING, list.map(({ name, description, rules }) => ({ name, description, rules })), vscode.ConfigurationTarget.Global);

  /** The window of a map, filled with another one when there is one. old: the map that is edited. */
  async function edit(from, old) {
    const answer = await execute(`${WINDOW}map`, { title: old ? 'Edit Migration Map' : 'New Migration Map', ...from ? { map: from } : {}, maps: maps(), taken: maps().filter(item => item !== old && item.name !== old?.name).map(item => item.name) }); if (!answer) return undefined;
    const name = String(answer.name ?? '').trim(), rules = (answer.rules ?? []).filter(rule => isQualified(rule.from) && isQualified(rule.to)), map = { name, description: String(answer.description ?? '').trim(), rules };
    if (!name || maps().some(item => item.name === name && item.name !== old?.name)) throw new Hint('This name can\'t be used for a migration map.');
    const list = stored(); await save(old ? list.map(item => item.name === old.name ? map : item) : [...list, map]); return map;
  }
  async function run(name) {
    const map = maps().find(item => item.name === name); if (!map) throw new Hint('This migration map is no longer there.');
    const scopes = (await usages.scopes().catch(() => undefined) ?? [{ id: 'project', label: 'Project Files' }]).map(item => item.id === 'project' ? { ...item, label: 'Whole project' } : item);
    const answer = await execute(`${WINDOW}run`, { name: map.name, description: map.description, isOwn: map.isOwn === true, scopes }); if (!answer) return undefined;
    if (answer.action === 'copy') return edit(map);
    if (answer.action === 'edit' && map.isOwn) return edit(map, map);
    if (answer.action === 'remove' && map.isOwn) return save(stored().filter(item => item.name !== map.name));
    return migrate(map, answer.scope);
  }
  async function migrate(map, scope) {
    if (!vscode.workspace.isTrusted) throw new Hint('Trust this project before changing its code.');
    const uris = await vscode.workspace.findFiles('**/*.java', OUTSIDE, MOST_FILES), origin = vscode.window.activeTextEditor?.document.uri, isIn = scope && scope !== 'project' ? await usages.filesOf({ id: scope }, origin, uris) : () => true, files = [], folders = new Map();
    for (const uri of uris) {
      if (!isIn(uri)) continue; const before = await read(uri).catch(() => undefined); if (before === undefined || !mayConcern(before, map.rules)) continue;
      const folder = path.dirname(uri.fsPath); if (!folders.has(folder)) folders.set(folder, await typesIn(folder));
      const { edits, places } = migrated(before, map.rules, { siblings: folders.get(folder) }); if (edits.length) files.push({ uri, before, edits, after: changed(before, edits), places });
    }
    if (!files.length) { void vscode.window.showInformationMessage(`Nothing in ${!scope || scope === 'project' ? 'the project' : 'this scope'} uses the names of '${map.name}'.`); return undefined; }
    const places = files.flatMap(file => file.places.map(item => ({ uri: file.uri, range: { start: pointAt(file.before, item.start), end: pointAt(file.before, item.end) } })));
    return preview({ caption: 'Packages and classes to migrate', name: map.name, icon: 'symbol-package', heading: 'Names to be changed', places: await shown(places, 'type') }, left => write({ files, resources: [] }, { left, label: 'Migrate Packages and Classes' }));
  }
  const begin = tools.command('migrate', run), create = tools.command('migrationMap', () => edit());
  const registrations = [vscode.commands.registerCommand(MIGRATE, name => begin(name)), vscode.commands.registerCommand(NEW_MAP, () => create())];
  return { dispose() { for (const item of registrations) item.dispose(); } };
}

module.exports = { MIGRATE, NEW_MAP, createMigrationWindows };
