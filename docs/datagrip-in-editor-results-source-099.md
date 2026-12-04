# DataGrip 편집기 내부 결과 위치: 소스 구현 범위

2026-12-05. [DataGrip 2026.3 Output and Results](https://www.jetbrains.com/help/datagrip/2026.3/output-and-results.html)은 `Show results in: Editor`를 쿼리 바로 아래의 코드 편집기 내부 위치로 정의한다. [Query results](https://www.jetbrains.com/help/datagrip/2026.3/viewing-query-results.html)는 편집기 내부 결과에서도 그리드를 편집하고, 복수 결과를 위아래로 표시할 수 있다고 설명한다.

고정된 Code OSS 1.143.1 소스의 [`IViewZone`](https://raw.githubusercontent.com/microsoft/vscode/1.143.1/src/vs/editor/browser/editorBrowser.ts)은 코드 줄 사이에 높이를 예약하고, [`IOverlayWebview`](https://raw.githubusercontent.com/microsoft/vscode/1.143.1/src/vs/workbench/contrib/webview/browser/webview.ts)은 같은 웹뷰를 다른 위치에 다시 고정해 내부 상태를 유지한다. Rocketbrain은 실행된 SQL의 끝 줄을 기록하고, SQL 편집기의 view zone에 기존 결과 그리드 웹뷰를 배치한다. 그리드에는 모든 결과 기록을 보유시켜 다른 파일의 편집 초안을 유지하고, 현재 파일·세션의 결과 탭만 표시한다. 결과 탭을 선택하거나 닫으면 해당 쿼리 아래로 다시 고정하거나 영역을 닫는다. 편집 중인 SQL 위에 줄을 추가하거나 삭제하면 결과 위치의 줄도 갱신한다.

설정 전환은 기존 결과가 실행 중이거나 편집 초안·미확정 트랜잭션을 보유한 경우 차단한다. 편집기 파일을 바꿀 때는 동일한 웹뷰를 재사용해 로컬 그리드 편집 상태를 유지한다. SQL 연결 대기 중 탭을 바꿔 앵커 없는 결과가 먼저 일반 패널에서 편집된 경우, 그 패널에 미완료 작업이 남아 있으면 첫 인라인 웹뷰 생성을 보류한다. `Services`와 `Database Output`은 이전 도구창 배치를 사용한다. `Editor` 선택 시 Database Output은 로그 전용으로 표시하고, 해당 패널의 로그 지우기·세션 관리·계획 보기만 받는다. Alt+8로 Output을 열어도 인라인 그리드가 편집 상태의 주인이며, Output 패널은 제출·검토·결과 닫기를 처리하지 않는다. 오버레이는 활성 SQL 편집기 창에 생성한다. 초안을 가진 오버레이를 다른 창으로 옮겨야 할 때는 기존 창의 상태를 보존하고 사용자에게 원래 창으로 편집기를 돌리라고 알린다.

**남은 차이:** 현재 편집기 내부에는 선택한 결과를 한 번에 하나만 표시한다. DataGrip 문서의 여러 결과를 세로로 동시에 놓는 기능과 파일별 In-Editor Results 토글은 구현되지 않았다. Database Output 로그는 결과 웹뷰의 로그 전용 인스턴스로 보여 주므로, 원본의 독립된 로그·결과 창 구성과 완전히 같지 않다. 초안을 보존하면서 보조 창을 가로지르는 재배치는 지원하지 않는다. 이 결과 위치는 부분 구현으로 센다.

소스 시험은 편집기 view zone 생성·재배치, 보조 창 소유, 웹뷰 재사용, 파일·세션별 표시, 다른 파일로 전환한 뒤 초안 복원, Output 패널의 읽기 전용 결과, 결과 탭 닫기, 초안 중 위치 변경 차단, SQL 줄 편집 후 앵커 갱신을 확인한다. 브라우저 시험은 실제 그리드에서 행을 임시 저장한 뒤 파일과 Output을 바꾸고 되돌아왔을 때 초안이 남는지 확인한다. 통합 브랜치에서 `node --test test/results.test.js test/sql.test.js test/desktop-workbench.test.js`는 299/299 통과했고 `node scripts/build.js`도 통과했다. Windows 잠금 해제 알림 전이라 원본 DataGrip과 설치된 Rocketbrain에는 새 GUI 입력을 하지 않았고, 실제 화면 위치·편집 조작의 동등성은 검증하지 않았다.
