# IntelliJ 공식 본문 검토 0.109

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 385개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-109.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **425/1275**, 아직 검토 기록이 없는 주제는 **850개**다. 기존 요구사항 밖의 후보는 **4개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Build actions overview](https://www.jetbrains.com/help/idea/2026.3/build-overview.html) | IDEA-072 | Compare Build menu, Gradle/Maven task trees, delegated path and Build output. |
| [Build tools](https://www.jetbrains.com/help/idea/2026.3/build-tools.html) | IDEA-069, IDEA-070, IDEA-072 | Compare New Project build-system selector, linked tool window and dependency entry. |
| [Configure the IDE](https://www.jetbrains.com/help/idea/2026.3/configuring-project-and-ide-settings.html) | IDEA-071, IDEA-113 | Compare Settings entry, project/module/global scope and reopening values. |
| [Create your first Java application](https://www.jetbrains.com/help/idea/2026.3/creating-and-running-your-first-java-application.html) | IDEA-007, IDEA-042, IDEA-073 | Compare wizard JDK choice, source tree, completion popup, gutter Run and conversion preview. |
| [Maven projects](https://www.jetbrains.com/help/idea/2026.3/delegate-build-and-run-actions-to-maven.html) | IDEA-069, IDEA-072 | Compare Link/Unlink context menu, sync indicator, ignored project state, settings and build/run output. |
| [Migrate Gradle build scripts to Kotlin DSL](https://www.jetbrains.com/help/idea/2026.3/migrate-gradle-build-scripts-to-kotlin-dsl.html) | IDEA-070 | Compare Rename dialog, syntax guidance, cross-file rename, sync and resulting task tree. |
| [Module dependency diagrams](https://www.jetbrains.com/help/idea/2026.3/project-module-dependencies-diagram.html) | IDEA-023, IDEA-071 | Compare diagram entry, node/edge semantics, search, source jump and usages. |
| [Tutorial: Run a Java application](https://www.jetbrains.com/help/idea/2026.3/run-java-applications.html) | IDEA-042, IDEA-073 | Compare gutter Run, temporary-save action, Run widget, console file and VM options. |
| [Save projects as templates](https://www.jetbrains.com/help/idea/2026.3/saving-project-as-template.html) | IDEA-071; IDEA-CAND-109-001 | Compare Save dialog, New Project template tile, generated project and Manage delete flow. |
| [Configure projects](https://www.jetbrains.com/help/idea/2026.3/working-with-projects.html) | IDEA-071 | Compare Project Structure module/project pages and persisted settings locations. |
| [Configure compiler settings](https://www.jetbrains.com/help/idea/2026.3/specifying-compilation-settings.html) | IDEA-042, IDEA-072 | Compare compiler pages, exclusion picker, validator settings, javac options and Build output. |
| [Jakarta Persistence (JPA)](https://www.jetbrains.com/help/idea/2026.3/jakarta-persistence-jpa.html) | IDEA-060, IDEA-062 | Compare plugin state, project wizard, dependency sync, facet page and Persistence tree. |
| [Spring file templates](https://www.jetbrains.com/help/idea/2026.3/spring-file-templates.html) | IDEA-014, IDEA-053 | Compare New menu entries, template variable dialog, generated file and custom template persistence. |
| [Spring Modulith](https://www.jetbrains.com/help/idea/2026.3/spring-modulith.html) | IDEA-053, IDEA-071; IDEA-CAND-109-002 | Compare plugin condition, Modules node, dependency completion, violation quick fix and Ctrl+click. |
| [JPA Console](https://www.jetbrains.com/help/idea/2026.3/using-jpa-console.html) | IDEA-059, IDEA-060, IDEA-062 | Compare console open, data-source chooser, parameter modal, result tab, gutter action and commit behavior. |
| [Tutorial: Create your first Spring application](https://www.jetbrains.com/help/idea/2026.3/your-first-spring-application.html) | IDEA-051, IDEA-053, IDEA-073 | Compare Spring wizard pages, generated tree, toolbar Run, output and browser result. |
| [Persistence tool window](https://www.jetbrains.com/help/idea/2026.3/persistence-tool-window.html) | IDEA-060, IDEA-061, IDEA-062 | Compare rail entry, entity selection, context menus, data-source dialog, ERD and reverse-engineering wizard. |
| [Spring Boot REST API tutorial, part 2: Add GET and DELETE endpoints](https://www.jetbrains.com/help/idea/2026.3/spring-boot-tutorial-rest-endpoints.html) | IDEA-053, IDEA-065 | Compare New class flow, Spring injection completion, endpoint gutter markers, Run and HTTP response. |
| [Create tests](https://www.jetbrains.com/help/idea/2026.3/create-tests.html) | IDEA-084 | Compare Create Test dialog, framework/dependency prompt, generated test, naming setting and navigation. |
| [Debug code](https://www.jetbrains.com/help/idea/2026.3/debugging-code.html) | IDEA-075, IDEA-076, IDEA-080 | Compare compiler/debug settings, breakpoint/logpoint gutter, launch, frames, values, step and resume. |
| [Analyze Java Stream operations](https://www.jetbrains.com/help/idea/2026.3/analyze-java-stream-operations.html) | IDEA-082 | Compare plugin state, suspended-line action, operation tabs, Flat Mode and library/decompiled-file limits. |
| [Run tests](https://www.jetbrains.com/help/idea/2026.3/performing-tests.html) | IDEA-084, IDEA-085 | Compare all five entry points, gutter status icons, temporary config, stop/rerun and Commit options. |
| [Run multiple configurations](https://www.jetbrains.com/help/idea/2026.3/run-debug-multiple.html) | IDEA-074 | Compare plugin prerequisite, three dialogs, order/dependency controls and Run/Debug tabs. |
| [Run tool window](https://www.jetbrains.com/help/idea/2026.3/run-tool-window.html) | IDEA-073, IDEA-085 | Compare tool-window rail, tab pin/split menu, toolbar controls and console output. |
| [Prepare for testing](https://www.jetbrains.com/help/idea/2026.3/testing.html) | IDEA-084 | Compare dependency dialog, test-root marking, folder color, resource root and discovered gutter actions. |
| [TestNG](https://www.jetbrains.com/help/idea/2026.3/testng.html) | IDEA-084, IDEA-085 | Compare dependency add, TestNG class template, gutter run, suite XML and report output. |
| [Explore test results](https://www.jetbrains.com/help/idea/2026.3/viewing-and-exploring-test-results.html) | IDEA-085 | Compare result tree filters, assertion diff, source jump, history, export/import and restored session. |
| [Attach to process](https://www.jetbrains.com/help/idea/2026.3/attach-to-process.html) | IDEA-075 | Compare local process picker, PID search, remote options, attach failure and frame/source availability. |
| [Thread dumps](https://www.jetbrains.com/help/idea/2026.3/thread-dumps.html) | IDEA-089 | Compare Run toolbar capture, external import dialog, thread tree, source links and export. |
| [Analyze external stack traces](https://www.jetbrains.com/help/idea/2026.3/analyzing-external-stacktraces.html) | IDEA-089 | Compare dialog fields, trace recognition, optional plugin condition, unresolved frame and source navigation. |
| [Change inspection severity](https://www.jetbrains.com/help/idea/2026.3/configuring-inspection-severities.html) | IDEA-038 | Compare severity popup, scope override, new level, color editor and source highlight. |
| [Problems tool window](https://www.jetbrains.com/help/idea/2026.3/problems-tool-window.html) | IDEA-038, IDEA-071 | Compare rail button, tabs, toolbar filters, context menu, report pane and source jump. |
| [Run inspections](https://www.jetbrains.com/help/idea/2026.3/running-inspections.html) | IDEA-038, IDEA-041 | Compare scope dialog, name search, results tree, commit option and Qodana entry. |
| [Services tool window](https://www.jetbrains.com/help/idea/2026.3/using-services-tool-window.html) | IDEA-073, IDEA-074 | Compare rail entry, Add Services popup, configuration tree, session selection and output tabs. |
| [Javadocs](https://www.jetbrains.com/help/idea/2026.3/javadocs.html) | IDEA-008, IDEA-014; IDEA-CAND-109-003 | Compare auto-comment, intention popup, Markdown conversion, rendered gutter toggle and Generate dialog. |
| [Search and replace a target within a project](https://www.jetbrains.com/help/idea/2026.3/finding-and-replacing-text-in-project.html) | IDEA-003; IDEA-CAND-109-004 | Compare Find/Replace dialogs, scope and filters, result preview, replacement confirmation and Find window. |
| [Full Line code completion](https://www.jetbrains.com/help/idea/2026.3/full-line-code-completion.html) | IDEA-007 | Compare plugin/hardware condition, inline suggestion, acceptance, dismissal and settings. |
| [Postfix completion](https://www.jetbrains.com/help/idea/2026.3/postfix-code-completion.html) | IDEA-009 | Compare postfix popup, transformed source, disabled template, custom template and sharing. |
| [Convert Raw Types to Generics refactoring](https://www.jetbrains.com/help/idea/2026.3/generify-refactoring.html) | IDEA-033, IDEA-034 | Compare plugin state, scope entry, conversion dialog, preview, resulting types and undo. |
| [Invert Boolean](https://www.jetbrains.com/help/idea/2026.3/invert-boolean-refactoring.html) | IDEA-033, IDEA-034 | Compare context action, rename field, preview, generated negations and undo. |

## 신규 요구사항 후보

- IDEA-CAND-109-001: 프로젝트 템플릿 저장·생성·관리 ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/saving-project-as-template.html))
- IDEA-CAND-109-002: Spring Modulith 모듈 트리·계약 검사 ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/spring-modulith.html))
- IDEA-CAND-109-003: Javadoc 작성·렌더링·생성 ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/javadocs.html))
- IDEA-CAND-109-004: 프로젝트 전체 텍스트 검색·치환 ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/finding-and-replacing-text-in-project.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

프로젝트·모듈 설정과 Maven 동기화, Spring/JPA 콘솔, 테스트 결과, JVM 연결과 Java Stream 추적의 입력·결과를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-109.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
