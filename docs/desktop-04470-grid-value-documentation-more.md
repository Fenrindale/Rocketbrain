# Desktop 0.447.0: 데이터 표 값 창의 More 메뉴

데이터 표의 Ctrl+Q 값 창 오른쪽 아래에 원본처럼 More 단추(⋮)가 생겼다. 누르면 원본과 같은 여섯 줄이 단추 바로 아래에 뜨고, Open in Documentation Tool Window를 누르면 Ctrl+Q를 다시 누른 것처럼 창이 닫히고 Documentation 도구 창이 열린다. 0.446.0에서는 이 단추를 두지 않았다.

## 원본에서 본 것

원본 DataGrip 2026.3에서 second.sqlite의 crate 테이블을 데이터 편집기로 열고 칸 하나를 고른 뒤 Ctrl+Q를 눌렀다. 값 창 오른쪽 아래의 More 단추를 누르자 단추 바로 아래에 목록이 떴다 (orig-dg/pages-0441의 gd9, 공개하지 않음). 줄은 누르지 않고 Escape로 닫았고, 데이터 편집기 탭을 닫고 트리를 원래대로 접었다.

- Open in Documentation Tool Window(Ctrl+Q), Show Documentation Popup First(체크), Show on Mouse Move(체크), Adjust Font Size…, 구분선, Back(Ctrl+Alt+Left, 흐림), Forward(Ctrl+Alt+Right, 흐림).
- Database Explorer와 편집기의 Quick Documentation 창의 More 목록과 같은 줄이다.

## 바뀐 것

- src/ui/results.js: 값 창에 More 단추와 그 목록을 둔다. Open in Documentation Tool Window만 동작하고, 나머지는 표시와 체크만 있고 흐리게 둔다. 트리와 편집기 창의 More 목록과 같다.
- 목록이 떠 있을 때 Escape는 목록만 닫고 값 창은 남긴다. 위아래 화살표는 누를 수 있는 줄 사이를 옮긴다.
- src/ui/results.css: 단추와 목록의 모양.

## 원본과 다른 점과 내가 정한 것

- Show Documentation Popup First, Show on Mouse Move, Adjust Font Size…는 우리 표에 그 설정이 없어서 흐리게 둔다. 원본에서는 누를 수 있었다.
- 목록 아래에 자리가 모자라면 단추 위에 띄운다.

## 시험

- test/results.test.js: More 목록의 줄과 체크, 흐린 줄, Escape가 목록만 닫는 것, Open in Documentation Tool Window가 창을 닫고 Documentation 도구 창에 칸을 보내는 것.

## 설치본 결과

DataGrip 모드에서 SQLite 표의 데이터 편집기를 열고, 값 창의 More 단추와 그 메뉴를 눌렀다.

- DataGrip 모드(qa-0403/dg): local.sqlite의 lamp 표 데이터 편집기에서 hall 칸을 고르고 Ctrl+Q를 눌렀다.
- 값 창 오른쪽 아래에 More 단추가 생겼다. 누르자 단추 바로 아래에 Open in Documentation Tool Window(Ctrl+Q), 체크된 Show Documentation Popup First와 Show on Mouse Move, Adjust Font Size…, 구분선, Back(Ctrl+Alt+Left), Forward(Ctrl+Alt+Right) 메뉴가 떴다. 첫 행만 켜져 있었다.
- Escape를 누르자 메뉴만 닫히고 값 창은 남았다. 다시 More를 열어 Open in Documentation Tool Window를 누르자 값 창이 닫히고 Documentation 도구 창이 열렸다.
- 도구 창은 이번에도 아래 패널에 아주 낮게 열렸다. 0.449.0에서 원본처럼 오른쪽으로 옮긴다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 256개(꺼짐 64)다. 두 모드를 합친 켜진 행은 677개로, 원본 메뉴 행 841개의 80.5%다.
