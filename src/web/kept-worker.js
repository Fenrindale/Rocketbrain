'use strict';

const path = require('node:path');
const { spawn } = require('node:child_process');

// To load the tools of a project takes far longer than to answer with them. So the Node process that loaded them stays for the next
// request: one for each project, for one request after the other. Only a few stay, but none ends while somebody waits for its answer.

const IDLE = 5 * 60 * 1000, MOST = 2;

function childEnvironment() {
  const names = new Set(['path', 'systemroot', 'windir', 'comspec', 'temp', 'tmp', 'tmpdir', 'userprofile', 'home', 'lang', 'lc_all']);
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => names.has(key.toLowerCase())));
}

function launch(node, args, cwd, stdio) {
  return spawn(node, args, { cwd, stdio, env: childEnvironment(), windowsHide: true, shell: false });
}

/** Whether a file is another one than before, without reading it. */
const stampOf = about => [about.mtimeMs, about.ctimeMs, about.size].join(' ');

const processCode = serve => `let answer; process.on('message', input => Promise.resolve().then(() => (answer ??= (${serve})())(input))
  .then(value => process.send({ value }), () => process.exit(1)));`;

/**
 * serve: a function that runs in the process and gives the one that answers a request. It takes nothing from the file it stands in.
 * A request that is cancelled is left out when it still waits. When it is at work the process goes on, so what it loaded is there for the next.
 */
function keepWorkers({ label, serve, timeoutMs, idleMs = IDLE, most = MOST }) {
  // The one that was asked longest ago stands first.
  const workers = new Set();
  const isAwaited = worker => worker.jobs.some(job => !job.isFinished);

  function stop(worker, message) {
    workers.delete(worker);
    clearTimeout(worker.timer);
    worker.isStopped = true;
    worker.child.kill();
    for (const job of worker.jobs.splice(0)) job.finish(Error(message));
  }

  /** Ends what is too much, first those that do nothing. One with other tools than the project has now is not asked again. */
  function makeRoom(room) {
    for (const isBusy of [false, true]) for (const worker of [...workers]) {
      if (Boolean(worker.isBusy) === isBusy && !isAwaited(worker) && (worker.isOld || workers.size > room)) stop(worker);
    }
  }

  function open({ root, key, node }) {
    // It doesn't stand in the folder of the project: Windows would not let that be moved or deleted.
    const child = launch(node, ['-e', processCode(serve)], path.dirname(node), ['ignore', 'ignore', 'ignore', 'ipc']);
    const worker = { root, key, child, jobs: [] };
    child.on('message', message => {
      if (worker.isStopped) return;
      worker.jobs.shift()?.finish(undefined, message?.value);
      next(worker);
    });
    child.once('error', () => stop(worker, `Could not launch the project-local ${label} tools.`));
    child.once('close', () => stop(worker, `The project-local ${label} tools exited before responding.`));
    workers.add(worker);
    return worker;
  }

  // The first job is the one at work.
  function next(worker) {
    const { child } = worker;
    clearTimeout(worker.timer);
    worker.jobs = worker.jobs.filter(job => !job.isFinished);
    worker.isBusy = worker.jobs.length > 0;
    if (!worker.isBusy) {
      // Nobody has to wait for a process that only waits itself.
      child.unref();
      child.channel?.unref();
      worker.timer = setTimeout(() => stop(worker), idleMs).unref();
      makeRoom(most);
      return;
    }
    child.ref();
    child.channel?.ref();
    worker.timer = setTimeout(() => stop(worker, `${label} tooling did not respond in time.`), timeoutMs);
    child.send(worker.jobs[0].input, error => { if (error) stop(worker, `Could not initialize the ${label} tools.`); });
  }

  /** key: what the process was made of. With another one it is another process. */
  function ask({ root, key, node }, input, signal) {
    return new Promise((resolve, reject) => {
      const cancelled = `${label} operation cancelled.`;
      if (signal?.aborted) throw Error(cancelled);
      for (const other of workers) if (other.root === root) other.isOld = other.key !== key;
      let worker = [...workers].find(other => other.root === root && !other.isOld);
      if (worker) workers.delete(worker);
      else makeRoom(most - 1);
      const cancel = () => job.finish(Error(cancelled));
      const job = { input, finish(error, value) {
        if (job.isFinished) return;
        job.isFinished = true;
        signal?.removeEventListener('abort', cancel);
        if (error) reject(error);
        else resolve(value);
      } };
      signal?.addEventListener('abort', cancel, { once: true });
      if (worker) workers.add(worker);
      else worker = open({ root, key, node });
      worker.jobs.push(job);
      if (!worker.isBusy) next(worker);
    });
  }

  return { ask, stop() { for (const worker of [...workers]) stop(worker, `${label} operation cancelled.`); } };
}

module.exports = { keepWorkers, launch, stampOf };
