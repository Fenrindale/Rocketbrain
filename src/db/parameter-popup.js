'use strict';

/**
 * Waits before the popup with the parameters of a SQL call opens by itself, as Editor > General > Code Completion says. Each letter asks anew and ends the wait before it. Who asks
 * for the popup with its key, or has it open, does not wait. Answers whether the popup is still wanted.
 */
async function popupIsWanted(vscode, document, token, context) {
  if (!context || context.triggerKind === 1 || context.isRetrigger) return true;
  const given = vscode.workspace.getConfiguration('rocketbrain.sql', document.uri).get('parameterInfoDelay', 1000), delay = Number.isFinite(given) ? Math.max(0, Math.min(given, 60000)) : 1000;
  if (delay) await new Promise(resolve => { const timer = setTimeout(resolve, delay); token?.onCancellationRequested?.(() => { clearTimeout(timer); resolve(); }); });
  return !token?.isCancellationRequested && !document.isClosed;
}

module.exports = { popupIsWanted };
