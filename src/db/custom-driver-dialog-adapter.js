'use strict';

const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { customDriverRevision, validUrlTemplate } = require('./jdbc-profiles');

const namePattern = /^(?:[A-Za-z_$][A-Za-z0-9_$]*\.)+[A-Za-z_$][A-Za-z0-9_$]*$/u;
const idPattern = /^[a-f0-9-]{36}$/iu;
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_JDBC_DRIVER_DIALOG' });

function normalizeCustomDriver(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      typeof value.name !== 'string' || !value.name.trim() || value.name.length > 80 ||
      /[\x00-\x1f\x7f]/u.test(value.name) ||
      typeof value.driverClass !== 'string' || value.driverClass.length > 256 ||
      !namePattern.test(value.driverClass) ||
      typeof value.jar !== 'string' || value.jar.length > 4096 || !path.isAbsolute(value.jar) ||
      !/\.jar$/iu.test(value.jar) || !Array.isArray(value.libraries) || value.libraries.length > 6 ||
      value.libraries.some(item => typeof item !== 'string' || item.length > 4096 ||
        !path.isAbsolute(item) || !/\.jar$/iu.test(item)) ||
      new Set([value.jar, ...value.libraries].map(item => process.platform === 'win32' ? item.toLowerCase() : item)).size !==
        value.libraries.length + 1 ||
      typeof value.user !== 'string' || value.user.length > 128 || /[\x00-\x1f\x7f]/u.test(value.user) ||
      !validUrlTemplate(value.urlTemplate) ||
      value.id !== undefined && !idPattern.test(value.id)) {
    throw fail('Enter a driver name, class, local JARs, user, and credential-free JDBC URL template.');
  }
  return { ...(value.id && { id: value.id }), name: value.name.trim(), driverClass: value.driverClass,
    jar: value.jar, libraries: [...value.libraries], user: value.user, urlTemplate: value.urlTemplate };
}

function createCustomDriverDialogAdapter(api, { approve } = {}) {
  if (!api || typeof api.list !== 'function' || typeof approve !== 'function') {
    throw Error('A JDBC profile API and explicit JAR approval callback are required.');
  }
  const rows = () => api.list().filter(item => !item.postgresql);
  const row = item => ({ id: item.id,
    profile: { id: item.id, name: item.name, driverClass: item.driverClass, jar: item.jar,
      libraries: item.libraries.map(library => library.jar), user: item.user || '',
      urlTemplate: item.urlTemplate || '' },
    revision: customDriverRevision(item), selectedVersion: item.selectedVersion,
    versions: item.versions.map(entry => ({ id: entry.id, name: entry.name,
      driverClass: entry.driverClass, jar: entry.jar,
      libraries: entry.libraries.map(library => library.jar),
      sha256: entry.sha256, classpathFingerprint: entry.classpathFingerprint })) });
  const matching = (item, draft) => item.driverClass === draft.driverClass && item.jar === draft.jar &&
    JSON.stringify(item.libraries.map(library => library.jar)) === JSON.stringify(draft.libraries);
  const matchingVersion = (version, draft) => version.driverClass === draft.driverClass &&
    version.jar === draft.jar &&
    JSON.stringify(version.libraries.map(library => library.jar)) === JSON.stringify(draft.libraries);
  const versionDraft = draft => ({ name: 'Driver version ' + randomUUID().slice(0, 8),
    driverClass: draft.driverClass, jar: draft.jar, libraries: draft.libraries });
  const approvePlan = async plan => {
    if (!await approve(plan)) throw fail('The JDBC driver approval was cancelled.');
    return plan;
  };
  const settings = draft => ({ name: draft.name, user: draft.user, urlTemplate: draft.urlTemplate });
  return {
    list() { return rows().map(row); },
    normalize: normalizeCustomDriver,
    async test({ profile, url, user, password, signal }) {
      const draft = normalizeCustomDriver(profile);
      const saved = rows().find(item => item.id === draft.id);
      let result;
      if (saved && matching(saved, draft)) {
        result = await api.testSaved(saved.id, { url, user, password }, { signal });
      } else if (saved?.versions.some(version => matchingVersion(version, draft))) {
        const version = saved.versions.find(entry => matchingVersion(entry, draft));
        result = await api.testApprovedVersion(saved.id, version.id, { url, user, password },
          { expectedRevision: customDriverRevision(saved), signal });
      } else {
        const plan = await approvePlan(saved
          ? await api.prepareVersion(saved.id, versionDraft(draft), { signal })
          : await api.prepare(draft, { signal }));
        result = await api.testPrepared(plan.id, { url, user, password }, true, { signal });
      }
      return { database: result.connection.catalog || '', serverVersion: result.connection.version,
        product: result.connection.product, objects: result.objects.length };
    },
    async save({ profile, expectedRevision, selectedVersion }) {
      const draft = normalizeCustomDriver(profile);
      const saved = rows().find(item => item.id === draft.id);
      if (expectedRevision !== undefined && expectedRevision !== null &&
          (!saved || customDriverRevision(saved) !== expectedRevision)) {
        throw fail('The custom JDBC driver changed. Reopen its settings.');
      }
      const targetVersion = selectedVersion === undefined ? null :
        saved?.versions.find(entry => entry.id === selectedVersion);
      if (selectedVersion !== undefined && !targetVersion) {
        throw fail('Choose an approved JDBC driver version.');
      }
      let updated;
      if (saved && (targetVersion ? matchingVersion(targetVersion, draft) : matching(saved, draft))) {
        updated = await api.updateGeneric(saved.id, settings(draft), expectedRevision, selectedVersion);
      } else if (saved) {
        const plan = await approvePlan(await api.prepareVersion(saved.id, versionDraft(draft)));
        updated = await api.replaceGeneric(plan.id, true, settings(draft), expectedRevision);
      } else {
        if (expectedRevision !== undefined && expectedRevision !== null) {
          throw fail('The custom JDBC driver changed. Reopen its settings.');
        }
        const plan = await approvePlan(await api.prepare(draft));
        updated = await api.save(plan.id, true);
      }
      return row(updated);
    },
    async remove({ id, expectedRevision }) {
      await api.removeGeneric(id, expectedRevision);
      return { removed: true };
    }
  };
}

module.exports = { createCustomDriverDialogAdapter, normalizeCustomDriver };
