import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "analysis",
    "group": "analysis-index",
    "ids": [
      "IDEA-038",
      "IDEA-087"
    ],
    "entry": "Open Analysis help index.",
    "interaction": "Follow dependency, profiler or code diagnostic links.",
    "result": "Index is navigational, without a single new installed action.",
    "next": "Use linked concrete analysis tool for same-input check.",
    "bytes": 1730,
    "sha": "76980af72731470c1e4d79488b50ec29e62a27eb18343acc706547039f834c54"
  },
  {
    "slug": "code-style-markdown",
    "group": "markdown-style",
    "ids": [
      "IDEA-010"
    ],
    "entry": "Settings > Editor > Code Style > Markdown.",
    "interaction": "Set wrapping/braces, tabs, blank lines and spaces.",
    "result": "Markdown reformat follows selected style.",
    "next": "Compare settings tabs and formatted file.",
    "bytes": 4445,
    "sha": "df5d339c4fabf68af2e9f09b42477c55227e67f7e858a0250e9262185637f8a5"
  },
  {
    "slug": "deploy-your-application-to-a-minikube-cluster",
    "group": "kubernetes-deploy",
    "ids": [
      "IDEA-099",
      "IDEA-100",
      "IDEA-070"
    ],
    "entry": "Clone/open Spring sample as Gradle, build in Gradle tool window, create Dockerfile and connect minikube in Services.",
    "interaction": "Build image from Dockerfile gutter and deploy through Kubernetes controls.",
    "result": "Built Spring image/resource becomes visible in cluster Services.",
    "next": "Compare clone import, Gradle build, Dockerfile gutter and cluster connection.",
    "bytes": 14325,
    "sha": "4ee1f4abcdff9205d1eebeddf71a4ee71269ea73079c84eb21fbb7b030bb6c08"
  },
  {
    "slug": "deployment-console",
    "group": "deployment-output",
    "ids": [
      "IDEA-068"
    ],
    "entry": "Open Deployment console for an application-server run configuration.",
    "interaction": "Use Deploy All, Undeploy, Refresh Deployment Status and Update Resources On Frame Deactivation toggle.",
    "result": "Artifact icons show deployed/undeployed state synchronized with server.",
    "next": "Compare artifact list/icons, all four toolbar controls and run-config update setting.",
    "bytes": 3288,
    "sha": "4aeb06046384f387c3824590bae88089c2831ab25d0e74dbd0aa098a6e76fdd9"
  },
  {
    "slug": "deployment-starting-page",
    "group": "deployment-index",
    "ids": [
      "IDEA-068",
      "IDEA-100"
    ],
    "entry": "Open Deployment help overview.",
    "interaction": "Follow infrastructure and server-build/deploy links.",
    "result": "Overview provides routes, no distinct operation.",
    "next": "Compare concrete linked deployment action.",
    "bytes": 1116,
    "sha": "881886b25302bfa95577cedcaf96494ec66fcd915aa673727833865435493d57"
  },
  {
    "slug": "expose-class-as-web-service-dialog",
    "group": "soap-dialog",
    "ids": [
      "IDEA-068"
    ],
    "entry": "Context action on Java class > Expose Class as Web Service.",
    "interaction": "Enter service name/URL, operation interface, protocol, encoding and WSDL item use.",
    "result": "Descriptor/deployment code is generated from dialog values.",
    "next": "Compare field defaults/validation and generated service descriptor.",
    "bytes": 2736,
    "sha": "f6f1fc8db6e07fd748aca74de787fe68a149844c94454f97651255cfd9ef3edf"
  },
  {
    "slug": "generate-instance-document-from-schema-dialog",
    "group": "xml-generator",
    "ids": [
      "IDEA-119",
      "IDEA-014"
    ],
    "entry": "Tools > XML Actions > Generate XML Document from XSD Schema.",
    "interaction": "Set XSD path, output name and restriction/unique checks.",
    "result": "Instance XML file is generated.",
    "next": "Compare dialog fields, validation and generated XML.",
    "bytes": 3534,
    "sha": "494d7a269bd7ed87ae4a1f6100392b649dadb17991d9b00c6412cc4eb84a6bf3"
  },
  {
    "slug": "generating-dtd",
    "group": "xml-generator",
    "ids": [
      "IDEA-119",
      "IDEA-014"
    ],
    "entry": "Open XML/DTD editor; Tools > XML Actions > Generate DTD or Convert Schema.",
    "interaction": "Choose source/output and Advanced conversion options.",
    "result": "DTD or XSD/schema output is created.",
    "next": "Compare menu, conversion dialog and resulting file.",
    "bytes": 2181,
    "sha": "04eb7fe5528c1c3c4b895e55ea373f75557963a0c7b16e82cc9af2bb5f103bfc"
  },
  {
    "slug": "grammar",
    "group": "natural-language",
    "ids": [
      "IDEA-038",
      "IDEA-114"
    ],
    "entry": "Enable Natural Languages plugin; Settings > Editor > Natural Languages > Grammar and Style.",
    "interaction": "Choose language/file scope/rules, click grammar quick fix or auto-fix and review exceptions.",
    "result": "Text warnings and corrected prose update in comments/docs.",
    "next": "Compare settings, highlight/intention, exception list and result.",
    "bytes": 7889,
    "sha": "7e38fcca2caf9db0037e970a2436f36c07a592adfe1876f0f72d5a7017932176"
  },
  {
    "slug": "helm",
    "group": "kubernetes-helm",
    "ids": [
      "IDEA-100",
      "IDEA-114"
    ],
    "entry": "Enable Kubernetes/Go Template plugins; Settings > Kubernetes > Helm path.",
    "interaction": "Create Helm Chart in Project, preview rendered template, update dependencies and inspect issues.",
    "result": "Chart files and rendered Kubernetes resources become visible.",
    "next": "Compare Helm executable Test/Install, New chart, preview pane and dependency actions.",
    "bytes": 7360,
    "sha": "9e80f8094b70705e98d20ec5bce88ff2dd4177297bacb9cedb2be4cbe9b71ba4"
  },
  {
    "slug": "instance-tutorials",
    "group": "tutorial-index",
    "ids": [
      "IDEA-001"
    ],
    "entry": "Open IntelliJ IDEA tutorials index.",
    "interaction": "Navigate first steps, Spring, testing, build, deployment and DB tutorials.",
    "result": "Index is reference navigation only.",
    "next": "Use concrete tutorial task to validate UI.",
    "bytes": 14096,
    "sha": "2a8907e907b54518673ff0bbe27217f268803f81c666a6909902ca6458213051"
  },
  {
    "slug": "kubernetes",
    "group": "kubernetes",
    "ids": [
      "IDEA-100",
      "IDEA-114"
    ],
    "entry": "Enable Kubernetes plugin; Settings > Build, Execution, Deployment > Kubernetes.",
    "interaction": "Set kubectl/kubeconfig/API version; create resource files, edit schema validation and manage cluster in Services.",
    "result": "Kubernetes YAML resolves and cluster tree/actions become available.",
    "next": "Compare Settings Test/Install, kubeconfig scope, resource editor and Services cluster.",
    "bytes": 54232,
    "sha": "2e8120726ad63b0852a5b7bf9cbf817524ceb93fda3cddaab7137020e95e6a74"
  },
  {
    "slug": "language-services",
    "group": "language-service-memory",
    "ids": [
      "IDEA-106",
      "IDEA-001"
    ],
    "entry": "Settings > Languages & Frameworks > TypeScript > Language Services Memory.",
    "interaction": "Choose automatic increase or explicit memory limit; adjust startup timeout after failure.",
    "result": "Language service restarts or reports memory constraints.",
    "next": "Compare settings fields and diagnostic notification.",
    "bytes": 7970,
    "sha": "54e0ba403047523ab986601711eba2efc6b80cde82707bdb4f38e325d12cfc8b"
  },
  {
    "slug": "licensing-and-useful-links",
    "group": "license-index",
    "ids": [
      "IDEA-001"
    ],
    "entry": "Open Licensing and useful links help page.",
    "interaction": "Read subscription options and follow licensing links.",
    "result": "Reference page does not specify a unique IDE operation.",
    "next": "Verify license dialog in registration topic separately.",
    "bytes": 3711,
    "sha": "1ef05daceaeb73f49848d2c93401e0c597a73d76968b5ba6d67f9792008377d5"
  },
  {
    "slug": "markdown-reference",
    "group": "markdown-settings",
    "ids": [
      "IDEA-108"
    ],
    "entry": "Settings > Languages & Frameworks > Markdown.",
    "interaction": "Configure preview renderer, custom CSS and Pandoc integration.",
    "result": "Markdown preview/export uses selected settings.",
    "next": "Compare settings page and rendered preview.",
    "bytes": 3754,
    "sha": "9719e82074038bdf2a081554220730620a85abc2e6cfb2c22ecfbb63376895a4"
  },
  {
    "slug": "markdown",
    "group": "markdown-editor",
    "ids": [
      "IDEA-108",
      "IDEA-014"
    ],
    "entry": "Enable Markdown plugin; Project > New > Markdown file.",
    "interaction": "Use floating formatting toolbar, links/images, preview and toolbar customization.",
    "result": "Markdown source and preview change with editor actions.",
    "next": "Compare New menu, toolbar positions, link/image popup and preview.",
    "bytes": 33724,
    "sha": "465d7471587e43e39e134bb3cbc5ce50142c5384425cfb918ffe62aba8797216"
  },
  {
    "slug": "monitor-soap-messages-dialog",
    "group": "soap-monitor",
    "ids": [
      "IDEA-068"
    ],
    "entry": "Open Monitor SOAP Messages action.",
    "interaction": "Choose monitor settings and view captured SOAP request/response.",
    "result": "Dialog/monitor shows message exchange.",
    "next": "Compare dialog fields and trace list.",
    "bytes": 1042,
    "sha": "c51d61ad59d164c4883b415a194591338e026319ba9dd9d8c6b7118de50d9e0c"
  },
  {
    "slug": "new-in-this-release",
    "group": "release-index",
    "ids": [
      "IDEA-001"
    ],
    "entry": "Open New in IntelliJ IDEA 2026.3 page.",
    "interaction": "Follow release/blog links.",
    "result": "Release index is informational, without a distinct action.",
    "next": "Do not infer installed UI behavior from release list alone.",
    "bytes": 2799,
    "sha": "38fde85742b1935a57028c1be6b81955ed183d7d1425e44546a95a6fa5fed716"
  },
  {
    "slug": "opentofu",
    "group": "terraform-optional",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Install Terraform/HCL support; Settings > Tools > Terraform Tools.",
    "interaction": "Specify OpenTofu executable path.",
    "result": "OpenTofu actions use configured binary.",
    "next": "Compare executable picker and validation.",
    "bytes": 1542,
    "sha": "fd3baf20636b9a31cffc4c5faf718a96bfd4280502fdbc28682d80619cb04dfc"
  },
  {
    "slug": "proofreading",
    "group": "natural-language",
    "ids": [
      "IDEA-038",
      "IDEA-114"
    ],
    "entry": "Enable Natural Languages plugin; Settings > Editor > Natural Languages.",
    "interaction": "Add spelling/grammar language and enable AI agent specification analysis.",
    "result": "Prose/agent instructions get inspections.",
    "next": "Compare language list, scope and editor warnings.",
    "bytes": 3695,
    "sha": "134e395c54c89a344f0bd8e6c819a0c9abc38895c06f6bcdc9b4019c9a38551e"
  },
  {
    "slug": "referencing-xml-schemas-and-dtds",
    "group": "xml-schema",
    "ids": [
      "IDEA-119",
      "IDEA-038"
    ],
    "entry": "Open XML file with unresolved schema/DTD URL.",
    "interaction": "Use context action to map external resource to local schema or download reference.",
    "result": "XML references resolve and validation/completion use mapped schema.",
    "next": "Compare unresolved URL intention, Map External Resource dialog and errors.",
    "bytes": 3453,
    "sha": "d1485d63b40f8c88c32cc77386e195bce6c4ebf5ae6afc407e818080f80f349a"
  },
  {
    "slug": "register",
    "group": "license-flow",
    "ids": [
      "IDEA-001"
    ],
    "entry": "Open IDE activation/licensing dialog.",
    "interaction": "Choose free/trial/subscription, JetBrains Account/browser or token sign-in, and switch active user.",
    "result": "IDE activation state and entitled features update.",
    "next": "Compare first-run/Help entry, browser handoff, token form and result.",
    "bytes": 10563,
    "sha": "54ffb83c7fc25cee45586240c4b1de9c70a6c341749c03be78d0ecd380eca4f4"
  },
  {
    "slug": "run-debug-configuration-xslt",
    "group": "xml-run",
    "ids": [
      "IDEA-073",
      "IDEA-114"
    ],
    "entry": "Enable XPathView + XSLT; Run > Edit Configurations > XSLT.",
    "interaction": "Choose stylesheet/XML input, output, parameters, JDK/VM and Before launch tasks.",
    "result": "XSLT transformation runs with selected output.",
    "next": "Compare config tabs and Run output.",
    "bytes": 16769,
    "sha": "0e983153c8f17d34a8297e14dc3e4562381bb8d16dcae4d69b336d1da98c3cf1"
  },
  {
    "slug": "run-kotlin-interactively",
    "group": "kotlin-scratch",
    "ids": [
      "IDEA-044",
      "IDEA-049"
    ],
    "entry": "File > New > Scratch File > Kotlin.",
    "interaction": "Run scratch from editor gutter/shortcut; inspect Kotlin Playground option.",
    "result": "Kotlin expression output appears near scratch.",
    "next": "Compare New Scratch language chooser, run action and result.",
    "bytes": 3223,
    "sha": "e829373037a5a3e062b534a90fdd89faca3775d86f02121b96b9b1b25ddf95ba"
  },
  {
    "slug": "scheduled-tasks",
    "group": "spring-scheduled",
    "ids": [
      "IDEA-055",
      "IDEA-058",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-128-001",
      "title": "Spring scheduled-method manual trigger and debugging flow"
    },
    "entry": "Enable bundled Cron Expressions plugin; open Spring @Scheduled method and Spring Boot run config.",
    "interaction": "Use cron completion/inlay; Run > Edit Configurations > Modify options > Enable Scheduled Debugger (JVMTI), then click gutter Trigger icon.",
    "result": "Scheduled invocation starts immediately and can hit debugger breakpoint.",
    "next": "Compare cron popup/inlay, Modify options toggle, gutter icon and breakpoint.",
    "bytes": 4030,
    "sha": "9cec1cef5bab89d5359bb804acf72f45a6bd290e3b22b65f30d48d0041a1bff7"
  },
  {
    "slug": "show-deployed-web-services-dialog",
    "group": "soap-deployment",
    "ids": [
      "IDEA-068"
    ],
    "entry": "Open Show Deployed Web Services action.",
    "interaction": "Inspect listed deployed services and selected server endpoint.",
    "result": "Dialog displays current deployed service list.",
    "next": "Compare dialog columns and refresh/server selection.",
    "bytes": 1358,
    "sha": "d52cfde89a6cdb05b037ebd806b31239b96c7dee0dd3508c50fb5e11960a603b"
  },
  {
    "slug": "space",
    "group": "optional-integration-status",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open JetBrains Space help topic.",
    "interaction": "Check integration/plugin status and linked help.",
    "result": "This page does not establish current bundled Space UI parity.",
    "next": "Inspect plugin listing separately.",
    "bytes": 567,
    "sha": "48d7158710f5fa3d7ce7bd6a7094141ad012406875aa14072481138e25bb3f55"
  },
  {
    "slug": "specifying-assembly-descriptor-references",
    "group": "jakarta-descriptor",
    "ids": [
      "IDEA-068"
    ],
    "entry": "Open web.xml deployment descriptor for a Jakarta web application.",
    "interaction": "Specify assembly descriptor references for EJB/Web Services integrations through linked Web application element actions.",
    "result": "web.xml describes application component references.",
    "next": "Compare concrete linked Create Web application elements dialog; this page is conceptual.",
    "bytes": 517,
    "sha": "fd3cefdd8df3b0185b678e71f72c10aea690c0665f1cb720cdfe36f1db312abb"
  },
  {
    "slug": "struts-2",
    "group": "legacy-framework-status",
    "ids": [
      "IDEA-068",
      "IDEA-114"
    ],
    "entry": "Open Settings > Plugins and search for Struts 2.",
    "interaction": "Current page states plugin unsupported after IDEA 2023.1.",
    "result": "No supported 2026.3 Struts 2 workflow is established.",
    "next": "Compare compatibility before any workflow claim.",
    "bytes": 558,
    "sha": "2da8dff3250f85bf9d9a3ddc443968011112430141a5f30e70d31e5ee49776d4"
  },
  {
    "slug": "struts-framework",
    "group": "legacy-framework-status",
    "ids": [
      "IDEA-068",
      "IDEA-114"
    ],
    "entry": "Open Struts help topic.",
    "interaction": "Check plugin support status and historical links.",
    "result": "No current bundled Struts flow is established by this page.",
    "next": "Compare plugin listing only.",
    "bytes": 452,
    "sha": "e862d70b7a021e8cb16b0760a03a5993b6eb3be07c81ec50427a656e098f1f2d"
  },
  {
    "slug": "template-data-languages",
    "group": "template-language",
    "ids": [
      "IDEA-119",
      "IDEA-114"
    ],
    "entry": "Install Velocity/FreeMarker; Settings > Languages & Frameworks > Template Data Languages.",
    "interaction": "Map template data language by directory/file, add file-type pattern and fix unresolved reference through intention.",
    "result": "Template expressions resolve in selected language context.",
    "next": "Compare tree mapping cells, wildcard dialog and reference quick fix.",
    "bytes": 7259,
    "sha": "46f340b20d65e3a91c1837012709f664579531a317cdab21e8a6707364674085"
  },
  {
    "slug": "terraform",
    "group": "terraform-optional",
    "ids": [
      "IDEA-100",
      "IDEA-114"
    ],
    "entry": "Install Terraform and HCL; Settings > Tools > Terraform Tools.",
    "interaction": "Set binary, create Terraform file, edit HCL, navigate template refs and run validation/plan.",
    "result": "Infrastructure configuration is parsed and actions produce plan/result.",
    "next": "Compare plugin gate, New file dialog, Ctrl+click target and tool output.",
    "bytes": 21860,
    "sha": "22f8cffb2a819f258417fd7378d354d3167355f2ef18bc54ea266bab74bb4753"
  },
  {
    "slug": "terragrunt",
    "group": "terraform-optional",
    "ids": [
      "IDEA-100",
      "IDEA-114"
    ],
    "entry": "Settings > Tools > Terraform Tools > Terragrunt executable.",
    "interaction": "Set local Terragrunt path for HCL/Terraform workflow.",
    "result": "Terragrunt command uses configured binary.",
    "next": "Compare path field and command result.",
    "bytes": 1593,
    "sha": "799e8c7c553aaf8df0cfe13a1bc4fcde446e72e9290484718431b921668149c5"
  },
  {
    "slug": "textmate",
    "group": "textmate-plugin",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Enable TextMate Bundles; Settings > Editor > TextMate Bundles.",
    "interaction": "Add local bundle and test syntax support in a file.",
    "result": "Imported bundle provides highlighting and snippets.",
    "next": "Compare Add chooser, recognized bundle list and editor output.",
    "bytes": 3178,
    "sha": "d3ec8ee559d0f10db71dfc43c8bac39908a1bb28fda64309e969322ac097b9cb"
  },
  {
    "slug": "touch-bar-support",
    "group": "mac-only",
    "ids": [
      "IDEA-113"
    ],
    "entry": "On supported macOS hardware, enable/customize Touch Bar.",
    "interaction": "Select context commands/function keys.",
    "result": "Touch Bar updates on macOS; this is outside Windows same-input target.",
    "next": "Mark Windows installation branch not applicable; no parity claim.",
    "bytes": 5140,
    "sha": "686c7def0dbede58e90e5f7fb71c57ddd97ed3b9d910738e930470e8f2620bae"
  },
  {
    "slug": "tutorial-configuring-generic-task-server",
    "group": "issue-tracker",
    "ids": [
      "IDEA-114",
      "IDEA-112"
    ],
    "entry": "Enable Issue Trackers; Settings > Tools > Tasks > Servers > Add Generic.",
    "interaction": "Enter URL/auth, query variables and response selectors; load issues.",
    "result": "Issue list appears for task context.",
    "next": "Compare server form, authentication, selector tabs and issue result.",
    "bytes": 4754,
    "sha": "76001e6174289b026297f5cacb36eabd0327c324913e6d7b07167aa10a4e9b09"
  },
  {
    "slug": "tutorial-deploy-s3-bucket-using-terraform",
    "group": "terraform-tutorial",
    "ids": [
      "IDEA-100",
      "IDEA-114"
    ],
    "entry": "Create Empty Project, configure AWS and Terraform binary, Project > New > Terraform File.",
    "interaction": "Add provider/S3 resource and run Terraform init/plan/apply from IDE/terminal.",
    "result": "S3 resource is deployed when credentials and approval permit.",
    "next": "Compare project widget/New wizard, file template and run output.",
    "bytes": 14213,
    "sha": "43bbec6d411882e3de12897e00e61a182493ab59210fd7d0a811ed527802e28e"
  },
  {
    "slug": "tutorial-structural-search-and-replace-in-kotlin",
    "group": "kotlin-structural",
    "ids": [
      "IDEA-021",
      "IDEA-044"
    ],
    "entry": "Open Search/Replace Structurally in Kotlin project.",
    "interaction": "Choose template, add type filter, preview/replace matches, save template or create inspection.",
    "result": "Selected syntax-tree matches are rewritten or flagged.",
    "next": "Compare pattern dialog, filter pane, Find results and saved inspection.",
    "bytes": 7142,
    "sha": "f5db4cdc863c08cbed4f5cb850f14dd14abba8243c0f30100a601d7a53121dcd"
  },
  {
    "slug": "tutorial-use-idea-as-default-command-line-merge-tool",
    "group": "vcs-merge",
    "ids": [
      "IDEA-090",
      "IDEA-092"
    ],
    "entry": "Configure Git mergetool in .gitconfig to invoke IDE.",
    "interaction": "Trigger merge conflict and resolve in IntelliJ three-way merge UI.",
    "result": "Conflict is marked resolved with chosen edits.",
    "next": "Compare CLI launch, merge dialog, Accept/Apply and Git status.",
    "bytes": 5205,
    "sha": "850ebfd1dadfeff763956c06977a2dcc6683862b5ec73d999b1fbed86d566700"
  },
  {
    "slug": "updating-applications-on-application-servers",
    "group": "server-update",
    "ids": [
      "IDEA-068",
      "IDEA-073"
    ],
    "entry": "Run or Services tool window > deployed application > Update.",
    "interaction": "Choose update policy and configure default action in application server run config.",
    "result": "Running application is reloaded/redeployed per policy.",
    "next": "Compare Update menu, policy dialog, run config and server state.",
    "bytes": 7271,
    "sha": "0fa850a49be2c056860f5c61cb982a76df5a3342a1f5f30dbb7a6735a9f10f5f"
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
  'idea-official-body-review-addendum-123',
  'idea-official-body-review-addendum-124',
  'idea-official-body-review-addendum-125',
  'idea-official-body-review-addendum-126',
  'idea-official-body-review-addendum-127'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 1145) throw new Error(`Expected 1145 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-128-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.128', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-128.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  '배포·Spring 예약 실행·XML·도구 설정의 문서상 화면 흐름을 읽고 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-128.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-128.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-128.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
