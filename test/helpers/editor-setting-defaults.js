'use strict';

// The settings that rocketbrainEditorSettings.ts declares, with their defaults, and its rules that need no editor: the workbench knows the
// settings only once that module runs.

const fs = require('node:fs');
const path = require('node:path');
const { transformSync } = require('esbuild');

const kept = new Map();
/** A module of the workbench. Of Code OSS nothing is there: without a registry of editor parts the module only offers its pieces. */
function load(name) {
  if (!name.startsWith('./')) return {};
  if (!kept.has(name)) {
    const made = { exports: {} }, source = fs.readFileSync(path.join(__dirname, '..', '..', 'desktop', 'workbench', name.slice(2).replace(/\.js$/u, '.ts')), 'utf8');
    kept.set(name, made); Function('module', 'exports', 'require', transformSync(source, { loader: 'ts', format: 'cjs', target: 'es2022' }).code)(made, made.exports, load);
  }
  return kept.get(name).exports;
}
const { editorSettingNodes, isWrappedFile, markupElements, scopeStart } = load('./rocketbrainEditorSettings.js');

module.exports = { editorSettingNodes, isWrappedFile, markupElements, scopeStart, editorSettingDefaults: () => Object.entries(editorSettingNodes).map(([key, node]) => [key, node.default]) };
