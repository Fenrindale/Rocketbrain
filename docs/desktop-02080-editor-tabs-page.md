# Desktop 0.208.0 Editor Tabs 설정 페이지 구성

0.208.0에서는 Settings › Editor › General › Editor Tabs 페이지가 원본 IntelliJ IDEA처럼 Appearance, Tab Order, Opening Policy, Closing Policy 네 묶음으로 나뉜다. `Show tabs in`과 Closing Policy의 두 선택은 라디오 단추로 바뀌었고, `Close button position`과 `Open new tabs at the end`가 생겼다.

## 원본 기록

IntelliJ IDEA 2026.3 Settings › Editor › General › Editor Tabs의 구성 요소 트리(`orig-idea`, 2026-12-12):

| 묶음 | 항목 |
| --- | --- |
| Appearance | `Tab placement:` 콤보 / `Show tabs in:` 아래 라디오 `One row, and if tabs don't fit:`(그 아래 24px 들여 `Scroll the tabs panel`, `Squeeze tabs`), `Multiple rows` / 체크박스 `Show pinned tabs in a separate row`, `Show file icon`, `Show file extension`, `Show directory for non-unique file names`, `Mark modified`, `Show full path on mouse hover` / `Close button position:` 콤보 |
| Tab Order | 체크박스 `Sort tabs alphabetically`, `Open new tabs at the end` |
| Opening Policy | 체크박스 `Enable preview tab`과 그 아래 설명 줄 |
| Closing Policy | `Tab limit:` 글자 칸 / `When tabs exceed the limit:` 아래 라디오 `Close unchanged`, `Close unused` / `When the current tab is closed, activate:` 아래 라디오 `The tab on the left`, `The tab on the right`, `Most recently opened tab` |

이름 줄은 x 289, 그 아래 라디오는 x 309(20px 들여), 중첩 라디오는 x 333(24px 더 들여)이다.

## 바꾼 것

| 부분 | 0.206.0 | 0.208.0 |
| --- | --- | --- |
| 묶음 | Closing Policy만 | Appearance, Tab Order, Opening Policy, Closing Policy |
| `Show tabs in` | 콤보(One row / Multiple rows) | 라디오. 첫 단추 아래에 `Scroll the tabs panel`, `Squeeze tabs` 라디오가 들여 놓이고, `Multiple rows`를 고르면 꺼진다 |
| `When one row does not fit` 콤보 | 따로 한 줄 | 없앰(위 중첩 라디오가 된다) |
| `When tabs exceed the limit`, `When the current tab is closed, activate` | 콤보 | 라디오 |
| `Close button position` | 없음 | 콤보 Left / Right(`workbench.editor.tabActionLocation`) |
| `Open new tabs at the end` | 없음 | 체크박스(켜면 `workbench.editor.openPositioning`을 `last`, 끄면 `right`) |
| `Enable preview tab` 설명 | 툴팁 | 원본처럼 아래 줄에 보임 |

라디오는 고른 값을 바로 쓰지 않고 다른 항목처럼 Apply나 OK를 기다린다. 라디오 묶음은 다른 목록 페이지에서도 `radio: true`로 쓸 수 있다.

## 시험

- `test/desktop-workbench-settings-form.test.js`: 네 묶음 제목, `Close button position` 콤보 행과 현재 프로젝트 값 설명, `Open new tabs at the end` 체크박스 행, `Show tabs in` 라디오 단추와 글자, 첫 단추 아래 중첩 라디오, `Multiple rows`로 중첩 라디오 끄기, Apply 뒤에 `workbench.editor.wrapTabs` 쓰기, `Enable preview tab` 설명 줄.
- 기존 Settings 시험이 그대로 통과한다(값은 숨긴 선택 상자에 남는다).

## 남은 차이

- 원본의 `Show file extension`, `Show directory for non-unique file names`, `Mark modified`, `Show full path on mouse hover`, `Sort tabs alphabetically`는 Rocketbrain에 맞는 동작이 없어 넣지 않았다.
- 원본 `Close button position` 콤보의 항목은 열어 보지 않았다. Left와 Right만 넣었다.
- `Side tab width`는 원본에 없는 항목이다. 왼쪽·오른쪽 탭 목록 너비를 정하는 다른 방법이 생기면 뺀다.
- 원본에 없는 `Settings for [This application]` 줄이 남아 있다.

## 설치본 결과

빌드 48841876584(커밋 22c1772f)의 설치본을 1400×850 새 상태로 띄워 IntelliJ IDEA 모드로 두었다. setup SHA-256은 `6ebb98c243900046b1a1a4256b8f36f0b88132c0d27b90357d94b9155f708c18`이다.

| 확인 | 결과 |
| --- | --- |
| Ctrl+Alt+S › Editor › General › Editor Tabs | 묶음 제목 Appearance, Tab Order, Opening Policy, Closing Policy가 x 448에 있고 항목은 24px 들여 472에 있다 |
| Show tabs in | 이름 줄 아래 `One row, and if tabs don't fit:`(체크), 그 아래 더 들여 `Scroll the tabs panel`(체크), `Squeeze tabs`, 다시 `Multiple rows` |
| Close button position, Open new tabs at the end | `Close button position: [Right]` 콤보, Tab Order 아래 `Open new tabs at the end` 체크박스(꺼짐) |
| Enable preview tab | 체크박스 아래에 설명 줄이 보인다 |
| Closing Policy | `Tab limit: [10]`, `When tabs exceed the limit:` 아래 `Close unchanged`(체크), `Close unused`(비활성), `When the current tab is closed, activate:` 아래 세 라디오(`Most recently opened tab` 체크) |
| `Multiple rows` 누르기 | `Multiple rows`가 체크되고 `Scroll the tabs panel`, `Squeeze tabs`가 꺼지고 Apply가 켜진다. Cancel로 닫아 바꾸지 않았다 |

화면은 `s51-java/shots/editor-tabs-0208.png`에 남겼다.
