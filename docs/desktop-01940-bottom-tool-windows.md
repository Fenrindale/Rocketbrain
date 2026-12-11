# Desktop 0.194.0 아래 도구 창의 너비와 최대화

0.194.0에서는 Database Output, Terminal, Problems 같은 아래 도구 창이 원본처럼 창 전체 너비를 차지한다. 전에는 편집기 아래에만 있어서 Database Explorer, Project, Files가 창 아래까지 내려왔다.

## 원본 기록

관찰 에이전트로 두 원본의 도구 창 경계를 읽었다.

| 원본 | 보통 | Maximize Tool Window(Ctrl+Shift+') |
| --- | --- | --- |
| DataGrip 2026.3 | Database Explorer 12,40 456×590, 편집기 468,40 574×590, Files 1042,40 346×590, Database Output 12,630 1376×324 | Database Explorer와 Files의 높이가 30으로 줄고 Database Output이 12,70 1376×884가 된다. 다시 누르면 돌아온다 |
| IntelliJ IDEA 2026.3 | Project 46,40 456×590, 편집기 502,40 852×590, Problems 46,630 1308×324 | 관찰하지 않았다 |

두 원본 모두 아래 도구 창이 왼쪽 도구 창 아래부터 오른쪽 끝까지 이어진다. 그림은 `_local/qa-0165-claude/orig-dg/output-maximized-0193.png`, `orig-idea/project-problems-width-0193.png`에 있다.

## 바꾼 것

| 부분 | 전 | 0.194.0 |
| --- | --- | --- |
| 아래 도구 창의 너비 | 편집기 아래만(Code OSS 패널 정렬 center) | 창 전체 너비(justify). 시작할 때와 기본 레이아웃에서 맞춘다 |
| Maximize Tool Window | Code OSS의 패널 최대화. 편집기를 숨기고 옆 도구 창은 그대로 둔다 | 아래 도구 창이 창 높이를 받고, 위의 편집기와 도구 창은 가장 작은 높이로 줄어든다. 다시 누르면 전 높이로 돌아온다 |

Ctrl+Shift+'와 Resize 메뉴의 Maximize Tool Window가 같은 동작을 한다.

0.193.0 설치본 검사에서 찾은 머리글 문제도 고쳤다(0.193.0은 릴리즈로 올리지 않았다).

| 부분 | 0.193.0 | 0.194.0 |
| --- | --- | --- |
| 좁은 Database Output의 결과 탭 | 제목이 두 줄로 접히고 머리글이 61px로 커졌다 | 제목은 한 줄로 남고 탭 줄이 가로로 넘긴다. 콘솔 단추가 먼저 줄어든다 |
| ⋮ 메뉴의 포커스 | 뷰에 남아 Escape가 메뉴를 닫지 못했다 | 메뉴가 열린 뒤 첫 행이 포커스를 받는다 |

## 남은 차이

- 원본은 최대화할 때 위의 도구 창을 30px 머리글 줄로 남긴다. Rocketbrain은 Code OSS 격자가 허락하는 가장 작은 높이까지 줄인다.
- 기본 Database Output 높이는 원본(창 높이의 약 33%)보다 크다.
- IntelliJ IDEA의 최대화는 이번에 관찰하지 않았다.

## 시험

- `test/results.test.js`: 470px 폭에서 머리글이 한 줄(36px 이하)이고 결과 탭 높이가 26px 이하다. 줄바꿈 규칙을 빼면 탭이 32px가 되어 실패한다.
- `test/desktop-workbench-bottom-tool-windows.test.js`: IntelliJ IDEA 모드와 DataGrip 모드가 시작할 때 아래 부분을 justify로 맞추고, 이미 justify이면 바꾸지 않는다. Maximize Tool Window 명령이 아래 부분에 창 높이(900)를 주고 다시 부르면 전 높이를 돌려준다. `desktop-workbench.test.js`가 1 MiB 한도에 닿아서 0.193.0의 머리글 시험도 이 파일로 옮겼다.
- `test/desktop-workbench.test.js`: Resize 메뉴의 Maximize Tool Window가 같은 명령을 부른다.
