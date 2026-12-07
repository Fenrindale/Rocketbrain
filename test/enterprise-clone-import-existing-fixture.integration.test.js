'use strict';

// Opt in with an existing, owned Enterprise checkout. No clone, network request,
// Java build, or JDT process is started by this test.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { registerCloneRepository } = require('../src/git/clone-vscode');
const { registerProjectImport } = require('../src/java/project-import-vscode');
const { reviewProjectSelection } = require('../src/java/project-import');

const fixture = process.env.RB_ENTERPRISE_GRADLE_FIXTURE;

function checkoutStatus(root) {
  const result = spawnSync('git', ['status', '--porcelain=v1', '--untracked-files=all'],
    { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.equal(result.status, 0, 'The owned checkout status must be readable.');
  return result.stdout;
}

function commandHost({ trustedRoot, commands, warnings }) {
  return {
    Uri: { file: fsPath => ({ fsPath, scheme: 'file' }) },
    workspace: { isTrusted: true },
    ProgressLocation: { Notification: 1 },
    window: {
      async showWarningMessage(message) {
        warnings.push(message);
        return message === 'Review Java project import' ? 'Continue' : undefined;
      },
      async showInformationMessage() {},
      async withProgress(_options, run) {
        return run(undefined, { isCancellationRequested: false });
      },
      async showQuickPick() { throw Error('A single reviewed model needs no picker.'); }
    },
    commands: {
      registerCommand(name, action) {
        commands.set(name, action);
        return { dispose() { commands.delete(name); } };
      },
      async executeCommand(name, argument) {
        if (commands.has(name)) return commands.get(name)(argument);
        if (name === 'rocketbrain.desktop.projectTrustDialog') {
          assert.equal(argument.path === trustedRoot, true, 'Trust must target the checkout.');
          return { status: 'trusted', path: trustedRoot };
        }
        if (name === 'rocketbrain.desktop.projectModelDialog') {
          const gradle = argument.models.filter(model => model.model === 'gradle');
          assert.equal(gradle.length, 1, 'The reviewed checkout needs one root Gradle model.');
          return { status: 'selected', file: gradle[0].file, model: 'gradle' };
        }
        if (name === 'rocketbrain.desktop.buildImportSettingsDialog') return undefined;
        if (name === 'vscode.openFolder') {
          assert.equal(argument.fsPath === trustedRoot, true, 'Open must target the checkout.');
          return true;
        }
        throw Error('Unexpected import command.');
      }
    }
  };
}

test('existing Enterprise checkout retains Clone-to-Java continuation until reviewed Gradle roots appear',
  { skip: !fixture && 'Set RB_ENTERPRISE_GRADLE_FIXTURE to an existing owned checkout.' },
  async t => {
    assert.equal(fs.existsSync(fixture), true, 'The owned fixture must exist.');
    const root = fs.realpathSync.native(fixture);
    assert.equal(fs.statSync(root).isDirectory(), true);
    assert.equal(fs.existsSync(path.join(root, '.git')), true, 'The fixture must be a checkout.');
    const before = checkoutStatus(root);
    const review = reviewProjectSelection(root);
    const models = review.available.filter(item => item.model === 'gradle');
    assert.equal(models.length, 1, 'The fixture needs one reviewed root Gradle model.');
    const members = models[0].moduleReview?.members || [];
    assert.ok(members.length > 1, 'The fixture needs reviewed child modules.');
    const completeReview = models[0].moduleReview.complete === true;
    const expectedJavaRoots = [...new Set(members.flatMap(member => member.sourceRoots)
      .filter(source => !source.unavailable && source.relative.endsWith('/java'))
      .map(source => source.relative))].length;
    const expectedSourceRoots = members.flatMap(member => member.sourceRoots)
      .filter(source => !source.unavailable).length;
    const pending = new Map();
    const state = { get: key => pending.get(key), async update(key, value) {
      if (value === undefined) pending.delete(key);
      else pending.set(key, value);
    } };
    const firstCommands = new Map(), firstWarnings = [];
    const firstVscode = commandHost({ trustedRoot: root, commands: firstCommands,
      warnings: firstWarnings });
    const firstImporter = registerProjectImport(firstVscode, {
      java: { getState: () => ({ javaHome: 'fixture JDK' }) },
      workspaceRoots: () => [], configuredJdks: () => [], pendingState: state,
      autoResume: false
    });
    const clone = registerCloneRepository({ globalState: state }, firstVscode);
    t.after(() => { clone.dispose(); firstImporter.dispose(); });
    const opened = await firstVscode.commands.executeCommand('rocketbrain.openClonedProject', {
      path: root, productMode: 'intellij', openInNewWindow: true
    });
    assert.equal(opened.status, 'opening');
    assert.equal(opened.requiresContinuation, true);
    assert.equal(pending.size, 1, 'Opening a new window must record continuation.');
    assert.equal([...pending.values()][0].origin, 'clone');

    const secondCommands = new Map(), secondWarnings = [];
    const secondVscode = commandHost({ trustedRoot: root, commands: secondCommands,
      warnings: secondWarnings });
    const observedMember = members.find(member => member.sourceRoots.some(source =>
      !source.unavailable && source.relative.endsWith('/java')));
    assert.ok(observedMember, 'At least one reviewed module needs Java sources.');
    const project = member => ({ root: member.root, uri: pathToFileURL(member.root).href,
      natures: ['org.eclipse.buildship.core.gradleprojectnature'], buildOnly: false,
      sourceRoots: member.sourceRoots.filter(source => !source.unavailable).map(source => ({ ...source,
        path: path.join(root, ...source.relative.split('/')) })) });
    let observed = [project(observedMember)], imports = 0;
    const secondImporter = registerProjectImport(secondVscode, {
      java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }) },
      workspaceRoots: () => [root], configuredJdks: () => [], pendingState: state,
      autoResume: false, async resyncProject(options) {
        assert.equal(options.expectedModel, 'gradle');
        assert.equal(completeReview ? options.expectedModuleFingerprint :
          options.expectedModuleReviewFingerprint,
        completeReview ? models[0].moduleGraph.fingerprint : models[0].moduleReview.fingerprint);
        imports++;
        return { projects: observed };
      },
      async refresh() { return { projects: observed }; }
    });
    t.after(() => secondImporter.dispose());
    const partial = await secondImporter.resumePendingImport({ manual: true });
    assert.equal(partial.status, 'review-required');
    if (completeReview) {
      assert.equal(partial.reason, 'modules-unobserved');
      assert.equal(partial.reviewedModules, members.length);
    }
    assert.equal(imports, 1);
    assert.equal(pending.size, 1, 'A partial JDT observation remains pending.');
    observed = members.map(project);
    const omitted = observed[0].sourceRoots.find(source => source.relative.endsWith('/java'));
    assert.ok(omitted, 'One reviewed Java root must be available for a partial JDT observation.');
    observed[0] = { ...observed[0], sourceRoots: observed[0].sourceRoots.filter(source =>
      source.path !== omitted.path) };
    const rootsPartial = await secondImporter.resumePendingImport({ manual: true });
    assert.equal(rootsPartial.status, 'review-required');
    assert.equal(rootsPartial.reason, 'source-roots-unobserved');
    if (!completeReview) {
      assert.equal(rootsPartial.reviewedModules, members.length);
      assert.equal(rootsPartial.observedModules, members.length);
    }
    assert.equal(rootsPartial.expectedJavaRoots, expectedJavaRoots);
    assert.equal(rootsPartial.observedJavaRoots, expectedJavaRoots - 1);
    assert.equal(rootsPartial.unobservedJavaRoots, 1);
    assert.equal(pending.size, 1, 'A missing Java root must keep Clone continuation pending.');
    observed = members.map(project);
    const continued = await secondImporter.resumePendingImport({ manual: true });
    assert.equal(continued.status, 'observed-after-timeout');
    assert.equal(continued.completeness, completeReview ? undefined : 'partial');
    if (!completeReview) {
      assert.equal(continued.reviewedModules, members.length);
      assert.equal(continued.observedModules, members.length);
    }
    assert.equal(continued.sourceRoots, expectedSourceRoots,
      'JDT now reports all reviewed Java and resource roots.');
    assert.equal(imports, 1, 'Observation must not rerun Gradle configuration.');
    assert.equal(pending.size, 0);
    assert.equal(checkoutStatus(root), before, 'The owned checkout must stay unchanged.');
    console.log(JSON.stringify({ checkoutReused: true, reviewedModules: members.length,
      partialObservationStayedPending: true, missingJavaRootStayedPending: true,
      completedObservationClearedPending: true,
      modelConfigurationRequests: imports, checkoutUnchanged: true }));
  });
