# P0 화면 소스 감사 보충: Home·Project New·Database Explorer

2026-12-06. 기존 [46개 P0 화면·322개 수락 관문](census-closure-status-151.md)의 원본·Rocketbrain 동일 입력 수락은 **0/322**로 유지한다. 이 문서는 0.148 격리 설치 후보 이후에 새로 연결한 소스 경로만 적는다.

| 화면 | 새 소스 경로 | 계속 열려 있는 범위 |
| --- | --- | --- |
| P0-SCREEN-001 Project | Java 소스·테스트 디렉터리의 New 목록에서 **Java Class**를 바로 선택하고 한 번의 이름 입력으로 클래스 또는 완전한 클래스명과 패키지를 만든다. [구현·시험](project-new-java-class-source-156.md) | 원본의 New 메뉴 위치·입력창·기본값·오류와 설치본 결과를 대조하지 않았다. |
| P0-SCREEN-014 Database Explorer | 선택한 저장 데이터 소스의 `Delete`를 기존 **Remove Data Source** 확인 경로에, 테이블·뷰의 `Delete`를 기존 Drop 경로에 분리했다. [구현·시험](datagrip-explorer-delete-source-156.md) ClickHouse는 별도 중앙 Test/Apply, 탐색기, 제한된 조회 경로를 연결하고 비트랜잭션 JDBC 작업자 시험을 통과했다. [ClickHouse 범위](datagrip-clickhouse-central-source-156.md) | 실제 키 입력·팝업·재시작 결과와 ClickHouse 서버 연결은 아직 확인하지 않았다. 공급자 51계열 전체 지원으로 세지 않으며 ClickHouse의 일부 테이블 종류는 탐색하지 않는다. |
| P0-SCREEN-044 Home/Recent Projects | 최근 프로젝트 우클릭의 **New Project Group**·**Move to Group**, 그룹의 전체 열기·이동·해제·최근 목록 제거, 그룹 저장·검색을 연결했다. [그룹 구현·시험](idea-home-recent-groups-source-156.md) Window 메뉴의 다음·이전 프로젝트 창과 선택 목록도 소스로 연결했다. [창 전환 범위](idea-window-switch-source-157.md) | Window 메뉴의 프로젝트별 직접 항목, 재시작 복원 정책, SVG 사용자 지정 프로젝트 아이콘, 원본·설치본의 실제 배치·결과 대조가 남았다. |

216행의 기존 분류와 P0 수락률은 소스 시험만으로 변경하지 않는다.
