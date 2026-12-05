# Desktop 0.111.0 소스 상태

2026-12-05. 내장 확장 0.262.0. 이번 범위는 실제 화면 수락과 소스·서버 시험을 구분한다.

| 대상 | 소스 경로와 확인 결과 | 남은 범위 |
| --- | --- | --- |
| DataGrip 검색 | Search Everywhere의 All 탭이 현재 연결된 MySQL/MariaDB 스키마의 객체 이름을 찾고, Database 탭이 객체 종류를 제한한다. 기존 확장의 명시적 달러 검색도 유지했다. [상세 근거](datagrip-search-code-popups-source-111.md) | 다른 스키마·공급자, 종류만 입력한 검색, Find 도구창 전달과 원본 팝업 화면 수락. |
| SQL 빠른 정의 | DataGrip SQL 편집기 Ctrl+Shift+I가 기존 정의 제공자를 통해 Code OSS Peek Definition을 연다. 응답이 늦은 동안 문서·커서가 바뀌면 결과를 버린다. [상세 근거](datagrip-search-code-popups-source-111.md) | 원본의 팝업 위치·구성·키 동작과 동일 입력 비교. |
| Gradle 첫 가져오기 | IntelliJ의 Gradle user home 입력을 첫 가져오기와 Build Tools 설정에 추가하고 JDT 설정·자식 환경에 전달한다. 새 창 열기가 명시적으로 취소되면 이전 설정과 대기 상태를 복원한다. [상세 근거](idea-gradle-user-home-import-source-111.md) | 프로젝트별 설정, wrapper task 정책, 자동 동기화와 실제 설치본의 가져오기 흐름. |
| DB 객체 생성 | 연결된 MySQL/MariaDB 탐색기 New에서 Database·Schema·View 중앙 대화상자를 열고, 선택 대상과 SQL을 검사한 뒤 서버에서 생성·재조회한다. [상세 근거](datagrip-create-objects-source-111.md) | 다른 DBMS의 옵션과 원본 대화상자·탐색기 위치·입력 수락. |

검색·가져오기까지 통합한 데스크톱 합성 시험은 305/305였다. 그 후 DB 생성의 소스 집중 시험 52 통과·1 조건부 건너뜀과 새 대화상자 시험 1/1, 확장 빌드가 통과했다. 격리 MySQL 8.4.13에서는 전체 생성 시험 2/2, MariaDB 11.4.8에서는 1/1이 통과했다. 각 실행은 데이터베이스·스키마·뷰 생성, 별도 연결 조회, 중복 생성 거부를 포함했다. 이 서버 시험은 원본 DataGrip UI 비교가 아니다.

공식 문서에서 추린 후보 175개와 216행 기능표의 기존 집계(구현 182·부분 16·미구현 6·호스트 제공 12)는 그대로다. 후보에 포함된 이번 세 객체 생성 항목도 원본·설치본 동일 입력 수락 전까지 확정 행으로 승격하지 않았다. 기존 선택 P0 화면 0/322, 공급자 0/357, 선택 키맵 0/400이다. 검색·SQL 정보 팝업의 [독립 화면 후보](datagrip-popup-screen-candidates-111.md)는 별도 0/14 관문이며 기존 분모에 합치지 않았다.

Ctrl+클릭의 전면 실패 원인은 아직 사용자 설치본에서 단계별 추적을 하지 못했다. Craft Anything CLI의 clean-room 대상·증거는 잠금 해제 완료 통보 전까지 0건으로 유지한다. 통보 후 공개 Java 표본의 Ctrl+호버·클릭·뒤로 이동과 Enterprise Clone→Trust→Import를 원본과 격리 설치본에서 같은 입력으로 비교한다.
