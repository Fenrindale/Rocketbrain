# Desktop 0.356.0 Files 창의 Reformat Code

Database 모드 Files 창의 파일 행 메뉴에서 Reformat Code(Ctrl+Alt+L)가 동작한다. 파일이나 디렉터리 행에 포커스를 두고 Ctrl+Alt+L을 눌러도 된다. 0.355.0까지는 꺼져 있었다. Java 모드의 Project 트리와 같은 창을 쓰고, 원본에서 본 두 가지를 양쪽에 맞췄다.

## 원본 기록

DataGrip 2026.3 격리본(grid-observe 프로젝트, `_local/qa-0351/observed.md`의 "Reformat Code from the Files window", 그림 `orig-dg/pages-0356`):

- 파일 행(notes.sql)과 디렉터리 행(reports) 메뉴 모두 Reformat Code [Ctrl+Alt+L]가 Delete… 바로 앞에 있다.
- notes.sql의 Reformat Code는 "Reformat Files" 창(264x243)을 열었다. Optimize imports와 Rearrange entries가 꺼진 채 비활성이었다. Only changes uncommitted to VCS도 비활성이고, Cleanup code만 고를 수 있었다. OK(포커스), Cancel. Escape로 닫았다.
- reports의 Reformat Code는 "Reformat Code" 창(574x452)을 열었다.
  - 첫 줄은 슬래시로 쓴 전체 경로의 "Directory '…/reports'"였다.
  - reports 안에는 디렉터리가 없다. Include subdirectories가 꺼진 채 비활성이었다. IntelliJ IDEA에서 하위 디렉터리가 있는 src/chain은 켜진 채 고를 수 있었다.
  - Optimize imports, Rearrange entries, Cleanup code는 고를 수 있었고, VCS 줄은 비활성이었다.
  - File mask(s)의 값은 "*.sql"이었다. 목록에는 SQL 계열 확장자들이 있었다. Scope 목록은 "Project Files"였다.
  - Help, Run(포커스), Cancel. Escape로 닫았다.

## 바뀐 것

- Files 창 파일 행의 Reformat Code가 켜졌다. 파일은 "Reformat Files" 창을 거쳐 SQL 서식기로 정리한다. Files 창에서 파일이나 디렉터리를 고르고 Ctrl+Alt+L을 눌러도 된다.
- 디렉터리는 "Reformat Code" 창(574 너비)을 거친다. File mask(s)의 값은 "*.sql"이다. Java 모드 Project 트리는 예전처럼 585 너비, "*.java"다.
- 두 모드 모두, 디렉터리 안에 디렉터리가 없으면 Include subdirectories가 꺼진 채 비활성이다. 있으면 켜진 채 고를 수 있다.
- 두 모드 모두, Reformat Files 창의 Optimize imports는 고른 파일 가운데 Java 파일이 있을 때만 고를 수 있다. SQL 파일만 고르면 꺼진 채 비활성이다.
- 신뢰하지 않은 프로젝트에서는 Reformat Code와 Optimize Imports가 파일을 바꾸지 않고 프로젝트를 신뢰하라고 알린다.

## 원본과 다른 점과 내가 정한 것

- Files 창의 디렉터리 행 메뉴는 아직 원본 행 순서로 기록해 두지 않았다. 디렉터리에서는 Ctrl+Alt+L로만 연다. 디렉터리 행 메뉴 전체는 다음 단위에서 맞춘다.
- Cleanup code는 원본 SQL 파일에서 고를 수 있었지만 Rocketbrain에는 아직 이 동작이 없어 꺼 두었다. Rearrange entries도 디렉터리 창에서 꺼져 있다.
- 원본 창 너비는 IntelliJ IDEA 585, DataGrip 574였다. 경로 길이를 따르는지는 확인하지 않아 제품별로 본 값을 쓴다.
- File mask(s) 칸은 목록이 아닌 입력 칸이다. 원본의 확장자 목록은 넣지 않았다.
- Files 창에서는 한 행만 고를 수 있어 여러 파일을 한꺼번에 정리하지 않는다.
- 데이터베이스 콘솔과 Scratches 행은 이 동작을 받지 않는다. 원본에서 보지 않았다.

## 시험

- `test/project-reformat.test.js`
  - 하위 디렉터리가 없는 디렉터리에서 Include subdirectories가 꺼진 채 비활성이고, 신뢰하지 않은 프로젝트는 거절한다.
  - Files 창의 SQL 파일은 Optimize imports가 비활성인 Reformat Files 창을 거쳐 정리되고, 디렉터리는 574 너비, "*.sql" 마스크로 하위 디렉터리까지 정리된다. 콘솔 행과 프로젝트 밖 파일은 거절한다.
  - Files 창 파일 행의 Reformat Code가 명령을 갖고, Ctrl+Alt+L이 Files 창에서 동작한다.

## 설치본 결과

설치한 0.356.0(커밋 2cf0298d)에서 시험용 프로젝트로 확인했다. 확인용으로 sql/fmt/messy.sql을 만들었다. 한 줄에 몰아 쓰고 띄어쓰기가 흐트러진 SELECT 한 문장이다.

- Database 모드 Files 창에서 messy.sql 메뉴의 Reformat Code는 "Reformat Files" 창을 열었다. 네 칸이 모두 비활성이었고 OK를 누르니 문장이 SELECT, FROM, WHERE 세 줄로 정리되어 저장되고 상태 표시줄에 "Reformatted 1 file"이 보였다.
- 트리에서 messy.sql을 고르고 Ctrl+Alt+L을 누르니 같은 창이 열렸다. Escape로 닫았다.
- 디렉터리 fmt를 고르고 Ctrl+Alt+L을 누르니 "Reformat Code" 창이 열렸다. fmt에는 디렉터리가 없어 Include subdirectories가 꺼진 채 비활성이었고, 마스크 칸에 "*.sql"이 보였다. Run을 누르니 파일이 정리되고 "Reformatted 1 file"이 보였다.
- 디렉터리 행 메뉴는 아직 예전 두 행(Exclude from Project, Copy…)이라 Reformat Code가 없었다. 원본 순서의 디렉터리 행 메뉴는 0.357.0에서 들어간다.
- 창 첫 줄 경로가 "d:/Workspace/…"로 소문자 드라이브 글자였다. 0.357.0에서 고쳤다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
