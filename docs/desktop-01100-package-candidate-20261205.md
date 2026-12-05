# Desktop 0.110.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.261.0. [소스 범위](desktop-01100-source-status-20261205.md)의 Run Anything 포인터 보조키와 툴바 즉시 추가 경로가 들어 있다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01100-source-20261205\rocketbrain-0.261.0.vsix` | `bec8035455b49a511692c776603b03e21f0882317524d74b4f2d363422d1d8a6` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01100-source-20261205\RocketbrainDesktop-0.110.0-win32-x64-setup.exe` | `559fe222ca6e98b8b04e875bf6c68bb4894241ca6aadace1ea5eb577a800b352` |

설치 파일은 **218,863,336바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-01100-source`에 등록 설치본과 분리해 조용히 설치했다. 설치된 Workbench SHA-256 `f7684ae65d5ce50d9dcd2c0f56e3be159396b604ae23c6a9829c32ce509f60c4`와 내장 확장 manifest `7f255a9c033a8bf13fe7946fdb4ac48d99d91a15dc8cf112c3fdd804219c63cf`는 패키지 영수증과 일치한다. 설치된 확장 bundle `c29993c62f61a5d072c0491f849ae90844887c1fc63403861a914b6094c275ef`는 빌드 출력과 같다. 업데이트 메타데이터의 설치 파일 이름·크기·해시도 영수증과 일치한다. 격리 설치 과정에서 등록된 0.59.0의 바로가기·제거 등록은 변경되지 않았다.

이는 설치 파일과 내장 소스의 일치 검사다. 원본 프로그램 및 격리 설치본에 같은 버튼·키·마우스 입력을 보내지 않았다. 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. 공개 Release에는 업로드하지 않았다.
