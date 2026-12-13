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

## 남은 차이

- 원본은 패턴을 프로젝트마다 둔다. Rocketbrain은 다른 설정 페이지처럼 사용자 설정에 둔다.
- 편집 대화상자의 제목은 관찰하지 않았다. Add 대화상자를 본떴다.
- 메뉴의 크기는 원본과 같다. 도구 단추 아래에 여는 자리는 기록하지 않았다.
- 잘못된 값에 대한 원본의 안내는 관찰하지 않았다. Rocketbrain은 대화상자 안에 글로 알린다.
- Help는 열 페이지가 없어 자리만 지키고 비활성이다.
- 링크는 Git Log 창의 Commit Details에만 생긴다. 커밋 목록의 제목, Source Control, 편집기 주석에는 아직 없다.
