# Desktop 0.417.0: Rename Project

DataGrip 모드 주 메뉴의 File ▸ Rename Project…가 "Rename Project" 창을 연다. "Enter new project name:" 아래 칸에 지금 프로젝트 이름이 골라진 채로 있고, OK를 누르면 그 이름을 프로젝트의 .idea/.name에 쓰고 제목 표시줄의 프로젝트 단추가 새 이름을 보인다. 폴더 이름은 바뀌지 않는다.

## 원본에서 본 것

DataGrip 2026.3의 격리 프로젝트 grid-observe에서 2026-12-20에 보았다. Cancel로 닫았고 프로젝트의 파일은 바뀌지 않았다.

- File ▸ Rename Project…는 "Rename Project" 창(419×162)을 열었다. 왼쪽에 물음표 아이콘, 그 오른쪽에 "Enter new project name:", 그 아래 글자 칸에 grid-observe가 모두 골라진 채로 포커스를 받고 있었다. 오른쪽 아래에 OK(기본 단추)와 Cancel이 있었다.
- 그때 프로젝트에 .idea/.name은 없었다. 프로젝트 이름은 폴더 이름과 같았다.

## 바뀐 것

- src/project-name-vscode.js: 새 모듈. rocketbrain.project.renameProject 명령이(파일 Rename…의 rocketbrain.project.rename과 다른 이름) DataGrip 모드의 신뢰한 프로젝트에서 이름을 묻고, 고친 이름을 .idea/.name에 쓴다. .idea/.name의 이름(없으면 빈 값)을 rocketbrain.projectName으로 보내고, 그 파일이 바뀌면 다시 보낸다.
- desktop/workbench/rocketbrainGitDialogs.ts: 한 줄을 묻는 창이 처음 값을 받는다. 창은 그 값을 모두 골라 둔 채 연다.
- desktop/workbench/rocketbrainTitlebar.ts: 확장이 그 창을 열게 하는 rocketbrain.desktop.askText 명령. 제목 표시줄의 프로젝트 단추가 rocketbrain.projectName이 있으면 그 이름을, 없으면 폴더 이름을 보인다.
- desktop/workbench/rocketbrainTitlebarMenu.ts, package.json: DataGrip File 메뉴의 Rename Project… 줄에 명령을 단다.
- src/extension.js: 데스크톱 앱에서 위 모듈을 시작한다.

## 원본과 다른 점과 내가 정한 것

- 원본의 OK는 누르지 않았다. JetBrains 프로젝트는 폴더 이름과 다른 이름을 .idea/.name에 두므로, OK가 거기에 쓰고 제목 표시줄이 그 이름을 보인다고 정했다. 원본 창 제목 줄의 프로젝트 이름이 바뀌는지는 보지 못했다. 우리 창 제목은 그대로 폴더 이름이다.
- 이름은 한 줄, 255자까지다. 빈 칸이면 OK가 꺼진다. 지금 이름과 같으면 아무것도 쓰지 않는다.
- Files 창 맨 위 줄, 최근 프로젝트 목록은 그대로 폴더 이름이다. 원본에서 이름을 바꾼 뒤의 모습을 보지 못했다.
- IntelliJ IDEA 모드 주 메뉴에는 이 줄이 없다(원본 IntelliJ IDEA 메뉴에도 없었다). .idea/.name이 있으면 그 모드에서도 프로젝트 단추가 그 이름을 보인다.

## 시험

- test/project-rename.test.js: .idea/.name에서 이름을 읽는 규칙. 이름이 있으면 그 이름을, 없으면 빈 값을 보내고 같은 값을 다시 보내지 않는 것. 폴더 이름(또는 바뀐 이름)을 처음 값으로 묻고 새 이름을 쓰는 것, 같은 이름과 Cancel은 쓰지 않는 것, 너무 긴 이름을 거절하는 것, DataGrip 모드 밖과 신뢰하지 않은 폴더에서는 묻지 않는 것. 브라우저에서 창이 처음 값을 모두 골라 두고, 빈 칸이면 OK가 꺼지고, 친 이름을 돌려주는 것. 제목 표시줄, 메뉴 줄, 확장의 연결.

## 설치본 결과

Windows 설치본 0.417.0(커밋 69cf9aed)을 프로필 s160으로 띄워 DataGrip 모드에서 확인했다.

- 시험 폴더는 qa-0403/dg(DataGrip 모드)다. 이 폴더의 .idea에는 .name이 없어 제목 표시줄의 프로젝트 단추가 폴더 이름 dg를 보였다.
- File 메뉴의 Close Project와 Attach Directory to Project… 사이에 Rename Project…가 있었다. 누르자 "Rename Project" 창(419×156)이 열렸다. 왼쪽에 물음표 아이콘, "Enter new project name:", 그 아래 칸에 dg가 모두 골라진 채로 포커스를 받고 있었고, 오른쪽 아래에 OK(기본 단추)와 Cancel이 있었다.
- 칸에 shelf를 쳐 넣고 Enter를 누르자 창이 닫히고 .idea/.name에 shelf가 쓰였다. 제목 표시줄의 프로젝트 단추가 shelf로 바뀌었다. 창 제목(우리 창의 제목 줄)은 폴더 이름 dg를 그대로 보였다. 원본에서 OK를 누르지 않아 원본 창 제목이 어떻게 되는지는 보지 못했다.
- 다시 열자 칸에 shelf가 모두 골라져 있었다. dg로 되돌린 뒤 내가 만든 .idea/.name을 지웠다.
- 주 메뉴 세기는 IntelliJ IDEA 422/104, DataGrip 256/63이다(합계 674). DataGrip의 File ▸ Rename Project…가 켜져, 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 38개, DataGrip 26개가 되었다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 256개(꺼짐 63)다. 두 모드를 합친 켜진 행은 674개로, 원본 메뉴 행 841개의 80.1%다.
