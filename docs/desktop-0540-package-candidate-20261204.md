# Desktop 0.54.0 설치 후보

2026-12-04. [소스 PR #26](https://github.com/Fenrindale/Rocketbrain/pull/26)의 커밋 `ef1748fd831a5167a4a2af40aa1f27d81c7b8ce4`에서 Desktop `0.54.0`과 내장 확장 `0.205.0`을 격리 작업 폴더로 패키징했다. 설치 파일은 개발 채널용이며 서명되지 않았다. 설치·GUI 실행·GitHub Release 게시를 수행하지 않았다.

고정 Code OSS 커밋 `e646868227c3e3a9e3f24277c8c7220be42c0be7`의 VSCodium ZIP SHA-256 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`를 확인했다. 패치된 Workbench 번들 SHA-256 `ccf88668f28c66156e962f5605ec41d4d46c70bd89f725093657712e1014c938`는 실제 파일·제품 체크섬·패키지 영수증과 일치하며 `node --check`를 통과했다.

VSIX `rocketbrain-0.205.0.vsix`는 선언된 41개 파일의 내용과 ZIP CRC 검사를 통과했다. SHA-256은 `0344002c827141b3acb8bf902d93bcb1d0fea3d41fded1c58135c04eeb1b7580`이다. 설치 후보의 내장 확장 버전은 `0.205.0`이고, 매니페스트 SHA-256은 `33922f636d560fe5fbd471036dad81743893368ea4ea78390d6fbfe7e2f07b36`이다. 내장 런타임에는 IntelliJ VCS 매핑 명령 세 개가 포함되며 `node --check`를 통과했다.

설치 파일은 `D:\Rocketbrain-CodeOSS\artifacts\desktop-0540-source-candidate-20261204\RocketbrainDesktop-0.54.0-win32-x64-setup.exe`에 있다. 크기는 **218,592,458바이트**, SHA-256은 `eabd4acda0d570f8171df579433b56069acd68573834e8b816624fc646aff824`다. 실제 파일·업데이트 JSON·패키지 영수증의 버전·크기·해시를 독립 대조해 일치했다. staging과 검증 자료는 출력 폴더에 보존했다.

소스 PR의 집중 검사 166건과 확장 빌드, VSIX 패키징 및 번들 구문 검사는 통과했다. 이 패키지를 실제 설치하거나 원본 IntelliJ·DataGrip과 동일 입력으로 대조한 결과는 아직 없다. 설치본 P0 화면 완료 **0/315**, 공급자 연결 완료 **0/357**을 유지한다. 잠금 해제 알림 뒤 별도 프로필에 설치해 Ctrl+클릭과 이번 IntelliJ VCS 활성화·매핑·Git/Commit 결과를 원본과 직접 비교한다.
