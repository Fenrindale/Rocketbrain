# Desktop 0.103.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, Rocketbrain 확장 0.254.0 포함. [소스 범위](desktop-01030-source-status-20261205.md)의 Run Anything 중앙 팝업, GitHub Enterprise 기본 패널과 업데이트 설정을 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01030-source-20261205\rocketbrain-0.254.0.vsix` | `5a6ab522f47732800443cc6cc24b6980c9b6972a73969718bdcbfdce48e2f3a4` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01030-source-20261205\RocketbrainDesktop-0.103.0-win32-x64-setup.exe` | `63b694a384b0ebd902745dcece2b67e4952203f86661ce15405f696889d6d860` |

설치 파일은 **218,825,055바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-01030-source`에 격리 설치했다. 설치된 Workbench SHA-256 `40f410114a86db1e7172e0b1b6c30cf0183ba4af26d6b1fb7b4c64451f1fbec7`, 확장 manifest `4f58a92cf23f66df298b02c4152ad476f781803c07e7f507d9b90d46dd61c1c8`, 확장 bundle `0c17d0d2abd796ba33b35fb1c6dd53564ab4f6da32155c482924742478d26cb0`를 확인했다. Workbench와 manifest는 패키지 영수증과, bundle은 VSIX 내용과 일치했다. Windows 등록 설치·바로가기는 0.59.0 상태로 유지됐다.

이 검사는 실제 버튼·키·마우스 입력을 검증하지 않는다. 사용자의 잠금 해제 알림 전 원본·Rocketbrain 설치본에 새 입력을 보내지 않았다. 동일 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. 공개 Release에는 업로드하지 않았다.
