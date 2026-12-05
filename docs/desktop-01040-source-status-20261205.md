# Desktop 0.104.0 소스 상태

2026-12-05. 내장 확장 0.255.0. 원본 IntelliJ·DataGrip과 Rocketbrain 설치본의 같은 입력을 대조한 결과가 아닌 소스 후보 상태다.

| 범위 | 소스에 연결한 경로 | 남은 확인 |
| --- | --- | --- |
| IntelliJ 최근 프로젝트 | Home에서 선택한 원격 최근 프로젝트는 해당 원격 authority로 정확히 열고, 이동·삭제된 로컬 폴더는 Locate Recent Project에서 다시 지정한다. 취소는 기존 기록을 유지한다. | 원본의 팝업·원격 열기·복구 결과와 설치본의 같은 입력 비교. |
| DataGrip TODO | `Editor > TODO`의 패턴·필터 자식 창과 Apply/Cancel, `View > Tool Windows > TODO`와 왼쪽 버튼, 프로젝트·현재 파일·범위 스캔과 F4를 연결했다. 설정 일부 쓰기 실패 시 이전 값을 복원한다. [범위](datagrip-todo-source-104.md) | 원본 필드 배치·도구창 위치·팝업·재시작 비교. 명명 파일 범위, 활성 변경 목록, 전체 미리보기, 양식 스타일은 남음. |
| DataGrip SQL Documentation | SQL 편집기 Ctrl+Q 두 번, 하단 Documentation 도구창, 기록·고정·F4·커서 자동 갱신을 연결했다. [범위](datagrip-sql-documentation-source-104.md) | DB 탐색기 객체·결과 셀 진입, 원본의 첫 팝업·정확한 위치와 설치본 입력 비교. |
| DataGrip SQL Inlay Hints | 확인된 MySQL/MariaDB 전체 카탈로그와 SQL mode가 있는 쿼리 콘솔의 `INSERT ... VALUES` 열 이름만 표시하고 `Editor > Inlay Hints`에서 끄거나 켠다. | 다른 SQL 문맥의 힌트와 원본·설치본 같은 입력 비교. 일반 `.sql` 파일에는 활성 DB 오매핑을 피하기 위해 표시하지 않는다. |
| Java Ctrl+클릭 | [소스·등록 설치본 조사](java-ctrl-click-source-forensics-104.md)에서 등록 0.59.0의 Java 전용 Ctrl+클릭 패치 부재와 0.103.0 격리본의 패치 존재를 확인했다. 현재 소스의 정의 제공자 시험은 통과했다. | 사용자가 경험한 모든 Java 파일 클릭 실패의 실제 창·원인과 설치본 동작은 아직 확정하지 못했다. |
| 요구사항 조사 | IntelliJ 공식 가져오기·신뢰 주제 7개의 본문 흐름을 [기존 26개 가져오기 작업](idea-import-official-body-review-104.md)에 연결하고, 별도 22개 본문을 검토했다. 중복 4개를 제거한 [고유 본문 검토는 308/1,275](idea-official-body-review-overlay-104.md)다. [DataGrip UI Reference 25개 후보의 소스 판정](datagrip-ui-reference-source-delta-104.md)은 전용 경로 일부 9·부분 9·전용 경로 미발견 7이다. | 이 수치는 원본 화면 관찰이나 동등성 완료율이 아니다. 남은 공식 주제 본문과 원본 화면은 계속 조사한다. |

빌드와 이번 변경을 합친 집중 시험 **358/358**, 로컬 전체 오프라인 시험 **3,822건 중 3,505 통과·317 건너뜀·0 실패**, 공개 파일 감사가 통과했다. 공개 GitHub CI **10/10** 작업도 통과했으며 Windows 오프라인 시험은 **3,791건 중 3,445 통과·346 건너뜀·0 실패**다. [VSIX·Windows 설치 파일과 격리 설치본](desktop-01040-package-candidate-20261205.md)의 버전·해시도 확인했다. 이 결과는 설치본의 실제 입력 수락이 아니다.

216행 기능표 집계는 **구현 182·부분 16·미구현 6·호스트 제공 12**로 유지하며 전체 제품 완성률이 아니다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. DataGrip 추가 화면 후보 25개는 기존 P0 분모에 넣지 않았으며 동일 입력 수락 **0/25**다. Windows 등록 설치본은 0.59.0이다. 사용자의 잠금 해제 알림 전에는 원본·Rocketbrain 앱에 새 입력을 보내지 않는다.
