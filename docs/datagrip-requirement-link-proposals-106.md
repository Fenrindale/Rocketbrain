# DataGrip 공식 문서 요구사항 연결 제안

2026-12-05. 공식 문서 557개 중 기존 요구사항 URL이 직접 연결되지 않은 474개에서 기능적으로 중요한 20개를 골라 본문 흐름을 다시 대조했다. 아래 연결은 **요구사항 제안**이며 기존 216행 기능표를 수정하거나 원본·Rocketbrain 설치본 동등성을 판정하지 않는다.

기존 행·갭 그룹 연결 제안 **44건**, 별도 기능 요구사항 후보 **3건**이다. 원본·설치본 입력 관찰은 **0/20**이다.

| 공식 주제 | 제안 연결 | 검토 결과 |
| --- | --- | --- |
| [Configure connection](https://www.jetbrains.com/help/datagrip/2026.3/configuring-database-connections.html) | DG-001, DG-013, DG-017, DG-019; DG-REQ-CAND-106-CONNECTION-TIMEZONE | The prior DG-001/DG-003/DG-006 target misses DG-013; the DG-017 acceptance already includes object filtering. |
| [Connect to a database with SSH](https://www.jetbrains.com/help/datagrip/2026.3/connect-to-a-database-with-ssh.html) | DG-010 | Existing DG-010 covers the SSH tunnel and authentication workflow. |
| [Connection to a database](https://www.jetbrains.com/help/datagrip/2026.3/connecting-to-a-database.html) | DG-001, DG-018, DG-047 | The prior DG-001/DG-003 target omits the documented session-client and cached-startup behavior. |
| [Columns](https://www.jetbrains.com/help/datagrip/2026.3/columns.html) | DG-078 | Prior target DG-068 concerns result-grid column layout; this article concerns database schema columns. |
| [Explore data in data editor](https://www.jetbrains.com/help/datagrip/2026.3/explore-data-in-data-editor.html) | DG-060, DG-061, DG-066, DG-067, DG-076 | This tutorial spans several existing grid rows, including DG-060 sorting and DG-066 related records omitted by the prior target. |
| [Import from Excel files](https://www.jetbrains.com/help/datagrip/2026.3/import-from-excel-files.html) | DG-072, DG-GAP-PROJECT-FILES-001 | DG-072 covers the import operation; the Files drag entry belongs to the existing project-files gap. |
| [Output and Results](https://www.jetbrains.com/help/datagrip/2026.3/output-and-results.html) | DG-052, DG-054, DG-058 | The prior target is consistent; this link records distinct output, result-tab and in-editor settings. |
| [Code editor](https://www.jetbrains.com/help/datagrip/2026.3/code-editor.html) | DG-040, DG-044; DG-REQ-CAND-106-INSERT-AS-TABLE | The prior DG-027/DG-034/DG-040 target overlooks the selected-INSERT table editor flow. |
| [Query consoles](https://www.jetbrains.com/help/datagrip/2026.3/query-consoles.html) | DG-044, DG-046, DG-047, DG-GAP-PROJECT-FILES-001 | Existing execution/session rows cover behavior, and the project-files gap covers console file management. |
| [Update data in data editor](https://www.jetbrains.com/help/datagrip/2026.3/update-data-in-data-editor.html) | DG-064 | The article only documents multi-cell paste, not the general cell submit or DML preview in prior DG-062/DG-063 targets. |
| [Query files](https://www.jetbrains.com/help/datagrip/2026.3/query-files.html) | DG-032, DG-044, DG-GAP-PROJECT-FILES-001 | The existing project-files gap covers file lifecycle, while DG-032/DG-044 cover source resolution and execution. |
| [Pre-introspected objects from system catalogs](https://www.jetbrains.com/help/datagrip/2026.3/pre-introspected-objects-from-system-catalogs.html) | DG-021 | Existing DG-021 is the exact functional row. |
| [Rename dialog for a table or column](https://www.jetbrains.com/help/datagrip/2026.3/rename-dialog-for-a-table-or-column.html) | DG-037 | Existing DG-037 covers semantic table and column rename; these controls belong in its acceptance. |
| [Schemas](https://www.jetbrains.com/help/datagrip/2026.3/schemas.html) | DG-017, DG-019; DG-REQ-CAND-106-CREATE-SCHEMA | DG-017/DG-019 cover selection and refresh; New > Schema is a separate schema creation operation. |
| [Update source code of database objects](https://www.jetbrains.com/help/datagrip/2026.3/update-source-code-of-database-objects.html) | DG-081, DG-083 | DG-081 covers source deploy and DG-083 covers reviewed migration SQL. |
| [Add items to your project](https://www.jetbrains.com/help/datagrip/2026.3/add-items-to-project.html) | DG-GAP-PROJECT-FILES-001 | All entry and result checkpoints refine the existing project-files gap rather than a second baseline row. |
| [Manage projects hosted on GitLab](https://www.jetbrains.com/help/datagrip/2026.3/clone-gitlab-project.html) | DG-GAP-VCS-FULL-001 | The existing full-VCS gap includes this plugin-conditioned GitLab project flow. |
| [Compare file and folder versions using Diff viewer](https://www.jetbrains.com/help/datagrip/2026.3/comparing-file-versions.html) | DG-088 | DG-088 covers Git diff; the official body supplies the missing entry and focus checkpoints. |
| [Database Explorer](https://www.jetbrains.com/help/datagrip/2026.3/settings-tools-database-explorer.html) | DG-014, DG-022 | Prior DG-017/DG-019 target concerns introspection; this settings page primarily refines DG-014 color and DG-022 search. |
| [Data Editor and Viewer](https://www.jetbrains.com/help/datagrip/2026.3/settings-tools-database-data-views.html) | DG-059, DG-061, DG-065, DG-067 | Existing grid rows cover these controls; prior DG-068 column layout is not the primary setting in this article. |

## 별도 기능 요구사항 후보

| 후보 | 진입·입력·결과 | 기존 행과의 경계 |
| --- | --- | --- |
| DG-REQ-CAND-106-CONNECTION-TIMEZONE | Data Sources and Drivers > selected source > Options > Time zone; Choose a time zone and Apply or OK. The chosen time zone is configured for the connection. | DG-013 enumerates startup SQL, keep-alive and idle timeout, but does not state a connection time-zone control. |
| DG-REQ-CAND-106-INSERT-AS-TABLE | SQL editor > select INSERT statements > context menu > Edit as Table; Edit values in the opened table representation and press Enter. Selected INSERT content is confirmed through the table editor. | DG-062/DG-064 operate on database data grids; this action edits selected SQL text as a table. |
| DG-REQ-CAND-106-CREATE-SCHEMA | Database Explorer > data source/database/schema context > New > Schema; Enter schema name, inspect or edit generated SQL preview, then OK. A new database schema is created. | DG-078 specifies table creation/alteration and P0-SCREEN-019 starts at New > Table, not New > Schema. |

기존 원장의 `columns.html → DG-068` 연결은 데이터 그리드 열 배치와 스키마 열 편집을 혼동한다. `update-data-in-data-editor.html` 본문은 다중 셀 붙여넣기에 한정되므로 DG-064로 좁혔다. `settings-tools-database-explorer.html`은 데이터 소스 색과 속도 검색 필터를 설명한다. 이 정정은 설치본 검증 없이 공식 문서 본문과 기존 요구사항 문구를 비교한 결과다.

재생성: `node scripts/build-datagrip-requirement-links-106.mjs --check`. 현재 공식 문서와 설치본을 같은 입력으로 대조하는 작업은 별도 관문이다.
