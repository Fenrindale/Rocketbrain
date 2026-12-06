# Desktop 0.104.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.255.0. [소스 범위](desktop-01040-source-status-20261205.md)의 최근 프로젝트, DataGrip TODO·Documentation·SQL 인레이 경로를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01040-source-20261205\rocketbrain-0.255.0.vsix` | `6f580a8a6bf0c8f046f577d7e870e28d1bfb941040854a8f646af3599363ec05` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01040-source-20261205\RocketbrainDesktop-0.104.0-win32-x64-setup.exe` | `1834183eec28d82d34f4dbf0d73220a892596fe87c1260b7a08c512c3f119666` |

설치 파일은 **218,841,158바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-01040-source`에 격리 설치했다. 설치된 Workbench SHA-256 `dbab8a5bb64e50eddd378237dcf23c6099bd06255b6f50950eec20014e45b58e`, 내장 확장 manifest `2eea4b07c4905988167dfa430c0723d608891408ad92d9fdce30fa54660d0ace`, bundle `298dc54b8fd27a8b14bef47b86efed174287b79a026b2b7c4cf22791842a8753`을 확인했다. 앞의 두 파일은 패키지 영수증과, bundle은 VSIX 내부 `extension/dist/extension.js`와 일치했다. 등록 설치·시작 메뉴 버전은 **0.59.0**으로 유지됐다.

전체 로컬 오프라인 시험 **3,822건 중 3,505 통과·317 건너뜀·0 실패**, 통합 집중 시험 **358/358**, 공개 GitHub CI **10/10** 작업 통과를 확인했다. [Windows CI](https://github.com/Fenrindale/Rocketbrain/actions/runs/47480420168)의 오프라인 시험은 **3,791건 중 3,445 통과·346 건너뜀·0 실패**다. 두 실행 환경의 건너뜀 조건과 건수는 별도로 기록한다.

이 검사는 실제 버튼·키·마우스 입력을 검증하지 않는다. 사용자의 잠금 해제 완료 알림 전 원본과 Rocketbrain 설치본에 새 입력을 보내지 않았다. 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. 공개 Release에는 업로드하지 않았다.
