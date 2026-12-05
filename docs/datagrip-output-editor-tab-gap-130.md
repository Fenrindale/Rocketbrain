# DataGrip 2026.3 결과를 편집기 탭으로 열기

2026-12-06. 공개 [Database Output](https://www.jetbrains.com/help/datagrip/2026.3/database-output-tool-window.html) 및 [2026.3 변경 사항](https://www.jetbrains.com/datagrip/whatsnew/)과 Rocketbrain 0.127 소스를 대조하고 다음 소스 후보에 결과 편집기 탭을 연결했다. 원본·Rocketbrain 설치본에는 입력하지 않았다.

| 관문 | 원본에서 확인할 동작 | 현재 소스 후보 |
| --- | --- | --- |
| 진입 | Database Output의 선택한 Result와 편집기 안의 결과에서 `Open in Editor Tab`을 연다. | `src/ui/results.js`의 결과 툴바 버튼이 현재 캡처의 `ResultsView.openQueryPanel`에 연결된다. 중앙 편집기 탭을 만들고 선택 결과 하나를 표시한다. |
| 활성 조건 | 결과가 실행 중·오류·읽기 전용·편집 가능·초안 보유일 때 항목 상태를 비교한다. | 완료된 행 결과만 활성화한다. 실행 중이거나 편집 초안·검토·요청이 남으면 비활성화한다. 호스트도 같은 조건을 다시 검사한다. |
| 팝업·결과 | 선택 결과의 이름·행·열·표시 모드·그리드 작업과 원래 Database Output의 관계를 확인한다. | 새 탭에서 같은 캡처·그리드 동작과 편집 메시지를 사용한다. 원래 Output에서는 그 결과를 숨기고 편집 메시지를 거절해 초안의 소유권을 분리한다. 실행 기록은 Output에 남는다. |
| 닫기·복원 | 편집기 탭과 원래 Result 탭을 각각 닫고, 미제출 변경·세션 연결·재열기를 확인한다. | 편집기 탭을 닫으면 결과가 Output으로 돌아간다. 미제출 초안과 닫히는 탭의 마지막 초안 메시지를 복구 대기 상태로 보존한다. 결과 자체를 닫으면 편집기 탭도 닫는다. |

기존 [DataGrip 상세 계약](datagrip-baseline-detailed-contracts-20261202.json)의 결과 탭 항목과 [P0 화면 원장](p0-screen-contracts-provider-audit-20261202.md)에 포함된 요구사항이다. 소스 및 헤드리스 Webview 시험 `test/results.test.js` **48/48**이 통과했다. 원본의 버튼 위치·상황 메뉴·팝업, 실제 편집기 탭의 포커스·닫기·세션 상태를 원본·설치본 동일 입력으로 확인하기 전에는 화면 동등성으로 계산하지 않는다. 동일 입력 수락은 **0건**이다.
