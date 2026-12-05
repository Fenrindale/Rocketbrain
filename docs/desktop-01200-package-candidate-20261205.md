# Desktop 0.120.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.271.0. [이번 소스 범위](desktop-01200-source-status-20261205.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | D:\Rocketbrain-CodeOSS\artifacts\desktop-01200-source-20261205\rocketbrain-0.271.0.vsix | `3794e92488084fbcd6e79fad7b214b3381a96190cd25e28be206db2716071995` |
| Windows 설치 파일 | D:\Rocketbrain-CodeOSS\artifacts\desktop-01200-source-20261205\RocketbrainDesktop-0.120.0-win32-x64-setup.exe | `f92fea939d013a1701158069689e7de22b5e96fe4977b084172affad356b9222` |

VSIX 41개 파일의 빌드 내용과 ZIP CRC를 확인했다. 설치 파일은 218,888,493바이트이며 `D:\Rocketbrain-CodeOSS\qa-install-01200-source`에 분리 설치했다. 설치된 Workbench SHA-256은 `170617febc5064650f4c2a4bc423c3b7cf7185b3132188f8d026e7144ed1b81e`, 내장 확장 manifest는 `c4a736521f44a585b91414feefb7f827bd89aa2ecf9f9ff7356c23c17bd1ed80`, 확장 bundle은 `c2c34330e60fce4b02a4d2b68ec954987373a95ed8c4195517ae183ed12d1e45`, 결과 UI bundle은 `ad0d47848d4851f3cffcf567829531b0a947e21c8824e9d74875af6f18b48a27`이다. Workbench·manifest는 패키지 영수증과, 두 bundle은 소스 빌드와 일치한다. 업데이트 메타데이터의 파일명·크기·해시도 설치 파일과 일치한다. 격리 설치 과정에서 등록 앱 0.59.0은 변경되지 않았다.

원본 IntelliJ·DataGrip 및 Rocketbrain 설치본에 새 버튼·키·포인터 입력을 보내지 않았다. 선택 P0 화면 0/322, 공급자 0/357, 선택 키맵 0/400, 별도 제안 팝업 0/14를 유지한다. 공개 Release에는 업로드하지 않았다.
