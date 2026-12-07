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
