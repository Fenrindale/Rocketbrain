# Desktop 0.134.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.285.0. [이번 소스 범위](desktop-01340-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01340-source-20261206\rocketbrain-0.285.0.vsix` | `7496ae79dc7f45d818ffd04accad0ace0d2b6100ba136489b91e3713a59f7474` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01340-source-20261206\RocketbrainDesktop-0.134.0-win32-x64-setup.exe` | `c25cf5a00db31b032d362f4c02977f08b0a50efd657a550d7eb042af9200f0fd` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 218,945,513바이트로 업데이트 메타데이터의 파일명·크기·해시와 일치한다. `D:\Rocketbrain-CodeOSS\qa-install-01340-source`에 격리 설치했고 Desktop 0.134.0 및 확장 0.285.0을 확인했다.

설치 Workbench SHA-256 `30624686833d28598017a34302f921e0ed7cfb16510ce5fdfe1ba3098927f464`, 내장 확장 manifest `e6beb162c8343ea655fedd409e5d383d608711b63daeb80fcaf45dc1d7d472ae`, 내장 확장 bundle `0ec54b1a5e266c165e6c8b5010967887ac9a097a475351b9a81580f786e56972`를 기록했다. 등록 앱 0.59.0은 유지됐다.

이 파일은 개발 채널의 서명되지 않은 격리 후보이며 공개 Release에 올리지 않았다. Windows 잠금 해제 완료 통지 전에는 원본 IntelliJ·DataGrip이나 Rocketbrain 설치본에 이번 후보의 버튼·키·포인터 입력을 보내지 않았다. 원본과 설치본의 동일 입력 수락은 아직 0건이다.
