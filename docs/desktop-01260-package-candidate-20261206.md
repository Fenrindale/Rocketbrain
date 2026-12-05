# Desktop 0.126.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.277.0. [이번 소스 범위](desktop-01260-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01260-source-20261206\rocketbrain-0.277.0.vsix` | `9c397f94f16dcb2ae7ed59284caf0baf38942147163c727639451be4a2a20d35` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01260-source-20261206\RocketbrainDesktop-0.126.0-win32-x64-setup.exe` | `b2d80e100fab28512b8bc82906fda708bc66fe5dfb43546bdc60ba112649f59b` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 218,915,269바이트다. `D:\Rocketbrain-CodeOSS\qa-install-01260-source`에 격리 설치했고 설치 표식과 내장 확장 버전 0.277.0을 확인했다. 설치 스크립트는 등록 앱과 시작 메뉴 항목의 전후 상태가 같음을 확인했다. 등록 앱은 여전히 0.59.0이다.

설치본 Workbench SHA-256은 `6d884fb2f95a23142e540f4f0cba0af4d078f11eb3a0c31d95b5eec2f79831ed`, 내장 확장 manifest는 `cbd20760e821c4baafdd4d6048c9a3314fe3b48c4b9e7a51127ce55615d9ea2d`로 포장 영수증과 일치한다. 설치 확장 bundle `89698c3ae852845c812c24f90890be8436aeb3c668aa4f38af8cde0de65b61c6`와 결과 UI bundle `cca9bebce793c6b2a3376f94553d77aa1076ef87d7ddea06e028a1136ff3e29b`는 소스 빌드와 일치한다. 업데이트 메타데이터의 파일명·크기·해시도 설치 파일과 일치한다. 설치 파일은 개발 채널의 서명되지 않은 후보이며 공개 Release에 올리지 않았다.

원본 IntelliJ·DataGrip 및 Rocketbrain 설치본에 이번 후보의 버튼·키·포인터 입력을 보내지 않았다. Windows 잠금 해제 완료 통지 후 [0.126 동일 입력 계획](ui-paired-next-input-plan-126.md)에 따라 비교한다.
