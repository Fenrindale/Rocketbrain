# Extract Routine 공급자 범위 점검

기준: Rocketbrain 0.152 통합 소스와 2026-12-06에 확인한 공개 문서. 원본 DataGrip 2026.3 화면과 Rocketbrain 설치본은 이번 점검에서 조작하지 않았다.

## 원본 동작과 DBMS 범위

- [DataGrip 2026.3 도움말](https://www.jetbrains.com/help/datagrip/refactoring-source-code.html)은 쿼리 선택 → `Refactor | Extract Routine` 또는 `Ctrl+Alt+M` → `Name`과 `Parameters` 선택을 설명한다. 이 문서에는 DBMS별 제공 여부와 취소·실패 결과가 없다.
- [JetBrains DataGrip 2021.3 릴리스 글](https://blog.jetbrains.com/ru/datagrip/2021/11/25/datagrip-2021-3-aggregates-database-in-vcs-introspection-levels-in-oracle/)은 이 기능을 **테이블 함수 추출**로 소개하고 지원 대상으로 Db2, SQL Server, PostgreSQL, Greenplum, Snowflake를 명시한다. 이 목록은 2021.3 당시 근거다. 2026.3에서 동일한 범위인지 원본 앱 관찰 전에는 확정할 수 없다.
- [MySQL 8.4 저장 루틴 문서](https://dev.mysql.com/doc/refman/8.4/en/create-procedure.html)와 [MariaDB 저장 함수 제한 문서](https://mariadb.com/docs/server/server-usage/stored-routines/stored-functions/stored-function-limitations)는 저장 함수가 결과 집합을 반환할 수 없다고 명시한다. MySQL/MariaDB의 `CREATE PROCEDURE` + `CALL`은 `SELECT ... FROM table_function(...)`을 대체할 수 없으므로 같은 메뉴 이름으로 연결하지 않는다.
- [PostgreSQL 문서](https://www.postgresql.org/docs/current/sql-createfunction.html)는 `RETURNS TABLE (...)`을 지원한다. 서버 문법은 가능하지만 Rocketbrain의 현재 PostgreSQL 경로는 아래 이유로 실행 가능한 추출 경로가 아니다.

## Rocketbrain 소스 상태

| 영역 | 확인 결과 |
| --- | --- |
| SQL 리팩터링 명령 | [`sql-refactoring-vscode.js`](../src/db/sql-refactoring-vscode.js)에 Refactor This, Change Signature, Introduce Variable/Parameter, 제한된 Subquery as CTE가 등록된다. 기존 `sql-routine-refactoring.js`의 “extraction”은 이미 정의된 루틴의 식을 변수·매개변수로 빼는 기능이다. 선택한 `SELECT`를 새 테이블 함수로 만들지 않는다. |
| 키 입력 | [`keyboard-defaults.cjs`](../desktop/keyboard-defaults.cjs)의 `Ctrl+Alt+M`은 Java Extract Method에만 연결되어 있다. SQL 편집기에는 Extract Routine 명령·키가 없다. |
| PostgreSQL 편집·실행 | [`jdbc-vscode.js`](../src/db/jdbc-vscode.js)는 `rocketbrain-jdbc` 편집기를 사용하지만 SQL 리팩터링은 `sql` 언어 편집기에만 등록된다. [`postgresql-jdbc.js`](../src/db/postgresql-jdbc.js)는 일반 쿼리를 읽기 전용으로 제한하고 `CREATE`를 거부한다. 따라서 함수 생성 SQL과 치환된 호출을 이 경로에서 검증·실행할 수 없다. |
| CTE 추출 | [`sql-subquery-cte.js`](../src/db/sql-subquery-cte.js)가 최상위 `SELECT`의 제한된 파생 테이블을 CTE로 바꾸며 별도 메뉴에 연결된다. 이는 테이블 함수 추출과 다른 기능이고 원본·설치본 대조는 남아 있다. |

## 수용 기준과 다음 관찰

1. DataGrip 2026.3에서 PostgreSQL, MySQL, MariaDB 데이터 소스 각각에 같은 쿼리를 열고 선택 영역의 컨텍스트 메뉴, `Ctrl+Alt+M`, `Name`·`Parameters` 화면, 미리보기와 취소·오류 결과를 기록한다. 2021.3의 공급자 목록을 현재 앱 동작으로 승격하지 않는다.
2. PostgreSQL에서 제공되는 것이 확인되면, 선택 범위와 연결/스키마의 식별을 유지하고 결과 열 이름·타입 및 선택한 매개변수 타입을 검증한 뒤, 함수 정의와 호출 교체를 함께 미리보기한다. `RETURNS TABLE` 함수와 호출은 일회용 PostgreSQL 서버에서 실제 실행 결과로 비교한다. 권한·이름 충돌·불명확한 타입·연결 변경은 적용 전에 중단한다.
3. 원본 앱과 Rocketbrain **설치본**에서 동일 입력, 같은 진입 위치와 화면 흐름, 취소·실패·성공 결과를 나란히 확인한 뒤에만 이 항목을 완료로 바꾼다. MySQL/MariaDB에는 원본의 지원 여부가 확인되기 전까지 테이블 함수 메뉴를 추가하지 않는다.

이번 변경은 요구사항과 구현 격차 기록이다. 원본 화면 관찰, 설치본 키 입력, 실제 서버 실행 검증은 수행하지 않았다.
