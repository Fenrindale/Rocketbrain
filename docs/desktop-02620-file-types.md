# Desktop 0.262.0 Editor › File Types

두 모드 설정 창의 Editor › File Types를 원본 배치로 다시 만들었다. 전에는 IntelliJ IDEA 모드에만 Rocketbrain 전용 입력 양식이 있었다. 이제 DataGrip 모드에도 같은 페이지가 있다. Ignored Files and Folders 탭은 편집기의 `files.exclude`를 바꾸고, Rocketbrain Project 보기와 파일 찾기도 그 목록을 따른다.

## 원본 기록

- IntelliJ IDEA: `orig-idea/settings-file-types-0262.png`, `.json`, `.txt`.
  - 파일 종류 79개와 각 종류의 파일 이름 패턴, hashbang 패턴: `-0262-patterns.json`. 파일 이름 패턴은 모두 201개다.
  - hashbang 패턴이 있는 종류는 Groovy(`#!*groovy*`), Java(`#!*java*`), Shell script(`#!*bash*`, `#!*sh*`, `#!*zsh*`) 셋이다.
  - Ignored Files and Folders 탭: `-ignored.png`, `.json`. 패턴 17개.
  - Add Wildcard 대화상자: `orig-idea/file-types-add-wildcard-0262.png`, `.json`. Edit Wildcard: `-edit-wildcard-0262.*`.
  - 무시 목록에서 Add를 누른 상태: `orig-idea/settings-file-types-ignored-after-0262.png`.
- DataGrip: `orig-dg/settings-file-types-0262.png`, `.json`, `.txt`, `-0262-patterns.json`, `-ignored.png`.
  - 파일 종류 34개, 파일 이름 패턴 112개. hashbang 패턴은 없다.
- 페이지는 탭 두 개다. 탭 띠는 40px이다.
- Recognized File Types 탭.
  - 탭 띠 아래 5px에서 442px 높이 분할 영역이 양쪽 8px 안쪽에 있다.
  - 왼쪽은 파일 종류 목록이다. 폭은 IntelliJ IDEA 176px, DataGrip 178px이다. 위에 26px 도구막대(Add만 켜짐)가 있고, 줄 높이는 24px이다.
  - 7px 분할선 오른쪽 위는 File name patterns:, 아래는 HashBang patterns:다. 둘 다 이름, 도구막대(Add, Remove, Edit), 목록 순서다. 빈 목록은 가운데에 빈 상태 문장을 보인다.
  - 분할 영역 아래에 Associate File Types 단추와 도움말 아이콘이 있다.
  - 처음에는 첫 파일 종류와 그 첫 패턴이 골라져 있다.
- Ignored Files and Folders 탭.
  - 전체 폭 도구막대와 목록이 탭 띠 아래 5px부터 552px까지 있다. 그 아래에 한 줄 설명이 있다.
  - Add는 목록 맨 위에 빈 입력 줄을 열고 나머지 줄을 흐리게 한다. Edit도 그 자리에서 고친다.
- Add Wildcard 대화상자는 폭 413px이다. 이름과 입력 칸이 한 줄에 있고 아래 오른쪽에 OK, Cancel이 있다.
- 자리(제목 띠 아래 기준).
  - 탭 이름 63.5. 파일 종류 도구막대 90, 목록 116–532, 첫 줄 129.
  - File name patterns: 107, 도구막대 118, 목록 144–273. HashBang patterns: 290, 도구막대 301, 목록 327–532.
  - Associate 단추 560. 무시 목록 116–552, 첫 줄 133, 설명 566.5.

## 바꾼 것

- Editor › File Types는 두 모드 트리에 있다. DataGrip 모드에서는 Live Templates 다음이다.
- 페이지 모듈 `desktop/workbench/rocketbrainFileTypes.ts`를 원본 배치로 새로 썼다. 예전 입력 양식과 그 스타일은 지웠다.
- Recognized File Types.
  - 파일 종류 목록은 모드별로 기록한 종류다. 목록 도구막대는 동작이 없어 기록된 표시로 비활성이다.
  - 패턴 목록에는 기록한 패턴이 있다. 이 패턴은 바꿀 수 없다.
  - Rocketbrain이 파일을 여는 방식과 맞는 종류는 Rocketbrain에 등록한 패턴도 함께 보인다. 맞는 방식은 편집기 언어(Java, JSON, SQL, XML, YAML 등), Text, 내용으로 종류를 찾는 방식, 시스템 프로그램으로 여는 방식이다.
  - 그 종류에서만 Add, Edit, Remove가 켜진다. Add와 Edit는 Add Wildcard, Edit Wildcard 대화상자를 연다. `*.확장자`나 파일 이름이 아니면 OK가 꺼진다.
  - 편집기 언어가 설치되어 있지 않은 종류는 기록한 패턴만 보인다.
  - 바꾼 패턴은 Apply 때 기존 `rocketbrain.project.fileTypesReplace` 명령으로 저장한다. Cancel하면 버린다.
  - HashBang patterns 목록은 기록한 패턴만 보이고 도구막대는 비활성이다.
  - Associate File Types 단추는 비활성이다. Rocketbrain은 시스템의 기본 프로그램으로 자신을 등록하지 않는다. 도움말 아이콘에 Rocketbrain 문장으로 그 사실을 적었다.
- Ignored Files and Folders.
  - 목록은 `files.exclude`에서 켜진 패턴이다. 앞의 `**/`는 떼고 보인다.
  - Add는 맨 위에 입력 줄을, Edit는 그 줄 자리에 입력 줄을 연다. Enter로 넣고 Escape로 버린다. Insert, Delete, Enter 키도 같다.
  - Apply하면 사용자 설정의 `files.exclude`를 쓴다. 지운 기본 패턴은 `false`로, 새 이름은 `**/이름: true`로 들어간다.
  - 설명 문장은 Rocketbrain 문장이다.
- 무시 목록이 실제로 쓰이는 곳.
  - 새 파일 `src/ignored-files.js`가 켜진 패턴을 읽는다.
  - Rocketbrain Project 보기는 이름 하나로 된 패턴(`**/build`, `*.orig`, `{tmp,cache}` 등)에 맞는 파일과 폴더를 숨긴다. 설정이 바뀌면 다시 그린다.
  - Search Everywhere의 파일 찾기와 텍스트 찾기는 무시 패턴과 그 아래 파일을 뺀다. 전에는 `node_modules`와 `.git`만 뺐다.
  - 폴더 경로가 들어간 패턴은 편집기 자체 보기에서만 쓰인다.

## 시험

- `test/desktop-workbench-file-types.test.js`
  - 두 모드의 탭, 파일 종류 수(79개, 34개), 첫 종류와 첫 패턴 선택, 비활성 도구막대, 빈 hashbang 목록을 본다.
  - Shell script의 hashbang 패턴, End 키로 마지막 종류, Associate 단추 비활성을 본다.
  - Rocketbrain에 등록한 패턴이 맞는 종류에 섞여 보이고, 그 줄만 Edit와 Remove가 켜진다.
  - Add Wildcard로 넣고 Apply, Edit Wildcard로 고치고 Remove하고 Apply, Cancel로 버리는 흐름을 본다.
  - 무시 목록 Add, Remove, Edit, Escape와 Apply 때 쓰는 `files.exclude` 값을 본다.
  - 상태를 읽지 못하면 한 번만 묻고 오류를 페이지에 보인다.
- `test/ignored-files.test.js`: 켜진 패턴 읽기, 이름 맞춤, 파일 찾기 제외 glob, Project 보기에서 숨겼다가 설정이 바뀌면 다시 보이는 것.
- `test/settings-editor-general-layout.test.js`: IntelliJ IDEA 두 탭과 DataGrip 첫 탭의 탭 이름, 목록 위아래, 첫 줄, 패턴 이름, 단추, 설명 자리가 원본과 1.5px 안이다.
- `test/desktop-settings-catalog.test.js`, `test/desktop-workbench-settings-marks.test.js`: DataGrip 트리에서 Live Templates 다음에 File Types가 있다.
- 오프라인 시험 전체: 4,988개 중 4,648개 통과, 338개 건너뜀, 2개 실패. 실패 둘은 전부터 있던 Project Space 관찰 시험이다. 목록 스크롤 위치를 페이지를 붙인 뒤 되돌리도록 고친 다음 File Types 시험과 배치 시험을 다시 돌려 통과했다.

## 남은 차이

- 파일 종류를 더하거나 지울 수 없다. 기록한 패턴과 hashbang 패턴은 바꿀 수 없다.
- 무시 목록의 처음 내용은 편집기 기본값(`.git`, `.svn`, `.hg`, `.DS_Store`, `Thumbs.db`)이다. 원본 목록과 다르다.
- 무시 패턴은 Rocketbrain 데이터베이스 트리나 Java 색인에는 쓰이지 않는다.

## 설치본 결과

- CI 실행 49081523246, 산출물 16663156455. 설치 파일 SHA-256은 `6b481653cf8ab7cbf2ef28e3b7887cdd00d914958eeafc1ed4103914d1c3743e`이다. 제품 0.262.0, 확장 0.305.121로 격리 폴더에 설치했다.
- IntelliJ IDEA 모드, 새 프로필 s113, 폴더 `fixtures/filetypes-0262`(`build/out.txt`, `src/A.java`, `todo.notes`).
  - Ctrl+Alt+S로 설정을 열고 트리에서 Editor를 펼쳐 File Types를 눌렀다. 탭 63.9, 종류 목록 116–532(첫 줄 130, 오른쪽 184), 파일 이름 패턴 106.5, 목록 144–273(x 191, 오른쪽 여백 8), HashBang 289.5, 목록 327–532, Associate 560이다. 처음 고른 종류는 `.dockerignore (DockerIgnore)`이고 도구막대가 꺼져 있다.
  - 종류 목록에서 Text를 누르면 `*.log`, `*.txt`가 보이고 Add가 켜진다. Add를 눌러 Add Wildcard에 `*.notes`를 넣고 OK, Apply를 누르자 settings.json에 `"files.associations": {"*.notes": "plaintext"}`가 들어갔다.
  - Ignored Files and Folders 탭: 목록 116–552, 첫 줄 134, 설명 565다. 처음 줄은 `.git`, `.svn`, `.hg`, `.jj`, `.DS_Store`, `Thumbs.db`다. Add를 누르면 맨 위에 줄 편집기가 열리고, `build`를 치고 Enter를 누르면 설정 창은 그대로 둔 채 줄이 남는다. Apply 후 settings.json에 `"files.exclude": {"**/build": true}`가 들어갔다.
  - 설정을 닫자 Project 보기에서 build 폴더가 사라졌다. Ctrl+Shift+N에서 `A.j`는 `src/A.java`를 찾고, `out.t`는 결과가 없다.
- DataGrip 모드: 같은 페이지가 Live Templates 다음에 있고 종류는 34개다. 종류 목록 오른쪽 186, 패턴 목록 x 193이다.
- 찾은 차이: Add Wildcard 창이 큰 대화상자 크기(650px 높이)로 열렸다. 원본은 397×132다. 0.263.0에서 고치고 배치 시험에 창 크기를 더했다.
- 무시 목록 처음 내용에는 편집기 기본값인 `.jj`도 있다.
