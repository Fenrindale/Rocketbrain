# Desktop 0.423.0: Set Color on the rows below a data source

DataGrip 모드 Database Explorer에서 스키마, 테이블, 뷰처럼 데이터 소스 밑에 있는 줄의 Set Color가 켜진다. 고른 색은 그 줄과 그 밑의 줄에 칠해지고, Auto를 고르면 위 줄의 색을 다시 따른다. 데이터 소스 줄과 그 밑 줄의 Apply to Children은 밑에 있는 줄의 색을 모두 Auto로 돌린다.

## 원본에서 본 것

DataGrip 2026.3의 격리 프로젝트 grid-observe에서 2026-12-20에 observe.sqlite > main > tables > people로 눌러 보았다. 끝나고 main을 Auto로 돌려놓았다.

- 스키마 main의 Set Color: Auto (Current), No Color, Blue, Teal, Green, Yellow, Orange, Red, Purple, Gray, Custom, Share through VCS, Apply to Children, Settings…. 구분선 자리는 0.313.0 때 기록한 메뉴(rocketbrainDatabaseTreeMenu.ts)를 따른다.
- main에 Teal을 주자 main과 그 밑의 tables, big, people, sqlite_master 줄이 모두 청록 띠를 얻었다. 같은 데이터 소스의 Server Objects, Query Files는 그대로였다.
- people의 Set Color는 Auto (Current)로 시작했다. Orange를 주자 people만 주황이 되고 나머지는 청록으로 남았다.
- 그 뒤 main의 Set Color는 Auto, No Color, Blue, Teal (Current) 순으로 읽혔다. main에서 Apply to Children을 누르자 people이 청록으로 돌아갔고, people의 Set Color는 다시 Auto (Current)였다.
- 이전 기록(2026-12-20, observe.sqlite에 Blue): 데이터 소스의 Apply to Children도 밑에 있는 스키마의 색을 지웠다. 체크 표시는 없다.

## 바뀐 것

- src/db/data-source-colors.js: 데이터 소스 밑 줄의 색을 프로젝트별로 둔다. 색마다 그 줄 위에 있는 줄들의 id를 함께 두어서, Apply to Children이 어느 줄 밑의 색인지 가린다. 줄은 2000개까지다.
- src/db/connection-profiles-vscode.js: Set Color, Custom이 데이터 소스 밑 줄에서도 움직인다. Auto는 그 줄의 색을 지운다. 새 명령 `rocketbrain.connections.applyColorToChildren`이 데이터 소스나 그 밑 줄 밑의 색을 지운다.
- desktop/workbench/rocketbrainFileColors.ts: 줄은 자기에서 위로 올라가며 처음 만나는 색(자기 색이 있는 줄, 아니면 데이터 소스)을 칠한다. No Color를 고른 줄과 그 밑은 띠가 없다.
- desktop/workbench/rocketbrainTitlebar.ts, rocketbrainTitlebarMenu.ts: 메뉴를 연 줄의 색에 (Current)를 붙인다. 자기 색이 없으면 Auto (Current)다.
- desktop/workbench/rocketbrainDatabaseTreeMenu.ts: 스키마, 테이블, 뷰, 루틴과 그 안의 줄에서 Auto, No Color부터 Gray까지, Custom, Apply to Children, Settings…를 켠다.
- desktop/workbench/rocketbrainDatabaseDialogs.ts: Set Custom Hue가 데이터 소스 밑 줄에도 색을 준다.

## 원본과 다른 점과 내가 정한 것

- 원본은 main에 색을 주자 main에 붙은 intent.sql의 Files 줄과 편집기 탭도 청록이 되었다. 우리는 붙은 파일의 줄과 탭을 아직 칠하지 않는다.
- Share through VCS는 계속 꺼 둔다. 색은 우리 작업 공간 상태에만 남는다.
- 데이터 소스 폴더 줄의 Apply to Children은 원본에서 켜져 있지만 누른 모습을 보지 않아서 꺼 둔다.
- 줄은 트리가 주는 id로 가린다. 이름이 바뀐 줄은 색을 잃는다. 원본에서 이름을 바꾼 줄의 색은 보지 않았다.

## 시험

- test/desktop-data-source-colors.test.js: 줄 색 저장소(Auto, No Color, Apply to Children), 줄과 그 밑 줄의 띠, 스키마 줄 메뉴의 명령과 (Current), 확장의 Set Color, Custom, Apply to Children. 데이터 소스 메뉴의 Apply to Children이 켜진 것도 본다.

## 설치본 결과

Windows 설치본 0.423.0(커밋 5e1e6be0)을 프로필 s160으로 띄워 DataGrip 모드 Database Explorer의 스키마와 테이블 줄에서 Set Color를 확인했다.

- DataGrip 모드(qa-0403/dg): Database Explorer에서 local.sqlite ▸ main의 Set Color가 원본과 같은 줄로 열렸다(Auto (Current), No Color, Blue, Teal, Green, Yellow, Orange, Red, Purple, Gray, Custom, 꺼진 Share through VCS, Apply to Children, Settings…).
- main에 Teal을 주자 main, tables, lamp, sqlite_master 줄이 청록 띠를 얻었다. 같은 데이터 소스의 Server Objects와 Query Files는 그대로였다.
- lamp의 Set Color는 Auto (Current)로 시작했다. Orange를 주자 lamp만 주황이 되고 나머지는 청록으로 남았다.
- 그 뒤 main의 Set Color에는 Teal (Current)가 보였다. main에서 Apply to Children을 누르자 lamp가 청록으로 돌아갔고, lamp의 Set Color는 다시 Auto (Current)였다. 끝으로 main을 Auto로 돌려 띠가 모두 사라졌다.
- 주 메뉴 세기는 IntelliJ IDEA 423/103, DataGrip 256/63이다(합계 675). 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 37개, DataGrip 26개로 그대로다.
- 주 메뉴의 켜진 행은 Java 423개(꺼짐 103), Database 256개(꺼짐 63)다. 두 모드를 합친 켜진 행은 675개로, 원본 메뉴 행 841개의 80.3%다.
