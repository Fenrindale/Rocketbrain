# DataGrip 공급자 범위 감사 (0.43 작업 기준)

기준: 공개 `main`의 `1fd08980` 및 내장 확장 `0.196.0`. 이 문서는 [요구사항 원장](requirements-coverage-ledger-20261202.md), [51개 연결 계약](datagrip-provider-connection-contracts-20261203.json), 현재 공급자 카탈로그·어댑터·패키지 선언과 기존 설치본 기록을 대조한 **소스 감사**다. Windows 잠금 중이라 원본 또는 Rocketbrain 화면에 새 입력을 보내지 않았다.

## 서로 다른 네 숫자

| 숫자 | 정확한 의미 | 완료율로 읽을 수 없는 이유 |
| --- | --- | --- |
| 51 | 공식 문서의 DB 계열: Complete 29, Basic 22 | 제품의 연결 메뉴·어댑터·동작 수가 아니다. 원본 메뉴 관찰도 Complete 31행, Other 23행으로 계열 수와 다르다. |
| 29/51 | 전용 공급자 문서에서 상세 연결 유형을 조사한 계열 | 83개 연결 유형과 질문 415개는 문서 요구사항이며 설치본 통과가 아니다. Basic 22종의 상세 필드·인증은 미확정이다. |
| 138/204 | 공식 문서로 적용성을 확인한 연결·탐색·질의·그리드 칸 | DataGrip 문서의 범위다. Rocketbrain 코드 구현 또는 실제 서버 검증 수가 아니다. 나머지 66칸은 미확정이다. |
| 0/357 | 공급자별 연결 7관문의 원본·Rocketbrain 동일 조건 완료 | 기존 MySQL 실서버 행 편집 성공도 전체 연결 계약을 끝내지 않았고 화면·입력 차이가 남아 있다. |

## Rocketbrain 단계별 판정

`소스`는 진입점과 제한된 처리 경로가 있음을 뜻한다. `설치본`은 기록에 적힌 버전과 조작만 뜻하며 0.43 동작을 보증하지 않는다.

| 계열 | 연결 | 탐색기 | 질의 | 결과·그리드 | 설치본 근거 |
| --- | --- | --- | --- | --- | --- |
| MySQL·MariaDB (2) | 중앙 창 초안·Test·Apply 소스 | 프로필→스키마→객체·열 트리 소스 | SQL 콘솔과 트랜잭션 소스 | 중앙 데이터 탭, 초안, 제출·커밋 소스 | 0.42 최종4 설치본에서 소유 MySQL 8.4.13·MariaDB 11.4.8의 F4·편집·커밋·별도 SELECT를 확인했다. 같은 MySQL 서버의 원본 비교에서는 편집 입력과 오른쪽 Files 배치가 달랐다. |
| PostgreSQL (1) | 중앙 창의 로컬 JAR 승인·제한적 Test·Apply 소스 | 승인 JDBC 프로필의 단일 스키마 카탈로그 소스 | 읽기 전용 JDBC 질의와 제한된 계획 소스 | 최대 500행 질의 표시; 별도 승인·제한된 일반 테이블 단일 셀 수정 소스 | 0.37 설치본의 창 진입·탭·Cancel만 확인했다. 실제 PostgreSQL 접속·그리드·0.43 화면은 검증되지 않았다. |
| SQLite (1) | 별도 로컬 파일 스냅샷 | 별도 Browse 선택 목록 | 읽기 전용 로컬 쿼리 | 결과 패널; 승인된 별도 런타임의 제한적 단일 셀 수정 | 현재 설치본의 동일 조건 원본 비교 기록 없음. |
| DuckDB (1) | 별도 CLI·로컬 파일 선택 | 별도 Browse 선택 목록 | 읽기 전용 쿼리 | Webview 표본; 셀 편집 경로 없음 | 현재 설치본의 동일 조건 원본 비교 기록 없음. |
| MongoDB (1) | 별도 서버·인증·TLS 흐름 | 데이터베이스·컬렉션 Quick Pick | 제한된 Find·Aggregation JSON | 문서 미리보기와 승인된 한 필드 수정; 관계형 그리드 아님 | 현재 설치본의 동일 조건 원본 비교 기록 없음. |
| 나머지 Complete 23·Basic 22 (45) | 공급자별 어댑터 없음 | 공급자별 경로 없음 | 공급자별 경로 없음 | 공급자별 경로 없음 | 연결 완료 근거 없음. |

이 판정의 직접 근거는 [`data-source-provider-catalog.js`](../src/db/data-source-provider-catalog.js), [`data-source-dialog-session.js`](../src/db/data-source-dialog-session.js), [`connection-profiles-vscode.js`](../src/db/connection-profiles-vscode.js), [`jdbc.js`](../src/db/jdbc.js), [`database-explorer-tree.js`](../src/db/database-explorer-tree.js), [`package.json`](../package.json), [기존 단계별 소스 대조](dbms-stage-support-source-20261203.md), [0.42 설치본 기록](desktop-0420-package-verification-20261203.md), [MySQL 원본·설치본 동일 서버 비교](datagrip-central-table-live-pair-20261203.md), [PostgreSQL 창 기록](postgresql-central-data-source-source-20261203.md)이다. 카탈로그의 `rocketbrainDialogStatus` 분포는 `unavailable:45`, `separate-flow:3`, `mysql-family-draft:2`, `jdbc-central:1`이다.

특히 `Other JDBC driver`는 사용자가 외부 JAR·클래스·URL을 승인한 뒤 일반 카탈로그와 읽기 전용 질의를 시도하는 제한 경로다. 이것으로 위 45개를 공급자별 연결·인증·SQL·그리드 지원으로 올릴 수 없다. `oracle-debug`의 프로시저 디버그 프로브도 Oracle 데이터 소스 경로가 아니다. 패키지에는 `mysql2`, `mongodb`, `sql.js`가 있지만 PostgreSQL용 일반 `pg`, Oracle용 `oracledb`, SQL Server용 `tedious`는 선언되지 않았다. 패키지 의존성의 부재만으로 모든 외부 JDBC 사용 가능성을 부정하지도 않는다.

## 다음 공급자 작업과 일회용 검증 조건

1. **MySQL·MariaDB:** 기존 소유 서버 스크립트 `scripts/integration-mysql.js`·`scripts/integration-db.js`가 버전 고정 ZIP과 임시 포트·폴더를 사용한다. 원본과 새 설치본에서 각 연결 유형의 진입→실패/성공 Test→Apply/Cancel→재시작→Explorer→콘솔→그리드 결과를 같은 fixture ID로 기록한다. 0.42의 그리드 성공을 0.43의 연결 7관문 통과로 승격하지 않는다.
2. **SQLite:** `test/sqlite-file.test.js`가 소유 로컬 파일 fixture를 만들며 서버 계정이 필요 없다. 별도 명령 흐름을 원본의 중앙 데이터 소스·파일 선택·Explorer·콘솔·결과 탭에 맞춰 연결한 뒤 파일 생성·취소·재시작·편집을 검증한다. 신규 계열의 화면 범위를 넓히기에 가장 낮은 외부 의존 조건이다.
3. **PostgreSQL:** `test/postgresql-grid.test.js`의 실서버 경로는 `ROCKETBRAIN_POSTGRES_TEST_BIN`, `ROCKETBRAIN_POSTGRES_TEST_JAR`, `ROCKETBRAIN_POSTGRES_JAVA_HOME`이 모두 있어야 실행된다. 현재 PATH에서 `postgres`, `initdb`, `java`는 발견되지 않았으므로 이 환경의 실서버 통과를 주장할 수 없다. 일회용 서버와 승인 JAR을 준비한 뒤 중앙 창·탐색·질의·그리드를 연결해서 검증한다.
4. **DuckDB·MongoDB:** 각각 공식 DuckDB CLI (`ROCKETBRAIN_DUCKDB_TEST_BIN`)와 `mongod` (`ROCKETBRAIN_MONGODB_TEST_BIN`)가 있어야 기존 실파일·호스트 fixture가 돈다. 현재 PATH에서는 두 실행 파일이 발견되지 않았다. 소유 fixture를 확보한 뒤 별도 흐름을 중앙 창·탐색기에 통합하고 결과 타입·편집 범위를 검수한다.
5. **Oracle·Microsoft SQL Server 및 다른 43계열:** 공급자별 연결 진입과 조건부 필드부터 독립 계약으로 설계한다. 메뉴 표시 또는 임의 JDBC 성공을 구현 완료로 세지 않는다. 일회용 서버·계정이 없는 공급자의 설치 검증 상태는 미확정으로 남긴다.

이번 감사에서는 설치본·원본 UI 입력, 외부 인증 사용, 신규 서버 시작을 수행하지 않았다. 로컬 명령 검색은 PATH의 존재 여부만 확인하므로 다른 설치 경로의 바이너리 부재를 뜻하지 않는다.
