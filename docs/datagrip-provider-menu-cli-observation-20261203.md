# DataGrip 공급자 메뉴 CLI 관찰 (2026-12-03)

DataGrip 2026.3의 연결이 없는 격리 `default` Home에서 Craft Anything CLI 0.6.1 `native-window-capture`를 실행했다. 보조 CLI는 새 `datagrip64.exe`의 정확한 경로·PID·제목·소유 HWND를 확인하고 `Tab` 네 번과 `Enter`를 보냈다. 팝업은 동일 PID의 단일 `SunAwtWindow`(242×774)로 제한해 `PrintWindow`로 촬영했다. 캡처 PNG와 입력 원시는 무시된 `research/captures/`에만 두고, 원본 아이콘·화면 자산은 공개 문서에 포함하지 않는다. 사용자 계정·원격 서버·데이터베이스 연결·파일 선택은 건드리지 않았다.

| 입력·화면 | 직접 확인한 결과 | 증거 |
| --- | --- | --- |
| `Tab`×4 → `Enter` | `All Data Sources` 팝업이 열렸다. 첫 행은 Amazon Aurora MySQL이며 `Complete Support` 제목과 세로 스크롤바가 보였다. | Craft `ev_9ea3dfee97df7811bba421c1b59c218b09b4a6e1304cf47b8ba45b8f7d33dcfe`; `research/captures/datagrip-provider-menu-20261203/provider-menu.-top.png`; SHA-256 `87f37be6b13e03c93e75f071fc5de602d480aa3aa1a547e23e50d56974ada2fa` |
| 팝업 `PageDown` 1회 | 하단의 Sybase ASE와 Vertica가 보이고, 그 아래 `Other` 하위 메뉴 항목이 나타났다. | `provider-menu.-page1.png`; SHA-256 `da613a1d4aa58a40320d493ab2af97667c8fd4af564accc78e715faa80898a55` |
| 팝업 `PageDown` 2회, 이어서 `End` | `Other`가 선택됐다. `End` 화면은 두 번째 PageDown 화면과 픽셀 해시가 같았다. 이 메인 팝업에서 추가로 아래에 나타나는 행은 없었다. | `provider-menu.-page2.png`, `provider-menu.-end.png`; 두 PNG의 SHA-256 `0ea51dd1776133df32fe72f31c56df3f822b557748499e4f90394d07d4e92874` |
| 팝업 `Escape` | 첫 실행에서는 팝업 HWND가 사라졌다. | `research/captures/datagrip-provider-menu-20261203/helper-result.json`; 입력·캡처 뒤 Home Craft `ev_9ea3dfee97df7811bba421c1b59c218b09b4a6e1304cf47b8ba45b8f7d33dcfe` |

두 화면에서 읽힌 `Complete Support` 공급자 행의 **화면 순서**는 다음과 같다. 상단 화면에서는 마지막 Sybase ASE가 일부만 보였고, 하단 화면에서 그 행과 Vertica를 확인했다.

| 순서 | 공급자 | 순서 | 공급자 | 순서 | 공급자 |
| ---: | --- | ---: | --- | ---: | --- |
| 1 | Amazon Aurora MySQL | 12 | Couchbase Server | 23 | MongoDB |
| 2 | Amazon DocumentDB | 13 | DuckDB | 24 | MySQL |
| 3 | Amazon DynamoDB | 14 | Exasol | 25 | Oracle |
| 4 | Amazon Redshift | 15 | Google BigQuery | 26 | PostgreSQL |
| 5 | Apache Cassandra | 16 | Greenplum | 27 | Redis |
| 6 | Apache Derby | 17 | H2 | 28 | SQLite |
| 7 | Apache Hive | 18 | HSQLDB | 29 | Snowflake |
| 8 | Azure SQL Database | 19 | IBM Db2 LUW | 30 | Sybase ASE |
| 9 | Azure Synapse Analytics | 20 | MariaDB | 31 | Vertica |
| 10 | ClickHouse | 21 | Microsoft SQL Server | | |
| 11 | CockroachDB | 22 | Microsoft SQL Server LocalDB | | |

`Vertica` 다음에는 오른쪽 화살표가 있는 `Other` 항목이 있다. 별도 격리 실행에서 이 항목을 선택한 뒤 `Right` 키 메시지는 게시됐지만 독립된 하위 메뉴 창은 캡처되지 않았고, 이어서 보낸 Escape 뒤 원래 팝업도 남았다(Craft `ev_bd5983b064ff81a163a9bc1485e86d4121a4d65a05f2cf18f734be0ecf792216`, `research/captures/datagrip-provider-other-20261203/helper-result.json`). 따라서 `Other` 안의 공급자 종류·순서·개수, 31개 행 이외의 전체 공급자 수, 각 공급자 설정창 및 지원 기능은 **미관찰**이다. 이 기록으로 공급자 전체 지원 상태나 51종의 순서를 확정하지 않는다.

후속 격리 실행에서는 이 실패 원인을 180px 이상 폭의 메뉴만 찾던 보조 검사로 좁혔고, 174px `Other` 하위 창의 23개 표시명을 직접 촬영했다. 후속 결과와 미확정 범위는 [별도 관찰](datagrip-other-submenu-cli-observation-20261203.md)에 기록한다. 위 실패 기록의 판정은 당시 실행에 한정한다.
