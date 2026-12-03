# Desktop 0.61.0 설치 후보

2026-12-04. 0.60 통합 소스에 DataGrip 프로젝트 열기·신뢰 정책과 Java 기존 소스 복수 모듈 마법사를 합쳤다. Desktop 버전은 0.61.0, 내장 확장은 0.212.0이다. GitHub Release에는 게시하지 않았다.

- VSIX: D:\Workspace\Rocketbrain-desktop-061-integration\rocketbrain-0.212.0.vsix, SHA-256 63abc1bc9ca9364be1511eaa170b62663e9af2c33ae756a86f2f2d5ca19e3ef6. 선언된 41개 파일의 내용과 ZIP CRC가 일치한다.
- Windows 설치 파일: D:\Rocketbrain-CodeOSS\artifacts\desktop-0610-source-candidate-20261204\RocketbrainDesktop-0.61.0-win32-x64-setup.exe, 218,617,973바이트, SHA-256 a05ee9b3d75980c91c2639780f3323cd0706506a9e444167a637daadb53109a0.
- 별도 시험 설치: D:\Rocketbrain-CodeOSS\qa-install-0610-candidate. 격리 표식과 실행 파일이 존재한다. 설치 전후 시작 메뉴 바로가기 SHA-256은 0672d73407c362d49278d9a5238c822005a2cbe85dd3c5caa87c55c7e793c4d9로 같고, HKCU의 기존 0.59 제거 등록도 그대로다.

설치된 Workbench SHA-256 ddd1db96004b8dfd7e98eaa67e51012b4485d7759adea3cf6e1963c3c77f9a60은 패키지 영수증과 일치한다. 설치된 확장 manifest SHA-256 b6a403dff329d3e579bd8a4f0f3af67bf8c09e1b4e6acfc31042d433ef06896d도 일치한다. 설치된 확장 번들 SHA-256 8a31e8853f76d8cf9697a43196a94278f0bc384a7812a836e0c83435bc10c4e7은 통합 소스 빌드와 같다.

통합 소스 관련 시험 293건과 실제 JDT LS 1.63의 중첩 모듈 시험 1건, 확장 빌드, 기능표 검사 216개·181흐름·45 P0 화면, 공개 파일 검사 4,011개가 통과했다. 원본 IntelliJ/DataGrip과 Rocketbrain 설치본의 같은 화면·입력을 비교한 검사는 Windows 잠금 해제 알림 뒤에 한다. 현재 선택 화면 수락 0/315, 공급자 연결 수락 0/357이다. 사용자 프로필의 모든 Ctrl+클릭 실패도 여전히 설치본에서 재현·원인 확인이 필요하다.
