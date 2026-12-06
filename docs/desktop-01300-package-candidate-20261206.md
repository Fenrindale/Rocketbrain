# Desktop 0.130.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.281.0. [이번 소스 범위](desktop-01300-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01300-source-20261206\rocketbrain-0.281.0.vsix` | `09c15c2c237599ac204b768df940e86501d4f890b7d9d3d7a52fd9d50eb66c80` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01300-source-20261206\RocketbrainDesktop-0.130.0-win32-x64-setup.exe` | `85db4f58585bd906505605a28099763ddcb3693b197458b5516d6775283cad5d` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 218,929,423바이트이며 업데이트 메타데이터의 파일명·크기·해시와 일치한다. `D:\Rocketbrain-CodeOSS\qa-install-01300-source`에 격리 설치했고 `.rocketbrain-isolated` 표식, Desktop 0.130.0 및 확장 0.281.0을 확인했다. 설치 스크립트는 등록 앱과 시작 메뉴 항목의 전후 상태가 같음을 확인했다. 등록 앱 버전은 0.59.0이다.

설치본 Workbench SHA-256 `05b8678fade27665375675e873ae9ebccb69f0b26ecb92284b87be3d1752e09637`와 내장 확장 manifest `40301fa9f18c3547bc1b2958e60133d7b5c598263e6c11ad33f94725fd956d0c`가 포장 영수증과 일치한다. 설치 확장 bundle `c06735a632a410bf0cec22c0ae448a437783b79ab461f9984d5b57a955f6dd32`와 결과 UI bundle `8c59e86008c893c6111a185822fe645534a95fb78828850a7cd84d129523d6b6`는 소스 빌드와 일치한다.

이 파일은 개발 채널의 서명되지 않은 격리 후보이며 공개 Release에 올리지 않았다. Windows 잠금 해제 완료 통지 전에는 원본 IntelliJ·DataGrip 또는 Rocketbrain 설치본에 이번 후보의 버튼·키·포인터 입력을 보내지 않았다. [동일 입력 관찰 대기열](paired-observation-batch-plan-130.md)에 따라 비교할 때까지 실제 UI 배치와 기능 동등성을 수락하지 않는다.
