# DataGrip 탐색기 테이블 선택·열기 (2026-12-03)

DataGrip 2026.3의 격리 프로필에서 소유 MySQL 시험 데이터 소스의 `people` 테이블을 한 번 클릭했다. Craft Anything CLI와 대상 PID를 확인한 입력 도구가 기록한 `research/captures/datagrip-dbkeys-20261203/select-people/result.json`에는 `Click` 한 번과 주 창 전후 화면이 있다. 원본 `before-0.png`의 `tables 7` 선택이 `after-0.png`에서 `people` 선택으로 바뀌었고, 중앙의 기존 콘솔 두 탭과 창 제목은 그대로였다. 새 편집기 탭은 열리지 않았다. 전후 PNG SHA-256은 각각 `eb5e4fa928e0bf7ed77d7c1ee1933e9ecf4e668061c4a84caff0df0600c81bd0`, `06c769b654d069cb61ac88370e4a00ffd5736d8a3af880e70fbd2d02007eff21`이다. 이 원시 화면은 Git에서 제외한다.

[공식 DataGrip 2026.3 문서](https://www.jetbrains.com/help/datagrip/2026.3/data-editor-and-viewer.html)는 데이터 편집기를 여는 입력을 테이블 더블클릭, 선택 후 `F4`, 탐색기 툴바의 Edit Data, 우클릭 Edit Data로 설명한다. `Enter`의 결과는 이 문서에 없고 원본 설치본에서도 아직 확인하지 않았다.

Rocketbrain 0.41.0 DB 시험 후보의 테이블 노드에는 `TreeItem.command = rocketbrain.openTable`이 달려 있었다. 설치본에서 테이블을 한 번 클릭하자 `SELECT * FROM people LIMIT 200` SQL 편집기가 자동으로 열려 탐색기 포커스를 가져갔다. 같은 테이블을 다시 클릭하면 이 탭이 추가로 열렸다. 증거는 Git에서 제외한 `research/captures/keymap-0410-dbqa-mysql-retry/` 및 후속 시험 폴더의 키 입력·화면 기록이다. 첫 시험의 `failure.png` SHA-256은 `cd33218deba3dfb50e4a219454fac90df5a4f0f8d238526f0dc10a28be66ffd2`다.

이번 소스 수정은 테이블 노드의 자동 열기 명령을 제거하고, Database Explorer에서 선택된 테이블 행의 왼쪽 더블클릭만 `rocketbrain.openSelectedTable`로 연결한다. 더블클릭 대상 행이 실제 선택된 테이블인지도 확인해 이전 테이블 선택 상태가 다른 행에 적용되지 않게 했다. 기존 `F4`, Edit Data 툴바·우클릭 명령은 유지한다.

첫 수정 후보의 0.41.0 격리 설치본과 소유 MySQL 8.4.13에서 `research/captures/db-table-click-installed-041/keymap-041-mysql-19YVfH/assertions.json`을 기록했다. 테이블 한 번 클릭은 `people` 선택과 탭 0개를 유지했다. 스키마 및 접힘 화살표 더블클릭은 탭을 열지 않았고, 테이블 행 더블클릭은 SQL 탭 하나, `F4`는 추가 탭 하나를 열었다. `after-single-click.png`와 `after-double-click.png`가 같은 결과를 보여준다. 시험 후 행 대상 검사를 더 강화했으므로 **최종 통합 설치본에서 다시 눌러야 한다.**

전체 동등성은 미완료다. 지금 `rocketbrain.openTable`은 SQL 편집기와 하단 결과 패널을 열지만 원본은 중앙 데이터 편집기 탭을 연다. 이 위치·결과 차이와 `Enter` 동작은 DG-095의 별도 요구사항으로 남긴다. 설치본 관문은 한 번 클릭 후 새 SQL 탭 0개·탐색기 포커스 유지, 같은 행 더블클릭과 `F4`의 의도한 데이터 열기, 다른 행·접힘 화살표·다른 도구창의 오작동 0건으로 구분한다.
