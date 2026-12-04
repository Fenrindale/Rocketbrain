# Desktop 0.96.0 격리 설치 후보

이 후보를 만든 뒤 Windows CI에서 DataGrip 프로젝트 분석의 경로 표기 문제가 발견됐다. 후속 [0.96.1 수정](desktop-0961-source-status-20261205.md)을 기준으로 검증한다.

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반에 Rocketbrain 확장 0.247.0을 포함했다. VSIX 41개 파일의 내용과 ZIP CRC를 검사했다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0960-source-20261205\rocketbrain-0.247.0.vsix` | `83c9e930fb0fd42a294b2da06942fcddf9dfa2a8ee1f9b1d647376a769d7396a` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0960-source-20261205\RocketbrainDesktop-0.96.0-win32-x64-setup.exe` | `4af273d50c53752041df9e1f3ab8fee9f9547870fdabe6ce3643dcf521b7355a` |

설치 파일은 **218,776,518바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-0960-source`에 격리 설치했다. 설치된 Workbench와 내장 확장 manifest 해시는 포장 영수증과 일치하고, 설치된 확장 bundle 해시는 현재 소스 빌드와 일치한다. 등록 설치의 바로가기·제거 정보는 격리 설치 전후 동일했다.

파일 무결성은 버튼·키·마우스 동작의 증거가 아니다. 잠금 해제 알림 전 원본과 설치본에 새 입력을 보내지 않았다. 같은 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다.
