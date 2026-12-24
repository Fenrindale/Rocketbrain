'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { reviewEclipseWorkspace } = require('../src/java/project-import');
const { createHash } = require('node:crypto');
const { reviewEclipseIsolatedModel, createEclipseIsolatedModel, validEclipseIsolatedModel } = require('../src/java/eclipse-isolated-model');

function fixture(t, { sourceEntry = '<classpathentry kind="src" path="src"/>',
  builder = 'org.eclipse.jdt.core.javabuilder' } = {}) {
  const parent = fs.realpathSync.native(os.tmpdir());
  const scratch = fs.realpathSync.native(fs.mkdtempSync(path.join(parent, 'rb-eclipse-model-unit-')));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync.native(scratch)), parent);
    assert.match(path.basename(scratch), /^rb-eclipse-model-unit-/);
    fs.rmSync(scratch, { recursive: true, force: true });
  });
  const workspace = path.join(scratch, 'original');
  const project = path.join(workspace, 'app');
  fs.mkdirSync(path.join(project, 'src'), { recursive: true });
  const projectFile = path.join(project, '.project');
  const classpathFile = path.join(project, '.classpath');
  fs.writeFileSync(projectFile, '<?xml version="1.0" encoding="UTF-8"?>' +
    '<projectDescription><name>app</name><comment></comment><projects></projects>' +
    `<buildSpec><buildCommand><name>${builder}</name><arguments></arguments></buildCommand></buildSpec>` +
    '<natures><nature>org.eclipse.jdt.core.javanature</nature></natures></projectDescription>');
  fs.writeFileSync(classpathFile, '<?xml version="1.0" encoding="UTF-8"?>' +
    `<classpath>${sourceEntry}<classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER"/>` +
    '<classpathentry kind="output" path="bin"/></classpath>');
  return { scratch, workspace, project, projectFile, classpathFile };
}

test('isolation refuses Eclipse classpath semantics it cannot preserve', t => {
  const f = fixture(t, { sourceEntry: '<classpathentry kind="src" path="src" excluding="generated/**"/>' });
  const review = reviewEclipseWorkspace(f.workspace);
  assert.throws(() => reviewEclipseIsolatedModel(review, 'app'), /unsupported attributes/);
  assert.equal(fs.existsSync(path.join(f.scratch, 'storage')), false);
});

test('isolation rejects stale review and storage inside the source workspace before writing', t => {
  const f = fixture(t);
  const review = reviewEclipseWorkspace(f.workspace);
  const plan = reviewEclipseIsolatedModel(review, 'app');
  assert.throws(() => createEclipseIsolatedModel(plan, path.join(f.project, 'cache')),
    /outside the original workspace/);
  assert.equal(fs.existsSync(path.join(f.project, 'cache')), false);
  fs.appendFileSync(f.classpathFile, '\n<!-- changed after review -->\n');
  assert.throws(() => createEclipseIsolatedModel(plan, path.join(f.scratch, 'storage')),
    /changed.*Review/i);
  assert.equal(fs.existsSync(path.join(f.scratch, 'storage')), false);
});

test('a separate model that 0.493 made stays the model of its project after the update', t => {
  const f = fixture(t), storage = path.join(f.scratch, 'storage'), review = reviewEclipseWorkspace(f.workspace);
  const made = createEclipseIsolatedModel(reviewEclipseIsolatedModel(review, 'app'), storage);
  const sha = value => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex'), bytes = file => sha(fs.readFileSync(file, 'utf8'));
  // The .project was known by its bytes then, and the model has a name that comes of it.
  const [{ sourceRoots, libraries, projectReferences, unsupported }] = review.projects;
  const reviewId = sha([review.root, [['app', 'app', bytes(f.projectFile), bytes(f.classpathFile), sourceRoots, libraries, projectReferences, unsupported]], [], []]);
  const projectName = 'rb-eclipse-' + sha(`${f.project}\0${reviewId}`).slice(0, 16), shadow = path.join(made.projectRoot, '.project'), text = fs.readFileSync(shadow, 'utf8').replace(made.projectName, projectName);
  fs.writeFileSync(shadow, text);
  const record = { ...made, root: f.project, mode: 'isolated', reviewId, projectName, shadowProjectSha256: sha(text) }, isValid = () => validEclipseIsolatedModel(record, storage, [f.project]);
  assert.notEqual(reviewId, made.reviewId); assert.equal(isValid(), true);
  fs.mkdirSync(path.join(f.project, 'more'));
  fs.writeFileSync(f.classpathFile, fs.readFileSync(f.classpathFile, 'utf8').replace('<classpathentry kind="con"', '<classpathentry kind="src" path="more"/>$&'));
  assert.equal(isValid(), false);
});

test('isolation rejects custom Eclipse builders instead of discarding them', t => {
  const f = fixture(t, { builder: 'fixture.codegen.builder' });
  const review = reviewEclipseWorkspace(f.workspace);
  assert.throws(() => reviewEclipseIsolatedModel(review, 'app'), /Custom Eclipse builders/);
});
