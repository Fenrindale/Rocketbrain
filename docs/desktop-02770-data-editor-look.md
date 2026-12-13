# Desktop 0.277.0 Appearance & Behavior › Data Editor and Viewer

두 모드 설정 창의 Appearance & Behavior 아래, Notifications와 Quick Lists 사이에 원본의 Data Editor and Viewer 페이지를 넣었다.

이 페이지의 줄은 모두 실제로 동작한다. 결과 그리드에 바로 반영된다.
- Use custom font:가 켜져 있으면 그리드가 고른 글꼴, 크기, 줄 높이로 그려진다.
- Alternate row colors는 보이는 줄 중 두 번째마다 음영을 준다.
- Show boolean values as:를 Checkboxes로 두면 참·거짓 열이 상자로 보인다.

아래 미리보기 그리드는 Apply 전에 고른 값을 바로 보여준다.

## 원본 기록

- `orig-idea/settings-ab-data-editor-0277.png`, `.json`
  - 페이지는 x 265에서 시작하고 폭은 611px다.
- `orig-dg/settings-ab-data-editor-0277.png`, `.json`
  - 이 기록 때 트리 폭이 달라 페이지는 x 238에서 시작한다. 페이지 안의 배치는 IntelliJ IDEA와 같다.
- `orig-{idea,dg}/ab-data-editor-combos-0277.json`
  - 관찰 도구의 `/combo`로 목록을 열지 않고 읽었다.
  - Show boolean values as:는 Text와 Checkboxes 두 항목이고 Text가 골라져 있다.
  - 글꼴 칸은 고정폭 글꼴을 먼저 보인다.
- 배치
  - Use custom font: 상자 아래에 이름 없는 글꼴 칸(272px), Size:와 Line height: 입력 칸이 있다. 세 칸은 상자가 비어 있으면 비활성이다.
  - 그 아래 Alternate row colors 상자와 Show boolean values as: 칸이 있다.
  - 페이지 위에서 168px 아래부터 미리보기 그리드가 391px 높이로 있다. 줄 높이는 27px, 줄 번호 열은 33px이다.
- 원본의 처음 값
  - 상자는 모두 비어 있다. 크기는 13.0, 줄 높이는 1.2, 참·거짓은 Text다.

## 바꾼 것

- 확장 설정 (`package.json`)
  - `rocketbrain.database.dataEditor` 아래에 여섯 설정을 더했다.
    - `customFont` (처음 false)
    - `fontFamily` (처음 빈 값 = 편집기 글꼴)
    - `fontSize` (6–72, 처음 13)
    - `lineHeight` (0.6–3, 처음 1.2)
    - `alternateRowColors` (처음 false)
    - `booleanDisplay` (`text` 또는 `checkboxes`, 처음 `text`)
- 결과 그리드 (`src/results.js`, `src/ui/results.js`, `results.css`)
  - Apply로 설정이 바뀌면 열려 있는 결과 창에 바로 보낸다. 범위 밖이거나 형이 틀린 값은 처음 값으로 바꿔 보낸다.
  - Use custom font:가 켜져 있으면 그리드 표가 고른 글꼴, 크기, 줄 높이를 쓴다. 꺼져 있으면 지금처럼 편집기 글꼴이다.
  - 줄마다 보이는 순서를 세어 두 번째 줄에 표시를 단다. 숨긴 줄은 세지 않는다. 음영은 Alternate row colors가 켜졌을 때만 보인다.
  - Checkboxes일 때는 형이 bool, boolean, bit, bit(1), tinyint(1)인 열의 참·거짓 값을 상자로 그린다. 값 글자는 화면 읽기 프로그램을 위해 남긴다. 편집 중이거나 새로 넣은 줄은 글자 그대로다.
- 공통 행 그리기 (`rocketbrainDatabaseMiscPages.ts`)
  - 입력 칸이 설정과 이어질 수 있다. 타자를 치면 Apply 때 쓸 값으로 올린다.
  - 선택 칸과 입력 칸이 한 상자에 매일 수 있다. 상자가 비어 있으면 칸과 이름이 비활성이다.
  - 숫자가 아닌 목록에서 지금 값이 목록에 없으면 맨 앞에 보인다.
  - 미리보기 그리드가 생겼다. 무엇을 바꾸든 다시 그린다.
- Data Editor and Viewer 페이지 (`rocketbrainSystemSettingsPages.ts`의 `dataEditorAppearanceRows`)
  - 글꼴 칸
    - 편집기 글꼴을 맨 앞에, 이 컴퓨터에 있는 고정폭 글꼴을 그 뒤에 보인다.
    - 글꼴이 있는지는 같은 글자를 그 글꼴과 대체 글꼴로 재어 폭이 다른지로 안다.
    - 편집기 글꼴을 고르면 빈 값을 쓴다. 그래서 편집기 글꼴을 바꾸면 그리드도 따라간다.
  - Size:와 Line height:
    - 원본처럼 13.0, 1.2로 보인다.
    - 숫자는 숫자로, 숫자가 아니면 친 글자 그대로 Apply에 넘긴다. 범위 밖이면 Apply가 "Size must be between 6 and 72."처럼 막는다.
  - 미리보기
    - Rocketbrain의 자체 표본 25줄(order_id, customer, city, paid, placed_on)을 원본 열 폭으로 그린다.
    - 고른 글꼴·크기·줄 높이, 음영, 참·거짓 상자를 Apply 전에 바로 보인다. Apply가 막을 크기는 미리보기에 쓰지 않는다.
- 설정 창 (`rocketbrainTitlebar.ts`)
  - 페이지 항목을 더하고 편집기 글꼴과 설치된 글꼴로 글꼴 목록을 만든다.
  - 숫자 범위 안내에서 이름 끝의 콜론을 뺀다.
- 카탈로그
  - Data Editor and Viewer 항목과 여섯 칸을 더했다. Size는 6–72, Line height는 0.6–3이다.

## 시험

- `test/desktop-workbench-data-editor-look.test.js` (5개)
  - 표본 줄과 열, 편집기 글꼴 이름과 글꼴 목록, 미리보기 모양 값
  - 상자를 켜야 세 칸이 켜지는 것, Apply가 쓰는 값
  - 범위 밖 크기를 Apply가 막는 것
  - 미리보기의 음영과 참·거짓 상자, Apply가 쓰는 값
  - 편집기 글꼴을 다시 고르면 빈 값을 쓰는 것, 저장된 목록 밖 글꼴이 맨 앞에 오는 것
- `test/data-editor-grid-look.test.js` (브라우저)
  - Apply 뒤 결과 그리드의 글꼴과 크기, 두 번째 줄 음영, tinyint(1) 열의 상자
- `test/settings-editor-general-layout.test.js`의 "Appearance & Behavior > Data Editor and Viewer places its rows and preview grid where the originals do"
  - 두 모드에서 원본 기록과 1.5px 안이다.
- `test/data-editor-viewer-settings.test.js`: 여섯 설정의 범위와 결과 창에 보내는 값
- 트리 순서 시험에 Data Editor and Viewer를 더했다.

## 설치본 결과

CI 49135681668에서 만든 설치 파일(SHA-256 `ea5c19c9860e71d75d68ba3314bde6df69d697474f0e995cdeefb72e6d3ee9fc`, 제품 0.277.0, 확장 0.305.136)을 격리 폴더에 설치해 확인했다. MySQL 8.4 시험 데이터 소스가 있는 QA 프로필을 복사해 썼고, 시험 DB에 참·거짓 열(`tinyint(1)`)이 있는 `qa_flags` 표를 새로 만들었다.

- 자리
  - DataGrip 모드: Notifications와 Quick Lists 사이에 페이지가 있고, 22개 값이 모두 원본 기록과 1.5px 안이다. 컨트롤 7개 중 상자 둘과 참·거짓 칸만 켜져 있고 잘린 글자는 없다.
  - IntelliJ IDEA 모드: 22개 값이 모두 1.5px 안이다.
  - 미리보기 그리드는 두 모드 모두 위 213, 첫 줄 가운데 254.5(원본 253.5), 줄 높이 27px, 25줄이다.
  - 글꼴 칸에는 이 컴퓨터의 Consolas, Cascadia Code, Cascadia Mono, Courier New, Lucida Console이 나왔다.
- 설정 창
  - Use custom font:를 누르자 글꼴, Size, Line height 칸이 켜졌다.
  - Size 칸에 16을 치자 미리보기 글자가 16px, 줄이 30px가 되었다.
  - 글꼴 칸에서 Cascadia Code를 고르자 미리보기가 그 글꼴로 바뀌었다.
  - Alternate row colors를 누르자 미리보기 12줄에 음영이 생겼고, Checkboxes를 고르자 25줄의 참·거짓이 상자로 바뀌었다.
  - Apply를 누르자 다섯 값(customFont true, fontSize 16, fontFamily "Cascadia Code", alternateRowColors true, booleanDisplay "checkboxes")이 저장되었다.
- 결과 그리드
  - 콘솔에서 `SELECT * FROM qa_flags`를 실행하자 그리드 칸이 Cascadia Code 16px, 줄 높이 19.2px(1.2배), 줄 30px로 그려졌다.
  - 다섯 줄 중 둘째와 넷째 줄에만 음영이 있었다.
  - 설정을 되돌려 Apply하자 편집기 글꼴(Consolas)로 돌아오고 음영이 사라졌다.
- 설치본에서 찾은 차이 (다음 버전에서 고친다)
  - 콘솔 쿼리 결과의 `active` 열은 Checkboxes를 골라도 1과 0으로 남았다. 콘솔 결과에는 `tinyint(1)` 같은 열 형식이 오지 않고 MySQL 프로토콜의 형식 번호만 온다. 그래서 상자는 표를 열어 열 형식을 아는 결과에서만 그려진다. 이 프로필의 Database Explorer에 스키마 줄이 보이지 않아 표 열기 경로는 확인하지 못했다.
  - Use custom font:가 꺼져 있거나 편집기 글꼴을 고른 때, 설정 창의 미리보기는 편집기 글꼴 대신 화면 글꼴(Segoe)로 그려졌다. 설정 창에는 편집기 글꼴 변수가 없기 때문이다. 결과 그리드는 편집기 글꼴을 쓴다.

## 남은 차이

- 원본 미리보기는 열 이름 옆에 정렬 표시가 있고 원본 자체 표본을 쓴다. Rocketbrain은 열 이름만 있고 자체 표본을 쓴다.
- 원본 글꼴 칸은 설치된 모든 글꼴을 고정폭 먼저 보인다. Rocketbrain은 알려진 고정폭 글꼴 중 이 컴퓨터에 있는 것만 보인다.
