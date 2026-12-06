# IntelliJ Project 작업 화면 소스 대조 (2026-12-05)

기준 소스는 `19d808f4`다. 원본 입력 없이 기존 Craft Anything CLI 기록과 공개 제외된 캡처를 읽었다. 기준 화면은 `docs/ui-reference-observations-20261201.md`의 IntelliJ IDEA 2026.3 Maven 샘플 `idea-project.png` (`ev_768046783137a5aa5c90de49244d2bf423dbe054b2f04f424ac3d728d3205ad3`)과 `docs/idea-view-settings-cli-followup-20261203.md`, `docs/idea-project-view-mode-direct-observation-20261203.md`다. 뒤의 두 기록은 격리 프로필의 합성 Maven 프로젝트에서 Project 헤더와 View Mode를 실제로 조작했다.

| 영역 | 원본 화면 또는 입력 결과 | 현재 소스 대조 | 남은 같은 조건의 수용 검사 |
| --- | --- | --- | --- |
| 제목·상단 | 프로젝트 선택, VCS, 실행 구성과 Run/Debug가 한 줄이다. `Main menu`의 `Merge with Main Toolbar`와 `Show above Main Toolbar`를 적용하면 메뉴 줄 수가 바뀐다. | `rocketbrainTitlebar.ts`에 프로젝트·브랜치·실행 구성과 메뉴 배치 상태가 있다. Java/Database 전환 버튼은 원본 캡처의 그 위치에 없다. | 원본과 Rocketbrain을 같은 메뉴 설정·프로젝트·활성 파일로 열어 각 컨트롤의 위치, 클릭 뒤 상태, 재시작 복원을 비교한다. 모드 전환 버튼의 최종 위치는 별도 결정이 필요하다. |
| 왼쪽 레일·Project | 원본의 좁은 레일에서 Project를 열면 헤더는 `Project` 선택과 Options를 보여 준다. 트리에는 `.idea`, 소스, `pom.xml`, `External Libraries`, `Scratches and Consoles`가 보인다. | 레일·Project 헤더·Options와 Project 보기 전환은 있으나 `src/project-tree.js`가 `.idea`를 무조건 숨겼고 외부 라이브러리를 트리에 제공하지 않았다. 이번 변경은 `.idea`를 표시하고 가져온 JDT classpath/modulepath의 로컬 항목을 `External Libraries` 아래에 나열한다. Scratch 항목과 라이브러리 내부 패키지 탐색은 아직 없다. | Maven 샘플을 가져온 설치본에서 `.idea`와 `External Libraries`가 Project 왼쪽 트리에 나타나는지 확인한다. 라이브러리 행의 내용과 확장·탐색, Scratch 항목은 원본과 별도로 비교한다. |
| 중앙 편집기 | Java 파일을 열면 중앙 편집기 탭과 코드가 보인다. Ctrl 호버는 선언 정보 팝업, Ctrl 클릭은 선언 탭을 열었다. | 편집기와 선언 이동의 소스 경로는 있지만 이 소스 대조는 설치본 입력 결과를 확인하지 않았다. 과거 Rocketbrain 캡처는 Java Setup을 중앙에 표시했다. | 같은 합성 Java 파일을 열어 편집기, Ctrl 호버·클릭의 팝업 위치와 새 탭 결과를 나란히 재생한다. 첫 프로젝트 진입에서 Java Setup이 언제 뜨는지도 확인한다. |
| 하단·오른쪽 | 원본 캡처에는 하단 도구창 버튼과 오른쪽 알림·기타 도구창 레일이 있다. | `rocketbrainTitlebar.ts`는 Run·Find·Terminal·Problems 등을 하단에, Structure 등을 오른쪽에 연결한다. 이 정적 확인으로 각 버튼의 설치본 위치·결과는 판정할 수 없다. | 같은 프로젝트·도구창 상태에서 양쪽 버튼의 위치와 숨김·복원을 조작한다. |
| 메뉴·View | Project Options의 순서는 Behavior, Appearance, Sort By, Edit Scopes, Speed Search, Group Tabs, View Mode, Move to, Resize, Remove from Sidebar, Help다. View Mode의 Undock은 편집기 위 오버레이, Float는 별도 무테 창, Window는 별도 제목 표시줄 창으로 관찰됐다. | 메뉴 항목과 각 모드 호스트는 소스에 있다. `test/desktop-workbench.test.js`는 DOM과 상태를 검증하지만 설치본의 팝업 좌표, 포커스, 실제 창 동작을 대신하지 못한다. | Project 헤더에서 메뉴를 직접 열고 순서·위치·선택 상태를 대조한다. 각 모드의 포커스·닫기·복원·재시작을 실제 창에서 재생한다. |

이번 변경의 라이브러리 목록은 Java 언어 엔진이 현재 가져온 프로젝트 스냅샷에 기록한 **로컬 경로만** 표시한다. JAR 내부 클래스·패키지 탐색과 SDK 노드는 구현 범위 밖이다. 원본 앱과 Rocketbrain 설치본의 짝지은 조작 검증을 완료한 것으로 세지 않는다.
