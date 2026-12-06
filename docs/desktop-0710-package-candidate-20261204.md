# Desktop 0.71.0 격리 설치 후보

2026-12-04. Main Menu 동작 탐색·아이콘 변경, Run의 Undock·Float·Window 실시간 상태, GitHub Enterprise SSO 오류 안내와 기존 PostgreSQL 비밀 저장 경로를 합친 소스를 내장 확장 **0.222.0**, Desktop **0.71.0**으로 패키징했다. GitHub Release에는 게시하지 않았다.

| 검수 대상 | 로컬 결과 |
| --- | --- |
| 확장 VSIX | `D:\Workspace\Rocketbrain-source-070\rocketbrain-0.222.0.vsix`; SHA-256 `f4064b2aaf7a5d64ad4219c78e0f63632faf06d9765a8fb5a4b8f0d2091d34a7`; 선언된 41개 파일의 내용과 ZIP CRC 확인 |
| 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0710-source-candidate-20261204\RocketbrainDesktop-0.71.0-win32-x64-setup.exe`; 218,671,065바이트; SHA-256 `a1ce9bf2b8c3d9a5bc246e6709d82fd7d8afa4d2f0f44ff0bd27f6c7ca2a8384` |
| 격리 설치 | `D:\Rocketbrain-CodeOSS\qa-install-0710-candidate`; `.rocketbrain-isolated` 표식과 `Rocketbrain.exe` 확인 |
| 설치 내용 | 제품 0.71.0, 내장 확장 0.222.0, Workbench SHA-256 `1c30943d262175caa0a01e29812b9e1c25956bd476830800c1c55914a4343f33`, 내장 manifest SHA-256 `17b2e6bad3e5b6c1118a4ca5468da4c6705026f79da6e4907ccc8bb8c32cc8fa`가 패키지 영수증과 일치 |

소스 통합 시험은 Workbench·Run·Git 가져오기 **247/247** 통과했다. [PostgreSQL 17.12 실서버 비밀 저장 검증](postgresql-password-074-live.md)과 이전 [MySQL·MariaDB Confirm Drop 실서버 시험](confirm-drop-071-live.md)은 별도 범위다. Craft Anything CLI 0.6.1 실행 파일을 확인했지만 Windows 잠금 해제 알림이 없어 이번 후보의 원본·설치본 화면 입력은 하지 않았다. 화면 수락 **0/322**, DB 공급자 연결 수락 **0/357**이다. 사용자 등록 0.59.0의 Ctrl+클릭 전면 실패와 Enterprise 가져오기 실패는 이 후보의 소스 시험만으로 해결 판정하지 않는다.

직전 소스 헤드의 CI에서 새 화면 `P0-SCREEN-046`을 원본 관찰 색인에 반영하지 않아 Windows 오프라인 시험 한 건이 실패했고, 이 후보에서 색인과 시험을 고쳐 **2/2** 통과했다. 별도 Docker Java 작업은 JDT의 편집 후 진단 대기 시간이 초과돼 실패해 같은 진단 조건을 20초까지 기다리고 실패 시 받은 진단 버전을 출력하도록 바꿨다. 공개 PR #53의 소스 헤드 `4ef31913`에서 CI **10/10**이 통과했다. Windows 오프라인 시험은 **3,456건 중 3,118건 통과·338건 조건부 건너뜀·실패 0건**이었고 Docker Java 작업도 통과했다. 이 CI는 원본·설치본 입력 수락의 근거로 계산하지 않는다.
