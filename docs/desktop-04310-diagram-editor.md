# Desktop 0.431.0: 다이어그램 편집기를 원본처럼

Show Diagram…으로 여는 데이터베이스 다이어그램이 DataGrip처럼 아이콘 단추 한 줄과 격자가 있는 캔버스로 바뀌었다. 표는 이름 머리, 키가 아닌 열, 구분선, 키 열 순서로 그리고, 외래 키는 참조하는 표 쪽에 화살촉이 있는 꺾은 선과 "열:참조 열" 이름으로 그린다. 스키마 행에서 연 다이어그램의 탭 이름은 스키마 이름이다.

## 원본에서 본 것

DataGrip 2026.3의 격리 프로젝트 grid-observe에서 2026-12-20에 보았다.

- observe.sqlite ▸ main의 오른쪽 클릭 메뉴 Diagrams ▸ Show Diagram…은 "main"이라는 편집기 탭을 열었다. fixture.maria ▸ rocketbrain_fixture에서는 "rocketbrain_fixture" 탭이 열렸다. 0.418.0까지 Rocketbrain은 스키마 행에서 연 다이어그램에 데이터 소스 이름을 붙였다.
- 편집기는 높이 27의 툴바와 그 아래 캔버스다. 툴바는 26×24 아이콘 단추가 왼쪽부터 Key columns, Columns, Virtual foreign keys, Comments | Zoom In, Zoom Out, Actual Size, Fit Content | Apply Current Layout, Auto Route Edges | Copy Diagram to Clipboard, Copy Selection to Clipboard, Export Diagram | Refresh Data Model, Open Diagrams Settings, Help 순서다. 앞의 네 단추는 눌린 모양이었다. Actual Size를 누르자 그 단추도 눌린 모양이 되었다.
- 캔버스는 어두운 바탕에 격자선이 있다. 처음 열 때 내용 전체가 들어오게 맞춘다. 표 셋인 main은 1:1보다 크게, 표 28개인 rocketbrain_fixture는 글자 없이 상자만 보일 만큼 작게 그렸다.
- 표 상자는 표 아이콘과 굵은 이름의 머리, 선, 열 줄이다. 열 줄은 아이콘, 이름, 오른쪽의 흐린 형식이다. 키가 아닌 열이 먼저 오고, 선 아래에 키 열이 열쇠 표시와 함께 온다(people: name, city, score 다음에 id).
- 외래 키 선은 모서리가 둥근 꺾은 선이고 참조하는 표 쪽 끝에 화살촉이 있다. 선 옆에 "b:c", "pc:c", "pa, pb:a, b"처럼 열과 참조 열이 쓰여 있다.
- Export Diagram은 단추 아래에 목록을 열었다. Open in Web Editor ›, Copy to Clipboard ›, Export to File ›, Export to Image…, Print…다. Export to File ›에는 여러 파일 형식이 있었다. 아무것도 고르지 않고 Escape로 닫았다.
- 캔버스와 표 상자의 오른쪽 클릭 메뉴는 관찰 도구의 마우스가 캔버스에 닿지 않아 보지 못했다.

## 바뀐 것

- src/db/schema-erd-view.js: 머리글, 글자 단추, 오른쪽 옆 칸(Entity, X/Y, Move, Columns, Relationships), 아래 상태 줄을 없앴다. 원본 순서의 아이콘 단추 16개와 캔버스만 남겼다.
  - Key columns, Columns는 키 열과 나머지 열을 보이거나 숨긴다. Virtual foreign keys는 논리 관계(가상 외래 키) 선을 보이거나 숨긴다.
  - Zoom In과 Zoom Out은 1.25배씩, Actual Size는 1:1, Fit Content는 내용 전체를 맞춘다. 처음 열 때도 맞춘다. Actual Size는 1:1일 때 눌린 모양이다.
  - Apply Current Layout은 표를 처음 자리로 되돌린다. Refresh Data Model은 전의 Refresh다.
  - Export Diagram은 원본의 다섯 줄 목록을 연다. Export to Image…는 1:1 PNG를 저장 창으로 저장한다(전의 Export PNG).
  - 캔버스를 누르면 표가 골라지고(파란 테두리), 끌면 옮겨진다. 빈 곳을 누르면 고름이 풀린다.
  - 캔버스에서 =와 -는 확대와 축소, Shift+F5는 Apply Current Layout이다. 원본 키맵의 Graph.ZoomIn(=), Graph.ZoomOut(-), Graph.ApplyCurrentLayout(Shift+F5)이다.
- src/db/schema-erd.js: 표 상자의 크기를 글자 수와 열 수로 정하는 nodeSize. 처음 자리 배치는 상자 크기를 따라 열마다 가장 넓은 상자, 줄마다 가장 높은 상자만큼 띄운다. 큰 스키마가 들어가도록 자리의 한도를 3650에서 20000으로 올렸다.
- src/db/schema-erd-vscode.js: Database Explorer의 스키마 행에서 연 다이어그램과 미리보기의 탭 이름은 스키마 이름이다. 같은 탭을 다시 쓸 때도 이름을 바꾼다.

## 원본과 다른 점과 내가 정한 것

- Comments, Auto Route Edges, Copy Diagram to Clipboard, Copy Selection to Clipboard, Open Diagrams Settings, Help는 꺼진 단추로 둔다. Comments는 다이어그램이 표 설명을 읽지 않고, 나머지는 동작을 보지 않았거나(Auto Route Edges, 설정 페이지) 클립보드와 웹을 쓰는 일이라 시험하지 않는다.
- Export Diagram 목록에서 Export to Image…만 동작한다. 나머지 넷은 꺼진 줄이다. 원본의 Export to Image…가 여는 창은 보지 않았다. Rocketbrain은 전처럼 저장 창을 바로 연다.
- 전의 Save Layout, Import Layout, Export Layout, Logical Relationships 단추와 X/Y 입력은 원본에 없어 없앴다. 저장해 둔 자리는 계속 읽는다. 다이어그램 안에서 논리 관계를 더하는 길은 원본의 표 상자 메뉴를 본 뒤에 다시 둔다.
- 표 상자를 두 번 누르면 그 표를 연다. 전의 Open Table Preview 단추를 옮긴 것으로, 원본의 두 번 누르기는 보지 않았다.
- 상자 크기는 글자 수로 정하고 더 긴 글자는 "…"로 자른다. 줌이 0.35보다 작으면 글자 없이 상자만 그린다. 처음 맞출 때는 2배보다 크게 하지 않는다. 경계값은 내가 정했다.
- 선은 위아래로 떨어진 표 사이에서는 세로-가로-세로로, 나란한 표 사이에서는 가로-세로-가로로 꺾는다. 원본의 선 배치 방법은 알 수 없어 내 방식으로 그린다.
- 아이콘은 우리가 그린 것이다.

## 시험

- test/schema-erd-ui.test.js: 상자 크기 계산, 크기가 다른 상자들이 처음 배치에서 겹치지 않는 것, 툴바 단추의 이름·순서·눌림·꺼짐, 처음 맞추기와 줌 단추·키, 고르기와 끌기와 Apply Current Layout, Columns를 끄면 상자가 줄어드는 것, 두 번 누르면 표를 여는 것, Export Diagram 목록과 Export to Image…의 PNG 크기, Refresh Data Model, 미리보기에서 끌어도 옮겨지지 않고 Escape가 닫기를 청하는 것, 낡은 다이어그램의 안내.
- test/schema-erd.test.js: 스키마 행의 다이어그램 탭 이름이 스키마 이름이고, 데이터 소스 행에서 다시 열면 데이터 소스 이름으로 돌아가는 것.

## 0.430.0 설치본에서 고친 것

0.430.0 설치본에서 방언 목록 세 개의 높이를 재었다. 0.429.0 설치본에서 고친 Change SQL Dialect의 맨 위 줄(같은 프로젝트의 다른 파일이 쓰는 MySQL과 구분선)은 제대로 보였다.

- cte.sql 편집기 메뉴의 목록은 305×353, Files 창 메뉴의 목록은 251×353이었다. 원본은 둘 다 높이 340이었다. 목록 팝업에 주는 높이는 줄 부분의 높이인데, 제목 줄 39와 아래 여백 8이 더해졌다. 0.429.0을 고칠 때 제목 부분을 34로 잡은 것이 틀렸다. 이제 줄 부분에 293을 주어 전체가 340이 된다.
- SQL 파일 툴바의 방언 단추가 여는 제목 없는 목록은 160×348이었다. 원본은 160×340이었다. 아래 여백 8이 더해진 것이라, 이제 줄 부분에 332를 준다.
- src/db/sql-dialects-vscode.js의 세 높이를 바꾸었다. test/db-sql-file-toolbar.test.js는 이제 그려진 툴바 목록의 전체 높이가 340인지 본다(줄 부분에 340을 주면 설치본과 같은 348로 실패한다). test/editor-menu-by-sql-editor.test.js는 편집기 목록에 293을 주는지 본다.

## 설치본 결과

Windows 설치본 0.431.0(커밋 4eeed4bb)을 프로필 s160으로 띄워 DataGrip 모드에서 다이어그램 편집기와 0.430.0에서 고친 방언 목록 높이를 확인했다.

- DataGrip 모드(qa-0403/dg): 내 QA 파일 spare.sqlite에 표 넷(shelf, crate, stamp, crate_stamp)과 외래 키 셋(crate→shelf, crate_stamp→crate, crate_stamp의 두 열 sa, sb→stamp의 a, b)을 만들었다. Database Explorer에서 spare.sqlite ▸ main의 오른쪽 클릭 메뉴 Diagrams ▸ Show Diagram…을 누르자 "main" 탭이 열렸다.
- 툴바는 Key columns, Columns, Virtual foreign keys(눌림), Comments(꺼짐) | Zoom In, Zoom Out, Actual Size, Fit Content | Apply Current Layout, Auto Route Edges(꺼짐) | Copy Diagram to Clipboard(꺼짐), Copy Selection to Clipboard(꺼짐), Export Diagram | Refresh Data Model, Open Diagrams Settings(꺼짐), Help(꺼짐) 순이었다. 원본은 앞의 네 단추가 눌린 모양이었는데, 우리 것은 Comments가 꺼진 단추라 눌린 모양이 아니다.
- 캔버스는 격자 바탕에 처음 열 때 내용 전체가 들어오게 1:1보다 크게 그렸다. 표 상자는 키가 아닌 열, 선, 열쇠 표시의 키 열 순이었다(crate: shelf_id, note 다음에 id. stamp: ink 다음에 a, b). crate_stamp에서 stamp로 가는 선은 둥근 모서리로 꺾여 stamp 위에 화살촉이 있었고 "sa, sb:a, b"가 쓰여 있었다.
- crate, crate_stamp, shelf가 한 줄에 놓였는데, crate→shelf 선이 가운데 crate_stamp 상자 밑으로 지나 가려졌다. 그 선이 crate와 crate_stamp 사이를 crate_stamp→crate 선과 같이 써서, "crate_id:id"가 상자에 덮여 "r crat"처럼 잘렸다. 0.432.0에서 고친다.
- Actual Size를 누르자 1:1로 작아지고 그 단추가 눌린 모양이 되었다. Key columns를 끄자 키 열(id, a, b)이 사라지고 단추가 풀렸다. 다시 눌러 되돌렸다. Export Diagram은 단추 아래에 Open in Web Editor ›, Copy to Clipboard ›, Export to File ›(셋 다 꺼짐), Export to Image…, Print…(꺼짐) 목록을 열었다. Escape로 닫았다. Fit Content는 내용 전체를 다시 맞췄다.
- spare.sqlite는 비어 있던 원래 파일로 되돌릴 수 있게 백업해 두었다.
- 0.430.0에서 고친 방언 목록 높이: cte.sql 편집기 메뉴의 Change SQL Dialect 목록은 305×340, Files 창 메뉴의 목록은 251×340, cte.sql 툴바의 방언 단추가 연 제목 없는 목록은 160×340이었다. 셋 다 원본 높이와 같다. 앞의 두 목록은 맨 위가 MySQL이었다.
- 주 메뉴 세기는 IntelliJ IDEA 424/102, DataGrip 255/64다(합계 675). 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 36개, DataGrip 27개다.
- 주 메뉴의 켜진 행은 Java 424개(꺼짐 102), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 675개로, 원본 메뉴 행 841개의 80.3%다.
