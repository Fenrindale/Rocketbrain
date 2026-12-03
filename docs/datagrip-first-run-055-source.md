# DataGrip 첫 실행과 기본 문맥: 0.55 소스 후보

기준은 `P0-SCREEN-032`와 DataGrip 2026.3의 [첫 실행](https://www.jetbrains.com/help/datagrip/2026.3/run-for-the-first-time.html), [프로젝트 관리](https://www.jetbrains.com/help/datagrip/2026.3/create-open-and-move-projects.html) 문서다. 공식 흐름은 Import Settings의 이전 IDE·항목 선택 또는 건너뛰기 뒤 `default` 프로젝트와 Welcome to DataGrip 탭으로 이어진다. 이번에는 Windows 잠금 해제 알림 전이므로 원본이나 Rocketbrain 설치본에 입력하지 않았다.

새 프로필의 Java·DataGrip 모드에 각각 첫 실행 완료 값을 둔다. Java에서 먼저 Skip Import를 눌러도 DataGrip 모드의 첫 진입은 Import Settings를 열고, DataGrip 선택을 완료하면 그 모드에서만 다시 표시하지 않는다. 0.54 이전 공통 완료 값이 있는 프로필은 두 모드 모두 완료한 것으로 해석해 이미 사용 중인 프로필에 설정 창을 다시 띄우지 않는다. 완료 값 저장이 실패하면 창을 닫지 않는다.

DataGrip의 폴더 없는 창은 프로젝트 위젯에 `default`, 중앙 표면에 `Welcome to DataGrip`을 표시한다. 이 문맥은 **가상 빈 작업공간**이다. 실제 `.idea` 프로젝트 파일, 이전 DataGrip 버전의 설정·데이터 소스 가져오기, 기본 프로젝트의 파일과 연결 정보 수명은 구현하지 않았다. 기존 DataGrip 중앙 빠른 동작과 Database Explorer는 유지한다. 사용자에게 실제 기본 프로젝트를 만들었다고 주장하지 않는다.

`node scripts/build.js`와 `node --test test/desktop-workbench.test.js`에서 소스 빌드·합성 화면 150건을 확인했다. Java→DataGrip 전환, 두 모드의 각각 완료, 기존 프로필 호환, 새 창 복원, 중앙 명칭과 Explorer 노출을 검사한다. 원본·설치본의 같은 조건 수락은 **0/315**로 남긴다. 다음에는 깨끗한 두 제품 프로필의 첫 실행·설정 항목·취소·성공·재시작을 Craft Anything CLI 원본 관찰과 Rocketbrain 설치본 입력으로 대조해야 한다.
