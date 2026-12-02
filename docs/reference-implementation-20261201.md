# 새 요구사항 구현 기록

2026년 12월 2일 후속 수정과 설치본 검증은 [Desktop 0.28.0 기록](desktop-0280-installed-verification-20261202.md)에 있다. 아래 내용은 0.27.0 당시의 범위와 미검증 항목을 보존한다.

2026년 12월 1일 요구사항 재점검 뒤의 **확장 0.181.0·Desktop 0.27.0** 기록이다. 기존 216개 기능 항목과 새로 분리한 6개 사용자 흐름은 그대로 유지한다. 최신 배포 설치본은 0.26.0이다. 0.27.0은 격리 설치본에서 아래 일부 진입만 직접 확인했으며 IntelliJ IDEA·DataGrip과의 동등성 판정은 아니다.

| 요구사항 | 현재 소스에서 연결한 시작과 결과 | 검증 | 남은 흐름 |
| --- | --- | --- | --- |
| `IDEA-WF-IMPORT-001` 프로젝트 가져오기 | 빈 Java 창의 Home에 Open·New·Clone·Import·최근 프로젝트를 표시한다. Maven·Gradle·Eclipse 및 빌드 파일 없는 Java 소스 폴더를 검토하고 실제 JDT 관찰에 따라 결과를 표시한다. Java Projects에서 일반 Java의 Sources Root 표시·해제와 관찰된 모듈을 검토한다. 중첩 Maven 리액터와 단순 정적 Gradle 모듈을 검토하고 하위 빌드 파일 변경 시 가져오기를 중단한다. | Java 가져오기·워크벤치 단위 테스트 통과. 복사한 Spring Maven·Gradle 단일 프로젝트와 별도 Spring Maven 리액터 3개 컴포넌트, Spring 앱을 포함한 Gradle 다중 프로젝트 2개 컴포넌트를 JDT LS 1.63.0·Temurin 25에서 확인했다. | Desktop 설치본의 UI 조작, 전체 New 마법사, Test Sources·Resources·Excluded 역할 편집, 동적 Gradle·복합 빌드·사용자 지정 모듈 경로의 정확한 결과. |
| `BOTH-WF-FIND-REPLACE-001` 찾기·바꾸기 | Edit > Find에서 현재 편집기와 파일 전체의 Find/Replace 명령을 열고 기존 Windows 키를 사용한다. Code OSS의 기본 검색 화면을 재사용한다. | 워크벤치 소스 테스트 통과. | JetBrains의 Find 결과창, 범위·미리보기·일괄 적용·Undo와 포커스의 설치본 대조. |
| `BOTH-WF-BOOKMARKS-001` 북마크 | F11/Ctrl+F11과 편집기·파일 트리·탭 메뉴에서 줄·파일·폴더 북마크를 추가한다. 두 모드의 View > Tool Windows에서 Bookmarks를 열고 목록 생성·이동·삭제와 문자 충돌을 처리한다. | 북마크 소스 테스트 통과. | gutter 직접 조작, 브랜치 전환, 설치본의 팝업·재시작 상태와 원본 배치 대조. |
| `DG-045` SQL 파일 실행 | DataGrip 모드의 Run > Run SQL Script, Database Actions, Files의 SQL 우클릭과 DB 탐색기 `SQL Scripts`에서 파일을 선택해 대상 검토 후 실행한다. 선택한 파일 우클릭은 파일 선택창을 다시 열지 않는다. | MySQL 8.4.13·MariaDB 11.4.8 격리 서버에서 SQL 스크립트 실행 테스트 각각 통과. | Database Script 구성 팝업의 위치·필드·Run 창과 새 메뉴의 설치본 검증. |
| `DG-023`,`DG-085` SQL Generator | 선택한 테이블·뷰의 `SQL Scripts > SQL Generator`와 Ctrl+Alt+G에서 서버 원본 DDL 또는 의존성을 검사한 재생 SQL을 미리 본다. 같은 원본을 재확인한 뒤 복사·편집기 열기·로컬 SQL 파일 저장을 제공한다. | SQL Generator 소스 테스트와 MySQL 8.4.13·MariaDB 11.4.8 격리 서버의 원본 DDL·재생 SQL 입력 검사 통과. | 여러 개체, 파일 분할·생성 옵션, 전체 DBMS 범위와 원본 대화창 구조·설치본 조작. |
| `DG-061`,`DG-096` 전체 행 검색 | DataGrip DB 탐색기의 선택이 현재 연결과 다르면 중단한다. 한 화면에서 Contains/Starts with/Ends with/Matches/LIKE, 열 범위, 대소문자, 테이블별 결과 제한과 현재 DB의 검색 범위를 고른다. 단일 열 FULLTEXT 인덱스는 서버 자연어 검색을 사용한다. | MySQL 8.4.13·MariaDB 11.4.8 격리 서버에서 일치 방식·인덱스·결과 제한 테스트 각각 통과. 한 화면의 입력·취소·검증 소스 테스트 3개 추가 통과. | 원본 팝업의 위치·구조와 Find 도구창의 클릭 가능한 행 이동, 다른 데이터 소스·DBMS. 현재 결과는 일반 결과 패널이다. |
| `DG-WF-PROJECT-001` DataGrip 프로젝트·Files | 새 프로젝트·열기·최근·폴더 첨부에서 현재 창/새 창/첨부를 선택한다. Files 트리에 프로젝트·첨부 폴더, 스크래치와 현재 SQL 콘솔을 표시하고 스크래치·콘솔을 만든다. | 프로젝트·Files 소스 테스트 통과. 0.27.0 격리 설치본에서 전용 오른쪽 Files 버튼과 트리 표시를 확인했다. | 전체 최근 프로젝트 이력, 데이터 로더·추출기·집계기, SQL 스크래치의 소스 연결, 프로젝트·파일 작업의 설치본 결과와 원본 창 배치. |
| `DG-067`,`DG-072` 파일을 표로 열기 | DataGrip Files와 편집기의 파일 우클릭에서 CSV·TSV를 `Edit as Table`로 열어 형식·헤더를 선택한다. 20행씩 편집하고 파일 변경을 다시 확인한 뒤 저장한다. XLSX는 시트·헤더 선택 후 읽기 전용 Data 화면으로 연다. | 파일 표 테스트 11개 통과. | 1 MiB/500행/200열 CSV·TSV와 8 MiB XLSX 제한, 행 추가·삭제, 사용자 구분자, 대량 파일·원본 화면 배치·설치본 조작. |
| `DG-FN-ORACLE-DEBUG-001` Oracle 루틴 디버깅 | 기존 Oracle Probe 소스에는 디버그 시작·중단점·Step·식 평가·Watch·Debug 어댑터가 있다. 이번에는 해당 경로의 테스트를 다시 확인했다. | Oracle 관련 테스트 80개 중 58개 통과, 22개는 Oracle Free 실행 경로 등이 없어 건너뜀. | 실제 Oracle Free, 권한·프로파일·오류 상태의 설치본 검증과 원본 DataGrip 디버거 화면 비교. |
| `DG-095` View 사용자 설정 | View > Appearance의 Toolbar·Status Bar·Main Menu·Navigation Bar, Full Screen·Zen·Distraction Free·Presentation·Compact를 전환한다. 표시 선택과 Compact 밀도는 재시작 시 복원한다. DataGrip Files·Bookmarks도 View > Tool Windows에 표시한다. | 워크벤치 소스 테스트와 0.27.0 격리 설치본의 Database Explorer·중앙 New Data Source·전용 Files 진입을 확인했다. | 오른쪽 OUTLINE 탭, Code OSS 동작 조합과 원본의 초점·배치 차이, 도구창별 보기 방식, 재시작 검증. |
| `BOTH-WF-FIRST-RUN-001` 첫 실행 설정 가져오기 | 두 모드의 새 프로필에서 Import Settings를 표시한다. Visual Studio Code 설정 프로필을 찾아 글꼴·들여쓰기·줄 바꿈 등 허용한 편집기 설정만 미리 본 뒤 적용한다. 원본이나 대상 설정이 검토 후 바뀌면 적용을 중단하고, 적용 중 오류가 나면 앞선 변경을 되돌린다. 키맵·확장·계정은 가져오지 않는다. JetBrains IDEs의 자동 가져오기는 아직 지원하지 않는다고 표시한다. 건너뛰기·수동 설정은 저장되며 첫 화면으로 이어진다. | 설정 파서·미리보기·오류 복구 5개와 첫 실행 화면 소스 테스트 통과. 0.27.0 격리 설치본에서 Skip Import와 별도 VS Code 프로필의 `editor.fontSize: 17` 미리보기·적용을 확인했다. | JetBrains 설정 실제 이전, 다른 VS Code 프로필 위치, 원본 선택 결과와 전체 첫 실행 흐름 대조. |

기존 `docs/feature-status.json`의 199개 구현·5개 부분 구현·12개 호스트 재사용은 **과거 제한 범위의 집계**다. 이번 작업으로 그 숫자나 400개 키맵 기록을 제품 동등성 점수로 바꾸지 않았다. 0.27.0 설치본에서 직접 누른 일부 버튼도 원본의 시작·취소·오류·결과와 전체 흐름을 대조하기 전에는 완료로 판정하지 않는다.

확장 0.181.0의 로컬 VSIX는 41개 파일의 내용 일치와 ZIP CRC 검사를 통과했다(SHA-256 `632009332b2e40973c78949c0d0620810ae487c18735e06745f76a2727c80dc5`). Desktop 0.27.0 설치 파일(SHA-256 `300a589c33692fb6cbc6c27cded59ad60f05f3afb6077701785076d1edfd0c34`)을 기존 0.26.0과 분리해 설치했다. [설치본 클릭·화면 근거](desktop-0270-installed-verification-20261201.md)

집중 소스 회귀 테스트는 213개 중 212개 통과, 실서버 전용 1개는 일반 실행에서 건너뛰었다. 별도로 Spring Maven·Gradle 단일 프로젝트와 Maven 리액터 3개·Gradle 다중 프로젝트 2개 컴포넌트를 JDT LS로 관찰했고, MySQL·MariaDB 격리 서버의 SQL Generator·행 검색·SQL 실행 시험을 통과했다. Oracle Probe는 80개 중 58개가 통과했고 실제 Oracle Free 실행이 필요한 항목 등 22개는 건너뛰었다.

원본 화면 근거는 Craft Anything CLI 0.6.1의 클린룸 캡처와 JetBrains 공식 설명서다. CLI로 최종 0.27.0 설치본의 첫 실행 화면도 다시 캡처했다. 기존 Windows UI Automation 관찰에서 JetBrains 내부 컨트롤은 노출되지 않았으므로 원본 내부 대화창을 클릭한 결과는 여전히 없다. 원본 코드나 UI 자산은 사용하지 않았다. [요구사항과 관찰 구분](reference-product-requirements-20261201.md)
