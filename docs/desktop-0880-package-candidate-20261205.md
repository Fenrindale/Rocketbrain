# Desktop 0.88.0 격리 설치 후보

2026-12-05. 고정 Code OSS/VSCodium 기반에 Rocketbrain 0.239.0 확장을 포함했다. VSIX 41개 파일의 내용과 ZIP CRC를 검사하고 설치 파일의 버전·크기·SHA-256을 포장 영수증과 대조했다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0880-source-20261205\rocketbrain-0.239.0.vsix` | `7c8bbb2800b4496076fbf86aa3c624dc0c13cdcccb43dd168b8d0ef436224399` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0880-source-20261205\RocketbrainDesktop-0.88.0-win32-x64-setup.exe` | `79720c47c44723a1f58ad952f9612b615af7b174f9c7e9eb2add6efbfd0270e6` |

설치 파일은 **218,750,423바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-0880-source`에 격리 설치했으며 격리 표식과 실행 파일을 확인했다. 설치된 Workbench SHA-256 `0729652d5d55c9245a34be8fb1bb084fd8b2a4df45935385ceabdc4e6497bb90`와 확장 manifest SHA-256 `d13319483b05c4ef422e91f8a784021e226ce0f369d06ee55ac2f6572814fb34`는 포장 영수증과 일치한다. 설치된 확장 bundle SHA-256 `85605db3ac7b46d7b810693867de6feec7438481e52340773cc972281af9010a`는 소스 빌드와 일치한다. 격리 설치 전후 기존 등록 설치 정보는 동일하다.

파일 무결성 검사는 실제 화면 배치·버튼·키 입력 결과를 입증하지 않는다. 잠금 해제 알림 전 원본 IntelliJ·DataGrip이나 Rocketbrain 설치본에 새 입력을 보내지 않았다. 동일 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다.
