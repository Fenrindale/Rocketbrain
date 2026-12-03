# Menus and Toolbars 0.46 소스 후보

기준: [IntelliJ IDEA 공식 Menus and Toolbars 설정](https://www.jetbrains.com/help/idea/2026.3/menus-and-toolbars-appearance-settings.html), [공식 사용자 지정 흐름](https://www.jetbrains.com/help/idea/2026.3/customize-actions-menus-and-toolbars.html), [상단 톱니 원본 관찰](idea-settings-cli-observation-20261203.md). 공식 문서에는 Settings > Appearance & Behavior > Menus and Toolbars의 그룹별 목록, Add·Remove·Edit Icon·Move Up·Move Down·Restore Actions, Apply/OK 저장 흐름이 있다. 원본 설치본에서는 상단 톱니 팝업의 `Customize Main Toolbar` 행과 Settings 창을 확인했지만 Menus and Toolbars 페이지의 입력 결과는 아직 관찰하지 않았다.

이 분리 브랜치의 **소스 후보**는 Settings의 해당 페이지에서 Java·Database·공통 Main Toolbar의 현재 버튼을 선택하고 Add Action·Separator, Remove, Edit Icon, Move Up/Down, Restore Selected Toolbar/All을 편집한다. 변경은 Settings 초안에만 남는다. Cancel은 버리고, Apply는 저장 후 같은 창을 유지하고, OK는 저장 후 닫는다. 저장에 실패하면 실제 상단 버튼을 유지하고 초안을 다시 적용할 수 있다. 적용한 순서와 기본 제공 Codicon 선택은 사용자 프로필 저장소에서 다음 창에 복원한다. 도구막대 오른쪽 클릭은 `Customize Toolbar…` 팝업을 거쳐 이 페이지를 연다. 추가한 버튼은 기존 Java·DB 명령을 실행하며, 도구막대에서 제거한 Java·DB 동작은 More 목록에 남는다.

소스 테스트는 `test/desktop-workbench.test.js`에서 취소/저장·다시 열기·버튼 실행·저장 실패·헤더 오른쪽 클릭 경로를 확인했다. `node scripts/build.js`, `node --test test/desktop-workbench.test.js`(129/129), reference census, requirements census, publication audit가 통과했다. 이 검사는 설치본 입력이 아니다. Craft Anything CLI 0.6.1은 `--version`으로 확인했다. 이번 작업 중 원본과 Rocketbrain 설치본을 입력하거나 촬영하지 않았다.

남은 범위: 원본과 같은 그룹 트리/세부 팝업 배치, Main Menu 편집, 사용자 PNG/SVG 아이콘, 선택 항목별 Restore, 지원 동작 전체 목록, 다른 모드/프로젝트에서의 설치본 상태·재시작 비교. 이 후보를 `P0-SCREEN-020` 완료나 원본과 같은 UI/기능으로 계산하지 않는다.
