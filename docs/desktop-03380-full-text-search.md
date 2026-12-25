# Desktop 0.338.0 Full-text Search

Ctrl+Alt+Shift+F, Run ▸ Full-Text Search…, Database Explorer의 Tools ▸ Full-Text Search…가 원본처럼 Full-text Search 창을 연다. 이전에는 MySQL에 연결했을 때만 켜지고, 따로 만든 창에서 찾은 줄을 결과 표에 모아 보여 주었다. 이제 연결된 데이터 소스라면 SQLite, PostgreSQL, SQL Server와 다른 엔진에서도 찾고, 찾은 표는 Find 창에 놓인다. 0.337.0 설치본에서 찾은 New Project 창의 차이 셋도 고쳤다.

## 원본 기록

DataGrip 2026.3 격리본에서 SQLite 파일 둘과 시험용 MariaDB 스키마로 Full-text Search를 열고, 창의 크기와 칸의 자리, 엔진과 열 종류마다 미리 보기에 나오는 문장, Search 뒤의 Find 창, 표를 두 번 눌렀을 때 열리는 표를 적었다. Search는 이 컴퓨터의 SQLite 파일에서만 눌렀다. 읽기만 하는 SELECT였다.

## 바뀐 것

| 자리 | 동작 |
| --- | --- |
| 창 | 825x608 창이다. 왼쪽 나무에는 고른 데이터 소스와 스키마, 표가 있고 소스 줄이 골라져 있다. Database Explorer에서 스키마나 표를 골랐거나 표가 앞에 있으면 그것만 나온다 |
| 오른쪽 위 | 찾는 방식(Contains, Starts with, Ends with, Matches, LIKE pattern), 찾을 글 칸, 켜진 채 꺼져 있는 Match case. 글 칸에는 마지막에 찾은 글이 골라진 채 들어 있다 |
| Search in | Text columns, Only columns with full-text search indexes, Numeric columns, All columns. 처음은 All columns이고 마지막에 고른 것을 기억한다 |
| Show first | 표마다 몇 줄까지 찾을지 정한다. 처음은 10이다 |
| Preview | 접을 수 있는 "Preview (소스 이름)" 아래에 표마다 하나씩 실행될 SELECT가 나오고, 칸을 바꿀 때마다 다시 쓰인다 |
| 문장 | `SELECT t.* FROM 표 t WHERE 조건 OR 조건 … LIMIT n;`. 글은 따옴표만 두 번 써서 그대로 넣는다. 숫자 열은 글이 숫자일 때만 `= 12`로 비교하고, 글자 열은 LIKE로, SQLite의 bool·timestamp·타입 없는 열과 MariaDB의 time 같은 열은 `= '글'`로 비교한다. MariaDB의 point는 `ST_AsText(열) LIKE`다 |
| 전문 색인 | SQLite의 FTS 표는 `열 MATCH '글'`, MySQL과 MariaDB의 FULLTEXT 색인은 `MATCH (열) AGAINST ('글' IN NATURAL LANGUAGE MODE)`로 찾는다 |
| Search | 소스마다 읽기 전용 연결을 따로 열어 문장을 차례로 실행한다. 알림에서 멈출 수 있다 |
| Find 창 | "Occurrences of '글'" 탭에 Targets와 "Usage in Database Schema"가 있고, 그 아래 데이터 소스, 스키마, 찾은 표가 놓인다. 표 뒤에는 찾은 줄 수가 있고 한도에 닿으면 "10+"처럼 나온다. 오른쪽 미리 보기는 표의 정의이고 표 이름이 칠해진다 |
| 표 열기 | Find 창에서 표를 두 번 누르거나 Enter를 누르면, 찾은 조건이 WHERE 칸에 들어간 채 표가 열린다 |
| 못 찾음 | Find 창 아래 안내에 "Occurrences of '글'", "Nothing found in 'Project'", Find Options…가 나온다 |

### New Project와 New Module

- IntelliJ 빌드의 Module name, Content root, Module file location과 Maven·Gradle의 ArtifactId, Spring Boot의 Artifact와 Package name이 Name을 따라 바뀐다. 직접 고친 칸은 그대로 둔다.
- New Module의 JDK 칸이 프로젝트 JDK를 보여 준다. 이전에는 늘 <No SDK>였다.
- 물음표가 칸 뒤가 아니라 칸 이름 바로 뒤에 붙는다. 이름 칸의 너비는 가장 긴 이름에 맞춘다.

## 스스로 정한 것

원본에서 보지 못했거나 Rocketbrain에 맞춰 정한 동작이다.

- 원본은 SQLite와 MariaDB로만 보았다. PostgreSQL, SQL Server, Oracle, ClickHouse처럼 글과 다른 타입을 LIKE로 비교하지 않는 엔진에서는 글자가 아닌 열을 글로 바꾸어 비교한다(`열::text`, `CAST(열 AS NVARCHAR(MAX))`, `TO_CHAR(열)`, `toString(열)`, 그 밖은 `CAST(열 AS VARCHAR(4000))`). 이런 엔진에서 바이너리 열은 찾지 않는다.
- SQL Server는 `SELECT TOP n`, Oracle·Derby·Firebird는 `FETCH FIRST n ROWS ONLY`로 줄 수를 줄인다.
- 원본처럼 글은 LIKE 무늬에 쓴 그대로 들어가서 %와 _는 아무 글자나 뜻한다. MySQL, MariaDB, ClickHouse에서는 문자열 안의 역슬래시를 두 번 써서, LIKE가 받는 무늬에도 쓴 그대로 들어가게 했다. 그래서 `50\%`는 50%를 찾고 역슬래시 하나를 찾으려면 두 번 쓴다. 원본이 역슬래시를 어떻게 넣는지는 보지 못했다.
- Match case는 모든 엔진에서 켜진 채 꺼져 있다. 원본에서 이 상자가 켜지는 엔진은 보지 못했다.
- 전문 색인 범위는 SQLite FTS와 MySQL·MariaDB FULLTEXT만 찾는다. 다른 엔진에서는 그 범위에 찾을 표가 없다.
- MySQL은 연결이 쓰는 데이터베이스만 찾는다. 다른 스키마에서는 Tools의 줄이 꺼진다.
- 나무에는 뷰를 넣지 않았다. 원본의 SQLite 목록에 뷰가 없었다. SQLite의 FTS 표도 원본처럼 나무에는 없지만 소스 전체를 찾을 때는 찾는다. `sqlite_master`는 원본처럼 맨 앞에서 찾는다.
- Find 창 미리 보기의 정의는 SQLite와 MySQL·MariaDB에서 Database Explorer가 보여 주는 정의다. 다른 엔진에서는 열 이름, 타입, not null, primary key로 짧은 정의를 쓴다.
- 찾을 글이 비었거나 줄 수가 1에서 100000을 벗어나면 창이 닫히지 않고 말풍선으로 알린다.
- 실행하지 못한 문장의 표는 찾은 것이 없는 표로 친다.
- Database Explorer에서 고른 것도 앞에 있는 콘솔도 없으면 연결된 데이터 소스 하나를 쓴다. 둘 이상이면 하나를 고르라고 알린다.
- 0.496.0부터 고른 줄이나 앞에 있는 콘솔의 데이터 소스에서만 찾는다. 그 데이터 소스가 연결되지 않았으면 그렇다고 말하고, 연결된 다른 데이터 소스에서 찾지 않는다.
- Find 창의 Settings…와 안내의 Find Options…는 마지막에 찾은 소스로 창을 다시 연다. Rerun은 같은 조건으로 다시 찾는다.
- MySQL에만 있던 이전의 행 찾기 창과 결과 표 모음은 없앴다.

## 원본과 다른 점

- 원본의 미리 보기는 SQL 편집기다. Rocketbrain은 색을 입힌 읽기 전용 글이다.
- Help 단추와 Find Options… 링크를 원본에서 누른 결과는 보지 못했다.
- PostgreSQL과 다른 엔진에서 원본이 쓰는 문장은 보지 못했다.
- 찾은 표의 순서는 소스 안의 표 순서다. 원본은 sqlite_master, big, rel_item 순서로 보였다.
- Explain Plan은 아직 MySQL과 MariaDB에서만 된다.

## 시험

- `test/full-text-search.test.js`: 원본이 보여 준 SQLite와 MariaDB 문장, 다섯 가지 찾는 방식, 숫자와 글자 열, 이름 따옴표, 전문 색인, 다른 엔진의 문장.
- `test/full-text-search-live.test.js`: 시험용 MariaDB 서버에서 글, 숫자, 앞부분, %와 _와 역슬래시, 전문 색인, 줄 수 한도로 찾는 것.
- `test/full-text-search-vscode.test.js`: 창이 여는 값, 고른 표만 나오는 나무, 미리 보기, Search가 Find 창에 넘기는 것, 표 열기의 WHERE, 못 찾음 안내, 빈 글.
- `test/desktop-full-text-search.test.js`: 브라우저에서 창의 크기와 칸, 미리 보기가 따라 바뀌는 것, 접기, Search와 Escape, 잘못된 값의 말풍선.
- `test/desktop-find-window.test.js`: Find 창의 데이터 소스, 스키마, 표 줄과 두 번 누르기, Rerun.
- `test/desktop-project-wizard.test.js`, `test/new-module-vscode.test.js`: 이름을 따라가는 칸, 이름 뒤의 물음표, New Module의 프로젝트 JDK.

## 설치본 결과

설치한 0.338.0(커밋 202c08ca)에서 시험용 프로젝트와 second.sqlite로 확인했다.

- Database Explorer에서 second.sqlite를 고르고 Ctrl+Alt+Shift+F를 누르니 Full-text Search 창이 열렸다. 나무에는 second.sqlite, main, sqlite_master와 표 여덟 개가 있었고 소스 줄이 골라져 있었다. 처음 미리 보기는 `LIKE '%%'`였다.
- 글 칸에 12를 넣으니 미리 보기가 곧바로 바뀌었다. 정수 열은 `= 12`, 글자 열은 `LIKE '%12%'`였다.
- Search를 누르니 아래 Find 창에 "Occurrences of '12'" 탭이 생기고 Targets, Usage in Database Schema, second.sqlite, main 아래 sqlite_master (1)와 big (10+)가 나왔다. 오른쪽에는 표의 정의가 표 이름을 골라 둔 채 나왔다.
- big을 두 번 누르니 표가 `WHERE n = 12 OR label LIKE '%12%'`를 걸어 열렸다.
- Find 창의 Settings 단추는 마지막 글 12가 골라진 창을 다시 열었다. 없는 글을 넣고 Enter를 누르니 Find 창 아래에 "Occurrences of 'zqx'", "Nothing found in 'Project'", Find Options…가 나왔다.
- 표 big의 오른쪽 메뉴 Tools ▸ Full-Text Search…는 big 하나만 나무에 둔 창을 열었다.
- New Project에서 이름을 zebra로 바꾸니 Advanced Settings의 Module name, Content root, Module file location이 따라 바뀌었다. Maven의 GroupId와 ArtifactId는 물음표가 이름 바로 뒤에 붙었고 ArtifactId도 zebra가 되었다. New Module의 JDK 칸은 Project JDK 20이었다.
- 주 메뉴의 켜진 행은 Java 416개(꺼짐 110), Database 248개(꺼짐 71)다. Test History 아래의 실행 다섯 줄을 한 행으로 세면 841행 가운데 660행, 78.5%다. 새로 켜진 행은 Database 화면의 Full-Text Search…다.

누르지 않은 것: Find 창의 Find Options… 링크와 ? 단추, New Project의 Create.

설치본에서 찾은 다른 점은 다음 판에서 고친다.

- 데이터 소스 줄의 오른쪽 메뉴 Tools ▸ Full-Text Search…가 꺼져 있었다. 스키마와 표 줄에서는 켜져 있었다.
- 시험용 MariaDB 소스는 이번 실행에서 연결이 끝나지 않았다. 연결 명령이 화면 없이 기다리기만 했고, 저장된 비밀번호를 읽는 단계로 보인다. 이 판이 바꾸지 않은 코드라서 MariaDB에서 찾는 것은 시험용 서버의 자동 시험으로만 확인했다.
