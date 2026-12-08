# Desktop 0.163.0 설치본 비교 기록

2026-12-08. Code OSS 소스 커밋 `f2b73b74`의 첫 Windows 설치 파일을 격리 설치했다. SHA-256은 `169bd293f124a77b479ff7892cb0783ebde1b50b2f1ff48de629c99487ab8b30`이고 [공개 빌드](https://github.com/Fenrindale/Rocketbrain/actions/runs/48023129709)가 성공했다. 수정 소스 `b2867e8f`의 중간 설치 파일도 격리 설치했으며 SHA-256은 `69f5eaf523582847a9a22cfe17651eb2015b7b2cbf2a3320118cd76034b97507`이다. [수정 공개 빌드](https://github.com/Fenrindale/Rocketbrain/actions/runs/48047387836)가 성공했다. 최종 DDL UI 통합 설치본은 별도 빌드 중이며 이 후보는 아직 GitHub 릴리스에 게시하지 않았다.

| 화면 | 직접 확인한 결과 | 남은 검증 |
| --- | --- | --- |
| IntelliJ IDEA 2026.3 Java 탐색 | 공개 Maven 표본의 `greet` 호출을 Ctrl+클릭해 `Greeter.java`의 선언이 열렸다. | Rocketbrain의 같은 입력과 결과 수락 |
| Rocketbrain 0.163.0 Java 탐색 | 새 격리 프로필에서 JDK 25와 JDT LS를 설치하고 Maven 가져오기를 완료했다. Ctrl 호버는 링크와 선언 미리보기를 표시했다. 클릭 동작의 입력 이벤트 5개와 JDT 정의 응답 1건이 기록됐지만 편집기는 `App.java`에 남았다. 렌더러의 `referenceCount` 초기화 순서 오류를 소스 커밋 `d114682b`에서 고쳤다. | 수정 소스로 다시 빌드한 설치본에서 Ctrl 키를 유지한 호버→클릭과 열린 선언을 확인 |
| DataGrip 2026.3 MariaDB | 공개 일회용 MariaDB 11.4.8 서버의 연결 시험이 성공했다. Database Explorer에서 데이터 소스→스키마→테이블을 탐색하고, `SELECT d.name FROM departments d;`의 테이블명을 Ctrl 호버·클릭해 `departments (DDL)` 탭을 열었다. 첫 줄은 `-- auto-generated definition`이고 경로는 프로필→스키마→tables→departments로 끝났다. SQL은 실행하지 않았다. DDL 아래 새로고침 아이콘은 같은 탭을 유지했고 테이블 아이콘은 데이터 그리드 탭을 열었다. | 같은 서버·프로필·SQL에서 Rocketbrain 탭 제목, 첫 줄, 선택 위치·경로와 두 아이콘 동작 비교 |
| Rocketbrain 0.163.0 MariaDB 연결 | Java에서 Database로 처음 전환할 때 모드별 최초 설정 안내가 표시됐다. 별도 `Data Sources and Drivers` 창의 MySQL 폼에 공개 일회용 MariaDB 서버를 넣어 `Test Connection`이 `11.4.8-MariaDB`를 표시했다. 저장한 프로필은 재시작 뒤에도 남았고, 탐색기에서 스키마→테이블을 펼쳤다. 저장 직후 별도 창이 `Applying data sources…`에서 닫히지 않아 소스 커밋 `0f0d3180`에서 콘솔 열기 순서를 수정했다. | 수정 설치본에서 저장 직후 별도 창 닫힘과 콘솔 열림 확인 |
| Rocketbrain 0.163.0 SQL 정의 이동 | 관리형 콘솔의 미실행 `SELECT d.name FROM departments d;`에서 `departments`를 Ctrl 호버·클릭했다. 입력 기록 5/5 뒤 `departments (DDL) [RB Maria 01630]` 탭이 열리고 첫 줄 `-- auto-generated definition`과 서버 DDL이 표시됐다. 원본에서 보인 하단 객체 경로가 이 설치본에는 없어 소스 커밋 `cf38872c`에서 추가했다. 원본의 정리된 DDL과 달리 서버의 대문자·백틱·엔진 절 원문이 보였다. | 수정 설치본의 하단 경로·제목·툴바·DDL 형식과 원본의 동일 입력 비교 |
| Rocketbrain 0.163.0 중간 설치본 Java 탐색 | 기존 공개 Maven 프로필을 수정 설치본으로 재시작했다. `App.java`의 `greet` 호출에서 Ctrl 키를 유지한 호버→클릭 입력 5/5가 실행되고 `Greeter.java` 선언 탭이 열렸다. | 다른 Java 참조, 원본과 동일 창 크기·좌표의 수락 |
| Rocketbrain 0.163.0 중간 설치본 MariaDB 저장 | 별도 격리 프로필에서 공개 일회용 MariaDB 11.4.8 연결 시험에 성공했다. `OK`를 누른 뒤 보조 창이 사라졌고 `console.sql`이 메인 창에서 열렸다. 이전 설치본의 `Applying data sources…` 정지가 재현되지 않았다. | 최종 UI 통합 설치본에서 저장·탐색·DDL 진입 재확인 |
| Rocketbrain 0.163.0 UI 통합 설치본 DDL 진입 | 소스 `53a3a45c`의 격리 설치본에서 저장된 MariaDB 프로필과 7개 테이블을 다시 열었다. 미실행 공개 SQL의 `departments` Ctrl 호버는 테이블 설명과 DDL 이동 안내를 보였다. 연속 Ctrl 호버→클릭 입력 5/5 뒤 DDL 탭이 열리지 않았다. SQL 로그에 `Cannot set properties of undefined (setting 'managedOrigin')`가 기록돼 새 도구 행의 문서 연결 오류로 판정했다. | 오류 수정 소스로 다시 빌드·설치하고 동일 입력·DDL 두 버튼을 재검증 |

원본과 Rocketbrain의 정식 P0 화면 관문 322개 중 동일 조건 수락은 **0개**다. 위 SQL 탐색은 각 설치본에서 동작을 확인한 부분 비교이며 화면 좌표와 설정 조건을 통일한 수락 검사는 아니다. 기존 기능표 216행의 상태는 구현 178·부분 구현 21·미구현 6·호스트 제공 11로 유지한다. 화면 기록은 공개 표본만 사용했고, 비밀번호와 로컬 시험 서버 설정은 Git에 넣지 않는다.
