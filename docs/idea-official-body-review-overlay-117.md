# IntelliJ 공식 본문 검토 0.117

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 705개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-117.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **745/1275**, 아직 검토 기록이 없는 주제는 **530개**다. 기존 요구사항 밖의 후보는 **5개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Add new field or constant](https://www.jetbrains.com/help/idea/2026.3/add-new-field-or-constant.html) | IDEA-022, IDEA-035; IDEA-CAND-117-001 | Compare diagram node context menu, field dialog completion/validation and generated source. |
| [Complete paired characters](https://www.jetbrains.com/help/idea/2026.3/completing-punctuation.html) | IDEA-007, IDEA-113 | Compare Smart Keys checkboxes and typing outcomes for braces, quotes, JSP and HTML. |
| [Convert anonymous to inner](https://www.jetbrains.com/help/idea/2026.3/convert-anonymous-to-inner.html) | IDEA-034, IDEA-033 | Compare dialog name/constructor/static controls, preview and generated inner class. |
| [CPU and memory live charts](https://www.jetbrains.com/help/idea/2026.3/cpu-and-memory-live-charts.html) | IDEA-087, IDEA-088 | Compare chart presence by configuration type, CPU/memory axes, refresh and process lifetime. |
| [Custom profiler configurations](https://www.jetbrains.com/help/idea/2026.3/custom-profiler-configurations.html) | IDEA-087 | Compare profiler configuration picker, Async/JFR option fields and snapshot type. |
| [Tutorial: Detect concurrency issues](https://www.jetbrains.com/help/idea/2026.3/detect-concurrency-issues.html) | IDEA-075, IDEA-080, IDEA-089 | Reproduce tutorial run/debug steps, thread selection, value inspection and post-fix result. |
| [Dependencies analysis](https://www.jetbrains.com/help/idea/2026.3/dependencies-analysis.html) | IDEA-023 | Compare Analyze Dependencies scope dialog, Module Dependencies tab, cycle/backward views and source jump. |
| [Create new constructor](https://www.jetbrains.com/help/idea/2026.3/create-new-constructor.html) | IDEA-022, IDEA-035 | Compare diagram node menu, parameter/exception controls and generated declaration. |
| [Inline](https://www.jetbrains.com/help/idea/2026.3/inline.html) | IDEA-027, IDEA-033 | Compare Ctrl+Alt+N context branch, each Inline dialog, Preview and caller edits. |
| [Remove middleman](https://www.jetbrains.com/help/idea/2026.3/remove-middleman.html) | IDEA-028, IDEA-033; IDEA-CAND-117-002 | Compare plugin availability, Refactor entry, delegate checklist, preview and call-site rewrite. |
| [Replace inheritance with delegation](https://www.jetbrains.com/help/idea/2026.3/replace-inheritance-with-delegation.html) | IDEA-032, IDEA-033; IDEA-CAND-117-003 | Compare dialog parent/member choices, Preview and generated delegate/callers. |
| [Type migration](https://www.jetbrains.com/help/idea/2026.3/type-migration.html) | IDEA-029, IDEA-033; IDEA-CAND-117-004 | Compare Type Migration dialog, scope, conflict preview and propagated type edits. |
| [Wrap return value](https://www.jetbrains.com/help/idea/2026.3/wrap-return-value.html) | IDEA-029, IDEA-033 | Compare plugin action, wrapper-selection dialog, preview and method/caller edits. |
| [Use interface where possible](https://www.jetbrains.com/help/idea/2026.3/use-interface-where-possible.html) | IDEA-031, IDEA-033 | Compare parent selector, instanceof checkbox, preview and updated type usages. |
| [Resource bundles](https://www.jetbrains.com/help/idea/2026.3/resource-bundle.html) | IDEA-014, IDEA-037; IDEA-CAND-117-005 | Compare New popup, Create Resource Bundle dialog, locale list, icon/grouping and key navigation. |
| [Properties files](https://www.jetbrains.com/help/idea/2026.3/properties-files.html) | IDEA-014, IDEA-056 | Compare New File dialog, property editing, encoding choice and bundle grouping. |
| [Migrate from Eclipse to IntelliJ IDEA](https://www.jetbrains.com/help/idea/2026.3/migrating-from-eclipse-to-intellij-idea.html) | IDEA-001, IDEA-071, IDEA-113 | Compare Eclipse Open/import choices, build-file branch, module tree, View tool windows and saved layout actions. |
| [Migrate from NetBeans to IntelliJ IDEA](https://www.jetbrains.com/help/idea/2026.3/netbeans.html) | IDEA-001, IDEA-071, IDEA-113 | Compare Open Project dialog, New Window choice, project SDK and keymap settings. |
| [Docker compose run configuration](https://www.jetbrains.com/help/idea/2026.3/docker-compose-run-configuration.html) | IDEA-073, IDEA-099 | Compare configuration fields, Compose V2 handling, service picker and Run/Services output. |
| [Run and debug a Java application with Docker](https://www.jetbrains.com/help/idea/2026.3/running-a-java-app-in-a-container.html) | IDEA-075, IDEA-099 | Compare Docker connection, target wizard, JDK mapping, Run/Debug button and container process output. |
| [Cells](https://www.jetbrains.com/help/idea/2026.3/cells.html) | DG-062, DG-065 | Compare context popup, expression editor, settings switches, DML preview and refreshed value. |
| [Rows](https://www.jetbrains.com/help/idea/2026.3/rows.html) | DG-064, DG-059, DG-066 | Compare row gutter, toolbar actions, pending markers, submit and navigation. |
| [Columns](https://www.jetbrains.com/help/idea/2026.3/columns.html) | DG-078, DG-079 | Compare menu, dialog, SQL preview and add/alter/drop results. |
| [Primary keys](https://www.jetbrains.com/help/idea/2026.3/primary-keys.html) | DG-079 | Compare composite picker, column order, generated DDL and tree. |
| [Foreign keys](https://www.jetbrains.com/help/idea/2026.3/foreign-keys.html) | DG-079, DG-028, DG-066 | Compare target picker, composite mapping, DDL and navigation. |
| [Create and Modify dialogs](https://www.jetbrains.com/help/idea/2026.3/create-and-modify-dialogs.html) | DG-078, DG-083 | Compare menu, non-modal layout, validation, editable preview and apply. |
| [Create / Edit Relationship](https://www.jetbrains.com/help/idea/2026.3/create-edit-relationship.html) | IDEA-062, IDEA-061 | Compare gesture, dialog sides, mapping source and link rendering. |
| [Confirm Drop dialog](https://www.jetbrains.com/help/idea/2026.3/confirm-drop-dialog.html) | DG-078, DG-083 | Compare dialog, SQL, options, console branch and tree. |
| [Submit changes to a database](https://www.jetbrains.com/help/idea/2026.3/submitting-and-reverting-changes.html) | DG-048, DG-062, DG-063 | Compare transaction controls, DML preview, selection scope, key and merge dialog. |
| [Working with DDL definitions](https://www.jetbrains.com/help/idea/2026.3/working-with-ddl-definitions.html) | DG-023, DG-085 | Compare Ctrl+B, source action, generator options and output order. |
| [Configure SSH and SSL](https://www.jetbrains.com/help/idea/2026.3/configuring-ssh-and-ssl.html) | DG-008, DG-009, DG-010 | Compare tabs, conditional fields, credentials, test and errors. |
| [Cannot connect to a database](https://www.jetbrains.com/help/idea/2026.3/connectivity-problems.html) | DG-001, DG-003, DG-004, DG-010 | Compare error popup, driver, URL, secure transport and retry. |
| [MariaDB](https://www.jetbrains.com/help/idea/2026.3/mariadb.html) | DG-002, DG-003 | Compare selector, driver prompt, fields, test and tree. |
| [Oracle](https://www.jetbrains.com/help/idea/2026.3/oracle.html) | DG-003 | Compare mode fields, driver, test and schema selection. |
| [DuckDB](https://www.jetbrains.com/help/idea/2026.3/duckdb.html) | DG-003, DG-093 | Compare file and memory modes, URL, driver and tree. |
| [ClickHouse](https://www.jetbrains.com/help/idea/2026.3/clickhouse.html) | DG-003 | Compare connection fields, transport, driver and objects. |
| [Redis](https://www.jetbrains.com/help/idea/2026.3/redis.html) | DG-003 | Compare index, key filter, test and tree. |
| [Snowflake](https://www.jetbrains.com/help/idea/2026.3/snowflake.html) | DG-003 | Compare URL, role/schema/warehouse, auth and tree. |
| [MongoDB](https://www.jetbrains.com/help/idea/2026.3/mongodb.html) | DG-003 | Compare URI and field modes, auth, replica set, test and tree. |
| [Create Microsoft SQL Server data sources with Kerberos and in different OSs](https://www.jetbrains.com/help/idea/2026.3/db-tutorial-connecting-to-ms-sql-server.html) | DG-003, DG-006 | Compare auth modes, OS Kerberos setup, driver, test and tree. |

## 신규 요구사항 후보

- IDEA-CAND-117-001: UML diagram node editor for new Java fields and constructors ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/add-new-field-or-constant.html))
- IDEA-CAND-117-002: Additional Java refactorings for delegate removal and return wrapping ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/remove-middleman.html))
- IDEA-CAND-117-003: Replace class inheritance with delegation ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/replace-inheritance-with-delegation.html))
- IDEA-CAND-117-004: Project-wide Java type migration with data-flow propagation ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/type-migration.html))
- IDEA-CAND-117-005: Resource bundle creation and locale-aware properties grouping ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/resource-bundle.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

Java 리팩터링·프로젝트 가져오기, 데이터베이스 그리드·스키마·연결 화면의 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-117.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
