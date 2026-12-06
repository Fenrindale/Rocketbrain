# Desktop 0.112.0 소스 상태

2026-12-05. 내장 확장 0.263.0. 이번 기록은 소스·소유 백엔드 결과와 원본·설치본 화면 수락을 구분한다. 뒤이어 만든 [격리 설치 후보](desktop-01120-package-candidate-20261205.md)의 파일 해시 검사는 별도 기록했다.

| 대상 | 이번에 확인한 범위 | 남은 범위 |
| --- | --- | --- |
| DataGrip Database 종류 검색 | Database 탭의 `/tables`, `/tables film` 등 복수형 종류 명령이 현재 연결된 MySQL/MariaDB 스키마의 제한된 객체 이름 목록을 조회한다. 별도 메타데이터 연결로 소유 [MySQL 8.4.13·MariaDB 11.4.8 시험](datagrip-kind-query-live-112.md)이 각각 통과했다. [소스 계약](datagrip-kind-query-source-111.md) | 다른 공급자·스키마, 선택 데이터 소스 범위, 원본 Search Everywhere 팝업의 위치·행·Filter·입력 결과. |
| DataGrip Execute Routine | 탐색기 함수의 Run Function이 검토 대화상자로 들어간다. 지원되는 스칼라 함수는 정의 재확인, 입력 바인딩, 읽기 전용 트랜잭션, 롤백, 결과 그리드 경로를 사용한다. 소유 MySQL·MariaDB에서 함수 결과와 변경된 정의 거부가 각각 통과했다. [범위와 시험](execute-routine-source-candidate-112.md) | 임의 반환·입력 타입, 쓰기 함수, `Run from` 대상 선택, 원본 대화상자와 설치본 같은 입력 비교. |
| Enterprise Java 탐색 | 허가된 기존 Enterprise 사본의 source-only Gradle shadow에서 실제 JDT LS가 검토한 소스 루트 16개를 반환했고, 40개 한정 호출 중 한 건의 같은 루트 메서드 정의를 첫 요청에 반환했다. 원본 작업 사본 Git 상태는 유지됐다. [실제 JDT 기록](enterprise-jdt-current-source-112.md) | 전체 Gradle 모델·모듈 간 정의, 서버 재복제, 사용자 설치본 Ctrl+클릭 제스처와 원본 IntelliJ 비교. |
| Java 완성 팝업 | 일반 JDT 결과에만 표식을 붙여 Enter는 커서 앞 삽입, Tab은 오른쪽 식별자 치환 범위를 선택한다. 기존 확장 후보·다른 Java 제공자·SQL은 별도 경로를 유지한다. 고정 Code OSS 소스·번들 패치와 46개 집중 시험이 통과했다. [근거](java-jdt-completion-popup-source-proof-0112.md) | 원본·설치본의 실제 팝업 위치·초점·선택·Escape·Undo·Ctrl+Q 문서와 Enter/Tab 결과. |

확장 빌드와 관련 소스 시험 75 통과·조건부 2 건너뜀·실패 0건, 별도 통합 데스크톱 시험 307/307이 통과했다. 종류 검색의 소유 DB 두 실행, 스칼라 함수의 소유 DB 두 실행, Enterprise 실제 JDT 1회는 각각 위 문서에 결과를 남겼다. 서버 응답은 화면 동등성 근거로 계산하지 않는다. Windows 잠금 해제 완료 통지가 없어서 Craft Anything CLI의 원본 입력 관찰과 설치본 같은 입력 검사는 수행하지 않았다.

전체 오프라인 시험을 동시 실행했을 때 중앙 데이터 소스 대화상자 MySQL 하위 시험이 120초 제한에 걸렸다. 같은 시험을 분리해 실행한 결과 MySQL·MariaDB 및 상위 시험 3/3이 통과했다. 동시 실행의 제한 시간 초과는 전체 시험 통과로 계산하지 않는다.

기존 216행의 상태(구현 182·부분 16·미구현 6·호스트 제공 12), 공식 후보 175개(기존 같은 흐름 69·중복 1·세부 계약 제안 105), 기존 선택 P0 화면 0/322, 공급자 0/357, 선택 키맵 0/400을 유지한다. Search Everywhere·Code Info 보조 팝업의 제안 0/14 관문은 별도이며 기존 322 분모에 합치지 않는다. 이번 기능은 원본·설치본 동일 입력을 수락하기 전까지 완성으로 승격하지 않는다.
