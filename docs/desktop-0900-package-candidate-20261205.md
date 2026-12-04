# Desktop 0.90.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반에 Rocketbrain 0.241.0 확장을 포함했다. VSIX 41개 파일의 내용·ZIP CRC, 설치 파일 버전·크기·SHA-256을 포장 영수증과 대조했다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0900-source-20261205\rocketbrain-0.241.0.vsix` | `8d2f4efafdf69df589020e64b00e488fd318597dabb4bede2dc34bca811846f4` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0900-source-20261205\RocketbrainDesktop-0.90.0-win32-x64-setup.exe` | `e25d3172f203c74266f038ccb5c8a71ae6a161d30410857b385f8d7dee9905f1` |

설치 파일은 **218,754,359바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-0900-source`에 격리 설치했으며 등록 설치 정보는 전후 0.59.0으로 동일하다. 설치본 Workbench SHA-256은 `a496f2febaa47536887770df7b477518cfcb1a3affcd71b363f4371409a65a6c`, 내장 확장 manifest SHA-256은 `ce7823d1db0265fe291b4168490c4d855f5c2ede0fd02e252d29ed1f9cf71563`으로 포장 영수증과 같다. 설치본 내장 확장 bundle SHA-256 `7a97a98b4e380c8289d1600d59d5fa98c3fc67c78d463d9b1f7fb3e4fc8e543b`는 소스 빌드와 같다. 격리 설치 표식도 확인했다.

파일 무결성은 화면·버튼·키 입력 결과를 입증하지 않는다. 사용자 잠금 해제 알림 전 원본과 설치본에 새 입력을 보내지 않았다. 같은 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다.
