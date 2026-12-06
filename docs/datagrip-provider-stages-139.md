# DataGrip 공급자별 실제 소스 단계 대조 (0.139 조사)

2026-12-06. [공식 Data Sources and Drivers](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html)는 데이터 소스 추가, 드라이버, Test Connection, 적용, 탐색기를 하나의 사용자 흐름으로 설명한다. [Basic 공급자 안내](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html)는 사용자 JDBC 드라이버 경로도 구분한다. 이 문서는 [기존 51계열 진입 원장](datagrip-provider-depth-recheck-135.md)을 여섯 소스 단계로 펼친 [기계 판독 표](datagrip-provider-stages-139.json)다. **새 공식 요구사항 분모는 0건**이다. 기존 공급자 연결 수락은 **0/357**이며 원본 DataGrip이나 Rocketbrain 0.138 설치본을 이번에 조작하지 않았다.

| 공급자 | 설정 진입·드라이버·Test/Apply | 탐색기·SQL | 결과 편집 |
| --- | --- | --- | --- |
| MySQL, MariaDB | 중앙 설정, 포함된 `mysql2`, 제한된 Test/Apply | 저장된 소스·스키마·객체, 관리 SQL 세션 | 지원 테이블의 검토·제출·커밋 경로 |
| PostgreSQL | 중앙 설정, 승인한 로컬 pgJDBC JAR, 제한된 Test/Apply | 선택한 스키마 카탈로그와 읽기 질의 | 조건에 맞는 단일 셀만 별도 검토 |
| SQLite | 중앙 설정, 로컬 파일과 포함된 SQLite WASM, 제한된 Test/Apply | 파일 스냅샷 객체와 읽기 질의 | 조건에 맞는 단일 셀만 별도 검토 |
| Microsoft SQL Server, Oracle | 중앙 설정, 승인한 로컬 JDBC JAR, 제한된 Test/Apply | 제한된 객체와 단일 읽기 SELECT | 읽기 전용 결과; 셀 제출 없음 |
| DuckDB | 중앙 설정, 선택한 로컬 CLI, 제한된 Test/Apply | 파일·일회성 메모리·제한된 로컬 URL 방식, 읽기 SELECT | 읽기 전용 결과 |
| H2, HSQLDB, Apache Derby, CockroachDB, Firebird | 중앙 설정, 승인한 로컬 JDBC JAR, 제한된 Test/Apply | 공급자별 제한된 객체와 읽기 SELECT | 읽기 전용 결과 |
| MongoDB | 별도 설정과 Node MongoDB 드라이버; 중앙 창의 Test/Apply와 분리 | 데이터베이스·컬렉션 선택, JSON Find/Aggregation | 별도 문서 필드 편집 경로; SQL 결과 그리드 아님 |
| Databricks (Basic 예시) | 사용자 JAR·Class·URL의 **범용 JDBC 진입** | 사용자 드라이버가 실제 동작할 때만 범용 카탈로그·읽기 질의 가능 | Databricks 전용 그리드 편집 계약 없음 |
| Microsoft SQL Server LocalDB, Amazon Redshift (Complete 예시) | 공급자 이름은 목록에 있으나 **이름별 설정 어댑터 없음** | 이름별 탐색기·SQL 경로 확인 안 됨 | 이름별 편집 경로 없음 |

이번 조사 범위는 16계열 × 6단계 = **96개 소스 판정 셀**이다. `12개 중앙·1개 별도·21개 범용 JDBC 진입·17개 이름별 진입 없음`이라는 기존 51계열 분류는 그대로다. 중앙 경로가 있다고 원본 DataGrip과 필드, 오류, 취소, 재시작, 편집 결과가 같다고 보지 않는다. 범용 JDBC도 공급자별 인증·드라이버 다운로드·객체 모델·SQL 방언을 제공한다는 뜻이 아니다.

[0.101 소스 스냅샷](datagrip-provider-source-matrix-101.json)의 DuckDB 연결 설명은 당시 기본 파일 모드만 반영한다. [0.123 후속 변경](datagrip-duckdb-connection-modes-source-123.md)과 현재 `src/db/duckdb-dialog-adapter.js`에는 기본 파일, 조회마다 새로 시작하는 In-memory, 제한된 로컬 `jdbc:duckdb:` URL 선택이 있다. 이것은 지속 메모리 세션이나 임의 JDBC URL 지원이 아니다. JSON의 DuckDB 행은 **0.138 소스**를 따른다.

다음 관찰은 공개 표본으로 MySQL·MariaDB·PostgreSQL·SQLite의 추가 메뉴 → 드라이버 준비 → Test → Apply → 탐색기 → SQL → 셀 변경/제출을 각각 원본 DataGrip과 0.138 격리 설치본에서 같은 입력으로 대조한다. SQL Server·Oracle은 읽기 전용 결과까지, LocalDB는 이름별 설정 부재의 사용자가 보는 동작을 기록한다. Windows 잠금 해제 완료 통보 전에는 Craft Anything CLI 입력·화면 촬영을 하지 않는다.
