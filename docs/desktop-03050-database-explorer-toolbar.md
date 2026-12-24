# Desktop 0.305.0 Database Explorer 도구 막대

Database Explorer 제목 아래의 단추 줄을 DataGrip과 같은 단추, 같은 순서로 바꾼다. 0.304.0 설치본에서 찾은 테스트 실행의 차이도 고친다.

## 원본 기록

DataGrip 2026.3의 Database Explorer를 기록했다. 기록은 `orig-dg/tree-header-0217.json`과 `orig-dg/dg-now-0218.png`다.

- 순서: New, Data Sources… | Refresh, Deactivate | Jump to Query Console…, Edit Data, DDL, Compare Schema Structure | View Options, Air 단추.
- 단추는 26x24다. DDL만 글자 단추(폭 33)다. 묶음 사이에 세로줄이 있다.
- 줄 끝에 더보기(…) 단추는 없다.
- 고른 행이 없으면 New, Data Sources…, View Options만 누를 수 있다. 데이터 소스를 고르면 Refresh, Deactivate, Jump to Query Console…이 켜지고, 테이블을 고르면 Edit Data와 DDL도 켜진다(`orig-dg/pages-0305/`).
- 연결을 끊은 데이터 소스에서 Refresh를 누르면 다시 연결한다.

## 0.304.0까지의 모습

New, Open SQL Console, Refresh Connections, Show Query Results, Search SQL Files, Database Objects and DDL, Refresh Workspace and Schema, View Options, More Actions… 순서였다. 절반이 DataGrip에 없는 단추였고, Data Sources…, Deactivate, Jump to Query Console…, Edit Data, DDL은 없었다.

## 바꾼 것

- `desktop/workbench/rocketbrainTitlebar.ts`: 위 순서의 단추 아홉 개를 워크벤치가 등록한다.
- `desktop/extension-profile.cjs`: 확장이 이 자리에 넣던 단추와 더보기 메뉴를 Desktop에서 뺀다. 명령은 그대로 있어서 그때는 Find Action(Ctrl+Shift+A)으로 실행할 수 있었다. 0.459.0부터 Find Action은 주 메뉴의 행만 보인다.
- `desktop/workbench/rocketbrainWorkbench.css`: 묶음 사이의 세로줄, DDL 글자 단추.
- Jump to Query Console…은 고른 데이터 소스의 콘솔 목록을 연다. 예전 Open SQL Console 단추는 고른 소스와 상관없이 연결된 소스의 콘솔을 열었다.

첫 빌드(922c1fc4)를 설치해 보고 고친 것

- `src/database-workbench.js`, `desktop/workbench/rocketbrainTitlebar.ts`: 고른 행이 없으면 Refresh와 DDL이 꺼진다. 첫 빌드에서는 늘 켜져 있었다.
- `src/db/database-explorer-actions-vscode.js`: 연결되지 않은 데이터 소스에서 Refresh를 누르면 연결한다. 첫 빌드에서는 오류 알림이 나왔다.
- `desktop/extension-profile.cjs`: 연결하면 Database Explorer 아래에 나타나던 Schema Catalog 칸을 Desktop에서 뺐다. DataGrip에 없는 칸이고, 이 칸이 나타나면 단추 묶음의 세로줄이 사라졌다.
- `desktop/workbench/rocketbrainTestRunner.ts`: 루트나 클래스의 콘솔에서 `<Click to see difference>`를 누르면 그 실패의 비교 창이 열린다. 첫 빌드에서는 비교할 값이 없다는 오류가 나왔다.

0.304.0에서 찾은 차이

- `src/java/project-tests-vscode.js`: 프로젝트를 열면 `src/test` 아래 Java 파일을 읽어 테스트 애너테이션이 있는 클래스를 찾고, Project 보기의 Run 'CalcTest', Run 'Tests in 'demo'', Run 'All Tests' 행을 바로 만든다. 파일이 생기거나 바뀌거나 지워지면 행도 바뀐다. 실행할 때는 전처럼 컴파일한 테스트를 탐색한다.
- `src/java/test-results-model.js`, `desktop/workbench/rocketbrainTestRunner.ts`: 루트와 클래스의 콘솔에 그 아래 테스트의 출력, 무시한 이유, 실패가 차례로 나온다.
- `desktop/workbench/rocketbrainTitlebar.ts`: 비교 창은 편집기가 좁아도 두 열이다.

## 원본과 다른 점

- Compare Schema Structure는 표시만 하고 꺼져 있다. Rocketbrain의 스키마 비교는 저장한 스냅샷이나 프로필을 상대로 하고, 탐색기에서 고른 두 객체를 비교하지 않는다. 행 메뉴의 같은 항목도 꺼져 있다.
- 스키마를 고르면 DataGrip은 DDL도 켠다. Rocketbrain은 테이블, 뷰, 열, 루틴에서만 켠다.
- DataGrip의 Database Explorer 제목 오른쪽에는 Select Opened File, Expand All, Collapse All, 옵션, 숨기기 단추가 있다. Rocketbrain에는 옵션과 숨기기만 있다.
- Air 단추는 AI 기능이라 넣지 않았다.
- 예전 더보기 메뉴에 있던 명령(연결 가져오기와 내보내기, DDL 내보내기, 다이어그램, SQLite 편집 실행 파일 고르기, 스냅샷 도구)은 이때 Find Action에만 남았다. 0.459.0부터는 주 메뉴에 있는 것만 Find Action에 나온다.
- 테스트 메서드를 부모 클래스에서만 물려받는 클래스는 탐색하기 전에는 실행 행이 없다.
- 루트 콘솔의 첫 줄에 실행한 명령이 없다.

## 확인

- `node --test test/desktop-extension-profile.test.js`
- `node --test test/desktop-workbench.test.js test/database-explorer-context.test.js`
- `node --test test/java-project-tests-vscode.test.js test/java-test-results-model.test.js test/desktop-debug-window.test.js`

## 설치본 결과

첫 빌드(CI 49468220684)를 설치해 네 가지 결함을 찾았다. 고친 빌드(CI 49474413095, 0cabfd99)를 새 폴더에 설치하고 해시를 맞춰 본 뒤 다시 눌러 보았다.

Database 모드(MariaDB 11.4)

- 단추 순서는 기록과 같고 더보기 단추가 없다. 연결하기 전과 뒤에 세로줄이 그대로 있고, Schema Catalog 칸은 나타나지 않는다.
- 고른 행이 없으면 New, Data Sources…, View Options만 켜진다. 데이터 소스를 고르면 Refresh, Deactivate, Jump to Query Console…이 켜진다.
- 연결되지 않은 소스에서 Refresh를 누르면 연결된다.
- View Options에서 Filter, View in Groups, Show Elements, Node Details 메뉴가 열린다.
- 첫 빌드에서 확인한 것: Data Sources…는 창을 열고, Jump to Query Console…은 고른 소스의 콘솔 목록을, Edit Data는 테이블을, DDL은 테이블의 SQL을 연다. Deactivate는 연결을 끊는다.

Java 모드(`_local/qa-0303/mvn-tests`, JUnit 4.13.2)

- 프로젝트를 열고 테스트를 한 번도 돌리지 않아도 `src`의 메뉴에 Run 'All Tests'가 있다. pom.xml에는 없다.
- `src`에서 Ctrl+Shift+F10을 누르면 루트 콘솔에 출력, 무시한 이유, 두 실패가 이어서 나온다.
- 루트를 고른 채 두 `<Click to see difference>`를 차례로 누르면 8과 12, seven과 n7의 비교가 두 열로 열린다.

다른 점(다음 버전에서 다룬다)

- 테스트가 찍은 줄(checking zero)이 그 테스트 자리가 아니라 콘솔의 맨 위에 있다.
- 비교를 열 때마다 탭이 하나씩 늘어난다.
- New는 DataGrip의 메뉴가 아니라 검색 칸이 있는 목록으로 열린다.
- MySQL이나 MariaDB 소스가 연결되지 않았으면 View Options는 안내만 보인다.
