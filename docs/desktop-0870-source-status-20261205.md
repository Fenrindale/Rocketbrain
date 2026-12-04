# Desktop 0.87.0 소스 상태

2026-12-05. 내장 확장은 0.238.0이다. 이번 변경은 [Project Edit Scopes](idea-edit-scopes-source-091.md)와 [DataGrip Output and Results 설정](datagrip-output-results-settings-source-091.md)을 사용자가 실제로 누르는 화면에 연결했다.

Project Options의 관찰된 상단 11행은 이제 모두 소스 메뉴에 있다. 새 Edit Scopes는 이름 있는 범위를 추가·편집·삭제하고, 포함·제외 경로를 저장·취소하며, Project 보기 선택과 트리 필터에 반영한다. 허용 문법은 작업공간 상대 `file:` 경로의 제한된 부분집합이다. IntelliJ의 전체 scope 언어, 공유 `.idea/scopes`, 원본 대화상자의 배치와 같은 입력 결과는 미검증이다.

DataGrip 모드 Settings에는 `Database > Query Execution > Output and Results` 페이지와 **Show timestamp for query output**을 넣었다. 공식 기본값대로 타임스탬프는 숨겨지며 Apply·Cancel·재열기와 이미 열린 Output 로그 갱신이 연결된다. 공식 설정 9항목 중 이번에 동작하는 것은 이 1항목이다. Editor/Services/Database Output 결과 위치와 자동 열림을 포함한 8항목은 남아 있다.

Project·Workbench·Database Output의 통합 소스 시험은 **310/310 통과**했다. [0.87 격리 설치 후보](desktop-0870-package-candidate-20261205.md)의 Workbench·내장 확장 해시가 영수증 및 빌드와 일치한다. [216행 기능표 근거 감사](feature-evidence-audit-092.md)는 공개 근거 파일 누락 0건, `구현`과 `delivery: none`이 함께 적힌 36행, 직접 소스 또는 테스트 파일 미인용 각 19행을 드러냈다. 파일 경로의 존재와 과거 설치본 상태를 현재 원본 제품 동등성으로 계산하지 않는다. 기능표의 197·7·12 상태 수는 이 감사만으로 일괄 변경하지 않았다.

Windows 잠금 해제 알림 전 원본 IntelliJ·DataGrip과 Rocketbrain 설치본에 새 입력을 넣지 않았다. 선택 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**의 동일 조건 수락은 그대로다.
