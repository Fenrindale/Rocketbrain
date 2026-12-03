'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { registerProjectImport } = require('../src/java/project-import-vscode');
const { reviewProjectSelection, verifyProjectReview } = require('../src/java/project-import');

test('Home Open requests the observed Windows project chooser and cancel leaves the window unchanged', async () => {
  const dialogs = [];
  const vscode = {
    window: { async showOpenDialog(options) { dialogs.push(options); return undefined; } },
    commands: { registerCommand() { return { dispose() {} }; } }
  };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({}) }, workspaceRoots: () => [], configuredJdks: () => []
  });
  try {
    assert.deepEqual(await importer.openProject(), { status: 'cancelled', step: 'selection' });
    assert.deepEqual(dialogs, [{ title: 'Open File or Project', openLabel: 'Select Folder',
      canSelectFiles: true, canSelectFolders: true, canSelectMany: false }]);
  } finally { importer.dispose(); }
});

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

test('single-model Maven Open and Import ask project trust before review or Java execution', async () => {
  const root = path.join(__dirname, 'fixtures', 'java', 'maven');
  for (const status of ['cancelled', 'safe-mode', 'trusted']) {
    const events = [];
    const vscode = {
      Uri: { file: fsPath => ({ fsPath }) },
      workspace: { isTrusted: false },
      window: {
        async showWarningMessage(title) { events.push(['warning', title]); return undefined; },
        async showQuickPick() { throw Error('A single Maven model must not show a model picker.'); },
      },
      commands: {
        registerCommand() { return { dispose() {} }; },
        async executeCommand(command, ...args) {
          events.push([command, ...args]);
          if (command === 'rocketbrain.desktop.projectTrustDialog') {
            return { status, path: root };
          }
          if (command === 'vscode.openFolder') return true;
          throw Error('Unexpected command ' + command);
        },
      },
    };
    const importer = registerProjectImport(vscode, {
      java: { getState: () => ({ javaHome: 'test JDK' }),
        async start() { throw Error('Trust decision must precede Java engine startup.'); } },
      workspaceRoots: () => [], configuredJdks: () => [],
      resyncProject() { throw Error('Trust decision must precede project import.'); },
    });
    try {
      const result = await importer.openProject({ uri: { fsPath: root } });
      assert.equal(events[0][0], 'rocketbrain.desktop.projectTrustDialog');
      assert.equal(events[0][1].path, root);
      if (status === 'cancelled') {
        assert.deepEqual(result, { status: 'cancelled', step: 'trust', root });
        assert.equal(events.length, 1);
      } else if (status === 'safe-mode') {
        assert.equal(result.status, 'opened');
        assert.equal(result.safeMode, true);
        assert.equal(result.requiresContinuation, false);
        assert.deepEqual(events.map(item => item[0]), [
          'rocketbrain.desktop.projectTrustDialog', 'vscode.openFolder'
        ]);
      } else {
        assert.deepEqual(result, { status: 'cancelled', step: 'review' });
        assert.deepEqual(events.map(item => item[0]), [
          'rocketbrain.desktop.projectTrustDialog', 'warning'
        ]);
        assert.equal(events[1][1], 'Review Java project import');
      }
    } finally {
      importer.dispose();
    }
  }
});

test('plain folder Open asks trust before opening and preserves Safe Mode without import', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-plain-open-'));
  t.after(() => {
    assert.ok(root.startsWith(os.tmpdir() + path.sep));
    fs.rmSync(root, { recursive: true, force: true });
  });
  fs.writeFileSync(path.join(root, 'README.md'), 'plain project');
  const events = [];
  const vscode = {
    Uri: { file: fsPath => ({ fsPath }) },
    window: {
      async showQuickPick() { throw Error('No window picker is needed without an open workspace.'); },
      async showInformationMessage(message) { events.push(['information', message]); },
    },
    commands: {
      registerCommand() { return { dispose() {} }; },
      async executeCommand(command, ...args) {
        events.push([command, ...args]);
        if (command === 'rocketbrain.desktop.projectTrustDialog') return { status: 'safe-mode', path: root };
        if (command === 'vscode.openFolder') return true;
        throw Error('Unexpected command ' + command);
      },
    },
  };
  const importer = registerProjectImport(vscode, {
    workspaceRoots: () => [], configuredJdks: () => [], java: { getState: () => ({}) },
  });
  try {
    const result = await importer.openProject({ uri: { fsPath: root } });
    assert.equal(result.status, 'opened');
    assert.equal(result.safeMode, true);
    assert.deepEqual(events.slice(0, 2).map(item => item[0]),
      ['rocketbrain.desktop.projectTrustDialog', 'vscode.openFolder']);
  } finally {
    importer.dispose();
  }
});

test('project trust bridge refuses a choice for a different folder', async () => {
  const root = path.join(__dirname, 'fixtures', 'java', 'maven');
  let opened = false;
  const vscode = {
    Uri: { file: fsPath => ({ fsPath }) },
    window: {
      async showWarningMessage() { throw Error('Wrong project trust must stop before review.'); },
      async showQuickPick() { throw Error('Wrong project trust must stop before model selection.'); },
    },
    commands: {
      registerCommand() { return { dispose() {} }; },
      async executeCommand(command) {
        if (command === 'rocketbrain.desktop.projectTrustDialog')
          return { status: 'trusted', path: path.join(root, 'other') };
        if (command === 'vscode.openFolder') opened = true;
      },
    },
  };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({}) }, workspaceRoots: () => [], configuredJdks: () => [],
  });
  try {
    await assert.rejects(importer.openProject({ uri: { fsPath: root } }),
      /trust choice does not match/);
    assert.equal(opened, false);
  } finally { importer.dispose(); }
});

test('JDT Eclipse metadata does not invalidate an unchanged Maven import review', t => {
  const parent = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-import-review-')));
  t.after(() => {
    assert.ok(parent.startsWith(fs.realpathSync.native(os.tmpdir()) + path.sep));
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
  const parent = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-gradle-review-')));
  t.after(() => {
    assert.ok(parent.startsWith(fs.realpathSync.native(os.tmpdir()) + path.sep));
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
