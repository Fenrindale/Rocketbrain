'use strict';

const phases = new Set([
  'ctrl-hover', 'ctrl-down', 'ctrl-up', 'gesture-execute', 'gesture-rejected',
  'provider-unregistered', 'definition-command', 'definition-cancelled',
  'definition-results', 'definition-empty', 'definition-error',
  'editor-open-attempt', 'editor-opened', 'editor-open-missing'
]);

function formatJavaNavigationTrace(snapshot, now = Date.now()) {
  if (snapshot?.schemaVersion !== 1 || !Array.isArray(snapshot.events)) return [];
  return snapshot.events.slice(-64).flatMap(event => {
    if (!event || typeof event.phase !== 'string' || !phases.has(event.phase) ||
        !Number.isSafeInteger(event.at) || event.at < 0 || event.at > now + 60_000) return [];
    return [`definition renderer ${event.phase}; at ${new Date(event.at).toISOString()}`];
  });
}

module.exports = { formatJavaNavigationTrace };
