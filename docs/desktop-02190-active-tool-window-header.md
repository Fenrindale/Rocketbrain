# Desktop 0.219.0 활성 도구 창에만 보이는 머리글 단추

0.219.0에서는 왼쪽과 오른쪽 도구 창의 머리글 단추를 원본처럼 그 도구 창이 활성일 때나 마우스가 그 위에 있을 때만 보인다. 아래 도구 창은 단추를 늘 보인다.

## 원본 기록

2026-12-12에 원본 두 개를 숨은 데스크톱에서 관찰했다.

- IntelliJ IDEA 2026.3
  - Project와 Structure가 나뉜 상태에서 Project에 초점이 있으면 Project 머리글에 New File or Directory…, Select Opened File, Expand Selected, Collapse All, Options, Hide가 보인다. Structure 머리글에는 제목만 있다(`orig-idea/idea-now-0218.png`).
  - Alt+6으로 Problems를 열고 목록 줄을 누르면 Project 머리글은 제목만 남는다. Problems 머리글에는 Options와 Hide가 있다(`orig-idea/problems-click-0218.png`).
  - 그다음 편집기를 누르면 Problems 머리글의 Options와 Hide는 그대로 있다(`orig-idea/problems-then-editor-0218.png`).
- DataGrip 2026.3
  - Files 나무를 누르면 Files 머리글에 Attach Directory to Project, Select Opened File, Expand All, Collapse All, Options, Hide가 나타난다. Database Explorer 머리글에는 제목만 있다. 아래의 Database Output 머리글에는 console, Options, Hide가 그대로 있다(`orig-dg/files-focus-0218.png`).
  - 그다음 편집기를 누르면 Files 머리글은 제목만 남는다. Database Output 머리글은 그대로다(`orig-dg/files-then-editor-0218.png`).
  - Database Explorer의 도구 모음 줄은 초점과 상관없이 늘 보인다.

관찰이 끝난 뒤 IDEA의 Problems는 Shift+Escape로 닫았고, Project에 다시 초점을 두었다.

## 0.218.0까지

모든 도구 창 머리글이 단추를 늘 보였다. Project와 Structure가 나뉘어 있으면 두 머리글 모두 단추가 있었다.

## 바꾼 것

| 부분 | 0.218.0 | 0.219.0 |
| --- | --- | --- |
| 왼쪽, 오른쪽 도구 창 머리글 단추 | 늘 보인다 | 마지막으로 누르거나 초점을 받은 도구 창, 또는 마우스가 올라간 도구 창에만 보인다 |
| 아래에 나뉜 도구 창(Structure, Bookmarks) | 늘 보인다 | 그 도구 창이 활성이거나 마우스가 위에 있을 때만. 위 머리글은 위쪽 도구 창의 것이다 |
| 편집기를 누르거나 편집기에 초점이 갈 때 | 변화 없음 | 왼쪽, 오른쪽 도구 창이 모두 비활성이 된다 |
| 메뉴, 팝업, 상태 표시줄, 줄무늬 단추를 누를 때 | 변화 없음 | 활성 도구 창이 그대로다 |
| 아래 도구 창(Terminal, Problems 같은 것) | 늘 보인다 | 같다 |
| DataGrip Database Explorer의 도구 모음 줄 | 늘 보인다 | 같다 |

숨긴 단추는 자리를 그대로 차지한다. 마우스를 올려도 제목이 움직이지 않는다.

## 시험

- `test/desktop-workbench-split-top.test.js`: Project 안에 초점이 가면 왼쪽 영역이 활성이다. 아래 Structure를 누르면 그 창이 활성이다. 메뉴에 초점이 가면 활성이 그대로다. 위 머리글을 누르면 위쪽 도구 창이 다시 활성이다. 오른쪽 Files에 초점이 가면 오른쪽 영역이 활성이다. 편집기를 누르면 활성이 없어진다.
- `test/desktop-tool-header-ui.test.js`(브라우저): 아무것도 활성이 아니면 아래 Terminal의 Hide만 보인다. 활성 표시에 따라 Project나 Structure 머리글 단추가 보인다. 마우스를 Project, Structure, Files 머리글 위에 올리면 그 머리글 단추만 보인다.
- `test/datagrip-files-header-workbench.test.js`: 활성 Files 머리글에서 확인하도록 고쳤다.

## 설치본 결과

빌드 48911814010(커밋 134dfc57)의 설치본을 1400×850 새 상태로 띄웠다. setup SHA-256은 `12b045a0c8a229b724d77588b8a3a3d917c4b8d9a21c5f974843962d3abf1883`이다. `menu-observe-db-import`를 열고 `sort-probe.sql`을 연 뒤 Alt+7로 Structure를 Project 아래에 열었다. 단추가 보이는지는 계산된 `visibility`로 읽었다.

| 순서 | 활성 표시 | Project 머리글 | Structure 머리글 | 그 밖 |
| --- | --- | --- | --- | --- |
| Alt+7 | Structure 창 | `Project ⌄`만 | View Options, Options, Hide | |
| 편집기 누르기 | 없음 | `Project ⌄`만 | 없음 | |
| Alt+1 | 왼쪽 영역 | New File or Directory…, Select Opened File, Expand Selected, Collapse All, Options, Hide | 없음 | 마우스는 편집기 위 |
| Structure 줄 누르기 | Structure 창 | `Project ⌄`만 | View Options, Options, Hide | |
| Alt+F12 | 아래 영역 | `Project ⌄`만 | 없음 | Terminal 머리글 단추는 모두 보인다 |

Database 모드에서는 다음과 같았다.

| 순서 | 활성 표시 | Database Explorer 머리글 | Files 머리글 |
| --- | --- | --- | --- |
| 편집기 누르기 | 없음 | 없음(아래 도구 모음 줄은 보인다) | Hide Files만 보인다 |
| Files 줄 누르기 | 오른쪽 영역 | 없음 | Attach Directory to Project, Select Opened File, Expand All, Collapse All, Options, Hide Files |
| Database Explorer 빈 곳 누르기 | 왼쪽 영역 | Options, Hide | Hide Files만 보인다 |

찾은 문제: DataGrip Files 머리글의 Hide Files는 Files가 활성이 아니어도 보인다(`s63/shots/db-explorer-0219.png`). 이 단추는 다른 Files 단추와 따로 머리글에 붙어 있어 숨기는 목록에서 빠졌다. 0.220.0에서 고친다.
