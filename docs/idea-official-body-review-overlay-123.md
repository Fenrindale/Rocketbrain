# IntelliJ 공식 본문 검토 0.123

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 945개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-123.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **985/1275**, 아직 검토 기록이 없는 주제는 **290개**다. 기존 요구사항 밖의 후보는 **5개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Application servers](https://www.jetbrains.com/help/idea/2026.3/application-servers-support.html) | IDEA-068, IDEA-114 | Compare plugin gate, server type list and creation wizard. |
| [AspectJ](https://www.jetbrains.com/help/idea/2026.3/aspectj.html) | IDEA-114 | Observe actual plugin/menu availability separately; do not infer action from index. |
| [BSP support](https://www.jetbrains.com/help/idea/2026.3/bsp-support.html) | IDEA-071, IDEA-046; IDEA-CAND-123-001 | Compare BSP import wizard, tool-window tree and status-bar popup. |
| [App Engine](https://www.jetbrains.com/help/idea/2026.3/create-app-engine-project.html) | IDEA-071, IDEA-114 | Compare project-type visibility, SDK selector and generated run config. |
| [Create Web application elements](https://www.jetbrains.com/help/idea/2026.3/creating-and-configuring-web-application-elements.html) | IDEA-068, IDEA-014 | Compare template tabs, Project New menu and resulting files. |
| [Customizing various Dev Container settings](https://www.jetbrains.com/help/idea/2026.3/customizing-devcontainer-json-file.html) | IDEA-098, IDEA-112 | Compare gutter intention, Services container menu and JSON output. |
| [Dev Container CLI](https://www.jetbrains.com/help/idea/2026.3/dev-container-cli.html) | IDEA-098, IDEA-101 | Compare CLI prerequisite feedback and build result; keep separate from IDE wizard. |
| [Limitations](https://www.jetbrains.com/help/idea/2026.3/dev-container-limitations.html) | IDEA-098 | Compare available UI choices to documented OS and remote backend limits. |
| [Dev Containers](https://www.jetbrains.com/help/idea/2026.3/dev-containers-starting-page.html) | IDEA-098 | Compare landing entry and branch into specific creation wizard. |
| [Enable Web application support](https://www.jetbrains.com/help/idea/2026.3/enabling-web-application-support.html) | IDEA-068, IDEA-071 | Compare new-project and existing-module branches, dependencies and artifact tree. |
| [Enable web service client development support](https://www.jetbrains.com/help/idea/2026.3/enabling-web-service-client-development-support.html) | IDEA-068, IDEA-114 | Compare plugin gate, new/existing project wizard and Tools settings. |
| [Expose code as Web service](https://www.jetbrains.com/help/idea/2026.3/exposing-code-as-web-service.html) | IDEA-068, IDEA-037 | Compare intention popup, dialog fields, generated descriptor and repeat after signature change. |
| [Flyway](https://www.jetbrains.com/help/idea/2026.3/flyway.html) | IDEA-061, IDEA-105; IDEA-CAND-123-002 | Compare both tool-window actions, migration preview, options and saved SQL. |
| [Helidon](https://www.jetbrains.com/help/idea/2026.3/helidon.html) | IDEA-068 | Inspect actual project-type/menu availability separately. |
| [HTTP Client CLI](https://www.jetbrains.com/help/idea/2026.3/http-client-cli.html) | IDEA-102 | Compare CLI arguments, environment resolution, response file and report. |
| [HTTP Client reference](https://www.jetbrains.com/help/idea/2026.3/http-client-reference.html) | IDEA-102 | Compare editor completion/API effect, test failure and variable persistence. |
| [HTTP Client variables](https://www.jetbrains.com/help/idea/2026.3/http-client-variables.html) | IDEA-102 | Compare environment selector, quick-fix notification, private file handling and sent request. |
| [HTTP request and response reference](https://www.jetbrains.com/help/idea/2026.3/http-response-reference.html) | IDEA-102 | Compare completion/documentation popup and script result against response. |
| [Jakarta EE](https://www.jetbrains.com/help/idea/2026.3/java-ee.html) | IDEA-068 | Compare specific wizard/plugin branches in linked topics. |
| [Coding Assistance](https://www.jetbrains.com/help/idea/2026.3/jpa-buddy-coding-assistance.html) | IDEA-059, IDEA-114 | Compare plugin action popup, generated repository/mapper and caller edit. |
| [DTO Generator](https://www.jetbrains.com/help/idea/2026.3/jpa-buddy-dto-generator.html) | IDEA-061, IDEA-114; IDEA-CAND-123-003 | Compare New DTO options, mapper choice, association handling and resulting classes. |
| [Entity Designer](https://www.jetbrains.com/help/idea/2026.3/jpa-buddy-entity-designer.html) | IDEA-061, IDEA-062, IDEA-114 | Compare panel layout, New JPA Entity dialog, Palette action and resulting source. |
| [FAQ](https://www.jetbrains.com/help/idea/2026.3/jpa-buddy-faq.html) | IDEA-114 | Compare mode switch, plugin status and panel visibility. |
| [Minimalistic Mode](https://www.jetbrains.com/help/idea/2026.3/jpa-buddy-minimalistic-mode.html) | IDEA-001, IDEA-114 | Compare mode toggle, pane positions and feature access. |
| [IntelliJ IDEA Ultimate features](https://www.jetbrains.com/help/idea/2026.3/jpa-buddy-paid-features.html) | IDEA-114, IDEA-061 | Compare enabled/disabled action state and licensing prompt. |
| [JPA Buddy](https://www.jetbrains.com/help/idea/2026.3/jpa-buddy.html) | IDEA-114, IDEA-061 | Compare plugin install/enable, tool-window entry and version/DB support. |
| [JVM frameworks](https://www.jetbrains.com/help/idea/2026.3/jvm-frameworks.html) | IDEA-043, IDEA-068 | Compare actual framework entry points in linked concrete topics. |
| [Liquibase](https://www.jetbrains.com/help/idea/2026.3/liquibase.html) | IDEA-061, IDEA-105; IDEA-CAND-123-004 | Compare Database/Persistence actions, preview dialog, format/target and resulting file. |
| [Message queues](https://www.jetbrains.com/help/idea/2026.3/message-queues.html) | IDEA-053, IDEA-113; IDEA-CAND-123-005 | Compare completion popup, Ctrl+click target, receiver gutter popup and Inject language/reference menu. |
| [Micronaut](https://www.jetbrains.com/help/idea/2026.3/micronaut.html) | IDEA-067, IDEA-071 | Compare project wizard pages, feature list, run icon and datasource quick action. |
| [OpenRewrite](https://www.jetbrains.com/help/idea/2026.3/openrewrite.html) | IDEA-114 | Check plugin and current UI separately. |
| [Package Search](https://www.jetbrains.com/help/idea/2026.3/package-search.html) | IDEA-114 | Check plugin availability without inferring installed parity. |
| [Get started with REST development](https://www.jetbrains.com/help/idea/2026.3/preparing-for-rest-development.html) | IDEA-068, IDEA-065 | Compare plugin gate, new/existing project branches and resulting files. |
| [Enable web service development](https://www.jetbrains.com/help/idea/2026.3/preparing-to-develop-a-web-service.html) | IDEA-068 | Compare new/existing paths, descriptor option and Project Structure. |
| [Quarkus](https://www.jetbrains.com/help/idea/2026.3/quarkus.html) | IDEA-066, IDEA-071 | Compare project wizard, extension list, run/debug controls, Dev UI and datasource icon. |
| [RESTful web services](https://www.jetbrains.com/help/idea/2026.3/restful-webservices.html) | IDEA-068, IDEA-065 | Compare plugin state and linked endpoint actions. |
| [Reverse Engineering](https://www.jetbrains.com/help/idea/2026.3/reverse-engineering.html) | IDEA-061, IDEA-062, IDEA-105 | Compare entry in both windows, Entities from DB dialog, FK relation preview, generated source and unsupported types. |
| [Web service clients](https://www.jetbrains.com/help/idea/2026.3/web-service-clients.html) | IDEA-068 | Compare client action, WSDL dialog and generated source. |
| [Web services](https://www.jetbrains.com/help/idea/2026.3/web-services.html) | IDEA-068, IDEA-114 | Compare plugin and project action entry before implementation claim. |
| [Web Services Reference](https://www.jetbrains.com/help/idea/2026.3/web-services-reference.html) | IDEA-068 | Use linked concrete topics for same-input comparison. |

## 신규 요구사항 후보

- IDEA-CAND-123-001: BSP import model and connection control ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/bsp-support.html))
- IDEA-CAND-123-002: Flyway init and diff migration generator with preview ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/flyway.html))
- IDEA-CAND-123-003: Optional JPA Buddy DTO generation and entity synchronization ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/jpa-buddy-dto-generator.html))
- IDEA-CAND-123-004: Liquibase init and diff changelog generator with preview ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/liquibase.html))
- IDEA-CAND-123-005: Message destination completion, Ctrl-click navigation and receiver gutter usages ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/message-queues.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

Jakarta·JPA·데이터베이스 마이그레이션과 선택형 플러그인의 지원 조건을 구분하고 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-123.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
