# Desktop 0.67.0 설치 후보

2026-12-04. 내장 확장 0.218.0과 Desktop 0.67.0을 별도 후보로 패키징했다. GitHub Release에는 게시하지 않았다.

- VSIX: `D:\Workspace\Rocketbrain-source-069\rocketbrain-0.218.0.vsix`, SHA-256 `be5a67817825b29e0dee350b4ed74150b5e1663c93ecb239ea8b8085fac058d3`. 선언된 41개 파일의 내용과 ZIP CRC가 일치한다.
- 설치 파일: `D:\Rocketbrain-CodeOSS\artifacts\desktop-0670-source-candidate-20261204\RocketbrainDesktop-0.67.0-win32-x64-setup.exe`, 218,639,661바이트, SHA-256 `587e2c0119b094d3692002ed57fb15df1168d7c5adb7144903b9334973ab53f3`. 고정 Code OSS 배포 ZIP 해시와 패키지 영수증을 확인했다.
- 격리 설치: `D:\Rocketbrain-CodeOSS\qa-install-0670-candidate`. 격리 표식과 실행 파일이 있고 설치 제품 0.67.0·내장 확장 0.218.0을 확인했다. Workbench SHA-256 `36cf0ee27aa5c07e329f99cf90e8ac0f5b66a1574430b5ce0fd355d8131d2905`, 확장 manifest SHA-256 `3680b0092c05517aa6706afeaf1ea18e3fb83f0ab7eb49ed5a22e973fb91dec2`가 패키지 영수증과 일치한다. 설치된 확장 번들 SHA-256 `2d231526e220e2e8f8a6e9fcb9d7dcf8bf51cc9c17375dbe5a321a6ce8ba4fef`는 이번 소스 빌드와 같다.
- 설치 전후 시작 메뉴 바로가기와 HKCU 제거 등록은 바뀌지 않았다. 기존 등록 버전은 0.59.0이다. 격리 설치본 화면은 실행하지 않았다.

패키지 입력 코드는 `0f010617`까지 포함한다. 이어진 `3d389a25`는 문서만 수정했다. 원본 IntelliJ IDEA·DataGrip과 Rocketbrain 설치본의 동일 조건 입력·화면 수락은 이 패키징으로 증가하지 않는다. 사용자 프로필의 Java Ctrl+클릭 실패와 GitHub Enterprise 가져오기 오류도 실제 설치본에서 아직 재현하지 않았다.
