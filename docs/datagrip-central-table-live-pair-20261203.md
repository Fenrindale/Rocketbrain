# DataGrip 중앙 테이블 편집 실서버 관찰

2026-12-03 원본 DataGrip 2026.3을 별도 `DATAGRIP_PROPERTIES` 프로필과 `research/captures/datagrip-live-pair-0420/rb-pair-042-20261203` 프로젝트로 열었다. 처음에는 기본 `default` 프로젝트가 과거 시험 데이터 소스를 재사용함을 발견해 값을 변경하지 않고 종료했다. 이후 명시적인 일회용 프로젝트를 새로 열어 제목과 Files 경로가 모두 해당 프로젝트인지 확인한 뒤에만 연결값을 입력했다. 신뢰 창의 Microsoft Defender 제외 선택은 해제했다. 원본 코드·바이너리·자산과 실제 사용자 데이터 소스는 읽거나 변경하지 않았다.

Craft Anything CLI 0.6.1 `runtime-ui-read --clean-room`으로 각 단계의 원본 PID 소유 UI 트리를 읽고, 별도 CLI가 `datagrip64.exe` 경로·PID 227520·시작 시각·정확한 창 HWND와 클릭 위치를 확인한 뒤 입력했다. 원본 화면·UI 트리·입력 기록은 Git에서 제외한 `D:\Workspace\Rocketbrain\research\captures\datagrip-live-pair-0420\`에 있다. 시험 MySQL 8.4.13은 `scripts/integration-mysql.js start`가 만든 한시적 소유 서버다. 비밀번호는 서버가 생성한 로컬 `connection.json`에서만 읽었고 문서나 공개 저장소에 넣지 않았다.

| 원본 단계 | 직접 본 결과 | 원시 증거 |
| --- | --- | --- |
| 프로젝트 시작 | 새 `rb-pair-042-20261203` 프로젝트의 Database Explorer가 비어 있었다. | `isolated-project-ready/after-0.png`, SHA-256 `38859980d9b40782eeb2f1eabd771c422fd90cbb42443cc5bc4076ae22da0ae3` |
| 데이터 소스 설정 | MySQL General 창에 소유 서버의 host·port·user·password·database를 넣었다. Test Connection은 MySQL 8.4.13 `Succeeded`, ping 34 ms를 표시했다. OK 뒤 중앙 콘솔 탭이 열렸다. | `test-connection/after-0.png`, SHA-256 `234f27b29fc39c23814703a17d7d87dd1a775f16267cdd065fb7122b2ebd9852`; `apply-source/after-0.png` |
| 탐색기와 F4 | 스키마의 `tables 8`을 펼쳤다. `rb_pair_042` 행을 클릭한 화면은 남아 있지만 F4 뒤 선택은 다음 `transaction_probe` 행으로 옮겨 있었다. 따라서 확인된 F4 결과는 **`transaction_probe` 중앙 탭**이다. 기존 콘솔 탭은 옆에 남았고 그리드에는 두 행, `WHERE`·`ORDER BY`, `Tx Auto` 도구막대가 보였다. | `select-rb-pair-table/after-0.png`; `f4-rb-pair-table/after-0.png`, SHA-256 `1eec3357ffa4c6cc8d535e2d78c65f81ea00d07e9908a62cba31bc01f900fe09` |
| 셀 편집과 제출 | `transaction_probe`의 id=1 `value_text`를 `original`에서 `DGPaired042`로 입력했다. Enter 뒤 셀이 보류 색으로 표시되고 제출 도구막대가 활성화됐다. Ctrl+Enter 뒤 보류 표시가 사라졌다. 별도 MySQL 연결에서 id=1 값이 `DGPaired042`, version=0임을 읽었다. | `edit-probe-cell/after-0.png`; `finish-probe-cell/after-0.png`; `submit-probe-grid/after-0.png`, SHA-256 `cffff3ecf13b656a9ce78928851cb37863f299330e74dd96ab5adafb8acd1113`; `row-probe-1796277531813.json` |
| 원본 시험 종료 | 원본 프로세스를 정상 종료하고, 소유 서버의 해당 행만 `original`, version=0으로 되돌렸다. | `confirm-original-exit/after-windows.json`; `row-reset-probe-1796277565426.json` |

같은 소유 MySQL 8.4.13 서버의 fixture `b8a358d9-a9b8-4723-8a0b-2a120fdd1e16`에서 Rocketbrain 0.42.0/내장 확장 0.196.0의 일회용 설치본을 별도 프로필로 열었다. `transaction_probe` id=1의 시작 값 `original`, version=0을 독립 연결에서 먼저 확인했다. 탐색기 단일 클릭은 선택만 했고, 더블 클릭으로 중앙 데이터 탭을 열었다. 같은 테이블의 F4는 기존 탭을 재사용했다. `Enable Editing` → 셀 더블 클릭 → `Stage Cell` → `Submit and Commit` 뒤 별도 연결의 SELECT가 `RBPaired042`, version=0을 확인했다. 설치본 창 HWND 34610724가 편집 중 유지됐고 정상 종료했다. 자동 검사의 원시 증거는 Git 제외 경로 `rocketbrain/central-live-pair-042-8ceM80/`에 있으며 `assertions.json`과 시작·보류·커밋 화면을 포함한다. 시작 화면 SHA-256은 `a504e7e3ad72f0f5a416d97c053cfa5a33cdc5ffb4b2aad4f3cf550d26a0b6e0`, 보류 화면은 `47202e6962124a5beab083d1632b752060c1f5d6e99e44b2f715b423de911f3c`, 커밋 화면은 `be7c163e7b873391c747c607d4d6499761563357b9eedb441ce81912058056e7`이다.

| 같은 상태의 화면·동작 | 원본 DataGrip | Rocketbrain 설치본 |
| --- | --- | --- |
| 중앙 테이블 탭 | 콘솔 옆 `transaction_probe` 탭. `WHERE`·`ORDER BY`와 표가 가까이 붙은 작은 도구막대, `Tx Auto` 표시. | `transaction_probe` 탭은 중앙에 열림. 뷰·내보내기, 필터, 페이지, 편집 명령이 여러 줄을 차지해 표의 시작 위치가 더 아래임. |
| 주변 도구창 | 왼쪽 Database Explorer, 오른쪽 Files 도구창이 동시에 보임. | 왼쪽 Database Explorer가 보이나 이 설치본에서는 오른쪽 Files 도구창이 보이지 않음. 상단 모드/도구 배치도 다름. |
| 편집 진입·제출 | 셀을 직접 더블 클릭해 변경, Enter로 보류, Ctrl+Enter로 제출. 보류 셀의 색과 제출 도구막대가 변함. | `Enable Editing`을 먼저 누르고 `Stage Cell`을 따로 눌러 보류, `Submit and Commit` 버튼으로 서버에 반영. 보류 셀의 색이 변함. |
| 서버 결과 | id=1 값 `DGPaired042`, version=0 | 같은 행의 재설정된 초기값에서 시작해 `RBPaired042`, version=0 |

두 제품 모두 이 시험에서는 실제 MySQL 행 변경에 성공했지만 **중앙 화면의 배치와 편집 입력 흐름은 아직 동일하지 않다.** 이 비교는 원본에서 실제로 열린 `transaction_probe` 탭만 대상으로 한다. `rb_pair_042`의 F4 결과, 원본 `Ctrl+Alt+Shift+Enter`, 오류·취소·재시작, MariaDB 동작은 여기서 확인하지 않았다. 시험 서버 wrapper에 Ctrl+C를 보낸 뒤 포트 49939 리스너와 소유 MySQL 프로세스가 사라지고 임시 경로 별칭도 사라졌다. fixture 디렉터리는 남아 있어 수동 삭제하지 않았다.
