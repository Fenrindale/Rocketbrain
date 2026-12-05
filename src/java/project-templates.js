'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,79}$/u;
const OMIT_EVERYWHERE = new Set(['.git', '.gradle', 'node_modules']);
const OMIT_BUILD_OUTPUT = new Set(['build', 'target', 'out']);
const BUILD_DESCRIPTORS = new Set(['pom.xml', 'build.gradle', 'build.gradle.kts']);
const MAX_FILES = 20000;
const MAX_BYTES = 1024 * 1024 * 1024;
const MAX_FILE_BYTES = 128 * 1024 * 1024;

function fail(code, message) { return {status: 'failed', code, message}; }
function cleanName(value) {
  const name = String(value || '').trim();
  if (!NAME.test(name) || /[. ]$/u.test(name)) throw Error('Choose a template name without path characters.');
  return name;
}
function cleanDescription(value) {
  const description = String(value || '').trim();
  if (description.length > 4000 || /\0/u.test(description)) throw Error('The template description is too long.');
  return description;
}
function templateHome(storage) {
  if (!path.isAbsolute(storage) || path.resolve(storage) === path.parse(storage).root) {
    throw Error('The project template storage folder is unavailable.');
  }
  return path.join(path.resolve(storage), 'projectTemplates');
}
function templateDirectory(home, id) {
  if (!ID.test(id)) throw Error('Choose a saved project template.');
  const target = path.resolve(home, id);
  if (path.dirname(target) !== path.resolve(home)) throw Error('The template path is invalid.');
  return target;
}
function projectDestination(location) {
  if (typeof location !== 'string' || !path.isAbsolute(location) || /[\0\r\n]/u.test(location)) {
    throw Error('Choose an absolute new project location.');
  }
  const destination = path.resolve(location);
  if (destination === path.parse(destination).root) throw Error('Choose a project folder below a drive root.');
  return destination;
}
function isWithin(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return relative === '' || relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}
async function assertDestinationOutsideStorage(storage, destination) {
  const parentPath = path.dirname(destination);
  const parent = await fs.lstat(parentPath);
  if (!parent.isDirectory() || parent.isSymbolicLink()) throw Error('The new project parent is not a directory.');
  const storagePath = path.resolve(storage);
  const parentReal = await fs.realpath(parentPath);
  const storageReal = await fs.realpath(storagePath);
  if (isWithin(storagePath, destination) || isWithin(storageReal, path.join(parentReal, path.basename(destination)))) {
    throw Error('Choose a project location outside Rocketbrain application storage.');
  }
}
async function missing(destination) {
  try { await fs.lstat(destination); return false; }
  catch (error) { if (error.code === 'ENOENT') return true; throw error; }
}
async function collectTree(root, signal) {
  const files = [], directories = [];
  let bytes = 0;
  const rootReal = await fs.realpath(root);
  async function visit(relative) {
    if (signal?.aborted) throw Error('Project template operation cancelled.');
    await assertSourcePath(root, relative, rootReal, 'directory');
    const entries = await fs.readdir(path.join(root, relative), {withFileTypes: true});
    const isBuildRoot = !relative || entries.some(entry => BUILD_DESCRIPTORS.has(entry.name) && entry.isFile());
    for (const entry of entries) {
      if (signal?.aborted) throw Error('Project template operation cancelled.');
      if (entry.name === '.' || entry.name === '..') continue;
      const child = path.join(relative, entry.name);
      const stat = await fs.lstat(path.join(root, child));
      if (stat.isSymbolicLink()) throw Error(`Project template cannot include a symbolic link: ${child}`);
      if (stat.isDirectory()) {
        if (OMIT_EVERYWHERE.has(entry.name) || isBuildRoot && OMIT_BUILD_OUTPUT.has(entry.name)) continue;
        directories.push(child);
        await visit(child);
      } else if (stat.isFile()) {
        if (stat.size > MAX_FILE_BYTES) throw Error(`Project template file is too large: ${child}`);
        bytes += stat.size;
        files.push(child);
        if (files.length > MAX_FILES || bytes > MAX_BYTES) {
          throw Error('Project template exceeds the supported file or size limit.');
        }
      } else throw Error(`Project template cannot include this file type: ${child}`);
    }
  }
  await visit('');
  return {files, directories, bytes, rootReal};
}
async function assertSourcePath(root, relative, rootReal, kind) {
  const rootStat = await fs.lstat(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink() || await fs.realpath(root) !== rootReal) {
    throw Error('The project source changed during copying.');
  }
  let current = root;
  const parts = relative ? relative.split(path.sep) : [];
  for (const [index, part] of parts.entries()) {
    current = path.join(current, part);
    const stat = await fs.lstat(current);
    const resolved = await fs.realpath(current);
    const last = index === parts.length - 1;
    if (stat.isSymbolicLink() || !isWithin(rootReal, resolved) ||
        (last && kind === 'file' ? !stat.isFile() : !stat.isDirectory())) {
      throw Error(`Project source path changed during copying: ${relative}`);
    }
  }
}
async function copyTree(source, destination, inventory, options = {}) {
  for (const directory of inventory.directories) {
    if (options.signal?.aborted) throw Error('Project template operation cancelled.');
    await assertSourcePath(source, directory, inventory.rootReal, 'directory');
    await fs.mkdir(path.join(destination, directory));
  }
  for (const [index, file] of inventory.files.entries()) {
    if (options.signal?.aborted) throw Error('Project template operation cancelled.');
    const sourceFile = path.join(source, file);
    await assertSourcePath(source, file, inventory.rootReal, 'file');
    await fs.copyFile(sourceFile, path.join(destination, file));
    await assertSourcePath(source, file, inventory.rootReal, 'file');
    options.onProgress?.({phase: 'writing', file, completed: index + 1, total: inventory.files.length});
  }
}
async function readTemplate(home, id) {
  const directory = templateDirectory(home, id);
  const stat = await fs.lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('The saved project template is unavailable.');
  const metadata = JSON.parse(await fs.readFile(path.join(directory, 'template.json'), 'utf8'));
  if (metadata.id !== id || !NAME.test(metadata.name) || typeof metadata.description !== 'string') {
    throw Error('The saved project template metadata is invalid.');
  }
  const tree = path.join(directory, 'project');
  const treeStat = await fs.lstat(tree);
  if (!treeStat.isDirectory() || treeStat.isSymbolicLink()) throw Error('The saved project template files are missing.');
  return {directory, tree, metadata};
}
async function listProjectTemplates(storage) {
  const home = templateHome(storage);
  let entries;
  try { entries = await fs.readdir(home, {withFileTypes: true}); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const result = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !ID.test(entry.name)) continue;
    try {
      const {metadata} = await readTemplate(home, entry.name);
      result.push({id: metadata.id, name: metadata.name, description: metadata.description,
        sourceProjectName: metadata.sourceProjectName, createdAt: metadata.createdAt});
    } catch { /* A damaged template cannot be selected. */ }
  }
  return result.sort((a, b) => a.name.localeCompare(b.name));
}
async function saveProjectTemplate(storage, input, options = {}) {
  let stage;
  try {
    const home = templateHome(storage);
    const source = projectDestination(input?.sourceRoot);
    const stat = await fs.lstat(source);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('Choose an open local project folder.');
    const name = cleanName(input?.name), description = cleanDescription(input?.description);
    if ((await listProjectTemplates(storage)).some(template => template.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      throw Error('A project template with this name already exists.');
    }
    const sourceReal = await fs.realpath(source);
    await fs.mkdir(home, {recursive: true});
    const homeReal = await fs.realpath(home);
    if (homeReal === sourceReal || homeReal.startsWith(sourceReal + path.sep)) {
      throw Error('The project template storage folder cannot be inside the source project.');
    }
    const inventory = await collectTree(sourceReal, options.signal);
    const id = crypto.randomUUID();
    const candidate = path.join(home, `.staging-${id}`);
    await fs.mkdir(candidate);
    stage = candidate;
    await fs.mkdir(path.join(stage, 'project'));
    await copyTree(sourceReal, path.join(stage, 'project'), inventory, options);
    if (options.signal?.aborted) throw Error('Project template operation cancelled.');
    const metadata = {schemaVersion: 1, id, name, description,
      sourceProjectName: path.basename(sourceReal), createdAt: new Date().toISOString(),
      fileCount: inventory.files.length, bytes: inventory.bytes};
    await fs.writeFile(path.join(stage, 'template.json'), JSON.stringify(metadata, null, 2) + '\n', {flag: 'wx'});
    if (options.signal?.aborted) throw Error('Project template operation cancelled.');
    await fs.rename(stage, templateDirectory(home, id));
    stage = undefined;
    return {status: 'saved', template: metadata};
  } catch (error) {
    if (options.signal?.aborted) return {status: 'cancelled'};
    return fail('template-save-failed', error instanceof Error ? error.message : String(error));
  } finally {
    if (stage) await fs.rm(stage, {recursive: true, force: true});
  }
}
async function reviewTemplateProject(storage, input) {
  try {
    const home = templateHome(storage);
    const {metadata} = await readTemplate(home, input?.templateId);
    const name = cleanName(input?.name), destination = projectDestination(input?.location);
    await assertDestinationOutsideStorage(storage, destination);
    if (!(await missing(destination))) throw Error('The new project folder already exists.');
    const reviewId = crypto.createHash('sha256').update(JSON.stringify({id: metadata.id, createdAt: metadata.createdAt,
      name, destination})).digest('hex');
    return {status: 'ready', reviewId, location: destination, name};
  } catch (error) { return fail('template-review-failed', error instanceof Error ? error.message : String(error)); }
}
async function createTemplateProject(storage, input, options = {}) {
  let stage;
  try {
    const review = await reviewTemplateProject(storage, input);
    if (review.status !== 'ready' || review.reviewId !== options.reviewId) {
      throw Error(review.message || 'Review the template project before creating it.');
    }
    const home = templateHome(storage);
    const {tree} = await readTemplate(home, input.templateId);
    const inventory = await collectTree(tree, options.signal);
    const destination = review.location;
    await assertDestinationOutsideStorage(storage, destination);
    const candidate = path.join(path.dirname(destination), `.rocketbrain-template-${crypto.randomUUID()}`);
    await fs.mkdir(candidate);
    stage = candidate;
    await copyTree(tree, stage, inventory, options);
    if (options.signal?.aborted) throw Error('Project template operation cancelled.');
    await assertDestinationOutsideStorage(storage, destination);
    if (!(await missing(destination))) throw Error('The new project folder already exists.');
    await fs.rename(stage, destination);
    stage = undefined;
    return {status: 'created', location: destination};
  } catch (error) {
    if (options.signal?.aborted) return {status: 'cancelled'};
    return fail('template-create-failed', error instanceof Error ? error.message : String(error));
  } finally {
    if (stage) await fs.rm(stage, {recursive: true, force: true});
  }
}
async function deleteProjectTemplate(storage, id) {
  try {
    const home = templateHome(storage);
    const {directory} = await readTemplate(home, id);
    const homeReal = await fs.realpath(home);
    const target = await fs.realpath(directory);
    if (path.dirname(target) !== homeReal) throw Error('The project template path changed.');
    await fs.rm(target, {recursive: true});
    return {status: 'deleted', id};
  } catch (error) { return fail('template-delete-failed', error instanceof Error ? error.message : String(error)); }
}

module.exports = {listProjectTemplates, saveProjectTemplate, reviewTemplateProject,
  createTemplateProject, deleteProjectTemplate};
