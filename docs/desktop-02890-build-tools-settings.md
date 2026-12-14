# Desktop 0.289.0 Build·Tools 설정 페이지

Settings에 없던 페이지 가운데 Build, Execution, Deployment, Tools, Version Control › GitLab, Backup and Sync를 넣었다. IntelliJ IDEA 모드는 44개, Database 모드는 16개다.

## 원본 기록

- `orig-idea/sweep-0287`, `orig-dg/sweep-0287`: 두 원본의 설정 페이지 전체. 페이지마다 그림, 컨트롤의 위치, 표의 행, 콤보의 값.
- `pages-0289`: 한 화면에 다 보이지 않는 페이지의 아래쪽(Compiler, Java Compiler, Kotlin Compiler, Debugger, Stepping, Data Views › Java, External Diff Tools, Web Browsers and Preview).
- `pages-0289/step-add-popup.png`: Stepping의 + 는 Add Class…와 Add Pattern…이 있는 메뉴를 연다.
- `pages-0289/step-new-filter.png`: Add Pattern…은 New Filter 창을 연다. 입력 칸 하나와 OK, Cancel이 있다.

원본의 설정은 저장하지 않고 Escape로 닫았다.

## 바꾼 것

- `desktop/workbench/rocketbrainRecordedPages.ts`(새 파일): 원본 기록에서 만든 페이지. 설명 글은 새로 썼다.
- `desktop/workbench/rocketbrainDatabaseMiscPages.ts`: 단추, 눈금 있는 슬라이더, 다른 페이지로 가는 줄, 색 칸, 숫자 칸의 화살표, 왼쪽 목록, 펼친 트리를 그린다. 이 파일이 그리는 모든 페이지의 콤보와 입력 칸을 원본처럼 28px 높이로 그린다(전에는 34px).
- 설정 트리의 순서를 새 기록으로 바꿨다.
- 설정 검색이 이 페이지들의 항목 이름도 찾는다.
- Rocketbrain에서 동작하는 항목
  - Debugger: Show debug window on breakpoint(`debug.openDebug`), Focus application on breakpoint(`debug.focusWindowOnBreak`).
  - Debugger › Data Views: Show values inline(`debug.inlineValues`).
  - Debugger › Stepping: Skip synthetic methods, Skip constructors, Do not step into the classes와 그 목록(`rocketbrain.java.stepFilters`). 목록에서 클래스를 빼거나, 체크를 풀거나, Add Pattern…으로 더한다.
  - Tools › Diff & Merge: Context lines(`diffEditor.hideUnchangedRegions.contextLineCount`). 처음 값은 원본처럼 4다.
  - Tools › Web Browsers and Preview: Default Browser(`workbench.externalBrowser`).
  - Tools › SSH Configurations: 원격 작업 공간의 SSH 프로필을 보인다.
  - Tools › CSV Formats(IntelliJ IDEA 모드): DataGrip의 Database › CSV Formats와 같은 페이지.
- Color Scheme: 항목의 색·굵게·밑줄을 바꿀 때 그 값을 물려받지 않는 항목에는 번지지 않는다. 0.288.0에서는 Keyword를 바꾸면 주석 표기, 문서 태그, 패키지 이름도 함께 바뀌었다. 번질 항목은 제 모습을 지키는 규칙(`Rocketbrain: <페이지> > <항목> (kept)`)을 따로 저장하고, 원래대로 되돌리면 함께 지운다. `void`, `int` 같은 기본 타입은 키워드를 따른다.
- `rocketbrain.java.stepFilters`의 처음 값이 생겼다. 합성 메서드와 JDK·JUnit·Mockito·Kotlin 클래스를 건너뛴다. 값 두 개를 더했다. `inactiveClasses`는 목록에 두되 쓰지 않는 클래스, `useSkipClasses`는 목록 전체를 쓸지다.

## 시험

- `test/desktop-recorded-pages.test.js`(새 시험): 페이지 번호와 폭, 두 모드의 페이지, 검색, 위 항목들의 저장, New Filter 창, 실제 브라우저에서 이름이 잘리거나 겹치지 않는지.
- `test/desktop-color-scheme-pages.test.js`: 바꾼 항목만 바뀌고 나머지는 그대로인지.
- `test/desktop-settings-catalog.test.js`: 설정 트리의 순서.
- `test/java-debug-smart-step.test.js`: 건너뛸 클래스의 계산.
- 만든 페이지를 모두 브라우저로 그려 원본 그림과 나란히 놓고 보았다.

## 설치본 결과

(설치본 확인 뒤에 적는다.)

## 남은 차이

- 위에 적지 않은 항목은 원본의 값을 보이되 흐리다. Rocketbrain에 그 기능이 없거나 다른 곳에서 정한다.
- Context lines의 Disable은 고를 수 없다. 접기를 끄는 단추는 비교 화면에 있다.
- Stepping의 Add Class…는 흐리다.
- Web Browsers and Preview의 목록은 바꿀 수 없다. First listed는 Chrome이다.
- SSH Configurations는 보기만 한다. 프로필은 settings.json에서 고친다.
- Qodana의 로고와 영상은 없다.
- Languages & Frameworks, Languages, AI, 언어별 Code Style, Inspections, Intentions 등은 아직 없다.
