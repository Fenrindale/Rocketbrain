'use strict';

function createScopedConnectionProfiles({ project, global, activeProfile = () => null } = {}) {
  if (!project?.list || !global?.list || !project?.onDidChange || !global?.onDidChange) {
    throw Error('Project and global connection managers are required.');
  }

  function listings() {
    const local = project.list();
    const shared = global.list();
    const ids = new Set(local.map(row => row.id));
    if (shared.some(row => ids.has(row.id))) {
      throw Error('A database profile ID exists in both project and global settings. Resolve the collision before editing connections.');
    }
    return { local, shared };
  }

  function list() {
    const { local, shared } = listings();
    return [...local.map(row => ({ ...row, scope: 'project' })),
      ...shared.map(row => ({ ...row, scope: 'global' }))];
  }

  function owner(id) {
    const { local, shared } = listings();
    if (shared.some(row => row.id === id)) return global;
    if (local.some(row => row.id === id)) return project;
    return undefined;
  }

  function managerFor(request) {
    const id = typeof request === 'string' ? request : request?.id ?? request?.profile?.id;
    return owner(id) || project;
  }

  const route = method => request => managerFor(request)[method](request);
  function save(request) {
    if (!request?.duplicateSourceId) return managerFor(request).save(request);
    const { duplicateSourceId, ...input } = request;
    const sourceOwner = owner(duplicateSourceId);
    if (!sourceOwner) throw Error('The original data source no longer exists. Reopen the dialog.');
    const destinationOwner = owner(input.profile?.id);
    if (destinationOwner && destinationOwner !== sourceOwner) {
      throw Error('The duplicate data source ID belongs to a different scope. Reopen the dialog.');
    }
    return sourceOwner.save(input);
  }
  const datasetProfileSource = {
    list() {
      listings();
      return [...project.datasetProfileSource.list().map(row => ({ ...row, scope: 'project' })),
        ...global.datasetProfileSource.list().map(row => ({ ...row, scope: 'global' }))];
    },
    assertCurrent(binding) { return managerFor(binding).datasetProfileSource.assertCurrent(binding); },
    withProfile(binding, action) { return managerFor(binding).datasetProfileSource.withProfile(binding, action); }
  };

  return {
    list,
    save,
    test: route('test'),
    connect: route('connect'),
    remove: route('remove'),
    duplicate: route('duplicate'),
    schemas: route('schemas'),
    openDedicatedConsole: route('openDedicatedConsole'),
    captureSchemaComparisonOrigin: route('captureSchemaComparisonOrigin'),
    reviewTlsTrust: route('reviewTlsTrust'),
    reconnectReviewedTlsTrust: route('reconnectReviewedTlsTrust'),
    availablePassword: route('availablePassword'),
    expireSessionPassword: route('expireSessionPassword'),
    withdraw: route('withdraw'),
    disconnect() {
      const id = activeProfile()?.id;
      return (id && owner(id) || project).disconnect();
    },
    federatedSelect(request) {
      const ids = request?.sources?.map(source => source?.id);
      if (!Array.isArray(ids) || ids.length !== 2) return project.federatedSelect(request);
      const first = owner(ids[0]), second = owner(ids[1]);
      if (first && second && first !== second) {
        throw Error('A federated query across project and global profile scopes needs a separate connection review.');
      }
      return (first || second || project).federatedSelect(request);
    },
    datasetProfileSource,
    // The existing JSON profile import/export remains project scoped. A settings
    // ZIP has its own explicit global path, so it cannot change a project's scope.
    reviewProfileImport: request => project.reviewProfileImport(request),
    importProfiles: (request, options) => project.importProfiles(request, options),
    exportProfiles: () => project.exportProfiles(),
    reviewGlobalProfileImport: request => global.reviewProfileImport(request),
    importGlobalProfiles: (request, options) => global.importProfiles(request, options),
    exportGlobalProfiles: () => global.exportProfiles(),
    onDidChange(listener) {
      const local = project.onDidChange(listener), shared = global.onDidChange(listener);
      return { dispose() { local.dispose(); shared.dispose(); } };
    },
    async dispose() { await Promise.all([project.dispose(), global.dispose()]); }
  };
}

module.exports = { createScopedConnectionProfiles };
