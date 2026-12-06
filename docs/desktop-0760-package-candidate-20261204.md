# Desktop 0.76.0 격리 설치 후보

2026-12-04. 내장 확장 버전은 **0.227.0**이다. 이 후보는 원본 IntelliJ IDEA·DataGrip과 설치본의 같은 입력 화면 수락 전이며 GitHub Release에는 게시하지 않았다.

| 검수 대상 | 로컬 결과 |
| --- | --- |
| VSIX | `D:\Workspace\Rocketbrain-source-070\rocketbrain-0.227.0.vsix`; SHA-256 `8983b397decf404992f98c2a0f70fdc489ee3f0318e85546bb3c970ec5d314f1`; 선언된 41개 파일의 내용과 ZIP CRC 확인 |
| 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0760-source-candidate-20261204\RocketbrainDesktop-0.76.0-win32-x64-setup.exe`; 218,686,718바이트; SHA-256 `aa15b95a7cc4f2823908433073644a22a8975f0aedbe542751e49ef06d8d0910` |
| 격리 설치 | `D:\Rocketbrain-CodeOSS\qa-install-0760-candidate`; 독립 설치 표식과 실행 파일 확인 |
| 설치 내용 | Desktop 0.76.0·확장 0.227.0, Workbench SHA-256 `ebe99f56c82c3d0e8c9ef59dfa266d04f6eeddbc2b4b379da830b14df6ddf9f3`, 내장 manifest `e27efb8de6780e629042fa61c513b7dccf27b630e1b922bbd66f90e062d1fea4`, 확장 번들 `6043ef8034f21c979009926cbf2997e9ba8232974feaa2be00e9b16f594c7a1c`; 영수증·현재 빌드 파일과 일치 |

초기 전체 병렬 로컬 시험은 **3,666건 중 통과 3,233건·조건부 건너뜀 426건·실패 7건**으로 종료됐다. 새 Theme 명령의 이전 테스트 기대값 1건은 고쳐 Workbench 전체 **213/213 통과**를 재확인했다. 여러 파일이 소유 MySQL ZIP 캐시에 동시에 기록한 경쟁과 이 Windows HDD의 90초·300초 임시 서버 시험 제한을 분리해, 소유 서버 초기화와 분산 DDL 시험의 Windows 제한만 늘렸다. MySQL·MariaDB 중앙 연결의 Test→Apply→재열기와 권한 사전 점검은 순차 재실행에서 통과했다.

제한 조정 후 같은 실제 MySQL·MariaDB에서 원자적 DDL 경계 시험과 공간 인덱스 분산 조정 시험이 통과했다. 첫 분산 조정 시험은 열 가지 하위 사례 중 **아홉 가지 통과, 한 가지 실패**였다. 커밋 결정 뒤 작업자가 끊긴 사례의 완료 복구가 `ROCKETBRAIN_TIMEOUT`으로 `needs-recovery`를 반환했고, 다른 참가자의 정상 변경을 보존해야 하는 최종 단언에 도달하지 못했다. 세 파일의 첫 순차 재실행 합계는 상위·하위 시험 **17건 중 15건 통과·2건 실패(실패한 하위 사례와 그 부모)**였다. 이후 같은 실패 사례의 단독 재실행 네 번과 원본 분산 조정 파일 전체 순차 재실행 **11/11**이 통과했다. 전체 재실행은 353.96초였고 8초 이상 느린 SQL이나 `ROCKETBRAIN_TIMEOUT`은 계측되지 않았다. 최초 실패의 SQL과 잠금 상태를 포착하지 못했으므로 원인은 아직 미확정이며, 초기 실패를 통과로 덮어쓰지 않는다.

비공개 Enterprise 대형 Gradle 프로젝트의 별도 격리 오프라인 JDT 실행은 플러그인 미해결로 전체 모델 가져오기에 실패했다. 단일 실제 Java 파일의 JDT 심벌 응답만 확인했다. Windows 잠금 해제 연락 전이라 Craft Anything CLI로 원본 버튼·팝업에 새 입력을 보내거나 설치본에서 버튼·키·마우스를 누르지 않았다. 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 연결 **0/357**이다. 사용자 환경의 모든 Java `Ctrl+클릭` 실패 원인도 미확정이다.
