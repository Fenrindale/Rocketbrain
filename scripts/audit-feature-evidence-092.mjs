import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = JSON.parse(fs.readFileSync(path.join(root, 'docs/feature-status.json'), 'utf8'));
const outputPath = path.join(root, 'docs/feature-evidence-crosswalk-092.json');
const currentRound = Object.entries(source).filter(([key, value]) =>
  /^desktop\d+SourceRound$/.test(key) && value?.desktopVersion === source.currentDesktopSourceCandidate?.desktopVersion)
  .sort(([left], [right]) => right.localeCompare(left))[0]?.[1];
if (!currentRound || !['sameInputPairedScreenGates', 'sameInputPairedProviderConnectionGates',
  'sameInputPairedSelectedKeymapPairs'].every(key =>
  Number.isSafeInteger(currentRound[key]) && currentRound[key] >= 0)) {
  throw Error('The current desktop round must state every paired acceptance count.');
}
if (source.total !== 216 || source.rows?.length !== 216) throw Error('The 216-row baseline changed. Recheck the census.');
const seen = new Set();
const rows = source.rows.map(row => {
  if (seen.has(row.id)) throw Error(`Duplicate feature ID: ${row.id}`);
  seen.add(row.id);
  const evidence = row.verification?.publicEvidence || [];
  if (!Array.isArray(evidence)) throw Error(`Invalid public evidence: ${row.id}`);
  const missing = evidence.filter(file => !fs.existsSync(path.join(root, file)));
  const sourceFiles = evidence.filter(file => /^(src|desktop|runtime|scripts|media)\//.test(file) || file === 'package.json');
  const testFiles = evidence.filter(file => file.startsWith('test/'));
  const historicalState = row.verification?.state || 'unrecorded';
  const installedVersion = /^v(\d+\.\d+(?:\.\d+)?)-installed-coverage$/.exec(historicalState)?.[1];
  const inheritedContainerVersion = row.verification?.scopeProvenance?.inheritedContainerVersion;
  if (installedVersion && inheritedContainerVersion &&
      inheritedContainerVersion !== (installedVersion.split('.').length === 2 ? `${installedVersion}.0` : installedVersion)) {
    throw Error(`Historical installed version conflict: ${row.id}`);
  }
  const flags = [];
  if (row.status === 'implemented' && row.delivery === 'none') flags.push('implemented-with-delivery-none');
  if (!sourceFiles.length) flags.push('no-direct-source-file-cited');
  if (!testFiles.length) flags.push('no-direct-test-file-cited');
  if (missing.length) flags.push('missing-public-evidence-path');
  return {
    id: row.id,
    declaredStatus: row.status,
    declaredDelivery: row.delivery,
    source: { citedFiles: sourceFiles, pathPresenceOnly: true },
    tests: { citedFiles: testFiles, pathPresenceOnly: true },
    installed: { historicalVerificationState: historicalState,
      currentPairedOriginalAndDesktopOutcome: 'unverified' },
    originalProductParityVerified: row.verification?.originalProductParityVerified === true,
    ...(flags.length && { reviewFlags: flags }),
    ...(missing.length && { missingEvidencePaths: missing })
  };
});
const count = flag => rows.filter(row => row.reviewFlags?.includes(flag)).length;
const report = {
  asOf: '2026-12-06',
  sourceDesktopCandidate: source.currentDesktopSourceCandidate?.desktopVersion || 'unrecorded',
  method: 'Check every cited public evidence path and classify paths, not behavior. Historical installed states do not establish current same-input parity.',
  summary: {
    rows: rows.length,
    declaredImplemented: rows.filter(row => row.declaredStatus === 'implemented').length,
    declaredPartial: rows.filter(row => row.declaredStatus === 'partial').length,
    declaredNotImplemented: rows.filter(row => row.declaredStatus === 'not-implemented').length,
    declaredHostProvided: rows.filter(row => row.declaredStatus === 'host-provided').length,
    implementedWithDeliveryNone: count('implemented-with-delivery-none'),
    noDirectSourceFileCited: count('no-direct-source-file-cited'),
    noDirectTestFileCited: count('no-direct-test-file-cited'),
    missingPublicEvidencePaths: count('missing-public-evidence-path'),
    historicalInstalledStateRows: rows.filter(row => /installed/i.test(row.installed.historicalVerificationState)).length,
    originalProductParityVerifiedRows: rows.filter(row => row.originalProductParityVerified).length,
    currentPairedScreenGates: currentRound?.sameInputPairedScreenGates ?? null,
    currentPairedProviderGates: currentRound?.sameInputPairedProviderConnectionGates ?? null,
    currentPairedSelectedKeymapPairs: currentRound?.sameInputPairedSelectedKeymapPairs ?? null
  },
  rows
};
const bytes = JSON.stringify(report, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (!fs.existsSync(outputPath) || fs.readFileSync(outputPath, 'utf8') !== bytes) {
    throw Error('The feature evidence crosswalk is stale. Regenerate it.');
  }
} else fs.writeFileSync(outputPath, bytes);
console.log(JSON.stringify(report.summary));
