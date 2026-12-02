# IntelliJ IDEA 2026.3 기능별 원본 관찰 범위

기존 IDEA-001~IDEA-120 기능표를 [행별 기록](idea-functional-inventory-20261202.json)으로 다시 대조했다. 각 행에 원본 화면·입력·팝업·취소·오류·성공·재시작 결과의 확인 여부를 별도로 표시했다. 기존 Rocketbrain 구현 상태와 공식 문서가 있다는 사실은 원본 제품에서 그 흐름을 직접 확인했다는 뜻으로 사용하지 않는다.

2026.3 공식 문서 [1,244개 고유 본문을 최소 1차로 선별](idea-official-topic-classification-20261202.md)했다. 기존 120행에 없거나 범위가 다른 요구는 [134개 후보 기록](idea-official-gap-triage-20261202.md)으로 연결했고, 중복된 가져오기 변형 등을 합친 순신규 작업군은 124개다. 문서별 제목·도입부·활성 조건 및 선별 절차의 판정이며 원본 설치본 동작과 Rocketbrain 동등성 검증은 아니다. IDEA-014 파일 템플릿, IDEA-040 취약 의존성, IDEA-059 Spring Data 파생 메서드의 과거 공식 문서 연결 오류와 IDEA-041 Qodana CI 근거 부족을 [행별 기록](idea-functional-inventory-20261202.json)에 표시했다.

IDEA-001의 View·Appearance·도구창 배치와 IDEA-112/114의 설정·플러그인 상태 전환은 [공식 본문 18개를 바탕으로 한 10개 수용 흐름](idea-view-customization-20261202.md)에 구체화했다. 메뉴·툴바 액션 편집은 기존 Quick Lists와 다른 후보 IDEA-OFFICIAL-GAP-118로 분리했다. 이 추가 내용의 원본 설치본 조작과 Rocketbrain 동등성은 아직 확인하지 않았다.

## 근거와 현재 범위

| 항목 | 결과 |
| --- | ---: |
| IDEA 기능표 행 | 120 |
| 기존 공식 도움말 주소가 2026.3 `llms.txt` 1,244개 문서 인덱스에 같은 페이지로 있는 행 | 106 |
| 이전 주소가 해당 인덱스에서 바로 확인되지 않은 행 | 14 |
| 원본의 일부 정적 화면을 가진 행 | 7 |
| 원본 입력의 일부 결과까지 직접 확인한 행 | 3 |
| 원본에서 기능 전체와 Rocketbrain의 동등성을 판정한 행 | 0 |
| 초기 기능표 작성 때의 독립 작업 흐름 후보 | 7 |
| 전체 공식 문서 선별 후 순신규 요구 작업군 | 124 |

마지막 두 집계는 전체 기능 검증률이 아니다. 2026.3 인덱스에 없는 이전 주소 중 11개에는 제목이 관련된 새 페이지 *후보*만 적었다. 해당 페이지의 본문이나 기능 범위가 같다는 판정은 하지 않았다. 인덱스 원본은 `https://www.jetbrains.com/help/idea/2026.3/llms.txt`, 로컬 스냅샷은 `D:\Workspace\Rocketbrain-Reference-Audit-20261202\idea-doc-index.json`이다.

## 이번에 직접 확인한 GitHub Enterprise 진입

사용자 설정과 분리한 IntelliJ IDEA 2026.3 프로필에서 Craft Anything CLI 0.6.1 `--clean-room native-window-capture`로 첫 실행의 Import Settings 화면을 촬영했다(증거 `ev_57708e1c81688716941e871cab4ffe68c8cd828942aa2170dc2705c74621c2dd`). 다음 실행의 Home과 이후 대화창은 정확한 새 IntelliJ PID·설치 경로·전경 창을 확인하는 CLI 보조 스크립트로 입력·촬영했다. Home의 **Clone Repository** 버튼을 누르면 별도 대화창 왼쪽에 **Repository URL**, **GitHub**, **GitHub Enterprise**, **GitLab**이 나뉘어 나타난다. Craft의 Windows UI 트리는 내부 컨트롤을 노출하지 않았다. 원본 내부 코드·바이너리·리소스는 읽지 않았다.

| 경로 | 직접 확인한 입력·화면 | 아직 확인하지 않은 결과 |
| --- | --- | --- |
| **Repository URL** | Git을 선택하고 URL·`Clone into`·shallow clone을 설정한다. 합성 주소 `https://ghe.example.test/team/sample.git`를 입력하자 대상 폴더 이름이 `sample`로 채워지고 Clone 버튼이 활성화됐다. Cancel은 Home으로 돌아갔다. | 실제 Git 실행, HTTPS/SSH 인증, 복제 성공·실패·취소 후 상태. |
| **GitHub Enterprise** | `Log In to GitHub Enterprise`에 Server·Token·Generate·Log In이 있다. 합성 서버 주소를 입력하자 Generate가 활성화됐고 토큰이 없는 Log In은 비활성이다. 화면은 필요한 토큰 scope로 `repo`, `gist`, `read:org`, `workflow`, `read:user`, `user:email`을 안내한다. | 서버 연결·토큰 검증, 저장소 목록, 인증 오류, 계정 유지·삭제. |
| **복제 뒤 프로젝트 가져오기** | 이 Enterprise 사례에서는 직접 실행하지 않았다. | Trust, 새 창/현재 창, Maven·Gradle 모델 선택, JDK·Gradle JVM, 첫 동기화, Project/Build 도구창과 실행 구성. |

두 경로는 사용자에게 다른 선택이다. 일반 Git URL은 계정 탭 로그인 없이 Clone 버튼까지 진행할 수 있고, Enterprise 계정 탭은 서버와 토큰 입력을 먼저 요구한다. [Git 저장소 설정](https://www.jetbrains.com/help/idea/set-up-a-git-repository.html), [GitHub 계정 설정](https://www.jetbrains.com/help/idea/set-up-a-github-account.html)은 이후 구현 요구사항의 공식 문서 근거이며, 위의 미관찰 결과를 직접 검증한 증거는 아니다. 화면 파일은 저장소 밖 `D:\Workspace\Rocketbrain-GHE-Reference-20261202\`에 보관했다.

## 전수 대조에서 바로 드러난 공백

기존 120행은 파일·빌드·VCS 기능을 나눠 기록하지만, **Enterprise 저장소 복제부터 가져오기 완료까지 이어지는 사용자 흐름**을 한 항목으로 판정하지 않았다. 이 흐름은 JSON의 `IDEA-GAP-GHE-IMPORT-001`로 별도 추적한다. 원본에 대한 직접 관찰은 URL·계정 탭과 Cancel까지이며, 뒤 단계는 합성 저장소와 실제 Enterprise 프로젝트에서 순서대로 확인해야 한다.

2026.3 공식 문서 목차와 각 페이지를 대조해 다음 여섯 가지도 **독립 진입·설정·결과가 120행에 없거나 기존 행에 일부만 포함된 후보**로 추가했다. 이 여섯 가지는 제품 설치본에서 직접 누르지 않았고, Rocketbrain의 기능 부재를 소스 전체로 입증한 것은 아니다.

| 후보 | 문서에 나온 시작 위치와 고유 결과 | 기존 행과의 관계 |
| --- | --- | --- |
| [File Watchers](https://www.jetbrains.com/help/idea/2026.3/using-file-watchers.html) | Settings > Tools > File Watchers에서 범위·실행 도구·저장/변경 트리거·콘솔 결과를 설정한다. 공식 문서는 **별도 플러그인 활성화와 Ultimate 구독**을 요구한다. | IDEA-010/036/037의 코드 포맷·검사와 별개 흐름. 설치된 플러그인 상태 미관찰. |
| [External Tools](https://www.jetbrains.com/help/idea/2026.3/settings-tools-external-tools.html) | Settings > Tools > External Tools에서 프로그램·인수·매크로·작업 폴더·콘솔/출력 필터를 구성한다. | IDEA-073/101의 실행 구성·터미널과 별개. |
| [TODO 도구창](https://www.jetbrains.com/help/idea/2026.3/todo-tool-window.html) | View > Tool Windows > TODO의 프로젝트·현재 파일·범위·Changelist 탭과 필터·소스 이동. | IDEA-002/016/019의 탐색과 별개. |
| [프로젝트 템플릿](https://www.jetbrains.com/help/idea/2026.3/saving-project-as-template.html) | File > New Projects Setup > Save Project as Template에서 프로젝트/모듈을 저장하고 New Project > Templates에서 재사용·관리한다. | IDEA-014 새 **파일** 템플릿, IDEA-051 Spring Initializr와 구별. |
| [Quick Lists](https://www.jetbrains.com/help/idea/2026.3/settings-quick-lists.html) | Settings > Appearance & Behavior > Quick Lists에서 동작 묶음을 만들고 Keymap에서 단축키를 지정해 팝업을 연다. | IDEA-001/113의 메뉴·키맵과 구별. |
| [Documentation 도구창](https://www.jetbrains.com/help/idea/2026.3/documentation-tool-window.html) | Ctrl+Q 두 번 또는 빠른 문서 팝업에서 도구창으로 전환한다. View 메뉴 항목은 도구창 표시 설정과 열린 문서가 있을 때 나타난다. | IDEA-008의 빠른 문서 **팝업**만으로 완료할 수 없다. |

이 표의 나머지 다섯 항목에 대해 인용한 공식 페이지는 별도 플러그인 전제를 명시하지 않는다. 실제 설치본의 해당 메뉴와 플러그인 활성 상태는 아직 확인하지 않았다. 각 후보의 단계와 조건은 JSON `gaps`에 따로 남겼다.

또한 120행 가운데 14행의 예전 도움말 주소가 이번 2026.3 문서 인덱스에서 같은 페이지로 확인되지 않았다: IDEA-003, 005, 006, 025, 033, 043, 044, 045, 054, 065, 072, 075, 081, 101. 이 행은 공식 문서 후보를 재검토하고 제품 화면으로 확인하기 전까지 요구사항이 확정된 것으로 취급하지 않는다. 메뉴·도구창·상황 메뉴·Settings의 전 기능 조작도 아직 수행하지 못했다.

실제 창의 나머지 메뉴 관찰을 시작하던 중 사용자 Telegram 창이 전경으로 바뀌어 CLI의 대상 PID·전경 검사에서 입력을 차단했다. 다른 창으로 좌표 입력하지 않았고 격리 IntelliJ 프로세스를 종료했다. 따라서 이번 기록은 Home/Clone과 기존 제한된 Maven·Java 관찰에 한정된다.
