# Desktop 0.193.0 Database Output 머리글

0.193.0에서는 Database Output의 머리글을 원본 DataGrip처럼 한 줄로 합쳤다. 전에는 Code OSS 패널의 제목 줄(`Database Output`과 Code OSS 단추들)이 있고, 그 아래에 Output, 결과 탭, 콘솔 단추가 있는 줄이 따로 있었다.

## 원본 기록

DataGrip 2026.3에서 Database Output을 열고 관찰 에이전트로 창 구조와 화면을 읽었다.

| 부분 | 원본 |
| --- | --- |
| 머리글 한 줄 | 왼쪽부터 `Database Output`(굵은 제목), Output 탭, 결과 탭(`n ×`). 오른쪽 끝에 콘솔 단추(`console ▾`), Open Client in Editor, Options(⋮), Hide(—) |
| 단추 위치 | 콘솔 단추 1208, Open Client in Editor 1299, Options 1325, Hide 1351(폭 26). 편집기에 포커스가 있어도 네 단추가 보인다 |
| Options(⋮) | Close All, Group Tabs, View Mode ›, Move to ›, Resize ›, -, Remove from Sidebar, -, Hide(Shift+Escape), -, Help |
| 제목 글자나 빈 머리글 오른쪽 클릭 | 메뉴가 없다 |
| Output 탭 오른쪽 클릭 | Close All Tabs, Close Other Tabs, -, Select Next Tab(Alt+Right), Select Previous Tab(Alt+Left), Show List of Tabs(Alt+Down). 결과 탭 하나일 때 모두 활성 |
| 결과 탭 오른쪽 클릭 | 결과 탭이 하나뿐이면 Close Other Tabs가 비활성이다. Output은 다른 탭으로 치지 않는다 |
| Group Tabs | 켜면 탭 줄이 `Output ▾` 단추 하나로 바뀌고, 누르면 Output과 결과 탭 목록이 아래로 열린다 |

그림은 `_local/qa-0165-claude/orig-dg/output-options-0192.png`, `output-group-tabs-0192.png`, `output-header-editor-focus-0193.png`에 있다.

## 바꾼 것

| 부분 | 전 | 0.193.0 |
| --- | --- | --- |
| 머리글 | Code OSS 제목 줄과 탭 줄 두 줄 | 결과 뷰가 원본 순서의 한 줄을 그린다. Database Output이 열린 동안 그 부분의 Code OSS 제목 줄은 숨고 높이를 뷰에 준다 |
| 제목 줄의 단추 | Rocketbrain 뷰 단추와 Code OSS의 최대화, 닫기, ⋯ | 없음. 원본 머리글에 없는 단추다 |
| Options(⋮) | 기록되지 않은 도구 창이라 Rocketbrain 행(Move to, Hide) | 원본 행 순서. 메뉴는 단추 아래에 열리고 Escape는 뷰로 돌아간다 |
| Close All | 없음 | 결과 탭을 모두 닫는다. 고정한 탭과 Output은 남는다 |
| Hide(—) | 제목 줄의 닫기 | 머리글 끝의 Hide 단추가 도구 창을 닫는다 |
| Output 탭 오른쪽 클릭 | 메뉴 없음 | 원본 여섯 행. Close Other Tabs는 결과 탭을 모두 닫는다 |

## 남은 차이

- Group Tabs, Remove from Sidebar, Help는 행만 있고 비활성이다. Remove from Sidebar는 다른 DataGrip 도구 창에서도 아직 비활성이다.
- 원본 Database Output은 창 아래 전체 너비를 차지한다(Database Explorer와 Files 아래까지). Rocketbrain은 아직 편집기 아래에만 있다.
- 원본 머리글은 41px이고 Rocketbrain은 다른 도구 창 머리글과 같은 35px이다.

## 시험

- `test/results.test.js`: 도구 창 뷰의 머리글이 제목, Output, 결과 탭으로 시작해 콘솔 단추, Open Client in Editor, Options, Hide로 끝난다. Options를 누르면 단추 왼쪽 아래 좌표로 `rocketbrain.desktop.toolWindowOptions`를 부르고, Hide는 `rocketbrain.desktop.hideToolWindow`를 부른다. Close All은 결과 탭 셋을 닫고 Output은 남긴다. Output 탭 오른쪽 클릭 메뉴가 원본 행과 키를 보인다.
- `test/desktop-workbench.test.js`: Database Output이 열리면 패널 제목 줄의 높이가 0이 되고 클래스가 붙는다. 뷰 좌표로 연 Options 메뉴가 원본 행 순서이고 뷰 모서리에서 단추 좌표만큼 떨어져 열린다. Close All은 결과 탭 닫기 명령을 실행한다. 메뉴의 Hide와 뷰의 Hide 단추가 도구 창을 닫고 제목 줄을 되돌린다.

## 설치본 결과

설치본 0.193.0(확장 0.305.52)을 새 QA 상태(`s36-db`)에서 MySQL 8.4 QA 콘솔로 열고 `SELECT 2 AS m`을 실행했다. 단추는 실제 CDP 마우스로 눌렀다.

| 확인 | 결과 |
| --- | --- |
| 머리글 | 한 줄: `Database Output`, Output, Result 2, `console.sql 0 ms ▾`, Open Client in Editor, ⋮, —. 패널의 Code OSS 제목 줄은 `display: none` |
| ⋮ | 단추 바로 아래(854,427)에 Close All, Group Tabs(비활성), View Mode, Move to, Resize, -, Remove from Sidebar(비활성), -, Hide(Shift+Escape), -, Help(비활성) |
| Close All | 결과 탭이 닫히고 Output이 남았다 |
| Output 탭 오른쪽 클릭 | Close All Tabs, Close Other Tabs, -, Select Next Tab, Select Previous Tab, Show List of Tabs. 결과 탭이 없어서 Close All Tabs 말고는 비활성 |
| — | 도구 창이 닫히고 패널 제목 줄이 돌아왔다 |

문제 두 가지를 찾았다.

- 기본 레이아웃의 좁은 Database Output(462px)에서 결과 탭이 `Res` / `2` 두 줄로 접히고 머리글이 61px로 커졌다.
- ⋮ 메뉴가 열린 뒤에도 포커스가 뷰에 남아 Escape가 메뉴를 닫지 못했다. 메뉴 행에 포커스를 주면 Escape가 메뉴를 닫는다.

그래서 0.193.0은 릴리즈로 올리지 않았다. 두 문제는 0.194.0에서 고쳤다.
