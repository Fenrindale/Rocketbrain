'use strict';

// Writes a new module: its own folder, and its place in the project it belongs to: <modules> of a Maven parent, the settings file of a
// Gradle build, or .idea/modules.xml (docs/desktop-03370-new-project.md).
const fs = require('node:fs/promises');
const path = require('node:path');
const { SaxesParser } = require('saxes');
const { gradleNames, layoutOf, moduleFile, quoted, slash, withModule, xml } = require('./project-layouts');
const { absolute, coded, fitVersions, folderName, inspectJdk, normalizeParts, wrapperFiles, writeLayout } = require('./new-project-core');

const MAX = 1024 * 1024;
const same = (left, right) => process.platform === 'win32' ? path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase() : path.resolve(left) === path.resolve(right);
const inside = (root, child) => { const relative = path.relative(root, child); return Boolean(relative) && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative); };

/** Where the parts of a POM are that a new module needs: its coordinates (or those of its own parent), <packaging> and <modules>. */
function readPom(text) {
  if (/<!\s*(?:DOCTYPE|ENTITY)/iu.test(text)) throw coded('unsupported-parent', 'The pom.xml of the parent has entities of its own.');
  const parser = new SaxesParser({ xmlns: true }), stack = [], facts = {}, modules = [];
  let packaging, list, close = -1, artifact = -1, start = 0;
  parser.on('opentagstart', () => { start = text.lastIndexOf('<', parser.position - 1); });
  parser.on('opentag', tag => {
    stack.push(tag.local);
    if (stack.length === 1 && tag.local !== 'project') throw coded('unsupported-parent', "The parent isn't a Maven project.");
    if (stack.length === 2 && tag.local === 'modules') list = { start, from: parser.position, empty: tag.isSelfClosing === true };
    if (stack.length === 2 && tag.local === 'packaging') packaging = { start, from: parser.position, empty: tag.isSelfClosing === true };
    if (stack.join('/') === 'project/modules/module') modules.push('');
  });
  parser.on('text', value => {
    const at = stack.join('/');
    if (/^project\/(?:parent\/)?(?:groupId|artifactId|version)$|^project\/packaging$/u.test(at)) facts[at.slice(8)] = (facts[at.slice(8)] ?? '') + value;
    if (at === 'project/modules/module') modules[modules.length - 1] += value;
  });
  parser.on('closetag', tag => {
    stack.pop(); const end = parser.position, before = tag.isSelfClosing ? end : text.lastIndexOf('<', end - 1);
    if (stack.length === 1 && tag.local === 'modules') Object.assign(list, { to: before, end });
    if (stack.length === 1 && tag.local === 'packaging') Object.assign(packaging, { to: before, end });
    if (stack.length === 1 && tag.local === 'artifactId') artifact = end;
    if (!stack.length) close = before;
  });
  try { parser.write(text).close(); } catch (error) { throw error.code ? error : coded('unsupported-parent', "The pom.xml of the parent can't be read."); }
  const fact = name => (facts[name] ?? facts[`parent/${name}`] ?? '').trim();
  return { groupId: fact('groupId'), artifactId: (facts.artifactId ?? '').trim(), version: fact('version'), packagingText: (facts.packaging ?? 'jar').trim(), packaging, list, modules: modules.map(item => item.trim()), close, artifact };
}

/** The POM of a parent with one more module. Maven takes modules only where the packaging is "pom". */
function withMavenModule(text, relative) {
  const pom = readPom(text), nl = text.includes('\r\n') ? '\r\n' : '\n', edits = [];
  if (!pom.groupId || !pom.artifactId || !pom.version) throw coded('unsupported-parent', 'The pom.xml of the parent names no group, artifact or version.');
  const step = /\n([ \t]+)<[^/!]/u.exec(text)?.[1] ?? '  ', entry = `<module>${xml(relative)}</module>`;
  if (!pom.modules.includes(relative)) {
    if (pom.list && !pom.list.empty) {
      const line = text.lastIndexOf('\n', pom.list.to - 1) + 1;
      edits.push(/^\s*$/u.test(text.slice(line, pom.list.to)) ? [line, line, `${step}${step}${entry}${nl}`] : [pom.list.to, pom.list.to, `${nl}${step}${step}${entry}${nl}${step}`]);
    } else {
      const block = `<modules>${nl}${step}${step}${entry}${nl}${step}</modules>`;
      if (pom.list) edits.push([pom.list.start, pom.list.end, block]);
      else { const line = text.lastIndexOf('\n', pom.close - 1) + 1; edits.push(/^\s*$/u.test(text.slice(line, pom.close)) ? [line, line, `${nl}${step}${block}${nl}`] : [pom.close, pom.close, `${nl}${step}${block}${nl}`]); }
    }
  }
  if (pom.packagingText !== 'pom') edits.push(pom.packaging && !pom.packaging.empty ? [pom.packaging.from, pom.packaging.to, 'pom'] : pom.packaging ? [pom.packaging.start, pom.packaging.end, '<packaging>pom</packaging>'] : [pom.artifact, pom.artifact, `${nl}${step}<packaging>pom</packaging>`]);
  let after = text; for (const [from, to, value] of edits.sort((a, b) => b[0] - a[0])) after = after.slice(0, from) + value + after.slice(to);
  return { text: after, parent: { groupId: pom.groupId, artifactId: pom.artifactId, version: pom.version } };
}

/** The settings file of a Gradle build with one more project. A folder outside of the build, or with another name, is named on its own line. */
function withGradleModule(text, dsl, relative, name) {
  const write = value => dsl === 'kotlin' ? JSON.stringify(value) : `'${quoted(value)}'`, include = value => dsl === 'kotlin' ? `include(${write(value)})` : `include ${write(value)}`;
  const parts = relative.split('/'), plain = parts.every(part => /^[\w.-]+$/u.test(part) && part !== '..') && parts.at(-1) === name, id = `:${plain ? parts.join(':') : name.replace(/[^\w.-]+/gu, '-')}`;
  const nl = text.includes('\r\n') ? '\r\n' : '\n', lines = [include(id), ...plain ? [] : [`project(${write(id)}).projectDir = file(${write(relative)})`]];
  return { text: text + (text && !text.endsWith('\n') ? nl : '') + lines.join(nl) + nl, id };
}

const exists = (io, file) => io.lstat(file).then(() => true, error => { if (error.code === 'ENOENT') return false; throw error; });
async function settingsOf(io, folder) {
  for (const dsl of ['kotlin', 'groovy']) { const file = path.join(folder, gradleNames(dsl).settings); if (await exists(io, file)) return { file, dsl }; }
  return undefined;
}

/**
 * `input`: {root, kind, name, parent (the folder it is made in), buildSystem, gradleDsl, jdkHome, sdk, groupId, artifactId, addSampleCode,
 * compact, under (the folder of the Maven module or Gradle project it is put under), moduleName, contentRoot, moduleFolder}.
 */
async function prepareNewModule(input, io = fs) {
  const root = absolute(input?.root, 'The project'), name = folderName(input.name, 'The name'), parts = normalizeParts({ ...input, moduleName: input.buildSystem === 'intellij' ? input.moduleName || name : undefined }), own = parts.buildSystem === 'intellij';
  const target = own && String(input.contentRoot ?? '').trim() ? absolute(input.contentRoot, 'The content root') : path.join(absolute(input.parent, 'The location'), name);
  if (same(target, root)) throw coded('invalid-request', 'A module needs a folder of its own.');
  const jdkHome = absolute(input.jdkHome, 'The JDK'), module = fitVersions({ ...parts, name, module: true, jdkHome, javaVersion: await inspectJdk(jdkHome, io), sdk: String(input.sdk ?? '') });
  const read = async file => {
    const stat = await io.lstat(file); if (!stat.isFile() || stat.size > MAX) throw coded('unsupported-parent', `${path.basename(file)} can't be changed.`);
    const text = await io.readFile(file, 'utf8'); if (text.includes('\ufffd')) throw coded('unsupported-parent', `${path.basename(file)} isn't written in UTF-8.`);
    return text;
  };
  // The one file outside the module that is changed, with its text before and after.
  let change, iml; const under = input.under && !own ? absolute(input.under, 'The parent') : undefined;
  if (parts.buildSystem === 'maven' && under) {
    const file = path.join(under, 'pom.xml'), before = await read(file), made = withMavenModule(before, slash(path.relative(under, target)));
    module.parent = { ...made.parent, relativePath: slash(path.relative(target, file)) }; change = { file, before, after: made.text };
  } else if (parts.buildSystem === 'gradle' && under) {
    const found = await settingsOf(io, under); if (!found) throw coded('unsupported-parent', 'The parent has no settings file of Gradle.');
    const before = await read(found.file); change = { file: found.file, before, after: withGradleModule(before, found.dsl, slash(path.relative(under, target)), name).text }; module.parent = true;
  } else if (own) {
    const folder = String(input.moduleFolder ?? '').trim() ? absolute(input.moduleFolder, 'The module file location') : target, list = path.join(root, '.idea', 'modules.xml');
    iml = path.join(folder, `${parts.moduleName}.iml`); if (await exists(io, iml)) throw coded('invalid-request', `${path.basename(iml)} is there already.`);
    const shown = inside(root, iml) ? `$PROJECT_DIR$/${slash(path.relative(root, iml))}` : slash(iml), before = await exists(io, list) ? await read(list) : undefined;
    change = { file: list, before, after: withModule(before, shown) };
  }
  const layout = layoutOf(module), sdk = input.ownSdk === true ? module.sdk : undefined;
  // The .iml may lie beside its folder: then it names the folder itself.
  if (iml) layout.files.unshift([slash(path.relative(target, iml)), moduleFile({ sdk, content: same(path.dirname(iml), target) ? undefined : inside(path.dirname(iml), target) ? `$MODULE_DIR$/${slash(path.relative(path.dirname(iml), target))}` : slash(target) })]);
  return { root, target, module, layout, change, iml, under };
}

async function createNewModule(input, options = {}) {
  const io = options.fs || fs;
  try {
    const { target, module, layout, change, iml, under } = await prepareNewModule(input, io), copies = module.buildSystem === 'gradle' && !under ? wrapperFiles(options.wrapper) : [];
    const { kept, takeBack } = await writeLayout(target, layout, { io, signal: options.signal, copies });
    const build = module.buildSystem === 'intellij' ? undefined : path.join(target, module.buildSystem === 'maven' ? 'pom.xml' : gradleNames(module.gradleDsl).build);
    if (change) {
      try {
        await io.mkdir(path.dirname(change.file), { recursive: true });
        if (options.write) await options.write(change);
        else { if (change.before !== undefined && await io.readFile(change.file, 'utf8') !== change.before) throw coded('parent-changed', `${path.basename(change.file)} was changed in the meantime.`); await io.writeFile(change.file, change.after); }
      } catch (error) { await takeBack(); throw error; }
    }
    return { status: 'created', location: target, model: module.buildSystem, release: module.javaVersion, kept, ...build ? { build } : {}, ...iml ? { iml } : {}, ...under ? { under } : {} };
  } catch (error) {
    if (error.code === 'cancelled') return { status: 'cancelled' };
    const known = ['invalid-request', 'not-a-folder', 'unsupported-parent', 'parent-changed'].includes(error.code);
    return { status: 'failed', code: known ? error.code : 'creation-failed', message: known ? error.message : `The module could not be written: ${error.code ?? error.message}.` };
  }
}

module.exports = { createNewModule, inside, readPom, same, settingsOf, withGradleModule, withMavenModule };
