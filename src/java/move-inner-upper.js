'use strict';

// F6 on a static member class. The new file is in the enclosing class's
// package. A non-static class needs a different enclosing-instance contract.
const fs = require('node:fs/promises');
const path = require('node:path');
const { validateCopyName } = require('../db/project-file-copy');
const M = require('./class-members');
const { javaSourceRoot, javaPackages } = require('./copy-class');
const { javaSources, moveFiles, single } = require('./make-inner-class');
const { CHANGED, Hint } = require('./refactoring-flows');
const { offsetAt, pointAt } = require('./usage-target');

function declaration({ at, file, own }) {
  const outer = M.classNamed(at.text, own.path.split('.')[0], file);
  const member = outer?.members.find(item => item.node === own.node);
  if (!outer || !single(outer) || !member?.isStatic || !own.modifiers.includes('static') || own.kind !== 'class' ||
      !file.package || path.basename(at.uri.fsPath) !== `${outer.name}.java` || !['public', 'package'].includes(member.visibility)) {
    throw new Hint('Choose a public or package-local static class directly inside a top-level class.');
  }
  if (outer.head.extends || outer.head.implements || outer.head.permits || M.membersUsed(outer, member).length ||
      outer.members.some(item => item !== member && item.name === member.name) ||
      M.importsOf(file).some(item => item.simple === '*' || item.name.startsWith(outer.fullName + '.'))) {
    throw new Hint('Resolve dependencies on the enclosing class and wildcard imports before moving this class.');
  }
  const other = new Set(outer.members.filter(item => item !== member).map(item => item.name));
  const hidden = new Set(own.members.filter(item => item.visibility === 'private').map(item => item.name));
  for (const token of file.tokens) {
    if (member.start <= token.start && token.start < member.end) {
      if (other.has(token.value) || token.value === outer.name) throw new Hint(`Check the reference to '${token.value}' in the nested class.`);
    } else if (hidden.has(token.value)) throw new Hint(`'${token.value}' would be private in the new file.`);
  }
  return { outer, member };
}

// Do not remove a line that also contains a comment or another declaration.
function clean(before, after) {
  const unused = M.unusedImports(before, after).filter(({ start, end }) =>
    /^[ \t]*import\s+(?:static\s+)?[\p{L}\p{N}._$]+;[ \t]*(?:\r?\n)?$/u.test(after.slice(start, end)));
  if (unused.length && unused.length === M.importsOf(M.source(after)).length) {
    const last = unused.at(-1);
    last.end += /^[ \t]*\r?\n/u.exec(after.slice(last.end))?.[0].length ?? 0;
  }
  return M.changed(after, unused);
}

function separate(text, original) {
  const file = M.source(text), own = M.classNamed(text, original.path, file);
  if (!own) throw new Hint(CHANGED);
  const { outer, member } = declaration({ at: { text, uri: original.uri }, own, file });
  const eol = M.eolOf(text);
  const destination = M.source(`package ${file.package};`);
  const { add, conflicts } = M.importsFor(outer, [[member.start, member.end]], { file: destination, moved: new Set([own.name]) });
  if (conflicts.length) throw new Hint(CHANGED);
  const head = M.memberText(outer, member, { indent: '', drop: ['static'], eol });
  const top = M.classNamed(head, own.name);
  if (!top || top.modifiers.includes('static') || top.visibility !== own.visibility) throw new Hint(CHANGED);
  const result = [`package ${file.package};`, M.importText(add, eol), head].filter(Boolean).join(eol + eol) + eol;
  return { owner: clean(text, M.changed(text, M.removals(outer, [member]))), result };
}

function updateCaller(row, text, full) {
  if (!row.addImport) return text;
  const file = M.source(text);
  if (!M.importsOf(file).some(item => !item.isStatic && item.name === full)) {
    text = M.changed(text, M.importEdits(file, [{ name: full, isStatic: false }]));
  }
  return clean(row.before, text);
}

async function callers(tools, session, outer, full, inputs, again) {
  const { at, own, file } = session;
  const refs = new Map(), places = [], clients = new Set();
  if (!again) {
    for (const item of await tools.references(at.uri, at.text, own.node.name[0])) {
      if (item.uri.scheme !== 'file' || !/\.java$/iu.test(item.uri.path)) throw new Hint('Some references are outside Java source files.');
      const row = await inputs.get(item.uri);
      clients.add(item.uri.toString());
      refs.set(`${item.uri}:${offsetAt(row.before, item.range.start)}`, item);
    }
  }
  for await (const { uri, text, file: source } of javaSources(tools, inputs.root, inputs.files, own.name)) {
    const owner = uri.toString() === at.uri.toString(), samePackage = source.package === file.package;
    const imports = M.importsOf(source), tokens = source.tokens;
    const direct = imports.some(item => item.name === own.fullName);
    const otherImport = imports.some(item => item.simple === own.name && item.name !== own.fullName);
    const clash = () => new Hint(`Could not verify '${own.name}' in ${path.basename(uri.fsPath)}. Check imports and indexing.`);
    const declared = source.parts.filter(node => node.type === 'type' && text.slice(...node.name) === own.name);
    if (samePackage && declared.some(node => !node.parent)) throw new Hint(`There is already a class '${full}'.`);
    if (imports.some(item => item.name === outer.fullName + '.*')) throw clash();
    // A new top-level class (or its new import) must not shadow an existing
    // simple name, e.g. a type parameter or a type from a wildcard import.
    const checkSimple = samePackage && !otherImport || clients.has(uri.toString()) || direct;
    for (const [index, token] of tokens.entries()) {
      if (token.value !== own.name) continue;
      const key = `${uri}:${token.start}`, reference = refs.get(key);
      refs.delete(key);
      if (owner && own.start <= token.start && token.start < own.end) continue;
      const item = imports.find(entry => entry.start <= token.start && token.start < entry.end);
      const oldImport = item && (item.name === own.fullName || item.name.startsWith(own.fullName + '.'));
      const qualified = tokens[index - 1]?.value === '.' && tokens[index - 2]?.value === outer.name;
      const simple = !item && tokens[index - 1]?.value !== '.';
      if (!reference && !oldImport && !qualified && !(simple && checkSimple)) continue;
      if (again) {
        if (!inputs.files.has(uri.toString())) throw new Hint(CHANGED);
        continue;
      }
      if (item && !oldImport || !item && !reference || !samePackage && own.visibility !== 'public' ||
          !owner && declared.length || otherImport) throw clash();
      const row = await inputs.get(uri, source);
      if (row.before !== text) throw new Hint(CHANGED);
      if (item) {
        if (/\/[/*]/u.test(item.text)) throw clash();
        const rest = item.name.slice(own.fullName.length);
        row.edits.push({ start: item.start, end: item.end, text: `import ${rest && item.isStatic ? 'static ' : ''}${full}${rest};` });
      } else {
        if (!samePackage) row.addImport = true;
        if (tokens[index - 1]?.value === '.') {
          let start = index;
          while (start >= 2 && tokens[start - 1].value === '.') start -= 2;
          const from = tokens[start].start, written = text.slice(from, token.end).replace(/\s/gu, '');
          if (written !== own.fullName && written !== own.path) throw clash();
          row.edits.push({ start: from, end: token.end, text: own.name });
        }
      }
      places.push(reference ?? { uri, range: { start: pointAt(text, token.start), end: pointAt(text, token.end) } });
    }
  }
  if (refs.size) throw new Hint(CHANGED);
  return places;
}

async function moveInnerUpper(tools, session, { usages, shown }) {
  const { at, own, file } = session, { outer } = declaration(session);
  const root = javaSourceRoot(at.uri.fsPath, file.package), folder = path.dirname(at.uri.fsPath);
  if (!root) throw new Hint('The file must be in the directory of its package.');
  const inputs = moveFiles(tools, at), from = await inputs.get(at.uri, file);
  const name = `${own.name}.java`;
  try { validateCopyName(name); } catch { throw new Hint(`'${name}' cannot be used as a file name.`); }
  const uri = tools.vscode.Uri.file(path.join(folder, name)), full = `${file.package}.${own.name}`;
  const occupied = async () => (await fs.readdir(folder)).some(file => file.toLowerCase() === name.toLowerCase()) ||
    tools.vscode.workspace.textDocuments.some(doc => !doc.isClosed && doc.uri.toString() === uri.toString());
  const check = async values => {
    const error = values.name !== own.name || values.package !== file.package ? 'Keep the class name and package for this move.' :
      await occupied() ? `There is already a file '${name}'.` : undefined;
    return { block: !!error, error };
  };
  const answer = await tools.ask({ title: 'Move Inner to Upper Level', width: 440, focus: 'name', preview: true, foot: { id: 'open', label: 'Open in editor' }, items: [
    { kind: 'field', id: 'name', label: 'Class name:', value: own.name },
    { kind: 'field', id: 'package', label: 'Package name:', value: file.package, more: true, names: await javaPackages(root, file.package), packageRoot: root },
    { kind: 'check', id: 'outer', label: "Pass outer class' instance as a parameter", off: true },
    { kind: 'field', id: 'parameter', label: 'Parameter name:', value: '', off: true },
    { kind: 'row', gap: 5, items: [{ kind: 'check', id: 'comments', label: 'Search in comments and strings' }, { kind: 'check', id: 'texts', label: 'Search for text occurrences' }] }
  ] }, check);
  if (!answer) return;
  const { values } = answer;
  if ((await check(values)).block || values.outer) throw new Hint(CHANGED);
  await inputs.verify();
  const places = await callers(tools, session, outer, full, inputs, false);
  await inputs.findWords(usages, own, full, values);
  const preview = answer.action === 'preview' || inputs.words.length > 0;
  const beforeApply = async () => {
    inputs.fresh();
    await callers(tools, session, outer, full, inputs, true);
    if (await occupied()) throw new Hint(CHANGED);
    await inputs.verify();
  };
  const apply = async left => {
    const after = inputs.keeping(left), { owner, result } = separate(after(from), { path: own.path, uri: at.uri });
    const files = inputs.changes(row => row === from ? owner : updateCaller(row, after(row), full));
    await tools.write({ files, created: [{ uri, text: result }], resources: [], beforeApply }, { label: 'Move Inner to Upper Level' });
    if (values.open) await tools.vscode.window.showTextDocument(uri, { preview: false });
  };
  if (!preview) return apply([]);
  return tools.preview({ caption: `Class to be moved to ${file.package}`, name: own.name, detail: `of ${outer.fullName}`, icon: 'symbol-class',
    heading: 'References to be changed', places: [...await shown(places, 'type'), ...inputs.words] }, apply);
}

module.exports = { moveInnerUpper };
