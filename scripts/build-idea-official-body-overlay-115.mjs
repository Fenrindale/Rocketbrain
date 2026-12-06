import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "guided-tour-around-the-user-interface",
    "group": "ui-shell",
    "ids": [
      "IDEA-001",
      "IDEA-002",
      "IDEA-113"
    ],
    "entry": "Open a project; use View > Appearance for Navigation Bar, Toolbar or Status Bar, and View > Tool Windows for panels.",
    "interaction": "Focus navigation with Alt+Home, open Project with Alt+1 or Terminal with Alt+F12, use Generate/Refactor/VCS popups and reorder status widgets or tool-window buttons.",
    "result": "Header widgets, editor, bars, tool windows, context menus, popups and status bar occupy their documented positions and respond to context.",
    "next": "Compare default shell and View visibility results; exercise Alt+Home, Alt+1, Alt+F12, F12, Alt+Insert, Ctrl+Alt+Shift+T and Alt+backtick in their documented contexts.",
    "bytes": 14800,
    "sha": "220f7fcdda7c617ab0de71bc08923bdf7282346a67496cc68474dbb52b5e0bf0"
  },
  {
    "slug": "new-ui",
    "group": "ui-shell",
    "ids": [
      "IDEA-001",
      "IDEA-113"
    ],
    "entry": "Open Settings > Appearance & Behavior > Appearance or View > Appearance > Main Menu.",
    "interaction": "Choose main-menu placement, add actions to the main toolbar, toggle tool-window names, move tool-window icons and change Navigation Bar or Compact Mode.",
    "result": "The header, stripes, navigation bar and compact spacing reflect the selected layout options.",
    "next": "Compare menu-placement dropdown, toolbar context menu, tool-window names/splits, More button, Navigation Bar and Compact Mode.",
    "bytes": 9930,
    "sha": "9953604a39e6d30a6ffe03c4552c50097c341037c14981d84b9ef124e0fc59d0"
  },
  {
    "slug": "ide-viewing-modes",
    "group": "ui-view-mode",
    "ids": [
      "IDEA-001"
    ],
    "candidate": {
      "id": "IDEA-CAND-115-001",
      "title": "Full Screen, Distraction-free, Presentation, Zen and Compact view modes"
    },
    "entry": "Open View > Appearance, or View > Quick Switch Scheme (Ctrl+backtick) > View Mode.",
    "interaction": "Enter or exit Full Screen, Distraction-free, Presentation, Zen or Compact mode; also find the action with Ctrl+Shift+A.",
    "result": "The editor, toolbars, tabs and window frame change according to the chosen mode and restore on exit.",
    "next": "Compare View menu, quick-switch popup and Find Action entry for each mode, including restoration.",
    "bytes": 3749,
    "sha": "f6955d4e46613844c21ab7ff10b34eb36aa9532b3ce1d893a956d25a27f966bb"
  },
  {
    "slug": "ide-zoom-level",
    "group": "ui-view-mode",
    "ids": [
      "IDEA-001",
      "IDEA-113"
    ],
    "entry": "Open View > Appearance > Zoom IDE.",
    "interaction": "Preview preset scale values in the popup, choose a level, zoom in/out or reset with mapped actions.",
    "result": "All IDE controls and text scale together to the selected level.",
    "next": "Compare Zoom IDE popup preview, preset selection, zoom actions and reset behavior.",
    "bytes": 2835,
    "sha": "e1a774ef4e3f7bbdc9661d5235e7cd08e49d839cd27a9b1cf33f04040193b0f3"
  },
  {
    "slug": "inline-dialogs",
    "group": "java-refactor-ui",
    "ids": [
      "IDEA-027",
      "IDEA-033"
    ],
    "entry": "Place the caret on a supported symbol and choose Refactor > Inline from menu or context menu.",
    "interaction": "Use the context-specific Inline Variable, Anonymous Class, Method, Super Class or Parameter dialog; choose occurrence scope and preview/apply.",
    "result": "The selected declaration or usage is replaced according to the dialog choices.",
    "next": "Compare each supported symbol's Inline dialog fields, occurrence choice, Preview and resulting edits.",
    "bytes": 4659,
    "sha": "8663b3f58324eff41a2c779418c92427961b2f243710ccf87846a1af8c4d1ad0"
  },
  {
    "slug": "notifications",
    "group": "ui-notification",
    "ids": [
      "IDEA-001"
    ],
    "candidate": {
      "id": "IDEA-CAND-115-002",
      "title": "Per-event notification balloons and Notifications timeline"
    },
    "entry": "Open Settings > Appearance & Behavior > Notifications or the Notifications tool window.",
    "interaction": "Choose each event group's popup type, tool-window visibility, sound and location; inspect balloons and timeline.",
    "result": "Events appear as configured balloons and/or entries in Notifications.",
    "next": "Compare event-group settings, Balloon/Sticky/No popup choices, corner location and timeline actions.",
    "bytes": 7439,
    "sha": "9d92446cd7754d041b227bb2a9e41a5fd24ef9d81276bc8309c1b61726bbb185"
  },
  {
    "slug": "presentation-assistant",
    "group": "ui-presentation",
    "ids": [
      "IDEA-001",
      "IDEA-113"
    ],
    "candidate": {
      "id": "IDEA-CAND-115-003",
      "title": "Presentation Assistant action and shortcut popup"
    },
    "entry": "Enable View > Appearance > Presentation Assistant.",
    "interaction": "Invoke IDE actions and customize popup appearance under Settings > Appearance & Behavior > Presentation Assistant.",
    "result": "An on-screen popup displays the invoked action name and shortcut.",
    "next": "Compare enable toggle, popup position/style and action/shortcut text after keyboard and menu actions.",
    "bytes": 2909,
    "sha": "9db4834394131910e5a73a31fd62ba5d83deefc7f5a73e7510116e6e8dd90579"
  },
  {
    "slug": "setting-background-image",
    "group": "ui-appearance",
    "ids": [
      "IDEA-001",
      "IDEA-113"
    ],
    "candidate": {
      "id": "IDEA-CAND-115-004",
      "title": "Configurable editor and tool-window background image"
    },
    "entry": "Open Settings > Appearance & Behavior > Appearance > Background Image or right-click an image and choose Set Background Image.",
    "interaction": "Choose image, target area and display settings in the Background Image dialog.",
    "result": "The chosen image appears behind editor or tool-window content as configured.",
    "next": "Compare settings button, image context action, dialog controls and editor/tool-window result.",
    "bytes": 2689,
    "sha": "d2dff00a4ce5849bfea1404100ac9977a630cf063fc3080bbbcfee4bb8150994"
  },
  {
    "slug": "sticky-lines",
    "group": "editor-view",
    "ids": [
      "IDEA-012",
      "IDEA-019"
    ],
    "entry": "Scroll within a long source file or open Settings > Editor > General > Sticky Lines.",
    "interaction": "Click a sticky declaration line to navigate; configure maximum lines or disable by language using settings or sticky-line context menu.",
    "result": "Enclosing symbols remain at the editor top while scrolling, subject to the selected settings.",
    "next": "Compare sticky-line click/context menu, maximum count and language-specific disablement.",
    "bytes": 3783,
    "sha": "56e4d41d27a73a64ce33ee003e3cff9bf14037e04627de21b643b4822bfdf88c"
  },
  {
    "slug": "inlay-hints",
    "group": "editor-view",
    "ids": [
      "IDEA-012"
    ],
    "entry": "Open Settings > Editor > Inlay Hints or right-click an existing hint.",
    "interaction": "Enable or disable hint groups and configure hint color and style.",
    "result": "Parameter and other language-specific hints appear or disappear in the editor.",
    "next": "Compare hint context menu, category checkboxes, style controls and resulting code view.",
    "bytes": 4602,
    "sha": "4c2f03ec2c1eaf90db29a7218155d3f048d403e601a5f67df69c9c3ea9e67851"
  },
  {
    "slug": "multicursor",
    "group": "editor-input",
    "ids": [
      "IDEA-005",
      "IDEA-113"
    ],
    "entry": "Use Alt+Shift+Click in an editor, select text and press Alt+J, or toggle Edit > Column Selection Mode (Alt+Shift+Insert).",
    "interaction": "Add/remove carets, select next/all occurrences, create rectangular selections and type or paste across carets.",
    "result": "The same edit applies to each caret; the Column status indicator reflects rectangular mode.",
    "next": "Compare Alt+Shift+Click, double Ctrl plus arrows, Alt+J, Ctrl+Alt+Shift+J, Alt+Shift+Insert and Esc across editor states.",
    "bytes": 14270,
    "sha": "d52a05d1374fb4ec021e239b2d7d9fc56e7a6ebc61163e9e5293115704d793d3"
  },
  {
    "slug": "running-anything",
    "group": "run-popup",
    "ids": [
      "IDEA-003",
      "IDEA-073",
      "IDEA-113"
    ],
    "candidate": {
      "id": "IDEA-CAND-115-005",
      "title": "Run Anything popup for configurations, commands, projects and HTTP requests"
    },
    "entry": "Press Ctrl twice or add Run Anything through the main-toolbar customization menu.",
    "interaction": "Search run configurations, commands, recent projects or named HTTP requests; hold Shift for debug or environment selection, or Alt for current-file working directory.",
    "result": "The chosen target runs or opens through the appropriate tool and popup context.",
    "next": "Compare double-Ctrl popup, suggestion list, Shift/Alt branches, context selector and toolbar action.",
    "bytes": 5127,
    "sha": "1ed64928c408da539ff4980b9e5e47c4bc55893a7a2a5041aabfbbbef5750d68"
  },
  {
    "slug": "terminal-emulator",
    "group": "terminal-ui",
    "ids": [
      "IDEA-101"
    ],
    "entry": "Open View > Tool Windows > Terminal or press Alt+F12.",
    "interaction": "Create local, predefined or SSH sessions, switch tabs, run commands and configure shell/completion/layout settings.",
    "result": "Command output appears in a managed terminal session with the selected working environment.",
    "next": "Compare Terminal button and Alt+F12, new-session selector, tab/layout menu, command completion and settings.",
    "bytes": 22040,
    "sha": "d27b55d0b6b01587a052fc7fad80ef87e480e6e99187a942209626ca2a34599e"
  },
  {
    "slug": "examining-suspended-program",
    "group": "debugger-ui",
    "ids": [
      "IDEA-075",
      "IDEA-080"
    ],
    "entry": "Pause an app in Debug and open View > Tool Windows > Debug.",
    "interaction": "Select thread/frame, inspect and change variables, browse collections, evaluate expressions, add watches and use inline values.",
    "result": "Frames, Variables, Watches and editor values reflect the selected suspended execution point.",
    "next": "Compare Debug tool-window panes, frame selection, value renderer, Set Value, Evaluate Expression and inline result.",
    "bytes": 34776,
    "sha": "392bdf39a09592a3beb963c32542373dc034fe41aabf3d42d848dac3d02f6fbc"
  },
  {
    "slug": "stepping-through-the-program",
    "group": "debugger-input",
    "ids": [
      "IDEA-079",
      "IDEA-080"
    ],
    "entry": "Suspend a program in Debug and use the Debug toolbar or Run > Debugging Actions.",
    "interaction": "Step over/into/out, Smart Step Into (Shift+F7), Run to Cursor (Alt+F9), force actions, reset frame and configure Stepping behavior.",
    "result": "The execution point moves according to the selected step and multi-call choices open the Smart Step popup.",
    "next": "Compare toolbar/menu/keys, multi-call Smart Step selection, Run to Cursor and debugger Stepping settings.",
    "bytes": 18858,
    "sha": "303ba299d56015e611f15b5414b6d2e93f380fa834d2e684d87b0fa6acfebe9e"
  },
  {
    "slug": "logpoints",
    "group": "debugger-input",
    "ids": [
      "IDEA-076"
    ],
    "entry": "Click the gutter between executable lines in a debug-capable source file.",
    "interaction": "Enter a logging expression, use completion, adjust logging options and manage the logpoint.",
    "result": "The expression or stack context is printed without suspending execution.",
    "next": "Compare gutter icon, expression popup, logging options, console output and navigation from the log.",
    "bytes": 10516,
    "sha": "1d91e78176b64f38c001a30e23b26d5e4649938953cec28f57922341da51e7bd"
  },
  {
    "slug": "resolving-problems",
    "group": "inspection-ui",
    "ids": [
      "IDEA-037",
      "IDEA-038"
    ],
    "entry": "Open View > Tool Windows > Problems or Code > Code Cleanup.",
    "interaction": "Inspect grouped problems, apply quick fixes, select cleanup scope and export results.",
    "result": "Chosen fixes update source and the Problems list refreshes.",
    "next": "Compare Problems tabs, quick-fix action, cleanup scope dialog and exported result.",
    "bytes": 9699,
    "sha": "c749db030dc0c99995ab608c25b1f572471c1448d6a807c8ab4d82fe4aa3163d"
  },
  {
    "slug": "managing-plugins",
    "group": "plugin-settings",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open Settings > Plugins.",
    "interaction": "Search Marketplace, install/update/disable plugins, add custom repositories or install from disk/link.",
    "result": "Plugin availability and required restart indicators reflect the selected operation.",
    "next": "Compare Marketplace/Installed tabs, detail/install/update controls, repository settings and restart prompt.",
    "bytes": 23554,
    "sha": "b4b69ac5d076069b435b3c6d1abdf4306dca0ddeb3efc034566feef3b6a06f2d"
  },
  {
    "slug": "mcp-server",
    "group": "ide-mcp",
    "ids": [
      "IDEA-117"
    ],
    "entry": "Enable the MCP Server plugin and open Settings > AI > MCP Server.",
    "interaction": "Connect external or project-level clients, configure action confirmations and exposed tool categories, including debugger tools.",
    "result": "The IDE serves only enabled tools to connected clients under the chosen approval mode.",
    "next": "Compare client-setup buttons, Exposed Tools toggles, router exposure and confirmation prompts.",
    "bytes": 80579,
    "sha": "99e2f0d86976333c964fd8cdea5018e66b2d387dd1415cdb70c6e6a552b1cd17"
  },
  {
    "slug": "feature-trainer",
    "group": "learning-ui",
    "ids": [
      "IDEA-001"
    ],
    "candidate": {
      "id": "IDEA-CAND-115-006",
      "title": "Learn tool window with interactive IDE tutorials"
    },
    "entry": "Open View > Tool Windows > Learn or Help > Learn IDE Features.",
    "interaction": "Start a tutorial, follow interactive steps and configure Features Trainer settings or reset progress.",
    "result": "The Learn tool window tracks the selected tutorial and progress.",
    "next": "Compare Learn tool-window button, tutorial list, start/step UI and progress reset.",
    "bytes": 4280,
    "sha": "88f746aab4c0c11e30ee0f8bcba55db6112127e9fa6a89d3dfd1ca5693fc7218"
  },
  {
    "slug": "generate-tostring-dialog",
    "group": "java-generation-ui",
    "ids": [
      "IDEA-035"
    ],
    "entry": "Open Code > Generate > toString() in a Java class.",
    "interaction": "Choose a template and class members, optionally add @Override or open Settings, then confirm.",
    "result": "A toString() method is inserted using the selected members and template.",
    "next": "Compare Generate popup, template/member tree, Override checkbox, Settings button and generated method.",
    "bytes": 1287,
    "sha": "613ed66b7532940cb42512109b2510cf81195c60f088cb1b47e847fc0046f225"
  },
  {
    "slug": "generate-tostring-settings-dialog",
    "group": "java-generation-ui",
    "ids": [
      "IDEA-035"
    ],
    "entry": "From Code > Generate > toString(), click Settings.",
    "interaction": "Adjust member sorting, getter use, conflict policy and Velocity templates on Settings and Templates tabs.",
    "result": "Future toString() generation follows the saved settings and custom template.",
    "next": "Compare Settings/Templates tabs, existing-method conflict prompt and regenerated output.",
    "bytes": 11385,
    "sha": "005b4a00c2acb058707a7bbc2ece74fb768a07524ef5b893840d3507a9831b16"
  },
  {
    "slug": "logs-tab",
    "group": "run-log-ui",
    "ids": [
      "IDEA-073"
    ],
    "entry": "Run or debug a configuration with logging enabled and open its Logs tab in Run/Debug.",
    "interaction": "Switch configured log tabs, change Tab Name in the run configuration, and search by severity/content.",
    "result": "Each configured log appears as a named tab with filter/search results.",
    "next": "Compare log tab creation, title, multi-log tab structure and toolbar search controls.",
    "bytes": 1697,
    "sha": "ffa80a77ef6248a522d547f9a179024c19c5d86a17af45742985796f4090d025"
  },
  {
    "slug": "maven-tab",
    "group": "artifact-ui",
    "ids": [
      "IDEA-069",
      "IDEA-071"
    ],
    "entry": "Open File > Project Structure > Artifacts > a Maven WAR artifact > Maven.",
    "interaction": "Choose unpacking of nested archives and which library/artifact/facet/JPA contents appear in the layout tree.",
    "result": "The WAR artifact layout reflects the chosen Maven-specific packaging options.",
    "next": "Compare Maven tab availability only for relevant WAR artifacts, unpack option, content toggles and reimport popup.",
    "bytes": 1663,
    "sha": "453981cb9a3e4c87bad69b22a04215fd274da527a40df340c3d22cc3859a8726"
  },
  {
    "slug": "output-layout-tab",
    "group": "artifact-ui",
    "ids": [
      "IDEA-071",
      "IDEA-072"
    ],
    "entry": "Open File > Project Structure > Artifacts > an artifact > Output Layout.",
    "interaction": "Add directories, archives or elements, reorder them, edit manifest fields and use layout context actions.",
    "result": "The artifact tree defines the packaged file structure and element precedence.",
    "next": "Compare layout/available-elements panes, drag-drop, context menu, ordering and manifest controls.",
    "bytes": 3682,
    "sha": "c6ce890dd978799103c25bc7ac74a8f58853a5ff94108efa7189a213dce06ff0"
  },
  {
    "slug": "validation-tab",
    "group": "artifact-ui",
    "ids": [
      "IDEA-068",
      "IDEA-071"
    ],
    "entry": "Open File > Project Structure > Artifacts > a server-deployable artifact > Validation.",
    "interaction": "Add or remove application-server-specific validator classes.",
    "result": "Configured validators perform real-time validation for supported deployable artifacts.",
    "next": "Compare tab presence for WAR/EAR versus JAR/Other and Add/Remove validator list.",
    "bytes": 867,
    "sha": "6178194196bc1c60ee8e8efb710f2ca5f0540b6939639ca7018370101cf158cd"
  },
  {
    "slug": "remote-host-tool-window",
    "group": "remote-ui",
    "ids": [
      "IDEA-111"
    ],
    "entry": "Open Tools > Deployment > Browse Remote Host; afterwards View > Tool Windows > Remote Host is available.",
    "interaction": "Choose a server, inspect uploaded tree and metadata, use toolbar or context menu to refresh, compare or transfer.",
    "result": "The Remote Host tree displays the selected server's files and related actions.",
    "next": "Compare first-open route, later View menu entry, server dropdown, options, toolbar and tree context menu.",
    "bytes": 8070,
    "sha": "c2ab97e7bd984f3e6768afd3de91c1ac3ff508051239ec0c6399744a567a6a9a"
  },
  {
    "slug": "view-images-in-ide",
    "group": "editor-media",
    "ids": [
      "IDEA-002",
      "IDEA-108"
    ],
    "entry": "Open a recognized image file from Project or navigate to an image resource reference.",
    "interaction": "View image information and preview in the IDE or use the external-editor action; inspect supported file patterns in Settings > Editor > File Types.",
    "result": "Supported images open in the image viewer or configured external editor.",
    "next": "Compare Project/editor entry, image preview controls, file-type patterns and external-editor route.",
    "bytes": 4863,
    "sha": "e5c9e3688c8b5fc4b16d132f7fac8e72d0f87f534d048cdc20c241c7a8e7b178"
  },
  {
    "slug": "using-macros-in-the-editor",
    "group": "editor-automation",
    "ids": [
      "IDEA-005",
      "IDEA-113"
    ],
    "candidate": {
      "id": "IDEA-CAND-115-007",
      "title": "Record, edit, replay and bind editor macros"
    },
    "entry": "Open Edit > Macros > Start Macro Recording.",
    "interaction": "Record editor actions, stop and name the macro, play it back or edit/assign a shortcut.",
    "result": "Recorded editor edits repeat in the active file when invoked.",
    "next": "Compare Start/Stop recording, name dialog, playback menu and shortcut binding; exclude non-recordable UI clicks.",
    "bytes": 6127,
    "sha": "02d7aed4c361f6facff98833503d642c7d5c9114c91417498a95b13a0f05f30f"
  },
  {
    "slug": "templates-dialog",
    "group": "java-generation-ui",
    "ids": [
      "IDEA-035"
    ],
    "entry": "Open the custom equals()/hashCode() code-generation Templates dialog.",
    "interaction": "Select, duplicate, create or delete a Velocity template and inspect Equals/HashCode code samples.",
    "result": "The selected template controls later generated equals() and hashCode() bodies.",
    "next": "Compare template list, add/copy/delete icons and sample panes; distinguish from Live Templates settings.",
    "bytes": 1091,
    "sha": "1e8e075a6d4d2a19123f0476d43bba820d29fe5c34f4294c3c4ad72ce41414b8"
  },
  {
    "slug": "template-variables",
    "group": "editor-template",
    "ids": [
      "IDEA-009"
    ],
    "entry": "Open Settings > Editor > Live Templates and select a template.",
    "interaction": "Define $VAR$ placeholders, expressions/defaults and functions, then expand the template in an editor.",
    "result": "Variables become editable fields or computed values during expansion.",
    "next": "Compare variable table/expression/default fields, tab order and expansion result.",
    "bytes": 20584,
    "sha": "2c143a654cb06b28fcc9399ae4be2c7411c76150a9baa824186b3435043a22da"
  },
  {
    "slug": "using-todo",
    "group": "project-todo",
    "ids": [
      "IDEA-019",
      "IDEA-038"
    ],
    "candidate": {
      "id": "IDEA-CAND-115-008",
      "title": "TODO pattern indexing, filters and tool-window navigation"
    },
    "entry": "Write TODO/FIXME in code comments; open View > Tool Windows > TODO or Settings > Editor > TODO.",
    "interaction": "Add patterns and filters, inspect grouped TODO items and navigate to source.",
    "result": "Matching comments are highlighted and listed in the TODO tool window.",
    "next": "Compare default/custom patterns, TODO window grouping/filter and item-to-source navigation.",
    "bytes": 5623,
    "sha": "88f49cadb0995ccdabc612f9eb0ae20c7113f901b46ea7f1ff83117e5a2a403c"
  },
  {
    "slug": "sdk",
    "group": "project-sdk",
    "ids": [
      "IDEA-042",
      "IDEA-071"
    ],
    "entry": "Open File > Project Structure > Platform Settings > SDKs or Project/Modules SDK selectors.",
    "interaction": "Add a JDK, choose its home or version-manager source, then assign it globally, per project or per module.",
    "result": "The selected JDK is available to compilation and editor language features.",
    "next": "Compare Add SDK dialog, download/path options, project inheritance and module override.",
    "bytes": 10973,
    "sha": "a6b8a2dd3e40580a51b9a8491c5ce7f671ee6f14882af0d0c1b2617dac92d935"
  },
  {
    "slug": "program-arguments-and-environment-variables",
    "group": "run-config-ui",
    "ids": [
      "IDEA-073"
    ],
    "entry": "Open the run widget > Edit Configurations and select a Java run configuration.",
    "interaction": "Set program arguments, VM options, environment variables or environment script; use macros for dynamic values.",
    "result": "The launched process receives the configured arguments, JVM options and environment.",
    "next": "Compare run widget route, Modify options/field placement, environment editor and actual process input.",
    "bytes": 5920,
    "sha": "a0737d2495e5ff86d72921f7cbc9fa72e3a8669bfc8a36974a3125051f6c2f2e"
  },
  {
    "slug": "setting-log-options",
    "group": "run-config-ui",
    "ids": [
      "IDEA-073"
    ],
    "entry": "Open a supported Run/Debug Configuration and its Logs section or Modify options > Specify logs.",
    "interaction": "Add a log path or rolling-log pattern, set tab name and console-output/buffer options.",
    "result": "Selected local logs stream in separate Run/Debug tabs during execution.",
    "next": "Compare Logs option by configuration type, Add row/path pattern, tab name and visible output.",
    "bytes": 4130,
    "sha": "b4b4f86a0c475762b32d88ae40036efbcd7c468b821ca471cbdc6d2722c88c93"
  },
  {
    "slug": "language-and-region",
    "group": "ui-localization",
    "ids": [
      "IDEA-001",
      "IDEA-113"
    ],
    "entry": "Open Settings > Appearance & Behavior > System Settings > Language and Region.",
    "interaction": "Enable a bundled language pack and select IDE language or regional formatting choices.",
    "result": "IDE labels and region-sensitive formats follow the chosen settings after any required restart.",
    "next": "Compare language-pack plugin, language/region selectors, restart prompt and localized menus.",
    "bytes": 3557,
    "sha": "1f21c94984220aa6a7a43b0e4acc41dd213c4ee3d0b7ca53ec4902f4d4f7e4e7"
  },
  {
    "slug": "update",
    "group": "ide-update",
    "ids": [
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-115-009",
      "title": "Standalone application update policy, notification and restart flow"
    },
    "entry": "Open Settings > Appearance & Behavior > System Settings > Updates and use Check for Updates; Toolbox-managed installations use Toolbox settings.",
    "interaction": "Configure automatic checks or update policy, accept an available patch and restart; open What's New for a major release.",
    "result": "The installed app moves to the selected version or reports no update available.",
    "next": "Compare standalone update policy/check, notification, patch/restart and Toolbox-managed branch separately.",
    "bytes": 7156,
    "sha": "05cd5135a4c49fff395f1a0ef987058bd185c4ece11a40b995d020b9e0280525"
  },
  {
    "slug": "getting-started",
    "group": "onboarding-index",
    "ids": [
      "IDEA-001",
      "IDEA-042"
    ],
    "entry": "Read the Getting started documentation index.",
    "interaction": "Follow linked install, first Java application, plugin, project setup or migration topics.",
    "result": "The index maps onboarding workflows but does not document a single in-app action.",
    "next": "Review linked first-run and project-opening procedures, then compare actual welcome/setup flow.",
    "bytes": 2637,
    "sha": "2d7eaab61ccdd9dd2df8a15cc0d52d7dc014d4f87eff4cb51b9152f766bc2b96"
  },
  {
    "slug": "repair-ide",
    "group": "ide-recovery",
    "ids": [
      "IDEA-071"
    ],
    "candidate": {
      "id": "IDEA-CAND-115-010",
      "title": "Project-scoped Repair IDE recovery workflow"
    },
    "entry": "Open File > Cache Recovery > Repair IDE for a project with unresolved symbols or navigation problems.",
    "interaction": "Run the first refresh and continue through rescan/recovery steps only if the issue persists.",
    "result": "Project indexes and cached code insight are refreshed step by step.",
    "next": "Compare Repair IDE entry, each recovery-step button, progress and post-step navigation result.",
    "bytes": 4595,
    "sha": "69333cfd298b22041e69704a54a9ab92e9735648b13b351eb9f2b04271a85ba6"
  },
  {
    "slug": "tuning-the-ide",
    "group": "ide-advanced",
    "ids": [
      "IDEA-042",
      "IDEA-113"
    ],
    "candidate": {
      "id": "IDEA-CAND-115-011",
      "title": "IDE runtime VM options and platform property editing"
    },
    "entry": "Open Help > Edit Custom VM Options or Help > Edit Custom Properties.",
    "interaction": "Edit IDE JVM or platform properties and restart as required for the change.",
    "result": "The IDE runtime uses the custom option/property values.",
    "next": "Compare Help menu entries, generated config file editor and restart/application result.",
    "bytes": 10014,
    "sha": "989ed9ea1f4f7940cc3dd2b85eb348fae262d8cb73fecac0c250acf02d329806"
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
  'idea-official-body-review-addendum-114'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 625) throw new Error(`Expected 625 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-115-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.115', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-115.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  '기본 화면·View 모드, 팝업·키 분기, Java 디버거, 실행 구성과 설정 페이지의 입력·결과를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-115.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-115.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-115.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
