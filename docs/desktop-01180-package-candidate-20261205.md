# Desktop 0.118.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.269.0. [소스 범위](desktop-01180-source-status-20261205.md)의 Gradle 상한, `Ctrl+B` 조건, 그리드 범위 되돌리기를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | D:\Rocketbrain-CodeOSS\artifacts\desktop-01180-source-20261205\rocketbrain-0.269.0.vsix | db9827c7540ccc7fd5bbf526728739ea73cc1ddd87421ff585b8ab6b1b4519c6 |
| Windows 설치 파일 | D:\Rocketbrain-CodeOSS\artifacts\desktop-01180-source-20261205\RocketbrainDesktop-0.118.0-win32-x64-setup.exe | a370b338050d72059a0207b1592092f8626568424a679a62344e862f6df02dcb |

VSIX는 소스 작업트리에서 생성했으며 위 산출물 폴더에 복사해 보존한다. 빌드 내용·ZIP CRC를 확인한 파일은 41개다. 설치 파일은 218,879,454바이트이며 `D:\Rocketbrain-CodeOSS\qa-install-01180-source`에 기존 등록 설치본과 분리해 설치했다. 설치된 Workbench SHA-256 `0e7ab17b3abaaf79ae14c8cd4534e981f71955e05721443dcf28efb7013d4c27`, 내장 확장 manifest `dd7b7ef4c024346c5afea255d8db4bfdd10c2ddf86d047a0445679b428d77369`, 확장 bundle `8073fe440e5d116c48335791861fc8d561f5c0cda7eb84ac769c838ca2c42c51`, 결과 UI bundle `ad0d47848d4851f3cffcf567829531b0a947e21c8824e9d74875af6f18b48a27`을 확인했다. Workbench·manifest는 패키지 영수증과, 두 bundle은 소스 빌드 출력과 일치한다. 업데이트 메타데이터의 설치 파일 이름·크기·해시도 영수증과 일치했다. 격리 설치 스크립트는 등록된 Rocketbrain 바로가기·제거 등록이 바뀌지 않았음을 확인했다.

이 검사는 내용과 버전의 일치에 한정된다. 원본 IntelliJ·DataGrip과 Rocketbrain 설치본에 같은 입력을 보내지 않았다. 선택 P0 화면 0/322, 공급자 0/357, 선택 키맵 0/400, 별도 보조 팝업 0/14다. 공개 Release에는 업로드하지 않았다.
