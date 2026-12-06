# Desktop 0.146.0 소스 상태

2026-12-06. 내장 확장 0.296.0. 이번 절편은 Java 선언 이동 진단, Project New Module, Editor Tabs 하단 배치를 다룬다.

- Java Ctrl+클릭의 호버·마우스·제스처·정의 요청·결과·편집기 열기 단계를 고정된 이름과 시각으로 최대 64건만 메모리에 기록한다. `Help: Show Java Navigation Diagnostics`를 실행하면 Java 출력창에 기록을 표시하고 비운다. 경로·심볼·문서 내용은 기록하지 않는다. 등록된 0.59.0 설치본에는 Java 전용 Ctrl 제스처 패치가 없고, 0.145 격리본에는 있다. [정적 조사와 동일 입력 계획](java-navigation-paired-input-145.md)에서 구분한 실제 실패 위치는 아직 확인하지 못했다.
- Project 루트의 `Alt+Insert`와 우클릭 New에 Module을 연결했다. 정적 Maven aggregator 또는 Gradle root의 기존 모델을 검토하고, 변경 미리보기와 실행 동의 후 자식 모듈과 부모 선언을 적용한다. 변경 경합을 다시 확인하고 Java 재동기화가 새 모듈을 보고하는지 확인한다. [백엔드와 제한](new-module-backend-146.md)에 적은 대로 현재 입력창·확인창은 원본 단계별 New Module 마법사가 아니다.
- Editor Tabs의 Top/Bottom/None을 Settings에 연결했다. Bottom은 Code OSS 편집기 그룹의 제목 위치와 편집기 좌표를 조정한다. [탭 위치 차이](editor-tabs-core-layout-gap-145.md)의 Left/Right, Breadcrumbs 위치, 원본 기본값은 남아 있다.

통합 집중 시험 **59/59**, Workbench 화면 모델과 집중 시험 **385/385**, 확장 빌드와 VSIX 41파일 검사가 통과했다. 대형 Enterprise 실원격 Clone·JDT 헤드리스 결과는 [0.145 범위](enterprise-live-clone-import-headless-145.md)에서 보존하며 이번 변경의 원본·설치본 화면 결과로 다시 계산하지 않는다.

원본 IntelliJ·DataGrip과 최신 Rocketbrain 설치본의 동일 입력 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. Windows 잠금 해제 완료 통지 뒤 원본 New Module 마법사·Editor Tabs의 위치와 저장 흐름·Ctrl+클릭을 Craft Anything CLI로 관찰하고 격리 설치본에서 같은 입력으로 대조한다.
