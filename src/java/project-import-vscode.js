'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { inside, physicalWorkspacePath, mavenReactorMembers, gradleStaticReview,
  mavenBuildOnlyPackaging, projectToolFromNatures } = require('./workbench-model');
const { reviewProjectSelection, verifyProjectReview, reviewNestedBuilds,
  reviewExistingSourcesConfiguration, reviewEclipseWorkspace,
  reviewEclipseWorkspaceSelection } = require('./project-import');
const { inspectJdk } = require('./new-project-core');
const { existingSourceLibraries, inspectExistingIdeaMetadata, prepareExistingSourcesProject,
  createExistingSourcesProject } = require('./existing-sources-create');
const { scanExistingSourcesFrameworks } = require('./existing-sources-frameworks');
const { reviewGradleSourceFallback } = require('./gradle-source-fallback');
const { reviewEclipseIsolatedModel, hasEclipseMetadata, reviewSettingsOnlyMaven } = require('./eclipse-isolated-model');
const { reviewBuildImportSettings } = require('./build-import-settings');
const { existingProjectDirectoryUri } = require('./project-directory-default');

const IMPORT_COMMAND = 'rocketbrain.java.importProject';
const REVIEW_PENDING_MODEL_COMMAND = 'rocketbrain.java.reviewPendingImportModel';
const CANCEL_PENDING_COMMAND = 'rocketbrain.java.cancelPendingImport';
const OPEN_COMMAND = 'rocketbrain.java.openProject';
const EXISTING_SOURCES_COMMAND = 'rocketbrain.java.projectFromExistingSources';
const EXISTING_SOURCES_CHOICE_COMMAND = 'rocketbrain.desktop.existingSourcesChoiceDialog';
const EXISTING_SOURCES_CONFIGURATION_COMMAND = 'rocketbrain.desktop.existingSourcesConfigurationDialog';
const EXISTING_SOURCES_PICK_SDK_COMMAND = 'rocketbrain.java.existingSources.pickSdk';
const ROOTS_COMMAND = 'rocketbrain.java.reviewSourceRoots';
const EDIT_ROOTS_COMMAND = 'rocketbrain.java.editSourceRoots';
const MODULES_COMMAND = 'rocketbrain.java.reviewProjectModules';
const PENDING_IMPORT_PREFIX = 'rocketbrain.java.pendingProjectImport.v1.';
const PENDING_ECLIPSE_WORKSPACE_PREFIX = 'rocketbrain.java.pendingEclipseWorkspaceImport.v1.';
const PENDING_NESTED_BUILDS_PREFIX = 'rocketbrain.java.pendingNestedBuildImport.v1.';
const PENDING_IMPORT_TTL_MS = 2 * 60 * 60 * 1000;
const same = (left, right) => path.normalize(left).toLowerCase() === path.normalize(right).toLowerCase();
const pendingKey = root => PENDING_IMPORT_PREFIX + createHash('sha256')
  .update(path.resolve(root).toLowerCase()).digest('hex');
const eclipsePendingKey = root => PENDING_ECLIPSE_WORKSPACE_PREFIX + createHash('sha256')
  .update(path.resolve(root).toLowerCase()).digest('hex');
const nestedPendingKey = root => PENDING_NESTED_BUILDS_PREFIX + createHash('sha256')
  .update(path.resolve(root).toLowerCase()).digest('hex');
function independentNestedCandidates(candidates) {
  const contained = new Set();
  for (const candidate of candidates) {
    const root = path.dirname(candidate.path);
    let members = [];
    try {
      members = candidate.model === 'maven'
        ? mavenReactorMembers(root, [root]) || []
        : candidate.model === 'gradle' ? gradleStaticReview(root, [root])?.members || [] : [];
    } catch { /* A broken model remains selectable for its own review. */ }
    for (const member of members) contained.add(path.normalize(member).toLowerCase());
  }
  return candidates.filter(candidate => !contained.has(path.normalize(path.dirname(candidate.path)).toLowerCase()));
}
const hasBuildNature = natures => Array.isArray(natures) && natures.some(name =>
  name === 'org.eclipse.m2e.core.maven2Nature' || name === 'org.eclipse.buildship.core.gradleprojectnature');
function partialGradleCounts(review, components) {
  const observedModules = review.members.filter(member =>
    components.some(project => !project.buildOnly && same(project.root, member.root))).length;
  return { reviewedModules: review.members.length, observedModules,
    unobservedReviewedModules: review.members.length - observedModules,
    unavailableDeclarations: review.missing.length,
    unverifiedReviewEntries: review.unsupportedCount,
    unresolvedDeclarations: review.missing.length };
}

function requiredReviewedMembers(model) {
  return (model?.moduleGraph?.members || []).filter(member =>
    model.model !== 'maven' || !mavenBuildOnlyPackaging(member));
}

function reviewedJavaSourcePaths(review, model) {
  if (model?.model !== 'gradle' && model?.model !== 'maven') return [];
  const sources = model.model === 'maven' && mavenBuildOnlyPackaging(review.root)
    ? [] : review.sourceRoots.map(source => ({ source, base: review.root }));
  if (model.model === 'gradle') {
    sources.push(...(model.moduleReview?.members || []).flatMap(member =>
      member.sourceRoots.map(source => ({ source, base: review.root }))));
  } else {
    for (const member of model.moduleGraph?.members || []) {
      if (!same(member, review.root) && !mavenBuildOnlyPackaging(member)) {
        sources.push(...reviewProjectSelection(member).sourceRoots.map(source => ({ source, base: member })));
      }
    }
  }
  const paths = [];
  for (const { source, base } of sources.filter(item => /(?:^|\/)java$/.test(item.source.relative))) {
    const absolute = path.resolve(base, ...source.relative.split('/'));
    if (!paths.some(existing => same(existing, absolute))) paths.push(absolute);
  }
  return paths;
}

function reviewedJavaSourceCount(review, model) {
  return reviewedJavaSourcePaths(review, model).length;
}

function missingReviewedJavaRoots(review, model, projects) {
  const observed = projects.flatMap(project => project.sourceRoots || [])
    .filter(source => !source.unavailable && typeof source.path === 'string' && path.isAbsolute(source.path))
    .map(source => source.path);
  return reviewedJavaSourcePaths(review, model)
    .filter(expected => !observed.some(actual => same(expected, actual)));
}

function declaredModelRoot(project, roots) {
  let modelRoot = project.root, parent = path.dirname(modelRoot);
  while (roots.some(root => inside(root, parent))) {
    if (project.tool === 'gradle' && ['settings.gradle', 'settings.gradle.kts'].some(name => {
      const file = path.join(parent, name);
      try { const stat = fs.lstatSync(file); return stat.isFile() && !stat.isSymbolicLink(); }
      catch (error) { if (error.code === 'ENOENT') return false; throw error; }
    })) modelRoot = parent;
    if (project.tool === 'maven' && mavenReactorMembers(parent, roots)?.some(member => same(member, modelRoot))) {
      modelRoot = parent;
    }
    const next = path.dirname(parent);
    if (next === parent) break;
    parent = next;
  }
  return modelRoot;
}

function registerProjectImport(vscode, { java, workspaceRoots, resyncProject, chooseProject, getSnapshot, refresh,
  configuredJdks, output, pendingState, onContinuationState, now = Date.now, autoResume = true,
  sourceDiscoveryMs = 15000 }) {
  const window = vscode.window;
  let disposed = false, resumeInFlight, modelReviewInFlight;
  const pickedJdks = new Map();

  async function pickExistingSourcesSdk(request) {
    if (!request || typeof request.reviewId !== 'string' || request.reviewId.length < 32) {
      throw Error('Review the existing source project before adding an SDK.');
    }
    const selection = await window.showOpenDialog({ title: 'Add Java SDK',
      openLabel: 'Select JDK Home', canSelectFolders: true, canSelectFiles: false, canSelectMany: false });
    const picked = selection?.[0]?.fsPath;
    if (!picked) return;
    const stat = fs.lstatSync(picked);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('Choose a physical Java SDK directory.');
    const real = fs.realpathSync.native(picked);
    const version = await inspectJdk(real);
    const sdk = Object.freeze({ name: version === 8 ? 'JavaSE-1.8' : 'JavaSE-' + version, path: real });
    const settings = vscode.workspace.getConfiguration?.('rocketbrain.java');
    if (!settings?.get || !settings.update) {
      throw Error('Java SDK settings are unavailable. Add the JDK in Project Structure.');
    }
    const configured = settings.get('projectJdks', []);
    if (!Array.isArray(configured) || configured.length > 32) {
      throw Error('Review the configured Java SDK list before adding another SDK.');
    }
    if (configured.some(item => item?.name === sdk.name && !same(item.path || '', real))) {
      throw Error('Another JDK of the same version is already in use.');
    }
    if (!configured.some(item => same(item?.path || '', real))) {
      await settings.update('projectJdks', [...configured, sdk], vscode.ConfigurationTarget.Global);
    }
    const choices = pickedJdks.get(request.reviewId) || [];
    if (!choices.some(item => same(item.path, real))) choices.push(sdk);
    pickedJdks.set(request.reviewId, choices);
    return sdk;
  }

  function continuation(record, state) {
    if (!record) return null;
    return { root: record.root, model: record.model.model,
      ...(record.origin === 'clone' && { origin: 'clone' }),
      ...(record.projectRoot && !same(record.projectRoot, record.root) && { projectRoot: record.projectRoot }),
      state: state || (record.state === 'retry-required'
        ? record.reason === 'engine' ? 'setup-needed' :
          record.reason === 'discovery' ? 'not-discovered' :
          record.reason === 'model' ? 'model-review' :
          record.reason === 'trust' ? 'trust-needed' :
          record.reason === 'source-indexed' ? 'source-indexed' :
          record.reason === 'indeterminate' ? 'review-required' : 'retry-required'
        : vscode.workspace.isTrusted ? 'pending' : 'trust-needed') };
  }

  function publish(record, state) {
    if (disposed || !onContinuationState) return;
    try { onContinuationState(continuation(record, state)); }
    catch (error) { output?.appendLine('Project import status: ' + error.message); }
  }

  async function clearPending(root) {
    if (pendingState) await pendingState.update(pendingKey(root), undefined);
    if (workspaceRoots().some(workspaceRoot => same(workspaceRoot, root))) publish(null);
  }

  async function sourceFallbackDetached() {
    const record = await pendingForWorkspace();
    if (record?.reason === 'source-indexed') {
      await persistPending(record, 'import', 'retry-required');
      return { status: 'retry-required', root: record.root };
    }
    const nested = await nestedPendingForWorkspace();
    if (nested?.reason !== 'source-indexed') return { status: 'none' };
    const retry = { ...nested, state: 'retry-required', reason: 'import' };
    await pendingState.update(nestedPendingKey(nested.root), retry);
    publishNested(retry, 'retry-required');
    return { status: 'retry-required', root: nested.root, completed: nested.completed };
  }

  async function pendingForWorkspace() {
    if (!pendingState) return null;
    for (const root of workspaceRoots()) {
      const record = pendingState.get(pendingKey(root));
      if (!record) continue;
      if (record.version !== 1 || !same(record.root || '', root) ||
        typeof record.selected !== 'string' || typeof record.reviewId !== 'string' ||
        typeof record.model?.model !== 'string' || typeof record.model?.file !== 'string' ||
        (record.origin !== undefined && record.origin !== 'clone') ||
        (record.projectRoot && (!inside(root, record.projectRoot) ||
          !inside(record.projectRoot, record.selected))) ||
        !Number.isFinite(record.createdAt) || now() - record.createdAt > PENDING_IMPORT_TTL_MS ||
        record.createdAt > now() + 60_000) {
        await clearPending(root);
        continue;
      }
      return record;
    }
    return null;
  }

  async function persistPending(record, reason, state) {
    const updated = { ...record, state: 'retry-required', reason };
    await pendingState.update(pendingKey(record.root), updated);
    publish(updated, state);
    return updated;
  }

  async function indexedContinuation(record) {
    if (record.reason !== 'source-indexed') return null;
    // An active source index blocks model resync. Keep its distinct state until
    // the explicit detach action has restored ordinary Gradle import.
    if (java.getSourceFallback?.() === null) {
      await persistPending(record, 'import', 'retry-required');
      return { status: 'retry-required', root: record.root };
    }
    publish(record, 'source-indexed');
    return { status: 'source-indexed', root: record.root };
  }

  async function resumePendingImport({ manual = false } = {}) {
    if (modelReviewInFlight) return { status: 'in-progress' };
    if (resumeInFlight) return resumeInFlight;
    resumeInFlight = (async () => {
      const record = await pendingForWorkspace();
      if (!record) {
        if (!await nestedPendingForWorkspace()) publish(null);
        return { status: 'none' };
      }
      const indexed = await indexedContinuation(record);
      if (indexed) return indexed;
      if (record.state === 'retry-required' && !manual) {
        publish(record);
        return { status: 'retry-required', root: record.root };
      }
      if (record.reason === 'model') {
        publish(record, 'model-review');
        return { status: 'model-review', root: record.root };
      }
      if (record.reason === 'indeterminate') {
        publish(record, 'review-required');
        try {
          const reviewed = reviewProjectSelection(record.selected);
          const projectRoot = record.projectRoot || record.root;
          const selectedModel = reviewed.available.find(item => item.model === record.model.model &&
            item.file === record.model.file && item.digest === record.model.digest);
          const currentReview = same(reviewed.root, projectRoot) && reviewed.reviewId === record.reviewId &&
            (selectedModel || record.model.model === 'sources' && reviewed.existingSources?.triggerFile);
          const projects = currentReview ? (await refresh()).projects : [];
          const matchesModel = project => !project.buildOnly && (record.model.model === 'eclipse'
            ? Array.isArray(project.natures) && project.natures.includes('org.eclipse.jdt.core.javanature') &&
              !hasBuildNature(project.natures)
            : projectToolFromNatures(project.natures) === record.model.model);
          const requiredMembers = requiredReviewedMembers(selectedModel);
          const members = requiredMembers.map(member => projects.find(project =>
            same(project.root, member) && matchesModel(project))).filter(Boolean);
          const direct = projects.find(project => same(project.root, projectRoot) && matchesModel(project));
          const partialReview = selectedModel?.model === 'gradle' && !selectedModel.moduleGraph &&
            selectedModel.moduleReview && !selectedModel.moduleReview.complete;
          const observedPartial = partialReview ? selectedModel.moduleReview.members.map(member =>
            projects.find(project => same(project.root, member.root) && matchesModel(project))).filter(Boolean) : [];
          const observed = record.model.model === 'sources'
            ? projects.filter(project => project.sourceRoots.some(source => !source.unavailable &&
              inside(source.path, reviewed.existingSources.triggerFile)))
            : partialReview ? [direct, ...observedPartial].filter(Boolean)
            : members.length === requiredMembers.length && (direct || members.length)
              ? [direct, ...members].filter(Boolean) : [];
          if (!observed.length) {
            void window.showWarningMessage('JDT has not reported the reviewed Java project yet. The earlier import may still be running; review Java output before starting a new import.')
              .catch(error => output?.appendLine('Project import status notice: ' + error.message));
            return { status: 'review-required', root: record.root };
          }
          const unchangedPrior = partialReview && record.priorObservedRoots?.length &&
            observed.every(project => record.priorObservedRoots.some(root => same(root, project.root)));
          if (partialReview && (observedPartial.length < selectedModel.moduleReview.members.length ||
              unchangedPrior)) {
            const counts = partialGradleCounts(selectedModel.moduleReview, observed);
            void window.showWarningMessage(`JDT reports ${counts.observedModules} of ${counts.reviewedModules} statically reviewed Gradle modules. The import outcome is still uncertain; ${counts.unobservedReviewedModules} existing modules have not appeared. Review Java output before retrying.`)
              .catch(error => output?.appendLine('Project import status notice: ' + error.message));
            return { status: 'review-required', root: record.root,
              completeness: 'partial', ...counts };
          }
          const sourceRoots = observed.flatMap(project => project.sourceRoots.filter(source => !source.unavailable)).length;
          const expectedJavaRoots = reviewedJavaSourceCount(reviewed, selectedModel);
          const unobservedJavaRoots = missingReviewedJavaRoots(reviewed, selectedModel, observed).length;
          if (unobservedJavaRoots) {
            const detail = unobservedJavaRoots === expectedJavaRoots
              ? `JDT reports a ${selectedModel.model === 'maven' ? 'Maven' : 'Gradle'} component but none of ${expectedJavaRoots} reviewed Java source roots yet.`
              : `JDT has not reported ${unobservedJavaRoots} of ${expectedJavaRoots} reviewed Java source roots.`;
            void window.showWarningMessage(`${detail} Java navigation is not confirmed across those roots. Check Java output and project status before retrying.`)
              .catch(error => output?.appendLine('Project import status notice: ' + error.message));
            return { status: 'review-required', root: record.root,
              reason: 'source-roots-unobserved', expectedJavaRoots,
              observedJavaRoots: expectedJavaRoots - unobservedJavaRoots, unobservedJavaRoots,
              ...(partialReview && { completeness: 'partial',
                ...partialGradleCounts(selectedModel.moduleReview, observed) }) };
          }
          await clearPending(record.root);
          const counts = partialReview
            ? partialGradleCounts(selectedModel.moduleReview, observed) : null;
          const notice = partialReview
            ? `JDT now reports ${counts.observedModules} of ${counts.reviewedModules} existing statically reviewed Gradle modules and ${sourceRoots} source roots. ${counts.unobservedReviewedModules} existing modules are not yet observed; ${counts.unavailableDeclarations} declarations lack a directory or build file; ${counts.unverifiedReviewEntries} settings entries or module paths could not be verified statically. The full module graph remains unverified.`
            : `JDT now reports ${observed.length} Java project components and ${sourceRoots} source roots. Review Java Projects.`;
          void (partialReview ? window.showWarningMessage(notice) : window.showInformationMessage(notice))
            .catch(error => output?.appendLine('Project import status notice: ' + error.message));
          return { status: 'observed-after-timeout', root: record.root,
            components: observed.length, sourceRoots,
            ...(partialReview && { completeness: 'partial', ...counts }) };
        } catch (error) {
          output?.appendLine('Project import status check: ' + error.message);
          void window.showWarningMessage('Java project metadata could not be read. Review Java output before starting a new import.')
            .catch(noticeError => output?.appendLine('Project import status notice: ' + noticeError.message));
          return { status: 'review-required', root: record.root };
        }
      }
      if (!vscode.workspace.isTrusted && !manual) {
        publish(record, 'trust-needed');
        return { status: 'trust-needed', root: record.root };
      }
      try {
        publish(record, vscode.workspace.isTrusted ? 'syncing' : 'trust-needed');
        const result = await importProject({ uri: vscode.Uri.file(record.selected), workspaceRoot: record.root },
          record, { silentUntrusted: !manual,
            onBeforeConfiguration: () => pendingState.update(pendingKey(record.root),
              { ...record, state: 'retry-required', reason: 'indeterminate' }) });
        if (['imported', 'observed-sources', 'observed-in-parent', 'cancelled'].includes(result.status)) {
          await clearPending(record.root);
        } else if (['model-ambiguous', 'descriptor-ambiguous', 'unsupported'].includes(result.status)) {
          await persistPending(record, 'model', 'model-review');
        } else if (result.status === 'engine-not-ready') {
          await persistPending(record, 'engine', 'setup-needed');
        } else if (result.status === 'not-discovered') {
          await persistPending(record, 'discovery', 'not-discovered');
        } else if (result.status === 'trust-needed') {
          publish(record, 'trust-needed');
        } else if (result.status === 'existing-observation') {
          await persistPending({ ...record, priorObservedRoots: result.priorObservedRoots },
            'indeterminate', 'review-required');
        } else if (result.status === 'review-required') {
          await persistPending(record, 'indeterminate', 'review-required');
        } else if (result.status === 'source-indexed') {
          await persistPending(record, 'source-indexed', 'source-indexed');
        } else {
          await persistPending(record, 'import', 'retry-required');
        }
        return result;
      } catch (error) {
        if (error.staleImport) await persistPending(record, 'model', 'model-review');
        else {
          const indeterminate = /may still be running/i.test(error.message || '');
          await persistPending(record, indeterminate ? 'indeterminate' : 'import',
            indeterminate ? 'review-required' : 'retry-required');
        }
        output?.appendLine('Project import: ' + error.message);
        void window.showErrorMessage('Project import: ' + error.message)
          .catch(noticeError => output?.appendLine('Project import notice: ' + noticeError.message));
        return { status: 'error', message: error.message, root: record.root };
      }
    })();
    try { return await resumeInFlight; }
    finally { resumeInFlight = undefined; }
  }

  async function reviewPendingModel(argument) {
    if (modelReviewInFlight) return modelReviewInFlight;
    if (resumeInFlight) return { status: 'in-progress' };
    modelReviewInFlight = (async () => {
      const record = await pendingForWorkspace();
      if (!record || argument?.root && !same(argument.root, record.root)) return { status: 'none' };
      const indexed = await indexedContinuation(record);
      if (indexed) return indexed;
      if (record.reason === 'indeterminate') {
        publish(record, 'review-required');
        return { status: 'review-required', root: record.root };
      }
      let review;
      try {
        review = reviewProjectSelection(record.projectRoot || record.root);
        projectWorkspaceRoot({ workspaceRoot: record.root }, review.root);
      } catch (error) {
        await persistPending(record, 'model', 'model-review');
        throw error;
      }
      const sourceModel = !review.available.length && review.existingSources?.triggerFile &&
        (!review.existingSources.nestedBuildFile || review.netBeansAnt)
        ? { model: 'sources', file: path.relative(review.root, review.existingSources.triggerFile) }
        : null;
      const selectedModel = sourceModel || review.available.length && await chooseProjectModel(review);
      if (!selectedModel) {
        if (!review.available.length) await window.showWarningMessage(
          'No Maven, Gradle, Eclipse or Java source project is available here. Choose another project folder or stop this import.');
        publish(record, 'model-review');
        return { status: review.available.length ? 'cancelled' : 'model-review', root: record.root };
      }
      const nextRecord = {
        version: 1, root: record.root, ...(record.origin === 'clone' && { origin: 'clone' }),
        ...(!same(record.root, review.root) && { projectRoot: review.root }),
        selected: review.selected, reviewId: review.reviewId,
        model: { model: selectedModel.model, file: selectedModel.file, digest: selectedModel.digest },
        createdAt: now(), state: 'open-requested'
      };
      let result;
      try {
        result = await importProject({ uri: vscode.Uri.file(review.selected), workspaceRoot: record.root },
          undefined, { origin: record.origin,
            onBeforeConfiguration: () => pendingState.update(pendingKey(record.root),
              { ...nextRecord, state: 'retry-required', reason: 'indeterminate' }),
            ...(sourceModel ? {} : { reviewedModel: { reviewId: review.reviewId,
              file: selectedModel.file, model: selectedModel.model, digest: selectedModel.digest } }) });
      } catch (error) {
        const indeterminate = /may still be running/i.test(error.message || '');
        const modelChanged = /reviewed project changed|selected external model changed|selected project descriptor changed|project build files changed/i
          .test(error.message || '');
        await persistPending(nextRecord, indeterminate ? 'indeterminate' : modelChanged ? 'model' : 'import',
          indeterminate ? 'review-required' : modelChanged ? 'model-review' : 'retry-required');
        throw error;
      }
      if (['imported', 'observed-sources', 'observed-in-parent'].includes(result.status)) {
        await clearPending(record.root);
      } else if (result.status === 'cancelled') {
        publish(record, 'model-review');
      } else if (['model-ambiguous', 'descriptor-ambiguous', 'unsupported'].includes(result.status)) {
        await persistPending(nextRecord, 'model', 'model-review');
      } else if (result.status === 'engine-not-ready' || result.status === 'setup-needed') {
        await persistPending(nextRecord, 'engine', 'setup-needed');
      } else if (result.status === 'not-discovered') {
        await persistPending(nextRecord, 'discovery', 'not-discovered');
      } else if (result.status === 'opened' && result.safeMode) {
        await persistPending(nextRecord, 'trust', 'trust-needed');
      } else if (result.status === 'trust-needed') {
        await pendingState.update(pendingKey(record.root), nextRecord);
        publish(nextRecord, 'trust-needed');
      } else if (result.status === 'existing-observation') {
        await persistPending({ ...nextRecord, priorObservedRoots: result.priorObservedRoots },
          'indeterminate', 'review-required');
      } else if (result.status === 'review-required') {
        await persistPending(nextRecord, 'indeterminate', 'review-required');
      } else if (result.status === 'source-indexed') {
        await persistPending(nextRecord, 'source-indexed', 'source-indexed');
      } else {
        await persistPending(nextRecord, 'import', 'retry-required');
      }
      return result;
    })();
    try { return await modelReviewInFlight; }
    finally { modelReviewInFlight = undefined; }
  }

  async function cancelPendingImport(argument) {
    if (resumeInFlight || modelReviewInFlight) return { status: 'in-progress' };
    const record = await pendingForWorkspace();
    if (!record || argument?.root && !same(argument.root, record.root)) {
      return cancelNestedBuildImport(argument);
    }
    const choice = await window.showWarningMessage('Stop Java project import?', {
      modal: true,
      detail: 'The cloned files and open folder stay on disk. This removes the pending Java import from this workspace.'
    }, 'Stop Import');
    if (choice !== 'Stop Import') return { status: 'cancelled', root: record.root };
    if (resumeInFlight || modelReviewInFlight) return { status: 'in-progress' };
    const current = await pendingForWorkspace();
    if (!current || !same(current.root, record.root) || current.createdAt !== record.createdAt ||
        current.reviewId !== record.reviewId || current.model.digest !== record.model.digest) {
      return { status: 'changed', root: record.root };
    }
    await clearPending(record.root);
    return { status: 'stopped', root: record.root };
  }

  async function cancelNestedBuildImport(argument) {
    if (nestedResumeInFlight) return { status: 'in-progress' };
    const record = await nestedPendingForWorkspace();
    if (!record || argument?.root && !same(argument.root, record.root)) return { status: 'none' };
    const choice = await window.showWarningMessage('Stop nested Java project import?', {
      modal: true,
      detail: `${record.completed} of ${record.selected.length} projects have been imported. ` +
        'The cloned files and completed imports remain. The pending projects will be removed.'
    }, 'Stop Import');
    if (choice !== 'Stop Import') return { status: 'cancelled', root: record.root };
    if (nestedResumeInFlight) return { status: 'in-progress' };
    const current = await nestedPendingForWorkspace();
    if (!current || !same(current.root, record.root) ||
        current.createdAt !== record.createdAt || current.fingerprint !== record.fingerprint ||
        current.completed !== record.completed) return { status: 'changed', root: record.root };
    await pendingState.update(nestedPendingKey(record.root), undefined);
    publish(null);
    return { status: 'stopped', root: record.root, completed: record.completed };
  }

  function verifyReviewedProject(review, pending, selectedModel) {
    try {
      const current = verifyProjectReview(review);
      if (selectedModel?.digest && !current.available.some(item =>
        item.file === selectedModel.file && item.model === selectedModel.model &&
        item.digest === selectedModel.digest)) {
        throw Error('The selected project descriptor changed. Review the import again.');
      }
      return current;
    }
    catch (error) {
      if (pending) error.staleImport = true;
      throw error;
    }
  }

  async function observeExistingSources(review) {
    const triggerFile = review.existingSources.triggerFile;
    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(triggerFile));
    await window.showTextDocument(document, { preview: false });
    let cancellation;
    let observed;
    try {
      observed = await window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: 'Discover Java sources in ' + review.name,
        cancellable: true
      }, async (_, token) => {
        cancellation = token;
        const deadline = Date.now() + sourceDiscoveryMs;
        for (;;) {
          if (token.isCancellationRequested) return null;
          const snapshot = await refresh({ cancellation: token });
          const matches = snapshot.projects.filter(project => inside(project.root, review.root))
            .map(project => ({ project, sourceRoot: project.sourceRoots.find(sourceRoot =>
              !sourceRoot.unavailable && inside(sourceRoot.path, triggerFile)) }))
            .filter(item => item.sourceRoot);
          const exact = matches.find(item => path.normalize(item.project.root).toLowerCase() ===
            path.normalize(review.root).toLowerCase());
          if (exact || matches.length) return exact || matches[0];
          if (Date.now() >= deadline) return { project: null };
          await new Promise(resolve => setTimeout(resolve, 250));
        }
      });
    } catch (error) {
      if (!cancellation?.isCancellationRequested) throw error;
    }
    if (cancellation?.isCancellationRequested || !observed) {
      return { status: 'cancelled', step: 'discovery', root: review.root };
    }
    if (!observed.project) {
      void window.showWarningMessage('The Java engine did not recognize this folder as a Java project or source root. The source file remains open. Review Java output or open the folder as its own workspace.')
        .catch(error => output?.appendLine('Project import notice: ' + error.message));
      return { status: 'not-discovered', root: review.root, triggerFile };
    }
    const exact = path.normalize(observed.project.root).toLowerCase() ===
      path.normalize(review.root).toLowerCase();
    void window.showInformationMessage(exact
      ? `${review.name} is recognized by the Java engine. Its source root is ${observed.sourceRoot.name || observed.sourceRoot.path}.`
      : `${review.name} is recognized as a source folder of ${observed.project.name}. It is not a separate imported project.`,
    'Review Source Roots').then(answer => answer === 'Review Source Roots' &&
      reviewSourceRoots({ projectUri: observed.project.uri }))
      .catch(error => output?.appendLine('Source root review: ' + error.message));
    return { status: exact ? 'observed-sources' : 'observed-in-parent', root: review.root,
      projectRoot: observed.project.root, sourceRoot: observed.sourceRoot.path, triggerFile };
  }

  async function reviewProjectModules(argument) {
    if (!vscode.workspace.isTrusted) throw Error('Trust the workspace before reviewing Java project modules.');
    const snapshot = await refresh();
    const selected = await chooseProject(argument);
    if (!selected) return { status: 'cancelled' };
    const current = snapshot.projects.find(item => item.id === selected.id || item.uri === selected.uri);
    if (!current) throw Error('Refresh Java Projects and choose a current project again.');
    const roots = workspaceRoots(), modelRoot = declaredModelRoot(current, roots);
    const observed = snapshot.projects.filter(item => inside(modelRoot, item.root))
      .sort((left, right) => left.root.localeCompare(right.root));
    const gradleReview = current.tool === 'gradle' ? gradleStaticReview(modelRoot, roots) : undefined;
    const declared = current.tool === 'maven' ? mavenReactorMembers(modelRoot, roots) :
      gradleReview?.members;
    const missing = declared?.filter(member => !observed.some(item => same(item.root, member))) || [];
    const unresolved = gradleReview?.missing || [];
    const rows = [
      ...observed.map(item => ({
        label: path.relative(modelRoot, item.root) || '.',
        description: `${item.tool} · ${item.sourceRoots.filter(root => !root.unavailable).length} source roots${item.buildOnly ? ' · build only' : ''}`,
        detail: item.root,
        project: item
      })),
      ...missing.map(root => ({ label: path.relative(modelRoot, root),
        description: `Declared local ${current.tool === 'maven' ? 'Maven' : 'Gradle'} module · not observed by JDT`,
        detail: root, project: null })),
      ...unresolved.map(item => ({ label: item.relative,
        description: item.reason === 'missing-build'
          ? 'Declared Gradle module · build descriptor missing'
          : 'Declared Gradle module · directory missing',
        detail: path.join(modelRoot, item.relative), project: null, unresolved: true }))
    ];
    if (!rows.length) {
      await window.showWarningMessage('The Java engine reported no components under ' + modelRoot + '.');
      return { status: 'empty', modelRoot };
    }
    const choice = await window.showQuickPick(rows, {
      title: `${path.basename(modelRoot)} · ${observed.length} observed project components`,
      placeHolder: declared
        ? `${declared.length} local ${current.tool === 'maven' ? 'Maven reactor' : 'static Gradle'} members reviewed; ${unresolved.length} missing declarations and ${gradleReview?.unsupportedCount || 0} unverified settings entries or module paths; select a component`
        : 'JDT observed components only; dynamic Gradle and Maven module membership is not inferred here'
    });
    if (!choice) return { status: 'cancelled', modelRoot };
    if (!choice.project) {
      await window.showWarningMessage(choice.unresolved
        ? 'This declared Gradle module is absent or has no supported build descriptor. Review settings.gradle and the module files before using it.'
        : 'This declared module was not reported by the Java engine. Review Java output before using its source roots.');
    } else {
      const item = choice.project;
      const details = [
        `Project: ${item.root}`,
        `Observed model: ${item.tool}`,
        `JDK: ${item.jdk || 'not reported by JDT'}`,
        `Source roots: ${item.sourceRoots.filter(root => !root.unavailable).length}`,
        item.buildOnly ? 'This component is build only.' : ''
      ].filter(Boolean).join('\n');
      const action = await window.showInformationMessage(item.name + ' · Java component',
        { modal: true, detail: details }, 'Review Source Roots');
      if (action === 'Review Source Roots') await reviewSourceRoots({ projectUri: item.uri });
    }
    return { status: missing.length || unresolved.length || gradleReview && !gradleReview.complete
      ? 'incomplete-observation' : 'reviewed', modelRoot,
      observed: observed.map(item => ({ root: item.root, tool: item.tool,
        sourceRoots: item.sourceRoots.filter(sourceRoot => !sourceRoot.unavailable).length })),
      verifiedMavenMembers: current.tool === 'maven' ? declared?.length ?? null : null,
      verifiedGradleMembers: current.tool === 'gradle' && gradleReview?.complete
        ? declared?.length ?? null : null,
      missing: missing.map(root => root),
      ...(gradleReview && { missingDeclaredModules: unresolved,
        unverifiedReviewEntries: gradleReview.unsupportedCount }) };
  }

  async function editSourceRoots(argument) {
    if (!vscode.workspace.isTrusted) throw Error('Trust the workspace before changing Java source roots.');
    const snapshot = await refresh();
    const selected = await chooseProject(argument);
    if (!selected) return { status: 'cancelled' };
    const project = snapshot.projects.find(item => item.id === selected.id || item.uri === selected.uri);
    if (!project) throw Error('Refresh Java Projects and choose a current project again.');
    const roots = workspaceRoots();
    physicalWorkspacePath(project.root, roots);
    const managedBuild = project.tool !== 'java' || project.buildOnly ||
      hasBuildNature(project.natures) ||
      ['pom.xml', 'build.gradle', 'build.gradle.kts'].some(name => fs.existsSync(path.join(project.root, name)));
    if (managedBuild) {
      await window.showWarningMessage('Maven and Gradle source roots come from the build model. Edit its build configuration and reimport the project.');
      return { status: 'build-managed', projectUri: project.uri };
    }
    const action = await window.showQuickPick([
      { label: 'Mark Directory as Sources Root', kind: 'add' },
      { label: 'Unmark Sources Root', kind: 'remove' }
    ], { title: project.name + ' · Source Roots',
      placeHolder: 'General Java projects: Sources Root only. Test, resources and excluded roles are not editable here.' });
    if (!action) return { status: 'cancelled', step: 'action' };
    let directory;
    if (action.kind === 'add') {
      const picked = (await window.showOpenDialog({
        title: 'Mark Directory as Sources Root', openLabel: 'Review Directory',
        canSelectFiles: false, canSelectFolders: true, canSelectMany: false,
        defaultUri: vscode.Uri.file(project.root)
      }))?.[0];
      if (!picked) return { status: 'cancelled', step: 'directory' };
      directory = physicalWorkspacePath(picked.fsPath, roots);
    } else {
      const candidates = project.sourceRoots.filter(root => !root.unavailable && !root.generated &&
        inside(project.root, root.path));
      const picked = await window.showQuickPick(candidates.map(root => ({
        label: root.name || path.relative(project.root, root.path) || '.',
        description: root.scope || 'source', detail: root.path, path: root.path
      })), { title: project.name + ' · Unmark Sources Root' });
      if (!picked) return { status: 'cancelled', step: 'directory' };
      directory = physicalWorkspacePath(picked.path, roots);
    }
    if (!inside(project.root, directory)) throw Error('Choose a physical directory inside the selected Java project.');
    const already = project.sourceRoots.some(root => !root.unavailable && same(root.path, directory));
    if (action.kind === 'add' && already) return { status: 'unchanged', projectUri: project.uri, directory };
    if (action.kind === 'remove' && !already) throw Error('The selected source root changed. Review the project again.');
    const confirmation = await window.showWarningMessage(action.kind === 'add'
      ? `Mark ${directory} as a Java Sources Root?`
      : `Remove ${directory} from this project's Java source roots?`,
    { modal: true, detail: 'Only the Java project model changes. Source files remain on disk.' },
    action.kind === 'add' ? 'Mark as Sources Root' : 'Unmark Sources Root');
    if (confirmation !== (action.kind === 'add' ? 'Mark as Sources Root' : 'Unmark Sources Root')) {
      return { status: 'cancelled', step: 'confirmation' };
    }
    if (['pom.xml', 'build.gradle', 'build.gradle.kts'].some(name => fs.existsSync(path.join(project.root, name)))) {
      throw Error('A build model appeared during source root review. Refresh the project before editing.');
    }
    if (snapshot.projects.some(item => !same(item.root, project.root) && inside(project.root, item.root) &&
      inside(item.root, directory))) {
      throw Error('The selected directory belongs to another imported Java component.');
    }
    const sourceKey = 'org.eclipse.jdt.ls.core.sourcePaths', natureKey = 'org.eclipse.jdt.ls.core.natureIds';
    const live = await java.requestWorkspaceCommand('java.project.getSettings',
      [project.uri, [sourceKey, natureKey]]);
    if (!Array.isArray(live?.[sourceKey]) || hasBuildNature(live?.[natureKey])) {
      throw Error('The Java engine no longer reports an editable general Java source model.');
    }
    const livePresent = live[sourceKey].some(root => same(root, directory));
    if (action.kind === 'add' && livePresent) return { status: 'unchanged', projectUri: project.uri, directory };
    if (action.kind === 'remove' && !livePresent) {
      throw Error('The selected source root changed in the Java engine. Review it again.');
    }
    const command = action.kind === 'add' ? 'java.project.addToSourcePath' : 'java.project.removeFromSourcePath';
    const response = await java.requestWorkspaceCommand(command, [pathToFileURL(directory).href]);
    if (response?.status !== true) throw Error(response?.message || 'The Java engine rejected the source root change.');
    const updated = await refresh();
    const current = updated.projects.find(item => same(item.root, project.root));
    const confirmed = current?.sourceRoots.find(root => !root.unavailable && same(root.path, directory));
    const matchesRequest = action.kind === 'add'
      ? Boolean(confirmed && confirmed.scope !== 'test' && !confirmed.generated)
      : !confirmed;
    if (!current || !matchesRequest) {
      await window.showWarningMessage('The Java engine accepted the request, but its refreshed source roots did not confirm the change. Review Java output before retrying.');
      return { status: 'not-confirmed', projectUri: project.uri, directory };
    }
    await window.showInformationMessage(action.kind === 'add'
      ? 'Sources Root added: ' + directory : 'Sources Root removed: ' + directory);
    return { status: 'edited', action: action.kind, projectUri: project.uri, directory };
  }

  async function projectTrustChoice(root) {
    if (typeof vscode.commands.executeCommand !== 'function') return null;
    let choice;
    try {
      choice = await vscode.commands.executeCommand('rocketbrain.desktop.projectTrustDialog', { path: root });
    } catch (error) {
      // The extension can also run outside the standalone Desktop shell.
      if (!/command .* not found|not a registered command/i.test(String(error?.message || error))) throw error;
      return null;
    }
    if (choice === undefined) return null;
    if (!choice || !['trusted', 'safe-mode', 'cancelled'].includes(choice.status) ||
        !choice.path || !same(choice.path, root)) {
      throw Error('The project trust choice does not match the reviewed folder.');
    }
    return choice;
  }

  async function chooseProjectModel(review, force = false) {
    const candidates = review.available;
    if (candidates.length === 1 && !force) return candidates[0];
    if (candidates.length > 1 && typeof vscode.commands.executeCommand === 'function') {
      try {
        const choice = await vscode.commands.executeCommand('rocketbrain.desktop.projectModelDialog', {
          path: review.root,
          models: candidates.map(item => ({ file: item.file, model: item.model,
            label: item.model === 'maven' ? 'Maven project' : item.label }))
        });
        if (choice?.status === 'cancelled') return null;
        if (choice !== undefined) {
          const selected = choice?.status === 'selected' &&
            candidates.find(item => item.file === choice.file && item.model === choice.model);
          if (!selected) throw Error('The project model choice did not match the reviewed configurations.');
          return selected;
        }
      } catch (error) {
        // The VSIX can still be used outside the standalone Desktop shell.
        if (!/command .* not found|not a registered command/i.test(String(error?.message || error))) throw error;
      }
    }
    return (await window.showQuickPick(candidates.map(item => ({
      label: item.label, description: item.file, item
    })), { title: review.name + ' · Select Project Model',
      placeHolder: 'Review one local build configuration' }))?.item;
  }

  function projectWorkspaceRoot(argument, projectRoot) {
    if (argument?.workspaceRoot === undefined) return projectRoot;
    const selected = argument.workspaceRoot;
    if (typeof selected !== 'string' || !path.isAbsolute(selected)) {
      throw Error('Choose an absolute repository folder for the nested project.');
    }
    const stat = fs.lstatSync(selected);
    if (!stat.isDirectory() || stat.isSymbolicLink()) {
      throw Error('Choose a physical repository folder for the nested project.');
    }
    const root = fs.realpathSync.native(selected);
    if (!inside(root, projectRoot)) {
      throw Error('The reviewed project is no longer inside the selected repository.');
    }
    return root;
  }

  async function projectWindowChoice(root, argument, placeHolder) {
    if (typeof argument?.openInNewWindow === 'boolean') {
      return { newWindow: argument.openInNewWindow };
    }
    const roots = workspaceRoots();
    if (!roots.length || roots.some(current => same(current, root))) return { newWindow: false };
    const policy = vscode.workspace.getConfiguration?.('rocketbrain.java')?.get('openProjectIn', 'ask');
    if (policy === 'newWindow') return { newWindow: true };
    if (policy === 'thisWindow') return { newWindow: false };
    return window.showQuickPick([
      { label: 'Open in Current Window', newWindow: false },
      { label: 'Open in New Window', newWindow: true }
    ], { title: 'Open ' + path.basename(root), placeHolder });
  }

  async function importProject(argument, pending, { silentUntrusted = false, reviewedModel, origin,
    onBeforeConfiguration, onBeforeJavaStart, skipEclipseLocationReview = false,
    silentResult = false, staysHere = false } = {}) {
    const selected = argument?.resourceUri || argument?.uri || argument;
    const picked = selected || (await window.showOpenDialog({
      title: 'Open an Existing Java Project', openLabel: 'Review Project',
      canSelectFiles: true, canSelectFolders: true, canSelectMany: false
    }))?.[0];
    if (!picked) return { status: 'cancelled', step: 'selection' };
    if (!pending && !reviewedModel && !skipEclipseLocationReview) {
      const candidate = typeof picked === 'string' ? picked : picked.fsPath;
      if (typeof candidate === 'string' && path.isAbsolute(candidate)) {
        const directory = fs.lstatSync(candidate).isDirectory() ? candidate : path.dirname(candidate);
        if (argument?.safeMode !== true && reviewSettingsOnlyMaven(directory)) {
          return projectFromExistingSources({ uri: directory,
            ...(argument?.origin === 'clone' && { origin: 'clone' }),
            ...(argument?.workspaceRoot && { workspaceRoot: argument.workspaceRoot }),
            ...(typeof argument?.openInNewWindow === 'boolean' && { openInNewWindow: argument.openInNewWindow }) });
        }
        const eclipse = await importEclipseSelection(path.resolve(candidate), argument);
        if (eclipse) return eclipse;
      }
    }
    let review;
    try { review = reviewProjectSelection(typeof picked === 'string' ? picked : picked.fsPath); }
    catch (error) {
      if (pending) error.staleImport = true;
      throw error;
    }
    const openRoot = projectWorkspaceRoot(argument, review.root);
    if (pending && (!same(review.root, pending.projectRoot || pending.root) ||
      !same(openRoot, pending.root) || !same(review.selected, pending.selected) ||
      review.reviewId !== pending.reviewId || !workspaceRoots().some(root => same(root, openRoot)))) {
      const error = Error('The reviewed project changed or is no longer open. Start import again.');
      error.staleImport = true;
      throw error;
    }
    const existingSources = !review.available.length && Boolean(review.existingSources?.triggerFile) &&
      (!review.existingSources.nestedBuildFile || review.netBeansAnt);
    if (!review.available.length && !existingSources) {
      await window.showWarningMessage(review.existingSources?.nestedBuildFile
        ? `A nested build file was found at ${review.existingSources.nestedBuildFile}. Choose that project folder separately before opening existing sources.`
        : 'No Maven, Gradle, Eclipse or Java source project was found in this directory.');
      return { status: 'unsupported', step: 'model', root: review.root };
    }
    const sourceModel = existingSources ? { model: 'sources', label: 'Existing Java Sources',
      file: path.relative(review.root, review.existingSources.triggerFile) } : null;
    let reviewedSelection;
    if (reviewedModel) {
      if (review.reviewId !== reviewedModel.reviewId) {
        throw Error('The reviewed project changed. Choose its external model again.');
      }
      reviewedSelection = review.available.find(item => item.file === reviewedModel.file &&
        item.model === reviewedModel.model && item.digest === reviewedModel.digest);
      if (!reviewedSelection) throw Error('The selected external model changed. Review the project again.');
    }
    let selectedModel = pending
      ? [sourceModel, ...review.available].filter(Boolean).find(item => item.model === pending.model.model &&
        item.file === pending.model.file && item.digest === pending.model.digest)
      : reviewedSelection || sourceModel || await chooseProjectModel(review);
    if (pending && !selectedModel) {
      const error = Error('The reviewed build model changed. Start import again.');
      error.staleImport = true;
      throw error;
    }
    if (!selectedModel) return { status: 'cancelled', step: 'model' };
    if (!existingSources && reviewProjectSelection(review.root).available
      .filter(item => item.model === selectedModel.model).length > 1) {
      await window.showWarningMessage('Both Gradle build.gradle and build.gradle.kts are present. The Java engine cannot confirm which script it used. Choose a project with one Gradle build script.');
      return { status: 'descriptor-ambiguous', root: review.root };
    }
    let isTrustAnswered = false, waiting;
    if (!pending) {
      waiting = await pendingForWorkspace();
      // What is imported into the folder that is open runs with the trust of that folder, so the question is about it.
      const outer = staysHere && argument?.safeMode !== true && workspaceRoots().find(root =>
        inside(root, openRoot) && !same(root, openRoot) && !vscode.workspace.isTrusted);
      const trust = argument?.safeMode === true
        ? { status: 'safe-mode', path: openRoot } : await projectTrustChoice(outer || openRoot);
      if (trust?.status === 'cancelled') return { status: 'cancelled', step: 'trust', root: openRoot };
      if (trust?.status === 'safe-mode' && outer) return { status: 'trust-needed', root: review.root };
      if (trust?.status === 'safe-mode') {
        verifyReviewedProject(review, pending, selectedModel);
        const roots = workspaceRoots();
        const alreadyOpen = roots.some(root => same(root, openRoot));
        const choice = alreadyOpen ? null : await projectWindowChoice(openRoot, argument,
          'Choose where to preview this project');
        if (!alreadyOpen && !choice) return { status: 'cancelled', step: 'window', root: openRoot };
        const key = pendingKey(openRoot), previous = pendingState?.get(key);
        const restorePreview = async () => {
          if (pendingState) await pendingState.update(key, previous);
          publish(previous);
        };
        if (pendingState) {
          const record = { version: 1, root: openRoot,
            ...(origin === 'clone' && { origin: 'clone' }),
            ...(!same(openRoot, review.root) && { projectRoot: review.root }),
            selected: review.selected, reviewId: review.reviewId,
            model: { model: selectedModel.model, file: selectedModel.file, digest: selectedModel.digest },
            createdAt: now(), state: 'open-requested', reason: 'trust' };
          await pendingState.update(key, record);
          publish(record, 'trust-needed');
        }
        try {
          if (!alreadyOpen) {
            const opened = await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(openRoot),
              { forceNewWindow: choice.newWindow });
            if (opened === false) {
              await restorePreview();
              return { status: 'cancelled', step: 'open-folder', root: openRoot };
            }
          }
        } catch (error) {
          await restorePreview();
          throw error;
        }
        return { status: 'opened', root: openRoot, safeMode: true, requiresContinuation: false };
      }
      isTrustAnswered = trust?.status === 'trusted';
      verifyReviewedProject(review, pending, selectedModel);
    }
    // Below a folder that nobody trusts a project that was trusted needs a window of its own.
    const isInWindow = () => workspaceRoots().some(root => same(root, openRoot) ||
      inside(root, openRoot) && (staysHere || vscode.workspace.isTrusted));
    const isOpen = isInWindow();
    if (isOpen && isTrustAnswered) {
      // Trust that was given a moment ago has also started the import that waited for it. The same project is not imported twice.
      const resumed = await resumeInFlight, nested = await nestedResumeInFlight;
      if (resumed && waiting && waiting.model.model === selectedModel.model &&
          same(waiting.projectRoot || waiting.root, review.root) &&
          !['none', 'trust-needed', 'retry-required', 'model-review'].includes(resumed.status)) return resumed;
      if (nested?.outcomes?.some(item => same(path.dirname(path.join(nested.root, item.file)), review.root))) return nested;
    }
    if (isOpen && !vscode.workspace.isTrusted) {
      if (silentUntrusted) return { status: 'trust-needed', root: review.root };
      const trust = await window.showWarningMessage(existingSources
        ? 'Trust the workspace before asking the Java engine to discover existing sources.'
        : 'Project import runs build configuration. Trust the workspace before importing.',
        { modal: true, detail: 'The folder can remain open in Restricted Mode without running Java project discovery.' },
        'Manage Trust', ...(pending ? ['Cancel Import'] : []));
      if (trust === 'Cancel Import') return { status: 'cancelled', step: 'trust', root: review.root };
      if (trust === 'Manage Trust') await vscode.commands.executeCommand('workbench.trust.manage');
      return { status: 'trust-needed', root: review.root };
    }

    let buildImportSettings;
    if ((!pending || pending.reason === 'trust') && (selectedModel.model === 'gradle' ||
        selectedModel.model === 'maven' && vscode.workspace?.getConfiguration?.('rocketbrain.java')
          ?.get('maven.showSettingsDialogForNewProjects', false) === true)) {
      for (;;) {
        if (typeof vscode.commands.executeCommand !== 'function') break;
        const config = vscode.workspace?.getConfiguration?.('rocketbrain.java');
        let choice;
        try {
          choice = await vscode.commands.executeCommand('rocketbrain.desktop.buildImportSettingsDialog', {
            path: review.root, model: selectedModel.model,
            userSettings: config?.get('maven.userSettings', ''),
            localRepository: config?.get('maven.localRepository', ''),
            distribution: config?.get('gradleDistribution', 'wrapper'),
            gradleHome: config?.get('gradleImportHome', '') || config?.get('gradleHome', ''),
            javaHome: config?.get('gradleJavaHome', ''),
            userHome: config?.get('gradleUserHome', '')
          });
        } catch (error) {
          if (!/command .* not found|not a registered command/i.test(String(error?.message || error))) throw error;
          break; // The extension also runs without the standalone Desktop shell.
        }
        if (choice === undefined) break;
        if (choice?.status === 'cancelled') return { status: 'cancelled', step: 'build-settings' };
        if (choice?.status === 'back') {
          const previous = await chooseProjectModel(review, true);
          if (!previous) return { status: 'cancelled', step: 'model' };
          selectedModel = previous;
          if (reviewProjectSelection(review.root).available
            .filter(item => item.model === selectedModel.model).length > 1) {
            await window.showWarningMessage('Choose a project with one Gradle build script before importing it.');
            return { status: 'descriptor-ambiguous', root: review.root };
          }
          if (selectedModel.model !== 'maven' && selectedModel.model !== 'gradle') break;
          if (selectedModel.model === 'maven' && config?.get('maven.showSettingsDialogForNewProjects', false) !== true) break;
          continue;
        }
        let values;
        try { values = await reviewBuildImportSettings(selectedModel.model, choice); }
        catch (error) {
          await window.showErrorMessage('Build import settings: ' + error.message);
          continue;
        }
        verifyReviewedProject(review, pending, selectedModel);
        buildImportSettings = values;
        break;
      }
    }

    // The project runs code of its own. Whoever trusted the folder has said yes to that; with the trust of the editor
    // switched off, or outside the desktop application, nobody was asked yet.
    const isTrustOff = vscode.workspace?.getConfiguration?.('security.workspace.trust')?.get?.('enabled', true) === false;
    if ((!pending || pending.reason === 'trust') && (isTrustOff || !isOpen && !isTrustAnswered)) {
      const engineJdk = java.getState().javaHome || null;
      const jdks = configuredJdks();
      const candidateSources = selectedModel.model === 'gradle' && selectedModel.moduleReview
        ? [...review.sourceRoots, ...selectedModel.moduleReview.members.flatMap(member => member.sourceRoots)]
        : review.sourceRoots;
      const sourcePreview = candidateSources.length ? candidateSources.slice(0, 8)
        .map(item => `${item.relative} · ${item.role}`).join('\n') : 'No conventional source directories found';
      const detail = [
        `${openRoot === review.root ? review.root : `${openRoot}\nNested project: ${review.root}`}\n${selectedModel.label} · ${selectedModel.file}`,
        `Language engine JDK: ${engineJdk || 'resolved when the Java engine starts'}`,
        `Other configured execution JDKs: ${jdks.length}`,
        `Candidate source roots (${candidateSources.length} reviewed; the imported model decides actual roots):\n${sourcePreview}`,
        selectedModel.moduleGraph
          ? `${selectedModel.moduleGraph.members.length} local declared modules passed a bounded static review. The Java engine must still report imported components.`
          : selectedModel.model === 'gradle' && selectedModel.moduleReview && !selectedModel.moduleReview.complete
            ? `${selectedModel.moduleReview.members.length} statically reviewed Gradle modules have physical directories and build files. ${selectedModel.moduleReview.missing.length} declarations lack a directory or build file; ${selectedModel.moduleReview.unsupportedCount} settings entries or module paths could not be verified statically. The full module graph remains unverified. Only components actually reported by the Java engine will be available.`
          : 'Module membership is determined by the Java engine; dynamic build declarations are not inferred here.',
        existingSources
          ? review.netBeansAnt
            ? 'The NetBeans Ant build and .nbproject metadata remain in place. Java source discovery does not execute the Ant build or install its optional integration.'
            : 'Opening the Java file asks the language engine to discover unmanaged sources. No build file was found in this bounded source review. Starting the engine may also load other open workspace projects and their build configurations.'
          : 'Maven/Gradle import may execute project build scripts. Annotation processors of the project run as well. This review does not run scripts.',
        buildImportSettings ? `Build import settings staged: ${selectedModel.model === 'gradle'
          ? `${buildImportSettings.gradleDistribution === 'local' ? 'local Gradle' : 'wrapper'}, ${
            buildImportSettings.gradleJavaHome ? 'selected Gradle JVM' : 'automatic Gradle JVM'}, ${
            buildImportSettings.gradleUserHome ? 'selected Gradle user home' : 'default Gradle user home'}`
          : `${buildImportSettings['maven.userSettings'] ? 'selected Maven user settings' : 'default Maven user settings'}, ${
            buildImportSettings['maven.localRepository'] ? 'selected local repository' : 'default local repository'}`}.` : '',
        review.ambiguous && selectedModel.model !== 'eclipse' && !existingSources
          ? 'If Java already imported this folder through another build model, continuing replaces only its Java engine registration; project files remain on disk.'
          : ''
      ].join('\n\n');
      const approved = await window.showWarningMessage('Review Java project import',
        { modal: true, detail }, 'Continue');
      if (approved !== 'Continue') return { status: 'cancelled', step: 'review' };
    }
    verifyReviewedProject(review, pending, selectedModel);
    const applyBuildImportSettings = async () => {
      if (!buildImportSettings) return null;
      const config = vscode.workspace?.getConfiguration?.('rocketbrain.java');
      const defaults = { gradleDistribution: 'wrapper', gradleImportHome: '', gradleJavaHome: '',
        gradleUserHome: '', 'maven.userSettings': '', 'maven.localRepository': '' };
      if (Object.entries(buildImportSettings).some(([key, value]) => config?.get(key, defaults[key]) !== value)) {
        if (!java.configureImportSettings) throw Error('The Java engine cannot apply build import settings.');
        const previous = Object.fromEntries(Object.keys(buildImportSettings).map(key => {
          const inspected = config?.inspect?.(key);
          return [key, inspected && 'globalValue' in inspected ? inspected.globalValue :
            config?.get(key, defaults[key])];
        }));
        await java.configureImportSettings(buildImportSettings);
        return previous;
      }
      return null;
    };

    if (!isInWindow()) {
      const windowChoice = await projectWindowChoice(openRoot, argument,
        'Import resumes after the folder opens');
      if (!windowChoice) return { status: 'cancelled', step: 'window' };
      verifyReviewedProject(review, pending, selectedModel);
      projectWorkspaceRoot(argument, review.root);
      if (!pendingState) throw Error('Import continuation storage is unavailable. The project was not opened.');
      const previousBuildSettings = await applyBuildImportSettings();
      const rollbackOpening = async () => {
        try { await clearPending(openRoot); }
        finally {
          if (previousBuildSettings) await java.configureImportSettings(previousBuildSettings);
        }
      };
      let opened;
      try {
        await pendingState.update(pendingKey(openRoot), {
          version: 1, root: openRoot,
          ...(origin === 'clone' && { origin: 'clone' }),
          ...(!same(openRoot, review.root) && { projectRoot: review.root }),
          selected: review.selected, reviewId: review.reviewId,
          model: { model: selectedModel.model, file: selectedModel.file, digest: selectedModel.digest },
          createdAt: now(), state: 'open-requested'
        });
        if (onBeforeJavaStart) await onBeforeJavaStart();
        opened = await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(openRoot),
          { forceNewWindow: windowChoice.newWindow });
      } catch (error) {
        await rollbackOpening();
        throw error;
      }
      if (opened === false) {
        await rollbackOpening();
        return { status: 'cancelled', step: 'open-folder', root: openRoot };
      }
      return { status: 'opened', root: openRoot,
        ...(!same(openRoot, review.root) && { projectRoot: review.root }), requiresContinuation: true };
    }
    if (!vscode.workspace.isTrusted) return { status: 'trust-needed', root: review.root };
    await applyBuildImportSettings();
    if (onBeforeJavaStart) await onBeforeJavaStart();
    let state = java.getState().state === 'running' ? java.getState() : await java.start();
    if (state?.message === 'Switch to Java mode to start the Java engine.') {
      const admissionDeadline = Date.now() + 30_000;
      while (Date.now() < admissionDeadline && vscode.workspace.isTrusted &&
        state?.message === 'Switch to Java mode to start the Java engine.') {
        await new Promise(resolve => setTimeout(resolve, 500));
        state = await java.start();
      }
    }
    if (state?.state === 'starting' || java.getState().state === 'starting') {
      const deadline = Date.now() + 90_000;
      while (Date.now() < deadline && vscode.workspace.isTrusted && java.getState().state === 'starting') {
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      state = java.getState();
    }
    if (!vscode.workspace.isTrusted) return { status: 'trust-needed', root: review.root };
    if (state?.state !== 'running' && java.getState().state !== 'running') {
      void window.showWarningMessage('The Java engine did not start. Import the project again once it runs.',
        'Show Java Log').then(answer => answer === 'Show Java Log' &&
          vscode.commands.executeCommand('rocketbrain.java.engineProblem'))
        .catch(error => output?.appendLine('Java engine notice: ' + error.message));
      return { status: 'engine-not-ready', root: review.root };
    }
    verifyReviewedProject(review, pending, selectedModel);
    projectWorkspaceRoot(argument, review.root);
    if (existingSources) return observeExistingSources(review);
    if (onBeforeConfiguration) await onBeforeConfiguration();
    const indeterminateRecord = priorObservedRoots => ({ version: 1, root: openRoot,
      ...(origin === 'clone' && { origin: 'clone' }),
      ...(!same(openRoot, review.root) && { projectRoot: review.root }),
      selected: review.selected, reviewId: review.reviewId,
      model: { model: selectedModel.model, file: selectedModel.file,
        digest: selectedModel.digest }, createdAt: now(),
      ...(priorObservedRoots?.length && { priorObservedRoots }) });
    let result, importCancellation;
    try {
      result = await window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: 'Import ' + review.name + ' · ' + selectedModel.label,
        cancellable: true
      }, (_, cancellation) => {
        importCancellation = cancellation;
        return resyncProject({
        projectUri: pathToFileURL(review.root).href,
        configurationFile: selectedModel.path,
        expectedDescriptorDigest: selectedModel.digest,
        expectedFingerprint: review.fingerprint,
        expectedModuleFingerprint: selectedModel.moduleGraph?.fingerprint,
        expectedModuleReviewFingerprint: selectedModel.model === 'gradle' &&
          !selectedModel.moduleGraph ? selectedModel.moduleReview?.fingerprint : undefined,
        expectedModel: selectedModel.model,
        allowProjectExecution: true,
        cancellation
      });
      });
    } catch (error) {
      if (!pending && !onBeforeConfiguration && pendingState &&
          /may still be running/i.test(error.message || '')) {
        await persistPending(indeterminateRecord(), 'indeterminate', 'review-required');
      }
      if (selectedModel.model === 'gradle' && !importCancellation?.isCancellationRequested &&
          java.activateSourceFallback && !java.getSourceFallback?.() &&
          !/\b(?:cancelled|changed|stale|untrusted)\b/i.test(error.message || '')) {
        let plan;
        try { plan = reviewGradleSourceFallback(selectedModel.path); }
        catch (reviewError) { output?.appendLine('Source-only Gradle review: ' + reviewError.message); }
        if (plan) {
          const action = await window.showWarningMessage('Gradle model import did not complete.',
            { modal: true, detail: `${error.message}\n\nCreate a separate JDT source index for ${plan.sourceRoots.length} physical Java roots in Rocketbrain app data, including ${plan.customSourceCandidates} candidates under custom src/<name>/java folders. This recovery action writes no metadata into the project. The earlier Gradle import may already have created local files. Custom source-set membership, Gradle dependencies and build results remain unverified through this index. ${plan.missingModules} declarations are missing and ${plan.unverifiedEntries} settings entries are unverified.` },
            'Index Java Sources');
          if (action === 'Index Java Sources') {
            const indexed = await java.activateSourceFallback(plan);
            await window.showInformationMessage(`Java source index attached for ${indexed.sourceRoots} source roots. Gradle project import remains incomplete.`);
            return indexed;
          }
        }
      }
      throw error;
    }
    const partialReview = selectedModel.model === 'gradle' && !selectedModel.moduleGraph &&
      selectedModel.moduleReview && !selectedModel.moduleReview.complete;
    const modules = selectedModel.moduleGraph?.members ||
      (partialReview ? selectedModel.moduleReview.members.map(member => member.root) : []);
    const matchesSelectedModel = project => {
      if (selectedModel.model !== 'maven' && selectedModel.model !== 'gradle') return true;
      return projectToolFromNatures(project.natures) === selectedModel.model;
    };
    // A Maven root that only holds modules is listed without natures. When its modules are not proven, the engine says which they are.
    const imported = result.projects.find(item => same(item.root, review.root) &&
      (matchesSelectedModel(item) || item.buildOnly && item.tool === selectedModel.model));
    const components = result.projects.filter(item => same(item.root, review.root) ||
      modules.some(member => same(member, item.root)) ||
      !modules.length && imported?.buildOnly && inside(review.root, item.root))
      .filter(matchesSelectedModel);
    if (!imported && !components.length) {
      throw Error('The Java engine did not report the reviewed project or its modules after import. Check Java output.');
    }
    const requiredMembers = requiredReviewedMembers(selectedModel);
    const observedMembers = requiredMembers.filter(member =>
      components.some(project => !project.buildOnly && same(project.root, member)));
    if (observedMembers.length < requiredMembers.length) {
      if (!pending && !onBeforeConfiguration && pendingState) {
        await persistPending(indeterminateRecord(), 'indeterminate', 'review-required');
      }
      const missing = requiredMembers.length - observedMembers.length;
      void window.showWarningMessage(`${review.name}: JDT reports ${observedMembers.length} of ` +
        `${requiredMembers.length} reviewed Java modules. ${missing} module${missing === 1 ? '' : 's'} ` +
        'have not appeared yet. Java navigation across the project is not confirmed. ' +
        'Check Java output and project status before retrying.')
        .catch(error => output?.appendLine('Project import review: ' + error.message));
      return { status: 'review-required', root: review.root, tool: selectedModel.model,
        reason: 'modules-unobserved', reviewedModules: requiredMembers.length,
        observedModules: observedMembers.length, unobservedReviewedModules: missing };
    }
    const existingObservation = Boolean(partialReview && result.importObservation &&
      result.importObservation.newlyObservedRoots.length === 0);
    const actualRoots = components.flatMap(item => item.sourceRoots.filter(root => !root.unavailable));
    const expectedJavaRoots = reviewedJavaSourceCount(review, selectedModel);
    const unobservedJavaRoots = missingReviewedJavaRoots(review, selectedModel, components).length;
    if (unobservedJavaRoots && (!actualRoots.length || !partialReview ||
        !partialGradleCounts(selectedModel.moduleReview, components).unobservedReviewedModules)) {
      if (!pending && !onBeforeConfiguration && pendingState) {
        await persistPending(indeterminateRecord(existingObservation
          ? result.importObservation.preexistingRoots : undefined), 'indeterminate', 'review-required');
      }
      const counts = partialReview ? partialGradleCounts(selectedModel.moduleReview, components) : null;
      const detail = unobservedJavaRoots === expectedJavaRoots
        ? `JDT reports a ${selectedModel.model === 'maven' ? 'Maven' : 'Gradle'} component but none of ${expectedJavaRoots} reviewed Java source roots yet.`
        : `JDT has not reported ${unobservedJavaRoots} of ${expectedJavaRoots} reviewed Java source roots.`;
      void window.showWarningMessage(`${review.name}: ${detail} Java navigation is not confirmed across those roots.${existingObservation ? ' The root import was requested, but JDT has shown no new component.' : ''} Check Java output and project status before retrying.`)
        .catch(error => output?.appendLine('Project import review: ' + error.message));
      return { status: existingObservation ? 'existing-observation' : 'review-required',
        root: review.root, tool: selectedModel.model, reason: 'source-roots-unobserved', expectedJavaRoots,
        observedJavaRoots: expectedJavaRoots - unobservedJavaRoots, unobservedJavaRoots,
        ...(existingObservation && { priorObservedRoots: result.importObservation.preexistingRoots }),
        ...(partialReview && { completeness: 'partial', ...counts }) };
    }
    if (partialReview) {
      const counts = partialGradleCounts(selectedModel.moduleReview, components);
      if (counts.unobservedReviewedModules) {
        if (!pending && !onBeforeConfiguration && pendingState) {
          await persistPending(indeterminateRecord(existingObservation
            ? result.importObservation.preexistingRoots : undefined), 'indeterminate', 'review-required');
        }
        void window.showWarningMessage(`${review.name}: JDT reports ${counts.observedModules} of ` +
          `${counts.reviewedModules} existing statically reviewed Gradle modules and ` +
          `${actualRoots.length} source roots. ${counts.unobservedReviewedModules} existing modules are not yet observed; ` +
          `${counts.unavailableDeclarations} declarations lack a directory or build file; ` +
          `${counts.unverifiedReviewEntries} settings entries or module paths could not be verified statically. ` +
          'The full module graph remains unverified. Java navigation across the project is not confirmed. ' +
          'Check Java output and project status before retrying.')
          .catch(error => output?.appendLine('Project import review: ' + error.message));
        return { status: 'review-required', root: review.root, tool: selectedModel.model,
          reason: 'modules-unobserved', completeness: 'partial', ...counts,
          ...(existingObservation && { priorObservedRoots: result.importObservation.preexistingRoots }) };
      }
    }
    if (existingObservation && !pending && !onBeforeConfiguration && pendingState) {
      await persistPending(indeterminateRecord(result.importObservation.preexistingRoots),
        'indeterminate', 'review-required');
    }
    const projectForReview = components.find(item => item.sourceRoots.some(root => !root.unavailable)) ||
      imported || components[0];
    const counts = partialReview
      ? partialGradleCounts(selectedModel.moduleReview, components) : null;
    if (!silentResult || partialReview) void (partialReview ? window.showWarningMessage : window.showInformationMessage)(
      partialReview
        ? `${review.name}: JDT reports ${counts.observedModules} of ${counts.reviewedModules} existing statically reviewed Gradle modules and ${actualRoots.length} source roots. ${counts.unobservedReviewedModules} existing modules are not yet observed; ${counts.unavailableDeclarations} declarations lack a directory or build file; ${counts.unverifiedReviewEntries} settings entries or module paths could not be verified statically. The full module graph remains unverified.${existingObservation ? ' The root import was requested, but JDT has shown no new component; review Java output before retrying.' : ''}`
        : `${review.name} imported. ${components.length} project components and ${actualRoots.length} source roots are available in Java Projects.`,
      'Review Source Roots', 'Review Project Modules').then(async action => {
        if (action === 'Review Source Roots') await reviewSourceRoots({ projectUri: projectForReview.uri });
        if (action === 'Review Project Modules') await reviewProjectModules({ projectUri: projectForReview.uri });
      }).catch(error => output?.appendLine('Project import review: ' + error.message));
    return { status: existingObservation ? 'existing-observation' : 'imported',
      root: review.root, tool: selectedModel.model,
      components: components.map(item => item.root),
      sourceRoots: actualRoots.map(item => ({ path: item.path, scope: item.scope })),
      ...(existingObservation && { priorObservedRoots: result.importObservation.preexistingRoots }),
      ...(partialReview && { completeness: 'partial', ...counts }) };
  }

  let eclipseResumeInFlight;
  async function eclipsePendingForWorkspace() {
    if (!pendingState) return null;
    for (const root of workspaceRoots()) {
      const record = pendingState.get(eclipsePendingKey(root));
      if (!record) continue;
      if (record.version !== 1 || !same(record.root || '', root) ||
          typeof record.reviewId !== 'string' || !Array.isArray(record.selected) ||
          !record.selected.length || !Number.isInteger(record.completed) ||
          record.completed < 0 || record.completed > record.selected.length ||
          !Number.isInteger(record.sourceRootsObserved) || record.sourceRootsObserved < 0 ||
          !Number.isFinite(record.createdAt) || now() - record.createdAt > PENDING_IMPORT_TTL_MS ||
          record.createdAt > now() + 60_000) {
        await pendingState.update(eclipsePendingKey(root), undefined);
        continue;
      }
      return record;
    }
    return null;
  }

  async function runEclipseWorkspaceImport(record) {
    const current = reviewEclipseWorkspace(record.root);
    if (current.reviewId !== record.reviewId) {
      throw Error('The Eclipse workspace changed. Review and select its projects again.');
    }
    const plan = reviewEclipseWorkspaceSelection(current, record.selected);
    if (!workspaceRoots().some(root => same(root, plan.root))) {
      return { status: 'opened', root: plan.root, requiresContinuation: true };
    }
    if (!vscode.workspace.isTrusted) return { status: 'trust-needed', root: plan.root };
    for (let index = record.completed; index < plan.projects.length; index++) {
      if (reviewEclipseWorkspace(plan.root).reviewId !== record.reviewId) {
        throw Error('The Eclipse workspace changed during import. Review its projects again.');
      }
      const project = plan.projects[index];
      const reviewed = reviewProjectSelection(project.projectFile);
      const selectedModel = reviewed.available.find(item => item.model === 'eclipse');
      if (!selectedModel || selectedModel.digest !== project.projectDigest) {
        throw Error('An Eclipse project descriptor changed. Review the workspace again.');
      }
      const pending = { root: plan.root, projectRoot: project.root,
        selected: reviewed.selected, reviewId: reviewed.reviewId,
        model: { model: 'eclipse', file: '.project', digest: selectedModel.digest } };
      const result = await importProject({ uri: vscode.Uri.file(project.projectFile),
        workspaceRoot: plan.root }, pending, { silentUntrusted: true,
        silentResult: true,
        onBeforeConfiguration: () => pendingState.update(eclipsePendingKey(plan.root),
          { ...record, state: 'retry-required', reason: 'indeterminate' }) });
      if (result.status !== 'imported') return { ...result, workspaceRoot: plan.root,
        completed: index, selected: plan.projects.length };
      if (reviewEclipseWorkspace(plan.root).reviewId !== record.reviewId) {
        throw Error('The Eclipse workspace changed during import. Review its projects again.');
      }
      const missing = project.sourceRoots.filter(source => !result.sourceRoots.some(observed =>
        same(observed.path, source.relative === '.' ? project.root :
          path.join(project.root, ...source.relative.split('/'))) &&
        (source.role !== 'test source' || observed.scope === 'test')));
      if (missing.length) {
        return { status: 'incomplete-observation', root: plan.root,
          project: project.name, missingSourceRoots: missing.map(item => item.relative),
          completed: index, selected: plan.projects.length };
      }
      record = { ...record, completed: index + 1,
        sourceRootsObserved: record.sourceRootsObserved + result.sourceRoots.length,
        state: 'open-requested' };
      await pendingState.update(eclipsePendingKey(plan.root), record);
    }
    await pendingState.update(eclipsePendingKey(plan.root), undefined);
    void window.showInformationMessage(`${plan.projects.length} Eclipse projects and ` +
      `${record.sourceRootsObserved} source roots are available in Java Projects.`)
      .catch(error => output?.appendLine('Eclipse workspace import notice: ' + error.message));
    return { status: 'imported', root: plan.root, tool: 'eclipse-workspace',
      selected: plan.projects.map(project => project.name),
      completed: plan.projects.length, sourceRootsObserved: record.sourceRootsObserved };
  }

  async function resumeEclipseWorkspaceImport({ manual = false } = {}) {
    if (eclipseResumeInFlight) return eclipseResumeInFlight;
    eclipseResumeInFlight = (async () => {
      const record = await eclipsePendingForWorkspace();
      if (!record) return { status: 'none' };
      if (record.reason === 'indeterminate') {
        return { status: 'review-required', root: record.root, completed: record.completed };
      }
      if (record.state === 'retry-required' && !manual) {
        return { status: 'retry-required',
          root: record.root, completed: record.completed };
      }
      if (!vscode.workspace.isTrusted) return { status: 'trust-needed', root: record.root };
      try {
        if (typeof java.prepareOriginalEclipseModel === 'function') {
          await java.prepareOriginalEclipseModel(record.root);
        }
        const result = await runEclipseWorkspaceImport(record);
        if (result.status !== 'imported' && result.status !== 'trust-needed' &&
            result.status !== 'opened') {
          const latest = pendingState.get(eclipsePendingKey(record.root)) || record;
          await pendingState.update(eclipsePendingKey(record.root),
            { ...latest, state: 'retry-required',
              reason: result.status === 'incomplete-observation' ? 'discovery' :
                result.status === 'engine-not-ready' ? 'engine' : 'import' });
        }
        return result;
      } catch (error) {
        const reason = /may still be running/i.test(error.message || '') ? 'indeterminate' : 'import';
        const latest = pendingState.get(eclipsePendingKey(record.root)) || record;
        await pendingState.update(eclipsePendingKey(record.root),
          { ...latest, state: 'retry-required', reason });
        output?.appendLine('Eclipse workspace import: ' + error.message);
        if (!manual) void window.showErrorMessage('Eclipse workspace import: ' + error.message)
          .catch(noticeError => output?.appendLine('Eclipse workspace import notice: ' + noticeError.message));
        return { status: 'error', message: error.message, root: record.root,
          completed: latest.completed };
      }
    })();
    try { return await eclipseResumeInFlight; }
    finally { eclipseResumeInFlight = undefined; }
  }

  const nestedContinuation = record => {
    const item = record?.selected?.[record.completed];
    if (!item) return null;
    return { root: record.root, projectRoot: path.dirname(path.join(record.root, item.file)),
      model: { model: item.model }, ...(record.origin === 'clone' && { origin: 'clone' }) };
  };
  const publishNested = (record, state) => publish(nestedContinuation(record), state);
  let nestedResumeInFlight;
  async function nestedPendingForWorkspace() {
    if (!pendingState) return null;
    for (const root of workspaceRoots()) {
      const record = pendingState.get(nestedPendingKey(root));
      if (!record) continue;
      const valid = record.version === 1 && same(record.root || '', root) &&
        /^[a-f0-9]{64}$/.test(record.fingerprint || '') &&
        Array.isArray(record.selected) && record.selected.length >= 2 &&
        record.selected.length <= 16 && Number.isInteger(record.completed) &&
        record.completed >= 0 && record.completed < record.selected.length &&
        Array.isArray(record.outcomes) && record.outcomes.length === record.completed &&
        record.selected.every(item => item && typeof item.file === 'string' &&
          item.file.length > 0 && !path.isAbsolute(item.file) &&
          !item.file.split(/[\\/]/).includes('..') &&
          /^[a-f0-9]{64}$/.test(item.digest || '') &&
          ['maven', 'gradle'].includes(item.model)) &&
        new Set(record.selected.map(item => path.dirname(item.file).toLowerCase())).size ===
          record.selected.length &&
        record.outcomes.every((item, index) => item?.file === record.selected[index].file &&
          item.model === record.selected[index].model &&
          Number.isInteger(item.components) && item.components >= 0 &&
          Number.isInteger(item.sourceRoots) && item.sourceRoots >= 0) &&
        (record.safeMode === undefined || record.safeMode === true) &&
        (record.origin === undefined || record.origin === 'clone') &&
        Number.isFinite(record.createdAt) && now() - record.createdAt <= PENDING_IMPORT_TTL_MS &&
        record.createdAt <= now() + 60_000;
      if (!valid) {
        await pendingState.update(nestedPendingKey(root), undefined);
        continue;
      }
      return record;
    }
    return null;
  }

  async function runNestedBuildImport(record) {
    if (!workspaceRoots().some(root => same(root, record.root))) {
      return { status: 'opened', root: record.root, requiresContinuation: true };
    }
    if (record.safeMode || !vscode.workspace.isTrusted) {
      publishNested(record, 'trust-needed');
      return { status: 'trust-needed', root: record.root, completed: record.completed };
    }
    const ordinary = await pendingForWorkspace(), eclipse = await eclipsePendingForWorkspace();
    if ((ordinary && same(ordinary.root, record.root)) ||
        (eclipse && same(eclipse.root, record.root))) {
      return { status: 'another-import', root: record.root, completed: record.completed };
    }
    for (let index = record.completed; index < record.selected.length; index++) {
      const current = reviewNestedBuilds(record.root);
      if (current.fingerprint !== record.fingerprint) {
        throw Error('The nested build list changed. Review the repository again.');
      }
      const item = record.selected[index];
      const candidate = current.candidates.find(row => row.file === item.file &&
        row.digest === item.digest && row.model === item.model);
      if (!candidate || !independentNestedCandidates(current.candidates).includes(candidate)) {
        throw Error('A selected nested build changed or joined another model. Review the repository again.');
      }
      const reviewed = reviewProjectSelection(candidate.path);
      const model = reviewed.available.find(row => row.file === path.basename(candidate.path) &&
        row.model === item.model);
      if (!model) throw Error('A selected nested build model changed. Review the repository again.');
      const pending = { root: record.root, projectRoot: reviewed.root,
        selected: reviewed.selected, reviewId: reviewed.reviewId,
        model: { model: model.model, file: model.file, digest: model.digest },
        reason: 'trust' };
      publishNested(record, 'syncing');
      const result = await importProject({ uri: vscode.Uri.file(candidate.path),
        workspaceRoot: record.root }, pending, { silentUntrusted: true, silentResult: true,
        origin: record.origin,
        onBeforeConfiguration: () => pendingState.update(nestedPendingKey(record.root),
          { ...record, state: 'retry-required', reason: 'indeterminate' }) });
      if (result.status !== 'imported') {
        return { ...result, workspaceRoot: record.root, completed: index,
          selected: record.selected.length, current: item.file };
      }
      const afterImport = reviewNestedBuilds(record.root);
      if (afterImport.fingerprint !== record.fingerprint ||
          !independentNestedCandidates(afterImport.candidates).some(candidate =>
            candidate.file === item.file && candidate.digest === item.digest &&
            candidate.model === item.model)) {
        throw Error('The nested build list or project membership changed during import. Review the repository again.');
      }
      const outcome = { file: item.file, model: item.model,
        components: Array.isArray(result.components) ? result.components.length : 0,
        sourceRoots: Array.isArray(result.sourceRoots) ? result.sourceRoots.length : 0,
        ...(result.completeness === 'partial' && { completeness: 'partial' }) };
      record = { ...record, completed: index + 1, outcomes: [...record.outcomes, outcome],
        state: 'open-requested', reason: undefined };
      await pendingState.update(nestedPendingKey(record.root),
        index + 1 === record.selected.length ? undefined : record);
    }
    publish(null);
    const partial = record.outcomes.some(item => item.completeness === 'partial');
    const notice = `${record.completed} nested Java projects were imported under this repository. ` +
      `${record.outcomes.reduce((total, item) => total + item.sourceRoots, 0)} source roots are available in Java Projects.` +
      (partial ? ' Some build models remain partially verified.' : '');
    void (partial ? window.showWarningMessage(notice) : window.showInformationMessage(notice))
      .catch(error => output?.appendLine('Nested project import notice: ' + error.message));
    return { status: 'imported', root: record.root, tool: 'nested-builds',
      selected: record.selected.length, completed: record.completed,
      outcomes: record.outcomes, ...(partial && { completeness: 'partial' }) };
  }

  async function resumeNestedBuildImport({ manual = false, granted = false } = {}) {
    if (nestedResumeInFlight) return nestedResumeInFlight;
    nestedResumeInFlight = (async () => {
      let record = await nestedPendingForWorkspace();
      if (!record) return { status: 'none' };
      if (record.safeMode && (manual || granted) && vscode.workspace.isTrusted) {
        record = { ...record, safeMode: undefined };
        await pendingState.update(nestedPendingKey(record.root), record);
      }
      if (record.reason === 'indeterminate') {
        publishNested(record, 'review-required');
        return { status: 'review-required', root: record.root, completed: record.completed };
      }
      if (record.reason === 'source-indexed') {
        publishNested(record, 'source-indexed');
        return { status: 'source-indexed', root: record.root, completed: record.completed };
      }
      if (record.state === 'retry-required' && !manual) {
        publishNested(record, record.reason === 'engine' ? 'setup-needed' :
          record.reason === 'model' ? 'model-review' :
            record.reason === 'discovery' ? 'not-discovered' : 'retry-required');
        return { status: 'retry-required', root: record.root, completed: record.completed };
      }
      try {
        const result = await runNestedBuildImport(record);
        if (!['imported', 'opened', 'trust-needed'].includes(result.status)) {
          const latest = pendingState.get(nestedPendingKey(record.root)) || record;
          await pendingState.update(nestedPendingKey(record.root), { ...latest,
            state: 'retry-required', reason: ['engine-not-ready', 'setup-needed'].includes(result.status) ? 'engine' :
              result.status === 'not-discovered' ? 'discovery' :
              result.status === 'source-indexed' ? 'source-indexed' :
              ['model-ambiguous', 'descriptor-ambiguous', 'unsupported'].includes(result.status)
                ? 'model' : result.status === 'existing-observation' ||
                  result.status === 'review-required' ? 'indeterminate' : 'import' });
          publishNested(latest, ['engine-not-ready', 'setup-needed'].includes(result.status) ? 'setup-needed' :
            result.status === 'not-discovered' ? 'not-discovered' :
              result.status === 'source-indexed' ? 'source-indexed' :
            result.status === 'existing-observation' || result.status === 'review-required'
              ? 'review-required' : 'retry-required');
        }
        return result;
      } catch (error) {
        const latest = pendingState.get(nestedPendingKey(record.root)) || record;
        const reason = /changed/i.test(error.message || '') ? 'model' :
          /may still be running/i.test(error.message || '') ? 'indeterminate' : 'import';
        await pendingState.update(nestedPendingKey(record.root),
          { ...latest, state: 'retry-required', reason });
        publishNested(latest, reason === 'model' ? 'model-review' :
          reason === 'indeterminate' ? 'review-required' : 'retry-required');
        output?.appendLine('Nested project import: ' + error.message);
        if (!manual) void window.showErrorMessage('Nested project import: ' + error.message)
          .catch(noticeError => output?.appendLine('Nested project import notice: ' + noticeError.message));
        return { status: 'error', root: record.root, completed: latest.completed,
          message: error.message };
      }
    })();
    try { return await nestedResumeInFlight; }
    finally { nestedResumeInFlight = undefined; }
  }

  async function reviewNestedBuildModel(record) {
    if (nestedResumeInFlight) return { status: 'in-progress' };
    const choice = await window.showWarningMessage('Nested Java build files changed.', {
      modal: true,
      detail: `${record.completed} of ${record.selected.length} project imports completed. ` +
        'Choose projects again to review the changed build list. Completed projects remain in the Java engine and may be refreshed if selected again.'
    }, 'Choose Projects Again', 'Stop Import');
    if (!choice) return { status: 'cancelled', root: record.root };
    const current = await nestedPendingForWorkspace();
    if (nestedResumeInFlight || !current || current.createdAt !== record.createdAt ||
        current.completed !== record.completed || current.fingerprint !== record.fingerprint) {
      return { status: 'changed', root: record.root };
    }
    await pendingState.update(nestedPendingKey(record.root), undefined);
    publish(null);
    if (choice === 'Stop Import') return { status: 'stopped', root: record.root,
      completed: record.completed };
    try {
      const result = await openProject({ uri: vscode.Uri.file(record.root),
        ...(record.origin === 'clone' && { origin: 'clone' }) });
      if (result.status !== 'cancelled') return result;
      await pendingState.update(nestedPendingKey(record.root), record);
      publishNested(record, 'model-review');
      return result;
    } catch (error) {
      await pendingState.update(nestedPendingKey(record.root), record);
      publishNested(record, 'model-review');
      throw error;
    }
  }

  async function importEclipseWorkspace(review, argument, selectedProject) {
    if (!review.projects.length) {
      await window.showWarningMessage('No importable Eclipse Java project was found. ' +
        review.problems.map(item => `${item.directory}: ${item.message}`).slice(0, 3).join('; '));
      return { status: 'unsupported', root: review.root, step: 'eclipse-workspace' };
    }
    const existing = pendingState?.get(eclipsePendingKey(review.root));
    if (existing && workspaceRoots().some(root => same(root, review.root))) {
      const action = await window.showWarningMessage('Eclipse workspace import is already pending.',
        { modal: true, detail: `${existing.completed || 0} projects were confirmed. ` +
          (existing.reason === 'indeterminate'
            ? 'A previous Java engine operation may still be running. Check Java output before choosing projects again.'
            : 'Resume the remaining projects or review a new selection.') },
        ...(existing.reason === 'indeterminate' ? [] : ['Resume Import']), 'Select Projects Again');
      if (action === 'Resume Import') return resumeEclipseWorkspaceImport({ manual: true });
      if (action !== 'Select Projects Again') {
        return { status: 'cancelled', step: 'pending-eclipse-workspace', root: review.root };
      }
    }
    const rows = review.projects.map(project => ({ label: project.name,
      description: project.relative,
      detail: `${project.sourceRoots.length} source roots · ${project.libraries.length} libraries` +
        (project.unsupported.length ? ' · unsupported classpath entries' : ''), project }));
    const picked = selectedProject !== undefined
      ? rows.find(row => row.project.relative === selectedProject)
      : await window.showQuickPick(rows, { canPickMany: true,
        title: path.basename(review.root) + ' · Eclipse Workspace',
        placeHolder: 'Select Eclipse projects to import as Java modules' });
    if (selectedProject !== undefined && !picked) throw Error('The selected Eclipse project changed. Review it again.');
    if (!picked || Array.isArray(picked) && !picked.length) {
      return { status: 'cancelled', step: 'eclipse-projects', root: review.root };
    }
    const names = (Array.isArray(picked) ? picked : [picked]).map(item => item.project?.relative);
    const location = await window.showQuickPick([
      { label: 'Keep project files in a separate directory', kind: 'isolated',
        description: 'Preserve the original Eclipse .project and .classpath files' },
      { label: 'Create module files near .classpath files', kind: 'original',
        description: 'The Java engine can update the original Eclipse project metadata' }
    ], { title: 'Eclipse Project Files', placeHolder: 'Choose where the Java model is stored' });
    if (!location) return { status: 'cancelled', step: 'eclipse-location', root: review.root };
    if (location.kind === 'isolated') {
      if (names.length !== 1) {
        await window.showWarningMessage('Separate project files currently support one Eclipse Java project at a time.');
        return { status: 'unsupported', step: 'eclipse-projects', root: review.root };
      }
      return importIsolatedEclipse(review, names[0], selectedProject !== undefined
        ? review.projects.find(project => project.relative === selectedProject).root
        : review.root, argument);
    }
    if (location.kind !== 'original') throw Error('Choose an Eclipse project file location again.');
    const plan = reviewEclipseWorkspaceSelection(review, names);
    const detail = plan.projects.map(project => `${project.name} (${project.relative}): ` +
      `${project.sourceRoots.map(item => `${item.relative} [${item.role}]`).join(', ') || 'no source roots'}, ` +
      `${project.libraries.length} local libraries`).join('\n');
    const approved = await window.showWarningMessage('Review Eclipse workspace import',
      { modal: true, detail: detail + '\n\nOnly selected projects are explicitly configured. ' +
        'The Java engine may independently discover other projects in the open workspace.' }, 'Continue');
    if (approved !== 'Continue') return { status: 'cancelled', step: 'review', root: plan.root };
    reviewEclipseWorkspaceSelection(review, names);
    const trust = await projectTrustChoice(plan.root);
    if (trust?.status === 'cancelled') return { status: 'cancelled', step: 'trust', root: plan.root };
    if (trust?.status === 'safe-mode') {
      if (workspaceRoots().some(root => same(root, plan.root))) {
        return { status: 'opened', root: plan.root, safeMode: true,
          requiresContinuation: false };
      }
      const choice = await projectWindowChoice(plan.root, argument,
        'Preview this Eclipse workspace without Java import');
      if (!choice) return { status: 'cancelled', step: 'window', root: plan.root };
      const opened = await vscode.commands.executeCommand('vscode.openFolder',
        vscode.Uri.file(plan.root), { forceNewWindow: choice.newWindow });
      return opened === false ? { status: 'cancelled', step: 'open-folder', root: plan.root } :
        { status: 'opened', root: plan.root, safeMode: true, requiresContinuation: false };
    }
    if (!pendingState) throw Error('Eclipse workspace import continuation storage is unavailable.');
    if (pendingState.get(pendingKey(plan.root))) {
      throw Error('Finish the pending Java project import before importing an Eclipse workspace.');
    }
    const record = { version: 1, root: plan.root, reviewId: plan.reviewId,
      selected: names, completed: 0, sourceRootsObserved: 0,
      createdAt: now(), state: 'open-requested' };
    if (typeof java.prepareOriginalEclipseModel !== 'function') {
      throw Error('The original Eclipse model route is unavailable. Update Rocketbrain before importing.');
    }
    await pendingState.update(eclipsePendingKey(plan.root), record);
    if (!workspaceRoots().some(root => same(root, plan.root))) {
      const choice = await projectWindowChoice(plan.root, argument,
        'Eclipse import resumes after the workspace opens');
      if (!choice) {
        await pendingState.update(eclipsePendingKey(plan.root), undefined);
        return { status: 'cancelled', step: 'window', root: plan.root };
      }
      let prepared, opened;
      try {
        prepared = await java.prepareOriginalEclipseModel(plan.root);
        opened = await vscode.commands.executeCommand('vscode.openFolder',
          vscode.Uri.file(plan.root), { forceNewWindow: choice.newWindow });
      } catch (error) {
        await pendingState.update(eclipsePendingKey(plan.root), undefined);
        if (prepared) await java.restoreEclipseModel(plan.root, prepared.previous);
        throw error;
      }
      if (opened === false) {
        await pendingState.update(eclipsePendingKey(plan.root), undefined);
        await java.restoreEclipseModel(plan.root, prepared.previous);
        return { status: 'cancelled', step: 'open-folder', root: plan.root };
      }
      return { status: 'opened', root: plan.root, requiresContinuation: true,
        selected: names };
    }
    if (!vscode.workspace.isTrusted) {
      return { status: 'trust-needed', root: plan.root, selected: names };
    }
    await java.prepareOriginalEclipseModel(plan.root);
    return resumeEclipseWorkspaceImport({ manual: true });
  }

  async function importIsolatedEclipse(review, relative, openRoot, argument) {
    if ([review.root, path.dirname(openRoot)].some(root => pendingState?.get(eclipsePendingKey(root))) ||
        pendingState?.get(pendingKey(openRoot))) {
      throw Error('Finish or cancel the pending Eclipse import before choosing separate project files.');
    }
    let plan;
    try {
      plan = reviewEclipseIsolatedModel(review, relative);
      // A project that is opened alone is reviewed alone: what lies beside it, such as the storage of Rocketbrain itself, says nothing about it.
      if (same(openRoot, plan.project.root) && !same(openRoot, review.root)) {
        review = reviewEclipseWorkspace(openRoot); relative = '';
        plan = reviewEclipseIsolatedModel(review, relative);
      }
    }
    catch (error) {
      await window.showWarningMessage('This Eclipse project needs a separate import review: ' + error.message);
      return { status: 'unsupported', step: 'eclipse-isolated-model', root: openRoot,
        message: error.message };
    }
    const trust = await projectTrustChoice(openRoot);
    if (trust?.status === 'cancelled') return { status: 'cancelled', step: 'trust', root: openRoot };
    if (trust?.status === 'safe-mode') {
      if (workspaceRoots().some(root => same(root, openRoot))) {
        return { status: 'opened', root: openRoot, safeMode: true, requiresContinuation: false };
      }
      const safeWindow = await projectWindowChoice(openRoot, argument,
        'Preview the Eclipse project without Java import');
      if (!safeWindow) return { status: 'cancelled', step: 'window', root: openRoot };
      const opened = await vscode.commands.executeCommand('vscode.openFolder',
        vscode.Uri.file(openRoot), { forceNewWindow: safeWindow.newWindow });
      return opened === false ? { status: 'cancelled', step: 'open-folder', root: openRoot } :
        { status: 'opened', root: openRoot, safeMode: true, requiresContinuation: false };
    }
    if (!vscode.workspace.isTrusted && trust?.status !== 'trusted') {
      return { status: 'trust-needed', root: openRoot };
    }
    const windowChoice = await projectWindowChoice(openRoot, argument,
      'Open the Eclipse project with its separate Java model');
    if (!windowChoice) return { status: 'cancelled', step: 'window', root: openRoot };
    if (typeof java.prepareEclipseIsolatedModel !== 'function') {
      throw Error('The separate Eclipse Java engine is unavailable. Update Rocketbrain before importing.');
    }
    // Recheck the source model immediately before writing the shadow project.
    plan = reviewEclipseIsolatedModel(review, relative);
    const prepared = await java.prepareEclipseIsolatedModel(plan, openRoot);
    if (!workspaceRoots().some(root => same(root, openRoot))) {
      let opened;
      try { opened = await vscode.commands.executeCommand('vscode.openFolder',
        vscode.Uri.file(openRoot), { forceNewWindow: windowChoice.newWindow }); }
      catch (error) { await java.restoreEclipseModel(openRoot, prepared.previous); throw error; }
      if (opened === false) {
        await java.restoreEclipseModel(openRoot, prepared.previous);
        return { status: 'cancelled', step: 'open-folder', root: openRoot };
      }
      return { status: 'opened', root: openRoot, model: 'eclipse-isolated',
        requiresContinuation: true, sourceRoots: prepared.sourceRoots };
    }
    return { status: 'imported', root: openRoot, model: 'eclipse-isolated',
      sourceRoots: prepared.sourceRoots, libraries: prepared.libraries };
  }

  async function importEclipseSelection(selectedPath, argument) {
    const stat = fs.lstatSync(selectedPath);
    if (stat.isSymbolicLink()) throw Error('Choose a physical Eclipse project or workspace.');
    if (stat.isFile()) {
      if (path.basename(selectedPath) !== '.project') return null;
      const projectRoot = path.dirname(selectedPath);
      return importEclipseWorkspace(reviewEclipseWorkspace(projectRoot), argument, '');
    }
    if (!stat.isDirectory() || !hasEclipseMetadata([selectedPath])) return null;
    const settingsMaven = reviewSettingsOnlyMaven(selectedPath);
    if (settingsMaven) return null;
    if (fs.existsSync(path.join(selectedPath, '.project')) ||
        fs.existsSync(path.join(selectedPath, '.classpath'))) {
      if (['pom.xml', 'build.gradle', 'build.gradle.kts'].some(file =>
          fs.existsSync(path.join(selectedPath, file)))) return null;
      return importEclipseWorkspace(reviewEclipseWorkspace(selectedPath), argument, '');
    }
    return importEclipseWorkspace(reviewEclipseWorkspace(selectedPath), argument);
  }

  async function openProject(argument) {
    const selected = argument?.repairMissingRecent === true ? undefined :
      argument?.resourceUri || argument?.uri || argument;
    const defaultUri = argument?.repairMissingRecent === true ? undefined :
      existingProjectDirectoryUri(vscode);
    const picked = selected || (await window.showOpenDialog({
      title: argument?.repairMissingRecent === true ? 'Locate Recent Project' : 'Open File or Project',
      openLabel: 'Select Folder',
      canSelectFiles: argument?.repairMissingRecent !== true, canSelectFolders: true, canSelectMany: false,
      ...(defaultUri && { defaultUri })
    }))?.[0];
    if (!picked) return { status: 'cancelled', step: 'selection' };
    if (typeof picked !== 'string' && (picked.scheme !== 'file' || !picked.fsPath)) {
      throw Error('Choose a local file or project directory.');
    }
    const candidate = typeof picked === 'string' ? picked : picked.fsPath;
    if (typeof candidate !== 'string' || !candidate) {
      throw Error('Choose a local project directory or Maven, Gradle or Eclipse project file.');
    }
    const selectedPath = path.resolve(candidate);
    let stat;
    try { stat = fs.lstatSync(selectedPath); }
    catch (error) {
      if (argument?.origin === 'recent' && ['ENOENT', 'ENOTDIR'].includes(error?.code)) {
        return { status: 'missing', root: selectedPath };
      }
      throw error;
    }
    if (stat.isSymbolicLink() || !stat.isDirectory() && !stat.isFile()) {
      throw Error('Choose a physical project directory or build file.');
    }
    if (stat.isFile()) {
      const eclipse = await importEclipseSelection(selectedPath, argument);
      if (eclipse) return eclipse;
      const openSelectedFile = async () => {
        const opened = await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(selectedPath));
        return opened === false ? { status: 'cancelled', step: 'open-file', path: selectedPath } :
          { status: 'opened-file', path: selectedPath };
      };
      if (path.basename(selectedPath) === 'pom.xml') {
        const choice = await window.showInformationMessage('Open Maven project?',
          { modal: true, detail: 'Open this pom.xml as a project or open only the file.' },
          'Open as Project', 'Open as File');
        if (choice === 'Open as File') return openSelectedFile();
        if (choice !== 'Open as Project') {
          return { status: 'cancelled', step: 'open-as-project', path: selectedPath };
        }
      } else if (!['build.gradle', 'build.gradle.kts', '.project']
        .includes(path.basename(selectedPath))) {
        return openSelectedFile();
      }
      return importProject({ uri: vscode.Uri.file(selectedPath),
        ...(argument?.safeMode === true && { safeMode: true }),
        ...(typeof argument?.openInNewWindow === 'boolean' && { openInNewWindow: argument.openInNewWindow }) },
      undefined, { origin: argument?.origin });
    }

    const eclipse = await importEclipseSelection(selectedPath, argument);
    if (eclipse) return eclipse;

    let review;
    try { review = reviewProjectSelection(selectedPath); }
    catch (error) {
      // A plain directory may exceed the bounded Java source scan. Opening it
      // remains useful; selecting its build file later starts a reviewed import.
      if (!/Review existing sources in a folder/.test(error.message)) throw error;
    }
    if (review?.available.length || review?.existingSources?.triggerFile &&
      (!review.existingSources.nestedBuildFile || review.netBeansAnt)) {
      return importProject({ uri: vscode.Uri.file(selectedPath),
        ...(argument?.safeMode === true && { safeMode: true }),
        ...(typeof argument?.openInNewWindow === 'boolean' && { openInNewWindow: argument.openInNewWindow }) },
      undefined, { origin: argument?.origin });
    }
    const eclipseWorkspace = reviewEclipseWorkspace(selectedPath);
    if (eclipseWorkspace.projects.length || eclipseWorkspace.problems.length) {
      return importEclipseWorkspace(eclipseWorkspace, argument);
    }
    const nested = reviewNestedBuilds(selectedPath);
    let folderOnly = false;
    if (nested.candidates.length) {
      const independent = independentNestedCandidates(nested.candidates);
      const independentRoots = new Set(independent.map(item =>
        path.dirname(item.path).toLowerCase()));
      const rows = independent.map(item => ({
        label: path.relative(selectedPath, path.dirname(item.path)),
        description: `${item.label} · ${path.basename(item.path)}`,
        detail: item.file, descriptor: item
      }));
      rows.push({ label: 'Open Repository Folder Only',
        description: 'Skip Java import for now', descriptor: null });
      const multiple = independentRoots.size > 1;
      const chosen = await window.showQuickPick(rows, {
        title: path.basename(selectedPath) + ' · Nested Java Projects',
        ...(multiple && { canPickMany: true }),
        placeHolder: nested.truncated
          ? 'This bounded scan may omit deeper modules. Select up to 16 listed projects or open the folder only.'
          : multiple
            ? 'Select independent Maven or Gradle projects to import, or open the repository only.'
            : 'Choose one nested Maven or Gradle project to import, or open the repository only.'
      });
      const selectedRows = Array.isArray(chosen) ? chosen : chosen ? [chosen] : [];
      if (!selectedRows.length) return { status: 'cancelled', step: 'nested-model', root: selectedPath };
      if (selectedRows.some(row => !rows.includes(row)) ||
          selectedRows.length > 1 && selectedRows.some(row => !row.descriptor)) {
        throw Error('Choose either the repository folder or reviewed Java projects.');
      }
      if (selectedRows.length > 16) throw Error('Choose no more than 16 nested Java projects at once.');
      const selectedDescriptors = selectedRows.filter(row => row.descriptor).map(row => row.descriptor);
      if (new Set(selectedDescriptors.map(item => path.dirname(item.path).toLowerCase())).size !==
          selectedDescriptors.length) {
        throw Error('Choose one build descriptor per nested project directory.');
      }
      if (selectedDescriptors.length === 1) {
        const selectedModel = selectedDescriptors[0];
        const current = reviewNestedBuilds(selectedPath);
        if (current.fingerprint !== nested.fingerprint ||
            !current.candidates.some(item => item.path === selectedModel.path &&
              item.digest === selectedModel.digest)) {
          throw Error('The nested project list changed. Review the repository again.');
        }
        return importProject({ uri: vscode.Uri.file(selectedModel.path), workspaceRoot: nested.root,
          ...(argument?.safeMode === true && { safeMode: true }),
          ...(typeof argument?.openInNewWindow === 'boolean' && { openInNewWindow: argument.openInNewWindow }) },
        undefined, { origin: argument?.origin });
      }
      if (selectedDescriptors.length > 1) {
        if (!pendingState) throw Error('Multi-project import needs persistent workspace state.');
        const current = reviewNestedBuilds(selectedPath);
        const currentIndependent = independentNestedCandidates(current.candidates);
        if (current.fingerprint !== nested.fingerprint || selectedDescriptors.some(selected =>
          !currentIndependent.some(item => item.file === selected.file &&
            item.digest === selected.digest && item.model === selected.model))) {
          throw Error('The nested project list changed. Review the repository again.');
        }
        const existing = pendingState.get(nestedPendingKey(nested.root));
        if (existing) throw Error('A nested project import is already pending. Resume or stop it first.');
        if (pendingState.get(pendingKey(nested.root)) ||
            pendingState.get(eclipsePendingKey(nested.root))) {
          throw Error('Another Java project import is pending for this repository. Finish or stop it first.');
        }
        const trust = argument?.safeMode === true ? { status: 'safe-mode' } :
          await projectTrustChoice(nested.root);
        if (trust?.status === 'cancelled') return { status: 'cancelled', step: 'trust', root: nested.root };
        const choice = await projectWindowChoice(nested.root, argument,
          'Choose where to open this repository');
        if (!choice) return { status: 'cancelled', step: 'window', root: nested.root };
        const record = { version: 1, root: nested.root, fingerprint: nested.fingerprint,
          selected: selectedDescriptors.map(item => ({ file: item.file, digest: item.digest,
            model: item.model })), completed: 0, outcomes: [], createdAt: now(),
          state: 'open-requested', ...(trust?.status === 'safe-mode' && { safeMode: true }),
          ...(argument?.origin === 'clone' && { origin: 'clone' }) };
        await pendingState.update(nestedPendingKey(nested.root), record);
        if (!workspaceRoots().some(root => same(root, nested.root))) {
          let opened;
          try {
            opened = await vscode.commands.executeCommand('vscode.openFolder',
              vscode.Uri.file(nested.root), { forceNewWindow: choice.newWindow });
          } catch (error) {
            await pendingState.update(nestedPendingKey(nested.root), undefined);
            throw error;
          }
          if (opened === false) {
            await pendingState.update(nestedPendingKey(nested.root), undefined);
            return { status: 'cancelled', step: 'open-folder', root: nested.root };
          }
          return { status: 'opened', root: nested.root, model: 'nested-builds',
            requiresContinuation: true, selected: selectedDescriptors.length,
            ...(record.safeMode && { safeMode: true }) };
        }
        if (record.safeMode) {
          publishNested(record, 'trust-needed');
          return { status: 'trust-needed', root: nested.root, completed: 0,
            selected: selectedDescriptors.length, safeMode: true };
        }
        return resumeNestedBuildImport({ manual: true });
      }
      folderOnly = true;
    }
    const trust = argument?.safeMode === true
      ? { status: 'safe-mode', path: selectedPath } : await projectTrustChoice(selectedPath);
    if (trust?.status === 'cancelled') return { status: 'cancelled', step: 'trust', root: selectedPath };
    const choice = await projectWindowChoice(selectedPath, argument,
      'Choose where to open this project');
    if (!choice) return { status: 'cancelled', step: 'window' };
    const opened = await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(selectedPath),
      { forceNewWindow: choice.newWindow });
    if (opened === false) return { status: 'cancelled', step: 'open-folder', root: selectedPath };
    if (folderOnly) {
      await window.showInformationMessage('Repository opened without Java import. Choose a build file when you want to import a project.');
    } else if (!review || review.existingSources?.nestedBuildFile || nested.truncated) {
      await window.showInformationMessage(nested.truncated
        ? 'Repository opened. The bounded nested build scan was incomplete; choose a build file to import Java.'
        : 'Project opened. Choose its build file with Import Project to configure Java.');
    }
    return { status: 'opened', root: selectedPath, model: 'folder',
      ...(trust?.status === 'safe-mode' && { safeMode: true }) };
  }

  async function projectFromExistingSources(argument) {
    const selected = argument?.resourceUri || argument?.uri || argument;
    const picked = selected || (await window.showOpenDialog({
      title: 'Select Directory to Import', openLabel: 'OK',
      canSelectFiles: false, canSelectFolders: true, canSelectMany: false
    }))?.[0];
    if (!picked) return { status: 'cancelled', step: 'selection' };
    if (typeof picked !== 'string' && (picked.scheme !== 'file' || !picked.fsPath)) {
      throw Error('Choose a local project directory.');
    }
    const selectedPath = typeof picked === 'string' ? picked : picked.fsPath;
    if (!path.isAbsolute(selectedPath)) throw Error('Choose an absolute local project directory.');
    const stat = fs.lstatSync(selectedPath);
    if (!stat.isDirectory() || stat.isSymbolicLink()) {
      throw Error('Choose a physical project directory.');
    }
    const review = reviewProjectSelection(selectedPath);
    if (!review.available.length) {
      const eclipseWorkspace = reviewEclipseWorkspace(selectedPath);
      if (eclipseWorkspace.projects.length || eclipseWorkspace.problems.length) {
        return importEclipseWorkspace(eclipseWorkspace, argument);
      }
    }
    const models = review.available.map(item => ({ file: item.file, model: item.model, label: item.label }));
    for (;;) {
      let choice;
      try {
        choice = await vscode.commands.executeCommand(EXISTING_SOURCES_CHOICE_COMMAND,
          { path: review.root, models });
      } catch (error) {
        if (!/command .* not found|not a registered command/i.test(String(error?.message || error))) throw error;
        choice = await window.showQuickPick([
          ...models.map(item => ({ label: 'Import project from external model · ' + item.label,
            branch: 'external', file: item.file, model: item.model })),
          { label: 'Create project from existing sources', branch: 'sources' }
        ], { title: 'Project from Existing Sources', placeHolder: 'Choose how to import this directory' });
      }
      if (!choice || choice.status === 'cancelled') {
        return { status: 'cancelled', step: 'model', root: review.root };
      }
      const verified = verifyProjectReview(review);
      if (choice.branch !== 'sources' && choice.branch !== 'external') {
        throw Error('Choose an import method for the reviewed directory.');
      }
      const model = choice.branch === 'external' && verified.available.find(item =>
        item.file === choice.file && item.model === choice.model);
      if (choice.branch === 'external' && !model) {
        throw Error('The selected external model was not found in the reviewed directory.');
      }
      const selection = { status: 'awaiting-configuration', root: verified.root,
        reviewId: verified.reviewId, branch: choice.branch,
        ...(model && { model: { file: model.file, model: model.model, digest: model.digest } }),
        review: verified };
      if (choice.branch === 'external') {
        const settingsOnly = model.model === 'maven' ? reviewSettingsOnlyMaven(verified.root) : null;
        if (settingsOnly && argument?.safeMode !== true) {
          if (typeof java.prepareSettingsOnlyMaven !== 'function') {
            throw Error('Settings-only Maven protection is unavailable. Update Rocketbrain before importing.');
          }
          const affected = [
            ...settingsOnly.settings.flatMap(directory => directory.children.map(child =>
              path.relative(verified.root, path.join(directory.path, child.name)))),
            ...settingsOnly.files.map(file => path.relative(verified.root, file.path))
          ].sort();
          const preview = affected.slice(0, 12).map(relative => relative.length > 120
            ? relative.slice(0, 117) + '...' : relative);
          const more = affected.length > preview.length ? `\n... and ${affected.length - preview.length} more files` : '';
          const approved = await window.showWarningMessage('Protect existing Eclipse metadata before Maven import?',
            { modal: true, detail: `${settingsOnly.count} settings files and ${settingsOnly.files.length} project files will be backed up in Rocketbrain app data.\n\n${preview.join('\n')}${more}\n\nThe Java engine can then update the originals. Any later changes require another review before Java import.` },
            'Back Up Metadata and Import');
          if (approved !== 'Back Up Metadata and Import') {
            return { status: 'cancelled', step: 'settings-only-review', root: verified.root };
          }
        }
        if (model.model === 'eclipse') {
          const location = await window.showQuickPick([
            { label: 'Keep project files in a separate directory', kind: 'isolated',
              description: 'Preserve the original Eclipse .project and .classpath files' },
            { label: 'Create module files near .classpath files', kind: 'original',
              description: 'The Java engine can update the original Eclipse project metadata' }
          ], { title: 'Eclipse Project Files', placeHolder: 'Choose where the Java model is stored' });
          if (!location) return { status: 'cancelled', step: 'eclipse-location', root: verified.root };
          if (location.kind === 'isolated') {
            return importIsolatedEclipse(reviewEclipseWorkspace(verified.root), '', verified.root, argument);
          }
          if (location.kind !== 'original') throw Error('Choose an Eclipse project file location again.');
          if (typeof java.prepareOriginalEclipseModel !== 'function') {
            throw Error('The original Eclipse model route is unavailable. Update Rocketbrain before importing.');
          }
        }
        let preparedOriginal, preparedSettings;
        let result;
        try {
          result = await importProject({ uri: vscode.Uri.file(verified.root),
            ...(argument?.safeMode === true && { safeMode: true }),
            ...(argument?.workspaceRoot && { workspaceRoot: argument.workspaceRoot }),
            ...(typeof argument?.openInNewWindow === 'boolean' && { openInNewWindow: argument.openInNewWindow }) },
          undefined, { reviewedModel: { reviewId: verified.reviewId,
            file: model.file, model: model.model, digest: model.digest },
            ...(argument?.origin === 'clone' && { origin: 'clone' }),
            ...((model.model === 'eclipse' || settingsOnly) && { onBeforeJavaStart: async () => {
              if (settingsOnly) preparedSettings = await java.prepareSettingsOnlyMaven(verified.root);
              else preparedOriginal = await java.prepareOriginalEclipseModel(verified.root);
            } }) });
        } catch (error) {
          if (preparedOriginal) await java.restoreEclipseModel?.(verified.root,
            preparedOriginal.previous);
          if (preparedSettings) await java.restoreSettingsOnlyMaven?.(verified.root,
            preparedSettings.previous);
          throw error;
        }
        if (preparedOriginal && !['opened', 'imported', 'existing-observation'].includes(result?.status)) {
          await java.restoreEclipseModel?.(verified.root, preparedOriginal.previous);
        }
        if (preparedSettings && !['opened', 'imported', 'existing-observation'].includes(result?.status)) {
          await java.restoreSettingsOnlyMaven?.(verified.root, preparedSettings.previous);
        }
        return { ...result, branch: 'external', model: model.model,
          ...(preparedSettings && { settingsBackup: preparedSettings.backupRoot }) };
      }
      let config;
      const libraries = !verified.available.length &&
        (!verified.existingSources?.nestedBuildFile || verified.netBeansAnt)
        ? existingSourceLibraries(verified) : [];
      const sdkChoices = [];
      const seenJdks = new Set();
      for (const candidate of [...configuredJdks(),
        ...(java.getState().javaHome ? [{ path: java.getState().javaHome }] : [])]) {
        if (!candidate || typeof candidate.path !== 'string' || !path.isAbsolute(candidate.path)) continue;
        let major;
        try { major = await inspectJdk(candidate.path); }
        catch { continue; }
        const real = fs.realpathSync.native(candidate.path);
        const name = major === 8 ? 'JavaSE-1.8' : 'JavaSE-' + major;
        if (seenJdks.has(real.toLowerCase())) continue;
        seenJdks.add(real.toLowerCase());
        sdkChoices.push({ name, path: real });
      }
      const frameworkScan = !verified.available.length &&
        (!verified.existingSources?.nestedBuildFile || verified.netBeansAnt)
        ? scanExistingSourcesFrameworks(verified) : { candidates: [], incomplete: false };
      const existingMetadata = inspectExistingIdeaMetadata(verified.root,
        [...new Set(verified.sourceRoots.map(item => item.moduleRoot || '.'))]);
      try {
        config = await vscode.commands.executeCommand(EXISTING_SOURCES_CONFIGURATION_COMMAND,
          { path: verified.root, name: verified.name, sourceRoots: verified.sourceRoots.length
            ? verified.sourceRoots : [{ relative: '.', role: 'project root' }], creation: true,
          libraryCandidates: libraries.map(item => ({ relative: item.relative, size: item.size })),
          sdkChoices, frameworkCandidates: frameworkScan.candidates,
          frameworkScanIncomplete: frameworkScan.incomplete, reviewId: verified.reviewId,
          existingMetadata: { paths: existingMetadata.paths, fingerprint: existingMetadata.fingerprint },
          ...((verified.available.length || verified.existingSources?.nestedBuildFile && !verified.netBeansAnt) && {
            creationBlocker: 'This folder has an existing build model. Choose its external model import path.'
          }) });
      } catch (error) {
        if (!/command .* not found|not a registered command/i.test(String(error?.message || error))) throw error;
      }
      if (config?.status === 'back') continue;
      if (config?.status === 'cancelled') {
        return { status: 'cancelled', step: 'configuration', root: verified.root };
      }
      if (config) {
        if (config.status !== 'selected') throw Error('Choose a valid project configuration.');
        selection.configuration = reviewExistingSourcesConfiguration(review, config);
        if (config.create === true) {
          const sdk = [...sdkChoices, ...(pickedJdks.get(verified.reviewId) || [])]
            .find(item => item.name === config.sdk?.name &&
            same(item.path, config.sdk?.path || ''));
          if (!sdk) throw Error('Choose a configured Java SDK again.');
          const choices = { moduleName: config.moduleName, libraries: config.libraries,
            modules: config.modules, output: config.output, sdk, frameworks: config.frameworks,
            replaceExistingMetadata: config.replaceExistingMetadata,
            existingMetadataFingerprint: config.existingMetadataFingerprint };
          const plan = await prepareExistingSourcesProject(review, selection.configuration, choices);
          const trust = await projectTrustChoice(plan.root);
          if (trust?.status === 'cancelled' || trust?.status === 'safe-mode') {
            return { status: 'cancelled', step: 'trust', root: plan.root };
          }
          if (!vscode.workspace.isTrusted && trust?.status !== 'trusted') {
            return { status: 'trust-needed', root: plan.root };
          }
          const created = await createExistingSourcesProject(review, selection.configuration,
            choices, plan.reviewId);
          if (created.status !== 'created') {
            await window.showErrorMessage('Project creation: ' + created.message);
            return { status: 'creation-failed', root: plan.root,
              code: created.code, message: created.message };
          }
          let handoff;
          try {
            const firstModule = created.modules[0];
            handoff = await importProject({ uri: vscode.Uri.file(path.join(plan.root,
              firstModule.root, '.project')), workspaceRoot: plan.root }, undefined,
              { skipEclipseLocationReview: true });
          } catch (error) {
            output?.appendLine('Project created; Java import handoff: ' + error.message);
            handoff = { status: 'error', message: error.message };
          }
          if (choices.frameworks.includes('spring') && handoff?.status === 'imported') {
            try { await java.spring?.refresh?.(); }
            catch (error) { output?.appendLine('Spring import refresh: ' + error.message); }
          }
          return { status: 'created', root: created.root, name: created.name,
            metadataPath: created.metadataPath, handoff };
        }
        await window.showInformationMessage('Project options reviewed. Continue the remaining steps in Rocketbrain Desktop.');
      } else {
        await window.showInformationMessage('Import method reviewed. Project configuration steps are not available yet.');
      }
      return selection;
    }
  }

  async function reviewSourceRoots(argument) {
    if (!vscode.workspace.isTrusted) throw Error('Trust the workspace before reviewing imported Java source roots.');
    if (!getSnapshot().projects.length && java.getState().state === 'running') await refresh();
    const project = await chooseProject(argument);
    if (!project) return { status: 'cancelled' };
    const current = getSnapshot().projects.find(item => item.id === project.id || item.uri === project.uri);
    if (!current) throw Error('Refresh Java Projects and choose the imported project again.');
    const rows = current.sourceRoots.map(item => ({
      label: item.name || path.relative(current.root, item.path) || '.',
      description: item.unavailable ? 'Unavailable' : [item.scope, item.generated && 'generated'].filter(Boolean).join(' · '),
      detail: item.path
    }));
    const choice = await window.showQuickPick([...rows,
      { label: 'Edit Source Roots...', description: 'General Java projects: add or remove Sources Root', kind: 'edit' },
      { label: 'Review Project Modules...', description: 'JDT observed Maven, Gradle and Java components', kind: 'modules' }
    ], { title: current.name + ' · Imported Source Roots',
      placeHolder: rows.length ? 'Source roots observed from JDT' : 'No source roots were reported by JDT' });
    if (choice?.kind === 'edit') return editSourceRoots({ projectUri: current.uri });
    if (choice?.kind === 'modules') return reviewProjectModules({ projectUri: current.uri });
    return { status: rows.length ? 'reviewed' : 'empty', projectUri: current.uri, count: rows.length };
  }

  const subscriptions = [
    vscode.commands.registerCommand(EXISTING_SOURCES_PICK_SDK_COMMAND, pickExistingSourcesSdk),
    vscode.commands.registerCommand(EXISTING_SOURCES_COMMAND, argument => projectFromExistingSources(argument)
      .catch(async error => {
        output?.appendLine('Project from existing sources: ' + error.message);
        await window.showErrorMessage('Project from existing sources: ' + error.message);
        return { status: 'error', message: error.message };
      })),
    vscode.commands.registerCommand(OPEN_COMMAND, async argument => {
      try { return await openProject(argument); }
      catch (error) {
        output?.appendLine('Open project: ' + error.message);
        await window.showErrorMessage('Open project: ' + error.message);
        return { status: 'error', message: error.message };
      }
    }),
    vscode.commands.registerCommand(IMPORT_COMMAND, async argument => {
      try {
        const selected = argument?.resourceUri || argument?.uri || argument;
        const picked = typeof selected === 'string' ? selected : selected?.fsPath;
        const record = await pendingForWorkspace();
        if (record && (!argument || (picked && (same(picked, record.selected) || same(picked, record.root))))) {
          if (record.reason === 'model') return reviewPendingModel({ root: record.root });
          return resumePendingImport({ manual: true });
        }
        const nestedRecord = await nestedPendingForWorkspace();
        if (nestedRecord && (!argument || picked && same(picked, nestedRecord.root))) {
          if (nestedRecord.reason === 'model') return reviewNestedBuildModel(nestedRecord);
          return resumeNestedBuildImport({ manual: true });
        }
        return await importProject(argument, undefined, { staysHere: true });
      } catch (error) {
        output?.appendLine('Project import: ' + error.message);
        await window.showErrorMessage('Project import: ' + error.message);
        return { status: 'error', message: error.message };
      }
    }),
    vscode.commands.registerCommand(REVIEW_PENDING_MODEL_COMMAND, async argument => {
      try {
        const nestedRecord = await nestedPendingForWorkspace();
        if (nestedRecord && (!argument?.root || same(argument.root, nestedRecord.root))) {
          return reviewNestedBuildModel(nestedRecord);
        }
        return await reviewPendingModel(argument);
      }
      catch (error) {
        output?.appendLine('Project model review: ' + error.message);
        await window.showErrorMessage('Project model review: ' + error.message);
        return { status: 'error', message: error.message };
      }
    }),
    vscode.commands.registerCommand(CANCEL_PENDING_COMMAND, async argument => {
      try { return await cancelPendingImport(argument); }
      catch (error) {
        output?.appendLine('Stop Java import: ' + error.message);
        await window.showErrorMessage('Stop Java import: ' + error.message);
        return { status: 'error', message: error.message };
      }
    }),
    vscode.commands.registerCommand(ROOTS_COMMAND, argument => reviewSourceRoots(argument).catch(async error => {
      output?.appendLine('Source roots: ' + error.message);
      await window.showErrorMessage('Source roots: ' + error.message);
      return { status: 'error', message: error.message };
    })),
    vscode.commands.registerCommand(EDIT_ROOTS_COMMAND, argument => editSourceRoots(argument).catch(async error => {
      output?.appendLine('Edit source roots: ' + error.message);
      await window.showErrorMessage('Edit source roots: ' + error.message);
      return { status: 'error', message: error.message };
    })),
    vscode.commands.registerCommand(MODULES_COMMAND, argument => reviewProjectModules(argument).catch(async error => {
      output?.appendLine('Review project modules: ' + error.message);
      await window.showErrorMessage('Review project modules: ' + error.message);
      return { status: 'error', message: error.message };
    }))
  ];
  const autoResumePending = ({ granted = false } = {}) => {
    if (disposed) return;
    void resumePendingImport().catch(error => {
      output?.appendLine('Project import continuation: ' + error.message);
      void window.showErrorMessage('Project import continuation: ' + error.message);
    });
    void resumeEclipseWorkspaceImport().catch(error => {
      output?.appendLine('Eclipse workspace import continuation: ' + error.message);
      void window.showErrorMessage('Eclipse workspace import continuation: ' + error.message);
    });
    void resumeNestedBuildImport({ granted }).catch(error => {
      output?.appendLine('Nested project import continuation: ' + error.message);
      void window.showErrorMessage('Nested project import continuation: ' + error.message);
    });
  };
  if (vscode.workspace?.onDidGrantWorkspaceTrust) {
    subscriptions.push(vscode.workspace.onDidGrantWorkspaceTrust(() => autoResumePending({ granted: true })));
  }
  if (vscode.workspace?.onDidChangeWorkspaceFolders) {
    subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => autoResumePending()));
  }
  const resumeTimer = autoResume ? setTimeout(autoResumePending, 0) : null;
  if (onContinuationState) void pendingForWorkspace().then(async record => {
    if (record) publish(record);
    else {
      const nested = await nestedPendingForWorkspace();
      if (nested) publishNested(nested, nested.reason === 'model' ? 'model-review' :
        nested.reason === 'indeterminate' ? 'review-required' :
          nested.reason === 'engine' ? 'setup-needed' :
            nested.reason === 'discovery' ? 'not-discovered' :
              nested.reason === 'source-indexed' ? 'source-indexed' :
            nested.state === 'retry-required' ? 'retry-required' : undefined);
      else publish(null);
    }
  }).catch(error =>
    output?.appendLine('Project import status: ' + error.message));
  return { openProject, importProject, projectFromExistingSources, resumePendingImport,
    resumeEclipseWorkspaceImport, resumeNestedBuildImport,
    reviewPendingModel, cancelPendingImport,
    sourceFallbackDetached,
    reviewSourceRoots, editSourceRoots, reviewProjectModules,
    dispose() {
      disposed = true;
      if (resumeTimer) clearTimeout(resumeTimer);
      for (const item of subscriptions) item.dispose();
    } };
}

module.exports = { registerProjectImport, OPEN_COMMAND, IMPORT_COMMAND, EXISTING_SOURCES_COMMAND,
  REVIEW_PENDING_MODEL_COMMAND, CANCEL_PENDING_COMMAND,
  EXISTING_SOURCES_CHOICE_COMMAND, EXISTING_SOURCES_CONFIGURATION_COMMAND,
  EXISTING_SOURCES_PICK_SDK_COMMAND,
  ROOTS_COMMAND, EDIT_ROOTS_COMMAND, MODULES_COMMAND };
