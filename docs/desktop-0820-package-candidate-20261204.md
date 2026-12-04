# Desktop 0.82.0 격리 설치 후보

2026-12-04. 고정 Code OSS/VSCodium 기반과 내장 확장 **0.233.0**을 Desktop **0.82.0**으로 포장했다. 포장 영수증과 파일을 각각 읽어 SHA-256과 크기를 확인했다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0820-source-r2-20261204\rocketbrain-0.233.0.vsix` | `281da319954ade4c48f850c7cde77973d998177f91140f1b78b735a3457fbf40` |
| 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0820-source-r2-20261204\RocketbrainDesktop-0.82.0-win32-x64-setup.exe` | `95345138835d409631273268a7f71c1e89c4128eebf6c07660be88bfa30d1939` |

설치 파일은 **218,720,625바이트**이고 같은 산출물 폴더의 `desktop-package-receipt.json`과 일치한다. `D:\Rocketbrain-CodeOSS\qa-install-0820-source-r2` 격리 설치의 표식과 `product.json`은 Desktop **0.82.0**, 내장 확장 **0.233.0**을 표시한다. 설치된 Workbench SHA-256은 `268757146ed2fcd6e94b3029e0a1781ab0d78d21b2f11660ee9c385ecdd2ecfb`, 내장 확장 manifest는 `9d2be2e28679f65e5d13717e8f88aee8e913bcaf76078fe4249a5babe5e359fa`, bundle은 `0fe0a33113979a55f6fc60a7dc178ff5a79e104cbd2818075eb99daf620cc0a6`이다. Workbench·manifest는 포장 영수증, bundle은 현재 소스 빌드와 각각 일치한다.

포장 로그는 설치 파일 컴파일 성공을 기록한다. 이것은 **패키지 무결성과 버전 확인**이며 앱 화면의 기능 시험은 아니다. 원본 제품과 격리 설치본의 동일 입력 대조는 이번에 하지 않았다. 선택 P0 화면 수락 **0/322**, DB 공급자 연결 수락 **0/357**이다. 0.82 첫 CI는 공개 경로 허용 목록에서 실패했으나 [수정 커밋의 공개 CI](https://github.com/Fenrindale/Rocketbrain/actions/runs/47353537728)는 8개 작업이 모두 통과했다.
