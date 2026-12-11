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
- 혼자 열린 Structure(위 도구 창을 숨긴 경우)의 머리글은 아직 Code OSS 단추를 쓴다.
- View Options 단추 아이콘은 원본과 다르다.
