# Desktop 0.99.0 소스 상태

2026-12-05. 내장 확장 0.250.0 후보에서 IntelliJ Project 트리의 `.idea` 표시와 가져온 JDT classpath/modulepath의 로컬 외부 라이브러리 목록을 추가했다. Project Options 메뉴는 키보드로 상위·하위 항목을 이동하고 선택할 수 있다. 기존 Craft Anything CLI 기록은 원본 메뉴 위치와 View Mode 순서·화면 결과를 보여 주지만 원본의 방향키 동작은 직접 기록하지 않았다.

DataGrip 테이블을 열 때 첫 연결이 거부되어도 중앙 탭을 유지하고 오류를 표시한다. 같은 탭에서 다시 연결하면 그리드로 돌아간다. 소유 MySQL 8.4.13과 MariaDB 11.4.8에서 연결 거부 뒤 재시도, 행 읽기, 셀 편집, 제출·커밋을 각각 확인했다. 최초 실패 후 Retry 버튼의 원본 위치·라벨은 미관찰 상태다.

Ctrl+클릭 설치본 검사 도구는 Gradle 경고 때문에 전체 Java 상태가 `ready: false`여도, 엔진 실행과 대상 선언 조회가 확인되면 실제 클릭 시험을 진행하게 수정했다. 앱의 선언 이동 동작 자체를 고친 변경은 아니며 사용자 보고 실패의 원인은 확정하지 않았다.

등록된 Desktop 0.59.0·내장 확장 0.210.0은 이후 추가된 Java 전용 Ctrl+클릭 제스처 패치와 초기 진단 경로를 포함하지 않는다. 등록본 설정의 Java 사용 값은 켜져 있고 관리형 JDK/JDT LS 폴더는 있으나, 남은 로그는 오래되어 사용자가 보고한 클릭 시점의 엔진 상태를 증명하지 않는다. 잠금 해제 후 실제 실행 파일·Java 파일·언어 엔진·정의 요청·마우스 결과를 한 세션에서 확인한다.

관련 근거: [Project 화면 대조](idea-project-frame-source-audit-20261205.md), [Project Options 키보드](idea-view-options-keyboard-099-source.md), [테이블 연결 실패](datagrip-connection-failure-central-tab-099.md), [Ctrl+클릭 시험 조건](java-ctrl-click-probe-readiness-099-source.md). 이 주기의 원본·설치본 같은 입력 수락은 아직 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. Windows 등록 설치는 0.59.0이며 이 후보는 격리 설치용이다.

전수조사 원장의 범위도 구분한다. IntelliJ 공식 1,244쪽의 분류·해시는 있지만 [129쪽의 절차 본문 심층 확인](idea-provisional-depth-triage-099.md)이 남아 있다. 그중 우선 10쪽의 기존 기능 ID 후보와 캐시 해시를 대조했다. DataGrip UI Reference의 [141쪽·표 첫 열 1,462행](datagrip-ui-reference-row-index-20261205.md)에는 모두 추적 ID를 붙였지만, 행별 원본 동작 수락은 아니다. 이번에 [Data Editor and Viewer 34행](datagrip-data-editor-viewer-control-requirements-20261205.md), [Appearance·Editor Tabs 44행](datagrip-appearance-tabs-control-requirements-20261205.md), [Keymap·Menus and Toolbars 19행](datagrip-keymap-menu-control-requirements-20261205.md), 합계 **97행·679개 후보 관문**을 상세 분리했다. 나머지 **1,365행은 미분류**다. 모두 미검증이며 정식 322 화면 관문에 합산하지 않는다. [공급자 깊이 감사](datagrip-provider-depth-audit-099.md) 역시 51계열의 이름과 실제 연결 경로를 구분한다.

전체 오프라인 시험은 **3,755개 중 3,438개 통과·317개 환경 조건 건너뜀·실패 0개**다. 확장 빌드와 41개 파일 VSIX 내용·CRC 검사, [Windows 격리 설치 후보](desktop-0990-package-candidate-20261205.md)의 설치 파일·설치본 해시 검사도 통과했다. 공개 코드·패키지 커밋 `2797f7d7`의 GitHub Actions 8개가 모두 통과했다. 원본 제품과 설치본에 새 GUI 입력은 보내지 않았다.
