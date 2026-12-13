# Desktop 0.257.0 Editor › General › Gutter Icons

설정 창 두 모드에 원본의 Editor › General › Gutter Icons 페이지를 넣었다. Show gutter icons 상자 아래에 묶음 제목과 체크 상자 줄로 된 목록 하나가 있다. Show gutter icons와 Common 묶음의 Run line marker는 Java main 메서드 옆의 실행 표시를 켜고 끈다. 0.255.0 설치본에서 찾은 목록 스크롤 결함도 고쳤다.

## 원본 기록

- IntelliJ IDEA: `orig-idea/settings-gutter-icons-t-0256.png`, `.json`, 목록 내용 `orig-idea/settings-gutter-icons-tables-0256.json`, 내려 본 화면 `-scroll450-0256.png`, `-scroll900-0256.png`.
  - 묶음 11개: Air(2), Common(4), Compose Multiplatform(1), Docker(1), EditorConfig(1), HTTP Client(5), Java(12), JavaScript and TypeScript(6), Kotlin(10), Markdown(5), Natural Languages(1). 줄은 모두 48개다.
  - 꺼진 줄은 Code Notes in Source Files, Inferred contract annotations, Lambda 셋이고 나머지는 켜져 있다.
  - Code preview, HTTP Client line markers, HTTP response diff, Icon preview는 아이콘 없이 그 자리를 비워 둔다.
- DataGrip: `orig-dg/settings-gutter-icons-0252.png`, `.json`. 묶음은 Air, Common, Database Tools and SQL(Recursive call), Git(Version control ignored directories), Markdown, Natural Languages다.
- 줄 가운데는 제목 띠 아래에서 쟀다. 상자 53.5, 목록 칸은 74부터 585까지다. 묶음 제목은 높이 19, 줄은 24이고 제목은 양쪽 선 사이 가운데에 있다. 줄의 상자는 위 상자보다 30, 이름은 54 오른쪽에서 시작한다. 처음에는 첫 줄이 골라져 있다. IntelliJ IDEA 목록은 칸보다 길어 안에서 스크롤한다.
- DataGrip에서 Show gutter icons를 눌러 끄고 다시 켠 뒤 Escape로 닫았다(`orig-dg/settings-gutter-icons-off-0256.png`, `.json`). 끄면 목록 전체가 비활성이 되어 상자와 이름이 흐려지고 아이콘은 그대로다.

## 바꾼 것

- 트리에서 IntelliJ IDEA 모드는 Editor Tabs와 Postfix Completion 사이, DataGrip 모드는 Editor Tabs와 Output Console 사이에 있다.
- Show gutter icons: `rocketbrain.editor.gutterIcons`(기본 켜짐). 끄면 목록이 비활성이 된다.
- Run line marker: `rocketbrain.editor.gutterRunLineMarker`(기본 켜짐).
- 둘 중 하나라도 꺼져 있으면 Java main 메서드 옆 실행 표시가 사라지고, 다시 켜면 열린 편집기에 바로 돌아온다.
- 목록은 위아래 화살표로 줄을 고르고 Space로 고른 줄의 상자를 바꾼다. 나머지 47줄(DataGrip 13줄)은 동작이 없어 기록된 표시로 비활성이다.
- 아이콘은 Rocketbrain의 codicon으로 그렸고 원본과 모양이 다르다.

## 목록 스크롤

0.255.0 설치본(s106)에서는 줄을 누르거나 Add, Remove, Apply를 하면 페이지를 다시 그리면서 목록이 맨 위로 돌아갔다. 그래서 목록 끝에 넣은 줄이 보이지 않았고, 스크롤한 뒤 Apply하고 누른 자리에는 다른 줄이 있었다.

- 설정 창의 목록은 페이지를 다시 그려도 스크롤 자리를 지킨다.
- 고른 줄과 Add의 입력 줄이 가려져 있으면 목록만 그 줄까지 스크롤하고 페이지는 움직이지 않는다.
- Gutter Icons 목록에서 화살표로 줄을 옮길 때도 같다.

## 시험

- `test/desktop-workbench-gutter-icons.test.js`
  - 두 모드의 묶음 제목과 줄, 꺼진 세 줄, 아이콘 없는 네 줄, 쓸 수 있는 줄이 Run line marker 하나인지, 첫 줄이 골라져 있는지 본다.
  - Show gutter icons를 끄면 목록과 모든 상자가 비활성이 되고, 다시 켜면 Apply가 꺼진다. 화살표와 Space로 Run line marker를 바꾸고 Apply하면 두 설정을 쓴다.
  - 두 설정을 끄고 켤 때 Java 실행 표시가 사라졌다 돌아온다.
- `test/desktop-workbench-auto-import.test.js`: 정적 멤버 목록을 스크롤한 뒤 줄을 고르고, Add로 줄을 넣고, Apply해도 스크롤 자리가 그대로다.
- `test/settings-editor-general-layout.test.js`: 두 모드의 상자, 목록 칸, 묶음 제목과 줄의 가운데, 상자와 이름의 가로 자리가 원본과 1.5px 안이다.
- `test/desktop-settings-catalog.test.js`: 두 모드 트리 순서에 새 페이지가 있다.
- 전체 오프라인 시험: 4,960개 중 4,620 통과, 338 건너뜀, 실패 2개는 이전부터 있던 Project Space 시험이다.

## 남은 차이

- 실행 표시 말고는 Rocketbrain 편집기 옆에 원본 같은 아이콘이 없다. 구현, 재정의, 재귀 호출 같은 표시는 아직 없다.
- 원본에서 이름을 눌러 상자를 바꾸는지는 관찰하지 않아 넣지 않았다.
