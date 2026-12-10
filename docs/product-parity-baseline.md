# 제품 사용 흐름 기준

Rocketbrain의 목표는 Code OSS를 기반으로 Java·Spring 개발자와 데이터베이스 개발자가 익숙한 위치에서 같은 작업을 시작하고, 같은 순서로 완료할 수 있는 독립 앱이다. 화면 배치, View 설정, 메뉴·단축키·팝업의 진입 위치와 작업 결과를 함께 검증한다. 색상과 아이콘, 제품 이름은 Rocketbrain의 것으로 유지한다.

## 비교 기준

### Enterprise 프로젝트에서 첫 Java 선언까지

같은 커밋의 새 사본과 같은 Windows 키맵에서 아래 순서를 이어서 확인한다. 원격 주소·토큰·프로젝트 소스는 공개 기록에서 제외한다.

| 사용자 동작 | 현재까지 직접 확인한 범위 | 다음 설치본 대조 |
| --- | --- | --- |
| Home에서 Enterprise 저장소 복제 | IntelliJ의 저장된 계정 목록과 Rocketbrain 이전 설치본의 직접 URL 복제가 각각 동작했다. [복제 관찰](enterprise-clone-live-pair-20261207.md) | 같은 계정 상태에서 저장소 검색·선택, 인증 취소·재시도, 열 창과 Trust 선택을 양쪽에서 이어서 확인한다. |
| 가져올 빌드 선택 | IntelliJ에서 복수 모델 선택 창과 단일 POM의 Trust를 확인했다. Enterprise 5개 Gradle 모듈은 Rocketbrain 소스에서 가져오기와 정의 이동을 확인했다. [모델 선택](idea-import-model-choice-observation-20261203.md) · [5개 모듈의 검증 범위](desktop-01630-source-candidate-20261208.md) | Maven 표본의 모델 기본값, Gradle 표본의 Wrapper·JDK와 모듈 트리, 미해결 의존성 표시를 설치본에서 대조한다. |
| 첫 메서드 호출을 Ctrl+클릭 | 공개 Maven 표본은 IntelliJ와 Rocketbrain 0.163.0 설치본에서 선언으로 이동했다. [설치본 기록](desktop-01630-installed-qa-20261208.md) | 새로 복제한 프로젝트에서 인덱싱 중과 완료 후 같은 호출을 누른다. 호버, 열린 파일과 캐럿, 다른 모듈·라이브러리 이동, 이전 위치 복귀를 기록한다. |

IntelliJ IDEA 2026.3의 공개 Maven 프로젝트에서 선언 위치에서 Ctrl+Alt+왼쪽을 누르자 App.java 6행의 greet 호출로 돌아갔다. 같은 호출을 Ctrl+클릭하자 Greeter.java 탭이 열리고 4행 19열의 greet 선언에 커서가 놓였다.

2026-12-09에 Enterprise 시험 사본을 관리형 JDK 25와 JDT LS 1.63으로 다시 열었다. 소스 전용 모델이 모듈 5개와 소스 루트 7개를 인식했다. 첫 정의 요청이 가리킨 파일과 위치는 미리 확인한 다른 소스 루트의 선언과 일치했다. 검사 전후의 Git 상태도 같았다. 이 사본으로 전체 Gradle 동기화와 설치본에서 마우스로 선언 탭을 열고 이전 위치로 돌아오는 경로를 확인하는 작업이 남아 있다.

0.165.0의 Java 시작 경로에서는 Maven 프로젝트가 없는 Gradle·일반 소스 폴더에도 Maven 가져오기용 JDK 선택을 적용하고 있었다. 엔진 JDK 25가 있어도 이전 Maven 설정이 기본 프로젝트 JDK 21을 가리키면 두 경우 모두 언어 클라이언트를 만들기 전에 실패했다. 수정본은 Maven 모델이 있는 작업공간에서 가져오기 설정을 확인한다. 새 POM이나 작업공간 폴더를 추가하거나 명시적으로 다시 가져올 때도 재평가한다. 호환되지 않는 설정은 실행 중인 Java 세션을 종료하기 전에 알려준다. JDT LS 1.63 엔진 자체에는 JDK 25 이상이 필요하다.

공개 두 모듈 표본에서 엔진 JDK 25.0.5.1과 JDT LS 1.63을 고정하고 프로젝트 JDK를 바꿔 확인했다. 문서를 연 직후의 첫 정의 요청과 모델 준비 후의 요청은 아래 세 경우 모두 다른 모듈의 `Greeter.java` 4행을 가리켰다.

| 프로젝트 JDK | 확인한 경로 | 엔진이 보고한 프로젝트 설정 |
| --- | --- | --- |
| 17.0.21.1 | 소스 전용 JDT 프로젝트 둘을 등록했다. 두 번 모두 선언의 19열을 가리켰다. | 양쪽의 프로젝트 JDK 경로가 설치한 JDK 17과 일치했고 소스·컴파일 준수 수준·대상 버전은 모두 17이었다. |
| 21.0.13.1 | 잘못된 Maven 설정을 둔 채 Rocketbrain의 Java 시작 경로에서 Gradle 9.1.0으로 두 모듈을 가져왔다. 첫 정의 응답까지 약 39초가 걸렸다. | 소스 수준 21 |
| 25.0.5.1 | 같은 Gradle 표본을 새 색인으로 열었다. 첫 정의 응답까지 약 13초가 걸렸다. | 소스 수준 25 |

### 화면과 동작의 판정

IntelliJ IDEA 2026.3과 DataGrip 2026.3의 설치본을 별도 시험 프로필에서 Craft Anything CLI로 관찰한다. CLI가 조작할 수 없는 Swing 컨트롤의 동작은 해당 제품의 공식 사용 설명서를 기준으로 기록하며, 관찰과 문서 근거를 구분한다. Rocketbrain은 배포용 Windows 설치본을 빈 프로젝트, Java·Spring 프로젝트, SQL 파일, 연결된 데이터 소스 상태에서 직접 조작해 판정한다. [IntelliJ IDEA 사용자 화면](https://www.jetbrains.com/help/idea/new-ui.html) · [DataGrip 사용자 화면](https://www.jetbrains.com/help/datagrip/guided-tour-around-the-user-interface.html)

각 작업은 기본 위치에 진입점이 있고, View 메뉴에서 도구창을 이동·숨김·복원해도 접근 가능하며, 메뉴·단축키가 같은 작업을 열고, 팝업의 입력·취소·확인 뒤 결과가 일치할 때 완료로 판정한다. 도구창 버튼만 있거나 명령 선택창에서 시작하는 경로만 있으면 작업 흐름은 부분 구현이다. 항목별로 빈 상태와 활성 상태를 모두 확인한다.

## View·Window 조작의 판정 경로

| 사용자 동작 | 같은 흐름으로 판정할 결과 |
| --- | --- |
| `View → Tool Windows → Project / Database Explorer` | 현재 모드의 도구창 목록이 나오고, 해당 항목을 다시 선택해 열거나 숨길 수 있다. |
| `View → Appearance → Tool Window Bars` | 도구창 버튼 줄이 숨겨져도 메뉴로 다시 표시할 수 있다. 모드 전환과 재시작에서도 선택이 유지된다. |
| 도구창 아이콘 우클릭 `Move to → Left / Right / Top / Bottom` | 선택한 도구창이 지정한 가장자리로 이동한다. 다른 도구창의 위치와 사용자 배치를 불필요하게 바꾸지 않는다. |
| `Window → Active Tool Window → Hide Active Tool Window` | 포커스가 있는 도구창만 닫고 편집기로 돌아간다. |
| `Window → Active Tool Window → Hide All Windows / Restore Windows` 또는 `Ctrl+Shift+F12` | 열려 있던 도구창만 다시 복원한다. |
| `Window → Layouts → Default` 또는 `Shift+F12` | 사용자 배치에서 Java 또는 DB 모드의 기본 배치로 돌아간다. |
| `Window → Layouts`에서 이름을 붙여 저장·적용 | 도구창별 위치·표시·크기·보기 방식까지 저장하고 다시 적용한다. |

위 경로는 [IntelliJ 도구창](https://www.jetbrains.com/help/idea/tool-windows.html), [DataGrip 도구창](https://www.jetbrains.com/help/datagrip/tool-windows.html), [IntelliJ 배치](https://www.jetbrains.com/help/idea/manipulating-the-tool-windows.html), [DataGrip 배치](https://www.jetbrains.com/help/datagrip/manipulating-the-tool-windows.html)의 메뉴와 동작을 기준으로 한다. 설치된 JetBrains 앱의 화면 관찰과 CLI 조작 한계는 [별도 관찰 기록](ui-reference-observations-20261201.md)에 남긴다.

### View 사용자 설정의 현재 판정

| 사용자 작업 | 현재 상태 | 완료 판정에 필요한 결과 |
| --- | --- | --- |
| `View → Tool Windows`와 도구창 버튼으로 열기·숨기기 | 부분 구현 | Java·DB 각 모드의 모든 도구창에서 메뉴, 버튼, 단축키가 같은 창을 열고 닫는다. |
| `View → Appearance → Tool Window Bars` | 부분 구현 | 양옆 버튼 줄의 표시를 바꾸고, 숨긴 상태에서도 메뉴로 복구하며 전환·재시작 뒤에도 유지한다. DataGrip 상단 버튼 줄은 별도로 제어한다. |
| 도구창 버튼 우클릭 `Move to`·`Hide` | 부분 구현 | 선택한 창만 이동·숨김 처리하고 다른 도구창의 위치와 크기를 유지한다. 창 헤더의 Options·우클릭과 아이콘·헤더 드래그에서도 같은 결과가 나온다. |
| 창 헤더의 Options·우클릭과 도구창 아이콘·헤더 드래그 | 미구현 | 이동·보기 방식·숨김의 진입점과 이동 결과가 버튼 우클릭 경로와 일치한다. |
| `Window → Active Tool Window`의 현재 창 숨김·전체 숨김과 복원·마지막 창 이동 | 부분 구현 | 열려 있던 창만 복원하고 포커스가 편집기와 마지막 도구창 사이에서 정확히 이동한다. |
| `Window → Active Tool Window → Resize`와 최대화 | 부분 구현 | 메뉴의 방향별 크기 변경과 최대화가 현재 창에만 적용되고, 해당 단축키와 결과가 일치한다. |
| `Window → Layouts → Default`와 `Shift+F12` | 부분 구현 | 현재 모드의 기본 창 위치·표시·크기·보기 방식을 복원하고 사용자가 저장한 다른 배치는 보존한다. |
| `Window → Layouts`의 새 배치 저장·현재 배치 갱신·적용·이름 변경·삭제 | 부분 구현 | 설치본에서 이름 입력·취소·저장, Apply·Rename·Delete, Java·DB별 목록과 재시작 보존을 확인했다. 현행 소스 시험에서 Project·Run·Database Explorer의 보기 방식과 분리 창 위치가 이름 붙인 배치에서 복원된다. 이 변경의 설치본 입력과 나머지 도구창별 크기·순서는 검증 전이다. |
| 도구창별 크기와 `View Mode`의 Dock Pinned·Dock Unpinned·Undock·Float·Window | 부분 구현 | Project·Run·Database Explorer의 다섯 방식과 분리 창은 구현돼 있다. 각 도구창의 독립 도킹 크기, 여러 창의 위·아래 동시 배치, 나머지 창의 보기 방식은 남아 있다. |
| 도구창 줄 우클릭 `Show Tool Window Names`와 숨긴 줄의 임시 표시 | 미구현 | 이름 표시 설정과 임시 표시 입력이 도구창 줄에 적용되고, 메뉴 복구 경로가 남아 있다. |
| DataGrip 상단 버튼 줄의 `Use Single Tool Window Bar`, More·Pin·Unpin | 부분 구현, 설치본 확인 | 상단 줄과 양옆 줄을 각각 제어하고 숨긴 창을 More에서 열거나 고정한다. 각 선택의 재시작 보존은 0.25.0 설치본에서 확인했다. 원본에서 상단 줄을 끌 때 측면 줄이 자동으로 나타나는지는 직접 조작 근거가 없다. |
| 모드 전환·프로세스 재시작 뒤 사용자 배치 | 부분 구현, 설치본 검수 중 | Java와 DB의 위치·표시·크기·보기 방식이 서로 섞이지 않고 재시작 뒤에도 유지된다. |
| 이름을 붙이지 않은 View 사용자 배치 | 부분 구현, 설치본 확인 | Project 우측 390px와 Database Explorer 좌측 570px가 Java·DB 왕복과 앱 재시작 후 각각 복원됐다. 도구창별 독립 크기와 보기 방식은 남아 있다. |

현재 `desktop/workbench/rocketbrainTitlebar.ts`의 배치 기록은 도구창 컨테이너의 위치와 표시 상태, Sidebar·AuxiliaryBar·Panel 영역의 크기, Sidebar·Panel의 위치를 담는다. 현행 소스는 Project·Run·Database Explorer의 보기 방식과 분리 창 위치도 이름 붙인 배치에 기록하고 복원한다. 개별 도구창의 도킹 크기·순서와 나머지 창의 보기 방식은 담지 못한다. `Move to → Top/Bottom`은 두 위치 모두 Code OSS의 단일 Panel로 보내고 Panel 전체를 옮기므로 여러 도구창을 위와 아래에 독립적으로 놓는 결과를 만들 수 없다. 기반 Code OSS 1.143.1의 `ViewContainerLocation`은 Sidebar·Panel·AuxiliaryBar 세 위치이며, `PaneCompositePartService`는 위치당 한 Part를 사용한다. workbench grid도 고정된 Part를 직렬화한다. 현재 `desktop/patch-workbench.cjs`는 컴파일된 workbench에 기능을 주입하므로, 독립 도킹에는 Code OSS 소스 빌드 기반 포크가 필요하다.

도구창을 독립적으로 배치하기 위한 구현 순서는 다음과 같다.

1. 상단·측면 도구창 줄, 이름 없는 사용자 배치, 메뉴·단축키·재시작의 현재 경로를 설치본에서 검수한다.
2. 고정된 상위 Code OSS 버전의 소스 빌드·패키징 경로를 마련하고 현재 화면과 명령의 회귀 검사를 통과시킨다.
3. 도구창별 모드·가장자리·순서·표시·크기·보기 방식·분리된 창의 위치를 저장하는 배치 모델을 만들고 기존 배치 기록을 옮긴다.
4. 여러 도구창이 같은 가장자리에서 각각 크기를 갖고, 위·아래에도 동시에 놓일 수 있도록 동적 도킹 영역과 분할선을 workbench grid에 연결한다.
5. 아이콘·헤더 드래그와 Options·우클릭 메뉴, 다섯 보기 방식, 분리된 창을 같은 배치 모델에 연결한다.
6. Java·DB 각각에서 기본 배치, 변경·취소, 저장·전환·초기화, 모드 전환·프로세스 재시작을 메뉴·마우스·키 입력으로 확인한다.

Java 첫 실행의 설정 흐름과 전용 Build 결과 창도 원본 사용 흐름에 맞춰야 한다. 이 단계들은 소스 구조와 공식 설명서에서 도출한 구현 계획이며, 설치된 JetBrains 앱의 Swing 메뉴를 CLI로 직접 조작해 검증한 결과는 아니다. [IntelliJ 배치 저장](https://www.jetbrains.com/help/idea/tool-window-layouts.html) · [DataGrip 배치 저장](https://www.jetbrains.com/help/datagrip/tool-window-layouts.html) · [도구창 보기 방식](https://www.jetbrains.com/help/idea/viewing-modes.html) · [DataGrip 도구창 버튼](https://www.jetbrains.com/help/datagrip/tool-windows.html)

## 0.24.0 설치본의 확인된 차이

| 작업 | 기준 위치와 흐름 | 0.24.0 설치본 판정 |
| --- | --- | --- |
| 프로젝트 선택과 버전 관리 | 창 상단에서 프로젝트와 브랜치에 접근 | Code OSS 메뉴와 별도의 Java·Database 모드 버튼을 사용한다. 기준 위젯과 동작 대조가 필요하다. |
| 실행 구성 | 상단에서 대상을 고르고 Run·Debug를 실행 | Run·Debug 버튼은 있지만 현재 구성을 상단에서 선택·표시하는 흐름이 없다. |
| Java Project | 왼쪽 Project 도구창에서 소스·라이브러리를 탐색 | 자체 Project 뷰와 Java Projects 뷰가 한 컨테이너에 쌓인다. |
| DataGrip Database Explorer | 왼쪽에서 데이터 소스 추가, 선택, 개체 탐색 | Database, Schema Catalog, Database Connections가 한 컨테이너에 분리되어 있다. |
| DataGrip Files | 오른쪽 도구창에서 파일을 탐색 | 파일 도구창이 있으나 모드 전환 시 위치를 다시 지정한다. |
| View 사용자 설정 | 메뉴에서 도구창 표시·위치·크기를 변경하고 유지 | 모드 전환 코드가 일부 배치와 패널 표시를 강제로 복원한다. |
| 데이터 소스 설정 | 탐색기의 추가 버튼에서 드라이버를 고르고 설정 대화창을 완성 | MySQL·MariaDB 양식은 편집기 탭으로 열리고, 다른 엔진은 별도 명령으로 흩어져 있다. |
| Java 실행 구성·리팩터링 | 현재 화면의 위젯과 작업별 대화창에서 입력·검토 | 여러 단계의 Code OSS 선택창·입력창을 사용하는 경로가 있다. |
| SQL 실행과 결과 | 콘솔 중앙, 실행 결과와 편집은 Database Output | SQL 콘솔과 결과 패널은 있으나 엔진마다 화면과 연결 경로가 다르다. |

위 표는 제품 전체의 기능 수나 완성률을 뜻하지 않는다. 기존 216개 기능표는 특정 구현 범위를, Windows 키맵 400개 표는 정해 둔 입력·동작 쌍을 집계한다. 두 수치를 이 제품 사용 흐름의 진행률로 사용하지 않는다. [기능별 기존 범위](feature-status.json) · [키맵 판정 범위](desktop-keymap.md)

## 0.25.0 설치본에서 남은 화면 구조

| 작업 화면 | 현재 설치본에서 확인한 차이 | 다음 완료 기준 |
| --- | --- | --- |
| Java 첫 프로젝트 | 중앙에 Java Setup 탭이 먼저 열리고 엔진 다운로드·시작을 수동으로 고른다. | 프로젝트 열기와 엔진 준비가 원본의 첫 실행 설정 흐름에 들어가고 작업 화면으로 이어진다. |
| DB 탐색기 | 주 Database Explorer 아래에 별도 Schema Catalog 도구창 줄이 남아 있다. | 탐색·스키마 선택이 기준 제품의 같은 도구창 흐름에서 끝나고 불필요한 별도 줄이 나타나지 않는다. |
| DB 실행 결과 | 하단 Database Output 위에 Problems·Output·Debug Console 등 Code OSS 공용 패널 탭이 보인다. | SQL 실행 뒤 해당 세션의 Output·Result·Query Plan을 전환하고 세션 선택과 결과 그리드가 같은 하단 화면에서 이어진다. |

마지막 행의 기준은 [DataGrip Database Output 안내](https://www.jetbrains.com/help/datagrip/database-output-tool-window.html)이다. 설치본 화면에서 결과 그리드가 아래에 열린 사실과 기준 제품의 하단 도구창 구조가 일치하는지는 별도로 판정한다.

## 0.26.0 설치본에서 확인한 범위

| 작업 | 이번 소스 변경 | 남은 판정 |
| --- | --- | --- |
| 도구창 조작 | 헤더 Options·우클릭의 Move/Hide, 버튼의 가장자리 드래그, DataGrip 상단 고정 아이콘 순서 변경과 저장을 연결했다. | 설치본에서 Project 우클릭 Move/Hide와 우측 배치의 모드 전환·재시작 보존을 확인했다. 헤더 Options·드래그는 소스 테스트만 통과했다. 도구창별 독립 크기·보기 방식, 상하 동시 배치와 Float/Window 모드는 미구현이다. |
| Java 첫 프로젝트 | 프로젝트→JDK→엔진→준비 단계를 표시하고, 준비된 프로젝트의 엔진을 자동 시작한다. 설치 작업은 별도 worker에서 실행하며 다운로드·압축 해제 취소와 재시도를 연결했다. | 새 사용자 설치본에서 Maven 프로젝트, 기존 JDK 감지, JDT LS·디버거 설치, 자동 시작과 재시작 뒤 Java 모드 자동 시작을 확인했다. 설치 취소·재시도는 소스 테스트 범위다. 새 프로젝트 마법사와 프로젝트별 JDK 설정은 남아 있다. |
| DB Output | 하단 결과 화면에서 현재 콘솔·전체 콘솔·개별 콘솔의 실행 기록을 전환한다. SQL 편집기로 돌아오면 관련 결과를 선택한다. | MySQL 8.4.13과 MariaDB 11.4.8 설치본에서 두 콘솔을 각각 Ctrl+Enter로 실행하고 전체·개별 출력과 대응 결과 그리드를 확인했다. Query Plan의 같은 하단 영역 통합과 Code OSS 공용 패널 탭 제거는 남아 있다. |
| 대량 가져오기 | 편집 가능한 InnoDB 그리드의 **Import Large File…**에서 스트리밍 가져오기를 열고 현재 테이블·연결을 검증한다. | 두 실서버 설치본에서 편집 그리드 버튼으로 2 MiB CSV를 선택해 Source header 단계까지 열고 취소 뒤 DB 원본값 보존을 확인했다. 이 진입점의 SQL 검토·커밋·다른 세션 조회는 추가 검증이 필요하다. |

[0.26.0 설치본 확인 범위](desktop-0260-verification.md)에 실행 코드 해시와 재현 검사를 기록했다.

IntelliJ 프로젝트 가져오기는 별도 사용자 흐름으로 다시 점검했다. Craft로 직접 관찰한 것은 Home의 Open·New·Clone과 이미 열린 Project 창이며, 선택·신뢰·JDK·동기화 화면은 아직 관찰·구현·설치본 검증이 필요하다. [단계별 개발·검증 목록](idea-project-import-audit-20261201.md)

[기능 216개·키맵 400개 재점검](functional-parity-audit-20261201.md)은 소스 및 이전 설치본 기록과 0.25.0 내장 패키지의 기능 제외를 구분한다. 기능표의 기존 `implemented` 합계는 독립 앱의 전체 동등성이나 이번 설치본의 검증률이 아니다.

## 데이터베이스 범위

DataGrip 공식 데이터 소스 설정 안내는 29개 엔진·서비스의 연결 문서를 제공한다. Rocketbrain의 기본 Database Explorer와 편집 가능한 결과 그리드에 통합된 엔진은 현재 MySQL·MariaDB다. 0.25.0 변경에서 사용자 제공 드라이버로 만든 JDBC 프로필도 같은 탐색기에 나타나고, 읽기 쿼리 결과는 하단 그리드에 표시된다. PostgreSQL은 별도의 JDBC 경로와 제한된 단일 셀 편집을 사용한다. SQLite, DuckDB, MongoDB도 별도 도구다. Oracle 구현은 루틴 디버깅을 중심으로 하며 일반 Oracle 데이터 소스의 탐색·SQL·그리드는 통합되지 않았다. SQL Server 전용 공급자는 없다. 각 엔진에 대해 데이터 소스 생성, 연결, 탐색, SQL 또는 해당 질의 실행, 결과 편집, 드라이버 설정, 재연결을 독립적으로 확인해야 한다. [DataGrip 데이터 소스와 드라이버](https://www.jetbrains.com/help/datagrip/data-sources-and-drivers-dialog.html)

우선 검수 대상은 PostgreSQL, MySQL, MariaDB, Microsoft SQL Server, Oracle, SQLite, DuckDB, MongoDB다. 나머지 공식 목록도 지원 여부를 엔진별로 기록한다. SQL 방언·메타데이터·결과 편집을 한 엔진에서 확인한 결과를 다른 엔진에 적용하지 않는다.

현재 주 탐색기에 통합된 엔진 2종 외에 공식 목록에는 Amazon DocumentDB, Amazon DynamoDB, Amazon Redshift, Apache Cassandra, Apache Derby, Apache Hive, Azure SQL Database, ClickHouse, CockroachDB, Couchbase Query Service, DuckDB, Exasol, Google BigQuery, Greenplum, H2, HSQLDB, IBM Db2 LUW, Microsoft SQL Server, Microsoft SQL Server LocalDB, MongoDB, Oracle, PostgreSQL, Redis, Snowflake, SQLite, Sybase ASE, Vertica가 있다. 이 중 일부를 범용 JDBC로 조회할 수 있더라도 전용 데이터 소스·방언·탐색·결과 편집 판정은 별도로 남긴다. [DataGrip 공식 연결 목록](https://www.jetbrains.com/help/datagrip/data-sources-and-drivers-dialog.html)

## 다음 구현 순서

1. Java Project와 Database Explorer를 다른 컨테이너로 분리하고 View 사용자의 배치·표시 설정을 유지한다.
2. 프로젝트·버전 관리·실행 구성의 상단 위젯과 데이터 소스·실행 구성·리팩터링 대화창을 작업별로 연결한다.
3. DB 연결과 결과 그리드를 엔진 공통 작업 흐름으로 묶고 PostgreSQL부터 엔진별 연결·메타데이터·SQL·편집을 검증한다.
4. 설치본에서 클릭·키·팝업 입력·결과·View 재배치와 재시작을 각 상태별로 확인한다.
