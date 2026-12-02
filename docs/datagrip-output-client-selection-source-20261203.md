# Database Output client selection: source check (2026-12-03)

DataGrip 2026.3의 [Database Output](https://www.jetbrains.com/help/datagrip/database-output-tool-window.html)은 Output, Result, Query Plan을 같은 도구창에 놓고 오른쪽 목록에서 데이터 소스별 클라이언트를 고른다. 기본 선택은 현재 편집기를 따라가며, 목록에서 클라이언트를 골라도 편집기 자체를 바꾸지는 않는다. `Manage Sessions`는 [Services](https://www.jetbrains.com/help/datagrip/services-tool-window.html)로 이어진다. 이 문서 확인은 공식 설명을 근거로 한 것이며 원본 설치본 입력 관찰은 아니다.

Rocketbrain의 Services에서 SQL 클라이언트의 `Open Output`을 누르면 현재 소스 revision, 세션 connection ID, 클라이언트 URI를 다시 확인하고 그 클라이언트 ID를 하단 Database Output에 전달한다. 이전 실행이 있으면 그 클라이언트의 로그를 선택한다. 결과 탭이 닫혀도 보관된 로그는 선택할 수 있다. 새 SQL 클라이언트라면 빈 Output을 보여 주고 첫 실행도 같은 세션·파일 클라이언트 ID로 표시한다. 한 SQL 파일을 다른 세션에 연결해도 이전 세션의 출력과 합치지 않는다. 테이블 클라이언트는 결과 ID와 세션 ID가 함께 맞아야 하며 같은 세션의 다른 테이블 결과와 출력 ID를 공유하지 않는다. Output 목록은 데이터 소스 이름별로 묶이며 이름은 HTML로 해석하지 않는다. 소스·세션 노드의 `Open Output`은 도구창만 연다.

`test/db-services.test.js`는 정확한 SQL 클라이언트 전달과 오래된 소스 거부를 확인한다. `test/database-output.test.js`는 다른 SQL 클라이언트의 출력 분리, 새 클라이언트의 빈 상태와 첫 실행, 같은 파일의 세션 재연결, 결과 탭이 사라진 뒤 남은 로그 선택, 같은 세션의 테이블 출력 분리 및 테이블 결과의 세션 확인을 검사한다. `test/results.test.js`는 실제 브라우저 DOM의 데이터 소스별 목록 표시와 HTML 유사 이름 처리까지 확인한다. 집중 검사는 2026-12-03에 통과했다.

로그는 메모리에 최근 60개, 실행 계획은 최근 8개만 보관한다. 같은 이름의 다른 데이터 소스는 현재 목록에서 한 묶음으로 보일 수 있다. SQL 편집기의 연결 세션을 바꾸는 전체 UI, 여러 실행 계획의 개별 탭, [Output and Results 설정](https://www.jetbrains.com/help/datagrip/output-and-results.html)의 전체 옵션은 아직 원본과 같지 않다. 원본 DataGrip과 Rocketbrain 설치본을 같은 SQL 파일·세션에서 눌러 비교한 증거는 아직 없다.
