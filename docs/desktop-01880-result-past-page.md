# Desktop 0.188.0 한 쪽보다 긴 결과, Count Rows, Output 창 마무리

0.188.0은 500행보다 긴 쿼리 결과를 받은 뒤에도 콘솔 연결과 트랜잭션을 그대로 둔다. 전에는 501번째 행이 오면 연결을 닫아, 다음 Ctrl+Enter가 다시 연결을 묻는 창에 걸렸다. 확인 창은 운영체제 창 대신 원본처럼 앱 창 안에 그린다. 0.186.0 설치본에서 찾은 Output 창의 두 가지도 고친다.

## 원본 기록

DataGrip 2026.3의 SQLite 콘솔에서 1,200행을 돌려주는 `WITH RECURSIVE … SELECT x, x*2 AS y FROM c`를 실행해 기록했다.

- 결과 표에는 500행이 오고, 떠 있는 페이지 막대는 `1-500 ▾`, `of 501+`이다.
- `of 501+`(Count Rows)를 누르면 수를 세어 `of 1,200`이 된다.
- 같은 콘솔에서 바로 다음 문장을 실행해도 연결을 다시 묻지 않는다. Output에 `500 rows retrieved starting from 1 in 350 ms` 다음 줄로 이어서 `completed in 5 ms`가 찍혔다.
- Output 제목 줄에서 골라진 탭(Output이나 Result 2)은 채운 배경과 테두리로 표시된다.
- 확인 창(Confirm Exit 등)은 운영체제 메시지 상자가 아니라 IDE 창 안에 그린 대화 상자다.

## 바꾼 것

| 부분 | 전 | 0.188.0 |
| --- | --- | --- |
| 500행보다 긴 결과 | 501번째 행에서 연결을 닫고 다음 실행 때 다시 연결해야 했다 | 쪽 크기만큼 보여 주고 나머지 행은 읽어서 버린다. 연결과 트랜잭션이 그대로라 다음 문장을 바로 실행한다 |
| 아주 긴 결과 | 같음 | 쪽 뒤로 100,000행이 넘게 남으면 전처럼 연결을 닫는다 |
| Count Rows | 항상 비활성 | 남은 행을 다 읽은 결과면 활성. 누르면 `of 501+`가 `of 1,200`처럼 전체 수가 된다 |
| Clear All 뒤 포커스 | 문서 본문으로 빠졌다 | Output 창에 남는다 |
| 제목 줄의 골라진 탭 | 스타일 우선순위 때문에 표시가 덮였다 | Output이나 결과 탭이 골라지면 채운 배경과 테두리가 보인다 |
| 확인 창 | 운영체제 메시지 상자(`window.dialogStyle` 기본값 native) | 앱 창 안의 대화 상자(기본값 custom). 사용자가 설정을 바꾸면 그 값을 따른다 |

## 남은 차이

- Next Page로 500번째 행 뒤를 볼 수 없다. 원본은 다음 쪽을 서버에서 가져온다.
- Count Rows는 서버에서 다시 세지 않고, 받으면서 센 수를 보여 준다. 연결을 닫은 아주 긴 결과에서는 비활성이다.
- 스크립트 실행은 문장 결과가 쪽 크기를 넘으면 전처럼 거기서 멈춘다.

## 시험

- `test/mysql.test.js`: 쪽 크기를 넘는 결과 뒤에도 같은 연결로 다음 문장을 실행하고 트랜잭션이 남는다. 버린 행까지 센 `totalRowCount`. 100,000행이 넘게 남으면 연결을 닫고 다시 연결을 요구한다.
- `test/desktop-workbench.test.js`: 워크벤치가 `window.dialogStyle` 기본값을 custom으로 등록한다.
- `test/results.test.js`: `totalRowCount`가 있는 결과에서 Count Rows가 활성이고 누르면 `of 1,200`이 된다. 없는 결과에서는 비활성이다. Clear All 뒤 포커스가 Output 창에 있다. Output이 보일 때 Output 탭만, 결과가 보일 때 결과 탭만 채움과 테두리가 있다.

## 설치본 결과

설치본 0.188.0(확장 0.305.47)을 새 QA 상태(`s31-db`)에서 MySQL 8.4 QA 콘솔로 열고 실제 CDP 마우스와 키로 확인했다.

| 확인 | 결과 |
| --- | --- |
| 1,000행 결과 | `WITH RECURSIVE … x<1000 … FROM c`를 실행하면 500행과 `1-500 ▾`, `of 501+`(활성)가 보이고 `limit reached, more rows available`이 뜬다 |
| Count Rows | `of 501+`를 누르면 `of 1,000`이 된다 |
| 다음 문장 | 이어서 `SELECT COUNT(*) AS n FROM qa_people`를 Ctrl+Enter로 실행하면 다시 연결을 묻지 않고 바로 실행된다. Output에 `1 row retrieved starting from 1`이 이어진다 |
| 확인 창 | Reconnect 확인 창이 앱 창 가운데에 그린 대화 상자(Start New Session, Cancel)로 뜨고, Escape로 닫힌다 |
| 골라진 탭 | Output이 보일 때 Output 탭에 채운 배경과 테두리가 보인다 |
| Clear All | 기록이 비고 포커스가 Output 창(`Database execution output`)에 남는다 |

설치본에서 찾은 것:

- 한 행 결과의 페이지 막대가 `1 rows ▾`로 나온다. 단수 표기를 원본과 맞춰야 한다.
