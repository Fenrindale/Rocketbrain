'use strict';

// Only fixed labels and bounded numbers leave this module. JDT progress text can
// contain source paths and project names, so it is never returned to the UI.
const phases = Object.freeze({
  idle: 'Idle',
  starting: 'Starting Java project analysis',
  scanning: 'Scanning files',
  analyzing: 'Analyzing project to enable smart features',
  ready: 'No background processes',
  error: 'Project analysis needs attention'
});

function percentage(report) {
  if (!report || typeof report !== 'object') return null;
  const explicit = report.percentage ?? report.percent;
  if (Number.isFinite(explicit) && explicit >= 0 && explicit <= 100) return Math.floor(explicit);
  const total = report.totalWork, done = report.workDone;
  if (Number.isFinite(total) && total > 0 && total <= 1e9 && Number.isFinite(done) && done >= 0 && done <= total) {
    return Math.floor(done * 100 / total);
  }
  return null;
}

function reportPhase(report) {
  const task = typeof report?.task === 'string' ? report.task.slice(0, 120) : '';
  if (/\bscann?(?:ing)?\b/i.test(task)) return 'scanning';
  if (/\b(?:analy[sz](?:ing|e|is)?|index(?:ing)?|import(?:ing)?)\b/i.test(task)) {
    return 'analyzing';
  }
  return null;
}

function createProjectAnalysisMonitor(onChange = () => {}) {
  // job: the one that is shown, once the engine was ready. At the start more work follows each job, and ready() ends all of it.
  let phase = 'idle', percent = null, generation = 0, wasReady = false, job;
  function snapshot() {
    const active = ['starting', 'scanning', 'analyzing'].includes(phase);
    return { phase, label: phases[phase], active, percent,
      canPause: false, canCancel: false, generation };
  }
  const changed = () => { onChange(snapshot()); };
  const rest = (next, isReady) => { job = undefined; wasReady = isReady; if (phase !== next) { phase = next; percent = null; changed(); } };
  return {
    snapshot,
    begin() {
      generation++;
      phase = 'starting'; percent = null; wasReady = false; job = undefined;
      changed();
    },
    progress(report) {
      // A job of the engine goes on under other names, and its end comes under the last of them.
      const isSameJob = job !== undefined && report?.id === job, next = reportPhase(report) ?? (isSameJob ? phase : null);
      if (!next) return;
      if (phase === 'idle' || phase === 'error' || phase === 'ready') generation++;
      phase = next;
      percent = percentage(report) ?? (isSameJob ? percent : null);
      job = wasReady ? report.id : undefined;
      if (report?.complete === true) {
        phase = next === 'scanning' && !wasReady ? 'analyzing' : 'ready';
        percent = null; job = undefined;
      }
      changed();
    },
    ready() { rest('ready', true); },
    fail() { rest('error', false); },
    stop() { rest('idle', false); }
  };
}

module.exports = { createProjectAnalysisMonitor, percentage, reportPhase };
