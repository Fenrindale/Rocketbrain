# IntelliJ IDEA 전체 작업 흐름 재관찰과 요구사항

기준일: 2026-12-01. 대상은 설치된 IntelliJ IDEA 2026.3의 Windows 기본 작업 흐름과 기존 기능표의 IDEA-001~IDEA-120이다. Rocketbrain의 기능 구현 여부는 이 문서에서 추정하지 않는다. 색·아이콘·제품 이름보다 **진입 위치, 상태에 따른 표시, 입력 대화창, 취소·오류·성공 결과, 도구창 배치와 키 입력**을 요구사항으로 삼는다.

## 근거의 경계

| 표기 | 뜻 | 이번 범위 |
| --- | --- | --- |
| 화면 | Craft Anything CLI `--clean-room`으로 설치본 창을 캡처하고 그 픽셀을 읽었다. | 이번 재촬영의 IntelliJ Home과 이전에 촬영한, 이미 열린 Maven 프로젝트의 Project 창·상단 위젯·도구창 줄. |
| 문서 | JetBrains 2026.3 공식 도움말이 동작을 설명한다. | 아래 표의 대부분의 메뉴·팝업·실행 결과. 설치본에서 눌러 본 증거는 아니다. |
| 미관찰 | 해당 대화창이나 조작 결과의 원본 설치본 증거가 없다. | 가져오기, 리팩터링, 실행 구성, 디버그, 테스트, Spring/JPA, Settings 내부 화면 등. |

이번 턴의 Home 재촬영 근거는 로컬 `research/captures/reassessment-20261201/idea-welcome.png` (`ev_a666ec0118d6f62cbd328d18307c6588222fe5adb2a7c7695fe698a8c832abfa`, UI Automation 노드 8개)다. Craft 요청은 `dontReopenProjects` 인수로 기존 프로젝트를 다시 열지 않고 초기 화면을 촬영했으며, 별도 JetBrains 설정 프로필 경로는 지정하지 않았다. 이전의 열린 Maven 프로젝트 화면 근거는 로컬 `D:/Workspace/Rocketbrain-UI-reference-20261201/idea-project.png` (`ev_768046783137a5aa5c90de49244d2bf423dbe054b2f04f424ac3d728d3205ad3`)다. 두 화면 모두 Craft 0.6.1의 clean-room 경로로 캡처했으며, 원본 소스·바이트코드·리소스는 입력에 포함하지 않았다. 캡처 파일 자체는 공개 저장소에 싣지 않는다.

Craft의 Windows 화면 조작은 UI Automation 트리의 이름 있는 요소에 한정된다. 보유 IntelliJ 캡처의 트리는 시스템 창 요소 8개뿐이다. `runtime-ui-walkthrough-record`의 내부 버튼 조작도 `element_not_found`였고, 이 CLI에는 좌표 클릭이나 키 입력 명령이 없다. 보유 PNG를 `triage --clean-room`과 `chat --clean-room --target`으로 여는 시도 역시 “looks inside the original; Clean room never does”로 거부됐다. 따라서 **아래 문서 근거를 원본 설치본 클릭 검증으로 세지 않는다**. [기존 조작 기록](ui-reference-observations-20261201.md)

## 화면에서 직접 확인한 기본 배치

공식 안내의 설정 경로 분리 방식으로 만든 새 시험 프로필에서는 Home보다 먼저 `Import Settings` 화면이 나타났다(`ev_72314f6a40d80f611c14b31652e3626e5930337deb3e41013b7bb2f337ca9de2`). 중앙에 JetBrains IDEs·Visual Studio Code 가져오기, 아래에 Skip Import, 오른쪽 아래에 Other Options가 보였다. 이번에는 어느 항목도 누르지 않았으므로 선택 뒤 페이지와 실제 가져오기 결과는 미관찰이다. [VS Code 설정 가져오기 안내](https://www.jetbrains.com/help/idea/how-to-move-to-intellij-idea-from-vs-code.html)

같은 빈 프로필의 두 번째 실행에서는 Import Settings 없이 최근 프로젝트가 없는 Home이 나타났다(`ev_e3e3915e63236b73055ff3029ea22ca476814d231bae284996e514098fa4fcd1`). 언어팩 제안 알림은 조건부 요소로 보이며 기본 Home 버튼 위치의 필수 요소로 계산하지 않는다. 직접 Skip Import를 누른 전환 결과와는 구분한다.

| 상태 | 확인한 위치와 표시 | 아직 확인하지 못한 것 |
| --- | --- | --- |
| Home, 프로젝트 미개방 — **이번 턴 재촬영** | 상단에 메뉴·Home 이름·검색·설정, 왼쪽 좁은 도구창 줄과 `프로젝트 및 파일` 패널. 패널 상단에 `열기`, `신규`, `저장소 복제`, `원격에 연결`, 아래에 최근 프로젝트 검색과 목록. 중앙에는 새 Markdown·파일 열기·터미널 빠른 동작, 아래에는 플러그인·테마·키맵 선택. 오른쪽 알림 줄과 하단 상태줄. | 각 버튼 클릭 뒤의 대화창, 최근 프로젝트 문맥 메뉴, 파일·원격 연결 결과. |
| Maven 프로젝트가 열린 창 — **이전 촬영** | 상단 프로젝트·Version Control·현재 실행 구성·Run/Debug·검색·설정 위젯. 왼쪽 아이콘 줄의 Project를 열면 `src`, `pom.xml`, External Libraries, Scratches and Consoles가 트리에 표시된다. 오른쪽 알림 줄과 하단 상태줄. | 프로젝트 트리 항목 클릭·우클릭 결과, Java 편집기·Run·Debug·Build 화면. 중앙에 보인 에이전트 안내는 동적 플러그인 콘텐츠라 기본 IDE 요구사항으로 고정하지 않는다. |

상단 프로젝트·VCS·실행 위젯의 상세 선택 결과, 도구창 배치 변경과 상태 저장은 [IntelliJ UI 안내](https://www.jetbrains.com/help/idea/guided-tour-around-the-user-interface.html)·[New UI 안내](https://www.jetbrains.com/help/idea/new-ui.html)의 문서 근거다.

## 작업별 요구사항

표의 `화면`은 **진입점의 위치만** 직접 본 경우를 포함한다. 팝업 내용과 클릭 결과의 근거는 각 행의 공식 문서다. 목록에 없는 선택지와 조건을 추측해 구현하지 않는다.

| ID · 기능표 | 사용자가 시작하는 위치와 요구되는 흐름 | 완료 판정에 필요한 상태·결과 | 근거 |
| --- | --- | --- | --- |
| I-01 · IDEA-001/002/042/051/069-071/118 | Home의 열기·신규·복제, 최근 프로젝트, 열린 창의 File 메뉴·프로젝트 위젯에서 시작한다. 폴더·빌드 파일·기존 소스·복제 저장소를 구분하고, 모델 후보·현재/새 창·신뢰·JDK·첫 동기화를 순서에 맞게 안내한다. | 미신뢰·다중 모델·빌드 실패·취소·재시도와 재열기 후 트리·도구창·실행 구성이 일치한다. 세부 12단계는 별도 감사표를 적용한다. | 진입 위치 화면; [가져오기](https://www.jetbrains.com/help/idea/import-project-or-module-wizard.html), [신뢰](https://www.jetbrains.com/help/idea/project-security.html), [세부 목록](idea-project-import-audit-20261201.md) 문서 |
| I-02 · IDEA-001/002/014/019/048/049 | Project 창과 상단 프로젝트 위젯에서 패키지·모듈·소스·라이브러리·Scratch를 탐색한다. Project 선택·우클릭·`Alt+Insert`의 새 항목 메뉴와 현재 파일 선택, `View > Tool Windows`의 복원 경로가 이어진다. | 빈/다중 모듈/외부 라이브러리에서 같은 트리와 파일 열기 결과, 포커스·선택·재시작 상태를 확인한다. | Project 위치 화면; [Project 창](https://www.jetbrains.com/help/idea/project-tool-window.html), [UI](https://www.jetbrains.com/help/idea/guided-tour-around-the-user-interface.html) 문서 |
| I-03 · IDEA-003/004/015-023 | 상단 검색 또는 Shift 두 번의 Search Everywhere, `Navigate` 메뉴, 편집기 참조의 Ctrl+클릭·Ctrl+B, Find Usages·Structure·계층/다이어그램을 연결한다. 검색 팝업은 범주·범위·결과 선택·미결과를 다룬다. | 메서드 호출·오버로드·상속·생성 소스·라이브러리의 실제 대상이 열리고 Back/Forward, 사용처 창, 범위 변경 결과가 일치한다. | [Search Everywhere](https://www.jetbrains.com/help/idea/searching-everywhere.html), [Find Usages](https://www.jetbrains.com/help/idea/find-highlight-usages.html), [탐색](https://www.jetbrains.com/help/idea/navigating-through-the-source-code.html) 문서 |
| I-04 · IDEA-005-012/036/037/119 | 중앙 Java 편집기의 완성 목록·문서 팝업·인레이 힌트·gutter·템플릿·문맥 액션을 현재 커서와 파일 타입에 맞게 연다. `Alt+Enter`의 제안/수정과 `Alt+Insert`의 생성 목록을 실제 적용까지 연결한다. | 키 입력·마우스·메뉴가 동일한 작업을 수행하고, 미해결 심벌·잘못된 타입·읽기 전용·색인 중 상태가 각각 명확히 표시된다. | [완성](https://www.jetbrains.com/help/idea/auto-completing-code.html), [Intention](https://www.jetbrains.com/help/idea/intention-actions.html), [UI](https://www.jetbrains.com/help/idea/guided-tour-around-the-user-interface.html) 문서 |
| I-05 · IDEA-024-035 | 편집기·Project 문맥 메뉴와 `Refactor This`에서 Rename·Move·Change Signature·Safe Delete·Extract·Inline·생성을 연다. 작업마다 값 입력, 적용 범위, 충돌, Preview, 취소, Refactor를 제공한다. | 상속·오버로드·제네릭·Spring/리소스 참조가 바뀌거나 안전하게 거부되고, 미리보기 내용과 실제 변경·Undo가 대응한다. 명령 이름만 같으면 완료가 아니다. | [리팩터링](https://www.jetbrains.com/help/idea/refactoring-source-code.html), [UI 팝업](https://www.jetbrains.com/help/idea/guided-tour-around-the-user-interface.html) 문서 |
| I-06 · IDEA-036-041 | 실시간 강조·gutter·`Alt+Enter`와 `Analyze`의 검사 실행, Problems 창의 범위·심각도·상세·수정으로 이어진다. | 현재 파일과 프로젝트 범위, 검사 프로필, 수정 전후 상태를 분리하고 실패/취소/대량 수정 결과를 보여 준다. | [검사](https://www.jetbrains.com/help/idea/running-inspections.html), [문제 해결](https://www.jetbrains.com/help/idea/resolving-problems.html), [Problems](https://www.jetbrains.com/help/idea/problems-tool-window.html) 문서 |
| I-07 · IDEA-042-050/120 | Project Structure·Settings에서 프로젝트/모듈 JDK·언어 수준·SDK·라이브러리와 빌드 설정을 바꾼다. Kotlin·Scala·Groovy·JavaFX 등은 해당 플러그인/프로젝트 조건에서만 진입점을 보인다. | 설정 저장 후 색인·완성·컴파일·Run이 같은 JDK/모듈을 쓰며, 누락 SDK와 충돌을 설명한다. 언어별 내부 화면은 별도 원본 관찰 전 미확정이다. | [프로젝트 구조](https://www.jetbrains.com/help/idea/project-settings-and-structure.html), [설정](https://www.jetbrains.com/help/idea/configure-project-settings.html) 문서 |
| I-08 · IDEA-051-065 | Spring/JPA 감지 후 editor gutter, Spring/Beans·Persistence 도구창, Services 런타임 탭, JPA Console로 이동한다. Bean/endpoint/entity 관계 탐색과 쿼리 실행은 선택한 프로젝트·프로필·데이터 소스와 이어진다. | Spring Boot/JPA 의존성이 없을 때 진입점을 숨기거나 조건을 설명하고, 정적 모델과 실행 중 Actuator·디버거 값을 구분한다. JPQL 실행은 컴파일·데이터 소스 등 전제조건을 확인한다. | [Spring 창](https://www.jetbrains.com/help/idea/spring-tool-window.html), [Spring Boot](https://www.jetbrains.com/help/idea/spring-boot.html), [JPA Console](https://www.jetbrains.com/help/idea/using-jpa-console.html) 문서 |
| I-09 · IDEA-066-068 | Quarkus·Micronaut·Jakarta EE 지원은 해당 플러그인·프로젝트 감지 후 메뉴·gutter·Run 구성·서비스 창에 나타나야 한다. | 활성화 조건과 배포/디버그 결과를 프로젝트별로 검증한다. 이번 조사에서 각 설치본 화면은 관찰하지 못했다. | 기능표 해당 행의 공식 문서 후보; 원본 화면 미관찰 |
| I-10 · IDEA-069-074 | Maven/Gradle 도구창의 작업·의존성·동기화 버튼, 상단 Run 위젯과 `Run > Edit Configurations`의 구성 목록·템플릿·인수/환경·JDK·사전 작업을 하나의 프로젝트 모델에 묶는다. | 빌드 파일 수정→재동기화→작업 실행→Build/Run 출력의 오류·취소·재시도·저장 구성 유지까지 확인한다. | [Maven 창](https://www.jetbrains.com/help/idea/maven-projects-tool-window.html), [빌드 재가져오기](https://www.jetbrains.com/help/idea/importing-process.html), [Run 구성](https://www.jetbrains.com/help/idea/run-debug-configuration.html) 문서 |
| I-11 · IDEA-075-083 | 상단 Debug/Run·gutter 중단점에서 디버그를 시작하고, 하단 Debug 창에서 세션·스레드·프레임·변수·Watch·식 평가·Step/Resume/Stop을 조작한다. 조건/예외/원격 attach/HotSwap은 각 팝업과 상태에 반영한다. | 중단점 전·도달·프로세스 종료, 다중 세션, 예외·필터·변수 수정 실패가 화면과 실제 JVM 결과에 일치한다. | [Debug 창](https://www.jetbrains.com/help/idea/debug-tool-window.html), [Attach](https://www.jetbrains.com/help/idea/attach-to-process.html) 문서 |
| I-12 · IDEA-084-089 | 편집기 gutter·Project·Structure·Run 위젯에서 JUnit/TestNG 테스트·디버그·커버리지를 시작하고 Run/Coverage 창에서 트리·실패 diff·재실행·필터를 본다. 프로파일러·스레드·힙 창은 실행/자료 조건에 맞춰 표시한다. | 단일 테스트·클래스·패키지·실패 재실행, 테스트별 커버리지와 빌드 도구 위임을 구별한다. | [테스트](https://www.jetbrains.com/help/idea/performing-tests.html), [커버리지](https://www.jetbrains.com/help/idea/code-coverage.html) 문서 |
| I-13 · IDEA-090-095 | 상단 VCS/브랜치 위젯, Commit·Git 창, 편집기 변경 표시에서 Diff·Stage·Commit·Branch·Merge·Rebase·Shelf·PR로 이동한다. | 충돌/인증 실패/미저장 변경을 반영하고 취소·되돌리기 뒤 작업 트리와 UI 상태가 일치한다. | 위젯 위치 화면; [Git 흐름](https://www.jetbrains.com/help/idea/working-with-git-tutorial.html), [브랜치](https://www.jetbrains.com/help/idea/manage-branches.html) 문서 |
| I-14 · IDEA-096-100 | SSH/WSL/Container/Docker/Kubernetes는 Home의 원격 진입점 또는 프로젝트의 서비스·설정 도구창에서 시작한다. | 연결/인증/끊김·재접속, 로컬/원격 프로젝트 경계와 실행 대상 전환을 분리한다. Home 버튼만 직접 보았고 내부 흐름은 미관찰이다. | Home 화면; 기능표 해당 행의 공식 문서 후보 |
| I-15 · IDEA-101-110 | Terminal, HTTP Client, OpenAPI, Web, 내장 DB, Python/Notebook 등은 파일 타입·플러그인·연결 조건에서 편집기·도구창·Run 항목으로 진입한다. | 문맥에 없는 화면을 상시 표시하지 않고 각 파일·세션/커널/데이터 소스와 결과 탭을 연결한다. 이번 조사에서 개별 제품 화면은 미관찰이다. | [UI의 도구창 원칙](https://www.jetbrains.com/help/idea/guided-tour-around-the-user-interface.html); 기능별 직접 관찰 필요 |
| I-16 · IDEA-111-118 | `File > Settings`, `View > Tool Windows/Appearance`, `Window > Layouts`, 플러그인·키맵·동기화·신뢰 설정의 계층과 검색·적용·취소를 제공한다. 기본 키맵과 사용자 변경·충돌 표시, 위치·크기·보기 방식의 저장·복원을 지원한다. | Java/DB 모드 전환·재시작 후 사용자 설정이 남고, 도구창 버튼을 숨긴 상태에서도 메뉴로 복구된다. 외부 플러그인·AI/MCP 기능은 제품/설치 조건을 따로 기록한다. | [도구창 배치](https://www.jetbrains.com/help/idea/manipulating-the-tool-windows.html), [프로젝트 설정](https://www.jetbrains.com/help/idea/configure-project-settings.html), [키맵](https://www.jetbrains.com/help/idea/configuring-keyboard-and-mouse-shortcuts.html) 문서 |

## 기능표에서 빠지거나 흐름이 부족한 일상 작업

아래는 가장 가까운 기존 IDEA 행을 적은 **추가 요구사항 후보**다. 해당 행의 이전 구현 판정을 변경하지 않으며, 10개 모두 공식 도움말로만 확인했다. 원본 설치본에서 메뉴나 팝업을 직접 눌러 본 항목은 없다.

| 후보 · 가장 가까운 행 | 사용자 진입 → 팝업·설정 → 확인할 결과 | 공식 근거 | 관찰 등급 |
| --- | --- | --- | --- |
| E-01 편집기 탭·분할 · IDEA-001/005 | 편집기 탭 우클릭 또는 `Window > Editor Tabs`에서 Split Right/Down, 이동·닫기·Pin을 선택한다. Settings의 preview tab·탭 위치를 바꾼 뒤 파일 열기와 분할·재시작 상태를 확인한다. | [Editor basics](https://www.jetbrains.com/help/idea/using-code-editor.html) | 문서만; 클릭 미관찰 |
| E-02 저장·외부 변경 · IDEA-010/011/013 | `File > Save All` 또는 `Ctrl+S`, `Settings > Appearance & Behavior > System Settings`의 자동 저장·외부 변경 동기화, `Settings > Tools > Actions on Save`의 포맷·import 정리를 연결한다. 수정 표시, 실행·전환 뒤 저장, 외부 변경 충돌과 설정 적용 결과를 확인한다. | [Save and revert changes](https://www.jetbrains.com/help/idea/saving-and-reverting-changes.html) | 문서만; 클릭 미관찰 |
| E-03 소스 루트 지정 · IDEA-002/042/071 | Project 창에서 디렉터리 우클릭 `Mark Directory As`로 Sources·Test Sources·Resources·Excluded 등을 선택한다. Project Structure의 Content Root와 연결해 트리 표시·완성·빌드/테스트 대상이 바뀌는지 확인한다. | [Project tool window](https://www.jetbrains.com/help/idea/project-tool-window.html), [Content roots](https://www.jetbrains.com/help/idea/content-roots.html) | 문서만; 클릭 미관찰 |
| E-04 Build 결과·Sync 창 · IDEA-069-072 | `Build > Build Project`, Maven/Gradle 도구창의 Sync/Reload 뒤 같은 Build 창의 `Build Output`·`Sync` 탭을 연다. 오류 행 클릭의 소스 이동, Rerun·Stop·Pin·필터·경고/성공 단계 표시와 재실행 결과를 확인한다. | [Build tool window](https://www.jetbrains.com/help/idea/build-sync-tool-window.html) | 문서만; 클릭 미관찰 |
| E-05 Run 결과창의 세션 · IDEA-073/074 | 상단 Run 위젯이나 gutter에서 실행 후 Run 창의 여러 세션 탭을 선택한다. Rerun·Stop·Pin과 출력 검색을 조작하고, 새 실행이 이전 출력을 교체하거나 고정 탭을 보존하는 결과를 확인한다. | [Run applications](https://www.jetbrains.com/help/idea/running-applications.html), [Run tool window](https://www.jetbrains.com/help/idea/run-tool-window.html) | 문서만; 클릭 미관찰 |
| E-06 Local History 복구 · IDEA-013 | 편집기 또는 Project 창 우클릭 `Local History > Show History`를 열어 타임스탬프·diff를 본다. 일부 코드, 전체 파일, 삭제된 파일 각각의 복원·취소 결과를 확인한다. | [Local History](https://www.jetbrains.com/help/idea/local-history.html) | 문서만; 클릭 미관찰 |
| E-07 Run Anything 팝업 · IDEA-073 | `Ctrl` 두 번 또는 사용자 지정 상단 버튼으로 팝업을 연다. 저장 구성·Maven/Gradle 작업뿐 아니라 애플리케이션·스크립트·명령·최근 프로젝트 검색과 구문 제안, 입력 오류·실행 결과를 확인한다. | [Run anything](https://www.jetbrains.com/help/idea/running-anything.html) | 문서만; 클릭 미관찰 |
| E-08 Notifications · IDEA-001/113 | 오른쪽 알림 버튼 또는 `View > Tool Windows > Notifications`로 창을 열고 Timeline·Suggestions를 본다. `Settings > Appearance & Behavior > Notifications`에서 이벤트 그룹·표시 위치/방식을 바꾼 뒤 알림과 복원 결과를 확인한다. | [Notifications](https://www.jetbrains.com/help/idea/notifications.html) | 문서만; 클릭 미관찰 |
| E-09 최근 파일·위치·Switcher · IDEA-004 | `Ctrl+E` Recent Files, `Ctrl+Shift+E` Recent Locations의 edited-only·검색, `Ctrl+Tab` Switcher에서 파일과 도구창을 선택한다. Back/Forward와 초점·선택·삭제 항목의 결과를 확인한다. | [Recent files and changes](https://www.jetbrains.com/help/idea/recent-files-and-changes.html), [Windows 키맵](https://www.jetbrains.com/help/idea/reference-keymap-win-default.html) | 문서만; 클릭 미관찰 |
| E-10 View 메뉴·화면 모드 · IDEA-001/113 | `View > Appearance`에서 Main Menu(햄버거·병합·상단 분리), Toolbar·Navigation Bar·Tool Window Bars·Status Bar를 켜고 위치를 바꾼다. `View > Appearance`와 Quick Switch Scheme에서 Full Screen·Distraction-free·Presentation·Zen·Compact를 전환·복귀한다. `Settings > Appearance & Behavior > Menus and Toolbars`의 추가·이동·제거·복원 뒤 버튼과 메뉴의 실제 위치, 재시작 상태를 확인한다. | [Menus and toolbars](https://www.jetbrains.com/help/idea/customize-actions-menus-and-toolbars.html), [Viewing modes](https://www.jetbrains.com/help/idea/ide-viewing-modes.html) | 문서만; 클릭 미관찰 |

## 기존 120행 전수 대조의 범위

| 기능표 범주 | 포함 ID | 행 수 | 이번 요구사항 묶음 |
| --- | --- | ---: | --- |
| 작업 공간·편집기 | IDEA-001~014, IDEA-119 | 15 | I-01~04, I-16 |
| 탐색·구조 분석 | IDEA-015~023 | 9 | I-03 |
| 리팩터링·코드 생성 | IDEA-024~035 | 12 | I-05 |
| 검사·품질·보안 | IDEA-036~041 | 6 | I-04, I-06 |
| JVM 언어·프로젝트 | IDEA-042~050 | 9 | I-01, I-07 |
| Spring·영속성 | IDEA-051~065 | 15 | I-01, I-08 |
| 기타 JVM 프레임워크 | IDEA-066~068, IDEA-120 | 4 | I-07, I-09 |
| 빌드·실행 | IDEA-069~074 | 6 | I-01, I-10 |
| 디버깅 | IDEA-075~083 | 9 | I-11 |
| 테스트·프로파일링 | IDEA-084~089 | 6 | I-12 |
| VCS·리뷰 | IDEA-090~095 | 6 | I-13 |
| 원격·컨테이너 | IDEA-096~100 | 5 | I-14 |
| 웹·API·데이터 도구 | IDEA-101~110 | 10 | I-15 |
| 설정·확장·AI | IDEA-111~118 | 8 | I-16 |

이 표는 **목록상 모든 IDEA 행에 요구사항 묶음을 지정했다는 뜻**이다. 개별 기능의 원본 설치본 동작 검증이나 Rocketbrain의 동등성 완료를 뜻하지 않는다. 기존 초기 기능표에서 근거가 `미확인`인 IDEA-020/022/030/045/047/058/060/061/062/063/064/067/082/083/086/091/111/119는 이번 캡처로 해소하지 않았다. 공식 문서가 있는 기능도 제품 에디션·플러그인·프로젝트·실행 조건을 개별 확인하기 전까지 설치본 관찰 완료로 바꾸지 않는다.

## 모든 화면에 공통으로 필요한 검사

1. **진입 위치**: 기본 상단/측면/하단 영역, 메인 메뉴, 우클릭, 키보드가 같은 작업을 가리키는지 확인한다. 프로젝트 미개방·파일 선택·실행 중 상태별 비활성/숨김도 기록한다.
2. **팝업과 선택창**: 입력 필드·기본값·검증 메시지·Preview·뒤로·취소·확인·Escape의 포커스와 후속 화면을 별도로 기록한다.
3. **결과**: 편집기/도구창/하단 탭의 위치, 실제 파일·프로젝트·JVM·DB 상태, 오류와 재시도, Undo와 재시작 보존을 확인한다.
4. **View 설정**: 도구창별 크기·가장자리·보기 방식·버튼 줄·이름 있는 배치를 바꾼 후에도 동일 작업을 다시 찾을 수 있어야 한다.
5. **검증 조건**: 빈 프로젝트, Maven/Gradle 단일·복합 빌드, Spring/JPA, JUnit/TestNG, Git 충돌, 미신뢰 프로젝트, 실패한 빌드/실행의 별도 합성 샘플을 사용한다. 사용자의 실제 프로젝트는 관찰 자료로 재사용하지 않는다.

## 아직 직접 관찰해야 할 화면

우선순위는 ① Open/New/Clone과 Trust·JDK·동기화의 각 대화창, ② Java 편집기의 Ctrl+클릭·검색/완성/Quick Fix·Refactor Preview, ③ Run 구성·Debug/테스트/커버리지 결과, ④ Spring·JPA 창, ⑤ View/Settings·키맵 변경과 저장이다. 그 뒤 IDEA-066~120의 조건부/확장 화면을 샘플별로 본다. Craft 0.6.1의 UIA 제한이 계속되면 CLI 캡처로 직접 볼 수 있는 상태와 공식 문서 근거를 분리한 채 남겨 두고, 클릭 결과를 확인하지 않은 기능은 완료로 올리지 않는다.
