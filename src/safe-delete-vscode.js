'use strict';

// The usage search of Safe Delete in the Project tree: the Java engine for the classes that go away, and the texts of the project
// (src/safe-delete-search.js) for everything else. It says what it could not look at, and whether the files are still those it saw.
const fs = require('node:fs/promises');
const path = require('node:path');
const { CODE, JAVA, MAX_FILES, NOT_TEXT, configuredUses, createPathFinder, createWordFinder, declaredTypes, inParts, isConfiguration, isLinked, javaUses, keyOf, listFiles, otherUses, packageIn, readFile, stampOf } = require('./safe-delete-search');
const { contained, conflictRow, namedTargets, sourceOf } = require('./project-files');
const { OTHER, nameIn, usageKinds } = require('./java/usage-kind');
const { offsetAt, pointAt } = require('./java/usage-target');

const MAX_FOUND = 5000, MAX_ROWS = 500, MAX_PLACES = 1000, IN_COMMENTS = 'Usage in comments';
// Files without a form of their own, where a path is a word like any other.
const PLAIN = /\.(?:txt|log|csv|tsv)$/iu;
// A log grows while a program runs. That is no reason to search everything again.
const LOG = /\.log(?:\.\d+)?$/iu;
/** pointAt for many places of the same text. */
function pointsOf(text) {
  const starts = [0]; for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
  return offset => { let low = 0, high = starts.length - 1; while (low < high) { const middle = (low + high + 1) >> 1; if (starts[middle] <= offset) low = middle; else high = middle - 1; } return { line: low, character: offset - starts[low] }; };
}
/** Makes one thing for each file, once. */
const eachFile = make => { const made = new Map(); return ({ file, text }) => { if (!made.has(file)) made.set(file, make(text, file)); return made.get(file); }; };
class Stopped extends Error { constructor() { super('The usage search was stopped.'); } }
const checkOf = token => () => { if (token?.isCancellationRequested) throw new Stopped(); };
/** An answer, or the end of the search as soon as it is stopped: the engine may still be starting. */
async function orStopped(answer, token) {
  let listener; const stop = new Promise((_, reject) => { listener = token?.onCancellationRequested?.(() => reject(new Stopped())); });
  try { return await Promise.race([answer, stop]); } finally { listener?.dispose(); }
}

function createSafeDeleteSearch(vscode, { java, localUri, folderOf }) {
  const folders = () => (vscode.workspace.workspaceFolders || []).filter(folder => localUri(folder.uri)).map(folder => folder.uri.fsPath);
  const opened = () => new Map((vscode.workspace.textDocuments || []).filter(document => !document.isClosed && localUri(document.uri)).map(document => [keyOf(document.uri.fsPath), document]));
  /** Work behind a progress that can be stopped. */
  const behind = (title, work) => vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title, cancellable: true }, (progress, token) => work(token, message => progress.report({ message })));
  const isGone = (targets, file) => targets.some(target => target.directory ? contained(target.file, file) : keyOf(target.file) === keyOf(file));

  /** The files of the project with what goes away first, so that a limit is never reached there. */
  async function filesOf(targets, roots, check) {
    const linked = [], isChosen = file => targets.some(target => keyOf(target.file) === keyOf(file));
    if (targets.some(target => !folderOf(target.file))) throw Error('The project was closed in the meantime.');
    for (const target of targets) {
      const isLink = await isLinked(target.file, folderOf(target.file)).catch(error => { throw error.code === 'ENOENT' ? Error(`'${path.basename(target.file)}' is not there any more.`) : error; });
      if (isLink) linked.push(target);
    }
    const own = targets.filter(target => !linked.includes(target)), found = await listFiles([...own.filter(target => target.directory).map(target => target.file), ...roots, ...folders()], roots, { check });
    for (const { file, directory } of own) if (!directory) found.files.set(keyOf(file), file);
    return { ...found, links: found.links.filter(link => !isChosen(link)), linked };
  }
  // The editor knows the encoding of a file that is not in UTF-8.
  const decode = typeof vscode.workspace.decode === 'function' ? async (file, data) => { try { return (await vscode.workspace.decode(data, { uri: vscode.Uri.file(file) })).replace(/^\ufeff/u, ''); } catch { return data.toString('utf8'); } } : undefined;
  const versionOf = document => document?.isDirty ? `:${document.version}` : '';

  /**
   * options: { comments, texts }, the two boxes of the window. The answer: usages, each { file, text, start, end, kind, nonCode? }; notes,
   * sentences about what could not be searched; isSame, whether the files are still what they were.
   */
  async function search(targets, options, { roots, isJava, token, report = () => {} }) {
    const check = checkOf(token);
    const project = await filesOf(targets, roots, check), open = opened(), stamps = new Map(), unread = [...project.unread], large = [], texts = new Map(), hits = new Map();
    const { files, linked } = project, all = [...files.values()], gone = all.filter(file => isGone(targets, file)), others = all.filter(file => !isGone(targets, file));
    /** The text of the editor before the one of the disk; nothing for what is no text. */
    async function read(file, isWanted = true) {
      const document = open.get(keyOf(file)); if (NOT_TEXT.test(file) && isWanted && !document?.isDirty) return undefined;
      try {
        const isText = isWanted && !document?.isDirty, own = await (isText ? readFile(file, decode) : fs.stat(file));
        stamps.set(keyOf(file), stampOf(own) + versionOf(document)); if (own.isLarge) large.push(file);
        return isWanted && document?.isDirty ? document.getText() : own.text;
      } catch (error) { if (error.code !== 'ENOENT') unread.push(file); return undefined; }
    }
    // A word that stands everywhere isn't shown everywhere, and does not take the place of the real usages of its file. So many are more than
    // enough to ask before anything goes away.
    const found = (file, text, item) => {
      const own = hits.get(file) ?? { uses: [], words: [] }, list = item.nonCode ? own.words : own.uses; if (!hits.has(file)) { if (hits.size >= MAX_FOUND) return; hits.set(file, own); texts.set(file, text); }
      if (list.length < MAX_ROWS) list.push(item);
    };

    // ---- What goes away ----
    const types = [], packages = new Set();
    await inParts(gone, async file => {
      const text = await read(file, CODE.test(file)); if (text === undefined) return;
      try { const own = packageIn(file, text); if (own) packages.add(own); for (const type of declaredTypes(file, text)) types.push({ ...type, file, point: pointAt(text, type.at) }); } catch { unread.push(file); }
    }, check);
    const wanted = new Map(); for (const type of types) wanted.set(type.name, [...wanted.get(type.name) ?? [], type]);
    const isText = target => ['type', 'package'].includes(target.kind), wants = (target, file) => isText(target) && !JAVA.test(file) ? options.texts : options.comments;
    const terms = [], add = (target, term) => { for (const [place, isOn] of isText(target) ? [['java', options.comments], ['other', options.texts]] : [['all', options.comments]]) if (isOn) terms.push({ ...term, in: place }); };
    for (const target of targets) {
      if (target.kind === 'type') add(target, { text: target.name });
      if (!target.directory) continue;
      for (const type of types) if (type.package && contained(target.file, type.file)) { add(target, { text: type.fullName, isDotted: true }); add(target, { text: type.package, isDotted: true, package: type.package }); }
    }
    const byText = [...new Map(terms.map(term => [`${term.in} ${term.text}`, term])).values()];

    // ---- What stays ----
    const findPaths = createPathFinder(targets, { bases: [...new Set([...roots, ...folders()])], files, folders: project.folders }), findWords = createWordFinder(byText);
    const names = [...new Set([...wanted.keys(), ...[...packages].map(name => name.split('.').at(-1)), ...byText.map(term => term.text.split('.').at(-1))])], mention = names.length ? RegExp(names.map(name => name.replace(/\$/gu, '\\$')).join('|'), 'u') : undefined;
    const left = new Set(), asked = new Set(), shown = [];
    let count = 0;
    await inParts(others, async file => {
      const text = await read(file); if (++count % 1000 === 0) report(`${count} of ${others.length} files`);
      if (text === undefined) return;
      const isSource = CODE.test(file), isJavaFile = JAVA.test(file); let kinds; const kindOf = (start, what) => isJavaFile ? (kinds ??= usageKinds(text))(start, what) : OTHER;
      if (isSource && packages.size) left.add(packageIn(file, text));
      try {
        if (mention?.test(text)) {
          if (isSource) {
            const uses = isJavaFile ? javaUses(text, wanted, packages) : otherUses(text, wanted, packages, packageIn(file, text));
            for (const type of uses.named) if (type.isJava && isJavaFile) asked.add(type);
            for (const [type, start, end] of uses.places) shown.push({ type, file, text, start, end, kind: kindOf(start, 'type') });
            for (const [name, start, end] of uses.imports) found(file, text, { start, end, kind: kindOf(start, 'package'), package: name });
          }
          if (isConfiguration(file)) for (const { start, end, type, package: name } of configuredUses(file, text, types, packages)) { if (type) shown.push({ type, file, text, start, end, kind: OTHER }); else found(file, text, { start, end, kind: OTHER, package: name }); }
          for (const { start, end, term } of findWords(file, text)) found(file, text, { start, end, kind: kindOf(start), nonCode: true, package: term.package });
        }
        for (const { start, end, entry, isPath } of findPaths(file, text)) {
          const target = targets.find(item => item.file === entry.file), isOn = wants(target, file), kind = kindOf(start), isWord = !isPath || kind === IN_COMMENTS || PLAIN.test(file);
          if (!isWord || isOn) found(file, text, { start, end, kind, ...isWord && { nonCode: true } });
        }
      } catch { unread.push(file); }
    }, check);

    // ---- The Java engine ----
    // A class whose name is in no Java file that was read has no use there; when something could not be read, every class is asked for.
    const isPart = project.isCut || project.links.length > 0 || large.length > 0 || unread.length > 0, unknown = new Set(), engine = [], kinds = new Map();
    // The engine reads the sources. A template in a resource folder, or a file that is nowhere in them, is only a text for it.
    const isSourceOf = file => { const [root] = roots.filter(item => contained(item, file)).sort((a, b) => b.length - a.length); return Boolean(root) && path.basename(root).toLowerCase() !== 'resources'; };
    const questions = isJava ? types.filter(type => type.isJava && (isPart || asked.has(type))) : [];
    for (const [index, type] of questions.entries()) {
      check(); report(`${type.fullName}${questions.length > 1 ? ` (${index + 1} of ${questions.length})` : ''}`);
      const isKnown = isSourceOf(type.file); let places;
      try { places = await orStopped(java.navigationLocations('references', { textDocument: { uri: vscode.Uri.file(type.file).toString() }, position: type.point, context: { includeDeclaration: false } }, token), token); }
      catch (error) { check(); if (isKnown) throw error; }
      check();
      if (!Array.isArray(places)) { if (isKnown) throw Error(`The Java engine gave no answer for ${type.fullName}.`); unknown.add(type.fullName); continue; }
      for (const place of places) {
        const uri = vscode.Uri.parse(place.uri); if (!localUri(uri) || isGone(targets, uri.fsPath)) continue;
        const file = files.get(keyOf(uri.fsPath)) ?? uri.fsPath, text = texts.get(file) ?? await read(file); if (text === undefined) continue; texts.set(file, text);
        const [start, end] = nameIn(text, offsetAt(text, place.range.start), offsetAt(text, place.range.end));
        if (!kinds.has(file)) kinds.set(file, JAVA.test(file) ? usageKinds(text) : () => OTHER);
        engine.push({ type, file, text, start, end, kind: kinds.get(file)(start, 'type') });
      }
    }

    // ---- One list ----
    // The engine is asked first. What a file plainly says is taken where the engine names nothing in that file, as with an old index.
    const named = new Set(engine.map(item => `${item.type.fullName}\0${keyOf(item.file)}`)), list = [];
    const early = [...engine, ...shown.filter(item => !item.type.isJava || !JAVA.test(item.file) || !named.has(`${item.type.fullName}\0${keyOf(item.file)}`))];
    const late = [...hits].flatMap(([file, { uses, words }]) => [...uses, ...words].filter(item => !item.package || !left.has(item.package)).map(item => ({ ...item, file, text: texts.get(file) })));
    const taken = new Map(), rank = item => item.nonCode ? 1 : 0;
    for (const item of [...early, ...late.sort((a, b) => rank(a) - rank(b))]) {
      const id = keyOf(item.file), own = taken.get(id) ?? []; if (own.length >= MAX_FOUND || own.some(other => other.start < item.end && item.start < other.end)) continue;
      own.push(item); taken.set(id, own); const { file, text, start, end, kind, nonCode } = item; list.push({ file, text, start, end, kind, ...nonCode && { nonCode } });
    }
    const order = new Map(all.map((file, index) => [keyOf(file), index])), usages = list.sort((a, b) => rank(a) - rank(b) || (order.get(keyOf(a.file)) ?? 0) - (order.get(keyOf(b.file)) ?? 0) || a.start - b.start);
    return { usages, notes: notesOf({ ...project, linked, unread, large, unknown }), isSame: next => isSame(targets, roots, files, stamps, next) };
  }

  async function isSame(targets, roots, files, stamps, token) {
    const check = checkOf(token), now = await filesOf(targets, roots, check).catch(error => { if (error instanceof Stopped) throw error; }), open = opened(); if (!now || now.files.size !== files.size) return false;
    let isChanged = false;
    await inParts([...now.files], async ([id, file]) => { if (LOG.test(file) && !isGone(targets, file)) return; if (!files.has(id) || stamps.has(id) && await fs.stat(file).then(stampOf, () => '') + versionOf(open.get(id)) !== stamps.get(id)) isChanged = true; }, check);
    return !isChanged;
  }
  /** What could not be searched, in sentences. A file that can't be read is named, more of them are counted. */
  function notesOf({ linked, links, unread, large, unknown, isCut }) {
    const some = (list, one, many) => list.length ? [list.length === 1 ? one(`'${path.basename(list[0])}'`) : many(list.length)] : [];
    return [...some(linked.map(target => target.file), name => `${name} is a link or stands behind one, so what is in it was not searched.`, count => `${count} of the selected rows are links or stand behind one, so what is in them was not searched.`),
      ...some(links, name => `The link ${name} was not followed.`, count => `${count} links were not followed.`),
      ...some(unread, name => `${name} could not be read.`, count => `${count} files or folders could not be read.`),
      ...some(large, name => `${name} is too large to be searched.`, count => `${count} files are too large to be searched.`),
      ...some([...unknown], name => `The Java engine doesn't know ${name}, so only the texts of the files were searched for it.`, count => `The Java engine doesn't know ${count} of the classes, so only the texts of the files were searched for them.`),
      ...isCut ? [`The project has more than ${MAX_FILES.toLocaleString('en-US')} files, and not all of them were searched.`] : []];
  }

  /** The usages as Conflicts Detected shows them, those in code first. */
  function rowsOf(usages, folder) {
    const points = eachFile(pointsOf), sources = eachFile(sourceOf);
    if (usages.length > MAX_ROWS) void vscode.window.showInformationMessage(`Conflicts Detected shows the first ${MAX_ROWS} of ${usages.length} usages.`);
    return usages.slice(0, MAX_ROWS).map(usage => { const { file, text, start, end, kind, nonCode } = usage, at = points(usage); return conflictRow(text, { file, project: folderOf(file) ?? folder, type: nonCode ? 'Non-code usages' : kind, range: { start: at(start), end: at(end) }, source: sources(usage) }); });
  }
  /** The usages as the Find tool window takes them, as many as Find Usages gives it. */
  function placesOf(usages) {
    const points = eachFile(pointsOf);
    if (usages.length > MAX_PLACES) void vscode.window.showInformationMessage(`The Find window shows the first ${MAX_PLACES} of ${usages.length} usages.`);
    return usages.slice(0, MAX_PLACES).map(usage => { const { file, start, end, kind, nonCode } = usage, from = points(usage)(start), to = points(usage)(end); return { uri: vscode.Uri.file(file).toString(), line: from.line + 1, column: from.character + 1, endLine: to.line + 1, endColumn: to.character + 1, type: kind, ...nonCode && { nonCode } }; });
  }
  // The line a place stands in, of a long one only what is around the place: a file may be one line.
  const lineAt = (text, start) => { const front = text.slice(Math.max(0, start - 300), start), back = text.slice(start, start + 300), end = back.indexOf('\n'); return (front.slice(front.lastIndexOf('\n') + 1) + (end < 0 ? back : back.slice(0, end))).trim(); };
  /** What makes a usage the same one after its file was changed somewhere else: the file, the kind and the line it stands in. */
  const keyFor = ({ file, text, start, kind }) => `${keyOf(file)}\0${kind}\0${lineAt(text, start)}`;
  /** The usages that were not among those already shown. seen: how often each was. */
  function newOf(usages, seen) {
    const now = new Map(); return usages.filter(usage => { const key = keyFor(usage), count = (now.get(key) ?? 0) + 1; now.set(key, count); return count > (seen.get(key) ?? 0); });
  }
  const seenOf = usages => { const seen = new Map(); for (const usage of usages) { const key = keyFor(usage); seen.set(key, (seen.get(key) ?? 0) + 1); } return seen; };

  /** A whole search. isStill: whether the files were the same all the time; isSame looks once more, after a window was open. */
  const run = (targets, options, more) => behind(`Looking for usages of ${namedTargets(targets)}`, async (token, report) => {
    const found = await search(targets, options, { ...more, token, report }); report('Looking whether something changed');
    return { ...found, isStill: await found.isSame(token), isSame: () => behind('Looking whether something changed', next => found.isSame(next)) };
  });
  return { newOf, placesOf, rowsOf, run, seenOf };
}

module.exports = { Stopped, createSafeDeleteSearch };
