# Desktop 0.100.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반에 Rocketbrain 확장 0.251.0을 포함했다. VSIX 41개 파일의 내용과 ZIP CRC를 확인했다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01000-source-20261205\rocketbrain-0.251.0.vsix` | `75ebbc585ef864b5f588a3e974b45f34489d98277e322eeb514eb8fda633ad77` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01000-source-20261205\RocketbrainDesktop-0.100.0-win32-x64-setup.exe` | `3d19f20812ed3f4c356353cc3ca3cfa24cea3cf8911409b6d994049901054e39` |

설치 파일은 **218,803,368바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-01000-source`에 격리 설치했다. 패키지의 Workbench SHA-256 `a49ca30cd8d67fe4d101f2342d515588e4cf7acc11661a9d9ebdce4f9ddfa9a0`는 설치본과 일치한다. 설치된 확장 bundle은 현재 소스 빌드와 일치하고 manifest 버전은 0.251.0이다. 격리 설치 절차는 등록 설치의 바로가기·제거 정보를 설치 전후 비교해 변화가 없음을 확인했다.

파일 무결성은 버튼·메뉴·키·마우스 동작의 증거가 아니다. 잠금 해제 알림 전 원본과 설치본에 새 입력을 보내지 않았다. 동일 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. 공개 Release 업로드도 하지 않았다.
