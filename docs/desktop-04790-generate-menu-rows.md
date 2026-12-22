# Desktop 0.479.0: Edit ▸ Generate…의 SQL 줄

Database 모드 주 메뉴 Edit ▸ Generate… 하위 메뉴는 원본 DataGrip처럼 맨 위에 그 파일의 SQL 방언이 만들 수 있는 객체 줄을 둔다. 줄은 Alt+Insert의 Generate 목록이 나오는 캐럿 자리에서만 보이고, 고르면 그 문장이 캐럿 자리에 칸과 함께 써진다. 0.478.0까지는 꺼진 세 줄(XML Tag…, Implement Methods…, Generate Table Of Contents)만 있었다.

## 원본에서 본 것

DataGrip 2026.3, 2026-12-22. 글을 넣고 캐럿을 둔 뒤 File 메뉴에서 Edit ▸ Generate…를 열어 줄만 읽었다. 줄은 누르지 않았고 Escape로 닫았으며, 글과 캐럿은 원래대로 돌려놓았다.

| 편집기, 글과 캐럿 | 하위 메뉴의 줄 |
| --- | --- |
| console_17 [second.sqlite], `select id, label from crate;` 뒤의 빈 줄 | Table, Index, Trigger, View, Virtual Table, 그 다음 꺼진 세 줄 |
| 같은 콘솔, 빈 줄 하나뿐인 글 | 위와 같다 |
| 같은 콘솔, `select` 안 | 꺼진 세 줄만 |
| notes.sql(MySQL 방언, 데이터 소스 없음), 글 끝 | Function, Procedure, Table, Trigger, View, Schema, User, Role, Event, 그 다음 꺼진 세 줄 |

cte.sql(Generic SQL)은 캐럿이 문장 안에 있을 때의 기록만 있고, 그때는 꺼진 세 줄만 있었다. 구분선은 읽지 못했다.

## 바뀐 것

- src/db/desktop-db-keymap-vscode.js: SQL 편집기에서 캐럿이 움직이면 그 자리의 Generate 줄을 문맥 키 `rocketbrain.sql.generateRows`(`|table|index|…|`)로 알린다. `rocketbrain.database.generateRow`는 이름을 받은 줄의 문장을 캐럿 자리에 쓴다.
- desktop/workbench/rocketbrainTitlebarMenu.ts: DataGrip 주 메뉴 Edit ▸ Generate… 맨 위에 방언 줄을 두고, 키에 있는 줄만 보인다.

## 원본과 다른 점과 내가 정한 것

- 줄을 누른 결과는 원본 메뉴에서 보지 않았다. Alt+Insert 목록에서 같은 줄을 골랐을 때와 같은 문장을 쓴다(docs/desktop-04740-sql-generate.md).
- Generic SQL과 MySQL이 아닌 방언의 줄은 이 메뉴에서 보지 않았다. Alt+Insert 목록의 줄을 그대로 쓴다.
- 캐럿이 여러 개면 줄을 보이지 않는다. 원본에서는 보지 않았다.
- 방언 줄과 꺼진 줄 사이에 구분선을 두지 않는다.

## 시험

- test/desktop-db-keymap.test.js: 캐럿 자리마다 키의 값과 메뉴에 보이는 줄의 차례(SQLite, MySQL, Generic SQL), 문장 안에서는 줄이 없는 것, 줄을 골랐을 때 써지는 문장.
- test/desktop-workbench.test.js: 실제로 조립된 Edit ▸ Generate… 메뉴의 줄 차례와 조건, 줄이 제 이름을 명령에 넘기는 것.

## 설치본 결과

설치본 확인 전.
