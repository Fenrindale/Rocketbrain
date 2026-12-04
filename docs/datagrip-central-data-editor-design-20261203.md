# DataGrip 테이블 데이터 편집기: 중앙 탭 계약 (2026-12-03)

## 근거와 현재 차이

[DataGrip 2026.3 Data editor and viewer](https://www.jetbrains.com/help/datagrip/data-editor-and-viewer.html)는 Database Explorer에서 객체를 더블클릭하거나 선택 후 `F4`를 누르면 **중앙 Data editor tab**으로 열린다고 설명한다. 같은 문서는 SQL 콘솔 쿼리 실행 결과가 **하단 Database Output의 Result 탭**에 열린다고 구분한다. [View data](https://www.jetbrains.com/help/datagrip/tables-view-data.html)도 테이블·뷰·가상 뷰 더블클릭 결과를 중앙 데이터 편집기 탭으로 명시한다. 테이블 선택 한 번 클릭은 새 탭을 만들지 않는 원본 설치본 직접 관찰을 [이전 기록](datagrip-table-selection-round-20261203.md)에 남겼다. 원본의 중앙 탭 세부 위치·툴바·재열기·닫기 동작은 Craft Anything CLI로 다시 직접 기록해야 한다.

현재 `src/database-workbench.js`의 `openTable`은 `openSql`로 `SELECT * FROM ... LIMIT ...` untitled SQL 문서를 중앙에 만들고, `results.show()`로 하단 Database Output을 연 다음 `tableEditor.open`으로 그리드를 넣는다(1238~1261행). 첫 0.41 격리 설치본의 `after-double-click.png`에도 중앙에는 SQL 본문, 하단에는 결과 패널이 보인다. 입력을 연결한 것과 데이터 편집기의 화면·탭 소유권을 구현한 것은 별개의 판정이다. `DG-095`는 부분 구현이다.

## 코드 경로와 필요한 분리

| 경로 | 현재 역할 | 중앙 탭 구현에 필요한 변경 |
| --- | --- | --- |
| `src/database-workbench.js` `openTable`, `bind`, `withSession` | 테이블 열기를 SQL 문서에 결합하고 문서 URI로 서버 세션을 보유 | 테이블용 독립 세션을 열고 중앙 탭을 생성한다. SQL 문서와 하단 패널을 자동 생성하지 않는다. 연결 epoch·객체 신선도 검사는 유지한다. |
| `src/table-editor.js` `open`, `handle`, `forget` | 테이블 스냅샷, 페이지, 편집·Tx 상태를 결과 ID에 연결 | 현재 그리드/검토 로직을 재사용하되 중앙 탭의 생명주기와 세션을 연결한다. 닫을 때 미제출 초안·활성 Tx·미확정 상태를 처리한다. |
| `src/results.js` `ResultsView` | 결과 이력과 **단일** 하단 `WebviewView`(`this.view`, `viewReady`)를 함께 소유 | 서버 결과 모델과 표시 표면을 나눈다. SQL 결과는 하단 표면, 테이블 데이터는 중앙 `WebviewPanel`의 단일 소유 레코드로 보낸다. 각 메시지가 자신의 표면·결과 ID에만 작용하도록 검증한다. |
| `src/ui/results.js`, `src/ui/results.css` | 웹뷰 로컬에 셀 초안·선택·그리드 보기 상태를 저장하며 하단 Output/Plan/Result 전체 UI를 그림 | 같은 그리드 기능을 중앙 탭에서 재사용하되 Output·Plan·SQL 결과 이력 줄은 테이블 탭에서 숨긴다. 한 결과를 두 웹뷰에서 동시에 편집하지 않는다. |
| `desktop/keyboard-defaults.cjs`, `src/db/connection-profiles-vscode.js` | Database Explorer의 `F4`를 `openSelectedTable`로 전달 | 입력 경로는 유지하고 `openTable`의 결과 표면만 바꾼다. 그리드 안의 `F4` 관련 행 이동과 충돌을 확인한다. |

`ResultsView`의 `send`, `activateResult`, `actionContext`, `closeResult`와 `onDidReceiveMessage`는 현재 `this.view` 및 전역 `selectedResultId`를 참조한다. 중앙 패널을 하나 더 생성해 같은 이력을 무조건 전송하면 두 웹뷰의 로컬 초안이 갈라지고, 다른 표면의 결과 ID를 조작할 수 있다. 표면별 결과 소유권, 메시지 검사, 닫기 순서, 중앙 탭 재사용 키를 먼저 구현해야 한다. PostgreSQL의 별도 `src/db/postgresql-grid-vscode.js`는 중앙 패널이지만 단일 셀 검토 UI만 갖고 있어 MySQL/MariaDB의 스냅샷·편집 기능을 대체하지 못한다.

## 최소 수용 기준

1. 소유 MySQL·MariaDB 연결에서 탐색기 테이블 한 번 클릭은 행만 선택한다. 더블클릭·`F4`·Edit Data는 같은 중앙 데이터 편집기 탭을 연다. 중앙 SQL 텍스트 문서나 하단 Database Output을 자동 생성하지 않는다.
2. 중앙 탭에 테이블 이름, 열 이름, 실제 행과 데이터 편집기 툴바가 보인다. 같은 객체를 다시 열 때의 탭 재사용·포커스 결과는 원본 CLI 직접 관찰과 대조해 확정한다. 다른 테이블은 독립 탭이다.
3. 중앙 그리드의 셀 수정, 미제출 초안 미리보기, Submit 및 Commit을 소유 서버에 반영하고 다시 읽어 확인한다. 탭 닫기·연결 변경 중 초안과 Tx를 조용히 버리지 않는다. 서버 세션 소유권과 미확정 상태는 Manage Console Sessions에서 확인·해결할 수 있어야 한다.
4. SQL 콘솔의 `Ctrl+Enter` 결과는 계속 하단 Database Output의 Result 탭에 나타난다. 중앙 테이블 탭을 열어도 기존 쿼리 결과의 선택·초안·세션을 바꾸지 않는다.
5. 실제 설치본에서 원본과 같은 입력을 눌러 탭 위치, 내용, 포커스, 툴바와 그리드 편집을 화면·상태 기록으로 확인한다. 원본에서 아직 확인하지 않은 재열기·닫기 동작을 동등성 완료로 세지 않는다.

## 0.42 소스 구현과 검증

MySQL·MariaDB 테이블의 `rocketbrain.openTable`은 SQL 문서를 만들지 않고 독립 `table-*` 서버 세션과 중앙 `rocketbrain.tableData` 탭을 연다. 같은 연결 epoch·스키마·테이블을 다시 열면 탭과 결과 ID를 재사용한다. 테이블 결과는 하단 Database Output의 SQL 결과 이력에 나타나지 않는다. SQL 콘솔의 결과 경로는 그대로 하단에 남는다. 중앙 탭은 기존 그리드·페이지·필터·편집 툴바를 사용하며, 탭을 닫을 때 미제출 초안이나 활성 거래가 있으면 세션을 유지해 다시 열거나 Manage Console Sessions에서 처리할 수 있다. 보통 크기의 초안은 확장 호스트가 받아 새 탭에서 복원한다.

`node --test test/table-data-panel.test.js test/results.test.js test/database-explorer-context.test.js`는 57/57 통과했고 `node scripts/build.js`도 통과했다. `test/table-data-panel-integration.test.js`는 소유 MySQL 8.4.13과 MariaDB 11.4.8에서 각각 중앙 탭의 실제 행 수정 → 탭 재열기와 초안 복원 → Submit and Commit → 별도 서버 연결로 행 확인을 통과했다. 두 서버는 격리 테스트 과정에서 준비·종료했다.

추가 검토에서 숨긴 탭의 늦은 `draftChanged`가 버려지고 복구 한도 초과 초안이 재열기 뒤 폐기조차 되지 않는 경로를 찾았다. 이제 같은 패널에서 이미 발송한 상태 메시지는 숨김·닫힘 뒤에도 사용자가 복원하거나 폐기하기 전까지 수신한다. 편집 가능 서버 세션은 탭을 닫아도 보수적으로 유지한다. 새 셀·대량 초안은 900,000바이트 복구 한도를 넘기기 전에 거절하며, 이전에 한도를 넘은 초안은 재열기 화면에서 명시적으로 폐기할 수 있다. Manage Console Sessions에서 이 탭 세션을 닫을 때는 로컬 초안과 쓰기 가능 상태를 확인한다. 소유 MySQL·MariaDB에서 복구 불가 초안의 명시적 폐기와 한도 초과 입력 거부까지 브라우저·실서버 검사로 확인했다. OS가 웹뷰 메시지를 아예 전달하지 않고 프로세스를 끝내는 경우의 값 복원은 보장하지 않는다.

탭을 즉시 재열어 구 패널의 메시지가 뒤늦게 도착하는 경우에도 새 탭은 편집을 잠그고 초안을 반영한다. 사용자가 복원된 초안을 계속 쓰거나 명시적으로 버린 뒤 잠금을 푼다. 소유 MySQL·MariaDB에서 즉시 재열기, 늦은 메시지 반영, 복원 선택과 빈 초안 폐기를 브라우저·실서버 검사로 확인했다.

이 검증은 실제 Rocketbrain 설치본의 중앙 탭 위치·포커스·툴바를 확인한 것이 아니다. 원본 DataGrip에서는 캐시된 테이블을 `F4`로 연 뒤 서버 연결이 거절되어도 중앙 데이터 탭을 유지하고 그리드에 연결 오류를 표시했다. 이 기록 당시 Rocketbrain은 이 실패 경로에서 탭을 닫았다. 닫기·재열기의 원본 동작과 설치본 입력도 추가 확인이 필요하다. SQLite 데모와 연관 행 미리보기는 아직 기존 SQL/하단 결과 경로를 사용한다. 테이블 탭은 최대 12개다. 따라서 DG-095와 전체 화면 동등성은 부분 구현으로 유지한다.

후속 소스 변경: [연결 거부 후 중앙 탭 유지](datagrip-connection-failure-central-tab-099.md)는 최초 테이블 세션 연결 실패도 탭 안에 표시한다. 이 변경의 설치본 동일 조건 검증은 아직 하지 않았다.
