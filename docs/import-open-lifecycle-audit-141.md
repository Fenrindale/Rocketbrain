# 가져오기·열기 수명주기 정적 재점검

2026-12-06, Rocketbrain `273cefba` 기준. IntelliJ IDEA 2026.3·DataGrip 2026.3 **공식 문서의 절차**와 Rocketbrain **소스**를 대조했다. Windows 잠금 해제 완료 통지가 아직 없어 이번 조사에서 원본 또는 Rocketbrain 설치본에 입력하지 않았다. 원본 화면의 정확한 배치·문구·포커스, 동일 입력 결과와 실제 DB 연결은 모두 미검증이다. 아래 항목은 기존 요구사항의 세부 수락 조건이며 정식 기능·화면 분모를 늘리지 않는다.

## 우선 처리할 수명주기 결손

| 우선 | 기존 원장 | 공식 동작과 현재 소스의 차이 | 구현·수락 관문 |
| --- | --- | --- | --- |
| P0 | `DG-GAP-PROJECT-FILES-001`, `DG-015` | DataGrip 프로젝트를 열면 프로젝트 디렉터리의 `.idea/dataSources.xml`에 저장된 데이터 소스, `.idea/db-forest-config.xml`의 탐색기 폴더, 붙인 디렉터리와 프로젝트 설정을 다시 이용한다. Rocketbrain의 데이터 소스 상태는 앱 저장소 `datagrip-project-sources/<절대 경로 해시>.json`에 있고 JetBrains XML을 읽지 않는다. | 기존 프로젝트 열기, 같은 프로필 재시작, 다른 프로필에서 같은 폴더 열기, 프로젝트 폴더 이동을 **서로 다른 네 시험**으로 판정한다. 데이터 소스·그룹·첨부 디렉터리와 SQL 파일 연결을 각각 비교한다. |
| P0 | `DG-015`, `P0-SCREEN-032` | DataGrip은 프로젝트/전역 데이터 소스 전환, 다른 IDE에서 복사한 XML의 `Import from Clipboard`, 전역 소스·드라이버·DB 설정을 선택하는 `Import Settings…` ZIP을 제공한다. Rocketbrain의 수동 ZIP은 구성요소 이름을 보여 주지만 현재 코드 스타일만 적용한다. Data Sources and Drivers의 목록은 `Project Data Sources`로 표시되며 검토한 경로에 전역 전환·클립보드 가져오기 제어가 없다. | 비밀 없는 데이터 소스 두 개로 프로젝트→전역→다른 프로젝트, XML 붙여넣기, ZIP 구성요소 선택→재시작→자격 재입력→Test Connection을 개별 판정한다. 미지원 구성요소가 목록에 보였다는 이유로 가져오기 성공을 기록하지 않는다. |
| P0 | `DG-GAP-PROJECT-FILES-001`, `DG-026`, `DG-041` | DataGrip 쿼리 콘솔은 데이터 소스에 연결되고 IDE 구성 디렉터리의 파일로 남는다. Rocketbrain의 `rocketbrain-profile-sql` 파일 공급자는 메모리 Map이고, 별도 SQL Draft는 workspaceState에 보관한다. 검토한 경로에서 새 데이터 소스의 기본 콘솔을 파일로 복원하는 연결은 확인되지 않았다. | 데이터 소스를 만들고 기본·추가 콘솔에 서로 다른 SQL을 적어 같은 프로필 재시작을 먼저 검사한다. 그 뒤 프로젝트 폴더만 복사한 새 프로필을 검사해 **프로젝트 설정과 구성 디렉터리 콘솔의 서로 다른 이동 범위**를 기록한다. |
| P0 | `IMP-008`, `IMP-021`~`IMP-026`, `IMPX-138-015`·`024` | IntelliJ의 Maven/Gradle 가져오기는 선택한 빌드 JVM의 별도 Java 프로세스에서 실행하고, 모델·소스 루트·언어 수준·의존성을 만든다. Rocketbrain의 Maven importer JDK 설정은 JDT LS/m2e와 JVM을 공유한다. 0.140의 Gradle 2루트 실제 JDT 시험은 이 좁은 모델 결과를 검증했으나 원본·설치본의 같은 화면 입력이나 실패→수정→Reload 연속성은 검증하지 않았다. | 가져오기 성공 문구 대신 모듈별 주/테스트 루트, 의존성, 선언 이동, JVM 분리 여부를 기록한다. 잘못된 Maven/Gradle 설정으로 실패시킨 뒤 같은 화면에서 수정·Reload하고 재시작 후 결과를 비교한다. JVM 분리는 소스 구조가 달라 현재 **미충족**으로 남긴다. |

### DataGrip 프로젝트 복원 시험

1. 공개 합성 프로젝트 A에 연결 정보만 담은 데이터 소스 2개, 그룹 1개, 프로젝트 내부 SQL 파일 1개, 외부 첨부 디렉터리 1개를 만든다. 실제 암호·토큰·사내 URL은 넣지 않는다. 연결 서버는 로컬 일회용 MySQL/MariaDB를 사용한다.
2. 원본 DataGrip에서 `File > Open`과 프로젝트 위젯 `Open`을 따로 실행한다. `Attach`·`New Window`·`This Window`의 취소/선택 결과를 기록하고, `.idea` 및 각 상태 파일의 생성·변경 해시를 남긴다.
3. 같은 프로필로 재시작 후 프로젝트 A를 다시 연다. 데이터 소스·그룹·첨부 디렉터리·SQL 파일·콘솔을 구별해 확인한다. 쿼리 콘솔은 프로젝트 폴더 안의 파일이라고 가정하지 않는다.
4. 프로젝트 A의 **사본만** 새 시험 프로필에서 열고, 다시 프로젝트 경로를 옮겨 연다. 원본에서 각각 무엇이 이동·복원되는지 확인한 뒤 Rocketbrain 격리 설치본에 동일 입력을 반복한다. 자격 증명은 이동하지 않았을 수 있으므로 존재 확인과 연결 성공을 분리한다.
5. `.idea/dataSources.xml` 또는 Rocketbrain 상태가 잘못되었을 때 기존 원본을 덮어쓰지 않고 오류·복구 흐름이 보이는지 확인한다. 취소나 실패 뒤 현재 프로젝트와 저장 파일 바이트를 비교한다.

### 데이터 소스 공유·설정 ZIP 시험

1. 같은 프로젝트 안의 Duplicate와 `Ctrl+D`를 확인하고, `Make Global` 뒤 다른 프로젝트에서의 노출, `Move to Project` 뒤 범위 축소를 각각 검사한다.
2. 데이터 소스 XML을 복사해 다른 프로필의 Database Explorer `Import from Clipboard`/`Paste Data Source`로 붙인다. 암호 입력 전에는 연결 성공으로 판정하지 않고, 잘못된 XML·중복 이름·취소도 각각 기록한다.
3. 전역 데이터 소스·드라이버·DB 설정을 포함한 **비밀 없는** 설정 ZIP을 내보낸 뒤 `File > Manage IDE Settings > Import Settings…`에서 구성요소를 선택한다. 재시작과 자격 재입력·Test Connection 결과를 기록한다. 프로젝트 수준 데이터 소스는 전역 ZIP에 자동 포함된다고 가정하지 않는다.

## 소스 근거와 해석 경계

- [`src/db/datagrip-project-profile-state.js`](../src/db/datagrip-project-profile-state.js)는 `realpath(projectRoot)`를 identity로 만들고 `applicationStorage/datagrip-project-sources/<scopeId>.json`을 읽고 쓴다. 이동한 경로는 다른 identity이며 `.idea/dataSources.xml` 파서는 이 경로에 없다. [`src/extension.js`](../src/extension.js)는 이 상태를 연결 관리자에 넘긴다. 이것은 **현재 구현 구조의 판정**이며 실제 설치본에서 이행 여부를 대신하지 않는다.
- [`src/db/datagrip-projects-vscode.js`](../src/db/datagrip-projects-vscode.js)는 `vscode.openFolder`와 Attach/New/This 선택을 연결한다. 파일 시스템에 `.idea`가 없을 때 만들거나 기존 `.idea` 설정을 읽는 코드는 검토한 프로젝트 열기 경로에 없다. 호스트의 다른 간접 경로까지 부정하지 않는다.
- [`src/jetbrains-settings-profiles.js`](../src/jetbrains-settings-profiles.js)의 `readZipComponentPreview`는 `global-data-sources`와 `drivers`를 감지하지만 `supported`를 코드 스타일에만 부여한다. [`desktop/workbench/rocketbrainTitlebar.ts`](../desktop/workbench/rocketbrainTitlebar.ts)의 수동 ZIP 화면은 지원된 항목만 기본 선택한다. 따라서 구성요소 표시와 적용은 별도 판정이다.
- [`src/db/profile-console-files.js`](../src/db/profile-console-files.js)의 콘솔 URI와 내용은 프로세스 메모리에만 있다. [`src/db/console-drafts.js`](../src/db/console-drafts.js)의 저장된 Draft는 `workspaceState`의 별도 기능이다. 콘솔 복원 여부는 동일 프로필 재시작 시험이 필요하다.
- IntelliJ 가져오기의 JDT/m2e JVM 제약과 실제 Gradle 모델의 좁은 증거는 [`idea-import-granular-acceptance-138.json`](idea-import-granular-acceptance-138.json) 및 [`idea-maven-importer-jdk-architecture-129.md`](idea-maven-importer-jdk-architecture-129.md)에 연결한다. `.ipr` 파일 기반 형식 변환은 이미 `IDEA-OFFICIAL-GAP-126`의 P3이므로 이번 P0에 중복 등록하지 않는다.

## 공식 기준

- [IntelliJ 프로젝트 가져오기](https://www.jetbrains.com/help/idea/2026.3/import-project-or-module-wizard.html), [빌드 도구 가져오기 과정](https://www.jetbrains.com/help/idea/2026.3/importing-process.html)
- [DataGrip 프로젝트 구성](https://www.jetbrains.com/help/datagrip/2026.3/working-with-projects.html), [프로젝트 열기·이동](https://www.jetbrains.com/help/datagrip/2026.3/create-open-and-move-projects.html), [쿼리 콘솔](https://www.jetbrains.com/help/datagrip/2026.3/query-consoles.html)
- [DataGrip 데이터 소스 공유](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html), [설정 가져오기](https://www.jetbrains.com/help/datagrip/2026.3/sharing-your-ide-settings.html)

잠금 해제 **완료 통지 후** Craft Anything CLI로 원본 화면을 관찰하고, 동일한 공개 표본을 Rocketbrain 격리 설치본에 적용한다. 각 단계의 원본 결과가 기록되기 전에는 위 정적 예상 결과를 제품 동등성으로 승격하지 않는다.
