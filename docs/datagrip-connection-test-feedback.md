# DataGrip의 연결 테스트 실패 팝업

DataGrip 2026.3 Windows 설치본에서 MySQL 데이터 소스를 설정한 뒤 서버가 중지된 상태에서 **General → Test Connection**을 눌렀다. 아래 측정값은 Craft Anything CLI가 기록한 같은 창의 입력 직전·직후 PNG에서 얻었다. 창 크기는 996×757px이며 좌표 원점은 캡처 왼쪽 위다. 색상 경계와 글자 위치는 이 창 크기와 표시 배율에서의 비교 기준이다.

## 위치와 내용

팝업 본체는 `x=272–587`, `y=499–664`에 걸쳐 있다. 그림자와 꼬리를 제외한 크기는 **316×166px**다. 아래쪽 꼬리 끝은 `(430, 673)`이다. 하단 Test Connection 오른쪽에 빨간 오류 표시가 생겼고 그 중심은 약 `(416, 681)`이다. 창 배경과 General 입력란, 하단의 OK·Cancel·Apply는 계속 보였다.

| 표시 순서 | 관찰한 내용 | 글자 위치(px) |
| --- | --- | --- |
| 첫 줄 | 빨간 Failed, Copy, Search Error, Troubleshooting | y=519–531. 각 항목의 왼쪽 x는 289, 358, 398, 474 |
| DBMS와 대소문자 | MySQL 버전이 `(no ver.)`로 표시되고 옆에 연필 아이콘이 있다. 다음 줄에는 일반 식별자 `plain=mixed`, 구분자로 감싼 식별자 `delimited=exact`가 표시된다. | x≈289, y=547–578 |
| 오류 사유 | `Connection refused: connect.` | x=288, y=600–609 |
| 하단 동작 | Specify Version | x=300, y=634–646 |

실패 전후 이름·드라이버·연결 방식·호스트·포트·인증 방식·사용자·데이터베이스와 암호 저장 옵션은 같은 값으로 표시됐다. JDBC URL에 표시된 호스트·포트·데이터베이스도 같았다. 암호 칸은 마스킹 점에서 `<hidden>` 표시로 바뀌었다. 이 두 화면으로 암호 원문 유지나 프로필 저장 여부까지 확인할 수는 없다.

## 버튼을 눌렀을 때 확인할 사항

DataGrip 설치본에서 Test Connection과 실패 팝업의 Specify Version을 직접 눌렀다. 아래에는 클릭한 결과와 아직 표시만 확인한 동작을 함께 기록했다.

| 동작 | 공식 문서의 설명과 남은 확인 사항 |
| --- | --- |
| Copy | JetBrains는 연결 검사에서 얻은 통신 정보를 복사한다고 설명한다. 이 실패 사례에서 클립보드에 포함되는 필드, 순서, 줄바꿈은 실제 복사 후 비교해야 한다. [Data Sources and Drivers dialog](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) |
| Search Error | 대화상자 도움말에서 검색 대상, 전달하는 오류 문구, 결과가 열리는 위치를 확인하지 못했다. 원본 클릭 결과가 필요하다. [Data Sources and Drivers dialog](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) |
| Troubleshooting | 공식 도움말은 연결 실패 시 네트워크와 접속 설정 등을 점검하는 절차를 제공한다. 팝업의 이 버튼이 어느 페이지나 화면을 여는지는 직접 대조해야 한다. [Cannot connect to a database](https://www.jetbrains.com/help/datagrip/2026.3/connectivity-problems.html) |
| Specify Version | 버전을 모르는 실패 상태에서 누르면 부모 창 중앙에 376×162px의 별도 Database Version 창이 열린다. Enter database version 입력에 바로 포커스가 가고, 빈 입력에서는 OK가 비활성이다. Cancel을 누르면 자식 창이 닫히고 같은 연결 설정으로 돌아온다. 저장 후 재검사·Apply·창 다시 열기 및 연필 버튼과의 동작 비교는 남아 있다. 공식 문서의 JDBC 드라이버 선택은 별도의 General 설정이다. [Data Sources and Drivers dialog](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) |

## Rocketbrain 0.165.0 후보

설정 영역 하단의 Test Connection 옆에 오류 표시가 생긴다. 오류 표시를 누르면 결과를 다시 열 수 있다. Escape와 팝업 밖 클릭은 입력하던 폼을 유지한다. 다른 데이터 소스나 설정 탭을 고르면 이전 팝업이 닫힌다. 성공한 재검사에서는 이전 오류가 사라진다.

| 동작 | 이 후보의 동작 |
| --- | --- |
| Copy | DBMS, 버전, 사용 가능한 접속 주소와 SQLSTATE·드라이버 코드, 오류 설명을 복사한다. |
| Search Error | Google에서 DBMS와 SQLSTATE·오류 코드로 검색한다. 호스트·포트·사용자와 드라이버가 보낸 원문은 검색어에서 제외한다. |
| Troubleshooting | 기본 브라우저에서 DataGrip 공식 연결 문제 해결 문서를 연다. |
| Specify Version·연필 | 부모 창 가운데 Database Version 모달을 열고 입력에 포커스를 둔다. 새 값이 비어 있으면 OK는 비활성이다. Escape·Cancel·닫기는 입력을 버리고 이전 버튼으로 돌아간다. MySQL·MariaDB 데이터 소스의 수동 버전을 입력하거나 기존 값을 비울 수 있다. Apply는 지정 버전을 프로필에 저장한다. 실제 연결에서 확인한 버전은 따로 보존한다. |

Search Error의 검색 서비스, 도움말 목적지와 버전 입력 후 동작은 이 후보의 구현 선택이다. 원본에서 Copy·Search Error·Troubleshooting의 결과와 수동 버전을 입력한 뒤의 저장 범위를 확인하는 검사가 남았다.

MySQL 8.4.13과 MariaDB 11.4.8을 각각 새 시험 디렉터리와 포트에서 구동했다. 데이터 소스 대화상자의 실제 연결 처리 경로는 두 서버 모두 잘못된 암호에서 SQLSTATE 28000과 ER_ACCESS_DENIED_ERROR를 반환했다. 같은 프로필에서 올바른 암호로 다시 검사하면 서버 버전이 확인됐다. 서버를 정상 종료한 뒤에는 ECONNREFUSED가 반환됐고 이번 접속에서 관측한 버전과 SQLSTATE는 비어 있었다. 시험 암호와 접속 문자열의 인증 정보는 오류 보고서에 포함되지 않았다.

별도 창을 띄우지 않고 Edge의 실제 렌더러에서 제품 워크벤치를 실행해 마우스·키보드로 검사했다. 같은 996×757 크기의 접속 거부 사례에서 팝업 본체는 316×166px, Test Connection 버튼과의 간격은 9px였다. 복사, 바깥 클릭, Escape 뒤에도 원래 폼을 유지했다. 별도 동작 시험은 두 링크가 요청한 주소·검색어와 버전 입력·취소·재검사를 확인했다. 링크 검사는 외부 브라우저에 전달하는 요청까지만 실행했다. 이 렌더러 측정은 Windows 배포 설치본 비교와 구분한다.

같은 크기에서 General 탭의 기본 TCP 폼도 계측했다. MySQL·MariaDB 양쪽에서 Driver·Connection type·Host·Authentication·User·Password·Database·URL의 세로 중심은 각각 154.5, 193.5, 242.5, 293.5, 332.5, 371.5, 420.5, 486.5px였다. 원본 MySQL 캡처의 여덟 중심과의 차이는 최대 약 2px다. 700×456 창에서는 양쪽 모두 마지막 URL 입력까지 스크롤할 수 있었다.

## 원본에서 서버 재시도

동일한 초안에서 로컬 MariaDB 11.4.8을 가동하고 Test Connection을 다시 눌렀다. 실패 표시가 초록 체크로 바뀌고 해당 위치 위에 Succeeded 팝업이 열렸다. MySQL 드라이버로 MariaDB에 연결한 이 사례에서는 감지된 DBMS, 대소문자 처리, JDBC 드라이버와 버전, Effective version, Ping, SSL 및 Copy가 표시됐다. General 하단에는 MariaDB 방언을 사용할 수 있다는 안내가 나타났다. 같은 성공 팝업에서 Copy를 실제로 눌렀다. 클립보드가 갱신됐고 DBMS, Case sensitivity, Driver, Effective version, Ping, SSL의 순서를 확인했다. 실패 보고서의 복사 결과 및 방언 전환의 후속 동작은 별도 비교 대상이다.

## Windows 설치 후보

커밋 `5805ea85`에서 만든 0.165.0 설치 파일은 266,367,846바이트다. SHA-256은 `f8aa6ce2b2cbd2edd0e9532464186243743742eb24041665f434033a8b3022a2`다. Windows x64의 별도 폴더에 설치해 내장 확장 0.305.24와 Code OSS CLI 1.143.1을 확인했다. 설치된 워크벤치와 확장 매니페스트의 해시가 빌드 기록과 일치했다. [Windows 소스 빌드](https://github.com/Fenrindale/Rocketbrain/actions/runs/48101798984)

메뉴·Files·모달과 워크벤치 로컬 검사 491개가 통과했다. Windows PR 테스트는 4,283개가 통과했고 378개를 건너뛰었다. 0.164.0에서 발견한 탐색기 복원과 신뢰 창 입력 충돌, DDL에서 연 그리드의 편집·커밋은 이 설치본에서 다시 눌러 확인해야 한다. [Windows 테스트](https://github.com/Fenrindale/Rocketbrain/actions/runs/48101805132)
