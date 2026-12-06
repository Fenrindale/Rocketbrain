# DataGrip 세부 수락 백로그 35개

2026-12-06 공식 문서 기반 요구사항 초안. [기계 검증 원장](datagrip-35-acceptance-backlog-158.json)은 [75페이지 대응표](datagrip-75-flow-map-158.json)에서 `needs-specific-contract`로 분류된 35개 흐름을 모두 포함한다. 각 항목에 진입점, 시작 조건, 사용자 동작, 표시 화면, 취소·오류·성공·재열기 결과와 공식 HTML URL·기록된 SHA-256을 연결했다. 문서가 설명하지 않은 결과는 `unknown-from-official-text`로 둔다.

| 백로그 순서 | 흐름 수 |
| --- | ---: |
| DB 탐색기·SQL 편집기·결과 그리드·프로젝트의 직접 조작 | 17 |
| 프로젝트·앱 화면과 설정 | 14 |
| 선택적 명령행 도구 | 4 |

공식 본문에 표시 영역이나 상대 위치가 적힌 흐름은 9개다. 다른 화면 23개의 정확한 팝업·도구창 위치는 문서만으로 확정할 수 없다. 앱 내부 팝업이 없는 명령행 흐름 3개에는 위치 항목을 적용하지 않았다. 취소 결과는 7개, 오류·부정 결과는 9개, 재열기 결과는 3개에서만 문서 근거를 찾았다. 성공 결과는 35개 모두에 문서 근거가 있다. 설정 파일의 저장 위치나 재시작 안내는 `persistenceNotes`에 남기고, 재열기 결과로 임의 승격하지 않았다.

예를 들어 [그리드 셀 SQL 표현식](https://www.jetbrains.com/help/datagrip/2026.3/cells.html)은 셀 메뉴·Value Editor의 모드와 서버 제출 결과가 설명되어 있지만, 이 흐름의 취소·실패·재열기 결과는 확정하지 않았다. [Confirm Drop](https://www.jetbrains.com/help/datagrip/2026.3/confirm-drop-dialog.html)은 진입 메뉴, 확인 창, SQL 미리보기와 실행·콘솔 전달을 설명한다. 취소 후 객체 상태와 권한 실패 화면은 이 문서에 없어 미확인이다. [프로젝트 분석](https://www.jetbrains.com/help/datagrip/2026.3/project-analysis.html)은 하단 상태 표시와 Processes 창, 중단 가능 여부를 명시한다.

원장은 화면 구현 완료율이 아니다. 정확한 원본 화면 위치와 원본·Rocketbrain 설치본의 같은 입력 검증은 모두 0건이다. `node scripts/build-datagrip-35-acceptance-backlog-158.mjs`가 35개 ID, 우선순위, 본문 URL·해시, 누락된 결과의 명시 여부와 생성 원장의 변동을 검사한다.

`DG-NEW-SQL-EXTRACT-REFACTOR`의 테이블 함수 추출은 [공급자 범위·현재 구현 격차 점검](datagrip-extract-routine-audit-153.md)에 따로 기록했다. 2021.3 공개 지원 목록과 2026.3 원본 화면에서 확인할 사항을 구분한다.
