# DataGrip 편집기 내부 결과 위치: 소스 구현 범위

2026-12-05. [DataGrip 2026.3 Output and Results](https://www.jetbrains.com/help/datagrip/2026.3/output-and-results.html)은 `Show results in: Editor`를 쿼리 바로 아래의 코드 편집기 내부 위치로 정의한다. [Query results](https://www.jetbrains.com/help/datagrip/2026.3/viewing-query-results.html)는 편집기 내부 결과에서도 그리드를 편집하고, 복수 결과를 위아래로 표시할 수 있다고 설명한다.

고정된 Code OSS 1.143.1 소스의 [`IViewZone`](https://raw.githubusercontent.com/microsoft/vscode/1.143.1/src/vs/editor/browser/editorBrowser.ts)은 코드 줄 사이에 높이를 예약하고, [`IOverlayWebview`](https://raw.githubusercontent.com/microsoft/vscode/1.143.1/src/vs/workbench/contrib/webview/browser/webview.ts)은 웹뷰를 그 영역에 고정한다. Rocketbrain은 실행된 SQL의 끝 줄을 기록하고 결과마다 별도의 view zone과 웹뷰를 만든다. 같은 파일에서 두 문장을 실행하면 [공식 문서의 두 결과 화면](https://resources.jetbrains.com/help/img/idea/2026.3/db_view_two_result_sets_in_the_editor.png)처럼 두 그리드를 각 SQL 문장 아래에 함께 배치한다. 각 웹뷰는 자신의 결과 ID만 표시하고 브라우저 내부 편집 초안을 독립적으로 보유한다. 모든 결과 기록은 각 웹뷰에 전달해 파일 전환이 초안을 정리하지 않도록 한다. 결과가 닫히거나 재사용·기록 한도 때문에 제거될 때만 해당 웹뷰를 폐기한다. 편집 중인 SQL 위에 줄을 추가하거나 삭제하면 각 결과 위치의 줄도 갱신한다.

설정 전환은 기존 결과가 실행 중이거나 편집 초안·미확정 트랜잭션을 보유한 경우 차단한다. 편집기 파일을 바꿀 때는 각 결과의 웹뷰를 재사용해 로컬 그리드 편집 상태를 유지한다. SQL 연결 대기 중 탭을 바꿔 앵커 없는 결과가 먼저 일반 패널에서 편집된 경우, 그 패널에 미완료 작업이 남아 있으면 첫 인라인 웹뷰 생성을 보류한다. `Services`와 `Database Output`은 이전 도구창 배치를 사용한다. `Editor` 선택 시 Database Output은 로그 전용으로 표시하고, 해당 패널의 로그 지우기·세션 관리·계획 보기만 받는다. Alt+8로 Output을 열어도 인라인 그리드가 편집 상태의 주인이며, Output 패널은 제출·검토·결과 닫기를 처리하지 않는다. 오버레이는 활성 SQL 편집기 창에 생성한다. 다른 창으로 옮겨야 할 때는 기존 창의 웹뷰와 초안을 유지하고 사용자에게 원래 창으로 편집기를 돌리라고 알린다.

**남은 차이:** DataGrip의 파일별 In-Editor Results 토글은 구현되지 않았다. Database Output 로그는 결과 웹뷰의 로그 전용 인스턴스로 보여 주므로 원본의 독립된 로그·결과 창 구성과 완전히 같지 않다. 초안을 보존하면서 보조 창을 가로지르는 재배치는 지원하지 않는다. 실제 설치본에서 두 결과의 화면 배치와 편집 조작을 검증하기 전까지 이 결과 위치는 부분 구현으로 센다.

소스 시험은 두 개의 view zone·오버레이 동시 생성, 각 결과별 메시지 전달, 결과 하나를 닫을 때 다른 웹뷰 유지, 파일·세션 소유, 다른 파일로 전환한 뒤 초안 보존, Output 패널의 읽기 전용 결과, 초안 중 위치 변경 차단, SQL 줄 편집 후 두 앵커 갱신, 보조 창 가로지르기 차단을 확인한다. 브라우저 시험은 그리드에서 행을 임시 저장한 뒤 파일과 Output을 바꾸고 되돌아왔을 때 초안이 남는지 확인한다. 이 변경 작업에서는 결과·데스크톱·SQL 소스 시험 316개와 `node scripts/build.js`가 통과했다. Windows 잠금 해제 알림 전이라 원본 DataGrip과 설치된 Rocketbrain에는 새 GUI 입력을 하지 않았고, 실제 화면 위치·편집 조작의 동등성은 검증하지 않았다.
