# Desktop 0.278.0 Editor › Reader Mode, TextMate Bundles, Natural Languages, Spelling

두 모드 설정 창의 Editor 아래에 원본의 네 페이지를 원본 순서대로 넣었다.
- Natural Languages와 그 아래 Spelling
- Reader Mode
- TextMate Bundles

TextMate Bundles는 Rocketbrain에 실제로 들어 있는 문법 묶음을 보인다. 나머지 세 페이지의 기능은 Rocketbrain에 없어서, 줄은 원본의 처음 값을 보이고 비활성이다.

## 원본 기록

- `orig-idea/settings-{reader-mode,textmate,natural-languages,spelling}-0278.png`, `.json`
  - 페이지는 x 265에서 시작하고 폭은 611px다.
- `orig-dg/settings-{reader-mode,textmate,natural-languages,spelling}-0278.png`, `.json`
  - 이 기록 때 페이지는 x 259에서 시작하고 폭은 617px다. 페이지 안의 배치는 IntelliJ IDEA와 같다.
- `orig-{idea,dg}/*-combos-0278.json`
  - 관찰 도구의 `/combo`로 목록을 열지 않고 읽었다.
  - Reader Mode의 Choose scheme: 칸은 Project와 Default 두 항목이고 Default가 골라져 있으며 비활성이다.
  - Spelling의 단어 저장 칸은 application-level과 project-level 두 항목이고 project-level이 골라져 있으며 비활성이다.
- 배치
  - Reader Mode
    - IntelliJ IDEA에만 Code vision hints 상자가 있다. 그래서 DataGrip에서는 그 아래 줄이 모두 29px 위에 있다.
  - TextMate Bundles
    - 설명 한 줄 아래에 Add·Remove 도구 줄과 목록이 페이지 끝까지 있다.
    - 목록의 각 줄은 26px이고, 왼쪽에 상자와 이름이, 오른쪽 끝에 Built-in이 있다.
  - Natural Languages
    - Languages: 목록(350×150)은 도구 줄이 목록 아래에 있다. 목록에는 English (USA)가 있다.
    - 그 아래에 링크 하나, 구분선, 상자 셋, 구분선, 상자 하나와 설명이 있다.
  - Spelling
    - 단어 저장 상자와 칸, Custom dictionaries 목록(도구 셋), Accepted words 목록(도구 둘), 링크 하나가 있다.
- 원본의 처음 값
  - Reader Mode: Enable Reader mode, Rendered documentation comments, Format code according to preferred style, Use active scheme: Default가 켜져 있다.
  - Natural Languages와 Spelling: 상자가 모두 비어 있고 두 목록도 비어 있다.

## 바꾼 것

- 트리
  - IntelliJ IDEA 모드는 File Types 다음, DataGrip 모드는 Inlay Hints 다음에 네 페이지가 기록해 둔 트리 순서대로 생겼다.
  - Reader Mode와 Spelling 줄에는 원본처럼 현재 프로젝트 표시가 있다. Reader Mode는 페이지를 연 뒤에도 표시가 남는다. 트리 표시 시험의 기대값에 Reader Mode를 더했다.
- 공통 행 그리기 (`rocketbrainDatabaseMiscPages.ts`)
  - 목록의 줄마다 상자를 둘 수 있다. 상자는 비활성이고 그 줄의 이름을 읽어 준다.
  - 둘째 칸을 오른쪽 끝에 둘 수 있다.
  - 도구 줄을 목록 아래에 둘 수 있다.
  - 줄 높이를 바꿀 수 있고, 목록이 길면 스크롤된다.
  - 머리줄 없는 목록은 원본처럼 테두리에서 조금 떨어져 시작한다. TextMate 목록은 5px, Languages 목록은 7px이다.
  - Spelling의 세 도구 단추에 원본 이름과 아이콘(추가, 제거, 편집)을 붙였다.
- 페이지 (`rocketbrainSystemSettingsPages.ts`)
  - `readerModeRows`: 원본 자리와 처음 값, 모두 비활성이다.
  - `textMateRows`와 `grammarBundles`
    - Code OSS 확장 서비스가 실행 중인 확장 가운데 TextMate 문법을 가진 내장 확장을 고른다. Rocketbrain 자신의 확장은 뺀다.
    - 원본처럼 폴더 이름(bat, cpp, css …)을 이름 순으로 보인다. 실행 중이므로 상자는 체크되어 있다.
    - 묶음을 더하거나 빼거나 끄는 동작은 아직 없어서 상자와 Add·Remove는 비활성이다.
    - 0.275.0 설치본에는 이런 내장 확장 폴더가 53개 있다.
  - `naturalLanguageRows`, `spellingRows`: 원본 자리와 처음 값, 모두 비활성이다. 링크는 눌러도 아무 일도 없다.
  - 설명 글은 모두 우리 말로 새로 썼다.
- 설정 창 (`rocketbrainTitlebar.ts`)
  - Editor 페이지를 만드는 작은 도우미 하나와 네 페이지 항목을 더했다. TextMate 목록은 이미 받고 있던 확장 서비스에서 읽는다.
- 카탈로그
  - 네 페이지와 그 줄 이름을 더했다.

## 0.277.0 설치본에서 찾은 차이 고침

- 콘솔 쿼리 결과의 참·거짓 상자
  - 설치본에서 `SELECT * FROM qa_flags`의 `active`(`tinyint(1)`) 열이 Checkboxes를 골라도 1과 0으로 남았다.
  - 시험 DB에서 확인해 보니 MySQL은 쿼리 결과의 이 열을 프로토콜 형식 1(TINY)과 길이 1로 보낸다. `id > 2` 같은 비교식은 형식 8(LONGLONG)이다.
  - MySQL 결과 열 정보에 길이를 더하고(`src/db/mysql.js`), 그리드는 형식 1이나 16(BIT)이면서 길이 1인 열의 0과 1을 상자로 그린다. 비교식은 숫자로 남는다.
- 미리보기 글꼴
  - 설정 창에는 편집기 글꼴 변수가 없어 미리보기가 화면 글꼴로 그려졌다.
  - 이제 미리보기는 편집기 글꼴 이름을 직접 쓴다. 다른 글꼴을 고르면 그 글꼴 다음에 편집기 글꼴이 대체 글꼴로 온다.

## 시험

- `test/desktop-workbench-editor-pages.test.js` (3개)
  - Reader Mode의 처음 값과 비활성, IntelliJ IDEA에만 있는 Code vision hints
  - TextMate 목록이 내장 문법 확장만 폴더 이름 순으로 보이고 Rocketbrain 확장, 문법 없는 확장, 내장 아닌 확장을 빼는 것
  - Natural Languages 목록과 아래 도구 줄, Spelling의 도구 이름과 아이콘, 비활성 링크
- `test/settings-editor-general-layout.test.js`의 "Editor > Reader Mode, TextMate Bundles, Natural Languages and Spelling place their rows where the originals do"
  - 두 모드의 네 페이지가 원본 기록과 1.5px 안이다.
  - 한 페이지에 목록이 둘이면(Spelling) 둘째 목록도 따로 잰다.
- 트리 순서 시험에 네 페이지를 더했다.
- `test/data-editor-grid-look.test.js`: 열 정보만 있는 쿼리 결과에서 형식 1·길이 1 열은 상자로, 형식 8 비교식은 숫자로 남는 것
- `test/desktop-workbench-data-editor-look.test.js`: 미리보기 글꼴이 편집기 글꼴 이름을 쓰는 것

## 설치본 결과

CI 실행 49139821932의 설치 파일(SHA-256 14d579e7d87d3c0f25734e7fd78d8b50095f89d3c565a5524a3c50281c6ec0d8)을 따로 떨어진 폴더에 설치해 검사했다. 제품 0.278.0, 확장 0.305.137이다.

- 위치
  - 두 모드에서 네 페이지의 줄 위치를 레이아웃 시험과 같은 방법으로 재어 원본 기록과 비교했다.
  - IntelliJ IDEA 모드: Reader Mode 24/24, TextMate Bundles 11/11, Natural Languages 20/20, Spelling 23/23이 1.5px 안이다.
  - DataGrip 모드: Reader Mode 23/23, TextMate Bundles 11/11, Natural Languages 20/20, Spelling 23/23이 1.5px 안이다.
  - 잘린 글자는 없다. Code vision hints 상자는 IntelliJ IDEA 모드에만 있다.
- 트리
  - IntelliJ IDEA 모드는 File Types 다음에 Natural Languages, Reader Mode, TextMate Bundles 순서다. DataGrip 모드는 Inlay Hints 다음에 같은 순서다. Spelling은 Natural Languages 아래에 있다.
  - Reader Mode와 Spelling에 현재 프로젝트 표시가 있다.
- 칸
  - 네 페이지의 칸과 도구는 모두 비활성이다(Reader Mode 10개, DataGrip 모드 9개, TextMate Bundles 54개, Natural Languages 6개, Spelling 7개). 링크도 비활성이다.
  - TextMate Bundles 목록에는 설치본에 든 문법 묶음 52개가 이름순으로 나온다(bat, clojure, coffeescript, cpp, …). 모두 Built-in이다.
- 0.277.0 설치본에서 찾은 차이
  - Data Editor and Viewer 미리보기는 Use custom font가 꺼져 있으면 편집기 글꼴(Consolas)로 그려진다. 켜면 고른 글꼴(Cascadia Code) 다음에 Consolas가 온다. 다시 끄면 Apply는 비활성으로 돌아간다.
  - 설정 창에서 Show boolean values as:를 Checkboxes로 고르고 Apply했다.
  - Database 모드에서 MySQL 8.4 QA 콘솔에 `SELECT * FROM qa_flags`를 실행하자 `active`(`tinyint(1)`) 열이 상자로 나왔다(켜짐, 꺼짐, 켜짐, 꺼짐, 켜짐).
  - `SELECT id, active, id > 2 AS later FROM qa_flags`에서는 `active`만 상자로 나오고 `later`는 숫자로 남았다.

## 남은 차이

- TextMate Bundles에서 묶음을 더하거나 빼거나 끌 수 없다. 원본은 상자로 묶음을 끄고 Add로 폴더를 더한다.
- Reader Mode, Natural Languages, Spelling의 기능은 Rocketbrain에 없다.
