# Project Group Tabs 소스 구현 범위 (2026-12-04)

## 근거

- 설치된 IntelliJ IDEA 2026.3의 Project 헤더 Options에서 `Group Tabs`가 체크된 행으로 보였다. 입력·화면 기록은 [View·Settings CLI 후속 관찰](idea-view-settings-cli-followup-20261203.md)의 `25-project-header-options`에 있다.
- [IntelliJ IDEA 공식 Project tool window 문서](https://www.jetbrains.com/help/idea/project-tool-window.html)는 이 옵션을 켜면 헤더 왼쪽에 보기 선택 목록을, 끄면 각 보기를 별도 탭으로 표시한다고 설명한다. 같은 문서에서 `Select Next View or Tab`(Alt+Right), `Select Previous View or Tab`(Alt+Left), `Show List of Views or Tabs`(Alt+Down)은 옵션을 끈 경우의 헤더 명령으로 기재한다.

## 이번 소스 구현

| 경로 | 동작 |
| --- | --- |
| Project 헤더 Options → Group Tabs | 체크 상태를 전환하고 로컬 프로필에 보존한다. 기본값은 켜짐이다. |
| 켜짐 | Project 헤더 왼쪽에서 현재 보기 이름을 눌러 목록을 열고 보기를 선택한다. |
| 꺼짐 | 같은 위치에 Project, Packages, Project Files, Open Files 탭을 표시하고 선택한 탭으로 실제 트리 보기를 전환한다. Alt+Left/Right는 이전·다음 보기, Alt+Down은 보기 목록에 연결한다. 이 단축키는 꺼진 상태의 Project 트리에만 적용한다. |
| Undock·Float·Window | 분리된 Project 헤더에도 같은 선택 UI와 체크 상태를 적용한다. |
| 상태 동기화 | 확장의 실제 Project 보기와 Workbench 헤더가 명령으로 동기화된다. 보기 선택은 기존 workspaceState에, Group Tabs 여부는 Workbench 프로필에 저장된다. |

소스 시험은 헤더 메뉴, 체크 전환, 도킹·분리 헤더, 탭 선택, 보기 순환, 상태 복원, 단축키 조건을 검사한다. Windows 잠금 중에는 원본의 `Group Tabs` 해제 화면과 재시작 결과를 직접 관찰하지 못했고, Rocketbrain 설치본에서 버튼·키를 누르는 검증도 진행하지 못했다. 원본의 보기 목록 전체와 각 탭의 세부 시각 배치는 이 기록만으로 동등하다고 판정하지 않는다.
