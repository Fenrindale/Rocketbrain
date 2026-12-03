# IntelliJ IDEA Project View Mode 직접 관찰

2026-12-03, 설치된 IntelliJ IDEA 2026.3을 별도 `IDEA_PROPERTIES` 프로필과 합성 Maven 프로젝트 `synthetic-pom`으로 실행했다. Craft Anything CLI 0.6.1의 `runtime-ui-read --clean-room`으로 각 입력 전후의 PID 소유 창·제목·크기를 기록했다. 화면 입력은 동일 PID·실행 파일·시작 시각·창 클래스·제목·HWND를 확인하는 CLI 보조 스크립트로 보냈다. 원본 코드·리소스, 기본 사용자 설정, 실제 프로젝트는 읽거나 변경하지 않았다. 원본 PNG·UI 트리·입력 결과는 Git에서 제외한 `research/captures/idea-view-settings-20261203/evidence/`에 보관한다.

| 관문 | 직접 본 결과 | 로컬 증거 단계 |
| --- | --- | --- |
| 진입·선택 | Project 헤더 오른쪽 `Options > View Mode`에 Dock Pinned, Dock Unpinned, Undock, Float, Window 순서로 나온다. | `39-project-options`, `40-project-view-mode-menu` |
| Undock 배치 | 선택 직후 Project 트리가 편집기 왼쪽을 덮는 오버레이로 이동하고 편집기 영역은 뒤에 남는다. | `41-select-undock` (`ev_a2a992ec…`) |
| Undock 포커스·복원 | Java 파일을 열고 실제 편집기 코드를 클릭하자 오버레이가 사라졌다. 왼쪽 Project 버튼을 누르면 같은 오버레이가 돌아온다. 빈 시작 화면 배경 클릭만으로는 닫히지 않았다. | `45-open-beta`, `46b-undock-editor-focus-code`, `47-undock-restore` |
| Float 배치 | 선택 후 `Project`라는 별도 `SunAwtDialog`가 화면 좌표 (732, 52), 456×927로 열렸다. 운영체제 제목 표시줄 없이 Project 도구창 헤더가 맨 위에 있다. | `48-select-float`, `49-float-dialog` (`ev_6e004447…`) |
| Float 메뉴 | 그 대화창의 오른쪽 Options에서 같은 View Mode 하위 메뉴가 열리고 Float 행에 체크가 있었다. | `50-float-options`–`53-float-mode-submenu` |
| Window 배치·포커스 | Window 선택 후 `Project - synthetic-pom` 별도 `SunAwtFrame`이 (724, 52), 472×935로 열렸다. 운영체제 제목 표시줄과 최소화·최대화·닫기 버튼이 있다. 메인 Java 편집기를 클릭해도 이 프레임은 닫히지 않고 뒤에 남는다. | `54-select-window`–`56-window-main-editor-focus` (`ev_8b5b7648…`) |
| Window 닫기·복원 | Project 프레임에 Alt+F4를 누르면 그 프레임만 닫혔다. 메인 왼쪽 Project 버튼을 누르면 별도 Project 프레임이 다시 열렸다. | `59-window-alt-f4`, `61-window-rail-restore-centre` (`ev_b6e8ab89…`) |
| Window 재시작 | 메인 창의 종료 확인 후 같은 격리 프로필·프로젝트로 다시 열었을 때 두 `SunAwtFrame`이 즉시 복원됐다. Project는 (724, 52), 472×935, 메인은 (260, 20), 1400×992였다. | `62-main-alt-f4-for-restart`–`64-restart-window-persists` (`ev_0b7b3ca2…`) |

동일 합성 프로젝트의 `Beta.java`에서 `Alpha.label()`에 Ctrl을 누른 채 약 700ms 호버하자 `Alpha`와 `public static String label()`을 보여 주는 팝업이 나왔다(`57-java-ctrl-hover`, 화면 SHA-256 `4ce291d6…`). Ctrl+클릭은 `Alpha.java` 새 탭을 열고 `label()` 선언을 선택했다(`58-java-ctrl-click`, `ev_ba56f838…`). 이 격리 프로젝트에는 JDK 미설정 경고가 있었지만 프로젝트 내부 메서드 탐색은 성공했다.

Float의 메인 창 최소화·다른 앱 앞뒤 관계·닫기·재시작, Undock의 재시작, Window 재시작 뒤 메뉴의 체크 상태는 이번 세션에서 직접 확인하지 않았다. 이 항목은 동등성 완료로 표시하지 않는다.
