# Desktop 0.156.1 설치 후보 점검

2026-12-07. Code OSS 고정 아카이브와 내장 확장 0.305.9에서 데스크톱 0.156.1을 만들고 새 폴더에 격리 설치했다. 설치 파일 SHA-256은 `e0262ce3e203fd08825558bed87d988390fee7a35a99643a9d8f054328ed606e`, VSIX는 `c5f5d9fe17a50b0de43e302c76ee773bce256fce3f59aacded74e6c23390f751`, 설치된 Workbench는 `9471473132d53763f7356f4777ad45d45ebc7f26a52850c7baf4b5f61cd59a27`이다. 설치 파일·Workbench·내장 확장 매니페스트를 패키지 영수증과 대조했다. VSIX 41개 파일과 CRC 검사가 통과했다.

## 이번에 설치본에서 확인한 범위

- 공개 Java 샘플의 `App.java`와 `Greeter.java`를 열고 실제 `Ctrl+Shift+E`를 누르자 `Recent Locations (2)`가 중앙에 열렸다. 두 파일의 5줄 미리보기가 표시됐고 `↑`·`Enter`로 `App.java`가 열렸다. `Show edited only`는 편집이 없는 상태에서 목록을 0개로 줄이고 해제하면 2개로 복원했다. 이전 0.156.0 설치본의 0개 오류를 재현한 뒤 수정한 결과다.
- 같은 공개 샘플에서 Eclipse 메타데이터를 검토·백업하고 Maven 프로젝트로 가져왔다. `greet` 호출의 실제 Ctrl 호버에 선언 미리보기가 나타났고 Ctrl+클릭은 `Greeter.java`의 선언 4행 19열로 이동했다. [Java 정의 이동 검사](java-ctrl-click-live-01561-20261207.md)
- GitHub Enterprise의 같은 기존 원격 주소를 Home 복제 화면에 입력하고 일회용 폴더에 복제했다. 원본 IntelliJ 사본과 Git HEAD가 같고, 추적 Java 파일 5,015개와 깨끗한 작업 트리를 확인했다. `Yes` → `Trust Project` 뒤 이전 0.156.0 설치본에서 막혔던 `Gradle Settings`가 열렸다. Wrapper properties를 유지하고 Continue를 누른 뒤 Java 프로젝트 가져오기 검토 창과 프로젝트 창에 도달했다.
- 새 프로필에서 관리형 Java 엔진 설치를 화면에서 진행했고 `Java is ready` 상태를 확인했다. File 메뉴의 Import Project를 다시 실행해 진행 표시가 끝난 뒤 Java Projects 트리의 17개 항목을 관찰했다. 설치본에 오류 45개가 표시돼 대형 프로젝트의 전체 동기화와 정의 이동은 아직 판정하지 않는다.
- 별도 Database 시험 프로필에서 MySQL 8.4.13과 MariaDB 11.4.8에 각각 연결했다. 탐색기에서 표를 선택해 F4로 중앙 그리드를 열고, 셀 더블 클릭 → Enter 보류 → Ctrl+Enter 제출을 실제 키로 확인했다. 독립 서버 연결의 값은 제출 전후에 맞게 바뀌었으며 두 시험 행을 원래 값으로 복원했다. [검사 기록](datagrip-grid-live-01561-20261207.md)

복제 관련 시험 67/67, 최종 최근 위치·복제 모달 집중 시험 31/31, 키맵 시험 35/35가 통과했다. 원본과 Rocketbrain의 화면 크기·언어·저장 계정 상태가 달라 **P0 동일 조건 쌍 수락은 0/322**로 유지한다. 이 패키지는 격리 설치 후보이며 공개 릴리즈가 아니다.

원본 화면·비공개 원격·프로젝트 이름·계정·자격 정보가 포함된 원시 증거는 Git에서 제외한 `research/captures/paired`에만 보관한다. 공개 범위에는 [Enterprise 흐름 비교](enterprise-clone-live-pair-20261207.md)와 집계만 남긴다.

다음에는 대형 Gradle 가져오기의 오류 45개를 분류하고 그 프로젝트에서 Java 정의 이동을 검증한다. DataGrip에서는 원본의 MariaDB 흐름과 그리드 배치, 취소·오류·수동 트랜잭션을 같은 조건으로 대조한다.
