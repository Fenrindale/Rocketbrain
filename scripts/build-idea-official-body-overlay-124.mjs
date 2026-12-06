import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "agents-in-ide",
    "group": "agent-ui",
    "ids": [
      "IDEA-116",
      "IDEA-115"
    ],
    "entry": "Enable Air plugin; main toolbar agent widget or View > Tool Windows > Agent Sessions.",
    "interaction": "Choose agent/preset, start a session, attach project context and review proposed diffs.",
    "result": "Agent session appears in tool window and changes enter IDE review flow.",
    "next": "Compare toolbar widget, dropdown, New Session, session list and diff controls.",
    "bytes": 12039,
    "sha": "38d5a6e4933e7965a2d8d591353b1f65f40d40900fe6782f407e2529b582205b"
  },
  {
    "slug": "ai-assistant-in-jetbrains-ides",
    "group": "ai-status",
    "ids": [
      "IDEA-115",
      "IDEA-114"
    ],
    "entry": "Open AI Assistant feature entry and check plugin/subscription.",
    "interaction": "Follow the plugin availability and supported AI workflow references.",
    "result": "Current page is an overview, not a full same-input operation.",
    "next": "Compare actual AI Assistant toolbar/tool-window entry separately.",
    "bytes": 2483,
    "sha": "674c048a5cfb3c379bcdcc8334fe066b46ec774a227d0948a8e7419dc666548f"
  },
  {
    "slug": "ai",
    "group": "ai-overview",
    "ids": [
      "IDEA-115",
      "IDEA-116"
    ],
    "entry": "Open AI help index.",
    "interaction": "Choose agent debugging or external client connection linked procedure.",
    "result": "Index provides navigation, without a unique action of its own.",
    "next": "Verify concrete linked entry points before parity claim.",
    "bytes": 900,
    "sha": "0546a0ff8c732e08e8d43c84df72069fefc722be197a9dfbb88f2b70fd2f849c"
  },
  {
    "slug": "air-quickstart-guide",
    "group": "agent-setup",
    "ids": [
      "IDEA-116",
      "IDEA-115"
    ],
    "candidate": {
      "id": "IDEA-CAND-124-001",
      "title": "Agent provider authorization and first-session wizard"
    },
    "entry": "Settings > Plugins > Air, then main-toolbar New Session.",
    "interaction": "Open project, choose/authorize agent provider, configure session, attach files/commits/skills and send prompt.",
    "result": "Agent task runs; review/accept changes in session UI.",
    "next": "Compare first-run provider sign-in, session composer, attach menu and change review.",
    "bytes": 11235,
    "sha": "74566fc4e03aaad95eca86fc99af1d2f5387c12c060c0c1a0fa8d1ada7715ae4"
  },
  {
    "slug": "connect-to-registries",
    "group": "container-registry",
    "ids": [
      "IDEA-099"
    ],
    "entry": "Settings > Build, Execution, Deployment > Docker > Docker Registry.",
    "interaction": "Add Docker V2 registry and Google Artifact Registry credentials/settings.",
    "result": "Private container registry becomes available to Docker integration.",
    "next": "Compare Add dialog, credential fields and registry listing.",
    "bytes": 2198,
    "sha": "f45efaeeff229c10c895c257767d290b3f7c66a9811b7d862a87ffc83cdf0cf8"
  },
  {
    "slug": "cpu-and-allocation-profiling-basic-concepts",
    "group": "profiler-overview",
    "ids": [
      "IDEA-087"
    ],
    "entry": "Open profiler from supported Run/Profile action.",
    "interaction": "Choose CPU or allocation profiling and inspect recorded call/allocation data.",
    "result": "Profiler trace can identify execution and memory hotspots.",
    "next": "Compare Profile action, recording controls and result view; this page is conceptual.",
    "bytes": 4575,
    "sha": "0251f13b9c2906ac6c32a1bdf6ae46a031e17d18311fd44dbe4d1fcd2aea4fd9"
  },
  {
    "slug": "directories-used-by-the-ide-to-store-settings-caches-plugins-and-logs",
    "group": "ide-files",
    "ids": [
      "IDEA-001",
      "IDEA-114"
    ],
    "entry": "Help > Diagnostic Tools > Special Files and Folders.",
    "interaction": "Inspect config/system/plugins/log paths, use context action to reveal or change directory, clean old versions.",
    "result": "IDE storage location is shown or adjusted.",
    "next": "Compare dialog/list, context actions, path and restart behavior.",
    "bytes": 8504,
    "sha": "ddbfe135a20a6241df2175836a6bb3476ab9723e46d1284badefeb1f394af7db"
  },
  {
    "slug": "discover-intellij-idea",
    "group": "ide-overview",
    "ids": [
      "IDEA-001",
      "IDEA-002",
      "IDEA-003"
    ],
    "entry": "Open IDEA overview; use Double Shift, File Structure and Recent Locations in editor.",
    "interaction": "Navigate project symbols/actions and recent code snippets through documented popups.",
    "result": "Chosen declaration/file/action opens in appropriate context.",
    "next": "Compare overview key entry points and popup list/result; avoid claiming all overview features.",
    "bytes": 22729,
    "sha": "b95ff773acf08ee85bd328177369639694e2b001b5a7bbec2a3933a9f738c3ce"
  },
  {
    "slug": "faq-about-dev-containers",
    "group": "devcontainer-conditions",
    "ids": [
      "IDEA-098"
    ],
    "entry": "Open Dev Container FAQ for build and SSH branches.",
    "interaction": "Inspect logs, Docker volume/SSH clone behavior and local-vs-remote build constraints.",
    "result": "FAQ documents troubleshooting conditions, not a single new UI flow.",
    "next": "Compare error branch and log controls only when reproduced.",
    "bytes": 3902,
    "sha": "3c39296488130e84a88055b7ea49e9ac1166ffda502242ff0af4ad0abc242f4f"
  },
  {
    "slug": "faq-about-remote-development",
    "group": "remote-conditions",
    "ids": [
      "IDEA-096",
      "IDEA-097"
    ],
    "entry": "Open Remote Development FAQ.",
    "interaction": "Review Gateway/back-end, plugins, keymap, license, latency and connection conditions.",
    "result": "FAQ constrains expectations but does not prove an installed workflow.",
    "next": "Use concrete remote wizard pages for UI verification.",
    "bytes": 7607,
    "sha": "8f448e60e74e35d272005cf26eba3962c903e9dc5690563a5e6fad47744e6fd4"
  },
  {
    "slug": "forward-credentials",
    "group": "devcontainer-ssh",
    "ids": [
      "IDEA-098",
      "IDEA-096"
    ],
    "entry": "Start a remote Dev Container from a Git repository requiring SSH access.",
    "interaction": "Create/forward SSH keys into container during preparation, then Continue.",
    "result": "Container can clone private source using forwarded credentials.",
    "next": "Compare credential prompt, key forwarding state, clone result and Continue action.",
    "bytes": 2462,
    "sha": "9edd5e55662676464fa42adb45d5a1ea39fad31bc6c06b5c1db8767f77fc29cf"
  },
  {
    "slug": "fully-offline-mode",
    "group": "remote-offline",
    "ids": [
      "IDEA-096",
      "IDEA-112"
    ],
    "entry": "Prepare remote development in an air-gapped network.",
    "interaction": "Stage backend/client installers and configure version management without online download.",
    "result": "Gateway/Client connects to prepared backend without Internet.",
    "next": "Compare installer upload, version picker and failure/retry under offline mode.",
    "bytes": 7079,
    "sha": "56a89ad3c2ed322850936c0ae7e021f9e2f1fbe3627ce3f15f658e59d6615772"
  },
  {
    "slug": "getting-started-with-dev-containers",
    "group": "devcontainer-wizard",
    "ids": [
      "IDEA-098",
      "IDEA-118"
    ],
    "entry": "Project context menu > New > Dev Container Config, then open devcontainer.json.",
    "interaction": "Use gutter Create Dev Container and Mount Sources; select backend version and trust project.",
    "result": "Container builds and JetBrains Client opens project.",
    "next": "Compare config template, gutter popup, backend picker, trust dialog and opened client.",
    "bytes": 7431,
    "sha": "53c9b0fcd4ef51ed17206d7213ab050b166704907ab2ec8b2808503d30f1d552"
  },
  {
    "slug": "http-client-crypto-api-reference",
    "group": "http-client-script",
    "ids": [
      "IDEA-102"
    ],
    "entry": "Open HTTP Client pre/post request script in .http file.",
    "interaction": "Use hash, HMAC, RSA, ECDSA and JWT signing APIs with request values.",
    "result": "Script computes signatures/tokens for request authentication or validation.",
    "next": "Compare API completion, encoded output and request header/body.",
    "bytes": 16162,
    "sha": "5fec5d65c65d4fc59564dc6a716770b57938175479c834e32ed4051a25ff3d97"
  },
  {
    "slug": "http-response-handling-api-reference",
    "group": "http-client-script",
    "ids": [
      "IDEA-102"
    ],
    "entry": "Open HTTP Response handling API reference from .http script.",
    "interaction": "Follow API reference link; this page is short redirect/index.",
    "result": "No distinct script action is established by this page alone.",
    "next": "Compare the linked concrete examples and runtime behavior.",
    "bytes": 803,
    "sha": "f70f83ac84c01171a61aaed8e59910d260889c9447e4e911c201790d0e6d508d"
  },
  {
    "slug": "http-response-handling-examples",
    "group": "http-client-script",
    "ids": [
      "IDEA-102"
    ],
    "entry": "Add a response handler to an .http request.",
    "interaction": "Assert status/headers/body, store cookie/global values, process event stream or XML DOM.",
    "result": "HTTP test reports pass/fail and later requests can reuse stored values.",
    "next": "Compare handler edit, run output, assertion error and persisted variable.",
    "bytes": 9376,
    "sha": "6c148a3b627e77bc0ba92d3e4449dc2747c5b0f0fafc9f167a6ea8ebf025a9f4"
  },
  {
    "slug": "increasing-memory-heap",
    "group": "ide-memory",
    "ids": [
      "IDEA-001"
    ],
    "entry": "Help > Change Memory Settings.",
    "interaction": "Enter heap size, Save and Restart; optionally enable memory indicator.",
    "result": "IDE restarts with changed maximum heap and optional status indicator.",
    "next": "Compare dialog, allowed range, restart prompt and memory indicator.",
    "bytes": 3401,
    "sha": "49a69b94db67351a394d059a6199c50a904cb461f5119a3634530e98067bd63e"
  },
  {
    "slug": "installation-guide",
    "group": "app-install",
    "ids": [
      "IDEA-001"
    ],
    "entry": "Launch Toolbox or standalone Windows installer.",
    "interaction": "Choose install directory and Windows integration options including Open Folder as Project and file associations.",
    "result": "IDE is installed and OS context/file associations appear.",
    "next": "Compare installer screens and first launch; separate from in-app parity.",
    "bytes": 16641,
    "sha": "141424053ebeae1d43015fc93cb81a8715b97cde6652d85f034c22b1b18f3e52"
  },
  {
    "slug": "intellij-idea-single-distribution",
    "group": "product-edition",
    "ids": [
      "IDEA-001",
      "IDEA-114"
    ],
    "entry": "Open unified-product onboarding/license view.",
    "interaction": "Choose free or Ultimate subscription/trial branch.",
    "result": "Available feature set changes by entitlement.",
    "next": "Compare edition/trial prompt and action availability; do not equate license with UI behavior.",
    "bytes": 3602,
    "sha": "fe706068fced6ee548ab6b59cc385faeb3694b24532d9486fd705a01de4639f5"
  },
  {
    "slug": "jetbrains-gateway",
    "group": "remote-launcher",
    "ids": [
      "IDEA-096",
      "IDEA-114"
    ],
    "entry": "Welcome > Remote Development or File > Remote Development; enable Gateway plugin if needed.",
    "interaction": "Select connection type or install standalone Gateway via Toolbox/manual package.",
    "result": "Gateway wizard opens for remote project connection.",
    "next": "Compare Welcome/File entry, plugin gate and connection-type chooser.",
    "bytes": 3521,
    "sha": "15783b9905a58d27c0aa81b35d9cbb6def39ca202d735442d8fe912f24720e42"
  },
  {
    "slug": "jetbrainsd",
    "group": "remote-daemon",
    "ids": [
      "IDEA-096"
    ],
    "entry": "Inspect JetBrainsd service location for remote development.",
    "interaction": "Use documented OS path/check procedure; page does not define a new editor UI flow.",
    "result": "Daemon component can be located for diagnostics.",
    "next": "Verify daemon path/service state separately from installed UI parity.",
    "bytes": 1996,
    "sha": "5f36623d000e67706b90314addcb4075d5d04f984e4b13fb984d09a0ad2f6cc4"
  },
  {
    "slug": "migrate-from-cursor",
    "group": "migration-onboarding",
    "ids": [
      "IDEA-112",
      "IDEA-113"
    ],
    "candidate": {
      "id": "IDEA-CAND-124-002",
      "title": "Import settings from Cursor/Grok Build on first run"
    },
    "entry": "First-run Import Settings > Grok Build (earlier label Cursor).",
    "interaction": "Select UI theme, keymap, extensions/settings, then open/create project and learn workflow replacements.",
    "result": "Selected settings are imported into IDEA.",
    "next": "Compare first-run migration picker, field checkboxes, keymap/theme result and project opening.",
    "bytes": 14417,
    "sha": "f2f54637be87d78de4fe41092637a495d6187be056fe32d6cab2525eb592efa9"
  },
  {
    "slug": "migrate-from-windsurf",
    "group": "migration-onboarding",
    "ids": [
      "IDEA-112",
      "IDEA-113"
    ],
    "entry": "First-run Import Settings > Windsurf.",
    "interaction": "Select UI theme, keymap, extensions/settings; open/create project and map common workflows.",
    "result": "Selected Windsurf settings are imported into IDEA.",
    "next": "Compare first-run picker, imported options and resulting theme/keymap.",
    "bytes": 14404,
    "sha": "781b257d490993ccabaf5f13130d6d3ebb7890346531260a447ee52a7b3648e9"
  },
  {
    "slug": "migrate",
    "group": "java-migration-refactor",
    "ids": [
      "IDEA-033",
      "IDEA-071"
    ],
    "candidate": {
      "id": "IDEA-CAND-124-003",
      "title": "Package/class migration map creation and scoped refactoring"
    },
    "entry": "Refactor > Migrate Packages and Classes.",
    "interaction": "Choose scope and migration map, run; create/edit map of old/new package or class names and share it.",
    "result": "References are rewritten across selected project files.",
    "next": "Compare map editor, scope dialog, preview/conflicts and resulting references.",
    "bytes": 2637,
    "sha": "be5f468ff763427bd777b04f63f87ce3cdae89a6ae49015c0a58d0c563c57132"
  },
  {
    "slug": "oauth-2-0-authorization",
    "group": "http-oauth",
    "ids": [
      "IDEA-102"
    ],
    "entry": "In .http file Run with environment > Add > Auth Configuration.",
    "interaction": "Choose grant type/parameters, insert {{$auth.token()}} template, acquire/refresh token, handle private variables and browser cookies.",
    "result": "HTTP request receives OAuth token from selected auth configuration.",
    "next": "Compare Add Auth dialog, grant-specific fields, gutter token action and request result.",
    "bytes": 16005,
    "sha": "66d9834e7048e7ad779fb51cbfa070f1f3056b77785a95d3634360f53ad13058"
  },
  {
    "slug": "open-telemetry-tracing-and-metrics",
    "group": "diagnostics-telemetry",
    "ids": [
      "IDEA-096",
      "IDEA-087"
    ],
    "entry": "Configure IDE/remote development OpenTelemetry tracing.",
    "interaction": "Set span/metric flags and collect connection diagnostics.",
    "result": "Diagnostic spans/metrics are produced for remote session troubleshooting.",
    "next": "Compare settings/flags and generated trace, not a normal project UI control.",
    "bytes": 7268,
    "sha": "7c4a98bb88b3c29ae21552f437be1a09242e233502cc8cf94ed87c4078a89b7a"
  },
  {
    "slug": "openapi",
    "group": "openapi-editor",
    "ids": [
      "IDEA-103",
      "IDEA-065"
    ],
    "entry": "Project New > OpenAPI Specification or generate from URL mappings.",
    "interaction": "Choose version/format, edit references with Ctrl+click, split Swagger/Redoc preview, add remote spec, compare specs or generate code.",
    "result": "Specification, preview and generated client/server code synchronize.",
    "next": "Compare New dialog, editor preview controls, reference navigation, compare and codegen dialogs.",
    "bytes": 15036,
    "sha": "63b81edbd1f1d20f43af787655e5e92e3ff7641c9adaf71903dd37a9f5b15b7e"
  },
  {
    "slug": "podman-integration",
    "group": "devcontainer-podman",
    "ids": [
      "IDEA-098",
      "IDEA-099"
    ],
    "entry": "Settings > Build, Execution, Deployment > Docker; add Podman configuration.",
    "interaction": "Welcome > Remote Development > Create Dev Container; choose Podman and project.",
    "result": "Dev Container is built through Podman connection.",
    "next": "Compare Docker/Podman config, Welcome wizard and build result.",
    "bytes": 1473,
    "sha": "4354d562518f080d02988331192cdba001230b2682526656e6c79678c30375ce"
  },
  {
    "slug": "prerequisites-for-dev-containers",
    "group": "devcontainer-conditions",
    "ids": [
      "IDEA-098"
    ],
    "entry": "Open local/remote Dev Container prerequisites.",
    "interaction": "Check Docker/WSL/SSH requirements before Create Dev Container.",
    "result": "Supported prerequisites permit build; unmet condition blocks or warns.",
    "next": "Compare required fields and failure messages in actual wizard.",
    "bytes": 3452,
    "sha": "76b3040b67f0ee63d191467894731260211611a51896856d1f38034fbf12dbc7"
  },
  {
    "slug": "prerequisites",
    "group": "remote-conditions",
    "ids": [
      "IDEA-096"
    ],
    "entry": "Open remote development system requirements.",
    "interaction": "Check server CPU/RAM/OS and unsupported platform constraints.",
    "result": "Only supported backend machines can host remote IDE.",
    "next": "Compare hardware/OS message during connection failure.",
    "bytes": 2116,
    "sha": "5af2a9d29bdf3d4920eb1305ad54cbcc9ba1d07870c9aaae204fd3372c908389"
  },
  {
    "slug": "recent-dev-containers",
    "group": "devcontainer-home",
    "ids": [
      "IDEA-098"
    ],
    "entry": "Welcome > Remote Development > Dev Containers tab.",
    "interaction": "Inspect recent projects; close project while keeping or stopping container.",
    "result": "Recent container persists or stops according to selected close branch.",
    "next": "Compare tab, recent card actions and close prompt.",
    "bytes": 805,
    "sha": "749a6b760bd95f915db3a15b0d2c3dd521c9e8eb81602820efa0ed96de982749"
  },
  {
    "slug": "remote-development-a",
    "group": "gateway-ssh",
    "ids": [
      "IDEA-096",
      "IDEA-073"
    ],
    "entry": "Launch Gateway > SSH connection wizard.",
    "interaction": "Choose SSH config/auth, Test Connection, backend version/project, Download IDE and Connect; later stop/update/uninstall backend.",
    "result": "Remote IDE opens in JetBrains Client; recent project/backend controls appear.",
    "next": "Compare wizard steps, auth branch, Test Connection, project picker and recent actions.",
    "bytes": 29182,
    "sha": "6c6ac4b61e2c2c90faa910f826619675fd0700e90ec278c111565c283767570e"
  },
  {
    "slug": "remote-development-starting-page",
    "group": "remote-entry",
    "ids": [
      "IDEA-096",
      "IDEA-097"
    ],
    "entry": "Welcome/File > Connect to Remote, then SSH or WSL tab.",
    "interaction": "Choose recent/OpenSSH/IDE SSH config, Test Connection and project path; choose Light Mode open or wait for backend.",
    "result": "Remote project opens and backend config finishes.",
    "next": "Compare Welcome/File entry, tabs, config dropdown, Test Connection and Light Mode branch.",
    "bytes": 6304,
    "sha": "691c72b4d8c08a79d8faffa2e4fa40aa59bb6bbdaff44c847bcf042129936f0f"
  },
  {
    "slug": "remote-development-troubleshooting",
    "group": "remote-diagnostics",
    "ids": [
      "IDEA-096"
    ],
    "entry": "Open remote development troubleshooting after failed setup/session.",
    "interaction": "Collect logs from UI or manually and inspect setup/work-project error branch.",
    "result": "Diagnostic package or log path is available for issue analysis.",
    "next": "Compare error dialog and Collect Logs action with actual failure.",
    "bytes": 8470,
    "sha": "9f04fd86c4c0b927c989a9d31238851b7cb4383248176630c045b665af8a1c26"
  },
  {
    "slug": "remote",
    "group": "remote-overview",
    "ids": [
      "IDEA-096",
      "IDEA-097"
    ],
    "entry": "Open Remote Development help overview.",
    "interaction": "Follow connection, alternate connection and session-management links.",
    "result": "Overview identifies paths but no unique installed operation.",
    "next": "Use concrete SSH/WSL wizard topics for same-input check.",
    "bytes": 1741,
    "sha": "eb0ce427f0a77c9c69f9fe5a1153e835a24b388399a5157ae587aa7a526a5d68"
  },
  {
    "slug": "security-model",
    "group": "remote-security",
    "ids": [
      "IDEA-096",
      "IDEA-118"
    ],
    "candidate": {
      "id": "IDEA-CAND-124-004",
      "title": "Remote SSH agent and port forwarding controls"
    },
    "entry": "Settings > Tools > SSH Forwarding or remote backend control center > Ports.",
    "interaction": "Enable SSH agent forwarding; forward/remove/change remote ports and inspect browser-link/clipboard prompts.",
    "result": "Remote session exposes configured forwarded ports and credentials according to settings.",
    "next": "Compare Settings page, Run port link, Ports tab and permission prompts.",
    "bytes": 17830,
    "sha": "2507000a0dc3c6f459f05947e6ad29e4482ca263962323bfe4e967577c664bef"
  },
  {
    "slug": "ssl-certificates",
    "group": "ide-trust",
    "ids": [
      "IDEA-096",
      "IDEA-105"
    ],
    "entry": "Open Trusted root certificates guidance or relevant certificate trust prompt.",
    "interaction": "Install CA into system/IDE trust store and collect SSL diagnostics if certificate fails.",
    "result": "IDE TLS connections trust configured root certificate.",
    "next": "Compare trust prompt, certificate settings/logs and connection retry.",
    "bytes": 6457,
    "sha": "5854ebef76a3f5a855cc0913d2fab306ed11a8a2dbcfe0d2115d096105300c34"
  },
  {
    "slug": "start-dev-container-from-scratch",
    "group": "devcontainer-wizard",
    "ids": [
      "IDEA-098"
    ],
    "entry": "Project context menu > New > Dev Container Config.",
    "interaction": "Create .devcontainer/devcontainer.json; gutter > Create Dev Container and Mount Sources.",
    "result": "Container builds from local project and client opens.",
    "next": "Compare New menu, config template, gutter command and build view.",
    "bytes": 1844,
    "sha": "de0fcd2475c3b8fe39b0937abde3f881f0806fb56467ed8b29d402c3309cd42d"
  },
  {
    "slug": "start-dev-container-inside-ide",
    "group": "devcontainer-wizard",
    "ids": [
      "IDEA-098"
    ],
    "entry": "Open devcontainer.json in local IDE and click gutter Dev Containers icon.",
    "interaction": "Choose Mount Sources or Clone Sources; for clone select IDE/repository/branch and Build Container and Continue.",
    "result": "Project opens in new Dev Container client.",
    "next": "Compare both gutter branches, clone wizard, build progress and client handoff.",
    "bytes": 5599,
    "sha": "8da8288bd7e94c7419e938f8dfaf1f870975f216b738b514f5be0b5e7683c502"
  },
  {
    "slug": "troubleshooting-dev-containers",
    "group": "devcontainer-diagnostics",
    "ids": [
      "IDEA-098"
    ],
    "entry": "Open Dev Container build/connection failure view.",
    "interaction": "Follow empty-build-dialog, slow Windows SSH, Git clone/keys or freeze remedy branch.",
    "result": "Environment can be retried after diagnostics; page supplies conditional fixes.",
    "next": "Compare actual failure message and retry path only when reproduced.",
    "bytes": 2077,
    "sha": "3b366520533dd24ba61965b2886a107a86b65bf85347c2d50548c1c1e5ae97c8"
  }
];

const args = new Set(process.argv.slice(2));
if ([...args].some(arg => !['--write', '--check', '--verify-live'].includes(arg)) || (args.has('--write') && args.has('--check'))) {
  throw new Error('Use --write or --check, optionally with --verify-live.');
}
const census = await readJson('idea-official-topic-census-20261205');
const requirements = await readJson('reference-requirements-20261201');
const previousFiles = [
  'idea-ui-reference-body-review-20261202',
  'idea-import-official-body-review-104',
  'idea-official-body-review-addendum-20261205',
  'idea-official-body-review-addendum-105',
  'idea-official-body-review-addendum-106',
  'idea-official-body-review-addendum-107',
  'idea-official-body-review-addendum-108',
  'idea-official-body-review-addendum-109',
  'idea-official-body-review-addendum-110',
  'idea-official-body-review-addendum-111',
  'idea-official-body-review-addendum-112',
  'idea-official-body-review-addendum-113',
  'idea-official-body-review-addendum-114',
  'idea-official-body-review-addendum-115',
  'idea-official-body-review-addendum-116',
  'idea-official-body-review-addendum-117',
  'idea-official-body-review-addendum-118',
  'idea-official-body-review-addendum-119',
  'idea-official-body-review-addendum-120',
  'idea-official-body-review-addendum-121',
  'idea-official-body-review-addendum-122',
  'idea-official-body-review-addendum-123'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 985) throw new Error(`Expected 985 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-124-\d{3}$/u.test(id))) {
  throw new Error('Invalid or duplicate new requirement candidate ID.');
}
const entries = rows.map(row => {
  const topic = bySlug.get(row.slug);
  if (!topic || normalizedUrl(topic.url) !== canonicalUrl(row.slug) || priorUrls.has(topic.url)) {
    throw new Error(`Topic missing from census or already reviewed: ${row.slug}`);
  }
  if (!row.ids.length || row.ids.some(id => !validIds.has(id))) throw new Error(`Unknown requirement ID for ${row.slug}`);
  if (!/^[a-f0-9]{64}$/u.test(row.sha) || !Number.isSafeInteger(row.bytes) || row.bytes <= 0) throw new Error(`Invalid body digest for ${row.slug}`);
  return {
    slug: `${row.slug}.html`, officialTitle: topic.officialTitle, officialUrl: topic.url,
    markdownBodySha256: row.sha, markdownBodyBytes: row.bytes,
    relatedRequirementIds: row.ids, newRequirementCandidate: row.candidate ?? null, workGroup: row.group,
    documented: { entry: row.entry, interaction: row.interaction, result: row.result },
    nextSameInputCheck: row.next,
    originalInstalledUiObserved: false, rocketbrainSourceInspected: false,
    rocketbrainInstalledUiObserved: false, sameInputParityVerified: false
  };
});
if (args.has('--verify-live')) {
  for (let index = 0; index <entries.length; index += 4) {
    await Promise.all(entries.slice(index, index + 4).map(async entry => {
      const response = await fetch(`${entry.officialUrl}.md`);
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${entry.officialUrl}.md`);
      const bytes = Buffer.from(await response.arrayBuffer());
      const hash = createHash('sha256').update(bytes).digest('hex');
      if (bytes.length !== entry.markdownBodyBytes || hash !== entry.markdownBodySha256) throw new Error(`Body changed: ${entry.slug}`);
    }));
  }
}
const counts = {
  previousUniqueBodyReviewed: priorUrls.size,
  newUniqueBodyReviewed: entries.length,
  currentUniqueBodyReviewed: priorUrls.size + entries.length,
  officialTopics: census.counts.sitemapTopics,
  topicsWithoutRecordedBodyReview: census.counts.sitemapTopics - priorUrls.size - entries.length,
  originalInstalledUiObserved: 0,
  rocketbrainInstalledUiObserved: 0,
  newRequirementCandidates: candidateIds.length
};
const document = {
  schemaVersion: 1, asOf: '2026-12-05', product: 'IntelliJ IDEA', referenceVersion: '2026.3',
  sourceCensus: 'docs/idea-official-topic-census-20261205.json',
  priorReviews: previousFiles.map(file => `docs/${file}.json`),
  method: 'Read the official 2026.3 Markdown body for user-visible entry, procedure, result and conditions. Exact UTF-8 body byte counts and SHA-256 digests are recorded; summaries paraphrase the source.',
  evidenceBoundary: {
    officialDocumentationBodyReviewed: true, originalInstalledUiObservedThisPass: false,
    rocketbrainSourceInspectedThisPass: false, rocketbrainInstalledUiObservedThisPass: false,
    sameInputParityVerified: false
  }, counts, newRequirementCandidates: entries.filter(entry => entry.newRequirementCandidate).map(entry => ({
    ...entry.newRequirementCandidate, sourceTopic: entry.officialUrl,
    relatedRequirementIds: entry.relatedRequirementIds
  })), entries
};
const markdown = [
  '# IntelliJ 공식 본문 검토 0.124', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-124.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  'Air·원격 개발·Dev Container·HTTP Client의 원본 문서 조건을 구분하고 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-124.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-124.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-124.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
