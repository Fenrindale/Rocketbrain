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

(설치본을 확인한 뒤에 쓴다.)
