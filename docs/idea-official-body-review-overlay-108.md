# IntelliJ 공식 본문 검토 0.108

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 365개와 겹치지 않는 **20개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-108.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **385/1275**, 아직 검토 기록이 없는 주제는 **890개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Run/Debug configuration: JUnit](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-junit.html) | IDEA-073, IDEA-084 | Compare add-template dialog, each Test kind field, pattern expansion, run result, debug entry and saved configuration. |
| [Run/Debug Configuration: TestNG](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-testng.html) | IDEA-073, IDEA-084 | Compare TestNG tabs, group and suite selectors, module scope, persisted options and test result. |
| [Testing in Gradle](https://www.jetbrains.com/help/idea/2026.3/work-with-tests-in-gradle.html) | IDEA-070, IDEA-084, IDEA-085, IDEA-086 | Compare runner selector, dual gutter choices, persisted per-test choice, debug script option, coverage and Run results. |
| [Testing in Maven](https://www.jetbrains.com/help/idea/2026.3/work-with-tests-in-maven.html) | IDEA-069, IDEA-084, IDEA-085 | Compare gutter and lifecycle entry, single-test configuration, skip-tests setting, Run result and remote debug sequence. |
| [List of run/debug configuration templates](https://www.jetbrains.com/help/idea/2026.3/list-of-run-debug-configurations.html) | IDEA-073 | Compare template list, categories, plugin-dependent presence and selected template dialog. |
| [Run/debug configurations](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration.html) | IDEA-073 | Compare temporary-to-permanent action, add dialog, launch popup, project-file toggle and persistence. |
| [Run/Debug Configuration: Gradle](https://www.jetbrains.com/help/idea/2026.3/run-debug-gradle.html) | IDEA-070, IDEA-073 | Compare task prefill, Insert Tasks popup, project selector, target/options, run output and sharing. |
| [Run/Debug Configuration: Maven](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-maven.html) | IDEA-069, IDEA-073 | Compare goal prefill, Insert Goals popup, profile and Maven selectors, invalid goal state and run output. |
| [Gradle tasks](https://www.jetbrains.com/help/idea/2026.3/work-with-gradle-tasks.html) | IDEA-070, IDEA-073 | Compare task tree, Run Anything choices, multi-task ordering, context menu, trigger and output. |
| [Maven goals](https://www.jetbrains.com/help/idea/2026.3/work-with-maven-goals.html) | IDEA-069, IDEA-073 | Compare lifecycle context menu, Run Anything recents, multi-goal dialog, triggers and output. |
| [Spring](https://www.jetbrains.com/help/idea/2026.3/spring-support.html) | IDEA-051, IDEA-053 | Compare plugin/edition state, project wizard entry, contextual editor actions and resulting tool windows. |
| [Tutorial: Explore Spring support features](https://www.jetbrains.com/help/idea/2026.3/spring-support-tutorial.html) | IDEA-052, IDEA-053, IDEA-069 | Compare Add Starters modal, Maven sync prompt, entity and endpoint gutters, HTTP request editor and response. |
| [Spring Boot REST API tutorial, part 1: Create and run a project](https://www.jetbrains.com/help/idea/2026.3/spring-boot-tutorial-create-project.html) | IDEA-051, IDEA-073 | Compare wizard page order, version validation, generated tree, gutter Run and server output. |
| [Hibernate](https://www.jetbrains.com/help/idea/2026.3/hibernate.html) | IDEA-061, IDEA-062, IDEA-063 | Compare project dependency flow, HQL fragment popup, JPA Console execute button, parameter dialog and results. |
| [Hibernate Debugger](https://www.jetbrains.com/help/idea/2026.3/hibernate-debugger.html) | IDEA-063, IDEA-075 | Compare plugin prerequisites, collapsed log, filter popup, invocation stack navigation and rerun parameters. |
| [Hibernate console](https://www.jetbrains.com/help/idea/2026.3/working-with-the-hibernate-console.html) | IDEA-062, IDEA-063 | Compare Persistence context menu, console tab toolbar, HQL results, source navigation and VM popup. |
| [Code inspections](https://www.jetbrains.com/help/idea/2026.3/code-inspection.html) | IDEA-038 | Compare settings tree, severity editor, current-file popup, highlighted finding and quick fix. |
| [File and project-wide analysis](https://www.jetbrains.com/help/idea/2026.3/file-and-project-wide-analysis.html) | IDEA-038, IDEA-071 | Compare current-file navigation, plugin prerequisite, Project Errors toggle, source jump and settings. |
| [Bytecode viewer](https://www.jetbrains.com/help/idea/2026.3/bytecode-viewer.html) | IDEA-048 | Compare plugin state, View menu item, bytecode tab and source-to-bytecode context. |
| [Bytecode decompiler](https://www.jetbrains.com/help/idea/2026.3/decompiler.html) | IDEA-048 | Compare class open, editor label/content, navigation from decompiled source and file persistence. |

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 20개 모두 **0**이다.

JUnit과 TestNG의 선택 범위, Gradle 테스트 실행기 선택, Maven 목표 실행, Hibernate 디버거의 플러그인 조건과 로그 출처 추적을 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-108.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
