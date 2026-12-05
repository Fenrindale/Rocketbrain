# 독립 Desktop 기능표 상태 정정

2026-12-05. 216개 기능표에서 `desktopAssessment`가 현재 패키지의 제외 또는 부분 동작을 명시하는데도 `status: implemented`로 남은 14행을 대조했다. 소스 파일과 과거 실행 기록은 지우지 않고, 현재 Desktop에서 사용 가능한 범위의 상태만 고쳤다.

| 현재 Desktop 판단 | 기능 ID | 정정 |
| --- | --- | --- |
| 패키지에서 제외 | IDEA-115, IDEA-116, IDEA-117, DG-058, DG-089, DG-090, DG-091 | 구현 → 미구현 7행 |
| 일부 경로 또는 설치본 입력만 확인 | IDEA-042, IDEA-071, IDEA-113, IDEA-118, DG-017, DG-072, DG-096 | 구현 → 부분 구현 7행 |

현재 표의 합계는 **구현 182·부분 구현 15·미구현 7·호스트 제공 12**다. 구현 182행도 원본 IntelliJ IDEA/DataGrip과 동등하다는 뜻은 아니다. 원본·현행 Rocketbrain 설치본의 같은 입력 수락은 화면 **0/322**, DB 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. 7개 미구현 행의 별도 확장 소스·시험 이력은 유지하지만, Desktop 패키지에서 호출할 수 없으므로 현재 제공으로 세지 않는다.

`node scripts/audit-desktop-feature-status-099.mjs`는 이 14행과 합계의 역행을 거부한다. `node scripts/audit-feature-evidence-092.mjs --check`는 216행의 공개 근거 경로와 현재 선언 상태를 다시 대조한다. 추가 Desktop 제외 기능의 전수 발견과 원본·설치본 입력 검증은 아직 진행 중이다.
