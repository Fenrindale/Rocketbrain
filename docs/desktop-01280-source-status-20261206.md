# Desktop 0.128.0 소스 상태

2026-12-06. 내장 확장 0.279.0. 원본 IntelliJ IDEA·DataGrip 2026.3의 공개 화면 계약과 기존 관찰 원장에 따라 네 개의 제한된 흐름을 소스에 연결했다. 이번 변경은 Windows 잠금 상태에서 작성·시험했으므로 원본 앱이나 Rocketbrain 설치본의 화면 입력을 수락한 기록이 아니다.

| 흐름 | 이번 소스 연결 | 남은 확인·구현 범위 |
| --- | --- | --- |
| DataGrip 질의 결과 | Database Output의 선택 결과를 `Open in Editor Tab`으로 중앙 탭에 옮긴다. 결과 한 개의 편집 소유권을 탭으로 이전하고, 탭을 닫으면 Output으로 돌려 초안 복구 경로를 제공한다. | 원본의 버튼·상황 메뉴 위치, 실제 탭 포커스·닫기·세션, 원본/설치본 같은 입력. [상세](datagrip-output-editor-tab-gap-130.md) |
| 데이터 소스 추가 | 공식 Basic 계열 중 Firebird를 제외한 21계열 메뉴를 사용자가 승인한 로컬 JDBC JAR·Class·URL·Test/Apply 흐름으로 연다. 저장 프로필은 `custom-jdbc`이며 범용 탐색기와 읽기 콘솔을 사용한다. | 21계열 각각의 드라이버·인증·SQL·쓰기·공급자 전용 지원과 연결 성공. 중앙 전용 경로 12계열, 별도 MongoDB 1계열, 전용 경로가 없는 Complete 17계열은 그대로 구분한다. [공급자 감사](datagrip-provider-source-audit-115.md) |
| Project Appearance | `Members`는 Java/Kotlin 심볼의 클래스·필드·메서드를 트리 노드로 보여주고 선택 위치로 연다. `Library Contents`는 가져온 로컬 JAR/ZIP·클래스 디렉터리의 메타데이터 노드를 펼친다. `Abbreviate Qualified Names`는 Flatten Packages에서 중복을 피하며 이름을 줄인다. | 언어 엔진 준비 전 심볼, JAR 클래스 열기·SDK 노드, Visibility Icons·Scratches and Consoles·Flatten Modules·File Nesting·Customize Tree Views. [깊이 조사](project-view-appearance-depth-source-130.md) |
| 도구창 바 | 측면 바 우클릭의 `Show Tool Window Names`를 헤더·측면 바에 연결해 저장한다. 숨긴 바는 Alt 두 번 누르고 유지하는 동안만 보이며 Alt 해제·포커스 상실·모드 변경 시 돌아간다. | 실제 Windows Alt 입력·바 위치·팝업 계층·재시작의 원본/설치본 비교. [View 옵션 조사](view-options-flow-gap-128.md) |

결과 탭 **49/49**, Project·공급자 관련 **62/62**, Workbench **336/336**으로 통합 집중 시험 **447/447**이 통과했다. 이 수치는 헤드리스 소스·모의 Workbench 검증이다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**, Data Editor 후보 **0/238**로 유지한다. 216행 기능표의 기존 분류도 **구현 182·부분 16·미구현 6·호스트 제공 12**로 유지하며, 제품 동등성 점수가 아니다. 이번 후보의 실제 MySQL/MariaDB 서버 입력 검사는 수행하지 않았다.

Windows 잠금 해제 **완료 통지 후** [0.128 동일 입력 계획](ui-paired-next-input-plan-128.md)에 따라 Craft Anything CLI로 원본과 격리 설치 후보를 각각 조작·기록한다. 화면 위치, 활성 조건, 팝업, 취소·오류·성공, 재열기/재시작을 같은 입력으로 확인한 관문만 수락한다.

VSIX 41개 파일과 [0.128 격리 설치 후보](desktop-01280-package-candidate-20261206.md)의 설치 파일·내장 번들 해시가 일치했다. 등록 앱 0.59.0은 그대로다. 격리 설치는 화면 입력 수락을 뜻하지 않는다.
