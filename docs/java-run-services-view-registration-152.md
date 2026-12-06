# Java Run·Services 화면 등록 연결

2026-12-07. 소스 등록 대조에서 `run-tools.js`는 `rocketbrain.java.runTool`과 `rocketbrain.java.servicesTool` 화면 공급자를 만들지만 기본 확장 `package.json`은 두 화면 ID를 `contributes.views`에 선언하지 않은 것을 확인했다. Workbench는 각 버튼에서 해당 ID를 열도록 요청하고 있었다. 다만 독립 앱을 포장할 때 `desktop/extension-profile.cjs`가 두 화면을 주입하므로, 이 기본 등록 누락만으로 기존 독립 앱 설치본의 버튼 실패를 설명할 수는 없다.

두 ID를 기본 확장의 별도 하단 Run·Java Services 패널에 선언하고 `onView` 활성화 경로를 추가했다. Java Run에는 기존 Test Results가 같은 패널에 남는다. 기본 확장과 독립 앱용 변환을 거친 등록표를 함께 검사해 중복 ID와 등록 누락을 잡는다.

이는 **소스 연결 수정**이다. Windows 잠금 해제 통보 전이므로 원본 IntelliJ의 버튼 위치와 Rocketbrain 설치본의 실제 클릭·실행 결과는 검증하지 않았다. Run과 Services 모두 원본·설치본 동일 입력 수락은 아직 0건이다.
