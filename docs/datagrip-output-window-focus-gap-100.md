# DataGrip 결과창 Window 모드 초점 이동: 미구현 조사

기준 소스: `3485429b` (2026-12-05). 아래는 당시의 미구현 조사 기록이다. 후속 0.96 소스에서는 [결과 Window 호스트와 초점 설정](datagrip-result-window-host-096.md)을 제한적으로 구현했다. 원본 DataGrip과 Rocketbrain 설치본은 Windows 잠금 해제 통지 전이라 새로 조작하지 않았다.

## 원본 동작

DataGrip 2026.3의 [Output and Results 설정](https://www.jetbrains.com/help/datagrip/2026.3/output-and-results.html)은 **Move focus to the tool window in window mode**를 제공한다. 결과 도구창의 `View Mode > Window`에서 SQL 실행 후 체크 상태에 따라 결과 창으로 초점을 옮기거나 쿼리 콘솔에 남긴다. `Show results in`의 Services와 Database Output 중 선택한 결과 위치에 적용되어야 한다.

## 현재 경로와 제약

- 설정 페이지 `desktop/workbench/rocketbrainTitlebar.ts`의 `database-output-results`에 이 체크박스가 없고, `package.json`에도 설정 키가 없다.
- 같은 파일의 `View Mode` 메뉴는 Project, Database Explorer, Java Run에만 열린다. 결과 뷰 `rocketbrain.results`와 두 결과 컨테이너에는 실제 Window 모드가 없다.
- SQL 실행은 `src/database-workbench.js`의 `runSql`에서 `results.show()`를 호출한다. `src/results.js`의 `show()`는 `rocketbrain.results.focus`를 실행하므로 단순히 체크박스만 추가하면 꺼진 상태에서도 기존 초점 이동을 막지 못한다.
- 결과는 Code OSS의 WebviewViewPane이다. [Code OSS 구현](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/contrib/webviewView/browser/webviewViewPane.ts)은 iframe을 직접 재부모화하지 않고 문서 루트의 overlay를 `claim`/`release`한다. 기존 TreeView/Run 보조 창 코드를 결과 DOM 이동에 그대로 복사하면 웹뷰와 그리드 상태가 유지된다고 보장할 수 없다.

## 다음 구현·검증 조건

1. 결과 뷰에 실제 `View Mode > Window` 진입점과 보조 창 호스트를 만들고, 창을 닫거나 모드를 바꿀 때 같은 결과 웹뷰 상태를 복원한다. Services/Database Output 위치 전환 중에는 결과가 중복되거나 사라지지 않아야 한다.
2. 설정 페이지에 체크박스를 추가한다. Cancel은 저장하지 않고 Apply는 즉시 반영하며, 재시작 후에도 선택을 유지한다.
3. SQL 실행으로 결과창을 여는 경로에서 **Window 모드일 때만** 체크 상태를 읽는다. 체크하면 완료 후 결과창에 초점을 주고, 끄면 현재 쿼리 콘솔에 초점을 남긴다. Dock 모드의 기존 동작과 자동 열기 정책은 유지한다. 오류 결과에도 같은 규칙을 적용한다.
4. 소스 시험으로 두 결과 위치, Window/Dock, 체크 켬/끔, Cancel/Apply/재시작, 창 닫기와 재열기를 대조한다. 이후 실제 설치본에서 SQL 실행 및 그리드 편집·키 입력까지 확인해야 완료로 표시할 수 있다.

기준 소스의 상태: **미구현**. 0.96 후속 소스 구현과 남은 설치본 검증은 [후속 기록](datagrip-result-window-host-096.md)에서 추적한다.
