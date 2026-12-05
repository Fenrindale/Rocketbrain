# Desktop 0.108.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.259.0. [소스 범위](desktop-01080-source-status-20261205.md)의 DataGrip 진단 메뉴 두 경로와 코드 검토 수정이 들어 있다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01080r2-source-20261205\rocketbrain-0.259.0.vsix` | `e639c78f4d02b157edf9686932bea9485b7dbcfc9e13e0323b3895a05ea4465f` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01080r2-source-20261205\RocketbrainDesktop-0.108.0-win32-x64-setup.exe` | `bcd87ca7a1a56dbe21378a794ddce86429f4484e6977f3fb859afd49cf275394` |

설치 파일은 **218,861,975바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-01080r2-source`에 격리 설치했다. 설치된 Workbench SHA-256 `5b80e0f44928c07c3b9bc3ac9b42fff4216d9744206dfdfcb3038a91f335126b`와 내장 확장 manifest `08d6a9944dc0e7e1753d99a2184105ba9c0c5cdc9174cf1b91927096388ef5ca`는 패키지 영수증과 일치한다. 설치된 확장 bundle `b821ae0a1f153b8c17ce573af2ee28ceb404bd13aab0f6870a6dab8566289bca`는 수정한 소스의 VSIX 빌드와 같다. 업데이트 메타데이터의 설치 파일 해시도 영수증과 일치한다. 등록 설치본은 **0.59.0**으로 유지됐다.

이 검사는 설치 파일과 내장 소스의 일치만 확인한다. 원본 프로그램 및 격리 설치본에 같은 버튼·키·마우스 입력을 아직 보내지 않았다. 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. 공개 Release에는 업로드하지 않았다.
