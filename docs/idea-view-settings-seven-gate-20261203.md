# IntelliJ View·Settings 후속 관찰 관문

범위는 설치된 IntelliJ IDEA 2026.3의 Windows 화면이다. [7개 관문 원장](idea-view-settings-seven-gate-20261203.json)은 Settings 진입·저장, Main menu 배치, Project 도구창 View Mode, 상단 톱니의 View Mode, Editor Tabs의 **5개 흐름 × 7개 관문**을 나눈다. 이 문서와 JSON은 구현 완료나 Rocketbrain 설치본 동등성의 증거가 아니다. 현재 원본에서 전체 흐름을 끝까지 확인한 항목과 설치본 대응을 확인한 항목은 각각 **0개**다.

## 근거와 미확인 경계

2026-12-03 [첫 직접 관찰](idea-settings-cli-observation-20261203.md)에서 합성 POM 창의 상단 톱니 메뉴, Settings 대화창의 Appearance·Keymap·Editor Appearance, 변경 없는 Cancel 종료를 확인했다. 그 격리 프로필의 Main menu 필드는 `Hide under Hamburger Button`으로 보였다. 첫 시도의 `Ctrl+Alt+S` 입력은 Settings를 열지 못했다. [새 격리 프로필의 후속 관찰](idea-view-settings-cli-followup-20261203.md)에서는 같은 키가 실제로 Settings를 열었고, Main menu의 선택·Cancel·Apply·재시작과 Project 헤더 View Mode 하위 메뉴를 직접 확인했다. 두 격리 프로필의 초기값은 달랐다. Editor Tabs는 두 시험 모두 직접 확인하지 못했다.

[공식 Appearance](https://www.jetbrains.com/help/idea/2026.3/settings-appearance.html)는 Windows Main menu의 세 위치와 `Keep popups open for toggle items` 동작을 설명한다. [공식 도구창 View Mode](https://www.jetbrains.com/help/idea/2026.3/viewing-modes.html)와 [Project 도구창](https://www.jetbrains.com/help/idea/2026.3/project-tool-window.html)은 Project 헤더/Window 메뉴에서 여는 다섯 모드를 설명한다. 이 경로는 **상단 톱니 `View Mode…`와 같은 명령인지 아직 모른다**. [공식 Editor Tabs](https://www.jetbrains.com/help/idea/2026.3/settings-editor-tabs.html)는 탭 위치·한 줄 스크롤/압축·여러 줄·고정 탭·미리보기·닫기 정책을 설명한다. [공식 튜토리얼](https://www.jetbrains.com/help/idea/2026.3/customize-editor.html)은 `Ctrl+Alt+S` → Editor | General | Editor Tabs 경로를 제시한다. 공식 문구는 원본 설치본의 적용 시점, 취소 결과, 재시작 보존을 대신하지 않는다.

| 흐름 | 직접 확인한 범위 | 다음 화면 입력의 핵심 |
| --- | --- | --- |
| Settings 진입·저장 | 톱니 Settings와 실제 `Ctrl+Alt+S` 진입, 변경 후 Cancel 폐기·Apply 유지·OK 종료·재시작 | 에디터 포커스에서 같은 키와 기타 설정 페이지 적용 |
| Main menu 3종 | 세 선택지, Merge ↔ Show above 실제 배치, Cancel·Apply·재시작 | Hide under Hamburger 적용 및 각 배치의 메뉴 재진입 |
| Project 도구창 View Mode | Project 헤더 Options 하위의 다섯 선택지와 기본 Dock Pinned, Esc | Window 메뉴 동일성 및 각 모드의 창·포커스 동작 |
| 상단 톱니 View Mode | 행 표시와 클릭 시도 | 하위 팝업의 실제 명령 의미 확인 |
| Editor Tabs | 직접 관찰 0 | 설정 페이지, 탭 컨텍스트 메뉴, 취소·적용·재시작 |

## Rocketbrain 소스의 현재 진입 경로

이 정적 점검은 분기 기준 `1574ac97`의 `desktop/workbench/rocketbrainTitlebar.ts`만 대상으로 한다. 이후 통합 브랜치와 설치본의 동작을 판정한 결과가 아니다.

| 원본에서 확인할 작업 | 기준 소스에서 확인한 연결 | 필요한 후속 대조 |
| --- | --- | --- |
| Appearance의 Main menu 세 위치 | 사용자 Settings 페이지의 Appearance 필드는 `Interface scale` 하나다(209~212행). View | Appearance의 Main Menu는 `workbench.action.toggleMenuBar` 한 명령이다(529행). | 세 위치 선택·배치·저장·재시작 흐름이 해당 대화창에 있는지는 설치본과 통합 소스를 재검수해야 한다. |
| Editor | General | Editor Tabs | `editor-tabs`라는 내부 id의 페이지는 실제 경로가 `Editor | Code Style`이며 필드는 Tab size, Use spaces, Format on save다(218~235행). | 원본의 Editor Tabs 탭 표시·열기·닫기 정책과 다른 페이지이므로 명칭만으로 대응 완료로 세지 않는다. |
| Project 도구창 View Mode | Window | Active Tool Window 메뉴에는 Hide, Hide All/Restore, Jump to Last Tool Window가 등록돼 있다(538~542행). 소스의 `quickSwitchViewMode`는 IDE 전체의 Full Screen·Distraction Free·Presentation·Zen·Compact를 고른다(4274행 이후). | 원본의 Dock Pinned/Unpinned, Undock, Float, Window가 Project 헤더와 Window 메뉴의 같은 위치에서 동작하는지 별도 구현·설치본 대조가 필요하다. |

## 격리 실행과 기록 순서

1. 다른 GUI 검증이 끝났다는 작업 책임자의 신호를 받은 뒤에만 시작한다. `idea64.exe`와 Rocketbrain의 기존 실행 여부를 확인하고, 사용 중인 프로세스가 있으면 중단한다. `scripts/prepare-idea-view-census.ps1`이 생성한 `research/captures/idea-view-settings-20261203/manifest.json`의 합성 POM과 `idea.properties`만 사용한다. 네 설정·캐시·플러그인·로그 경로가 모두 해당 작업 트리 안에 있는지 확인한다. [JetBrains의 디렉터리 설정 문서](https://www.jetbrains.com/help/idea/2026.3/directories-used-by-the-ide-to-store-settings-caches-plugins-and-logs.html)와 [환경변수 설명](https://support.jetbrains.com/hc/en-us/articles/40138822446610-How-to-change-IDE-default-directories-used-for-config-plugins-and-caches-storage)에 맞춰, **Craft 및 IDEA를 시작하는 그 PowerShell 프로세스에서만** `IDEA_PROPERTIES`를 가리킨다. 사용자 기본 프로필은 열지 않는다.
2. Craft Anything CLI의 `--clean-room --allow-run native-window-capture`로 첫 화면 PNG·UI 트리를 기록한다. 이 명령은 시작한 앱을 촬영 후 종료한다. 이후에는 동일 격리 프로필을 CLI에서 별도로 실행해 Craft `runtime-ui-read --pid`로 매 단계 창·제목·좌표·HWND를 기록한다. Swing 내부 항목이 UI Automation에 안 보이면 화면 캡처를 보고 좌표를 수동 선정한다.
3. `scripts/idea-view-census-window.ps1`은 새 PID의 정확한 IDEA 실행 경로·시작 시각, 창 제목·클래스·HWND 소유 PID, 전경 PID를 확인한 뒤에만 클릭 또는 키를 보낸다. 이 도구의 `before-ui.json`, `after-ui.json`, `window.png`, `result.json`은 Git에서 제외되는 단계별 `evidence/` 아래에 둔다. 입력 API의 성공과 실제 화면 결과를 별도 기록한다. 다른 PID가 전경이면 입력하지 않는다.
4. 상단 톱니의 View Mode를 먼저 열어 의미를 분류한다. Project 도구창의 헤더/Window 메뉴 View Mode는 별도로 연다. 두 메뉴가 같다는 추정으로 관문을 합치지 않는다. 각 팝업은 Esc로 닫는 사례를 먼저 기록한다.
5. Main menu와 Editor Tabs는 **원래 값 → 변경 전 → Cancel 후 재열기 → Apply 후 같은 세션 → OK 후 닫힘 → 격리 프로필 재시작** 순서로 기록한다. 세 Main menu 위치에서 File/Edit/View 및 Settings 재진입 위치를 화면으로 확인한다. `Alpha.java`, `Beta.java`를 열고 탭 표시·고정·미리보기 상태를 비교한다. 모든 변경은 격리 프로필의 기본값으로 되돌린다.
6. 사용자 프로젝트, 계정, 설정 파일, JetBrains 바이너리·소스·아이콘은 검사하거나 공개 원장에 복사하지 않는다. 공개 문서에는 직접 본 텍스트·배치·동작과 로컬 증거 경로·해시만 적는다. 기능표의 완료 상태는 Rocketbrain 설치본에서 같은 조건의 버튼과 상태 전환을 재생한 뒤에만 갱신한다.

원시 스크린샷과 UI 트리는 공개 저장소에서 제외된다. `prepare` 스크립트는 GUI를 시작하지 않으며, 관찰용 창 입력 도구도 지정 PID·HWND의 검사를 통과하지 못하면 입력을 중단한다.

GUI 사용 순서가 허용된 뒤 실행할 CLI 명령의 형태는 다음과 같다. `$pid`는 PowerShell 자동 변수이므로 관찰 PID에는 `$ideaProcessId`를 쓴다. 창 제목·클래스·HWND는 방금 저장한 `runtime-ui-read` 결과로 확인한 정확한 값을 입력한다.

```powershell
$manifest = Get-Content .\research\captures\idea-view-settings-20261203\manifest.json -Raw | ConvertFrom-Json
if (Get-Process -Name idea64 -ErrorAction SilentlyContinue) { throw 'Another IDEA is running.' }
$env:IDEA_PROPERTIES = $manifest.ideaProperties
$startedAfterUtc = [DateTime]::UtcNow
$ideaProcess = Start-Process -FilePath $manifest.ideaExecutable -ArgumentList @($manifest.project) -PassThru
$ideaProcessId = $ideaProcess.Id
& $manifest.craftExecutable --clean-room --allow-run runtime-ui-read --pid $ideaProcessId --max-nodes 500
& .\scripts\idea-view-census-window.ps1 -TargetPid $ideaProcessId -NotBeforeUtc $startedAfterUtc -Action Snapshot -ExpectedClass 'SunAwtFrame' -ExpectedTitle '<exact observed title>' -WindowHandle <observed HWND> -EvidenceDirectory '.\research\captures\idea-view-settings-20261203\evidence\01-baseline'
```

`Snapshot` 단계의 실제 창 속성이 일치하면 `Click`에 클라이언트 좌표를 주거나 `CtrlAltS`를 별도 단계에서 실행한다. 한 단계가 실패하면 같은 증거 폴더를 재사용하지 않고 원인을 기록한다. `native-window-capture`는 일회성 첫 화면 확인에만 쓰며, 위의 지속 실행 PID 관찰에서는 Craft `runtime-ui-read`를 전후 증거로 사용한다.
