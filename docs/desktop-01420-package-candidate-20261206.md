# Desktop 0.142.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.292.0. [소스 범위](desktop-01420-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01420-source-20261206-final\rocketbrain-0.292.0.vsix` | `da7c0691d662a6ee800c3c7c37a8eca08d8bc375b68f80c0826ec1113e5c137b` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01420-source-20261206-final\RocketbrainDesktop-0.142.0-win32-x64-setup.exe` | `b33f5ad6449c9da9b4cc45100f2e239dda1f663b358fa1dda609b90bd86ba3d0` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 **218,995,471바이트**이고 패키징 영수증의 버전·해시·크기와 일치한다. `D:\Rocketbrain-CodeOSS\qa-install-01420-source-final`에 격리 설치했고 내부 `product.json`의 Desktop 0.142.0, 내장 확장 0.292.0, 격리 표식을 확인했다. 설치된 Workbench SHA-256 `34bb9b810765be75e7ba687ddcca74f7c238fe5734d02ab18518fbb87fbf303e`는 영수증과 일치한다. 설치 검사 스크립트는 등록 앱의 바로가기·제거 정보가 전후에 동일한지도 확인했다.

독립 검토 전에 생성한 첫 0.142 패키지는 두 소스 결함을 포함해 설치 후보에서 제외하고 파일을 제거했다. 이 문서의 해시는 수정 후 다시 만든 산출물만 가리킨다. 이 후보는 공개 GitHub Release가 아니다. 원본·설치본의 같은 버튼·키·포인터 입력과 실제 DataGrip 설정 ZIP 검사는 Windows 잠금 해제 완료 통지 후 진행한다. 현재 쌍 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다.
