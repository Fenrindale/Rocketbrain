'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { registerProjectImport, OPEN_COMMAND, IMPORT_COMMAND, EXISTING_SOURCES_COMMAND,
  EXISTING_SOURCES_CHOICE_COMMAND } = require('../src/java/project-import-vscode');

const POM = '<project><modelVersion>4.0.0</modelVersion><groupId>fixture</groupId><artifactId>app</artifactId><version>1</version></project>';
const GRADLE = "plugins { id 'java' }\n";
const NATURES = { maven: 'org.eclipse.m2e.core.maven2Nature', gradle: 'org.eclipse.buildship.core.gradleprojectnature' };

function project(t, files) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-trust-first-')));
  t.after(() => {
    assert.match(path.basename(root), /^rb-trust-first-/);
    fs.rmSync(root, { recursive: true, force: true });
  });
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.join(root, path.dirname(name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  return root;
}
const maven = t => project(t, { 'pom.xml': POM, 'src/main/java/Main.java': 'class Main { }\n' });
const gradle = t => project(t, { 'build.gradle': GRADLE, 'src/main/java/Main.java': 'class Main { }\n' });
const within = (parent, child) => { const way = path.relative(parent, child); return !way.startsWith('..') && !path.isAbsolute(way); };

/**
 * The desktop application as far as an import sees it: which folders are trusted, the window that asks about it (projectTrustDialog in
 * rocketbrainTitlebar.ts), windows that open folders, and an engine that says when it runs something of a project.
 * answer: what the user says to the question about trust. trustOff: the user has switched the trust of the editor off.
 */
function desktop(t, { answer = 'trusted', trustOff = false } = {}) {
  const trusted = [], log = [], pending = new Map(), windows = [], opened = [];
  const isTrusted = root => trustOff || trusted.some(parent => within(parent, root));
  // The editor tells every window whose folder is trusted now, before the question of the desktop application returns.
  const trust = root => {
    trusted.push(root);
    for (const one of opened) if (!one.wasTrusted && one.roots.every(isTrusted)) { one.wasTrusted = true; for (const listener of one.granted) listener(); }
  };
  const runs = (what, roots) => { log.push(what); for (const root of roots) assert.ok(isTrusted(root), `${what} before ${path.basename(root)} was trusted: ${log}`); };

  function open(roots) {
    const commands = new Map(), granted = [];
    opened.push({ roots, granted, wasTrusted: roots.every(isTrusted) });
    let state = { state: 'stopped' };
    const vscode = {
      Uri: { file: fsPath => ({ scheme: 'file', fsPath }) }, ProgressLocation: { Notification: 15 },
      workspace: { get isTrusted() { return roots.every(isTrusted); }, workspaceFolders: roots,
        onDidGrantWorkspaceTrust(listener) { granted.push(listener); return { dispose() {} }; },
        getConfiguration: section => ({ get: (key, fallback) => section === 'security.workspace.trust' && key === 'enabled' ? !trustOff : fallback }) },
      window: {
        async showWarningMessage(title) { log.push('window: ' + title); return title === 'Review Java project import' ? 'Continue' : undefined; },
        async showErrorMessage(message) { log.push('error: ' + message); },
        async showInformationMessage(message, options, ...actions) { return actions.includes('Open as Project') ? 'Open as Project' : undefined; },
        async showQuickPick(items, options) { return options?.canPickMany ? items.filter(item => item.descriptor) : items[0]; },
        async withProgress(_options, run) { return run({}, { isCancellationRequested: false }); }
      },
      commands: {
        registerCommand(id, run) { commands.set(id, run); return { dispose() { commands.delete(id); } }; },
        async executeCommand(id, argument) {
          if (id === 'rocketbrain.desktop.projectTrustDialog') {
            if (isTrusted(argument.path)) return { status: 'trusted', path: argument.path };
            log.push('asked');
            if (app.answer === 'trusted') trust(argument.path);
            return { status: app.answer, path: argument.path };
          }
          if (id === EXISTING_SOURCES_CHOICE_COMMAND) return { status: 'selected', branch: 'external', file: argument.models[0].file, model: argument.models[0].model };
          if (id === 'vscode.openFolder') { log.push('open'); windows.push(open([argument.fsPath])); return true; }
          if (id === 'rocketbrain.desktop.buildImportSettingsDialog') { log.push('settings'); return { status: 'continue', distribution: 'wrapper', gradleHome: '', javaHome: '', userHome: '' }; }
          return undefined;
        }
      }
    };
    const importer = registerProjectImport(vscode, {
      java: { getState: () => state, async start() { runs('engine', roots); return state = { state: 'running' }; },
        async configureImportSettings() { runs('write settings', roots); } },
      workspaceRoots: () => roots, configuredJdks: () => [], autoResume: false, output: { appendLine() {} },
      pendingState: { get: key => pending.get(key), async update(key, value) { if (value === undefined) pending.delete(key); else pending.set(key, value); } },
      getSnapshot: () => ({ projects: [] }), refresh: async () => ({ projects: [] }),
      async resyncProject({ projectUri, expectedModel }) {
        const root = fileURLToPath(projectUri);
        runs('import', [root]);
        return { projects: [{ root, uri: pathToFileURL(root).href, buildOnly: false, natures: [NATURES[expectedModel]],
          sourceRoots: [{ path: path.join(root, 'src', 'main', 'java'), scope: 'main', unavailable: false }] }] };
      }
    });
    t.after(() => importer.dispose());
    return { importer, run: (id, argument) => commands.get(id)(argument),
      // What the window does by itself when it opens and when its folder is trusted.
      async goOn() { for (const resume of ['resumePendingImport', 'resumeEclipseWorkspaceImport', 'resumeNestedBuildImport']) await importer[resume](); } };
  }
  const app = { answer, log, windows, pending, open, trust, last: () => windows.at(-1) };
  return app;
}
const settled = () => new Promise(resolve => setTimeout(resolve, 60));

// Every way a folder gets into the application, and the root of the build or the builds in it.
const WAYS = {
  'File | Open on a Maven folder': { make: maven, start: (app, root) => app.open([]).run(OPEN_COMMAND, { uri: root }) },
  'File | Open on a Gradle folder': { make: gradle, start: (app, root) => app.open([]).run(OPEN_COMMAND, { uri: root }) },
  'File | Open on pom.xml': { make: maven, start: (app, root) => app.open([]).run(OPEN_COMMAND, { uri: path.join(root, 'pom.xml') }) },
  'a recent project': { make: maven, start: (app, root) => app.open([]).run(OPEN_COMMAND, { uri: { scheme: 'file', fsPath: root }, origin: 'recent' }) },
  'a recent project in a new window': { make: gradle, start: (app, root, other) => app.open([other]).run(OPEN_COMMAND, { uri: { scheme: 'file', fsPath: root }, origin: 'recent', openInNewWindow: true }) },
  'Import Project from another project': { make: maven, start: (app, root, other) => app.open([other]).run(IMPORT_COMMAND, { uri: root, openInNewWindow: false }) },
  'Project from Existing Sources with a build file': { make: gradle, start: (app, root) => app.open([]).run(EXISTING_SOURCES_COMMAND, { uri: root }) },
  'a repository with one build in a folder of its own': { make: t => project(t, { 'service/pom.xml': POM, 'service/src/main/java/Main.java': 'class Main { }\n' }),
    start: (app, root) => app.open([]).run(OPEN_COMMAND, { uri: root }) },
  'a repository with two builds': { builds: 2, make: t => project(t, { 'one/pom.xml': POM, 'one/src/main/java/Main.java': 'class Main { }\n', 'two/build.gradle': GRADLE, 'two/src/main/java/Main.java': 'class Main { }\n' }),
    start: (app, root) => app.open([]).run(OPEN_COMMAND, { uri: root }) },
  // The editor was started with the folder, or opened it again: its own question was answered with No, and the build file is imported later.
  'Import Project on the build file of the open folder': { isOpen: true, make: maven, start: (app, root) => { app.windows.push(app.open([root])); return app.last().run(IMPORT_COMMAND, { uri: path.join(root, 'pom.xml') }); } }
};

for (const [name, way] of Object.entries(WAYS)) test('trust comes first and is the only question: ' + name, async t => {
  const builds = way.builds ?? 1, other = project(t, { 'README.md': 'something else' });
  const trusting = async (app, root) => {
    app.trust(other);
    await way.start(app, root, other);
    await app.last()?.goOn();
    return app.log;
  };
  const asks = log => log.filter(item => item === 'asked' || item.startsWith('window: ') || item.startsWith('error: '));

  // Trust Project: asked once, then the folder opens and the build is imported.
  let app = desktop(t), root = way.make(t), log = await trusting(app, root);
  assert.deepEqual(asks(log), ['asked'], String(log));
  assert.equal(log.filter(item => item === 'import').length, builds, String(log));
  assert.ok(log.indexOf('asked') < Math.min(...['engine', 'import', 'open', 'settings', 'write settings'].map(item => log.indexOf(item)).filter(at => at >= 0)), String(log));

  // Don't Open: nothing at all happens.
  app = desktop(t, { answer: 'cancelled' }); root = way.make(t); log = await trusting(app, root);
  assert.deepEqual(log, ['asked']); assert.equal(app.pending.size, 0);

  // Preview in Safe Mode: the folder opens and nothing of it runs, however often it is asked for. Trust granted later is the only answer needed.
  app = desktop(t, { answer: 'safe-mode' }); root = way.make(t); log = await trusting(app, root);
  await app.last().goOn();
  assert.deepEqual(log.filter(item => !['asked', 'open'].includes(item)), [], String(log));
  app.trust(root); await app.last().goOn(); await settled();
  assert.deepEqual(asks(log), ['asked'], String(log));
  assert.equal(log.filter(item => item === 'import').length, builds, String(log));

  // A folder below one that was trusted before is not asked about, as in the original.
  app = desktop(t); root = way.make(t); app.trust(path.dirname(root)); log = await trusting(app, root);
  assert.deepEqual(asks(log), [], String(log));
  assert.equal(log.filter(item => item === 'import').length, builds, String(log));
});

test('a repository that was cloned is imported after the answer the clone window took, trusted or not', async t => {
  // rocketbrainCloneRepository.ts asks "Trust this project?" and stores the answer before it opens the folder.
  let app = desktop(t, { answer: 'cancelled' }), root = maven(t);
  app.trust(root);
  await app.open([]).run(OPEN_COMMAND, { uri: { scheme: 'file', fsPath: root }, origin: 'clone', openInNewWindow: false });
  await app.last().goOn();
  assert.deepEqual(app.log, ['open', 'engine', 'import']);
  app = desktop(t, { answer: 'cancelled' }); root = maven(t);
  await app.open([]).run(OPEN_COMMAND, { uri: { scheme: 'file', fsPath: root }, origin: 'clone', openInNewWindow: false, safeMode: true });
  await app.last().goOn();
  assert.deepEqual(app.log, ['open']);
  app.trust(root); await app.last().goOn();
  assert.deepEqual(app.log, ['open', 'engine', 'import']);
});

test('an import that waits for trust asks about trust before anything else, the settings of Gradle too', async t => {
  const app = desktop(t, { answer: 'safe-mode' }), root = gradle(t);
  await app.open([]).run(OPEN_COMMAND, { uri: root });
  // Import Project once more, by hand, while the folder is still in Safe Mode.
  await app.last().run(IMPORT_COMMAND, undefined);
  assert.deepEqual(app.log, ['asked', 'open', 'window: Project import runs build configuration. Trust the workspace before importing.']);
  app.trust(root); await app.last().goOn();
  assert.deepEqual(app.log.slice(3), ['settings', 'engine', 'import']);
});

for (const [name, make, file] of [['Maven', maven, 'pom.xml'], ['Gradle', gradle, 'build.gradle']]) {
  test('Import Project on the build file of a folder in Safe Mode imports it once: ' + name, async t => {
    const app = desktop(t, { answer: 'safe-mode' }), root = make(t);
    await app.open([]).run(OPEN_COMMAND, { uri: root });
    // The answer to the question starts the import that waited for it, and the command has asked for the same one.
    app.answer = 'trusted';
    const result = await app.last().run(IMPORT_COMMAND, { uri: path.join(root, file) });
    await settled();
    assert.equal(result.status, 'imported', result.message);
    assert.deepEqual(app.log, ['asked', 'open', 'asked', ...(name === 'Gradle' ? ['settings'] : []), 'engine', 'import']);
    assert.equal(app.pending.size, 0);
  });
}

const service = t => project(t, { 'service/pom.xml': POM, 'service/src/main/java/Main.java': 'class Main { }\n' });
test('a build below the open folder is imported after one question about the open folder', async t => {
  let app = desktop(t), root = service(t);
  assert.equal((await app.open([root]).run(IMPORT_COMMAND, { uri: path.join(root, 'service', 'pom.xml') })).status, 'imported');
  assert.deepEqual(app.log, ['asked', 'engine', 'import']);
  // The folder stays as it is when the answer is Preview in Safe Mode or Don't Open.
  for (const answer of ['safe-mode', 'cancelled']) {
    app = desktop(t, { answer }); root = service(t);
    await app.open([root]).run(IMPORT_COMMAND, { uri: path.join(root, 'service', 'pom.xml') });
    assert.deepEqual(app.log, ['asked']); assert.equal(app.pending.size, 0);
  }
});

test('File | Open on a folder below the open one asks about that folder only, and opens it by itself', async t => {
  const app = desktop(t), root = service(t);
  await app.open([root]).run(OPEN_COMMAND, { uri: path.join(root, 'service') });
  await app.last().goOn();
  assert.deepEqual(app.log, ['asked', 'open', 'engine', 'import']);
});

test('trust that was taken back before the folder opened stops the import that was under way', async t => {
  const app = desktop(t), root = maven(t);
  await app.open([]).run(OPEN_COMMAND, { uri: root });
  const restricted = desktop(t);
  for (const [key, value] of app.pending) restricted.pending.set(key, value);
  await restricted.open([root]).goOn();
  assert.deepEqual(restricted.log, []);
  assert.equal(restricted.pending.size, 1);
});

test('with the trust of the editor switched off nobody was asked, so the import still is', async t => {
  const app = desktop(t, { trustOff: true }), root = maven(t);
  await app.open([]).run(OPEN_COMMAND, { uri: root });
  await app.last().goOn();
  assert.deepEqual(app.log, ['window: Review Java project import', 'open', 'engine', 'import']);
});
