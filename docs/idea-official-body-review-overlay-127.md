# IntelliJ 공식 본문 검토 0.127

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 1105개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-127.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **1145/1275**, 아직 검토 기록이 없는 주제는 **130개**다. 기존 요구사항 밖의 후보는 **1개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Python Code Running Assistance](https://www.jetbrains.com/help/idea/2026.3/code-running-assistance-tutorial.html) | IDEA-109, IDEA-073, IDEA-084 | Compare first-run temporary config, stdin file, test picker and debugger pane. |
| [Code Style. Go](https://www.jetbrains.com/help/idea/2026.3/code-style-go.html) | IDEA-010, IDEA-114 | Compare settings tabs and formatted Go source. |
| [Build constraints and vendoring](https://www.jetbrains.com/help/idea/2026.3/configuring-build-constraints-and-vendoring.html) | IDEA-071, IDEA-114 | Compare settings, file exclusion and dependency resolution. |
| [GOROOT and GOPATH](https://www.jetbrains.com/help/idea/2026.3/configuring-goroot-and-gopath.html) | IDEA-071, IDEA-114 | Compare SDK add menu, download path, asdf branch and GOPATH list. |
| [Configure a Python SDK](https://www.jetbrains.com/help/idea/2026.3/configuring-python-sdk.html) | IDEA-109, IDEA-071 | Compare environment-type menu, fields, creation progress and SDK list. |
| [Go](https://www.jetbrains.com/help/idea/2026.3/create-a-project-with-go-modules-integration.html) | IDEA-071, IDEA-114 | Compare wizard, Go Modules setting, sync banner and dependency diagram. |
| [Create a Python project](https://www.jetbrains.com/help/idea/2026.3/creating-empty-python-project.html) | IDEA-109, IDEA-071 | Compare wizard environment list, installer prompts, path fields and created SDK. |
| [Exploring Go core dumps](https://www.jetbrains.com/help/idea/2026.3/exploring-go-core-dumps.html) | IDEA-088, IDEA-114 | Compare dump import/setup dialog and thread/frame view. |
| [Getting started with Google App Engine](https://www.jetbrains.com/help/idea/2026.3/getting-started-with-google-app-engine.html) | IDEA-071, IDEA-114 | Compare linked New Project App Engine path only. |
| [Go configuration](https://www.jetbrains.com/help/idea/2026.3/go-configuration.html) | IDEA-114 | Compare concrete settings pages before parity claim. |
| [Go (GOPATH)](https://www.jetbrains.com/help/idea/2026.3/go-gopath.html) | IDEA-071, IDEA-114 | Compare wizard, module toggle, GOPATH path and index. |
| [Go run/debug configurations](https://www.jetbrains.com/help/idea/2026.3/go-plugin-run-debug-configurations.html) | IDEA-073, IDEA-114 | Compare config field table, macros menu and command output. |
| [Testing](https://www.jetbrains.com/help/idea/2026.3/go-plugin-test-configurations.html) | IDEA-084, IDEA-114 | Compare configuration template and test tree. |
| [Go](https://www.jetbrains.com/help/idea/2026.3/go-plugin.html) | IDEA-071, IDEA-114; IDEA-CAND-127-001 | Compare plugin state and first project wizard. |
| [Go workspaces](https://www.jetbrains.com/help/idea/2026.3/go-workspaces.html) | IDEA-071, IDEA-114 | Compare New menu, intention popup and resulting workspace file. |
| [Go templates](https://www.jetbrains.com/help/idea/2026.3/integration-with-go-templates.html) | IDEA-119, IDEA-114 | Compare mapping dialog and Ctrl+click/completion in template. |
| [Go tools](https://www.jetbrains.com/help/idea/2026.3/integration-with-go-tools.html) | IDEA-010, IDEA-114 | Compare action menu, install notice and tool output. |
| [Scientific features](https://www.jetbrains.com/help/idea/2026.3/matplotlib-support.html) | IDEA-109, IDEA-110 | Compare Data View toolbar, filter popup, stats and chart controls; distinct from DB grid. |
| [Scientific project tutorial](https://www.jetbrains.com/help/idea/2026.3/matplotlib-tutorial.html) | IDEA-109, IDEA-110 | Compare cell gutter, plot pane, variable links and console. |
| [Python](https://www.jetbrains.com/help/idea/2026.3/plugin-overview.html) | IDEA-109, IDEA-114 | Compare plugin gate and UI entries, not a feature implementation claim. |
| [Python language support](https://www.jetbrains.com/help/idea/2026.3/python.html) | IDEA-109 | Compare concrete project/environment actions separately. |
| [Quick start with Go](https://www.jetbrains.com/help/idea/2026.3/quick-start-guide-goland.html) | IDEA-071, IDEA-114 | Compare wizard/New file dialog, code popups and run action. |
| [Run and debug Jupyter notebook code cells](https://www.jetbrains.com/help/idea/2026.3/running-jupyter-notebook-cells.html) | IDEA-110, IDEA-080 | Compare toolbar shortcuts, loading policy, Variables tool window and debugger stepping. |
| [Data Science and ML tools](https://www.jetbrains.com/help/idea/2026.3/scientific-tools.html) | IDEA-109, IDEA-110 | Use linked concrete notebook/data views for parity. |
| [Using the Testify toolkit](https://www.jetbrains.com/help/idea/2026.3/using-the-testify-toolkit.html) | IDEA-084, IDEA-085, IDEA-114 | Compare generator action, dependency sync, test tree and diff. |
| [Work with outputs](https://www.jetbrains.com/help/idea/2026.3/working-with-cell-outputs.html) | IDEA-110 | Compare output toolbar, Customize Tables Toolbar, data table and chart view. |
| [Scala code editing](https://www.jetbrains.com/help/idea/2026.3/edit-scala-code.html) | IDEA-046, IDEA-010 | Compare setting toggle, auto-indent and parse result. |
| [sbt](https://www.jetbrains.com/help/idea/2026.3/sbt-support.html) | IDEA-046, IDEA-071 | Compare import prompt, sbt tree, reload menu and auto-reload branches. |
| [Scala classes and files](https://www.jetbrains.com/help/idea/2026.3/scala-classes.html) | IDEA-046, IDEA-014 | Compare New popup, type chooser and generated source. |
| [Code highlighting](https://www.jetbrains.com/help/idea/2026.3/scala-code-highlighting.html) | IDEA-046, IDEA-038 | Compare settings, inspection widget and diagnostics. |
| [Code insight for Scala](https://www.jetbrains.com/help/idea/2026.3/scala-code-insight.html) | IDEA-046, IDEA-012 | Compare hint menu, gutter action, popup and target. |
| [Decompile and see the bytecode of Scala code](https://www.jetbrains.com/help/idea/2026.3/scala-decompile-see-bytecode.html) | IDEA-046, IDEA-048 | Compare context entry and generated bytecode view. |
| [Scala implicits](https://www.jetbrains.com/help/idea/2026.3/scala-implicits.html) | IDEA-046, IDEA-016 | Compare popup, target and imported symbol. |
| [Performance tips](https://www.jetbrains.com/help/idea/2026.3/scala-improvingperformance.html) | IDEA-046, IDEA-087 | Compare settings/indicator and profiler snapshot; guidance is conditional. |
| [String conversions](https://www.jetbrains.com/help/idea/2026.3/scala-string-conversions.html) | IDEA-046, IDEA-037 | Compare intention popup, settings and rewritten expression. |
| [X-Ray mode](https://www.jetbrains.com/help/idea/2026.3/scala-x-ray-mode.html) | IDEA-046, IDEA-012 | Compare settings and visible hint positions. |
| [Using ScalaCLI with IntelliJ IDEA](https://www.jetbrains.com/help/idea/2026.3/scalacli.html) | IDEA-046, IDEA-071 | Compare new wizard, existing import, BSP choice and sync tree. |
| [Scalafmt formatter](https://www.jetbrains.com/help/idea/2026.3/work-with-scala-formatter.html) | IDEA-046, IDEA-010 | Compare formatter settings, config file and output. |
| [Scala worksheet and Scala REPL](https://www.jetbrains.com/help/idea/2026.3/work-with-scala-worksheet.html) | IDEA-046, IDEA-049 | Compare New dialog, toolbar mode selector and output. |
| [Troubleshoot common Scala issues](https://www.jetbrains.com/help/idea/2026.3/troubleshoot-common-scala-issues.html) | IDEA-046, IDEA-072 | Compare actual error message with linked settings/reload, not broad parity. |

## 신규 요구사항 후보

- IDEA-CAND-127-001: Go language and project integration as optional plugin ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/go-plugin.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

Go·Python·Jupyter·Scala의 프로젝트와 편집기 흐름을 읽고 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-127.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
