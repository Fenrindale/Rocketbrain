# Desktop 0.107.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.258.0. [소스 범위](desktop-01070-source-status-20261205.md)의 DataGrip Notifications 도구창·설정 경로를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01070-source-20261205\rocketbrain-0.258.0.vsix` | `19cbb78ba947791e0372a6e703f08ac4e294e449d0711834590193b39cbd3fab` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01070-source-20261205\RocketbrainDesktop-0.107.0-win32-x64-setup.exe` | `9275ee4ab9620e5b288597dec0a8be37d36e280a2b9610445396b38ee8e95645` |

설치 파일은 **218,855,357바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-01070-source`에 격리 설치했다. 설치된 Workbench SHA-256 `74b6914ce58057ebff53e30510ab8780f55a874af5e1226f5e35d51a4734d278`, 내장 확장 manifest `94d6511c91df905b07890436beeca57bc775bbaf126136bbb212a2c8a31ccc2f`, bundle `7e84aec461d10dac647355efe0ed40de683fcf75f389c70819f79de4486162e4`을 확인했다. Workbench와 manifest는 패키지 영수증과, bundle은 VSIX에 포함된 빌드 출력과 일치했다. 등록 설치본은 **0.59.0**으로 유지됐다.

해시·격리 설치 검사는 실제 버튼·키·마우스 입력을 검증하지 않는다. 사용자의 잠금 해제 완료 알림 전 원본과 Rocketbrain 설치본에 새 입력을 보내지 않았다. 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. 공개 Release에는 업로드하지 않았다.
