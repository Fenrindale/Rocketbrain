'use strict';

/**
 * Where the notes about kept passwords stand: what the Save boxes say, and which sources have a password. They belong to the project and not to
 * the window, whose own state is another one each time a project is closed in it, and another one for a folder than for a workspace file that
 * begins with it. The record of the project is no place for them: older versions refuse a line that they do not know.
 */
function passwordNotes(context, { scopeId } = {}) {
  if (!scopeId) return context.workspaceState;
  const name = key => `${key}.${scopeId}`;
  return { scope: scopeId, get: key => context.globalState.get(name(key)), update: (key, value) => context.globalState.update(name(key), value) };
}

module.exports = { passwordNotes };
