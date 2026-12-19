# Desktop 0.383.0 합치는 동안의 표시

## 원본 기록

2026-12-19에 IntelliJ IDEA 2026.3(ps-observe)에서 명령줄로 충돌이 나는 합치기를 만들고 본 것이다(docs/desktop-03820-git-conflicts.md와 같은 관찰). 아무 버튼도 누르지 않았고 관찰 뒤 git merge --abort로 돌렸다.

- 제목 줄: 브랜치 위젯이 경고 표시와 "Merging main"을 보이고, 그 바로 뒤에 작은 버튼 둘이 섰다. 초록 >> 버튼의 이름은 Resolve Conflicts…, 빨간 × 버튼의 이름은 Abort Merge였다. git merge --abort 뒤에도 두 버튼은 한동안 남아 있었다.
- 충돌난 파일의 편집기 위에 경고 표시와 "File has unresolved merge conflicts", 오른쪽 끝에 "Resolve conflicts…" 링크가 있는 띠가 섰다. 편집기 글에는 Git이 넣은 충돌 표시 줄이 그대로 보였다.
- Commit 도구 창의 Commit 탭: Changes(2 files) 아래 첫 줄에 굵은 "Merge Conflicts"와 그 뒤 "Resolve" 링크가 있고, 그 아래에 빨간 Dates.java와 흐린 "src\demo"가 있었다. 그다음 줄은 Changes의 다른 파일(합치기로 들어온 tools.jar)이었다.
- 커밋 메시지 칸에는 Git이 합치기에 남긴 메시지가 들어 있었다. 첫 줄은 "Merge branch 'long'"이고 빈 줄 뒤에 "#"로 시작하는 충돌 파일 목록이 있었다.

## 바뀐 것

- 제목 줄(IntelliJ IDEA와 DataGrip 모드 둘 다): 합치는 동안 브랜치 위젯이 경고 표시와 "Merging <지금 브랜치>"를 보이고, 그 뒤에 Resolve Conflicts…(초록 >>)와 Abort Merge(빨간 ×) 버튼이 선다. Resolve Conflicts…는 Conflicts 창을 열고, Abort Merge는 주 메뉴 Git ▸ Abort Merge와 같이 먼저 묻고 합치기를 그만둔다. 합치기가 끝나거나 그만두면 위젯과 버튼이 돌아간다.
- 편집기 위의 띠(두 모드 모두): 합쳐지지 않은 파일을 연 편집기 위에 "File has unresolved merge conflicts"와 "Resolve conflicts…" 링크가 선다. 링크는 Conflicts 창을 연다. 띠는 편집기에서 자리를 받아 줄을 가리지 않는다. 파일이 풀리면 띠가 사라진다. 같은 Java 파일에 JDK 띠도 설 때는 충돌 띠를 보인다.
- 확장은 저장소의 MERGE_HEAD와 git ls-files -u를 보고, 합치는 중인지와 합쳐지지 않은 파일 목록을 화면에 알린다.
- Commit 도구 창:
  - 합쳐지지 않은 파일이 있으면 Changes 아래 첫 줄에 굵은 "Merge Conflicts"와 "Resolve" 링크가 서고, 그 파일들이 그 아래에 충돌 색으로 선다. 그 파일들은 Changes의 다른 줄에는 다시 나오지 않고, Changes의 파일 수에는 들어간다.
  - Resolve는 Conflicts 창을 연다.
  - 합치는 동안 메시지 칸이 비어 있으면 Git이 남긴 합치기 메시지(MERGE_MSG)를 그대로 채운다. 합치기가 끝났을 때 칸의 글이 그 메시지 그대로면 비운다.
  - 합치는 동안의 커밋은 합치기 커밋이다. Git은 합치기의 일부만 커밋하지 못하므로, 체크한 파일을 인덱스에 더한 뒤 합치기가 인덱스에 넣은 것 모두를 두 부모로 커밋한다.
  - 합쳐지지 않은 파일이 남아 있으면 아무것도 더하지 않고 Git의 말("Committing is not possible because you have unmerged files.")로 커밋을 거절한다. 충돌 표시가 남은 파일이 풀린 것으로 표시되는 일을 막는다.
- 0.382.0 설치본에서 찾은 것을 고쳤다.
  - 합치는 중 Commit이 "cannot do a partial commit during a merge"로 실패하던 것은 위의 합치기 커밋으로 고쳤다.
  - Conflicts 창의 파일 줄에 빠져 있던 파일 아이콘이 선다.

## 원본과 다른 점과 내가 정한 것

- 원본에서 두 버튼과 링크를 누르지 않았다. 누른 결과는 0.382.0의 Conflicts 창과 Abort Merge로 정했다.
- 원본의 버튼 >>와 ×의 아이콘 대신 Rocketbrain 아이콘을 쓴다. 버튼은 이름 없이 아이콘만 보이고, 이름은 설명과 화면 읽기에 쓴다.
- 원본은 합치기가 끝난 뒤에도 두 버튼이 한동안 남았다. Rocketbrain은 저장소 상태를 다시 읽는 대로 바로 감춘다.
- Commit 창에서 Merge Conflicts 아래 파일에 체크 상자를 두었다. 원본에서 체크 상자가 있는지는 확인하지 못했다.
- 합치기 커밋을 원본에서 누르지 않아서, 체크하지 않은 파일이 있을 때 원본이 무엇을 묻는지 모른다. Rocketbrain은 묻지 않고 위의 방식대로 커밋한다.
- 합치기 메시지의 "#" 줄은 원본처럼 그대로 보인다. 커밋할 때도 지우지 않는다.

## 시험

- test/desktop-git-merge-state.test.js: 두 모드에서 합쳐지지 않은 파일에만 띠가 서고 자리를 받는지, 링크가 Conflicts 창을 여는지, 파일이 풀리면 띠가 사라지는지, JDK 띠보다 충돌 띠가 먼저인지. 합치는 동안 브랜치 위젯이 "Merging main"과 경고 표시를 보이고 두 버튼이 위젯 뒤에 서는지, 두 버튼이 Git 창의 conflicts와 abortMerge를 부르는지, 합치기가 끝나면 돌아가는지.
- test/git-conflicts.test.js: 합쳐지지 않은 파일과 합치기 메시지를 읽는지, 합쳐지지 않은 파일이 있을 때 커밋이 아무것도 바꾸지 않고 거절되는지, 다 풀린 뒤 커밋이 두 부모의 합치기 커밋이 되고 작업 트리가 깨끗해지는지.
- test/desktop-git-conflicts.test.js: 실제 저장소의 합치기에서 Commit 창의 Changes, Merge Conflicts와 Resolve, 파일 줄, 채워진 메시지, 거절된 커밋, Resolve로 연 Conflicts 창, 다 푼 뒤 Merge Conflicts가 사라지고 커밋이 두 부모를 갖는지.

## 설치본 결과

Windows 설치본 0.383.0(커밋 0d1cf3af)을 프로필 s160으로 띄워 충돌난 시험 저장소 _local/qa-0382/conf에서 눌러 보았다.

- 시험 저장소 _local/qa-0382/conf에서 명령줄로 long을 다시 합쳐 notes.txt와 src/demo/Dates.java에 충돌을 만들고 이 저장소를 열었다.
- 제목 줄의 브랜치 위젯은 경고 표시와 "Merging main"을 보였고, 그 뒤에 초록 > 버튼(Resolve Conflicts…)과 빨간 × 버튼(Abort Merge)이 섰다. 위젯 폭이 좁아 글이 "Merging m…"으로 잘렸다. 0.384.0에서 넓힌다.
- Commit 창은 Changes 2 files 아래에 굵은 Merge Conflicts와 Resolve 링크, 그 아래 충돌 색의 Dates.java(src\demo)와 notes.txt를 보였다. 메시지 칸에는 Git의 합치기 메시지("Merge branch 'long'"과 "# Conflicts:" 줄)가 들어 있었다.
- Dates.java를 열자 편집기 위에 "File has unresolved merge conflicts"와 Resolve conflicts… 링크가 섰다. 함께 Code OSS의 충돌 색칠(Current Change, Incoming Change)과 오른쪽 아래 "Resolve in Merge Editor" 버튼이 보였다. 원본에 없는 것이라 0.384.0에서 없앤다.
- 띠의 Resolve conflicts…, 제목 줄의 Resolve Conflicts… 버튼, Commit 창의 Resolve는 모두 Conflicts 창을 열었다. 제목 줄의 Abort Merge 버튼은 묻는 창을 열었고 Cancel로 닫았다.
- 합쳐지지 않은 파일이 있는 채 Changes를 체크하고 Commit을 누르자 "Commit failed: Committing is not possible because you have unmerged files."가 뜨고 저장소는 그대로였다.
- Conflicts 창에서 Resolve All Simple Conflicts로 notes.txt를, Yours의 Accept로 Dates.java를 풀자 Merge Conflicts 줄이 사라졌다. 편집기 띠는 몇 초 뒤에 사라졌다.
- 다시 Commit을 누르자 "1 file committed: Merge branch 'long'"이 뜨고, 두 부모(main과 long)를 가진 합치기 커밋이 시험용 작성자 Solo로 만들어졌다. 제목 줄은 "main"으로 돌아갔고 두 버튼이 숨었으며 메시지 칸이 비었다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
