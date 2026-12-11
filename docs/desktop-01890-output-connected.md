# Desktop 0.189.0 Output의 Connected 줄과 시간 나눔

0.189.0은 Database Output의 Output 기록을 원본 DataGrip에 더 맞춘다. 콘솔이 서버에 새로 연결되면 `Connected` 줄을 쓰고, 행을 돌려준 문장은 걸린 시간을 실행과 가져오기로 나눠 쓴다. 0.188.0에서 500행보다 긴 결과 뒤에도 연결이 남게 되었으므로, 스크립트도 그런 결과 뒤에 멈추지 않고 다음 문장을 실행한다.

## 원본 기록

DataGrip 2026.3의 SQLite 콘솔 Output 기록이다(0.186.0 문서에 기록).

- `[2026-12-11 07:48:05:225] Connected`
- `[2026-12-11 07:48:05:237] main> select * from people`
- `[2026-12-11 07:48:05:907] 3 rows retrieved starting from 1 in 670 ms (execution: 6 ms, fetching: 664 ms)`
- `[2026-12-11 10:27:09:392] 500 rows retrieved starting from 1 in 350 ms (execution: 9 ms, fetching: 341 ms)`
- `Connected`는 콘솔이 연결될 때 한 번 쓰이고, 같은 연결로 실행한 다음 문장 앞에는 다시 쓰이지 않는다.

## 바꾼 것

| 부분 | 전 | 0.189.0 |
| --- | --- | --- |
| Connected | 없음 | 클라이언트가 새 서버 연결로 처음 실행한 문장 앞에 `[시각] Connected`. 같은 연결에서는 다시 쓰지 않고, Clear All 뒤에도 같은 연결이면 쓰지 않는다. 다시 연결되면 또 쓴다 |
| 행 결과 시간 | `3 rows retrieved starting from 1 in 670 ms` | `… in 670 ms (execution: 6 ms, fetching: 664 ms)`. 실행은 열 정보가 올 때까지, 가져오기는 그 뒤 행을 다 받을 때까지다 |
| 영향 받은 행, 완료 | 같음 | 같음. 원본처럼 나누지 않는다 |
| 스크립트 | 문장 결과가 쪽 크기를 넘으면 멈췄다 | 연결이 남아 있으면 다음 문장을 실행한다. 연결을 닫은 아주 긴 결과에서는 전처럼 멈춘다 |
| 한 행 결과 | 페이지 막대 `1 rows ▾`, 상태 줄 `1 rows` | `1 row ▾`, `1 row`(0.188.0 설치본에서 찾음) |

## 남은 차이

- `Connected` 시각은 연결이 열린 때가 아니라 그 연결로 처음 실행한 문장의 시작 시각이다. 문장이 끝난 뒤에 그 문장 위에 붙는다.
- 연결만 열고 문장을 실행하지 않으면 `Connected`를 쓰지 않는다.

## 시험

- `test/database-output.test.js`: 행 결과의 `(execution: 6 ms, fetching: 664 ms)`, 영향 받은 행은 나누지 않음, 처음 연결과 새 연결 번호에만 Connected, 닫힌 연결과 다른 클라이언트, Clear All 뒤 같은 연결.
- `test/database-output-follow-editor-ui.test.js`: 실제 웹뷰에서 `Connected`, 문장, 시간을 나눈 결과 줄 순서.
- `test/mysql.test.js`: 행 결과에 실행과 가져오기 시간이 있다.
- `test/sql-script.test.js`: 쪽 크기를 넘은 문장 뒤에도 같은 연결로 다음 문장을 실행한다.
- `test/results.test.js`: 한 행 결과의 `1 row ▾`와 상태 줄 `1 row`.

## 설치본 결과

설치본 0.189.0(확장 0.305.48)을 새 QA 상태(`s32-db`)에서 MySQL 8.4 QA 콘솔로 열고, 문장 두 개를 Ctrl+Enter로 실행했다.

```
[2026-12-11 14:38:58:847] Connected
[2026-12-11 14:38:58:847] rocketbrain_fixture> WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1000) SELECT x, x*2 AS y
[2026-12-11 14:38:58:849] 500 rows retrieved starting from 1 in 1 ms (execution: 1 ms, fetching: 1 ms)
[2026-12-11 14:39:08:043] rocketbrain_fixture> SELECT COUNT(*) AS n FROM qa_people
[2026-12-11 14:39:08:045] 1 row retrieved starting from 1 in 1 ms (execution: 1 ms, fetching: 0 ms)
```

| 확인 | 결과 |
| --- | --- |
| Connected | 첫 문장 앞에 한 번 쓰이고, 같은 연결로 실행한 두 번째 문장 앞에는 쓰이지 않는다 |
| 시간 나눔 | 두 행 결과 모두 `(execution: …, fetching: …)`가 붙는다 |
| 500행보다 긴 결과 뒤 | 다시 연결을 묻지 않고 두 번째 문장을 실행한다 |
| 한 행 결과 | 페이지 막대 `1 row ▾`, 상태 줄 `1 row · 1.2 ms · read only` |
