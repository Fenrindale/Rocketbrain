# Desktop 0.156.7 설치 후보 점검

2026-12-08. 같은 소유 MariaDB 11.4.8 서버(`127.0.0.1:59610`)와 `rocketbrain_fixture.rb_page_probe_01566` 표를 원본 DataGrip 2026.3과 Desktop 0.156.6·0.156.7 격리 설치본에서 계속 사용했다. 화면 입력은 정확한 프로세스·창·좌표를 확인한 뒤 수행했고, 원본 UI 읽기는 Craft Anything CLI의 clean-room 모드로 기록했다. 캡처는 Git에서 제외한 `research/captures/paired/original-maria-01567/`과 `research/captures/paired/rocketbrain-maria-01567/`에 있다.

## 원본에서 확인한 결과 화면

원본 Record View 버튼은 표를 좁혀 남기고 오른쪽에 약 275px 폭의 Record·Value·Aggregates 패널을 연다. 페이지 바는 좁아진 표 아래 중앙에 남는다. 선택한 `label` 셀의 Value는 `row1`이며 Aggregates는 선택한 한 셀에 대해 `ROWS=1`·`COUNT=1`·`COLS=1`을 표시한다. X를 누르면 패널이 닫히고 표 너비가 돌아온다. `id=1` 로컬 필터와 120행 페이지를 적용한 상태의 Chart 버튼은 현재 페이지 120행을 그리드 아래 차트 패널에 그린다. 로컬 필터로 보이는 한 행만 그리지 않는다. 두 입력의 화면은 `record-view-open/after.png`, `record-value-tab/after.png`, `record-aggregates-tab/after.png`, `chart-filtered-open/after.png`에 있다.

## 원본 Data Sources and Drivers의 저장 결과

원본 탐색기 도구막대에서 Data Sources and Drivers를 열고, 이 시험에서 만든 MariaDB 소스 `RB Maria Page 01566`을 복제했다. `Apply` 직후 `RB Maria Page 01566 [2]` 소스가 저장됐고, 창을 닫자 새 빈 콘솔 탭이 열렸다. 새 소스의 탐색기 행을 펼치면 `rocketbrain_fixture` 스키마가 즉시 보였다. `duplicate-source/`, `duplicate-apply/`, `duplicate-main-after-apply/`, `duplicate-expand/`에 입력 전후 화면과 CLI 기록이 있다. 이는 이 서버·설정의 Apply 흐름을 확인한 것이며 다른 인증 방식이나 모든 공급자에 대한 결론은 아니다.

## 이전 설치본의 차이

Desktop 0.156.6 격리 설치본의 같은 서버 소스 `RB Paired MariaDB 01562`를 중앙 창에서 복제해 Apply했다. 복제 소스 행은 저장됐지만, 창을 닫아도 기존 결과 표 탭이 그대로였고 새 콘솔이나 즉시 펼친 스키마가 보이지 않았다. `rocketbrain-maria-01567/duplicate-main-after-apply/before.png`를 원본의 `original-maria-01567/duplicate-main-after-apply/before.png`와 비교했다. Record View와 Chart도 이전 설치본에서는 각각 그리드 전체를 교체했으므로, 원본의 오른쪽·아래쪽 패널 배치와 달랐다.

## 새 후보 검증 상태

Desktop 0.156.7·내장 확장 0.305.14의 패키지를 격리 설치했다. VSIX 41파일·ZIP CRC와 내장 확장 동일성을 확인했다. VSIX SHA-256은 `74df8da9bcc4cd06dbcdb5c3ac909ab758df7693f62d9f1b4f5811d304dbba46`, 설치 파일은 `8bd81ffc51a99d8dd3efa741d9a08871c741dd1f55884bae042f0fbcb3f1a783`, 설치된 Workbench는 `d952523ef3166b0e144496adfc59ee89720b783b6665ef00b38492669356e244`, 설치된 확장 매니페스트는 `3855463b6a4941154cc755313b5b1e41e65c5ec48c4154df1b41782791f22377`이다. 설치본 경로는 `D:\Rocketbrain-CodeOSS\qa-install-01567-20261208\Rocketbrain.exe`다.

코드 검토에서 닫힌 결과 탭의 도킹 패널 상태가 메모리에 남는 문제를 발견해 수정했다. 이를 포함한 최종 검토 패키지(final2)를 다시 만들고 별도 격리 경로에 설치했다. final2 VSIX SHA-256은 `87442f2ff3a13e367dcff84e54956a4fcb28de01a1983c62ed9692838e18ef40`, 설치 파일은 `47b5c8854e37e298838fcf3ecb65992e2114e92de813c43be749e392a05e981f`다. `D:\Rocketbrain-CodeOSS\qa-install-01567-final2-20261208\Rocketbrain.exe`의 제품 버전 0.156.7·내장 확장 0.305.14, 패키지 영수증과 VSIX·설치 파일·Workbench·확장 매니페스트 해시 일치, 설치된 `dist/results.js`와 소스 해시 일치를 확인했다. final2 앱을 격리 프로필로 실행해 Database Explorer와 기존 시험 소스가 나타나는 시작 화면을 Craft Anything CLI로 기록한 뒤 종료했다(`qa-01567-final2-smoke/`). 이하의 Record·Chart·Apply 직접 화면 입력은 메모리 정리 수정 전 첫 격리 설치본에서 기록했으며, final2에서 전체 입력을 다시 반복하지 않았다.

설치본에서 같은 MariaDB 소스를 연결해 `rocketbrain_fixture.rb_page_probe_01566`을 물리 F4로 열었다. 선택한 `label` 첫 행에서 Record View를 눌렀을 때 그리드와 페이지 바가 남고 오른쪽 패널이 열렸다. Value는 `row1`, Aggregates는 `ROWS=1`·`COUNT=1`·`COLS=1`·`COUNT_NUMS=0`·`SUM=0`을 표시했다. X로 닫으니 전체 그리드 너비가 돌아왔다. `qa-f4-loaded/`, `qa-record-open/`, `qa-record-value/`, `qa-record-aggregates/`, `qa-record-close/`에 입력 전후 화면이 있다.

같은 설치본에서 Custom 페이지 크기를 물리 입력으로 120으로 바꾸고 `id` 열의 로컬 필터에서 값 1을 선택한 뒤 물리 Escape로 닫았다. 한 행만 남고 페이지 바는 `1-120 of 121+`를 유지했다. Chart 버튼을 누르니 그리드와 페이지 바를 남긴 아래 패널에 현재 페이지 120행의 `group_id` 값이 그려졌다. `qa-custom-apply120/`, `qa-id-filter-select1/`, `qa-id-filter-escape/`, `qa-chart-open/`에 해당 화면이 있다. 현재 페이지 범위에서 선택된 첫 값만 그리지 않는 흐름을 원본과 대조했다.

설치본의 중앙 Data Sources and Drivers에서 같은 소스 `RB Paired MariaDB 01562`를 복제하고 Apply를 직접 눌렀다. 비동기 연결 완료 후 상태 문구는 `Connected and loaded database objects.`였고, Close 뒤 `RB Paired MariaDB 01562 [2]` 탐색기 행과 새 빈 `console.sql` 탭이 나타났다. 복제 행을 펼치면 `rocketbrain_fixture` 스키마와 전용 SQL 콘솔이 보였다. `qa-01567-duplicate/`, `qa-01567-apply/`, `qa-01567-applied-ready/`, `qa-01567-main-after-apply/`, `qa-01567-expand-duplicate/`에 정확한 창 입력과 화면이 있다.

시험용 복제 소스를 정리할 때 전용 SQL 세션과 활성 연결이 남아 있어 두 차례 안전 차단이 표시됐다. SQL Session 메뉴의 Manage Console Sessions에서 해당 읽기 전용 세션을 닫고, 탐색기에서 복제 소스를 Ctrl+F2로 연결 해제한 뒤 제거·Apply했다. 마지막 화면에는 원래 `RB Paired MariaDB 01562`만 남았다. `qa-01567-close-managed-session/`, `qa-01567-disconnect-duplicate/`, `qa-01567-cleanup-apply3/`, `qa-01567-cleanup-main-final/`에 근거가 있다. 원본 DataGrip의 시험용 `RB Maria Page 01566 [2]`도 전용 콘솔 탭을 닫고 제거·Apply한 뒤 `RB Maria Page 01566`만 남긴 것을 `original-maria-01567/cleanup-main-final/`에서 확인했다.

결과 패널 관련 집중 시험은 **64/64**, Data Sources Apply/Connect는 **46/46**, 관리형 콘솔은 **22/22**, 소유 MySQL·MariaDB 실서버 통합 시험은 **3/3**이 통과했다. 복잡한 인증, 전체 공급자, 패널 설정과 대량 결과 한계까지 같은 조건으로 검증한 것은 아니다. 전체 P0 동일 조건 수락은 현재 **0/322**다.
