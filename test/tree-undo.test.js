'use strict';

// Ctrl+Z of the Project tree and the Files tree (desktop/workbench/rocketbrainTreeUndo.ts): what was done to files goes back, never the text beside.
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

function load() {
  const module_ = { exports: {} }, added = {}, command = name => ({ addImplementation: (priority, id, run) => { added[name] = { priority, id, run }; } });
  const code = require('esbuild').buildSync({ entryPoints: [path.join(__dirname, '../desktop/workbench/rocketbrainTreeUndo.ts')], bundle: true, write: false, format: 'cjs', platform: 'node',
    external: ['../../editor/*', '../../platform/*', '../contrib/*', '../services/*'] }).outputFiles[0].text;
  const parts = { 'editorExtensions.js': { UndoCommand: command('undo'), RedoCommand: command('redo') }, 'undoRedo.js': { IUndoRedoService: 'steps' }, 'explorerService.js': { UNDO_REDO_SOURCE: 'files' }, 'viewsService.js': { IViewsService: 'views' } };
  new Function('module', 'exports', 'require', code)(module_, module_.exports, name => parts[name.split('/').at(-1)]);
  return added;
}

test('a tree of files takes back what was done to files and nothing else', () => {
  const { undo, redo } = load(), asked = [];
  const press = (command, view, has) => command.run({ get: name => name === 'views' ? { getFocusedView: () => view && { id: view } } :
    { canUndo: () => has, canRedo: () => has, undo: source => { asked.push(['undo', source]); }, redo: source => { asked.push(['redo', source]); } } });
  assert.deepEqual([press(undo, 'rocketbrain.project', true), press(redo, 'rocketbrain.project', true), press(undo, 'rocketbrain.dbFiles', true)], [true, true, true]);
  assert.deepEqual(asked.splice(0), [['undo', 'files'], ['redo', 'files'], ['undo', 'files']]);
  // Without such a step the key ends there: the editor beside keeps its text.
  assert.deepEqual([press(undo, 'rocketbrain.project', false), press(redo, 'rocketbrain.dbFiles', false), asked.length], [true, true, 0]);
  // Any other place goes on as before.
  assert.deepEqual([press(undo, 'rocketbrain.databases', true), press(undo, undefined, true), press(redo, 'rocketbrain.services', true), asked.length], [false, false, false, 0]);
});

test('the fields that text is typed in come first, the Explorer of Code OSS and the last editor after it', () => {
  const { undo, redo } = load();
  for (const { priority, id } of [undo, redo]) { assert.equal(id, 'rocketbrain-tree'); assert.ok(priority > 110 && priority < 1000, String(priority)); }
});
