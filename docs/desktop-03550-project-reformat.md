# Desktop 0.355.0 Project 트리의 Reformat Code와 Optimize Imports

Java 모드의 Project 트리에서 파일 행과 디렉터리 행 메뉴의 Reformat Code(Ctrl+Alt+L)와 Optimize Imports(Ctrl+Alt+O)가 동작한다. 0.354.0까지는 두 행이 꺼져 있었다. 0.353.0 설치본에서 찾은 데이터 소스 Move 메뉴의 차이도 고쳤다.

## 원본 기록

IntelliJ IDEA 2026.3 격리본(ps-observe 프로젝트, `_local/qa-0351/observed.md`의 "Reformat Code and Optimize Imports from the Project tree", 그림 `orig-idea/pages-0355`):

- 디렉터리 행(src/chain)과 파일 행(Far.java) 메뉴 모두 Reformat Code [Ctrl+Alt+L], Optimize Imports [Ctrl+Alt+O]가 Delete… 바로 앞에 있다.
- 디렉터리의 Reformat Code는 "Reformat Code" 창(585x452)을 연다.
  - 첫 줄은 "Directory '<슬래시로 쓴 전체 경로>'"다.
  - Options 묶음: Include subdirectories(켜짐), Optimize imports, Rearrange entries, Only changes uncommitted to VCS(꺼진 채 비활성, VCS 없음), Cleanup code.
  - Filters 묶음: Scope 체크와 비활성 "Project Files" 목록과 "…" 단추, File mask(s) 체크와 비활성 "*.java" 칸.
  - Help, Run(기본 단추, 포커스), Cancel. Escape로 닫았다.
- 디렉터리의 Optimize Imports는 "Optimize Imports" 창(356x160)을 연다. "Directory 'chain'"(이름만), 비활성 "Only process files with changes uncommitted to VCS", Help, Run(기본, 포커스), Cancel. Escape로 닫았다.
- 파일의 Reformat Code는 "Reformat Files" 창(264x243)을 연다. "Reformat selected files?" 아래 Optimize imports, Rearrange entries, Only changes uncommitted to VCS(비활성), Cleanup code가 모두 꺼져 있고, OK(기본, 포커스)와 Cancel만 있다. Help가 없다. Escape로 닫았다.
- 파일의 Optimize Imports는 창 없이 바로 돌았다. 풍선 알림도 없었다. import가 없는 Far.java는 그대로였다.

## 바뀐 것

- Project 트리 파일 행과 디렉터리 행의 Reformat Code와 Optimize Imports가 켜졌다. 트리에 포커스가 있을 때 Ctrl+Alt+L과 Ctrl+Alt+O도 같은 동작이다. 편집기 안에서는 예전처럼 편집기 파일에 동작한다.
- 디렉터리 하나의 Reformat Code는 원본과 같은 자리의 "Reformat Code" 창을 연다. Run을 누르면 고른 디렉터리의 파일을 Java 서식기와 각 언어의 서식기로 다시 정리한다.
  - Include subdirectories를 끄면 그 디렉터리 바로 아래 파일만 정리한다.
  - Optimize imports를 켜면 Java 파일의 import도 정리한다.
  - File mask(s)를 켜면 칸이 열리고, 칸이 비면 Run이 꺼진다. 쉼표로 여러 마스크를 쓸 수 있고 *와 ?를 받는다. 경로가 든 마스크는 받지 않는다.
- 파일 행(여러 행을 고른 경우 포함)의 Reformat Code는 "Reformat Files" 창을 연다. OK를 누르면 고른 파일을, 디렉터리가 섞여 있으면 그 아래 파일까지 정리한다.
- 파일만 고른 Optimize Imports는 창 없이 바로 import를 정리한다. 디렉터리가 있으면 "Optimize Imports" 창을 먼저 연다.
- 저장되어 있던 파일은 정리한 뒤 저장한다. 저장하지 않은 변경이 있던 파일은 정리만 하고 저장하지 않는다.
- 데이터 소스 행 메뉴의 Move ▸ Up, Down, To Top Level이 메뉴를 연 행의 상태를 따른다. 0.353.0 설치본에서는 다른 행이 선택된 채 처음 오른쪽 클릭한 행에서 Up이 꺼져 보였다. 이제 확장이 데이터 소스 행마다 Move 상태를 색과 함께 작업대에 미리 보내고, 메뉴는 그것을 읽는다.

## 원본과 다른 점과 내가 정한 것

- Rearrange entries, Cleanup code, Only changes uncommitted to VCS, Scope는 꺼진 채 비활성이다. Rocketbrain에는 아직 이 동작이 없다. 원본의 VCS 행은 이 프로젝트에 VCS가 없어서 꺼져 있었다.
- Help 단추는 다른 창들처럼 꺼져 있다.
- import 정리는 Java 파일에만 한다. 다른 파일은 서식만 정리한다.
- 디렉터리 아래를 볼 때 `.git`, `.idea`, `.vscode`, `.gradle`, `node_modules`, `target`, `dist`와 링크는 건너뛴다. 원본은 프로젝트에서 제외된 폴더를 보지 않는데, Rocketbrain은 아직 제외 폴더를 따로 두지 않아 이 목록으로 정했다.
- 한 번에 2000개가 넘는 파일은 정리하지 않고 더 적게 고르라고 알린다. 2MB가 넘는 파일과 열 수 없는 파일은 건너뛴다.
- 정리가 끝나면 상태 표시줄에 "Reformatted N files" 또는 "All files are well formatted"를 5초 보인다. 디렉터리의 Optimize Imports는 "Optimized imports in N files" 또는 "Imports are already optimized"를 보인다. 원본에서 Run과 OK는 누르지 않아 끝난 뒤 알림을 보지 못했다. 파일의 Optimize Imports는 원본처럼 아무것도 보이지 않는다.
- 디렉터리 둘 이상을 고른 Optimize Imports의 창 첫 줄은 "N selected items"로 썼다. 원본에서 보지 않았다.
- 디렉터리 여럿 또는 파일과 디렉터리를 섞어 고른 Reformat Code는 Reformat Files 창을 연다. 원본에서 보지 않았다.

## 시험

- `test/project-reformat.test.js`
  - 파일 마스크가 *, ?, 쉼표를 받고 경로를 거절한다.
  - 디렉터리의 Reformat Code가 기록한 창을 묻고, 하위 디렉터리와 마스크와 건너뛸 폴더를 따라 파일을 정리해 저장한다. 하위 디렉터리를 끄면 바로 아래 파일만, Cancel은 아무것도 하지 않는다.
  - 파일의 Reformat Code는 Reformat Files 창을 묻고, Optimize imports를 켜지 않으면 import를 두고 서식만 정리한다. 이미 정리된 파일은 저장하지 않는다.
  - 파일의 Optimize Imports는 묻지 않고, 디렉터리의 Optimize Imports는 먼저 묻는다. 저장하지 않은 파일은 저장하지 않은 채 남는다. Project 파일이 아닌 행은 거절한다.
  - 두 행이 파일 행과 디렉터리 행 메뉴에서 명령을 갖고, Ctrl+Alt+L과 Ctrl+Alt+O가 Project 트리에서만 동작한다.
  - 브라우저에서 Reformat Code 창이 Options와 Filters를 기록한 순서로 보이고, File mask(s) 체크가 칸을 열며, 빈 마스크에서 Run이 꺼진다. Reformat Files 창에는 Help가 없다.
- `test/data-source-places.test.js`: 확장이 데이터 소스 행마다 Move 상태(Up, Down, 폴더 안)를 작업대에 보낸다.
- `test/desktop-data-source-colors.test.js`: Move ▸ Up, Down, To Top Level이 포커스가 간 행의 상태를 따르고, 데이터 소스가 아닌 행에서는 문맥 값을 따른다.

## 설치본 결과

설치한 0.355.0(커밋 b6f17438)에서 시험용 프로젝트로 확인했다. 확인용으로 src/main/java/demo/fmt/Messy.java를 만들었다. 쓰지 않는 import 두 줄과 흐트러진 들여쓰기·띄어쓰기가 있는 파일이다.

- Database 모드에서 MariaDB 11.4 QA가 선택된 채로 second.sqlite를 처음 오른쪽 클릭하니 Move ▸ Up이 켜져 있었다. 0.353.0 설치본의 차이가 사라졌다. 이어서 폴더 안 MariaDB 11.4 QA를 처음 오른쪽 클릭하니 Up, Down이 꺼지고 To Top Level이 켜져 있었다.
- Java 모드 Project 트리에서 디렉터리 fmt와 파일 Messy.java의 메뉴에 Reformat Code [Ctrl+Alt+L]와 Optimize Imports [Ctrl+Alt+O]가 켜져 있었다.
- fmt의 Reformat Code는 "Reformat Code" 창(584 너비)을 기록한 순서로 열었다. Options와 Filters 묶음, 비활성 Scope 목록 "Project Files", 비활성 "*.java" 칸, Help, Run, Cancel이 있었다.
- 그 창에서 Optimize imports를 켜고 Run을 누르니 Messy.java의 들여쓰기와 띄어쓰기가 정리되고 파일이 저장되었다. 그러나 쓰지 않는 import 두 줄은 남았다. Java 지원은 "Organize imports" 동작의 편집 내용을 동작을 풀어 달라고 해야만 준다. 0.357.0에서 고친다.
- 창 첫 줄의 경로가 "d:/Workspace/…"처럼 소문자 드라이브 글자로 시작했다. 원본은 대문자로 쓴다. 0.357.0에서 고친다.
- fmt에는 디렉터리가 없는데 Include subdirectories가 켜져 있었다. DataGrip에서 디렉터리가 없는 디렉터리는 꺼진 채 비활성인 것을 본 뒤 0.356.0에서 맞췄다.
- Messy.java의 Reformat Code는 "Reformat Files" 창(264x242)을 열었다. OK를 누르니 서식만 정리되고 상태 표시줄에 "Reformatted 1 file"이 보였다.
- 트리에서 Messy.java를 고르고 Ctrl+Alt+L을 누르니 같은 Reformat Files 창이, fmt를 고르고 Ctrl+Alt+O를 누르니 "Optimize Imports" 창(356 너비, "Directory 'fmt'")이 열렸다. Escape로 닫았다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다. 주 메뉴가 아닌 Project 트리 행 메뉴가 늘어서 이 수는 그대로다.
