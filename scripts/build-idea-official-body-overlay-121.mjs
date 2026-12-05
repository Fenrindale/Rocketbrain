import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "arquillian",
    "group": "optional-test-plugin",
    "ids": [
      "IDEA-084",
      "IDEA-114"
    ],
    "entry": "The 2026.3 page only directs users to install the separate Arquillian plugin in Settings > Plugins.",
    "interaction": "Check plugin availability and installability; the page gives no test-run procedure.",
    "result": "Arquillian support depends on the optional plugin; direct workflow remains sourced elsewhere.",
    "next": "Compare plugin listing/install prompt; no test UI parity is inferred from this page.",
    "bytes": 489,
    "sha": "6cfcf98ca04af7a02658c23da3ef9d49bc28dfd73ce0a2f8a899e89556e61f4f"
  },
  {
    "slug": "cucumber-support",
    "group": "optional-test-plugin",
    "ids": [
      "IDEA-084",
      "IDEA-114"
    ],
    "entry": "The current page directs users to Cucumber for Java/Groovy and Gherkin plugins in Settings > Plugins.",
    "interaction": "Check which plugin combination is available; procedural Cucumber UI is linked to older help.",
    "result": "Cucumber support is optional and this page gives no current run/debug steps.",
    "next": "Compare plugin availability only; use separate current sources before claiming Cucumber workflow parity.",
    "bytes": 863,
    "sha": "953364e0e18095f614ff4be4c183be40c4d1bfc3d61bd1cf0cd1b10e53f7f8c6"
  },
  {
    "slug": "cypress-custom-commands",
    "group": "web-test-editor",
    "ids": [
      "IDEA-084",
      "IDEA-106",
      "IDEA-024"
    ],
    "entry": "Open Cypress custom-command declaration or usage in the editor; Settings > Languages & Frameworks > Cypress configures resolution.",
    "interaction": "Rename a command, create missing TypeScript declaration via intention, navigate declaration and inspect Cypress-specific diagnostics.",
    "result": "Custom-command references and declarations update or resolve in editor.",
    "next": "Compare rename dialog, intention popup, declaration navigation, diagnostics and Cypress settings.",
    "bytes": 8298,
    "sha": "2d54533448908e875bc54bf78084baf0168833aabc7d948c30cd556d94487a5a"
  },
  {
    "slug": "cypress",
    "group": "web-test-project",
    "ids": [
      "IDEA-084",
      "IDEA-085",
      "IDEA-106"
    ],
    "entry": "Create a Cypress project from New Project wizard or open an existing project; use Web Inspector and test gutter/run configuration.",
    "interaction": "Insert locator from page element, run/debug tests, review results, customize locator templates or open Cypress Launchpad.",
    "result": "Cypress tests execute with browser interaction and per-test results.",
    "next": "Compare wizard, Web Inspector insertion, gutter/configuration, results, debug and Launchpad.",
    "bytes": 8739,
    "sha": "297f05f98fba2ed91030254d49bd17694098cd2fa6d66d51c6fc84f643d7276a"
  },
  {
    "slug": "local-tms",
    "group": "test-management",
    "ids": [
      "IDEA-084",
      "IDEA-085"
    ],
    "candidate": {
      "id": "IDEA-CAND-121-001",
      "title": "Local test management suites, runs and VCS sharing"
    },
    "entry": "Enable local TMS in Settings > Tools > TMS; right-click Project directory > New > New Test Suite or New Test Run.",
    "interaction": "Create suite/run files, organize cases and results, manage run status and share records through VCS.",
    "result": "A local test suite and run are stored in project files.",
    "next": "Compare TMS settings, New menu, suite/run editor, status controls and tracked files.",
    "bytes": 5089,
    "sha": "cef8e57f185e3c38a9956502c40a9c8b4c95eada86d7e58947e4953c477742ff"
  },
  {
    "slug": "playwright",
    "group": "web-test-project",
    "ids": [
      "IDEA-084",
      "IDEA-085",
      "IDEA-106"
    ],
    "entry": "Choose Playwright in New Project wizard for supported Java, JavaScript/TypeScript or Python setup.",
    "interaction": "Set build/interpreter and browser initialization, select page elements with Web Inspector, then run/debug tests and review results.",
    "result": "Playwright project and browser tests execute through IDE controls.",
    "next": "Compare language wizard branches, browser install, locator insertion, gutter, run/debug and results.",
    "bytes": 20022,
    "sha": "a23a89aea2dc2828e29f8aec0d35be4763ff824baa0474157d5d6a72754c3b42"
  },
  {
    "slug": "selenium-page-objects",
    "group": "web-test-editor",
    "ids": [
      "IDEA-084",
      "IDEA-106"
    ],
    "entry": "In Project right-click a directory > New > Selenium Page Object.",
    "interaction": "Name page object, capture browser element in Web Inspector, Add Element to Code and configure template under Editor > File and Code Templates.",
    "result": "Page Object code contains the chosen element locator.",
    "next": "Compare New popup, element picker, selector variants, code insertion and template settings.",
    "bytes": 5515,
    "sha": "cffb0d260ae5e9c2398554ad7421b733bc8e31861d498b31efe4b0d45d5d1a00"
  },
  {
    "slug": "selenium",
    "group": "web-test-project",
    "ids": [
      "IDEA-084",
      "IDEA-085",
      "IDEA-106"
    ],
    "entry": "Choose Selenium in New Project wizard from Welcome or File > New > Project.",
    "interaction": "Select Java/Kotlin/Groovy/Python, Maven/Gradle or interpreter, create project, insert Web Inspector locators and run/debug tests.",
    "result": "Selenium project executes browser tests with IDE results.",
    "next": "Compare language/build wizard branches, Web Inspector, gutter/configuration and test results.",
    "bytes": 16123,
    "sha": "94b8e929ebd96f5e00bb74a447cad03ef2f1804c6da27c2562180198def83215"
  },
  {
    "slug": "testing-frameworks",
    "group": "test-documentation-index",
    "ids": [
      "IDEA-084",
      "IDEA-114"
    ],
    "entry": "The page lists JUnit, Groovy, TestNG, Spock and optional Selenium/Cypress/Playwright support; it has no direct IDE command.",
    "interaction": "Choose a linked framework-specific procedure and account for subscription/plugin conditions.",
    "result": "The list distinguishes supported test frameworks but does not itself define run controls.",
    "next": "Use framework-specific pages for same-input UI tests; no direct action is asserted here.",
    "bytes": 1241,
    "sha": "2ea0e41ab9c7207285fc0a80b73b76ed83948911274187722ad5ea0642bcdf9f"
  },
  {
    "slug": "tms-annotations-setup",
    "group": "test-management",
    "ids": [
      "IDEA-084",
      "IDEA-085"
    ],
    "entry": "Open Settings > Tools > TMS > References From Code > Java/Kotlin, or Project > New to create a custom annotation.",
    "interaction": "Import a third-party annotation or add a custom one in TMS settings, then annotate a unit test with test-case reference.",
    "result": "Test code links to local TMS cases using configured annotations.",
    "next": "Compare annotation import/New popup, TMS settings table, code completion and linked test case.",
    "bytes": 6233,
    "sha": "b26e1ad0678e394647c70fa0711606fb955ab991d137707d9d00dce134921599"
  },
  {
    "slug": "adding-gant-scripts",
    "group": "gant-build",
    "ids": [
      "IDEA-047",
      "IDEA-073"
    ],
    "entry": "In Project right-click a directory > New > Gant Script.",
    "interaction": "Enter script name in the New Gant Script dialog and confirm.",
    "result": "A Gant script file is added to the project.",
    "next": "Compare New menu, naming dialog, file icon and created editor.",
    "bytes": 1057,
    "sha": "8e8702112965d928acfa2d2e4ba7c3db3f0bacf908c470155f2ade91bf6bd856"
  },
  {
    "slug": "ant",
    "group": "legacy-build-plugin",
    "ids": [
      "IDEA-069",
      "IDEA-070",
      "IDEA-114"
    ],
    "entry": "The 2026.3 page states Ant plugin is not bundled and its latest compatible IDE version is 2023.2.",
    "interaction": "Review Marketplace plugin compatibility; current page gives no 2026.3 Ant build UI procedure.",
    "result": "No current bundled Ant workflow is established by this page.",
    "next": "Record compatibility gap; do not treat older Ant help as 2026.3 installed UI evidence.",
    "bytes": 605,
    "sha": "381996891eb827beec0b823eff6447cd922aff7ef7de46a587eeb84415cf0bb2"
  },
  {
    "slug": "bazel-project-view",
    "group": "bazel-build",
    "ids": [
      "IDEA-071",
      "IDEA-073"
    ],
    "entry": "Open right-sidebar Bazel tool window or View > Tool Windows > Bazel; use Open project view file in editor.",
    "interaction": "Select a .bazelproject file via Project context Load Project View and inspect project subset settings.",
    "result": "The chosen Bazel project view controls loaded project content.",
    "next": "Compare right sidebar button, tool window, file editor, Load Project View and module tree.",
    "bytes": 4458,
    "sha": "f42c0be1bfcc1d9ff63e291f77f56096eb7891c5eac41cb9930eca5a3f42ccbf"
  },
  {
    "slug": "bazel-targets",
    "group": "bazel-build",
    "ids": [
      "IDEA-071",
      "IDEA-073",
      "IDEA-084"
    ],
    "entry": "Open Bazel tool window from right sidebar or View > Tool Windows > Bazel.",
    "interaction": "Search/filter targets, Jump to BUILD, copy label, run/test/build/debug from gutter, status widget or run configuration.",
    "result": "Selected Bazel target executes and output appears in Run/Debug.",
    "next": "Compare toolbar search/filter, target context actions, multi-target picker, widget and run result.",
    "bytes": 7786,
    "sha": "7b4203f96682ef60e6eca1b66046def64e21dd6a18f539f216e6adc4ca6cb7f8"
  },
  {
    "slug": "bazel",
    "group": "bazel-build",
    "ids": [
      "IDEA-071",
      "IDEA-073",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-121-002",
      "title": "Bazel project-view import, sync, targets and Starlark debugging"
    },
    "entry": "Install Bazel plugin; use Welcome Open or File > Open on workspace/project view, then View > Tool Windows > Bazel.",
    "interaction": "Load project view, respond to BUILD/WORKSPACE/MODULE.bazel sync prompt or Build and Resync Project; edit Starlark and run targets.",
    "result": "Bazel project subset indexes and targets become available.",
    "next": "Compare plugin gate, Open/project view choices, sync popup, Bazel tree and Starlark debugger.",
    "bytes": 4446,
    "sha": "7ef8e4fc6d54568f271dee135b193ec21571359f4f909dbd20a1a1416ac8c8ee"
  },
  {
    "slug": "bazelproject-reference",
    "group": "bazel-build-reference",
    "ids": [
      "IDEA-071"
    ],
    "entry": "Open .bazelproject in editor through Project/Bazel project view controls.",
    "interaction": "Edit directories, targets, imports and other documented sections.",
    "result": "The project view file defines Bazel import subset on next load/sync.",
    "next": "Compare editor syntax/completion, section validation and loaded project tree.",
    "bytes": 10177,
    "sha": "ffea8c55bea4a7db9c3e95f469a26308f30363ae6854a357a7682b5e74913b04"
  },
  {
    "slug": "gant",
    "group": "gant-build",
    "ids": [
      "IDEA-047",
      "IDEA-073"
    ],
    "entry": "Open a .gant file after installing Gant; use project file editor/run actions.",
    "interaction": "Complete Gant task names, execute whole script or selected target through Groovy run/debug configuration.",
    "result": "Gant task output appears in Run/Debug.",
    "next": "Compare file recognition, completion, target gutter/menu and run configuration.",
    "bytes": 918,
    "sha": "ca0e73b920b1db4ad8df492a6b313cf40d66928b32a9fb884b988899b6ea220e"
  },
  {
    "slug": "running-gant-targets",
    "group": "gant-build",
    "ids": [
      "IDEA-047",
      "IDEA-073"
    ],
    "entry": "Open a Gant script or its tool window and select a script/target run action.",
    "interaction": "Execute entire script or one named target.",
    "result": "Only chosen Gant tasks execute in Run output.",
    "next": "Compare script and target actions, target selector and output.",
    "bytes": 1166,
    "sha": "e494b8e122ead990a3364d8834925a9093422d87314f38e55d260b7533df1d7c"
  },
  {
    "slug": "tutorial-get-started-with-bazel",
    "group": "bazel-build",
    "ids": [
      "IDEA-071",
      "IDEA-073",
      "IDEA-084"
    ],
    "entry": "Install Bazel plugin; choose Welcome New > Project or File > New Project and select Bazel build system.",
    "interaction": "Create project, inspect Bazel tool window, run targets and resync after repository change.",
    "result": "Bazel project and targets are usable from tool window/gutter.",
    "next": "Compare wizard, right sidebar Bazel button, import tree, run actions and resync prompt.",
    "bytes": 20116,
    "sha": "b26414a7b7a4ce533563d9ef7d14bcb9ae445b6aca2953c6ff9383cd35bd62e8"
  },
  {
    "slug": "tutorial-set-value",
    "group": "java-debug",
    "ids": [
      "IDEA-080",
      "IDEA-076"
    ],
    "entry": "Debug Java to a breakpoint and open Debug > Variables tab.",
    "interaction": "Expand object, right-click field > Set value, enter compatible expression such as null, press Enter and Resume.",
    "result": "Runtime field changes and subsequent control flow uses the new value.",
    "next": "Compare Variables context menu, value editor, type validation, inline display and resumed execution.",
    "bytes": 4347,
    "sha": "d43d7db4a6dceeafbd17fbbf5c52f2a8617385c13b0ddc4bd04ed79d5d9ba745"
  },
  {
    "slug": "copyright",
    "group": "editor-copyright",
    "ids": [
      "IDEA-010",
      "IDEA-014"
    ],
    "candidate": {
      "id": "IDEA-CAND-121-003",
      "title": "Copyright profiles, file scopes and header update actions"
    },
    "entry": "Open Settings > Editor > Copyright Profiles, Copyright scope mapping or Formatting.",
    "interaction": "Create a profile with variables, assign to scopes/default and choose per-file-type comment formatting.",
    "result": "Selected files receive the configured copyright header during update/create actions.",
    "next": "Compare profile editor, scope/default list, formatting tabs and inserted header.",
    "bytes": 16697,
    "sha": "3a386fdb1d28fdc10adc890ac5fec392c8fc59f76681de43fe8b41977b84a4ca"
  },
  {
    "slug": "internationalization-and-localization",
    "group": "java-i18n",
    "ids": [
      "IDEA-037",
      "IDEA-056"
    ],
    "entry": "Open Java hard-coded string literal or .properties resource bundle in editor.",
    "interaction": "Use the hard-coded-string extraction intention and maintain locale-specific property values.",
    "result": "Code references a property key and locale bundles supply translated text.",
    "next": "Compare intention popup, properties key navigation, locale bundle grouping and code edit.",
    "bytes": 904,
    "sha": "19c05a3791a6adcbe15acb50ad9c10f96ac288a7b74c9f015fa83ecd33f7d2c0"
  },
  {
    "slug": "regex-search-and-replace-inspections",
    "group": "editor-inspections",
    "ids": [
      "IDEA-038",
      "IDEA-021"
    ],
    "entry": "Open Settings > Editor > Inspections > Add > Add RegExp Search Inspection.",
    "interaction": "Choose language, regular expression, replacement and highlighting severity in the inspection dialog.",
    "result": "Matching code is highlighted and replacement fix becomes available.",
    "next": "Compare Add menu, dialog fields, pattern matches and quick-fix.",
    "bytes": 1551,
    "sha": "21c3eb3b6c83e649080bdf631544ea1ab247ce076506570ad297e7bdc33483f0"
  },
  {
    "slug": "regular-expressions",
    "group": "editor-regex",
    "ids": [
      "IDEA-037",
      "IDEA-119"
    ],
    "entry": "Place caret on regex literal and open context actions for Explain regular expression or Edit RegExp Fragment.",
    "interaction": "Choose explanation tooltip or separate split fragment editor and inspect syntax behavior.",
    "result": "Regex semantics are explained or edited in a dedicated view.",
    "next": "Compare context action list, tooltip, split editor and synchronized literal.",
    "bytes": 10377,
    "sha": "03bc2a4ea6aa54d99cf5aaffb67a46be1ca30561a5e257dd513cee0bdd42e700"
  },
  {
    "slug": "sharing-live-templates",
    "group": "editor-templates",
    "ids": [
      "IDEA-009",
      "IDEA-112"
    ],
    "entry": "Open Settings > Editor > Live Templates, Backup and Sync, or File > Manage IDE Settings > Export/Import Settings.",
    "interaction": "Copy/paste template group, sync Code settings, or export/import template settings archive.",
    "result": "Template definitions become available in another IDE installation.",
    "next": "Compare three sharing routes, Code settings checkbox, import/export dialogs and target template list.",
    "bytes": 6048,
    "sha": "2809b29891b35fb316b5d5b2c319d1c2f8d59d06899867d3cecf49d4afc4ea02"
  },
  {
    "slug": "structural-search-and-replace-examples",
    "group": "editor-structural-search",
    "ids": [
      "IDEA-021",
      "IDEA-038"
    ],
    "entry": "Open Structural Search or Replace and enter a Java, HTML or XML pattern.",
    "interaction": "Use variable constraints/modifier panel and example patterns for statements, calls, descendants or markup; preview replacement.",
    "result": "Matching syntax trees are found and selected replacements change code.",
    "next": "Compare pattern editor, modifier panel, constraints, preview and resulting edits.",
    "bytes": 10806,
    "sha": "47d11b12411bd40e4f9d524021bd908a5de6d6a26628c386b9c2b786c2e8faea"
  },
  {
    "slug": "text-direction",
    "group": "editor-bidi",
    "ids": [
      "IDEA-001",
      "IDEA-113"
    ],
    "candidate": {
      "id": "IDEA-CAND-121-004",
      "title": "Bidirectional editor base-direction notification and View menu control"
    },
    "entry": "Open a file containing bidirectional text, or use View > BiDi Text Base Direction.",
    "interaction": "Choose direction from notification panel or View submenu.",
    "result": "Editor renders mixed-direction text with chosen base direction.",
    "next": "Compare automatic notification, View submenu, direction change and caret navigation.",
    "bytes": 1448,
    "sha": "713c05a8d44f64466a8af5b2264f687523fe2836d3d521fbcaa4d56480ec3b7b"
  },
  {
    "slug": "tutorial-finding-and-replacing-text-using-regular-expressions",
    "group": "editor-find-replace",
    "ids": [
      "IDEA-003",
      "IDEA-021"
    ],
    "entry": "Open Find/Replace in editor or Replace in Files for project scope.",
    "interaction": "Enable regex, enter capture groups/backreferences and case-conversion replacement, preview and replace.",
    "result": "Matches are replaced with captured/transformed text.",
    "next": "Compare editor versus files popup, regex toggle, preview, groups and changed results.",
    "bytes": 7648,
    "sha": "b12bbcfc4464cd87e5603082932d70a4f30530b4c7ec757647bfb501beed9cdb"
  },
  {
    "slug": "using-zen-coding-support",
    "group": "html-emmet",
    "ids": [
      "IDEA-108",
      "IDEA-009"
    ],
    "entry": "Type an Emmet abbreviation in HTML/CSS and press Tab, with settings under Editor > Emmet or Live Templates.",
    "interaction": "Choose expansion key, enable Zen template groups, surround code and navigate edit points.",
    "result": "Abbreviation expands to structured markup/style with linked edit points.",
    "next": "Compare Tab expansion, key setting, template groups, surround popup and edit navigation.",
    "bytes": 8885,
    "sha": "24db15cefa436698be8d2ac6a07af24f7e06cc30d5a841451eea5976152ebaeb"
  },
  {
    "slug": "export-files-to-html",
    "group": "file-export",
    "ids": [
      "IDEA-010",
      "IDEA-113"
    ],
    "candidate": {
      "id": "IDEA-CAND-121-005",
      "title": "Source file print and HTML export dialogs"
    },
    "entry": "Choose File > Export > Files or Selection to HTML.",
    "interaction": "Select current file, fragment or directory, output path, line numbers, class links and browser-open option.",
    "result": "Static syntax-highlighted HTML is written and optionally opened.",
    "next": "Compare menu, scope/output/options dialog, generated HTML and browser action.",
    "bytes": 1618,
    "sha": "6ff27518906b976a4c383aee5d2ee8b9124d30d606f67de1ad10d93e72fa2a67"
  },
  {
    "slug": "parse-directive",
    "group": "file-templates",
    "ids": [
      "IDEA-014"
    ],
    "entry": "Open Settings > Editor > File and Code Templates > Includes.",
    "interaction": "Create include template with name/extension/body and reference it through #parse in another template.",
    "result": "New files include the reusable content from the referenced template.",
    "next": "Compare Includes tab, Create Template popup, #parse validation and generated file.",
    "bytes": 1479,
    "sha": "d72e576093e4619a6a7eb273c48d23b4bb4ac74152685ce355d2c0fd80dd54b9"
  },
  {
    "slug": "print",
    "group": "file-print",
    "ids": [
      "IDEA-001",
      "IDEA-113"
    ],
    "entry": "Choose File > Print with file, selection or Project directory selected.",
    "interaction": "Set scope, page/font/style, headers/footers, wrapping/margins; click Print and choose printer or PDF in system dialog.",
    "result": "Selected code prints or saves as PDF with requested layout.",
    "next": "Compare Print dialog tabs, scope choices, system print/PDF window and output.",
    "bytes": 3224,
    "sha": "539505aeb6285fd472019e1fa16b680e71511fc91e8eaf4fefbf4312415eafcc"
  },
  {
    "slug": "scope-language-syntax-reference",
    "group": "project-scope",
    "ids": [
      "IDEA-038",
      "IDEA-021"
    ],
    "entry": "Open a scope pattern editor where project scopes are configured.",
    "interaction": "Compose class/file sets with location/module modifiers and logical operators.",
    "result": "The resulting named scope selects the intended files for analysis/search.",
    "next": "Compare scope pattern syntax feedback, previewed matching files and logical operators.",
    "bytes": 4134,
    "sha": "9138cab987c6c7f11bdeb9d821c3fd18939e4943fceb115b815509b0911e01a6"
  },
  {
    "slug": "handling-issues",
    "group": "vcs-issue-links",
    "ids": [
      "IDEA-090",
      "IDEA-091"
    ],
    "entry": "Open Settings > Version Control > Issue Navigation.",
    "interaction": "Add issue-ID regular expression and URL mapping for commit messages.",
    "result": "Issue references in Git commit messages become clickable links.",
    "next": "Compare Add/Edit dialog, regex/URL mapping, commit message and click target.",
    "bytes": 4676,
    "sha": "e794ac6a7b8b96fff3cd4cbae8c8b290e4191e793f652ecc618c687dbe8b0a07"
  },
  {
    "slug": "set-up-GPG-commit-signing",
    "group": "vcs-signing",
    "ids": [
      "IDEA-090"
    ],
    "candidate": {
      "id": "IDEA-CAND-121-006",
      "title": "Git commit signing key setup and signed-commit flow"
    },
    "entry": "Configure GPG environment and open Settings > Version Control > Git > Configure GPG Key.",
    "interaction": "Import or generate key, select signing key and enable commit signing.",
    "result": "New Git commits are signed with selected GPG identity.",
    "next": "Compare key picker, signing toggle, commit UI and signature verification.",
    "bytes": 6827,
    "sha": "591c5ceb2de137b50d8a05770d4b299fc3c4985a9447f095b8e954adbac3fc11"
  },
  {
    "slug": "share-code-with-gists",
    "group": "vcs-sharing",
    "ids": [
      "IDEA-095",
      "IDEA-090"
    ],
    "entry": "Select editor code, Project files/folders or console output and choose Create Gist from context menu.",
    "interaction": "Choose account/content and Secret option, then create.",
    "result": "A GitHub gist is created and its link can be opened/shared.",
    "next": "Compare context entry for three surfaces, account/secret dialog and resulting link.",
    "bytes": 1944,
    "sha": "227bb7024d62c8c428f61792ca9f382957921dc160c0aa198e9ee2537113d1b4"
  },
  {
    "slug": "share-code-with-gitlab-snippets",
    "group": "vcs-sharing",
    "ids": [
      "IDEA-095",
      "IDEA-090"
    ],
    "entry": "Select editor code or Project files/folders and choose Create Snippet from context menu.",
    "interaction": "Choose project or personal snippet, visibility, Copy URL and Open in browser options, then create.",
    "result": "A GitLab snippet is created with optional copied/opened URL.",
    "next": "Compare context menu, project/visibility fields, post-create checkboxes and link.",
    "bytes": 2811,
    "sha": "08849c4f4987b36f8b294ad605a9f425e6d4ec6aabd9330754fac27ea2412361"
  },
  {
    "slug": "use-tags-to-mark-specific-commits",
    "group": "vcs-tags",
    "ids": [
      "IDEA-090",
      "IDEA-093"
    ],
    "entry": "In Git Log right-click a commit > New Tag, or use annotated-tag dialog.",
    "interaction": "Name/tag commit, optionally annotate, reassign, jump/checkout, fetch or push tags.",
    "result": "Tag appears in Git Log and can be synchronized with remote.",
    "next": "Compare tag context/dialog, annotated branch, Log marker, fetch/push and checkout.",
    "bytes": 9340,
    "sha": "dbefdaba49a62f21d29e898c21e15f66165334ec21694d2ab166f28ecbddf3b6"
  },
  {
    "slug": "using-mercurial-integration",
    "group": "optional-vcs-plugin",
    "ids": [
      "IDEA-090",
      "IDEA-114"
    ],
    "entry": "The current page directs users to install the separate Mercurial plugin in Settings > Plugins.",
    "interaction": "Check plugin availability; current procedural help is linked to an older IDE version.",
    "result": "No bundled Mercurial UI procedure is established by this 2026.3 page.",
    "next": "Compare plugin listing only; do not infer installed Mercurial parity from historical docs.",
    "bytes": 669,
    "sha": "bffe25522f2d1734a5999093dda5cd784b09d917805f65712d52944bd2076588"
  },
  {
    "slug": "using-perforce-integration",
    "group": "optional-vcs-plugin",
    "ids": [
      "IDEA-090",
      "IDEA-114"
    ],
    "entry": "The current page directs users to install the separate Perforce plugin in Settings > Plugins.",
    "interaction": "Check plugin availability; current procedural help is linked to an older IDE version.",
    "result": "No bundled Perforce UI procedure is established by this 2026.3 page.",
    "next": "Compare plugin listing only; do not infer installed Perforce parity from historical docs.",
    "bytes": 670,
    "sha": "cc7087d670c9556a0d4a9f58dea69a45ff87069a1ce6c2f27181fecea7aa9145"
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
  'idea-official-body-review-addendum-120'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 865) throw new Error(`Expected 865 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-121-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.121', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-121.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  '테스트·Bazel/Gant 빌드, 디버거 변수 수정·편집기·VCS 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-121.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-121.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-121.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
