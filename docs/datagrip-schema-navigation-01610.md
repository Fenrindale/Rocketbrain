# DataGrip SQL 콘솔 스키마 선택과 정의 이동 원본 관찰

2026-12-08. 설치된 DataGrip 2026.3의 기존 시험용 `default` 프로젝트와 `RB Maria Page 01566` SQL 콘솔을 1400×992 화면에서 관찰했다. 원본 실행 파일·PID·HWND·전경을 확인하고 Craft Anything CLI 0.6.1의 `--clean-room --allow-run runtime-ui-read`와 정확한 창 캡처를 사용했다. 원시 화면·입력은 Git에서 제외한 `research/captures/paired/dg-schema-source-01610-20261208-113806/`에 있다. 원본 제품의 코드·바이너리 리소스는 읽지 않았다.

| 입력 | 관찰한 화면과 결과 |
| --- | --- |
| SQL 콘솔 오른쪽 스키마 선택기 클릭 | 위에 현재 `rocketbrain_fixture`, 구분선 아래 `Non-Introspected`와 `information_schema`가 표시됐다. Escape로 변경 없이 닫았다. 이 계정에서 추가 사용자 스키마가 보이는 경우의 정렬·검색은 관찰하지 못했다. |
| 빈 콘솔에 `SELECT d.name FROM departments d;` 입력 | `departments`는 공개 일회용 시험 스키마의 테이블 이름이다. SQL은 실행하지 않았다. |
| `departments` 위에서 Ctrl 호버 | 테이블 이름 전체에 파란 밑줄이 나타났다. |
| 같은 위치 Ctrl+클릭 | 중앙에 `departments (DDL) [RB Maria Page 01566]` 탭이 열렸다. 1행은 `-- auto-generated definition`, 2행은 `create table departments`이며 테이블 이름이 선택됐다. 아래 경로는 `Database > RB Maria Page 01566 > rocketbrain_fixture > tables > departments`였다. |
| 원래 콘솔로 복귀 | 시험 SQL을 모두 선택해 잘랐고 편집기가 다시 빈 상태임을 확인했다. |

이 원본 세션이 현재 살아 있는 서버와 통신했는지는 이번 입력만으로 확정하지 않는다. Ctrl+클릭의 화면 결과는 확인했지만, 원본과 Rocketbrain 새 설치본에서 같은 계정·서버·초기 상태로 수행한 쌍 수락은 아니다. Rocketbrain 소스의 물리 정의 이동과 임의 가시 스키마 선택은 별도 실서버·설치본 검증으로 판정한다.
