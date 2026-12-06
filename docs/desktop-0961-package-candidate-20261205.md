# Desktop 0.96.1 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반에 Rocketbrain 확장 0.247.1을 포함했다. VSIX 41개 파일의 내용과 ZIP CRC를 검사했다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0961-source-20261205\rocketbrain-0.247.1.vsix` | `fdbeb6b307a26eddb9ea80a47d3a35aca6541ff2a2bcf63a58283c652f38cf6f` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0961-source-20261205\RocketbrainDesktop-0.96.1-win32-x64-setup.exe` | `c9bd5fec1f48637d72df0529b91c60fde9b923cd65438eb54f954f8a5f01365c` |

설치 파일은 **218,776,788바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-0961-source`에 격리 설치했다. 설치된 Workbench와 내장 확장 manifest 해시는 포장 영수증과 일치하고, 설치된 확장 bundle 해시는 현재 소스 빌드와 일치한다. 등록 설치의 바로가기·제거 정보는 격리 설치 전후 동일했다.

파일 무결성은 버튼·키·마우스 동작의 증거가 아니다. 잠금 해제 알림 전 원본과 설치본에 새 입력을 보내지 않았다. 같은 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. 공개 커밋 `0d893c55`의 GitHub Actions 워크플로 8개는 모두 통과했다.
