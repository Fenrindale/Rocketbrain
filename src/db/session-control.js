'use strict';

const MODES = Object.freeze({
  LEGACY: 'legacy',
  SINGLE_SHARED: 'single-shared',
  SHARED_INTROSPECTION: 'shared-introspection',
  DEDICATED: 'dedicated'
});
const INTERNAL_INTROSPECTION = '__rocketbrain_metadata__';

function sessionControl(value) {
  if (value === undefined) return MODES.LEGACY;
  if (value === MODES.LEGACY || !Object.values(MODES).includes(value)) {
    throw Error('Choose a supported session control mode.');
  }
  return value;
}

function sessionOwner(mode, kind, clientId, sharedId = 'default') {
  mode = mode === MODES.LEGACY ? mode : sessionControl(mode);
  if (!['console', 'table', 'introspection'].includes(kind)) throw Error('Choose a supported database client.');
  if (kind === 'introspection') return mode === MODES.SINGLE_SHARED ? sharedId : INTERNAL_INTROSPECTION;
  if (typeof clientId !== 'string' || !clientId || clientId === INTERNAL_INTROSPECTION) {
    throw Error('Choose a valid database client ID.');
  }
  return mode === MODES.DEDICATED || mode === MODES.LEGACY ? clientId : sharedId;
}

function sessionModeChange(current, next, apply) {
  current = current === MODES.LEGACY ? current : sessionControl(current);
  next = next === MODES.LEGACY ? next : sessionControl(next);
  if (current === next) return { current, next, disconnect: false, changed: false };
  if (!['keep', 'disconnect'].includes(apply)) throw Error('Choose whether to keep or disconnect the current sessions.');
  return { current, next, disconnect: apply === 'disconnect', changed: true };
}

module.exports = { MODES, INTERNAL_INTROSPECTION, sessionControl, sessionOwner, sessionModeChange };
