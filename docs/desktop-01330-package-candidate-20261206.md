# Desktop 0.133.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.284.0. [이번 소스 범위](desktop-01330-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01330-source-20261206\rocketbrain-0.284.0.vsix` | `f046f9939850d413258284b0ab7deab287a367029d2a3550e7029c23c4241977` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01330-source-20261206\RocketbrainDesktop-0.133.0-win32-x64-setup.exe` | `db55597762c8593b599e127b24a208116244dd98763228fe6f7960e363b6e7f8` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 218,943,711바이트로 업데이트 메타데이터의 파일명·크기·해시와 일치한다. `D:\Rocketbrain-CodeOSS\qa-install-01330-source`에 격리 설치했고 Desktop 0.133.0 및 확장 0.284.0을 확인했다.

설치 Workbench SHA-256 `c3bb9cf07fb59840ef5c34c805e9667ae8d5ff914a25592793b6ddaa54c27510`, 내장 확장 manifest `d13c6303f69220281fdca6d502b62333038cd3fca3573551843fce2cb1aaf908`, 내장 확장 bundle `87eb1233ad631f83ddbadc6662fef297529c0e61196e2792f2387e4c52254b8b`이 포장 영수증 및 소스 빌드와 일치한다. 등록 앱 0.59.0은 유지됐다.

이 파일은 개발 채널의 서명되지 않은 격리 후보이며 공개 Release에 올리지 않았다. Windows 잠금 해제 완료 통지 전에는 원본 IntelliJ·DataGrip이나 Rocketbrain 설치본에 이번 후보의 버튼·키·포인터 입력을 보내지 않았다. 원본과 설치본의 동일 입력 수락은 아직 0건이다.
