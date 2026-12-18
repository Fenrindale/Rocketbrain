# Desktop 0.352.0 데이터 소스 Set Color ▸ Custom

DataGrip 모드의 Database Explorer에서 데이터 소스 행 메뉴의 Set Color ▸ Custom이 켜졌다. 누르면 "Set Custom Hue" 창이 뜨고, 그 창에서 고른 색상(hue)이 그 데이터 소스의 색이 된다.

## 원본 기록

DataGrip 2026.3 격리본(grid-observe 프로젝트, `_local/qa-0351/observed.md`, `orig-dg/pages-0338/c5.png`). second.sqlite가 No Color일 때 Custom을 눌렀다.

- 창 제목은 "Set Custom Hue", 크기는 540x400이었다.
- 맨 위에 빨강에서 시작해 빨강으로 끝나는 색상 막대가 있다. 아래 눈금이 촘촘히 있고, 0 60 120 180 240 300 360 숫자가 붙어 있다. 손잡이는 0에 있었다.
- 그 아래 "Hue:" 칸(0)과, 이 색상이 폴더와 데이터 소스 색의 바탕이 된다는 회색 설명이 있다.
- "Preview:" 아래 Folder(폴더 아이콘), Data Source(옅은 띠), Selected Data Source(진한 띠) 세 줄이 그 색상으로 보인다.
- "Recent:" 아래는 비어 있었다.
- 단추는 OK, Apply, Cancel이었다. Cancel로 닫았다. OK와 Apply는 누르지 않았다.

## 바뀐 것

- Set Color ▸ Custom이 켜졌다. 메뉴를 연 데이터 소스에 대해 "Set Custom Hue" 창을 연다.
- 창은 원본 순서대로 색상 막대, 눈금과 숫자, Hue 칸과 설명, Preview 세 줄, Recent, OK·Apply·Cancel을 둔다.
- 막대를 움직이면 Hue 칸이, Hue 칸에 숫자를 쓰면 막대가 따라간다. 미리 보기 세 줄도 그 색상으로 바뀐다.
- OK는 그 색상으로 데이터 소스를 칠하고 창을 닫는다. Apply는 칠하고 창을 열어 둔다. Cancel과 Escape는 아무것도 바꾸지 않는다.
- 색은 Set Color의 다른 색과 같은 자리(그 데이터 소스 행과 그 아래 행, 콘솔 탭, 콘솔 도구 막대)에 보인다.

## 원본과 다른 점과 내가 정한 것

- 원본에서 OK와 Apply를 누르지 않았다(설정이 바뀌는 단추라 누르지 않기로 했다). 그래서 두 단추가 하는 일은 이름대로 정했다. OK는 칠하고 닫고, Apply는 칠하고 열어 둔다. Apply로 칠한 같은 색상에서 OK를 누르면 다시 저장하지 않는다.
- 0에서 360 밖의 수나 숫자가 아닌 글자를 쓰면 OK와 Apply가 꺼진다. 원본에서 확인하지 않았다.
- 창은 데이터 소스에 이미 Custom 색상이 있으면 그 색상에서 열린다. 이름 붙은 색(Blue 등)이거나 색이 없으면 0에서 연다. 원본에서는 색이 없을 때만 보았다.
- Recent에 무엇이 쌓이는지는 원본에서 보지 못했다. Rocketbrain은 빈 칸으로 둔다.
- 설명 글은 Rocketbrain 말로 썼다.
- 미리 보기의 색 값과 폴더 아이콘 색은 Rocketbrain이 정했다. Data Source 줄은 트리에 칠하는 색과 같은 공식을 쓴다.
- Custom 색상을 고른 뒤 Set Color 메뉴에서 어느 행에 "(Current)"가 붙는지는 원본에서 보지 않았다. Rocketbrain은 아무 행에도 붙이지 않는다.
- Share through VCS와 Apply to Children은 아직 꺼진 채로 둔다.

## 시험

- `test/desktop-database-dialogs.test.js`: 창의 제목, 너비, 눈금과 숫자, Hue 칸, Preview와 Recent, 단추 순서. 막대와 칸이 서로 따라가고 미리 보기가 그 색상을 띤다. 360을 넘는 수는 OK와 Apply를 끈다. Apply는 칠하고 창을 열어 두며, 같은 색상의 OK는 다시 칠하지 않는다. Enter는 새 색상으로 칠하고, Escape는 아무것도 하지 않는다.
- `test/desktop-data-source-colors.test.js`: Custom 행이 켜져 있고 확장 명령을 부른다. 확장 명령은 데이터 소스의 Custom 색상에서, 아니면 0에서 창을 연다. 데이터 소스 아래 행에서는 열지 않는다.

## 설치본 결과

설치한 0.352.0(커밋 1866686d)에서 시험용 프로젝트로 확인했다.

- second.sqlite 행 메뉴의 Set Color에서 Custom이 켜져 있었다. 누르니 "Set Custom Hue" 창이 손잡이 0, Hue 0에서 열렸다. 색상 막대, 0부터 360까지 숫자 붙은 눈금, Hue 칸과 설명, Preview의 Folder·Data Source·Selected Data Source 세 줄, 빈 Recent, OK·Apply·Cancel이 원본 순서대로 있었다. Selected Data Source 줄이 양옆으로 조금 들어간 것도 원본과 같았다.
- Hue 칸에 210을 쓰니 손잡이가 210으로 가고 미리 보기가 파란 계열로 바뀌었다. Apply를 누르니 창이 열린 채 Apply가 꺼졌다.
- OK로 닫은 뒤 second.sqlite 행이 #24384c 띠를 띠었다. Blue인 MariaDB 11.4 QA 행(#26324d)과 조금 다른 색이다.
- 다시 연 Set Color에는 "(Current)"가 붙은 행이 없었다. Custom을 다시 누르니 창이 210에서 열렸다. Escape로 닫았다.
- No Color로 되돌리니 행의 띠가 사라졌다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
