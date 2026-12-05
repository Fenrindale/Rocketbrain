import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "application-servers-support",
    "group": "jakarta-server",
    "ids": [
      "IDEA-068",
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > Jakarta EE: Application Servers, then add a server configuration.",
    "interaction": "Enable plugin and select a supported application server for deployment/run.",
    "result": "Server becomes available as a run/deployment target.",
    "next": "Compare plugin gate, server type list and creation wizard.",
    "bytes": 3058,
    "sha": "dfa59565f739bbf803f62d574b5f4269ac08ef98b5a548e8c1908bc63296eb5a"
  },
  {
    "slug": "aspectj",
    "group": "jvm-framework-status",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open the AspectJ help topic and related plugin/framework entry.",
    "interaction": "This page is a brief concept/reference index without a user-visible operation.",
    "result": "No specific 2026.3 AspectJ UI flow can be established from this page.",
    "next": "Observe actual plugin/menu availability separately; do not infer action from index.",
    "bytes": 732,
    "sha": "01489b3acc46bb9c5342a7ad80170b25120a650552c5cb6dce5aeff2a3fabf1b"
  },
  {
    "slug": "bsp-support",
    "group": "build-import",
    "ids": [
      "IDEA-071",
      "IDEA-046"
    ],
    "candidate": {
      "id": "IDEA-CAND-123-001",
      "title": "BSP import model and connection control"
    },
    "entry": "Welcome > Project from Existing Sources; select an sbt directory and BSP model.",
    "interaction": "Choose BSP option, finish import and inspect BSP tool window and status-bar connection control.",
    "result": "Dependencies load via BSP; connection can be disabled per project or globally.",
    "next": "Compare BSP import wizard, tool-window tree and status-bar popup.",
    "bytes": 2862,
    "sha": "aef1078543ff5db06159533e19f4028c93e032c0804de6669b0a0b8a1110382c"
  },
  {
    "slug": "create-app-engine-project",
    "group": "go-optional",
    "ids": [
      "IDEA-071",
      "IDEA-114"
    ],
    "entry": "File > New > Project > App Engine after Go plugin support.",
    "interaction": "Select Go SDK and project metadata through wizard; create project.",
    "result": "App Engine project opens with generated run configuration.",
    "next": "Compare project-type visibility, SDK selector and generated run config.",
    "bytes": 3720,
    "sha": "4ffccff820627a6dcb8d63a38fdb1fff081d7e926e39413ae6b34d358c224552"
  },
  {
    "slug": "creating-and-configuring-web-application-elements",
    "group": "jakarta-web",
    "ids": [
      "IDEA-068",
      "IDEA-014"
    ],
    "entry": "Settings > Editor > File and Code Templates; Project tool window > New.",
    "interaction": "Configure templates for web elements and create named elements in a web module.",
    "result": "Project gains new web resources from configured templates.",
    "next": "Compare template tabs, Project New menu and resulting files.",
    "bytes": 7336,
    "sha": "4fb325681bc9346c9f44f5d42fdea7e0c8b4ea67479590ddc6f53975f7b85318"
  },
  {
    "slug": "customizing-devcontainer-json-file",
    "group": "devcontainer",
    "ids": [
      "IDEA-098",
      "IDEA-112"
    ],
    "entry": "Open .devcontainer/devcontainer.json; use gutter Add Modified Settings from IDE.",
    "interaction": "Insert customizations/plugins, copy Git settings from Services, choose backend and local Features.",
    "result": "Container configuration records IDE settings and development features.",
    "next": "Compare gutter intention, Services container menu and JSON output.",
    "bytes": 5390,
    "sha": "4aae877aab694d7ff7c3a38108e056201fabf693c86ea5b60ae571c3ddefe22a"
  },
  {
    "slug": "dev-container-cli",
    "group": "devcontainer-cli",
    "ids": [
      "IDEA-098",
      "IDEA-101"
    ],
    "entry": "Install Dev Container CLI and open a project with devcontainer.json.",
    "interaction": "Run documented CLI setup/build commands against the definition.",
    "result": "Container image/build environment is prepared for remote development.",
    "next": "Compare CLI prerequisite feedback and build result; keep separate from IDE wizard.",
    "bytes": 2679,
    "sha": "463cd64f3c2c736b04edb42ac17c33e24806198f9d36d8664976889633c75cbd"
  },
  {
    "slug": "dev-container-limitations",
    "group": "devcontainer-conditions",
    "ids": [
      "IDEA-098"
    ],
    "entry": "Read Dev Containers limitations before creating from VCS or on Windows.",
    "interaction": "Follow documented local/remote build branch and account for unsupported host/backend combinations.",
    "result": "Supported path builds container; unsupported route is clearly constrained.",
    "next": "Compare available UI choices to documented OS and remote backend limits.",
    "bytes": 2936,
    "sha": "316f44fbaa2166b07cf8b88a54d6d68405da67215a399ccea868a732950dd683"
  },
  {
    "slug": "dev-containers-starting-page",
    "group": "devcontainer-entry",
    "ids": [
      "IDEA-098"
    ],
    "entry": "Open the Dev Containers starting page and select Start a Dev Container.",
    "interaction": "Follow a linked create/start path for project and container settings.",
    "result": "Development environment opens inside container.",
    "next": "Compare landing entry and branch into specific creation wizard.",
    "bytes": 1550,
    "sha": "5e8e03791f64f4cdf3c39abaa668fd8160d2fcb3ae2a60110a56e8daacf09329"
  },
  {
    "slug": "enabling-web-application-support",
    "group": "jakarta-web",
    "ids": [
      "IDEA-068",
      "IDEA-071"
    ],
    "entry": "Welcome/File > New Project > Jakarta EE with Servlet, or Project module > Add Framework Support.",
    "interaction": "Choose dependencies, web.xml option and web facet/artifact settings in Project Structure.",
    "result": "Module gains web application facet, descriptor and deployable artifact.",
    "next": "Compare new-project and existing-module branches, dependencies and artifact tree.",
    "bytes": 6442,
    "sha": "4d754b02008232eea4323b5fb17739beaec4e1da01e793dc740e24a6c7ebae1d"
  },
  {
    "slug": "enabling-web-service-client-development-support",
    "group": "jakarta-soap",
    "ids": [
      "IDEA-068",
      "IDEA-114"
    ],
    "entry": "Enable Jakarta EE Web Services JAX-WS plugin; New Jakarta EE project or existing module support.",
    "interaction": "Choose XML Web Services dependency, engine and external tool path under Settings > Tools > Web Services.",
    "result": "Project gains JAX-WS client development support.",
    "next": "Compare plugin gate, new/existing project wizard and Tools settings.",
    "bytes": 5592,
    "sha": "740de84ce6ba58073f104710df35a04716cdbf2cb5d9833248620d691d68394a"
  },
  {
    "slug": "exposing-code-as-web-service",
    "group": "jakarta-soap",
    "ids": [
      "IDEA-068",
      "IDEA-037"
    ],
    "entry": "Place caret on Java class name and open context actions > Expose Class as Web Service.",
    "interaction": "Set service name/URL, protocol, encoding and interface type/operation options in dialog.",
    "result": "Service descriptor updates server-config.wsdd and deployment code as needed.",
    "next": "Compare intention popup, dialog fields, generated descriptor and repeat after signature change.",
    "bytes": 2095,
    "sha": "e0836175483dd3d71650b17a4b6e1d38058c209decd5963dceaff07a2bc79ccc"
  },
  {
    "slug": "flyway",
    "group": "db-migrations",
    "ids": [
      "IDEA-061",
      "IDEA-105"
    ],
    "candidate": {
      "id": "IDEA-CAND-123-002",
      "title": "Flyway init and diff migration generator with preview"
    },
    "entry": "Add Flyway to project; use Database or Persistence tool window context menu to create migration.",
    "interaction": "Generate init/diff or empty SQL migration, select DB/model scope, preview/save as file/scratch/clipboard; optionally create Java migration/callback.",
    "result": "Flyway migration is generated from schema/model differences.",
    "next": "Compare both tool-window actions, migration preview, options and saved SQL.",
    "bytes": 43123,
    "sha": "ce7605e7ab2e87359ad3a8a38fdf5a4fc9f35a327dc3e45ba30f7ec30634a2cd"
  },
  {
    "slug": "helidon",
    "group": "jvm-framework-status",
    "ids": [
      "IDEA-068"
    ],
    "entry": "Open Helidon help topic.",
    "interaction": "Current page is a brief framework summary with no concrete IDE action.",
    "result": "No Helidon wizard or installed UI flow is proven by this page.",
    "next": "Inspect actual project-type/menu availability separately.",
    "bytes": 809,
    "sha": "ea993699adfe7e08438bcb4c60989ed9724512e926dcdfde4cfb2995ca1152a1"
  },
  {
    "slug": "http-client-cli",
    "group": "http-client-cli",
    "ids": [
      "IDEA-102"
    ],
    "entry": "Install HTTP Client CLI and invoke it against .http request file.",
    "interaction": "Select environment/private variables, execute request, adjust log level, save response or JUnit XML report.",
    "result": "CLI writes response and test report without opening IDE.",
    "next": "Compare CLI arguments, environment resolution, response file and report.",
    "bytes": 8664,
    "sha": "500ff8dfa50ff3e92ad41991a8c759a41e286ca60648ee3320b9f2b5d9dece29"
  },
  {
    "slug": "http-client-reference",
    "group": "http-client-scripts",
    "ids": [
      "IDEA-102"
    ],
    "entry": "Open .http file with pre/post request script.",
    "interaction": "Use client.test/assert/log/exit and global variable/header APIs.",
    "result": "Script validates response or stores state for later requests.",
    "next": "Compare editor completion/API effect, test failure and variable persistence.",
    "bytes": 5059,
    "sha": "127b5beec15f84711b09eb5fb2d236c67d61441157b32bee128459dd7e484361"
  },
  {
    "slug": "http-client-variables",
    "group": "http-client-env",
    "ids": [
      "IDEA-102"
    ],
    "entry": "Open .http request with {{variable}} placeholder and environment selector.",
    "interaction": "Define public/private environment files or dynamic variables; choose environment before Run.",
    "result": "Request interpolates values; unresolved variable gives create/update/change-environment notification.",
    "next": "Compare environment selector, quick-fix notification, private file handling and sent request.",
    "bytes": 24174,
    "sha": "5014c9a53173fd284bb8ec7da972716479a9ab47d51512c09a67ea439092730b"
  },
  {
    "slug": "http-response-reference",
    "group": "http-client-scripts",
    "ids": [
      "IDEA-102"
    ],
    "entry": "Open HTTP client response handler script.",
    "interaction": "Inspect response status/headers/body/cookies and request properties through documented API.",
    "result": "Test or handler can branch on actual response values.",
    "next": "Compare completion/documentation popup and script result against response.",
    "bytes": 8323,
    "sha": "65a910452fb832c5e9c2336df45943c9bbc015e2193ecde1df933f5428cf2ee1"
  },
  {
    "slug": "java-ee",
    "group": "jakarta-overview",
    "ids": [
      "IDEA-068"
    ],
    "entry": "Open Jakarta EE area of IntelliJ help/project wizard.",
    "interaction": "Follow links to Servlet, JAX-RS, JAX-WS and application-server workflows.",
    "result": "This overview itself establishes no single new installed UI action.",
    "next": "Compare specific wizard/plugin branches in linked topics.",
    "bytes": 2763,
    "sha": "59b47d43f0018f04b3dd8484229b6fa11029c4efab020fca61d543f5de92a544"
  },
  {
    "slug": "jpa-buddy-coding-assistance",
    "group": "optional-jpa-buddy",
    "ids": [
      "IDEA-059",
      "IDEA-114"
    ],
    "entry": "With JPA Buddy plugin enabled, open an entity/repository/mapper in editor.",
    "interaction": "Generate/inject Spring Data repositories, methods/queries or MapStruct mappers via completion and actions.",
    "result": "Related source declarations and calls are generated.",
    "next": "Compare plugin action popup, generated repository/mapper and caller edit.",
    "bytes": 5541,
    "sha": "2543c66ca72af6e373807074b3992ffc0597b7f7d4e1cd685dae3b8f379addee"
  },
  {
    "slug": "jpa-buddy-dto-generator",
    "group": "optional-jpa-buddy",
    "ids": [
      "IDEA-061",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-123-003",
      "title": "Optional JPA Buddy DTO generation and entity synchronization"
    },
    "entry": "JPA Buddy entity action > New DTO.",
    "interaction": "Choose attributes, associations, records, Lombok and mapper framework; keep DTO synchronized with entity.",
    "result": "DTO and optional mapping class are generated/updated.",
    "next": "Compare New DTO options, mapper choice, association handling and resulting classes.",
    "bytes": 16061,
    "sha": "0a6eea00fcf10c2a1523ab6787ea5d0d9d4d0f13322efe8a955dd2bb65499fe1"
  },
  {
    "slug": "jpa-buddy-entity-designer",
    "group": "optional-jpa-buddy",
    "ids": [
      "IDEA-061",
      "IDEA-062",
      "IDEA-114"
    ],
    "entry": "Enable JPA Buddy; open entity editor/Persistence view and JPA Structure/Palette/Inspector.",
    "interaction": "Add entity/attribute/association or converter and set id, validation and type options.",
    "result": "Source annotations and relationship model update through visual panels.",
    "next": "Compare panel layout, New JPA Entity dialog, Palette action and resulting source.",
    "bytes": 19631,
    "sha": "be3a1a085746828351f1dd1aee77e898cce438eb737f88a769ad3c01d6f5a215"
  },
  {
    "slug": "jpa-buddy-faq",
    "group": "optional-jpa-buddy-status",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open Settings > Plugins > JPA Buddy and its tool-window tabs.",
    "interaction": "Check minimalistic mode or reinstall if panels are hidden; inspect reverse-engineering prerequisites.",
    "result": "Plugin panels become visible when enabled and configured.",
    "next": "Compare mode switch, plugin status and panel visibility.",
    "bytes": 6121,
    "sha": "7b9e691f027398de29552e5bd4b4c67d666eeba8893b8f15c5c5da9fbb17fbc7"
  },
  {
    "slug": "jpa-buddy-minimalistic-mode",
    "group": "optional-jpa-buddy-ui",
    "ids": [
      "IDEA-001",
      "IDEA-114"
    ],
    "entry": "JPA Buddy tool window or Settings > Tools > JPA Buddy > Minimalistic Mode.",
    "interaction": "Hide/show Structure, Palette and Inspector panels and use their remaining compact actions.",
    "result": "JPA Buddy panel layout changes without deleting underlying actions.",
    "next": "Compare mode toggle, pane positions and feature access.",
    "bytes": 4643,
    "sha": "e3c5d9db5736e647ba3a8a2dff3de8ffee2054dd5fb5cb9c5def0ad77e0e6e9c"
  },
  {
    "slug": "jpa-buddy-paid-features",
    "group": "optional-jpa-buddy-status",
    "ids": [
      "IDEA-114",
      "IDEA-061"
    ],
    "entry": "Open JPA Buddy features under IDEA subscription/plugin entitlement.",
    "interaction": "Check which Liquibase/Flyway/DDL/reverse-engineering/DTO actions require paid features.",
    "result": "Entitlement determines action availability; no base IDE parity is inferred.",
    "next": "Compare enabled/disabled action state and licensing prompt.",
    "bytes": 5440,
    "sha": "6af18ac522b8ceba6b7d82e273b8b326d78d4c7a81b2bffbef650c43dd74ccb7"
  },
  {
    "slug": "jpa-buddy",
    "group": "optional-jpa-buddy-status",
    "ids": [
      "IDEA-114",
      "IDEA-061"
    ],
    "entry": "Settings > Plugins > JPA Buddy; optionally Install Plugin from Disk for specific version.",
    "interaction": "Install plugin and inspect supported DB/dependency/visual tool list.",
    "result": "Optional JPA Buddy tool windows and actions become available.",
    "next": "Compare plugin install/enable, tool-window entry and version/DB support.",
    "bytes": 9374,
    "sha": "27a5c18b3dedec2233cc93140727efe4529d5a72fc76cfe2a59f02e3f5eac676"
  },
  {
    "slug": "jvm-frameworks",
    "group": "framework-overview",
    "ids": [
      "IDEA-043",
      "IDEA-068"
    ],
    "entry": "Open JVM frameworks help index.",
    "interaction": "Choose linked Jakarta EE, cloud-native Java framework or JVM language workflow.",
    "result": "Overview provides navigation only, not a specific installed action.",
    "next": "Compare actual framework entry points in linked concrete topics.",
    "bytes": 1980,
    "sha": "127a4d0b289507621a7e36a591221bf8e0e41386bb363d344949f3d40366cf6e"
  },
  {
    "slug": "liquibase",
    "group": "db-migrations",
    "ids": [
      "IDEA-061",
      "IDEA-105"
    ],
    "candidate": {
      "id": "IDEA-CAND-123-004",
      "title": "Liquibase init and diff changelog generator with preview"
    },
    "entry": "Add Liquibase; use Database/Persistence context menu or Project New > Liquibase Changelog.",
    "interaction": "Generate init/diff or empty XML/YAML changelog, choose DB/model and preview/save/include options.",
    "result": "Changelog captures schema/model migration and opens for editing.",
    "next": "Compare Database/Persistence actions, preview dialog, format/target and resulting file.",
    "bytes": 49651,
    "sha": "3eeb792d5f8aaa92f3cf7d891810d025e342ba345057aa7d4df04306f1150d8d"
  },
  {
    "slug": "message-queues",
    "group": "jms-spring-messaging",
    "ids": [
      "IDEA-053",
      "IDEA-113"
    ],
    "candidate": {
      "id": "IDEA-CAND-123-005",
      "title": "Message destination completion, Ctrl-click navigation and receiver gutter usages"
    },
    "entry": "With bundled JMS or Spring Messaging support, open sender/receiver Java code.",
    "interaction": "Complete destination names, Ctrl+click destination reference, click receiver gutter icon for usages, or inject message-broker reference via intention.",
    "result": "Queue/exchange names link sender to receiver and participate in navigation/refactoring.",
    "next": "Compare completion popup, Ctrl+click target, receiver gutter popup and Inject language/reference menu.",
    "bytes": 2060,
    "sha": "ba74340c5fe6356f06d31c05d99dc45c54e9781de03c075389562ae6f70b0691"
  },
  {
    "slug": "micronaut",
    "group": "micronaut",
    "ids": [
      "IDEA-067",
      "IDEA-071"
    ],
    "entry": "Welcome/File > New Project > Micronaut.",
    "interaction": "Choose generator URL, language/build tool/JDK, features, then create and run; use datasource icon for DB connection.",
    "result": "Micronaut project is generated with run gutter and optional DB source.",
    "next": "Compare project wizard pages, feature list, run icon and datasource quick action.",
    "bytes": 8826,
    "sha": "dd7bd4aceeaf7887ef11a848ce83ed07d26f144c9af2f6f6f7a22e1d67bda0a8"
  },
  {
    "slug": "openrewrite",
    "group": "optional-plugin-status",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open OpenRewrite help topic.",
    "interaction": "Current page is brief status/redirect, without a concrete 2026.3 UI procedure.",
    "result": "No refactoring recipe UI can be inferred from this page.",
    "next": "Check plugin and current UI separately.",
    "bytes": 662,
    "sha": "6abe1dcb106c929813cddb7eaa96c2885e7b100b3c0f7f2e56d47b3a0fa5808b"
  },
  {
    "slug": "package-search",
    "group": "optional-plugin-status",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open Package Search help topic.",
    "interaction": "Current page is brief status/redirect, without a concrete 2026.3 UI procedure.",
    "result": "No package search panel is proven by this page.",
    "next": "Check plugin availability without inferring installed parity.",
    "bytes": 511,
    "sha": "13cd37bd9a4df6da2cd4e16d57684dd49fc4fb1e5be204d944350c1dce5f30ba"
  },
  {
    "slug": "preparing-for-rest-development",
    "group": "jakarta-rest",
    "ids": [
      "IDEA-068",
      "IDEA-065"
    ],
    "entry": "Enable RESTful Web Services plugin; Welcome/File > New Jakarta EE project or existing module support.",
    "interaction": "Select JAX-RS dependency/framework facet and create project/module support.",
    "result": "REST project gains JAX-RS configuration and endpoint tooling.",
    "next": "Compare plugin gate, new/existing project branches and resulting files.",
    "bytes": 4379,
    "sha": "63a4e03e1925d932df2cd5de97a492d78db15caa1b8222c6b38d423d61bc0858"
  },
  {
    "slug": "preparing-to-develop-a-web-service",
    "group": "jakarta-soap",
    "ids": [
      "IDEA-068"
    ],
    "entry": "Enable JAX-WS plugin; New Jakarta EE project with Web Profile or add framework support to module.",
    "interaction": "Choose profile/dependencies and optional web.xml, then configure libraries in Project Structure.",
    "result": "Module gains web-services facet and libraries.",
    "next": "Compare new/existing paths, descriptor option and Project Structure.",
    "bytes": 5232,
    "sha": "bdb41559e1d97a6d31b6afbef07e3ac873c10f071214bb580cb6e4f79c9ac43d"
  },
  {
    "slug": "quarkus",
    "group": "quarkus",
    "ids": [
      "IDEA-066",
      "IDEA-071"
    ],
    "entry": "Welcome/File > New Project > Quarkus.",
    "interaction": "Set generator, language/build/JDK/extensions; create, run/debug, open Dev UI and attach datasource from config.",
    "result": "Quarkus project and dev workflow become available.",
    "next": "Compare project wizard, extension list, run/debug controls, Dev UI and datasource icon.",
    "bytes": 12542,
    "sha": "4b18a499a77ed03a64724aeb13d3f739d7a2eaa8107e6623fc8f761159aa6798"
  },
  {
    "slug": "restful-webservices",
    "group": "jakarta-rest",
    "ids": [
      "IDEA-068",
      "IDEA-065"
    ],
    "entry": "Enable Jakarta EE: RESTful Web Services JAX-RS plugin in Settings > Plugins.",
    "interaction": "Choose JAX-RS development workflow from plugin-supported project.",
    "result": "REST endpoint tooling becomes available for project.",
    "next": "Compare plugin state and linked endpoint actions.",
    "bytes": 2462,
    "sha": "ba1ef650a105060d178856b1e1063741ec2301abf703396feb5a2125dc15c36f"
  },
  {
    "slug": "reverse-engineering",
    "group": "jpa-db-reverse",
    "ids": [
      "IDEA-061",
      "IDEA-062",
      "IDEA-105"
    ],
    "entry": "Database tool window > database/table > Generate Entities from DB, or Persistence view equivalent.",
    "interaction": "Choose connection/schema, target package, options/indexes/constraints; generate entity or only missing attributes and inspect smart relationship detection.",
    "result": "JPA entities/attributes/associations are created from schema with unresolved type warnings.",
    "next": "Compare entry in both windows, Entities from DB dialog, FK relation preview, generated source and unsupported types.",
    "bytes": 41924,
    "sha": "4a47eab0904fc9cd083556c99d8e95f08de24fb8c5f433ee8b5d353434b7d217"
  },
  {
    "slug": "web-service-clients",
    "group": "jakarta-soap",
    "ids": [
      "IDEA-068"
    ],
    "entry": "Open JAX-WS client development entry after plugin is enabled.",
    "interaction": "Generate/access client stubs from WSDL and configure project support through linked procedure.",
    "result": "Client code and service references become available.",
    "next": "Compare client action, WSDL dialog and generated source.",
    "bytes": 2097,
    "sha": "f8cbfdcba4001c28ec71b612ab8e44d300e75befa7075bb5a625a2466cfc8a36"
  },
  {
    "slug": "web-services",
    "group": "jakarta-soap",
    "ids": [
      "IDEA-068",
      "IDEA-114"
    ],
    "entry": "Enable Jakarta EE WebServices JAX-WS plugin.",
    "interaction": "Follow develop-web-service linked flow for project/class/server.",
    "result": "Web service support and related actions become available.",
    "next": "Compare plugin and project action entry before implementation claim.",
    "bytes": 3475,
    "sha": "c9ebd5982a9944437b0089b1c1c28f1a7b209a97045ee8b636a13ca529758401"
  },
  {
    "slug": "web-services-reference",
    "group": "jakarta-soap-index",
    "ids": [
      "IDEA-068"
    ],
    "entry": "Open Web Services Reference help index.",
    "interaction": "Follow conceptual, procedural and reference links.",
    "result": "Index itself establishes no new installed UI action.",
    "next": "Use linked concrete topics for same-input comparison.",
    "bytes": 1150,
    "sha": "c8ca80935a5b9558d199f3e0c4b36359676e57ff4c978b74361d9ec1993a3a7b"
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
  'idea-official-body-review-addendum-122'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 945) throw new Error(`Expected 945 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-123-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.123', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-123.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  'Jakarta·JPA·데이터베이스 마이그레이션과 선택형 플러그인의 지원 조건을 구분하고 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-123.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-123.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-123.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
