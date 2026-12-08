# DataGrip Subquery as CTE 소스 범위

2026-12-06. [DataGrip 2026.3 공식 Code refactoring 문서](https://www.jetbrains.com/help/datagrip/2026.3/refactoring-source-code.html)는 SQL 하위 쿼리의 `Refactor > Subquery as CTE`와 별도 `Extract Routine`을 설명한다. 이 소스 변경은 SQL 편집기의 우클릭 Refactor 하위 메뉴, 상단 Refactor 메뉴와 Refactor This에서 CTE 추출 명령을 선택할 수 있게 한다. 이름 입력을 취소하면 문서를 수정하지 않는다.

현재 변환은 한 문장의 최상위 `SELECT`에서 `FROM (SELECT …) alias` 또는 `JOIN (SELECT …) alias` 형태만 받아들인다. 선택한 괄호 쌍 또는 그 안의 커서가 한 후보를 가리켜야 한다. 생성한 CTE 이름은 64자 이내의 새 식별자여야 하며 기존 SQL 식별자와 겹치면 거절한다. 주석·문자열은 구문 경계로 잘못 읽지 않고, 여러 문장·불균형 괄호·미닫힌 주석/문자열·`WHERE … IN (SELECT …)`은 변환하지 않는다. 변경은 현재 편집기 버전·선택과 연결 상태가 그대로일 때 한 번의 편집으로 적용한다. 명령은 SQL을 실행하거나 데이터베이스 객체를 만들지 않는다.

순수 변환 시험 **4/4**, Workbench 메뉴 시험 **389/389**, 확장 빌드가 통과했다. 별도 소유 일회용 MariaDB **11.4.8**과 MySQL **8.4.13**에서 임시 테이블의 원본 쿼리와 변환 쿼리 결과가 각각 **1/1** 일치했다. 서버의 영구 객체는 바꾸지 않았다.

이는 공식 문서의 일반적인 모든 하위 쿼리 변형이나 `Extract Routine`을 구현한 것으로 세지 않는다. 원본 DataGrip의 팝업 위치·초점·이름 입력 방식과 Rocketbrain 설치본의 실제 메뉴 조작은 Windows 잠금 해제 통보 후 같은 입력으로 대조해야 한다. 해당 흐름의 원본·설치본 수락은 아직 0건이다.
