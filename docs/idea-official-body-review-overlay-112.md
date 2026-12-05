# IntelliJ 공식 본문 검토 0.112

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 505개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-112.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **545/1275**, 아직 검토 기록이 없는 주제는 **730개**다. 기존 요구사항 밖의 후보는 **3개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [JDBC drivers](https://www.jetbrains.com/help/idea/2026.3/jdbc-drivers.html) | DG-004, DG-005 | Compare driver link, version menu, Custom JAR picker, Class/Advanced fields, Apply and Test Connection. |
| [Sessions](https://www.jetbrains.com/help/idea/2026.3/managing-connection-sessions.html) | DG-046, DG-047, DG-048 | Compare lazy console versus eager table connection, session-mode selector, switching, tab move and reconnect. |
| [Schemas](https://www.jetbrains.com/help/idea/2026.3/schemas.html) | DG-017, DG-019, DG-022 | Compare New Schema, Schemas selector, default schema, object filter, refresh, compare and diagram. |
| [Query consoles](https://www.jetbrains.com/help/idea/2026.3/query-consoles.html) | DG-044, DG-047, DG-053 | Compare New and Jump to Console, Scratches and Consoles path, session, rename/duplicate and Result/Output tabs. |
| [Query files](https://www.jetbrains.com/help/idea/2026.3/query-files.html) | DG-053, DG-084 | Compare New Query File, Project/Database trees, source attachment, run output and file persistence. |
| [Run queries](https://www.jetbrains.com/help/idea/2026.3/run-a-query.html) | DG-043, DG-044, DG-045, DG-050 | Compare caret versus selection, parameter dialog, procedure run, cancel control, output and error handling. |
| [Query execution plan](https://www.jetbrains.com/help/idea/2026.3/query-execution-plan.html) | DG-055, DG-056, DG-057 | Compare dropdown choices, Analyse support, Query Plan tabs, Copy Original, diagram and flame graph. |
| [Query results](https://www.jetbrains.com/help/idea/2026.3/viewing-query-results.html) | DG-054, DG-058, DG-062 | Compare Services/in-editor modes, tab creation/pin/title, result SQL, JOIN editability and submit. |
| [View data](https://www.jetbrains.com/help/idea/2026.3/tables-view-data.html) | DG-059, DG-067, DG-068, DG-076 | Compare mode buttons, column pin/fit, reload, value editor, aggregate, heatmap and DML preview. |
| [Filter data](https://www.jetbrains.com/help/idea/2026.3/tables-filter.html) | DG-061 | Compare local and server filter fields, quick popup, search result, clear action and row count. |
| [Sort data](https://www.jetbrains.com/help/idea/2026.3/tables-sort.html) | DG-060 | Compare header menu, multi-column priority, ORDER BY field, primary-key default and clear. |
| [Tables](https://www.jetbrains.com/help/idea/2026.3/working-with-the-data-editor.html) | DG-062, DG-078, DG-079 | Compare table double-click, Create/Modify dialogs, SQL preview, read-only mode, Drop confirmation and refreshed tree. |
| [Compare the data of database objects](https://www.jetbrains.com/help/idea/2026.3/compare-data.html) | DG-075 | Compare both entry points, mapping/keys, diff controls, tolerance and source navigation. |
| [Export](https://www.jetbrains.com/help/idea/2026.3/export-data.html) | DG-069, DG-070, DG-074, DG-085 | Compare export dialog, format preview, clipboard, SQL Generator settings, native tool path and output. |
| [Export and import](https://www.jetbrains.com/help/idea/2026.3/exporting-and-importing-data.html) | DG-069, DG-072, DG-074 | Compare Export/Import menu grouping, file-format choices, native dump entry and result. |
| [Data extractors](https://www.jetbrains.com/help/idea/2026.3/data-extractors.html) | DG-069, DG-070, DG-071 | Compare extractor dropdown, CSV Formats dialog, custom script registration, preview and exported bytes. |
| [Data loaders](https://www.jetbrains.com/help/idea/2026.3/data-loaders.html) | DG-072; DG-CAND-112-001 | Compare file open, loader choice, custom registration, table preview, import mapping and errors. |
| [Data persistence](https://www.jetbrains.com/help/idea/2026.3/data-persistence.html) | IDEA-060, IDEA-061, IDEA-062 | Compare Persistence rail, entity tree, technology prerequisites and migration entry. |
| [Users and roles](https://www.jetbrains.com/help/idea/2026.3/database-users-and-roles.html) | DG-080 | Compare New/Modify dialogs, grant dropdown, SQL preview, apply and refreshed permissions tree. |
| [Database versioning](https://www.jetbrains.com/help/idea/2026.3/database-versioning.html) | IDEA-061, DG-083 | Compare plugin/dependency condition, source/target chooser, snapshot creation, preview merge and saved migration. |
| [Database diagrams](https://www.jetbrains.com/help/idea/2026.3/creating-diagrams.html) | DG-086, DG-087 | Compare Diagrams menu, add-table dialog, graph actions, source jump, layout and export output. |
| [Schema comparison and migration](https://www.jetbrains.com/help/idea/2026.3/schema-comparison-and-migration.html) | DG-082, DG-083 | Compare two-object selection, colors, diff tabs, change checkboxes, preview edit and apply outcome. |
| [Indexes](https://www.jetbrains.com/help/idea/2026.3/indexes.html) | DG-079 | Compare New Index, column picker, naming template, SQL preview and refreshed table tree. |
| [Connect to a database with SSH](https://www.jetbrains.com/help/idea/2026.3/connect-to-a-database-with-ssh.html) | DG-010 | Compare SSH configuration dialog, auth methods, General tab, tunnel state, test and failure messages. |
| [Cannot connect to a database because of SSLHandshakeException](https://www.jetbrains.com/help/idea/2026.3/cannot-connect-to-a-database-because-of-sslhandshakeexception.html) | DG-008, DG-009 | Compare error notification choices, Advanced field changes, protocol warning and repeated test on a disposable source. |
| [Cannot find a database object in Database tool window](https://www.jetbrains.com/help/idea/2026.3/cannot-find-a-database-object-in-the-database-tree-view.html) | DG-017, DG-019, DG-020 | Compare refresh, Schemas picker, introspection setting, filter indicator, force refresh and cache sync. |
| [Configure the SQL code style](https://www.jetbrains.com/help/idea/2026.3/configure-the-sql-code-style.html) | DG-040 | Compare dialect tree, import/clone, data-source override, SQL format preview and disabled state. |
| [Google BigQuery](https://www.jetbrains.com/help/idea/2026.3/bigquery.html) | DG-003, DG-012 | Compare BigQuery form, auth choices, driver state, test feedback, dataset selection and tree. |
| [Full-text search in databases](https://www.jetbrains.com/help/idea/2026.3/full-text-search-for-databases.html) | DG-061 | Compare selection scope, search dialog options, Find tree, double-click target and no-result feedback. |
| [Generate test data](https://www.jetbrains.com/help/idea/2026.3/generate-test-data.html) | DG-041; DG-CAND-112-002 | Compare Generate popup, custom generator dialog, preview, bulk count and inserted text. |
| [Create a MySQL data source using named pipes](https://www.jetbrains.com/help/idea/2026.3/how-to-connect-to-mysql-with-named-pipes.html) | DG-011 | Compare prerequisite detection, JDBC/socket settings, Test Connection and pipe-specific failure. |
| [Create a MySQL data source using unix sockets](https://www.jetbrains.com/help/idea/2026.3/how-to-connect-to-mysql-with-unix-sockets.html) | DG-011, DG-004 | Compare socket path, custom JAR registration, URL/Advanced settings, test and permission failure. |
| [Microsoft SQL Server](https://www.jetbrains.com/help/idea/2026.3/microsoft-sql-server.html) | DG-003, DG-004 | Compare TCP prerequisite, source form, auth modes, driver download, Test Connection and tree. |
| [SQLite](https://www.jetbrains.com/help/idea/2026.3/sqlite.html) | DG-003, DG-004 | Compare file picker, create-new path, driver state, test feedback and opened table. |
| [Azure SQL Database](https://www.jetbrains.com/help/idea/2026.3/azure-sql-database.html) | DG-003, DG-012 | Compare cloud auth selectors, General/SSH/SSL fields, driver state, test and tree. |
| [HSQLDB](https://www.jetbrains.com/help/idea/2026.3/hsqldb.html) | DG-003, DG-004 | Compare connection-type options, path/host fields, driver version, test and object tree. |
| [Views](https://www.jetbrains.com/help/idea/2026.3/views.html) | DG-078, DG-081 | Compare New/Modify dialogs, SQL editor, preview, submit and refreshed view tree. |
| [Virtual views](https://www.jetbrains.com/help/idea/2026.3/virtual-views.html) | DG-026 | Compare New popup, Create fields, external-data save prompt, tree node and query behavior. |
| [Customize views](https://www.jetbrains.com/help/idea/2026.3/customizing-views.html) | IDEA-080, IDEA-089; IDEA-CAND-112-003 | Compare context menus, settings dialog, grouped threads, inline/Variables values and renderer output. |
| [Databases](https://www.jetbrains.com/help/idea/2026.3/databases.html) | DG-017, DG-019, DG-078 | Compare New Database, visibility selector, regex filter, force refresh, diagram and tree persistence. |

## 신규 요구사항 후보

- DG-CAND-112-001: 사용자 정의 파일 데이터 로더 ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/data-loaders.html))
- DG-CAND-112-002: SQL 편집기의 사용자 정의 테스트 데이터 생성기 ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/generate-test-data.html))
- IDEA-CAND-112-003: 디버거 스레드·변수 뷰와 사용자 렌더러 설정 ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/customizing-views.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

DB 세션·콘솔·결과 그리드, 내보내기·가져오기, 스키마 비교, DBMS 연결과 디버거 변수 뷰의 입력·결과를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-112.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
