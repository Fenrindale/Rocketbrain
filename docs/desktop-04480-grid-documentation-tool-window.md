# Desktop 0.448.0: 데이터 표 칸의 Documentation 도구 창

데이터 표에서 값 창이 뜬 채로 Ctrl+Q를 한 번 더 누르거나 More의 Open in Documentation Tool Window를 누르면, Documentation 도구 창에 값 창과 같은 내용이 나온다. 칸 하나는 그 값을, 여러 칸은 열 이름 아래의 표를 보이고, Transposed mode와 Regular mode 링크로 두 모양을 오간다. 도구 창의 제목은 고른 칸의 범위다. 값 창을 Transposed mode로 두었으면 도구 창도 그 모양으로 열린다.

전에는 도구 창에 결과 이름과 행 번호, 열 이름과 형식, 값 하나를 글로만 보였다.

## 원본에서 본 것

0.446.0을 만들 때 원본 DataGrip 2026.3에서 본 것이다 (docs/desktop-04460-grid-value-documentation.md, orig-dg/pages-0441의 gd6, 공개하지 않음).

- crate 표의 label 열 두 칸을 고르고 Ctrl+Q를 두 번 누르자, 오른쪽에 Documentation 도구 창이 열렸다. 맨 위에 Transposed mode 링크가 있고, 그 아래 label 머리글과 두 값의 표가 있었다. 값 창과 같은 모양이다.
- 도구 창의 탭 이름은 `* [1x2..2x2]`였다. 1행 2열부터 2행 2열까지라는 뜻으로 읽었다.

## 바뀐 것

- src/ui/results.js: 두 번째 Ctrl+Q가 도구 창에 칸을 보낼 때, 값 창이 보인 값과 두 모양의 표, 지금 모양, 칸 범위를 함께 보낸다. 범위는 맨 위 행과 맨 왼쪽 열부터 맨 아래 행과 맨 오른쪽 열까지이고, 열은 결과의 몇 번째 열인지로 센다.
- src/results.js: 보낸 내용을 크기만 보고 도구 창에 넘긴다.
- src/db/sql-documentation-vscode.js: 도구 창이 넘겨받은 내용의 모양을 확인하고, 맞으면 범위를 제목으로 값이나 표를 그린다. 링크를 누르면 두 모양을 오간다. 모양이 맞지 않으면 전처럼 글로 보인다.

## 원본과 다른 점과 내가 정한 것

- 칸 하나일 때의 범위 이름은 원본에서 보지 않았다. `[1x2]`처럼 한 칸만 쓴다.
- 우리 도구 창은 제목 뒤에 ` *`를 붙인다. 지금까지 모든 페이지에 그렇게 해 왔다. 원본은 탭 이름 앞에 `*`가 있었다.
- 도구 창의 More 단추와 탭 모양은 지금까지의 우리 도구 창 그대로다.
- 도구 창은 지금까지처럼 아래 패널에 열린다. 원본은 오른쪽에 연다.

## 시험

- test/sql-documentation.test.js: 범위 제목, 두 모양의 표와 링크, 칸 하나의 값 블록, Transposed mode로 열리는 것, 값 안의 HTML이 글로 나오는 것, 모양이 다른 내용은 글 페이지로 돌아가는 것.
- test/results.test.js: 두 번째 Ctrl+Q가 범위, 값, 두 모양의 표를 함께 보내는 것.

## 설치본 결과

DataGrip 모드에서 SQLite 표의 데이터 편집기를 열고, 칸을 골라 Ctrl+Q를 두 번 눌렀다.

- DataGrip 모드(qa-0403/dg): local.sqlite의 lamp 표 데이터 편집기에서 room 열의 hall과 attic 두 칸을 고르고 Ctrl+Q를 두 번 눌렀다.
- 값 창이 닫히고 Documentation 도구 창이 열렸다. 이름 줄은 `[1x2..2x2] *`였고, 그 아래에 Transposed mode 링크와 room, hall, attic 표가 있었다.
- Transposed mode를 누르자 Column, Value (1), Value (2) 머리글 아래 id 1 2, room hall attic 두 줄로 바뀌고 링크가 Regular mode가 됐다. 다시 누르자 처음 표로 돌아왔다.
- attic 한 칸만 고르고 Ctrl+Q를 두 번 누르자 이름 줄 `[2x2] *`, Transposed mode 링크, 값 attic이 나왔다. Back 단추가 켜졌다.
- 다른 점: 이름 줄과 링크가 브라우저 기본 세리프 글꼴로 그려졌다. 페이지 CSS의 글꼴 지정이 무시됐다. 0.450.0에서 고친다.
- 도구 창은 이번에도 아래 패널에 아주 낮게 열려, 경계를 끌어 올려서 봤다. 0.449.0에서 원본처럼 오른쪽으로 옮긴다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 256개(꺼짐 64)다. 두 모드를 합친 켜진 행은 677개로, 원본 메뉴 행 841개의 80.5%다.
