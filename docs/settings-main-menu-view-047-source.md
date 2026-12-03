# Main Menu View 편집 0.47 소스 후보

기준: [IntelliJ IDEA 2026.3 Menus and Toolbars 설정](https://www.jetbrains.com/help/idea/2026.3/menus-and-toolbars-appearance-settings.html)과 [메뉴 사용자 지정 절차](https://www.jetbrains.com/help/idea/2026.3/customize-actions-menus-and-toolbars.html). 공식 문서는 Settings > Appearance & Behavior > Menus and Toolbars의 메뉴/도구막대 트리, Add·Remove·Move Up/Down·Restore Actions·OK 저장을 설명한다. 기존 [원본 CLI 관찰](idea-view-settings-cli-followup-20261203.md)은 Appearance의 Main menu **배치** 선택과 View 경로, Apply/Cancel/OK 및 재시작 보존을 기록했다. 원본 Menus and Toolbars 편집 화면의 직접 입력 관찰은 아직 없다.

이번 소스 후보는 Settings의 같은 페이지에서 Main Menu > View와 View > Appearance의 직접 항목을 선택하고 Add Action/Separator, Remove, Move Up/Down, Restore Selected Menu/All Menus를 편집한다. Add Action은 현재 View와 Appearance 메뉴에 존재하는 동작으로 제한한다. 초안은 실제 메뉴를 건드리지 않으며 Cancel로 버린다. Apply는 사용자 프로필에 저장한 뒤 메뉴를 갱신하고 Settings를 열어 둔다. OK는 저장 후 닫는다. 저장 실패 시 메뉴는 원래 상태를 유지하고 초안이 남는다. 다음 창에서 저장된 순서와 표시 상태를 복원한다. View에 추가한 Toolbar 동작이 실제 상단 도구막대를 전환하는 것까지 소스 테스트로 확인했다.

`node --test test/desktop-workbench.test.js`는 133/133 통과했다. 이 검사는 소스 모델의 메뉴 등록/명령 실행을 확인하며, 원본 또는 Rocketbrain 설치본 GUI 입력 검사는 아니다. 잠금 해제 알림 전에는 두 프로그램에 입력하지 않았다. Craft Anything CLI는 `--version`으로 0.6.1을 확인했다. 이후 직접 관찰 시에도 CLI 채널만 사용한다.

지원 범위는 View와 그 Appearance 하위 메뉴의 직접 항목이다. File/Edit 등 다른 Main Menu 그룹, 중첩 메뉴의 재귀 편집, 모든 IDE 동작 검색, 메뉴 아이콘 변경 및 PNG/SVG 업로드, 원본 Add Action 팝업과 트리 배치의 세부 일치, 설치본에서의 반영 및 재시작 비교는 남아 있다. 이 후보를 `P0-SCREEN-020` 완료나 IntelliJ와 UI 동등성으로 계산하지 않는다.
