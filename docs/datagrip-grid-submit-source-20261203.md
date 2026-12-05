# DataGrip 결과 그리드 제출 흐름: 소스 구현과 검증

2026-12-05 후속: [0.118 소스](desktop-01180-source-status-20261205.md)에서 사각형 다중 셀 선택의 Revert Selected와 `Ctrl+Alt+Z`를 연결했다. 아래 표는 2026-12-03 당시 범위이며 원본·설치본 입력 수락은 아직 없다.

2026-12-03. 기준은 JetBrains의 [데이터 편집기](https://www.jetbrains.com/help/datagrip/data-editor-and-viewer.html), [변경 제출·되돌리기](https://www.jetbrains.com/help/datagrip/submitting-and-reverting-changes.html), [트랜잭션 모드](https://www.jetbrains.com/help/datagrip/configuring-database-connections.html) 공식 문서다. Craft Anything CLI 0.6.1은 설치 확인에 사용했다. Windows가 잠금 화면에 있어 이번 변경의 IntelliJ/DataGrip 또는 Rocketbrain 설치본 버튼 위치·클릭 결과는 새로 관찰하지 않았다.

| 공식 동작 | 이번 소스 범위 | 남은 차이 |
| --- | --- | --- |
| 결과 그리드 도구막대에서 Submit, Preview Pending Changes, Revert Selected | 결과 그리드 위 편집 도구막대에 세 버튼을 배치하고, SQL 미리보기를 그리드 위 떠 있는 창으로 연다. | 원본 설치본의 정확한 픽셀 위치·View 설정별 위치는 미검증. 다중 셀 사각형 선택 범위의 되돌리기는 미구현. |
| `Ctrl+Enter`로 그리드 변경 제출 | 셀 편집이 끝난 그리드에서 `Ctrl+Enter`가 직접 Submit을 호출한다. 서버는 내부적으로 변경 SQL 생성·행 충돌·보호 검사를 수행한다. | 직접 Submit은 미리보기의 사용자 확인을 강제하지 않는다. 미리보기는 별도 버튼으로 선택할 수 있다. |
| Tx Auto에서 Submit 즉시 확정, Tx Manual에서 Submit 뒤 Commit 또는 Roll Back | Auto/Manual 선택기와 모드별 Commit·Roll Back·Submit and Commit 노출을 추가했다. 수동 모드의 `Ctrl+Alt+Shift+Enter`는 초안 제출과 확정을 함께 수행하며, 초안이 없으면 기존 트랜잭션을 확정한다. | 편집 시작은 기존 안전 정책에 따라 Manual이 기본이다. 열린 트랜잭션에서 Auto로 바꿀 때 Rocketbrain은 명시적 `Roll Back and Switch` 확인을 요구한다. 그리드 안의 트랜잭션 격리 수준 선택기는 없다. |
| `Ctrl+Alt+Z` 선택 되돌리기 | 선택한 셀 또는 행의 로컬 초안을 되돌리는 키와 도구막대 버튼을 연결했다. | 현재 선택 범위는 한 셀 또는 한 행이다. |

`src/results.js`, `src/ui/results.js`, `src/ui/results.css`, `src/table-editor.js`를 수정했다. 세션 새로고침 및 제출 후 서버의 최신 트랜잭션 상태를 화면에 반영해, 실제 수동 트랜잭션 중 Commit 버튼이 꺼지는 결함도 고쳤다. 모드 변경 확인을 취소하면 롤백·모드 변경 명령을 보내지 않는다.

검증:

- `node --test test/results.test.js test/grid-browse.test.js`: 45/45 통과. 키 입력, 버튼 상태, 미리보기, 선택 되돌리기, 모드 변경 취소를 포함한다.
- `node scripts/integration-db.js run --test test/table-editor-ui.test.js`: MariaDB 11.4.8 일회용 서버 1/1 통과.
- `node scripts/integration-mysql.js run --test test/table-editor-ui.test.js`: MySQL 8.4.13 일회용 서버 1/1 통과.

두 실서버 검증은 별도 관찰 연결에서 Auto 제출 직후 값이 보이고 Manual 제출 후 Commit 전에는 보이지 않는 것, Roll Back 후 원래 값이 남는 것, 결합 제출·Commit 후 값이 보이는 것을 확인했다. 테스트는 소유 표시가 있는 새 일회용 서버를 만들고 종료 시 해당 데이터 폴더를 제거한다. 설치본 UI 검증은 이 소스 테스트에 포함되지 않는다.
