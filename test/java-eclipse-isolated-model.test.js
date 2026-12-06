'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { reviewEclipseWorkspace } = require('../src/java/project-import');
const { reviewEclipseIsolatedModel, createEclipseIsolatedModel } = require('../src/java/eclipse-isolated-model');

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

test('isolation rejects custom Eclipse builders instead of discarding them', t => {
  const f = fixture(t, { builder: 'fixture.codegen.builder' });
  const review = reviewEclipseWorkspace(f.workspace);
  assert.throws(() => reviewEclipseIsolatedModel(review, 'app'), /Custom Eclipse builders/);
});
