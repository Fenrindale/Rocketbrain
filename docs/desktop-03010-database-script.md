# Desktop 0.301.0 Database Script

DataGrip의 Database Script 실행 구성을 더했다. Database 모드에서 Run › Edit Configurations…의 + 는 DataGrip의 목록을 보이고, Database Script 구성은 고른 데이터 소스에서 SQL 문장이나 SQL 파일을 실행한다. 실행한 내용은 Run 창에 한 줄씩 남는다. Show this page를 켠 구성은 실행 전에 Edit Configuration 창을 연다.

## 원본 기록

DataGrip 2026.3을 숨긴 데스크톱에서 관찰했다. 원본에는 아무것도 저장하지 않았다. 기록은 `orig-dg/pages-0301`에 있다(`notes.txt`, 화면마다 `*.png`와 `*.json`).

- + 의 "Add New Configuration" 목록은 Compound, Database Script, tSQLt Test, utPLSQL Test, XSLT 순이다.
- 폼 위쪽은 Name, Allow multiple instances, Store as project file과 톱니다.
- "Target data source / schema:" 목록에 Add, Remove, Up, Down, Recent 단추가 있다. Add는 검색 칸이 있는 데이터 소스 트리를 열고, Recent는 앞서 쓴 데이터 소스를 보인다. 줄은 아이콘, 이름, 회색 기울임의 " / 스키마"다.
- "Execute:"는 Script text와 Script files 중 하나다. Script text는 SQL 편집 칸이고, Script files는 Add, Remove, Up, Down이 있는 파일 목록이다. 파일 Add는 "Select Path" 파일 창을 연다.
- Before launch의 "Add New Task"는 Run Another Configuration, Launch Web Browser, Run External tool, Disconnect Data Source다.
- SQL이 없으면 SQL이 없다는 오류가, 데이터 소스가 없으면 대상이 없다는 오류가 아래쪽에 나온다.
- Show this page를 켠 구성을 실행하면 트리 없이 폼만 있는 "Edit Configuration" 창(650×706)이 뜨고 단추는 Run, Cancel, Apply다.
- 실행하면 Run 창에 구성 이름의 탭이 생긴다. 콘솔 줄마다 시각이 붙고 연결, 실행한 파일, 문장, 걸린 시간, 요약이 차례로 나온다. SELECT의 결과 표는 나오지 않는다.
- 구성은 `workspace.xml`에 `type="DatabaseScript"`로 저장되고 `script-text`, `script-file`, `script-mode`, `data-source`를 가진다.

## 바꾼 것

- `src/java/run-configuration-model.js`: Database Script 종류(대상, 실행 방식, SQL, 파일)와 실행을 막는 문제.
- `src/java/run-configuration-xml.js`: DataGrip의 `DatabaseScript` 구성을 읽고 쓴다. 모르는 항목은 그대로 둔다.
- `src/db/sql-run-configurations-vscode.js`: 고를 수 있는 데이터 소스와 실행. 대상마다 연결한 뒤 SQL을 차례로 실행하고 문장마다 줄을 쓴다. 데이터를 바꾸는 SQL은 지금처럼 확인을 먼저 묻는다.
- `src/db/sql-script-vscode.js`: 실행 구성이 부른 실행은 결과 창을 열지 않고 문장별 결과를 돌려준다.
- `src/java/run-process.js`, `src/java/debug-console.js`: Rocketbrain 안에서 하는 일도 프로그램처럼 Run 창 세션이 된다. 명령줄과 종료 코드 줄은 쓰지 않는다.
- `src/java/run-configuration-runner.js`: Database Script를 실행한다. SQL 안의 `$…$`는 매크로로 바꾸지 않는다.
- `desktop/workbench/rocketbrainRunConfigurations.ts`: Database 모드의 + 목록, Database Script 폼, Show this page의 Edit Configuration 창.
- `desktop/workbench/rocketbrainRunWidget.ts`: 실행 위젯에 Database Script의 이름과 아이콘.

0.300.0 설치본에서 찾은 차이도 고쳤다.

- 떼어 낸 Run 창의 머리 줄을 오른쪽 클릭하면 Run 창의 메뉴(Close All, View Mode 등)가 열린다(`rocketbrainTitlebar.ts`).
- Choose Main Class의 검색 칸, Remote JVM Debug의 원격 JVM 인수 칸, 크게 편 입력 창이 제 높이와 글꼴을 가진다. 공통 입력칸의 규칙이 덮던 것을 막았다(`rocketbrainWorkbench.css`).
- 새 구성의 Working directory는 `D:\`처럼 대문자 드라이브로 시작한다(`src/java/run-configurations-vscode.js`).
- Maven이나 Gradle이 없는 프로젝트에서는 앞서 열어 둔 Maven, Gradle 창이 돌아오지 않고, 단추도 오른쪽 막대에서 빠진다(`rocketbrainTitlebar.ts`).

## 원본과 다른 점

- Rocketbrain의 데이터 소스는 스키마를 하나만 가진다. 그래서 Add는 트리 대신 데이터 소스 목록을 보이고, 다른 스키마를 고를 수 없다.
- 실행할 수 있는 데이터 소스는 MySQL과 MariaDB 프로필이다. SQLite 콘솔 같은 다른 데이터 소스는 목록에 없다.
- tSQLt Test, utPLSQL Test, XSLT와 Before launch의 Run External tool, Disconnect Data Source는 자리만 있고 누를 수 없다.
- 파일 목록 줄 끝의 초록 표시는 없다. 없는 파일은 아래쪽 오류로 알린다.
- 콘솔의 batch mode 줄은 없다. 줄의 시각은 초까지다.
- 실행은 Rocketbrain의 활성 연결을 대상 데이터 소스로 바꾼 뒤에 한다.
- + 의 목록은 원본처럼 작은 팝업이지만 높이와 위쪽의 × 단추는 다르다.
- Demo SQLite의 테이블 정보는 아직 Alt+Enter에 쓰이지 않는다(0.300.0 설치본에서 본 차이).

## 시험

- `test/desktop-run-configurations.test.js`: Database 모드의 + 목록, 대상 추가와 Recent, Script text와 Script files, Add New Task 목록, Apply가 넘기는 값. Show this page의 Edit Configuration 창.
- `test/run-configuration-store.test.js`: DataGrip의 Database Script를 읽고 같은 모양으로 다시 쓴다.
- `test/run-configuration-runner.test.js`: Database Script가 Run 창 세션에 줄을 쓰고 끝 코드를 돌려준다. Rocketbrain 안의 일이 세션이 되고 멈춘다.
- `test/sql-run-configurations.test.js`: 데이터 소스 목록, 연결, 문장 줄, 실패한 문장, 닫힌 확인, 없는 대상.
- `test/desktop-workbench.test.js`: 떼어 낸 Run 창 머리 줄의 메뉴, Maven이 없는 프로젝트의 Maven 창.
- `test/run-configuration-runner.test.js`: 프로젝트 폴더의 대문자 드라이브.

## 설치본 결과

CI 49444064871의 설치본을 내려받아 해시를 맞춰 보고 따로 설치했다. 0.300.0을 시험한 프로필과 ps-observe 프로젝트, 시험용 MariaDB 11.4로 눌러 보았다.

- Java 모드로 열면 Maven 창이 없고, 오른쪽 막대에는 Notifications와 Database Explorer만 있다.
- Database 모드에서 Run/Debug Configurations의 + 는 Compound, Database Script, 흐린 tSQLt Test, utPLSQL Test, XSLT를 보인다.
- 새 Database Script는 대상 목록, Execute의 두 단추, SQL 칸, Before launch를 보이고, 아래쪽에 SQL이 없다는 오류가 나온다.
- 대상 + 는 MariaDB 프로필을 보이고, 고른 줄은 이름 뒤에 회색 기울임의 " / rocketbrain_fixture"를 붙인다.
- SQL 칸에 두 문장을 쓰고 Run을 누르면 구성 이름의 Run 탭에 연결, 실행, 문장마다 걸린 시간과 행 수, "2 of 2 statements" 요약이 시각과 함께 나온다. 탭 위에는 Rerun, Stop, More가, 콘솔 왼쪽에는 Up/Down the Stack Trace, Soft-Wrap, Scroll to End, Print, Clear All이 있다.
- 떼어 낸 Run 창의 머리 줄을 오른쪽 클릭하면 Close All, View Mode, Move to, Resize, Remove from Sidebar, Hide, Help 메뉴가 열린다.
- Java 모드에서 새 Application의 Working directory는 대문자 드라이브로 시작한다. Choose Main Class의 검색 칸은 한 줄(30px, 13px 글꼴)이다.

다른 점(다음 버전에서 다룬다)

- Database 모드에서 Run을 누르면 실행은 되지만 Run 창이 열리지 않는다. Run 창은 Java 모드에만 있어서 Java 모드로 바꾼 뒤에야 줄이 보였다. DataGrip은 아래쪽에 Run 창을 연다.
- 실행할 때마다 SQL 칸의 글이 이름 없는 편집기 탭으로 열린다.
- 행이 하나일 때도 "1 rows"라고 쓴다.

Script files 방식, Recent 단추, Remote JVM Debug의 원격 JVM 인수 칸은 설치본에서 누르지 않았다.
