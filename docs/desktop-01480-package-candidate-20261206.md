# Desktop 0.148.0 격리 설치 후보

2026-12-06. Code OSS 기반 Rocketbrain Desktop **0.148.0**과 내장 확장 **0.298.0**을 격리 QA 폴더 `D:\Rocketbrain-CodeOSS\qa-install-01480-source149`에 설치했다. 기존 Windows 등록 설치본은 **0.59.0** 그대로이며 바로가기·제거 프로그램 등록도 격리 설치 전후 동일하다. 공개 릴리스 채널에는 올리지 않았다.

설치 전 통합 오프라인 시험은 **3,988 통과·327 건너뜀·실패 0**, [PR #57](https://github.com/Fenrindale/Rocketbrain/pull/57)의 수정 소스 CI는 **10/10 통과**했다. MariaDB·MySQL 관리형 콘솔, Enterprise HTTPS 실제 복제·관리형 JDT 정의 응답은 각각 별도 헤드리스 시험으로 확인했다. VSIX **41개 파일**의 payload·CRC를 검사했다.

| 산출물 | SHA-256 |
| --- | --- |
| `rocketbrain-0.298.0.vsix` | `bb11c0c6066064f2b3dc8fdf9fa5ab3a33dab9d84b6f118f5b57c3b81ab868f6` |
| `RocketbrainDesktop-0.148.0-win32-x64-setup.exe` | `379b61ced5e5bd82613db64edf0cc46770dd500939d41720729b03dab7ec08ea` |
| 격리 설치본 Workbench | `60c986b81338db2880bb74ae67b6c6a7f230ade67fecc209e8f5bdecf667a83c` |

패키지 영수증은 `D:\Rocketbrain-CodeOSS\packages\qa-01480-source149-20261206\desktop-package-receipt.json`에 있다. 설치 파일·VSIX·Workbench·내장 확장 manifest의 실제 해시는 영수증과 모두 일치하고, 설치본의 제품/내장 확장 버전은 각각 0.148.0/0.298.0이다. 격리 표시 파일도 확인했다.

Windows 잠금 해제 완료 통지 전이라 원본 IntelliJ IDEA/DataGrip과 이 설치본에 GUI 입력하지 않았다. 따라서 위치·팝업·키 입력·Ctrl+클릭·Enterprise Clone 창에 대한 동일 입력 수락은 **0건**이며 이 후보를 공개 릴리스로 판정하지 않는다.
