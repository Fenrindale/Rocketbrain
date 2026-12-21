# Desktop 0.453.0: Documentation 도구 창의 선택 항목

Documentation 도구 창의 Options, 머리줄, 탭 메뉴에서 꺼져 있던 Show Documentation Popup First, Show on Mouse Move, Adjust Font Size…가 동작한다. Ctrl+Q는 도구 창이 열려 있는지, 탭이 소스를 따라가는지에 따라 원본처럼 달라지고, 이름 위에 마우스를 올리면 따라가는 탭에 그 이름이 나온다. Java 모드와 DataGrip 모드가 같다.

Database Explorer에서 Ctrl+Q를 누르는 순서도 고쳤다. 0.438.0부터 0.452.0까지는 두 번째 Ctrl+Q가 도구 창을 열었는데, 원본은 두 번째에 포커스를 창 안으로 옮기고 세 번째에 도구 창을 연다.

## 원본에서 본 것

IntelliJ IDEA 2026.3(ps-observe의 Dates.java)과 DataGrip 2026.3(grid-observe의 second.sqlite와 console_17)에서 2026-12-21에 보았다. 바꾼 선택 항목과 글꼴 크기는 모두 되돌렸다.

- Show Documentation Popup First를 끄고 도구 창이 숨어 있으면 첫 Ctrl+Q가 도구 창을 연다. 포커스는 편집기에 남고, 한 번 더 누르면 도구 창으로 옮겨 간다.
- 이 항목이 켜져 있어도 도구 창에 `*` 탭이 보이고 Auto-Update from Source가 켜져 있으면 Ctrl+Q는 작은 창 없이 포커스만 도구 창으로 옮긴다. 남겨 둔 탭만 있으면 첫 번째에 작은 창, 두 번째에 `*` 탭이 나온다.
- Auto-Update from Source가 꺼져 있고 `*` 탭이 보이면 Ctrl+Q는 캐럿의 이름을 그 탭에 보여 준다. 작은 창은 뜨지 않고 포커스는 편집기에 남는다.
- Show on Mouse Move가 켜져 있으면 이름 위에 마우스를 올릴 때 작은 창이 뜬다. `*` 탭이 소스를 따라가는 동안에는 작은 창 대신 그 탭에 나오고, 마우스가 떠나도 그대로 있다. 꺼져 있으면 둘 다 없다.
- 쓰지 않는 메서드의 경고 위에서는 이 항목이 켜져 있고 도구 창이 숨어 있을 때 경고와 문서가 한 창에 나왔다. 도구 창이 소스를 따라가는 동안에는 경고만 나오고 페이지는 바뀌지 않았다. 항목을 꺼도 경고는 나왔다.
- Adjust Font Size…는 262×33 크기의 작은 창에 "Font size:"와 일곱 칸 슬라이더를 띄운다. 처음 값은 세 번째 칸이다. 막대를 누르면 한 칸씩 움직이고, 도구 창과 작은 창의 글자가 바로 함께 바뀐다. Escape로 닫힌다. 글자 너비로 잰 크기는 10, 12, 13, 14, 16, 18, 24쯤이다.
- 메뉴에서 체크 표시가 있는 행을 눌러도 메뉴는 닫히지 않는다.
- Database Explorer의 second.sqlite 행: 첫 Ctrl+Q는 작은 창(포커스는 트리), 두 번째는 포커스를 작은 창 안으로, 세 번째는 도구 창을 열고 포커스를 트리로 돌려준다. 도구 창이 따라가는 동안에는 트리에서 위아래로 움직이면 페이지가 그 행으로 바뀌고, 문서가 없는 행에서는 그대로 있다. 이때 Ctrl+Q는 작은 창을 띄우지 않고 포커스도 트리에 남는다. 트리 행에 마우스를 올려도 아무 일이 없다.

## 바뀐 것

- desktop/workbench/rocketbrainDocumentation.ts(새 파일): 세 선택 항목의 명령과 컨텍스트 키, 글꼴 크기 창, Database Explorer와 SQLite 콘솔의 작은 창(rocketbrainTitlebar.ts에서 옮겼다), 편집기에 마우스를 올렸을 때 문서를 어디에 보일지 정하는 곳.
- src/documentation-tabs.js: Ctrl+Q가 도구 창으로 갈지, 페이지를 바꿀지, 작은 창을 띄울지 정하는 keyStep과 일곱 가지 글꼴 크기.
- src/java/code-information-vscode.js, src/db/sql-documentation-vscode.js: keyStep을 따르는 Ctrl+Q, 마우스 아래 이름의 페이지, 글꼴 크기. 도구 창을 열어도 포커스는 편집기나 트리에 남는다. DataGrip 모드의 도구 창은 Database Explorer에서 고른 행도 따라간다.
- desktop/workbench/rocketbrainToolWindowLayouts.ts: 세 행이 켜지고, 체크 표시가 있는 행은 메뉴를 닫지 않는다. Database Explorer 작은 창은 포커스를 받을 수 있다.
- src/results.js, src/ui/results.js: 데이터 표 값 창의 More 메뉴에서도 세 행이 동작한다.
- package.json: rocketbrain.java.documentationPopupFirst, rocketbrain.java.documentationFontSize, rocketbrain.database.documentationPopupFirst, rocketbrain.database.documentationFontSize, rocketbrain.editor.documentationOnHover 설정.
- Settings의 Editor | Code Editing에서 Show quick documentation on hover는 새 설정 rocketbrain.editor.documentationOnHover를 쓴다. 이전에는 VS Code의 editor.hover.enabled를 꺼서 경고와 오류 설명까지 함께 사라졌다. 이미 끈 사용자의 값은 새 설정으로 옮긴다.

## 원본과 다른 점과 내가 정한 것

- 글꼴 크기 창은 마우스 자리를 가운데로 해서 뜬다. 원본은 숨은 데스크톱에서만 봐서 자리를 확인하지 못했고, 그렇게 추정했다.
- 글꼴 크기는 글자 너비로 잰 값이라 원본과 1픽셀쯤 다를 수 있다. 화살표 키로 슬라이더를 움직이는 것과 손잡이를 끄는 것은 원본에서 누르지 않았다.
- Show on Mouse Move는 두 모드가 한 설정을 함께 쓴다. Popup First와 글꼴 크기는 모드마다 따로 둔다.
- 작은 창의 글꼴 크기는 Java와 SQL 문서뿐 아니라 편집기의 다른 설명 창에도 적용된다. 경고와 오류의 글자는 그대로다.
- 경고 위의 이름은 도구 창이 따라가는 동안 문서를 보여 주지 않는다. 우리는 경고, 오류, 정보 표시를 모두 이렇게 다룬다. 원본에서는 경고 하나만 보았다.
- Popup First를 끄고 데이터 표에서 Ctrl+Q를 누르면 바로 도구 창이 열린다. 원본의 데이터 표에서는 보지 않았고, 편집기와 같게 했다.
- SQLite 콘솔에서 마우스를 올렸을 때 도구 창이 숨어 있으면 작은 창이 뜨지 않는다. 다음에 넣을 일이다.
- Java 문서 페이지는 아직 꾸미지 않은 글로 나온다. 다음 버전에서 작은 창과 같은 모양으로 바꾼다.

## 0.452.0 설치본에서 고친 것

- 메인 메뉴의 Run ▸ Execute to File이 캐럿을 `;` 뒤로 옮겨도 남아 있었다. 메뉴의 표시 조건이 앞에 있는 편집기의 언어를 읽지 못했다. 편집기의 오른쪽 클릭 메뉴는 맞게 나왔다(desktop/workbench/rocketbrainTitlebarMenu.ts).
- 0.449.0 이전에 저장한 배치를 쓰는 Java 모드에서 Documentation 페이지만 도구 창 밖으로 빠져 아래쪽에 열렸다. 머리줄에 Options 버튼이 없고 오른쪽 막대에도 버튼이 보이지 않았다. 이제 페이지는 자기 도구 창에 남고, 이미 빠져나간 페이지는 다시 돌아온다. 오른쪽으로 옮긴 배치를 저장하지 않아 다음에 켤 때 다시 아래로 가던 것도 고쳤다. 그래서 두 모드의 Documentation을 한 번 더 오른쪽으로 옮긴다(rocketbrainTitlebar.ts, rocketbrainToolWindowLayouts.ts).
- 아래쪽에 있는 도구 창의 메뉴와 그 하위 메뉴(Move to, Resize 등)가 창 밖으로 내려가 끝 행을 누를 수 없었다. 원본처럼 창 안에 들어오게 위로 올린다.
- Alt+Down으로 여는 탭 목록이 늘 첫 탭에서 시작했다. 원본처럼 보고 있는 탭에서 시작한다.

아직 남은 것도 있다. SQLite 데이터 소스가 붙은 SQL 파일에서는 Run 메뉴의 Explain Plan과 Run '파일'이 꺼져 있다. DataGrip 2026.3에서는 둘 다 켜져 있다. 다음 버전에서 다룬다.

## 시험

- test/desktop-documentation-options.test.js: 모드별 선택 항목, 옛 설정을 옮기는 것, 마우스 아래 이름과 경고, 글꼴 크기 창, Database Explorer의 Ctrl+Q 세 단계.
- test/code-information-popup.test.js, test/sql-documentation.test.js: Ctrl+Q가 갈 곳, 마우스 아래 이름, 글꼴 크기, Database Explorer의 행을 따라가는 것.
- test/source-documentation.test.js, test/desktop-documentation-window-menus.test.js: 세 행이 켜져 있고, 체크 표시가 있는 행이 메뉴를 닫지 않는다.
- test/results.test.js, test/data-editor-viewer-settings.test.js: 데이터 표 값 창의 More 메뉴와 그 창에 전하는 선택 항목.
- test/desktop-menu-dynamic-rows.test.js: 메인 메뉴의 행이 앞에 있는 편집기의 언어를 묻는다.
- test/desktop-documentation-window-menus.test.js: 예전 배치에서도 Java Documentation 페이지가 자기 도구 창에 남는다.
- test/desktop-workbench-code-editing.test.js: Settings의 행이 새 설정을 바꾼다.

## 설치본 결과

0.453.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- Java 모드(qa-0306/again의 Calc.java): 첫 Ctrl+Q는 작은 창을 띄웠고, 두 번째는 오른쪽에 Documentation 도구 창을 열었다. 포커스는 편집기에 남았다. 도구 창이 따라가는 동안 Ctrl+Q는 포커스를 도구 창으로 옮겼다.
- Options 메뉴의 Show Documentation Popup First를 끄고 도구 창을 숨기자 첫 Ctrl+Q가 바로 도구 창을 열었다. 체크 표시가 있는 행을 눌러도 메뉴는 열려 있었다.
- Show on Mouse Move가 켜져 있으면 이름 위에 마우스를 올릴 때 `*` 탭이 그 이름으로 바뀌었다. 도구 창이 숨어 있으면 작은 창이 떴다. 끄면 둘 다 없었고 Ctrl+Q의 작은 창은 그대로 떴다.
- Adjust Font Size…의 슬라이더를 화살표 키로 움직이자 도구 창의 글자 크기가 바뀌었다. DataGrip 모드의 도구 창과 데이터 표의 값 창도 바뀌었다.
- 예전 배치를 되살려(자리는 아래쪽, 표시는 0.452.0의 것) 다시 켜자 Documentation이 오른쪽으로 돌아왔다. Options와 Hide, 오른쪽 막대의 버튼이 모두 있었다. 0.453.0에서 일부러 아래쪽으로 옮긴 창은 다시 켜도 아래쪽에 남았다.
- DataGrip 모드(qa-0403/dg): Database Explorer에서 첫 Ctrl+Q는 작은 창, 두 번째는 작은 창으로 포커스 이동, 세 번째는 도구 창이었다. 도구 창이 열린 뒤 포커스는 트리에 있었고, 아래 화살표로 행을 옮기자 페이지가 따라왔다.
- SQLite 콘솔에서 이름 위에 마우스를 올리자 `*` 탭이 그 이름으로 바뀌었다. 남겨 둔 탭만 있을 때는 첫 Ctrl+Q가 작은 창, 두 번째가 새 `*` 탭이었다. Alt+Down의 목록은 보고 있는 탭에서 시작했다.
- 데이터 표 값 창의 More 메뉴에서 세 행이 동작했다.
- 메인 메뉴의 Run ▸ Execute to File은 캐럿이 문장 안에 있을 때만 나왔다. 아래쪽에 옮긴 도구 창의 Options 메뉴와 Move to 하위 메뉴는 창 안에 다 들어왔다.
- Settings의 Show quick documentation on hover를 끄고 Apply를 누르자 새 설정만 바뀌고 `editor.hover.enabled`는 그대로였다. 다시 켰다.
- 원본과 다른 점: 도구 창의 페이지에 포커스가 있을 때 Escape를 눌러도 편집기로 돌아가지 않는다. 원본은 돌아간다. 0.454.0에서 고친다.
- 원본과 다른 점: 데이터 표 값 창의 More에서 연 글꼴 크기 창은 메뉴 옆이 아니라 마우스가 표 밖에서 마지막에 있던 자리에 뜬다. DataGrip 모드에서는 글꼴 크기와 체크 표시가 1초쯤 늦게 바뀔 때가 있다. 0.454.0에서 고친다.
- 도구 창의 페이지는 두 모드 모두 아직 꾸미지 않은 글이다. 0.454.0에서 다룬다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 254개(꺼짐 63)다. 두 모드를 합친 켜진 행은 675개로, 원본 메뉴 행 841개의 80.3%다.
