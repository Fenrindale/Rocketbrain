'use strict';

const crypto = require('node:crypto');
const { normalizeProfile } = require('./connection-profiles');

const RECORD_KEY = 'rocketbrain.datagrip.globalDatabaseSettings.v1';
const PROFILE_KEY = 'rocketbrain.database.profiles.v1';
const SCOPE_KEY = 'rocketbrain.database.secretScope.v1';
const MAX_RECORD_BYTES = 512 * 1024;
const MAX_PROFILES = 32;
const MAX_DRIVERS = 64;
const clone = value => structuredClone(value);
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const empty = () => ({ version: 1, secretScope: null, profiles: [], drivers: [] });
const identifier = value => typeof value === 'string' && /^[a-zA-Z0-9_.-]{1,120}$/u.test(value);
const name = value => typeof value === 'string' && value.trim() && value.length <= 120 &&
  !/[\x00-\x1f\x7f]/u.test(value);

function checkedDrivers(value) {
  if (!Array.isArray(value) || value.length > MAX_DRIVERS) {
    throw Error('Review at most 64 imported database driver descriptions.');
  }
  const seen = new Set();
  return value.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item) ||
        Object.keys(item).some(key => !['id', 'provider', 'name', 'className'].includes(key)) ||
        !identifier(item.id) || !['mysql', 'mariadb'].includes(item.provider) ||
        !name(item.name) || !identifier(item.className)) {
      throw Error('An imported driver description has unsupported or sensitive fields.');
    }
    const key = item.id.toLowerCase();
    if (seen.has(key)) throw Error('An imported driver description is duplicated.');
    seen.add(key);
    return { id: item.id, provider: item.provider, name: item.name, className: item.className };
  });
}

function checkedRecord(raw) {
  const value = raw === undefined ? empty() : clone(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== 1 ||
      Object.keys(value).some(key => !['version', 'secretScope', 'profiles', 'drivers'].includes(key)) ||
      value.secretScope !== null && (typeof value.secretScope !== 'string' ||
        !/^[a-f0-9-]{36}$/iu.test(value.secretScope)) ||
      !Array.isArray(value.profiles) || value.profiles.length > MAX_PROFILES ||
      Buffer.byteLength(JSON.stringify(value)) > MAX_RECORD_BYTES) {
    throw Error('The global database settings are invalid. Restore them before importing.');
  }
  const ids = new Set();
  for (const row of value.profiles) {
    if (!row || typeof row !== 'object' || Array.isArray(row) ||
        Object.keys(row).some(key => !['profile', 'revision', 'passwordPolicy', 'rememberPassword',
          'verifiedAt', 'observed'].includes(key)) ||
        !Number.isInteger(row.revision) || row.revision < 1 ||
        typeof row.rememberPassword !== 'boolean' ||
        row.passwordPolicy !== undefined &&
          !['never', 'forSession', 'untilRestart', 'forever'].includes(row.passwordPolicy) ||
        row.verifiedAt !== null && typeof row.verifiedAt !== 'string' ||
        row.observed !== null && (typeof row.observed !== 'object' || Array.isArray(row.observed))) {
      throw Error('A global database profile record is invalid. Restore it before importing.');
    }
    const profile = normalizeProfile(row.profile, { allowUnconfigured: true });
    if (row.passwordPolicy === undefined) row.passwordPolicy = row.rememberPassword ? 'forever' : 'never';
    if (ids.has(profile.id.toLowerCase())) throw Error('The global database profile IDs are duplicated.');
    ids.add(profile.id.toLowerCase());
  }
  value.drivers = checkedDrivers(value.drivers);
  return value;
}

function createDataGripGlobalProfileState(globalState) {
  if (typeof globalState?.get !== 'function' || typeof globalState?.update !== 'function') {
    throw Error('IDE-level state is required for global data sources.');
  }
  let record = checkedRecord(globalState.get(RECORD_KEY));
  let fingerprint = digest(record);
  let stagedScope;
  let stagedDrivers;
  let writing = false;

  function assertCurrent() {
    const live = checkedRecord(globalState.get(RECORD_KEY));
    if (digest(live) !== fingerprint) {
      throw Error('Global data sources changed in another window. Review the ZIP again.');
    }
  }
  async function commit(next) {
    if (writing) throw Error('Finish the current global data source update first.');
    writing = true;
    try {
      const checked = checkedRecord(next);
      assertCurrent();
      await globalState.update(RECORD_KEY, checked);
      record = checked;
      fingerprint = digest(checked);
    } finally { writing = false; }
  }

  const state = {
    get(key, fallback) {
      if (key === PROFILE_KEY) return clone(record.profiles);
      if (key === SCOPE_KEY) return record.secretScope ?? fallback;
      return fallback;
    },
    async update(key, value) {
      if (key === SCOPE_KEY) {
        if (typeof value !== 'string' || !/^[a-f0-9-]{36}$/iu.test(value)) {
          throw Error('The global secret scope is invalid.');
        }
        stagedScope = value;
        return;
      }
      if (key !== PROFILE_KEY) throw Error('Unknown global data source setting.');
      try {
        await commit({ ...record, secretScope: stagedScope ?? record.secretScope,
          profiles: clone(value), drivers: stagedDrivers ?? record.drivers });
      } finally { stagedScope = undefined; stagedDrivers = undefined; }
    },
    listDrivers() { return clone(record.drivers); },
    stageDrivers(drivers) { stagedDrivers = checkedDrivers(drivers); },
    clearStaged() { stagedScope = undefined; stagedDrivers = undefined; },
    async applyDrivers(drivers) {
      const checked = checkedDrivers(drivers);
      await commit({ ...record, drivers: checked });
      return clone(record.drivers);
    },
    snapshot() { return { fingerprint, profiles: clone(record.profiles), drivers: clone(record.drivers) }; }
  };
  return state;
}

module.exports = { RECORD_KEY, createDataGripGlobalProfileState, checkedDrivers };
