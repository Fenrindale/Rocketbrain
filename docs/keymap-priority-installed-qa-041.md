# 0.41 설치본 단축키 확인

`test/keymap-priority-installed-041.cjs`는 Rocketbrain 설치본을 별도 사용자 프로필로 열고 Playwright로 실제 키를 누른다. 확장 API는 준비 상태와 결과를 관찰하는 데 사용한다. 단축키에 해당하는 명령을 API로 직접 실행하지 않는다.

## 실행

0.41 설치본의 `Rocketbrain.exe` 경로와 비공개 증거 폴더를 넣어 PowerShell에서 실행한다. DB 스크립트는 실행마다 소유권 표식이 붙은 일회용 서버를 띄우고 종료 후 제거한다.

```powershell
node test/keymap-priority-installed-041.cjs java 'D:\path\to\Rocketbrain.exe' 'D:\private\keymap-evidence' 0.41.0
node scripts/integration-mysql.js run test/keymap-priority-installed-041.cjs mysql 'D:\path\to\Rocketbrain.exe' 'D:\private\keymap-evidence' 0.41.0
node scripts/integration-db.js run test/keymap-priority-installed-041.cjs mariadb 'D:\path\to\Rocketbrain.exe' 'D:\private\keymap-evidence' 0.41.0
```

Java 시험에는 관리형 엔진의 현재 설정과 Maven/JUnit 4.13.2 의존성이 필요하다. 다른 관리형 엔진 설정 파일을 쓰려면 `RB_KEYMAP_JAVA_ENGINE_SETTINGS`에 절대 경로를 지정한다. 로컬 Playwright 런타임은 기존 설치본 시험과 같은 `test/helpers/browser-runtime.js`로 찾는다.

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

이 파일을 작성할 때는 0.40 설치본의 병렬 검증이 진행 중이라 GUI를 실행하지 않았다. `node --check`가 통과했고, 키 매핑·Database Explorer·Java 컨텍스트 실행 관련 소스 테스트는 39개 중 37개 통과, 실제 엔진 조건이 필요한 2개는 건너뛰었다. 0.41 설치본의 키 입력 합격 여부는 위 세 실행이 완료된 뒤 기록한다.
