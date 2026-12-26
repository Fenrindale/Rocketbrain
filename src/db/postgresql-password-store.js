'use strict';

const { createSourcePasswordStore } = require('./source-password-store');

const scopeKey = 'rocketbrain.jdbc.postgresqlSecretScope.v1';
const savedKey = 'rocketbrain.jdbc.postgresqlSavedPasswords.v1';
const policyKey = 'rocketbrain.jdbc.postgresqlPasswordPolicies.v1';

/** The passwords of the PostgreSQL data sources, under the names that they always had. */
function createPostgreSqlPasswordStore(state, secrets, { sessionId } = {}) {
  return createSourcePasswordStore({
    label: 'PostgreSQL', secrets, sessionId, limit: 20,
    load: () => ({ scope: state.get(scopeKey), saved: state.get(savedKey), policies: state.get(policyKey, {}) }),
    async persist({ scope, saved, policies }) {
      await state.update(scopeKey, scope);
      await state.update(savedKey, saved);
      await state.update(policyKey, policies);
    },
    secretName: (scope, id) => `rocketbrain.jdbc.postgresql.${scope}.${id}`
  });
}

module.exports = { createPostgreSqlPasswordStore };
