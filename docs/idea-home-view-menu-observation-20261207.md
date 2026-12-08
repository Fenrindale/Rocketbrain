# IntelliJ IDEA 2026.3 Home View 메뉴 관찰

2026-12-07, Windows 설치본의 빈 `IntelliJ IDEA Home`에서 Craft Anything CLI와 창 식별 검사를 사용했다. 창은 1936×1048, 한국어 UI였다. 메뉴를 연 상태에서 다른 상위 항목으로 **포인터만 이동**하면 해당 메뉴로 전환된다. 그 항목을 다시 누르면 메뉴가 닫히므로, 하위 메뉴의 열림 조건은 클릭 결과로 판정하지 않는다. 화면 자료는 비공개 `research/captures/paired/idea-20263-home-view-*`에 두었다. 개인 최근 프로젝트 경로와 플러그인별 상태 위젯 목록은 이 문서에 옮기지 않는다.

## 상위 View 순서

| 순서 | 원본 Home 항목 | 관찰된 구조 |
| ---: | --- | --- |
| 1 | Tool Windows | 오른쪽 하위 메뉴; Project 등 설치된 도구창과 단축키·활성 상태 |
| 2 | Appearance | 오른쪽 하위 메뉴 |
| 3 | Quick Definition | `Ctrl+Shift+I` |
| 4 | Show Sibling Methods | 단일 명령 |
| 5 | Quick Type Definition | 단일 명령 |
| 6 | Show Bytecode | 단일 명령 |
| 7 | Recent Locations | `Ctrl+Shift+E` |
| 8 | Recent Files | `Ctrl+E` |
| 9 | Recently Changed Files | 단일 명령 |
| 10 | Recent Changes | `Alt+Shift+C` |
| 11 | Quick Switch Scheme | `Ctrl+백틱` 명령; 중앙의 작은 선택 팝업 |
| 12 | Reset Font Size in All Editors | 단일 명령 |
| 13 | Bidi Text Base Direction | 오른쪽 하위 메뉴 |

빈 Home에서도 이 순서와 항목이 보인다. 화면에 보인 것만 기록했으며 각 항목의 후속 동작·프로젝트 편집 상태는 별도 수락 대상이다.

## Appearance와 하위 메뉴

원본 `Appearance`의 위에서 아래 순서는 Distraction Free Mode, Zen Mode, Full Screen, Presentation Mode, Compact Mode, IDE Zoom, Presentation Assistant, Main Menu, Toolbar, Navigation Bar, Tool Window Bars, Status Bar, Status Bar Widgets다. `Main Menu`에는 `Hide Hamburger Button When Menu Bar Is Visible`(관찰 시 선택), `Merge with Main Toolbar`, `Show above Main Toolbar`가 이 순서로 있다. 첫 선택은 메뉴 전체를 햄버거 **아래에 숨기는** 설정과 의미가 다르다. `Navigation Bar`에는 맨 위, 상태 표시줄 내(관찰 시 선택), 표시 안 함, 멤버 표시(관찰 시 선택)가 있다. `Status Bar Widgets`는 별도 체크 목록이며 설치된 플러그인에 따라 항목이 늘어난다. `Tool Windows` 역시 설치된 도구창에 따라 항목과 활성 상태가 달라진다.

`Quick Switch Scheme`을 누르면 별도 중앙 팝업에 Theme, Editor Color Scheme, Code Style Scheme, Keymap, View Mode, Layout, Zoom이 숫자 1–7과 함께 이 순서로 나타난다. 메뉴 항목 자체에는 하위 메뉴 화살표가 없다. 항목 선택 후의 설정 결과는 아직 조사하지 않았다.

후속 화면도 일부 눌러 확인했다. `Theme`은 중앙의 두 번째 숫자 목록을 열며 Islands Dark(선택), Islands Light, Islands Darcula, High Contrast, Dark, Light, Light with Light Header, Darcula, Get More Themes 순서다. `View Mode`는 Start Presentation Mode, Start Distraction Free Mode, Start Full Screen, Start Zen Mode, Compact Mode, Presentation Assistant의 여섯 항목을 별도 중앙 목록에 표시했다. `Zoom`은 70%, 80%, 90%, 100%(관찰 시 선택), 110%, 125%, 150%, 175%, 200% 목록을 중앙에 연다. 각 항목을 실제로 적용한 결과는 아직 판정하지 않는다. 빈 Home에서 `Keymap`과 `Layout`을 눌렀을 때는 후속 화면이 관찰되지 않아 동작을 판정하지 않는다.

`Bidi Text Base Direction` 하위 메뉴는 Content Based(관찰 시 선택), Left to Right, Right to Left 순서다. 선택 후 편집기 입력 방향 변화는 아직 조사하지 않았다.

빈 Home에서 `Recent Files`를 누르면 중앙의 넓은 팝업이 열린다. 위에는 `Recent Files` 제목과 `Show edited only` 체크박스(`Ctrl+E`), 왼쪽에는 Local History·Project(`Alt+1`)·Terminal(`Alt+F12`)·Notifications·Recent Locations(`Ctrl+Shift+E`) 순서의 이동 항목, 오른쪽에는 최근 파일이 없다는 빈 상태가 보였다. Code OSS의 일반 파일 선택기와 같은 화면이라고 가정하지 않는다.

`Recent Locations`는 이보다 넓은 중앙 팝업을 열었다. 제목 옆에 현재 항목 수 `(0)`이 있었고, 오른쪽 위에는 `Show edited only` 체크박스와 `Ctrl+Shift+E`가 표시됐다. 본문에는 일치하는 항목이 없다는 빈 상태가 보였다. `Escape`로 닫혔다.

## 공개 Java 프로젝트에서 채워진 최근 목록

공개 합성 Maven 프로젝트에서 `App.java`와 `Greeter.java`를 순서대로 열고 실제 `Ctrl+E`를 눌렀다. 편집기 위의 중앙 `Recent Files` 창은 빈 Home 화면의 창보다 넓으며, 오른쪽에 현재 파일 `Greeter.java`와 앞서 연 `App.java`를 최근 순서로 표시했다. 이전 파일 `App.java`가 기본 선택 상태였고 아래에는 선택 파일의 위치가 보였다. 왼쪽에는 Project·Build·Problems·Structure·Database·Terminal·Notifications·Recent Locations 등 프로젝트·설치 플러그인에 따라 달라지는 도구창 이동 항목이 들어갔다. 창의 위쪽에는 `Show edited only`와 `Ctrl+E`가 그대로 있다. 따라서 빈 Home의 두 열 팝업만으로 프로젝트의 최근 파일 흐름이 구현됐다고 판정할 수 없다.

최근 파일 창 왼쪽의 `Recent Locations`를 누르거나 편집기에서 `Ctrl+Shift+E`를 누르면, 중앙 `Recent Locations (1)` 창이 열렸다. `App.java` 한 항목에 상대 시각과 코드 미리보기 첫 다섯 줄이 보였고, 선택한 뒤 `Enter`를 누르면 창이 닫히며 `App.java` 편집기의 해당 위치로 이동했다. `Escape`는 창을 닫았다. 공개 시험 파일 외의 최근 기록·경로는 문서에 기록하지 않았다. 원본 화면은 비공개 `research/captures/paired/idea-20263-public-*`에 보관한다.

## 0.155.6 설치본과의 차이

Craft Anything CLI로 격리 설치본 Home의 `View`와 `Appearance`를 열어 읽었다. `View`는 Appearance, Editor Layout, Tool Windows, Show Bytecode, Quick Switch Scheme의 **5개** 항목이다. 원본의 13개 중 9개가 이 위치에 없고, 원본 Home의 `View`에는 없는 Editor Layout이 추가돼 있다. Appearance는 원본의 모드·배치 항목 일부를 제공하지만 상위 순서가 다르며, VS Code의 사이드바·패널·편집기 배치 및 확대/축소 항목이 그대로 들어와 있다. 현재 소스의 `MenubarViewMenu`와 `MenubarAppearanceMenu` 등록도 이 결과와 일치한다. 설치본 자료는 비공개 `rb-01556-view-top-craft.json`과 `rb-01556-view-appearance-craft.json`에 있다.

Home 전용 View 메뉴를 원본 순서로 배치하고, 후속 화면과 실제 동작을 항목별로 연결해 눌러야 한다. 메뉴 표시만으로 완료 처리하지 않는다. 동일 크기·언어의 원본/설치본 쌍 수락은 아직 없고 P0 전체 수락 **0/322**를 유지한다.

## 0.155.7 격리 설치본 재대조

Home 전용 `View` 상위 13개, `Appearance` 13개, `Main Menu` 세 개, `Bidi Text Base Direction` 세 개의 이름과 순서를 원본 관찰대로 배치했다. Craft Anything CLI로 실제 설치본에서 네 메뉴를 열어 표시 순서를 확인했다. `Recent Files`와 `Quick Switch Scheme`을 눌러 연 뒤 `Escape`로 닫았다. 다만 `Recent Files`는 화면 상단의 작은 선택기이고 원본의 중앙 두 열 팝업과 다르다. `Quick Switch Scheme`도 원본의 중앙 일곱 항목 팝업 대신 Code OSS 선택기를 연다. `Bidi` 방향과 `Main Menu`의 조건부 햄버거 설정을 포함한 일부 행은 비활성이다. 후속 화면과 결과를 원본과 같은 조건으로 수락한 것은 아니며 P0 **0/322**를 유지한다. [설치 후보 기록](desktop-01557-candidate-20261207.md)
