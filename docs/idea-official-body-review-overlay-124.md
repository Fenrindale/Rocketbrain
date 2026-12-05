# IntelliJ 공식 본문 검토 0.124

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 985개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-124.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **1025/1275**, 아직 검토 기록이 없는 주제는 **250개**다. 기존 요구사항 밖의 후보는 **4개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Agents in IntelliJ IDEA](https://www.jetbrains.com/help/idea/2026.3/agents-in-ide.html) | IDEA-116, IDEA-115 | Compare toolbar widget, dropdown, New Session, session list and diff controls. |
| [AI Assistant in JetBrains IDEs](https://www.jetbrains.com/help/idea/2026.3/ai-assistant-in-jetbrains-ides.html) | IDEA-115, IDEA-114 | Compare actual AI Assistant toolbar/tool-window entry separately. |
| [AI](https://www.jetbrains.com/help/idea/2026.3/ai.html) | IDEA-115, IDEA-116 | Verify concrete linked entry points before parity claim. |
| [Get started with Air](https://www.jetbrains.com/help/idea/2026.3/air-quickstart-guide.html) | IDEA-116, IDEA-115; IDEA-CAND-124-001 | Compare first-run provider sign-in, session composer, attach menu and change review. |
| [Connect to container registries](https://www.jetbrains.com/help/idea/2026.3/connect-to-registries.html) | IDEA-099 | Compare Add dialog, credential fields and registry listing. |
| [Introduction to CPU and allocation profiling](https://www.jetbrains.com/help/idea/2026.3/cpu-and-allocation-profiling-basic-concepts.html) | IDEA-087 | Compare Profile action, recording controls and result view; this page is conceptual. |
| [Directories used by the IDE](https://www.jetbrains.com/help/idea/2026.3/directories-used-by-the-ide-to-store-settings-caches-plugins-and-logs.html) | IDEA-001, IDEA-114 | Compare dialog/list, context actions, path and restart behavior. |
| [IntelliJ IDEA overview](https://www.jetbrains.com/help/idea/2026.3/discover-intellij-idea.html) | IDEA-001, IDEA-002, IDEA-003 | Compare overview key entry points and popup list/result; avoid claiming all overview features. |
| [FAQ about Dev Containers](https://www.jetbrains.com/help/idea/2026.3/faq-about-dev-containers.html) | IDEA-098 | Compare error branch and log controls only when reproduced. |
| [FAQ about remote development](https://www.jetbrains.com/help/idea/2026.3/faq-about-remote-development.html) | IDEA-096, IDEA-097 | Use concrete remote wizard pages for UI verification. |
| [Sharing credentials](https://www.jetbrains.com/help/idea/2026.3/forward-credentials.html) | IDEA-098, IDEA-096 | Compare credential prompt, key forwarding state, clone result and Continue action. |
| [Fully offline mode](https://www.jetbrains.com/help/idea/2026.3/fully-offline-mode.html) | IDEA-096, IDEA-112 | Compare installer upload, version picker and failure/retry under offline mode. |
| [Tutorial: Getting Started with Dev Containers](https://www.jetbrains.com/help/idea/2026.3/getting-started-with-dev-containers.html) | IDEA-098, IDEA-118 | Compare config template, gutter popup, backend picker, trust dialog and opened client. |
| [HTTP Client Crypto API reference](https://www.jetbrains.com/help/idea/2026.3/http-client-crypto-api-reference.html) | IDEA-102 | Compare API completion, encoded output and request header/body. |
| [HTTP Response handling API reference](https://www.jetbrains.com/help/idea/2026.3/http-response-handling-api-reference.html) | IDEA-102 | Compare the linked concrete examples and runtime behavior. |
| [Response handling examples](https://www.jetbrains.com/help/idea/2026.3/http-response-handling-examples.html) | IDEA-102 | Compare handler edit, run output, assertion error and persisted variable. |
| [Increase the memory heap of the IDE](https://www.jetbrains.com/help/idea/2026.3/increasing-memory-heap.html) | IDEA-001 | Compare dialog, allowed range, restart prompt and memory indicator. |
| [Install IntelliJ IDEA](https://www.jetbrains.com/help/idea/2026.3/installation-guide.html) | IDEA-001 | Compare installer screens and first launch; separate from in-app parity. |
| [IntelliJ IDEA as a unified product](https://www.jetbrains.com/help/idea/2026.3/intellij-idea-single-distribution.html) | IDEA-001, IDEA-114 | Compare edition/trial prompt and action availability; do not equate license with UI behavior. |
| [Install JetBrains Gateway](https://www.jetbrains.com/help/idea/2026.3/jetbrains-gateway.html) | IDEA-096, IDEA-114 | Compare Welcome/File entry, plugin gate and connection-type chooser. |
| [JetBrainsd service](https://www.jetbrains.com/help/idea/2026.3/jetbrainsd.html) | IDEA-096 | Verify daemon path/service state separately from installed UI parity. |
| [Migrate from Grok Build](https://www.jetbrains.com/help/idea/2026.3/migrate-from-cursor.html) | IDEA-112, IDEA-113; IDEA-CAND-124-002 | Compare first-run migration picker, field checkboxes, keymap/theme result and project opening. |
| [Migrate from Windsurf](https://www.jetbrains.com/help/idea/2026.3/migrate-from-windsurf.html) | IDEA-112, IDEA-113 | Compare first-run picker, imported options and resulting theme/keymap. |
| [Migrate](https://www.jetbrains.com/help/idea/2026.3/migrate.html) | IDEA-033, IDEA-071; IDEA-CAND-124-003 | Compare map editor, scope dialog, preview/conflicts and resulting references. |
| [OAuth 2.0 authorization](https://www.jetbrains.com/help/idea/2026.3/oauth-2-0-authorization.html) | IDEA-102 | Compare Add Auth dialog, grant-specific fields, gutter token action and request result. |
| [OpenTelemetry tracing and metrics](https://www.jetbrains.com/help/idea/2026.3/open-telemetry-tracing-and-metrics.html) | IDEA-096, IDEA-087 | Compare settings/flags and generated trace, not a normal project UI control. |
| [OpenAPI](https://www.jetbrains.com/help/idea/2026.3/openapi.html) | IDEA-103, IDEA-065 | Compare New dialog, editor preview controls, reference navigation, compare and codegen dialogs. |
| [Start Dev Container with Podman](https://www.jetbrains.com/help/idea/2026.3/podman-integration.html) | IDEA-098, IDEA-099 | Compare Docker/Podman config, Welcome wizard and build result. |
| [Prerequisites](https://www.jetbrains.com/help/idea/2026.3/prerequisites-for-dev-containers.html) | IDEA-098 | Compare required fields and failure messages in actual wizard. |
| [System requirements for remote development](https://www.jetbrains.com/help/idea/2026.3/prerequisites.html) | IDEA-096 | Compare hardware/OS message during connection failure. |
| [Recent Dev Containers](https://www.jetbrains.com/help/idea/2026.3/recent-dev-containers.html) | IDEA-098 | Compare tab, recent card actions and close prompt. |
| [Connect and work with JetBrains Gateway](https://www.jetbrains.com/help/idea/2026.3/remote-development-a.html) | IDEA-096, IDEA-073 | Compare wizard steps, auth branch, Test Connection, project picker and recent actions. |
| [Connect to a remote server from IntelliJ IDEA](https://www.jetbrains.com/help/idea/2026.3/remote-development-starting-page.html) | IDEA-096, IDEA-097 | Compare Welcome/File entry, tabs, config dropdown, Test Connection and Light Mode branch. |
| [Troubleshooting](https://www.jetbrains.com/help/idea/2026.3/remote-development-troubleshooting.html) | IDEA-096 | Compare error dialog and Collect Logs action with actual failure. |
| [Remote development](https://www.jetbrains.com/help/idea/2026.3/remote.html) | IDEA-096, IDEA-097 | Use concrete SSH/WSL wizard topics for same-input check. |
| [Security model](https://www.jetbrains.com/help/idea/2026.3/security-model.html) | IDEA-096, IDEA-118; IDEA-CAND-124-004 | Compare Settings page, Run port link, Ports tab and permission prompts. |
| [Trusted root certificates](https://www.jetbrains.com/help/idea/2026.3/ssl-certificates.html) | IDEA-096, IDEA-105 | Compare trust prompt, certificate settings/logs and connection retry. |
| [Start Dev Container from scratch](https://www.jetbrains.com/help/idea/2026.3/start-dev-container-from-scratch.html) | IDEA-098 | Compare New menu, config template, gutter command and build view. |
| [Start Dev Container inside IDE](https://www.jetbrains.com/help/idea/2026.3/start-dev-container-inside-ide.html) | IDEA-098 | Compare both gutter branches, clone wizard, build progress and client handoff. |
| [Troubleshooting Dev Container issues](https://www.jetbrains.com/help/idea/2026.3/troubleshooting-dev-containers.html) | IDEA-098 | Compare actual failure message and retry path only when reproduced. |

## 신규 요구사항 후보

- IDEA-CAND-124-001: Agent provider authorization and first-session wizard ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/air-quickstart-guide.html))
- IDEA-CAND-124-002: Import settings from Cursor/Grok Build on first run ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/migrate-from-cursor.html))
- IDEA-CAND-124-003: Package/class migration map creation and scoped refactoring ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/migrate.html))
- IDEA-CAND-124-004: Remote SSH agent and port forwarding controls ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/security-model.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

Air·원격 개발·Dev Container·HTTP Client의 원본 문서 조건을 구분하고 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-124.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
