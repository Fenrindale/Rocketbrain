# Desktop 0.360.0 편집기에서 Modify Table…과 Modify Column…

## 원본 기록

DataGrip 2026.3에서 데이터베이스 콘솔에 내 문장을 넣고 확인했다.

- 커서를 표 이름에 두고 Ctrl+F6을 누르면 "Modify" 창(800x800)이 열린다. Database Explorer의 Modify Table…과 같은 창이고 오른쪽에 그 표의 탭이 골라져 있다.
- 커서를 열 이름에 두고 Refactor This 목록의 Modify Column…(Ctrl+F6)을 고르면 같은 "Modify" 창이 열리고 오른쪽에 그 열의 탭이 골라져 있다. Name, Data Type, Not Null 같은 칸이 보인다.
- 키워드 위나 CTE 이름 위에서 Ctrl+F6을 누르면 창이 열리지 않고 눈에 띄는 것도 없었다.
- 창은 매번 Cancel로 닫았다. OK는 누르지 않았다.
- Inline을 할 수 없는 자리(CTE의 별칭 위, 키워드 위)에서 Ctrl+Alt+N을 누르면 Git의 "Create New Branch" 창이 열린다. Inline이 꺼져 있으면 같은 키의 다음 동작으로 넘어가는 것이다. 창은 Cancel로 닫았다.

## 바뀐 것

- SQL 편집기에서 커서가 연결된 MySQL·MariaDB 카탈로그의 표 이름에 있으면 Ctrl+F6이 그 표의 Modify 창을 연다. 열 이름에 있으면 같은 창이 그 열을 고른 채 열린다. 창은 Database Explorer의 Modify Table…과 같다.
- Refactor This 목록의 Modify Table…과 Modify Column…이 켜지고, 고르면 Ctrl+F6과 같이 동작한다.
- 루틴 시그니처 안에서는 Ctrl+F6이 지금처럼 Change Signature…를 연다.
- SQL 편집기에서 Inline을 할 수 없는 자리의 Ctrl+Alt+N은 프로젝트가 Git 저장소일 때 New Branch 창을 연다. 0.359.0 설치본에서는 Inline을 할 수 없다고 알렸다.

## 원본과 다른 점과 내가 정한 것

- 이 창은 연결된 MySQL·MariaDB 카탈로그의 표와 열에서만 열린다. SQLite 콘솔에서는 편집기가 카탈로그의 표를 알아보지 못하므로 열리지 않는다. 원본은 SQLite 콘솔에서도 열린다.
- 표 이름이 카탈로그의 뷰이면 Database Explorer의 뷰 행처럼 뷰 창을 연다. 원본에서 뷰는 보지 않았다.
- 읽기 전용 데이터 소스에서는 창을 열지 않고 "The selected data source is read only."라고 알린다. Database Explorer의 Modify와 같다.
- 키워드 위의 Ctrl+F6은 지금처럼 Change Signature를 할 수 없는 까닭을 알린다. 원본은 아무것도 보이지 않는다.
- Git 저장소가 아닌 프로젝트에서 Inline을 할 수 없는 자리의 Ctrl+Alt+N은 아무것도 하지 않는다. 원본의 이 경우는 보지 않았다.

## 시험

- `test/sql-refactor-this.test.js`: 열에서 Refactor This 목록의 Modify Column…이 켜지고 고르면 그 표와 열로 창을 연다. Ctrl+F6이 표와 열에서 창을 열고, 그 밖에서는 까닭을 알린다.
- `test/sql-inline.test.js`: Ctrl+Alt+N이 Inline을 할 수 있을 때만 Inline이고, 그 밖에서는 Git 저장소의 New Branch다.
- `test/tree-objects.test.js`: 연결된 데이터 소스에서 표와 열의 Modify 창, 뷰의 창, 읽기 전용과 연결 없음.

## 설치본 결과

설치한 0.360.0(커밋 18feeb0e)에서 시험용 MariaDB(MariaDB 11.4 QA)를 연결하고, 시험용 프로젝트에 내 시험 파일 sql/modify-check.sql("select name from departments;")을 만들어 확인했다.

- 열 이름 name에서 Refactor This 목록에 Rename…, Modify Column…(Ctrl+F6), 꺼진 Extract Routine..., Move File…, Copy File…이 보였다. Modify Column…을 고르니 "Modify" 창이 departments 표로 열리고 왼쪽 목록과 오른쪽 탭에서 name 열이 골라져 있었다.
- 표 이름 departments에서 Ctrl+F6을 누르니 같은 창이 표가 골라진 채(Name departments, Engine InnoDB) 열렸다. 열 이름에서 Ctrl+F6은 name 열이 골라진 채 열렸다. 창은 Cancel이나 Escape로 닫았고 OK는 누르지 않았다.
- 차이: 키워드 select 위에서 Ctrl+F6을 누르면 "Use a DELIMITER block for the stored routine source."라는 Change Signature의 알림이 보였다. 원본은 아무것도 보이지 않는다.
- Git 저장소인 내 시험 프로젝트(_local/qa-0360/gitcheck)에서 "with w as (select 1 as id) select x.id from w x;"의 CTE 별칭 x에 커서를 두고 Ctrl+Alt+N을 누르니 "Create New Branch" 창이 Branch Name "trunk", 켜진 Checkout branch, 꺼진 Overwrite existing branch, Create, Cancel로 열렸다. Escape로 닫았고 브랜치는 생기지 않았다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다. 걸음은 MariaDB를 연결하지 않은 채로 했다.
