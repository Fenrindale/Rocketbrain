# Desktop 0.197.0 Files 기본 폭

0.197.0에서는 DataGrip 모드 기본 레이아웃의 Files 도구 창 폭을 원본처럼 창 폭의 4분의 1로 맞췄다. 전에는 Database Explorer와 같은 3분의 1이었다.

## 원본 기록

DataGrip 2026.3(1400×992 창)의 기본 레이아웃에서 관찰 에이전트로 도구 창 경계를 읽었다.

| 부분 | 원본 |
| --- | --- |
| Database Explorer | 12,40 456×590. 도구 창 막대를 뺀 폭(1376)의 33% |
| 편집기 | 468,40 574×590 |
| Files | 1042,40 346×590. 도구 창 막대를 뺀 폭의 25% |
| Database Output | 12,630 1376×324 |

## 바꾼 것

| 부분 | 0.196.0 | 0.197.0 |
| --- | --- | --- |
| 기본 레이아웃의 Files 폭 | 창 폭의 3분의 1. 1400px 창에서 459px, 편집기 462px | 창 폭의 4분의 1(240~700px). 1400px 창에서 350px, 편집기가 그만큼 넓어진다 |
| 기본 레이아웃 판단 | Files 폭을 Database Explorer 기본 폭과 비교 | 처음 잰 Files 기본 폭을 따로 저장하고 그것과 비교 |

이미 기본 레이아웃을 쓰던 창은 Files 폭을 그대로 둔다. 기본 레이아웃으로 되돌리면(Shift+F12) 새 폭이 된다.

## 시험

- `test/desktop-workbench.test.js`: 1366px 창의 DataGrip 기본 레이아웃에서 Database Explorer가 455px, Files가 342px이다. 기본 레이아웃으로 되돌려도 같고, 같은 폭으로 다시 시작하면 기본 레이아웃으로 남는다.

## 설치본 결과

빌드 48764863569(커밋 ce3c96c9)의 설치본을 새 상태로 띄워 DataGrip 모드로 바꿨다. setup SHA-256은 `ad78f3c7efb0fc11421f0d8a9e5ba36450e59a010923ff8dee555929ddb44308`이다.

| 확인 | 결과 |
| --- | --- |
| 처음 레이아웃 (창 1400px) | Database Explorer 4,42 463×776, 편집기 471,42 579×776, Files 1054,42 342×776. Files는 창의 24%다 |
| Shift+F12 | 폭이 그대로다 |
| Files 경계를 오른쪽으로 100px 끈 뒤 Shift+F12 | Files 242px, 편집기 679px이 되었다가 Files 342px, 편집기 579px로 돌아온다 |

원본 DataGrip은 1400px 창에서 Database Explorer 456px, Files 346px이었다.
