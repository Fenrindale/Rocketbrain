# Desktop 0.305.0 Database Explorer 도구 막대

Database Explorer 제목 아래의 단추 줄을 DataGrip과 같은 단추, 같은 순서로 바꾼다. 0.304.0 설치본에서 찾은 테스트 실행의 차이도 고친다.

## 원본 기록

DataGrip 2026.3의 Database Explorer를 기록했다. 기록은 `orig-dg/tree-header-0217.json`과 `orig-dg/dg-now-0218.png`다.

- 순서: New, Data Sources… | Refresh, Deactivate | Jump to Query Console…, Edit Data, DDL, Compare Schema Structure | View Options, Air 단추.
- 단추는 26x24다. DDL만 글자 단추(폭 33)다. 묶음 사이에 세로줄이 있다.
- 줄 끝에 더보기(…) 단추는 없다.

## 0.304.0까지의 모습

New, Open SQL Console, Refresh Connections, Show Query Results, Search SQL Files, Database Objects and DDL, Refresh Workspace and Schema, View Options, More Actions… 순서였다. 절반이 DataGrip에 없는 단추였고, Data Sources…, Deactivate, Jump to Query Console…, Edit Data, DDL은 없었다.

## 바꾼 것

- `desktop/workbench/rocketbrainTitlebar.ts`: 위 순서의 단추 아홉 개를 워크벤치가 등록한다.
- `desktop/extension-profile.cjs`: 확장이 이 자리에 넣던 단추와 더보기 메뉴를 Desktop에서 뺀다. 명령은 그대로 있어서 Find Action(Ctrl+Shift+A)으로 실행할 수 있다.
- `desktop/workbench/rocketbrainWorkbench.css`: 묶음 사이의 세로줄, DDL 글자 단추.
- Jump to Query Console…은 고른 데이터 소스의 콘솔 목록을 연다. 예전 Open SQL Console 단추는 고른 소스와 상관없이 연결된 소스의 콘솔을 열었다.

0.304.0에서 찾은 차이

- `src/java/project-tests-vscode.js`: 프로젝트를 열면 `src/test` 아래 Java 파일을 읽어 테스트 애너테이션이 있는 클래스를 찾고, Project 보기의 Run 'CalcTest', Run 'Tests in 'demo'', Run 'All Tests' 행을 바로 만든다. 파일이 생기거나 바뀌거나 지워지면 행도 바뀐다. 실행할 때는 전처럼 컴파일한 테스트를 탐색한다.
- `src/java/test-results-model.js`, `desktop/workbench/rocketbrainTestRunner.ts`: 루트와 클래스의 콘솔에 그 아래 테스트의 출력, 무시한 이유, 실패가 차례로 나온다.
- `desktop/workbench/rocketbrainTitlebar.ts`: 비교 창은 편집기가 좁아도 두 열이다.

## 원본과 다른 점

- Compare Schema Structure는 표시만 하고 꺼져 있다. Rocketbrain의 스키마 비교는 저장한 스냅샷이나 프로필을 상대로 하고, 탐색기에서 고른 두 객체를 비교하지 않는다. 행 메뉴의 같은 항목도 꺼져 있다.
- Air 단추는 AI 기능이라 넣지 않았다.
- 예전 더보기 메뉴에 있던 명령(연결 가져오기와 내보내기, DDL 내보내기, 다이어그램, SQLite 편집 실행 파일 고르기, 스냅샷 도구)은 이제 Find Action에서만 나온다.
- 테스트 메서드를 부모 클래스에서만 물려받는 클래스는 탐색하기 전에는 실행 행이 없다.
- 루트 콘솔의 첫 줄에 실행한 명령이 없다.

## 확인

- `node --test test/desktop-extension-profile.test.js`
- `node --test test/desktop-workbench.test.js`
- `node --test test/java-project-tests-vscode.test.js test/java-test-results-model.test.js test/desktop-debug-window.test.js`

## 설치본 결과

(설치본을 확인한 뒤에 쓴다.)
