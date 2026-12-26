'use strict';

const fs = require('node:fs');
const path = require('node:path');
const M = require('./workbench-model');
const { hearDisk } = require('../disk-events');
const { onDidChangeModel } = require('../project-model-changes');

// Sync Changes: tells that a build file says something else than what the projects were last loaded from, and loads them again
// (docs/desktop-05010-sync-changes.md). A change counts while it is typed. It is gone when the text is as it was, and blanks and comments
// are no change.

// The names below the folder of a project whose text decides what its tool loads.
const WATCHED = Object.freeze({
  maven: Object.freeze(['pom.xml']),
  gradle: Object.freeze(['build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts', 'gradle.properties',
    'gradle/libs.versions.toml', 'gradle/wrapper/gradle-wrapper.properties'])
});
const TITLES = Object.freeze({ maven: 'Maven', gradle: 'Gradle' });
const KEY = 'rocketbrain.java.syncChanges', HIDE = 'rocketbrain.java.hideSyncChanges';
const SCRIPT = /"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|\n|[\w$]+|[^\s\w$]/gu;

/** What a build file says, without its comments and its blanks. Two texts that say the same give the same answer. */
function meaningOf(name, text) {
  if (/\.xml$/iu.test(name)) return (text.replace(/<!--[\s\S]*?(?:-->|$)/gu, ' ').match(/[<>]|[^\s<>]+/gu) ?? []).join('\0');
  if (/\.(?:properties|toml)$/iu.test(name)) {
    return text.split(/\r?\n/u).map(line => line.trim()).filter(line => line && !/^[#!]/u.test(line)).join('\n');
  }
  const said = [];
  for (const [part] of text.replaceAll('\r\n', '\n').matchAll(SCRIPT)) {
    if (part.startsWith('//') || part.startsWith('/*')) continue;
    // The end of a line ends a statement, however many empty lines follow.
    if (part === '\n' ? said.length && said.at(-1) !== '\n' : true) said.push(part);
  }
  if (said.at(-1) === '\n') said.pop();
  return said.join('\0');
}

/**
 * workbench: the Java projects, with onReload(listener): the listener is called with { roots, tool } of a reload when it starts, and what it
 * answers is called when the reload has succeeded; canReload: whether one could start now; placeOf: a file as the projects name it. load(files): loads the projects of these files
 * ({ tool, root, path }) and answers whether it did. quiet: how long nothing may change before the projects are loaded by themselves, in ms,
 * after a change from outside and after one that was typed.
 */
function registerSyncChanges(vscode, workbench, load, { note = () => {}, quiet = { outside: 1000, inside: 3000 }, again = 2000 } = {}) {
  const { workspace, commands } = vscode, subscriptions = [], files = new Map();
  let disposed = false, isHidden = false, isLoading = false, shown = '', timer;
  const keyOf = file => M.fileKey(workbench.placeOf(file));
  const documentOf = file => workspace.textDocuments.find(document => document.uri.scheme === 'file' && !document.isClosed && path.basename(document.uri.fsPath).toLowerCase() === path.basename(file).toLowerCase() && keyOf(document.uri.fsPath) === M.fileKey(file));
  async function saidBy(file, { disk = false } = {}) {
    const document = disk ? undefined : documentOf(file); if (document) return meaningOf(file, document.getText());
    try {
      const { size } = await fs.promises.stat(file);
      return size > M.LIMITS.fileBytes ? null : meaningOf(file, await fs.promises.readFile(file, 'utf8'));
    } catch { return null; }
  }
  const changed = () => [...files.values()].filter(file => file.isKnown && file.now !== file.loaded);
  function publish() {
    if (disposed) return;
    const tools = new Set(isHidden || isLoading ? [] : changed().map(file => file.tool)), text = Object.keys(TITLES).filter(tool => tools.has(tool)).map(tool => TITLES[tool]).join(' and ');
    if (text === shown) return;
    shown = text; void commands.executeCommand('setContext', KEY, text);
  }
  function automatically() {
    clearTimeout(timer); timer = undefined;
    const when = workspace.getConfiguration('rocketbrain.java.build').get('syncAfterChanges', 'external'), now = changed();
    if (disposed || !now.length || !workspace.isTrusted || !['external', 'any'].includes(when)) return;
    const isTyped = now.some(file => file.isTyped);
    // What somebody is writing is only loaded without a word when that was chosen.
    if (isTyped && when !== 'any') return;
    const wait = isTyped ? quiet.inside : quiet.outside;
    const start = () => {
      if (disposed || !changed().length) return;
      // Another change of the projects, a build or the start of the engine is waited for.
      if (isLoading || !workbench.canReload()) { timer = setTimeout(start, again); timer.unref?.(); return; }
      void sync();
    };
    timer = setTimeout(start, wait); timer.unref?.();
  }
  async function look(file) {
    const turn = file.turn = (file.turn ?? 0) + 1, said = await saidBy(file.path);
    if (disposed || turn !== file.turn || files.get(M.fileKey(file.path)) !== file) return;
    // Its first reading looks again when it is through.
    if (!file.isKnown) return;
    if (said !== file.now) {
      // What the disk doesn't say as well was typed here. The first change of a saved document is told before the document counts as changed.
      const onDisk = documentOf(file.path) ? await saidBy(file.path, { disk: true }) : said;
      if (disposed || turn !== file.turn || files.get(M.fileKey(file.path)) !== file) return;
      file.now = said; file.isTyped = said !== onDisk || documentOf(file.path)?.isDirty === true;
      // A notice that was put away comes back with the next change.
      isHidden = false; automatically();
    }
    publish();
  }
  function follow() {
    const present = new Set();
    for (const project of workspace.isTrusted ? workbench.getSnapshot().projects : []) {
      for (const name of WATCHED[project.tool] ?? []) {
        const file = path.join(project.root, ...name.split('/')), key = M.fileKey(file); present.add(key);
        if (files.has(key)) continue;
        // The engine read the file on the disk. What an editor holds unsaved is a change already.
        const entry = { path: file, root: project.root, tool: project.tool, turn: 0 }; files.set(key, entry);
        void saidBy(file, { disk: true }).then(said => { if (entry.isKnown) return; entry.isKnown = true; entry.loaded = entry.now = said; return look(entry); });
      }
    }
    for (const key of [...files.keys()]) if (!present.has(key)) files.delete(key);
    publish();
  }
  const names = new Set(Object.values(WATCHED).flat().map(name => path.posix.basename(name)));
  const hear = file => { const own = names.has(path.basename(file).toLowerCase()) && files.get(keyOf(file)); if (own) void look(own); };

  async function sync() {
    const now = changed(); if (disposed || isLoading || !now.length) return false;
    clearTimeout(timer); isLoading = true; publish();
    try { return await load(now.map(({ tool, root, path }) => ({ tool, root, path }))); }
    catch (error) { note(error); return false; }
    finally { isLoading = false; publish(); }
  }

  subscriptions.push(commands.registerCommand(KEY, sync), commands.registerCommand(HIDE, () => { isHidden = true; clearTimeout(timer); publish(); }));
  // Gradle loads a build as a whole, Maven the projects that were asked for.
  subscriptions.push(workbench.onReload(({ roots, tool }) => {
    const covered = [...files.values()].filter(file => roots.some(root => file.root === root || tool === 'gradle' && file.tool === tool && M.inside(root, file.root)));
    const before = covered.map(async file => [file, await saidBy(file.path, { disk: true })]);
    return async () => {
      for (const [file, said] of await Promise.all(before)) if (files.get(M.fileKey(file.path)) === file) { file.isKnown = true; file.loaded = said; }
      for (const file of covered) await look(file);
      publish();
    };
  }));
  subscriptions.push(onDidChangeModel(workbench, projects => projects.map(({ root, tool }) => [root, tool]), follow));
  subscriptions.push(hearDisk(vscode, hear));
  subscriptions.push(workspace.onDidChangeTextDocument(({ document }) => { if (document.uri.scheme === 'file') hear(document.uri.fsPath); }));
  subscriptions.push(workspace.onDidCloseTextDocument(document => { if (document.uri.scheme === 'file') hear(document.uri.fsPath); }));
  if (workspace.onDidGrantWorkspaceTrust) subscriptions.push(workspace.onDidGrantWorkspaceTrust(follow));
  subscriptions.push(workspace.onDidChangeConfiguration(event => { if (event.affectsConfiguration('rocketbrain.java.build.syncAfterChanges')) automatically(); }));
  follow();
  return { sync, changed: () => changed().map(file => file.path), dispose() { if (disposed) return; disposed = true; clearTimeout(timer); for (const item of subscriptions) item?.dispose?.(); } };
}

module.exports = { HIDE, KEY, WATCHED, meaningOf, registerSyncChanges };
