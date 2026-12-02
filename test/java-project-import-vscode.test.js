'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { registerProjectImport } = require('../src/java/project-import-vscode');
const { reviewProjectSelection, verifyProjectReview } = require('../src/java/project-import');

test('Project tree context item opens its Java import review from resourceUri', async () => {
  const root = path.join(__dirname, 'fixtures', 'refactoring-v24-maven');
  const dialogs = [];
  const vscode = {
    window: {
      async showOpenDialog() { throw Error('Context item must not open the file picker.'); },
      async showWarningMessage(title, options) {
        dialogs.push({ title, options });
        return undefined;
      }
    },
    commands: { registerCommand() { return { dispose() {} }; } }
  };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({ javaHome: 'test JDK' }) },
    workspaceRoots: () => [], configuredJdks: () => [],
    resyncProject() { throw Error('Cancelled review must not start import.'); }
  });
  try {
    const result = await importer.importProject({
      contextValue: 'rocketbrain.project.directory',
      resourceUri: { scheme: 'file', fsPath: root }
    });
    assert.deepEqual(result, { status: 'cancelled', step: 'review' });
    assert.equal(dialogs.length, 1);
    assert.equal(dialogs[0].title, 'Review Java project import');
    assert.match(dialogs[0].options.detail, /Maven/);
    assert.match(dialogs[0].options.detail, /3 local declared modules/);
  } finally {
    importer.dispose();
  }
});

test('JDT Eclipse metadata does not invalidate an unchanged Maven import review', t => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-import-review-'));
  t.after(() => {
    assert.ok(parent.startsWith(os.tmpdir() + path.sep));
    fs.rmSync(parent, { recursive: true, force: true });
  });
  const root = path.join(parent, 'maven-spring');
  fs.cpSync(path.join(__dirname, 'fixtures', 'refactoring-v24-maven'), root, { recursive: true });
  const review = reviewProjectSelection(root);
  fs.writeFileSync(path.join(root, '.project'), '<projectDescription><name>generated</name></projectDescription>');
  assert.equal(verifyProjectReview(review).root, root);
  const sourceDirectory = path.join(root, 'src', 'main', 'java');
  fs.mkdirSync(sourceDirectory, { recursive: true });
  assert.throws(() => verifyProjectReview(review), /changed/);
  fs.rmSync(path.join(root, 'src'), { recursive: true, force: true });
  assert.equal(verifyProjectReview(review).root, root);
  const modulePom = path.join(root, 'rb24-app', 'pom.xml');
  const originalModulePom = fs.readFileSync(modulePom);
  fs.appendFileSync(modulePom, '\n<!-- changed child module -->\n');
  assert.throws(() => verifyProjectReview(review), /changed/);
  fs.writeFileSync(modulePom, originalModulePom);
  assert.equal(verifyProjectReview(review).root, root);
  const rootPom = path.join(root, 'pom.xml');
  const originalRootPom = fs.readFileSync(rootPom);
  fs.appendFileSync(rootPom, '\n<!-- changed after review -->\n');
  assert.throws(() => verifyProjectReview(review), /changed/);
  fs.writeFileSync(rootPom, originalRootPom);
  assert.equal(verifyProjectReview(review).root, root);
});

test('Gradle settings changes remain rejected after a review', t => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-gradle-review-'));
  t.after(() => {
    assert.ok(parent.startsWith(os.tmpdir() + path.sep));
    fs.rmSync(parent, { recursive: true, force: true });
  });
  const root = path.join(parent, 'gradle-spring');
  fs.cpSync(path.join(__dirname, 'fixtures', 'refactoring-multi'), root, {
    recursive: true, filter: source => !['.gradle', 'build', 'target'].includes(path.basename(source))
  });
  const review = reviewProjectSelection(root);
  fs.writeFileSync(path.join(root, '.project'), '<projectDescription><name>generated</name></projectDescription>');
  assert.equal(verifyProjectReview(review).root, root);
  fs.appendFileSync(path.join(root, 'settings.gradle'), '\n// changed after review\n');
  assert.throws(() => verifyProjectReview(review), /changed/);
});
