# IntelliJ 공식 본문 검토 0.111

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 465개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-111.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **505/1275**, 아직 검토 기록이 없는 주제는 **770개**다. 기존 요구사항 밖의 후보는 **3개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Extract constant](https://www.jetbrains.com/help/idea/2026.3/extract-constant.html) | IDEA-025, IDEA-033 | Compare entry key, expression chooser, replace-all popup, name/visibility choices, preview and generated code. |
| [Extract field](https://www.jetbrains.com/help/idea/2026.3/extract-field.html) | IDEA-025, IDEA-033 | Compare inline chooser, repeated shortcut dialog, initialization placement, occurrence selection and resulting source. |
| [Extract interface](https://www.jetbrains.com/help/idea/2026.3/extract-interface.html) | IDEA-031, IDEA-033 | Compare Refactor entry, member checklist, destination selector, preview, class/interface output and caller effects. |
| [Extract parameter](https://www.jetbrains.com/help/idea/2026.3/extract-parameter.html) | IDEA-029, IDEA-033 | Compare inline gear, functional variant, type cycling, getter options, side-effect warning and changed callers. |
| [Extract superclass](https://www.jetbrains.com/help/idea/2026.3/extract-superclass.html) | IDEA-032, IDEA-033; IDEA-CAND-111-001 | Compare dialog member list, package destination, preview, generated inheritance and affected references. |
| [Extract/Introduce variable](https://www.jetbrains.com/help/idea/2026.3/extract-variable.html) | IDEA-025, IDEA-033 | Compare expression picker, inline name/type, replace-all choice, functional variant and source output. |
| [Safe delete](https://www.jetbrains.com/help/idea/2026.3/safe-delete.html) | IDEA-030, IDEA-033 | Compare dialog options, usages list, cancel/proceed controls, parameter/method cases and resulting project. |
| [Intention actions](https://www.jetbrains.com/help/idea/2026.3/intention-actions.html) | IDEA-037 | Compare bulb position, action list, preview, shortcut binding, disabled state and applied diff. |
| [Generate code](https://www.jetbrains.com/help/idea/2026.3/generating-code.html) | IDEA-035 | Compare Generate popup order, each wizard, selection defaults, insertion point and generated source. |
| [Generate equals() and hashCode() wizard](https://www.jetbrains.com/help/idea/2026.3/generate-equals-and-hashcode-wizard.html) | IDEA-035 | Compare wizard pages, field selectors, inherited-method options, preview and generated methods. |
| [Surround code fragments](https://www.jetbrains.com/help/idea/2026.3/surrounding-blocks-of-code-with-language-constructs.html) | IDEA-034 | Compare popup choices, selection expansion, generated wrapper, caret positions and undo. |
| [Reformat code](https://www.jetbrains.com/help/idea/2026.3/reformat-and-rearrange-code.html) | IDEA-010 | Compare fragment/file/directory dialogs, preview/options, save/commit actions, exclusions and formatted diff. |
| [Create live templates](https://www.jetbrains.com/help/idea/2026.3/creating-and-editing-live-templates.html) | IDEA-009 | Compare editor selection action, template dialog, variable editor, context checkboxes, expansion key and result. |
| [Live templates](https://www.jetbrains.com/help/idea/2026.3/using-live-templates.html) | IDEA-009 | Compare completion popup, expansion key, variable navigation, context mismatch and restored default template. |
| [Write and edit source code](https://www.jetbrains.com/help/idea/2026.3/working-with-source-code.html) | IDEA-005, IDEA-006 | Compare editor context menu, floating toolbar toggle, multicaret/selection behavior and line operations. |
| [Structural search and replace](https://www.jetbrains.com/help/idea/2026.3/structural-search-and-replace.html) | IDEA-021 | Compare both dialogs, template variables, scope, result preview, replacement confirmation and source diff. |
| [Search templates, modifiers, and script constraints](https://www.jetbrains.com/help/idea/2026.3/search-templates.html) | IDEA-021 | Compare modifier popup, each filter field, invalid script feedback and match-set change. |
| [Find and replace code duplicates](https://www.jetbrains.com/help/idea/2026.3/find-and-replace-code-duplicates.html) | IDEA-039 | Compare scope dialog, found-duplicate preview, per-match confirmation, skipped match and resulting code. |
| [Data sources](https://www.jetbrains.com/help/idea/2026.3/managing-data-sources.html) | DG-001, DG-003, DG-015, DG-017 | Compare New/Copy/Delete, folders and colors, schema selection, project sharing and reopened tree. |
| [Data Sources and Drivers dialog](https://www.jetbrains.com/help/idea/2026.3/data-sources-and-drivers-dialog.html) | DG-004, DG-005, DG-008, DG-010, DG-017 | Compare left tree and controls, tab order, driver download, test connection, Apply/Cancel and persisted values. |
| [Configure connection](https://www.jetbrains.com/help/idea/2026.3/configuring-database-connections.html) | DG-013, DG-016, DG-017, DG-048, DG-049 | Compare Options/Schemas tabs, read-only toggle, isolation selector, reconnect and live session state. |
| [Connection to a database](https://www.jetbrains.com/help/idea/2026.3/connecting-to-a-database.html) | DG-001, DG-047 | Compare data-source versus session indicators, connect/disconnect, console session choice and failure state. |
| [MySQL](https://www.jetbrains.com/help/idea/2026.3/mysql.html) | DG-001, DG-004, DG-017 | Compare New popup, driver download, URL/host form, test result, Schemas tab and created tree. |
| [PostgreSQL](https://www.jetbrains.com/help/idea/2026.3/postgresql.html) | DG-003, DG-004, DG-017 | Compare PostgreSQL form, driver state, authentication variants, schema selector, test feedback and tree. |
| [Databases with basic support](https://www.jetbrains.com/help/idea/2026.3/other-databases.html) | DG-003, DG-004 | Compare Other submenu, custom driver dialog, library path, JDBC URL creation, test and basic-support limits. |
| [Data source templates](https://www.jetbrains.com/help/idea/2026.3/data-source-templates.html) | DG-015; DG-CAND-111-002 | Compare plugin prerequisites, Save as Template dialog, template list, Create Data Source and credential fields. |
| [Quick start with database functionality](https://www.jetbrains.com/help/idea/2026.3/quick-start-with-database-functionality.html) | DG-001, DG-044, DG-059, DG-061 | Compare full first-run sequence: empty state, source dialog, SQL console, result tab and data sort/filter. |
| [Database Tools and SQL](https://www.jetbrains.com/help/idea/2026.3/relational-databases.html) | DG-003, IDEA-105 | Compare plugin/edition state, Database rail entry, source creation and disabled-feature messaging. |
| [Database objects](https://www.jetbrains.com/help/idea/2026.3/database-objects.html) | DG-022, DG-023, DG-024, DG-026 | Compare object tree kinds, icons, source/data tabs, virtual object action and context menu. |
| [DDL data sources](https://www.jetbrains.com/help/idea/2026.3/ddl-data-sources.html) | DG-084, DG-085 | Compare DDL source wizard, live dump, file picker, dialect, virtual tree and reference resolution. |
| [Import](https://www.jetbrains.com/help/idea/2026.3/import-data.html) | DG-072, DG-073, DG-074 | Compare context entry, file picker, mapping tree, preview, conversion errors, destination and restore dialog. |
| [Modify source code of database objects](https://www.jetbrains.com/help/idea/2026.3/modifying-source-code-of-database-objects.html) | DG-081, DG-083 | Compare source loading, modified colors, Diff, Submit/Roll back and server DDL after apply. |
| [Run SQL files](https://www.jetbrains.com/help/idea/2026.3/run-sql-files.html) | DG-044, DG-045, DG-050, DG-052 | Compare run menu, source selector, multi-source prompt, stop control, Output tab and attachment indicator. |
| [Cross-database queries](https://www.jetbrains.com/help/idea/2026.3/cross-database-queries.html) | DG-092, DG-093 | Compare workspace creation, source qualifiers, completion, query output and unsupported source/error behavior. |
| [Migrate from VS Code to IntelliJ IDEA](https://www.jetbrains.com/help/idea/2026.3/how-to-move-to-intellij-idea-from-vs-code.html) | IDEA-071, IDEA-112, IDEA-113 | Compare import-settings prompt, project open, keymap choice, plugin screen and resulting layout. |
| [Supported Java versions and features](https://www.jetbrains.com/help/idea/2026.3/supported-java-versions.html) | IDEA-042 | Compare wizard JDK list, Project Structure language level, code feature warning and build result. |
| [Enterprise application support](https://www.jetbrains.com/help/idea/2026.3/enabling-java-ee-application-support.html) | IDEA-068, IDEA-071 | Compare module context action, facet/deployment pages, artifact output and migration preview. |
| [Run and debug a Spring Boot application using Docker Compose](https://www.jetbrains.com/help/idea/2026.3/run-and-debug-a-spring-boot-application-using-docker-compose.html) | IDEA-057, IDEA-073, IDEA-099 | Compare clone/window choice, target wizard, Before Launch order, Services output, DB source and breakpoint. |
| [Get started with TMS integration](https://www.jetbrains.com/help/idea/2026.3/test-management-systems.html) | IDEA-084; IDEA-CAND-111-003 | Compare plugin condition, connection form, TMS rail, filter, /tms search, comment preview and generated test. |
| [Gradle dependencies](https://www.jetbrains.com/help/idea/2026.3/work-with-gradle-dependency-diagram.html) | IDEA-070, IDEA-023 | Compare Gradle toolbar button, graph context actions, search popup, Analyzer pane and selected dependency path. |

## 신규 요구사항 후보

- IDEA-CAND-111-001: 클래스에서 상위 클래스 추출 ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/extract-superclass.html))
- DG-CAND-111-002: 데이터 소스 템플릿 저장·재생성 ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/data-source-templates.html))
- IDEA-CAND-111-003: 테스트 관리 시스템 연결·케이스 탐색 ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/test-management-systems.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

Java 추출·Safe Delete 팝업, 데이터 소스·드라이버·DBMS 연결, SQL 파일·데이터 가져오기, Spring Boot Compose와 테스트 관리 흐름의 입력·결과를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-111.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
