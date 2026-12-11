# Desktop 0.186.0 Output 창 도구 막대와 기록 줄

0.186.0은 Database Output의 Output 창을 원본 DataGrip처럼 바꾸고, 0.185.0 설치본에서 찾은 페이지 막대의 포커스와 팝업 문제를 고친다. 위쪽에 Tx, Cancel Running Statements, Restore Default Layout이 있고, 기록 오른쪽 끝에 Soft-Wrap, Scroll to End, Print…, Clear All이 세로로 있다. 기록은 원본처럼 `[시각] 스키마> SQL`과 `[시각] 3 rows retrieved starting from 1 in 670 ms` 줄로 쓴다.

## 원본 기록

DataGrip 2026.3의 SQLite 콘솔에서 Output 탭을 누르고 UI 트리와 화면으로 기록했다.

- 위 왼쪽 가로 도구 막대: Tx: Auto, Cancel Running Statements(실행 중이 아니면 비활성), Restore Default Layout.
- 오른쪽 세로 도구 막대: Soft-Wrap, Scroll to End, Print…, Clear All.
- 기록 줄은 고정폭 글꼴이다. `[2026-12-11 07:48:05:225] Connected`, `[2026-12-11 07:48:05:237] main> select * from people`, `[2026-12-11 07:48:05:907] 3 rows retrieved starting from 1 in 670 ms (execution: 6 ms, fetching: 664 ms)`, 수를 세는 문장은 `completed in 5 ms`.
- Tx: Auto를 누르면 Transaction Mode 머리글, ✓Auto, Manual, 그 아래 `Changes submitted to the database are auto-committed` 문구가 있는 팝업이 열린다.
- Restore Default Layout을 누르면 도구 막대 맨 앞에 안쪽 레이아웃의 `Output` 탭 이름이 나타난다.
- 빈 Output 창은 아무 문장 없이 비어 있다.

## 바꾼 것

| 항목 | 0.185.0 | 0.186.0 |
| --- | --- | --- |
| 위 도구 막대 | `Clear Output` 글자 단추 하나 | Tx, Cancel Running Statements, Restore Default Layout |
| 오른쪽 도구 막대 | 없음 | 세로로 Soft-Wrap, Scroll to End, Print…(비활성), Clear All |
| 기록 줄 | 데이터 소스와 세션 이름 줄, SQL, `1 row returned · result limited · 2 ms` | `[2026-12-11 10:27:09:042] fixture> SELECT …`와 `[2026-12-11 10:27:09:392] 500 rows retrieved starting from 1 in 350 ms`. 바뀐 행은 `1 row affected in 5 ms`, 행이 없는 문장은 `completed in 5 ms` |
| 시각 표시 | 기본 꺼짐, 로캘 형식 | 원본처럼 기본 켜짐, `[YYYY-MM-DD HH:MM:SS:mmm]`. 설정 Show timestamp for query output으로 끈다 |
| Tx | 없음 | 고른 클라이언트 콘솔의 Transaction Mode 팝업(Auto, Manual, 설명 문구). 고르면 콘솔에 포커스를 옮기지 않고 그 콘솔의 트랜잭션 모드를 바꾼다 |
| Cancel Running Statements | 없음 | 고른 클라이언트의 문장이 실행 중일 때 켜지고 누르면 취소한다 |
| Soft-Wrap | 늘 줄 바꿈 | 기본은 줄을 바꾸지 않고 가로로 스크롤한다. 누르면 줄을 바꾼다 |
| Scroll to End | 없음 | 마지막 줄이 보이면 켜짐. 누르면 끝으로 가고, 켜진 상태에서 누르면 한 줄 위로 간다 |
| 빈 기록 | `Run SQL to see its execution output here.` | 원본처럼 빈 창 |
| Last Page, First Page 뒤 포커스 | 비활성이 된 단추에서 문서 본문으로 빠짐 | 표 칸으로 돌아감 |
| 같은 결과의 갱신 | 열린 팝업이 닫힘(막대를 옮긴 직후 ⋮ 팝업이 바로 닫힘) | 도구 막대, 페이지 막대, Output 창 단추의 팝업은 열린 채로 남음 |

## 남은 차이

- Print…는 비활성이다. Code OSS 웹뷰에서는 인쇄 대화창을 열 수 없다.
- `Connected` 줄과 `(execution: 6 ms, fetching: 664 ms)` 나눔은 없다. 실행과 가져오기 시간을 따로 재지 않는다.
- Restore Default Layout은 Soft-Wrap을 끄고 끝으로 스크롤한다. Rocketbrain의 Output 창에는 옮길 수 있는 안쪽 레이아웃이 없어 원본의 안쪽 `Output` 탭 이름은 나타나지 않는다.
- SQL 줄에 구문 색이 없다.
- 스키마를 모르는 결과는 스키마 대신 데이터 소스 이름을 프롬프트에 쓴다.

## 시험

- `test/results.test.js`: 시각이 붙은 문장 줄과 결과 줄, 위 도구 막대와 오른쪽 세로 도구 막대의 단추 순서와 위치, Soft-Wrap 켜고 끄기, Restore Default Layout, Clear All 뒤 빈 기록.
- `test/database-output.test.js`: `rows retrieved starting from`, `row affected`, `completed` 문장, 쪽을 넘긴 결과의 시작 행, 콘솔 스키마. Output 창 Tx가 콘솔을 포커스 없이 활성으로 만들고 콘솔 트랜잭션 명령으로 모드를 바꾸는 것.
- `test/results.test.js` 페이지 막대: Last Page 뒤 포커스가 표에 있는 것, 같은 결과의 갱신 뒤에도 Page Size 팝업이 열려 있는 것.
- `test/database-output-follow-editor-ui.test.js`: 시각 설정을 켜고 끌 때의 줄, 빈 콘솔의 빈 기록.

## 설치본 결과

설치본 0.186.0(확장 0.305.45)을 새 QA 상태(`s28-db`)에서 MySQL 8.4 QA 콘솔로 열고, 460px Database Output의 Output 창을 실제 CDP 마우스로 눌렀다.

| 확인 | 결과 |
| --- | --- |
| 배치 | 위 줄(30px)에 Tx, Cancel Running Statements(비활성), Restore Default Layout. 기록 오른쪽 36px 폭에 Soft-Wrap, Scroll to End, Print…(비활성), Clear All이 세로로 |
| 기록 줄 | Consolas 글꼴, 줄 바꿈 없음. `[2026-12-11 12:19:59:119] rocketbrain_fixture> SELECT p.id, …`와 `[2026-12-11 12:19:59:124] 4 rows retrieved starting from 1 in 3 ms` |
| Soft-Wrap, Restore Default Layout | Soft-Wrap이 켜지면 줄을 바꾸고, Restore Default Layout이 다시 끈다 |
| Tx | Transaction Mode, `Auto ✓`, Manual, `Changes submitted to the database are auto-committed`. Manual을 고르면 단추가 `Tx: Manual`, 콘솔 도구 막대가 `Tx Manual`이 되고, Auto로 돌아온다 |
| Scroll to End | 쿼리 열 개를 실행해 기록이 넘치면 켜져 있고, 누르면 한 줄 위로 가며 꺼지고, 다시 누르면 끝으로 가며 켜진다 |
| Clear All | 기록이 비고 Clear All이 비활성이 된다 |

설치본에서 찾은 것:

- Clear All을 누르면 단추가 비활성이 되면서 포커스가 문서 본문으로 빠진다.
- Output 탭이 골라져도 제목 줄에서 골라진 표시가 거의 보이지 않는다. 원본은 골라진 탭에 채운 배경이 있다.
- 0.185.0에서 본 WITH RECURSIVE 문제의 원인을 찾았다. 하위 쿼리가 있는 문장은 캐럿이 문장 끝에 있어도 `Choose the SQL statement to execute.` 확인 창을 띄웠고, 이 창은 숨은 데스크톱의 네이티브 창이라 QA 화면에 보이지 않았다. 원본은 캐럿이 하위 쿼리 안에 있을 때만 묻는다. 0.187.0에서 고친다.
