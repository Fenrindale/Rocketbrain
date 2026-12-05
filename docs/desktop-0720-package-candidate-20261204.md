# Desktop 0.72.0 격리 설치 후보

2026-12-04. Java Project의 `Space` 팝업 미리보기, Search Everywhere Text → Find의 선택 필터 전달, PostgreSQL 단일 셀 커밋 후 그리드 갱신을 합친 소스를 내장 확장 **0.223.0**, Desktop **0.72.0**으로 패키징했다. GitHub Release에는 게시하지 않았다.

| 검수 대상 | 로컬 결과 |
| --- | --- |
| 확장 VSIX | `D:\Workspace\Rocketbrain-source-070\rocketbrain-0.223.0.vsix`; SHA-256 `4cd008277ee678f9a6e0f3876b9a908b8c1ce5738afec49ec332bfe6f5167ff7`; 선언된 41개 파일의 내용과 ZIP CRC 확인 |
| 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0720-source-candidate-20261204\RocketbrainDesktop-0.72.0-win32-x64-setup.exe`; 218,672,705바이트; SHA-256 `c2f4375f2ba230710c69004f95cfcf3a4737b4d59370653aad9dc81a95d0f175` |
| 격리 설치 | `D:\Rocketbrain-CodeOSS\qa-install-0720-candidate`; `.rocketbrain-isolated` 표식과 `Rocketbrain.exe` 확인 |
| 설치 내용 | 제품 0.72.0, 내장 확장 0.223.0, Workbench SHA-256 `0e2323ff8ceb0518b2a0b4b43889c18f45ab74f53480c853e60d747079fa82a4`, 내장 manifest SHA-256 `67fa4d07c1698610b8f1f8d7ceaa69359044000c4f0399a09a63ad39100d7fe4`가 패키지 영수증과 일치 |

통합 소스 시험은 Workbench·Project·PostgreSQL 그리드·Search Everywhere·Git Clone·Java Run **278건 중 277건 통과·조건부 건너뜀 1건·실패 0건**이었다. 별도 소유 PostgreSQL 17.12 서버에서 백엔드의 기존 커밋·롤백 시험 **5/5**를 다시 통과했다. 새 그리드 화면 갱신 분기는 합성 웹뷰 시험에 한정한다. 빌드, P0 소스 감사, 요구사항 원장 일관성 검사가 통과했다.

Windows 잠금 해제 연락을 기다리는 동안 원본 IntelliJ·DataGrip과 이번 Rocketbrain 설치본에 같은 화면 입력을 하지 않았다. 동일 조건 화면 수락은 **0/322**, DB 공급자 연결 수락은 **0/357**이며 사용자 환경의 Ctrl+클릭 전면 실패와 Enterprise 가져오기 실패도 해결로 판정하지 않는다. [Project 범위](idea-project-preview-popup-source-20261203.md) · [Search 범위](idea-search-everywhere-scope-source-20261203.md) · [PostgreSQL 범위](postgresql-grid-refresh-076-source.md)
