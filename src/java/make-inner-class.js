'use strict';

// F6 on a top-level class. A move to a sibling preserves package access.
// The old file goes away, so the whole declaration must be accounted for.
const fs = require('node:fs/promises');
const path = require('node:path');
const M = require('./class-members');
const { smallChange } = require('./introduce');
const { CHANGED, Hint } = require('./refactoring-flows');
const { standsInProject } = require('./physical-place');
const { offsetAt, pointAt } = require('./usage-target');

function single(type) {
  if (type.kind !== 'class' || type.node.parent || type.file.parts.filter(n => n.type === 'type' && !n.parent).length !== 1 ||
      type.file.text[type.end - 1] !== '}' || type.file.text.slice(type.end).trim()) return false;
  // The syntax reader recovers incomplete classes while the user types.
  const stack = [], closing = new Map([['(', ')'], ['{', '}'], ['[', ']']]);
  for (const { value } of type.file.tokens) {
    if (closing.has(value)) stack.push(closing.get(value));
    else if ([')', '}', ']'].includes(value) && stack.pop() !== value) return false;
  }
  return !stack.length;
}
const requiredImports = (own, target) => M.importsFor(own, [[own.start, own.end]], {
  file: target.file, moved: new Set(own.members.filter(item => item.node.type === 'type').map(item => item.name))
});
const nameOf = uri => path.basename(uri.fsPath);
const same = (a, b) => a.toString() === b.toString();
const clash = name => new Hint(`'${name}' could refer to a different declaration after the move.`);

function canNest({ at, own, file }) {
  if (at.uri.scheme !== 'file' || !file.package || !single(own) || at.document.isDirty || own.modifiers.includes('static')) return false;
  // A file header or an unattached comment would be lost on deletion.
  const prefix = file.text.slice(0, own.at);
  if (/\/[/*]/u.test(prefix)) return false;
  const imports = M.importsOf(file);
  return prefix.replace(/\s/gu, '') === `package${file.package};` + imports.map(item => `import${item.isStatic ? 'static' : ''}${item.name};`).join('') &&
    imports.every(item => item.simple !== '*' && !item.name.startsWith(own.fullName + '.'));
}

function targetProblem({ at, own, file }, target) {
  if (!target || same(target.uri, at.uri) || target.uri.scheme !== 'file' || target.type.fullName === own.fullName ||
      file.package !== target.type.file.package || path.dirname(target.uri.fsPath) !== path.dirname(at.uri.fsPath) || !single(target.type)) {
    return 'Choose another top-level class in the same package and source folder.';
  }
  const { type } = target;
  if (type.file.tokens.some(token => token.value === own.name && token.start >= type.start && token.start < type.node.body.start)) return `The declaration of '${type.name}' uses '${own.name}'.`;
  if (type.file.parts.some(part => part.type === 'type' && type.file.text.slice(...part.name) === own.name) ||
      M.importsOf(type.file).some(item => item.simple === own.name && item.name !== own.fullName)) return `There is already a type '${own.name}' in '${type.name}'.`;
  if (requiredImports(own, type).conflicts.length) return 'Resolve conflicting imports before moving this class.';
}

// Recheck saved inputs immediately before sending the WorkspaceEdit. An open
// editor can still show the old text when its file was replaced on disk.
async function localFile(workspace, root, uri) {
  const file = uri.fsPath;
  const relative = root && path.relative(root, file);
  if (!relative || uri.scheme !== 'file' || uri.authority || uri.query || uri.fragment || workspace.getWorkspaceFolder(uri)?.uri.fsPath !== root ||
      path.isAbsolute(relative) || relative.split(path.sep)[0] === '..') throw new Hint('Move requires local files in one project.');
  try {
    const stat = await fs.lstat(file, { bigint: true });
    if (!stat.isFile() || stat.nlink !== 1n || !await standsInProject(root, file)) throw new Hint(CHANGED);
    return stat;
  } catch { throw new Hint(CHANGED); }
}

async function identity(workspace, root, uri, text) {
  const stat = await localFile(workspace, root, uri);
  const saved = await fs.readFile(uri.fsPath, 'utf8').catch(() => undefined);
  if (saved?.replace(/^\uFEFF/u, '') !== text) throw new Hint(CHANGED);
  return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
}

async function* javaSources(tools, root, files, name) {
  const { workspace } = tools.vscode;
  const sources = await workspace.findFiles('**/*.java', '**/{node_modules,target,build,out,bin,.git,.gradle}/**', 4001);
  const tooLarge = () => new Hint('This project is too large to verify every caller before moving the class.');
  if (sources.length > 4000) throw tooLarge();
  let bytes = 0;
  for (const uri of sources) {
    const row = files.get(uri.toString());
    if (!row) {
      const stat = await localFile(workspace, root, uri);
      bytes += Number(stat.size);
      if (stat.size > 2_097_152n || bytes > 33_554_432) throw tooLarge();
    }
    const text = row?.before ?? await tools.read(uri);
    if (text.includes(name)) yield { uri, text, file: row?.file ?? M.source(text) };
  }
}

// The engine can omit imports, including a static import that is the only
// mention of the class. Never infer a code reference from a spelling alone.
async function checkCallers(tools, root, files, session, seen, addImport) {
  const { own, at } = session;
  for await (const { uri, text, file } of javaSources(tools, root, files, own.name)) {
    const list = M.importsOf(file);
    const visible = file.package === own.file.package || list.some(item => !item.isStatic && [own.fullName, own.file.package + '.*'].includes(item.name));
    const tokens = file.tokens;
    for (const [index, token] of tokens.entries()) {
      if (token.value !== own.name || seen.has(`${uri}:${token.start}`)) continue;
      const item = list.find(item => item.start <= token.start && token.start < item.end);
      if (item) {
        if (item.name === own.fullName || item.name.startsWith(own.fullName + '.')) {
          if (!addImport) throw new Hint(CHANGED);
          await addImport({ uri, range: { start: pointAt(text, token.start), end: pointAt(text, token.end) } });
        }
        continue;
      }
      let first = index;
      while (first >= 2 && tokens[first - 1].value === '.') first -= 2;
      if (first === index ? visible && !same(uri, at.uri) : tokens.slice(first, index + 1).map(part => part.value).join('') === own.fullName) {
        throw new Hint(`Could not verify every reference to '${own.name}' in ${nameOf(uri)}. Check the code and try again after indexing.`);
      }
    }
  }
}

function imports(file, own, target, needsOwner) {
  const list = M.importsOf(file), changes = [], different = file.package !== own.file.package;
  const named = list.some(item => !item.isStatic && item.name === target.fullName);
  let added = named;
  for (const item of list) {
    if (item.name.startsWith(own.fullName + '.')) {
      const rest = item.name.slice(own.fullName.length);
      if (/\/[/*]/u.test(item.text)) throw clash(item.name);
      changes.push({ start: item.start, end: item.end, text: `import ${item.isStatic ? 'static ' : ''}${target.fullName}.${own.name}${rest};` });
    } else if (item.name === own.fullName) {
      if (/\/[/*]/u.test(item.text)) throw clash(item.name);
      if (added || !different) changes.push(M.removal(file.text, item.start, item.end));
      else {
        changes.push({ start: item.start, end: item.end, text: `import ${target.fullName};` });
        added = true;
      }
    }
  }
  if (needsOwner && different) {
    if (list.some(item => item.simple === target.name && item.name !== target.fullName) ||
        file.parts.some(node => node.type === 'type' && file.text.slice(...node.name) === target.name)) throw clash(target.name);
    if (!added) changes.push(...M.importEdits(file, [{ name: target.fullName, isStatic: false }]));
  }
  return changes;
}

function reference(file, offset, own, target, inside) {
  const { tokens, text } = file, index = tokens.findIndex(token => token.start === offset);
  if (index < 0 || tokens[index].value !== own.name) throw new Hint(CHANGED);
  if (M.importsOf(file).some(item => item.start <= offset && offset < item.end)) return;
  let first = index;
  while (tokens[first - 1]?.value === '.' && first >= 2) first -= 2;
  const start = tokens[first].start;
  if (first < index && text.slice(start, tokens[index].end).replace(/\s/gu, '') !== own.fullName) throw clash(own.name);
  if (inside && first === index) return;
  return { start, end: tokens[index].end, text: inside ? own.name : `${target.name}.${own.name}` };
}

function insert(source, destination, options) {
  const own = M.classNamed(source.text, source.name), target = M.classNamed(destination.text, destination.name);
  if (!own || !target || !single(own) || !single(target)) throw new Hint(CHANGED);
  const { add, conflicts } = requiredImports(own, target);
  if (conflicts.length) throw clash(conflicts[0]);
  for (const item of add) {
    const name = item.name.split('.').at(-1);
    if (target.file.tokens.some(token => token.start >= target.start && token.value === name)) throw clash(name);
  }
  const prefix = own.file.tokens.find(token => token.start >= own.start && token.start < own.node.start && token.value === 'public');
  const start = prefix?.end ?? own.node.start;
  const text = own.file.text.slice(own.at, start) + (prefix ? ' static' : 'static ') + own.file.text.slice(start, own.end);
  const body = M.indented(text, own.indent, target.indent + M.stepOf(target, options), M.eolOf(target.file.text));
  return M.changed(target.file.text, [...M.importEdits(target.file, add), ...M.insertions(target, [{ kind: 'class', text: body }], options)]);
}

// Both directions use one set of saved inputs, rechecked after the preview.
function moveFiles(tools, at) {
  const { workspace } = tools.vscode, root = workspace.getWorkspaceFolder(at.uri)?.uri.fsPath;
  const fresh = () => {
    if (!workspace.isTrusted || at.document.isClosed || at.version !== at.document.version || at.document.isDirty || at.document.getText() !== at.text) throw new Hint(CHANGED);
  };
  fresh();
  const files = new Map();
  const get = async (place, known) => {
    const id = place.toString();
    if (!files.has(id)) {
      const text = known?.text ?? await tools.read(place);
      const stamp = await identity(workspace, root, place, text);
      files.set(id, { uri: place, before: text, file: known ?? (/\.java$/iu.test(place.path) ? M.source(text) : undefined), stamp, edits: [], words: [] });
    }
    return files.get(id);
  };
  const words = [];
  const findWords = async (usages, own, full, values) => {
    if (!values.comments && !values.texts) return;
    for (const item of await usages.words(own.fullName, at.uri, { comments: values.comments, texts: values.texts })) {
      const row = await get(item.uri), start = offsetAt(row.before, item.range.start), end = offsetAt(row.before, item.range.end);
      if (row.before.slice(start, end) !== own.fullName) throw new Hint(CHANGED);
      if (row.words.some(edit => edit.start === start) || row.edits.some(edit => start < edit.end && edit.start < end)) continue;
      const point = tools.pointOf(item, undefined, true);
      row.words.push({ start, end, text: full, point }); words.push(point);
    }
  };
  const verify = async () => {
    fresh();
    for (const row of files.values()) {
      if (await identity(workspace, root, row.uri, row.before) !== row.stamp) throw new Hint(CHANGED);
    }
    fresh();
    for (const document of workspace.textDocuments) {
      const row = files.get(document.uri.toString());
      if (row && !document.isClosed && (document.isDirty || document.getText() !== row.before)) throw new Hint(CHANGED);
    }
  };
  const keeping = left => {
    const excluded = new Set();
    for (const item of left) {
      const word = words.find(point => point.uri === item.uri && point.line === item.line && point.column === item.column);
      if (!word) throw new Hint('Keep all code references when moving a class.');
      excluded.add(word);
    }
    return row => M.changed(row.before, [...row.edits, ...row.words.filter(word => !excluded.has(word.point))]);
  };
  const changes = transform => {
    const result = [];
    for (const row of files.values()) {
      const text = transform(row);
      if (text === undefined || text === row.before) continue;
      const { edits } = smallChange(row.before, text);
      if (M.changed(row.before, edits) !== text) throw new Hint(CHANGED);
      result.push({ uri: row.uri, before: row.before, after: text, edits });
    }
    return result;
  };
  return { root, files, get, words, findWords, fresh, verify, keeping, changes };
}

async function makeInnerClass(tools, session, destination, answer, { usages, shown, selection }) {
  const { at, own, file } = session, { uri, type: target } = destination, { values } = answer;
  const { root, files, get, words, findWords, fresh, verify, keeping, changes } = moveFiles(tools, at);
  const from = await get(at.uri, file), to = await get(uri, target.file);
  if (selection && from.stamp !== selection.stamp) throw new Hint(CHANGED);
  const places = [], seen = new Set();
  const follow = async item => {
    if (item.uri.scheme !== 'file' || !/\.java$/iu.test(item.uri.path)) throw new Hint('Some references are outside Java source files.');
    const row = await get(item.uri), offset = offsetAt(row.before, item.range.start), key = `${item.uri}:${offset}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (row.file.package !== file.package && (own.visibility !== 'public' || target.visibility !== 'public')) throw new Hint(`'${target.fullName}.${own.name}' would not be accessible from ${nameOf(item.uri)}.`);
    const edit = reference(row.file, offset, own, target, row === to || row === from);
    if (edit) row.edits.push(edit);
    if (row !== from) places.push(item);
  };
  for (const item of await tools.references(at.uri, at.text, own.node.name[0])) await follow(item);
  await checkCallers(tools, root, files, session, seen, follow);
  for (const row of files.values()) if (row !== from) row.edits.push(...imports(row.file, own, target, row !== to && row.edits.length > 0));
  await findWords(usages, own, `${target.fullName}.${own.name}`, values);
  const beforeApply = async () => {
    fresh();
    if (answer.action === 'preview' || words.length) await checkCallers(tools, root, files, session, seen);
    if (selection && !await selection.current()) throw new Hint(CHANGED);
    await verify();
  };
  const apply = async left => {
    const after = keeping(left);
    const nested = insert({ text: after(from), name: own.name }, { text: after(to), name: target.name }, at.options);
    const changed = changes(row => row === from ? undefined : row === to ? nested : after(row));
    await tools.write({ files: changed, deleted: [at.uri], resources: [], beforeApply }, { label: 'Move' });
    selection?.refresh();
    if (values.open) await tools.vscode.window.showTextDocument(uri, { preview: false });
  };
  if (answer.action !== 'preview' && !words.length) return apply([]);
  return tools.preview({ caption: `Class to be moved to ${target.fullName}`, name: own.name, detail: `of ${file.package}`, icon: 'symbol-class',
    heading: 'References to be changed', places: [...await shown(places, 'type'), ...words] }, apply);
}

module.exports = { canNest, identity, javaSources, makeInnerClass, moveFiles, single, targetProblem };
