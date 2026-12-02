# DataGrip 결과 그리드 필터·정렬 바 소스 점검

작성일: 2026-12-03. 원본 제품의 설치본 화면을 이번 회차에 직접 누른 기록은 없다. 아래 원본 동작은 [DataGrip 데이터 탐색](https://www.jetbrains.com/help/datagrip/explore-data-in-data-editor.html), [필터](https://www.jetbrains.com/help/datagrip/tables-filter.html), [정렬](https://www.jetbrains.com/help/datagrip/tables-sort.html), [Data Editor 설정](https://www.jetbrains.com/help/datagrip/settings-tools-database-data-views.html) 설명을 근거로 한다.

## 원본의 검수 대상

- 테이블 데이터 편집기의 툴바 아래 `WHERE`와 `ORDER BY` 입력, Enter 적용 및 각 입력의 최근 조건 선택.
- 셀 `Filter by`는 새 서버 `SELECT`를 실행한다. SQL 실행 기록은 Database Output에서 확인한다.
- `Sort via ORDER BY`가 켜져 있으면 헤더 정렬이 서버에서 실행되고, 꺼져 있으면 이미 읽은 행만 로컬에서 정렬한다. 열의 Local Filter는 읽은 행에만 적용된다.
- 일반 SQL 실행 결과에는 서버 테이블 필터가 없다.

## 이번 소스 연결

- `src/ui/results.js`에 테이블 미리보기 전용 `WHERE`·`ORDER BY` 바, Enter·적용 버튼, 최근 조건 목록 및 `Sort via ORDER BY` 전환을 연결했다. 조건 이력은 테이블별로 최대 20개, 저장 테이블 최대 50개로 제한한다.
- 바의 서버 조건은 카탈로그에 있는 열과 구조화 필터·정렬 요청으로 변환한다. `src/db/grid.js`가 값 바인딩과 열 검증을 수행하며, 웹뷰 문자열을 SQL에 직접 접합하지 않는다.
- 로컬 정렬은 현재 읽은 행만 정렬하고 서버 요청을 보내지 않는다. Local Filter의 변경은 편집 대기 중에도 가능하며, 편집·추가·삭제 대기 행은 필터에 가려지지 않는다. 서버 재조회는 대기 편집과 진행 중인 트랜잭션이 있으면 계속 차단한다.
- 서버 테이블 재조회가 성공하면 생성된 SQL을 `Database Output`에 새 항목으로 기록한다. 기존 실행 항목은 보존한다.

## 제한과 검증 상태

- `WHERE` 바는 카탈로그 열에 대한 단순 비교, `IS NULL`, `IS NOT NULL`, 양끝 `%`를 쓰는 단순 `LIKE`, `AND` 연결까지만 변환한다. 괄호·`OR`·함수·임의 SQL 표현식은 기존 `Sort and Filter` 편집기의 지원 범위와 별개이며 이 바에서는 거부한다. `ORDER BY` 바는 최대 8개 열의 `ASC`·`DESC`만 지원한다. 원본의 임의 SQL 조건 편집과 동등하다고 판정하지 않는다.
- 조건 이력의 크기 설정 UI와 원본의 정확한 팝업 배치, 정렬 콜레이션 동등성은 검증되지 않았다.
- `node --test --test-reporter=dot test/results.test.js test/grid-browse.test.js`에서 Webview 입력→구조화 요청→파라미터 바인딩, 악의적 SQL 거부, 이력 재선택, 로컬 정렬의 서버 요청 부재, 편집 행의 원래 ID 보존 및 Database Output 기록 경로를 확인한다. 원본·Rocketbrain 설치본의 동일 조건 클릭 비교는 0건이다.
