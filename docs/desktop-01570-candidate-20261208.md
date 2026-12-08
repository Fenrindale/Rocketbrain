# Desktop 0.157.0 SQL 매개변수·실행 설정 후보

2026-12-08. 원본 DataGrip 2026.3의 View Parameters와 Query Execution Settings는 [첫 원본 관찰](desktop-01569-observation-20261208.md)에 기록했다. 정확한 창·프로세스 확인 뒤 입력했고 Craft Anything CLI의 clean-room 모드로 화면을 읽었다. 첫 관찰에서는 매개변수 값을 확정하거나 SQL을 실행하지 않았고 설정도 저장하지 않았다. 이후 안전한 값 `42`의 확인·실행 흐름을 [추가 원본 관찰](desktop-01580-observation-20261208.md)에 기록했다. 캡처는 Git에서 제외한 `research/captures/paired/original-maria-01569/`와 `original-maria-01580/`에 있다.

## 이번 구현 범위

관리형 SQL 콘솔의 도구막대에서 **View Parameters**와 **Query Execution Settings**를 원본의 Explain·History 다음 자리에 추가했다. 매개변수가 없는 초안은 창을 열지 않는다. 이름 붙은 매개변수가 있으면 별도 Parameters 오버레이에 이름, 문장 종류, `<null>` 기본값, 값 셀의 직접 편집, OK·닫기·Escape를 표시한다. 창의 목표 크기는 원본 관찰값인 440×134이다. 취소하면 입력값은 버리고, 확인한 값은 현재 SQL 문서·프로필·세션·연결 상태에 묶는다. 변경된 문서나 연결에서는 오래된 값을 거부한다. MySQL·MariaDB 관리형 콘솔의 단일 매개변수 문장은 준비된 SQL 값 바인딩을 사용한다.

설정 버튼은 900×700 **Settings – default**의 `Database > Query Execution > Execute` 페이지를 연다. 관찰된 실행 선택지와 기본값, `Execute (2)`·`Execute (3)` 항목을 보여준다. 지금 실제로 선택할 수 있는 정책은 커서가 문장 안에 있을 때 `Ask what to execute`·`Smallest statement`, 문장 밖에서는 `Nothing`, 선택 영역에서는 `Exactly as a single statement`·`Exactly as separate statements`다. 다른 정책과 Generic/ANSI 스크립트 분리, 매개변수 사전 검토·편집기 실행 시간·안전 경고 스위치는 구현 범위가 확정되지 않아 비활성으로 표시한다. 원본의 단축키 배정과 `Execute (2)`·`Execute (3)`의 추가 동작도 구현하지 않았다.

선택한 정책의 실행 경로는 MySQL·MariaDB 관리형 콘솔에서 SQL 문서·커서·선택 영역을 기준으로 문장을 고른다. 중첩 쿼리의 범위가 애매하면 전체 문장 실행 전에 확인을 요구한다. 문서 또는 연결이 바뀌면 남은 문장 실행을 중단한다. 최종 관련 시험에서 SQL 단위 시험 **37/37**, Desktop **422/422**, 소유 MySQL 8.4.13·MariaDB 11.4.8의 관리형 콘솔 실서버 **4/4**가 통과했다. 실서버 범위는 매개변수 바인딩을 포함한다.

## 설치본·원본 대조 상태

0.157.0 첫 패키지의 VSIX SHA-256은 `e7ded237dbd90c0a0c76ce26118d5d945f966981984f8e111416f7e1cecf7f39`, 설치 파일 SHA-256은 `8c5317a3cb2acf792eaa7793a7e2e7e3ec41ec01f0266bb042617a1bbad69dfc`다. `D:\Rocketbrain-CodeOSS\qa-install-01570-20261208`에 별도로 설치한 앱은 Desktop 0.157.0·내장 확장 0.305.17로 시작했고 Workbench SHA-256 `d86ab805482736e6bb3f8f25a42add6ae8c06207312de26dd046c1aa37f9a1c8`와 내장 매니페스트 SHA-256 `282a12eadfc3f228f8384257eb896c6ef616398b60e7c6023e7acac70d66f2de`가 패키지 기록과 일치했다.

이 첫 설치본의 MariaDB 관리형 콘솔에서 Settings 버튼을 실제로 누르자 900×700 `Settings – default` 창이 `Database > Query Execution > Execute`에 열렸고 관찰된 기본값이 표시됐다. 첫 설치본의 Escape는 창을 닫지 못했으며 Cancel 버튼은 닫았다. 설정을 저장하지 않았다. 화면 기록은 Git에서 제외한 `research/captures/paired/rocketbrain-maria-01570/click-settings/after.png`와 `close-settings/`에 있다.

같은 콘솔에 실행하지 않은 `SELECT :rb_probe_param;` 초안을 입력하고 View Parameters를 눌렀다. 설치본은 이름·문장 종류·`<null>` 값이 보이는 약 440×140 **Workbench 내부 오버레이**를 열었다. 원본에서 관찰한 창은 440×134의 별도 Swing 창이라 배치·창 방식이 완전히 같지는 않다. 값 셀을 눌러 `rb_probe_value`를 입력하고 OK를 누른 뒤 실제 `Ctrl+Enter`로 소유 MariaDB에서 `SELECT`를 실행했다. View Record에는 정확히 `rb_probe_value`가 표시됐다. 이후 초안을 지우고 빈 파일을 저장했으며 제목의 변경 표시가 사라졌다. 설치본 화면 기록은 `click-parameters/after.png`, `click-parameter-cell/after.png`, `view-bound-result/after.png`에 있다.

이어 만든 첫 수정 설치본에서 View Parameters에 숫자 `42`를 입력·확인하고 실제 `Ctrl+Enter`로 소유 MariaDB의 한 행 값 `42`를 확인했다. 초안은 지우고 저장했다. `research/captures/paired/rocketbrain-maria-01570-final/numeric-result/before.png`에 결과가 남아 있다. 이 설치본에서도 Settings를 연 직후의 Escape는 닫지 못했지만, 검색창을 클릭한 다음 Escape는 닫았다. 이 때문에 처음 열린 창의 포커스를 수정했다.

**최종 0.157.0 설치 파일** SHA-256은 `32615c4a58b705c4303aa7d93bc87bbdef2593ae2f5891f7be7d3403c0e94187`, 내장 VSIX SHA-256은 `488dccfd5ed5bfd43de8fe8af56450866a70b51b06c9e5b7449b64842ddc0b78`다. `D:\Rocketbrain-CodeOSS\qa-install-01570-final2-20261208`에 격리 설치한 Workbench SHA-256 `a08862e2daeb2351551826ffb625c5b2663f234d5cfbcbe32f327a9ab4177f11`과 내장 확장 매니페스트 SHA-256 `282a12eadfc3f228f8384257eb896c6ef616398b60e7c6023e7acac70d66f2de`가 패키지 기록과 일치했다. Settings 버튼을 실제로 누른 뒤 **다른 곳을 누르지 않은 첫 Escape**가 창을 닫았다. `research/captures/paired/rocketbrain-maria-01570-final2/first-settings-escape/after.png`에 결과가 있다. 다시 열어 커서 안쪽 실행 정책의 선택지를 눌렀을 때는 첫 Escape가 창을 유지하고, 두 번째는 검색창으로 포커스를 옮겼으며, 세 번째가 창을 닫았다. 이 중첩 선택지의 Escape·포커스 결과는 원본과 짝지어 수락하지 않았다. 설정은 저장하지 않았다. 최종 설치본에서 매개변수 SQL 실행은 반복하지 않았고, 직전 수정 설치본과 최종 설치본의 VSIX 해시는 같다.

추가 원본 관찰에서 View Parameters의 **OK는 값 확인만** 했고, 이후 `Ctrl+Enter`가 저장된 `42`를 보여주는 **Execute·Close 창을 다시 연 다음 Execute로 실행**했다. Rocketbrain 0.157.0은 OK 다음 Ctrl+Enter가 바로 SQL을 실행한다. 창 방식과 높이도 다르므로 이 MariaDB 값 확인을 같은 흐름의 수락으로 계산하지 않는다. 전체 P0 동일 조건 화면 수락은 **0/322**다. 216행 기능표는 **구현 178·부분 21·미구현 6·호스트 제공 11**로 유지한다.
