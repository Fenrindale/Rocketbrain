# PostgreSQL 데이터 소스 창 배치 대조 (2026-12-03)

원본 DataGrip 2026.3 화면은 [PostgreSQL 빠른 진입 관찰](datagrip-postgresql-data-source-dialog-observation-20261203.md)의 `research/captures/datagrip-main-tab-20261203/attempt-dialog-printwindow-escape/postgresql-data-source-dialog.png`(SHA-256 `0901f9a6a32c7a58f0df2d23ec47e5f17a8f45168e95de89d21aad56291f6b2d`)이다. 설치본 Rocketbrain Desktop 0.37.0·확장 0.191.0 화면은 `research/captures/postgresql-dialog-installed/postgresql-dialog-C62ESp/postgresql-general.png`(SHA-256 `c78fcb5b4eed10c49ca7aa2197e63d473c83e03dfc8932742e4b8c53af624516`)이다.

원본은 빈 Home의 **PostgreSQL 빠른 행 → Tab·Enter**로 열었다. Rocketbrain은 **Database Mode → 중앙 New Data Source → PostgreSQL**을 클릭해 열었다. 원본 대화창은 996×757로 따로 촬영했고 Rocketbrain은 1200×800 전체 화면 안의 대화창이다. 따라서 동일 진입·창 크기·입력으로 완료한 쌍 관문이 아니며, 아래는 보이는 배치와 기본 상태의 대조다. 둘 다 서버 연결이나 Test Connection은 실행하지 않았다.

| 위치·항목 | 원본 DataGrip | Rocketbrain 설치본 0.37.0 |
| --- | --- | --- |
| 왼쪽 구조 | 맨 왼쪽 세로 아이콘 레일, 그 옆 Data Sources 제목·뒤로/앞으로·추가/제거 등 도구, `Project Data Sources` 목록, 아래 `Problems` 영역 | 아이콘 레일이 없고 왼쪽 위에 `Data Sources`·`Drivers` 탭 및 `+`·복제·`−` 버튼이 모여 있음. Problems 패널은 오른쪽 본문에 구현되어 있지만 빈 상태에서는 숨겨져 있음 |
| 오른쪽 상단 | Name 입력 `postgres@localhost`가 가로 헤더에 있고 오른쪽에 Color, Add comment가 있음 | `New PostgreSQL` 제목 아래 General 탭 본문 첫 줄에 Name `New PostgreSQL`이 있음; Color·Add comment가 보이지 않음 |
| 탭 행 | General·Options·SSH/SSL·Schemas·Advanced, 오른쪽 `Save as Template` | 다섯 탭 이름은 같지만 `Save as Template` 진입이 보이지 않음 |
| 드라이버·연결 방식 | General 맨 위에 PostgreSQL **Driver 선택**과 `default`/`URL only` **Connection type** 선택 | General에 드라이버 선택과 연결 방식 선택이 보이지 않음 |
| 입력 배치 | 왼쪽 라벨·오른쪽 입력의 세로 행이며 Host와 Port가 한 행에 놓임. Authentication은 `User & Password` 선택 메뉴 | Name/Host, Port/User, Password/Database를 두 열로 배열. Authentication 선택 메뉴가 보이지 않음 |
| 기본값·비밀번호 보관 | Host `localhost`, Port `5432`, Database `postgres`, User 빈칸, Password `<hidden>`, Save `Forever` 선택 | Host `127.0.0.1`, Port `5432`, Database `postgres`, User 빈칸, Password 빈칸, `Save password` 값 `Never` |
| URL·하단 | 계산된 `jdbc:postgresql://localhost:5432/postgres`와 `Overrides settings above` 안내가 보임. `Test Connection`은 왼쪽 아래, 오른쪽 버튼 순서는 **OK·Cancel·Apply** | 계산 URL과 안내가 General 화면에 보이지 않음. 버튼은 오른쪽 아래에 **Test Connection·Cancel·Apply·OK** 순서 |

원본은 대화창 제목 표시줄 `Close`를 Craft UI 접근성 입력으로 눌러 빈 Home으로 돌아온 것을 확인했다. Rocketbrain은 `Cancel` 버튼으로 미적용 초안을 폐기하고 다시 열어 해당 초안이 없음을 설치본 시험에서 확인했다. **서로 다른 종료 입력**이므로 취소 동작의 동등성을 검증한 쌍으로 계산하지 않는다. 원본의 `Cancel`·`OK`·`Apply` 버튼, Driver 다운로드, URL only, 다른 탭 내부 동작은 이번에 누르지 않았다.

다음 구현 우선순위는 (1) 원본의 빠른 PostgreSQL 진입에서 공급자가 선택된 같은 창 열기, (2) 왼쪽 레일·목록·Problems와 상단 Name/Color/Comment/Template 위치 맞추기, (3) Driver·Connection type·Authentication·URL과 비밀번호 보관 모델 추가, (4) 하단 Test/OK/Cancel/Apply 위치와 취소·저장 결과를 같은 입력 조건에서 검증하기다.
