# IntelliJ 공식 본문 검토 0.107

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 345개와 겹치지 않는 **20개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-107.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **365/1275**, 아직 검토 기록이 없는 주제는 **910개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Advanced completion](https://www.jetbrains.com/help/idea/2026.3/advanced-code-completion.html) | IDEA-007 | Compare first and second smart-completion popups, statement completion and compiler-dependent chain suggestions. |
| [Command completion](https://www.jetbrains.com/help/idea/2026.3/command-completion.html) | IDEA-007, IDEA-037 | Compare dot trigger, grouping, command preview, selection, cancel and read-only choices. |
| [Source code hierarchy](https://www.jetbrains.com/help/idea/2026.3/viewing-structure-and-hierarchy-of-the-source-code.html) | IDEA-017, IDEA-018 | Compare three entry keys, tab pinning, scope choices, direction buttons and source navigation. |
| [Extract into class refactorings](https://www.jetbrains.com/help/idea/2026.3/extract-into-class-refactorings.html) | IDEA-033 | Compare three variant dialogs, preview, generated class, changed callers and cancellation. |
| [Replace constructor with builder](https://www.jetbrains.com/help/idea/2026.3/replace-constructor-with-builder.html) | IDEA-034, IDEA-035 | Compare intention popup, destination picker, preview, generated builder and cancellation. |
| [Debug asynchronous code](https://www.jetbrains.com/help/idea/2026.3/debug-asynchronous-code.html) | IDEA-079 | Compare settings, async frame markers, annotation configuration, remote JVM conditions and throttling. |
| [Tutorial: Debug your first Java application](https://www.jetbrains.com/help/idea/2026.3/debugging-your-first-java-application.html) | IDEA-073, IDEA-075, IDEA-080 | Compare gutter menu, argument dialog, initial stop, variable tree, Step Into and Resume. |
| [Monitor debugger overhead](https://www.jetbrains.com/help/idea/2026.3/monitor-debugger-overhead.html) | IDEA-075, IDEA-079 | Compare Overhead tab location, metrics, condition warnings and adjustment path. |
| [Tutorial: Remote debug](https://www.jetbrains.com/help/idea/2026.3/tutorial-remote-debug.html) | IDEA-075 | Compare remote dialog fields, VM options, connection failure, attach, breakpoint and detach. |
| [Gradle](https://www.jetbrains.com/help/idea/2026.3/gradle.html) | IDEA-070, IDEA-071 | Compare Home/File open, DSL choice, linked-build dialog, imported modules, Cancel and sync. |
| [Maven dependencies](https://www.jetbrains.com/help/idea/2026.3/work-with-maven-dependencies.html) | IDEA-069 | Compare artifact search dialog, BOM/parent selection, XML edits, refresh and missing artifact handling. |
| [Maven profiles](https://www.jetbrains.com/help/idea/2026.3/work-with-maven-profiles.html) | IDEA-069, IDEA-073 | Compare profile checkboxes, import prompt, sync, run configuration and persistence. |
| [Project analysis](https://www.jetbrains.com/help/idea/2026.3/project-analysis.html) | IDEA-071 | Compare status indicator, Processes dialog, pause/resume, incomplete-state behavior and completion. |
| [Spring Boot](https://www.jetbrains.com/help/idea/2026.3/spring-boot.html) | IDEA-051, IDEA-052, IDEA-057 | Compare wizard, Add Starters dialog, Services tabs, Actuator refresh and update choices. |
| [Spring debugger](https://www.jetbrains.com/help/idea/2026.3/spring-debugger.html) | IDEA-058, IDEA-063, IDEA-080 | Compare plugin condition, property source click, DB refresh, bean popup, expression evaluation and transaction frame. |
| [Spring tool window](https://www.jetbrains.com/help/idea/2026.3/spring-tool-window.html) | IDEA-053, IDEA-054, IDEA-059, IDEA-065 | Compare rail position, conditional tabs, selection sync, graph, method double-click and Beans rename for mixed frameworks. |
| [Spring settings](https://www.jetbrains.com/help/idea/2026.3/spring-settings.html) | IDEA-055, IDEA-057 | Compare field order, defaults, Apply/Cancel, reopen and effect on Spring project. |
| [Spring diagrams](https://www.jetbrains.com/help/idea/2026.3/spring-diagrams.html) | IDEA-054 | Compare plugin condition, gutter menu, diagram type popup, layout, filters and source double-click. |
| [Hibernate and JPA facet pages](https://www.jetbrains.com/help/idea/2026.3/hibernate-and-jpa-facet-pages.html) | IDEA-061, IDEA-062 | Compare descriptor list, add/edit/remove dialogs, safe-delete choice, provider output and Fix action. |
| [Spring Boot run configuration](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-spring-boot.html) | IDEA-073, IDEA-057 | Compare required fields, Ultimate-only options, profile chooser, update action and persisted run result. |

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 20개 모두 **0**이다.

Command completion의 두 점 입력과 미리보기, 프로젝트 분석 중의 Processes 창과 일시정지, Spring 도구창의 선택 대상별 탭, Spring Debugger의 Ultimate 및 플러그인 조건을 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-107.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
