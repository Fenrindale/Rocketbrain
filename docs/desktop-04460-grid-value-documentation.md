# Desktop 0.446.0: 데이터 표의 Quick Documentation

데이터 표에서 칸을 고르고 Ctrl+Q를 누르면 고른 칸 바로 아래에 값 창이 뜬다. 칸 하나는 그 값을, 여러 칸은 열 이름 아래에 값을 표로 보인다. 창 위의 Transposed mode 링크를 누르면 고른 행의 모든 열을 세로로 늘어놓고, Regular mode를 누르면 돌아온다. 같은 칸에서 Ctrl+Q를 한 번 더 누르면 지금처럼 Documentation 도구 창이 열린다. 칸 메뉴의 Quick Documentation 줄도 같다.

전에는 Ctrl+Q를 누르면 값 창 없이 바로 Documentation 도구 창이 열렸다.

## 원본에서 본 것

원본 DataGrip 2026.3에서 second.sqlite의 crate 테이블을 Database Explorer에서 두 번 눌러 데이터 편집기로 열고 살폈다 (orig-dg/pages-0441의 gd0~gd7, 공개하지 않음). 값은 바꾸지 않았고, 다 본 뒤 탭을 닫고 트리를 원래대로 접었다.

- label 열 머리글을 눌러 두 칸을 고르고 Ctrl+Q를 누르자, 고른 칸들 바로 아래, 그 열의 왼쪽 끝에 창이 떴다. 맨 위에 Transposed mode 링크가 있고, 그 아래 label 머리글과 두 값이 한 열의 표로 있었다. 오른쪽 아래에는 More 단추(⋮)가 있었다.
- Transposed mode를 누르자 링크가 Regular mode로 바뀌고, 표가 Column, Value (1), Value (2) 머리글 아래 id와 label 두 줄이 되었다. 고르지 않은 id 열도 나왔다. Regular mode를 누르자 처음 모양으로 돌아왔다.
- 칸 하나(edited)를 고르고 Ctrl+Q를 누르자, 그 칸 바로 아래 칸의 왼쪽 끝에 링크와 값 하나만 든 블록이 떴다. 머리글은 없었다.
- 창이 뜬 뒤 Ctrl+Q를 다시 누르자 창이 닫히고, 오른쪽에 Documentation 도구 창이 열려 같은 표를 보였다. 도구 창의 탭 이름은 고른 칸의 범위였다.
- 창이 뜨면 포커스가 창으로 갔다. Escape로 닫혔다.

## 바뀐 것

- src/ui/results.js: 데이터 표의 Ctrl+Q와 칸 메뉴의 Quick Documentation이 값 창을 띄운다. 같은 칸들에서 다시 누르면 창을 닫고 전처럼 Documentation 도구 창에 그 칸을 보낸다. 다른 곳을 누르거나 다른 키를 누르면 창이 닫힌다.
- src/ui/results.css: 값 창의 모양.

## 원본과 다른 점과 내가 정한 것

- 우리 창은 포커스를 가져가지 않는다. 트리와 편집기의 Quick Documentation 창과 같다. 링크를 누르면 포커스가 창으로 가고, 그때 Ctrl+Q와 Escape는 원본처럼 창에서 받는다.
- More 단추는 두지 않았다. 표의 창에서 그 메뉴를 열어 보지 않았다. 0.447.0에서 원본을 보고 더했다(docs/desktop-04470-grid-value-documentation-more.md).
- 칸 하나를 고른 채 Transposed mode를 누르는 경우와, 행이 하나일 때의 머리글은 원본에서 보지 않았다. 여러 행일 때처럼 Column, Value (1)로 그 행의 모든 열을 보인다. 이 모드는 창을 닫아도 그 표 화면이 열려 있는 동안 남는다.
- 창 아래에 자리가 모자라면 고른 칸들 위에 띄운다. 원본에서 표 아래 끝의 칸은 보지 않았다.
- Documentation 도구 창에 보내는 내용과 탭 이름은 지금까지의 것 그대로다. 원본은 도구 창에도 같은 표와 칸 범위 이름을 보였다. 0.448.0에서 맞췄다(docs/desktop-04480-grid-documentation-tool-window.md).

## 시험

- test/results.test.js: Ctrl+Q가 값 창을 띄우고 도구 창에는 아직 보내지 않는 것, Transposed mode가 Column과 Value (1) 머리글 아래 모든 열을 보이고 Regular mode로 돌아오는 것, Ctrl+Q를 다시 누르면 창이 닫히고 도구 창에 보내는 것, 칸 메뉴의 줄이 값 창을 띄우고 Escape로 닫히는 것.

## 설치본 결과

DataGrip 모드에서 SQLite 표의 데이터 편집기를 열고, 칸 하나와 열 하나를 골라 Ctrl+Q를 눌렀다.

- DataGrip 모드(qa-0403/dg): local.sqlite의 lamp 표를 두 번 눌러 데이터 편집기를 열었다.
- room 열의 hall 칸에서 Ctrl+Q를 누르자, 그 칸 바로 아래 열 왼쪽에 Transposed mode 링크와 값 hall이 뜬 창이 나왔다.
- Transposed mode를 누르자 Column과 Value (1) 머리글 아래 id 1, room hall 두 줄이 나오고 링크가 Regular mode로 바뀌었다. Regular mode로 돌아온 뒤 Ctrl+Q를 한 번 더 누르자 창이 닫히고 Documentation 도구 창이 열렸다. 도구 창에는 전처럼 결과 이름, 행 번호, 열 이름, 값이 글로 나왔다. 0.448.0에서 원본처럼 바꾼다.
- hall 칸에서 Ctrl+Space로 room 열을 고르고 Ctrl+Q를 누르자, attic 칸 바로 아래에 room 머리글과 hall, attic 두 줄의 표가 떴다. 표 아래의 "2 rows" 단추와 겹치는 곳에서는 값 창이 위에 그려졌다.
- 도구 창은 아래 패널에 아주 낮게 열려서, 경계를 끌어 올린 뒤 내용을 읽었다. 원본은 Documentation 도구 창을 오른쪽에 연다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 256개(꺼짐 64)다. 두 모드를 합친 켜진 행은 677개로, 원본 메뉴 행 841개의 80.5%다.
