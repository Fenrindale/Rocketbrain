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
  let phase = 'idle', percent = null, generation = 0;
  function snapshot() {
    const active = ['starting', 'scanning', 'analyzing'].includes(phase);
    return { phase, label: phases[phase], active, percent,
      canPause: false, canCancel: false, generation };
  }
  const changed = () => { onChange(snapshot()); };
  return {
    snapshot,
    begin() {
      generation++;
      phase = 'starting'; percent = null;
      changed();
    },
    progress(report) {
      const next = reportPhase(report);
      if (!next) return;
      if (phase === 'idle' || phase === 'error' || phase === 'ready') generation++;
      phase = next;
      percent = percentage(report);
      if (report?.complete === true) {
        phase = next === 'scanning' ? 'analyzing' : 'ready';
        percent = null;
      }
      changed();
    },
    ready() { if (phase !== 'ready') { phase = 'ready'; percent = null; changed(); } },
    fail() { if (phase !== 'error') { phase = 'error'; percent = null; changed(); } },
    stop() { if (phase !== 'idle') { phase = 'idle'; percent = null; changed(); } }
  };
}

module.exports = { createProjectAnalysisMonitor, percentage, reportPhase };
