# Desktop 0.379.0 The diff preview of the History tab

## 원본 기록

0.378.0을 만들 때 IntelliJ IDEA 2026.3(ps-observe, src/demo/Dates.java)의 History 탭에서 본 것을 쓴다(_local/qa-0351/observed.md). 이번에 원본을 새로 누르지는 않았다.

- History 탭 오른쪽(목록 옆)에 고른 커밋과 그 부모의 비교 미리보기가 있다.
  - 미리보기의 도구 줄: Previous Difference, Next Difference, Jump to Source, Collapse Unchanged Fragments(눌린 상태), 오른쪽에 "1 difference", Side-by-side와 Unified 한 쌍(Unified 골라짐), Settings.
  - 제목: 왼쪽은 자물쇠, 부모의 8자 해시와 파일 경로, 오른쪽은 자물쇠와 그 커밋의 8자 해시. 제목의 풍선 도움말은 "[해시] 메시지 by 작성자 on 날짜" 꼴이다.
  - 내용은 한 칸(Unified) 보기이고 바뀌지 않은 부분이 접혀 있다.
- View Options의 "Layout": Show Details, ✓ Show Diff Preview, Diff Preview Location ▸(Bottom, ✓ Right).

## 바뀐 것

- History 탭 오른쪽에 비교 미리보기가 선다. 목록에서 커밋 하나를 고르면 그 커밋이 남긴 파일과 부모의 파일을 보인다.
  - 도구 줄은 원본의 순서다. 이전과 다음 차이(Shift+F7, F7), Jump to Source, Collapse Unchanged Fragments, 차이 수, Side-by-side와 Unified, Settings.
  - 처음에는 Unified에 바뀌지 않은 부분을 접은 모습이다. Settings는 Local History와 같은 비교 설정 목록이다.
  - Jump to Source는 지금 파일을 편집기에 열고, 미리보기에서 보던 줄로 간다.
  - 파일이 처음 생긴 커밋은 부모 쪽이 없고, 그 커밋 쪽만 보인다. 지워진 커밋은 부모 쪽만 보인다.
  - 이름이 바뀐 커밋은 부모 쪽을 옛 이름으로 읽는다.
- View Options의 Show Diff Preview가 미리보기를 끄고 켠다. Diff Preview Location의 Bottom과 Right가 미리보기를 목록 아래나 오른쪽에 둔다.
  - 목록과 미리보기 사이 선을 끌어 크기를 바꾼다. 켜짐, 자리, 크기는 Git 창 설정과 함께 남는다.
- 비교 편집기는 Local History와 History for Selection이 쓰는 것과 같다.

## 원본과 다른 점과 내가 정한 것

- Show Details는 아직 꺼진 행이다. 원본에서 켜 보지 않았다.
- 미리보기의 비교 설정(보기 종류, 접기, Settings 목록)은 모든 History 탭이 함께 쓰고 IDE를 닫으면 처음으로 돌아간다. 원본에서 이것이 남는지는 보지 않았다.
- 처음 크기는 원본 그림처럼 390픽셀이다. 아래로 옮겨도 같은 크기를 높이로 쓴다.
- 경로는 저장소의 다른 곳처럼 "/"로 쓴다. 원본은 Windows에서 "\"를 쓴다.
- 오른쪽 제목의 풍선 도움말은 원본 꼴이다. 왼쪽 제목에는 부모 커밋의 메시지를 읽지 않으므로 "경로 (parent of 해시)"를 쓴다.
- 5MB가 넘거나 NUL 문자가 있는 파일은 글이 아닌 내용으로 보인다.
- 여러 커밋을 고르면 미리보기는 "Nothing to show"이다. 원본에서 여러 줄을 골라 보지 않았다.

## 시험

- Git 창 브라우저 시험(desktop-git-window.test.js): 미리보기 도구 줄의 단추와 켜짐, 차이 수, 두 제목, 부모와 커밋의 내용, 처음 설정(Unified, 접힘), 너비 390, 파일이 생긴 커밋의 한쪽 보기, F7과 Shift+F7, Jump to Source의 줄, View Options로 끄고 켜기, 아래로 옮기기와 선의 방향, 저장된 자리.

## 설치본 결과

Windows 설치본 0.379.0(커밋 729cafd4)을 프로필 s160으로 띄워 시험 저장소 _local/qa-0364/work에서 눌러 보았다.

- Database 모드에서 편집기 오른쪽 클릭 Git ▸ Show History로 first.sql의 History 탭을 열었다. 목록 오른쪽에 비교 미리보기가 섰고, 도구 줄은 이전 차이, 다음 차이, Jump to Source, Collapse Unchanged Fragments, 차이 수("1 difference"), Side-by-side와 Unified, Settings 순서였다.
- Change first를 고르자 df1954ce(부모)와 2a02c7ad의 first.sql이 Unified로 보였다. Side-by-side를 누르자 두 칸으로 바뀌었다.
- 파일이 처음 생긴 First query를 고르자 f3572749 쪽만 보였다. Jump to Source를 누르자 first.sql 편집기의 커서가 1:1로 갔다.
- View Options의 Diff Preview Location ▸ Bottom을 누르자 미리보기가 목록 아래로 갔고, Right로 오른쪽에 돌아왔다. Show Diff Preview를 끄자 목록만 남았고 다시 켜자 돌아왔다.
- Window ▸ Active Tool Window ▸ Maximize Tool Window(Ctrl+Shift+')로 Git 창을 키우고 되돌렸다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 254개(꺼짐 65)다. 두 모드를 합친 켜진 행은 672개로, 원본 메뉴 행 841개의 79.9%다.
