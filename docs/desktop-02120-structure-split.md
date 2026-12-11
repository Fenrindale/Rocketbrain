# Desktop 0.212.0 Structure를 아래 절반에

0.212.0에서는 Structure가 원본처럼 다른 도구 창 아래 절반에 열린다. IntelliJ IDEA 모드는 Project 아래(왼쪽 아래), DataGrip 모드는 Files 아래(오른쪽 아래)다. Structure 칸 머리글에는 제목, 단추, Options, Hide가 있다.

## 원본 기록

2026-12-12에 원본에서 Structure를 열어 도구 창 영역을 읽었다.

- IntelliJ IDEA 2026.3(`orig-idea/structure-split-0210.png`): Project 46,40 456×457, Structure 46,497 456×457. 왼쪽 막대에서 Structure는 구분선 아래 두 번째 묶음(왼쪽 아래)에 있다. 머리글은 `Structure`, 보기 단추, Options, Hide다.
- DataGrip 2026.3(`orig-dg/structure-split-0212.png`): Structure는 왼쪽이 아니라 오른쪽에 열린다. Files가 1042,40 346×590에서 346×295로 줄고, Structure가 1042,335 346×295에 열린다. 머리글은 `Structure`와 `View Options` 단추 등이다. Shift+Esc로 닫으면 Files가 다시 346×590이 된다.

## 0.211.0까지

IntelliJ IDEA 모드는 Structure를 오른쪽 보조 막대에 혼자 열었다. DataGrip 모드는 Structure를 Code OSS Explorer 묶음에 두었고, Switcher와 More 목록의 Structure 행은 `outline.focus` 명령으로 열었다.

## 바꾼 것

| 부분 | 0.211.0 | 0.212.0 |
| --- | --- | --- |
| IntelliJ IDEA 모드 여는 자리 | 오른쪽 보조 막대 전체 | Project 아래 두 번째 칸. 처음 나뉠 때 반씩 나눈다. 왼쪽이 닫혀 있으면 Project와 함께 연다 |
| DataGrip 모드 여는 자리 | Explorer 묶음 | 오른쪽 Files 아래 두 번째 칸. Files가 닫혀 있으면 Files와 함께 연다 |
| 머리글 | 보조 막대 머리글 | Structure 칸 머리글에 제목, Structure 단추, Options, Hide. 머리글을 눌러도 칸이 접히지 않는다 |
| Options, 머리글 우클릭 | 보조 막대 머리글에서 원본 행 | 칸 머리글에서 같은 원본 행(IntelliJ IDEA 모드) |
| 두 번째 누르기, Hide, Shift+Esc | 보조 막대가 닫힘 | Structure만 닫히고 위 도구 창이 칸을 다 쓴다. Structure는 Explorer 묶음으로 돌아간다 |
| 모드 바꾸기 | IntelliJ IDEA 모드에서 늘 보조 막대로 옮김 | 옮기지 않는다. Project 아래에 연 Structure는 IntelliJ IDEA 모드로 돌아오면 그대로 보인다. 예전 버전이 보조 막대에 둔 Structure는 Explorer 묶음으로 돌려놓는다 |
| DataGrip Switcher `7`, More 목록 | `outline.focus` 명령 | IntelliJ IDEA 모드와 같은 Structure 도구 창 동작 |
| Alt+7, 첫 화면 Structure 링크 | `outline.focus` 명령이라 Explorer 묶음에 열림 | Structure 도구 창 단추와 같은 동작(`rocketbrain.desktop.focusStructureToolWindow`) |

나누는 일은 0.210.0의 Bookmarks와 같은 길이다. 도구 창마다 모드별로 위 도구 창을 정해 두었다(`splitViewTops`). Bookmarks는 Project 또는 Database Explorer, Structure는 Project 또는 Files다.

## 시험

- `test/desktop-workbench-bookmarks-tool.test.js`
  - DataGrip 모드에서 Switcher의 `7`이 Structure를 Files 묶음으로 옮겨 `outline.focus`로 연다. Files는 그대로 열려 있다.
  - Structure 칸 머리글에 `rb-left-bottom-header`가 붙는다. Hide를 누르면 Structure만 닫히고 Explorer로 돌아간다.
  - IntelliJ IDEA 모드에서 왼쪽을 닫은 채 Structure를 누르면 Project 묶음으로 옮겨 연다.
  - Alt+7 명령이 Structure 단추처럼 Project 아래에 연다.
- `test/desktop-keyboard-defaults.test.js`: Alt+7은 `rocketbrain.desktop.focusStructureToolWindow`이고 `outline.focus`에는 키가 없다.
- `test/desktop-workbench.test.js`
  - 첫 화면에서 Structure는 Explorer에 그대로 있고 보조 막대로 옮겨지지 않는다.
  - 첫 누르기는 Project 묶음으로 옮겨 열고 오른쪽 보조 막대는 닫힌 채다.
  - 두 번째 누르기는 `close-view`로 Structure만 닫는다.
  - Structure 칸 머리글 우클릭과 Options가 원본 행을 연다.
  - Database 모드를 다녀와도 Structure가 Project 아래에 남아 보인다.

## 남은 차이

- 위 도구 창(Project, Files)이 닫혀 있을 때 Structure는 그 도구 창과 함께 열린다. 원본은 Structure 혼자 그 쪽을 다 쓴다.
- 나뉜 동안 Project와 Files 단추 줄이 머리글 아래 줄에 있다.
- DataGrip 모드 Structure 메뉴는 원본을 기록하지 않아 Rocketbrain 기본 메뉴다.
- Structure 칸 머리글 제목이 Code OSS 보기 이름 `Outline`으로 보인다. 원본은 `Structure`다(설치본에서 확인). 0.213.0에서 고쳤다([desktop-02130-split-top-hide.md](desktop-02130-split-top-hide.md)).
- 명령 팔레트에서 Code OSS의 Outline 보기 열기 명령(`outline.focus`)을 고르면 Structure가 나뉘지 않고 Explorer 묶음에 열린다.
- 원본에서 Structure가 활성일 때 Alt+7은 Structure를 숨긴다. Rocketbrain Alt+7은 늘 연다.

## 설치본 결과

빌드 48871900146(커밋 23373241)의 설치본을 1400×850 새 상태로 띄우고 `md-probe.md`를 연 뒤 Alt+7을 눌렀다. setup SHA-256은 `704b42c4ccc2fcb93b7ae52a89e7e1c571614f130628090f6f2ece82e71db51c`이다.

| 확인 | IntelliJ IDEA 모드 | DataGrip 모드 |
| --- | --- | --- |
| Alt+7 | 왼쪽이 Project 49,75 437×368과 Structure 49,443 437×369로 나뉜다. 위 머리글은 `Project` | 오른쪽이 Files 1055,75 339×368과 Structure 1055,443 339×369로 나뉜다. 위 머리글은 `Files` |
| Structure 칸 머리글 | 제목 `Outline`, Collapse All, More Actions..., `Options for Structure`(430,448), Hide(454,447) | 같은 단추. Options 1338,448, Hide 1362,447 |
| Options | 원본 Structure 행(Expand All ... Remove from Sidebar) | `Move to`, `Hide`(Rocketbrain 기본) |
| 제목 누르기 | 칸이 접히지 않는다(368/369 그대로) | 같다 |
| 머리글 우클릭 | Options 행 뒤에 `Hide` | `Move to`, `Hide` |
| Hide | Structure만 닫히고 Project가 437×737 | Structure만 닫히고 Files가 339×737 |
| 위 머리글 단추 | 해당 없음 | `Options for Files`, `Hide Files`만 보인다 |

DataGrip 모드는 `database-mode` 뒤 첫 실행 화면이 다시 떠서 한 번 더 닫았다. 화면은 `s55-java/shots/structure-split-0212.png`, `structure-split-dg-0212.png`에 남겼다.

설치본에서 찾은 차이: 칸 제목이 `Outline`이다. 위 도구 창을 숨기면 Structure도 함께 사라지는 차이(원본은 Structure가 그 쪽을 다 쓴다)는 0.213.0에서 고친다.
