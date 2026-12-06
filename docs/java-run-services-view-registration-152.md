# Java Run·Services 화면 등록 연결

2026-12-06. 소스 등록 전수 대조에서 `run-tools.js`는 `rocketbrain.java.runTool`과 `rocketbrain.java.servicesTool` 화면 공급자를 만들지만 확장 `package.json`은 두 화면 ID를 `contributes.views`에 선언하지 않은 것을 확인했다. Workbench는 각 버튼에서 해당 ID를 열도록 요청하고 있었으므로, 기존 공급자 단위 시험과 버튼 단위 시험이 모두 통과해도 실제 패키지에서는 화면을 찾지 못할 수 있었다.

두 ID를 패키지의 하단 Run·Services 패널에 각각 선언하고 `onView` 활성화 경로를 추가했다. Java Run에는 기존 Test Results가 같은 패널에 남고, Java Services는 데이터베이스 모드의 Services와 같은 패널에서 모드 조건으로 구분한다. 패키지 등록표와 공급자 ID를 함께 검사하는 시험을 추가해 이 종류의 누락을 잡는다.

이는 **소스 연결 수정**이다. Windows 잠금 해제 통보 전이므로 원본 IntelliJ의 버튼 위치와 Rocketbrain 설치본의 실제 클릭·실행 결과는 검증하지 않았다. Run과 Services 모두 원본·설치본 동일 입력 수락은 아직 0건이다.
