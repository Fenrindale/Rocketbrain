# Desktop 0.348.0 Rename of a data source

Database Explorer에서 데이터 소스 행의 Rename…과 Shift+F6이 동작한다. 원본처럼 작은 창이 새 이름을 묻고, 확인하면 이름만 바꿔 저장한다.

## 원본 기록

- DataGrip 2026.3 격리본에서 second.sqlite 행의 오른쪽 클릭 메뉴에 Deactivate 다음, Move 앞에 Rename… [Shift+F6]이 있다(`_local/qa-0348/observed.md`).
- 그 행을 누르니 제목이 "Rename"인 모달 창이 열렸다. 왼쪽에 물음표 아이콘, 그 옆에 데이터 소스 이름을 넣은 한 줄의 물음, 그 아래 지금 이름이 든 입력 칸이 있고, 아래에 OK와 Cancel이 있다. 이름 전체가 골라져 있고 포커스는 입력 칸에 있었다(`_local/qa-0165-claude/orig-dg/pages-0338/d7.png`).
- 입력 칸을 비워도 OK는 눌리는 모양 그대로였다(`d8.png`).
- 원본 창은 Escape로만 닫았다. OK는 누르지 않았으므로 원본에서 이름이 바뀐 뒤의 모습과 빈 이름의 OK는 보지 않았다.

## 바뀐 것

- 데이터 소스 행(SQLite, MySQL·MariaDB, JDBC 계열 모두)의 Rename…이 켜졌다. 누르면 "Rename" 창이 물음표 아이콘, "Rename data source '<이름>' to:", 이름이 모두 골라진 입력 칸, OK, Cancel로 열린다.
- Database Explorer에서 데이터 소스 행에 포커스가 있을 때 Shift+F6이 같은 창을 연다. 그 아래 표나 열 행의 Shift+F6은 지금처럼 그 개체의 Rename을 연다.
- OK를 누르면 Data Sources and Drivers 창의 Name 칸을 바꾸고 OK를 누른 것과 같은 길로 저장한다. 연결은 하지 않는다.
- 저장이 실패하면 그 까닭을 오류 알림으로 보이고 이름은 그대로 둔다.

## 원본과 다른 점과 내가 정한 것

- 창 안의 물음은 Rocketbrain 말로 "Rename data source '<이름>' to:"라고 했다.
- 창 제목은 다른 Rocketbrain 물음 창처럼 창 안의 굵은 줄로 보인다.
- 빈 이름으로 OK를 누르면 원본이 무엇을 하는지는 보지 않았다. Rocketbrain은 OK를 누를 수 있게 두고, 저장 검사가 빈 이름을 받지 않으면 그 오류를 보인다. 앞뒤 빈칸은 지운다.
- 이름이 그대로면 아무것도 저장하지 않는다.
- Rocketbrain의 Data Sources and Drivers 창 OK는 MySQL·MariaDB, PostgreSQL, SQL Server, Oracle, ClickHouse 소스를 저장한 뒤 연결까지 한다. Rename…은 이름만 바꾸는 동작이라 연결하지 않게 했다. 원본에서 Rename… 뒤에 연결이 일어나는지는 보지 않았다.
- 같은 메뉴의 Move ▸ Up/Down/To Top Level/To Folder…, Set Color의 행들은 아직 꺼져 있다.

## 시험

- `test/desktop-project-dialogs.test.js`: 이름을 받는 물음 창의 너비, 아이콘, 물음, 단추, 전체 선택, 빈 칸에서도 눌리는 OK, Enter와 Escape의 답.
- `test/provider-apply-connect.test.js`: 연결하지 말라는 OK가 이름을 바꿔 저장하고 연결은 하지 않는다.
- `test/desktop-workbench.test.js`: 데이터 소스 행의 Rename…이 이 동작을 부른다.
- `test/desktop-keyboard-defaults.test.js`: Shift+F6이 데이터 소스 행에서만 이 동작으로 가고, 안쪽 행은 개체의 Rename으로 간다.

## 설치본 결과

설치한 0.348.0(커밋 e2552074)에서 시험용 프로젝트의 Database 모드로 확인했다.

- second.sqlite 행 메뉴의 Rename…(Shift+F6)이 켜져 있었다. 누르니 물음표 아이콘, "Rename" 굵은 줄, "Rename data source 'second.sqlite' to:" 문장, 이름이 모두 선택된 칸, OK와 Cancel이 있는 작은 창이 떴다.
- 이름을 racks로 바꾸고 OK를 누르니 창이 닫히고 Database Explorer 행이 racks로 바뀌었다. 연결 상태는 바뀌지 않았다.
- racks 행에서 Shift+F6을 누르니 같은 창이 'racks'로 열렸다. Escape로 닫으니 이름이 그대로였다. 다시 열어 second.sqlite를 넣고 Enter를 누르니 원래 이름으로 돌아왔다.
- 표 행(aa_child)의 Shift+F6과 메뉴 Rename…은 이전처럼 표 이름 바꾸기 창("Rename table 'aa_child' and its usages to:")을 열었다. Escape로 닫았다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다. 이번 행은 데이터 소스 행 메뉴에 있어 주 메뉴 수는 그대로다.
