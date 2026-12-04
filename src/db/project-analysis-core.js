'use strict';

// A process monitor for work that the DataGrip source analyzer actually does.
// Paths, file contents and parser errors never leave the monitor in snapshots.
function createProjectAnalysisMonitor({ inventory, analyze, onChange = () => {}, onComplete = () => {} }) {
  let phase = 'idle', percent = null, generation = 0, files = 0, analyzedFiles = 0;
  let statements = 0, skippedFiles = 0, limited = false, disposed = false;
  let resumeWaiter;

  function snapshot() {
    return { phase, active: ['scanning', 'analyzing', 'paused'].includes(phase), percent,
      canPause: phase === 'analyzing', canResume: phase === 'paused', canCancel: false,
      files, analyzedFiles, statements, skippedFiles, limited, generation };
  }
  function changed() { onChange(snapshot()); }
  function releasePause() { const wake = resumeWaiter; resumeWaiter = undefined; wake?.(); }
  async function readyForNext(id) {
    while (!disposed && id === generation && phase === 'paused') {
      await new Promise(resolve => { resumeWaiter = resolve; });
    }
    return !disposed && id === generation;
  }
  async function start() {
    if (disposed) return snapshot();
    const id = ++generation;
    releasePause();
    phase = 'scanning'; percent = null; files = analyzedFiles = statements = skippedFiles = 0;
    limited = false; changed();
    const current = () => !disposed && id === generation;
    try {
      const found = await inventory(current);
      if (!current()) return snapshot();
      const items = Array.isArray(found?.items) ? found.items : [];
      limited = found?.limited === true;
      files = items.length;
      phase = 'analyzing'; percent = files ? 0 : 100; changed();
      const results = [];
      for (const item of items) {
        if (!await readyForNext(id)) return snapshot();
        try {
          const result = await analyze(item, current);
          if (!current()) return snapshot();
          if (result && result.skipped !== true) {
            analyzedFiles++;
            statements += Number.isSafeInteger(result.statements) && result.statements >= 0 ? result.statements : 0;
            results.push(result);
          } else skippedFiles++;
        } catch {
          if (!current()) return snapshot();
          skippedFiles++;
        }
        percent = Math.floor((analyzedFiles + skippedFiles) * 100 / files);
        changed();
      }
      if (!await readyForNext(id)) return snapshot();
      if (!current()) return snapshot();
      if (limited || skippedFiles) { limited = true; phase = 'limited'; }
      else phase = 'ready';
      percent = null;
      onComplete(results, snapshot());
      changed();
    } catch {
      if (current()) { phase = 'error'; percent = null; changed(); }
    }
    return snapshot();
  }
  function pause() {
    if (disposed || phase !== 'analyzing') return false;
    phase = 'paused'; changed(); return true;
  }
  function resume() {
    if (disposed || phase !== 'paused') return false;
    phase = 'analyzing'; changed(); releasePause(); return true;
  }
  function dispose() {
    disposed = true; generation++; releasePause();
    phase = 'idle'; percent = null;
  }
  return { snapshot, start, pause, resume, dispose };
}

module.exports = { createProjectAnalysisMonitor };
