# Desktop 0.350.0 Run Current File of a SQL file, Modify Run Configuration

DataGrip 모드에서 SQL 파일의 Run Current File이 원본처럼 그 파일 이름의 임시 Database Script 실행 구성을 만든다. 이 구성은 "Show this page"가 켜진 채 만들어져, 실행할 때마다 먼저 "Edit Configuration" 창을 연다. 편집기, 탭, Files 창 행에서도 이 동작을 쓸 수 있다. More Run/Debug ▸ Modify Run Configuration…은 IntelliJ IDEA 편집기와 DataGrip의 편집기, 탭, Files 행에서 그 구성을 "Edit Run Configuration: '이름'" 창으로 연다. 0.349.0 설치본에서 찾은 줄 번호 메뉴의 줄 선택도 고쳤다.

## 원본 기록

DataGrip 2026.3 격리본(grid-observe 프로젝트, `_local/qa-0349/observed.md`, `_local/qa-0351/observed.md`):

- Files 창의 notes.sql 행 메뉴에 "Run 'notes.sql'" [Ctrl+Shift+F10]이 있었다. notes.sql은 데이터 소스가 붙지 않은 파일이고, 값만 고르는 SELECT 두 줄이다.
- 누르니 "Edit Configuration" 창이 떴다(`orig-dg/pages-0338/rn1.png`).
  - Name 칸에 notes.sql이 선택된 채로 있었다.
  - Target data source / schema 목록은 비어 있었다.
  - Execute는 Script files가 골라져 있고, 그 목록에 notes.sql 한 줄이 있었다.
  - 아래쪽에 오류 줄 "Error:"와 대상 데이터 소스가 없다는 말이 있었다.
  - 단추는 Run, Cancel, Apply였다.
- Cancel로 닫았고, 아무것도 실행하지 않았다.
- notes.sql 행의 More Run/Debug ▸ Modify Run Configuration…은 "Edit Run Configuration: 'notes.sql'" 창을 열었다(`m2.png`).
  - 내용은 위 창과 같았다. Before launch 아래의 "Show this page"와 "Activate tool window"는 켜져 있었고 "Focus tool window"는 꺼져 있었다.
  - 단추는 OK, Cancel, Apply였다(Apply는 꺼짐). Cancel로 닫았다.
- 데이터 소스(observe.sqlite)가 붙은 임시 구성이 있는 observe.sql(읽기 SELECT 한 줄)에서 Run 'observe.sql'을 눌러도 먼저 "Edit Configuration" 창이 떴다(`r1.png`). 대상에 observe.sqlite / main이 들어 있었고, "Show this page"가 켜져 있었다. Cancel로 닫았다.
- 그 뒤 Run ▸ Edit Configurations…의 목록에 Database Script ▸ notes.sql(아이콘에 빨간 X)과 observe.sql이 있었다(`rdc.png`). Cancel로 닫은 notes.sql의 임시 구성도 남아 있었다.

IntelliJ IDEA 2026.3 격리본(ps-observe 프로젝트):

- Project 창의 App 행 메뉴 More Run/Debug에는 "Run 'Kilo' with Coverage"와 "Modify Run Configuration…"이 있었다. Kilo는 demo.App을 실행하는 저장된 구성이다.
- Modify Run Configuration…은 "Edit Run Configuration: 'Kilo'" 창을 열었다(`orig-idea/pages-0340/k1.png`). 목록 없이 그 구성의 양식만 있었고, 왼쪽 아래에 도움말 단추, 오른쪽에 OK, Cancel, Apply가 있었다. Cancel로 닫았다.
- main이 있는 Cover 행에서는 "Edit Run Configuration: 'Cover'" 창이 열렸다(`k2.png`). Cancel로 닫은 뒤에도 실행 위젯은 Kilo 그대로였다(`k3.png`). OK는 구성을 저장하므로 누르지 않았다.
- 줄 번호를 오른쪽 클릭해 메뉴를 열고 닫아도 캐럿은 61:38에 그대로였고 선택도 생기지 않았다(`br0.png`, `br3.png`).

## 바뀐 것

- SQL 파일의 Run Current File(주 메뉴, 편집기, 탭, Files 행, Ctrl+Shift+F10)은 그 파일 이름의 임시 Database Script 구성을 만든다.
  - Script files에는 그 파일 하나가 들어가고, "Show this page"는 켜져 있다.
  - 같은 파일을 다시 실행하면 같은 임시 구성을 쓴다.
  - 실행할 때마다 그 구성을 "Edit Configuration" 창(Run, Cancel, Apply)으로 먼저 연다. 데이터 소스가 없으면 오류 줄이 데이터 소스를 고르라고 말한다.
  - 창에서 고른 데이터 소스는 남는다. "Show this page"를 끄고 Apply하면 다음부터는 창 없이 실행한다.
  - 실행 위젯에서 고른 구성도 이 임시 구성으로 바뀐다.
- 탭과 Files 행에서는 그 행의 파일을 실행한다. 다른 편집기가 열려 있어도 마찬가지다. Files 창의 Ctrl+Shift+F10은 고른 행의 파일을 실행하고, 폴더 행에서는 아무것도 하지 않는다.
- SQL이 아닌 파일에서는 아무것도 하지 않는다. 주 메뉴와 편집기 행은 SQL 편집기가 아니거나 콘솔이면 꺼진다. 탭 행은 SQL 파일 탭에서만 켜진다.
- More Run/Debug ▸ Modify Run Configuration…은 실행하지 않고 그 구성을 "Edit Run Configuration: '이름'" 창으로 연다. 목록 없이 양식만 있고, 단추는 도움말, OK, Cancel, Apply다.
  - DataGrip의 편집기, 탭, Files 행에서는 위의 임시 구성을 연다. 없으면 만들고, Cancel로 닫아도 남는다. 켜지는 조건은 Run Current File 행과 같다.
  - IntelliJ IDEA의 편집기 행에서는 Run Current File이 쓸 구성을 연다. 그 main 클래스의 저장된 구성이 있으면 그것을, 없으면 클래스 이름의 임시 구성을 만들어 연다. 파일을 저장하거나 실행하지 않는다.
  - 창을 열거나 Cancel로 닫아도 실행 위젯에서 고른 구성은 바꾸지 않는다.
- 줄 번호 메뉴는 캐럿과 선택을 그대로 둔다. Code OSS는 메뉴를 열기 전에 누른 줄을 선택해, 0.349.0 설치본에서 오른쪽 클릭 한 번에 그 줄이 선택됐다. 그 선택을 하는 Code OSS 부분을 빌드에서 뺀다(`desktop/editor-line-number-menu.cjs`). 빌드가 고치는 Code OSS 파일 목록(`scripts/source-patch-manifest.cjs`)에도 이 파일을 넣었다.
- 이전처럼 그 파일을 쓰는 저장된 SQL 실행 구성이 있으면 Run Current File은 그것을 실행한다. 파일이 아닌 편집기(Untitled)의 SQL은 이전처럼 데이터 소스를 묻고 실행한다.

## 원본과 다른 점과 내가 정한 것

- 원본은 Run 행의 이름을 "Run 'notes.sql'"로 보인다. Rocketbrain은 Run Current File로 둔다.
- 오류 줄의 문장은 Rocketbrain 말로 쓴다.
- 데이터 소스가 붙은 파일(원본의 intent.sql처럼 이름 옆에 데이터 소스가 보이는 파일)은 원본에서 누르지 않았다. 그 파일이 UPDATE를 담고 있어서다. Rocketbrain에는 일반 SQL 파일에 데이터 소스를 붙이는 기능이 아직 없어, 모든 SQL 파일이 데이터 소스 없이 시작한다.
- 원본의 콘솔 탭 메뉴에는 Run 행이 없다. Rocketbrain의 탭 메뉴는 콘솔 탭에도 같은 행을 보이고, 콘솔에서는 실행하지 않는다는 오류를 낸다. Modify 행도 콘솔에서는 같은 오류를 낸다.
- 임시 구성은 다른 임시 구성처럼 최근 다섯 개까지 남는다.
- Modify 창의 OK는 원본에서 누르지 않았다. Rocketbrain의 OK와 Apply는 다른 구성 창처럼 양식을 저장하고, 그 구성을 실행 위젯에서 고른 것으로 만든다. 고르지 않는 것은 창을 열 때와 Cancel이다.
- 원본 목록은 실행할 수 없는 구성 아이콘에 빨간 X를 붙인다. Rocketbrain 목록에는 아직 없다.
- IntelliJ IDEA에서 테스트 파일은 Rocketbrain이 실행 구성 없이 테스트를 돌리므로 열 구성이 없다. 그래서 테스트 파일에서는 편집기의 Modify 행을 끈다.
- Project 창 파일·폴더 메뉴의 Modify 행(테스트용 More Run/Debug 아래)은 테스트 실행 구성이 생길 때까지 연결하지 않는다. 원본은 main이 있는 클래스 행에도 Run 행과 More Run/Debug를 보이지만, Rocketbrain의 Project 창은 아직 테스트 행에만 보인다.
- 예전의 빠른 선택 SQL 구성(Run ▸ Edit Configurations 이전 방식)이 있는 파일도 Modify는 임시 구성을 연다.
- Run 창 More의 Modify Run Configuration…은 이전처럼 Run/Debug Configurations 목록 창을 연다. 원본에서 확인하지 않았다.

## 시험

- `test/sql-run-configurations.test.js`: 파일이 "Show this page"가 켜진 임시 구성이 되어 창을 연다. 데이터 소스를 고른 뒤에는 구성 실행으로 간다. 탭 URI, Files 행, Files 키 인자에서 그 파일을 실행하고, 폴더와 SQL이 아닌 파일은 건너뛴다. Modify는 실행하거나 고르지 않고 같은 구성을 modify 창으로 열고, 콘솔에서는 오류를 낸다.
- `test/java-context-launch.test.js`: Modify가 임시 구성을 만들어 열거나 저장된 구성을 열고, 파일을 저장하거나 실행하거나 고르지 않는다. 테스트 파일에서는 아무것도 열지 않는다.
- `test/desktop-run-configurations.test.js`: modify 창의 제목이 "Edit Run Configuration: 'Kilo'"이고, 목록 없이 OK, Cancel, Apply가 있으며, Cancel은 아무것도 저장하지 않는다.
- `test/run-configuration-store.test.js`: 같은 파일은 한 구성으로 남고, 창에서 고른 데이터 소스를 지킨다.
- `test/desktop-workbench.test.js`: 편집기, 탭, Files 행의 Run과 Modify가 이 동작을 부르고, 켜지는 조건이 맞다. IntelliJ 편집기의 Modify는 테스트 파일에서 꺼진다.
- `test/desktop-keyboard-defaults.test.js`: 편집기와 Files 창의 Ctrl+Shift+F10.
- `test/editor-line-number-menu.test.js`: 줄 번호 메뉴의 줄 선택 부분만 빠지고, 고정한 원본 파일이 달라지면 빌드가 멈춘다.
- `test/verify-source-contributions.test.cjs`: 빌드가 고치는 Code OSS 파일 목록에 줄 번호 메뉴 파일이 있다.

## 설치본 결과

설치한 0.350.0(커밋 a4ca2935)에서 시험용 프로젝트로 확인했다.

- Database 모드에서 `sql/run-check.sql`(값만 고르는 SELECT 한 줄)을 열고 편집기 메뉴를 여니 "Run 'run-check.sql'" [Ctrl+Shift+F10] 행이 있었다.
- 그 행을 누르니 "Edit Configuration" 창이 떴다.
  - Name은 run-check.sql, 대상 목록은 비어 있고, Script files에 그 파일 한 줄이 있었다.
  - Show this page와 Activate tool window가 켜져 있고, 데이터 소스를 고르라는 오류 줄이 있었다.
  - 단추는 Run, Cancel, Apply(꺼짐)였다.
- 대상 목록의 +로 second.sqlite를 넣으니 오류 줄이 사라지고 Apply가 켜졌다. Run을 누르니 Run 창에 run-check.sql 탭이 생기고, second.sqlite (main)에서 한 문장이 한 행으로 끝났다.
- 탭 메뉴의 Run Current File을 다시 누르니 같은 창이 second.sqlite / main을 지닌 채 다시 떴다. 편집기의 Ctrl+Shift+F10도 같은 창을 열었다. 둘 다 Cancel로 닫았다.
- 편집기 메뉴와 Files 창 run-check.sql 행의 More Run/Debug ▸ Modify Run Configuration…은 "Edit Run Configuration: 'run-check.sql'" 창을 열었다. 단추는 도움말, OK, Cancel, Apply(꺼짐)였다. Cancel로 닫았다.
- Java 모드에서 main이 있는 Cover.java 편집기의 More Run/Debug ▸ Modify Run Configuration…은 저장된 구성의 "Edit Run Configuration: 'Cover'" 창을 열었다. Cancel로 닫은 뒤에도 실행 위젯의 구성은 그대로였다.
- 줄 번호를 오른쪽 클릭해 메뉴를 열고 Escape로 닫아도 캐럿은 18:25 그대로였고 선택도 생기지 않았다. 0.349.0에서 찾은 차이가 없어졌다.
- 다른 점: 두 모드가 실행 구성 목록을 같이 써서, Database 모드에서 run-check.sql을 실행한 뒤 Java 모드의 실행 위젯에도 run-check.sql이 골라져 있었다. 원본은 두 제품이 따로라 이런 일이 없다. 시험 뒤 위젯은 원래 구성(talk | #1)으로 되돌렸다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
