# Desktop 0.105.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.256.0. [소스 범위](desktop-01050-source-status-20261205.md)의 DataGrip Code Folding·Scopes·File Colors·Documentation 경로를 포함한다. File Colors의 32개 Scope 선택과 삭제된 Scope 색 처리 수정 뒤 다시 만든 후보이다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01050r2-source-20261205\rocketbrain-0.256.0.vsix` | `23359f1c6938840e4584b281f79d227a315e3fec071abbd944b7b00ba5ba9df2` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01050r2-source-20261205\RocketbrainDesktop-0.105.0-win32-x64-setup.exe` | `4d34658e0b29daf2b08527f3bcadf1a52dc7b052093f2fbaf33e8a5c631a0448` |

설치 파일은 **218,850,882바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-01050r2-source`에 격리 설치했다. 설치된 Workbench SHA-256 `69cc720368ac1a68a5bb782586c290a599d97b861281ff92b29cff0e28f23a5c`, 내장 확장 manifest `d53a66d4b5474b6205c9cb237a619b34272235feff5f5d7d7c9f997e7bccc982`, bundle `9396d482d9f513719331e5dc0612055c0e7d4ebdd92b65423d468d422e13bdfc`을 확인했다. Workbench와 manifest는 패키지 영수증과, bundle은 VSIX 내부 `extension/dist/extension.js`와 일치했다. 등록 설치·시작 메뉴 버전은 **0.59.0**으로 유지됐다.

이 해시 검사는 실제 버튼·키·마우스 입력을 검증하지 않는다. 사용자의 잠금 해제 완료 알림 전 원본과 Rocketbrain 설치본에 새 입력을 보내지 않았다. 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. 공개 Release에는 업로드하지 않았다.

로컬 전체 오프라인 시험은 **3,838건 중 3,521 통과·317 건너뜀·0 실패**다. 이 실행은 File Colors 마지막 보정 전에 시작했으며, 보정 경로는 이후 집중 시험 **5/5**로 확인했다.

공개 GitHub PR의 소스 커밋 `0b91e1987de0b3e1ba2db58079bfb79ed8c03973`에서 CI **10/10** 작업이 통과했다. [Windows CI](https://github.com/Fenrindale/Rocketbrain/actions/runs/47483941843)의 오프라인 시험은 **3,809건 중 3,463 통과·346 건너뜀·0 실패**다. 로컬과 CI의 건너뜀 조건 및 건수는 별도 결과다.
