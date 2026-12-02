# DataGrip 테이블 그리드 정렬·필터 진입점

2026-12-02 소스 범위. [공식 Sort data](https://www.jetbrains.com/help/datagrip/2026.3/tables-sort.html)는 테이블 열 헤더의 정렬 아이콘을 클릭해 서버 `ORDER BY`를 다시 실행하며, `Alt`를 누르고 클릭하면 다른 열 정렬을 유지한다고 설명한다. [공식 Filter data](https://www.jetbrains.com/help/datagrip/2026.3/tables-filter.html)는 테이블 셀의 `Filter by` 문맥 메뉴와 서버 필터를 설명한다. 두 서버 동작은 임의 질의 결과보다 데이터베이스 객체의 데이터에 적용된다.

Rocketbrain의 테이블 결과에 헤더 정렬 아이콘과 셀 메뉴의 **Filter by** 하위 선택을 추가했다. 헤더는 미정렬 → 오름차순 → 내림차순 → 미정렬 순으로 바뀐다. 일반 클릭은 기존 다른 열 정렬을 지우고 `Alt` 클릭은 유지한다. 셀 메뉴는 Equals·Does not equal, 텍스트의 Contains text, NULL의 Is NULL·Is not NULL을 제공한다. 모두 현재 카탈로그 열과 타입이 확인된 `browseTable` 요청을 사용한다. 서버 질의는 값 바인딩과 식별자 검증을 거친다.

로컬 편집 초안, SQL 검토, 진행 중 요청, 연결 재확인 필요, 불확정 트랜잭션 상태에서는 두 진입점을 비활성화한다. 바이너리·JSON·미지원 열의 비 NULL 셀과 8 KiB를 넘는 값은 빠른 필터에 넣지 않는다. 임의 쿼리 결과에는 서버 정렬·필터를 보이지 않는다.

`node --test test/results.test.js`의 Webview 및 호스트 통합 시험 35개가 통과했다. 헤더 클릭과 `Alt` 다중 정렬, 셀 값·NULL 필터, 편집 중 차단을 실제 브라우저 DOM에서 검증했다. 설치본 원본·Rocketbrain의 같은 위치 직접 클릭은 화면 잠금 상태로 아직 확인하지 못했다.

남은 차이: DataGrip의 `WHERE`/`ORDER BY` 직접 입력·이력, 헤더 로컬 필터, 여러 셀의 `Filter by` 옵션, `Sort via ORDER BY` 전환, 설정과 재시작 상태는 아직 연결하지 않았다.
