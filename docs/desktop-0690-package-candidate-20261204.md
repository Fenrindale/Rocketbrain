# Desktop 0.69.0 설치 후보

2026-12-04. 0.71 소스 작업을 내장 확장 **0.220.0**, Desktop **0.69.0**의 격리 후보로 패키징했다. GitHub Release에는 게시하지 않았다.

- VSIX: `D:\Workspace\Rocketbrain-source-070\rocketbrain-0.220.0.vsix`, SHA-256 `b196c314ec30ce8c518cdaf08b446e90007683c2754834428de3754bdb9852d5`. 선언된 41개 파일과 ZIP CRC·payload 일치를 검사했다.
- 설치 파일: `D:\Rocketbrain-CodeOSS\artifacts\desktop-0690-source-candidate-20261204\RocketbrainDesktop-0.69.0-win32-x64-setup.exe`, 218,662,079바이트, SHA-256 `da7e0156928bce4378f313f496edba2de19e5fcf0d1d81e7e2a18892079586c7`. 패키지 영수증의 버전·바이트·해시와 일치한다. 고정 Code OSS 기반 ZIP SHA-256은 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`다.
- 격리 설치: `D:\Rocketbrain-CodeOSS\qa-install-0690-candidate`. `.rocketbrain-isolated` 표식과 실행 파일을 확인했다. 설치된 내장 확장 manifest는 0.220.0, 제품 manifest는 0.69.0이다. Workbench SHA-256 `243ef1a9520d7d409661b8ff11785487d9593580d46bbdcc8ce76abcb4dadf9d`, 확장 manifest SHA-256 `734d8db696c56c2343ef6e2fc774d0dd2c5df516f981baa0829eb6b188445ef1`가 영수증과 일치한다.

0.71 후보에는 Enterprise 저장소 페이지 조회·Clone 창의 Load more, View > Appearance > Main Menu의 두 배치 선택, MySQL/MariaDB 테이블·뷰의 Confirm Drop 중앙 창과 실행 보호를 포함한다. `node scripts/test-offline.js`에서 **3,147 통과, 실패 0, 조건 미충족 314 건너뜀**이었고, 데스크톱 화면 테스트 **183/183**도 통과했다.

Windows 잠금 해제 통보 전이라 원본 IntelliJ·DataGrip이나 이 격리 설치본을 실행해 입력하지 않았다. Confirm Drop 서버 경로는 [일회용 MySQL 8.4.13·MariaDB 11.4.8](confirm-drop-071-live.md)에서 각각 통과했다. 같은 조건의 화면 수락 **0/315**, 공급자 연결 수락 **0/357**이며 실제 Enterprise 계정 검증은 남아 있다. 등록된 사용자 설치본 0.59.0의 Ctrl+클릭 실패 원인은 이 후보의 해시·소스 시험으로 확정할 수 없다.
