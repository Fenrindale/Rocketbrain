# Desktop 0.129.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.280.0. [이번 소스 범위](desktop-01290-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01290-source-20261206\rocketbrain-0.280.0.vsix` | `01394cd06028e0b927ab9b14f8f3419211fb85c750351d1afffec6f078f3d942` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01290-source-20261206\RocketbrainDesktop-0.129.0-win32-x64-setup.exe` | `aa1a1d9cde0d03cb2c80af0ba2824f84c42704b82c20aff7798e7ad69d12a3d0` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 218,927,209바이트다. `D:\Rocketbrain-CodeOSS\qa-install-01290-source`에 격리 설치했고 표식과 내장 확장 버전 0.280.0을 확인했다. 설치 스크립트는 등록 앱과 시작 메뉴 항목의 전후 상태가 같음을 확인했다. 등록 앱 버전은 0.59.0이다.

설치본 Workbench SHA-256은 `8c06086fe17bb9acc750699c8bc096f2fc039bb5c918df5beb3fbc6f01609637`, 내장 확장 manifest는 `0e3bb784744a57f6e2f07319f043b930db44bd9e7a7424f86196d016542584f5`로 포장 영수증과 일치한다. 설치 확장 bundle `8d9b8123a941d0a19482d10291e6aba96091324ea39a3b0f714695559ece63e4`와 결과 UI bundle `8c59e86008c893c6111a185822fe645534a95fb78828850a7cd84d129523d6b6`는 소스 빌드와 일치한다. 업데이트 메타데이터의 파일명·크기·해시도 설치 파일과 일치한다. 이 파일은 개발 채널의 서명되지 않은 후보이며 공개 Release에 올리지 않았다.

Windows 잠금 해제 완료 통지가 아직 없어 원본 IntelliJ·DataGrip 또는 Rocketbrain 설치본에 이번 후보의 버튼·키·포인터 입력을 보내지 않았다. [0.129 동일 입력 계획](ui-paired-next-input-plan-129.md)에 따라 비교할 때까지 실제 UI 배치와 기능 동등성은 수락하지 않는다.
