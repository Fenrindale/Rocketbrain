# Desktop 0.156.8 SQL 콘솔·Data Sources 설치 후보

2026-12-08. 설치된 DataGrip 2026.3과 Rocketbrain 격리 설치본을 소유한 MariaDB 11.4.8 소스에서 관찰했다. 원본 화면과 메뉴 기록은 [관찰 문서](desktop-01568-observation-20261208.md)에 있다. 두 제품의 화면 입력은 정확한 프로세스·창을 확인한 뒤 수행했고, 읽기는 Craft Anything CLI의 clean-room 모드로 남겼다. 원본 및 설치본 캡처는 Git에서 제외한 `research/captures/paired/original-maria-01568/` 및 `research/captures/paired/rocketbrain-maria-01568/`에 있다. 자격 증명은 캡처·문서·Git에 포함하지 않았다.

## 원본에서 관찰한 배치

DataGrip SQL 콘솔의 탭 바로 아래 도구줄은 Execute, Explain Plan, Browse Query History, View Parameters, Query Execution Settings, In-Editor Results, Tx, Cancel, Playground, AI, 오른쪽 schema 선택기 순서다. Tx 팝업은 Auto·Manual과 Database Default·네 격리 수준, 하단 설명을 표시했다. Data Sources and Drivers의 왼쪽 레일은 Data Sources, Data Source Templates, Clouds, Drivers, DDL Mappings 순서다. 선택한 소스의 Go to Driver 뒤 Back·Forward가 원래 소스와 드라이버 설정을 왕복했다.

## 첫 격리 설치본에서 직접 확인한 결과

내장 확장 0.305.15의 첫 VSIX SHA-256은 `1c2a685396d5b4b08fba61d47af22b2c2ca47ffd5e919ffb77b199ef8784d200`, Desktop 0.156.8의 첫 설치 파일 SHA-256은 `3cc63e21c4d7282992c2a0ffb909264e53191a3780368fe7f1548e135d21044f`다. 별도 폴더에 설치한 앱에서 소유한 MariaDB 소스를 연결하고 관리형 `console.sql`을 열었다. 탭 아래에 Execute·History·In-Editor Results·Tx·Cancel이 나타났다. Tx를 누르면 메뉴가 열렸지만 폭이 약 606px이고 기본 서버 수준인 Repeatable Read가 선택되어, 원본의 약 180px 메뉴와 Database Default 표시와 달랐다. 해당 화면은 `qa-open-console/after.png`, `qa-tx-menu/after.png`에 있다.

Data Sources 보조 창에서 다섯 레일 항목을 각각 직접 눌렀다. Clouds·DDL Mappings는 현재 읽기 전용 빈 목록과 비활성 추가 버튼을 표시한다. Go to Driver 버튼은 MariaDB 드라이버 페이지를 열었고, Back·Forward 버튼 클릭은 선택 소스와 드라이버를 왕복했다. 실제 `Ctrl+Alt+Left`와 `Ctrl+Alt+Right`는 이 첫 설치본에서 화면을 바꾸지 못했다. 키를 받은 보조 창의 포커스가 재렌더 뒤 대화상자 밖으로 이동한 것이 원인이어서 창 범위의 키 처리로 수정했다. 화면 기록은 `qa-dialog-initial/`, `qa-dialog-clouds/`, `qa-dialog-ddl-correct/`, `qa-dialog-go-driver/`, `qa-dialog-back-key/`, `qa-dialog-back-button/`, `qa-dialog-forward-key/`, `qa-dialog-forward-button/`에 있다.

## 수정 설치본 재검사

두 번째 격리 설치본의 Tx 팝업은 약 180px 폭으로 열렸고, 초기 선택은 원본과 같이 `Database Default`였다. 버튼으로 `Manual`을 선택했을 때 도구줄이 `Tx: Manual`로 바뀌고 메뉴에 해당 선택이 표시됐으며, `Auto`로 되돌린 뒤 도구줄도 복원됐다. 두 실제 서버의 관리형 콘솔에서는 Auto·Manual, `Read Committed`·기본 격리 수준, 재연결 전의 오래된 선택 거부를 확인했다. 다만 최종 설치본에서 이 실서버 화면 순서를 다시 실행하지는 않았다.

세 번째 격리 설치본에서 선택한 MariaDB 소스의 `Go to Driver` 버튼을 누르고 실제 `Ctrl+Alt+Left`·`Ctrl+Alt+Right`를 눌렀다. Data Sources와 Drivers 화면이 각각 뒤로·앞으로 바뀌었고, 재렌더 뒤 실제 `Escape`를 누르자 보조 창이 닫혔다. 이 기록은 `final3-go-driver/`, `final3-back-key/`, `final3-forward-key/`, `final3-escape-key/`에 있다. 이 검사 뒤 코드 검토에서 사용자 정의 JDBC 소스의 드라이버 경로 이력과 SQL로 처음 격리 수준을 바꾼 경우의 선택 표시를 보정했다. 해당 두 경로는 소스 시험으로 확인했으며 설치 화면에서 직접 재검사하지 않았다.

최종 `0.156.8` 설치 파일 SHA-256은 `ef60bcbc11e59dd0b106b9eac33228b941817459b8e180cee327cf75a3d0ace8`, 내장 `0.305.15` VSIX SHA-256은 `3deb6a41b33c94300511362482af4c4d2a67ab4b5f032fa9a1d68e80bf77bee3`다. 별도 폴더에 설치한 Workbench 해시는 패키지 기록의 `e7c15b7fa8899e080afd0ef80210512fff16a2f5089a2791b60230f9beda274f`와, 내장 확장 매니페스트 해시는 `bf607e9a5b93be6757b677bbdb1048c3b838c148c915abb20b0d3c55e0e9e2d6`와 일치했다. 이 최종 설치본에서 Database Explorer의 설정 버튼으로 Data Sources 창을 열고 실제 `Escape`로 닫았다. 기록은 `final4-open-dialog/`, `final4-escape-key/`에 있다. 관련 회귀 시험은 **486/486**, MySQL·MariaDB 관리형 콘솔 실서버 시험은 **2/2** 통과했다.

## 범위

Data Source Templates는 로컬 템플릿이고 원본에 보인 JetBrains Account 로그인 흐름과 다르다. Clouds와 DDL Mappings의 생성·편집은 없다. 사용자 정의 JDBC의 Go to Driver 왕복은 소스 시험만 거쳤다. SQL 콘솔 도구줄의 Explain Plan, Parameters, Settings, Playground, AI, schema 선택기가 빠져 있고 22px 행 높이도 원본과 다르다. 관리형 콘솔의 실행 계획은 현재 정확한 문서별 세션 대상으로 안전하게 연결되지 않아 보류했다. 전체 P0 동일 조건 화면 수락은 **0/322**다. 선택한 버튼·키 검사는 제품 전체 동등성 판정이 아니다.
