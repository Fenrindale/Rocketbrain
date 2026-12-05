import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "configure-modules",
    "group": "settings-and-layout",
    "ids": [
      "IDEA-042",
      "IDEA-071"
    ],
    "entry": "Open File > Project Structure > Modules for a selected module.",
    "interaction": "Set a module SDK, language level, compiler output and Javadoc locations separately from project defaults.",
    "result": "The selected module uses its configured JDK, language level and output paths.",
    "next": "Compare Project Structure tree, module tabs, inherited versus explicit SDK, Apply and reopened values.",
    "bytes": 7252,
    "sha": "09e1a4d2dff279b5d39a29572db5cb956f17328189e8b35dcca67debfda2c9fd"
  },
  {
    "slug": "configuring-code-style",
    "group": "settings-and-layout",
    "ids": [
      "IDEA-010"
    ],
    "entry": "Open Settings > Editor > Code Style.",
    "interaction": "Create or select a code style scheme, apply a predefined style, copy another language's settings, and import/export schemes.",
    "result": "The active scheme controls formatting of matching files.",
    "next": "Compare scheme selector, duplicate/import/export dialogs, project versus IDE scheme and format result.",
    "bytes": 11243,
    "sha": "98170e813f3cfea72f725239f379d9705c60a99e1629345239ef796277e129d1"
  },
  {
    "slug": "configuring-colors-and-fonts",
    "group": "settings-and-layout",
    "ids": [
      "IDEA-012",
      "IDEA-113"
    ],
    "entry": "Open Settings > Editor > Color Scheme.",
    "interaction": "Select or duplicate a scheme, edit font/color attributes, enable semantic highlighting and export the scheme.",
    "result": "Editor token colors and fonts change under the chosen scheme.",
    "next": "Compare scheme picker, duplicate dialog, color preview, semantic highlighting and export file.",
    "bytes": 14554,
    "sha": "b46b912ac8656cfcceb7d8391fc14cdb83be688013c82fdb9d838d4eac2daab9"
  },
  {
    "slug": "configuring-keyboard-and-mouse-shortcuts",
    "group": "settings-and-layout",
    "ids": [
      "IDEA-113"
    ],
    "entry": "Open Settings > Keymap and search for an action.",
    "interaction": "Add keyboard or mouse shortcuts and abbreviations, resolve conflicts, reset an action, or change double-modifier shortcuts.",
    "result": "The selected action responds to its saved binding in the relevant context.",
    "next": "Compare action search, Add Keyboard/Mouse dialog, conflict prompt, reset and double-modifier behavior.",
    "bytes": 11154,
    "sha": "6923f1b9e073c8c8e52881b26c40285acae7347f624e7b6792e0d9c07f3d1857"
  },
  {
    "slug": "configuring-line-endings-and-line-separators",
    "group": "settings-and-layout",
    "ids": [
      "IDEA-010"
    ],
    "entry": "Open Settings > Editor > Code Style for new-file separators or use the current file's status-bar separator widget.",
    "interaction": "Select LF, CRLF or CR for new files, current file, or a selected file/directory in Project.",
    "result": "The file's line separators update and the status-bar widget reflects the choice.",
    "next": "Compare settings default, status widget menu, Project context action and saved bytes.",
    "bytes": 4012,
    "sha": "fda02ee854cc94c3594f74623ed5bf8792f77782a789295831d6667e502baf0f"
  },
  {
    "slug": "configuring-scopes-and-file-colors",
    "group": "settings-and-layout",
    "ids": [
      "IDEA-001",
      "IDEA-038"
    ],
    "entry": "Open Settings > Appearance & Behavior > Scopes or File Colors.",
    "interaction": "Define a named scope pattern, associate it with a color and change scope order.",
    "result": "Matching files receive the configured color in supported project/editor views.",
    "next": "Compare scope editor, pattern preview, color association, ordering and project tree/tab result.",
    "bytes": 16800,
    "sha": "73a3dfa7adfe24c59caaca6aa1672e4c019494a2135a9cd9826bf2afdd460038"
  },
  {
    "slug": "customize-actions-menus-and-toolbars",
    "group": "settings-and-layout",
    "ids": [
      "IDEA-001",
      "IDEA-113"
    ],
    "candidate": {
      "id": "IDEA-CAND-110-001",
      "title": "메뉴·툴바 항목 추가·이동·숨김·복원"
    },
    "entry": "Open Settings > Appearance & Behavior > Menus and Toolbars or right-click the main toolbar.",
    "interaction": "Add, remove, reorder or restore actions and separators, change icons, and toggle toolbar visibility through View > Appearance.",
    "result": "The chosen action appears at the configured menu or toolbar location.",
    "next": "Compare settings tree, toolbar context menu, add/move/remove/restore, View toggle and persisted layout.",
    "bytes": 15041,
    "sha": "c2813b8c43030e40009e467d87c784415b7e8fbef08ea9f001eceffe8175ddee"
  },
  {
    "slug": "customizing-profiles",
    "group": "settings-and-layout",
    "ids": [
      "IDEA-038"
    ],
    "entry": "Open Settings > Editor > Inspections and select the current profile.",
    "interaction": "Create or reset a profile, copy it between IDE and project levels, and synchronize or share it.",
    "result": "The selected profile controls inspection severity and availability at its chosen scope.",
    "next": "Compare profile menu, create/reset, level copy, shared file and source inspection result.",
    "bytes": 7667,
    "sha": "aeeef9bf9b3b21947194cd45a5d485e475aa328dd23c382a2fcbf83d0803aabe"
  },
  {
    "slug": "editorconfig",
    "group": "settings-and-layout",
    "ids": [
      "IDEA-010"
    ],
    "entry": "Enable EditorConfig plugin and create an .editorconfig file from Project or export Code Style settings to one.",
    "interaction": "Edit section patterns and properties, or disable EditorConfig support from Code Style settings.",
    "result": "Matching files use .editorconfig formatting preferences.",
    "next": "Compare plugin state, New file entry, export action, editor highlighting, format result and disable toggle.",
    "bytes": 9016,
    "sha": "a2f631f5261ce0ebb668b571dd87bb5b5f8f781aca7a2dca623f5505990767ae"
  },
  {
    "slug": "reference-keymap-win-default",
    "group": "settings-and-layout",
    "ids": [
      "IDEA-113"
    ],
    "entry": "Open the Windows default keymap reference and Settings > Keymap in the installed IDE.",
    "interaction": "Locate documented build, editing, navigation, refactoring and tool-window keys, then test representative bindings in their contexts.",
    "result": "The reference supplies default action-to-key mappings; installed behavior remains a separate check.",
    "next": "Compare selected official keys against Keymap entries and actual editor, Project and Database focus contexts.",
    "bytes": 16483,
    "sha": "c85f0d08c893fb0cd97ead7ecaac3893baf2f269840a2e1a5cd8d68f3e6c3584"
  },
  {
    "slug": "restore-default-settings",
    "group": "settings-and-layout",
    "ids": [
      "IDEA-112",
      "IDEA-113"
    ],
    "entry": "Choose File > Manage IDE Settings > Restore Default Settings.",
    "interaction": "Back up settings before restoring, and use Import Settings to apply a saved backup afterward.",
    "result": "IDE preferences return to defaults and can be restored from the backup.",
    "next": "Compare backup prompt, restart/result, import dialog and recovered keymap/theme settings.",
    "bytes": 2750,
    "sha": "3b8db899c91fd0cbfe796ba8ecc8823d65e7a9e142c5a7271e27d99beffca3ae"
  },
  {
    "slug": "sharing-your-ide-settings",
    "group": "settings-and-layout",
    "ids": [
      "IDEA-112"
    ],
    "entry": "Enable Backup and Sync plugin and open its settings, or choose File > Manage IDE Settings > Export Settings.",
    "interaction": "Sign in and select synchronized categories, disable sync, or export settings as a ZIP archive.",
    "result": "Selected preferences are backed up/synchronized or saved for manual import.",
    "next": "Compare plugin/sign-in condition, category selection, sync state, exported ZIP and import result.",
    "bytes": 11810,
    "sha": "4d9f82547c0d7c08fd7eee1bde5ecfa926a77aeaeb5040b6338b496aa3bcc44e"
  },
  {
    "slug": "user-interface-themes",
    "group": "settings-and-layout",
    "ids": [
      "IDEA-113"
    ],
    "entry": "Open Settings > Appearance & Behavior > Appearance, or View > Quick Switch Scheme.",
    "interaction": "Select a UI theme and confirm it through Settings or the quick switcher.",
    "result": "The IDE chrome and tool windows adopt the selected theme.",
    "next": "Compare Appearance picker, quick-switch popup, theme change, restart condition and persistence.",
    "bytes": 3298,
    "sha": "086474b2eb4e48099c1dc4c11a5db9a6f73589de0f44f282236fa5c150916797"
  },
  {
    "slug": "using-file-and-code-templates",
    "group": "settings-and-layout",
    "ids": [
      "IDEA-014"
    ],
    "entry": "Open Settings > Editor > File and Code Templates.",
    "interaction": "Create/copy templates, edit variables and includes, or save the current editor file as a template.",
    "result": "File > New exposes the template and generated files contain expanded variables.",
    "next": "Compare template tabs, variable prompt, New menu entry, expanded file and project/IDE scope.",
    "bytes": 8201,
    "sha": "7f90a3ac2577efc837ddadd3d702ce14dd41d6c921018c110356aa4f7d45c85c"
  },
  {
    "slug": "creating-and-registering-file-types",
    "group": "settings-and-layout",
    "ids": [
      "IDEA-014"
    ],
    "candidate": {
      "id": "IDEA-CAND-110-002",
      "title": "파일 유형 연결·사용자 정의 유형"
    },
    "entry": "Open Settings > Editor > File Types or the Register New File Type Association prompt for an unknown file.",
    "interaction": "Create a custom type, associate name patterns, configure system application handling, or override one file's type.",
    "result": "The file opens with the chosen type's parser, icon and editor behavior.",
    "next": "Compare unknown-file popup, pattern conflict, custom type, per-file override and reopened editor.",
    "bytes": 13226,
    "sha": "c6361b5590414662a8f64d548201d15e67713c5525ccac654505e7dfce634e54"
  },
  {
    "slug": "file-nesting-dialog",
    "group": "settings-and-layout",
    "ids": [
      "IDEA-002"
    ],
    "candidate": {
      "id": "IDEA-CAND-110-003",
      "title": "프로젝트 탐색기의 파일 중첩 규칙"
    },
    "entry": "Open Project view options and choose File Nesting.",
    "interaction": "Add, edit, remove or reorder parent/child filename patterns.",
    "result": "Matching related files appear nested under their parent in Project.",
    "next": "Compare View Options entry, rule dialog, sample matching, tree layout and persistence.",
    "bytes": 2526,
    "sha": "4a1c7836d060899e263ea5787395f1a6bfb6ef2cd1173536b94302d604f331cc"
  },
  {
    "slug": "read-only-files",
    "group": "settings-and-layout",
    "ids": [
      "IDEA-001"
    ],
    "candidate": {
      "id": "IDEA-CAND-110-004",
      "title": "편집기 파일 읽기 전용 잠금 전환"
    },
    "entry": "Open a file and click the lock icon in the editor status area.",
    "interaction": "Toggle writable/read-only state and attempt to edit the file.",
    "result": "Editing is blocked while read-only and resumes when unlocked.",
    "next": "Compare lock icon location, toggle menu, failed edit feedback and disk permission interaction.",
    "bytes": 3609,
    "sha": "a57a5fc150b31d1f358a534e20c6a82be028c43fc27357e82f7c94fc087f7713"
  },
  {
    "slug": "searching-everywhere",
    "group": "editor-navigation",
    "ids": [
      "IDEA-003"
    ],
    "entry": "Choose Navigate > Search Everywhere or press Shift twice.",
    "interaction": "Search files, classes, symbols, actions, settings and Git; switch tabs, include non-project items and filter or open results in Find.",
    "result": "The popup narrows results and selection opens the corresponding item or action.",
    "next": "Compare default recents, tabs, double-Shift expansion, filters, keyboard navigation and result target.",
    "bytes": 11282,
    "sha": "e8a22133222cf8848c9707dbb52026458b7803a3ff29605e3ad9f7bfc5e5996b"
  },
  {
    "slug": "recent-files-and-changes",
    "group": "editor-navigation",
    "ids": [
      "IDEA-004",
      "IDEA-013"
    ],
    "entry": "Invoke Recent Files, Recent Locations or View > Recent Changes.",
    "interaction": "Select a prior file/location or step between recorded change markers.",
    "result": "The editor navigates to the selected file, caret position or change.",
    "next": "Compare three popups, ordering, speed search, selected caret position and next/previous change.",
    "bytes": 5047,
    "sha": "eeea5a734e6e6ae2e751721480b983d500c28edbc5017c8112a4ef486e059c80"
  },
  {
    "slug": "viewing-structure-of-a-source-file",
    "group": "editor-navigation",
    "ids": [
      "IDEA-019",
      "IDEA-084"
    ],
    "entry": "Choose Navigate > File Structure or open the Structure tool window.",
    "interaction": "Filter, sort and group members; navigate to a symbol or run a selected method/test from Structure.",
    "result": "The popup or pane follows the active file and acts on the chosen symbol.",
    "next": "Compare popup and docked tree, filters, source jump, runnable context menu and multi-test selection.",
    "bytes": 12976,
    "sha": "29e6956915a78caa9789af149306cf893f6b836b516efc762befd72465558f10"
  },
  {
    "slug": "finding-and-replacing-text-in-file",
    "group": "editor-navigation",
    "ids": [
      "IDEA-003"
    ],
    "entry": "In an open editor use Find or Edit > Find > Replace.",
    "interaction": "Search inside the file or current selection, adjust case/word/regex options, navigate hits and replace one or all.",
    "result": "The editor highlights matches and updates accepted replacements.",
    "next": "Compare Find and Replace bars, selection scope, filters, next/previous match and replacement result.",
    "bytes": 9391,
    "sha": "42de1475a3116a5e56b251332b940c5d8743677d72ae3b260fcdd2a1153da948"
  },
  {
    "slug": "local-history",
    "group": "editor-navigation",
    "ids": [
      "IDEA-013"
    ],
    "entry": "Right-click an editor or Project item and choose Local History > Show History.",
    "interaction": "Compare revisions, restore file or deleted-file changes, add labels, create a patch and adjust retention.",
    "result": "The selected local revision restores content or produces a shareable patch.",
    "next": "Compare file/folder history dialog, diff, deleted-file restore, label, patch and reopened content.",
    "bytes": 7856,
    "sha": "f0eced310532a1a61853fd43de286bb9c747f5bc9af2278d9ddfd2052b28a704"
  },
  {
    "slug": "working-with-files",
    "group": "database-ui",
    "ids": [
      "DG-053",
      "DG-084",
      "IDEA-105"
    ],
    "entry": "With Database Tools and SQL enabled, create a query file, console, scratch or open a user SQL file.",
    "interaction": "Choose project storage versus external scratch/console context, attach a data source if needed and use resolution scope for user files.",
    "result": "Each file type has a distinct project context, attachment and SQL resolve behavior.",
    "next": "Compare New Query File/Console/Scratch entries, Project tree placement, data-source selector and resolve mode.",
    "bytes": 4414,
    "sha": "0a01d6478e41e374564cfc33276c10cad0517f29ab1c338378f4f348460472df"
  },
  {
    "slug": "scratches",
    "group": "editor-navigation",
    "ids": [
      "IDEA-049",
      "DG-053"
    ],
    "entry": "Choose File > New > Scratch File or create a buffer through Find Action.",
    "interaction": "Select a language, inspect Scratches and Consoles in Project, link module dependencies or move a scratch into the project.",
    "result": "An editable temporary file or buffer opens outside the project until included.",
    "next": "Compare Scratch File popup, buffer action, Project tree, language switch and Move result.",
    "bytes": 9585,
    "sha": "63c1975f2ed35c3b4c1699f41cfb2df2583b711d2a481fb86fe496ac49510f64"
  },
  {
    "slug": "database-tool-window",
    "group": "database-ui",
    "ids": [
      "DG-017",
      "DG-019",
      "DG-095",
      "IDEA-105"
    ],
    "entry": "Open the Database tool window with Database Tools and SQL enabled.",
    "interaction": "Create/connect data sources, browse schemas, use speed search and filters, change View Options, reorder groups and invoke object context actions.",
    "result": "The tree shows selected introspected objects and changes according to view settings.",
    "next": "Compare rail button, empty state, New popup, tree search/filter, View Options, context menu and persistence.",
    "bytes": 56647,
    "sha": "70a690db49fceb38aeca680c4db560f4706ec9fad2bbb98d7a4a871255769f00"
  },
  {
    "slug": "database-output-tool-window",
    "group": "database-ui",
    "ids": [
      "DG-052",
      "DG-054",
      "DG-055",
      "DG-095"
    ],
    "entry": "Execute a database query and open Database Output for its session.",
    "interaction": "Switch Output, Result and Query Plan tabs; inspect session details, toolbar actions and context menus.",
    "result": "The pane retains execution messages, result sets and available plan details per session.",
    "next": "Compare tool-window entry, session selector, three tabs, result toolbar, error output and plan controls.",
    "bytes": 37220,
    "sha": "dfe376b96deaa7c0f079fdc5010be28957629157eaec03a1e3e383c410f130a5"
  },
  {
    "slug": "database-changes-tool-window",
    "group": "database-ui",
    "ids": [
      "DG-081",
      "DG-083",
      "DG-095"
    ],
    "entry": "Modify source code of a view, routine or trigger; then open View > Tool Windows > Database Changes.",
    "interaction": "Inspect pending objects, Show Diff, group by type, Submit or Roll back in manual mode.",
    "result": "The window appears after source edits and lists changes for review before database submission.",
    "next": "Compare conditional visibility, object grouping, diff, Submit Ctrl+K, Roll back and server state.",
    "bytes": 2899,
    "sha": "c11337430441a0525baae50d938f0ecc7f9d5086d4e773de1175237c9c1b31a4"
  },
  {
    "slug": "data-editor-and-viewer",
    "group": "database-ui",
    "ids": [
      "DG-059",
      "DG-060",
      "DG-061",
      "DG-062",
      "DG-067",
      "DG-068"
    ],
    "entry": "Open table data, a query result set or supported user file as a table.",
    "interaction": "View, sort, filter, compare and export rows; use row/column controls and close the data editor.",
    "result": "The data tab displays records and exposes editing and presentation controls.",
    "next": "Compare object context action, result tab, toolbar layout, row edit/submit, sorting, filter and close behavior.",
    "bytes": 40615,
    "sha": "6266d57f7e2ae9802df885281fdbba50062ad7852a43c96a592a4f75645f301a"
  },
  {
    "slug": "class-diagram-toolbar-and-context-menu",
    "group": "diagram-ui",
    "ids": [
      "IDEA-022"
    ],
    "entry": "Open a UML class diagram and use its toolbar or node context menu.",
    "interaction": "Toggle fields, constructors, methods, visibility and scope, create edges, inspect dependencies, zoom, lay out and export the diagram.",
    "result": "The graph changes displayed members/links and can be copied or saved.",
    "next": "Compare each toolbar group, node menu, edge mode, layout, export dialog and source navigation.",
    "bytes": 10930,
    "sha": "fb0fd94989df5f0a2097e80ceaecfa44b5cdcf3af4b3c93ff7e8e713b4aa04d6"
  },
  {
    "slug": "diagram-toolbar-and-context-menu",
    "group": "diagram-ui",
    "ids": [
      "IDEA-022",
      "IDEA-023",
      "DG-087"
    ],
    "entry": "Open a supported dependency or database diagram and inspect its common toolbar and context menu.",
    "interaction": "Change layout, zoom, refresh, show relationships, navigate source, copy or export.",
    "result": "The diagram updates presentation and preserves selected export output.",
    "next": "Compare toolbar placement, context action availability, layout, source jump and export format.",
    "bytes": 10758,
    "sha": "ebf261641fa8cf1f7495ea8a606e07833d2d3a06c4e67f0e052374f9ccf59e48"
  },
  {
    "slug": "structural-search-and-replace-dialogs",
    "group": "editor-navigation",
    "ids": [
      "IDEA-021"
    ],
    "entry": "Open Structural Search or Structural Replace dialog from Edit > Find.",
    "interaction": "Enter search/replacement templates, modifiers, file type, case and scope; save/import templates and choose preview or new results tab.",
    "result": "Matches appear in Find and accepted structural replacements rewrite selected code.",
    "next": "Compare search/replace modal fields, template chooser, filter popup, scope selector, preview and changed source.",
    "bytes": 6589,
    "sha": "ddbab4c046fec613929dba329988a5d36a97ddf9dfce3d7dc5a5586e9fafb154"
  },
  {
    "slug": "fork-github-projects",
    "group": "import-and-vcs",
    "ids": [
      "IDEA-093",
      "IDEA-095"
    ],
    "entry": "Create a fork on GitHub and clone that fork into the IDE.",
    "interaction": "After local commits choose Git > GitHub > Sync Fork; handle origin/upstream account and remote validation before a pull request.",
    "result": "The fork branch rebases on the original default branch when remotes and account match.",
    "next": "Compare browser fork, clone selection, Sync Fork menu, account chooser, upstream conflict and resulting history.",
    "bytes": 3398,
    "sha": "289f9e48b24713c893e32eef067d77f2cf5b2c613a351da29a162f771afed8af"
  },
  {
    "slug": "start-dev-container-from-welcome-screen",
    "group": "import-and-vcs",
    "ids": [
      "IDEA-098"
    ],
    "entry": "On the home screen choose Connect to Remote > Dev Containers.",
    "interaction": "Choose a local devcontainer.json or VCS repository, build the container, then choose same/new window; alternatively open an existing container project.",
    "result": "The selected project opens inside the Dev Container.",
    "next": "Compare home button, Local/VCS forms, Docker prerequisite, build progress, container picker and window choice.",
    "bytes": 3551,
    "sha": "bdab41f6c89697acd0352f74147e8866281f57e0f791305a8f70301a2dae9fcc"
  },
  {
    "slug": "exporting-an-intellij-idea-project-to-eclipse",
    "group": "import-and-vcs",
    "ids": [
      "IDEA-071"
    ],
    "candidate": {
      "id": "IDEA-CAND-110-005",
      "title": "IntelliJ 프로젝트의 Eclipse 형식 내보내기"
    },
    "entry": "Choose File > Export > Project to Eclipse or change a module format in Project Structure.",
    "interaction": "Select modules and output location, then inspect generated Eclipse-compatible project files.",
    "result": "The chosen project or module is exported for Eclipse use.",
    "next": "Compare Export menu/dialog, module format selector, generated metadata and reopen compatibility.",
    "bytes": 3059,
    "sha": "18f5c7398a45b5b6871900cf81d926da397031a5a07df573c8a1262cd59f38bb"
  },
  {
    "slug": "opening-files-from-command-line",
    "group": "import-and-vcs",
    "ids": [
      "IDEA-002"
    ],
    "candidate": {
      "id": "IDEA-CAND-110-006",
      "title": "명령행 프로젝트·파일 열기와 커서 위치 지정"
    },
    "entry": "On Windows invoke idea64.exe with a project or file path.",
    "interaction": "Optionally add --line and --column to place the caret at a specific source location.",
    "result": "The IDE opens the path and positions the editor caret when requested.",
    "next": "Compare launcher resolution, project versus file open, same/new window behavior and caret coordinates.",
    "bytes": 2370,
    "sha": "1270b193dd39d7e0d6326800d36d516732127d72f52f02b2c5b769fc3482bdf4"
  },
  {
    "slug": "settings-version-control-github",
    "group": "import-and-vcs",
    "ids": [
      "IDEA-095"
    ],
    "entry": "Open File > Settings > Version Control > GitHub.",
    "interaction": "Add or choose an account, select SSH cloning, and configure pull-request viewed markers and connection timeout.",
    "result": "GitHub operations use the registered account and selected transport preferences.",
    "next": "Compare account add/default picker, host identity, SSH toggle, timeout, clone and PR marker result.",
    "bytes": 2199,
    "sha": "e48adaaa249f4fef4cbefcc93f3e8ff53f98287865516a57f2a96684713204f4"
  },
  {
    "slug": "settings-version-control-gitlab",
    "group": "import-and-vcs",
    "ids": [
      "IDEA-095"
    ],
    "entry": "Open File > Settings > Version Control > GitLab.",
    "interaction": "Add an account, choose SSH cloning, configure viewed markers or register a custom self-managed server OAuth client.",
    "result": "GitLab operations use the selected account/server and transport settings.",
    "next": "Compare account add, self-managed OAuth form, SSH toggle, clone and merge-request marker result.",
    "bytes": 1691,
    "sha": "9e92a1d6df694631a7e1180bc24d202f53bca3912eb53c1442a4616076a18a7a"
  },
  {
    "slug": "settings-version-control-directory-mappings",
    "group": "import-and-vcs",
    "ids": [
      "IDEA-071",
      "IDEA-090"
    ],
    "entry": "Open File > Settings > Version Control > Directory Mappings.",
    "interaction": "Register an untracked root, add/edit/remove a path-to-VCS mapping and inspect invalid roots.",
    "result": "The mapped project directories are tracked by their selected VCS plugin.",
    "next": "Compare unregistered/invalid root markers, Add/Edit dialogs, project-wide mapping and VCS tree result.",
    "bytes": 2917,
    "sha": "68159bf9ca59fccf1ec8c21e11b772cf9b445e43f62162b037b4d8915e104d5b"
  },
  {
    "slug": "settings-version-control-git",
    "group": "import-and-vcs",
    "ids": [
      "IDEA-090",
      "IDEA-093"
    ],
    "entry": "Open File > Settings > Version Control > Git.",
    "interaction": "Set and test Git executable, choose staging, update/rebase, fetch, credentials, stash and CRLF warning behavior.",
    "result": "Subsequent Git actions follow these project Git preferences.",
    "next": "Compare executable Test, staging switch warning, update strategy, credential helper and Git action result.",
    "bytes": 11256,
    "sha": "a1779995d9f8825085ced7be4479294b868ddfee13c0a3cb4cfd306754f475ce"
  },
  {
    "slug": "settings-version-control",
    "group": "import-and-vcs",
    "ids": [
      "IDEA-090",
      "IDEA-095"
    ],
    "entry": "Open File > Settings > Version Control.",
    "interaction": "Navigate common Confirmation, Directory Mappings and Changelists settings or specific Git/GitHub nodes.",
    "result": "The selected VCS settings apply to mapped project files and connected services.",
    "next": "Compare settings tree order, child pages, Apply/Cancel and reopened values.",
    "bytes": 1559,
    "sha": "fd46f31e1dcee68f37c9e461aab589d5b15fd4d25b7c9c50933d5737ed5f466f"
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
  'idea-official-body-review-addendum-109'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 425) throw new Error(`Expected 425 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^IDEA-CAND-110-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.110', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-110.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  '설정과 키맵, 메뉴·도구창 배치, 검색·구조 팝업, Database 창, Dev Container와 VCS 계정 경로의 입력·결과를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-110.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-110.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-110.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
