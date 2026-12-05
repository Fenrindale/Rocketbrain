# Desktop 0.109.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.260.0. [소스 범위](desktop-01090-source-status-20261205.md)의 Clone 창 위치·DataGrip Attach와 SQL Server Instance 제한 경로가 들어 있다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01090-source-20261205\rocketbrain-0.260.0.vsix` | `e2cced03c618d73b1017d37f2a30ba984b31ee964ac13d7406486882066ae9d6` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01090-source-20261205\RocketbrainDesktop-0.109.0-win32-x64-setup.exe` | `f4c294eb7951ee910bf3f44839a92d06ca4083d21f0a38dc3ac4231e6ba45a29` |

설치 파일은 **218,862,677바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-01090-source`에 등록 설치본과 분리해 설치했다. 설치된 Workbench SHA-256 `c1e73cf4e88c1b59a5f8c7f4772dfd145625f690327355d9139687f54d1ba8aa`와 내장 확장 manifest `28a27672b6465bae346b571d8ea0f629d23d4275bb01285ee37a4d1ad8171808`는 패키지 영수증과 일치한다. 설치된 확장 bundle `c29993c62f61a5d072c0491f849ae90844887c1fc63403861a914b6094c275ef`는 VSIX 빌드와 같다. 업데이트 메타데이터의 설치 파일 이름·크기·해시도 영수증과 일치한다. 등록 설치본은 **0.59.0**으로 유지됐다.

이는 설치 파일과 내장 소스의 일치 검사다. 원본 프로그램 및 격리 설치본에 같은 버튼·키·마우스 입력을 보내지 않았다. 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. 공개 Release에는 업로드하지 않았다.
