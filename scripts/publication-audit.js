'use strict';

// Audit exactly the selected Git snapshot. Never print a matching credential.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const mode = process.argv[2] || '--worktree';
if (process.argv.length > 3 || !['--worktree', '--staged', '--tracked'].includes(mode)) {
  console.error('Usage: node scripts/publication-audit.js [--worktree|--staged|--tracked]');
  process.exit(2);
}
const top = new Set([
  '.gitignore', '.gitattributes', '.vscodeignore', 'README.md', 'NOTICE.txt',
  'THIRD-PARTY-LICENSES.txt', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml',
  '.vscode/launch.json', '.vscode/tasks.json', 'architecture/product-policy.json',
]);
const reviewedGradleJars = new Map([
  ['test/fixtures/gradle-offline-mirror/junit/junit/4.13.2/junit-4.13.2.jar',
    '8e495b634469d64fb8acfa3495a065cbacc8a0fff55ce1e31007be4c16dc57d3'],
  ['test/fixtures/gradle-offline-mirror/org/hamcrest/hamcrest-core/1.3/hamcrest-core-1.3.jar',
    '66fdef91e9739348df7a096aa384a5685f4e875584cce89386a7a47251c4d8e9'],
]);
// The editor font of the desktop app (desktop/bundled-font.cjs).
const reviewedFonts = new Map([
  ['desktop/fonts/JetBrainsMono-Regular.woff2', 'a9cb1cd82332b23a47e3a1239d25d13c86d16c4220695e34b243effa999f45f2'],
  ['desktop/fonts/JetBrainsMono-Bold.woff2', 'c503cc5ec5f8b2c7666b7ecda1adf44bd45f2e6579b2eba0fc292150416588a2'],
  ['desktop/fonts/JetBrainsMono-Italic.woff2', 'cb6a1b246318ed3885d7dffa14a2609297fe80e9b8e500bea33b52fa312a36a4'],
  ['desktop/fonts/JetBrainsMono-BoldItalic.woff2', '3a013466c0eee979fb9d42c2d7a8887cd3645dc8b897cfc5b71781cf982efc5a'],
]);
function publicPath(name) {
  if (!name || name.includes('\\') || name.startsWith('/') || name.split('/').includes('..')) return false;
  if (/(?:^|\/)(?:node_modules|dist|target|build|bin|\.gradle|\.idea|\.settings|\.git)(?:\/|$)/i.test(name)) return false;
  if (/(?:^|\/)(?:\.env(?:\..*)?|\.classpath|\.project|application-local\.[^/]+|connection[^/]*\.local\.json)$/i.test(name)) return false;
  if (top.has(name) || reviewedFonts.has(name)) return true;
  if (name === 'media/jdbc.tmLanguage.json' || name === 'media/scala.tmLanguage.json' || name === 'media/jpql.tmLanguage.json' ||
      name === 'media/java-regex.tmLanguage.json') return true;
  // The colors of .http files and the example requests that come with them.
  if (/^media\/(?:http(?:-answer-(?:html|json|xml))?\.tmLanguage\.json|http-language-configuration\.json|http-examples\/[a-z-]+\.http|http-examples\/(?:guest|http-client\.env)\.json)$/u.test(name)) return true;
  if (name === 'test/fixtures/java/scala-sbt/build.sbt') return true;
  if (name === 'test/fixtures/code-oss-click-link-gesture.ts' || name === 'test/fixtures/code-oss-keybinding-labels.ts') return true;
  if (reviewedGradleJars.has(name) ||
      /^test\/fixtures\/gradle-offline-mirror\/(?:junit\/junit\/4\.13\.2\/junit-4\.13\.2\.pom|org\/hamcrest\/hamcrest-core\/1\.3\/hamcrest-core-1\.3\.pom|org\/hamcrest\/hamcrest-parent\/1\.3\/hamcrest-parent-1\.3\.pom)$/u.test(name)) return true;
  if (name === 'test/fixtures/android-debug/build-apk.sh') return true;
  if (/^test\/fixtures\/kotlin-ios-debug\/(?:build-app\.sh|main\.m|(?:Info|Debug)\.plist)$/.test(name)) return true;
  if (name === 'test/fixtures/kotlin-ios-debug/Fixture.xcodeproj/project.pbxproj') return true;
  if (/^test\/fixtures\/java\/scala-sbt\/(?:app\/src\/(?:main|test)|core\/src\/main)\/scala\/scalafixture\/(?:Application|ApplicationSuite|Message)\.scala$/.test(name)) return true;
  if (name.includes('/.vscode/')) return false;
  if (/^src\/.+\.(?:js|cjs|json|css)$/.test(name)) return true;
  if (/^runtime\/.+\.java$/.test(name)) return true;
  if (name === 'runtime/jupyter/notebook_bridge.py') return true;
  if (name === 'runtime/python/source_inspector.py') return true;
  if (name === 'runtime/ios-debug/simulator_lldb.py') return true;
  if (name === 'test/fixtures/acp-peer.mjs') return true;
  if (name === 'test/capture-exact-observation-state.test.mjs' ||
      name === 'test/control-hover-watchdog.test.mjs' ||
      name === 'test/exact-observation-window-matcher.test.ps1' ||
      name === 'test/invoke-exact-window-input.test.mjs' ||
      name === 'test/list-exact-app-windows.test.mjs' ||
      name === 'test/pair-installed-observations.test.mjs' ||
      name === 'test/verify-prior-control-hover.test.mjs' ||
      name === 'test/verify-prior-control-hover.test.ps1') return true;
  if (name === 'test/helpers/desktop-java-import-uia.ps1') return true;
  if (name === 'test/helpers/desktop-native-key.ps1' || name === 'test/helpers/desktop-native-windows.ps1' ||
    name === 'test/helpers/desktop-profile-processes.ps1') return true;
  if (name === 'test/fixtures/sftp-asyncssh-fixture.py') return true;
  if (name === 'test/fixtures/ftps-pyftpdlib-fixture.py') return true;
  if (name === 'test/fixtures/webdav-wsgidav-fixture.py') return true;
  if (name === 'test/fixtures/refactoring-v24-package/src/main/resources/fixture/packagev24/payload/nested/rows.csv') return true;
  if (/^test\/fixtures\/javafx-app\/src\/main\/resources\/views\/(?:panel|extra)\.fxml$/.test(name)) return true;
  if (/^test\/fixtures\/javafx-preview\/src\/main\/resources\/(?:shared\/inset|views\/inventory)\.fxml$/.test(name)) return true;
  if (name === 'test/fixtures/java/quarkus/src/main/resources/templates/greeting.html') return true;
  if (name === 'test/fixtures/java/jakarta-war/src/main/webapp/page.jsp') return true;
  if (/^test\/fixtures\/vue-workbench\/(?:index\.html|vite\.config\.mjs|src\/(?:App\.vue|CountBadge\.vue|main\.ts))$/.test(name)) return true;
  if (/^test\/fixtures\/angular-workbench\/src\/dashboard\.component\.(?:ts|html)$/.test(name)) return true;
  if (/^test\/fixtures\/java\/groovy-spock\/(?:scripts|src\/(?:main|test)\/groovy\/groovyfixture)\/[A-Za-z]+\.groovy$/.test(name)) return true;
  if (/^test\/.+\.(?:js|cjs|java|kt|json|xml|properties|sql|gradle|txt|css|ya?ml)$/.test(name)) return true;
  if (/^test\/fixtures\/[^\0]+\/src\/(?:main|test)\/resources\/META-INF\/services\/[A-Za-z_$][\w.$]*$/.test(name)) return true;
  if (name === 'scripts/verify-oracle-probe.sh') return true;
  if (name === 'scripts/build-datagrip-provider-depth-recheck-135.mjs' ||
      name === 'scripts/build-datagrip-orphan-control-ledger-131.mjs' ||
      name === 'scripts/build-idea-priority-control-acceptance-132.mjs' ||
      name === 'scripts/build-idea-p1-traceability-gaps-131.mjs' ||
      name === 'scripts/reconcile-p0-source-130.mjs' ||
      name === 'scripts/check-datagrip-popup-screen-candidates-111.mjs' ||
      name === 'scripts/audit-desktop-feature-status-099.mjs' ||
      name === 'scripts/build-datagrip-official-topic-overlay-105.mjs' ||
      name === 'scripts/build-datagrip-screen-flow-dedupe-105.mjs' ||
      name === 'scripts/build-datagrip-requirement-links-106.mjs' ||
      name === 'scripts/build-datagrip-requirement-links-107.mjs' ||
      name === 'scripts/build-datagrip-requirement-links-108.mjs' ||
      name === 'scripts/build-datagrip-requirement-links-109.mjs' ||
      name === 'scripts/build-datagrip-requirement-links-110.mjs' ||
      name === 'scripts/build-datagrip-requirement-links-111.mjs' ||
      name === 'scripts/build-datagrip-requirement-links-112.mjs' ||
      name === 'scripts/build-datagrip-requirement-links-113.mjs' ||
      name === 'scripts/build-datagrip-requirement-links-114.mjs' ||
      name === 'scripts/build-datagrip-requirement-links-115.mjs' ||
      name === 'scripts/build-datagrip-requirement-links-116.mjs' ||
      name === 'scripts/build-datagrip-requirement-links-117.mjs' ||
      name === 'scripts/build-datagrip-requirement-links-118.mjs' ||
      name === 'scripts/build-datagrip-requirement-links-119.mjs' ||
      name === 'scripts/datagrip-requirement-selections-111.mjs' ||
      name === 'scripts/datagrip-requirement-selections-112.mjs' ||
      name === 'scripts/datagrip-requirement-selections-113.mjs' ||
      name === 'scripts/datagrip-requirement-selections-114.mjs' ||
      name === 'scripts/datagrip-requirement-selections-115.mjs' ||
      name === 'scripts/datagrip-requirement-selections-116.mjs' ||
      name === 'scripts/datagrip-requirement-selections-117.mjs' ||
      name === 'scripts/datagrip-requirement-selections-118.mjs' ||
      name === 'scripts/datagrip-requirement-selections-119.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-106.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-107.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-108.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-109.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-110.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-111.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-112.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-113.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-114.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-115.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-116.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-117.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-118.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-119.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-120.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-121.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-122.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-123.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-124.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-125.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-126.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-127.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-128.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-129.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-130.mjs' ||
      name === 'scripts/build-idea-official-body-overlay-131.mjs' ||
      name === 'scripts/build-idea-official-body-digest-backfill-133.mjs' ||
      name === 'scripts/build-datagrip-official-body-addendum-126.mjs' ||
      name === 'scripts/build-datagrip-official-body-addendum-127.mjs' ||
      name === 'scripts/reconcile-datagrip-official-body-128.mjs' ||
      name === 'scripts/reconcile-official-candidates-132.mjs' ||
      name === 'scripts/build-idea-official-topic-census-103.mjs' ||
      name === 'scripts/build-datagrip-screen-candidates-104.mjs' ||
      name === 'scripts/check-appearance-tabs-control-ledger-099.mjs' ||
      name === 'scripts/check-data-editor-viewer-control-ledger-099.mjs' ||
      name === 'scripts/check-datagrip-ui-reference-index-099.mjs' ||
      name === 'scripts/check-idea-provisional-depth-triage-099.mjs' ||
      name === 'scripts/check-keymap-menu-control-ledger-099.mjs' ||
      name === 'scripts/audit-feature-evidence-092.mjs' ||
      name === 'scripts/build-requirements-coverage-ledger.mjs' ||
      name === 'scripts/build-requirements-successor-121.mjs' ||
      name === 'scripts/check-requirements-coverage-census.mjs' ||
      name === 'scripts/build-idea-ui-settings-controls.mjs' ||
      name === 'scripts/build-datagrip-ui-reference-controls.mjs' ||
      name === 'scripts/build-keymap-context-gap-20261203.mjs' ||
      name === 'scripts/audit-current-keymap-086.mjs' ||
      name === 'scripts/audit-installed-keymap-124.mjs' ||
      name === 'scripts/audit-data-editor-viewer-repo-124.mjs' ||
      name === 'scripts/audit-pinned-native-keybindings-121.mjs' ||
      name === 'scripts/link-ui-control-requirements.mjs' ||
      name === 'scripts/check-datagrip-provider-menu-overlay.mjs' ||
      name === 'scripts/provider-source-matrix-049.mjs' ||
      name === 'scripts/workflow-screen-traceability-050.mjs' ||
      name === 'scripts/provider-source-matrix-050.mjs' ||
      name === 'scripts/provider-source-matrix-057.mjs' ||
      name === 'scripts/provider-source-matrix-062.mjs' ||
      name === 'scripts/provider-source-matrix-063.mjs' ||
      name === 'scripts/provider-source-matrix-082.mjs' ||
      name === 'scripts/reviewed-gradle-fixture-artifacts.mjs' ||
      name === 'scripts/generate-provider-connection-source.mjs' ||
      name === 'scripts/scan-datagrip-provider-stages.mjs' ||
      name === 'scripts/check-p0-source-gap-audit.mjs' ||
      name === 'scripts/p0-source-round9-050.mjs' ||
      name === 'scripts/audit-idea-priority-residual-20261202.mjs' ||
      name === 'scripts/audit-idea-provisional-20261202.mjs' ||
      name === 'scripts/audit-idea-residual-nonui-20261202.mjs' ||
      name === 'scripts/audit-idea-unknown-20261202.mjs' ||
      name === 'scripts/augment-idea-official-gaps-20261202.mjs' ||
      name === 'scripts/augment-idea-provisional-gaps-20261202.mjs' ||
      name === 'scripts/augment-idea-view-customization-20261202.mjs' ||
      name === 'scripts/check-reference-census.mjs' ||
      name === 'scripts/build-datagrip-75-flow-map-158.mjs' ||
      name === 'scripts/build-datagrip-35-acceptance-backlog-158.mjs' ||
      name === 'scripts/build-idea-124-flow-map-151.mjs' ||
      name === 'scripts/build-idea-124-acceptance-contracts-152.mjs' ||
      name === 'scripts/check-idea-124-source-coverage-152.mjs' ||
      name === 'scripts/build-datagrip-35-source-audit-153.mjs' ||
      name === 'scripts/audit-java-definition-package.cjs' ||
      name === 'scripts/source-patch-manifest.cjs' ||
      name === 'scripts/verify-source-contributions.cjs' ||
      name === 'scripts/merge-idea-ui-reference-20261202.mjs' ||
      name === 'scripts/sanitize-idea-reference-excerpts.mjs' ||
      name === 'scripts/write-idea-official-audit-summary-20261202.mjs') return true;
  if (name === 'scripts/pair-installed-observations.mjs') return true;
  if (/^scripts\/[^/]+\.(?:js|ps1)$/.test(name) && !/^scripts\/(?:record-v|observe-reference\.)/.test(name)) return true;
  if (/^docs\/.+\.(?:md|json)$/.test(name)) return true;
  if (/^desktop\/(?:[^/]+|workbench\/[^/]+)\.(?:cjs|js|ts|json|css|patch|iss|md)$/.test(name)) return true;
  if (/^\.github\/(?:workflows\/[^/]+\.ya?ml|[^/]+\.md)$/.test(name)) return true;
  if (name === 'media/duckdb.tmLanguage.json' || name === 'media/sqlite.tmLanguage.json') return true;
  return /^(?:media\/[^/]+\.svg|themes\/[^/]+\.json|third-party\/licenses\/[^/]+\.(?:txt|json))$/.test(name);
}
const rules = [
  ['github-credential', /(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{60,})/g],
  ['aws-access-key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ['private-key-material', /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/g],
  ['personal-windows-path', /[A-Za-z]:[\\/]{1,2}Users[\\/]{1,2}(?!Public(?:[\\/]|['"]|$))[^\\/\s'"<>]+/gi],
  ['personal-unix-path', /\/(?:home|Users)\/(?!runner(?:\/|['"]|$))[A-Za-z0-9_.-]+\//g],
  ['private-enterprise-host', /\baiapp\.ghe\.com\b/gi],
];
function git(args, encoding = 'utf8') {
  return execFileSync(process.env.GIT || 'git', args, { cwd: root, encoding, maxBuffer: 32 * 1024 * 1024, windowsHide: true });
}
const args = mode === '--staged'
  ? ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']
  : ['ls-files', '-z', '--cached', ...(mode === '--worktree' ? ['--others', '--exclude-standard'] : [])];
const files = [...new Set(git(args).split('\0').filter(Boolean))].sort();
if (!files.length) throw Error('No public files were selected; an empty audit is not a pass.');
const failures = [];
const entries = [];
for (const name of files) {
  if (!publicPath(name)) { failures.push({ file: name, rule: 'path-outside-public-allowlist' }); continue; }
  let bytes;
  if (mode === '--staged') {
    const info = git(['ls-files', '--stage', '--', name]).trim();
    if (!/^100644 |^100755 /.test(info)) { failures.push({ file: name, rule: 'non-regular-index-entry' }); continue; }
    bytes = git(['show', ':' + name], null);
  } else {
    const absolute = path.join(root, ...name.split('/'));
    const stat = fs.lstatSync(absolute);
    if (!stat.isFile() || stat.isSymbolicLink()) { failures.push({ file: name, rule: 'non-regular-file' }); continue; }
    bytes = fs.readFileSync(absolute);
  }
  // The pinned workbench contribution already used 1,046,972 bytes before the
  // recent-project UI was added. Keep its reviewed headroom narrow while the
  // larger contribution is split; every other public file retains the 1 MiB cap.
  const maximumBytes = name === 'desktop/workbench/rocketbrainTitlebar.ts' ? 1152 * 1024 : 1024 * 1024;
  if (bytes.length > maximumBytes) failures.push({ file: name,
    rule: name === 'desktop/workbench/rocketbrainTitlebar.ts' ? 'workbench-source-exceeds-1152-kib' : 'source-exceeds-one-mib' });
  if (reviewedGradleJars.has(name)) {
    const digest = crypto.createHash('sha256').update(bytes).digest('hex');
    if (digest !== reviewedGradleJars.get(name)) failures.push({ file: name, rule: 'reviewed-gradle-jar-hash' });
    entries.push({ path: name, bytes: bytes.length, sha256: digest });
    continue;
  }
  if (reviewedFonts.has(name)) {
    const digest = crypto.createHash('sha256').update(bytes).digest('hex');
    if (digest !== reviewedFonts.get(name)) failures.push({ file: name, rule: 'reviewed-font-hash' });
    entries.push({ path: name, bytes: bytes.length, sha256: digest });
    continue;
  }
  if (bytes.includes(0)) { failures.push({ file: name, rule: 'binary-content' }); continue; }
  const content = bytes.toString('utf8');
  if (!Buffer.from(content, 'utf8').equals(bytes)) failures.push({ file: name, rule: 'invalid-utf8' });
  for (const [rule, pattern] of rules) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(content))) {
      failures.push({ file: name, line: content.slice(0, match.index).split('\n').length, rule });
    }
  }
  entries.push({ path: name, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') });
}
const digest = crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex');
console.log(JSON.stringify({ mode: mode.slice(2), files: files.length, bytes: entries.reduce((sum, entry) => sum + entry.bytes, 0), contentManifestSha256: digest, failures }, null, 2));
if (failures.length) process.exitCode = 1;
