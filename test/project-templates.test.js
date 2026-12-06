'use strict';

const assert = require('node:assert/strict');
const fsSync = require('node:fs');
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
  await fs.mkdir(path.join(source, 'src', 'main', 'resources', 'build'), {recursive: true});
  await fs.mkdir(path.join(source, '.git'), {recursive: true});
  await fs.mkdir(path.join(source, 'build'), {recursive: true});
  await fs.mkdir(path.join(source, 'module', 'target'), {recursive: true});
  await fs.writeFile(path.join(source, '.idea', 'misc.xml'), '<project name="Original"/>');
  await fs.writeFile(path.join(source, 'pom.xml'), '<project><artifactId>original</artifactId></project>');
  await fs.writeFile(path.join(source, 'src', 'main', 'java', 'App.java'), 'class App {}\n');
  await fs.writeFile(path.join(source, 'src', 'main', 'resources', 'build', 'config.json'), '{"source":true}\n');
  await fs.writeFile(path.join(source, '.git', 'config'), 'remote=private');
  await fs.writeFile(path.join(source, 'build', 'output.class'), 'generated');
  await fs.writeFile(path.join(source, 'module', 'pom.xml'), '<project/>');
  await fs.writeFile(path.join(source, 'module', 'target', 'output.class'), 'generated');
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
  assert.equal(await fs.readFile(path.join(location, 'src', 'main', 'resources', 'build', 'config.json'), 'utf8'),
    '{"source":true}\n');
  assert.equal(await fs.readFile(path.join(location, '.idea', 'misc.xml'), 'utf8'), '<project name="Original"/>');
  await assert.rejects(fs.stat(path.join(location, '.git')));
  await assert.rejects(fs.stat(path.join(location, 'build')));
  await assert.rejects(fs.stat(path.join(location, 'module', 'target')));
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

test('new projects cannot be created inside template or application storage', async t => {
  const {root, storage, source} = await fixture(t);
  const saved = await saveProjectTemplate(storage, {sourceRoot: source, name: 'Starter'});
  assert.equal(saved.status, 'saved');
  const tree = path.join(storage, 'projectTemplates', saved.template.id, 'project');
  const nested = {templateId: saved.template.id, name: 'Nested', location: path.join(tree, 'Nested')};
  const reviewed = await reviewTemplateProject(storage, nested);
  assert.equal(reviewed.status, 'failed');
  assert.match(reviewed.message, /outside Rocketbrain application storage/);
  assert.equal((await createTemplateProject(storage, nested, {reviewId: reviewed.reviewId})).status, 'failed');
  await assert.rejects(fs.stat(nested.location));
  const sibling = {templateId: saved.template.id, name: 'Sibling', location: path.join(storage, 'Sibling')};
  assert.equal((await reviewTemplateProject(storage, sibling)).status, 'failed');
  const alias = path.join(root, 'template-alias');
  await fs.symlink(tree, alias, 'junction');
  const viaAlias = {templateId: saved.template.id, name: 'Alias',
    location: path.join(alias, 'src', 'main', 'resources', 'Alias')};
  assert.match((await reviewTemplateProject(storage, viaAlias)).message,
    /outside Rocketbrain application storage/);
  const outside = {templateId: saved.template.id, name: 'Outside', location: path.join(root, 'Outside')};
  const outsideReview = await reviewTemplateProject(storage, outside);
  assert.equal(outsideReview.status, 'ready');
  assert.equal((await createTemplateProject(storage, outside, {reviewId: outsideReview.reviewId})).status, 'created');
  await assert.rejects(fs.stat(path.join(outside.location, 'Nested')));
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

test('new Java project location picker starts at the chosen parent or saved project default', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-new-project-picker-'));
  t.after(() => fs.rm(root, {recursive: true, force: true}));
  const chosen = path.join(root, 'chosen');
  await fs.mkdir(chosen);
  const dialogs = [], handlers = new Map();
  const vscode = {
    Uri: {file: fsPath => ({fsPath})},
    workspace: {getConfiguration: section => {
      assert.equal(section, 'rocketbrain.java.newProject');
      return {get: key => key === 'defaultParent' ? root : undefined};
    }},
    window: {async showOpenDialog(options) {dialogs.push(options); return undefined;}},
    commands: {registerCommand(id, handler) {handlers.set(id, handler); return {dispose() {handlers.delete(id);}};}}
  };
  const registration = registerNewProject(vscode);
  t.after(() => registration.dispose());
  await handlers.get(COMMANDS.pickParent)(chosen);
  assert.equal(dialogs.at(-1).defaultUri.fsPath, chosen);
  await handlers.get(COMMANDS.pickParent)();
  assert.equal(dialogs.at(-1).defaultUri.fsPath, root);
  await handlers.get(COMMANDS.pickParent)(path.join(root, 'missing'));
  assert.equal(dialogs.at(-1).defaultUri.fsPath, root, 'stale wizard location falls back to the saved default');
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

test('template copy refuses an ancestor replaced by a junction after inventory collection', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-template-race-'));
  t.after(() => fs.rm(root, {recursive: true, force: true}));
  const source = path.join(root, 'source'), storage = path.join(root, 'storage');
  const sourceDirectory = path.join(source, 'zdir'), backup = path.join(source, 'zdir-original');
  const outside = path.join(root, 'outside');
  await fs.mkdir(sourceDirectory, {recursive: true}); await fs.mkdir(outside);
  await fs.writeFile(path.join(source, 'a.txt'), 'first');
  await fs.writeFile(path.join(sourceDirectory, 'secret.txt'), 'inside');
  await fs.writeFile(path.join(outside, 'secret.txt'), 'external');
  let swapped = false;
  try {
    const result = await saveProjectTemplate(storage, {sourceRoot: source, name: 'Race'}, {
      onProgress(progress) {
        if (progress.file !== 'a.txt') return;
        fsSync.renameSync(sourceDirectory, backup);
        fsSync.symlinkSync(outside, sourceDirectory, 'junction');
        swapped = true;
      },
    });
    assert.equal(swapped, true);
    assert.equal(result.status, 'failed');
    assert.match(result.message, /changed during copying/);
    assert.deepEqual(await listProjectTemplates(storage), []);
    assert.deepEqual(await fs.readdir(path.join(storage, 'projectTemplates')), []);
  } finally {
    if (swapped) { fsSync.unlinkSync(sourceDirectory); fsSync.renameSync(backup, sourceDirectory); }
  }
});
