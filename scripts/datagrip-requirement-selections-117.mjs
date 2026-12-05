const T = 'DG-REQ-CAND-117-TASK-CONTEXTS';
const K = 'DG-REQ-CAND-117-KUBERNETES-SERVICES';
const Q = 'DG-REQ-CAND-117-KUBERNETES-DEBUG';
const F = 'DG-REQ-CAND-117-FEATURE-TRAINER';
const G = 'DG-REQ-CAND-117-GITLAB-CI-AUTHORING';
const L = 'DG-REQ-CAND-117-GRAMMAR-STYLE';
const H = 'DG-REQ-CAND-117-HELM-CHARTS';
const M = 'DG-REQ-CAND-117-MARKDOWN-EDITOR';
const R = 'DG-REQ-CAND-117-RSYNC-SFTP-SYNC';
const I = 'DG-REQ-CAND-117-TERRAFORM-HCL';
const V = 'DG-REQ-CAND-117-VAGRANT-OPTIONAL';
const B = 'DG-REQ-CAND-117-BACKGROUND-IMAGE';
const D = 'DG-REQ-CAND-117-IDE-DATA-DIRECTORIES';
const s = (slug, ids, entry, input, result, finding, newCandidates = [], interactionBranches = []) =>
  ({slug:slug+'.html', ids, entry, input, result, finding, newCandidates, interactionBranches});

export const selected = [
  s('appearance-and-behavior', ['DG-REQ-CAND-112-APPEARANCE-EDITOR-PREFS'], 'Settings > Appearance & Behavior', 'Choose a category in the right pane.', 'The corresponding appearance or behavior settings page opens.', 'This category index supplies navigation, not proof that every child setting is implemented.'),
  s('big-data-tools-kafka', ['DG-NEW-PLUGIN-MANAGEMENT'], 'Settings > Plugins > Kafka', 'Install and enable the optional Kafka plugin.', 'Kafka integration becomes available when the compatible plugin is installed.', 'The current official page only establishes plugin availability and links to external details; it does not document a monitoring control flow in DataGrip.'),
  s('contexts', ['DG-REQ-CAND-110-ISSUE-NAVIGATION'], 'Tools > Tasks & Contexts > Save, Load or Clear Context', 'Save editor tabs, bookmarks and breakpoints under a name; later load, clear or remove that context.', 'The corresponding work context is restored or removed.', 'A task context is more than an issue link and must preserve the saved workspace state.', [T], [
    {input:'Save Context > name',result:'A named context captures current tabs, bookmarks and breakpoints.'},
    {input:'Load Context > choose saved name',result:'The chosen editor/work context is restored.'},
    {input:'Clear Context or Remove Context',result:'The active context is cleared or the saved entry is removed as separate outcomes.'}
  ]),
  s('db-tutorials-introduction', ['DG-001','DG-011','DG-071','DG-074'], 'Database tutorials index', 'Open a connection, schema, import/export or query tutorial.', 'The selected task-specific tutorial opens.', 'This is an index of separately documented flows; it does not add a new command or establish support for all listed engines.'),
  s('debugging-in-kubernetes', ['DG-REQ-CAND-115-DOCKER-ENGINE-SERVICES'], 'Services > Kubernetes pod > Ephemeral Debug Containers', 'Attach BusyBox or specify a custom debug container; optionally use separately installed Telepresence.', 'An ephemeral container console opens or Telepresence connection/interception UI appears.', 'Kubernetes pod debugging has its own target/image/executable options and cannot be inferred from a Java/SQL debugger.', [Q], [
    {input:'Pod > Ephemeral Debug Containers > Attach BusyBox',result:'A BusyBox debug container attaches and its Console tab opens.'},
    {input:'Attach Custom > select target, image, executable and options',result:'The custom dialog previews a command before creating the debug container.'},
    {input:'Telepresence connect or intercept, when plugin and executable are available',result:'The separate Telepresence session or interception starts; prerequisites may produce prompts.'}
  ]),
  s('dialogs', ['DG-095','DG-037','DG-038'], 'Dialogs reference index', 'Open the named dialog documentation for rename, usage, run, file conflict or another action.', 'The selected dialog page opens.', 'This index is a discovery map. Its child dialogs need their own behavioral requirements and popup acceptance.'),
  s('differences-viewer-for-folders', ['DG-REQ-CAND-110-FOLDER-COMPARE-SYNC','DG-NEW-FOLDER-DIFF-SYNC'], 'Compare two folders > folder differences viewer', 'Choose comparison criteria and selected/all synchronization direction.', 'Difference rows are compared, copied or deleted according to the previewed operation.', 'Folder sync acts on files and may delete; SQL result diff does not cover this viewer.', [], [
    {input:'Select differing row > Sync Selected > Enter',result:'Only the selected difference is synchronized in the chosen direction.'},
    {input:'Sync All > Ctrl+Enter',result:'All eligible differences follow the selected directions; this is distinct from SQL execution.'},
    {input:'Choose per-row left/right copy or delete',result:'The resulting folder content changes only for the selected operation.'}
  ]),
  s('directories-used-by-the-ide-to-store-settings-caches-plugins-and-logs', ['DG-REQ-CAND-112-SYSTEM-LIFECYCLE','DG-CAND-HELP-DIAGNOSTICS'], 'Help > Diagnostic Tools > Special Files and Folders', 'Inspect or copy configuration, system/cache, plugin and log directory paths; change supported custom properties and restart.', 'The selected directory/path opens or copies, and overridden paths apply after restart.', 'The explicit per-directory discovery/override flow is absent from generic help or lifecycle entries.', [D], [
    {input:'Special Files and Folders > select directory > Alt+Enter',result:'The selected location opens in the file manager or its path can be copied.'},
    {input:'Change supported custom directory property > restart',result:'The corresponding data directory moves to the configured path on the next launch.'}
  ]),
  s('feature-trainer', ['DG-NEW-PLUGIN-MANAGEMENT','DG-GAP-ADDITIONAL-UI-001'], 'Welcome > Take a Quick Tour; Help > Learn IDE Features; View > Tool Windows > Learn', 'Open the trainer and complete a guided lesson; optionally change single tool-window-bar mode.', 'The Learn tool window guides interaction and marks lesson progress.', 'A training panel is a distinct interactive flow, not simply a help URL.', [F], [
    {input:'Take a Quick Tour or Learn IDE Features',result:'The Learn tool window and lesson selection appear.'},
    {input:'Perform a lesson action',result:'The trainer advances when the specified action is completed.'}
  ]),
  s('getting-started', ['DG-GAP-CROSS-IDE-001','DG-001','DG-011'], 'Getting started index', 'Choose first-run UI, shortcut, connection or query guidance.', 'The corresponding guide opens.', 'The index maps onboarding paths only; installed onboarding remains unobserved.'),
  s('gitlab-ci-cd', ['DG-CAND-YAML-EDITOR','DG-GAP-VCS-FULL-001','DG-NEW-PLUGIN-MANAGEMENT'], '.gitlab-ci.yml in editor', 'With GitLab/YAML plugins, complete and inspect stages/jobs, navigate usages, rename symbols and inject shell code.', 'The CI configuration receives GitLab-specific code insight and navigation.', 'Generic YAML or GitLab repository operations do not establish CI symbols and shell injection.', [G], [
    {input:'Ctrl+B or Find Usages on a GitLab CI stage/job',result:'Navigation resolves the matching declaration or usage within the CI configuration.'},
    {input:'Rename CI stage/job',result:'The related references update according to the GitLab CI model.'},
    {input:'Toggle shell injection for GitLab CI scripts',result:'Script bodies receive or lose shell-language assistance.'}
  ]),
  s('grammar', ['DG-CAND-SPELLCHECKING','DG-NEW-PLUGIN-MANAGEMENT'], 'Supported text, SQL string/comment or commit message', 'Use Natural Languages grammar/style inspection and Alt+Enter fix, disable rule or add exception.', 'The chosen grammar finding is corrected or suppressed in its specified scope.', 'Spelling dictionary operations do not cover grammar rules, style or scoped exceptions.', [L], [
    {input:'Alt+Enter on grammar/style finding > correction',result:'The proposed wording replaces the affected text.'},
    {input:'Alt+Enter > disable rule or add exception',result:'Future findings follow the selected inspection rule or exception scope.'}
  ]),
  s('helm', ['DG-CAND-YAML-EDITOR'], 'Project > New > Helm Chart; Settings > Tools > Build > Kubernetes', 'Configure/test Helm executable, create chart, inspect template values and render with value files.', 'Chart files are created and rendered output appears in a diff preview.', 'Kubernetes resource browsing alone does not cover Helm chart authoring and template execution.', [H,K], [
    {input:'New > Helm Chart > name',result:'helm create generates the chart files in the project.'},
    {input:'Ctrl+B on Helm template value',result:'Navigation opens the value source, including child-chart imports.'},
    {input:'Helm Template > select value files > Proceed',result:'Rendered manifest appears in a diff viewer against the source template.'},
    {input:'Helm Dependency Update or Helm Lint',result:'The corresponding Helm command updates dependencies or reports chart issues.'}
  ]),
  s('increasing-memory-heap', ['DG-REQ-CAND-112-SYSTEM-LIFECYCLE','DG-REQ-CAND-116-PERFORMANCE-PROFILING'], 'Help > Change Memory Settings', 'Set maximum heap and choose Save and Restart; optionally enable the status-bar memory indicator.', 'The memory limit changes on restart and usage indicator reflects the current process.', 'The documented heap field applies to the JetBrains JVM; Rocketbrain needs a separately verified analogous resource control.'),
  s('kubernetes', ['DG-NEW-PLUGIN-MANAGEMENT','DG-CAND-YAML-EDITOR'], 'Settings > Plugins > Kubernetes; Services > Kubernetes', 'Install required plugins, set kubectl/kubeconfig/API version, add cluster and inspect resources or pod logs.', 'The cluster appears in Services and YAML code insight follows its version.', 'Generic YAML and Docker support do not establish Kubernetes configuration, cluster navigation and logs.', [K], [
    {input:'Add kubeconfig with Project or Global scope',result:'The file is syntax-checked and its cluster entries apply in the chosen scope.'},
    {input:'Services > add cluster from kubeconfig or clipboard',result:'The selected cluster and resources appear when kubectl connects.'},
    {input:'Pod > view logs',result:'Container logs open for the selected pod/container.'}
  ]),
  s('managing-tasks-and-context', ['DG-REQ-CAND-110-ISSUE-NAVIGATION','DG-GAP-VCS-FULL-001'], 'Tools > Tasks & Contexts > Servers or Open Task', 'Configure local/remote task server, choose issue, attach context and commit template.', 'Task switching restores associated context and optional VCS metadata.', 'Issue lookup alone omits task/server configuration and context binding.', [T], [
    {input:'Open Task > choose local or remote issue',result:'The active task changes and associated context can load.'},
    {input:'Settings > Tools > Tasks > Servers > add server',result:'The provider URL and authentication settings are saved for task lookup.'},
    {input:'Share server URL in project settings',result:'Provider type and URL persist for collaborators without assuming shared credentials.'}
  ]),
  s('markdown-reference', ['DG-GAP-PROJECT-FILES-001'], 'Settings > Languages & Frameworks > Markdown', 'Select split/preview layout, sync scrolling, typography, CSS, table editing and code-fence assistance.', 'Markdown editor and preview follow the selected settings.', 'The reference defines settings and editor features beyond opening a plain .md file.', [M]),
  s('markdown', ['DG-GAP-PROJECT-FILES-001'], 'Open a Markdown file in project', 'Edit with toolbar/preview, follow heading links, find usages and rename headings.', 'The document/preview update and semantic links navigate or refactor.', 'Markdown Ctrl+B means bold while Ctrl+click follows a link; these differ from SQL and Java navigation keys.', [M], [
    {input:'Ctrl+B in Markdown prose',result:'Selected text is made bold or bold markup is toggled.'},
    {input:'Ctrl+click on Markdown link label',result:'Navigation jumps to the referenced heading or target.'},
    {input:'Alt+F7 or Shift+F6 on heading',result:'Usages are listed or heading references are renamed.'}
  ]),
  s('proofreading', ['DG-CAND-SPELLCHECKING','DG-NEW-PLUGIN-MANAGEMENT'], 'Editor or Settings > Editor > Natural Languages', 'Select language and spelling/grammar/style analysis; optionally enable AI-agent specification checks.', 'Text findings appear with quick fixes or configured exemptions.', 'Grammar and spelling are separate inspections; optional AI-agent spec analysis may have its own plugin/service and credits.', [L]),
  s('quick-start-guide', ['DG-GAP-CROSS-IDE-001','DG-001','DG-095'], 'Welcome or empty project > Database Explorer', 'Choose sample data or create MySQL, PostgreSQL or SQLite data source and open source settings.', 'The demo or configured source appears in Database Explorer.', 'Zero-data-source quick actions are part of the onboarding state; this guide does not prove every DBMS is supported.'),
  s('run_postgresql_sakila_database_in_docker_container', ['DG-REQ-CAND-115-DOCKER-ENGINE-SERVICES','DG-REQ-CAND-115-DOCKER-COMPOSE','DG-003','DG-074'], 'Docker Compose example > PostgreSQL Sakila data source', 'Start sample database service and connect with matching host/port, then query data.', 'A PostgreSQL sample database runs in Docker and appears as a data source.', 'The tutorial unexpectedly instructs creating a Go project/file; treat this as cross-product copy text, not evidence of a DataGrip Go workflow.'),
  s('setting-background-image', ['DG-REQ-CAND-112-APPEARANCE-EDITOR-PREFS'], 'Settings > Appearance & Behavior > Appearance > Background Image', 'Pick local image or URL and adjust opacity, scale, placement, mirroring and scope.', 'The background appears in the chosen editor/tool/window areas or clears.', 'A background image dialog has distinct preview, scope and reset behavior beyond a theme setting.', [B], [
    {input:'Choose image and opacity/scale/placement; select project-only or global scope',result:'The selected background applies to the requested area and scope.'},
    {input:'Clear background image',result:'The selected background is removed from the chosen area.'}
  ]),
  s('settings-grammar', ['DG-CAND-SPELLCHECKING'], 'Settings > Editor > Natural Languages > Grammar', 'Enable rules by scope and manage exceptions.', 'Grammar warnings follow the configured rule and exception set.', 'This settings path belongs to the grammar candidate, distinct from dictionary word storage.', [L]),
  s('settings-proofreading', ['DG-CAND-SPELLCHECKING'], 'Settings > Editor > Natural Languages > Proofreading', 'Add or remove proofing languages and set inspections.', 'The language model and findings change for supported text.', 'English is bundled; adding other language support is a separate resource action.', [L]),
  s('settings-spelling', ['DG-CAND-SPELLCHECKING'], 'Settings > Editor > Natural Languages > Spelling', 'Select global/project custom dictionaries or Hunspell and manage accepted words.', 'Misspellings follow the selected dictionary and scope.', 'This existing candidate covers dictionary persistence and project/global differences.', [], [
    {input:'Add accepted word to project or global dictionary',result:'The word is suppressed only in the selected dictionary scope.'},
    {input:'Remove accepted word',result:'The word can be flagged again by spellchecking.'}
  ]),
  s('settings-tools-rsync', ['DG-REQ-CAND-116-REMOTE-FILE-OPERATIONS'], 'Settings > Tools > Rsync for remote SFTP', 'Set rsync/ssh executable paths and synchronization options, then test.', 'Transfers use rsync where configured; normal SFTP remains available for other operations.', 'Bulk rsync synchronization needs a distinct transport/configuration contract and Windows prerequisite.', [R], [
    {input:'Test rsync executable and SSH path',result:'The dialog reports whether required tools can be invoked.'},
    {input:'Enable rsync for SFTP transfer',result:'Eligible uploads/downloads use rsync while navigation and deletion still use SFTP.'}
  ]),
  s('settings-tools', ['DG-GAP-IDE-SHELL-TOOLS-001'], 'Settings > Tools', 'Choose a Tools subcategory.', 'The corresponding tool settings pane opens.', 'This is an index/category page; child tools require separate behavioral evidence.'),
  s('share-code-with-gists', ['DG-GAP-VCS-FULL-001'], 'Editor selection/file or console output > Create Gist', 'Enter filename/description, choose public or secret, then create and optionally open browser.', 'A GitHub Gist URL is produced for the selected content.', 'Creating a gist uploads content externally and public/secret visibility is a distinct input choice; no app action was performed.', [], [
    {input:'Create Gist > Secret',result:'A non-listed gist URL is created for selected content.'},
    {input:'Create Gist > Public',result:'A publicly listed gist URL is created for selected content.'}
  ]),
  s('share-code-with-gitlab-snippets', ['DG-GAP-VCS-FULL-001','DG-NEW-PLUGIN-MANAGEMENT'], 'Editor or selected files > Create GitLab Snippet', 'Choose project/personal destination, up to ten files, paths and Private visibility.', 'A snippet is created and its URL can be copied or opened.', 'This is a separate external upload from GitLab clone/CI authoring; account/plugin and file-count conditions apply.', [], [
    {input:'Create project snippet',result:'The selected GitLab project owns the snippet.'},
    {input:'Create personal snippet with Private visibility',result:'The authenticated account owns a private snippet.'}
  ]),
  s('spellchecking', ['DG-CAND-SPELLCHECKING'], 'Identifier, string, comment, Markdown or commit message', 'Use Alt+Enter correction, add to dictionary, or change inspection scope.', 'The misspelling is corrected or suppressed according to content and dictionary scope.', 'Identifier rename is semantic; fixing a literal/comment may affect only one occurrence.', [], [
    {input:'Alt+Enter on misspelled identifier > Rename',result:'All semantic identifier occurrences are renamed.'},
    {input:'Alt+Enter on misspelled string/comment word > correction',result:'Only the chosen text occurrence changes.'},
    {input:'Save to project/global dictionary then Ctrl+Z',result:'The accepted word is stored in chosen scope and the action can be undone.'}
  ]),
  s('terraform', ['DG-NEW-PLUGIN-MANAGEMENT','DG-GAP-PROJECT-FILES-001'], 'Settings > Plugins > Terraform and HCL; Tools > Terraform Tools', 'Install plugin, detect/test/install Terraform CLI, create HCL files and navigate templates.', 'The file templates and Terraform-specific editor/run assistance become available.', 'Generic project files and YAML do not cover Terraform HCL, workspaces, stacks or CLI configuration.', [I], [
    {input:'Terraform Tools > Detect and Test or Install',result:'Executable path/version is validated or installation is offered.'},
    {input:'Project folder > New > Terraform File > template',result:'A file of the chosen Terraform/HCL type is created.'},
    {input:'Ctrl+B on templatefile path',result:'The referenced template file opens.'}
  ]),
  s('troubleshooting-section', ['DG-CAND-HELP-DIAGNOSTICS','DG-008','DG-019'], 'Troubleshooting index', 'Select connection, TLS, driver, object or performance symptom.', 'The corresponding diagnostic article opens.', 'This is a help index, not evidence of one universal repair command.'),
  s('tuning-the-ide', ['DG-REQ-CAND-112-SYSTEM-LIFECYCLE','DG-REQ-CAND-116-PERFORMANCE-PROFILING'], 'Help > Edit Custom VM Options or custom properties', 'Change advanced runtime values and restart when required.', 'The JetBrains JVM uses the changed value on later launch.', 'These settings are specific to the original runtime; the Rocketbrain equivalent must be chosen from its own architecture.'),
  s('tutorial-configuring-generic-task-server', ['DG-REQ-CAND-110-ISSUE-NAVIGATION'], 'Settings > Tools > Tasks > Servers > Generic', 'Set REST URL, authentication, GET/POST requests and response selectors.', 'Issue lookup can use the configured generic task endpoint.', 'The official flow lacks pagination and relies on Issue Trackers plugin; task-server setup belongs to the task/context candidate.', [T], [
    {input:'Add Generic server > Test',result:'The endpoint/authentication configuration is checked.'},
    {input:'Open Task against Generic server',result:'Only the supported non-paginated response set is searchable.'}
  ]),
  s('ui-reference', ['DG-095','DG-GAP-IDE-SHELL-TOOLS-001'], 'UI Reference index', 'Select tool window, menu, dialog or settings reference.', 'The selected UI documentation opens.', 'The index helps census scope but adds no directly executable action.'),
  s('uninstall', ['DG-REQ-CAND-115-INSTALLATION-DISTRIBUTION','DG-REQ-CAND-112-SYSTEM-LIFECYCLE'], 'OS installer, package manager or Toolbox app', 'Choose method-specific uninstall and optionally remove retained configuration/cache.', 'The application is removed; user data remains or is deleted according to method/choice.', 'Installation-specific behavior and optional data cleanup must not be conflated with an in-app update button.'),
  s('vagrant-support', ['DG-NEW-PLUGIN-MANAGEMENT','DG-GAP-IDE-SHELL-TOOLS-001'], 'Project Vagrantfile; Tools > Vagrant; Terminal', 'Install Vagrant plugin and executables, initialize file, add box and start/SSH/suspend/reload/halt/destroy instance.', 'The VM lifecycle follows the chosen Vagrant command.', 'The official page incorrectly labels its plugin section Space while prerequisites name Vagrant; plugin condition needs installed observation.', [V], [
    {input:'Terminal > vagrant init',result:'A Vagrantfile is created in the project root.'},
    {input:'Terminal > vagrant up or ssh',result:'The configured VM starts or an SSH session opens.'},
    {input:'Terminal > vagrant destroy',result:'The VM and provisioned resources are removed by Vagrant.'}
  ]),
  s('vagrant', ['DG-GAP-IDE-SHELL-TOOLS-001'], 'Settings > Tools > Vagrant', 'Set executable, provider, instance location, environment and boxes/plugins.', 'Vagrant integration uses the selected runtime and stored box configuration.', 'Removing a downloaded box can delete files, so the settings flow has a destructive branch.', [V], [
    {input:'Boxes > Alt+Insert',result:'An added box is available for configured instances.'},
    {input:'Boxes > Alt+Delete',result:'The chosen downloaded box is removed from local storage.'}
  ]),
  s('xslt-run-configurations', ['DG-CAND-XSLT-RUN'], 'Run > Edit Configurations > XSLT', 'Choose stylesheet and input XML, parameters and console/file output.', 'The transform runs and output appears in the chosen destination.', 'This is already represented by the XSLT candidate; file output may overwrite without a further confirmation.', [], [
    {input:'Select console output',result:'Transformation output appears in the run console.'},
    {input:'Select output file',result:'Transformation output is written to the file, replacing existing contents if present.'}
  ]),
  s('yaml', ['DG-CAND-YAML-EDITOR'], 'Open YAML file in editor', 'Complete schema keys, navigate alias/anchor, inspect and rename symbols.', 'YAML-specific editor actions resolve or modify the structured document.', 'The same Ctrl+B key navigates YAML anchors, whereas Markdown Ctrl+B toggles bold and SQL Ctrl+B resolves database objects.', [], [
    {input:'Ctrl+B on YAML alias',result:'Navigation opens its anchor declaration.'},
    {input:'Ctrl+B on YAML anchor',result:'The relevant anchor usages are shown.'},
    {input:'Shift+F6 on YAML symbol',result:'References to the renamed symbol update.'}
  ])
];

export const newCandidates = [
  {id:T,sourceSlug:'contexts.html',entry:'Tools > Tasks & Contexts, plus Settings > Tools > Tasks > Servers.',input:'Save/load/clear context; select local/remote task; configure issue provider and bind commit template.',result:'Switching work restores named tabs/bookmarks/breakpoints and task metadata.',boundary:'Issue navigation and VCS history do not persist a task-specific IDE context or generic task-server contract.'},
  {id:K,sourceSlug:'kubernetes.html',entry:'Settings > Plugins > Kubernetes; Services > Kubernetes.',input:'Configure kubectl, kubeconfig scope and API version; connect cluster and browse resources/logs.',result:'The selected cluster and pod resources/logs appear in Services with version-aware YAML insight.',boundary:'Docker Services and generic YAML editing do not establish kubectl or cluster state; optional plugins and external CLI are prerequisites.'},
  {id:Q,sourceSlug:'debugging-in-kubernetes.html',entry:'Services > pod > Ephemeral Debug Containers.',input:'Attach BusyBox or configure custom target/image/executable; optional Telepresence connection/interception.',result:'An ephemeral debug console or Telepresence session opens after prerequisite checks.',boundary:'Kubernetes browsing and Java/SQL debugger controls do not provide pod-specific ephemeral debug attachment.'},
  {id:F,sourceSlug:'feature-trainer.html',entry:'Welcome > Take a Quick Tour, Help > Learn IDE Features or View > Tool Windows > Learn.',input:'Choose a lesson and carry out its instructed UI actions.',result:'Interactive progress and next lesson appear in the Learn tool window.',boundary:'Static Help and settings do not implement lesson state, guidance overlays or exercise completion.'},
  {id:G,sourceSlug:'gitlab-ci-cd.html',entry:'.gitlab-ci.yml editor with GitLab and YAML plugins.',input:'Complete/inspect stages and jobs, navigate/rename references and enable script language injection.',result:'GitLab CI-specific diagnostics, navigation and shell assistance work in the configuration file.',boundary:'Generic YAML and GitLab clone or snippet flows do not understand CI stage/job symbols.'},
  {id:L,sourceSlug:'grammar.html',entry:'Editor text or Natural Languages proofreading settings.',input:'Choose grammar/style language, rules, exceptions and Alt+Enter fix or suppression.',result:'Grammar/style findings change according to content and configured scope.',boundary:'Spellcheck dictionaries cover word spelling, not grammar rules, style findings or optional agent-spec analysis.'},
  {id:H,sourceSlug:'helm.html',entry:'Project > New > Helm Chart or chart context menu > Helm Template/Lint/Dependency Update.',input:'Configure Helm CLI, create chart, navigate values, render with value files or run chart checks.',result:'Generated chart, rendered diff preview or dependency/lint result appears.',boundary:'Kubernetes cluster browsing does not cover Helm template rendering or chart lifecycle.'},
  {id:M,sourceSlug:'markdown.html',entry:'Project Markdown file and Markdown settings.',input:'Edit/preview Markdown, choose layout, follow links, find heading uses and rename headings.',result:'Preview and semantic navigation/refactoring respond to content; Ctrl+B toggles bold in prose.',boundary:'Plain file editing or generic Ctrl+B navigation does not establish Markdown-specific preview, links or heading model.'},
  {id:R,sourceSlug:'settings-tools-rsync.html',entry:'Settings > Tools > Rsync for SFTP connection.',input:'Configure/test rsync and ssh executables, then enable eligible transfer synchronization.',result:'Bulk transfer uses rsync while ordinary remote browsing/deletion remains SFTP.',boundary:'General remote file operations do not include rsync transport setup, options or Windows tool prerequisites.'},
  {id:I,sourceSlug:'terraform.html',entry:'Settings > Plugins > Terraform and HCL; Tools > Terraform Tools; project New > Terraform File.',input:'Install plugin, detect/test CLI and author Terraform/HCL files with template navigation.',result:'HCL-specific completion/navigation and Terraform execution become available when prerequisites pass.',boundary:'Generic project file or YAML support does not cover HCL schema, Terraform workspaces/stacks/tests and CLI settings.'},
  {id:V,sourceSlug:'vagrant-support.html',entry:'Settings > Tools > Vagrant and project Terminal/Vagrantfile.',input:'Set executable/provider/boxes, initialize file and invoke VM lifecycle commands.',result:'The configured Vagrant instance starts, connects, pauses, reloads, halts or is destroyed.',boundary:'Terminal alone does not provide IDE Vagrant settings and box management; official plugin text is internally inconsistent and needs observation.'},
  {id:B,sourceSlug:'setting-background-image.html',entry:'Settings > Appearance & Behavior > Appearance > Background Image.',input:'Choose image URL/path, opacity/scale/placement and editor/tool/window/project scope or clear.',result:'The requested background renders or is removed in the selected scope.',boundary:'Theme/color settings do not capture background image source, preview, scoped application and clearing.'},
  {id:D,sourceSlug:'directories-used-by-the-ide-to-store-settings-caches-plugins-and-logs.html',entry:'Help > Diagnostic Tools > Special Files and Folders and custom properties.',input:'Inspect/open/copy config, cache, plugin and log paths; override supported paths and restart.',result:'Directory locations are discoverable and supported overrides take effect on restart.',boundary:'General log viewing and startup settings do not expose all data locations or their override/cleanup behavior.'}
];
