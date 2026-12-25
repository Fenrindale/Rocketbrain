# Desktop 0.492.0: Database Explorer의 줄에서 바로 쓰는 단축키

Database Explorer에서 데이터 소스, 스키마, 테이블, 컬럼을 고른 채로 DataGrip의 단축키를 쓸 수 있다. SQL 편집기의 정의 보기(Ctrl+Shift+I)와 Select In(Alt+F1)도 DataGrip과 같은 창으로 바꿨다.

## 원본에서 본 것

DataGrip 2026.3의 Database Explorer에서 줄을 고르고 키를 눌러 봤다(2026-12-23). 뜬 창은 읽고 Escape나 Cancel로 닫았다.

- Ctrl+Alt+Enter: 줄 아래에 번호가 붙은 목록이 나온다. New ▸, Refresh, Jump to Query Console…, View Options ▸가 기본이고, 데이터 소스에는 Properties와 Deactivate, 테이블에는 Edit Data와 Go to DDL이 더 있다. 데이터 소스 폴더에는 New와 View Options만 켜져 있다.
- Ctrl+Alt+Shift+T "Refactor This": 창 가운데에 나온다. 데이터 소스 폴더, 데이터 소스, 테이블에는 Rename… 하나, 스키마와 객체 폴더에는 "Nothing here"가 나온다.
- Alt+F1 "Select In": 줄 11개. 테이블에서는 File Structure, Database Explorer, Navigation Bar만 고를 수 있다. File Structure는 DDL을 열고 Structure로 간다. 폴더에서는 아무 일도 없다.
- Ctrl+Shift+I와 Space: 600×400 창에 그 객체를 만드는 문장이 나온다. 컬럼은 `alter table … add …`이고, 스키마는 "-- No source text available", 데이터 소스는 빈 창이다. 객체 폴더에서는 아무 일도 없다.
- Ctrl+Enter: 테이블과 컬럼은 데이터 편집기를 열고 초점은 트리에 둔다. 스키마는 콘솔을 열고 콘솔로 간다.
- Shift+Enter: 그 데이터 소스를 고른 Data Sources and Drivers 창. Shift+F4: 새 창.
- Ctrl+Alt+Shift+F7: Find Usages 창.
- F11, Ctrl+F11, Ctrl+Shift+숫자: 데이터 소스, 스키마, 테이블, 컬럼에 북마크를 단다. Bookmarks 창에는 이름과 자리(`main.big [observe.sqlite]`)가 나온다. 여기서 Enter를 누르면 테이블과 컬럼은 데이터 편집기, 스키마와 데이터 소스는 콘솔이 열린다. Shift+F11 목록에는 나오지 않는다.
- Ctrl+Shift+F4: Database Explorer를 감춘다.
- SQL 콘솔의 Ctrl+Shift+I: 테이블이나 컬럼 이름 아래에 같은 정의 창이 나온다. Alt+F1: 같은 Select In 목록. 데이터 소스가 없는 SQL 파일에서는 Database Explorer가 꺼져 있다.

## 바뀐 것

- src/db/tree-keys-vscode.js: 줄에서 부르는 명령. src/db/select-in.js: 트리와 편집기가 함께 쓰는 Select In 목록.
- src/db/definition-popup-vscode.js와 desktop/workbench/rocketbrainDefinitionPopup.ts: 문장을 보이는 정의 창. F4는 그 객체의 DDL로 간다.
- src/db/sql-quick-definition-vscode.js: SQL 편집기의 Ctrl+Shift+I. 앞서는 VS Code의 줄 사이 창이 열렸다.
- src/db/row-bookmark.js와 src/bookmarks-vscode.js: 데이터베이스 줄의 북마크. 이름으로 기억하므로 트리를 펼치지 않아도 열린다.
- desktop/workbench/rocketbrainTreeKeys.ts와 rocketbrainMenuCommands.ts: 줄 종류에 따른 빠른 작업 목록.
- 단축키는 desktop/keyboard-defaults.cjs에 있다.
- src/java/cache-invalidation.js: Windows가 색인 폴더를 잠깐 잡고 있으면 조금 뒤에 다시 옮긴다. 테스트를 돌리다가 한 번 실패해서 찾았다.

## 정한 것

- 문장 안에서 만든 이름(별칭, CTE)의 정의 창에는 그 이름이 나온 자리를 보인다. 원본에서는 눌러 보지 않았다.
- 프로시저와 함수의 북마크를 열면 데이터 소스를 트리에서 고른다. 원본에서는 눌러 보지 않았다.
- 편집기의 Select In에 있던 Query Consoles 줄은 원본에 없어서 뺐다.

## 남은 것

- 스키마와 데이터 소스에서 누른 Ctrl+Alt+F7과 Ctrl+Alt+Shift+F7. 원본은 사용처를 찾는 창을 연다.
- 스키마의 Go to DDL, Compare Schema Structure With…, Ask AIR은 꺼져 있다. Web Browser도 고를 수 없다. 원본의 편집기에서는 고를 수 있었다.
- Ctrl+Alt+F12: 원본은 DDL 파일을 탐색기에서 보이는 목록을 연다. Rocketbrain에는 그 파일이 없다.

## 설치본 결과

0.492.0 설치본을 받아 설치하고 눌러 봤다(2026-12-23).

- second.sqlite와 MariaDB의 데이터 소스, 스키마, 테이블, 컬럼, 폴더 줄에서 단축키를 눌렀다. Ctrl+Alt+Enter 목록은 줄 종류에 맞게 나왔고, 폴더에는 줄 수가 적은 목록이 나왔다.
- 테이블에서 Ctrl+Shift+I와 Space를 누르면 만드는 문장이 나왔다. 스키마는 "-- No source text available", 데이터 소스는 빈 창, 객체 폴더는 아무 일도 없었다.
- Ctrl+Alt+Shift+T는 창 가운데에 Rename… 또는 "Nothing here"를 보였다. Alt+F1은 줄 11개를 보였고 폴더에서는 열리지 않았다.
- 테이블과 컬럼에서 Ctrl+Enter를 누르면 데이터 편집기가 열리고 초점은 트리에 남았다. Shift+Enter는 그 데이터 소스를 고른 Data Sources and Drivers 창, Shift+F4는 새 창, Ctrl+Alt+Shift+F7은 Find Usages 창을 열었다.
- 테이블, 스키마, 데이터 소스, 컬럼에 북마크를 달고 뗐다. Bookmarks 창에서 컬럼 북마크를 열면 그 컬럼을 고른 데이터 편집기가, 스키마 북마크를 열면 콘솔이 열렸다.
- SQLite 콘솔의 Ctrl+Shift+I는 테이블의 문장을, 프로젝트 SQL 파일의 별칭에서는 별칭이 나온 자리를 보였다. Alt+F1은 콘솔과 파일에서 같은 목록을 열었다.
- 컬럼의 정의 창은 열리지 않았다. SQLite에서는 "code is no longer in the file. Refresh Database Explorer."가, MariaDB에서는 "Choose an object type supported by the connected database version."이 나왔다. 테스트가 컬럼의 문장을 대역으로만 만들어서 놓쳤다. 0.493.0에서 고친다.
- MariaDB 콘솔에서 테이블에 Ctrl+Shift+I를 누르면 URI 오류가 나왔다. 데이터 소스 이름이 비어 있을 때 생긴다. 0.493.0에서 고친다.
- 연결하지 않은 MariaDB 데이터 소스는 화살표나 두 번 클릭으로 연결되지 않았다. 그 뒤에 원본을 보니 테이블이나 정의를 열 때 스스로 연결한다. 0.496.0에서는 연결하라고 말하고, 스스로 연결하는 일은 그 뒤의 버전에서 한다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 253개(꺼짐 68)다. 두 모드를 합친 켜진 행은 674개로, 원본 메뉴 행 841개의 80.1%다.
