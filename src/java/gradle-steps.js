'use strict';

// The tasks of a Gradle build for the tree of the Build tool window (desktop/workbench/rocketbrainBuildWindow.ts), read from what Gradle writes with
// --console=plain. How long a task took is not in that text: an init script writes it to a file of its own, where the version of Gradle can do that.

const fs = require('node:fs'), path = require('node:path');

const HEAD = /^> Task (:\S+)(?: (UP-TO-DATE|NO-SOURCE|SKIPPED|FROM-CACHE|FAILED))?\s*$/u;
const STATES = { 'UP-TO-DATE': 'upToDate', 'NO-SOURCE': 'noSource', SKIPPED: 'skipped', 'FROM-CACHE': 'fromCache', FAILED: 'failed' };
const STEPS = 5000, FAILURES = 50;

/**
 * The two streams of a process as one text of whole lines. Gradle writes a line and its end apart, and its tasks and the errors of a compiler to different
 * streams, so a task could stand in the middle of a line. What the other stream writes meanwhile comes behind that line, or after `wait` milliseconds.
 */
function joinStreams(write, { wait = 250 } = {}) {
  const rests = ['', '']; let held = '', from, timer;
  const release = () => { clearTimeout(timer); timer = undefined; const text = held; held = ''; if (text) write(text); };
  return {
    write(piece, stream = 0) {
      const all = rests[stream] + piece, end = all.lastIndexOf('\n') + 1, lines = all.slice(0, end); rests[stream] = all.slice(end).slice(-100_000);
      if (lines && (held ? from === stream : rests[1 - stream])) { held += lines; from = stream; if (!timer) { timer = setTimeout(release, wait); timer.unref?.(); } return; }
      if (lines) write(lines);
      if (held && from !== stream && !rests[stream]) release();
    },
    /** The process has ended: what waits, and lines without an end. */
    end() { release(); for (const [stream, rest] of rests.entries()) if (rest) { rests[stream] = ''; write(rest + '\n'); } }
  };
}

/** Reads the output in pieces. onStep(step) is told of each task when Gradle tells of it, and again when it failed later: { path, state }. */
function createGradleSteps(onStep = () => {}) {
  const steps = new Map(), lines = []; let rest = '', isFailure = false;
  function line(text) {
    const head = HEAD.exec(text);
    if (head) {
      const [, name, word] = head, before = steps.get(name), state = STATES[word] ?? before?.state ?? 'done';
      if (before ? before.state !== state : steps.size < STEPS) { const step = before ?? { path: name }; step.state = state; steps.set(name, step); onStep({ ...step }); }
    }
    // The reasons stand at the end of a build that failed.
    if (/^FAILURE: /u.test(text)) isFailure = true; else if (/^BUILD (?:FAILED|SUCCESSFUL)\b/u.test(text)) isFailure = false;
    if (isFailure && lines.length < 20_000) lines.push(text);
  }
  return {
    write(piece) { const all = (rest + piece).split(/\r?\n/u); rest = all.pop().slice(-100_000); all.forEach(line); },
    /** All tasks in their order, and why the build failed. */
    end() { if (rest) { line(rest); rest = ''; } return { steps: [...steps.values()].map(step => ({ ...step })), failures: failuresOf(lines) }; }
  };
}

/** The reasons in the text after FAILURE: { text, details, path, line, task }. One that only says that the compiler found errors has isCompiler, as these stand in its output. */
function failuresOf(lines) {
  const found = [], blocks = []; let own;
  for (const text of lines) {
    if (/^\* Where:/u.test(text) || /^\* What went wrong:/u.test(text) && !(own?.where && !own.what)) blocks.push(own = {});
    if (!own) continue;
    if (/^\* Where:/u.test(text)) own.at = 'where'; else if (/^\* What went wrong:/u.test(text)) own.at = 'what'; else if (/^(?:\* |={3,}|-{3,})/u.test(text)) own.at = undefined; else if (own.at) (own[own.at] ??= []).push(text);
  }
  for (const { where = [], what = [] } of blocks.slice(0, FAILURES)) {
    const all = what.join('\n').trim(); if (!all) continue;
    const place = where.map(text => /^(?:Build|Settings|Script|Initialization script|Precompiled script plugin)[^']*'(.+?)'(?: line: (\d+))?/u.exec(text)).find(Boolean);
    const task = /^Execution failed for task '(:[^']+)'/mu.exec(all)?.[1], [first, ...rest] = all.split('\n');
    // What a task threw stands behind the mark, below a sentence that only names the task.
    const inner = rest.map(text => /^\s*> (.+)$/u.exec(text)?.[1]).filter(Boolean), text = (task || /^A problem occurred (?:evaluating|configuring)/u.test(first) ? inner[0] : undefined) ?? first;
    found.push({ text: text.slice(0, 1000), details: all.slice(0, 20_000), ...(place && { path: place[1], line: Number(place[2] ?? 1) }), ...(task && { task }), ...(/^Compilation (?:failed|error)/u.test(text) && { isCompiler: true }) });
  }
  return found;
}

/** The task that compiled a file: that of the module whose folder has it, and of its source set, or the last one that compiled anything. */
function compilerOf(steps, file, severity) {
  const [, before = '', set = 'main'] = /^(.*)\/src\/([^/]+)\//u.exec(String(file).replaceAll('\\', '/')) ?? [];
  let best, most = -1;
  for (const step of steps) {
    const [, module, own] = /^(?::(.*))?:compile([A-Z]\w*)$/u.exec(step.path) ?? [];
    if (own === undefined || ['noSource', 'skipped'].includes(step.state)) continue;
    const folder = (module ?? '').replaceAll(':', '/'), isThere = !folder ? 0 : before.endsWith('/' + folder) ? folder.length : -1;
    const isSet = set === 'main' ? /^(?:Java|Kotlin|Groovy|Scala)$/u.test(own) : own.toLowerCase().startsWith(set.toLowerCase());
    const score = (isThere < 0 ? 0 : 1000 + isThere * 10) + (isSet ? 5 : 0) + (severity === 'error' && step.state === 'failed' ? 2 : 0);
    if (score >= most) { best = step; most = score; }
  }
  return best?.path;
}

// Services of a build that hear of the end of tasks are there from Gradle 6.1 on, also with a configuration cache. The text of the script and the place of
// the file stay the same from build to build, so that a stored configuration is used again.
const WRITES_TIMES = [7, 0];
const inGroovy = text => text.replace(/['\\]/gu, '\\$&').replace(/[^\x20-\x7e]/g, letter => '\\u' + letter.charCodeAt(0).toString(16).padStart(4, '0'));
const timesScript = file => `import org.gradle.api.services.BuildService
import org.gradle.api.services.BuildServiceParameters
import org.gradle.build.event.BuildEventsListenerRegistry
import org.gradle.tooling.events.FinishEvent
import org.gradle.tooling.events.OperationCompletionListener
import org.gradle.tooling.events.task.TaskFinishEvent
import javax.inject.Inject

abstract class RocketbrainTaskTimes implements BuildService<RocketbrainTaskTimes.Parameters>, OperationCompletionListener {
    interface Parameters extends BuildServiceParameters { Property<String> getFile() }
    void onFinish(FinishEvent event) {
        if (!(event instanceof TaskFinishEvent)) return
        def result = event.result
        synchronized (this) { new File(parameters.file.get()).append(event.descriptor.taskPath + '\\t' + (result.endTime - result.startTime) + '\\n', 'UTF-8') }
    }
}
abstract class RocketbrainTaskTimesPlugin implements Plugin<Gradle> {
    @Inject abstract BuildEventsListenerRegistry getEvents()
    void apply(Gradle gradle) {
        events.onTaskCompletion(gradle.sharedServices.registerIfAbsent('rocketbrainTaskTimes', RocketbrainTaskTimes) { parameters.file.set('${inGroovy(String(file).replaceAll('\\', '/'))}') })
    }
}
if (gradle.parent == null) apply plugin: RocketbrainTaskTimesPlugin
`;

/** Prepares the init script in a folder and empties the file of the last build: { args, read() }. Without `args` this Gradle does not tell the times. */
function gradleTimes(folder, version, { io = fs } = {}) {
  const [major, minor] = String(version ?? '').split('.').map(Number);
  if (!(major > WRITES_TIMES[0] || major === WRITES_TIMES[0] && minor >= WRITES_TIMES[1])) return { args: [], read: () => new Map() };
  const file = path.join(folder, 'times.txt'), script = path.join(folder, 'times.init.gradle'), text = timesScript(file);
  io.mkdirSync(folder, { recursive: true }); io.writeFileSync(file, '');
  let before; try { before = io.readFileSync(script, 'utf8'); } catch { /* The first build. */ }
  if (before !== text) io.writeFileSync(script, text);
  return { args: ['--init-script', script], read() {
    const times = new Map(); let written = ''; try { written = io.readFileSync(file, 'utf8'); } catch { return times; }
    for (const line of written.split('\n')) { const [, name, time] = /^(:\S+)\t(\d+)$/u.exec(line) ?? []; if (name) times.set(name, Number(time)); }
    return times;
  } };
}

module.exports = { joinStreams, createGradleSteps, failuresOf, compilerOf, gradleTimes, timesScript };
