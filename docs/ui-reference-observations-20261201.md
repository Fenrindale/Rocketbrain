# 작업 화면 관찰 기록

추가 재점검에서 Craft Anything CLI 0.6.1로 IntelliJ Home (`ev_a666ec0118d6f62cbd328d18307c6588222fe5adb2a7c7695fe698a8c832abfa`)과 DataGrip 기본 창 (`ev_95b126fbf612589e2ae58fbb2e401c48f49a755305da99a17381764137635724`)을 다시 촬영했다. 두 Windows UI Automation 트리는 모두 시스템 요소 8개만 반환했다. 이 새 촬영은 `dontReopenProjects`를 사용했고 별도 JetBrains 설정 프로필 경로는 지정하지 않았다. 화면 파일은 로컬 근거로 보관하며 내부 팝업의 클릭 결과로 해석하지 않는다. [전체 요구사항 재점검](reference-product-requirements-20261201.md)

JetBrains 공식 설정 경로 분리 방식으로 D 드라이브에 빈 시험 프로필을 따로 만든 뒤 첫 실행 화면도 촬영했다. IntelliJ `Import Settings`는 `ev_72314f6a40d80f611c14b31652e3626e5930337deb3e41013b7bb2f337ca9de2`, DataGrip의 같은 화면은 `ev_f8fcd18ab6058d873c51ea06c658c675cc99e6986f1a87b39e4b46d052be735b`다. 두 화면에는 JetBrains IDEs·Visual Studio Code·Skip Import·Other Options가 보였다. 선택 뒤 화면이나 동작은 확인하지 않았다. [JetBrains 설정 경로 분리](https://support.jetbrains.com/hc/en-us/articles/40501983422098-Changing-IDE-default-directories-used-for-config-plugins-and-caches-storage)

동일한 빈 프로필을 다시 시작하면 IntelliJ는 최근 프로젝트가 없는 Home(`ev_e3e3915e63236b73055ff3029ea22ca476814d231bae284996e514098fa4fcd1`), DataGrip은 `default` 프로젝트와 Database Explorer(`ev_802618f85c377b87a3abf2072daf4fdd02024d24aabe3514b86e90d15ccaeeb0`)를 표시했다. DataGrip의 Quick Tour와 클라우드 안내, 언어팩·보안 알림은 이 상태에서 보였으나 동적 안내이므로 기본 창 구성에 고정하지 않는다. Skip Import 클릭 자체는 관찰하지 않았다.

같은 날 Craft Anything CLI 0.6.1로 각 제품을 다시 시작해 초기 화면을 캡처했다. IntelliJ 기록은 `research/captures/idea-welcome.png` (`ev_dba63ff525d4f21a68c05a146b82fcee4110f4eef22ffae2ab4c74be5edde68d`), DataGrip 기록은 `research/captures/datagrip-welcome.png` (`ev_c2128870f825b6f6d81e9e00a46d253b6229f40bd1cc6100c36e09c193432a39`)이다. IntelliJ Home은 왼쪽에 프로젝트 열기·새로 만들기·저장소 복제와 최근 프로젝트를 배치한다. DataGrip 기본 화면은 왼쪽 Database Explorer에 PostgreSQL·MySQL·Microsoft SQL Server 생성 진입점을 노출한다. 이 추가 캡처는 작업 중 View 메뉴나 결과 창의 동작을 검증하지 않는다.

2026년 12월 1일 설치된 IntelliJ IDEA 2026.3, DataGrip 2026.3, Rocketbrain 0.24.0의 화면을 확인했다. Rocketbrain 시험은 별도 샘플·설정 프로필을 사용했지만 JetBrains 캡처의 설정 경로 분리는 확인되지 않았다. Craft Anything CLI 0.6.1의 `--clean-room native-window-capture`가 각 화면을 촬영했다. 원본 제품의 내부 파일과 코드는 조사하지 않았다.

| 대상 | 로컬 화면 자료 | Craft 증거 ID | 확인된 상태 |
| --- | --- | --- | --- |
| IntelliJ IDEA | `D:/Workspace/Rocketbrain-UI-reference-20261201/idea-project.png` | `ev_768046783137a5aa5c90de49244d2bf423dbe054b2f04f424ac3d728d3205ad3` | Maven 샘플 프로젝트와 Project 도구창 |
| DataGrip | `D:/Workspace/Rocketbrain-UI-reference-20261201/datagrip-editor-settled.png` | `ev_271b665e9520bac99062b5245e2cca798358813fa04d36c24022b5bd75e0f4b0` | SQL 편집기, 저장된 도구창 접힘 상태 |
| DataGrip 도구창 열린 상태 | `D:/Rocketbrain-V179-Installed-Reference/datagrip/editor.png` | 2026년 11월 30일 같은 설치본의 별도 프로필 캡처 | 왼쪽 Database Explorer와 오른쪽 Files |
| Rocketbrain Java | `D:/Workspace/Rocketbrain-UI-reference-20261201/rocketbrain-java.png` | `ev_8c3c947094e2c53b5873d8d5c87114e840e7dc94f4f01490b7a7af9cf5095368` | 새 샘플 프로젝트의 첫 Java 화면 |
| Rocketbrain Database | `D:/Workspace/Rocketbrain-UI-reference-20261201/rocketbrain-database.png` | `ev_9516b5dceb98db985b16013076be810522487444a2303b84e9c5e2cd2ac221f4` | 같은 샘플의 Database 모드 |

IntelliJ 화면에서는 프로젝트 선택, VCS, 현재 실행 구성, Run과 Debug가 한 줄 상단에 놓였다. 왼쪽의 좁은 도구창 줄에서 Project를 열었고, Project 창에는 Maven 샘플의 소스와 빌드 파일이 보였다. Rocketbrain Java 첫 화면에는 Windows 메뉴와 별도의 두 번째 작업 줄, Java와 Database 전환 버튼, 왼쪽의 다수 접이식 패널, 중앙 Java Setup이 표시됐다. 실행 구성 이름을 고르는 상단 위젯은 보이지 않았다. [IntelliJ IDEA 화면 안내](https://www.jetbrains.com/help/idea/new-ui.html)

DataGrip의 도구창 열린 캡처에서는 Database Explorer가 왼쪽, SQL 편집기가 중앙, Files가 오른쪽에 놓였다. 상단에는 프로젝트와 VCS, 데이터베이스 도구, New Session이 보였다. Rocketbrain Database 첫 화면에는 왼쪽 DATABASE와 DATABASE CONNECTIONS 두 패널, 중앙 Code OSS 시작 화면, 오른쪽 Explorer와 Outline, 하단 Database Output이 표시됐다. 데이터 소스 추가는 Rocketbrain의 상단과 왼쪽에 별도 진입점으로 놓였다. DataGrip의 도구창은 저장된 창 상태에 따라 접힐 수 있으며, 이번 새 SQL 편집기 캡처에서는 접혀 있었다. [DataGrip 도구창 안내](https://www.jetbrains.com/help/datagrip/tool-windows.html)

Rocketbrain의 Database 화면은 샘플 전용 사용자 프로필에 저장된 모드 값을 설정한 뒤 촬영했다. 이 캡처는 모드 전환 버튼을 누른 결과의 검증 기록으로 사용하지 않는다.

IntelliJ의 실행 구성 선택 메뉴와 편집 대화상자, DataGrip의 데이터 소스 추가 대화상자, 실제 쿼리 결과 그리드는 이번 Craft 화면 촬영에서 열지 못했다. JetBrains 창의 Windows UI Automation 트리에는 시스템 창 조작 8개만 노출됐다. Craft의 `runtime-ui-walkthrough-record`로 DataGrip의 `Database Explorer`와 `Add Data Source`를 대상으로 실행한 두 단계는 모두 `element_not_found`였고, 실행된 조작은 0개였다. 이 입력 기록의 증거 ID는 `ev_6fbe21d5372bd98119d9b6484f0267014176444f9fadf89d0ab462eb96c1dabb`이다.

공식 안내에서는 IntelliJ 상단 실행 위젯에서 실행 구성을 선택하고 실행, 디버그, 편집과 중지를 수행한다. Run 메뉴의 Edit Configurations는 구성 목록과 템플릿, 이름과 옵션을 편집하는 별도 대화상자를 연다. DataGrip의 Data Sources and Drivers 대화상자는 Database Explorer의 추가 버튼이나 File 메뉴에서 열고, 왼쪽 데이터 소스·드라이버 목록과 오른쪽 General, Options, SSH/SSL, Schemas, Advanced 설정으로 구성된다. Database Output에는 Output, Result, Query Plan과 세션 선택 영역이 있으며 실행 뒤 관련 결과가 열린다. 이 문단은 직접 촬영 결과가 아닌 공식 설명이다. [IntelliJ 실행 구성](https://www.jetbrains.com/help/idea/run-debug-configuration.html) · [DataGrip 데이터 소스 대화상자](https://www.jetbrains.com/help/datagrip/data-sources-and-drivers-dialog.html) · [DataGrip Database Output](https://www.jetbrains.com/help/datagrip/database-output-tool-window.html)

## View와 도구창 작업 흐름: 추가 조사

Craft Anything CLI 0.6.1의 `--clean-room` 촬영을 별도 설정 프로필에서 다시 수행했다. IntelliJ에는 `ide.support.screenreaders.enabled=true`도 설정했다. 아래의 화면 상태는 직접 관찰했지만, 메뉴를 연 뒤의 항목과 클릭 결과는 관찰하지 못했다.

| 설치본 | 직접 관찰한 화면 | Craft 증거 ID | 접근성 트리 |
| --- | --- | --- | --- |
| IntelliJ IDEA 2026.3 | `D:/Workspace/Rocketbrain-UI-reference-20261201/idea-view-accessible.png`: 상단 햄버거 메뉴, 왼쪽 Project 도구창과 아이콘 줄 | `ev_7221b0696f3637e337ff2c83303316fd45bb32734d2bddada1c4972d98766cff` | 창 테두리와 시스템 버튼 8개 |
| DataGrip 2026.3 | `D:/Workspace/Rocketbrain-UI-reference-20261201/datagrip-view-accessible.png`: 상단 햄버거 메뉴와 도구창 버튼, 왼쪽 Database Explorer, 중앙 SQL 편집기 | `ev_40ad11d4ba3c47e487ea823095a778b6bf81fb2d2db6e8b57d497df0a1a137e3` | 창 테두리와 시스템 버튼 8개 |
| Rocketbrain 0.25.0 final2 | `D:/Workspace/Rocketbrain-UI-reference-20261201/rocketbrain-final2-view.png`: 상단 햄버거 메뉴와 Java/Database 전환, 왼쪽 Project 도구창·아이콘 줄 | `ev_df976062a57581aa80b21ecd0511b6cb2189888bcc11c827753429734a1f8225` | Chromium 창과 캡션 14개 |

Craft CLI의 Windows 화면 조작은 UI Automation 트리에 나온 요소를 이름으로 누르는 방식이다. 세 설치본 모두 앱 내부의 메뉴와 도구창 항목이 트리에 나오지 않았고, CLI에는 좌표 클릭이나 키 입력 명령이 없다. 따라서 아래 작업 경로와 결과는 **JetBrains 공식 설명**에 따른 계약이며, 두 제품을 Craft로 직접 눌러 확인했다는 뜻이 아니다.

| 작업 | IntelliJ IDEA·DataGrip 공식 경로와 결과 | Rocketbrain 0.25.0 final2와의 차이 |
| --- | --- | --- |
| 개별 도구창 표시·숨김 | `View > Tool Windows > 해당 도구창`, 도구창 버튼 또는 해당 단축키로 열고 닫는다. 활성 창은 `Shift+Esc`로 숨기고, `F12`로 마지막 도구창에 돌아간다. `Remove from Sidebar`로 버튼까지 없애도 `View > Tool Windows`에서 다시 연다. | final2 화면에는 Project 버튼과 창이 있다. 현재 개발 소스에는 `View > Tool Windows > Project/Database Explorer` 경로가 추가됐지만, final2 설치본에는 그 Rocketbrain 명령이 아직 포함되지 않았다. |
| 모든 도구창 숨김·복원 | `Ctrl+Shift+F12` 또는 `Window > Active Tool Window > Hide All Windows/Restore Windows`가 열려 있던 도구창들을 숨기고 다시 복원한다. `View > Appearance > Tool Window Bars`는 도구창 버튼 줄의 표시를 바꾼다. | final2에는 `Ctrl+Shift+F12`용 `rocketbrain.desktop.toggleToolWindows` 명령이 들어 있다. 현재 개발 소스는 복원 명령을 `Window` 메뉴에도 추가했다. 메뉴와 단축키의 실제 클릭 결과는 이번 Craft 관찰 범위 밖이다. |
| 도구창 배치 | 해당 도구창 아이콘을 오른쪽 클릭하거나 창 헤더의 Options에서 `Move to > Top/Left/Bottom/Right`를 선택해 **그 도구창 하나**를 옮긴다. 창의 크기와 보기 모드도 레이아웃에 포함할 수 있다. | final2의 `View > Appearance > Move Primary Side Bar Right`는 기본 사이드바 **전체**를 오른쪽으로 옮긴다. 개별 도구창 이동과 다른 결과다. 모드 전환 후 사용자 배치 유지도 별도 검증 대상이다. |
| 배치 저장·복원 | `Window > Layouts > Save Current Layout as New`에서 이름을 정해 저장하고, 변경한 기존 배치는 `Save Changes in Current Layout`으로 갱신한다. 저장된 배치는 해당 이름의 `Apply`로 전환한다. `Window > Layouts > Default` 또는 `Shift+F12`는 공장 기본 배치로 되돌린다. | final2 설치본에는 이름 붙인 레이아웃 저장·적용과 기본 배치 복원 명령이 없다. 이후 개발 소스에는 모드별 저장·적용·이름 변경·삭제와 Default 경로가 추가됐다. 설치본에서 이 새 흐름은 별도 검증 대상이다. |
| DataGrip 도구창 버튼 위치 | DataGrip은 상단 도구창 버튼 줄과 양옆의 도구창 버튼 줄을 별도로 설정한다. 상단 줄은 `Use Single Tool Window Bar`, 양옆 줄은 `View > Appearance > Tool Window Bars`로 제어한다. | final2 캡처에는 왼쪽 아이콘 줄이 있고 DataGrip의 상단 도구창 버튼 줄은 없다. 현재 개발 소스에는 `Tool Window Bars` 항목이 추가됐지만 DataGrip의 두 독립 설정을 재현하지 않는다. |

IntelliJ의 [도구창](https://www.jetbrains.com/help/idea/tool-windows.html), [도구창 배치](https://www.jetbrains.com/help/idea/manipulating-the-tool-windows.html), [Project 창의 Move to 선택지](https://www.jetbrains.com/help/idea/project-tool-window.html), [레이아웃](https://www.jetbrains.com/help/idea/tool-window-layouts.html), DataGrip의 [도구창](https://www.jetbrains.com/help/datagrip/tool-windows.html), [Files 창의 Move to 선택지](https://www.jetbrains.com/help/datagrip/files-tool-window.html), [레이아웃](https://www.jetbrains.com/help/datagrip/tool-window-layouts.html)을 기준으로 위 작업 경로를 기록했다. 두 제품의 View 메뉴 **전체 항목 목록**은 이번 CLI 관찰로 확정하지 못했다.

Code OSS 작업창은 왼쪽 Sidebar, 오른쪽 Auxiliary Bar와 하나의 공용 Panel을 제공한다. 현재 이름 붙인 배치는 각 part의 위치·표시·선택 컨테이너와 part 크기를 저장한다. JetBrains의 도구창별 독립 크기·보기 모드와 위아래 창을 동시에 독립 배치하는 구조까지 저장하지는 못한다. 이 차이는 레이아웃 메뉴의 동작 검증과 별도로 남는다.

## 상단 위젯과 도구창 버튼 위치: 0.25 후속 비교

같은 Craft 화면 두 장을 다시 읽었다. IDEA 화면 폭 1366px에서 햄버거 메뉴는 x≈58, 프로젝트는 x≈94, 브랜치는 x≈199, 실행 구성은 x≈623이다. DataGrip 화면에서 프로젝트와 브랜치는 메뉴 바로 오른쪽에, 상단 도구창 버튼은 x≈558–737에 놓이고 왼쪽 측면 버튼 줄은 보이지 않는다. 현재 Rocketbrain 0.25 final7 화면에서는 Java/Database 전환 버튼이 프로젝트보다 앞에 있어 프로젝트·브랜치·실행 구성이 오른쪽으로 밀렸고, Java 도구창 아이콘이 왼쪽 위에서 아래로 연속 배치됐다. 이것은 촬영 화면끼리 비교한 위치 차이다.

IDEA 왼쪽 버튼 줄의 상단 Project 폴더와 More 점 세 개는 화면에서 식별된다. 아래쪽의 망치, 재생, 터미널, 느낌표, 브랜치 모양은 각각 Build, Run, Terminal, Problems, Version Control로 **도형을 보고 추정**했다. 중간의 두 아이콘은 이 CLI 기록으로 이름을 확정할 수 없다. IDEA [도구창 설명](https://www.jetbrains.com/help/idea/tool-windows.html)은 Project·Structure가 항상 제공되고 Run·Debug는 실행 상태에 따라 나타날 수 있다고 설명하며, 단축키 목록은 각 창 이름을 확인해 준다. 그러나 이 문서는 설치본의 기본 고정 아이콘 순서를 보증하지 않는다. 따라서 Rocketbrain 후속 소스는 확인되지 않은 중간 아이콘을 동일하다고 판정하지 않고 Project·Structure와 More, 하단 Build·Run·Terminal·Problems·Version Control의 작업 경로를 우선 배치했다. Bookmarks·Debug·Output·Services는 `More Tools`와 `View > Tool Windows`에서도 계속 접근할 수 있다.

Rocketbrain의 하단 Build 버튼은 Java/Maven/Gradle 빌드 명령을 실행한다. IntelliJ의 전용 Build 도구창을 열어 같은 형태로 빌드 단계와 오류를 보여 주는 흐름은 현재 이 버튼에 연결되지 않았다. 빌드 뒤 어떤 출력 화면이 실제로 열리는지도 후속 설치본 확인이 필요하므로 이 항목은 위치·실행만 부분 구현으로 기록한다.

DataGrip [도구창 설명](https://www.jetbrains.com/help/datagrip/tool-windows.html)은 상단 줄의 기본 항목을 Database Explorer, Database Output, Files, Agent Sessions로 명시하고, `More`의 항목별 Pin과 상단 아이콘 우클릭 Unpin을 안내한다. 같은 문서는 상단 줄 `Use Single Tool Window Bar`와 측면 줄 `View > Appearance > Tool Window Bars`를 독립 설정으로 구분한다. Rocketbrain final10 설치본에서 두 설정의 실제 열기·숨김·Pin·Unpin과 상단 버튼의 클릭 경로를 확인했다. 위치와 흐름의 세부 차이는 아래 완료 기준에 따라 계속 비교한다.

DataGrip의 `D:/Rocketbrain-V179-Installed-Reference/datagrip/editor.png`에서는 왼쪽 Database Explorer가 화면 너비의 약 1/3(1366px 중 약 448px)을 차지하고 오른쪽 Files도 열려 있다. 같은 설치본의 `datagrip-editor-settled.png`에서는 Database Explorer가 닫히고 Files가 오른쪽에 열려 있다. 두 캡처는 저장된 창 상태를 보여 주며 새 사용자 기본값을 확정하지 않는다. Rocketbrain 0.25 final9 새 프로필에서는 Database Explorer가 약 301/1435px로 좁고 Files가 오른쪽에 열려 있었으며, final10에서는 Explorer가 약 1/3 폭으로 시작하고 Files는 닫혀 있었다. Files 버튼의 열기·닫기는 확인했지만 기본 Files 상태의 원본 동등성은 확인되지 않았다.

Rocketbrain final9 설치본에서 Java 실행 구성과 Run 버튼, DataGrip 상단 도구창과 모드 버튼이 서로 겹쳤다. 수정한 CSS를 같은 설치본에 임시 적용한 뒤 측정한 좌표는 Java 실행 구성 x=622–723, 실행 버튼군 x=749–1009, DataGrip 상단 도구창 x=591–755, 모드 버튼군 x=1018–1178이었다. 수정 상태에서 DataGrip에서 Java로 버튼을 실제 클릭해 전환했다. 이는 임시 적용 결과이며 final10 고정 설치본 결과와 구분한다. 측정 JSON은 `D:/Workspace/Rocketbrain/test-output/native-0250-final9-css-injected2/left-tools-1JqNcI/`에 있다.

final10 고정 설치본의 새 프로필에서 Java 상단 구성·실행 버튼이 서로 분리되고 하단 Build가 레일 안에 아이콘만 표시된 것을 Craft CLI 캡처 `D:/Workspace/Rocketbrain-UI-reference-20261201/rocketbrain-final10-java.png`로 확인했다. 설치본 조작 검사에서는 DataGrip 상단 버튼과 모드 버튼의 겹침이 사라져 DB→Java 클릭이 가능했고, DataGrip 왼쪽 Database Explorer가 약 1/3 폭으로 시작하며 Files는 닫혀 있었다. Files 버튼으로 열기·닫기, `More Database Actions > New Connection`, 상단 버튼의 Pin/Unpin, `Ctrl+Shift+A`에서 `Use Single Tool Window Bar`를 선택하는 경로도 검사했다. final10의 `Ctrl+Backtick` 두 단계 Quick Switch는 첫 목록에서 Layout을 고른 직후 두 번째 목록이 포커스 이동으로 닫히는 간헐적인 결함이 남아 final11 수정·재검증 대상으로 분리했다.

### 0.25.0 최종 설치본의 화면과 조작 근거

Craft Anything CLI 0.6.1 `--clean-room native-window-capture`로 최종 설치본을 별도 프로필에서 다시 촬영했다. Java 화면 `D:/Workspace/Rocketbrain-UI-reference-20261201/rocketbrain-final12-java.png`의 증거 ID는 `ev_80a4d2d69cde7c69d5fb40120658a83f5cbf10c8c6476616e9e87e18ded6972c`이다. 프로젝트·브랜치가 상단 메뉴 바로 오른쪽에, 실행 구성과 Run이 상단 중앙에 있으며 Project 창은 왼쪽, 도구창 버튼은 왼쪽 위와 아래로 나뉜다. 새 사용자 프로필의 중앙에는 여전히 Java Setup이 열려 있어 IntelliJ의 첫 프로젝트 화면과 작업 시작 흐름은 다르다.

DataGrip 비교는 두 제품 모두 SQL 파일이 열린 상태로 맞췄다. Rocketbrain 화면 `D:/Workspace/Rocketbrain-UI-reference-20261201/rocketbrain-final12-database-sql.png`의 증거 ID는 `ev_121889ab1a1e4d394c1082caa39a2db0e6df9303771c66a3deb64d8d0415ab86`이다. Rocketbrain의 왼쪽 Database Explorer는 1435px 중 약 480px, 앞서 촬영한 DataGrip의 것은 1366px 중 약 448px으로 모두 화면 너비의 약 1/3이다. SQL 편집기는 중앙에 있다. 이 DataGrip 캡처는 Files가 오른쪽에 열려 있고 Rocketbrain의 새 프로필은 Files가 닫혀 있어 두 화면 상태는 다르다. Rocketbrain의 상단 도구창 버튼은 중앙에 모였고 Java·Database 전환 버튼과 겹치지 않는다. 이 비교는 화면 위치에 관한 관찰이며, 클릭 뒤 결과를 증명하지 않는다.

Rocketbrain 설치본의 **조작 결과**는 별도 시험에서 확인했다. `D:/Workspace/Rocketbrain/test-output/native-0250-final12-full/left-tools-ykY7iz/desktop-native-tools-receipt.json`은 View 메뉴, 이름 붙인 배치와 재시작 흐름을, `D:/Workspace/Rocketbrain/test-output/native-0250-final12-db-top/left-tools-NdHQwn/completed-steps.json`은 상단 버튼 줄·Pin/Unpin·측면 줄 전환을, `D:/Workspace/Rocketbrain/test-output/native-0250-final12-quick/left-tools-bJ1Tm5/completed-steps.json`은 Ctrl+Backtick의 두 단계 배치 선택을 기록한다. `D:/Workspace/Rocketbrain/test-output/native-0250-final12-unsaved/left-tools-5f7juq/unsaved-layout-receipt.json`은 이름을 붙여 저장하지 않은 Java·DB 배치의 위치·폭이 모드 왕복과 프로세스 재시작 후 각각 복원된 것을 기록한다. JetBrains 원본의 내부 View 메뉴는 Craft CLI에서 직접 눌러 보지 못했으므로 원본의 클릭 흐름은 위 공식 문서에 근거한다. 도구창별 독립 크기·보기 방식·위아래 동시 도킹까지 동일하다고 판정하지 않는다.

실서버 경로는 같은 최종 설치본에서 MariaDB 11.4.8 기록 `D:/Workspace/Rocketbrain/test-output/native-0250-final12-live-db/installed-EFMCDX/desktop-native-receipt.json`과 MySQL 8.4.13 기록 `D:/Workspace/Rocketbrain/test-output/native-0250-final12-live-db/installed-Al8vzW/desktop-native-receipt.json`으로 확인했다. 두 경우 모두 주 Database Explorer의 저장 프로필을 선택하고 F4 전용 콘솔에서 Ctrl+Enter로 실제 서버의 행을 조회해 하단 그리드에서 확인했다. 결과 화면에는 여전히 Code OSS의 일반 패널 탭과 별도 Schema Catalog 줄이 나타나므로 DataGrip의 Database Output 구성과 같다고 판정하지 않는다.

## View 작업의 완료 기준

화면에서 항목이 보이는 것만으로 완료로 판정하지 않는다. 아래 세 단계를 설치본에서 같은 작업에 대해 확인한다.

| 작업 | 진입과 동작 | 화면·저장 결과 |
| --- | --- | --- |
| 도구창 표시·숨김 | `View > Tool Windows` 또는 해당 상단/측면 버튼을 클릭한다. 아이콘 우클릭에서 `Hide`와 `Move to > Left/Right/Top/Bottom`을 선택하고 Escape로 메뉴를 닫는다. | 선택한 도구창만 표시·숨김·이동하고, 다른 도구창의 배치와 모드별 사용자 배치를 유지한다. |
| 버튼 줄 설정 | `View > Appearance > Tool Window Bars`로 측면 줄을, `Ctrl+Shift+A > Use Single Tool Window Bar`로 DataGrip 상단 줄을 각각 전환한다. `More`의 Pin과 아이콘 우클릭 Unpin을 누른다. | 기본 상태에서 상단 줄을 끄면 측면 줄이 나타난다. 이후 사용자가 측면 줄을 명시적으로 숨기면 그 선택은 상단 줄의 재전환과 재시작에도 유지된다. Pin 상태는 재시작 후에도 남고, Unpin한 창은 More와 View 메뉴에서 계속 열 수 있다. |
| 레이아웃 저장·복원 | `Window > Layouts`에서 Save New·Save Changes·Apply·Rename·Delete·Default를 수행한다. `Ctrl+Backtick > Layout`도 같은 Apply 목록에 도달한다. View에서 사이드바 위치를 바꾸거나 폭을 조절한 뒤 Java와 DB 모드를 왕복한다. | 이름 붙인 배치뿐 아니라 저장 전 위치·폭도 모드별로 복원되고 재시작 후 유지된다. Default는 해당 모드 기본 배치로 돌아간다. Quick Switch 첫/둘째 목록은 각 단계에서 안정적으로 열려 있어야 한다. |

위 동작은 Code OSS의 공용 Panel 구조에서 가능한 범위다. JetBrains의 도구창별 독립 크기와 여러 패널의 동시 분리 배치는 이 표의 완료 결과에 포함하지 않는다. 상단 모드 전환과 Java 빌드 버튼의 결과 화면도 별도 비교 대상이다.

미저장 사이드바 위치·폭의 모드별 보존과 종료 전 저장은 Rocketbrain 소스 테스트에서 확인했다. 실제 설치본의 드래그와 재시작 결과는 후속 설치본 검사로 판정한다. 폭은 Code OSS의 사이드바 part 전체 값이며 도구창마다 독립된 크기를 뜻하지 않는다.
