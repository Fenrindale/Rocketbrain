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

이 기록에서 직접 누른 버튼은 Test Connection이다. 아래 네 동작은 원본 팝업에 표시된 것을 확인했다.

| 동작 | 공식 문서의 설명과 남은 확인 사항 |
| --- | --- |
| Copy | JetBrains는 연결 검사에서 얻은 통신 정보를 복사한다고 설명한다. 이 실패 사례에서 클립보드에 포함되는 필드, 순서, 줄바꿈은 실제 복사 후 비교해야 한다. [Data Sources and Drivers dialog](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) |
| Search Error | 대화상자 도움말에서 검색 대상, 전달하는 오류 문구, 결과가 열리는 위치를 확인하지 못했다. 원본 클릭 결과가 필요하다. [Data Sources and Drivers dialog](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) |
| Troubleshooting | 공식 도움말은 연결 실패 시 네트워크와 접속 설정 등을 점검하는 절차를 제공한다. 팝업의 이 버튼이 어느 페이지나 화면을 여는지는 직접 대조해야 한다. [Cannot connect to a database](https://www.jetbrains.com/help/datagrip/2026.3/connectivity-problems.html) |
| Specify Version | 팝업에 버전을 모른다는 표시가 나온 상태에서 보였다. 원본이 여는 선택 창, 연필 아이콘과의 관계, 선택값이 재검사·Apply·창 다시 열기에 미치는 영향은 미검증이다. 공식 문서의 JDBC 드라이버 선택은 별도의 General 설정이다. [Data Sources and Drivers dialog](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) |

## Rocketbrain 0.165.0 후보

설정 영역 하단의 Test Connection 옆에 오류 표시가 생긴다. 오류 표시를 누르면 결과를 다시 열 수 있다. Escape와 팝업 밖 클릭은 입력하던 폼을 유지한다. 다른 데이터 소스나 설정 탭을 고르면 이전 팝업이 닫힌다. 성공한 재검사에서는 이전 오류가 사라진다.

| 동작 | 이 후보의 동작 |
| --- | --- |
| Copy | DBMS, 버전, 사용 가능한 접속 주소와 SQLSTATE·드라이버 코드, 오류 설명을 복사한다. |
| Search Error | Google에서 DBMS와 SQLSTATE·오류 코드로 검색한다. 호스트·포트·사용자와 드라이버가 보낸 원문은 검색어에서 제외한다. |
| Troubleshooting | 기본 브라우저에서 DataGrip 공식 연결 문제 해결 문서를 연다. |
| Specify Version·연필 | MySQL·MariaDB 데이터 소스의 DBMS 버전을 입력하거나 비울 수 있다. Apply는 지정 버전을 프로필에 저장한다. 실제 연결에서 확인한 버전은 따로 보존한다. |

Search Error의 검색 서비스, 도움말 목적지와 버전 입력 후 동작은 이 후보의 구현 선택이다. 원본 팝업에서 네 동작을 직접 누르고, 같은 결과와 포커스·재시도·저장 범위를 확인하는 검사가 남았다.

MySQL 8.4.13과 MariaDB 11.4.8을 각각 새 시험 디렉터리와 포트에서 구동했다. 데이터 소스 대화상자의 실제 연결 처리 경로는 두 서버 모두 잘못된 암호에서 SQLSTATE 28000과 ER_ACCESS_DENIED_ERROR를 반환했다. 같은 프로필에서 올바른 암호로 다시 검사하면 서버 버전이 확인됐다. 서버를 정상 종료한 뒤에는 ECONNREFUSED가 반환됐고 이번 접속에서 관측한 버전과 SQLSTATE는 비어 있었다. 시험 암호와 접속 문자열의 인증 정보는 오류 보고서에 포함되지 않았다.

별도 창을 띄우지 않고 Edge의 실제 렌더러에서 제품 워크벤치를 실행해 마우스·키보드로 검사했다. 같은 996×757 크기의 접속 거부 사례에서 팝업 본체는 316×166px, Test Connection 버튼과의 간격은 9px였다. 복사, 바깥 클릭, Escape 뒤에도 원래 폼을 유지했다. 별도 동작 시험은 두 링크가 요청한 주소·검색어와 버전 입력·취소·재검사를 확인했다. 링크 검사는 외부 브라우저에 전달하는 요청까지만 실행했다. Windows 배포 설치본의 실제 창 위치와 DataGrip에서 네 동작을 누른 결과는 아직 대조하지 않았다.

같은 크기에서 General 탭의 기본 TCP 폼도 계측했다. MySQL·MariaDB 양쪽에서 Driver·Connection type·Host·Authentication·User·Password·Database·URL의 세로 중심은 각각 154.5, 193.5, 242.5, 293.5, 332.5, 371.5, 420.5, 486.5px였다. 원본 MySQL 캡처의 여덟 중심과의 차이는 최대 약 2px다. 700×456 창에서는 양쪽 모두 마지막 URL 입력까지 스크롤할 수 있었다.
