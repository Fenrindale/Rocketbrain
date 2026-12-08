# DataGrip 2026.3 매개변수 확인·실행 원본 관찰

2026-12-08. 설치된 Windows DataGrip 2026.3의 소유 MariaDB SQL 콘솔을 1400×992 화면에서 관찰했다. 입력 전에는 대상 실행 파일·프로세스·창·전경을 확인했고, 화면 읽기는 Craft Anything CLI의 clean-room 모드로 남겼다. 캡처는 Git에서 제외한 `research/captures/paired/original-maria-01580/`에 있다. 시험 SQL은 안전한 `SELECT :rb_probe_param;` 한 문장이었다.

| 단계 | 원본 화면과 결과 |
| --- | --- |
| 빈 콘솔 | SQL 초안이 없었다. |
| 초안 입력 → View Parameters | 별도 440×134 Swing `Parameters` 창이 열렸다. `rb_probe_param`, `SELECT`, `<null>` 값과 **OK** 버튼이 보였다. |
| 값 셀 편집 → `42` → OK | 값 셀에 숫자 `42`를 넣고 OK를 누르자 창이 닫혔다. SQL 결과는 아직 나타나지 않았다. |
| Ctrl+Enter | 저장된 `42`가 표시된 `Parameters` 창이 다시 열렸다. 버튼은 **Execute**와 **Close**였다. `ctrl-enter-parameters/before.png`에 있다. |
| Execute | 창이 닫히고 Database Output에 한 행, 값 `42`가 표시됐다. SQL 줄 옆에는 `647 ms`가 표시됐다. `safe-select-result/before.png`에 있다. |
| Ctrl+Enter 재입력 | 같은 창이 저장된 `42`, **Execute**, **Close**와 함께 다시 열렸다. Close를 눌러 추가 실행 없이 닫았다. |
| 정리 | 시험 SQL 초안을 삭제했고 콘솔이 다시 빈 상태인 것을 확인했다. `restored-empty-console/before.png`에 있다. |

View Parameters의 **OK는 값 확인 단계**였고, 뒤의 Ctrl+Enter는 값을 다시 보여주며 **Execute로 실행을 확정**했다. 같은 값은 다음 Ctrl+Enter에서도 유지됐다. 0.157.0 Rocketbrain 설치본은 Workbench 내부 오버레이에서 OK 뒤 Ctrl+Enter가 바로 SQL을 실행했으므로 이 흐름과 다르다. 원본의 별도 Swing 창과 설치본의 내부 오버레이 배치도 다르다. 이 관찰만으로 P0 동일 조건 화면 수락을 늘리지 않으며 **0/322**를 유지한다.

## Explain Analyse의 실제 결과

같은 소유 MariaDB 콘솔을 비운 상태에서 안전한 `SELECT 1;`만 입력했다. 실행 도구 바로 다음의 Explain 메뉴에서 `Down`으로 두 번째 **Explain Analyse**를 선택하고 `Enter`를 눌렀다. 추가 확인 창 없이 하단 **Database Output > Query Plan** 탭이 열렸고, 결과 제목 옆에 `28 ms`가 표시됐다. 계획 표에는 `Operation`, `Params`, `Rows`, `Actual Rows`, `Raw Desc` 열이 있었으며 `Select > Optimize (query optimization) > Value (table.No tables used)` 연산자 트리와 오른쪽 `Property`·`Value` 영역이 보였다. 안전한 SQL 초안은 이후 모두 선택해 삭제했고 콘솔이 빈 상태임을 다시 확인했다. 비공개 원시 기록은 `explain-analyse-menu-down-overlay.png`, `explain-analyse-activate/after.png`, `explain-analyse-restored-empty/before.png`에 있다.

이 결과는 DataGrip 원본의 메뉴 진입과 성공 화면만 확정한다. Rocketbrain 관리형 콘솔에서는 0.157.0 기준 Explain Analyse 메뉴가 비활성이므로 동일 입력 수락은 아직 없다.

## Query Execution Settings 중첩 Escape

원본의 설정 도구로 900×700 `Settings – default`를 다시 열고, 커서 안쪽 실행 정책 선택지를 펼쳤다. 선택을 바꾸지 않은 채 Escape를 세 번 눌렀다. **첫 Escape 뒤에는 선택지 팝업과 설정 창이 모두 남았고**, 두 번째에서 선택지 팝업만 닫혔으며, 세 번째에서 설정 창이 닫혔다. 설정은 저장하지 않았다. `settings-nested-first-escape-overlay.png`, `settings-nested-second-escape/after-craft-ui.json`, `settings-nested-third-escape/input.json`에 남겼다. Rocketbrain 0.157.0 최종 설치본도 세 번째 Escape에서 설정 창이 닫혔으나 첫 Escape에서는 선택지 팝업이 사라지고 두 번째는 검색창으로 포커스가 옮겨졌다. 중간 상태가 다르므로 같은 흐름으로 수락하지 않는다.

## Playground와 콘솔 스키마 선택

기본 `Playground` 메뉴의 `File Resolve Mode`에서 `Script`를 키보드로 선택하자 도구줄 표시가 **Script**로 바뀌었다. 메뉴를 다시 열면 `Script`에 체크가 있고, `Playground`를 선택하면 원래 표시와 체크가 돌아왔다. 모드 전환 뒤 SQL 분석·실행 범위의 차이는 아직 시험하지 않았다. `playground-open-overlay.png`, `playground-select-script/after.png`, `playground-reopen-overlay.png`, `playground-restore/after.png`에 남겼다.

오른쪽 콘솔 스키마 선택기에서 현재 `rocketbrain_fixture` 아래의 **Non-Introspected > information_schema**를 선택하자 도구줄이 `information_schema`로 바뀌고 편집기 위에 **Current schema is not introspected.** 경고와 `Introspect schema` 진입점이 생겼다. 안전한 `SELECT DATABASE();` 한 문장을 실제 `Ctrl+Enter`로 실행하자 하단 결과 한 행이 `information_schema`였다. 시험 SQL을 지운 다음 스키마를 `rocketbrain_fixture`로 되돌렸고 경고가 사라진 것을 확인했다. `schema-select-information-overlay.png`, `schema-apply-information/after.png`, `schema-info-database-result/after.png`, `schema-info-restored-empty/before.png`, `schema-restore-reopen-overlay.png`에 남겼다. 스키마 복원 화면은 입력 직후보다 약간 늦게 갱신됐다.

0.157.0 Rocketbrain 관리형 콘솔에는 Playground 및 오른쪽 스키마 선택기가 없다. 원본에서 이 두 진입점과 세션별 결과가 확인됐지만 아직 설치본의 같은 입력 대조는 0건이다.
