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
| MySQL·MariaDB | Ctrl+Alt+Shift+G | 새 테이블의 `CREATE TABLE` 문이 클립보드에 들어간다. |
| MySQL·MariaDB | Ctrl+Alt+Shift+B | 새 SQL 콘솔 편집기에 같은 테이블 DDL이 입력된다. |
| MySQL·MariaDB | Ctrl+D | 선택한 연결의 이름에 `(copy)`가 붙은 새 데이터 소스가 생기고 암호는 복제되지 않는다. |

각 실행은 `before.png`, 주요 단계 화면 캡처, `assertions.json`을 증거 폴더에 저장한다. 실패하면 `failure.json`과 `failure.png`를 저장한다. 사용자 프로필과 DB 연결 정보가 증거 폴더에 남을 수 있으므로 해당 폴더를 공개 저장소에 올리지 않는다.

## 현재 결과

0.41 후보의 첫 Java 실행은 키 입력 전에 격리 프로필의 테스트 런타임 파일이 없어 discovery에서 중단됐다. 비공개 실패 증거는 `research/captures/keymap-0410-candidate/keymap-041-java-o5tqTT`에 있다. 런타임 준비 선행 단계를 스크립트에 추가했고, 소스 구문 검사와 Java 테스트 통합·컨텍스트 실행 집중 검사 27건 중 24건 통과·3건 환경 조건 건너뜀·0건 실패를 확인했다. 수정 후 실제 설치본 키 입력은 다시 실행해야 판정할 수 있다.

두 번째 설치본 실행은 Java 엔진 준비와 테스트 5개 발견까지 진행됐다. 그러나 키 결과를 읽기 전에 Windows에서 시험 스크립트의 `monitor.json` 교체가 `EPERM`으로 막혔고, 이어서 읽기 중 JSON이 잘려 시험이 중단됐다. 비공개 증거는 `research/captures/keymap-0410-candidate-retry/keymap-041-java-QjxPOa`에 있다. 스크립트는 이제 완료된 번호별 불변 스냅샷만 읽고, 새 파일의 이름 변경이 일시적으로 막히면 한정 횟수 재시도한다. 실제 단축키 성공은 후속 설치본 재실행 전까지 미판정이다.

세 번째 설치본 실행은 Java 엔진 준비, JUnit Vintage 테스트 메서드 발견, 편집기 커서 위치 확인과 실제 `Ctrl+Shift+F10` 입력까지 진행됐으나 180초 안에 실행 보고서가 나오지 않았다. 비공개 증거는 `research/captures/keymap-0410-candidate-final/keymap-041-java-SAjHzO`에 있다. 정적 키 등록은 확인했지만 입력 이벤트·활성 컨텍스트·명령 처리 중 어느 단계에서 중단됐는지는 이 증거만으로 확정할 수 없다. 후속 시험은 실제 키 입력과 짧게 표시되는 알림, 활성 편집기·신뢰·작업 상태를 별도로 기록하도록 준비했다. 제품 동작과 키맵 합격 여부는 미판정이다.

소유 MySQL 8.4 서버에서는 `Ctrl+Shift+F5`와 `Ctrl+Alt+Shift+G`가 통과했으나 `Ctrl+Alt+Shift+B` 이후 새 SQL 파일이 생기지 않았다. 소유 MariaDB 11.4 서버에서는 앞의 세 키가 통과해 `console.sql`에 DDL이 입력됐으나, 이후 `Ctrl+D`로 `(copy)` 연결이 생기지 않았다. 두 실패 모두 최종 화면만으로 키 전달과 명령 내부 오류를 구분할 수 없다. 다음 실행은 각 키의 DOM 이벤트·포커스·일시적 알림을 기록한다. 비공개 증거는 `research/captures/keymap-0410-candidate-final`에만 보관한다. 세 모드의 전체 키맵 합격은 아직 0건이다.
