# Desktop 0.268.0 Version Control › File Status Colors

두 모드 설정 창에 원본의 Version Control › File Status Colors 페이지를 넣었다. 왼쪽 목록의 상태 가운데 Git이 편집기에서 파일 색으로 쓰는 여섯 가지는 색을 바꿀 수 있고, 바꾼 색은 `workbench.colorCustomizations`에 들어간다. 나머지 상태는 기록된 색으로 보이고 바꿀 수 없다.

## 원본 기록

- IntelliJ IDEA: `orig-idea/settings-vcs-file-status-colors-0268.png`, `.json`. Added를 고른 오른쪽: `-added-0268.png`, `.json`. 색이 없는 Hijacked를 고른 오른쪽: `-hijacked-0268.png`, `.json`. 모든 상태의 상자, 색, Restore Default 상태: `-values-0268.txt`.
- DataGrip: `orig-dg/settings-vcs-file-status-colors-0268.png`, `-added-0268.png`, `.json`. 목록과 자리가 같다(페이지가 29px 왼쪽에서 시작).
- 왼쪽에 상태 20개 목록(252×513)이 있다. 색을 바꾼 상태 앞에 `*`가 붙고, 목록 아래에 그 표시의 뜻이 한 줄 있다. 오른쪽에는 고른 상태의 File Status Color 상자, 그 옆 색 칸(69×34, 색 값을 글로 보임), 아래 Restore Default 단추가 있다.
- 색이 없는 상태(Hijacked, Obsolete, Suppressed, Switched, Up to date)는 상자가 꺼져 있고 색 칸이 비고 Restore Default가 비활성이다.
- 자리(제목 띠 아래 기준): 목록 45–558, 첫 줄 58에서 22px씩, 상자 58.5, 색 칸 59, Restore Default 99, 아래 표시 글 577.5. 페이지 왼쪽에서 상태 이름 27, 상자 268, 색 칸 396, Restore Default 265.
- 행을 눌러 보기만 했고 색 칸, 상자, Restore Default는 누르지 않았다. 페이지는 Escape로 닫았다.

## 바꾼 것

- 트리에서 두 모드 모두 Directory Mappings 뒤, Shelf 앞에 있다.
- Added, Deleted, Ignored, Merged with conflicts, Modified, Unknown은 Git 확장의 파일 색(`gitDecoration.addedResourceForeground`, `deletedResourceForeground`, `ignoredResourceForeground`, `conflictingResourceForeground`, `modifiedResourceForeground`, `untrackedResourceForeground`)이다. 처음에는 지금 테마의 색을 보인다.
- 색 칸을 누르면 색 고르기가 열린다. 고른 색은 Apply 때 `workbench.colorCustomizations`에 그 키로 들어가고, 다른 키는 그대로 둔다. 바꾼 상태 앞에 `*`가 붙고 Restore Default가 켜진다.
- Restore Default는 그 키를 빼서 테마 색으로 돌린다. 마지막 키를 빼면 Apply가 설정을 지운다. 저장하지 않은 색을 되돌리면 바뀐 것이 없다.
- 나머지 14개 상태와 File Status Color 상자는 기록된 값으로 비활성이다. Rocketbrain에는 그 상태가 없거나 색을 끄는 설정이 없다.
- 목록 아래 글은 Rocketbrain 문장이다.

## 시험

- `test/desktop-workbench-file-status-colors.test.js`
  - 색 글: `#abc`, `rgb()`, `rgba()`를 원본처럼 대문자 16진수로 쓴다.
  - 두 모드에서 상태 20개가 원본 순서이고, 바꿀 수 있는 것은 여섯 개다. Added는 켜진 상자와 73BD79, Hijacked는 꺼진 상자와 빈 색 칸, Merged는 바꿀 수 없는 CF84CF다.
  - Modified에 색을 고르면 `*`가 붙고 Apply 전에는 쓰지 않는다. Apply하면 다른 키와 함께 `workbench.colorCustomizations`에 들어가고, Restore Default 뒤 Apply하면 그 키만 빠진다.
  - 저장된 하나뿐인 색을 Restore Default하면 설정이 지워진다. 저장하지 않은 색을 되돌리면 Apply가 꺼진다.
- `test/settings-editor-general-layout.test.js`: 두 모드에서 목록 위아래와 폭, 첫·가운데·끝 상태, 상자, 색 칸, Restore Default, 아래 글의 자리와 왼쪽 끝이 원본과 1.5px 안이다.
- `test/desktop-settings-catalog.test.js`: 두 모드 트리 순서에 새 페이지가 있다.
- 오프라인 시험 전체: 5,017개 중 4,677개 통과, 338개 건너뜀, 2개 실패. 실패 둘은 전부터 있던 Project Space 관찰 시험이다.

## 설치본 결과

- CI 실행 49099743245, 산출물 16670123964. 설치 파일 SHA-256은 `2a11c3cbd353916daa9e5088caaeb5a86753b864c597aa85ca38f2b2797fff4f`이다. 제품 0.268.0, 확장 0.305.127로 격리 폴더에 설치했다.
- IntelliJ IDEA 모드, 새 프로필 s119. 커밋 뒤 한 파일을 바꾸고 새 파일 하나를 둔 Git 저장소를 열었다. 탐색기에서 바뀐 파일은 E5BA7D, 새 파일은 73C991로 보였다.
- Ctrl+Alt+S로 설정을 열고 Version Control을 펼쳤다. File Status Colors가 Directory Mappings 뒤, Shelf 앞에 있다.
- 페이지의 자리는 레이아웃 시험 값과 같다. 목록 45–558, x 22, 폭 252. 상태 이름은 58부터 22px씩, x 49. 상자 58.5, x 290. 색 칸 59, x 418, 폭 69. Restore Default 99, x 287, 폭 116. 아래 글 577.
- 처음에는 Added가 골라져 있고 색 칸이 73C991, Restore Default는 비활성이다.
- Modified 줄을 눌렀다. 색 칸이 E5BA7D로 바뀌었다.
- 색 선택 창은 운영체제 창이라 열지 않았다. 대신 숨은 색 입력에 #ff40a0을 넣고 input 이벤트를 보냈다.
  - 줄 앞에 *가 붙고 이름이 그 색이 되었다. 색 칸은 FF40A0, Restore Default가 켜졌고 "1 pending changes"가 보였다.
  - Apply하자 settings.json에 `workbench.colorCustomizations: { "gitDecoration.modifiedResourceForeground": "#ff40a0" }`가 들어갔다. 탐색기의 바뀐 파일도 그 색이 되었다.
- Restore Default를 누르고 Apply했다. settings.json에서 `workbench.colorCustomizations`가 빠졌고 탐색기 색이 E5BA7D로 돌아왔다.
- DataGrip 모드도 같은 자리다.
- 원본과 다른 점이 둘 있다. 다음 판에서 고친다.
  - 가장 긴 이름인 Merged with text and property conflicts가 목록 폭을 넘어 가로 스크롤 막대가 생겼다. 원본은 목록 안에 들어간다.
  - Restore Default 직후 Apply 전에는 색 칸에 이전 색이 남아 있다. Apply하면 테마 색으로 바뀐다.

## 남은 차이

- 원본의 색 고르기 창 대신 운영체제의 색 고르기가 열린다.
- File Status Color 상자로 색을 끄는 동작이 없다.
- Version Control의 Commit, Issue Navigation 페이지는 아직 없다.
