# Desktop 0.75.0 격리 설치 후보

2026-12-04. Enterprise GitHub CLI 로그인과 대형 Gradle 프로젝트의 불완전한 모듈 검토를 합친 소스 후보이다. 내장 확장은 **0.226.0**이며 GitHub Release에는 게시하지 않았다.

| 검수 대상 | 로컬 결과 |
| --- | --- |
| VSIX | `D:\Workspace\Rocketbrain-source-070\rocketbrain-0.226.0.vsix`; SHA-256 `3cfd36de43c25634161d0ed5a67a5631e9fed58dd417390c8351627948f6a28a`; 선언된 41개 파일의 내용과 ZIP CRC 확인 |
| 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0750-source-candidate-20261204\RocketbrainDesktop-0.75.0-win32-x64-setup.exe`; 218,685,145바이트; SHA-256 `8588881ff2e78200c17688b873e11caf7ce349aa8644dae0ed06a9ea4bb1879e`; 설치 파일 버전 0.75.0 확인 |
| 격리 설치 | `D:\Rocketbrain-CodeOSS\qa-install-0750-candidate`; `.rocketbrain-isolated` 표식과 실행 파일 확인 |
| 설치 내용 | 내장 확장 0.226.0, Workbench SHA-256 `b6316358fb80e0cd2aad64536a9ee1454365e6e6f022e63c19c0c0c8579bb9e3`, 내장 manifest SHA-256 `28e4b48c269721a3c4ae03c987be65d7834ef913f920dde117f75d6a774bfafe`가 패키지 영수증과 일치. 내장 `dist/extension.js` SHA-256 `81eed2b01c6301d1584269c37f07bb40cecb89b23a2ce17e5ad62563bf9c74f0`는 이 소스의 빌드 파일과 일치 |

전체 오프라인 시험은 **3,538건 중 통과 3,223건·실행 조건 미충족 315건·실패 0건**이다. 요구사항 원장(216개 기능·184개 흐름·46개 P0 화면), P0 소스 감사(제한적 경로 13개·부분 경로 33개), 추적 파일 공개 검사(4,127개·실패 0개)가 통과했다. 실제 Enterprise 서버의 화면 없는 계정 검증과 저장소 목록 65개 조회가 통과했다. 실제 MySQL·MariaDB를 포함한 이 소스 헤드의 공개 CI 결과는 아직 확인하지 않았다.

비공개 Enterprise 대형 Gradle 프로젝트는 공개 저장소 밖의 사본에서 **선언 17개·존재 15개·누락 2개·루트 후보 31개**를 읽기 전용으로 확인했다. 빌드 스크립트는 실행하지 않았다. Windows 잠금 해제 연락 전이라 Craft Anything CLI로 원본 내부 입력을 새로 관찰하거나 설치본에서 버튼·키·마우스를 누르지 않았다. 원본·설치본 동일 입력 화면 수락 **0/322**, 공급자 연결 수락 **0/357**이며, 사용자 환경의 Java `Ctrl+클릭` 실패 원인은 아직 확인되지 않았다.
