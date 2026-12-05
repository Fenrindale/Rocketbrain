# Desktop 0.102.0 소스 상태

2026-12-05. 내장 확장 0.253.0 후보. 이 문서는 통합된 소스와 소유한 시험 자료의 결과를 기록한다. 원본 IntelliJ IDEA·DataGrip과 Rocketbrain 설치본을 같은 입력으로 비교한 결과는 아니다.

| 범위 | 이번에 연결하거나 확인한 경로 | 남은 수락 조건 |
| --- | --- | --- |
| IntelliJ Run Anything | 작업 경로 선택, 현재 파일의 Alt 실행 경로, 이름 붙인 `.http`·`.rest` 요청 선택과 환경 선택을 소스에 연결했다. 선택 뒤 문서가 바뀌면 전송 전 거부한다. [작업 경로](idea-run-anything-source-102.md) · [HTTP 요청](idea-run-anything-named-http-source-102.md) | 원본 팝업의 위치·제안·최근 프로젝트·Space/Shift 입력과 설치본의 같은 결과를 확인한다. `P0-SCREEN-035`는 열린 상태다. |
| IntelliJ Find/Replace in Files | Java 모드 메뉴와 `Ctrl+Shift+F/R`에서 대화창을 열고, 파일 검색 설정을 따르는 미리보기·마스크·Search View 인계를 소스에 연결했다. [범위](idea-find-replace-files-source-102.md) | 원본 화면·설치본 키 입력과 팝업·선택·치환 결과를 비교한다. 전용 범위 선택·이력·대화창 안 치환 등은 남아 있다. `P0-SCREEN-036`의 같은 입력 수락은 0/7이다. |
| DataGrip Editor Tabs | `Window > Editor Tabs > Configure Editor Tabs…`와 탭 우클릭에서 설정으로 진입한다. 탭 위치 Top/None의 제한된 저장 경로를 소스에 연결했다. [44행 요구 후보](datagrip-appearance-tabs-control-requirements-20261205.md) | 다른 탭 위치와 None의 편집기 열기 정책, 원본 설정의 실제 조작·저장·재시작 결과를 비교한다. |
| Enterprise 가져오기 | 기존 작업 사본의 Clone 후 Java Open 인계를 시험했고, 별도 실서버 복제에서 Windows 게시 단계의 일시 잠금 실패를 재현·수정했다. 수정본 백엔드의 얕은 복제는 Java 파일 5,015개를 가져왔다. 해당 복제본의 실제 Gradle/JDT는 프로젝트 15개·소스 루트 44개를 보고했고 메서드 선언 1건을 해석했다. [인계](enterprise-existing-checkout-handoff-102-source.md) · [실측](enterprise-ghe-live-backend-102.md) | 가져오기 첫 결과는 `review-required`였고 전체 모델 완전성은 확인되지 않았다. 사용자의 설치본 실패 원인과 원본/설치본 Clone·Open·Trust·Ctrl+클릭 연속 화면 흐름도 재현한다. |
| DataGrip CockroachDB | 중앙 데이터 소스의 추가·시험·적용, 탐색기와 읽기 전용 SQL 결과를 소유 루프백 CockroachDB 서버에서 확인했다. 저장된 연결의 동시 열기·닫기 소유를 직렬화했다. 현재 중앙 경로는 11/51계열, 별도 경로 1/51계열이다. [범위](datagrip-cockroach-102.md) | URL only·pgpass·다중 스키마·쓰기·그리드, 실제 TLS 연결과 원본/설치본의 같은 입력을 확인한다. 공급자 전용 경로가 없는 계열은 39개다. |
| Java Ctrl+클릭 | 등록 설치본 0.59.0과 현행 후보의 제스처·설정·로그·보존된 CLI 기록을 읽기 전용으로 조사했다. [조사](java-ctrl-click-user-profile-102-audit.md) | 사용자가 보고한 모든 클릭 실패는 재현·원인 확인·수정 전이다. 해당 설치 창과 Java 파일에서 실제 Ctrl+호버·클릭을 검사한다. |

전체 오프라인 기준 시험은 **3,784개 중 3,467개 통과·317개 건너뜀·실패 0개**였다. 이 결과는 Find/Replace·HTTP·CockroachDB·Enterprise 게시 보정 이전의 기준이다. Find/Replace와 HTTP 보정 뒤 통합 집중 시험 **307/307**, Enterprise 게시 보정 뒤 Git Clone·Desktop Workbench 시험 **333/333**과 실제 Enterprise Gradle/JDT 헤드리스 시험 **1/1**이 통과했다. CockroachDB는 보정 전 소유한 실제 루프백 서버 통합 시험 **3/3**, 보정 뒤 공급자 소스 시험 **5 통과·1 건너뜀**과 별도 명령 연결 시험 **1/1**을 통과했다. 건너뛴 항목은 정리된 실서버 fixture가 필요한 시험이다.

기존 216행 기능표의 집계는 **구현 182·부분 16·미구현 6·호스트 제공 12**다. 이 목록은 제품 전체 기능이나 동등성 진행률이 아니다. 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. Windows 등록 설치본은 0.59.0이다. 잠금 해제 통보 전 원본 앱과 Rocketbrain 설치본에 새 입력을 보내지 않았다.
