# Desktop 0.70.0 설치 후보

2026-12-04. 후속 View Mode·Main Toolbar와 PostgreSQL 비밀번호 저장 변경을 내장 확장 **0.221.0**, Desktop **0.70.0**의 격리 후보로 패키징했다. GitHub Release에는 게시하지 않았다.

- VSIX: `D:\Workspace\Rocketbrain-source-070\rocketbrain-0.221.0.vsix`, SHA-256 `48e7f1fc287629c03b733ac4af1edccdc8582903bbea529bc1333b5c301d3b55`. 선언된 41개 파일의 내용·ZIP CRC를 확인했다.
- 설치 파일: `D:\Rocketbrain-CodeOSS\artifacts\desktop-0700-source-candidate-20261204\RocketbrainDesktop-0.70.0-win32-x64-setup.exe`, 218,667,238바이트, SHA-256 `1d1282725eea5a12358fa9b77ecfda3c84ba8119ec2ee30a5fae4c6b00b98aaa`. 패키지 영수증의 버전·크기·해시와 일치한다. 고정 Code OSS 기반 ZIP SHA-256은 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`다.
- 격리 설치: `D:\Rocketbrain-CodeOSS\qa-install-0700-candidate`. `.rocketbrain-isolated` 표식과 실행 파일을 확인했다. 제품의 `rocketbrainDesktop.version`은 0.70.0, 내장 확장 manifest는 0.221.0이다. Workbench SHA-256 `5411dea92696052a72775f3ad7029b9af61ab7b3b3e84ffc516dceb5ddb2c8bf`와 확장 manifest SHA-256 `0e8f25c6b789c26da562eb32d391f1f188e20f604604f36d4e8e4a97b540482b`가 영수증과 일치한다.

합친 Workbench 시험 **191/191**, PostgreSQL 설정·비밀 저장 관련 집중 시험을 포함한 묶음 **217/217**, `node scripts/build.js`가 통과했다. Confirm Drop 서버 경로는 [일회용 MySQL 8.4.13·MariaDB 11.4.8](confirm-drop-071-live.md)에서 각각 통과했다. 패키징 후 추가한 [PostgreSQL 17.12 실서버 시험](postgresql-password-074-live.md)에서 Test→Forever 저장→재연결→Never 삭제 **1/1**도 통과했다. 이 시험은 설치본 화면을 실행하지 않았다.

Windows 잠금 해제 통보 전이라 원본 IntelliJ·DataGrip이나 이 격리 설치본을 실행해 입력하지 않았다. [선언 이동 화면 계약 추가](p0-screen-contracts-round9-20261204.md) 후 같은 조건의 화면 수락 **0/322**, 공급자 연결 수락 **0/357**이다. 등록된 사용자 설치본 0.59.0의 Ctrl+클릭 실패와 실제 GitHub Enterprise 가져오기 실패는 이 패키지 해시·소스 시험만으로 해결 판정할 수 없다.
