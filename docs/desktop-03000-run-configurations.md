# Desktop 0.300.0 Run/Debug Configurations

Run › Edit Configurations…가 여는 창을 원본처럼 다시 만들었다. 구성의 종류가 늘었고, 구성은 원본과 같은 `.run` 파일에 저장되어 IntelliJ IDEA와 같은 프로젝트를 함께 써도 구성이 그대로 보인다. 0.299.0 설치본에서 찾은 문제와 편집기 탭 줄도 고쳤다.

## 원본 기록

IntelliJ IDEA 2026.3과 DataGrip 2026.3을 숨긴 데스크톱에서 관찰했다. 원본에는 아무것도 저장하지 않았다. 기록은 `orig-idea/pages-0300`과 `orig-dg/pages-0300`에 있다(`notes.txt`, 종류마다 `t-*.json`, Add Run Options마다 `opt-*.json`).

- 창은 왼쪽에 종류별 묶음의 트리, 오른쪽에 고른 구성의 폼이 있다. 트리 위 도구 막대는 Add, Remove, Copy, 폴더로 옮기기, 정렬 순이다. 임시 구성을 고르면 Copy 다음에 Save Configuration이 생긴다.
- + 단추는 "Add New Configuration" 목록을 연다. 새 구성의 이름은 Unnamed이고 그 묶음의 끝에 선다. 다른 묶음은 접힌다.
- Application, Spring Boot, JUnit, Maven, Gradle은 새 폼이다. 이름 없는 입력칸이 있고, Modify options(Alt+M)의 "Add Run Options" 목록으로 칸과 켜고 끄는 칩을 더한다. 목록은 줄을 골라도 열린 채로 있고, 아래쪽에 고른 줄의 설명이 있다.
- JAR Application, Remote JVM Debug, TestNG, Shell Script, npm, Compound는 이전 폼이다. 라벨이 붙은 칸과 Configuration, Code Coverage, Logs 탭, Before launch 목록이 있다.
- Before launch에서 + 를 누르면 "Add New Task" 목록이 열린다. Build가 처음부터 들어 있다.
- 칸이 틀리면 칸에 빨간 테두리가 생기고 아래쪽에 "Run Configuration Error:" 줄이 나온다. 트리의 아이콘에는 빨간 x가 붙는다.
- 묶음을 고르면 오른쪽 가운데에 "Add new run configuration…" 링크가 나온다.
- 폴더로 옮기면 New Folder가 묶음의 처음에 서고, 오른쪽에서 이름을 바꾼다.
- Store as project file의 톱니는 저장할 폴더를 묻는 풍선을 연다.
- Edit configuration templates…는 이름 칸이 없는 같은 폼을 보이는 Run/Debug Configuration Templates 창을 연다.
- Main class의 단추는 Choose Main Class 창을, 칸의 매크로 단추는 Macros 창을 연다. Environment variables의 목록 단추는 사용자 변수와 시스템 변수를 보이는 창을 연다.
- Run 단추 옆 ▾는 Debug와 Run with Coverage를 보인다.

## 바꾼 것

- `src/java/run-configuration-model.js`: 종류마다 가지는 값, 새 구성의 처음 값, 실행을 막는 문제.
- `src/java/run-configuration-xml.js`: `.run/이름.run.xml`과 예전 `.idea/runConfigurations/이름.xml`을 읽고 쓴다. 모르는 항목은 그대로 둔다.
- `src/java/run-configuration-store.js`: 프로젝트 파일과 작업 공간에 둔 구성, 폴더, 템플릿, 순서.
- `src/java/run-macros.js`: `$ProjectFileDir$` 같은 매크로를 실행할 때 값으로 바꾼다.
- `src/java/run-commands.js`, `src/java/run-process.js`: Maven, Gradle, npm, 셸 스크립트, JAR의 명령줄. 이 실행도 Run 창에 콘솔과 끝, 단추를 보인다.
- `src/java/run-configuration-runner.js`: Before launch의 일을 차례로 하고 구성을 실행하거나 디버그한다. Compound는 들어 있는 구성을 함께 띄운다.
- `src/java/run-configurations-vscode.js`, `src/java/run-configuration-dialog-vscode.js`: 창과 확장 사이의 명령.
- `desktop/workbench/rocketbrainRunConfigurations.ts`: 창. 예전 창(`run-configuration-dialog.js`, `run-configuration-templates.js`)은 지웠다.
- Run 메뉴, 실행 위젯의 Edit Configurations…, 실행 위젯 줄의 편집이 모두 이 창을 열고, 고른 구성을 먼저 보인다.
- 구성의 Activate tool window와 Focus tool window가 Run 창을 앞에 둘지와 초점을 줄지를 정한다.

0.299.0 설치본에서 찾은 문제

- 떼어 낸 Run 창에서 탭과 머리 줄을 오른쪽 클릭하면 Run 창의 메뉴가 열린다.
- Alt+Enter 목록 맨 위의 "Rewrite" 제목을 없앴다.
- Qualify With…가 커서 아래에 열린다.
- SQLite 콘솔은 확인 창 없이 바로 실행한다.
- Database에서 Java로 돌아오면 오른쪽에는 Java 모드에서 열어 두었던 창이 돌아온다. 빈 Maven 창이 열리지 않는다.

편집기 탭 줄

- 원본처럼 탭 줄 오른쪽 끝에 ⋮ 하나만 있다. Code OSS의 나누기 단추와 More Actions…, 탭 줄의 Java 실행 아이콘을 뺐다. 실행은 실행 위젯과 거터, 편집기 메뉴에 있다.
- ⋮는 Recent Files, Recent Locations, Go to File…, Close All Tabs, Close Unmodified Tabs, Bookmark Open Tabs…, Configure Editor Tabs…를 연다. Bookmark Open Tabs…는 흐리다.
- JDBC, SQLite, HTTP 콘솔처럼 Rocketbrain이 따로 둔 실행 단추는 ⋮ 앞에 남는다.
- 비교와 병합 편집기는 바뀐 곳으로 가는 화살표와 보기 옵션을 탭 줄에 남긴다. 원본은 이것들을 비교 화면 안의 도구 막대에 둔다.

## 원본과 다른 점

- DataGrip의 Database Script, tSQLt Test, utPLSQL Test 구성은 아직 없다. Database 모드에서도 Add 목록은 IntelliJ IDEA의 것이다.
- Attach to Node.js/Chrome, Cypress, Docker, Groovy, Grunt.js, Gulp.js, HTTP Request, Java Scratch, JavaScript Debug, Kotlin, Kotlin script, Ktor, NW.js, OpenAPI/Swagger Code Generator, XSLT는 목록에 있지만 흐리다.
- Docker는 목록 안에서 펼쳐지는 대신 하위 메뉴로 열린다.
- Before launch의 Run External tool, Run Grunt task, Run gulp task, Compile TypeScript는 흐리다. 이 일들의 원본 창은 열어 보지 않았다.
- "Show console when a message is printed to stdout/stderr"는 저장되지만 아직 콘솔을 앞에 두지 않는다.
- Remote JVM Debug의 Debug 단추에는 ▾가 없다. 원본의 ▾ 목록은 열어 보지 않았다.
- JAR Application의 JRE는 보통 콤보다. Add Run Options의 "Use classpath of module"은 고정이다.
- Maven home은 Automatic(설정의 Maven)을 보인다.
- 폴더를 지우면 안의 구성은 묶음으로 나온다. 원본에서 폴더를 지우는 것은 해 보지 않았다.

## 시험

- `test/desktop-run-configurations.test.js`: 브라우저에서 창을 띄워 트리, 폼, Apply, 임시 구성 저장, Add New Configuration, Add Run Options, Before launch, 틀린 칸, Choose Main Class, 환경 변수, 매크로, 폴더, 템플릿, Run ▾, 이전 폼을 눌러 본다.
- `test/run-configuration-store.test.js`: `.run` 파일 읽고 쓰기, 모르는 항목 남기기, 폴더와 순서, 템플릿.
- `test/run-configuration-runner.test.js`: Before launch의 순서와 실패, 종류마다의 명령줄, Compound, 매크로.
- `test/desktop-workbench.test.js`: 메뉴와 실행 위젯이 고른 구성으로 창을 여는지, 떼어 낸 Run 창의 메뉴, Database에서 돌아온 오른쪽 창, 탭 줄의 ⋮.
- `test/sql-intentions-vscode.test.js`, `test/sqlite-console-binding.test.js`, `test/desktop-extension-profile.test.js`: 고친 문제.

## 설치본 결과

CI 49435201455의 설치본을 내려받아 해시를 맞춰 보고 따로 설치했다. 0.299.0을 시험한 프로필과 ps-observe 프로젝트로 눌러 보았다.

- 편집기 탭 줄 끝에는 ⋮ 하나만 있다. 메뉴는 Recent Files(Ctrl+E), Recent Locations(Ctrl+Shift+E), Go to File…(Ctrl+Shift+N), Close All Tabs, Close Unmodified Tabs, 흐린 Bookmark Open Tabs…, Configure Editor Tabs…다. Recent Files는 Recent Files 목록을, Configure Editor Tabs…는 Settings의 Editor Tabs를 연다.
- Run/Debug Configurations에서 + 는 원본의 26개 종류를 보이고, 동작이 없는 종류는 흐리다. Application을 더하면 Main class 칸이 빨갛게 된다. Choose Main Class에서 App을 고르고 이름을 Lima로 바꾸고 Store as project file을 켜고 Apply를 누르면 `.run/Lima.run.xml`이 원본과 같은 모양으로 생긴다. Run을 누르면 창이 닫히고 Run 창의 Lima 탭에 프로그램 출력과 종료 코드 0이 나온다. 실행 위젯도 Lima를 보인다.
- Edit configuration templates…는 템플릿 창을 열고, Remote JVM Debug 템플릿은 Debugger mode, Transport, Host, Port, 원격 JVM 인수, JDK 9 or later를 보인다.
- Run 창을 View Mode › Window로 떼어 내고 탭을 오른쪽 클릭하면 탭 메뉴(Close Tab부터)가 열린다.
- SQLite 콘솔의 SELECT는 확인 창 없이 실행되고 결과 표가 나온다.
- Alt+Enter 목록 맨 위에 Rewrite 제목이 없다.
- 두 테이블에 있는 열에서 Qualify identifier를 고르면 Qualify With… 목록이 커서 바로 아래에 열린다.
- Database에서 Java로 돌아오면 Java 모드에서 열어 두었던 창이 그대로 돌아온다.

다른 점(다음 버전에서 다룬다)

- 떼어 낸 Run 창의 머리 줄을 오른쪽 클릭하면 Run 창의 메뉴가 아니라 도구 막대 단추의 메뉴(Hide, Move to, Show Tool Window Names)가 열린다.
- Choose Main Class의 검색 칸이 한 줄이 아니라 목록 위를 크게 차지한다. Remote JVM Debug의 원격 JVM 인수 칸도 두 줄이 아니라 한 줄 높이이고 고정폭 글꼴이 아니다. 공통 입력칸의 규칙이 창의 규칙을 덮었다.
- Working directory의 드라이브 문자가 `d:`처럼 소문자로 나온다.
- 원본 IDEA의 같은 프로젝트는 오른쪽 막대에 Maven 단추가 없다. Rocketbrain은 Maven 프로젝트가 아닌데도 Maven 단추를 보이고, 앞서 열어 둔 빈 Maven 창이 Java 모드에 남아 있다.
- Demo SQLite의 테이블 정보는 Alt+Enter에 쓰이지 않는다. `SELECT actor_id FROM actor, film_actor`에서는 Qualify identifier가 없다. 같은 콘솔에 만든 테이블에는 나온다.
