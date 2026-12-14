# Desktop 0.298.0 실행 위젯

제목 표시줄에서 실행 구성을 고르고 실행하는 부분을 IntelliJ IDEA처럼 바꾸었다. 위젯은 Run 단추 바로 왼쪽에 있고, 편집기의 파일과 저장된 실행 구성 가운데 하나를 가리킨다.

## 원본 기록

IntelliJ IDEA 2026.3을 숨긴 데스크톱에서 관찰했다. 그림과 기록은 `orig-idea/pages-0298`에 있다. DataGrip은 `orig-dg/pages-0298`.

위젯과 단추

- 오른쪽 위에 위젯, Run, Debug, (실행 중일 때) Stop, ⋮ 순서로 붙어 있다. 위젯에는 구성의 아이콘과 이름과 아래 화살표가 있고, Current File일 때는 아이콘이 없다.
- 위젯을 누르면 제목 표시줄 아래에 폭 310의 목록이 나온다. 줄 높이는 24다. 구성이 넷 이하면 한 목록이고, 다섯 이상이면 Pinned, Recent Configurations, All Configurations로 나뉜다. 그 아래에 Current File과 Edit Configurations…가 있다.
- 고른 줄의 오른쪽 끝에 Run, Debug, ⋮가 나온다. 실행 중이면 Rerun과 Stop으로 바뀌고 아이콘에 초록 점이 붙는다. 오른쪽 화살표 키로 그 단추로 간다. Enter와 클릭은 고르기만 한다.
- 줄의 ⋮에는 Run with Coverage, Edit…, Save Configuration(임시 구성만), Delete, Pin이 있다. Delete는 "Are you sure you want to delete X?"를 묻고 Don't ask again이 있다.
- 제목 표시줄의 ⋮는 고른 구성의 Edit…, Save Configuration, Delete를 보인다. Current File이면 Run with Parameters…, 실행할 수 없으면 "Nothing here" 한 줄이다.

Current File과 임시 구성

- Current File로 실행하면 파일 전체가 실행되고 구성은 생기지 않는다. 단추 이름은 "Run 'Main.java'"다. 실행할 수 없는 파일이면 두 단추가 흐려지고 "The file in the editor is not runnable"이라고 나온다.
- 줄 번호 옆의 화살표나 Ctrl+Shift+F10으로 실행하면 그 클래스의 첫 구성을 쓴다. 없으면 임시 구성을 만든다. 쓴 구성이 위젯에 골라진다.
- 임시 구성은 목록의 끝에 흐린 아이콘으로 있고 다섯 개까지 남는다.

메뉴와 키

- Alt+Shift+F10은 화면 가운데에 Run 목록을, Alt+Shift+F9은 Debug 목록을 연다. 0은 Edit Configurations…, 1은 고른 구성, 2는 편집기의 파일에 맞는 구성이다. Shift를 누르는 동안 Run과 Debug가 바뀐다.
- Run 메뉴의 줄은 "Run 'Waiting'", 실행 중이면 "Rerun 'Application: Waiting'", "Stop 'Waiting'"처럼 이름이 붙는다. Show Running List는 오른쪽 위에 실행 중인 프로그램의 작은 목록을 연다.
- 편집기의 컨텍스트 메뉴에는 "Run 'Main.main()'", "Debug 'Main.main()'", More Run/Debug가 있다. 맞는 구성이 있으면 그 이름이 나온다.
- DataGrip의 제목 표시줄에는 실행 위젯이 없다. Run 메뉴에 "Run 'notes.sql'"이 있다.

## 바꾼 것

- `desktop/workbench/rocketbrainRunWidget.ts`: 위젯, 목록, ⋮ 메뉴, Run과 Debug 목록, Running List.
- `src/java/run-widget-vscode.js`, `src/java/run-selection.js`: 고른 구성, 최근 구성, 핀, 펼침을 프로젝트마다 기억하고 화면에 알린다.
- `src/java/temporary-run-configurations.js`: 임시 구성을 다시 시작한 뒤에도 남긴다.
- `src/java/context-launch-vscode.js`: Current File 실행과, 같은 클래스의 구성이 여럿일 때 묻지 않고 첫 구성을 쓰는 것.
- `desktop/workbench/rocketbrainTitlebarMenu.ts`: Run 메뉴와 편집기 컨텍스트 메뉴의 이름.
- 제목 표시줄의 프로젝트와 브랜치 단추에도 아래 화살표를 붙였다. Database 모드의 제목 표시줄에서 Run SQL과 ⋯ 단추를 뺐다. 필요하면 Menus and Toolbars에서 다시 넣는다.

0.297.0 설치본에서 찾은 문제도 고쳤다.

- Intentions 페이지가 열린 채 Settings의 검색칸에 쓰면 초점이 페이지의 검색칸으로 넘어갔다.
- Window로 떼어 낸 Run 창을 닫은 뒤 Alt+4로 열면 도킹된 채 열렸다.

## 원본과 다른 점

- Coverage와 Run with Parameters…는 흐리다.
- 탭과 프로젝트 트리의 컨텍스트 메뉴에는 이름 붙은 실행 줄이 아직 없다.
- Current File은 Java 파일에서만 동작한다.
- 구성 폴더는 없다. Run/Debug Configurations 창은 아직 원본과 다르다.
- 구성이 셋이고 핀이 있을 때의 목록은 관찰하지 못해, 넷일 때와 같게 했다.

## 시험

- `test/desktop-run-widget.test.js`: 실제 브라우저에서 목록의 크기와 자리, 묶음, 키, 줄의 단추, 삭제 확인, 실행 중 표시, Run 목록의 번호와 Shift.
- `test/java-run-widget.test.js`: 고르기, 최근, 핀, 임시 구성, Current File, 같은 클래스의 구성 여럿, 다시 시작한 뒤.
- `test/desktop-workbench.test.js`, `test/java-context-launch.test.js`, `test/desktop-keyboard-defaults.test.js`, `test/desktop-intentions-page.test.js`: 단추, 메뉴, 키와 고친 문제.

## 설치본 결과

CI 실행 49394847148(커밋 c418e601)의 설치본을 새 프로필로 띄우고 Java 시험 프로젝트에서 눌러 보았다.

- 위젯은 Run 단추 바로 왼쪽에 있다. 열린 파일이 없으면 두 단추가 흐리고, Java 파일을 열면 "Run 'Waiting.java'"가 된다. 실행해도 위젯은 Current File로 남는다.
- Ctrl+Shift+F10은 임시 구성을 만들어 위젯에 고른다. 저장, 핀, 삭제 확인, Edit Configurations…가 동작한다. 구성이 여섯일 때 목록이 Pinned, Recent Configurations, All Configurations로 나뉜다.
- 줄의 Run, Debug, Rerun, Stop, ⋮를 마우스와 화살표 키로 쓸 수 있다.
- Alt+Shift+F10과 Alt+Shift+F9의 목록, Run 메뉴의 이름, Show Running List가 나온다.
- 창을 다시 불러와도 임시 구성, 핀, 펼침, 고른 구성이 남는다. Database 모드에는 위젯이 없고 Run 메뉴에 "Run 'checks.sql'"이 있다.
- 두 프로그램이 돌면 Stop 단추에 2가 붙고, 하나씩 또는 모두 멈출 수 있다.
- Window로 떼어 낸 Run 창을 닫고 Alt+4를 누르면 창으로 열린다. Intentions 페이지가 열려 있어도 Settings의 검색칸에 이어서 쓸 수 있다.

찾은 문제는 0.299.0에서 고친다.

- Window로 떼어 낸 Run 창 안에서 ⋮와 탭의 메뉴가 열리지 않는다. 0.296.0부터 있던 문제다. 주 메뉴의 Window에서 View Mode…를 고르면 도킹으로 돌아간다.
- 두 프로그램의 Stop 목록이 Stop 단추 아래가 아니라 창의 왼쪽에 열린다.
- 프로그램이 도는 동안 편집기 메뉴의 Run과 Debug 줄이 흐리다. Ctrl+Shift+F10은 된다.
- 폭 1400에서 프로젝트 이름이 열 글자도 못 되어 잘린다.
- 제목 표시줄의 Rerun 아이콘이 초록 바탕에 초록이라 잘 보이지 않는다.
- Run/Debug Configurations 창이 임시 구성을 "이번 세션에만 남는다"고 잘못 알리고, 복사한 구성에 모두 같은 이름을 붙인다.
