# Desktop 0.350.0 Run Current File of a SQL file

DataGrip 모드에서 SQL 파일의 Run Current File이 원본처럼 그 파일 이름의 임시 Database Script 실행 구성을 만든다. 실행할 데이터 소스가 없으면 먼저 "Edit Configuration" 창을 연다. 편집기, 탭, Files 창 행에서도 이 동작을 쓸 수 있다. 0.349.0 설치본에서 찾은 줄 번호 메뉴의 줄 선택도 고쳤다.

## 원본 기록

- DataGrip 2026.3 격리본의 Files 창에서 notes.sql 행 메뉴에 "Run 'notes.sql'" [Ctrl+Shift+F10]이 있었다. notes.sql은 데이터 소스가 붙지 않은 파일이고, 값만 고르는 SELECT 두 줄이다(`_local/qa-0349/observed.md`).
- 누르니 "Edit Configuration" 창이 떴다(`orig-dg/pages-0338/rn1.png`).
  - Name 칸에 notes.sql이 선택된 채로 있었다.
  - Target data source / schema 목록은 비어 있었다.
  - Execute는 Script files가 골라져 있고, 그 목록에 notes.sql 한 줄이 있었다.
  - 아래쪽에 오류 줄 "Error:"와 대상 데이터 소스가 없다는 말이 있었다.
  - 단추는 Run, Cancel, Apply였다.
- Cancel로 닫았고, 아무것도 실행하지 않았다.
- IntelliJ IDEA 2026.3에서 줄 번호를 오른쪽 클릭해 메뉴를 열고 닫아도 캐럿은 61:38에 그대로였고 선택도 생기지 않았다(`orig-idea/pages-0340/br0.png`, `br3.png`).

## 바뀐 것

- SQL 파일의 Run Current File(주 메뉴, 편집기, 탭, Files 행, Ctrl+Shift+F10)은 그 파일 이름의 임시 Database Script 구성을 만든다. Script files에는 그 파일 하나가 들어간다.
  - 같은 파일을 다시 실행하면 같은 임시 구성을 쓴다.
  - 데이터 소스가 없으면 그 구성을 "Edit Configuration" 창(Run, Cancel, Apply)으로 연다. 오류 줄은 데이터 소스를 고르라고 말한다.
  - 창에서 데이터 소스를 고르고 실행하거나 Apply하면 그 선택이 남는다. 다음 Run Current File은 창 없이 바로 실행한다.
  - 실행 위젯에서 고른 구성도 이 임시 구성으로 바뀐다.
- 탭과 Files 행에서는 그 행의 파일을 실행한다. 다른 편집기가 열려 있어도 마찬가지다. Files 창의 Ctrl+Shift+F10은 고른 행의 파일을 실행하고, 폴더 행에서는 아무것도 하지 않는다.
- SQL이 아닌 파일에서는 아무것도 하지 않는다. 주 메뉴와 편집기 행은 SQL 편집기가 아니거나 콘솔이면 꺼진다. 탭 행은 SQL 파일 탭에서만 켜진다.
- 줄 번호 메뉴는 캐럿과 선택을 그대로 둔다. Code OSS는 메뉴를 열기 전에 누른 줄을 선택해, 0.349.0 설치본에서 오른쪽 클릭 한 번에 그 줄이 선택됐다. 그 선택을 하는 Code OSS 부분을 빌드에서 뺀다(`desktop/editor-line-number-menu.cjs`).
- 이전처럼 그 파일을 쓰는 저장된 SQL 실행 구성이 있으면 그것을 실행한다. 파일이 아닌 편집기(Untitled)의 SQL은 이전처럼 데이터 소스를 묻고 실행한다.

## 원본과 다른 점과 내가 정한 것

- 원본은 이 행의 이름을 "Run 'notes.sql'"로 보인다. Rocketbrain은 Run Current File로 둔다.
- 오류 줄의 문장은 Rocketbrain 말로 쓴다.
- 데이터 소스가 붙은 파일(원본의 intent.sql처럼 이름 옆에 데이터 소스가 보이는 파일)은 원본에서 누르지 않았다. 그 파일이 UPDATE를 담고 있어서다. Rocketbrain에는 일반 SQL 파일에 데이터 소스를 붙이는 기능이 아직 없어, 모든 SQL 파일이 데이터 소스 없이 시작한다.
- 원본의 콘솔 탭 메뉴에는 이 행이 없다. Rocketbrain의 탭 메뉴는 콘솔 탭에도 같은 행을 보이고, 콘솔에서는 실행하지 않는다는 오류를 낸다.
- 임시 구성은 다른 임시 구성처럼 최근 다섯 개까지 남는다.

## 시험

- `test/sql-run-configurations.test.js`: 파일이 임시 구성이 되어 창을 연다. 데이터 소스를 고른 뒤에는 바로 실행된다. 탭 URI, Files 행, Files 키 인자에서 그 파일을 실행하고, 폴더와 SQL이 아닌 파일은 건너뛴다.
- `test/run-configuration-store.test.js`: 같은 파일은 한 구성으로 남고, 창에서 고른 데이터 소스를 지킨다.
- `test/desktop-workbench.test.js`: 편집기, 탭, Files 행이 이 동작을 부르고, 켜지는 조건이 맞다.
- `test/desktop-keyboard-defaults.test.js`: 편집기와 Files 창의 Ctrl+Shift+F10.
- `test/editor-line-number-menu.test.js`: 줄 번호 메뉴의 줄 선택 부분만 빠지고, 고정한 원본 파일이 달라지면 빌드가 멈춘다.

## 설치본 결과

설치본 확인 전.
