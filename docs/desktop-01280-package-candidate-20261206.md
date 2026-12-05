# Desktop 0.128.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.279.0. [이번 소스 범위](desktop-01280-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01280-source-20261206\rocketbrain-0.279.0.vsix` | `b67931a90b21ea9415080b13bb19cc556f66830de121896d318fa0db7b791025` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01280-source-20261206\RocketbrainDesktop-0.128.0-win32-x64-setup.exe` | `4cf355dc19540665ed3fb35c7d5b2bf5e8f958f62ec21d5ce0f891a8563086fa` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 218,925,656바이트다. `D:\Rocketbrain-CodeOSS\qa-install-01280-source`에 격리 설치했고 표식과 내장 확장 버전 0.279.0을 확인했다. 설치 스크립트는 등록 앱과 시작 메뉴 항목의 전후 상태가 같음을 확인했다. 등록 앱 버전은 0.59.0이다.

설치본 Workbench SHA-256은 `8c06086fe17bb9acc750699c8bc096f2fc039bb5c918df5beb3fbc6f01609637`, 내장 확장 manifest는 `b6fa517fe1c704f342dd60b4a5386ff4f8473cac15ef92c7e58dfa6c00c0fe67`로 포장 영수증과 일치한다. 설치 확장 bundle `c4eaf5dcdcc0823a1a0ea560484e25f302f35abe22034fc14c7272b0cd916fcf`와 결과 UI bundle `8c59e86008c893c6111a185822fe645534a95fb78828850a7cd84d129523d6b6`는 소스 빌드와 일치한다. 업데이트 메타데이터의 파일명·크기·해시도 설치 파일과 일치한다. 이 파일은 개발 채널의 서명되지 않은 후보이며 공개 Release에 올리지 않았다.

Windows 잠금 해제 완료 통지가 아직 없어 원본 IntelliJ·DataGrip 또는 Rocketbrain 설치본에 이번 후보의 버튼·키·포인터 입력을 보내지 않았다. [0.128 동일 입력 계획](ui-paired-next-input-plan-128.md)에 따라 비교할 때까지 실제 UI 배치와 기능 동등성은 수락하지 않는다.
