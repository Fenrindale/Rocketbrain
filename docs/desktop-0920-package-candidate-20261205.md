# Desktop 0.92.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반에 Rocketbrain 확장 0.243.0을 포함했다. VSIX 41개 파일의 내용과 ZIP CRC를 검사했고 설치 파일의 크기·SHA-256은 포장 영수증과 일치한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0920-source-20261205\rocketbrain-0.243.0.vsix` | `000060eb477818f68f3f33ecaee500e4c648acaa754a669df846315dba752ff6` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0920-source-20261205\RocketbrainDesktop-0.92.0-win32-x64-setup.exe` | `3c4cfde0226299e4746bc34b4060d511813539fc78ebf0f9503c5af1fd1e7ede` |

설치 파일은 **218,760,448바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-0920-source`에 격리 설치했고 `.rocketbrain-isolated` 표식이 있다. 설치본 Workbench와 내장 확장 manifest 해시는 포장 영수증과 일치하고, 설치본 확장 bundle 해시는 현재 소스 빌드와 일치한다. Windows 등록 설치 정보는 설치 전후 **0.59.0**으로 같았다.

파일 무결성은 버튼·키·마우스 동작의 증거가 아니다. 사용자 잠금 해제 알림 전 원본과 설치본에 새 입력을 보내지 않았다. 같은 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다.
