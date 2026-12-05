# Desktop 0.131.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.282.0. [이번 소스 범위](desktop-01310-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01310-source-20261206\rocketbrain-0.282.0.vsix` | `3f95e65319d11b55f1c969443bab8ab0d1f6e5705346c8bec3efb07748611332` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01310-source-20261206\RocketbrainDesktop-0.131.0-win32-x64-setup.exe` | `3dd1c402e8591019af9525a28706e07d2ec3253ae67fcdc4470653a7bf90306f` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 218,930,054바이트이며 업데이트 메타데이터의 파일명·크기·해시와 일치한다. `D:\Rocketbrain-CodeOSS\qa-install-01310-source`에 격리 설치했고 Desktop 0.131.0 및 확장 0.282.0을 확인했다. 설치 전후 등록 앱은 0.59.0으로 유지됐다.

설치 Workbench SHA-256 `2ace858cfe2c078d0b6d36cf810591bd47c6c2530a9e495ff3db975066872ef8`, 내장 확장 manifest `2bd33dc44f458c15adf5b24d08c69d4716f6957d379cb6a5e4c22c5257a9ff8d`, 확장 bundle `f89687f3070e580f8053a033b9c5512718606f24b77fb5ef9ec6d3618bb9cc36`을 포장 영수증 및 소스 빌드와 대조했다.

이 설치 파일은 개발 채널의 서명되지 않은 격리 후보로, 공개 Release에 올리지 않았다. Windows 잠금 해제 완료 통지 전에는 원본 IntelliJ·DataGrip 또는 Rocketbrain 설치본에 이번 후보의 버튼·키·포인터 입력을 보내지 않았다. 원본과 설치본의 동일 입력 수락은 아직 0건이다.
