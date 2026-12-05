# Confirm Drop 실제 DB 검증 (2026-12-04)

[`confirm-drop-live.test.js`](../test/integration/confirm-drop-live.test.js)를 MariaDB와 Oracle MySQL의 새 일회용 서버에서 각각 실행했다. 두 서버 모두 기존에 고정된 런타임 캐시에서 시작했고, fixture starter가 새 데이터 디렉터리를 생성·소유했다. 테스트는 `ROCKETBRAIN_DB_DISPOSABLE=1`과 `ROCKETBRAIN_TEST_MYSQL_JSON`이 함께 있을 때만 실행된다. 로컬 `rocketbrain_fixture` 프로필만 허용한다.

| 서버 | 결과 | 확인한 동작 | 종료 확인 |
| --- | --- | --- | --- |
| MariaDB 11.4.8-MariaDB | 1/1 통과 | 다른 대상 SQL과 객체 종류 불일치 차단, 실행 직전 선택 변경 차단, 뷰·테이블 삭제 후 별도 연결에서 부재 확인 | 소유 fixture 디렉터리 제거 |
| Oracle MySQL 8.4.13 | 1/1 통과 | 같은 항목 모두 통과 | 소유 fixture 디렉터리 제거 |

정상 DROP과 거부된 DROP 모두 독립적인 MySQL 연결로 서버의 `information_schema.TABLES`를 다시 조회했다. 잘못된 대상 SQL은 기존 fixture 테이블까지 보존하는지 확인했다. 이 결과는 `MysqlService.dropCatalogObject`의 서버 실행 경로에 대한 검증이다. 원본 DataGrip 화면과 Rocketbrain 설치본에서 Confirm Drop을 클릭하는 흐름은 이 시험에 포함되지 않았다.
