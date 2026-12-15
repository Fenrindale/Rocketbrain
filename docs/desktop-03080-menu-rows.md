# Desktop 0.308.0 주 메뉴의 빈 행과 Recent Files

주 메뉴에서 꺼져 있던 행 가운데 원본의 동작을 관찰한 것을 연결했다. 다른 동작에 잘못 이어져 있던 행도 고쳤다. Recent Files는 원본의 창으로 바꿨다.

## 원본 기록

IntelliJ IDEA와 DataGrip 2026.3에서 행을 눌러 보고 화면과 부품 목록을 남겼다. 기록은 `orig-idea/pages-0308/`와 `orig-dg/pages-0308/`에 있다.

- Recent Files: 왼쪽 도구 창 목록(너비 190)과 오른쪽 파일 목록(24px 줄), 머리 줄의 Show edited only, 아래 줄의 폴더. 너비는 500부터 아래 줄의 길이에 맞게 늘어난다.
- Window › Active Tool Window: Run 창, Project 창, 편집기가 활성일 때의 행이 서로 다르다.
- Processes › Show(300x139), Presentation Assistant(높이 57), Context Info, Power Save Mode의 알림, Zoom IDE의 목록.
- Expand All to Level N, Stretch Editor(50px), File Properties의 BOM 행이 켜지는 조건.

## 바꾼 것

- `desktop/workbench/rocketbrainMenuCommands.ts`: 새 명령과 그 조건.
- `desktop/workbench/rocketbrainRecentFiles.ts`: Recent Files와 Recently Changed Files 창. 두 모드가 같은 창을 쓴다.
- 두 모드의 새 행
  - File: Save All, Power Save Mode, File Properties의 BOM과 줄 끝(CRLF, LF)
  - View: Recently Changed Files, Reset Font Size in All Editors, Zoom IDE, Presentation Assistant
  - Window: Active Tool Window의 탭 이동과 닫기, 탭 목록, View Mode, Move to, Maximize, Hide Side. Editor Tabs의 Close All Tabs, Close All but Pinned, Close All Read-Only, Stretch Editor. Notifications › Close First. Processes › Show와 Auto Show
  - Help: 웹 페이지 행, Activity Monitor, Edit Custom VM Options
- Java 모드의 새 행: Context Info, Quick Type Definition, Active Editor의 다섯 행, 글 방향, Tool Windows › Build, Encode XML/HTML, Scroll to Results During Typing, Cyclic Expand Word, Expand to Level, Expand Doc Comments
- Database 모드의 새 행: Edit › Refactor의 일곱 행, New의 Query Console과 Workspace Data Source, Attach Directory, SQL Dialects, SQL Resolution Scopes, Tool Windows의 Version Control과 Run, Navigate의 세 행, Run Current File, Edit Configurations
- 잘못 이어져 있던 행
  - Database 모드의 Run › Compare Schema Structure가 편집기의 줄을 복제했다. 이제 스키마 비교를 연다.
  - Reformat Code가 선택이 있을 때만 동작했다. 이제 선택이 없으면 파일 전체를 고친다.
  - Insert Inline Proposal이 탭 문자를 넣었다. 이제 제안을 넣는다.
- 키: Alt+Q(Context Info), Alt+/와 Alt+Shift+/(Cyclic Expand Word), 도구 창의 Alt+←·→·↓와 Ctrl+Shift+F4. Database 모드의 Ctrl+E도 새 창을 연다.
- DataGrip의 Copy 창에서 가로 스크롤바를 없애고 드라이브 문자를 대문자로 쓴다.

## 원본과 다른 점

- Recent Files에는 Agent Sessions와 Endpoints가 없다.
- Show edited only는 이 창을 연 뒤에 고친 파일만 안다. 창을 다시 열면 비어 있다.
- 도구 창을 둘로 나누는 행(Split and Move Right 등), Pin Tab, Group Tabs, 왼쪽 아래와 오른쪽 아래 자리는 꺼져 있다. Code OSS의 도구 창에는 그 자리가 없다.
- Presentation Assistant는 다른 키맵의 키를 함께 보이지 않는다.
- Process 창은 Code OSS가 제목을 주는 작업만 보인다.
- Help의 웹 행은 이 저장소의 페이지를 연다.

## 확인

- `node --test test/desktop-menu-commands.test.js`
- `node --test test/desktop-workbench.test.js test/desktop-keyboard-defaults.test.js test/desktop-extension-profile.test.js`
- `node --test test/sql-intentions-vscode.test.js test/desktop-project-dialogs.test.js`

## 설치본 결과

설치한 0.308.0으로 Maven 시험 프로젝트를 열고 원래 자리에서 행을 눌렀다.

주 메뉴를 모두 열어 세었다.

| 모드 | 0.307.0 | 0.308.0 |
| --- | --- | --- |
| Java | 켜짐 273, 꺼짐 238 | 켜짐 318, 꺼짐 199 |
| Database | 켜짐 179, 꺼짐 131 | 켜짐 216, 꺼짐 103 |

된 것

- Recent Files와 Recently Changed Files: 두 모드의 목록, 글자로 거르기, Show edited only, Git 색.
- Editor Tabs: 다음 탭, 고정, 나누기, 나눈 방향 바꾸기, 모두 합치기.
- Active Tool Window: Hide Side, Hide All, Project를 오른쪽과 왼쪽으로 옮기기, View Mode 표시.
- Active Editor의 줄 번호·안내선·글자 크기, 글 방향, Context Info, Cyclic Expand Word, Reformat Code, CRLF 바꾸기.
- Processes › Show, Power Save Mode의 알림, Zoom IDE 목록, SQL Dialects와 SQL Resolution Scopes 쪽, Attach Directory, Workspace Data Source, Unquote Identifier.

원본과 다른 것. 모두 0.309.0에서 고친다.

- Recent Files에 파일 아이콘이 보이지 않는다.
- 데이터 소스가 없는 Database Explorer는 Alt+1이나 F12로 열어도 포커스를 받지 않는다. Hide Active Tool Window도 그때는 동작하지 않는다.
- 고정한 탭에서 Pin Tab 행이 Unpin Tab으로 바뀌지 않는다.
- Presentation Assistant가 키로 실행한 동작을 대부분 보이지 않고, 글자의 아랫부분이 잘린다.
- Expand All to Level N이 커서가 있는 메서드를 접지 않는다.
- Project를 오른쪽으로 옮기면 왼쪽에 Code OSS의 Explorer가 나타난다.
- Project 보기에서 Alt+↓, Alt+←, Alt+→가 보기를 바꾸지 않는다.
- Save All이 이름 없는 문서의 저장 창을 띄운다.
- 편집기에서 Copy Path/Reference…가 창을 열지 않고 절대 경로를 바로 복사한다.
- New › Query Console이 SQLite 데이터 소스를 알지 못한다.

누르지 않은 것: Help의 웹 페이지 행, 클립보드를 쓰는 행, Run 창의 탭 이동과 닫기, File Properties의 BOM.
