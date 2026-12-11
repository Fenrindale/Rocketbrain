# Desktop 0.214.0 Structure 머리글 View Options와 DataGrip 메뉴

0.214.0에서는 Structure 칸 머리글이 원본처럼 `View Options`, `Options`, `Hide` 단추를 가진다. View Options는 파일 언어에 따라 원본 목록(Sort, Show, Group)을 연다. DataGrip 모드의 Structure Options와 머리글 우클릭 메뉴도 원본 행을 쓴다. 위 도구 창을 숨겨 혼자 남은 Structure의 위 제목도 `Structure`로 보인다.

## 원본 기록

2026-12-12에 원본에서 Structure를 열어 머리글과 메뉴를 읽었다. 관찰 뒤 두 원본 모두 Structure를 닫고 편집기 초점으로 되돌렸다.

**DataGrip 2026.3 (`console.sql`, Files 아래 Structure)**

- 머리글 단추: `View Options` 1299,346, `Options` 1325,346, `Hide` 1351,346(각 26×24).
- Options: Expand All(Ctrl+NumPad +), Collapse All(Ctrl+NumPad -), 구분선, Navigate with Single Click, Always Select Opened Element, 구분선, Speed Search(Ctrl+F), 구분선, View Mode, Move to, Resize, 구분선, Remove from Sidebar. IntelliJ IDEA Structure와 같은 행이다.
- 머리글 우클릭: 같은 행 뒤에 구분선과 Hide(Shift+Escape).
- View Options(`orig-dg/structure-view-options-popup-0214.png`): Sort 아래 Alphabetically, Show 아래 ✓DDL statements, ✓DML statements, ✓Other, ✓Select statements, Group 아래 Group by type.

**IntelliJ IDEA 2026.3 (`App.java`, Project 아래 Structure)**

- 머리글: 제목 `Structure`, `View Options` 413,509, `Options` 439,509, `Hide` 465,509.
- View Options(`orig-idea/structure-view-options-popup-0214.png`): Sort 아래 Alphabetically, By Kind, By Visibility, Show 아래 Anonymous Classes, ✓Fields, Inherited, Lambdas, ✓Non-public, Group 아래 Members by Defining Type, Properties.

## 0.213.0까지

Structure 칸 머리글에는 Code OSS Outline 단추(Collapse All, More Actions...)와 Rocketbrain Options, Hide가 있었다. DataGrip 모드 Structure 메뉴는 기록이 없어 `Move to`, `Hide`만 있었다.

## 바꾼 것

| 부분 | 0.213.0 | 0.214.0 |
| --- | --- | --- |
| 칸 머리글 단추 | Collapse All, More Actions..., Options, Hide | View Options, Options, Hide. Code OSS 단추는 숨긴다 |
| View Options, Java 파일 | 없음 | IntelliJ IDEA 목록. Alphabetically와 By Kind는 Code OSS 정렬(이름순, 종류순)을 켜고, 다시 누르면 위치순으로 돌린다. Fields는 `outline.showFields` 설정을 바꾼다 |
| View Options, SQL 파일 | 없음 | DataGrip 목록. Alphabetically가 이름순 정렬을 켜고 끈다 |
| View Options, 다른 언어 | 없음 | Sort 아래 Alphabetically만. 원본 목록을 기록하지 않았다 |
| DataGrip 모드 Structure Options, 머리글 우클릭 | `Move to`, `Hide` | 원본 행. Expand All, Collapse All은 Code OSS Outline 명령을 쓴다 |
| 혼자 남은 Structure의 위 제목 | Code OSS가 나중에 쓴 `Outline` | 제목 칸을 지켜보다가 `Outline`이 되면 `Structure`로 바꾼다 |

Code OSS와 같은 일을 하는 행이 없는 줄(By Visibility, Anonymous Classes, Inherited, Lambdas, Non-public, Members by Defining Type, Properties, DDL statements 등)은 원본 표시(✓ 여부) 그대로 두고 누를 수 없게 했다. Rocketbrain Structure는 모든 줄을 보여 주므로 원본에서 ✓인 Show 행은 ✓다.

고른 정렬은 Rocketbrain이 저장해 두고 다음 실행에도 표시를 맞춘다. Code OSS Outline도 자기 정렬을 기억한다.

## 시험

`test/desktop-workbench-structure-view-options.test.js`

- Structure 칸 머리글 끝 세 단추가 View Options, Options for Structure, Hide다.
- Java 파일 목록이 원본 행과 표시, 누를 수 없는 줄까지 같다. Alphabetically는 `outline.sortByName`, By Kind는 `outline.sortByKind`, 다시 누른 By Kind는 `outline.sortByPosition`을 부르고 표시가 따라간다. Fields는 `outline.showFields`를 끈다.
- SQL 파일 목록이 DataGrip 원본 행과 같다.
- 저장된 정렬이 다시 띄운 뒤 표시에 반영된다.

`test/desktop-workbench-bookmarks-tool.test.js`: DataGrip 모드 Structure 칸 Options와 머리글 우클릭이 원본 행이다. DataGrip 기록을 빼면 실패한다.

혼자 남은 Structure의 위 제목은 시험 하네스에 제목 칸 감시가 없어 설치본에서만 확인한다.

## 남은 차이

- 원본은 Alphabetically와 By Kind를 함께 켤 수 있다. Code OSS Outline 정렬은 하나라서 하나를 켜면 다른 하나는 꺼진다.
- Code OSS Outline의 Follow Cursor, Filter on Type은 머리글에서 바꿀 수 없다.
- 혼자 열린 Structure(위 도구 창을 숨긴 경우)의 머리글은 아직 Code OSS 단추를 쓴다. 0.215.0에서 고쳤다([desktop-02150-structure-alone-bookmarks-bar.md](desktop-02150-structure-alone-bookmarks-bar.md)).
- View Options 단추 아이콘은 원본과 다르다.

## 설치본 결과

빌드 48885142211(커밋 53e55fa4)의 설치본을 1400×850 새 상태로 띄웠다. setup SHA-256은 `ccd5aef93034d8f2c50a0f179b1edfa5ac8889587d417a4cc35feed4805f62c8`이다. 단추와 목록 행은 마우스로 눌렀다.

IntelliJ IDEA 모드, Alt+7로 Project 아래에 연 Structure:

| 확인 | 결과 |
| --- | --- |
| 칸 머리글 단추 | View Options 406,448, Options for Structure 430,447, Hide 454,447(각 22×20). Code OSS 단추는 보이지 않는다 |
| `App.java`에서 View Options | 406,82 180×388 목록(아래 자리가 모자라 단추 위로 열린다). [Sort] Alphabetically, By Kind, By Visibility(누를 수 없음), [Show] Anonymous Classes(없음), ✓Fields, Inherited(없음), Lambdas(없음), ✓Non-public(없음), [Group] Members by Defining Type(없음), Properties(없음) |
| Alphabetically 누르기 | 다시 열면 ✓Alphabetically. 이 파일은 Code OSS 개요에 줄이 없어 순서 변화는 SQL 파일로 봤다 |
| `observe.sql`에서 View Options | 406,470 180×263 목록. [Sort] Alphabetically, [Show] ✓DDL statements, ✓DML statements, ✓Other, ✓Select statements(모두 누를 수 없음), [Group] Group by type(없음) |
| `sort-probe.sql`(zeta, mid, alpha 표)에서 Alphabetically | 개요가 zeta, mid, alpha에서 alpha, mid, zeta로 바뀐다. 다시 누르면 zeta, mid, alpha로 돌아온다 |
| Project 단추로 Project 숨기기 | 혼자 남은 Structure 49,75 437×737, 위 제목 `Structure`. 다시 누르면 368/369로 나뉜다 |

DataGrip 모드(`database-mode` 뒤 첫 실행 화면을 한 번 더 닫았다), Alt+7로 Files 아래에 연 Structure:

| 확인 | 결과 |
| --- | --- |
| 칸 머리글 단추 | View Options 1314,448, Options for Structure 1338,447, Hide 1362,447 |
| Options | Expand All, Collapse All, -, Navigate with Single Click, Always Select Opened Element, -, Speed Search, -, View Mode, Move to, Resize, -, Remove from Sidebar |
| 머리글 우클릭 | 같은 행 뒤에 -, Hide |
| `observe.sql`에서 View Options | 1160,470 180×263, 행은 IntelliJ IDEA 모드의 SQL 목록과 같다 |
| Files 단추로 Files 숨기기 | 혼자 남은 Structure 1055,75 339×737, 위 제목 `Structure`. 다시 누르면 368/369로 나뉜다 |

화면은 `s57-java/shots/view-options-java-0214.png`, `view-options-sql-0214.png`, `structure-dg-0214.png`에 남겼다.
