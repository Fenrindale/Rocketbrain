import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "actionscript-flex-and-air",
    "group": "plugin-index",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open the ActionScript/Flex/AIR help landing page or Settings > Plugins.",
    "interaction": "Follow the plugin install or linked feature procedure.",
    "result": "The index itself has no unique in-product result.",
    "next": "Inspect linked concrete workflow before making an installed parity claim.",
    "bytes": 1155,
    "sha": "1fd5bc9c5ccc4c462e6f59f8071d827b55ffa8016979bd8f06f004edbdc7a10e"
  },
  {
    "slug": "add-ruby-module",
    "group": "ruby-project",
    "ids": [
      "IDEA-071",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-130-001",
      "title": "Ruby module creation and interpreter selection"
    },
    "entry": "Project tree root context > New > Module > Ruby.",
    "interaction": "Choose module directory and sample code, then configure Ruby interpreter in Project Structure.",
    "result": "Ruby module and source folder appear in the project tree.",
    "next": "Compare New Module wizard, optional sample choice, tree and interpreter page.",
    "bytes": 2847,
    "sha": "48dd19af1f1ea7d916d620a2913aa2c568e00a5f093746d9f6d2b20411e34fe3"
  },
  {
    "slug": "coffeescript",
    "group": "web-tooling",
    "ids": [
      "IDEA-108",
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > CoffeeScript/File Watchers; open .coffee file.",
    "interaction": "Set compiler File Watcher, edit CoffeeScript and open generated JavaScript preview.",
    "result": "Watcher compiles and generated JavaScript opens read-only in split view.",
    "next": "Compare plugin gate, watcher fields, editor preview placement and output.",
    "bytes": 18362,
    "sha": "5a9140e2877ccbca52927a1e03008882def9b3e06c1cc668f84f659966750c9a"
  },
  {
    "slug": "coldfusion-support",
    "group": "plugin-index",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open the ColdFusion help landing page or Settings > Plugins.",
    "interaction": "Follow the plugin install or linked feature procedure.",
    "result": "The index itself has no unique in-product result.",
    "next": "Inspect linked concrete workflow before making an installed parity claim.",
    "bytes": 491,
    "sha": "e1650597c13c9135c38d56b8d1e347fb827a345a582991f08aebd96a70d3f553"
  },
  {
    "slug": "configuring-language-interpreter",
    "group": "ruby-project",
    "ids": [
      "IDEA-071",
      "IDEA-114"
    ],
    "entry": "File > Project Structure > Modules > Ruby Interpreters.",
    "interaction": "Select detected/local/custom environment, version manager or remote interpreter; use Run Anything to switch.",
    "result": "Selected Ruby SDK and gems apply to project/module.",
    "next": "Compare interpreter branches, add dialog, status and Run Anything selector.",
    "bytes": 21686,
    "sha": "0dea477b22c31586da2f17b8790e00aeb45e341a96a68f862dc8d377af7f6eac"
  },
  {
    "slug": "create-your-first-android-application",
    "group": "plugin-index",
    "ids": [
      "IDEA-071",
      "IDEA-114"
    ],
    "entry": "Open the Android help landing page or Settings > Plugins.",
    "interaction": "Follow the plugin install or linked feature procedure.",
    "result": "The index itself has no unique in-product result.",
    "next": "Inspect linked concrete workflow before making an installed parity claim.",
    "bytes": 744,
    "sha": "920495340bace5dc1769ae2f32466ea8d10e44e1e1aeb13dce5c3a9459e6e97e"
  },
  {
    "slug": "creating-and-running-your-first-language-project",
    "group": "ruby-project",
    "ids": [
      "IDEA-071",
      "IDEA-073"
    ],
    "entry": "Welcome/File > New Project > Ruby.",
    "interaction": "Select interpreter, create project and Ruby file/class, then Run selected script.",
    "result": "Project tree, editor and Run output appear.",
    "next": "Compare new-project wizard, file/class menu, gutter run and Run pane.",
    "bytes": 3914,
    "sha": "8cc0816d41b38969d33bd349a4b374514799fe77302aabecc5c974f29ab70d37"
  },
  {
    "slug": "erlang",
    "group": "plugin-index",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open the Erlang help landing page or Settings > Plugins.",
    "interaction": "Follow the plugin install or linked feature procedure.",
    "result": "The index itself has no unique in-product result.",
    "next": "Inspect linked concrete workflow before making an installed parity claim.",
    "bytes": 600,
    "sha": "34087dc0394230a16b01d6178948f444402dd86ae91a00232dd8dd88ea4afc5d"
  },
  {
    "slug": "get-started",
    "group": "ruby-import",
    "ids": [
      "IDEA-071",
      "IDEA-090",
      "IDEA-015"
    ],
    "candidate": {
      "id": "IDEA-CAND-130-002",
      "title": "Imported Rails clone-to-navigation setup flow"
    },
    "entry": "Welcome > Clone Repository.",
    "interaction": "Choose Git, enter URL and target, clone, accept project trust, wait for analysis, select interpreter and install gems; use Ctrl+click and Run Anything for rake.",
    "result": "Imported Rails project shows indexing, navigation targets, dependencies and Run output.",
    "next": "Compare clone fields/progress, trust, analysis status, Ctrl+click target and Run Anything dialogs.",
    "bytes": 27801,
    "sha": "54cfcd858bf0767db5683e58b6104598b1e33f2e3770ee23e1762d6d84a9c380"
  },
  {
    "slug": "j2me",
    "group": "plugin-index",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open the J2ME help landing page or Settings > Plugins.",
    "interaction": "Follow the plugin install or linked feature procedure.",
    "result": "The index itself has no unique in-product result.",
    "next": "Inspect linked concrete workflow before making an installed parity claim.",
    "bytes": 706,
    "sha": "5f9452a2b1ff969f194967afd39edcf2a10afdfa4f8a57bebfcdae7fd2580019"
  },
  {
    "slug": "jade",
    "group": "web-tooling",
    "ids": [
      "IDEA-108",
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > Pug/Jade and File Watchers.",
    "interaction": "Configure Pug executable, edit template and compile through watcher.",
    "result": "Generated HTML follows source edits.",
    "next": "Compare plugin gate, watcher setup and generated output.",
    "bytes": 5078,
    "sha": "a6252360f2458b59e39c496801ca009f6408a2b040b21426b3e6083f7bf2002a"
  },
  {
    "slug": "php-specific-guidelines",
    "group": "php-project",
    "ids": [
      "IDEA-071",
      "IDEA-073",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-130-003",
      "title": "PHP project wizard and plugin lifecycle"
    },
    "entry": "Welcome/File > New Project > PHP or File > Open/Clone.",
    "interaction": "Install PHP plugin, select PHP environment, optional composer.json, code, run/debug/test and deploy.",
    "result": "PHP project and run configurations appear.",
    "next": "Compare plugin gate, new/open/clone wizard, composer option and run surfaces.",
    "bytes": 12129,
    "sha": "9177fae0a59347b38e2a2b25934c3604d6bfbfe89ec0c5f0a11b7d4857b6adda"
  },
  {
    "slug": "php",
    "group": "plugin-index",
    "ids": [
      "IDEA-114",
      "IDEA-071"
    ],
    "entry": "Open the PHP help landing page or Settings > Plugins.",
    "interaction": "Follow the plugin install or linked feature procedure.",
    "result": "The index itself has no unique in-product result.",
    "next": "Inspect linked concrete workflow before making an installed parity claim.",
    "bytes": 2637,
    "sha": "b45a833ec5ea797f9df79b253e438f13dbbb58e3db0f61db92114f4a9316141a"
  },
  {
    "slug": "product-educational-tools",
    "group": "plugin-workflow",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > JetBrains Academy; File > Learn and Teach.",
    "interaction": "Install/enable plugin and choose a course/project.",
    "result": "Educational project opens with learning tool window.",
    "next": "Compare menu, plugin entry and learning window.",
    "bytes": 2102,
    "sha": "5e11106a1899709eaf067f30d1cf4f3b7559f95d56932426841e36f7ff4b511c"
  },
  {
    "slug": "protractor",
    "group": "javascript-test",
    "ids": [
      "IDEA-084",
      "IDEA-085",
      "IDEA-106"
    ],
    "entry": "Run > Edit Configurations > Protractor or Project test file context.",
    "interaction": "Choose Node/interpreter and config, run/debug test, Go to Test Subject, jump from Test Runner to source.",
    "result": "Test Runner reports suite and source navigation.",
    "next": "Compare configuration fields, context run, test/subject navigation and debug result.",
    "bytes": 7141,
    "sha": "ea69d29dcaf859e61e1efbfbdeeab3f787b3f3ff62f3f430a018ed859f6bea6a"
  },
  {
    "slug": "reference-keymap-mac-default",
    "group": "keymap-reference",
    "ids": [
      "IDEA-113"
    ],
    "entry": "Settings > Keymap > macOS preset; official macOS keymap reference.",
    "interaction": "Inspect action groups and switch keymap preset; Windows target has distinct bindings.",
    "result": "Action bindings change with preset.",
    "next": "Compare preset picker and representative actions; do not use macOS list as Windows mapping.",
    "bytes": 16067,
    "sha": "14c23981737b24153b71fd9b8caff656b06176b67599b73e9471edd86eac57f4"
  },
  {
    "slug": "ruby-plugin",
    "group": "plugin-workflow",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > Ruby.",
    "interaction": "Install/enable Ruby plugin and reopen project.",
    "result": "Ruby project/interpreter actions become available.",
    "next": "Compare plugin details, install/restart and visible project entries.",
    "bytes": 1975,
    "sha": "381a6bfad3565b7637004021ab7a251ba339c40fa996f26faacbb4b0f0985113"
  },
  {
    "slug": "rust-plugin",
    "group": "rust-project",
    "ids": [
      "IDEA-071",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-130-004",
      "title": "Rust Cargo create/open/clone and trust flow"
    },
    "entry": "Settings > Plugins > Rust; Welcome/File > New Project or File > Open Cargo.toml.",
    "interaction": "Install plugin/toolchain, create Cargo template or open/clone existing Cargo project and choose Trust/Safe Mode.",
    "result": "Cargo project tree, Rust references and build actions appear.",
    "next": "Compare plugin/toolchain gate, create/open/clone branches, trust dialog and project indexing.",
    "bytes": 28588,
    "sha": "8f00bedcc49f9b77c0d6e1fc1f6f2ebe1e040069211015fe7f6cf36056f755b0"
  },
  {
    "slug": "seam",
    "group": "plugin-index",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open the Seam help landing page or Settings > Plugins.",
    "interaction": "Follow the plugin install or linked feature procedure.",
    "result": "The index itself has no unique in-product result.",
    "next": "Inspect linked concrete workflow before making an installed parity claim.",
    "bytes": 480,
    "sha": "caa05bb85d6c9793b01c212d934da575469b733ad7e69ec2484bea2a371a700d"
  },
  {
    "slug": "set-up-a-jruby-integration",
    "group": "ruby-project",
    "ids": [
      "IDEA-071",
      "IDEA-114"
    ],
    "entry": "File > Project Structure > Modules.",
    "interaction": "Add JRuby support and browse to JRuby executable.",
    "result": "Module receives JRuby runtime configuration.",
    "next": "Compare module dialog, executable picker and applied interpreter.",
    "bytes": 2172,
    "sha": "f3b1080707b0beb559fd884c1ab50fd376d08b52ea9a2ef469c96d7bcc7466cd"
  },
  {
    "slug": "shebang-scripts",
    "group": "script-run",
    "ids": [
      "IDEA-073",
      "IDEA-075"
    ],
    "entry": "Open executable script with shebang.",
    "interaction": "Write interpreter directive, run via gutter/context, or debug with configured interpreter.",
    "result": "Script output or debugger opens.",
    "next": "Compare gutter, context Run/Debug, interpreter selection and output.",
    "bytes": 3197,
    "sha": "94b7e5c194bdd5f4a039d35cb097e01338187dc4054795ae9d2e136b207f3ea5"
  },
  {
    "slug": "shell-scripts",
    "group": "script-run",
    "ids": [
      "IDEA-073",
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > Shell Script; open .sh file.",
    "interaction": "Configure file pattern, click gutter Run or create Shell Script run configuration for file/command.",
    "result": "Run tool window shows shell output.",
    "next": "Compare plugin gate, file recognition, gutter menu and two config branches.",
    "bytes": 5981,
    "sha": "7fbea62d62285f8d5dea5c0ebaca747cf191636993be437a27af37d303fafaa5"
  },
  {
    "slug": "specific-javascript-refactorings",
    "group": "web-refactor",
    "ids": [
      "IDEA-024",
      "IDEA-027",
      "IDEA-029",
      "IDEA-033"
    ],
    "entry": "Caret on JavaScript symbol > Refactor menu.",
    "interaction": "Move symbol, pull members up, rename with scope/text options, or extract construct.",
    "result": "Imports/references update with preview where offered.",
    "next": "Compare symbol-sensitive menu, destination dialog, rename scope and preview.",
    "bytes": 53906,
    "sha": "e31f9290d620701e08950027e6398889e7dee1c9bd6646cd9d1b0d76d99ed295"
  },
  {
    "slug": "specific-typescript-refactorings",
    "group": "web-refactor",
    "ids": [
      "IDEA-024",
      "IDEA-029",
      "IDEA-033"
    ],
    "entry": "Caret on TypeScript symbol > Refactor menu.",
    "interaction": "Move/pull members, rename including text occurrences, or introduce parameter with initialization choices.",
    "result": "TypeScript declarations and references transform.",
    "next": "Compare dialog variants, search-text checkbox, parameter mode and preview.",
    "bytes": 60279,
    "sha": "db807635826e5367cc8f91b03059b341a23729f9776ddacb44b12bcdc74d6787"
  },
  {
    "slug": "style-sheets",
    "group": "plugin-index",
    "ids": [
      "IDEA-108"
    ],
    "entry": "Open the Style Sheets help landing page or Settings > Plugins.",
    "interaction": "Follow the plugin install or linked feature procedure.",
    "result": "The index itself has no unique in-product result.",
    "next": "Inspect linked concrete workflow before making an installed parity claim.",
    "bytes": 569,
    "sha": "e3914cbb5d2a5f77dbfb146dda686a087b48c16d2d7c193ff1b30656ba3518fc"
  },
  {
    "slug": "tailwind-css",
    "group": "web-tooling",
    "ids": [
      "IDEA-108",
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > Tailwind CSS; Languages & Frameworks > Style Sheets > Tailwind CSS.",
    "interaction": "Configure language server, complete class names, hover to preview CSS or open Documentation tool window.",
    "result": "CSS preview and completions follow framework config.",
    "next": "Compare plugin gate, language-server status widget, hover popup and Documentation placement.",
    "bytes": 12385,
    "sha": "d958489e48c0858daee948c92f8bae432e8c7910ced70178689dea262580db44"
  },
  {
    "slug": "tapestry",
    "group": "plugin-index",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open the Tapestry help landing page or Settings > Plugins.",
    "interaction": "Follow the plugin install or linked feature procedure.",
    "result": "The index itself has no unique in-product result.",
    "next": "Inspect linked concrete workflow before making an installed parity claim.",
    "bytes": 670,
    "sha": "f12dbf143e376765581e8b43500df54cde005210e9d7f57ca37075222862ca76"
  },
  {
    "slug": "transpiling-compass-to-css",
    "group": "web-tooling",
    "ids": [
      "IDEA-108",
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > Compass/File Watchers; Tools > File Watchers.",
    "interaction": "Create or open Compass project, enable support through intention, set executable/conf.rb and watcher.",
    "result": "SCSS/Sass compiles to CSS in configured location.",
    "next": "Compare plugin gate, intention popup, wizard and watcher output.",
    "bytes": 9113,
    "sha": "44088bb76149eee43dbdb0ab87b306ee63a940b4d9a51546fa13070392870f1b"
  },
  {
    "slug": "transpiling-sass-less-and-scss-to-css",
    "group": "web-tooling",
    "ids": [
      "IDEA-108",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-130-005",
      "title": "Configurable style preprocessor File Watchers"
    },
    "entry": "Settings > Tools > File Watchers.",
    "interaction": "Choose Sass/SCSS/Less/PostCSS watcher, compiler path, scope, trigger and output location.",
    "result": "Saved source produces CSS and errors in configured output.",
    "next": "Compare watcher add menu, fields, per-scope trigger and generated file.",
    "bytes": 43532,
    "sha": "db23c7db1650d49f76c9d7c972bad979379c2ae5bcbf618aec3eda92dc06c857"
  },
  {
    "slug": "transpiling-stylus-to-css",
    "group": "web-tooling",
    "ids": [
      "IDEA-108",
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > Stylus/File Watchers; Tools > File Watchers.",
    "interaction": "Set compiler watcher, then adjust syntax color/code style for Stylus.",
    "result": "Stylus source compiles to CSS with editor support.",
    "next": "Compare plugin gate, watcher fields, color/code style pages and output.",
    "bytes": 6239,
    "sha": "60713a1654a4141515e93a0e9cd013eadd235399b48c4f058ffab45dee764130"
  },
  {
    "slug": "typescript-support",
    "group": "typescript-project",
    "ids": [
      "IDEA-071",
      "IDEA-106",
      "IDEA-107"
    ],
    "entry": "Welcome/File > New Project > Empty Project or File > Open/Clone existing TypeScript app.",
    "interaction": "Choose project trust, configure TypeScript language service, verify file or whole project and open Problems.",
    "result": "TypeScript errors and fixes appear in editor/Problems.",
    "next": "Compare create/open/clone, Safe Mode, service config, inspection widget and Problems.",
    "bytes": 51022,
    "sha": "6710be4c09351c9f15c6f72ea9c5ffbf7e256ffa136a1b6caa0ff0cdc32fe3ad"
  },
  {
    "slug": "uninstall",
    "group": "installer-lifecycle",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Windows Apps & Features or JetBrains Toolbox instance menu.",
    "interaction": "Choose Uninstall for standalone or Toolbox-managed IDE; follow data removal choices.",
    "result": "Installed application is removed according to selected branch.",
    "next": "Compare Rocketbrain installer uninstall entry and retained-data prompt only after installed inspection.",
    "bytes": 3841,
    "sha": "be07d23355888627b9a18d43ca79a498f2f4b8d125128e0564f4fe83f9505f3b"
  },
  {
    "slug": "using-bower-package-manager",
    "group": "web-tooling",
    "ids": [
      "IDEA-114",
      "IDEA-107"
    ],
    "entry": "Settings > Plugins > Bower; Languages & Frameworks > JavaScript > Bower.",
    "interaction": "Configure bower.json and Bower executable; add/upgrade/remove package in Available Packages dialog.",
    "result": "Project dependencies and bower.json update.",
    "next": "Compare plugin gate, settings, package picker and package list changes.",
    "bytes": 4826,
    "sha": "c82693c303d4a010374b949ca1d699cdcbfdf5d06302ff85cf93becab6a4369a"
  },
  {
    "slug": "using-grunt-task-runner",
    "group": "web-build",
    "ids": [
      "IDEA-071",
      "IDEA-073"
    ],
    "candidate": {
      "id": "IDEA-CAND-130-006",
      "title": "Grunt task tree and run/debug UI"
    },
    "entry": "Project Gruntfile.js context > Show Grunt Tasks or Grunt tool window.",
    "interaction": "Attach Gruntfile, sort/rebuild task tree, run/default/multiple tasks or jump to definition, configure debug.",
    "result": "Task tree and Run/Debug output appear.",
    "next": "Compare Grunt window toolbar, file picker, context run and definition navigation.",
    "bytes": 13790,
    "sha": "a154c0a85d3e2e1dc3f0df3483cc2661f74a5649d8cdb5bb0167c22a9a7fa571"
  },
  {
    "slug": "using-gulp-task-runner",
    "group": "web-build",
    "ids": [
      "IDEA-071",
      "IDEA-073"
    ],
    "entry": "Project Gulpfile.js context > Show Gulp Tasks or Gulp tool window.",
    "interaction": "Attach Gulpfile, sort/rebuild task tree, run/default/multiple tasks or navigate definition.",
    "result": "Task tree and Run output appear.",
    "next": "Compare Gulp window toolbar, file picker, Run menu and source jump.",
    "bytes": 13578,
    "sha": "c38eaa82e427990d78e584579fd875377ede13fddf70585294df033cec7b1b20"
  },
  {
    "slug": "using-phonegap-cordova",
    "group": "mobile-web",
    "ids": [
      "IDEA-071",
      "IDEA-073",
      "IDEA-114"
    ],
    "entry": "File > New > Project > JavaScript > PhoneGap/Cordova or open existing project.",
    "interaction": "Install Cordova plugin, configure executable and project trust, choose Run configuration command.",
    "result": "Generated/opened mobile-web app runs with selected command.",
    "next": "Compare plugin gate, template wizard, Safe Mode, command picker and output.",
    "bytes": 10383,
    "sha": "0cabe5d85ff2ec67378aae13a236a4c1b1a4dde24ff6d6ed06bce07603278983"
  },
  {
    "slug": "using-postfix-templates",
    "group": "web-editor",
    "ids": [
      "IDEA-009",
      "IDEA-113"
    ],
    "entry": "Settings > Editor > General > Postfix Completion.",
    "interaction": "Enable/disable templates, create from scratch/existing, change expansion key and apply in JavaScript editor.",
    "result": "Postfix expression expands into selected template.",
    "next": "Compare settings list, add/copy dialogs, expansion key and editor popup.",
    "bytes": 5494,
    "sha": "9cf061b70013ca188752b660d55d4ea20e05146842c7695989b78a79dee166f5"
  },
  {
    "slug": "using-product-as-the-vim-editor",
    "group": "plugin-keymap",
    "ids": [
      "IDEA-113",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-130-007",
      "title": "IdeaVim mode and action-keymap interaction"
    },
    "entry": "Settings > Plugins > IdeaVim; Settings > Editor > Vim or status-bar IdeaVim widget.",
    "interaction": "Enable plugin, choose shortcut handling, create/edit .ideavimrc and map IDE action IDs.",
    "result": "Editor switches Vim modes and mapped actions execute.",
    "next": "Compare plugin gate, status widget, shortcut preference, mode and action ID lookup.",
    "bytes": 6175,
    "sha": "1264c388f69bf9617fd3e51e3dc411d45c8e7b17d3c1de7d6c92a6f0499b02a2"
  },
  {
    "slug": "using-ssh-keys",
    "group": "vcs-auth",
    "ids": [
      "IDEA-090",
      "IDEA-096"
    ],
    "entry": "Git clone/SSH connection authentication prompt.",
    "interaction": "Select SSH key/agent configuration and retry authenticated clone or remote operation.",
    "result": "Git/SSH operation authenticates with selected key.",
    "next": "Compare auth prompt, key/agent branch and error feedback.",
    "bytes": 1828,
    "sha": "b7a136982b3486335dda570614e96aed4a8b8dfd8559b4890ab604fdc8929fbe"
  },
  {
    "slug": "using-stylelint-code-quality-tool",
    "group": "web-inspection",
    "ids": [
      "IDEA-038",
      "IDEA-108",
      "IDEA-114"
    ],
    "entry": "Settings > Languages & Frameworks > Style Sheets > Stylelint.",
    "interaction": "Enable linter, choose config, auto-fix on save or invoke Stylelint: Fix current file via intention.",
    "result": "CSS warnings/fixes appear in editor or save.",
    "next": "Compare settings, config picker, save toggle, intention and diagnostics.",
    "bytes": 9103,
    "sha": "af217b7ff1760566c62c65fcfe6bf0f6d011cdb6d60e5ecaae5aa8d1c7a44ff9"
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
  'idea-official-body-review-addendum-127',
  'idea-official-body-review-addendum-128',
  'idea-official-body-review-addendum-129'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 1225) throw new Error(`Expected 1225 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-130-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.130', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-130.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  'Ruby·PHP·Rust 가져오기, 웹 빌드·테스트·편집기 확장 문서 40개의 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-130.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-130.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-130.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
