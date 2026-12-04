# DataGrip 첫 실행과 기본 문맥: 0.55 소스 후보

기준은 `P0-SCREEN-032`와 DataGrip 2026.3의 [첫 실행](https://www.jetbrains.com/help/datagrip/2026.3/run-for-the-first-time.html), [프로젝트 관리](https://www.jetbrains.com/help/datagrip/2026.3/create-open-and-move-projects.html) 문서다. 공식 흐름은 Import Settings의 이전 IDE·항목 선택 또는 건너뛰기 뒤 `default` 프로젝트와 Welcome to DataGrip 탭으로 이어진다. 이번에는 Windows 잠금 해제 알림 전이므로 원본이나 Rocketbrain 설치본에 입력하지 않았다.

새 프로필의 Java·DataGrip 모드에 각각 첫 실행 완료 값을 둔다. Java에서 먼저 Skip Import를 눌러도 DataGrip 모드의 첫 진입은 Import Settings를 열고, DataGrip 선택을 완료하면 그 모드에서만 다시 표시하지 않는다. 0.54 이전 공통 완료 값이 있는 프로필은 두 모드 모두 완료한 것으로 해석해 이미 사용 중인 프로필에 설정 창을 다시 띄우지 않는다. 완료 값 저장이 실패하면 창을 닫지 않는다.

DataGrip의 폴더 없는 창은 프로젝트 위젯에 `default`, 중앙 표면에 `Welcome to DataGrip`을 표시한다. 이 문맥은 **가상 빈 작업공간**이다. 실제 `.idea` 프로젝트 파일, 이전 DataGrip 버전의 설정·데이터 소스 가져오기, 기본 프로젝트의 파일과 연결 정보 수명은 구현하지 않았다. 기존 DataGrip 중앙 빠른 동작과 Database Explorer는 유지한다. 사용자에게 실제 기본 프로젝트를 만들었다고 주장하지 않는다.

가상 `default`에는 열린 작업공간 폴더가 없다. 0.56 [후속 소스 후보](datagrip-default-vcs-056-source.md)는 Alt+Backtick에서 폴더 부재 안내와 New/Open Project 경로만 제공한다. 실제 기본 프로젝트를 만든 뒤 해당 상태에서 원본 DataGrip의 키·팝업·매핑 흐름을 대조해야 한다.

`node scripts/build.js`와 `node --test test/desktop-workbench.test.js`에서 소스 빌드·합성 화면 150건을 확인했다. Java→DataGrip 전환, 두 모드의 각각 완료, 기존 프로필 호환, 새 창 복원, 중앙 명칭과 Explorer 노출을 검사한다. 원본·설치본의 같은 조건 수락은 **0/315**로 남긴다. 다음에는 깨끗한 두 제품 프로필의 첫 실행·설정 항목·취소·성공·재시작을 Craft Anything CLI 원본 관찰과 Rocketbrain 설치본 입력으로 대조해야 한다.

후속 소스 수정은 VS Code 편집기 설정 적용이 성공한 뒤 완료 값 저장만 실패하는 경로를 복구한다. 적용 토큰을 다시 쓰는 Import 버튼 대신 적용 성공과 저장 실패를 구분해 표시하고, `Retry Save`는 완료 값만 다시 저장한다. 저장이 계속 실패하면 `Continue This Session`으로 해당 모드의 첫 실행 창을 이번 창에서만 닫을 수 있다. 재시작하면 다시 선택을 요청한다. `node scripts/build.js`와 `node --test test/desktop-workbench.test.js`의 합성 검사 **157건**이 통과했으며, 일시적·지속적 저장 실패와 모드 전환을 포함한다. 원본·설치본의 같은 조건 수락 **0/315**는 그대로다.
