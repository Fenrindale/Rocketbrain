# Desktop 0.211.0 Switcher의 오른쪽 분할 단추

0.211.0에서는 Switcher에서 고른 파일 행 오른쪽 끝에 원본처럼 `Open in Right Split` 단추가 생긴다. 누르면 그 파일을 오른쪽 분할에 열고 Switcher를 닫는다. 왼쪽 도구 창 머리글에서 Code OSS의 `Views and More Actions...` 단추도 숨겼다.

## 원본 기록

2026-12-12에 IntelliJ IDEA 2026.3에서 Switcher 동작을 메뉴 동작으로 열어 읽었다(`orig-idea/switcher-files-0211.png`).

- Switcher는 500×419이다. 오른쪽 `Files` 목록은 190,42 310×346이다.
- 고른 파일 행(`pom.xml (menu-observe)`) 오른쪽 끝에 분할 아이콘이 있다. 다른 파일 행(`App.java`)에는 없다.
- 파일 행 앞에는 파일 종류 아이콘이 있다. 아이콘 모양은 원본과 달라도 되는 부분이라 이번 단위에서 다루지 않는다.
- Escape로 닫으면 아무 파일도 열리지 않는다.

## 바꾼 것

| 부분 | 0.210.0 | 0.211.0 |
| --- | --- | --- |
| 고른 파일 행 오른쪽 끝 | 없음 | `Open in Right Split` 단추. 고른 행에서만 보인다 |
| 그 단추 누르기 | 없음 | 파일을 활성 편집기 묶음의 오른쪽 묶음에 연다(없으면 만든다). Switcher를 닫고, 행 자체의 열기는 하지 않는다 |
| 도구 창 행 | 단추 없음 | 그대로 단추 없음 |
| 왼쪽 머리글의 `Views and More Actions...` | Bookmarks가 나뉘었을 때 위 머리글에 ⋯가 하나 더 보임(0.210.0 설치본) | 숨김. 원본 도구 창 머리글에는 이 메뉴가 없다. 연결 뒤 Schema Catalog 칸이 보일 때도 같은 단추라 함께 숨겨지지만, 그 경우는 설치본에서 보지 않았다 |

## 시험

- `Views and More Actions...` 숨김은 CSS(`rocketbrainWorkbench.css`)라 소스 시험이 없다. 설치본에서 확인한다.
- `test/desktop-workbench-switcher.test.js`: 파일 행마다 분할 단추가 있고 도구 창 행에는 없다. 고른 파일 행의 단추를 누르면 그 파일을 옆 묶음(-2, `SIDE_GROUP`)에 열고 Switcher가 닫힌다. 클릭은 단추에서 멈춰 행의 열기로 가지 않는다.

## 남은 차이

- 파일 행 아이콘은 파일 종류와 상관없이 같다.
- 원본 `pom.xml (menu-observe)`처럼 이름 뒤에 붙는 모듈 이름은 없다.

## 설치본 결과

빌드 48863565165(커밋 d9b484dd)의 설치본을 1400×850 새 상태로 띄워 IntelliJ IDEA 모드로 두고 `md-probe.md`, `observe.sql`을 열었다. setup SHA-256은 `ca5f7fc0ef9febcb8c00a6ca0cc2764bdc2bbc46336d7bed231cca9ed6740195`이다.

| 확인 | 결과 |
| --- | --- |
| Ctrl을 누른 채 Tab | Switcher 450,289 500×276. 파일 행은 `observe.sql`, `md-probe.md`(고름) |
| 분할 단추 | 두 행 모두 `Open in Right Split` 단추가 있고, 고른 `md-probe.md` 행에서만 보인다(923,359 18×18, 팝업 오른쪽 끝). `observe.sql` 행의 단추는 숨어 있다 |
| 고른 행의 분할 단추 누르기 | Switcher가 닫히고 편집기가 493,43 430×774(`md-probe.md`, `observe.sql`)와 923,43 430×774 두 묶음으로 나뉜다. 오른쪽 묶음이 활성이고 `md-probe.md`가 열려 있다 |
| Alt+2로 Bookmarks를 Project 아래에 나누기 | Project 368, Bookmarks 369로 나뉘고, 위 머리글의 `Views and More Actions...`는 숨어 있다. `Options for Project`만 보인다 |

화면은 `s54-java/shots/switcher-split-0211.png`, `bookmarks-split-0211.png`에 남겼다.
