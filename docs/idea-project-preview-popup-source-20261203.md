# Project 창의 Space 미리보기 (2026-12-03)

[IntelliJ IDEA 2026.3 Project 창 설명](https://www.jetbrains.com/help/idea/2026.3/project-tool-window.html)은 선택한 파일의 `Space` 미리보기 팝업과 `Behavior | Enable Preview Tab`을 별개로 정의한다. `Group Tabs`를 끄면 Project 창 헤더의 보기 목록이 개별 탭으로 바뀐다.

Rocketbrain의 기존 `Space` 구현은 Quick Pick 목록에 파일의 처음 120줄을 나열했다. 현재 구현은 256 KiB 이하 로컬 텍스트 파일의 전체 본문을 줄 번호와 함께 오른쪽 Webview 패널에 보여 준다. `Esc` 또는 Close는 이 임시 패널을 폐기하고 일반 파일 탭을 만들지 않는다. Open in Editor는 패널을 닫고 일반 편집기 탭을 연다. 선택 파일이 바뀌거나 Project 창이 숨겨져도 임시 패널이 닫힌다. `Enable Preview Tab`의 단일 클릭 동작은 기존의 별도 경로를 유지한다.

Code OSS 확장 API의 WebviewPanel은 열려 있는 동안 편집기 그룹에 임시 탭을 표시한다. IntelliJ의 떠 있는 팝업과 동일한 위치·크기·포커스 복귀는 아직 구현되지 않았다. 이 차이는 Code OSS 워크벤치 자체를 수정해야 해소할 수 있다. `Group Tabs`도 기본 TreeView의 헤더를 개별 탭으로 재배치할 수 없어 현재 옵션으로 노출하지 않았다.

소스 기반 검사: `node --test --test-reporter=dot test/project-window.test.js test/project-tree.test.js`에서 Space 미리보기 생성·닫기·편집기 열기·선택 변경·본문 이스케이프를 확인했다. 설치본의 실제 Space/Esc 입력과 IntelliJ 화면 비교는 이 기록에 포함되지 않는다.
