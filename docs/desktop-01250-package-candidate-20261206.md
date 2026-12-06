# Desktop 0.125.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.276.0. [이번 소스 범위](desktop-01250-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01250-source-20261206\rocketbrain-0.276.0.vsix` | `ab576fdb0f9c291ed0e270126f99dcb123a17a41b34f384c7d9fd223bb08f664` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01250-source-20261206\RocketbrainDesktop-0.125.0-win32-x64-setup.exe` | `7abbaa008db4927cc9e53635e48abd964da227035d6188e890cfedf3f53e6b23` |

VSIX 41개 파일의 내용·ZIP CRC를 확인했다. 설치 파일은 218,907,941바이트다. `D:\Rocketbrain-CodeOSS\qa-install-01250-source`에 격리 설치했고 설치 표식과 내장 확장 버전 0.276.0을 확인했다. 설치 스크립트는 등록 앱과 시작 메뉴 항목의 전후 상태가 같음을 확인했다. 등록 앱 0.59.0은 그대로다.

설치본 Workbench SHA-256은 `48c845075cfec47edc044a912330f8d4ae227118b03bf3f0becfb5b93c7d1469`, 내장 확장 manifest는 `2376cf10ba63cc2b30924dccd02a7a2df3fa4f8c3117a57723d56b90d04abdf5`로 포장 영수증과 일치한다. 설치 확장 bundle은 `93bdc67aa344436c216b3768a5a20a90aeded35544e02e3dcc9560ca6c8274a4`, 결과 UI bundle은 `6a8c4757869a2e46d8ad97d69cd83de7c8dbbaf31d91fb24d92162e6ec195c94`로 소스 빌드와 일치한다. 업데이트 메타데이터의 파일명·크기·해시도 설치 파일과 일치한다. 설치 파일은 개발 채널의 서명되지 않은 후보이며 공개 Release에 올리지 않았다.

원본 IntelliJ·DataGrip 및 Rocketbrain 설치본에 이번 후보의 버튼·키·포인터 입력을 보내지 않았다. Windows 잠금 해제 완료 통지 후 [0.125 동일 입력 계획](ui-paired-next-input-plan-125.md)과 [분리된 Ctrl+클릭 진단](java-ctrl-click-diagnostic-125.md)에 따라 비교한다.
