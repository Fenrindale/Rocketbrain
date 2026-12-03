# 0.41 설치본 단축키 확인

`test/keymap-priority-installed-041.cjs`는 Rocketbrain 설치본을 별도 사용자 프로필로 열고 Playwright로 실제 키를 누른다. 확장 API는 준비 상태와 결과를 관찰하는 데 사용한다. 단축키에 해당하는 명령을 API로 직접 실행하지 않는다.

## 실행

0.41 설치본의 `Rocketbrain.exe` 경로와 비공개 증거 폴더를 넣어 PowerShell에서 실행한다. DB 스크립트는 실행마다 소유권 표식이 붙은 일회용 서버를 띄우고 종료 후 제거한다.

```powershell
node test/keymap-priority-installed-041.cjs java 'D:\path\to\Rocketbrain.exe' 'D:\private\keymap-evidence' 0.41.0
node scripts/integration-mysql.js run test/keymap-priority-installed-041.cjs mysql 'D:\path\to\Rocketbrain.exe' 'D:\private\keymap-evidence' 0.41.0
node scripts/integration-db.js run test/keymap-priority-installed-041.cjs mariadb 'D:\path\to\Rocketbrain.exe' 'D:\private\keymap-evidence' 0.41.0
```

Java 시험에는 관리형 엔진의 현재 설정과 Maven/JUnit 4.13.2 의존성이 필요하다. 격리 프로필에는 Java 테스트 런타임이 처음부터 없으므로 스크립트가 제품의 `rocketbrain.java.testing.install` 명령으로 독립 테스트 런처를 준비한 뒤 discovery를 시작한다. 이 단계는 시험 대상 단축키 명령을 호출하지 않는다. 공식 아티팩트 다운로드·해시 검증·JDK 컴파일 시간이 첫 실행에 추가된다. 다른 관리형 엔진 설정 파일을 쓰려면 `RB_KEYMAP_JAVA_ENGINE_SETTINGS`에 절대 경로를 지정한다. 로컬 Playwright 런타임은 기존 설치본 시험과 같은 `test/helpers/browser-runtime.js`로 찾는다.

## 합격 기준

| 모드 | 실제 입력 | 확인할 결과 |
| --- | --- | --- |
| Java | Ctrl+Shift+F10 | 커서가 놓인 `passesAtCaret` 테스트가 실행되고 성공 1건, 실패 0건을 보고한다. |
| MySQL·MariaDB | Ctrl+Shift+F5 | 연결 후 외부에서 새로 만든 테이블이 Explorer 메타데이터에 나타난다. |
| MySQL·MariaDB | Ctrl+Alt+Shift+G · 소스 선택 | 새 테이블을 포함한 스키마 DDL이 클립보드에 들어간다. |
| MySQL·MariaDB | Ctrl+Alt+Shift+G · `people` 선택 | `people` 테이블·인덱스 DDL만 복사되고 다른 테이블·트리거는 빠진다. |
| MySQL·MariaDB | Ctrl+Alt+Shift+B · `people` 선택 | 새 SQL 콘솔에 같은 테이블 DDL이 입력된다. 소스 선택에는 이 키 동작이 없다. |
| MySQL·MariaDB | Ctrl+D · 소스 선택 | `[2]` 이름의 미저장 복제 초안이 중앙 설정창에 열린다. Cancel로 폐기하고 다시 실행해 이름 변경·Apply·Close 뒤에만 암호 없는 새 소스가 남는다. |

각 실행은 `before.png`, 주요 단계 화면 캡처, `assertions.json`을 증거 폴더에 저장한다. 실패하면 `failure.json`과 `failure.png`를 저장한다. 사용자 프로필과 DB 연결 정보가 증거 폴더에 남을 수 있으므로 해당 폴더를 공개 저장소에 올리지 않는다.

## 현재 결과

격리 설치한 0.41.0 후보에서 Java `Ctrl+Shift+F10`을 실제로 눌러 `passesAtCaret` JUnit 테스트 1건 성공·0건 실패를 확인했다. 키 입력은 활성 `.native-edit-context`에 도착했고 Code OSS가 소비했다. 이전 Java 실패는 격리 프로필의 테스트 런타임 준비 누락, Windows 모니터 파일 교체 경합, 읽기 전용 IME 보조 textarea를 누른 시험 코드 문제였다. 최종 비공개 증거는 `research/captures/keymap-041-java-native-focus-final/keymap-041-java-1Hc83L`에 있다.

같은 후보에서 소유 MySQL 8.4.13과 MariaDB 11.4.8 서버의 DB 키 여섯 동작을 실제로 눌러 모두 통과했다. 소스 새로고침, 소스 범위 DDL 복사, `people` 테이블 범위 DDL 복사·콘솔 입력, 복제 초안 Cancel 폐기·이름 변경 Apply 저장을 각각 확인했다. `keypress-diagnostics.json`에는 모든 키가 Database Explorer 트리에서 소비된 기록이 있다. 비공개 증거는 MySQL `research/captures/keymap-0410-dbqa-mysql-retry3/keymap-041-mysql-p4IWy4`, MariaDB `research/captures/keymap-0410-dbqa-mariadb/keymap-041-mariadb-LorDac`에 있다.

MySQL 합격 실행에는 새로고침 직후 소스를 다시 클릭하면서 `Wait for the current database operation first.` 알림이 잠깐 나타났다. 후속 시험 코드는 이미 선택·포커스된 노드를 불필요하게 다시 클릭하지 않도록 바뀌었고, 이 알림의 소멸 여부는 새 빌드에서 재검증해야 한다. MariaDB 합격 실행에는 같은 알림이 없었다. 현재 설치본에서 테이블을 한 번 클릭하면 미리보기 SQL 편집기가 포커스를 가져가므로, TABLE 단축키 검사는 미리보기가 열린 뒤 탐색기로 포커스를 명시적으로 되돌려 눌렀다. 원본 DataGrip의 단일 클릭은 테이블 행 선택만 하므로 이 제품 UI 차이는 별도 수정·재검증 대상이다.

## 소스 검사 범위

관련 테스트 5개 파일을 순차 실행해 소유 MySQL·MariaDB 연결 검사를 포함한 148건이 통과했다. main 재배치 뒤 DB 서버를 띄우지 않는 관련 4개 파일은 145건 통과했고, 요구사항 검수표 216건과 공개 파일 감사도 통과했다.

전체 649개 테스트 파일을 기본 병렬도로 실행한 한 차례 검사는 종료 코드 1이었다. 출력 한도로 최종 실패 총수는 집계하지 못했으며, 최소 7개 실패 항목이 보였다. 대표 사례는 여러 소유 DB 서버의 시작·fixture helper 제한 시간 초과와 Windows 임시 Git 검색 폴더의 `ENOTEMPTY` 경합이다. 이 실행만으로 새 제품 결함의 유무를 판정하지 않는다. 최종 통합 HEAD의 전체 소스 게이트는 별도 CI 결과로 확인한다.
