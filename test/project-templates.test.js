'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {listProjectTemplates, saveProjectTemplate, reviewTemplateProject,
  createTemplateProject, deleteProjectTemplate} = require('../src/java/project-templates');
const {COMMANDS, registerNewProject} = require('../src/java/new-project-vscode');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-project-template-'));
  t.after(() => fs.rm(root, {recursive: true, force: true}));
  const storage = path.join(root, 'storage');
  const source = path.join(root, 'original');
  await fs.mkdir(path.join(source, '.idea'), {recursive: true});
  await fs.mkdir(path.join(source, 'src', 'main', 'java'), {recursive: true});
  await fs.mkdir(path.join(source, '.git'), {recursive: true});
  await fs.mkdir(path.join(source, 'build'), {recursive: true});
  await fs.writeFile(path.join(source, '.idea', 'misc.xml'), '<project name="Original"/>');
  await fs.writeFile(path.join(source, 'pom.xml'), '<project><artifactId>original</artifactId></project>');
  await fs.writeFile(path.join(source, 'src', 'main', 'java', 'App.java'), 'class App {}\n');
  await fs.writeFile(path.join(source, '.git', 'config'), 'remote=private');
  await fs.writeFile(path.join(source, 'build', 'output.class'), 'generated');
  return {root, storage, source};
}

test('saved local project template appears in New Project and recreates source and .idea settings', async t => {
  const {root, storage, source} = await fixture(t);
  const saved = await saveProjectTemplate(storage, {sourceRoot: source, name: 'Starter', description: 'Java setup'});
  assert.equal(saved.status, 'saved');
  const listed = await listProjectTemplates(storage);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].name, 'Starter');
  assert.equal(listed[0].description, 'Java setup');
  const location = path.join(root, 'NewApp');
  const request = {templateId: saved.template.id, name: 'NewApp', location};
  const review = await reviewTemplateProject(storage, request);
  assert.equal(review.status, 'ready');
  const created = await createTemplateProject(storage, request, {reviewId: review.reviewId});
  assert.deepEqual(created, {status: 'created', location});
  assert.equal(await fs.readFile(path.join(location, 'src', 'main', 'java', 'App.java'), 'utf8'), 'class App {}\n');
  assert.equal(await fs.readFile(path.join(location, '.idea', 'misc.xml'), 'utf8'), '<project name="Original"/>');
  await assert.rejects(fs.stat(path.join(location, '.git')));
  await assert.rejects(fs.stat(path.join(location, 'build')));
  assert.equal((await reviewTemplateProject(storage, request)).status, 'failed', 'destination cannot be overwritten');
});

test('review is required, duplicate names are rejected, and deleting removes only the selected template', async t => {
  const {root, storage, source} = await fixture(t);
  const first = await saveProjectTemplate(storage, {sourceRoot: source, name: 'Starter'});
  const second = await saveProjectTemplate(storage, {sourceRoot: source, name: 'Another'});
  assert.equal(first.status, 'saved'); assert.equal(second.status, 'saved');
  assert.equal((await saveProjectTemplate(storage, {sourceRoot: source, name: 'starter'})).status, 'failed');
  const location = path.join(root, 'NewApp');
  const request = {templateId: first.template.id, name: 'NewApp', location};
  assert.equal((await createTemplateProject(storage, request, {reviewId: 'forged'})).status, 'failed');
  await assert.rejects(fs.stat(location));
  assert.equal((await deleteProjectTemplate(storage, first.template.id)).status, 'deleted');
  assert.deepEqual((await listProjectTemplates(storage)).map(item => item.name), ['Another']);
  assert.equal((await deleteProjectTemplate(storage, '../../outside')).status, 'failed');
  assert.equal((await fs.stat(source)).isDirectory(), true);
});

test('cancelled creation removes its temporary copy and does not create a project', async t => {
  const {root, storage, source} = await fixture(t);
  const saved = await saveProjectTemplate(storage, {sourceRoot: source, name: 'Starter'});
  const location = path.join(root, 'Cancelled');
  const request = {templateId: saved.template.id, name: 'Cancelled', location};
  const review = await reviewTemplateProject(storage, request);
  const abort = new AbortController();
  const result = await createTemplateProject(storage, request, {reviewId: review.reviewId,
    signal: abort.signal, onProgress() {abort.abort();}});
  assert.equal(result.status, 'cancelled');
  await assert.rejects(fs.stat(location));
  assert.equal((await fs.readdir(root)).some(name => name.startsWith('.rocketbrain-template-')), false);
});

test('cancelled save removes staging files and leaves the template list unchanged', async t => {
  const {storage, source} = await fixture(t);
  const abort = new AbortController();
  const result = await saveProjectTemplate(storage, {sourceRoot: source, name: 'Cancelled'},
    {signal: abort.signal, onProgress() {abort.abort();}});
  assert.equal(result.status, 'cancelled');
  assert.deepEqual(await listProjectTemplates(storage), []);
  assert.deepEqual(await fs.readdir(path.join(storage, 'projectTemplates')), []);
});

test('desktop commands gate save on trusted selected local folder and reuse a template through review/create', async t => {
  const {root, storage, source} = await fixture(t);
  const handlers = new Map();
  const workspace = {isTrusted: false, workspaceFolders: [{name: 'Original', uri: {scheme: 'file', fsPath: source}}]};
  const vscode = {
    workspace,
    commands: {registerCommand(id, handler) {handlers.set(id, handler); return {dispose() {handlers.delete(id);}};}},
  };
  const registration = registerNewProject(vscode, {context: {globalStorageUri: {fsPath: storage}}});
  t.after(() => registration.dispose());
  const run = (name, input) => handlers.get(name)(input);
  assert.equal((await run(COMMANDS.templateSave, {sourceRoot: source, name: 'Starter'})).status, 'failed');
  workspace.isTrusted = true;
  assert.equal((await run(COMMANDS.templateSave, {sourceRoot: root, name: 'Starter'})).status, 'failed');
  const saved = await run(COMMANDS.templateSave, {sourceRoot: source, name: 'Starter'});
  assert.equal(saved.status, 'saved');
  assert.equal((await run(COMMANDS.templateList)).length, 1);
  const location = path.join(root, 'CommandCreated');
  const request = {kind: 'template', templateId: saved.template.id, name: 'CommandCreated', location};
  const reviewed = await run(COMMANDS.review, request);
  assert.equal(reviewed.status, 'ready');
  const created = await run(COMMANDS.create, {request, reviewId: reviewed.reviewId});
  assert.equal(created.status, 'created');
  assert.equal(await fs.readFile(path.join(location, 'pom.xml'), 'utf8'),
    '<project><artifactId>original</artifactId></project>');
});

test('template capture refuses links that could escape the selected project', async t => {
  const {root, storage, source} = await fixture(t);
  const outside = path.join(root, 'outside');
  await fs.mkdir(outside);
  try { await fs.symlink(outside, path.join(source, 'outside-link'), 'junction'); }
  catch (error) { if (error.code === 'EPERM') return t.skip('symlink privilege unavailable'); throw error; }
  const result = await saveProjectTemplate(storage, {sourceRoot: source, name: 'Unsafe'});
  assert.equal(result.status, 'failed');
  assert.match(result.message, /symbolic link/);
  assert.equal((await listProjectTemplates(storage)).length, 0);
});
