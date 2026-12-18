# Desktop 0.361.0 Files 창의 Compare With…

## 원본 기록

DataGrip 2026.3의 Files 창에서 프로젝트에 붙은 내 시험 프로젝트의 행으로 확인했다.

- 파일 행 notes.sql을 오른쪽 클릭하면 메뉴 아래쪽에 Reload from Disk 다음으로 Compare With…(Ctrl+D)와 Compare File with Editor가 보인다.
- Compare With…를 누르면 Windows 기본 파일 고르기 창이 "Select File to Compare"라는 제목으로 열린다.
- 디렉터리 행 reports의 메뉴에도 Compare With…(Ctrl+D)가 있고, 누르면 같은 제목의 창이 열린다.
- 두 번 모두 고르기 창의 취소 단추로 닫았고 아무것도 고르지 않았다. 그래서 고른 뒤의 비교 창은 원본에서 보지 않았다.

## 바뀐 것

- Database 모드 Files 창의 파일 행과 디렉터리 행 메뉴에서 Compare With…가 켜졌다.
- 고르기 창의 제목은 원본처럼 "Select File to Compare"다. 파일 행에서는 파일을, 디렉터리 행에서는 디렉터리를 고른다.
- 파일을 고르면 두 파일의 Diff 편집기가 열리고, 디렉터리를 고르면 Project 창의 Compare With…와 같은 Compare Directories 창이 열린다.
- Files 창에서 프로젝트의 파일이나 디렉터리가 골라져 있을 때 Ctrl+D도 같은 일을 한다. 콘솔이 골라져 있을 때의 Ctrl+D는 이전처럼 Duplicate다.

## 원본과 다른 점과 내가 정한 것

- 원본에서 고른 뒤의 비교 창은 보지 않았다. 비교는 IntelliJ 모드 Project 창의 Compare With…가 이미 쓰는 Diff 편집기와 Compare Directories 창을 그대로 쓰기로 정했다.
- 원본의 고르기 창이 디렉터리 행에서 파일도 고를 수 있는지는 확인하지 않았다. 디렉터리 행에서는 디렉터리만 고르게 했고, 종류가 다른 둘은 비교하지 않는다.
- 프로젝트 밖의 행, 콘솔과 스크래치 행에서는 "Select a local file or directory of the project in Files."라는 알림을 띄운다.
- 고르기 창은 Project 창의 Compare With…처럼 Windows 기본 파일 고르기 창이다. 단추 이름은 Compare로 두었다.

## 시험

- `test/files-compare.test.js`: 파일 행의 고르기 창 제목과 Diff, 메뉴를 연 행이 골라진 행보다 먼저인 것, 취소, 디렉터리 행의 Compare Directories, 파일과 디렉터리를 섞은 비교 거절, 프로젝트 밖과 콘솔 행 거절, Ctrl+D 키 줄.
- `test/desktop-workbench.test.js`: Files 디렉터리 행 메뉴의 Compare With…가 새 명령을 부른다.

## 설치본 결과

설치한 0.361.0(커밋 3df3ba5c)의 Database 모드 Files 창에서 시험용 프로젝트의 내 시험 파일로 확인했다.

- 파일 행 sql/modify-check.sql의 메뉴에서 Compare With…가 Ctrl+D와 함께 켜져 있었다. 누르니 Windows 파일 고르기 창이 "Select File to Compare"라는 제목과 Compare 단추로 열렸다. sql/inline-check.sql을 고르니 "modify-check.sql ↔ inline-check.sql" Diff 편집기가 열렸다.
- 파일 행 inline-check.sql을 고르고 Ctrl+D를 누르니 같은 고르기 창이 열렸다. 취소하니 아무것도 열리지 않았다.
- 디렉터리 행 sql/fmt의 메뉴에서도 Compare With…가 켜져 있었다. 누르니 같은 제목의 폴더 고르기 창이 열렸다. 창이 보여 준 폴더(src/main/java/demo/kit)를 그대로 고르니 Compare Directories 창이 messy.sql은 왼쪽에만, Figure.java·Level.java·Shape.java는 오른쪽에만 있다고 보여 주었다. Close로 닫았다.
- 원본과 다른 점은 찾지 못했다. 원본에서 고른 뒤의 비교 창은 보지 않았으므로 그 부분은 비교하지 않았다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
