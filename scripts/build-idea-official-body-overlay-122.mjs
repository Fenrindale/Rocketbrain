import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "add-edit-palette-component",
    "group": "swing-designer",
    "ids": [
      "IDEA-001",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-122-001",
      "title": "Custom Swing component palette registration dialog"
    },
    "entry": "Install Swing UI Designer; open GUI Designer Palette and Add/Edit Palette Component.",
    "interaction": "Enter component class, form binding, icon and group in the palette component dialog.",
    "result": "Custom Swing component appears in the selected Palette group.",
    "next": "Compare Palette context action, dialog fields, validation and resulting component.",
    "bytes": 3437,
    "sha": "dd324d2efe877bf01e3e12cf0cb22d38d5f572e3d7276d862a8dc432a5a2e786"
  },
  {
    "slug": "big-data-tools-alibaba-oss",
    "group": "remote-storage",
    "ids": [
      "IDEA-111",
      "IDEA-114"
    ],
    "entry": "Install Remote File Systems; Big Data Tools tool window > Add connection > Alibaba OSS.",
    "interaction": "Fill credential provider chain, scope, proxy and SSL and test/save the connection.",
    "result": "The Alibaba OSS storage appears as a browsable Big Data Tools connection.",
    "next": "Compare provider menu, connection dialog fields, validation and tree result.",
    "bytes": 3832,
    "sha": "a74af13bdb38117ee7ff24a557bc8585d1c9ffa59daa106e2ea233ba59f41257"
  },
  {
    "slug": "big-data-tools-aws-s3",
    "group": "remote-storage",
    "ids": [
      "IDEA-111",
      "IDEA-114"
    ],
    "entry": "Install Remote File Systems; Big Data Tools tool window > Add connection > AWS S3.",
    "interaction": "Fill default credentials chain or credentials profile, scope, proxy and SSL and test/save the connection.",
    "result": "The AWS S3 storage appears as a browsable Big Data Tools connection.",
    "next": "Compare provider menu, connection dialog fields, validation and tree result.",
    "bytes": 4795,
    "sha": "bce5199c81973f5ab7d09a9272a226b08279a1e039abac979acabc4d558e4570"
  },
  {
    "slug": "big-data-tools-azure",
    "group": "remote-storage",
    "ids": [
      "IDEA-111",
      "IDEA-114"
    ],
    "entry": "Install Remote File Systems; Big Data Tools tool window > Add connection > Azure.",
    "interaction": "Fill Azure account authentication, storage scope and SSL and test/save the connection.",
    "result": "The Azure storage appears as a browsable Big Data Tools connection.",
    "next": "Compare provider menu, connection dialog fields, validation and tree result.",
    "bytes": 3048,
    "sha": "e72286b4697854a277f5230a616995ab138f0813882814d2f5779900a01e92a6"
  },
  {
    "slug": "big-data-tools-cloudflare-r2",
    "group": "remote-storage",
    "ids": [
      "IDEA-111",
      "IDEA-114"
    ],
    "entry": "Install Remote File Systems; Big Data Tools tool window > Add connection > Cloudflare R2.",
    "interaction": "Fill endpoint, access keys, scope, proxy and SSL and test/save the connection.",
    "result": "The Cloudflare R2 storage appears as a browsable Big Data Tools connection.",
    "next": "Compare provider menu, connection dialog fields, validation and tree result.",
    "bytes": 2996,
    "sha": "b2796b2e191a93c4ff31b6084342dd1c62fce61457badf6c7b95fd72e9da7371"
  },
  {
    "slug": "big-data-tools-configuration",
    "group": "optional-plugin-status",
    "ids": [
      "IDEA-111",
      "IDEA-114"
    ],
    "entry": "Open Settings > Plugins and locate Big Data Tools/Remote File Systems.",
    "interaction": "Read compatibility and dependency status; the legacy umbrella plugin is no longer supported.",
    "result": "Only current Remote File Systems and Big Data Tools Core routes remain documented.",
    "next": "Check plugin availability and dependencies; do not infer legacy plugin UI parity.",
    "bytes": 932,
    "sha": "0a3c4da5d76a11ce3c1f9a7af734f2e41ec7f960bb2d16be999d9c1a638f118b"
  },
  {
    "slug": "big-data-tools-data-files",
    "group": "remote-storage",
    "ids": [
      "IDEA-111",
      "IDEA-113"
    ],
    "candidate": {
      "id": "IDEA-CAND-122-002",
      "title": "Remote storage file explorer, editor viewer and transfer flow"
    },
    "entry": "Big Data Tools tool window: select a connected storage, directory or file.",
    "interaction": "Use context menu create/copy/move/rename/upload, Find path with Tab completion, Preview, viewer columns and drag/drop confirmation.",
    "result": "Storage tree and editor viewer reflect file operation; table preview for Parquet/ORC/Avro/CSV is explicitly unavailable.",
    "next": "Compare tree context menu, Find popup, file info/editor viewer, drag confirmation and resulting storage.",
    "bytes": 11316,
    "sha": "5a656d4408d4d4f86c32f6124ba94760551111044104f20cd39757c30018607d"
  },
  {
    "slug": "big-data-tools-digitalocean-spaces",
    "group": "remote-storage",
    "ids": [
      "IDEA-111",
      "IDEA-114"
    ],
    "entry": "Big Data Tools > Add connection > DigitalOcean Spaces.",
    "interaction": "Supply endpoint, access keys and project/proxy/SSL options; test and save.",
    "result": "The storage appears in the Big Data Tools tree.",
    "next": "Compare provider-specific form, test feedback and tree.",
    "bytes": 3007,
    "sha": "e76ffb1eb741ce5f48a71f958333f6dc7aaf09446e32f099bdfdd44a1d8ecf8f"
  },
  {
    "slug": "big-data-tools-flink",
    "group": "optional-plugin-status",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open Settings > Plugins and look up Flink.",
    "interaction": "Check documented compatibility: plugin is unsupported after IDEA 2026.2.",
    "result": "This 2026.3 page supplies no current job-monitoring UI procedure.",
    "next": "Do not count Flink job UI as an installed-base requirement.",
    "bytes": 548,
    "sha": "8ee2bb1e2ad0646aa08a6c837ffec2b333fbd457d4aca3d1912e1046e4b2d59d"
  },
  {
    "slug": "big-data-tools-google-cloud-storage",
    "group": "remote-storage",
    "ids": [
      "IDEA-111",
      "IDEA-114"
    ],
    "entry": "Big Data Tools > Add connection > Google Cloud Storage.",
    "interaction": "Authenticate GCloud account through browser and select Project ID; save connection.",
    "result": "Google Cloud Storage buckets appear in tree.",
    "next": "Compare sign-in, Project ID, connection test and tree.",
    "bytes": 2913,
    "sha": "a08313bc0848b614cc435b97c79867ca9f30d0f1a996d1297c2468b61f1cc73b"
  },
  {
    "slug": "big-data-tools-hdfs",
    "group": "remote-storage",
    "ids": [
      "IDEA-111",
      "IDEA-114"
    ],
    "entry": "Big Data Tools > Add connection > HDFS.",
    "interaction": "Set cluster URI or configuration, optional Kerberos and SSH tunnel, then test/save.",
    "result": "HDFS directories become browsable.",
    "next": "Compare cluster selector, auth/SSH tabs, validation and tree.",
    "bytes": 5105,
    "sha": "63c27c0fd0ec889757b0b5382139f5835d08f997d39a6cad02d60b4596fb2957"
  },
  {
    "slug": "big-data-tools-kafka",
    "group": "optional-plugin-status",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open Settings > Plugins and find Kafka.",
    "interaction": "Install separate Kafka plugin if supported; current page refers to external documentation.",
    "result": "No Kafka monitoring UI procedure is established by this IDEA page.",
    "next": "Record plugin availability only; do not claim same-input monitoring parity.",
    "bytes": 639,
    "sha": "f5b20709362b0f8ae65380d83f4f6b1606a64918b520950cad9ffca97daa1abc"
  },
  {
    "slug": "big-data-tools-kerberos",
    "group": "remote-storage-auth",
    "ids": [
      "IDEA-111",
      "IDEA-114"
    ],
    "entry": "Big Data Tools HDFS connection settings > Authentication > Kerberos.",
    "interaction": "Choose Kerberos settings and configuration for HDFS access.",
    "result": "Authenticated HDFS connection can browse storage or report auth error.",
    "next": "Compare Kerberos settings, account selector, error message and connection test.",
    "bytes": 3924,
    "sha": "830b471749685ae40b76478e967d219e63021c56f2bda5cace2328fc11fb6580"
  },
  {
    "slug": "big-data-tools-linode",
    "group": "remote-storage",
    "ids": [
      "IDEA-111",
      "IDEA-114"
    ],
    "entry": "Big Data Tools > Add connection > Linode.",
    "interaction": "Supply endpoint, keys, project scope, proxy and SSL options; test/save.",
    "result": "Linode storage appears in connection tree.",
    "next": "Compare provider form, validation and tree.",
    "bytes": 2929,
    "sha": "72d9963bc02299333cacc66424d8c2bce242fae11c0fb3df9b1b703515f93d04"
  },
  {
    "slug": "big-data-tools-local-file-system",
    "group": "remote-storage",
    "ids": [
      "IDEA-111"
    ],
    "entry": "Big Data Tools > Add connection > Local file system.",
    "interaction": "Select a local directory and project scope; save.",
    "result": "Local directory appears alongside remote storages.",
    "next": "Compare directory picker, scope field and tree.",
    "bytes": 1646,
    "sha": "e4f0f3d06b5d3d5d51fcebc90d4150f45a49893fd143ff4c540c84e1ad126f8f"
  },
  {
    "slug": "big-data-tools-metastore-core",
    "group": "optional-plugin-status",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open Settings > Plugins and locate Metastore Core.",
    "interaction": "Read unsupported plugin status for current IDEA 2026.3.",
    "result": "No current Hive/Glue/YARN/EMR/Dataproc UI workflow is established by this page.",
    "next": "Do not count obsolete Metastore UI as installed-base parity.",
    "bytes": 596,
    "sha": "fabb4a3ef302f7d68be7658ddf66f409a581ec9a6aab6bbfca390e5f2617d042"
  },
  {
    "slug": "big-data-tools-minio",
    "group": "remote-storage",
    "ids": [
      "IDEA-111",
      "IDEA-114"
    ],
    "entry": "Big Data Tools > Add connection > MinIO.",
    "interaction": "Supply S3-compatible endpoint and credentials, scope, proxy and SSL; test/save.",
    "result": "MinIO buckets appear in tree.",
    "next": "Compare endpoint/auth fields, test feedback and tree.",
    "bytes": 2959,
    "sha": "30d06411eb7850c758e5c3a5b72b621e257120ffd76fe756be0e4d5f90e71849"
  },
  {
    "slug": "big-data-tools-remote-file-systems",
    "group": "optional-plugin",
    "ids": [
      "IDEA-111",
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > Remote File Systems, then View > Tool Windows > Big Data Tools.",
    "interaction": "Install plugin with Big Data Tools Core dependency and open tool window.",
    "result": "Remote storage providers are offered through one tree and connection settings.",
    "next": "Compare plugin entitlement/dependency, tool-window stripe and provider list.",
    "bytes": 2504,
    "sha": "1ae1c02eb513c67f10104ba210e364b5d3a30c83bdedf5ad612247742b76f835"
  },
  {
    "slug": "big-data-tools-sftp",
    "group": "remote-storage",
    "ids": [
      "IDEA-111",
      "IDEA-096"
    ],
    "entry": "Big Data Tools > Add connection > SFTP.",
    "interaction": "Select an SSH configuration and optional custom server command; test/save.",
    "result": "SFTP server files appear in Big Data Tools tree.",
    "next": "Compare SSH configuration picker, command field and tree.",
    "bytes": 3634,
    "sha": "7fcd78066d18ac81a45bfce603e408a01e83bf28fe6da4cb5c2e4f433c6a5cdf"
  },
  {
    "slug": "big-data-tools-spark",
    "group": "optional-plugin-status",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open Settings > Plugins and look up Spark.",
    "interaction": "Check documented compatibility: plugin is unsupported after IDEA 2026.2.",
    "result": "This page supplies no current Spark job UI procedure.",
    "next": "Do not infer job submission UI from obsolete-plugin status.",
    "bytes": 575,
    "sha": "773013ab65dcbba18e912ee44b297c7fad548f64afafec690c88c1f8e327942c"
  },
  {
    "slug": "big-data-tools-support",
    "group": "remote-storage",
    "ids": [
      "IDEA-111",
      "IDEA-114"
    ],
    "entry": "Install Remote File Systems and open right-side Big Data Tools window or View > Tool Windows > Big Data Tools.",
    "interaction": "Use toolbar Add/Delete/Refresh/Settings/Find/Open in Editor; configure under Settings > Tools > Big Data Tools.",
    "result": "Connections are controlled from the window and settings page.",
    "next": "Compare right tool-window stripe, toolbar order and Settings page.",
    "bytes": 3052,
    "sha": "59d42195e43031700cbc2b99fa1cebabf42e2ab2e90cb7a87bc982a3f7c3de61"
  },
  {
    "slug": "big-data-tools-tencent-cos",
    "group": "remote-storage",
    "ids": [
      "IDEA-111",
      "IDEA-114"
    ],
    "entry": "Big Data Tools > Add connection > Tencent COS.",
    "interaction": "Enter endpoint/keys, scope, proxy and SSL; test/save.",
    "result": "Tencent COS buckets appear in tree.",
    "next": "Compare provider form, validation and tree.",
    "bytes": 2884,
    "sha": "47202b9d5e42f1bc96ffbd8a10f14d534a6b6f860bf776b2b6f67258feba3ff4"
  },
  {
    "slug": "big-data-tools-yandex-object-storage",
    "group": "remote-storage",
    "ids": [
      "IDEA-111",
      "IDEA-114"
    ],
    "entry": "Big Data Tools > Add connection > Yandex Object Storage.",
    "interaction": "Enter endpoint/keys, scope, proxy and SSL; test/save.",
    "result": "Yandex storage appears in tree.",
    "next": "Compare provider form, validation and tree.",
    "bytes": 3216,
    "sha": "d31e171e3f92b78281489c6b8c134da55ad3a16feccc4fa3fa572f2c1a4eacdc"
  },
  {
    "slug": "big-data-tools-zeppelin-notebooks",
    "group": "optional-plugin-status",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open Settings > Plugins and look up Zeppelin.",
    "interaction": "Check documented compatibility: plugin is unsupported after IDEA 2023.3.",
    "result": "This current page supplies no Zeppelin notebook UI procedure.",
    "next": "Do not infer supported Zeppelin UI from obsolete plugin.",
    "bytes": 585,
    "sha": "86e6a429885302f61be207012764146f98c5766e3ac54e6d14d5f98e82c24859"
  },
  {
    "slug": "code-with-me",
    "group": "optional-plugin-status",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open Settings > Plugins and locate Code With Me.",
    "interaction": "Check separate plugin compatibility: latest listed compatible IDEA is 2026.1.",
    "result": "This 2026.3 page gives no current collaboration UI procedure.",
    "next": "Check availability only; keep original UI observation unknown.",
    "bytes": 786,
    "sha": "e2617b1936489f81adcc6b32fc871ba401dcbbef41dc306617f6ccac532a2cfd"
  },
  {
    "slug": "components-properties",
    "group": "swing-designer",
    "ids": [
      "IDEA-001",
      "IDEA-114"
    ],
    "entry": "Open a .form with Swing UI Designer; select component.",
    "interaction": "Edit code binding, sizing, alignment and component properties in Property inspector.",
    "result": "Selected component and bound class update from property changes.",
    "next": "Compare property categories, value editors and form/source effect.",
    "bytes": 11722,
    "sha": "9a4dab9ff19dc2c04ba5ff4c5380e4d6708f66dfcd3fa8b3b7ec4306a1a18b68"
  },
  {
    "slug": "components-treeview",
    "group": "swing-designer",
    "ids": [
      "IDEA-001",
      "IDEA-114"
    ],
    "entry": "Open a .form in Swing UI Designer and focus Component Tree.",
    "interaction": "Expand containment hierarchy, multi-select or drag components between containers.",
    "result": "Form selection and containment mirror the tree.",
    "next": "Compare tree placement, selection sync and drag result.",
    "bytes": 1978,
    "sha": "608f1f2774844b27d0f968004c82827f42a74ee3a193f99dafeaf7924f37cda4"
  },
  {
    "slug": "configuring-jupyter-notebook",
    "group": "jupyter-server",
    "ids": [
      "IDEA-110"
    ],
    "candidate": {
      "id": "IDEA-CAND-122-003",
      "title": "Managed and external Jupyter server configuration flow"
    },
    "entry": "Open Jupyter tool window or Project context menu > New > Jupyter connection.",
    "interaction": "Add Managed or External server, configure executable/URL/token/SSH and Test connection; remove via configuration window.",
    "result": "Server node and notebook access appear in Project/Jupyter views.",
    "next": "Compare add popup, Managed/External settings branches, Test connection and remove flow.",
    "bytes": 12489,
    "sha": "30bded406ffce95828fb2f83f8ef9ffff776047425883e2ac5cd6cd9f140db87"
  },
  {
    "slug": "contexts",
    "group": "tasks-contexts",
    "ids": [
      "IDEA-001",
      "IDEA-113"
    ],
    "candidate": {
      "id": "IDEA-CAND-122-004",
      "title": "Save/load workspace contexts for tabs, bookmarks and breakpoints"
    },
    "entry": "Install Issue Trackers; Tools > Tasks & Contexts > Save Context.",
    "interaction": "Name a context, then Load Context popup, Clear Context or Remove; capture tabs, bookmarks and breakpoints.",
    "result": "Saved workspace context restores selected editor and navigation state.",
    "next": "Compare menu, Save dialog, Load popup and restore/clear results.",
    "bytes": 2683,
    "sha": "354881e936c3eb768138f2f8f86ab93048735fe1493133e10a1bb03b5489c103"
  },
  {
    "slug": "design-gui-using-swing",
    "group": "swing-designer",
    "ids": [
      "IDEA-001",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-122-005",
      "title": "Swing form designer create, edit, preview and source binding"
    },
    "entry": "Install Swing UI Designer; Project tool window > New > GUI Form.",
    "interaction": "Create bound class, place Palette components, inspect tree/properties, preview and set look and feel.",
    "result": "Form and Java binding are created; preview shows the assembled UI.",
    "next": "Compare New GUI Form dialog, four-pane layout, Palette drag, preview and bound source.",
    "bytes": 13513,
    "sha": "ac1b52450942034d80b568094db03bfce6103ab8528690be243f174e2d64b98a"
  },
  {
    "slug": "detecting-and-fixing-data-issues",
    "group": "jupyter-dataframe",
    "ids": [
      "IDEA-110"
    ],
    "entry": "Open a pandas DataFrame viewer and its Dataset Issues toolbar button.",
    "interaction": "Inspect missing values, duplicates, outliers and constant columns; apply offered fixes.",
    "result": "DataFrame quality issues are highlighted and can be corrected.",
    "next": "Compare Dataset Quality Issues dialog and DataFrame changes; this is not a database result grid.",
    "bytes": 7938,
    "sha": "4cf7ecdc866b96bc2180c3593d6510fbf0e5689eef22417f7c7106ac3c51f448"
  },
  {
    "slug": "editing-jupyter-notebook-files",
    "group": "jupyter-editor",
    "ids": [
      "IDEA-110"
    ],
    "entry": "Project context menu > New > Jupyter Notebook or open an .ipynb file.",
    "interaction": "Switch edit/command mode; add/run/move Markdown and code cells, convert/export notebook and edit toolbar.",
    "result": "Notebook cells, outputs and converted Python file update.",
    "next": "Compare notebook toolbar, mode keyboard behavior, context actions and output.",
    "bytes": 16854,
    "sha": "10155d829e31e8aee99eabb6db3f61b7be1baee811d7f99f056206576bf6cc65"
  },
  {
    "slug": "form-workspace",
    "group": "swing-designer",
    "ids": [
      "IDEA-001",
      "IDEA-114"
    ],
    "entry": "Open a .form; use the central Swing form workspace context menu.",
    "interaction": "Place components and invoke Preview, Show Grid/Tags, Jump to Source, Duplicate, Morph, Surround or listener actions.",
    "result": "Canvas, selection and Java binding reflect the action.",
    "next": "Compare central canvas layout and each context-menu branch.",
    "bytes": 3342,
    "sha": "28ecd33e4734ee8f059248316d7783619f1dcd1dac6a2eef933e3ffe67ed4026"
  },
  {
    "slug": "how-to-use-wsl-development-environment-in-product",
    "group": "wsl-project",
    "ids": [
      "IDEA-097",
      "IDEA-071"
    ],
    "entry": "Welcome > Connect to Remote or File > Connect to Remote; choose WSL.",
    "interaction": "Create/open project in WSL filesystem, select instance/location/JDK/build, or configure Run on > WSL.",
    "result": "Project opens with remote environment and run target.",
    "next": "Compare Welcome/File entry, WSL instance wizard, location settings and Run target.",
    "bytes": 13609,
    "sha": "ab0d583c8d8622f8cd557fd593058c4352668c77927cb64bb8765a2fd811abd0"
  },
  {
    "slug": "inspector",
    "group": "swing-designer",
    "ids": [
      "IDEA-001",
      "IDEA-114"
    ],
    "entry": "Open Swing GUI form and select component; focus Property inspector.",
    "interaction": "Change basic/expert and layout values, open value dialog, Restore Default, Quick Documentation or Jump to Source.",
    "result": "Property value and form layout update; source/docs action navigates.",
    "next": "Compare inspector groups, Expert toggle, editors and context menu.",
    "bytes": 3178,
    "sha": "6a5ad93f9e926fff6c31ce2438e1815a9b5633a784ef5d70b028320293fb7fc7"
  },
  {
    "slug": "install-plugins-from-the-command-line",
    "group": "plugin-cli",
    "ids": [
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-122-006",
      "title": "Plugin installation by command line and custom repository"
    },
    "entry": "Quit IDE and invoke idea64.exe installPlugins from the Windows command line.",
    "interaction": "Provide plugin IDs and optional repository URL; restart IDE after installation.",
    "result": "Plugin is installed into IDE plugin directory and appears at next launch.",
    "next": "Compare CLI syntax/result, first-launch settings-import effect and plugin listing.",
    "bytes": 4695,
    "sha": "9e6862d897b321178dbe0fddfcc4eb79f17d02b84bf9177a30e8164231802222"
  },
  {
    "slug": "interactive-js-widgets",
    "group": "jupyter-editor",
    "ids": [
      "IDEA-110"
    ],
    "entry": "Open a Jupyter notebook and write a supported JavaScript widget in a code cell.",
    "interaction": "Run cell, grant/handle notebook security requirements and interact with rendered control.",
    "result": "Widget is rendered with interactive state in notebook output.",
    "next": "Compare supported widget rendering, trust/security prompt and live interaction.",
    "bytes": 2489,
    "sha": "888bc8d3007a07ba3cd618d2a3f508f1b3838eba11314e6a8d73a2d74d85e929"
  },
  {
    "slug": "jshell-console",
    "group": "optional-plugin-status",
    "ids": [
      "IDEA-049",
      "IDEA-114"
    ],
    "entry": "Tools > JShell Console is documented only for an optional JShell plugin.",
    "interaction": "Check plugin availability; current page links procedural help to IDEA 2025.2.",
    "result": "No bundled JShell UI procedure is established by 2026.3 page.",
    "next": "Check optional plugin state without claiming bundled console parity.",
    "bytes": 609,
    "sha": "0853e20e89f1f31b077414c3c161f7f08396bbc900c13afcdbf7d7479b6e97cf"
  },
  {
    "slug": "jupyter-notebook-support",
    "group": "jupyter-editor",
    "ids": [
      "IDEA-110"
    ],
    "entry": "Open an .ipynb notebook; use notebook toolbar, cell toolbar, Jupyter tool window and Variables window.",
    "interaction": "Run cells, customize sticky/cell toolbar under Settings, open console, inspect variables.",
    "result": "Cells execute and outputs/variables update in companion views.",
    "next": "Compare editor toolbar, cell actions, settings, console and variables window.",
    "bytes": 15530,
    "sha": "7d41958cfcfccaf72151031fc56b109cbaf0eb63aadd6c96639c46ae60d35758"
  },
  {
    "slug": "linkedin-connected-apps",
    "group": "optional-plugin",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Install LinkedIn Connected Apps; open its IDE widget.",
    "interaction": "View proficiency level, share badge or use widget More > Disconnect from LinkedIn.",
    "result": "Profile widget and LinkedIn connection state update.",
    "next": "Compare widget placement, proficiency flow and disconnect confirmation.",
    "bytes": 5874,
    "sha": "e930be2913ee1aabae5bca7cb44a3f07755ebd5a26b7fe16c812e0b7a5de8d33"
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
  'idea-official-body-review-addendum-121'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 905) throw new Error(`Expected 905 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-122-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.122', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-122.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  '원격 파일 시스템·선택형 플러그인의 지원 경계를 표시하고 Swing UI Designer·Jupyter·WSL의 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-122.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-122.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-122.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
