# 핵심 사용 흐름의 기능표 판정 감사

2026-12-06, 소스 기준 `065d1e4e`. `docs/feature-status.json`의 216행 가운데 사용자가 반복해서 지적한 프로젝트 가져오기, Java Ctrl+클릭, 데이터 소스 연결·탐색기를 확인했다. 아래의 **소스 경로**, **과거 설치본 입력**, **원본과 같은 조건의 수락**은 서로 다른 증거다. Windows 잠금 해제 통보를 받지 않아 이번 감사에서 원본·Rocketbrain GUI에 새 입력을 보내지 않았고, 실제 Enterprise 자격 증명·비공개 저장소도 열지 않았다. 이 문서는 상태 판정의 해석과 수정 제안을 남긴다. 기능표의 상태·가중 수치는 변경하지 않았다.

## 프로젝트 열기·가져오기·Enterprise Clone

| 단계 | 현재 연결과 경계 |
| --- | --- |
| 화면 진입 | [Home Open/New/Clone](../desktop/workbench/rocketbrainTitlebar.ts#L7904), [프로젝트 메뉴 Import](../desktop/workbench/rocketbrainTitlebar.ts#L9296), [File 메뉴 Import](../desktop/workbench/rocketbrainTitlebar.ts#L10453), [Clone 대화창](../desktop/workbench/rocketbrainTitlebar.ts#L6218)이 명령으로 이어진다. |
| 입력·백엔드 | [Clone 명령](../src/git/clone-vscode.js#L660)은 요청·인증을 검증한 뒤 Git 복제를 실행한다. [Clone 후 열기](../src/git/clone-vscode.js#L730)는 Java 프로젝트 열기 명령에 넘긴다. [가져오기](../src/java/project-import-vscode.js#L770)는 선택·신뢰·빌드 모델 검토·JDK/JDT 준비를 처리한다. |
| 결과 | [JDT 결과 검토](../src/java/project-import-vscode.js#L1119)는 모듈·소스 루트가 빠지면 `review-required`로 반환한다. [폴더만 열기](../src/java/project-import-vscode.js#L1610)는 사용자 선택이며, [결과도 `opened`, `model: folder`](../src/java/project-import-vscode.js#L1635)이다. 이 결과를 Java 모델 가져오기 성공으로 세면 안 된다. Clone 역시 `opening`, `imported`, `source-indexed`, `review-required` 등을 [구분해 전달](../src/git/clone-vscode.js#L774)한다. |
| 실행 근거 | [초기 Clone·Import 소스 검토](clone-import-source-round-20261202.md)는 소스·모의 테스트·설치 영수증과 실제 설치본 클릭을 명시적으로 분리한다. [가져오기 여정 감사](idea-import-navigation-journey-audit-20261203.md)는 대형 Enterprise 프로젝트의 JDT 모델 관찰을 보고하지만, Clone→신뢰→모델 선택→JDK·빌드→첫 정의 이동→재시작을 같은 설치본·원본 입력으로 완주한 기록은 없다. |

`IDEA-001`과 `IDEA-071`은 이미 `partial`이며 이 연속 흐름의 미수락을 남겨 두었다. `IDEA-002`의 `implemented`는 관찰한 프로젝트의 트리·생성 소스·모듈 의존성에만 적용된다. `IDEA-051/052/069/070`도 각각 Spring Initializr, starter 편집, Maven 작업, Gradle 작업의 제한된 범위에 대한 판정이다. 이 다섯 `implemented` 행을 합쳐 일반 프로젝트 가져오기나 GitHub Enterprise Clone 완료로 해석할 수 없다. 특히 `IDEA-001.remaining`의 “0.28.1 Clone은 Code OSS Quick Pick”은 **과거 설치본 관찰**이고 현재 소스에는 중앙 Clone 대화창이 있다. 이 문장은 과거 버전 설명으로 옮기거나 현재 미검증 사항으로 다시 써야 한다.

## Java Ctrl+클릭 선언 이동

| 단계 | 현재 연결과 경계 |
| --- | --- |
| 입력 | [Code OSS 제스처 패치](../desktop/patch-workbench.cjs#L169)는 Windows Java 편집기의 Ctrl+클릭을 고정하고 Java의 결과 없음 메시지를 활성화한다. 링크·클릭·명령·편집기 열림은 [단계별 진단](../desktop/patch-workbench.cjs#L198)으로 기록한다. |
| 제공자 | [시작 제공자](../src/java/startup.js#L66)는 모드·신뢰·엔진 상태를 확인하고 JDT 기동을 기다린다. [JDT 정의 중개](../src/java/index.js#L440)는 소스 전용 색인 또는 JDT 정의 응답을 반환한다. 문서 변경·취소·시간 초과·제공자 부재에서는 결과가 없을 수 있다. |
| 화면 결과 | 제스처가 반환한 위치는 Code OSS의 정의 이동과 편집기 열기로 이어진다. [원본 한 사례 관찰](idea-ctrl-click-observation-20261202.md)은 Ctrl+호버 미리보기, 선언 탭 이동, 뒤로 가기를 확인했다. 원본의 전체 팝업·후보 선택과 동일하다는 증거는 아니다. |
| 설치본 근거 | [0.41 대형 프로젝트 검사](java-enterprise-navigation-observation-0410.md)에서 빠른 Ctrl+클릭 3건은 선언·복귀까지 성공했고, 600ms 호버 후 3건 중 2건은 도움말 요소가 클릭을 가려 이동에 실패했다. [후속 패키지 검증](desktop-0410-package-verification-20261203.md)은 Java Projects가 처음 0/0이었다가 메타데이터 시간 초과와 재시도 뒤 16개 프로젝트·44개 소스 루트로 채워졌음을 기록한다. |

`IDEA-015`의 `partial`은 유지하는 것이 정확하다. 3건의 빠른 입력 성공은 사용자의 모든 클릭 실패 보고를 같은 프로필에서 재현·해결했다는 뜻이 아니다. 반대로 기존 보고만으로 현재 소스의 Ctrl+클릭이 전부 실패한다고 단정할 수도 없다. 긴 호버, 오버로드·다중 후보, 실제 사용자 프로필, 원본과 같은 입력·팝업 대조가 수락 조건이다.

## DataGrip 연결·탐색기

| 단계 | 현재 연결과 경계 |
| --- | --- |
| 화면 진입 | [빈 Database 화면의 빠른 연결](../desktop/workbench/rocketbrainTitlebar.ts#L12481), [Data Sources and Drivers 창](../desktop/workbench/rocketbrainTitlebar.ts#L2954), [Test/OK/Cancel/Apply](../desktop/workbench/rocketbrainTitlebar.ts#L4618)가 있다. 공급자가 표시되어도 비활성인 빠른 행이 있으므로 목록 표시만으로 연결 가능으로 세면 안 된다. |
| 세션·백엔드 | [dialogOpen/dialogAction](../src/db/connection-profiles-vscode.js#L572)이 세션을 만들고 버튼을 처리한다. [Test](../src/db/data-source-dialog-session.js#L818)는 공급자 백엔드를 호출하고, [프로필 manager](../src/db/connection-profiles.js#L400)가 MySQL·MariaDB 인증·저장·연결을 처리한다. |
| 결과·탐색기 | [확장 등록](../src/extension.js#L115)이 저장 연결 트리를 [Database Explorer 트리](../src/db/database-explorer-tree.js#L13)에 붙인다. [실제 MySQL 연결](../src/database-workbench.js#L571)은 메타데이터를 읽고 스키마를 바꾼다. [Database Explorer view](../src/database-workbench.js#L1919)는 별도의 `rocketbrain.connections` view와 구분된다. |
| 실행 근거 | [0.94 데이터 소스 7관문 감사](datagrip-data-source-seven-gate-audit-094.md)는 MySQL·MariaDB의 세션 모델 Test→Apply→Cancel→재열기 실서버 성공을 기록하지만 설치본 버튼 검사로 취급하지 않는다. [0.42 실제 MySQL 화면 비교](datagrip-central-table-live-pair-20261203.md)는 양쪽의 서버 반영을 확인했고 그리드 편집·제출 흐름과 배치 차이도 기록했다. [0.42 설치본 패키지 검증](desktop-0420-package-verification-20261203.md)은 MySQL·MariaDB 중앙 탭과 결과를 제한된 입력으로 확인했다. |

`DG-001`의 `implemented`는 MySQL 시험 서버 연결·결과 타입과 명시된 연결 진입점에, `DG-002`의 `implemented`는 MariaDB 엔진별 메타데이터에 한정한다. `DG-001.verification`의 MySQL 8/9 시험 서술만으로 그 행에 함께 적힌 Database 헤더·Connections 헤더의 현행 설치본 클릭을 증명하지는 못한다. 그 화면 진입의 별도 과거 확인은 [UI 도달성 감사](ui-reachability-audit.md)에 있다. `DG-003`의 여러 공급자 지원과 `DG-095`의 전체 화면 구성은 이미 `partial`이다. [공급자 7관문 감사](datagrip-data-source-seven-gate-audit-094.md)의 원본·설치본 동일 조건 수락은 당시 **0/357**이었으며, 이후 소스 확장이 그 과거 수치를 자동으로 바꾸지 않는다. 공급자 메뉴의 행, 일반 JDBC 설정, 데모·클라우드 비활성 행을 실제 연결·탐색·그리드 지원으로 합산하면 과장이다.

## 기능표에 반영할 판정

| 행 | 현재 → 권장 | 근거와 조치 |
| --- | --- | --- |
| `IDEA-001`, `IDEA-071` | `partial` → `partial` | 전체 가져오기 여정은 미수락. `IDEA-001.remaining`의 0.28.1 Quick Pick 문장은 과거 관찰로 분리한다. |
| `IDEA-002`, `IDEA-051/052/069/070` | `implemented` → `implemented` | 각 행의 제한된 구현 범위는 과거 실행 근거가 있다. 일반 가져오기 수락으로 합산하지 않도록 경계 문구를 유지한다. |
| `IDEA-015` | `partial` → `partial` | 빠른 클릭 성공과 긴 호버 실패가 함께 있다. 동일 사용자 프로필·원본 화면 검사는 남았다. |
| `DG-001`, `DG-002` | `implemented` → `implemented` | 각 엔진의 제한된 기능 근거를 인정한다. `DG-001.verification`에는 연결 UI 클릭 근거와 백엔드 시험 근거를 구분해 적는 것이 좋다. |
| `DG-003`, `DG-095` | `partial` → `partial` | 공급자별 기능과 DataGrip 화면 배치·입력 흐름의 동일 조건 수락은 완료되지 않았다. |

상태 변경을 제안하지 않는다. 이 감사의 발견은 기존 행의 **범위와 증거 연결**을 정정하는 데 있다. 별도로 `summary.partial`은 17인데 `summaryScope`는 “부분 제공되는 14행”이라고 적어 수치가 맞지 않는다. `summaryScope` 문구를 17행으로 맞추되 상태·가중 점수를 재계산한 것처럼 표현하지 않아야 한다. 기능표의 `referenceProgress.percent`가 `null`인 것은 UI·팝업·연속 흐름의 동등성 비율을 216행 수로 측정할 수 없다는 현재 원칙과 일치한다.
