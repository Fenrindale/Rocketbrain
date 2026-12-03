# Microsoft SQL Server: 저장 프로필에서 결과까지의 소스 경로

기준: `codex/sqlserver-provider-047`, 시작점 `5e6440c4`. 대상 원장 항목은 `DG-PROV-CONNECT-019`의 제한된 **Default TCP + User & Password + 로컬 Microsoft JDBC JAR** 분기다. [DataGrip 2026.3 SQL Server 문서](https://www.jetbrains.com/help/datagrip/2026.3/microsoft-sql-server.html)는 설정 창에서 연결을 시험·저장한 뒤 Database Explorer에서 소스를 찾고, 소스의 `F4`로 기본 콘솔을 열며, 객체를 두 번 눌러 데이터 편집기를 여는 흐름을 설명한다. 원본 제품의 코드나 자산은 사용하지 않았다.

## 확인하고 연결한 단절

0.44 소스는 SQL Server 프로필의 Test·Apply와 Explorer **첫 노드**까지만 구현했다. 노드를 눌러 승인된 저장 프로필을 열거나 객체·콘솔·결과를 얻을 수 없었다. 이번 소스는 다음 순서로 잇는다.

1. 빈 Explorer의 Microsoft SQL Server 빠른 행에서 중앙 설정 창을 연다. 저장 프로필의 revision과 승인된 Microsoft 드라이버 JAR을 확인하고, 암호를 한 번 입력받아 JDBC 카탈로그를 읽는다. 제품 이름과 선택한 데이터베이스를 검사한다. 암호는 작업 영역 저장소에 넣지 않고 세션 메모리에만 둔다. 연결 해제·프로필 변경·확장 종료 때 버린다.
2. Explorer의 열린 프로필 아래에 콘솔·테이블/뷰·컬럼을 표시한다. 객체는 카탈로그의 이름과 세션 ID가 일치할 때만 연다. SQL Server의 대괄호 식별자 이스케이프를 사용한다.
3. 테이블/뷰를 누르면 최대 500행의 SELECT 결과를 기존 중앙 읽기 결과 탭에 표시한다. 콘솔은 편집 가능한 SQL 문서로 열며, 기존 `Ctrl+Enter` 실행 명령에서 이 문서의 세션을 우선 찾아 하단 결과에 표시한다. 탐색기의 Run Current Query 항목으로도 실행할 수 있다. SQL Server 쿼리는 단일 SELECT로 제한하고 원격 행 집합 함수·시퀀스 증가식·수정문을 거부한다.
4. 공용 JDBC worker가 Microsoft 드라이버에 대해 지원하지 않는 `setReadOnly(true)`를 호출하던 경로를 수정했다. [Microsoft의 JDBC 설명](https://learn.microsoft.com/en-us/sql/connect/jdbc/reference/setreadonly-method-sqlserverconnection?view=sql-server-ver17)에 따르면 이 메서드는 지원되지 않는다. SQL Server 분기에서는 트랜잭션을 열고, 실행 뒤 롤백한다. **서버가 읽기 전용을 강제하는 것은 아니다.** 이 기능의 수정 방지는 클라이언트의 제한된 SELECT 검사와 대상 계정 권한에 의존한다.

## 검증과 원장 상태

| 구간 | 이 브랜치의 근거 | 상태 |
| --- | --- | --- |
| 프로필 저장·재열기·Explorer/객체·콘솔 결과 연결 | 소스 검사, 모의 어댑터 및 workbench 명령 시험 | 소스 부분 구현 |
| Microsoft 드라이버의 읽기 작업 진입 | worker Java 컴파일, 공식 JDBC 메서드 문서 확인 | 실접속 미검증 |
| 실제 SQL Server의 인증·TLS·카탈로그·SELECT·성능 | 소유한 일회용 서버와 승인 JAR이 이 작업에 제공되지 않음 | 미검증 |
| 원본 DataGrip와 설치본의 같은 입력/팝업/결과 | Windows 잠금 해제 알림 전이므로 새 GUI 입력 없음 | 미관찰·미검증 |

Craft Anything CLI는 `--version`으로 `0.6.1`만 확인했다. 원본·설치본의 새 캡처와 입력은 하지 않았다. 중앙 SQL Server의 URL only·Instance·SSO·jTds·SSH·사용자 정의 인증서·다른 스키마 선택·쓰기/그리드 편집·소스 `F4` 기본 콘솔 등은 이번 범위에 포함하지 않는다. 따라서 `DG-PROV-CONNECT-019`의 공급자 7관문 완료 또는 전체 지원으로 계산하지 않는다. 기존 [0.44 기록](sqlserver-central-source-044-20261203.md)은 당시 시점의 기록으로 남긴다.
