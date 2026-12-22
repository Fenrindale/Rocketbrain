# Desktop 0.472.0: Database Explorer 다음의 File ▸ New

Database 모드에서 Database Explorer에 마지막으로 포커스가 있었으면, 주 메뉴 File ▸ New는 그 나무에서 고른 줄에 맞는 줄을 보인다. 편집기에 마지막으로 포커스가 있었으면 0.470.0처럼 캐럿 자리의 줄을 보인다.

## 원본에서 본 것

DataGrip 2026.3, 2026-12-22, 프로젝트 grid-observe. Database Explorer의 줄을 눌러 고르고 주 메뉴 File ▸ New를 열어 읽기만 하고 Escape로 닫았다. 아무것도 만들지 않았다. 아래 줄은 Query File… 다음부터 Data Source 앞까지다.

- second.sqlite(데이터 소스): Virtual View. 맨 앞 Project…, SQL File, New Scratch File 다음에 Query Console, Query File…이 있고, 뒤쪽 DDL Data Source 다음에 Folder(꺼짐), Driver가 있다.
- main(스키마), tables 폴더, virtual tables 폴더: Table, View, Virtual View.
- 표 `crate`, 그 columns 폴더, 열 `id`, keys 폴더, 키 `key #1 (id)`: Column, Index, Table, View, Virtual Column, Virtual Foreign Key, Virtual View.
- views 폴더: View, Table, Virtual View. 뷰 `ab_view`: View, Table, Virtual Column, Virtual Foreign Key, Virtual View.
- fixture.maria의 스키마 `rocketbrain_fixture`와 그 tables 폴더: Table, View, Sequence, Schema, User, Role, Virtual View.
- 그 아래 표 `aa_child`와 그 columns 폴더: Column, Unique Key, Foreign Key, Index, Check, Trigger, Table, View, Sequence, Schema, User, Role, Virtual Column, Virtual Foreign Key, Virtual View.
- 데이터 소스 폴더 `rbq`: Project…, SQL File, New Scratch File 다음에 바로 Data Source 줄들이 오고, Query Console과 Query File…은 없다. DDL Data Source 다음에 Folder(켜짐), Driver.
- Server Objects, Query Files: Query Console, Query File…만 있고 그 뒤 객체 줄은 없다.
- 나무에 포커스가 있으면 File, Directory, Markdown File 줄이 없다.
- 같은 자리에서 Edit ▸ Generate…는 XML Tag…, Implement Methods…, Generate Table Of Contents(모두 꺼짐)였다. 편집기에서와 같다.

## 바뀐 것

- desktop/workbench/rocketbrainTitlebar.ts: Database 모드에서 Database Explorer에 포커스가 가면 마지막 자리(`rocketbrain.lastPlace`)를 `databases`로 적는다.
- src/database-workbench.js: 고른 줄이 데이터 소스 폴더인지, 데이터 소스인지, 그 아래 줄인지를 `rocketbrain.databaseTreeRow`로 알린다.
- desktop/workbench/rocketbrainTitlebarMenu.ts: File ▸ New의 Query Console, Query File…, 객체 줄을 편집기 다음과 나무 다음으로 나눴다. 나무 다음의 객체 줄은 나무의 오른쪽 클릭 메뉴 New와 같은 차례와 명령을 쓴다(그 줄의 종류가 맨 앞에 온다). Folder 줄 둘(데이터 소스 폴더에서 켜짐, 데이터 소스에서 꺼짐)을 더했다. File, Directory, Markdown File, Data Source in Path는 나무 다음에 숨는다.

## 원본과 다른 점과 내가 정한 것

- 원본에서 보지 않은 줄(인덱스·검사·트리거 줄과 그 폴더, 루틴, 다른 엔진)은 나무의 오른쪽 클릭 메뉴 New와 같게 했다. 그 메뉴는 원본에서 기록한 것이다.
- Virtual Column, Virtual Foreign Key, Virtual View, Sequence, User, Role은 전처럼 꺼져 있다.
- 읽기 전용 줄과 MySQL·MariaDB·SQLite가 아닌 엔진의 줄에서는 만드는 줄이 꺼진다. 나무 메뉴와 같다.
- Java 모드에서는 Database Explorer를 마지막 자리로 적지 않는다. IntelliJ IDEA에서는 보지 않았다.

## 시험

- test/desktop-new-from-explorer.test.js: 나무의 자리마다 File ▸ New에 보이는 줄과 켜짐, 그 줄의 종류가 맨 앞에 오는 것, 읽기 전용과 다른 엔진에서 꺼지는 것, 편집기 다음에는 나무의 줄이 없는 것.

## 설치본 결과

설치본 확인 전.
