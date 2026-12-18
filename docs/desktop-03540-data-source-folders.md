# Desktop 0.354.0 데이터 소스 폴더 행의 Rename, New ▸ Folder, Set Color

DataGrip 모드의 Database Explorer에서 데이터 소스 폴더 행 메뉴의 Rename…, New, Set Color가 동작한다. 0.353.0에서는 폴더 행 메뉴가 모두 꺼져 있었다.

## 원본 기록

DataGrip 2026.3 격리본(grid-observe 프로젝트, `_local/qa-0351/observed.md`의 "Folder row rbq", 그림 `orig-dg/pages-0352`). 0.353.0을 관찰할 때 만든 빈 폴더 rbq에서 보았다.

- New: Data Source, Data Source from Cloud Provider, Data Source Templates, Workspace Data Source, Data Source from File/Folder, Data Source from URL, DDL Data Source, 구분선, Folder, Driver. 데이터 소스 행의 New와 달리 Query Console과 Query File…이 없고, Folder가 켜져 있다.
- Set Color: No Color (Current), Blue부터 Gray, Custom, 구분선, Share through VCS(꺼짐), Apply to Children(켜짐), 구분선, Settings….
- Rename…은 "Rename" 창(376x162)을 열었다. 물음표 아이콘 없이 "Rename folder 'rbq' to:" 한 줄과 rbq가 모두 골라진 칸, OK와 Cancel이 있었다. Escape로 닫았고 OK는 누르지 않았다.
- New ▸ Folder는 "Create a New Folder" 팝업(343x79)을 열었다. 칸 하나에 "New Folder"가 모두 골라져 있고, 설명 줄은 없었다. Escape로 닫았다.
- Set Color ▸ Blue를 고르자 폴더 행에는 띠가 생기지 않고 폴더 아이콘만 파랗게 채워졌다. 다시 연 메뉴는 "Blue (Current)"였다. No Color로 되돌렸다.

## 바뀐 것

- 폴더 행의 Rename…(Shift+F6)이 켜졌다. 원본과 같은 모양의 "Rename" 창에서 새 이름을 받는다. 폴더 안의 폴더와 데이터 소스는 새 이름의 폴더로 따라간다. 안쪽 폴더의 이름을 바꾸면 그 자리에 남는다.
- 폴더 행의 New는 데이터 소스 행의 New에서 데이터 소스를 만드는 행들, 구분선, Folder, Driver를 둔다. Folder는 "Create a New Folder" 팝업에서 이름을 받아 그 폴더 안에 빈 폴더를 만든다.
- 폴더 행의 Set Color가 켜졌다. 색 여덟 가지와 Custom, Settings…가 동작하고, 메뉴에 그 폴더의 색에 "(Current)"가 붙는다. 색은 폴더 아이콘에만 보인다.
- 폴더 색은 프로젝트에 저장되고, 이름을 바꾼 폴더에 그대로 따라간다.
- Set Custom Hue 창이 폴더에도 열린다.

## 원본과 다른 점과 내가 정한 것

- Rename 창과 Create a New Folder 팝업의 OK와 Enter는 원본에서 누르지 않았다. 그래서 OK가 하는 일은 이름대로 정했다. 같은 이름이면 아무것도 바꾸지 않는다.
- 다른 폴더와 같은 이름으로 바꾸면 두 폴더가 합쳐진다. 원본에서 확인하지 않았다.
- New ▸ Folder로 만든 빈 폴더는 0.353.0의 비워진 폴더처럼 창을 다시 열 때까지만 남는다. 원본에서는 빈 폴더가 남았다. 이 차이는 0.353.0과 같다.
- 폴더 아이콘의 색 값은 Rocketbrain이 정했다. 이름 붙은 색은 트리 띠보다 진한 같은 계열 색을 쓴다.
- Apply to Children은 원본에서 켜져 있지만 하는 일을 관찰하지 않아 꺼진 채로 둔다. Share through VCS도 꺼진 채로 둔다.
- 폴더 이름의 대소문자만 다른 두 폴더는 같은 색을 나눠 쓴다.
- Copy/Paste, Quick Documentation, Compare Schema Structure, Drop…은 아직 꺼져 있다.

## 시험

- `test/data-source-places.test.js`: New ▸ Folder가 폴더 안에 빈 폴더를 만들고, Rename…이 안의 폴더와 데이터 소스를 데리고 이름을 바꾸며, 바뀐 이름이 프로젝트에 남는다. 확장 명령은 원본과 같은 창과 팝업을 부르고, 폴더 색이 새 이름으로 따라간다. 폴더 행 메뉴에서 New, Rename…, Set Color가 켜지고, New에는 Query Console이 없다.
- `test/desktop-data-source-colors.test.js`: 폴더 행은 아이콘에만 색을 받고 띠는 받지 않는다. Database Explorer 설정을 끄면 사라진다. 폴더 행의 Set Color 메뉴에 그 폴더의 색이 "(Current)"로 붙는다. 브라우저에서 폴더 아이콘이 색을 띤다. 확장의 Set Color와 Custom이 폴더 색을 경로로 저장한다.

## 설치본 결과

설치한 0.354.0(커밋 477636b9)에서 시험용 프로젝트의 폴더 QA 0.166(안에 MariaDB 11.4 QA)으로 확인했다.

- 폴더 행 메뉴는 New, Copy/Paste(꺼짐), Rename… [Shift+F6], Set Color, Quick Documentation(꺼짐), Compare Schema Structure(꺼짐), Drop…(꺼짐) 순서였다.
- New에는 데이터 소스 행 일곱 줄(DDL Data Source 꺼짐), 구분선, Folder, Driver가 있었다. Query Console과 Query File…은 없었다.
- Set Color를 처음 열었을 때 "No Color (Current)"였다. Blue를 고르니 폴더 아이콘만 파랗게(#548af7 계열) 바뀌고 행에는 띠가 없었다. 다시 연 Set Color에는 "Blue (Current)"가 있었다. No Color로 되돌렸다.
- Rename…은 아이콘 없는 "Rename" 창(376 너비)을 "Rename folder 'QA 0.166' to:"와 이름이 모두 골라진 칸, OK, Cancel로 열었다. Escape로 닫았다.
- New ▸ Folder는 "Create a New Folder" 팝업(344x79)을 "New Folder"가 모두 골라진 채로, 설명 줄 없이 열었다. Enter로 QA 0.166 안에 New Folder가 데이터 소스보다 앞에 생겼다.
- 새 폴더에서 Rename…으로 이름을 Inner로 바꾸니 트리에 Inner로 보였다. 바꾼 뒤에는 선택된 행이 없었다. 원본에서 OK는 누르지 않아 바꾼 뒤의 선택은 보지 않았다.
- Inner 행을 고르고 Shift+F6을 누르니 같은 Rename 창이 열렸다. Escape로 닫았다. 빈 폴더 Inner는 남겨 두었다(창을 다시 열면 사라진다).
- 시험 중 New의 Folder를 누르려다 한 줄 위 Data Source from File/Folder를 눌러 "Select Database Location" 파일 창이 열렸다. 취소로 닫았다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
