# Desktop 0.445.0: SQL 콘솔에서 뷰와 뷰 열의 Quick Documentation

DataGrip 모드에서 SQLite 데이터 소스의 SQL 콘솔에 쓴 뷰 이름에 Ctrl+Q를 누르면 그 뷰가 있는 곳과 뷰 문장이 뜬다. 뷰의 열 이름에 누르면 그 열이 있는 곳이 뜬다. 0.443.0은 테이블과 테이블 열만 다뤘고, 뷰는 원본 콘솔에서 보지 않아서 뺐었다.

## 원본에서 본 것

원본 DataGrip 2026.3의 console_17 [second.sqlite]에 잠시 뷰를 부르는 SELECT 두 줄을 더하고, 이름마다 캐럿을 두고 Ctrl+Q를 눌렀다 (orig-dg/pages-0441의 qv-*, 공개하지 않음). 문장은 실행하지 않았다. 확인한 뒤 콘솔 글과 캐럿을 원래대로 되돌렸다.

- 뷰 이름(wide_shelf, ab_view): Data Source, Schema, View 줄과 뷰가 저장한 문장, Show table preview. Database Explorer의 뷰 행에서 띄운 창과 같다. ab_view처럼 열 이름을 붙여 만든 뷰도 같다.
- 뷰의 열 이름(code, width, one): Data Source, Schema, View, Column 줄과 문장이 없다는 한 줄. Database Explorer의 뷰 열 행에서 띄운 창과 같다.
- 별칭이 붙은 열(w.width, w는 wide_shelf의 별칭)도 그 뷰의 열로 떴다.
- 창은 캐럿 줄 바로 아래, 캐럿 자리에 떴다. 테이블 이름에서 본 것과 같다.

## 바뀐 것

- src/db/sqlite-profile-tree.js: 콘솔의 이름을 찾을 때 main의 테이블과 함께 뷰도 본다. 뷰 이름은 트리의 뷰 설명을, 문장 안의 한 뷰에만 있는 열은 트리의 뷰 열 설명을 쓴다.
- 문장의 테이블과 뷰 가운데 둘 이상이 같은 이름의 열을 가지면, 앞에 이름이나 별칭이 없는 한 지금처럼 아무것도 띄우지 않는다.

## 원본과 다른 점과 내가 정한 것

- 뷰의 열과 테이블의 열이 겹칠 때 원본이 무엇을 띄우는지는 보지 않았다. 테이블끼리 겹칠 때처럼 아무것도 띄우지 않는다.
- 뷰 열 설명의 마지막 줄은 원본의 문구 대신 Rocketbrain의 문구를 쓴다. 0.442.0부터 트리에서 쓰는 것과 같다.

## 시험

- test/source-documentation.test.js: 콘솔에서 뷰 이름은 View 줄과 뷰 문장을, 뷰 열은 View와 Column 줄과 문장이 없다는 줄을 내는 것. 테이블과 뷰가 같은 열을 가지면 아무것도 내지 않고, 별칭이 붙으면 그 뷰의 열을 내는 것. 이 시험은 고치기 전 코드에서 실패한다.

## 설치본 결과

DataGrip 모드에서 SQLite 콘솔에 뷰를 부르는 문장을 쓰고 Ctrl+Q를 눌렀다.

- DataGrip 모드(qa-0403/dg): QA 파일 local.sqlite에 lamp의 room을 고르는 뷰 lamp_rooms를 더하고, console [local.sqlite]에 `select room from lamp_rooms;`와 `select r.room from lamp, lamp_rooms r;`를 썼다.
- lamp_rooms에서 Ctrl+Q를 누르자 캐럿 줄 바로 아래, 캐럿 자리에 Data Source, Schema, View 줄과 뷰 문장, Show table preview가 떴다.
- 첫 줄의 room에서는 Data Source, Schema, View: lamp_rooms, Column: room 줄과 문장이 없다는 줄이 떴다. 둘째 줄의 r.room은 lamp에도 room이 있지만 별칭 r이 뷰를 가리켜서 같은 뷰 열 창이 떴다. 둘째 줄의 lamp에서는 테이블 창이 떴다.
- 확인한 뒤 콘솔 글을 비우고 저장했다.
- 메뉴 검사의 첫 번째는 앱이 늦게 떠서 Java 쪽이 기록되지 않아 다시 돌렸다. 다시 돌린 값을 기록한다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 256개(꺼짐 64)다. 두 모드를 합친 켜진 행은 677개로, 원본 메뉴 행 841개의 80.5%다.
