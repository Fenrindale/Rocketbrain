# Desktop 0.209.0 Bookmarks 도구 창 머리글

0.209.0에서는 Bookmarks 도구 창 머리글이 원본 IntelliJ IDEA와 DataGrip처럼 아이콘 단추 `Create Bookmark List…`, `Rename Bookmark List…`, `Expand All`, `Collapse All`을 갖는다. 머리글 Options 메뉴와 머리글 우클릭 메뉴도 원본 행을 따른다.

## 원본 기록

DataGrip 2026.3과 IntelliJ IDEA 2026.3에서 Bookmarks 도구 창을 열고 읽었다(`orig-dg`, `orig-idea`, 2026-12-12). 두 제품의 단추와 메뉴 행은 같다. 두 제품 모두 Bookmarks는 Database Explorer(또는 Project) 아래에 나뉘어 열린다.

- 머리글 단추는 왼쪽부터 `Create Bookmark List…`, `Rename Bookmark List…`, 구분, `Expand All`, `Collapse All`, `Options`, `Hide`이다. 모두 26×24 아이콘 단추다.
- Options 메뉴: `Group Line Bookmarks by File`, `Ask Before Rewriting Mnemonic`, `Ask Before Deleting Multiple Bookmarks`(셋 다 체크됨), 구분, `Enable Preview Tab`, `Navigate with Single Click`, 구분, `Speed Search`, 구분, `View Mode`, `Move to`, `Resize`, 구분, `Remove from Sidebar`, 구분, `Help`(`orig-dg/bookmarks-options-0209.png`).
- 머리글 우클릭 메뉴: `Ask Before Rewriting Mnemonic`, `Ask Before Deleting Multiple Bookmarks`, 구분, `Speed Search`, 구분, `View Mode`, `Move to`, `Resize`, 구분, `Remove from Sidebar`, 구분, `Hide`, 구분, `Help`.

## 0.208.0까지

머리글에 글자 단추 `Create Bookmarks List`, `Set Default Bookmarks List`가 있었다(0.207.0 설치본 `s50-db/shots/bookmarks-db-0207.png`). 목록 이름 바꾸기, 모두 펼치기와 접기는 없었다. Options 메뉴는 Rocketbrain 기본 메뉴였다.

## 바꾼 것

| 부분 | 0.208.0 | 0.209.0 |
| --- | --- | --- |
| 목록 만들기 | 글자 단추 `Create Bookmarks List` | 아이콘 단추 `Create Bookmark List…` |
| 목록 이름 바꾸기 | 없음 | 아이콘 단추 `Rename Bookmark List…`. 고른 목록(또는 고른 책갈피가 든 목록)의 이름을 바꾸고 책갈피와 기본 목록도 따라간다. 프로젝트 이름 목록과 이미 있는 이름은 받지 않는다 |
| 모두 펼치기, 접기 | 없음 | `Expand All`, `Collapse All` 아이콘 단추 |
| 기본 목록 정하기 | 머리글 글자 단추 | 목록 행 우클릭 메뉴. 그 목록을 바로 기본으로 정한다 |
| Options, 머리글 우클릭 메뉴 | Rocketbrain 기본 메뉴 | 두 모드 모두 원본 행. Rocketbrain에 동작이 없는 행은 비활성이다 |

## 시험

- `test/desktop-bookmarks.test.js`: 트리의 Collapse All, 프로젝트 목록과 다른 목록의 이름 바꾸기 가능 여부, 이미 있는 이름 거절, 이름 바꾸기 뒤 책갈피와 기본 목록과 저장 값, 목록 우클릭으로 기본 목록 정하기, 책갈피 행의 부모 목록, Expand All로 모든 목록 펼치기.
- `test/desktop-workbench-bookmarks-tool.test.js`: 두 모드에서 Switcher의 `B`로 연 Bookmarks의 Options 메뉴와 머리글 우클릭 메뉴 행. IntelliJ IDEA 모드 기록을 빼면 이 시험이 실패하는 것을 확인했다.

## 남은 차이

- Options의 체크 세 줄, `Enable Preview Tab`, `Navigate with Single Click`은 Rocketbrain에 맞는 동작이 없어 비활성이다.
- Bookmarks는 원본처럼 Database Explorer(또는 Project) 아래로 나뉘지 않고 그 자리를 대신해 열린다.

## 설치본 결과

빌드 48849956247(커밋 b75d5683)의 설치본을 1400×850 새 상태로 띄워 IntelliJ IDEA 모드로 두었다. setup SHA-256은 `bffb45015becf2a0ff688f2eda7187a304d5a1a207ef8a691270a6f015dcf4a2`이다.

| 확인 | 결과 |
| --- | --- |
| Alt+2 | 왼쪽에 Bookmarks가 열리고 머리글은 `Bookmarks` 다음 오른쪽에 아이콘 단추 `Create Bookmark List…`(348,48), `Rename Bookmark List…`(374,48, 비활성), `Expand All`(400,48), `Collapse All`(426,48), Options(450,46)가 있다 |
| Options | 원본 Options 행 16줄이 그대로 나온다 |
| 머리글 우클릭 | 원본 머리글 행 14줄이 그대로 나온다 |
| `Create Bookmark List…` | 이름 칸에 `Review`를 넣자 트리에 `menu-observe-db-import`, `Review` 두 목록이 생겼다 |
| `Review` 고르기, `Rename Bookmark List…` | 이름 바꾸기 단추가 켜지고, 이름 칸에 `Review`가 들어 있다. `Later`로 바꾸자 트리가 `menu-observe-db-import`, `Later`가 됐다 |
| `Collapse All`, `Expand All` | 두 목록이 접혔다가 다시 펼쳐졌다 |

화면은 `s52-java/shots/bookmarks-header-0209.png`에 남겼다.
