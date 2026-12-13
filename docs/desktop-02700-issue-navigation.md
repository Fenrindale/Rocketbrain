# Desktop 0.270.0 Version Control › Issue Navigation

두 모드 설정 창에 원본의 Version Control › Issue Navigation 페이지를 넣었다. 여기 둔 패턴에 맞는 커밋 메시지 글은 Rocketbrain Git Log 창의 Commit Details에서 링크가 된다.

## 원본 기록

- IntelliJ IDEA: `orig-idea/settings-vcs-issue-navigation-0268.png`, `.json`(페이지가 x 237에서 시작).
- DataGrip: `orig-dg/settings-vcs-issue-navigation-0268.png`, `.json`(x 208에서 시작).
- 페이지 구성
  - 맨 위에 패턴을 설명하는 한 줄(y 87)이 있다.
  - 그 아래 틀(y 116, IntelliJ IDEA 639×509, DataGrip 668×509)이 있다. 틀 안에는 Add…, Edit, Remove 도구 단추(26×24, y 117)가 있고, Issue | Link 머리(y 142, 25px)와 표(167–624)가 이어진다.
  - 두 열의 폭이 같다. 빈 표 가운데에 패턴이 없다는 글이 있다.
  - 처음에는 Edit과 Remove가 비활성이다.
- Add… 메뉴(`-add-0268.png`, `.json`, 172×88): Add YouTrack Pattern, Add JIRA Pattern, Add Issue Navigation Link.
- Add Issue Navigation Link(`-link-0268`)
  - 창 안쪽 498×356이다.
  - Issue ID (regular expression)는 이름 y 59, 칸 205,51(281×34)이다. Issue link (replacement expression)는 이름 y 99, 칸 205,91이다.
  - Example 구분선(y 154) 아래에 Issue ID(칸 91,180, 395×34)와 Issue link(칸 91,220)가 있다. 예시 ID를 넣으면 그 링크가 나온다.
  - 아래에 Help, OK(324,314), Cancel(408,314)이 있다. 칸에는 예시 값이 들어 있다.
- Add YouTrack Pattern과 Add JIRA Pattern(`-youtrack-0268`, `-jira-0268`)
  - 창 안쪽 403×154이다.
  - 물음표 아이콘 오른쪽에 "Enter … installation URL:"(55,48)과 칸(55,70, 336×34)이 있다. 아래에 OK(229,112)와 Cancel(313,112)이 있다.
- 메뉴와 대화상자는 모두 Escape로 닫았다. OK, Help, 도구 단추 Edit과 Remove는 누르지 않았다.

## 바꾼 것

- 트리에서 두 모드 모두 File Status Colors 뒤, Shelf 앞에 있다. 원본처럼 프로젝트 표시가 붙는다.
- 행은 새 설정 `rocketbrain.vcs.issueNavigation`(`[{ issueRegexp, linkRegexp }]`, 최대 50개)이다.
- Add… 메뉴는 원본의 세 항목이다.
  - Add Issue Navigation Link: 패턴과 링크를 받는다. Example의 Issue ID에 예시를 치면 Issue link 칸에 링크가 나온다. 링크에서 `$0`은 맞은 글 전체, `$1`–`$9`는 묶음이다.
  - Add JIRA Pattern과 Add YouTrack Pattern: 주소를 받는다. 대문자 프로젝트 키, 대시, 숫자로 된 ID 패턴을 더한다. 링크는 JIRA가 `주소/browse/$0`, YouTrack이 `주소/issue/$0`이다. 주소는 http와 https만 받는다.
- 행을 고르면 Edit과 Remove가 켜진다. Edit(또는 두 번 누르기, Enter)은 같은 대화상자를 "Edit Issue Navigation Link" 제목으로 연다. Remove와 Delete는 행을 지운다.
- Apply는 설정 창의 다른 변경과 함께 목록 전체를 쓴다. 메뉴와 대화상자는 Escape와 Cancel로 닫히고 아무것도 바꾸지 않는다.
- Git Log 창: 고른 커밋의 Commit Details 메시지에서 패턴에 맞는 글이 링크 단추가 된다.
  - 누르면 창이 고른 커밋의 메시지에서 링크를 다시 찾는다. 그 링크가 http나 https일 때만 기본 브라우저로 연다.
  - 설정이 바뀌면 창을 다시 그린다.
- 설명 줄, 빈 표 글, 예시 값은 Rocketbrain 문장이다.

## 시험

- `test/desktop-workbench-vcs-issue-navigation.test.js`
  - 행 읽기, `$0`–`$9` 채우기, 주소 검사.
  - 두 모드의 빈 페이지와 단추 상태.
  - Add Issue Navigation Link의 예시 링크, 잘못된 패턴 안내, 더한 행과 Apply 쓰기.
  - JIRA와 YouTrack 행. 잘못된 주소 안내, Escape와 Cancel.
  - Edit과 Remove 뒤 Apply 쓰기.
- `test/git-issue-links.test.js`
  - 패턴 걸러내기. 링크는 http와 https만 둔다.
  - 겹치는 맞음은 앞선 것, 긴 것이 이긴다.
  - Log 창 HTML이 링크 단추를 담고 메시지의 마크업을 그대로 글로 둔다.
  - 실제 Git 저장소에서 커밋을 고르기 전에는 링크가 열리지 않는다. 고른 뒤 두 번째 링크가 브라우저로 간다. 없는 자리와 잘못된 값은 열리지 않는다. 설정에서 패턴을 지우면 링크가 사라진다.
- `test/settings-editor-general-layout.test.js`: 두 모드에서 설명 줄, 틀, 도구 단추, 머리, 열, 표, 빈 표 글이 원본과 1.5px 안이다.
- `test/desktop-settings-catalog.test.js`: 두 모드 트리 순서에 새 페이지가 있다.
- 오프라인 시험 전체: 5,034개 중 4,691개 통과, 338개 건너뜀, 5개 실패. 둘은 전부터 있던 Project Space 관찰 시험이다. 셋은 Java 엔진 압축 풀기 시험인데, 같은 때 빌드 산출물을 내려받아 디스크가 바빴다. `test/java-provision-cancel.test.js`만 다시 돌리자 6개 모두 통과했다.

## 설치본 결과

- CI 실행 49104964557, 산출물 16672967255. 설치 파일 SHA-256은 `8fb1697b91553af011bcb93466f8a97ffcc5c55db2e03920f06aca7265623ff8`이다. 제품 0.270.0, 확장 0.305.129로 격리 폴더에 설치했다.
- IntelliJ IDEA 모드, 새 프로필 s121. 커밋 메시지가 "Fix RB-12 and PROJ-7 in the parser"인 Git 저장소를 열었다.
- Ctrl+Alt+S로 설정을 열고 Version Control을 펼쳤다. Issue Navigation이 File Status Colors 뒤, Shelf 앞에 있고 제목에 프로젝트 표시가 있다.
  - 설명 줄, 틀, 도구 단추, 머리, 열, 표, 빈 표 글 15개 자리가 모두 원본과 1.5px 안이다.
  - Add…는 켜져 있고 Edit과 Remove는 꺼져 있다.
- Add…를 누르자 172×88 메뉴에 세 항목이 보였다. Add Issue Navigation Link를 눌렀다.
  - 대화상자의 칸과 단추는 원본 자리에서 1px 안이다. 이름 205,51, 칸 92,181, OK 325,315 등이다.
  - 칸에 GH-(\\d+), 링크, GH-5를 치자 Issue link 칸에 https://code.example.com/o/r/issues/5가 나왔다.
  - 패턴을 (로 바꾸고 OK를 누르자 "Enter a valid regular expression of up to 500 characters."가 보였고 대화상자는 닫히지 않았다.
  - RB-(\\d+)와 https://issues.example.com/RB-$1로 고치고 OK를 누르자 행이 생겼다. 행이 골라졌고 세 도구 단추가 모두 켜졌다.
- Add JIRA Pattern을 눌렀다. 주소 칸에 https://jira.example.com/을 치고 Enter를 눌렀다. 두 번째 행(프로젝트 키 패턴, https://jira.example.com/browse/$0)이 생겼다.
- Apply하자 settings.json의 `rocketbrain.vcs.issueNavigation`에 두 행이 들어갔다.
- Search Everywhere의 Actions에서 Show Git Log를 실행하고 커밋을 골랐다.
  - Commit Details의 메시지에서 RB-12와 PROJ-7이 링크 색으로 보였다.
  - 링크를 누르면 사용자 브라우저가 열리므로 누르지 않았다. 여는 동작은 시험에서 확인했다.
- 설정을 다시 열고 두 번째 행을 골라 Edit을 눌렀다.
  - "Edit Issue Navigation Link" 대화상자에 그 행의 패턴과 링크가 들어 있었다.
  - Escape를 누르자 대화상자만 닫히고 설정 창은 남았다.
  - Remove를 누르고 Apply하자 settings.json에 첫 행만 남았다.
- DataGrip 모드: 틀 폭 668, Link 열 x 356을 포함해 14개 자리가 원본과 1.5px 안이다.
- 다음 판에서 고칠 차이
  - 두 대화상자가 공용 대화상자의 최소 높이 420px로 그려져 아래가 비었다.
  - Issue link (replacement expression): 이름이 칸 밑까지 이어졌다.
  - Help 단추의 아이콘이 빈 네모로 보였다.

## 남은 차이

- 원본은 패턴을 프로젝트마다 둔다. Rocketbrain은 다른 설정 페이지처럼 사용자 설정에 둔다.
- 편집 대화상자의 제목은 관찰하지 않았다. Add 대화상자를 본떴다.
- 메뉴의 크기는 원본과 같다. 도구 단추 아래에 여는 자리는 기록하지 않았다.
- 잘못된 값에 대한 원본의 안내는 관찰하지 않았다. Rocketbrain은 대화상자 안에 글로 알린다.
- Help는 열 페이지가 없어 자리만 지키고 비활성이다.
- 링크는 Git Log 창의 Commit Details에만 생긴다. 커밋 목록의 제목, Source Control, 편집기 주석에는 아직 없다.
