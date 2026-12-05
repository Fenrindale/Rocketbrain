# DataGrip 검색·SQL 정보 팝업 화면 후보

2026-12-05. 공식 DataGrip 2026.3의 [검색](https://www.jetbrains.com/help/datagrip/2026.3/search-in-ide.html), [정의 보기](https://www.jetbrains.com/help/datagrip/2026.3/viewing-definition.html), [참조 정보](https://www.jetbrains.com/help/datagrip/2026.3/viewing-reference-information.html)에서 나온 두 흐름을 [행별 관문 원장](datagrip-popup-screen-candidates-111.json)으로 기록했다. 원본과 Rocketbrain 설치본을 조작한 결과가 아니다.

| 제안 화면 ID | 연결한 공식 후보 | 독립 화면으로 분리한 이유 |
| --- | --- | --- |
| `DG-SCREEN-111-SEARCH-EVERYWHERE` | `DG-REQ-CAND-113-SEARCH-EVERYWHERE` | 관련자로 적힌 `P0-SCREEN-020`은 Database 설정·키맵 화면이다. 검색 팝업의 탭, 초점, 범위, 결과 이동을 검증하지 않는다. |
| `DG-SCREEN-111-SQL-CODE-INFO` | `DG-REQ-CAND-113-CODE-INFO-POPUPS` | 관련자로 적힌 `P0-SCREEN-009`는 Query Console 관리 화면이다. 정의·매개변수·문서·타입 팝업의 입력별 결과를 검증하지 않는다. |

각 화면에 기존 P0와 같은 일곱 관문(`entryPoint`, `enabledConditions`, `dialogOrPopup`, `inputAndCancel`, `errorOutcome`, `successOutcome`, `restartOrPersistence`)을 뒀다. JSON의 관문마다 재생할 입력, 눈으로 확인할 결과, 원본·Rocketbrain·동일 입력의 미관찰 상태를 따로 기록했다. 검색은 연결된 객체와 파일·설정·동작 결과, `/tables`, 필터, Find 전송과 초점 복원을 구분한다. SQL 정보는 Ctrl+호버/클릭, Ctrl+Shift+I/P, Ctrl+P/Q와 Explorer·그리드 입력을 서로 다른 팝업 또는 이동 결과로 구분한다.

이번 문서의 두 화면과 **0/14 제안 관문**은 정식 선택 화면 **46개·322관문·동일 입력 수락 0/322**와 별도다. 공식 후보 **175개**와 216행 기능표도 바꾸지 않았다. 원본 설치본에서 각 화면의 진입·조건·위치·포커스·닫기·오류·결과·재시작을 관찰하고 Rocketbrain 설치본에서 같은 입력을 대조한 뒤 중복 여부를 판단한다. 두 화면이 모두 독립 계약으로 승격될 때에만 선택 화면 분모는 **48개·336관문**이 된다. 현재 소스의 검색·SQL 빠른 정의 경로는 [별도 소스 기록](datagrip-search-code-popups-source-111.md)에 있으며, 여기서는 설치본 수락으로 계산하지 않는다.
