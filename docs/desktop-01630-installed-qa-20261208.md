# Desktop 0.163.0 설치본 비교 기록

2026-12-08. Code OSS 소스 커밋 `f2b73b74`의 Windows 설치 파일을 빌드하고 격리 프로필에 설치했다. 설치 파일 SHA-256은 `169bd293f124a77b479ff7892cb0783ebde1b50b2f1ff48de629c99487ab8b30`이다. [공개 빌드](https://github.com/Fenrindale/Rocketbrain/actions/runs/48023129709)가 성공했다. 이 후보는 아직 GitHub 릴리스에 게시하지 않았다.

| 화면 | 직접 확인한 결과 | 남은 검증 |
| --- | --- | --- |
| IntelliJ IDEA 2026.3 Java 탐색 | 공개 Maven 표본의 `greet` 호출을 Ctrl+클릭해 `Greeter.java`의 선언이 열렸다. | Rocketbrain의 같은 입력과 결과 수락 |
| Rocketbrain 0.163.0 Java 탐색 | 새 격리 프로필에서 JDK 25와 JDT LS를 설치하고 Maven 가져오기를 완료했다. Ctrl 호버는 링크와 선언 미리보기를 표시했다. 클릭 동작의 입력 이벤트 5개와 JDT 정의 응답 1건이 기록됐지만 편집기는 `App.java`에 남았다. 렌더러의 `referenceCount` 초기화 순서 오류를 소스 커밋 `d114682b`에서 고쳤다. | 수정 소스로 다시 빌드한 설치본에서 Ctrl 키를 유지한 호버→클릭과 열린 선언을 확인 |
| DataGrip 2026.3 MariaDB | 공개 일회용 MariaDB 11.4.8 서버의 연결 시험이 성공했다. Database Explorer에서 데이터 소스→스키마→테이블을 탐색하고, `SELECT d.name FROM departments d;`의 테이블명을 Ctrl 호버·클릭해 `departments (DDL)` 탭을 열었다. 첫 줄은 `-- auto-generated definition`이고 경로는 프로필→스키마→tables→departments로 끝났다. SQL은 실행하지 않았다. | 같은 서버·프로필·SQL에서 Rocketbrain 탭 제목, 첫 줄, 선택 위치와 경로 비교 |
| Rocketbrain 0.163.0 Database 진입 | Java에서 Database로 처음 전환할 때 모드별 최초 설정 안내가 표시됐다. MySQL 데이터 소스 추가는 별도 `Data Sources and Drivers` 창을 열고 폼을 렌더링했다. | 연결·스키마 선택·DDL 이동과 원본의 동일 입력 비교 |

원본과 Rocketbrain의 정식 P0 화면 관문 322개 중 동일 조건 수락은 **0개**다. 기존 기능표 216행의 상태는 구현 178·부분 구현 21·미구현 6·호스트 제공 11로 유지한다. 화면 기록은 공개 표본만 사용했고, 비밀번호와 로컬 시험 서버 설정은 Git에 넣지 않는다.
