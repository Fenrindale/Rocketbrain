# Desktop 0.316.0 Local History와 SQL 스크립트 실행

파일이 바뀔 때마다 앞의 내용을 이 PC에 남기고, IntelliJ IDEA의 Local History 창으로 보고 되돌린다. Database Explorer의 Run SQL Script…는 데이터를 바꾸는 스크립트도 처음부터 끝까지 실행한다.

## 원본 기록

IntelliJ IDEA 2026.3의 시험용 프로젝트에서 봤다. 기록은 `_local/qa-0316/observed.md`에, 그림은 `orig-idea/pages-0316/`에 있다. 원본에서 되돌리기, 패치 만들기, 라벨 붙이기는 하지 않았다. 그래서 되돌리기 전에 묻는 말과 끝난 뒤의 화면은 보지 못했다.

- Show History…는 대화 상자가 아니라 따로 뜨는 창(1200×792)이다. 왼쪽에 검색 칸, 되돌리기, 패치, 보기 단추와 목록이, 오른쪽에 차이를 보이는 편집기가 있다.
- 폴더와 프로젝트의 창은 목록 아래에 그때 바뀐 파일의 트리가 있다. 검색 칸은 파일 이름으로 찾는다.
- Show History for Selection…은 고른 줄만 비교한다. Put Label…은 이름 하나를 묻는 작은 창이다.
- Run SQL Script…는 파일을 고르는 창까지만 봤다. 실행 화면은 앞서 기록한 Database Script의 Run 창을 따랐다.

## 바꾼 것

### Local History

- File ▸ Local History, 편집기, 탭, Project와 Files의 오른쪽 클릭 메뉴에 Show History…, Show Project History…, Show History for Selection…, Put Label…이 있다.
- 목록은 새것이 위다. 파일 이름으로 된 만들기, 고치기, 지우기, 이름 바꾸기와 Git 작업, 밖에서 바뀐 것, 라벨, 빌드 시작이 들어간다.
- 여러 줄을 고르면 가장 오래된 것부터 가장 새것까지의 변화를 보인다. 오른쪽이 지금 파일이면 그 자리에서 고칠 수 있다.
- Revert Selected and Later Changes와 파일 하나의 Revert Selection은 그때의 내용으로 되돌린다. 되돌리기도 기록에 남아서 다시 되돌릴 수 있다.
- Create Patch…는 앞서 만든 Patch File Settings 창을 쓴다.
- 기록은 앱의 작업 공간 저장소에 남고 밖으로 나가지 않는다.
- Code OSS의 자체 파일 기록은 껐다. 두 벌을 남기지 않기 위해서다.

### SQL 스크립트 실행

- Run SQL Script…가 MySQL, MariaDB, SQLite, JDBC 소스의 스키마와 폴더에서 켜져 있다. 프로젝트 밖의 파일도 되고 여러 파일을 차례로 실행한다.
- Run 창에 탭 하나가 열리고, 연결, 파일, 문장, 걸린 시간과 바뀐 행의 수가 줄마다 나온다. 탭에서 멈추거나 다시 실행한다.
- 스크립트마다 세션을 하나 새로 열고 자동 커밋으로 시작한다. 콘솔의 트랜잭션과 섞이지 않는다.
- 덤프 파일을 읽는다. `DELIMITER`, 트리거와 프로시저, `/*!50003 … */` 안의 문장, 1MB가 넘는 `insert`가 된다. 파일은 256MB까지다.
- Run ▸ Run SQL Script…, 파일의 오른쪽 클릭 메뉴, Shift+F10, Database Script 구성이 모두 같은 실행기를 쓴다. 소스가 여러 개면 고르게 한다.

### 첫 설치본에서 찾아 고친 것

첫 빌드(`b91ff240`)는 공개하지 않았다. 설치해서 눌러 보니 다음이 틀렸고, 고쳐서 다시 빌드했다.

- Local History 창이 하나도 열리지 않았다. 비교 편집기가 쓰는 서비스가 창 밖에서는 없었다.
- 창의 단추가 아이콘 대신 네모로 나왔다.
- File 메뉴의 Show History for Selection…이 늘 꺼져 있었다.
- 새로 만든 파일의 첫 줄 위에 빈 빨간 줄이 하나 있었다. 지운 파일은 아직 있는 것처럼 비교했다.
- 창을 닫아도 그 창의 문서가 열린 채로 남았다.
- Project와 Files의 트리가 Git이나 빌드, 다른 프로그램이 만들고 지운 파일을 따라가지 않았다. 앞선 버전에도 있던 문제다.
- Build Project가 프로젝트가 하나뿐인데도 고르라고 물었고, Maven의 위치를 정하지 않으면 아무 일도 하지 않았다. 이제 묻지 않고 IntelliJ IDEA처럼 직접 컴파일한다. Gradle 프로젝트는 Gradle에 맡긴다.

원본에서 보지 못해 스스로 정한 것은 다음과 같다.

- 되돌리기 전에 바뀔 파일의 수를 말하고 묻는다.
- 스크립트의 문장이 실패하면 거기서 멈춘다. 앞에서 끝난 문장은 남는다.
- 문장이 1,000개를 넘으면 그 뒤로는 1,000개마다 한 줄만 쓴다.

## 원본과 다른 점

- Local History의 기록은 활동이 있던 날로 5일치를 남긴다. 2MB보다 큰 파일과 바이너리 파일의 내용은 남기지 않는다.
- 리팩터링의 이름이 목록에 나오지 않는다. 이름 바꾸기는 바뀐 파일마다 한 줄이다.
- 폴더의 창에서 Module로 묶기, Show Diff in a New Tab은 꺼져 있다.
- 비교 설정에서 Align Changes, Split changes, Characters, 공백과 빈 줄·import 무시는 꺼져 있다.
- 선택한 줄의 기록에서는 오른쪽을 고칠 수 없다.
- 여러 줄을 고르고 패치를 만들면 고른 범위 전체의 차이가 하나로 들어간다.
- 창의 제목 줄은 Windows의 것이다.
- 스크립트 안의 `:이름` 같은 매개변수는 묻지 않고 그대로 보낸다. 값을 넣어 실행하는 것은 콘솔에서 한다.

## 시험

- `test/local-history-store.test.js`, `test/local-history-vscode.test.js`, `test/line-diff.test.js`: 실제 폴더에서 파일을 바꾸고 기록, 되돌리기, 패치, 정리를 확인했다.
- `test/desktop-local-history.test.js`: 파일과 프로젝트의 창, Put Label을 실제 브라우저에서 눌렀다.
- `test/script-run.test.js`: 실제 SQLite 파일에서 스크립트 실행, 실패, 멈추기, 문장 3,503개.
- `test/script-run-live.integration.test.js`: 시험용 MariaDB 11.4에서 트리거, 프로시저와 1MB가 넘는 `insert`가 있는 덤프.
- `test/follow-disk.test.js`, `test/java-workbench.test.js`: 트리가 디스크를 따라가는 것, 묻지 않는 빌드.
- `test/sql-run-configurations.test.js`, `test/tree-objects.test.js`: 메뉴와 단축키에서 실행기까지.

## 설치본 결과

고친 빌드(커밋 48d67837)를 설치해 다음을 눌러 봤다.

- File > Local History의 Show History…와 Show History for Selection…이 창을 연다. 기록 목록, 양쪽 비교, 아이콘이 나온다. 선택한 줄의 창에는 고른 두 줄만 보인다.
- 프로젝트 밖의 프로그램으로 파일을 만들고 지우면 Project 트리에 나타났다가 사라진다.
- Build Project는 묻지 않고 컴파일하고, 오류가 있는 파일이 있으면 Problems 창과 알림으로 말한다. 기록에는 "Build started"가 남는다.
- MariaDB 11.4의 스키마에서 Run SQL Script…로 문장 4개(테이블 만들기, 행 넣기 둘, 조회)를 실행했다. Run 창에 문장마다 결과가 적힌다.

다음은 첫 설치본에 같은 고침을 넣은 사본에서 눌렀고, 고친 빌드에서 다시 누르지는 않았다.

- 파일, 폴더, 프로젝트의 기록, Revert, 파일로 만드는 패치, Put Label…
- 실패한 문장에서 멈추기, Stop 단추, SQLite의 트리거가 있는 스크립트, 편집기의 SQL 파일에서 Shift+F10
- 주 메뉴의 켜진 행: Java 336개(꺼짐 184), Database 230개(꺼짐 89). 트리의 메뉴는 이 수에 들어 있지 않다.

누르지 않은 것

- Files 창의 오른쪽 클릭 메뉴에 있는 Local History
- Run/Debug Configurations에 저장한 Database Script
- Git에 관한 기록. 시험용 프로젝트에 Git이 없다.

전체 시험 5,671개 가운데 5,173개가 통과했고 494개는 조건이 맞지 않아 건너뛰었다. 나머지 4개는 컴퓨터가 바쁜 동안 시간 제한에 걸렸고, 따로 돌리니 모두 통과했다.
