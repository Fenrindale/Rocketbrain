# Main Menu 그룹 편집 0.47 소스 후보

기준은 [IntelliJ IDEA 2026.3 Menus and Toolbars 설정](https://www.jetbrains.com/help/idea/2026.3/menus-and-toolbars-appearance-settings.html), [공식 메뉴 사용자 지정 절차](https://www.jetbrains.com/help/idea/2026.3/customize-actions-menus-and-toolbars.html), 기존 [원본 View 관찰](idea-view-settings-cli-followup-20261203.md)이다. 메뉴 연결은 [MIT 라이선스 Code OSS MenuRegistry의 MenuId·변경 이벤트](https://github.com/microsoft/vscode/blob/main/src/vs/platform/actions/common/actions.ts)만 사용한다. 원본 제품 코드·아이콘은 사용하지 않았다.

Settings > Appearance & Behavior > Menus and Toolbars의 Main Menu 트리에 현재 등록된 File, Edit, Selection, View, Navigate, Run, Terminal, VCS, Git, Window, Help와 각 메뉴에서 실제 연결된 하위 메뉴를 표시한다. Add Action·Separator, Remove, Move Up/Down, Restore Selected/All은 초안으로 남고 Apply·OK에서 프로필에 저장한다. Cancel은 초안을 버린다. 저장된 명령은 해당 실제 메뉴에서 실행된다. 메뉴 등록 변경 시 트리와 명령 목록을 다시 읽고, Java·Database 모드 전환으로 잠시 없는 항목의 숨김·배치 값은 보존한다. 이전 View·Appearance 설정 키도 그대로 읽는다.

`node --test test/desktop-workbench.test.js`는 135/135 통과했다. 추가 시험은 여러 최상위 메뉴와 File > New 하위 메뉴의 진입, File에 추가한 Toolbar 명령의 실행·재시작 보존, 하위 메뉴 Remove·Restore, Java Import Project 숨김이 Database 모드의 다른 메뉴 저장 뒤에도 유지되는 경우를 확인한다. 전체 시험은 소스 모델과 메뉴 등록에 대한 것이다.

등록되지 않은 IntelliJ 전용 동작은 Add 목록에 나타나지 않는다. 실제 원본 Add Action 팝업의 트리·검색·아이콘 편집 세부 배치, Code OSS에 아직 없는 IntelliJ 상단 Code·Refactor·Build·Tools 메뉴, 원본과 Rocketbrain 설치본의 같은 조건 직접 입력은 남아 있다. 이 변경으로 `P0-SCREEN-020` 설치본 관문을 완료로 올리지 않는다.
