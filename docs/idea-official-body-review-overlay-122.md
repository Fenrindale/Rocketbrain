# IntelliJ 공식 본문 검토 0.122

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 905개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-122.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **945/1275**, 아직 검토 기록이 없는 주제는 **330개**다. 기존 요구사항 밖의 후보는 **6개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Add/Edit palette component](https://www.jetbrains.com/help/idea/2026.3/add-edit-palette-component.html) | IDEA-001, IDEA-114; IDEA-CAND-122-001 | Compare Palette context action, dialog fields, validation and resulting component. |
| [Alibaba OSS](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-alibaba-oss.html) | IDEA-111, IDEA-114 | Compare provider menu, connection dialog fields, validation and tree result. |
| [AWS S3](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-aws-s3.html) | IDEA-111, IDEA-114 | Compare provider menu, connection dialog fields, validation and tree result. |
| [Azure](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-azure.html) | IDEA-111, IDEA-114 | Compare provider menu, connection dialog fields, validation and tree result. |
| [Cloudflare R2](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-cloudflare-r2.html) | IDEA-111, IDEA-114 | Compare provider menu, connection dialog fields, validation and tree result. |
| [Big Data Tools plugin](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-configuration.html) | IDEA-111, IDEA-114 | Check plugin availability and dependencies; do not infer legacy plugin UI parity. |
| [Work with data files](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-data-files.html) | IDEA-111, IDEA-113; IDEA-CAND-122-002 | Compare tree context menu, Find popup, file info/editor viewer, drag confirmation and resulting storage. |
| [DigitalOcean Spaces](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-digitalocean-spaces.html) | IDEA-111, IDEA-114 | Compare provider-specific form, test feedback and tree. |
| [Flink](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-flink.html) | IDEA-114 | Do not count Flink job UI as an installed-base requirement. |
| [Google Cloud Storage](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-google-cloud-storage.html) | IDEA-111, IDEA-114 | Compare sign-in, Project ID, connection test and tree. |
| [HDFS](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-hdfs.html) | IDEA-111, IDEA-114 | Compare cluster selector, auth/SSH tabs, validation and tree. |
| [Kafka](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-kafka.html) | IDEA-114 | Record plugin availability only; do not claim same-input monitoring parity. |
| [Kerberos](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-kerberos.html) | IDEA-111, IDEA-114 | Compare Kerberos settings, account selector, error message and connection test. |
| [Linode](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-linode.html) | IDEA-111, IDEA-114 | Compare provider form, validation and tree. |
| [Local file system](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-local-file-system.html) | IDEA-111 | Compare directory picker, scope field and tree. |
| [Metastore Core](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-metastore-core.html) | IDEA-114 | Do not count obsolete Metastore UI as installed-base parity. |
| [MinIO](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-minio.html) | IDEA-111, IDEA-114 | Compare endpoint/auth fields, test feedback and tree. |
| [Remote File Systems](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-remote-file-systems.html) | IDEA-111, IDEA-114 | Compare plugin entitlement/dependency, tool-window stripe and provider list. |
| [SFTP](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-sftp.html) | IDEA-111, IDEA-096 | Compare SSH configuration picker, command field and tree. |
| [Spark](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-spark.html) | IDEA-114 | Do not infer job submission UI from obsolete-plugin status. |
| [Big Data Tools](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-support.html) | IDEA-111, IDEA-114 | Compare right tool-window stripe, toolbar order and Settings page. |
| [Tencent COS](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-tencent-cos.html) | IDEA-111, IDEA-114 | Compare provider form, validation and tree. |
| [Yandex Object Storage](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-yandex-object-storage.html) | IDEA-111, IDEA-114 | Compare provider form, validation and tree. |
| [Zeppelin](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-zeppelin-notebooks.html) | IDEA-114 | Do not infer supported Zeppelin UI from obsolete plugin. |
| [Getting started with Code With Me](https://www.jetbrains.com/help/idea/2026.3/code-with-me.html) | IDEA-114 | Check availability only; keep original UI observation unknown. |
| [Component properties](https://www.jetbrains.com/help/idea/2026.3/components-properties.html) | IDEA-001, IDEA-114 | Compare property categories, value editors and form/source effect. |
| [Component Tree](https://www.jetbrains.com/help/idea/2026.3/components-treeview.html) | IDEA-001, IDEA-114 | Compare tree placement, selection sync and drag result. |
| [Manage Jupyter notebook servers](https://www.jetbrains.com/help/idea/2026.3/configuring-jupyter-notebook.html) | IDEA-110; IDEA-CAND-122-003 | Compare add popup, Managed/External settings branches, Test connection and remove flow. |
| [Contexts](https://www.jetbrains.com/help/idea/2026.3/contexts.html) | IDEA-001, IDEA-113; IDEA-CAND-122-004 | Compare menu, Save dialog, Load popup and restore/clear results. |
| [Tutorial: Build UI using Swing](https://www.jetbrains.com/help/idea/2026.3/design-gui-using-swing.html) | IDEA-001, IDEA-114; IDEA-CAND-122-005 | Compare New GUI Form dialog, four-pane layout, Palette drag, preview and bound source. |
| [Detect and fix data issues](https://www.jetbrains.com/help/idea/2026.3/detecting-and-fixing-data-issues.html) | IDEA-110 | Compare Dataset Quality Issues dialog and DataFrame changes; this is not a database result grid. |
| [Create and edit Jupyter notebooks](https://www.jetbrains.com/help/idea/2026.3/editing-jupyter-notebook-files.html) | IDEA-110 | Compare notebook toolbar, mode keyboard behavior, context actions and output. |
| [Form workspace](https://www.jetbrains.com/help/idea/2026.3/form-workspace.html) | IDEA-001, IDEA-114 | Compare central canvas layout and each context-menu branch. |
| [WSL](https://www.jetbrains.com/help/idea/2026.3/how-to-use-wsl-development-environment-in-product.html) | IDEA-097, IDEA-071 | Compare Welcome/File entry, WSL instance wizard, location settings and Run target. |
| [ Property inspector](https://www.jetbrains.com/help/idea/2026.3/inspector.html) | IDEA-001, IDEA-114 | Compare inspector groups, Expert toggle, editors and context menu. |
| [Install plugins from the command line](https://www.jetbrains.com/help/idea/2026.3/install-plugins-from-the-command-line.html) | IDEA-114; IDEA-CAND-122-006 | Compare CLI syntax/result, first-launch settings-import effect and plugin listing. |
| [Use interactive widgets](https://www.jetbrains.com/help/idea/2026.3/interactive-js-widgets.html) | IDEA-110 | Compare supported widget rendering, trust/security prompt and live interaction. |
| [JShell Console](https://www.jetbrains.com/help/idea/2026.3/jshell-console.html) | IDEA-049, IDEA-114 | Check optional plugin state without claiming bundled console parity. |
| [Jupyter notebook support](https://www.jetbrains.com/help/idea/2026.3/jupyter-notebook-support.html) | IDEA-110 | Compare editor toolbar, cell actions, settings, console and variables window. |
| [LinkedIn Connected Apps](https://www.jetbrains.com/help/idea/2026.3/linkedin-connected-apps.html) | IDEA-114 | Compare widget placement, proficiency flow and disconnect confirmation. |

## 신규 요구사항 후보

- IDEA-CAND-122-001: Custom Swing component palette registration dialog ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/add-edit-palette-component.html))
- IDEA-CAND-122-002: Remote storage file explorer, editor viewer and transfer flow ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/big-data-tools-data-files.html))
- IDEA-CAND-122-003: Managed and external Jupyter server configuration flow ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/configuring-jupyter-notebook.html))
- IDEA-CAND-122-004: Save/load workspace contexts for tabs, bookmarks and breakpoints ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/contexts.html))
- IDEA-CAND-122-005: Swing form designer create, edit, preview and source binding ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/design-gui-using-swing.html))
- IDEA-CAND-122-006: Plugin installation by command line and custom repository ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/install-plugins-from-the-command-line.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

원격 파일 시스템·선택형 플러그인의 지원 경계를 표시하고 Swing UI Designer·Jupyter·WSL의 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-122.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
