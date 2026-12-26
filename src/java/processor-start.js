'use strict';

const { signAfter, signBefore } = require('./lombok-sign');
const { writeBuildMark } = require('./runtime');

// Lombok and the processors of Gradle projects over the starts of the Java engine in a window. Lombok is loaded with the engine when the project
// shows that it uses it. When only the class paths show it, the engine starts once more. An engine that doesn't come up with Lombok starts
// without it, and that is said once. And where the data of the engine was made another way than the one that is wanted now, everything is
// compiled anew in the background, since the engine itself sees no reason for that.

const KEY = 'rocketbrain.java.lombok.v1', SETTING = 'annotationProcessing.', NAMED = 'rocketbrain.java.annotationProcessing.lombokJar';
const FAILED = 'Lombok could not be loaded. Java works without it, so getters and builders of Lombok are shown as errors.';
/** How often it is looked again whether the last program, build or test is over that a restart has to wait for. */
const PAUSE = 2000;
/** The answers of the engine for a build that went through, with or without errors in the code. */
const THROUGH = new Set([1, 2, 'SUCCEED', 'WITH_ERROR']), CANCELLED = new Set([3, 'CANCELLED']);

/**
 * `bundled()`: the Lombok of the engine folder, if it has one. `places`: folders for the copy that is loaded, the best first. `engine`: what
 * index.js does for this module: isBusy() says whether something runs that a restart would end or disturb; restart(begins) starts the engine
 * again, calls begins() right before and answers false when it can't be done now; useGradleProcessors(isOn, hasGradle) tells the engine and,
 * with a Gradle project, waits until it has read the projects again; buildAll(server) compiles everything.
 */
function createProcessorStart({ vscode, output, memory, config, bundled, places, engine }) {
  let refused = false, isTold = false, owed, hasRestarted = false, isDisposed = false, wanted = {}, run, timer;
  let known = memory?.get?.(KEY);
  const isGradleWanted = () => config().get(SETTING + 'gradleEnabled', true) === true;
  const isOff = () => refused || config().get(SETTING + 'lombok', 'auto') === 'off';
  const named = () => config().get(SETTING + 'lombokJar', '') || undefined;
  const jar = () => { const override = named(), own = bundled(); return isOff() || !override && !own ? undefined : { override, bundled: own, places }; };

  function tellFailure(more = '') {
    owed = undefined; if (isTold) return;
    isTold = true;
    void Promise.resolve(vscode.window.showWarningMessage(FAILED + more, 'Open Log')).then(answer => { if (answer === 'Open Log') output.show(); });
  }
  // Java works without it: that is only true, and said, when the engine is there.
  const tellWhenReady = (more = '') => { owed ??= more; };
  function remember(lombok, seen) {
    if (known?.lombok === lombok && known.seen === seen) return;
    known = { lombok, seen }; void Promise.resolve(memory?.update?.(KEY, known)).catch(() => {});
  }
  const save = () => { if (run?.made) writeBuildMark(run.data, { agent: run.made.agent, gradle: run.gradle, isRebuilt: run.isRebuilt }); };

  /** Before a start, with what the walk through the project found (inspectEclipseMetadata): the options of resolveLaunch that are about processors. */
  function choose(found = {}) {
    const lombok = jar(); clearTimeout(timer);
    wanted = { seen: Date.now(), lombok: lombok && signBefore(found, known) ? lombok : undefined, hasGradle: Boolean(found.gradleProject || found.incomplete) };
    return { lombok: wanted.lombok, gradleAnnotationProcessing: isGradleWanted(), hasGradle: wanted.hasGradle };
  }
  /** The engine is about to start with this answer of resolveLaunch. */
  function begin({ annotationProcessing = {}, made, data }) {
    run = { made, data, seen: wanted.seen, lombok: annotationProcessing.lombok, gradle: annotationProcessing.gradle, hasGradle: wanted.hasGradle, isStale: Boolean(made?.isStale), isOld: Boolean(made?.isStale), isProven: Boolean(made?.isProven) };
    // Until everything was compiled the data is neither the one nor the other, also for a start after this one was cut short.
    if (run.isStale) writeBuildMark(data, { agent: 'unknown', gradle: run.gradle });
    const problem = annotationProcessing.lombokProblem; if (!problem) return;
    refused = true; output.appendLine(problem); tellWhenReady(named() ? ` Check ${NAMED}.` : '');
  }
  /**
   * The engine did not come up, or it has ended by itself. True when Lombok may be the reason: then this window goes on without it, and the
   * engine has to start again. Once everything was compiled with it, Lombok isn't to blame for an engine that ends.
   */
  function blame(isStarting) {
    if (!run?.lombok || !isStarting && run.isProven) return false;
    refused = true; output.appendLine(`The Java engine ${isStarting ? 'did not start' : 'ended'} with Lombok ${run.lombok.version}. It starts again without it.`); tellWhenReady(); ended();
    return true;
  }
  function ended() { run = undefined; clearTimeout(timer); }
  function renew(own) {
    own.work = (async () => {
      const isOn = isGradleWanted(), isOther = own.gradle !== isOn; if (isOther && own.hasGradle) own.isStale = own.isOld = true;
      if (isOther) { await engine.useGradleProcessors(isOn, own.hasGradle); own.gradle = isOn; }
      if (run !== own) return;
      if (own.isStale) await engine.buildAll(own.server); else { own.isProven = true; save(); }
    })().catch(error => { if (run === own) output.appendLine('Java build after a change of the annotation processors: ' + error.message); }).finally(() => { own.work = undefined; });
    return own.work;
  }
  /** The engine has read the projects and can be asked. */
  function ready(server) {
    if (!run || run.server) return;
    run.server = server; if (owed !== undefined) tellFailure(owed); void renew(run);
  }
  /** The engine has compiled everything, and this is its answer. */
  function built(server, answer) {
    if (!run || run.server !== server || CANCELLED.has(answer)) return;
    // What can't be compiled isn't compiled by asking again with each build. The next start tries it once more.
    run.isStale = false; if (!THROUGH.has(answer)) return;
    run.isRebuilt ||= run.isOld; run.isOld = false; run.isProven = true; save();
  }
  /** The switch in the settings has changed. The class paths of Gradle projects are other ones then, and their classes may be. */
  async function gradleChanged() {
    const own = run; if (!own?.server) return;
    while (own.work) await own.work;
    if (run === own && own.gradle !== isGradleWanted()) await renew(own);
  }

  /** The modules were read after an import. With Lombok on a class path the engine needs it, and it can only be loaded at a start. */
  function modulesRead(projects) {
    if (!run?.server || !projects.length) return;
    const users = signAfter(projects); remember(users.length > 0, run.seen); clearTimeout(timer);
    if (projects.some(project => project.tool === 'gradle')) run.hasGradle = true;
    if (!users.length || run.lombok || !jar()) return;
    const names = users.slice(0, 3).join(', ') + (users.length > 3 ? ` and ${users.length - 3} more` : '');
    if (hasRestarted) { if (!run.isAsked) output.appendLine(`Lombok is used by ${names}. Restart the Java engine to load it.`); run.isAsked = true; return; }
    void restart(run, names);
  }
  async function restart(own, names) {
    if (isDisposed || run !== own) return;
    const version = named() ? undefined : bundled()?.version;
    const begins = () => { hasRestarted = true; output.appendLine(`Lombok is used by ${names}. The Java engine starts again with ${version ? `Lombok ${version}` : 'it'}.`); };
    if (!own.work && !engine.isBusy()) try { if (await engine.restart(begins)) return; } catch (error) { output.appendLine('Java engine: ' + error.message); return; }
    timer = setTimeout(() => { void restart(own, names); }, PAUSE); timer.unref?.();
  }

  return {
    begin, blame, built, choose, ended, gradleChanged, modulesRead, ready,
    /** For the other engines, which only find declarations: the Lombok of the last start. */
    lombok: () => jar() && wanted.lombok, refuse(error) { refused = true; output.appendLine('A Java source index did not start with Lombok: ' + error.message); tellFailure(); },
    /** Whether only a build of everything brings the classes that are wanted now. */
    isStale: () => Boolean(run?.isStale),
    /** Waits for the build in the background, as long as the caller wants to. */
    async settled(cancellation) {
      const work = run?.work; if (!work || cancellation?.isCancellationRequested) return;
      let heard; try { await Promise.race([work, new Promise(resolve => { heard = cancellation?.onCancellationRequested?.(resolve); })]); } finally { heard?.dispose?.(); }
    },
    /** Another choice in the settings gets its own try. */
    settingsChanged() { refused = isTold = hasRestarted = false; owed = undefined; },
    dispose() { isDisposed = true; ended(); }
  };
}

module.exports = { FAILED, createProcessorStart };
