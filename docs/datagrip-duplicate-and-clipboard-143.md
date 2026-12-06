# DataGrip 데이터 소스 복제와 클립보드 가져오기

2026-12-06 소스 구현 범위. [DataGrip 2026.3의 Data sources](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html)는 같은 프로젝트의 Duplicate가 비밀번호까지 보존하고, 다른 IDE로 옮기는 클립보드 XML에는 비밀번호가 들어가지 않아 대상에서 다시 입력한다고 구분한다. URL only 연결 문자열에 자격 정보가 들어 있으면 XML에 남을 수 있다는 조건도 있다. 아래 변경은 이 세 경로를 따로 취급한다.

| 경로 | Rocketbrain 현재 소스 동작 | 확인 경계 |
| --- | --- | --- |
| Data Sources and Drivers의 Ctrl+D/복제 | MySQL·MariaDB 저장 소스에서 `[2]` 미저장 초안을 열고 Apply/OK 때 원본과 별도 ID·비밀 저장 키로 비밀번호를 복제한다. Cancel은 저장하지 않는다. 세션 및 재시작까지 저장하는 암호는 원래 유효기간만 따른다. | 서버 주소·사용자·보안 경로가 바뀌면 기존 비밀번호를 전달하지 않고 새 입력을 요구한다. 원본 DataGrip과 설치본 동일 입력은 미검증. |
| Database Explorer의 직접 복제 | 같은 프로젝트의 저장 소스를 새 ID로 복제해 편집 화면을 연다. 저장된 비밀번호는 별도 키에 복제한다. | MySQL 8.4.13·MariaDB 11.4.8 임시 서버에서 중앙 대화상자 복제·비밀번호 없는 재시험과 전역 복제 범위를 확인했다. 직접 Explorer 버튼 입력은 잠금 해제 후 검사한다. |
| 다른 IDE로 복사할 소스의 Ctrl+C/Copy Data Source | 프로젝트·전역 범위의 기본 TCP MySQL·MariaDB 소스를 비밀번호 없는 단일 LOCAL XML로 복사한다. URL·보안·세션·쓰기 보호처럼 현재 XML 왕복으로 보존할 수 없는 설정은 복사 전에 거부한다. | 붙여넣기는 프로젝트 범위의 새 소스로 검토한다. Rocketbrain 파서의 왕복 시험은 통과했지만 원본 DataGrip이 이 XML을 받아들이는지는 미검증이다. |
| 다른 IDE에서 복사한 소스 붙여넣기 | Database Explorer의 New > Import from Clipboard, 우클릭 Copy/Paste > Paste Data Source, Ctrl+V가 MySQL·MariaDB 단일 LOCAL XML을 중앙 검토 초안으로 연다. 새 UUID·충돌 없는 이름을 쓰며 비밀번호 정책은 Never다. Cancel·거부된 XML은 저장하지 않는다. | 실제 DataGrip이 복사한 XML의 전체 형태는 아직 관찰하지 않았다. 사용자 정보 또는 비밀번호가 URL이나 XML 요소에 있는 경우와 미지원 옵션은 거부한다. PostgreSQL 등 다른 DBMS는 이 경로에서 지원하지 않는다. |

저장값·화면 상태·클립보드 검토 결과에 비밀번호 값을 넣지 않는다. [실서버 재현 스크립트](../test/connection-copy-live-143.js)는 두 엔진의 소유 임시 서버를 종료까지 관리하며, 소스 테스트는 Cancel/Apply, 비밀 키 분리, 세션 수명, 잘못된 XML·주소·메모 검사를 다룬다. 이 결과는 원본 화면·설치본 포인터 입력 수락을 대신하지 않는다. [상세 P0 조건 차분](p0-acceptance-delta-143.md)은 같은 창의 아직 빠진 컨트롤을 별도로 기록한다.
