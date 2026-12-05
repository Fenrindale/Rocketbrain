# Project 창의 Space 미리보기 (2026-12-03)

[IntelliJ IDEA 2026.3 Project 창 설명](https://www.jetbrains.com/help/idea/2026.3/project-tool-window.html)은 선택한 파일의 `Space` 미리보기 팝업과 `Behavior | Enable Preview Tab`을 별개로 정의한다. `Group Tabs`를 끄면 Project 창 헤더의 보기 목록이 개별 탭으로 바뀐다.

Rocketbrain의 `Space` 경로는 256 KiB·5000줄 이하의 로컬 텍스트 파일 전체를 읽어 Project 트리의 현재 행 옆에 워크벤치 팝업으로 표시한다. 줄 번호와 원문 텍스트를 별도 DOM 노드에 넣으므로 파일의 HTML 문자도 실행되지 않는다. 이 단계에서 편집기 그룹 탭을 만들지 않는다. `Esc`, Close, 바깥 클릭, 파일 선택 변경, Project 창 숨김, Database 모드 전환은 팝업을 닫는다. Open in Editor를 누를 때만 일반 파일 탭을 연다. `Enable Preview Tab`의 단일 클릭 동작은 별도 경로를 유지한다.

기존 WebviewPanel 경로가 만들던 편집기 그룹 탭은 제거했다. 현재 팝업은 선택 행의 위치를 기준으로 680×480px 이내에 배치하고 화면 경계에서 위치를 조정한다. 원본 IntelliJ의 정확한 위치·크기·포커스 복귀는 설치본에서 관찰하지 못했으므로 일치 여부를 판정하지 않았다. `Group Tabs`도 기본 TreeView의 헤더를 개별 탭으로 재배치할 수 없어 현재 옵션으로 노출하지 않았다.

소스 기반 검사: `test/project-window.test.js`는 전체 본문 전달, Webview 생성 0회, 팝업 닫기와 Open in Editor의 탭 생성 시점을 확인한다. `test/desktop-workbench.test.js`는 떠 있는 DOM, 선택 행 근처 배치, `Esc`·바깥 클릭·모드 전환과 명시적 Open 동작을 확인한다. 설치본의 실제 Space/Esc 입력과 IntelliJ 화면 비교는 이 기록에 포함되지 않는다.
