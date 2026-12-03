# DataGrip 중앙 테이블 데이터 편집기 원본 관찰

2026-12-03. DataGrip 2026.3의 기존 **격리 시험 프로필** `research/captures/datagrip-dbkeys-20261203/profile/idea.properties`를 다시 열었다. 이전 [소유 MySQL 관찰](datagrip-db-keys-cli-observation-20261203.md)의 `RB Keymap Fixture`·`rocketbrain_fixture.people`만 선택했다. 원래의 MySQL 8.4.13 일회용 서버와 데이터 폴더는 앞선 시험 후 제거됐지만, 격리 프로필의 탐색기에는 해당 스키마와 `people` 테이블이 캐시로 남아 있었다. 사용자 소스·설정, 다른 시험 서버와 자격값은 사용하거나 변경하지 않았다.

Craft Anything CLI 0.6.1 `--clean-room --allow-run runtime-ui-read`로 각 단계의 원본 창을 읽었다. Swing 내부 제어 이름은 UI 트리에 대부분 노출되지 않아, 별도의 PowerShell CLI가 정확한 `datagrip64.exe` 실행 경로·새 PID `227280`·시작 시각·메인 `SunAwtFrame` HWND `13960294`·전경 소유를 검증한 뒤 화면에서 확인한 시험 테이블에만 클릭 또는 F4·Alt+8을 보냈다. 1400×992 창의 원시 PNG·UI 트리·입력 기록은 Git에서 제외한 `research/captures/datagrip-data-editor-20261203/`에 보관한다. 원본 코드·바이너리·내부 자산은 읽지 않았다.

| 순서 | 원본 설치본에서 직접 본 결과 | PNG SHA-256 |
| --- | --- | --- |
| `people` 한 번 클릭 | 왼쪽 Database Explorer에서 행만 선택됐다. 중앙 기존 `console_1 [RB Keymap Fixture]` 탭은 그대로였고 테이블 탭은 열리지 않았다. | `select-people-v2/after-0.png`: `89b94f8ee911b54f20dc269eab5a468d1027238a081c84337387b6b8caa10d97` |
| 선택된 행에서 F4 | 중앙에 `people [RB Keymap Fixture]` 탭이 콘솔 탭 옆에 열렸다. 처음 `Processing...` 뒤 연결 실패가 표시됐다. | `f4-people/after-0.png`: `3c07dd83be16dc68901210e2e2e6c2155361841daca28ccce3749a1c0a8be5d5`; `f4-settled/after-0.png`: `5b3635cf52b6659110573d7d8169eb51d7d925e89e71f427cdf4d787f2eabbe2` |
| 탭의 닫기 버튼 클릭 | `people` 탭이 사라지고 기존 콘솔 탭이 다시 중앙의 유일한 탭이 됐다. | `close-people-tab/after-0.png`: `6d71991e08bb6067a4ed28945d33a548a1240d3f16232abb89da01d0b0570823` |
| 같은 `people` 행 더블클릭 | `people [RB Keymap Fixture]` 탭이 다시 중앙에 열렸다. 같은 연결 실패 화면이었다. | `doubleclick-people/after-0.png`: `c020a9b7a7d64672c08f96931b4a80c53b3cdabc9545a3cb6cafcd8e74c87e3f` |
| Alt+8 | `Database Output`이 **창 하단 전체 너비의 도구창**으로 펼쳐졌다. 중앙 테이블 탭과 좌측 Database Explorer·우측 Files는 그 위에 유지되며 높이가 줄었다. Output 탭에는 실패 시각과 `Connection refused: connect`가 표시됐다. | `alt8-output/after-0.png`: `96bdf70a7898e6911a6a87f325c5ed09044c0e6d74554682a8b6ee2d096d6dd6` |

열린 테이블 탭 바로 아래에는 전용 도구막대가 있다. 이번 화면에서 읽을 수 있는 문자 컨트롤은 `Tx Auto`, `DDL`, `SQL`이고, 다음 줄에는 `WHERE`와 `ORDER BY` 영역이 나란히 있다. 아이콘 버튼의 기능명은 툴팁을 읽지 않았으므로 여기서 추정하지 않는다. 연결 실패 시에도 하단 중앙의 행 수 위젯은 `0 rows`와 `of 0+`를 표시하고, 편집기 아래쪽에는 `Connection refused: connect` 경고 띠가 나타난다. Alt+8 전에는 별도 하단 Output 창이 보이지 않았고, Alt+8 뒤에는 창 전체 가로 폭의 아래쪽에 Output이 배치됐다. 관찰한 창 크기에서 세 상단 영역은 대략 왼쪽 x=14–466, 중앙 x=472–1040, 오른쪽 x=1046–1388이며, Output은 y=632–951에 놓였다. 이 좌표는 **한 창 크기의 관찰값**이다.

이전 MySQL 서버가 없으므로 실제 행·열 그리드 렌더링, 셀 편집, 제출·커밋, 성공한 쿼리의 Output/결과 배치는 확인하지 못했다. F4·더블클릭이 자동으로 시도한 로컬 연결은 거부됐으며 별도의 Test Connection·데이터 변경·커밋은 하지 않았다. 종료 시 `Confirm Exit`가 나타났고 원본 시험 프로세스가 사라진 것을 확인했다. 이번 결과는 DG-095의 **원본 화면 배치 근거**이며 Rocketbrain 설치본과 같은 조건의 완료 비교는 아니다.
