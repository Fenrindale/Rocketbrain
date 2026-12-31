# Desktop 0.317.0 Build 창, 결과 표의 선택과 비교, 매크로

Java 빌드의 결과가 IntelliJ IDEA처럼 Build 창에 나온다. 데이터베이스의 표는 DataGrip처럼 셀, 행, 열을 고르고, 두 결과를 비교하고, 결과를 창에서 파일로 쓴다. 편집기의 키 입력을 매크로로 기록한다.

## 원본 기록

IntelliJ IDEA 2026.3과 DataGrip 2026.3의 시험용 프로젝트에서 봤다. DataGrip에서는 값만 고르는 조회문만 실행했다. 기록은 `_local/qa-0317/observed.md`에, 그림은 `orig-idea/pages-0317/`과 `orig-dg/pages-0317/`에 있다. Gradle 빌드, Recompile, 표의 Ctrl+C는 원본에서 보지 못했다.

## 바꾼 것

### Build 창

- Build Project, Rebuild Project, 모듈 빌드, Recompile의 결과가 Build Output 탭 하나에 나온다. 왼쪽은 파일과 메시지의 트리, 오른쪽은 고른 줄의 글이다.
- 오류가 있으면 창이 저절로 열리고 편집기가 첫 오류로 간다. 오류가 없으면 창은 열리지 않고 알림만 남는다.
- Ctrl+Alt+Up과 Ctrl+Alt+Down이 앞뒤 문제로 간다. 실행 전의 빌드도 이 창을 쓰고, 실패하면 실행하지 않는다.
- Settings의 Compiler에서 첫 오류를 여는 것과 빌드가 끝났을 때의 알림을 끌 수 있다.
- Ctrl+Shift+F9가 지금 파일을 다시 컴파일한다.

### 표의 선택

- 쿼리 결과와 테이블 데이터에서 끌기, Shift+클릭, Ctrl+클릭으로 여러 셀을 고른다. 행 번호, 열 머리, 왼쪽 위 모서리도 누를 수 있다.
- Shift와 화살표, Home, End, Page Up, Page Down으로 넓힌다. Ctrl+A는 전부, Shift+Space는 행, Ctrl+Space는 열, Ctrl+W는 열, 행, 전부의 차례다.
- 여러 열을 고르고 Ctrl+C를 누르면 고른 데이터 추출기의 형식으로 복사한다. 열 하나는 값이 한 줄에 하나씩이다.
- 숫자 열은 모든 엔진의 결과에서 오른쪽에 붙는다. 열은 이름과 값에 맞는 너비로 열리고, 거름망과 정렬 표시는 머리의 오른쪽 끝에 있다.

### 셀 고치기

- 셀에서 글자를 치면 그 글자로 편집이 시작된다. Enter와 F2는 있던 값을 고른 채로 연다.
- Enter는 값을 남기고 아래로, Tab과 Shift+Tab은 옆으로, 위아래 화살표는 그 행으로 간다. Escape는 버린다.
- 다른 셀을 누르거나 초점이 다른 곳으로 가도 값이 남는다. 표의 빈 아래쪽을 누르면 마지막 행의 셀이다.
- 같은 타입의 셀을 여러 개 고르고 치면 모두 같은 값이 된다.
- 숫자 열에 숫자가 아닌 것을 넣으면 붉은 테두리가 생기고 편집기가 닫히지 않는다. 비우면 null이다.
- 편집 중이 아닐 때의 Tab은 다음 셀로 간다. 마지막 셀 다음은 첫 셀이다.

### 상태 표시줄

- 표에 초점이 있으면 고른 셀의 합계와 자리가 나온다. 합계를 누르면 평균, 최솟값 같은 다른 계산을 고른다. 자리를 누르면 Go to Row가 열린다.
- 커서의 자리는 `5:41`, 고른 글은 `1:28 (1 char)`처럼 쓴다.
- 상태 표시줄의 메뉴에서 Power Save Mode와 Memory Indicator를 켤 수 있다.

### Compare Data, Export Data, Execute to File

- 결과 표의 Compare Data가 열린 표의 목록을 보이고, 고른 표와의 차이를 편집기 탭에 나란히 놓는다. 늘어난 열을 찾고, 한 행에서 달라도 되는 셀의 수를 정한다.
- 결과와 테이블 탭의 내보내기 단추가 Export Data 창을 연다. 형식, 파일, 미리 보기가 있다.
- Execute to File은 커서의 조회문을 표에 보이지 않고 바로 파일로 쓴다. Execute Selection as Single Statement는 고른 글을 나누지 않고 보낸다.

### 매크로와 편집기

- Edit ▸ Macros에서 기록을 시작하고 끝내고, 이름을 붙여 남기고, 다시 실행한다. 이름이 있는 매크로는 명령이 된다.
- Edit ▸ Bookmarks에 Next Line Bookmark와 Previous Line Bookmark가 있다.

### 고친 것

앞선 버전에도 있던 문제다.

- 주 메뉴 단추를 누르면 편집기가 초점을 잃어서, 선택이 있어야 하는 줄이 꺼졌다.
- Go to Row가 행과 열을 거꾸로 읽었다.
- 저장한 구성에 프로그램 인자가 있으면 Java 실행이 실패했다(0.300.0부터).
- 셀 편집기를 연 채 다른 셀을 누르면 편집기가 그대로 남았다.
- SQLite의 식을 JSON으로 내보낼 때 숫자가 따옴표 안에 들어갔다.

원본에서 보지 못해 스스로 정한 것은 다음과 같다.

- Recompile은 파일이 속한 모듈 전체를 다시 컴파일한다.
- 아무 키도 누르지 않은 매크로 기록은 묻지 않고 끝난다. 이미 있는 이름이면 바꿀지 묻는다.
- Ctrl+W로 열을 고른 뒤의 커서는 원래 셀에 남는다. 선택이 없을 때 Ctrl+클릭은 그냥 클릭과 같다.
- 파일로 쓸 수 있는 것은 조회문뿐이고, 한 번에 하나다. 데이터를 바꾼 문장의 결과는 이미 읽은 행만 내보낸다.
- null을 넣을 수 없는 숫자 열을 비우면 잘못된 값으로 본다.
- 편집 중에 다른 프로그램의 창으로 가면 편집기가 열린 채로 남는다.
- 미리 보기의 시험용 행은 이 프로젝트에서 만든 값이다.

## 원본과 다른 점

- Build 창의 메시지는 javac가 아니라 Eclipse 컴파일러의 글이다. 경고는 없어질 API에 대한 것만 나온다.
- Exclude from Compile, Exclude from Validation, Compare with Clipboard, Fold Lines Like This는 꺼져 있다. Show Successful Steps는 0.565.0부터 Gradle의 작업에 쓰인다.
- Gradle의 작업 트리는 나오지 않았다. [0.565.0](desktop-05650-gradle-build-tree.md)에서 넣었다.
- Compare Data의 목록은 명령 팔레트 모양이다. 비교 탭에서 원래 행으로 가는 단추와 셀의 오른쪽 클릭 메뉴가 없다.
- 열 머리를 끌어서 열의 차례를 바꿀 수 없다.
- 셀에서 한글을 바로 치는 것은 실제 입력기로 확인하지 못했다. Enter로 편집기를 열고 치면 된다.
- Shift+Enter는 옆 칸이 아니라 따로 뜨는 값 편집 창을 연다.
- 합계 위젯의 Show All Aggregators는 꺼져 있다. 표 옆의 Record, Value, Aggregates 칸은 다음 버전에서 만든다.
- 매크로는 편집기 안의 마우스를 기록하지 않는다. 편집기 밖의 칸에서는 글자와 몇 개의 키만 기록한다.
- Memory Indicator의 수는 이 창의 스크립트 메모리다. 눌러도 비우지 않는다.
- 상태 표시줄 메뉴의 File System Sync, Language Services, MCP Server, JSON Schema, Encoding은 꺼져 있다.
- Fill Paragraph는 꺼져 있다. 원본은 짧은 주석에서 아무 일도 하지 않았고, 긴 주석에서는 멈췄다.

## 시험

- `test/java-build-window.test.js`, `test/desktop-build-window.test.js`, `test/java-workbench.test.js`: 빌드의 시작, 오류, 취소, 창의 트리와 글, 실행 전의 빌드.
- `test/results.test.js`: 원본에서 본 차례로 표를 50번 넘게 누르고 합계와 자리, 채워진 셀을 확인했다. 여러 열의 복사와 열 너비도 있다.
- `test/live-grid.test.js`: 실제 SQLite 파일의 결과에서 글자, Tab, 화살표, 다른 셀 누르기, 여러 셀, 틀린 숫자.
- `test/data-compare.test.js`, `test/data-compare-page.test.js`: 행과 열의 짝, 늘어난 열, 허용 셀 수, 비교 탭의 화면.
- `test/export-data-host.test.js`, `test/rows-in-parts.test.js`: 파일로 쓰기와 값의 종류.
- `test/desktop-macros.test.js`, `test/desktop-status-widgets.test.js`, `test/detected-indent.test.js`, `test/desktop-bookmarks.test.js`, `test/desktop-titlebar-native-controls.test.js`.

## 설치본 결과

설치한 0.317.0(커밋 ffc4fc1d)에서 다음을 눌러 봤다.

- 오류가 있는 프로젝트에서 Build Project를 누르면 Build 창이 열리고 편집기가 첫 오류로 간다. Ctrl+Alt+Down이 다음 파일의 오류로 간다. Recompile도 같은 창에 결과를 낸다.
- 테이블 `people`에서 글자를 쳐서 고치고 Tab으로 옮기고, 세 셀을 골라 한꺼번에 고친 다음 모두 되돌렸다. 상태 표시줄에 합계와 자리가 나오고, 합계의 목록과 Go to Row가 동작한다.
- Compare Data로 같은 테이블끼리, 그리고 다른 테이블과 견줬다.
- 쿼리 결과를 Export Data로, 커서의 조회문을 Execute to File로 JSON 파일에 썼다. 숫자는 따옴표 없이 들어간다. Execute Selection as Single Statement도 실행했다.
- 매크로를 기록하고 이름 없이 끝낸 다음 다시 실행했다.
- 프로그램 인자가 있는 Java 구성이 인자를 그대로 받아 실행된다.
- Database 모드의 Version Control이 Git 창을 연다.
- 커서의 자리와 고른 글의 길이, Memory Indicator가 상태 표시줄에 나온다.
- 주 메뉴의 켜진 행: Java 349개(꺼짐 171), Database 233개(꺼짐 86). 트리의 메뉴는 이 수에 들어 있지 않다.

설치본에서 찾은 문제

- 고칠 수 있는 조회문을 다시 실행하면 앞의 결과 탭을 쓰지 않고 탭이 하나 더 생긴다. 0.312.0부터 있던 문제이고 0.318.0에서 고친다.

누르지 않은 것

- 클립보드에 쓰는 명령. 여러 열의 복사는 브라우저 시험으로만 확인했다.
- Gradle 프로젝트의 빌드, Power Save Mode를 켰을 때의 편집기
- Git에 관한 것. 시험용 프로젝트에 Git이 없다.

전체 시험 5,683개 가운데 5,177개가 통과했고 494개는 조건이 맞지 않아 건너뛰었다. 남은 12개 가운데 셋은 이 빌드에서 고쳐 통과했고, Git 검색은 따로 돌리니 통과했다. 나머지는 시험용 MySQL·MariaDB 서버를 새로 만드는 시험이다. 이 컴퓨터의 디스크가 바빠 서버가 시간 안에 뜨지 않았고, 다시 돌려도 같았다. 이 시험이 거치는 파일 가운데 이 버전에서 바뀐 것은 SQL의 낱말을 나누는 `sql-lexis.js` 하나다. 이 파일의 시험은 통과했지만, 서버 시험은 이 버전으로 통과한 기록이 없다.
