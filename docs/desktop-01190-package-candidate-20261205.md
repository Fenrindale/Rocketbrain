# Desktop 0.119.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.270.0. [이번 소스 범위](desktop-01190-source-status-20261205.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | D:\Rocketbrain-CodeOSS\artifacts\desktop-01190-source-20261205\rocketbrain-0.270.0.vsix | `6aa3e631e78e335cb6d09523f545d835b019d23b92262ee2037ffa963a678618` |
| Windows 설치 파일 | D:\Rocketbrain-CodeOSS\artifacts\desktop-01190-source-20261205\RocketbrainDesktop-0.119.0-win32-x64-setup.exe | `aec3d611a1e864e54cc9656e3d1c760604999982aeec18714a560ba2ed412015` |

VSIX 41개 파일의 빌드 내용과 ZIP CRC를 확인했다. 설치 파일은 218,888,391바이트이며 `D:\Rocketbrain-CodeOSS\qa-install-01190-source`에 분리 설치했다. 설치된 Workbench SHA-256은 `7031dda76f7ae685365ee560ebe854db1acb1d6c2892b3cd13932c2a757ddae6`, 내장 확장 manifest는 `2f8cd855a3aa6011b5b031a8ca33f007cac1db3a66f19a16e1ec20e1c7cb47a3`, 확장 bundle은 `420de7feedb3e7425a0b8d51e0d818ee08c392886098f82e53aa837781661bc2`, 결과 UI bundle은 `ad0d47848d4851f3cffcf567829531b0a947e21c8824e9d74875af6f18b48a27`이다. Workbench·manifest는 영수증과, 두 bundle은 소스 빌드와 일치한다. 업데이트 메타데이터의 파일 이름·크기·해시도 설치 파일과 일치한다. 격리 설치 과정에서 Windows 등록 앱 0.59.0은 변경되지 않았다.

설치 파일의 바이트 일치를 확인한 단계다. 원본 IntelliJ·DataGrip과 Rocketbrain 설치본에서 같은 버튼·키·포인터 입력을 실행하지 않았다. 선택 P0 화면 0/322, 공급자 0/357, 선택 키맵 0/400, 별도 제안 팝업 0/14를 유지한다. 공개 Release에는 업로드하지 않았다.
