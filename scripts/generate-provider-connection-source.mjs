import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const proposalFile = 'docs/datagrip-provider-specific-census-proposal-20261203.md';
const inventoryFile = 'docs/datagrip-functional-inventory-20261202.json';
const outputFile = 'docs/datagrip-provider-connection-contracts-20261203.json';
const proposal = fs.readFileSync(path.join(root, proposalFile), 'utf8');
const inventory = JSON.parse(fs.readFileSync(path.join(root, inventoryFile), 'utf8'));
const articleById = new Map([...proposal.matchAll(/^\| (\d{3}) \| ([^|]+) \| \[(?:전용|Basic)\]\((https:\/\/www\.jetbrains\.com\/help\/datagrip\/2026\.3\/[^)]+)\) \|$/gm)]
  .map((match) => [Number(match[1]), { provider: match[2].trim(), officialUrl: match[3] }]));
if (articleById.size !== 51 || inventory.vendorCoverage.length !== 51) {
  throw new Error('The proposal and provider inventory must identify exactly 51 providers.');
}

const p0 = new Set([18, 19, 20, 22, 23, 24, 27]);
const p1 = new Set([1, 2, 3, 5, 7, 11, 13, 15, 16, 21, 25, 26, 30, 34, 38, 50]);
const commonUrl = 'https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html';
const basicUrl = 'https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html';
const article = (slug) => `https://www.jetbrains.com/help/datagrip/2026.3/${slug}.html`;
// Branch names below are only the provider-specific cases already named in the
// official-document proposal. An omitted branch is unknown, not unsupported.
const documentedVariants = {
  1: ['mongodb-compatible', 'retrywrites-disabled'],
  2: ['aws-profile', 'local-endpoint'],
  3: ['aws-authentication'],
  4: ['no-auth', 'keyspace'],
  5: ['embedded', 'server'],
  7: ['entra-interactive', 'entra-integrated'],
  10: ['default-bucket'],
  11: ['file', 'in-memory'],
  13: ['service-account', 'browser-account', 'application-default-credentials', 'access-refresh-token'],
  15: ['remote', 'in-memory', 'embedded'],
  16: ['local', 'remote'],
  18: ['tcp', 'unix-socket', 'url-only'],
  19: ['domain-credentials', 'kerberos'],
  20: ['local-instance', 'windows-credentials'],
  21: ['scram', 'aws-iam', 'x509', 'kerberos', 'ldap', 'oidc', 'srv', 'replica-set'],
  22: ['tcp', 'unix-socket', 'windows-named-pipe', 'url-only'],
  23: ['sid', 'service-name', 'tns', 'long', 'url-only'],
  24: ['default', 'url-only'],
  25: ['standalone', 'cluster-url'],
  26: ['user-password', 'authenticator', 'external-browser-sso', 'key-pair'],
  27: ['file'],
};
const variantAdditionalUrls = {
  2: [article('clouds')],
  3: [article('clouds')],
  13: [article('connect-to-bigquery')],
  22: [article('how-to-connect-to-mysql-with-named-pipes')],
  26: [article('create-snowflake-data-source-with-key-pair-authentication')],
};

function gatesFor(provider, basic) {
  return {
    entryPoint: {
      requirement: basic
        ? `Open ${provider} from Other or Drivers and record the exact File, Database Explorer and central-dialog entry route.`
        : `Open ${provider} from its provider entry and record the exact File, Database Explorer and central-dialog entry route.`,
      documentationState: basic ? 'generic-basic-entry-only' : 'provider-article-entry-only',
    },
    enabledConditions: {
      requirement: `Record ${provider}-specific driver, server, account, file, plugin, OS and permission prerequisites and the enabled or disabled controls for each tested state.`,
      documentationState: 'provider-specific-conditions-pending',
    },
    dialogOrPopup: {
      requirement: `Record which Driver, Connection type, Authentication, General, Options, SSH/SSL, Schemas and Advanced controls ${provider} actually offers or omits, plus default values, conditional fields and child dialogs.`,
      documentationState: 'full-provider-field-layout-pending',
    },
    inputAndCancel: {
      requirement: `Compare the ${provider} field or URL modes, credentials, driver acquisition and Test, Apply, OK, Cancel and Escape where offered, including edited drafts and interruption points.`,
      documentationState: 'provider-specific-input-outcomes-pending',
    },
    errorOutcome: {
      requirement: `Compare applicable ${provider} driver, URL, authentication, TLS/SSH, permission and unreachable-server errors, their displayed details and retained draft or saved state; mark absent conditions explicitly.`,
      documentationState: 'provider-specific-error-outcomes-pending',
    },
    successOutcome: {
      requirement: `Confirm ${provider} Test and saved connection results, Database Explorer node, selected scope or schema and default console where supported on a permitted disposable fixture.`,
      documentationState: 'provider-specific-live-success-pending',
    },
    restartOrPersistence: {
      requirement: `Reopen ${provider} after restart and compare project/global scope, selected driver and schema, credential policy, reconnection and discarded drafts.`,
      documentationState: 'provider-specific-persistence-pending',
    },
  };
}

const contracts = inventory.vendorCoverage.map((vendor, index) => {
  const number = index + 1;
  const proposed = articleById.get(number);
  if (proposed?.provider !== vendor.name) {
    throw new Error(`Provider ${number} differs between the proposal and official inventory.`);
  }
  const basic = vendor.supportTier === 'basic';
  if (!['basic', 'complete'].includes(vendor.supportTier)
    || basic !== (proposed.officialUrl === basicUrl)) {
    throw new Error(`Provider ${number} has an inconsistent support tier or article.`);
  }
  const secondary = variantAdditionalUrls[number] ?? [];
  return {
    id: `DG-PROV-CONNECT-${String(number).padStart(3, '0')}`,
    provider: vendor.name,
    supportTier: vendor.supportTier,
    priority: p0.has(number) ? 'P0' : p1.has(number) ? 'P1' : 'P2',
    referenceArticle: proposed.officialUrl,
    additionalOfficialUrls: secondary,
    documentedVariantKeys: documentedVariants[number] ?? [],
    documentationScope: basic ? 'basic-generic-entry-only'
      : documentedVariants[number]?.length ? 'provider-article-with-selected-branch-seeds'
        : 'provider-article-entry-only',
    unresolvedProviderDetails: basic
      ? ['authentication-methods', 'jdbc-url-template', 'provider-default-fields',
        'driver-class-and-files', 'error-and-persistence-results']
      : ['complete-authentication-and-connection-branch-inventory',
        'all-default-field-values', 'driver-acquisition', 'error-and-persistence-results'],
    gates: gatesFor(vendor.name, basic),
  };
});
export const providerConnectionSource = {
  schemaVersion: 1,
  asOf: '2026-12-03',
  purpose: 'Provider-specific connection acceptance to observe; not implementation or parity.',
  proposalFile,
  inventoryFile,
  commonDialogOfficialUrl: commonUrl,
  basicSupportOfficialUrl: basicUrl,
  contracts,
};
const content = `${JSON.stringify(providerConnectionSource, null, 2)}\n`;
const target = path.join(root, outputFile);
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--check') {
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== content) {
      throw new Error(`${outputFile} is stale; run node scripts/generate-provider-connection-source.mjs`);
    }
  } else if (!process.argv[2]) {
    fs.writeFileSync(target, content);
    console.log(`Wrote ${contracts.length} provider connection acceptance sources.`);
  } else {
    throw new Error('Usage: node scripts/generate-provider-connection-source.mjs [--check]');
  }
}
