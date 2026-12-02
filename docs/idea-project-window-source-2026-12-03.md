# Project 도구창: 소스 구현 범위

기준: [IntelliJ IDEA 2026.3 Project tool window](https://www.jetbrains.com/help/idea/2026.3/project-tool-window.html). 공식 화면은 `Alt+1`로 열고, 헤더에서 Project·Packages·Scope 보기와 옵션을 바꾸며, 선택 노드에 따라 New 메뉴를 달리 표시한다. `Space`는 파일 미리보기, `Alt+Left`/`Alt+Right`는 보기 전환이다.

## 구현된 소스

- `src/project-tree.js`: Project, Packages, Project Files, Open Files 보기 상태와 패키지 계층·평탄화·중간 패키지 축약, 제외 디렉터리 표시, 정렬·파일 세부 정보 옵션을 구현했다. 가져온 Java 소스 루트 공급자를 주입할 수 있고, 공급자가 없으면 표준 `src/main|test/java|kotlin|resources` 경로를 확인한다. Open Files는 열린 편집기 탭의 파일만 표시한다.
- `src/project-window-vscode.js`: 보기 선택·순환, 옵션 선택과 workspace 상태 저장, 디렉터리별 New 메뉴, Java 템플릿 진입, 패키지 생성, 파일 미리보기·열기·오른쪽 분할, 선택 파일 자동 찾기, Project 문맥 작업 명령을 구현했다. 오래된 보기 노드와 신뢰되지 않은 작업공간의 새 항목 생성을 거부한다.
- `src/desktop-new-resource.js`: New 메뉴에서 이미 정한 File/Directory 종류를 전달해 같은 종류를 다시 묻지 않는다.

## 앱 화면 연결 필요

1. `src/database-workbench.js`에서 `projectView = createTreeView('rocketbrain.project', ...)` 직후 `registerProjectWindow(context, vscode, { project, projectView })`를 호출한다. Java 프로젝트 모델이 준비되면 `project.setSourceRoots(() => java.workbench.getSnapshot().projects.flatMap(p => p.sourceRoots))` 형태로 실제 소스 루트를 공급한다. `projectView`가 없는 비데스크톱 경로는 현재 파일 트리를 유지한다.
2. `package.json`에 `src/project-window-vscode.js`의 `COMMANDS` 10개를 기여한다. `view/title`의 `view == rocketbrain.project && rocketbrain.workspaceMode == intellij` 조건에 보기 선택·옵션, `&& rocketbrain.project.directorySelected && isWorkspaceTrusted` 조건에 New를 둔다. `view/item/context`는 `viewItem == rocketbrain.project.directory`에 New, `viewItem == rocketbrain.project.file`에 Preview·Open in Right Split을 둔다. 필요하면 같은 항목에 `rocketbrain.project.contextMenu`를 마지막 항목으로 둔다.
3. Project 트리 포커스 조건 `rocketbrain.workspaceMode == intellij && focusedView == rocketbrain.project && listFocus && !inputFocus`에서 `Alt+Left`/`Alt+Right`를 previousView/nextView로, `&& rocketbrain.project.fileSelected`에서 `Space`/`Enter`/`Shift+Enter`를 preview/openSelected/openInRightSplit로, `&& rocketbrain.project.directorySelected && isWorkspaceTrusted`에서 `Alt+Insert`를 newItem으로 연결한다. 이 선택 문맥 키 둘은 새 컨트롤러가 설정한다.
4. 데스크톱 헤더의 Project 보기 선택과 옵션 버튼을 동일 명령에 연결한다. 기존 `Alt+1` Project 열기 경로는 유지한다.

## 남은 계약 차이

현재 `Space`는 VS Code 미리보기 탭을 사용한다. 원본의 파일 미리보기 팝업과 위치·닫기 흐름은 별도 화면 작업이 필요하다. 개별 사용자 Scope, Group Tabs, Members·Library Contents, 프로젝트 모델의 외부 라이브러리 노드, Module 생성, 항목별 전체 문맥 명령도 아직 없다. 새 코드는 Java Class 생성에 기존 템플릿 선택기를 사용한다. 파일 클릭의 두 번 입력 판단은 소스 로직이며 설치본 입력 검증이 필요하다.

Craft Anything CLI 0.6.1의 존재는 확인했다. 이 회차에는 `LockApp`만 실행 중이어서 IntelliJ·Rocketbrain 설치본을 직접 조작하거나 화면 일치를 검증하지 않았다.

검증: `node --test test/project-tree.test.js test/project-window.test.js test/desktop-new-resource.test.js` — 16 passed.
